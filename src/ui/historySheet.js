// Draft rules and save decisions for the dose action sheet opened from the
// History screen (wireframe doc section 5.3, use cases Review history and
// Edit past record). No React and no expo imports, so it is tested in Jest.
//
// Today's record uses the same draft and the same check-in steps as the Today
// sheet (src/ui/doseActionSheet.js), so Clear record and later interval doses
// behave exactly as on Today.
//
// A past record can only become Taken or Skipped, never Missed, and cannot be
// cleared. Save plans ONE change that the history service writes without
// recomputing later doses or resyncing alarms. A past Missed record opens with
// no status chosen; choosing Taken starts the time at the scheduled time.

import { formatClockTime } from "../domain/time";
import { toZonedDateKey, toZonedTimeKey, zonedTimeToInstant } from "../domain/zonedTime";
import {
  createDoseSheetDraft,
  chooseDoseSheetStatus,
  setDoseSheetTime,
  setDoseSheetNote,
  planDoseSheetSave,
  planDoseSheetClear,
} from "./doseActionSheet";

export const CHOOSE_STATUS_MESSAGE = "Choose Taken or Skipped";
export const PAST_CLEAR_MESSAGE = "Clear record is not available for past dates";

function normalizeNote(note) {
  const trimmed = typeof note === "string" ? note.trim() : "";
  return trimmed === "" ? null : trimmed;
}

function withTime(draft, timeKey) {
  return { ...draft, timeKey, timeLabel: formatClockTime(timeKey) };
}

// The Today sheet draft works on a Today card. A History row is always a
// stored log, so it maps to a logged card.
function cardOf(log) {
  return {
    medicationId: log.medication_id,
    scheduleId: log.schedule_id,
    doseIndex: log.dose_index ?? null,
    name: log.medication_name_snapshot,
    time: log.scheduled_time,
    logId: log.id,
    takenAt: log.taken_at ?? null,
    state: log.status,
  };
}

/**
 * Draft shown when a History row is tapped.
 * @param {object} log a dose_logs row
 * @param {{ now: string, timeZone: string, today: string }} context
 */
export function createHistorySheetDraft(log, { now, timeZone, today }) {
  if (log.scheduled_date === today) {
    const draft = createDoseSheetDraft(cardOf(log), { now, timeZone, note: log.note ?? null });
    return { ...draft, isPast: false };
  }
  const status = log.status === "missed" ? null : log.status;
  const takenKey =
    log.status === "taken" && log.taken_at ? toZonedTimeKey(Date.parse(log.taken_at), timeZone) : log.scheduled_time;
  return {
    logId: log.id,
    name: log.medication_name_snapshot,
    doseLabel: log.dose_index != null ? "Dose " + log.dose_index : null,
    scheduledTime: log.scheduled_time,
    scheduledLabel: "Scheduled " + formatClockTime(log.scheduled_time),
    dateKey: log.scheduled_date,
    isPast: true,
    logged: true,
    originalStatus: log.status,
    originalTimeKey: log.status === "taken" ? takenKey : null,
    originalNote: normalizeNote(log.note),
    status,
    timeKey: takenKey,
    timeLabel: formatClockTime(takenKey),
    timeTouched: false,
    showTime: status === "taken",
    note: log.note ?? "",
    showClearRecord: false,
    canSave: status !== null,
    blockedMessage: null,
  };
}

/**
 * Choose Taken or Skipped. On a past record, Taken starts at the scheduled
 * time unless the record was already taken or the user picked a time.
 */
export function chooseHistorySheetStatus(draft, status, context) {
  if (!draft.isPast) {
    return { ...chooseDoseSheetStatus(draft, status, context), isPast: false };
  }
  if (status !== "taken" && status !== "skipped") {
    return draft;
  }
  let next = { ...draft, status, showTime: status === "taken", canSave: true };
  if (status === "taken" && !draft.timeTouched) {
    const start = draft.originalStatus === "taken" && draft.originalTimeKey
      ? draft.originalTimeKey
      : draft.scheduledTime;
    next = withTime(next, start);
  }
  return next;
}

export function setHistorySheetTime(draft, timeKey) {
  if (!draft.isPast) {
    return { ...setDoseSheetTime(draft, timeKey), isPast: false };
  }
  return { ...withTime(draft, timeKey), timeTouched: true };
}

export function setHistorySheetNote(draft, note) {
  if (!draft.isPast) {
    return { ...setDoseSheetNote(draft, note), isPast: false };
  }
  return { ...draft, note };
}

// A past taken time must fall on the record's own date and not be later than now.
function checkPastTime(draft, now, timeZone) {
  const instant = zonedTimeToInstant(draft.dateKey, draft.timeKey, timeZone);
  if (toZonedDateKey(instant, timeZone) !== draft.dateKey) {
    return "Taken time must be on the record's date";
  }
  if (instant > Date.parse(now)) {
    return "Taken time cannot be in the future";
  }
  return null;
}

/**
 * Decide what Save does.
 * @returns {{ ok: true, kind: "today", steps: object[] }
 *   | { ok: true, kind: "past", change: { logId: string, status: "taken"|"skipped", takenAt: string|null, note: string|null } }
 *   | { ok: false, error: string }}
 */
export function planHistorySheetSave(draft, { now, timeZone }) {
  if (!draft.isPast) {
    const plan = planDoseSheetSave(draft, { now, timeZone });
    return plan.ok ? { ...plan, kind: "today" } : plan;
  }
  if (draft.status !== "taken" && draft.status !== "skipped") {
    return { ok: false, error: CHOOSE_STATUS_MESSAGE };
  }
  let takenAt = null;
  if (draft.status === "taken") {
    const error = checkPastTime(draft, now, timeZone);
    if (error) {
      return { ok: false, error };
    }
    takenAt = new Date(zonedTimeToInstant(draft.dateKey, draft.timeKey, timeZone)).toISOString();
  }
  return {
    ok: true,
    kind: "past",
    change: { logId: draft.logId, status: draft.status, takenAt, note: normalizeNote(draft.note) },
  };
}

/**
 * Clear record deletes today's log through the check-in service. It is not
 * available for past dates.
 */
export function planHistorySheetClear(draft) {
  if (draft.isPast) {
    return { ok: false, error: PAST_CLEAR_MESSAGE };
  }
  const plan = planDoseSheetClear(draft);
  return plan.ok ? { ...plan, kind: "today" } : plan;
}
