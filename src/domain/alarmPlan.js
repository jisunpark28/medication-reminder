import { CHANNEL_ID } from "../notifications/channel";
import { buildSlotsForDate } from "./reconcile";
import { parseTimeKey } from "./time";
import { toZonedDateKey } from "./zonedTime";

const TITLE = "Medication reminder";
const GENERIC_BODY = "Time to take your medication.";
const DELIVERY = "alarmClock";

function fail(message) {
  throw new Error(message);
}

function toMs(now) {
  const ms = now instanceof Date ? now.getTime() : now;
  if (typeof ms !== "number" || !Number.isFinite(ms)) {
    fail("Invalid now: expected a Date or epoch milliseconds");
  }
  return ms;
}

function assertTimeZone(timeZone) {
  if (typeof timeZone !== "string" || timeZone === "") {
    fail("timeZone is required");
  }
}

function label(entry) {
  return entry.dosage ? `${entry.name} ${entry.dosage}` : entry.name;
}

function compareText(a, b) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x < y) return -1;
  if (x > y) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function buildBody(entries, showMedNames) {
  if (!showMedNames) {
    return GENERIC_BODY;
  }
  const sorted = [...entries].sort(
    (a, b) => compareText(a.name, b.name) || compareText(a.medication_id, b.medication_id)
  );
  return `Time to take: ${sorted.map(label).join(", ")}`;
}

function uniqueMedicationIds(entries) {
  return [...new Set(entries.map((entry) => entry.medication_id))].sort(compareText);
}

/**
 * Identifier of the daily reminder for a time of day.
 * @param {string} time `HH:MM`
 * @returns {string} `dose-HH:MM`
 */
export function dailyAlarmId(time) {
  return `dose-${time}`;
}

/**
 * Identifier of a one-shot reminder for a later interval dose.
 * @param {string} medicationId
 * @param {string} dateKey `YYYY-MM-DD`
 * @param {number} doseIndex 2 or more
 * @returns {string} `dose-{medicationId}-{date}-{index}`
 */
export function oneShotAlarmId(medicationId, dateKey, doseIndex) {
  return `dose-${medicationId}-${dateKey}-${doseIndex}`;
}

/**
 * One-shot reminders for today's later doses (2+) of ONE interval schedule.
 * A dose gets a reminder only when its own log is missing, the previous dose
 * is logged (any status), and its due time is after `now`. Due times come from
 * buildSlotsForDate, so the Effective-From Rule and the 23:59 cut-off match
 * Today and reconciliation (taken dose: taken_at + interval; skipped or
 * missed: due time + interval; 00:00 or later is dropped).
 * Pure: no clock, no database. Today is the local date of `now` in `timeZone`.
 * @param {{ schedule: object, logs: object[], now: number|Date, timeZone: string,
 *   showMedNames?: boolean, channelId?: string }} input
 *   `schedule` is a v_active_schedules row; `logs` are dose_logs rows
 *   (rows of other medications or dates are ignored)
 * @returns {object[]} alarms with `kind: "oneShot"`, sorted by dose index
 */
export function buildIntervalOneShots({
  schedule,
  logs,
  now,
  timeZone,
  showMedNames = false,
  channelId = CHANNEL_ID,
}) {
  const nowMs = toMs(now);
  assertTimeZone(timeZone);
  if (schedule.schedule_type !== "interval") {
    return [];
  }
  const dateKey = toZonedDateKey(nowMs, timeZone);
  const logged = new Set(
    logs
      .filter(
        (log) =>
          log.medication_id === schedule.medication_id &&
          log.scheduled_date === dateKey &&
          log.dose_index != null
      )
      .map((log) => log.dose_index)
  );
  return buildSlotsForDate({ schedule, dateKey, logs, timeZone })
    .filter(
      (slot) =>
        slot.doseIndex >= 2 &&
        !logged.has(slot.doseIndex) &&
        logged.has(slot.doseIndex - 1) &&
        slot.instant > nowMs
    )
    .map((slot) => ({
      identifier: oneShotAlarmId(schedule.medication_id, dateKey, slot.doseIndex),
      kind: "oneShot",
      title: TITLE,
      body: buildBody([schedule], showMedNames),
      channelId,
      delivery: DELIVERY,
      trigger: { type: "date", date: slot.instant },
      data: { medicationIds: [schedule.medication_id] },
    }));
}

/**
 * Plan every alarm to schedule. Pure: `now` is an argument, there is no
 * database and no expo import.
 * - Daily: one alarm per unique time of day, `dose-HH:MM`, shared by all
 *   medications at that time (fixed times and interval dose 1). A daily
 *   trigger first fires at the next occurrence, so effective_from needs no
 *   check here; paused and deleted medications are already left out of the
 *   active view.
 * - One-shot: today's later interval doses, see buildIntervalOneShots.
 * - Lock screen: the title is generic. The body is generic unless
 *   `showMedNames` is true (AppSettings.show_med_name_on_lock_screen).
 * @param {{ schedules: object[], logs: object[], now: number|Date, timeZone: string,
 *   showMedNames?: boolean, channelId?: string }} input
 *   `schedules` are v_active_schedules rows; `logs` are today's dose_logs rows
 * @returns {{ identifier: string, kind: "daily"|"oneShot", title: string,
 *   body: string, channelId: string, delivery: "alarmClock",
 *   trigger: { type: "daily", hour: number, minute: number } | { type: "date", date: number },
 *   data: { medicationIds: string[] } }[]}
 *   daily alarms by time, then one-shots by due time
 */
export function buildAlarmPlan({
  schedules,
  logs,
  now,
  timeZone,
  showMedNames = false,
  channelId = CHANNEL_ID,
}) {
  const nowMs = toMs(now);
  assertTimeZone(timeZone);

  const byTime = new Map();
  for (const entry of schedules) {
    parseTimeKey(entry.time_of_day);
    if (!byTime.has(entry.time_of_day)) {
      byTime.set(entry.time_of_day, []);
    }
    byTime.get(entry.time_of_day).push(entry);
  }
  const daily = [...byTime.keys()].sort().map((time) => {
    const minutes = parseTimeKey(time);
    const entries = byTime.get(time);
    return {
      identifier: dailyAlarmId(time),
      kind: "daily",
      title: TITLE,
      body: buildBody(entries, showMedNames),
      channelId,
      delivery: DELIVERY,
      trigger: { type: "daily", hour: Math.floor(minutes / 60), minute: minutes % 60 },
      data: { medicationIds: uniqueMedicationIds(entries) },
    };
  });

  const oneShots = schedules
    .flatMap((schedule) =>
      buildIntervalOneShots({ schedule, logs, now: nowMs, timeZone, showMedNames, channelId })
    )
    .sort(
      (a, b) =>
        a.trigger.date - b.trigger.date || compareText(a.identifier, b.identifier)
    );

  return [...daily, ...oneShots];
}
