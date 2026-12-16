import {
  createHistorySheetDraft,
  chooseHistorySheetStatus,
  setHistorySheetTime,
  setHistorySheetNote,
  planHistorySheetSave,
  planHistorySheetClear,
} from "../historySheet";

const TZ = "America/Toronto";
const TODAY = "2026-10-30";
const NOW = "2026-10-30T15:00:00.000Z"; // 11:00 AM in Toronto

const log = (fields) => ({
  id: "l-1",
  medication_id: "m-1",
  schedule_id: "s-1",
  medication_name_snapshot: "Lisinopril",
  dosage_snapshot: "10 mg",
  scheduled_date: "2026-10-28",
  scheduled_time: "08:00",
  tz: TZ,
  dose_index: null,
  status: "missed",
  taken_at: null,
  note: null,
  ...fields,
});

const ctx = { now: NOW, timeZone: TZ };

describe("History sheet draft", () => {
  test("TC-435: a past Missed record opens with neither Taken nor Skipped chosen, Save blocked, and no Clear record", () => {
    const draft = createHistorySheetDraft(log({}), { ...ctx, today: TODAY });
    expect(draft).toMatchObject({
      logId: "l-1",
      name: "Lisinopril",
      scheduledLabel: "Scheduled 8:00 AM",
      dateKey: "2026-10-28",
      isPast: true,
      originalStatus: "missed",
      status: null,
      showTime: false,
      showClearRecord: false,
      canSave: false,
      note: "",
    });
  });

  test("TC-436: choosing Taken on a past Missed record starts the time at the scheduled time and allows Save", () => {
    const draft = createHistorySheetDraft(log({ scheduled_time: "20:00" }), { ...ctx, today: TODAY });
    const next = chooseHistorySheetStatus(draft, "taken", ctx);
    expect(next).toMatchObject({ status: "taken", showTime: true, timeKey: "20:00", timeLabel: "8:00 PM", canSave: true });
  });

  test("TC-437: a past Taken record opens with its saved time and note, and Clear record stays hidden", () => {
    const draft = createHistorySheetDraft(
      log({ status: "taken", taken_at: "2026-10-28T12:05:00.000Z", note: "With breakfast" }),
      { ...ctx, today: TODAY }
    );
    expect(draft).toMatchObject({
      status: "taken",
      showTime: true,
      timeKey: "08:05",
      timeLabel: "8:05 AM",
      note: "With breakfast",
      showClearRecord: false,
      canSave: true,
    });
    const skipped = chooseHistorySheetStatus(draft, "skipped", ctx);
    expect(skipped).toMatchObject({ status: "skipped", showTime: false });
  });

  test("TC-438: today's record opens like the Today sheet, with Clear record shown", () => {
    const draft = createHistorySheetDraft(
      log({ scheduled_date: TODAY, status: "taken", taken_at: "2026-10-30T12:05:00.000Z" }),
      { ...ctx, today: TODAY }
    );
    expect(draft).toMatchObject({ isPast: false, status: "taken", timeKey: "08:05", showClearRecord: true, canSave: true });
  });
});

describe("History sheet save", () => {
  test("TC-439: saving a past Missed record as Taken plans one past change with the chosen time on that date", () => {
    let draft = createHistorySheetDraft(log({}), { ...ctx, today: TODAY });
    draft = chooseHistorySheetStatus(draft, "taken", ctx);
    draft = setHistorySheetTime(draft, "08:10");
    draft = setHistorySheetNote(draft, "  Took it late ");
    expect(planHistorySheetSave(draft, ctx)).toEqual({
      ok: true,
      kind: "past",
      change: { logId: "l-1", status: "taken", takenAt: "2026-10-28T12:10:00.000Z", note: "Took it late" },
    });
  });

  test("TC-440: saving a past record as Skipped plans a change with no taken time", () => {
    let draft = createHistorySheetDraft(log({ status: "taken", taken_at: "2026-10-28T12:05:00.000Z" }), { ...ctx, today: TODAY });
    draft = chooseHistorySheetStatus(draft, "skipped", ctx);
    expect(planHistorySheetSave(draft, ctx)).toEqual({
      ok: true,
      kind: "past",
      change: { logId: "l-1", status: "skipped", takenAt: null, note: null },
    });
  });

  test("TC-441: Save is refused while a past Missed record has no status chosen, and a past time after now is refused", () => {
    const draft = createHistorySheetDraft(log({}), { ...ctx, today: TODAY });
    expect(planHistorySheetSave(draft, ctx)).toEqual({ ok: false, error: "Choose Taken or Skipped" });
    let later = createHistorySheetDraft(log({ scheduled_date: TODAY, status: "skipped" }), { ...ctx, today: TODAY });
    later = chooseHistorySheetStatus(later, "taken", ctx);
    later = setHistorySheetTime(later, "11:30");
    expect(planHistorySheetSave(later, ctx)).toEqual({ ok: false, error: "Taken time cannot be in the future" });
  });

  test("TC-442: saving today's record plans the same check-in steps as the Today sheet", () => {
    let draft = createHistorySheetDraft(
      log({ scheduled_date: TODAY, status: "taken", taken_at: "2026-10-30T12:05:00.000Z", note: "Old" }),
      { ...ctx, today: TODAY }
    );
    draft = chooseHistorySheetStatus(draft, "skipped", ctx);
    draft = setHistorySheetNote(draft, "New");
    expect(planHistorySheetSave(draft, ctx)).toEqual({
      ok: true,
      kind: "today",
      steps: [
        { type: "setStatus", logId: "l-1", status: "skipped" },
        { type: "updateNote", logId: "l-1", note: "New" },
      ],
    });
  });

  test("TC-443: Clear record is planned only for today's record and refused for a past record", () => {
    const today = createHistorySheetDraft(log({ scheduled_date: TODAY, status: "skipped" }), { ...ctx, today: TODAY });
    expect(planHistorySheetClear(today)).toEqual({ ok: true, kind: "today", steps: [{ type: "clearRecord", logId: "l-1" }] });
    const past = createHistorySheetDraft(log({ status: "skipped" }), { ...ctx, today: TODAY });
    expect(planHistorySheetClear(past)).toEqual({ ok: false, error: "Clear record is not available for past dates" });
  });
});
