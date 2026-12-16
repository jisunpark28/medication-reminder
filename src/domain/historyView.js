// Pure view logic for the History screen (wireframes 12 empty and 13 weekly
// and daily log, wireframe doc section 5.5). Week navigation, day selection,
// day dots, and the rows of the selected day. No React and no expo imports,
// so it is tested in Jest.
//
// Dates are local calendar keys "YYYY-MM-DD". The week starts on Monday.
// Names and dosages come from the snapshots saved on each dose log.

import { addDays } from "./reconcile";
import { formatClockTime } from "./time";
import { toZonedTimeKey } from "./zonedTime";

export { addDays };

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const EMPTY_TITLE = "No dose history yet";
export const EMPTY_HELPER = "Your taken, skipped, and missed doses will appear here.";
export const NO_RECORDS_TEXT = "No dose records for this day";

function utcNoon(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function formatUtc(dateKey, options) {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(utcNoon(dateKey));
}

/**
 * Monday of the week that contains `dateKey`. A Sunday belongs to the week
 * that started six days earlier.
 * @param {string} dateKey YYYY-MM-DD
 * @returns {string}
 */
export function startOfWeek(dateKey) {
  const weekday = utcNoon(dateKey).getUTCDay(); // 0 = Sunday
  return addDays(dateKey, -((weekday + 6) % 7));
}

function monthDay(dateKey) {
  return formatUtc(dateKey, { month: "short", day: "numeric" });
}

/**
 * Week range label, for example "Oct 26 - Nov 1". The wireframe draws an en
 * dash; the app text uses a plain hyphen.
 * @param {string} weekStart Monday
 */
export function formatWeekRange(weekStart) {
  return monthDay(weekStart) + " - " + monthDay(addDays(weekStart, 6));
}

/**
 * Heading of the selected day, for example "Wednesday, Oct 28".
 * @param {string} dateKey
 */
export function formatDayHeading(dateKey) {
  return formatUtc(dateKey, { weekday: "long", month: "short", day: "numeric" });
}

/**
 * Which week arrows are enabled. Future weeks cannot be opened, so Next is
 * off on the week of today. Earlier weeks stop at the week of the earliest
 * record. With no record at all, both arrows are off.
 * @param {{ weekStart: string, today: string, earliestDate: string|null }} input
 */
export function getWeekNavigation({ weekStart, today, earliestDate }) {
  if (!earliestDate) {
    return { canGoPrevious: false, canGoNext: false };
  }
  return {
    canGoPrevious: weekStart > startOfWeek(earliestDate),
    canGoNext: weekStart < startOfWeek(today),
  };
}

/**
 * Move `weeks` weeks (-1 or +1) and keep the same weekday selected. If that
 * day is after today, today is selected instead.
 */
export function shiftWeekSelection({ weekStart, selectedDate, weeks, today }) {
  const nextStart = addDays(weekStart, weeks * 7);
  const offset = Math.round((utcNoon(selectedDate) - utcNoon(weekStart)) / DAY_MS);
  let nextSelected = addDays(nextStart, Math.min(Math.max(offset, 0), 6));
  if (nextSelected > today) {
    nextSelected = today;
  }
  return { weekStart: nextStart, selectedDate: nextSelected };
}

/**
 * Status dot under one day of the strip:
 * - "future": a day after today (light dot)
 * - null: today or a past day without records (no dot)
 * - "missed" (orange): at least one missed record
 * - "taken" (green): every record taken
 * - "skipped" (grey): otherwise, at least one skipped and none missed
 * @param {{ dateKey: string, today: string, logs: object[] }} input
 * @returns {"future"|"missed"|"taken"|"skipped"|null}
 */
export function getDayDot({ dateKey, today, logs }) {
  if (dateKey > today) {
    return "future";
  }
  if (!logs || logs.length === 0) {
    return null;
  }
  if (logs.some((item) => item.status === "missed")) {
    return "missed";
  }
  if (logs.every((item) => item.status === "taken")) {
    return "taken";
  }
  return "skipped";
}

const BADGES = {
  taken: { badge: "Taken", tone: "taken" },
  skipped: { badge: "Skipped", tone: "skipped" },
  missed: { badge: "Missed", tone: "missed" },
};

/**
 * One row of the selected day. The scheduled time uses the app-wide 12-hour
 * clock ("8:00 AM"), and the taken time is shown in the app time zone.
 * @param {object} log a dose_logs row
 * @param {{ timeZone: string }} context
 */
export function toHistoryRow(log, { timeZone }) {
  let detail;
  if (log.status === "taken") {
    detail = "Taken at " + formatClockTime(toZonedTimeKey(Date.parse(log.taken_at), timeZone));
  } else if (log.status === "skipped") {
    detail = "Skipped";
  } else {
    detail = "Not logged";
  }
  const badge = BADGES[log.status] ?? BADGES.missed;
  return {
    id: log.id,
    scheduledDate: log.scheduled_date,
    status: log.status,
    title: formatClockTime(log.scheduled_time) + " \u00b7 " + log.medication_name_snapshot,
    doseLabel: log.dose_index != null ? "Dose " + log.dose_index : null,
    dosage: log.dosage_snapshot ?? null,
    detail,
    note: log.note ?? null,
    badge: badge.badge,
    tone: badge.tone,
  };
}

function byTime(a, b) {
  if (a.scheduled_time !== b.scheduled_time) {
    return a.scheduled_time < b.scheduled_time ? -1 : 1;
  }
  return (a.dose_index ?? 0) - (b.dose_index ?? 0);
}

/**
 * Whole History screen model.
 * mode: "empty" (no dose record at all, wireframe 12) or "week" (wireframe 13).
 * @param {{ weekStart: string, selectedDate: string, today: string,
 *   earliestDate: string|null, weekLogs: object[], timeZone: string }} input
 *   weekLogs are the dose logs from weekStart through weekStart + 6 days.
 */
export function buildHistoryScreen({ weekStart, selectedDate, today, earliestDate, weekLogs, timeZone }) {
  const empty = !earliestDate;
  const days = [];
  for (let index = 0; index < 7; index += 1) {
    const dateKey = addDays(weekStart, index);
    const logs = weekLogs.filter((item) => item.scheduled_date === dateKey);
    days.push({
      dateKey,
      weekday: WEEKDAYS[index],
      dayNumber: Number(dateKey.slice(8, 10)),
      isToday: dateKey === today,
      isFuture: dateKey > today,
      selected: dateKey === selectedDate,
      dot: empty ? null : getDayDot({ dateKey, today, logs }),
    });
  }
  const rows = empty
    ? []
    : weekLogs
        .filter((item) => item.scheduled_date === selectedDate)
        .sort(byTime)
        .map((item) => toHistoryRow(item, { timeZone }));
  return {
    mode: empty ? "empty" : "week",
    weekStart,
    selectedDate,
    today,
    rangeLabel: formatWeekRange(weekStart),
    ...getWeekNavigation({ weekStart, today, earliestDate }),
    days,
    dayHeading: formatDayHeading(selectedDate),
    selectedIsToday: selectedDate === today,
    rows,
    noRecordsText: !empty && rows.length === 0 ? NO_RECORDS_TEXT : null,
    emptyTitle: EMPTY_TITLE,
    emptyHelper: EMPTY_HELPER,
  };
}
