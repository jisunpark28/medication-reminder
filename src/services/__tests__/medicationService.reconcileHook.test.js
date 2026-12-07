import { openTestDatabase } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import { createMedicationService } from "../medicationService";
import { createDoseReconciler } from "../doseReconciler";

const TZ = "America/Toronto";
const CREATED = "2026-11-20T12:00:00.000Z";
const NOW = "2026-12-02T15:00:00.000Z"; // 10:00 on 2026-12-02 in Toronto, so yesterday is 2026-12-01

describe("medicationService reconcile hook", () => {
  let raw;
  let db;
  let meds;
  let schedules;
  let doseLogs;
  let settings;
  let idCounter;

  const newId = () => `id-${++idCounter}`;
  const clock = () => NOW;
  const allLogs = () => raw.prepare("SELECT * FROM dose_logs").all();
  const count = (table) => raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

  function buildService(overrides = {}) {
    return createMedicationService({
      db,
      medications: meds,
      schedules,
      newId,
      clock,
      ...overrides,
    });
  }

  function buildReconciler(overrides = {}) {
    return createDoseReconciler({
      db,
      schedules,
      doseLogs,
      settings,
      newId: () => `log-${++idCounter}`,
      clock,
      timeZone: TZ,
      ...overrides,
    });
  }

  async function seedPastMedication() {
    const seeder = buildService({ clock: () => CREATED });
    const saved = await seeder.createMedication({ name: "Aspirin" }, ["08:00"]);
    await settings.setLastReconciledDate("2026-11-28", CREATED);
    return saved;
  }

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    meds = createMedicationRepository(db);
    schedules = createScheduleRepository(db);
    doseLogs = createDoseLogRepository(db);
    settings = createSettingsRepository(db);
    idCounter = 0;
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-152: each mutation calls reconcileInTransaction() before it writes, when a reconciler is passed", async () => {
    const order = [];
    const service = buildService({
      medications: {
        ...meds,
        async create(input) {
          order.push("create");
          return meds.create(input);
        },
        async update(id, fields, now) {
          order.push("update");
          return meds.update(id, fields, now);
        },
        async softDelete(id, now) {
          order.push("softDelete");
          return meds.softDelete(id, now);
        },
      },
      reconciler: {
        async reconcileInTransaction() {
          order.push("reconcile");
        },
      },
    });

    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    expect(order).toEqual(["reconcile", "create"]);

    order.length = 0;
    await service.updateMedication(saved.id, { name: "Aspirin Low" });
    expect(order).toEqual(["reconcile", "update"]);

    order.length = 0;
    await service.setMedicationActive(saved.id, false);
    expect(order).toEqual(["reconcile", "update"]);

    order.length = 0;
    await service.deleteMedication(saved.id);
    expect(order).toEqual(["reconcile", "softDelete"]);
  });

  test("TC-153: a mutation failure rolls back missed logs and last_reconciled_date", async () => {
    await seedPastMedication();
    const failing = buildService({
      reconciler: buildReconciler(),
      schedules: {
        ...schedules,
        async create(input) {
          throw new Error("boom");
        },
      },
    });

    await expect(failing.createMedication({ name: "Vitamin" }, ["09:00"])).rejects.toThrow("boom");

    expect(count("medications")).toBe(1);
    expect(allLogs()).toEqual([]);
    expect(await settings.getLastReconciledDate()).toBe("2026-11-28");
  });

  test("TC-154: a reconcile failure aborts the mutation and leaves no new medication row", async () => {
    const failing = buildService({
      reconciler: {
        async reconcileInTransaction() {
          throw new Error("boom");
        },
      },
    });

    await expect(failing.createMedication({ name: "Aspirin" }, ["08:00"])).rejects.toThrow("boom");

    expect(count("medications")).toBe(0);
    expect(count("medication_schedules")).toBe(0);
  });

  test("TC-155: validation errors before the transaction do not call reconcile", async () => {
    const saved = await buildService().createMedication({ name: "Aspirin" }, ["08:00"]);
    const reconciler = { reconcileInTransaction: jest.fn(async () => {}) };
    const service = buildService({ reconciler });

    await expect(service.createMedication({ name: " " }, ["08:00"])).rejects.toThrow("Name is required");
    await expect(service.updateMedication(saved.id, { is_active: 0 })).rejects.toThrow("Unknown field");
    await expect(service.setMedicationActive(saved.id, 1)).rejects.toThrow("true or false");
    expect(reconciler.reconcileInTransaction).not.toHaveBeenCalled();

    // requireLive and updateMedication's later checks run inside the transaction,
    // so they do call reconcile first; a throw then rolls the reconcile back.
    await expect(service.updateMedication("nope", { name: "A" })).rejects.toThrow("Medication not found");
    expect(reconciler.reconcileInTransaction).toHaveBeenCalledTimes(1);
  });

  test("TC-213: with a real reconciler, create, update, pause, and delete all succeed, and missed logs commit with the mutation", async () => {
    await seedPastMedication();
    const service = buildService({ reconciler: buildReconciler() });

    const vitamin = await service.createMedication({ name: "Vitamin" }, ["09:00"]);
    expect(count("medications")).toBe(2);
    expect(allLogs().map((log) => `${log.scheduled_date} ${log.scheduled_time}`)).toEqual([
      "2026-11-29 08:00",
      "2026-11-30 08:00",
      "2026-12-01 08:00",
    ]);
    expect(await settings.getLastReconciledDate()).toBe("2026-12-01");

    await service.updateMedication(vitamin.id, { name: "Vitamin D" }, ["10:00"]);
    await service.setMedicationActive(vitamin.id, false);
    await service.deleteMedication(vitamin.id);
    expect(count("medications")).toBe(2);
  });
});
