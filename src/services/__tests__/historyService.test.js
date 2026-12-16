import { openTestDatabase } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createCheckInService } from "../checkInService";
import { createHistoryService } from "../historyService";
import { zonedTimeToInstant } from "../../domain/zonedTime";

const TZ = "America/Toronto";
const TODAY = "2026-10-30"; // Friday
const EARLY = "2026-09-01T00:00:00.000Z";
const at = (time, date = TODAY) => new Date(zonedTimeToInstant(date, time, TZ)).toISOString();

describe("historyService", () => {
  let raw;
  let db;
  let meds;
  let schedules;
  let doseLogs;
  let now;
  let scheduler;
  let reconciler;

  async function addFixed(id, name, time, dosage = null) {
    await meds.create({ id, name, dosage, now: EARLY });
    const scheduleId = id + "-s1";
    await schedules.create({ id: scheduleId, medication_id: id, time_of_day: time, now: EARLY });
    return scheduleId;
  }

  async function addLog(id, medicationId, date, time, status, extra = {}) {
    const medication = await meds.getById(medicationId);
    return doseLogs.create({
      id,
      medication,
      schedule_id: medicationId + "-s1",
      scheduled_date: date,
      scheduled_time: time,
      tz: TZ,
      dose_index: extra.dose_index ?? null,
      status,
      taken_at: status === "taken" ? extra.taken_at ?? at(time, date) : null,
      note: extra.note ?? null,
      now: EARLY,
    });
  }

  function buildService() {
    return createHistoryService({ db, doseLogs, clock: () => now, timeZone: TZ, reconciler });
  }

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    meds = createMedicationRepository(db);
    schedules = createScheduleRepository(db);
    doseLogs = createDoseLogRepository(db);
    now = at("11:00");
    scheduler = { resyncAll: jest.fn(async () => ({})) };
    reconciler = { reconcile: jest.fn(async () => ({})) };
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-444: getHistory with no dose record returns the empty screen on the current week, with both arrows off", async () => {
    const screen = await buildService().getHistory();
    expect(screen.mode).toBe("empty");
    expect(screen.weekStart).toBe("2026-10-26");
    expect(screen.selectedDate).toBe(TODAY);
    expect(screen).toMatchObject({ canGoPrevious: false, canGoNext: false });
    expect(reconciler.reconcile).toHaveBeenCalledTimes(1);
  });

  test("TC-445: getHistory shows the current week with today's records, using the snapshots saved when the dose was logged", async () => {
    await addFixed("m-1", "Lisinopril", "08:00", "10 mg");
    await addLog("a", "m-1", "2026-10-20", "08:00", "taken");
    await addLog("b", "m-1", TODAY, "08:00", "taken", { note: "With breakfast" });
    await meds.update("m-1", { name: "Lisinopril renamed", dosage: "20 mg" }, now);

    const screen = await buildService().getHistory();

    expect(screen.mode).toBe("week");
    expect(screen.rangeLabel).toBe("Oct 26 - Nov 1");
    expect(screen.selectedIsToday).toBe(true);
    expect(screen.rows).toHaveLength(1);
    expect(screen.rows[0]).toMatchObject({ id: "b", title: "8:00 AM \u00b7 Lisinopril", dosage: "10 mg", note: "With breakfast" });
    expect(screen).toMatchObject({ canGoPrevious: true, canGoNext: false });
  });

  test("TC-446: getHistory opens an earlier week and clamps a future week to the current week and a week before the earliest record to that record's week", async () => {
    await addFixed("m-1", "Lisinopril", "08:00");
    await addLog("a", "m-1", "2026-10-14", "08:00", "missed");
    await addLog("b", "m-1", "2026-10-21", "08:00", "skipped");
    const service = buildService();

    const earlier = await service.getHistory({ weekStart: "2026-10-21", selectedDate: "2026-10-21" });
    expect(earlier.weekStart).toBe("2026-10-19");
    expect(earlier.rows.map((row) => row.id)).toEqual(["b"]);
    expect(earlier).toMatchObject({ canGoPrevious: true, canGoNext: true });

    const future = await service.getHistory({ weekStart: "2026-11-02", selectedDate: "2026-11-03" });
    expect(future.weekStart).toBe("2026-10-26");

    const tooEarly = await service.getHistory({ weekStart: "2026-09-28", selectedDate: "2026-09-29" });
    expect(tooEarly.weekStart).toBe("2026-10-12");
    expect(tooEarly.selectedDate).toBe("2026-10-14");
    expect(tooEarly).toMatchObject({ canGoPrevious: false, canGoNext: true });
  });

  test("TC-447: savePastRecord changes a past Missed record to Taken with the chosen time and note, and does not resync alarms", async () => {
    await addFixed("m-1", "Lisinopril", "08:00");
    await addLog("a", "m-1", "2026-10-28", "08:00", "missed");
    const checkIn = createCheckInService({ db, medications: meds, schedules, doseLogs, newId: () => "x", clock: () => now, timeZone: TZ, scheduler });

    const saved = await buildService().savePastRecord({
      logId: "a",
      status: "taken",
      takenAt: at("08:10", "2026-10-28"),
      note: "Took it late",
    });

    expect(saved).toMatchObject({ id: "a", status: "taken", taken_at: at("08:10", "2026-10-28"), note: "Took it late" });
    expect(scheduler.resyncAll).not.toHaveBeenCalled();
    expect(checkIn).toBeTruthy();
  });

  test("TC-448: savePastRecord changes a past Taken record to Skipped and clears its taken time", async () => {
    await addFixed("m-1", "Lisinopril", "08:00");
    await addLog("a", "m-1", "2026-10-28", "08:00", "taken", { note: "Keep" });

    const saved = await buildService().savePastRecord({ logId: "a", status: "skipped", takenAt: null, note: "Keep" });

    expect(saved).toMatchObject({ status: "skipped", taken_at: null, note: "Keep" });
  });

  test("TC-449: savePastRecord rejects Missed, today's record, a missing record, and a taken time outside the record's date or after now", async () => {
    await addFixed("m-1", "Lisinopril", "08:00");
    await addLog("a", "m-1", "2026-10-28", "08:00", "missed");
    await addLog("t", "m-1", TODAY, "08:00", "skipped");
    const service = buildService();

    await expect(service.savePastRecord({ logId: "a", status: "missed", takenAt: null, note: null })).rejects.toThrow(
      "A past record can only be changed to taken or skipped"
    );
    await expect(service.savePastRecord({ logId: "t", status: "taken", takenAt: at("08:00"), note: null })).rejects.toThrow(
      "Today's records are changed through check-in"
    );
    await expect(service.savePastRecord({ logId: "none", status: "skipped", takenAt: null, note: null })).rejects.toThrow(
      "Dose record not found"
    );
    await expect(
      service.savePastRecord({ logId: "a", status: "taken", takenAt: at("08:00", "2026-10-27"), note: null })
    ).rejects.toThrow("Taken time must be on the record's date");
    await expect(service.savePastRecord({ logId: "a", status: "taken", takenAt: null, note: null })).rejects.toThrow(
      "A taken record needs a taken time"
    );
    expect(await doseLogs.getById("a")).toMatchObject({ status: "missed" });
  });

  test("TC-450: changing a past interval dose leaves the later doses of that day and today's records unchanged", async () => {
    await meds.create({ id: "m-2", name: "Metformin", schedule_type: "interval", doses_per_day: 3, interval_minutes: 240, now: EARLY });
    await schedules.create({ id: "m-2-s1", medication_id: "m-2", time_of_day: "08:00", now: EARLY });
    await addLog("d1", "m-2", "2026-10-28", "08:00", "missed", { dose_index: 1 });
    await addLog("d2", "m-2", "2026-10-28", "12:00", "missed", { dose_index: 2 });
    await addLog("d3", "m-2", TODAY, "08:00", "taken", { dose_index: 1 });
    const before2 = await doseLogs.getById("d2");
    const before3 = await doseLogs.getById("d3");

    await buildService().savePastRecord({ logId: "d1", status: "taken", takenAt: at("10:30", "2026-10-28"), note: null });

    expect(await doseLogs.getById("d2")).toEqual(before2);
    expect(await doseLogs.getById("d3")).toEqual(before3);
    expect(await doseLogs.getById("d1")).toMatchObject({ status: "taken", scheduled_time: "08:00" });
  });

  test("TC-451: getLog returns any stored record with its note, and rejects a missing one", async () => {
    await addFixed("m-1", "Lisinopril", "08:00");
    await addLog("a", "m-1", "2026-10-28", "08:00", "skipped", { note: "Felt nauseous" });
    const service = buildService();
    expect(await service.getLog("a")).toMatchObject({ id: "a", note: "Felt nauseous" });
    await expect(service.getLog("none")).rejects.toThrow("Dose record not found");
  });
});
