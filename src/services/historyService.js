import { addDays } from "../domain/reconcile";
import { buildHistoryScreen, startOfWeek } from "../domain/historyView";
import { toZonedDateKey } from "../domain/zonedTime";

function fail(message) {
  throw new Error(message);
}

/**
 * History (wireframes 12 and 13): weekly and daily dose records, and edits of
 * past records.
 *
 * Reading reconciles past unlogged slots first, so days that ended while the
 * app was closed show as Missed.
 *
 * savePastRecord changes ONE past record to taken or skipped, with its taken
 * time and note, in one transaction. It never recomputes later doses, never
 * inserts or deletes logs, and never resyncs alarms (use case Edit past
 * record). Today's records are changed only through the check-in service,
 * which keeps today's interval doses and alarms in step.
 * @param {{ db: ReturnType<import("../db/adapters").createExpoAdapter>,
 *   doseLogs: ReturnType<import("../repositories/doseLogRepository").createDoseLogRepository>,
 *   clock?: () => string, timeZone?: string,
 *   reconciler?: { reconcile: () => Promise<unknown> } }} deps
 */
export function createHistoryService({
  db,
  doseLogs,
  clock = () => new Date().toISOString(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  reconciler,
}) {
  async function earliestDate() {
    const row = await db.get("SELECT MIN(scheduled_date) AS earliest FROM dose_logs");
    return row?.earliest ?? null;
  }

  function normalizeTakenAt(value) {
    const ms = typeof value === "string" ? Date.parse(value) : NaN;
    if (!Number.isFinite(ms)) {
      fail("A taken record needs a taken time");
    }
    return new Date(ms).toISOString();
  }

  return {
    /**
     * Screen model for one week. Defaults to the current week with today
     * selected. A future week is clamped to the current week, and a week
     * before the earliest record's week is clamped to that week.
     * @param {{ weekStart?: string, selectedDate?: string }} [request]
     */
    async getHistory({ weekStart, selectedDate } = {}) {
      if (reconciler) {
        await reconciler.reconcile();
      }
      const now = clock();
      const today = toZonedDateKey(Date.parse(now), timeZone);
      const earliest = await earliestDate();
      const currentWeek = startOfWeek(today);

      let start = startOfWeek(weekStart ?? today);
      let selected = selectedDate ?? (weekStart ? start : today);
      if (start > currentWeek) {
        start = currentWeek;
        selected = today;
      }
      if (earliest && start < startOfWeek(earliest)) {
        start = startOfWeek(earliest);
        selected = earliest;
      }
      if (selected < start || selected > addDays(start, 6)) {
        selected = start;
      }
      if (selected > today) {
        selected = today;
      }

      const weekLogs = await doseLogs.listByDateRange(start, addDays(start, 6));
      return buildHistoryScreen({
        weekStart: start,
        selectedDate: selected,
        today,
        earliestDate: earliest,
        weekLogs,
        timeZone,
      });
    },

    /**
     * Read one stored record, including its note, for the History sheet.
     * @param {string} logId
     */
    async getLog(logId) {
      const log = await doseLogs.getById(logId);
      if (!log) {
        fail("Dose record not found");
      }
      return log;
    },

    /**
     * Change a past record to taken or skipped. Skipped clears taken_at.
     * Taken needs a taken time on the record's date, not later than now.
     * The note is trimmed; empty becomes null. Later doses and alarms are
     * not touched.
     * @param {{ logId: string, status: "taken"|"skipped", takenAt: string|null, note: string|null }} change
     * @returns {Promise<object>} the updated record
     */
    async savePastRecord({ logId, status, takenAt, note }) {
      if (status !== "taken" && status !== "skipped") {
        fail("A past record can only be changed to taken or skipped");
      }
      return db.transaction(async () => {
        const now = clock();
        const today = toZonedDateKey(Date.parse(now), timeZone);
        const log = await doseLogs.getById(logId);
        if (!log) {
          fail("Dose record not found");
        }
        if (log.scheduled_date >= today) {
          fail("Today's records are changed through check-in");
        }
        let value = null;
        if (status === "taken") {
          value = normalizeTakenAt(takenAt);
          const valueMs = Date.parse(value);
          if (toZonedDateKey(valueMs, timeZone) !== log.scheduled_date) {
            fail("Taken time must be on the record's date");
          }
          if (valueMs > Date.parse(now)) {
            fail("Taken time cannot be in the future");
          }
        }
        await doseLogs.updateStatus(logId, status, value, now);
        const trimmed = typeof note === "string" ? note.trim() : "";
        await doseLogs.updateNote(logId, trimmed === "" ? null : trimmed, now);
        return doseLogs.getById(logId);
      });
    },
  };
}
