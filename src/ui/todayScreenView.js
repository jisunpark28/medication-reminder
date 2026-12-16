// Pure display logic for the Today screen (wireframes 02 to 06).
// It turns the buildTodayView result into the pill, date, group titles, and
// dose cards the screen draws. No React and no expo imports, so it is tested
// in Jest.

import { formatClockTime, parseTimeKey } from "../domain/time";
import { canLogAllInGroup } from "./todaySnackbar";

// Header pill per day status (wireframes 02 to 06). Tones use the design tokens.
const STATUS_PILLS = {
  empty: { label: "Today", tone: "teal" },
  "on-track": { label: "On Track", tone: "teal" },
  "due-now": { label: "Due Now", tone: "teal" },
  overdue: { label: "Overdue", tone: "amber" },
  "all-done": { label: "All Done", tone: "green" },
};

const FORM_LABELS = {
  tablet: "Tablet",
  capsule: "Capsule",
  syrup: "Syrup",
  bundle: "Bundle",
  sachet: "Sachet",
  pen: "Pen",
};

export const ALL_DONE_TEXT = "All doses logged today";

/**
 * @param {string} status day status from buildTodayView
 * @returns {{ label: string, tone: "teal"|"amber"|"green" }}
 */
export function getStatusPill(status) {
  return STATUS_PILLS[status] ?? STATUS_PILLS.empty;
}

/**
 * "2026-11-26" -> "Thu, Nov 26". The key is already a local calendar date, so
 * it is formatted in UTC and never shifts with the device time zone.
 * @param {string} dateKey YYYY-MM-DD
 */
export function formatTodayDate(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const noon = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(noon);
}

function dayPeriod(timeKey) {
  const hour = Math.floor(parseTimeKey(timeKey) / 60);
  if (hour < 5) return "Night";
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  if (hour < 21) return "Evening";
  return "Night";
}

/**
 * Title of one time group: "08:00" -> "8:00 AM · Morning".
 * Morning 05:00-11:59, Afternoon 12:00-16:59, Evening 17:00-20:59, Night otherwise.
 */
export function formatGroupTitle(timeKey) {
  return formatClockTime(timeKey) + " · " + dayPeriod(timeKey);
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * One dose card.
 * action: "take" (enabled Take), "take-disabled" (pending interval dose),
 * "taken" (check stamp), or "none" (status text only).
 * @param {object} item one item from buildTodayView
 */
export function toTodayDoseCard(item) {
  const form = item.form ?? "tablet";
  const formLabel = FORM_LABELS[form] ?? capitalize(form);
  const card = {
    key: [item.medicationId, item.scheduleId ?? "-", item.doseIndex ?? item.time].join("|"),
    medicationId: item.medicationId,
    scheduleId: item.scheduleId,
    doseIndex: item.doseIndex ?? null,
    name: item.name,
    detail: item.dosage ? item.dosage + " · " + formLabel : formLabel,
    form,
    doseLabel: item.doseIndex != null ? "Dose " + item.doseIndex : null,
    // Step 5: the dose action sheet needs the scheduled time and the log.
    time: item.time,
    logId: item.logId ?? null,
    takenAt: item.takenAt ?? null,
    state: item.state,
    action: "none",
    statusText: null,
    showOverdueChip: false,
  };
  switch (item.state) {
    case "due-now":
      card.action = "take";
      break;
    case "overdue":
      card.action = "take";
      card.showOverdueChip = true;
      break;
    case "upcoming":
      card.statusText = "Upcoming · " + formatClockTime(item.time);
      break;
    case "pending":
      card.action = "take-disabled";
      card.statusText = "Pending - after dose " + item.pendingAfter;
      break;
    case "taken":
      card.action = "taken";
      break;
    case "skipped":
      card.statusText = "Skipped";
      break;
    case "missed":
      card.statusText = "Missed";
      break;
    default:
      break;
  }
  return card;
}

/**
 * Whole screen model.
 * mode: "empty" (no medications, wireframe 02), "no-doses" (medications exist
 * but nothing is on Today), or "list".
 * @param {{ view: ReturnType<import("../domain/todayView").buildTodayView>, hasMedications: boolean }} input
 */
export function toTodayScreen({ view, hasMedications }) {
  const groups = view.groups.map((group) => ({
    time: group.time,
    title: formatGroupTitle(group.time),
    // "Log all as taken" shows when the group has a dose Take can log now.
    showLogAll: canLogAllInGroup(group),
    cards: group.items.map(toTodayDoseCard),
  }));
  let mode = "list";
  if (groups.length === 0) {
    mode = hasMedications ? "no-doses" : "empty";
  }
  return {
    mode,
    dateKey: view.dateKey,
    dateLabel: formatTodayDate(view.dateKey),
    status: view.status,
    pill: getStatusPill(mode === "empty" ? "empty" : view.status),
    groups,
    showAllDone: view.status === "all-done",
    allDoneText: ALL_DONE_TEXT,
  };
}
