import { buildSlotsForDate } from "../domain/reconcile";
import { buildTodayView } from "../domain/todayView";
import { toZonedDateKey } from "../domain/zonedTime";

function fail(message) {
  throw new Error(message);
}

/**
 * Check-in for today's doses: Take, Skip, Undo, Clear record, switching
 * Taken and Skipped, editing the taken time, and editing the note.
 * Every change runs in ONE transaction. When a `reconciler` is passed, the
 * change first calls reconciler.reconcileInTransaction() inside the same
 * transaction. When a `scheduler` is passed, resyncAll() runs AFTER the
 * transaction has committed, so later interval one-shot alarms follow the
 * new logs. A resync failure goes to `onResyncError` and never fails or
 * rolls back the change.
 * Only today's slots and today's logs can be changed here; past records
 * belong to History.
 * @param {{ db: ReturnType<import("../db/adapters").createExpoAdapter>,
 *   medications: ReturnType<import("../repositories/medicationRepository").createMedicationRepository>,
 *   schedules: ReturnType<import("../repositories/scheduleRepository").createScheduleRepository>,
 *   doseLogs: ReturnType<import("../repositories/doseLogRepository").createDoseLogRepository>,
 *   newId: () => string, clock?: () => string, timeZone?: string,
 *   reconciler?: { reconcileInTransaction: () => Promise<unknown> },
 *   scheduler?: { resyncAll: () => Promise<unknown> },
 *   onResyncError?: (error: unknown) => void }} deps
 *   `newId` makes log ids; `clock` returns an ISO string.
 */
