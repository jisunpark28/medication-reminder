import { parseTimeKey } from "../domain/time";

const FORMS = ["tablet", "capsule", "syrup", "bundle", "sachet", "pen"];
const SCHEDULE_TYPES = ["fixed", "interval"];
const MEDICATION_FIELDS = [
  "name",
  "form",
  "dosage",
  "instructions",
  "prescriber",
  "schedule_type",
  "doses_per_day",
  "interval_minutes",
];
const MIN_DOSES_PER_DAY = 2;
const MAX_DOSES_PER_DAY = 12;
const MIN_INTERVAL_MINUTES = 60;
const MAX_INTERVAL_MINUTES = 720;

function fail(message) {
  throw new Error(message);
}

function assertKnownFields(fields) {
  const unknown = Object.keys(fields).filter((key) => !MEDICATION_FIELDS.includes(key));
  if (unknown.length > 0) {
    fail(`Unknown field(s): ${unknown.join(", ")}`);
  }
}

function assertIntegerInRange(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    fail(`${label} must be an integer between ${min} and ${max}`);
  }
}

/**
 * Validate a full medication (column names) together with its final times.
 * Values are only checked, never suggested or defaulted.
 */
function validateMedication(med, times) {
  if (typeof med.name !== "string" || med.name.trim() === "") {
    fail("Name is required");
  }
  if (med.form != null && !FORMS.includes(med.form)) {
    fail(`Form must be one of: ${FORMS.join(", ")}`);
  }
  const type = med.schedule_type ?? "fixed";
  if (!SCHEDULE_TYPES.includes(type)) {
    fail("Schedule type must be fixed or interval");
  }
  if (!Array.isArray(times)) {
    fail("Times must be an array of HH:MM strings");
  }
  times.forEach((time) => parseTimeKey(time));

  if (type === "fixed") {
    if (med.doses_per_day != null || med.interval_minutes != null) {
      fail("A fixed medication cannot have doses per day or an interval");
    }
    if (times.length < 1) {
      fail("A fixed medication needs at least one time");
    }
    if (new Set(times).size !== times.length) {
      fail("Duplicate times are not allowed");
    }
    return;
  }
  if (times.length !== 1) {
    fail("An interval medication needs exactly one first-dose time");
  }
  assertIntegerInRange(med.doses_per_day, MIN_DOSES_PER_DAY, MAX_DOSES_PER_DAY, "Doses per day");
  assertIntegerInRange(
    med.interval_minutes,
    MIN_INTERVAL_MINUTES,
    MAX_INTERVAL_MINUTES,
    "Interval minutes"
  );
}

/**
 * Business rules for medications and their schedules. Every mutating method
 * runs in ONE transaction, so a failure leaves the database unchanged.
 * Rules live here, SQL lives in the repositories. Callers pass snake_case
 * column names, like the repositories.
 * When a `reconciler` is passed, each mutation first calls
 * reconciler.reconcileInTransaction() inside the same transaction, so a failure
 * rolls back both. It must not open a transaction of its own.
 * When a `scheduler` is passed, each mutation calls resyncAll() AFTER the
 * transaction has committed. A resync failure goes to `onResyncError` and never
 * fails or rolls back the mutation.
 * @param {{ db: ReturnType<import("../db/adapters").createExpoAdapter>,
 *   medications: ReturnType<import("../repositories/medicationRepository").createMedicationRepository>,
 *   schedules: ReturnType<import("../repositories/scheduleRepository").createScheduleRepository>,
 *   newId: () => string, clock?: () => string,
 *   reconciler?: { reconcileInTransaction: () => Promise<unknown> },
 *   scheduler?: { resyncAll: () => Promise<unknown> },
 *   onResyncError?: (error: unknown) => void }} deps
 *   `newId` makes row ids (the app passes a UUID function); `clock` returns an ISO string.
 */
