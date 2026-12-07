import { openTestDatabase } from "../../test-utils/testDb";
import { createFakeNotifications } from "../../test-utils/fakeNotifications";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import { createMedicationService } from "../medicationService";
import { createDoseReconciler } from "../doseReconciler";
import { createScheduleService } from "../scheduleService";

const TZ = "America/Toronto";
const NOW = "2026-12-02T10:00:00.000Z";

describe("medicationService resync hook", () => {
  let raw;
  let db;
  let meds;
  let schedules;
  let idCounter;

  const newId = () => `id-${++idCounter}`;
  const count = (table) => raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

  function buildService(overrides = {}) {
    return createMedicationService({ db, medications: meds, schedules, newId, clock: () => NOW, ...overrides });
  }

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    meds = createMedicationRepository(db);
    schedules = createScheduleRepository(db);
    idCounter = 0;
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-203: resync runs after the commit, outside the transaction, and sees the new rows", async () => {
    const seen = [];
    const scheduler = {
      resyncAll: jest.fn(async () => {
        seen.push({ inTransaction: raw.inTransaction, medications: count("medications"), schedules: count("medication_schedules") });
      }),
    };

    await buildService({ scheduler }).createMedication({ name: "Aspirin" }, ["08:00"]);

    expect(scheduler.resyncAll).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([{ inTransaction: false, medications: 1, schedules: 1 }]);
  });

  test("TC-204: create, pause, resume, and delete each resync, and the phone follows the database", async () => {
    const notifications = createFakeNotifications();
    const scheduler = createScheduleService({
      notifications,
      platform: { OS: "android", Version: 34 },
      schedules,
      doseLogs: createDoseLogRepository(db),
      settings: createSettingsRepository(db),
      clock: () => NOW,
      timeZone: TZ,
    });
    const service = buildService({ scheduler });
    const ids = () => [...notifications.store.keys()];

    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    expect(ids()).toEqual(["dose-08:00"]);

    await service.setMedicationActive(saved.id, false);
    expect(ids()).toEqual([]);

    await service.setMedicationActive(saved.id, true);
    expect(ids()).toEqual(["dose-08:00"]);

    await service.updateMedication(saved.id, {}, ["09:00"]);
    expect(ids()).toEqual(["dose-09:00"]);

    await service.deleteMedication(saved.id);
    expect(ids()).toEqual([]);
  });

  test("TC-205: a resync failure is reported and the mutation still succeeds with its rows saved", async () => {
    const failure = new Error("scheduler down");
    const scheduler = { resyncAll: jest.fn().mockRejectedValue(failure) };
    const onResyncError = jest.fn();

    const saved = await buildService({ scheduler, onResyncError }).createMedication({ name: "Aspirin" }, ["08:00"]);

    expect(saved).toMatchObject({ id: "id-1", name: "Aspirin" });
    expect(saved.schedules).toHaveLength(1);
    expect(count("medications")).toBe(1);
    expect(count("medication_schedules")).toBe(1);
    expect(onResyncError).toHaveBeenCalledTimes(1);
    expect(onResyncError).toHaveBeenCalledWith(failure);
  });

  test("TC-206: no resync when the mutation fails before or inside the transaction", async () => {
    const scheduler = { resyncAll: jest.fn().mockResolvedValue(undefined) };
    const service = buildService({ scheduler });

    await expect(service.createMedication({ name: "" }, ["08:00"])).rejects.toThrow("Name is required");
    await expect(service.deleteMedication("missing")).rejects.toThrow("Medication not found");

    expect(scheduler.resyncAll).not.toHaveBeenCalled();
    expect(count("medications")).toBe(0);
  });

  test("TC-214: app wiring (real reconciler, scheduler, and service) works end to end on a database that rejects nested transactions", async () => {
    const notifications = createFakeNotifications();
    const doseLogs = createDoseLogRepository(db);
    const settings = createSettingsRepository(db);
    const reconciler = createDoseReconciler({
      db,
      schedules,
      doseLogs,
      settings,
      newId: () => `log-${++idCounter}`,
      clock: () => NOW,
      timeZone: TZ,
    });
    const scheduler = createScheduleService({
      notifications,
      platform: { OS: "android", Version: 34 },
      schedules,
      doseLogs,
      settings,
      clock: () => NOW,
      timeZone: TZ,
    });
    const onResyncError = jest.fn();
    const service = buildService({ reconciler, scheduler, onResyncError });

    const saved = await service.createMedication({ name: "Test med 08:00" }, ["08:00"]);

    expect(saved).toMatchObject({ name: "Test med 08:00" });
    expect(onResyncError).not.toHaveBeenCalled();
    expect([...notifications.store.keys()]).toEqual(["dose-08:00"]);
    expect(await settings.getLastReconciledDate()).toBe("2026-12-01");
  });
});
