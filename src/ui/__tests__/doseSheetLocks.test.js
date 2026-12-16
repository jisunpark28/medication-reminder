import { createDoseSheetDraft, getDoseSheetLocks } from "../doseActionSheet";
import { createHistorySheetDraft, chooseHistorySheetStatus } from "../historySheet";

const TZ = "America/Toronto";
const NOW = "2026-10-30T15:00:00.000Z"; // 11:00 AM in Toronto

const pastMissed = () =>
  createHistorySheetDraft(
    {
      id: "l-1",
      medication_id: "m-1",
      schedule_id: "s-1",
      medication_name_snapshot: "Lisinopril",
      scheduled_date: "2026-10-28",
      scheduled_time: "08:00",
      dose_index: null,
      status: "missed",
      taken_at: null,
      note: null,
    },
    { now: NOW, timeZone: TZ, today: "2026-10-30" }
  );

const todayDraft = (state) =>
  createDoseSheetDraft(
    {
      medicationId: "m-1",
      scheduleId: "s-1",
      doseIndex: state === "pending" ? 2 : null,
      name: "Lisinopril",
      time: "08:00",
      state,
      logId: null,
      takenAt: null,
    },
    { now: NOW, timeZone: TZ, note: null }
  );

describe("Dose sheet locks", () => {
  test("TC-460: a past Missed record lets the user choose Taken or Skipped while Save waits for a choice", () => {
    const draft = pastMissed();
    expect(draft.canSave).toBe(false);

    expect(getDoseSheetLocks(draft, false)).toEqual({ editDisabled: false, saveDisabled: true });
  });

  test("TC-461: after choosing Taken or Skipped on a past Missed record, Save is enabled", () => {
    const draft = pastMissed();
    for (const status of ["taken", "skipped"]) {
      const chosen = chooseHistorySheetStatus(draft, status, { now: NOW, timeZone: TZ });
      expect(getDoseSheetLocks(chosen, false)).toEqual({ editDisabled: false, saveDisabled: false });
    }
  });

  test("TC-462: a pending interval dose opens with Taken, Skipped, the note, and Save disabled", () => {
    const draft = todayDraft("pending");
    expect(getDoseSheetLocks(draft, false)).toEqual({ editDisabled: true, saveDisabled: true });
  });

  test("TC-463: while a save is running, the choices and Save are disabled, and a normal draft has nothing disabled", () => {
    const draft = todayDraft("due-now");
    expect(getDoseSheetLocks(draft, true)).toEqual({ editDisabled: true, saveDisabled: true });
    expect(getDoseSheetLocks(draft, false)).toEqual({ editDisabled: false, saveDisabled: false });
  });
});
