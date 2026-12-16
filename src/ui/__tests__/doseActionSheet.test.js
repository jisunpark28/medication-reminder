import {
  createDoseSheetDraft,
  chooseDoseSheetStatus,
  setDoseSheetTime,
  setDoseSheetNote,
  planDoseSheetSave,
  planDoseSheetClear,
  findCardByLogId,
  findCardBySlot,
} from "../doseActionSheet";
import { zonedTimeToInstant } from "../../domain/zonedTime";

const TZ = "America/Toronto";
const DAY = "2026-12-15";
// ISO instant of a Toronto wall-clock time, like the service stores.
const at = (time, date = DAY) => new Date(zonedTimeToInstant(date, time, TZ)).toISOString();

const NOW = at("08:05");

// A Today dose card, as toTodayDoseCard builds it.
const card = (over = {}) => ({
  key: "m-1|s-1|08:00",
  medicationId: "m-1",
  scheduleId: "s-1",
  doseIndex: null,
  name: "Lisinopril",
  time: "08:00",
  state: "due-now",
  logId: null,
  takenAt: null,
  ...over,
});

const open = (over = {}, options = {}) =>
  createDoseSheetDraft(card(over), { now: NOW, timeZone: TZ, note: null, ...options });

const slot = { medicationId: "m-1", scheduleId: "s-1" };

describe("Dose action sheet draft", () => {
  test("TC-386: an unlogged dose opens with Taken selected, the current time, an empty note, and no Clear record", () => {
    const draft = open();

    expect(draft).toMatchObject({
      name: "Lisinopril",
      scheduledLabel: "Scheduled 8:00 AM",
      doseLabel: null,
      logged: false,
      logId: null,
      status: "taken",
      timeKey: "08:05",
      timeLabel: "8:05 AM",
      showTime: true,
      note: "",
      showClearRecord: false,
      canSave: true,
      blockedMessage: null,
    });
    expect(draft.slot).toEqual(slot);
  });

  test("TC-387: a taken dose opens with Taken selected, its taken time, and its note, and shows Clear record", () => {
    const draft = open(
      { state: "taken", logId: "log-1", takenAt: at("07:50") },
      { note: "With breakfast" }
    );

    expect(draft).toMatchObject({
      logged: true,
      logId: "log-1",
      status: "taken",
      timeKey: "07:50",
      timeLabel: "7:50 AM",
      showTime: true,
      note: "With breakfast",
      showClearRecord: true,
    });
  });

  test("TC-388: a skipped dose opens with Skipped selected and the time hidden, and shows Clear record", () => {
    const draft = open({ state: "skipped", logId: "log-2" }, { note: "Felt sick" });

    expect(draft).toMatchObject({
      logged: true,
      status: "skipped",
      showTime: false,
      note: "Felt sick",
      showClearRecord: true,
    });
  });

  test("TC-389: an interval dose shows its dose number next to the name", () => {
    const draft = open({ doseIndex: 2, state: "due-now" });

    expect(draft.doseLabel).toBe("Dose 2");
    expect(draft.slot).toEqual({ medicationId: "m-1", scheduleId: "s-1", doseIndex: 2 });
  });

  test("TC-390: choosing Skipped hides the intake time, and choosing Taken shows it again", () => {
    const skipped = chooseDoseSheetStatus(open(), "skipped", { now: NOW, timeZone: TZ });
    expect(skipped.status).toBe("skipped");
    expect(skipped.showTime).toBe(false);

    const taken = chooseDoseSheetStatus(skipped, "taken", { now: NOW, timeZone: TZ });
    expect(taken.status).toBe("taken");
    expect(taken.showTime).toBe(true);
    expect(taken.timeKey).toBe("08:05");
  });

  test("TC-391: choosing Taken on a skipped dose starts the time at now, unless a time was picked", () => {
    const draft = open({ state: "skipped", logId: "log-2" });
    const later = { now: at("09:30"), timeZone: TZ };

    expect(chooseDoseSheetStatus(draft, "taken", later).timeKey).toBe("09:30");

    const picked = setDoseSheetTime(chooseDoseSheetStatus(draft, "taken", later), "09:10");
    const again = chooseDoseSheetStatus(chooseDoseSheetStatus(picked, "skipped", later), "taken", later);
    expect(again.timeKey).toBe("09:10");
    expect(again.timeLabel).toBe("9:10 AM");
  });

  test("TC-392: a pending interval dose can open, but Save is blocked until the previous dose is logged", () => {
    const draft = open({ state: "pending", doseIndex: 2 });

    expect(draft.canSave).toBe(false);
    expect(draft.blockedMessage).toBe("Previous dose is not logged yet");
    expect(planDoseSheetSave(draft, { now: NOW, timeZone: TZ })).toEqual({
      ok: false,
      error: "Previous dose is not logged yet",
    });
  });

  test("TC-393: typing a note keeps the text as typed in the draft", () => {
    const draft = setDoseSheetNote(open(), "After lunch ");

    expect(draft.note).toBe("After lunch ");
  });
});