export function createMedicationService({
  db,
  medications,
  schedules,
  newId,
  clock = () => new Date().toISOString(),
  reconciler,
  scheduler,
  onResyncError = (error) => console.warn("Alarm resync failed", error),
}) {
  if (typeof newId !== "function") {
    throw new Error("newId is required");
  }

  async function maybeReconcile() {
    if (reconciler) {
      await reconciler.reconcileInTransaction();
    }
  }

  // Alarms are rebuilt from committed data, so this runs outside the transaction.
  async function resyncAlarms() {
    if (!scheduler) return;
    try {
      await scheduler.resyncAll();
    } catch (error) {
      onResyncError(error);
    }
  }

  async function mutate(work) {
    const result = await db.transaction(work);
    await resyncAlarms();
    return result;
  }

  async function withSchedules(id) {
    const medication = await medications.getById(id);
    return { ...medication, schedules: await schedules.listByMedication(id) };
  }

  async function requireLive(id) {
    const medication = await medications.getById(id);
    if (!medication) {
      fail("Medication not found");
    }
    if (medication.deleted_at !== null) {
      fail("Medication is deleted");
    }
    return medication;
  }

  function addSchedule(medicationId, time, now) {
    return schedules.create({
      id: newId(),
      medication_id: medicationId,
      time_of_day: time,
      effective_from: now,
      now,
    });
  }

  return {
    /**
     * Medications for the Medications list: every medication that is not
     * deleted (paused ones included), by name, each with its `schedules`
     * array (schedule rows that are not deleted, by time).
     * @returns {Promise<object[]>}
     */
    async listMedications() {
      const rows = await medications.listActive();
      const result = [];
      for (const medication of rows) {
        result.push({ ...medication, schedules: await schedules.listByMedication(medication.id) });
      }
      return result;
    },

    /**
     * One medication with its `schedules` array, for the Edit screen.
     * @param {string} id
     * @returns {Promise<object|null>} null when the id is unknown or the medication is deleted
     */
    async getMedication(id) {
      const medication = await medications.getById(id);
      if (!medication || medication.deleted_at !== null) {
        return null;
      }
      return withSchedules(id);
    },

    /**
     * Save a medication and its schedule rows (fixed: one per time; interval:
     * one anchor row). effective_from is now.
     * @param {{ name: string, form?: string, dosage?: string|null,
     *   instructions?: string|null, prescriber?: string|null, schedule_type?: string,
     *   doses_per_day?: number|null, interval_minutes?: number|null }} med
     * @param {string[]} times `HH:MM`; interval takes exactly one (dose 1)
     * @returns {Promise<object>} the medication row with a `schedules` array
     */
    async createMedication(med, times) {
      assertKnownFields(med ?? {});
      validateMedication(med, times);
      return mutate(async () => {
        await maybeReconcile();
        const now = clock();
        const id = newId();
        await medications.create({ ...med, id, name: med.name.trim(), now });
        for (const time of times) {
          await addSchedule(id, time, now);
        }
        return withSchedules(id);
      });
    },

    /**
     * Change medication fields and, when `times` is given, diff the schedule rows:
     * removed times are soft-deleted, added times get a new row with
     * effective_from = now, unchanged times keep their row. A schedule type
     * change replaces all rows. On an interval medication, a change to
     * doses_per_day or interval_minutes also replaces the anchor row (same
     * time, effective_from = now), even if the time is unchanged. Name or
     * dosage edits keep the row. Pause or resume uses setMedicationActive.
     * @param {string} id
     * @param {object} changes allowed medication fields only
     * @param {string[]} [times] full list of times the medication should have
     * @returns {Promise<object>} the medication row with a `schedules` array
     */
    async updateMedication(id, changes, times) {
      const wanted = changes ?? {};
      assertKnownFields(wanted);
      return mutate(async () => {
        await maybeReconcile();
        const now = clock();
        const current = await requireLive(id);
        const next = { ...current, ...wanted };
        if (next.schedule_type === "fixed") {
          if (!("doses_per_day" in wanted)) next.doses_per_day = null;
          if (!("interval_minutes" in wanted)) next.interval_minutes = null;
        }
        const typeChanged = next.schedule_type !== current.schedule_type;
        if (typeChanged && times === undefined) {
          fail("Times are required when the schedule type changes");
        }
        const currentRows = await schedules.listByMedication(id);
        const finalTimes = times ?? currentRows.map((row) => row.time_of_day);
        validateMedication(next, finalTimes);

        const fields = {};
        for (const key of MEDICATION_FIELDS) {
          if (next[key] !== current[key]) {
            fields[key] = key === "name" ? next.name.trim() : next[key];
          }
        }
        if (Object.keys(fields).length > 0) {
          await medications.update(id, fields, now);
        }

        if (times !== undefined) {
          const removed = typeChanged
            ? currentRows
            : currentRows.filter((row) => !times.includes(row.time_of_day));
          const added = typeChanged
            ? times
            : times.filter((time) => !currentRows.some((row) => row.time_of_day === time));
          for (const row of removed) {
            await schedules.softDelete(row.id, now);
          }
          for (const time of added) {
            await addSchedule(id, time, now);
          }
        }

        const intervalRuleChanged =
          !typeChanged &&
          next.schedule_type === "interval" &&
          (next.doses_per_day !== current.doses_per_day ||
            next.interval_minutes !== current.interval_minutes);
        const timesUnchanged =
          times === undefined ||
          (times.length === 1 &&
            currentRows.length === 1 &&
            times[0] === currentRows[0].time_of_day);
        // Same time, new rule: replace the anchor so effective_from marks the change.
        if (intervalRuleChanged && timesUnchanged) {
          for (const row of currentRows) {
            await schedules.softDelete(row.id, now);
            await addSchedule(id, row.time_of_day, now);
          }
        }

        // Repositories do not enforce this (TC-45); the service guards it.
        const activeCount = await schedules.countActiveByMedication(id);
        if (next.schedule_type === "interval" && activeCount !== 1) {
          fail("An interval medication needs exactly one active schedule row");
        }
        if (next.schedule_type === "fixed" && activeCount < 1) {
          fail("A fixed medication needs at least one active schedule row");
        }
        return withSchedules(id);
      });
    },

    /**
     * Soft-delete a medication and all its schedule rows. Dose logs are kept.
     * @param {string} id
     * @returns {Promise<void>}
     */
    async deleteMedication(id) {
      await mutate(async () => {
        await maybeReconcile();
        const now = clock();
        await requireLive(id);
        await schedules.softDeleteByMedication(id, now);
        await medications.softDelete(id, now);
      });
    },

    /**
     * Pause (false) or resume (true) a medication. Resuming sets effective_from
     * to now on all its active schedule rows in the same transaction, so earlier
     * slots are not treated as missed. Setting the current state changes nothing.
     * @param {string} id
     * @param {boolean} isActive
     * @returns {Promise<object>} the medication row with a `schedules` array
     */
    async setMedicationActive(id, isActive) {
      if (typeof isActive !== "boolean") {
        fail("isActive must be true or false");
      }
      return mutate(async () => {
        await maybeReconcile();
        const now = clock();
        const current = await requireLive(id);
        const value = isActive ? 1 : 0;
        if (current.is_active !== value) {
          await medications.update(id, { is_active: value }, now);
          if (isActive) {
            const rows = await schedules.listByMedication(id);
            for (const row of rows.filter((item) => item.is_active === 1)) {
              await schedules.update(row.id, { effective_from: now }, now);
            }
          }
        }
        return withSchedules(id);
      });
    },
  };
}
