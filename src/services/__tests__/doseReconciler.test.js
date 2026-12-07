import { openTestDatabase } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import { createMedicationService } from "../medicationService";
import { createDoseReconciler } from "../doseReconciler";

const TZ = "America/Toronto";
const CREATED = "2026-11-20T12:00:00.000Z"; // before every slot used below
const NOW = "2026-12-02T15:00:00.000Z"; // 10:00 on 2026-12-02 in Toronto, so yesterday is 2026-12-01

describe("doseReconciler", () => {
  let raw;
  let db;
  let schedules;
  let doseLogs;
  let settings;
  let medService;
  let reconciler;
  let medCounter;
  let logCounter;

  function buildMedService(clockValue = CREATED) {
    return createMedicationService({
      db,
      medications: createMedicationRepository(db),
      schedules,
      newId: () => `med-${++medCounter}`,
      clock: () => clockValue,
    });
  }

  function buildReconciler(overrides = {}) {
    return createDoseReconciler({
      db,
      schedules,
      doseLogs,
      settings,
      newId: () => `log-${++logCounter}`,
      clock: () => NOW,
      timeZone: TZ,
      ...overrides,
    });
  }

  const allLogs = () =>
    raw.prepare("SELECT * FROM dose_logs ORDER BY scheduled_date, scheduled_time, dose_index").all();
  const slotsOf = (rows) => rows.map((row) => `${row.scheduled_date} ${row.scheduled_time}`);
  const setLast = (dateKey) => settings.setLastReconciledDate(dateKey, CREATED);

  const tylenol = {
    name: "Tylenol",
    dosage: "500 mg",
    schedule_type: "interval",
    doses_per_day: 3,
    interval_minutes: 360,
  };

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    schedules = createScheduleRepository(db);
    doseLogs = createDoseLogRepository(db);
    settings = createSettingsRepository(db);
    medCounter = 0;
    logCounter = 0;
    medService = buildMedService();
    reconciler = buildReconciler();
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-137: a NULL last_reconciled_date is set to yesterday without backfilling any day", async () => {
    await medService.createMedication({ name: "Aspirin" }, ["08:00"]);

    const result = await reconciler.reconcile();

    expect(result).toEqual({ from: null, to: "2026-12-01", inserted: 0 });
    expect(await settings.getLastReconciledDate()).toBe("2026-12-01");
    expect(allLogs()).toEqual([]);
  });

  test("TC-138: when last_reconciled_date is already yesterday, nothing changes", async () => {
    await medService.createMedication({ name: "Aspirin" }, ["08:00"]);
    await setLast("2026-12-01");
    const before = await settings.get();

    const result = await reconciler.reconcile();

    expect(result).toEqual({ from: null, to: "2026-12-01", inserted: 0 });
    expect(await settings.get()).toEqual(before);
    expect(allLogs()).toEqual([]);
  });

  test("TC-139: a multi-day gap gets a missed log for every unlogged slot on every day", async () => {
    await medService.createMedication({ name: "Aspirin", dosage: "100 mg" }, ["08:00", "20:00"]);
    await setLast("2026-11-28");

    const result = await reconciler.reconcile();

    expect(result).toEqual({ from: "2026-11-29", to: "2026-12-01", inserted: 6 });
    const logs = allLogs();
    expect(slotsOf(logs)).toEqual([
      "2026-11-29 08:00",
      "2026-11-29 20:00",
      "2026-11-30 08:00",
      "2026-11-30 20:00",
      "2026-12-01 08:00",
      "2026-12-01 20:00",
    ]);
    expect(logs[0]).toMatchObject({
      status: "missed",
      taken_at: null,
      tz: TZ,
      dose_index: null,
      medication_name_snapshot: "Aspirin",
      dosage_snapshot: "100 mg",
      created_at: NOW,
      updated_at: NOW,
    });
    expect(logs[0].schedule_id).not.toBeNull();
    expect(await settings.getLastReconciledDate()).toBe("2026-12-01");
  });

  test("TC-140: running twice inserts nothing the second time, even if the date is reset", async () => {
    await medService.createMedication({ name: "Aspirin" }, ["08:00", "20:00"]);
    await medService.createMedication(tylenol, ["08:00"]);
    await setLast("2026-11-29");

    const first = await reconciler.reconcile();
    const second = await reconciler.reconcile();
    expect(first.inserted).toBe(10);
    expect(second).toEqual({ from: null, to: "2026-12-01", inserted: 0 });

    await setLast("2026-11-29"); // simulate a lost date: INSERT OR IGNORE must still prevent duplicates
    const third = await reconciler.reconcile();
    expect(third).toEqual({ from: "2026-11-30", to: "2026-12-01", inserted: 0 });
    expect(allLogs()).toHaveLength(10);
  });

  test("TC-141: today is never reconciled, even for slots that are already past", async () => {
    await medService.createMedication({ name: "Aspirin" }, ["08:00", "20:00"]);
    await setLast("2026-11-30");

    await reconciler.reconcile();

    expect(slotsOf(allLogs())).toEqual(["2026-12-01 08:00", "2026-12-01 20:00"]);
  });

  test("TC-142: existing logs of any status are kept and only the unlogged slots are filled", async () => {
    const saved = await medService.createMedication({ name: "Aspirin" }, ["08:00", "12:00", "20:00"]);
    const [early, noon] = saved.schedules;
    await doseLogs.create({
      id: "taken-1",
      medication: saved,
      schedule_id: early.id,
      scheduled_date: "2026-12-01",
      scheduled_time: "08:00",
      tz: TZ,
      status: "taken",
      taken_at: "2026-12-01T13:05:00.000Z",
      now: CREATED,
    });
    await doseLogs.create({
      id: "skipped-1",
      medication: saved,
      schedule_id: noon.id,
      scheduled_date: "2026-12-01",
      scheduled_time: "12:00",
      tz: TZ,
      status: "skipped",
      now: CREATED,
    });
    await setLast("2026-11-30");

    const result = await reconciler.reconcile();

    expect(result.inserted).toBe(1);
    expect(await doseLogs.getById("taken-1")).toMatchObject({ status: "taken", taken_at: "2026-12-01T13:05:00.000Z" });
    expect(await doseLogs.getById("skipped-1")).toMatchObject({ status: "skipped", taken_at: null });
    expect(slotsOf(allLogs())).toEqual(["2026-12-01 08:00", "2026-12-01 12:00", "2026-12-01 20:00"]);
  });

  test("TC-143: soft-deleted schedules and soft-deleted medications are excluded", async () => {
    const edited = await medService.createMedication({ name: "Aspirin" }, ["08:00", "20:00"]);
    const removed = await medService.createMedication({ name: "Vitamin" }, ["09:00"]);
    await medService.updateMedication(edited.id, {}, ["08:00"]);
    await medService.deleteMedication(removed.id);
    await setLast("2026-11-30");

    await reconciler.reconcile();

    const logs = allLogs();
    expect(slotsOf(logs)).toEqual(["2026-12-01 08:00"]);
    expect(logs[0].medication_id).toBe(edited.id);
  });

  test("TC-144: a paused medication is excluded", async () => {
    const paused = await medService.createMedication({ name: "Aspirin" }, ["08:00"]);
    await medService.createMedication({ name: "Vitamin" }, ["09:00"]);
    await medService.setMedicationActive(paused.id, false);
    await setLast("2026-11-30");

    await reconciler.reconcile();

    expect(allLogs().map((row) => row.medication_name_snapshot)).toEqual(["Vitamin"]);
  });

  test("TC-145: slots before the schedule's effective_from are excluded, later ones are included", async () => {
    // effective_from is 2026-11-30 15:00 in Toronto: 11-29 and 11-30 08:00 are before it.
    const lateService = buildMedService("2026-11-30T20:00:00.000Z");
    await lateService.createMedication({ name: "Aspirin" }, ["08:00", "20:30"]);
    await setLast("2026-11-28");

    await reconciler.reconcile();

    expect(slotsOf(allLogs())).toEqual(["2026-11-30 20:30", "2026-12-01 08:00", "2026-12-01 20:30"]);
  });

  test("TC-146: an interval medication with nothing logged gets every dose, indexed 1 to n", async () => {
    await medService.createMedication(tylenol, ["08:00"]);
    await setLast("2026-11-30");

    await reconciler.reconcile();

    const logs = allLogs();
    expect(logs.map((row) => [row.dose_index, row.scheduled_time])).toEqual([
      [1, "08:00"],
      [2, "14:00"],
      [3, "20:00"],
    ]);
    expect(logs[0]).toMatchObject({ status: "missed", medication_name_snapshot: "Tylenol", dosage_snapshot: "500 mg" });
  });

  test("TC-147: a late taken dose 1 shifts the missed times of the later doses", async () => {
    const saved = await medService.createMedication(tylenol, ["08:00"]);
    await doseLogs.create({
      id: "taken-1",
      medication: saved,
      schedule_id: saved.schedules[0].id,
      scheduled_date: "2026-12-01",
      scheduled_time: "08:00",
      tz: TZ,
      dose_index: 1,
      status: "taken",
      taken_at: "2026-12-01T15:30:00.000Z", // 10:30 in Toronto
      now: CREATED,
    });
    await setLast("2026-11-30");

    const result = await reconciler.reconcile();

    expect(result.inserted).toBe(2);
    expect(allLogs().map((row) => [row.dose_index, row.scheduled_time, row.status])).toEqual([
      [1, "08:00", "taken"],
      [2, "16:30", "missed"],
      [3, "22:30", "missed"],
    ]);
  });

  test("TC-148: an interval dose due after 23:59 is dropped, not recorded as missed", async () => {
    await medService.createMedication(tylenol, ["18:00"]);
    await setLast("2026-11-30");

    await reconciler.reconcile();

    expect(allLogs().map((row) => [row.dose_index, row.scheduled_time])).toEqual([[1, "18:00"]]);
  });

  test("TC-149: a failure rolls back every insert and leaves last_reconciled_date unchanged", async () => {
    await medService.createMedication({ name: "Aspirin" }, ["08:00", "20:00"]);
    await setLast("2026-11-28");
    let calls = 0;
    const failing = buildReconciler({
      doseLogs: {
        ...doseLogs,
        async createIfAbsent(input) {
          calls += 1;
          if (calls === 3) throw new Error("boom");
          return doseLogs.createIfAbsent(input);
        },
      },
    });

    await expect(failing.reconcile()).rejects.toThrow("boom");

    expect(allLogs()).toEqual([]);
    expect(await settings.getLastReconciledDate()).toBe("2026-11-28");

    const retry = await reconciler.reconcile();
    expect(retry.inserted).toBe(6);
  });

  test("TC-150: the injected time zone decides which local day is today", async () => {
    await medService.createMedication({ name: "Aspirin" }, ["08:00"]);
    await setLast("2026-11-28");
    // 03:30 UTC on 2026-12-02 is still 22:30 on 2026-12-01 in Toronto.
    const lateEvening = buildReconciler({ clock: () => "2026-12-02T03:30:00.000Z" });

    const result = await lateEvening.reconcile();

    expect(result).toEqual({ from: "2026-11-29", to: "2026-11-30", inserted: 2 });
    expect(slotsOf(allLogs())).toEqual(["2026-11-29 08:00", "2026-11-30 08:00"]);
  });

  test("TC-151: the factory requires a newId function", () => {
    expect(() => createDoseReconciler({ db, schedules, doseLogs, settings })).toThrow("newId is required");
  });

  test("TC-211: reconcile() opens its own transaction once; reconcileInTransaction() opens none", async () => {
    const spyDb = { ...db, transaction: jest.fn((fn) => db.transaction(fn)) };
    const spied = buildReconciler({ db: spyDb });

    await spied.reconcile();
    expect(spyDb.transaction).toHaveBeenCalledTimes(1);

    await spied.reconcileInTransaction();
    expect(spyDb.transaction).toHaveBeenCalledTimes(1);
  });

  test("TC-212: reconcileInTransaction() commits and rolls back together with the caller's transaction", async () => {
    await medService.createMedication({ name: "Aspirin" }, ["08:00"]);
    await setLast("2026-11-28");

    await expect(
      db.transaction(async () => {
        await reconciler.reconcileInTransaction();
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    expect(allLogs()).toEqual([]);
    expect(await settings.getLastReconciledDate()).toBe("2026-11-28");

    const result = await db.transaction(() => reconciler.reconcileInTransaction());
    expect(result).toEqual({ from: "2026-11-29", to: "2026-12-01", inserted: 3 });
    expect(slotsOf(allLogs())).toEqual(["2026-11-29 08:00", "2026-11-30 08:00", "2026-12-01 08:00"]);
    expect(await settings.getLastReconciledDate()).toBe("2026-12-01");
  });
});