describe("Dose action sheet Save plan", () => {
  test("TC-394: Save on an unlogged dose with Taken at the current time only takes it", () => {
    expect(planDoseSheetSave(open(), { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [{ type: "take", slot }],
    });
  });

  test("TC-395: Save on an unlogged dose with an earlier time takes it, then edits the taken time", () => {
    const draft = setDoseSheetTime(open(), "07:45");

    expect(planDoseSheetSave(draft, { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [
        { type: "take", slot },
        { type: "editTakenAt", takenAt: at("07:45") },
      ],
    });
  });

  test("TC-396: Save on an unlogged dose with Skipped skips it, and a note is saved after the log exists", () => {
    const draft = setDoseSheetNote(chooseDoseSheetStatus(open(), "skipped", { now: NOW, timeZone: TZ }), "  Out of pills ");

    expect(planDoseSheetSave(draft, { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [
        { type: "skip", slot },
        { type: "updateNote", note: "Out of pills" },
      ],
    });
  });

  test("TC-397: Save on a taken dose changed to Skipped sets Skipped, which clears the taken time", () => {
    const draft = chooseDoseSheetStatus(
      open({ state: "taken", logId: "log-1", takenAt: at("07:50") }),
      "skipped",
      { now: NOW, timeZone: TZ }
    );

    expect(planDoseSheetSave(draft, { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [{ type: "setStatus", logId: "log-1", status: "skipped" }],
    });
  });

  test("TC-398: Save on a skipped dose changed to Taken sets Taken, then edits the time when it is not now", () => {
    const base = open({ state: "skipped", logId: "log-2" });
    const takenNow = chooseDoseSheetStatus(base, "taken", { now: NOW, timeZone: TZ });
    expect(planDoseSheetSave(takenNow, { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [{ type: "setStatus", logId: "log-2", status: "taken" }],
    });

    const takenEarlier = setDoseSheetTime(takenNow, "07:30");
    expect(planDoseSheetSave(takenEarlier, { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [
        { type: "setStatus", logId: "log-2", status: "taken" },
        { type: "editTakenAt", logId: "log-2", takenAt: at("07:30") },
      ],
    });
  });

  test("TC-399: Save on a taken dose with a changed time edits the taken time, and an unchanged time saves nothing", () => {
    const base = open({ state: "taken", logId: "log-1", takenAt: at("07:50") });

    expect(planDoseSheetSave(setDoseSheetTime(base, "07:40"), { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [{ type: "editTakenAt", logId: "log-1", takenAt: at("07:40") }],
    });
    expect(planDoseSheetSave(base, { now: NOW, timeZone: TZ })).toEqual({ ok: true, steps: [] });
  });

  test("TC-400: Save rejects a future intake time with a message and plans nothing", () => {
    const draft = setDoseSheetTime(open({ state: "taken", logId: "log-1", takenAt: at("07:50") }), "08:30");

    expect(planDoseSheetSave(draft, { now: NOW, timeZone: TZ })).toEqual({
      ok: false,
      error: "Taken time cannot be in the future",
    });
  });

  test("TC-401: Save rejects an intake time that is no longer today, for example after midnight", () => {
    const draft = setDoseSheetTime(open({ state: "taken", logId: "log-1", takenAt: at("07:50") }), "07:40");

    expect(planDoseSheetSave(draft, { now: at("00:10", "2026-12-16"), timeZone: TZ })).toEqual({
      ok: false,
      error: "Taken time must be today",
    });
  });

  test("TC-402: a skipped dose does not check the time, even when the hidden time would be in the future", () => {
    const draft = chooseDoseSheetStatus(
      setDoseSheetTime(open({ state: "taken", logId: "log-1", takenAt: at("07:50") }), "08:30"),
      "skipped",
      { now: NOW, timeZone: TZ }
    );

    expect(planDoseSheetSave(draft, { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [{ type: "setStatus", logId: "log-1", status: "skipped" }],
    });
  });

  test("TC-403: Save updates the note only when the trimmed note changed, and an empty note clears it", () => {
    const base = open({ state: "taken", logId: "log-1", takenAt: at("07:50") }, { note: "With breakfast" });

    expect(planDoseSheetSave(setDoseSheetNote(base, " With breakfast "), { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [],
    });
    expect(planDoseSheetSave(setDoseSheetNote(base, "After lunch"), { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [{ type: "updateNote", logId: "log-1", note: "After lunch" }],
    });
    expect(planDoseSheetSave(setDoseSheetNote(base, "   "), { now: NOW, timeZone: TZ })).toEqual({
      ok: true,
      steps: [{ type: "updateNote", logId: "log-1", note: null }],
    });
  });

  test("TC-404: Clear record deletes the log of a logged dose and is not available for an unlogged dose", () => {
    expect(planDoseSheetClear(open({ state: "skipped", logId: "log-2" }))).toEqual({
      ok: true,
      steps: [{ type: "clearRecord", logId: "log-2" }],
    });
    expect(planDoseSheetClear(open())).toEqual({ ok: false, error: "This dose has no record to clear" });
  });
});

describe("Finding the dose for the sheet", () => {
  const screen = {
    groups: [
      { time: "08:00", cards: [card({ state: "taken", logId: "log-1" }), card({ medicationId: "m-2", scheduleId: "s-2", key: "m-2" })] },
      { time: "12:00", cards: [card({ medicationId: "m-3", scheduleId: "s-3", doseIndex: 2, key: "m-3" })] },
    ],
  };

  test("TC-405: the snackbar Edit time finds the card of the dose that was just taken by its log id", () => {
    expect(findCardByLogId(screen, "log-1")).toMatchObject({ medicationId: "m-1", logId: "log-1" });
    expect(findCardByLogId(screen, "log-9")).toBeNull();
  });

  test("TC-406: after a reload, the same dose is found again by its slot, including the interval dose index", () => {
    expect(findCardBySlot(screen, { medicationId: "m-2", scheduleId: "s-2" })).toMatchObject({ medicationId: "m-2" });
    expect(findCardBySlot(screen, { medicationId: "m-3", scheduleId: "s-3", doseIndex: 2 })).toMatchObject({
      medicationId: "m-3",
    });
    expect(findCardBySlot(screen, { medicationId: "m-3", scheduleId: "s-3", doseIndex: 1 })).toBeNull();
  });
});
