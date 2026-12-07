import { addDays, buildSlotsForDate, findMissingSlots, listDateKeys } from "../domain/reconcile";
import { toZonedDateKey } from "../domain/zonedTime";

/**
 * Fills past slots that have no dose log with status 'missed'.
 * Scans (last_reconciled_date, yesterday] in one transaction. Today is never
 * reconciled: today's past slots stay Overdue until midnight. A NULL
 * last_reconciled_date is set to yesterday without backfilling older days.
 * Idempotent: createIfAbsent is INSERT OR IGNORE on the slot's unique index.
 * medicationService mutations (create, update, delete, pause or resume)
 * call reconcileInTransaction() first, inside the same transaction, when a
 * reconciler is passed.
 * @param {{ db: ReturnType<import("../db/adapters").createExpoAdapter>,
 *   schedules: ReturnType<import("../repositories/scheduleRepository").createScheduleRepository>,
 *   doseLogs: ReturnType<import("../repositories/doseLogRepository").createDoseLogRepository>,
 *   settings: ReturnType<import("../repositories/settingsRepository").createSettingsRepository>,
 *   newId: () => string, clock?: () => string, timeZone?: string }} deps
 *   `clock` returns an ISO string; `timeZone` is an IANA name stored in each log's tz.
 */
export function createDoseReconciler({
  db,
  schedules,
  doseLogs,
  settings,
  newId,
  clock = () => new Date().toISOString(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}) {
  if (typeof newId !== "function") {
    throw new Error("newId is required");
  }

  // The reconcile work. It does not open a transaction: reconcile() wraps it in
  // one, and medicationService runs it inside its own.
  async function run() {
    const nowIso = clock();
    const nowMs = Date.parse(nowIso);
    const yesterday = addDays(toZonedDateKey(nowMs, timeZone), -1);
    const last = await settings.getLastReconciledDate();

    if (last === null) {
      await settings.setLastReconciledDate(yesterday, nowIso);
      return { from: null, to: yesterday, inserted: 0 };
    }
    const dateKeys = listDateKeys(last, yesterday);
    if (dateKeys.length === 0) {
      return { from: null, to: yesterday, inserted: 0 };
    }

    const entries = await schedules.listActiveView();
    const byScheduleId = new Map(entries.map((entry) => [entry.schedule_id, entry]));
    const logs = await doseLogs.listByDateRange(dateKeys[0], yesterday);
    let inserted = 0;
    for (const dateKey of dateKeys) {
      const dayLogs = logs.filter((log) => log.scheduled_date === dateKey);
      const expected = entries.flatMap((schedule) =>
        buildSlotsForDate({ schedule, dateKey, logs: dayLogs, timeZone })
      );
      for (const slot of findMissingSlots(expected, dayLogs, nowMs)) {
        const entry = byScheduleId.get(slot.scheduleId);
        const created = await doseLogs.createIfAbsent({
          id: newId(),
          medication: { id: entry.medication_id, name: entry.name, dosage: entry.dosage },
          schedule_id: slot.scheduleId,
          scheduled_date: slot.dateKey,
          scheduled_time: slot.time,
          tz: timeZone,
          dose_index: slot.doseIndex,
          status: "missed",
          now: nowIso,
        });
        if (created) inserted += 1;
      }
    }
    await settings.setLastReconciledDate(yesterday, nowIso);
    return { from: dateKeys[0], to: yesterday, inserted };
  }

  return {
    /**
     * Reconcile past days in its own transaction. Use it when no transaction is
     * open (app start). `from` is the first scanned date (null if no day was
     * scanned), `to` is yesterday, `inserted` is the number of new missed logs.
     * @returns {Promise<{ from: string|null, to: string, inserted: number }>}
     */
    async reconcile() {
      return db.transaction(run);
    },

    /**
     * Reconcile past days inside the CALLER's transaction. It opens none, because
     * SQLite cannot start a transaction inside a transaction. medicationService
     * calls this, so a mutation and its reconcile commit or roll back together.
     * @returns {Promise<{ from: string|null, to: string, inserted: number }>}
     */
    async reconcileInTransaction() {
      return run();
    },
  };
}