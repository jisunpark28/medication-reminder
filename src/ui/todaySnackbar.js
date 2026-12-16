// Pure logic for the Undo snackbar and "Log all as taken" on the Today screen
// (wireframe 04, wireframe doc sections 4 and 5.2). No React and no expo
// imports, so it is tested in Jest.

import { formatClockTime } from "../domain/time";
import { toZonedTimeKey } from "../domain/zonedTime";

// The wireframe doc asks for 6 to 8 seconds. 7 seconds is in the middle.
export const SNACKBAR_DURATION_MS = 7000;

const SEPARATOR = " · ";

// "8:05 AM" in the app time zone, the 12-hour format the whole app shows.
function clockOf(takenAt, timeZone) {
  return formatClockTime(toZonedTimeKey(Date.parse(takenAt), timeZone));
}

/**
 * Snackbar after one Take: "Taken at 8:05 AM · Edit time · Undo".
 * @param {{ logId: string, takenAt: string, timeZone: string }} input
 */
export function buildTakeSnackbar({ logId, takenAt, timeZone }) {
  return {
    kind: "single",
    message: "Taken at " + clockOf(takenAt, timeZone),
    showEditTime: true,
    logIds: [logId],
  };
}

/**
 * Snackbar after "Log all as taken": "2 doses taken at 8:05 AM · Undo".
 * logIds are only the logs created by that action, so Undo reverts only them.
 * @param {{ logIds: string[], takenAt: string, timeZone: string }} input
 */
export function buildLogAllSnackbar({ logIds, takenAt, timeZone }) {
  const noun = logIds.length === 1 ? "dose" : "doses";
  return {
    kind: "group",
    message: logIds.length + " " + noun + " taken at " + clockOf(takenAt, timeZone),
    showEditTime: false,
    logIds: [...logIds],
  };
}

/**
 * The full snackbar text, as the wireframe doc writes it.
 * @param {{ message: string, showEditTime: boolean }} snackbar
 */
export function formatSnackbarText(snackbar) {
  const parts = [snackbar.message];
  if (snackbar.showEditTime) {
    parts.push("Edit time");
  }
  parts.push("Undo");
  return parts.join(SEPARATOR);
}

// A dose that "Log all as taken" may log: not logged yet, and Take would
// allow it now (due now or overdue). Upcoming doses have no Take button, and
// a pending interval dose waits for the previous dose.
function isLoggableNow(item) {
  return item.state === "due-now" || item.state === "overdue";
}

/**
 * Slots of one time group that "Log all as taken" logs now, as take() slots.
 * @param {{ time: string, items: object[] }} group one group from buildTodayView
 * @returns {{ medicationId: string, scheduleId: string, doseIndex?: number }[]}
 */
export function selectLogAllSlots(group) {
  return group.items.filter(isLoggableNow).map((item) => {
    const slot = { medicationId: item.medicationId, scheduleId: item.scheduleId };
    if (item.doseIndex != null) {
      slot.doseIndex = item.doseIndex;
    }
    return slot;
  });
}

/**
 * A group shows "Log all as taken" when it has at least one dose Take can log now.
 * @param {{ time: string, items: object[] }} group
 */
export function canLogAllInGroup(group) {
  return group.items.some(isLoggableNow);
}
