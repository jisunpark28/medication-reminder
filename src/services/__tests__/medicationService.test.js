import { openTestDatabase, NOW, LATER } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createMedicationService } from "../medicationService";

describe("medicationService", () => {
  let raw;
  let db;
  let meds;
  let schedules;
  let doseLogs;
  let service;
  let currentTime;
  let idCounter;

  const newId = () => `id-${++idCounter}`;
  const clock = () => currentTime;

  function buildService(overrides = {}) {
    return createMedicationService({ db, medications: meds, schedules, newId, clock, ...overrides });
  }

  function count(table) {
    return raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  }

  const interval = { name: "Tylenol", schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 };

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    meds = createMedicationRepository(db);
    schedules = createScheduleRepository(db);
    doseLogs = createDoseLogRepository(db);
    currentTime = NOW;
    idCounter = 0;
    service = buildService();
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-85: createMedication saves a fixed medication with one schedule row per time", async () => {
    const saved = await service.createMedication(
      { name: "  Aspirin ", dosage: "100 mg" },
      ["20:00", "08:00"]
    );

    expect(saved).toMatchObject({
      id: "id-1",
      name: "Aspirin",
      form: "tablet",
      dosage: "100 mg",
      schedule_type: "fixed",
      doses_per_day: null,
      interval_minutes: null,
      is_active: 1,
      created_at: NOW,
      deleted_at: null,
    });
    expect(saved.schedules.map((row) => [row.id, row.time_of_day, row.effective_from])).toEqual([
      ["id-3", "08:00", NOW],
      ["id-2", "20:00", NOW],
    ]);
  });

  test("TC-86: createMedication saves an interval medication with exactly one anchor row", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);

    expect(saved).toMatchObject({ schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 });
    expect(saved.schedules).toHaveLength(1);
    expect(saved.schedules[0]).toMatchObject({ time_of_day: "08:00", effective_from: NOW });
  });

  test("TC-87: createMedication rejects a missing or blank name and saves nothing", async () => {
    for (const name of [undefined, "", "   ", 5]) {
      await expect(service.createMedication({ name }, ["08:00"])).rejects.toThrow("Name is required");
    }
    expect(count("medications")).toBe(0);
    expect(count("medication_schedules")).toBe(0);
  });

  test("TC-88: createMedication rejects bad fixed times: none, duplicate, malformed, not a list", async () => {
    await expect(service.createMedication({ name: "A" }, [])).rejects.toThrow("at least one time");
    await expect(service.createMedication({ name: "A" }, ["08:00", "08:00"])).rejects.toThrow("Duplicate times");
    await expect(service.createMedication({ name: "A" }, ["25:00"])).rejects.toThrow("Invalid time key");
    await expect(service.createMedication({ name: "A" }, undefined)).rejects.toThrow("array");
    expect(count("medications")).toBe(0);
  });

  test("TC-89: createMedication rejects bad interval input at the boundaries", async () => {
    await expect(service.createMedication(interval, [])).rejects.toThrow("exactly one first-dose time");
    await expect(service.createMedication(interval, ["08:00", "14:00"])).rejects.toThrow("exactly one first-dose time");
    for (const doses of [1, 13, 2.5, undefined]) {
      await expect(
        service.createMedication({ ...interval, doses_per_day: doses }, ["08:00"])
      ).rejects.toThrow("Doses per day");
    }
    for (const minutes of [59, 721, undefined]) {
      await expect(
        service.createMedication({ ...interval, interval_minutes: minutes }, ["08:00"])
      ).rejects.toThrow("Interval minutes");
    }
    expect(count("medications")).toBe(0);

    await service.createMedication({ ...interval, doses_per_day: 2, interval_minutes: 60 }, ["08:00"]);
    await service.createMedication({ ...interval, doses_per_day: 12, interval_minutes: 720 }, ["08:00"]);
    expect(count("medications")).toBe(2);
  });

  test("TC-90: createMedication rejects unknown fields, a bad form and a fixed medication with interval values", async () => {
    await expect(service.createMedication({ name: "A", is_active: 0 }, ["08:00"])).rejects.toThrow("Unknown field");
    await expect(service.createMedication({ name: "A", form: "pill" }, ["08:00"])).rejects.toThrow("Form must be");
    await expect(
      service.createMedication({ name: "A", doses_per_day: 3 }, ["08:00"])
    ).rejects.toThrow("cannot have doses per day");
    expect(count("medications")).toBe(0);
  });

  test("TC-91: createMedication rolls back the medication when the unique index rejects a duplicate time", async () => {
    // Validation would catch a duplicate first, so this schedules repository
    // rewrites the 2nd time to equal the 1st and lets the real unique index fail.
    let calls = 0;
    let firstTime;
    const duplicating = {
      ...schedules,
      async create(input) {
        calls += 1;
        if (calls === 1) firstTime = input.time_of_day;
        return schedules.create(calls === 2 ? { ...input, time_of_day: firstTime } : input);
      },
    };
    const medicationInsert = jest.spyOn(meds, "create");
    const failing = buildService({ schedules: duplicating });

    await expect(failing.createMedication({ name: "Aspirin" }, ["08:00", "20:00"])).rejects.toThrow(/UNIQUE/);

    expect(medicationInsert).toHaveBeenCalledTimes(1);
    expect(count("medications")).toBe(0);
    expect(count("medication_schedules")).toBe(0);
  });

  test("TC-92: createMedication rolls back everything when the second schedule insert throws", async () => {
    let calls = 0;
    const throwing = {
      ...schedules,
      async create(input) {
        calls += 1;
        if (calls === 2) throw new Error("boom");
        return schedules.create(input);
      },
    };
    const failing = buildService({ schedules: throwing });

    await expect(failing.createMedication({ name: "Aspirin" }, ["08:00", "20:00"])).rejects.toThrow("boom");

    expect(count("medications")).toBe(0);
    expect(count("medication_schedules")).toBe(0);
  });

  test("TC-93: updateMedication changes only medication fields when times is omitted", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    currentTime = LATER;

    const updated = await service.updateMedication(saved.id, { name: "Aspirin Low", dosage: "81 mg" });

    expect(updated).toMatchObject({ name: "Aspirin Low", dosage: "81 mg", updated_at: LATER });
    expect(updated.schedules).toEqual(saved.schedules);
  });

  test("TC-94: updateMedication diffs times: removed are soft-deleted, added are new, kept stay", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00", "12:00", "20:00"]);
    const byTime = Object.fromEntries(saved.schedules.map((row) => [row.time_of_day, row.id]));
    currentTime = LATER;

    const updated = await service.updateMedication(saved.id, {}, ["08:00", "20:00", "22:00"]);

    expect(updated.schedules.map((row) => row.time_of_day)).toEqual(["08:00", "20:00", "22:00"]);
    const kept = updated.schedules.filter((row) => row.time_of_day !== "22:00");
    expect(kept.map((row) => row.id)).toEqual([byTime["08:00"], byTime["20:00"]]);
    expect(kept.every((row) => row.effective_from === NOW)).toBe(true);
    const added = updated.schedules.find((row) => row.time_of_day === "22:00");
    expect(added.effective_from).toBe(LATER);
    const removed = await schedules.getById(byTime["12:00"]);
    expect(removed.deleted_at).toBe(LATER);
    expect(count("medication_schedules")).toBe(4);
  });

  test("TC-95: updateMedication can add back a time that was removed earlier", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00", "12:00"]);
    await service.updateMedication(saved.id, {}, ["08:00"]);
    currentTime = LATER;

    const updated = await service.updateMedication(saved.id, {}, ["08:00", "12:00"]);

    expect(updated.schedules.map((row) => row.time_of_day)).toEqual(["08:00", "12:00"]);
    expect(updated.schedules[1].effective_from).toBe(LATER);
  });

  test("TC-96: updateMedication replaces all rows and fields when the schedule type changes", async () => {
    const saved = await service.createMedication({ name: "Tylenol" }, ["08:00", "20:00"]);
    await expect(
      service.updateMedication(saved.id, { schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 })
    ).rejects.toThrow("Times are required");
    currentTime = LATER;

    const toInterval = await service.updateMedication(
      saved.id,
      { schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 },
      ["08:00"]
    );
    expect(toInterval).toMatchObject({ schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 });
    expect(toInterval.schedules).toHaveLength(1);
    expect(toInterval.schedules[0].effective_from).toBe(LATER);

    const toFixed = await service.updateMedication(saved.id, { schedule_type: "fixed" }, ["09:00", "21:00"]);
    expect(toFixed).toMatchObject({ schedule_type: "fixed", doses_per_day: null, interval_minutes: null });
    expect(toFixed.schedules.map((row) => row.time_of_day)).toEqual(["09:00", "21:00"]);
  });

  test("TC-97: updateMedication moves an interval anchor and keeps exactly one active row", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);
    currentTime = LATER;

    const updated = await service.updateMedication(saved.id, { interval_minutes: 240 }, ["09:00"]);

    expect(updated.interval_minutes).toBe(240);
    expect(updated.schedules.map((row) => row.time_of_day)).toEqual(["09:00"]);
    expect(await schedules.countActiveByMedication(saved.id)).toBe(1);
    expect((await schedules.getById(saved.schedules[0].id)).deleted_at).toBe(LATER);
  });

  test("TC-98: updateMedication enforces the interval one-row rule, even if a repository misbehaves", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);
    await expect(service.updateMedication(saved.id, {}, ["08:00", "14:00"])).rejects.toThrow("exactly one first-dose time");

    const noopDelete = { ...schedules, softDelete: async () => 0 };
    const guarded = buildService({ schedules: noopDelete });
    await expect(guarded.updateMedication(saved.id, {}, ["09:00"])).rejects.toThrow("exactly one active schedule row");

    const rows = await schedules.listByMedication(saved.id);
    expect(rows.map((row) => row.time_of_day)).toEqual(["08:00"]);
  });

  test("TC-99: updateMedication rejects invalid results and unknown fields, leaving the row unchanged", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);
    const before = await meds.getById(saved.id);

    await expect(service.updateMedication(saved.id, { doses_per_day: 1 })).rejects.toThrow("Doses per day");
    await expect(service.updateMedication(saved.id, { name: " " })).rejects.toThrow("Name is required");
    await expect(service.updateMedication(saved.id, { is_active: 0 })).rejects.toThrow("Unknown field");
    await expect(service.updateMedication(saved.id, { deleted_at: NOW })).rejects.toThrow("Unknown field");

    expect(await meds.getById(saved.id)).toEqual(before);
  });

  test("TC-100: updateMedication rolls back field and schedule changes when a later step fails", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00", "12:00", "20:00"]);
    const failingCreate = {
      ...schedules,
      async create() {
        throw new Error("boom");
      },
    };
    const failing = buildService({ schedules: failingCreate });
    currentTime = LATER;

    await expect(failing.updateMedication(saved.id, { name: "Changed" }, ["08:00", "21:00"])).rejects.toThrow("boom");

    expect((await meds.getById(saved.id)).name).toBe("Aspirin");
    expect(await schedules.listByMedication(saved.id)).toEqual(saved.schedules);
  });

  test("TC-101: updateMedication throws for a missing or deleted medication", async () => {
    await expect(service.updateMedication("nope", { name: "A" })).rejects.toThrow("Medication not found");

    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    await service.deleteMedication(saved.id);
    await expect(service.updateMedication(saved.id, { name: "A" })).rejects.toThrow("Medication is deleted");
  });

  test("TC-102: deleteMedication soft-deletes the medication and its schedules and keeps dose logs", async () => {
    const saved = await service.createMedication({ name: "Aspirin", dosage: "100 mg" }, ["08:00", "20:00"]);
    const other = await service.createMedication({ name: "Vitamin" }, ["09:00"]);
    await doseLogs.create({
      id: "log-1",
      medication: saved,
      schedule_id: saved.schedules[0].id,
      scheduled_date: "2026-12-02",
      scheduled_time: "08:00",
      tz: "America/Toronto",
      status: "skipped",
      now: NOW,
    });
    currentTime = LATER;

    await service.deleteMedication(saved.id);

    expect((await meds.getById(saved.id)).deleted_at).toBe(LATER);
    expect(await schedules.listByMedication(saved.id)).toEqual([]);
    expect((await schedules.getById(saved.schedules[0].id)).deleted_at).toBe(LATER);
    expect((await meds.listActive()).map((row) => row.id)).toEqual([other.id]);
    expect(await schedules.listByMedication(other.id)).toHaveLength(1);
    const logs = await doseLogs.listByDate("2026-12-02");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ schedule_id: saved.schedules[0].id, medication_name_snapshot: "Aspirin" });
  });

  test("TC-103: deleteMedication throws for a missing or already deleted medication", async () => {
    await expect(service.deleteMedication("nope")).rejects.toThrow("Medication not found");

    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    await service.deleteMedication(saved.id);
    await expect(service.deleteMedication(saved.id)).rejects.toThrow("Medication is deleted");
  });

  test("TC-104: setMedicationActive(false) pauses the medication and leaves schedule rows alone", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    currentTime = LATER;

    const paused = await service.setMedicationActive(saved.id, false);

    expect(paused).toMatchObject({ is_active: 0, updated_at: LATER });
    expect(paused.schedules[0]).toMatchObject({ is_active: 1, effective_from: NOW });
    expect(await schedules.listActiveView()).toEqual([]);
  });

  test("TC-105: setMedicationActive(true) sets effective_from to now on its active schedule rows", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00", "12:00", "20:00"]);
    await schedules.update(saved.schedules[1].id, { is_active: 0 }, NOW);
    await service.setMedicationActive(saved.id, false);
    currentTime = LATER;

    const resumed = await service.setMedicationActive(saved.id, true);

    expect(resumed.is_active).toBe(1);
    const byTime = Object.fromEntries(resumed.schedules.map((row) => [row.time_of_day, row]));
    expect(byTime["08:00"].effective_from).toBe(LATER);
    expect(byTime["20:00"].effective_from).toBe(LATER);
    expect(byTime["12:00"].effective_from).toBe(NOW);
  });

  test("TC-106: setMedicationActive to the current state changes nothing", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    currentTime = LATER;

    const same = await service.setMedicationActive(saved.id, true);

    expect(same).toEqual(saved);
  });

  test("TC-107: setMedicationActive rejects a non-boolean and a missing or deleted medication", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);

    await expect(service.setMedicationActive(saved.id, 1)).rejects.toThrow("true or false");
    await expect(service.setMedicationActive("nope", false)).rejects.toThrow("Medication not found");
    await service.deleteMedication(saved.id);
    await expect(service.setMedicationActive(saved.id, true)).rejects.toThrow("Medication is deleted");
  });

  test("TC-108: the factory requires a newId function", () => {
    expect(() => createMedicationService({ db, medications: meds, schedules })).toThrow("newId is required");
  });

  test("TC-109: changing interval_minutes replaces the anchor even when the time is omitted", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);
    const oldId = saved.schedules[0].id;
    currentTime = LATER;

    const updated = await service.updateMedication(saved.id, { interval_minutes: 240 });

    expect(updated.interval_minutes).toBe(240);
    expect(updated.schedules).toHaveLength(1);
    expect(updated.schedules[0]).toMatchObject({ time_of_day: "08:00", effective_from: LATER });
    expect(updated.schedules[0].id).not.toBe(oldId);
    expect((await schedules.getById(oldId)).deleted_at).toBe(LATER);
    expect(await schedules.countActiveByMedication(saved.id)).toBe(1);
  });

  test("TC-110: changing doses_per_day replaces the anchor when the same time is passed", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);
    const oldId = saved.schedules[0].id;
    currentTime = LATER;

    const updated = await service.updateMedication(saved.id, { doses_per_day: 4 }, ["08:00"]);

    expect(updated.doses_per_day).toBe(4);
    expect(updated.schedules).toHaveLength(1);
    expect(updated.schedules[0]).toMatchObject({ time_of_day: "08:00", effective_from: LATER });
    expect(updated.schedules[0].id).not.toBe(oldId);
    expect((await schedules.getById(oldId)).deleted_at).toBe(LATER);
    expect(await schedules.countActiveByMedication(saved.id)).toBe(1);
  });

  test("TC-111: a name-only edit on an interval medication keeps the same anchor row", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);
    currentTime = LATER;

    const updated = await service.updateMedication(saved.id, { name: "Tylenol Extra" });

    expect(updated).toMatchObject({ name: "Tylenol Extra", updated_at: LATER });
    expect(updated.schedules).toEqual(saved.schedules);
  });

  test("TC-112: replacing the interval anchor keeps existing dose logs", async () => {
    const saved = await service.createMedication(interval, ["08:00"]);
    await doseLogs.create({
      id: "log-1",
      medication: saved,
      schedule_id: saved.schedules[0].id,
      scheduled_date: "2026-12-02",
      scheduled_time: "08:00",
      tz: "America/Toronto",
      status: "skipped",
      now: NOW,
    });
    currentTime = LATER;

    await service.updateMedication(saved.id, { interval_minutes: 240 });

    const logs = await doseLogs.listByDate("2026-12-02");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      schedule_id: saved.schedules[0].id,
      medication_name_snapshot: "Tylenol",
      status: "skipped",
    });
  });

  test("TC-272: listMedications returns non-deleted medications by name, paused included, each with its schedules", async () => {
    await service.createMedication({ name: "metformin" }, ["20:00", "08:00"]);
    const cough = await service.createMedication({ name: "Cough Syrup", form: "syrup" }, ["20:00"]);
    const gone = await service.createMedication({ name: "Aspirin" }, ["09:00"]);
    await service.setMedicationActive(cough.id, false);
    await service.deleteMedication(gone.id);

    const list = await service.listMedications();

    expect(list.map((m) => [m.name, m.is_active])).toEqual([
      ["Cough Syrup", 0],
      ["metformin", 1],
    ]);
    expect(list[1].schedules.map((row) => row.time_of_day)).toEqual(["08:00", "20:00"]);
  });
});