export function createCheckInService({
  db,
  medications,
  schedules,
  doseLogs,
  newId,
  clock = () => new Date().toISOString(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  reconciler,
  scheduler,
  onResyncError = (error) => console.warn("Alarm resync failed", error),
}) {
  if (typeof newId !== "function") {
    fail("newId is required");
  }

  async function maybeReconcile() {
    if (reconciler) {
      await reconciler.reconcileInTransaction();
    }
  }

  // Alarms are rebuilt from committed logs, so this runs outside the transaction.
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

  /**
   * Today's slot named by `slot`: the schedule must be active, and the slot
   * must exist today (effective-from rule and the 23:59 cut-off included).
   * Interval slots are named by doseIndex, fixed slots by scheduleId only.
   */
  async function findTodaySlot(slot, dateKey, todayLogs) {
    if (!slot || typeof slot.medicationId !== "string" || typeof slot.scheduleId !== "string") {
      fail("A slot needs medicationId and scheduleId");
    }
    const entries = await schedules.listActiveView();
    const entry = entries.find(
      (item) => item.schedule_id === slot.scheduleId && item.medication_id === slot.medicationId
    );
    if (!entry) {
      fail("Dose is not scheduled today");
    }
    const isInterval = entry.schedule_type === "interval";
    if (isInterval && !Number.isInteger(slot.doseIndex)) {
      fail("An interval dose needs doseIndex");
    }
    if (!isInterval && slot.doseIndex != null) {
      fail("A fixed dose has no doseIndex");
    }
    const slots = buildSlotsForDate({ schedule: entry, dateKey, logs: todayLogs, timeZone });
    const found = slots.find((item) =>
      isInterval ? item.doseIndex === slot.doseIndex : item.scheduleId === slot.scheduleId
    );
    if (!found) {
      fail("Dose is not scheduled today");
    }
    return { entry, found, isInterval };
  }

  // Take and Skip share this: insert one log for an unlogged slot of today.
  async function record(slot, status) {
    return mutate(async () => {
      await maybeReconcile();
      const now = clock();
      const dateKey = toZonedDateKey(Date.parse(now), timeZone);
      const todayLogs = await doseLogs.listByDate(dateKey);
      const { entry, found, isInterval } = await findTodaySlot(slot, dateKey, todayLogs);
      const existing = await doseLogs.findSlot(
        slot.medicationId,
        dateKey,
        isInterval ? { doseIndex: found.doseIndex } : { time: found.time }
      );
      if (existing) {
        fail("Dose is already logged");
      }
      if (isInterval && found.doseIndex > 1) {
        const previous = await doseLogs.findSlot(slot.medicationId, dateKey, {
          doseIndex: found.doseIndex - 1,
        });
        if (!previous) {
          fail("Previous dose is not logged yet");
        }
      }
      const medication = await medications.getById(slot.medicationId);
      return insertLog({ slot, entry, found, isInterval, medication, dateKey, status, now });
    });
  }

  // Insert one log for a slot that findTodaySlot already checked.
  function insertLog({ slot, entry, found, isInterval, medication, dateKey, status, now }) {
    return doseLogs.create({
      id: newId(),
      medication,
      schedule_id: entry.schedule_id,
      scheduled_date: dateKey,
      scheduled_time: found.time,
      tz: timeZone,
      dose_index: isInterval ? found.doseIndex : null,
      status,
      taken_at: status === "taken" ? now : null,
      now,
    });
  }

  // Load a log that belongs to today, or fail.
  async function requireTodayLog(logId) {
    const log = await doseLogs.getById(logId);
    if (!log) {
      fail("Dose record not found");
    }
    const today = toZonedDateKey(Date.parse(clock()), timeZone);
    if (log.scheduled_date !== today) {
      fail("Only today's records can be changed");
    }
    return log;
  }

  // Undo and Clear record do the same: hard-delete today's log.
  async function removeTodayLog(logId) {
    await mutate(async () => {
      await maybeReconcile();
      await requireTodayLog(logId);
      await doseLogs.remove(logId);
    });
  }

  // Change today's log to taken or skipped. The same status changes nothing.
  async function changeStatus(logId, status) {
    if (status !== "taken" && status !== "skipped") {
      fail("Status must be taken or skipped");
    }
    return mutate(async () => {
      await maybeReconcile();
      const now = clock();
      const log = await requireTodayLog(logId);
      if (log.status === status) {
        return log;
      }
      await doseLogs.updateStatus(logId, status, status === "taken" ? now : null, now);
      return doseLogs.getById(logId);
    });
  }

  // Store taken times as UTC ISO strings, like the clock.
  function normalizeTakenAt(value) {
    const ms = typeof value === "string" ? Date.parse(value) : NaN;
    if (!Number.isFinite(ms)) {
      fail("Invalid taken time");
    }
    return new Date(ms).toISOString();
  }

  return {
    /**
     * Data for the Today screen: the buildTodayView result for today (active
     * schedules plus today's dose logs) and whether any medication exists
     * (not deleted, paused included), so the screen can tell the empty
     * "no medications" state from a day with no doses.
     * @returns {Promise<{ view: ReturnType<typeof buildTodayView>, hasMedications: boolean }>}
     */
    async getToday() {
      const nowMs = Date.parse(clock());
      const dateKey = toZonedDateKey(nowMs, timeZone);
      const entries = await schedules.listActiveView();
      const logs = await doseLogs.listByDate(dateKey);
      const live = await medications.listActive();
      return {
        view: buildTodayView({ schedules: entries, logs, now: nowMs, timeZone }),
        hasMedications: live.length > 0,
      };
    },

    /**
     * Take a dose of today: save a taken log with taken_at = now and the
     * medication name and dosage snapshots.
     * @param {{ medicationId: string, scheduleId: string, doseIndex?: number }} slot
     *   `doseIndex` is required for interval doses and not allowed for fixed ones
     * @returns {Promise<object>} the stored log
     */
    /**
     * "Log all as taken" for one time group of Today (wireframe 04). Logs
     * only the doses of that group that Take would allow now: unlogged
     * due-now and overdue doses. Upcoming doses, pending interval doses, and
     * doses already taken or skipped are left alone, and so are other groups.
     * Every new log gets the same taken_at, the time of this action. All
     * inserts run in ONE transaction, so a failure saves none of them.
     * After each round the view is rebuilt: if logging an interval dose made
     * its next dose loggable and that dose is in the same group and due now
     * or overdue, the next round logs it too.
     * @param {string} groupTime the group's scheduled time, "HH:MM"
     * @returns {Promise<{ logs: object[], takenAt: string }>} the new logs
     */
    async logAllAsTaken(groupTime) {
      if (typeof groupTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(groupTime)) {
        fail("Group time must be HH:MM");
      }
      return mutate(async () => {
        await maybeReconcile();
        const now = clock();
        const dateKey = toZonedDateKey(Date.parse(now), timeZone);
        const created = [];
        for (;;) {
          const entries = await schedules.listActiveView();
          const logs = await doseLogs.listByDate(dateKey);
          const view = buildTodayView({ schedules: entries, logs, now: Date.parse(now), timeZone });
          const group = view.groups.find((item) => item.time === groupTime);
          const loggable = group
            ? group.items.filter((item) => item.state === "due-now" || item.state === "overdue")
            : [];
          if (loggable.length === 0) {
            break;
          }
          for (const item of loggable) {
            const slot = { medicationId: item.medicationId, scheduleId: item.scheduleId };
            if (item.doseIndex != null) {
              slot.doseIndex = item.doseIndex;
            }
            const todayLogs = await doseLogs.listByDate(dateKey);
            const { entry, found, isInterval } = await findTodaySlot(slot, dateKey, todayLogs);
            const medication = await medications.getById(slot.medicationId);
            created.push(
              await insertLog({ slot, entry, found, isInterval, medication, dateKey, status: "taken", now })
            );
          }
        }
        return { logs: created, takenAt: now };
      });
    },
    /**
     * Undo "Log all as taken": hard-delete only the logs that action
     * created, in ONE transaction. If any id is not today's record, nothing
     * is deleted. Doses logged before the action stay.
     * @param {string[]} logIds ids returned by logAllAsTaken
     * @returns {Promise<void>}
     */
    async undoLogAll(logIds) {
      if (!Array.isArray(logIds)) {
        fail("logIds must be an array");
      }
      await mutate(async () => {
        await maybeReconcile();
        for (const logId of logIds) {
          await requireTodayLog(logId);
        }
        for (const logId of logIds) {
          await doseLogs.remove(logId);
        }
      });
    },
    take(slot) {
      return record(slot, "taken");
    },
    /**
     * Skip a dose of today: save a skipped log with taken_at empty and the
     * medication name and dosage snapshots.
     * @param {{ medicationId: string, scheduleId: string, doseIndex?: number }} slot
     * @returns {Promise<object>} the stored log
     */
    skip(slot) {
      return record(slot, "skipped");
    },
    /**
     * Undo a check-in: hard-delete today's log (see clearRecord).
     * @param {string} logId
     * @returns {Promise<void>}
     */
    undo(logId) {
      return removeTodayLog(logId);
    },

    /**
     * Clear record: hard-delete today's log, so the slot returns to upcoming,
     * due now, overdue, or pending. Later interval doses are recomputed from
     * the remaining logs, and alarms are resynced.
     * @param {string} logId
     * @returns {Promise<void>}
     */
    clearRecord(logId) {
      return removeTodayLog(logId);
    },
    /**
     * Switch today's log between Taken and Skipped. Skipped clears taken_at;
     * Skipped to Taken sets taken_at to now. Setting the current status
     * changes nothing.
     * @param {string} logId
     * @param {"taken"|"skipped"} status
     * @returns {Promise<object>} the log
     */
    setStatus(logId, status) {
      return changeStatus(logId, status);
    },
    /**
     * Edit the taken time of today's taken log ("Edit time"). The new time
     * must be a valid instant on today and not later than now. The scheduled
     * time stays, so later interval doses chain from the new taken time.
     * @param {string} logId
     * @param {string} takenAt ISO string
     * @returns {Promise<object>} the updated log
     */
    async editTakenAt(logId, takenAt) {
      return mutate(async () => {
        await maybeReconcile();
        const now = clock();
        const log = await requireTodayLog(logId);
        if (log.status !== "taken") {
          fail("Only a taken dose has a taken time");
        }
        const value = normalizeTakenAt(takenAt);
        const valueMs = Date.parse(value);
        if (toZonedDateKey(valueMs, timeZone) !== log.scheduled_date) {
          fail("Taken time must be today");
        }
        if (valueMs > Date.parse(now)) {
          fail("Taken time cannot be in the future");
        }
        await doseLogs.updateStatus(logId, "taken", value, now);
        return doseLogs.getById(logId);
      });
    },

    /**
     * Set or clear the note of today's log. The note is trimmed; an empty or
     * null note is stored as null. Status and taken_at stay as they are.
     * @param {string} logId
     * @param {string|null} note
     * @returns {Promise<object>} the updated log
     */
    /**
     * Read one of today's logs, including its note, so the dose action sheet
     * can show the saved note. Rejects a missing log or a log from another day.
     * @param {string} logId
     * @returns {Promise<object>} the log
     */
    getLog(logId) {
      return requireTodayLog(logId);
    },
    async updateNote(logId, note) {
      if (note != null && typeof note !== "string") {
        fail("Note must be text");
      }
      return mutate(async () => {
        await maybeReconcile();
        const now = clock();
        await requireTodayLog(logId);
        const trimmed = typeof note === "string" ? note.trim() : "";
        await doseLogs.updateNote(logId, trimmed === "" ? null : trimmed, now);
        return doseLogs.getById(logId);
      });
    },
  };
}
