import { toZonedDateKey, toZonedTimeKey, zonedTimeToInstant } from "./zonedTime";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Add days to a `YYYY-MM-DD` date key (calendar arithmetic, no time zone).
 * @param {string} dateKey
 * @param {number} days may be negative
 * @returns {string}
 */
export function addDays(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day) + days * DAY_MS);
  return date.toISOString().slice(0, 10);
}

/**
 * Date keys from the day after `afterDateKey` through `throughDateKey`.
 * Empty when `throughDateKey` is not later.
 * @param {string} afterDateKey exclusive start
 * @param {string} throughDateKey inclusive end
 * @returns {string[]}
 */
export function listDateKeys(afterDateKey, throughDateKey) {
  const keys = [];
  for (let key = addDays(afterDateKey, 1); key <= throughDateKey; key = addDays(key, 1)) {
    keys.push(key);
  }
  return keys;
}

/**
 * Identity of a slot. Fixed slots are keyed by medication, date and time;
 * interval slots by medication, date and dose index (computed times can move).
 * Works for slots (`medicationId`, `dateKey`, `time`, `doseIndex`) and for
 * dose_logs rows (`medication_id`, `scheduled_date`, `scheduled_time`, `dose_index`).
 * @param {object} slotOrLog
 * @returns {string}
 */
export function slotKey(slotOrLog) {
  const medicationId = slotOrLog.medicationId ?? slotOrLog.medication_id;
  const dateKey = slotOrLog.dateKey ?? slotOrLog.scheduled_date;
  const doseIndex = slotOrLog.doseIndex ?? slotOrLog.dose_index;
  if (doseIndex != null) {
    return `${medicationId}|${dateKey}|dose|${doseIndex}`;
  }
  return `${medicationId}|${dateKey}|time|${slotOrLog.time ?? slotOrLog.scheduled_time}`;
}

/**
 * Expected slots of one schedule row (a v_active_schedules row) on one past
 * local date. Pure: no database, no clock.
 * - Effective-From Rule: nothing is expected if dose 1 (or the fixed time)
 *   is earlier than `schedule_effective_from`.
 * - Interval: dose 1 is the anchor time. Dose k is the previous dose's
 *   taken_at + interval if it was taken, else the previous due time + interval
 *   (previous due time = anchor + (k-1) x interval when nothing is logged).
 *   Logged doses keep their stored time. A dose due after 23:59 is dropped.
 * - Times are absolute instants, so DST shifts are handled by zonedTime.js.
 * @param {{ schedule: object, dateKey: string, logs: object[], timeZone: string }} input
 *   `logs` are the dose_logs rows of that date (other medications are ignored)
 * @returns {{ medicationId: string, scheduleId: string, dateKey: string,
 *   time: string, doseIndex: number|null, instant: number }[]}
 */
export function buildSlotsForDate({ schedule, dateKey, logs, timeZone }) {
  const effectiveFrom = Date.parse(schedule.schedule_effective_from);
  const anchor = zonedTimeToInstant(dateKey, schedule.time_of_day, timeZone);
  if (anchor < effectiveFrom) {
    return [];
  }
  const base = {
    medicationId: schedule.medication_id,
    scheduleId: schedule.schedule_id,
    dateKey,
  };
  if (schedule.schedule_type !== "interval") {
    return [{ ...base, time: schedule.time_of_day, doseIndex: null, instant: anchor }];
  }

  const byIndex = new Map(
    logs
      .filter(
        (log) =>
          log.medication_id === schedule.medication_id &&
          log.scheduled_date === dateKey &&
          log.dose_index != null
      )
      .map((log) => [log.dose_index, log])
  );
  const intervalMs = schedule.interval_minutes * MINUTE_MS;
  const slots = [];
  let previousLog = null;
  let previousDue = anchor;
  for (let doseIndex = 1; doseIndex <= schedule.doses_per_day; doseIndex += 1) {
    const log = byIndex.get(doseIndex) ?? null;
    let due;
    if (doseIndex === 1) {
      due = anchor;
    } else if (previousLog?.status === "taken" && previousLog.taken_at) {
      due = Date.parse(previousLog.taken_at) + intervalMs;
    } else {
      due = previousDue + intervalMs;
    }
    if (log) {
      due = zonedTimeToInstant(dateKey, log.scheduled_time, timeZone);
    } else if (toZonedDateKey(due, timeZone) !== dateKey) {
      break; // after 23:59: dropped, and so is every later dose
    }
    slots.push({ ...base, time: toZonedTimeKey(due, timeZone), doseIndex, instant: due });
    previousLog = log;
    previousDue = due;
  }
  return slots;
}

/**
 * Expected slots - already logged slots - slots that are not past yet.
 * A slot is past when its instant is before `now`.
 * @param {{ instant: number }[]} expectedSlots from buildSlotsForDate
 * @param {object[]} existingLogs dose_logs rows (any status counts as logged)
 * @param {number|Date} now
 * @returns {object[]} the slots that need a missed log
 */
export function findMissingSlots(expectedSlots, existingLogs, now) {
  const nowMs = now instanceof Date ? now.getTime() : now;
  const logged = new Set(existingLogs.map(slotKey));
  return expectedSlots.filter((slot) => slot.instant < nowMs && !logged.has(slotKey(slot)));
}
