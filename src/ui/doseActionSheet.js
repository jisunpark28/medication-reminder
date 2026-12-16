// Pure draft rules and save decisions for the dose action bottom sheet
// (wireframe 07, wireframe doc section 5.3). No React and no expo imports,
// so it is tested in Jest.
//
// The sheet edits a draft. Cancel throws the draft away. Save turns the draft
// into a list of check-in service calls ("steps"), which the Today screen runs
// in order. The service recomputes later interval doses and alarms after each
// change, so the sheet does not repeat that.
//
// Steps:
// - { type: "take" | "skip", slot } creates today's log for an unlogged dose.
// - { type: "setStatus", logId, status } switches a logged dose.
// - { type: "editTakenAt", logId?, takenAt } changes the taken time. Without
//   logId it uses the log that "take" or "setStatus" just made.
// - { type: "updateNote", logId?, note } sets or clears the note.
// - { type: "clearRecord", logId } deletes today's log.

import { formatClockTime } from "../domain/time";
import { toZonedDateKey, toZonedTimeKey, zonedTimeToInstant } from "../domain/zonedTime";

export const PENDING_MESSAGE = "Previous dose is not logged yet";

function slotOf(card) {
  const slot = { medicationId: card.medicationId, scheduleId: card.scheduleId };
  if (card.doseIndex != null) {
    slot.doseIndex = card.doseIndex;
  }
  return slot;
}

function minuteOf(iso, timeZone) {
  return toZonedTimeKey(Date.parse(iso), timeZone);
}

function withTime(draft, timeKey) {
  return { ...draft, timeKey, timeLabel: formatClockTime(timeKey) };
}

function normalizeNote(note) {
  const trimmed = typeof note === "string" ? note.trim() : "";
  return trimmed === "" ? null : trimmed;
}

/**
 * Draft shown when the sheet opens for one Today dose card.
 * An unlogged dose starts as Taken at the current time. A logged dose starts
 * with its saved status, taken time, and note. Clear record shows only when
 * the dose already has a log. A pending interval dose can open, but Save is
 * blocked, like its disabled Take button.
 * @param {object} card one card from toTodayDoseCard, with time, logId, takenAt
 * @param {{ now: string, timeZone: string, note?: string|null }} context
 *   now is an ISO string; note is the saved note of the log, if any
 */
export function createDoseSheetDraft(card, { now, timeZone, note = null }) {
  const logged = card.logId != null;
  const status = logged && card.state === "skipped" ? "skipped" : "taken";
  const nowKey = minuteOf(now, timeZone);
  const takenKey = logged && card.takenAt ? minuteOf(card.takenAt, timeZone) : null;
  const pending = !logged && card.state === "pending";
  const draft = {
    slot: slotOf(card),
    name: card.name,
    doseLabel: card.doseIndex != null ? "Dose " + card.doseIndex : null,
    scheduledTime: card.time,
    scheduledLabel: "Scheduled " + formatClockTime(card.time),
    dateKey: toZonedDateKey(Date.parse(now), timeZone),
    logged,
    logId: logged ? card.logId : null,
    originalStatus: logged ? card.state : null,
    originalTimeKey: takenKey,
    originalNote: logged ? normalizeNote(note) : null,
    status,
    timeKey: nowKey,
    timeLabel: formatClockTime(nowKey),
    timeTouched: false,
    showTime: status === "taken",
    note: logged && note != null ? note : "",
    showClearRecord: logged,
    canSave: !pending,
    blockedMessage: pending ? PENDING_MESSAGE : null,
  };
  return takenKey ? withTime(draft, takenKey) : draft;
}

/**
 * Choose Taken or Skipped in the segmented control. Skipped hides the intake
 * time. Choosing Taken on a dose that was not taken starts the time at now,
 * unless the user already picked a time.
 * @param {object} draft
 * @param {"taken"|"skipped"} status
 * @param {{ now: string, timeZone: string }} context
 */
export function chooseDoseSheetStatus(draft, status, { now, timeZone }) {
  if (status !== "taken" && status !== "skipped") {
    return draft;
  }
  let next = { ...draft, status, showTime: status === "taken" };
  if (status === "taken" && !draft.timeTouched) {
    const start = draft.originalStatus === "taken" && draft.originalTimeKey
      ? draft.originalTimeKey
      : minuteOf(now, timeZone);
    next = withTime(next, start);
  }
  return next;
}

/**
 * The user picked an intake time, "HH:MM".
 */
export function setDoseSheetTime(draft, timeKey) {
  return { ...withTime(draft, timeKey), timeTouched: true };
}

/**
 * The user typed in the note field. The text is kept as typed until Save.
 */
export function setDoseSheetNote(draft, note) {
  return { ...draft, note };
}

// Check the chosen intake time like editTakenAt does: it must be on today
// and not later than now. Returns an error message or null.
function checkTime(draft, now, timeZone) {
  const instant = zonedTimeToInstant(draft.dateKey, draft.timeKey, timeZone);
  if (toZonedDateKey(instant, timeZone) !== toZonedDateKey(Date.parse(now), timeZone)) {
    return "Taken time must be today";
  }
  if (instant > Date.parse(now)) {
    return "Taken time cannot be in the future";
  }
  return null;
}

/**
 * Decide what Save does.
 * @returns {{ ok: true, steps: object[] } | { ok: false, error: string }}
 */
export function planDoseSheetSave(draft, { now, timeZone }) {
  if (!draft.canSave) {
    return { ok: false, error: draft.blockedMessage };
  }
  const wantsTaken = draft.status === "taken";
  if (wantsTaken) {
    const error = checkTime(draft, now, timeZone);
    if (error) {
      return { ok: false, error };
    }
  }
  const chosenAt = new Date(zonedTimeToInstant(draft.dateKey, draft.timeKey, timeZone)).toISOString();
  const nowKey = minuteOf(now, timeZone);
  const steps = [];
  const ref = draft.logged ? { logId: draft.logId } : {};

  if (!draft.logged) {
    if (wantsTaken) {
      steps.push({ type: "take", slot: draft.slot });
      if (draft.timeKey !== nowKey) {
        steps.push({ type: "editTakenAt", takenAt: chosenAt });
      }
    } else {
      steps.push({ type: "skip", slot: draft.slot });
    }
  } else if (draft.status !== draft.originalStatus) {
    steps.push({ type: "setStatus", logId: draft.logId, status: draft.status });
    // Skipped to Taken sets taken_at to now, so only a different time is edited.
    if (wantsTaken && draft.timeKey !== nowKey) {
      steps.push({ type: "editTakenAt", logId: draft.logId, takenAt: chosenAt });
    }
  } else if (wantsTaken && draft.timeKey !== draft.originalTimeKey) {
    steps.push({ type: "editTakenAt", logId: draft.logId, takenAt: chosenAt });
  }

  const note = normalizeNote(draft.note);
  if (note !== draft.originalNote) {
    steps.push({ type: "updateNote", ...ref, note });
  }
  return { ok: true, steps };
}

/**
 * Which controls of the shared dose sheet are disabled.
 * Save is disabled while a save is running and while the draft does not allow
 * Save yet. Taken, Skipped, the intake time, and the note are disabled only
 * while a save is running or when the dose is blocked (a pending interval
 * dose, which shows blockedMessage). A past Missed record starts with
 * canSave false until Taken or Skipped is chosen, so its choices stay enabled.
 * @param {object|null} draft
 * @param {boolean} busy
 * @returns {{ editDisabled: boolean, saveDisabled: boolean }}
 */
export function getDoseSheetLocks(draft, busy) {
  const editDisabled = Boolean(busy) || (draft != null && draft.blockedMessage != null);
  const saveDisabled = editDisabled || (draft != null && !draft.canSave);
  return { editDisabled, saveDisabled };
}

/**
 * Clear record deletes today's log. It is only available for a logged dose.
 */
export function planDoseSheetClear(draft) {
  if (!draft.logged) {
    return { ok: false, error: "This dose has no record to clear" };
  }
  return { ok: true, steps: [{ type: "clearRecord", logId: draft.logId }] };
}

function allCards(screen) {
  return screen && Array.isArray(screen.groups) ? screen.groups.flatMap((group) => group.cards) : [];
}

/**
 * The card of the log shown in the snackbar, for "Edit time".
 */
export function findCardByLogId(screen, logId) {
  return allCards(screen).find((card) => card.logId != null && card.logId === logId) ?? null;
}

/**
 * The card of one slot, to refresh an open sheet after the list reloads.
 */
export function findCardBySlot(screen, slot) {
  return (
    allCards(screen).find(
      (card) =>
        card.medicationId === slot.medicationId &&
        card.scheduleId === slot.scheduleId &&
        (card.doseIndex ?? null) === (slot.doseIndex ?? null)
    ) ?? null
  );
}
