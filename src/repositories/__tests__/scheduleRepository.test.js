import { openTestDatabase, NOW, LATER } from "../../test-utils/testDb";
import { createMedicationRepository } from "../medicationRepository";
import { createScheduleRepository } from "../scheduleRepository";

describe("scheduleRepository", () => {
  let raw;
  let meds;
  let repo;

  beforeEach(async () => {
    const opened = openTestDatabase();
    raw = opened.raw;
    meds = createMedicationRepository(opened.db);
    repo = createScheduleRepository(opened.db);
    await meds.create({ id: "med-1", name: "Aspirin", now: NOW });
    await meds.create({ id: "med-2", name: "Vitamin", now: NOW });
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-40: create stores a schedule with effective_from defaulting to now", async () => {
    const created = await repo.create({ id: "s-1", medication_id: "med-1", time_of_day: "08:00", now: NOW });

    expect(created).toEqual({
      id: "s-1",
      medication_id: "med-1",
      time_of_day: "08:00",
      is_active: 1,
      created_at: NOW,
      effective_from: NOW,
      updated_at: NOW,
      deleted_at: null,
    });
  });

  test("TC-41: create passes a given effective_from through", async () => {
    const created = await repo.create({
      id: "s-1",
      medication_id: "med-1",
      time_of_day: "08:00",
      effective_from: LATER,
      now: NOW,
    });

    expect(created.effective_from).toBe(LATER);
  });

  test("TC-42: listByMedication returns that medication's schedules sorted by time", async () => {
    await repo.create({ id: "s-2", medication_id: "med-1", time_of_day: "20:00", now: NOW });
    await repo.create({ id: "s-1", medication_id: "med-1", time_of_day: "08:00", now: NOW });
    await repo.create({ id: "s-3", medication_id: "med-2", time_of_day: "09:00", now: NOW });

    const rows = await repo.listByMedication("med-1");

    expect(rows.map((row) => row.time_of_day)).toEqual(["08:00", "20:00"]);
  });

  test("TC-43: softDelete hides the schedule from the list and frees its time slot", async () => {
    await repo.create({ id: "s-1", medication_id: "med-1", time_of_day: "08:00", now: NOW });

    expect(await repo.softDelete("s-1", LATER)).toBe(1);
    expect(await repo.listByMedication("med-1")).toEqual([]);
    expect((await repo.getById("s-1")).deleted_at).toBe(LATER);

    const again = await repo.create({ id: "s-2", medication_id: "med-1", time_of_day: "08:00", now: LATER });
    expect(again.id).toBe("s-2");
  });

  test("TC-44: countActiveByMedication counts only live, active schedules", async () => {
    await repo.create({ id: "s-1", medication_id: "med-1", time_of_day: "08:00", now: NOW });
    await repo.create({ id: "s-2", medication_id: "med-1", time_of_day: "12:00", now: NOW });
    await repo.create({ id: "s-3", medication_id: "med-1", time_of_day: "16:00", is_active: 0, now: NOW });
    await repo.create({ id: "s-4", medication_id: "med-1", time_of_day: "20:00", now: NOW });
    await repo.softDelete("s-4", LATER);
    await repo.create({ id: "s-5", medication_id: "med-2", time_of_day: "08:00", now: NOW });

    expect(await repo.countActiveByMedication("med-1")).toBe(2);
    expect(await repo.countActiveByMedication("med-2")).toBe(1);
    expect(await repo.countActiveByMedication("nope")).toBe(0);
  });

  test("TC-45: the repository does not limit how many schedules a medication has", async () => {
    await meds.create({
      id: "med-i",
      name: "Interval Med",
      schedule_type: "interval",
      doses_per_day: 2,
      interval_minutes: 60,
      now: NOW,
    });
    await repo.create({ id: "s-1", medication_id: "med-i", time_of_day: "08:00", now: NOW });
    await repo.create({ id: "s-2", medication_id: "med-i", time_of_day: "09:00", now: NOW });

    expect(await repo.countActiveByMedication("med-i")).toBe(2);
  });

  test("TC-46: softDeleteByMedication deletes only that medication's live schedules", async () => {
    await repo.create({ id: "s-1", medication_id: "med-1", time_of_day: "08:00", now: NOW });
    await repo.create({ id: "s-2", medication_id: "med-1", time_of_day: "20:00", now: NOW });
    await repo.create({ id: "s-3", medication_id: "med-2", time_of_day: "08:00", now: NOW });
    await repo.softDelete("s-2", NOW);

    expect(await repo.softDeleteByMedication("med-1", LATER)).toBe(1);

    expect(await repo.listByMedication("med-1")).toEqual([]);
    expect((await repo.listByMedication("med-2")).map((row) => row.id)).toEqual(["s-3"]);
    expect((await repo.getById("s-2")).deleted_at).toBe(NOW);
    expect((await repo.getById("s-1")).deleted_at).toBe(LATER);
  });

  test("TC-47: listActiveView returns only active schedules of active medications, with medication fields", async () => {
    await repo.create({ id: "s-active", medication_id: "med-1", time_of_day: "08:00", now: NOW });
    await repo.create({ id: "s-deleted", medication_id: "med-1", time_of_day: "09:00", now: NOW });
    await repo.softDelete("s-deleted", LATER);
    await repo.create({ id: "s-paused", medication_id: "med-1", time_of_day: "10:00", is_active: 0, now: NOW });
    await repo.create({ id: "s-on-paused-med", medication_id: "med-2", time_of_day: "07:00", now: NOW });
    await meds.update("med-2", { is_active: 0 }, LATER);

    const rows = await repo.listActiveView();

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      schedule_id: "s-active",
      medication_id: "med-1",
      time_of_day: "08:00",
      name: "Aspirin",
      schedule_type: "fixed",
    });
  });

  test("TC-48: update changes is_active and effective_from, and rejects unknown columns", async () => {
    await repo.create({ id: "s-1", medication_id: "med-1", time_of_day: "08:00", now: NOW });

    expect(await repo.update("s-1", { is_active: 0, effective_from: LATER }, LATER)).toBe(1);
    const row = await repo.getById("s-1");
    expect(row.is_active).toBe(0);
    expect(row.effective_from).toBe(LATER);
    expect(row.updated_at).toBe(LATER);

    await expect(repo.update("s-1", { medication_id: "med-2" }, LATER)).rejects.toThrow(/Unknown column/);
  });

  test("TC-49: create rejects the same live time twice for one medication", async () => {
    await repo.create({ id: "s-1", medication_id: "med-1", time_of_day: "08:00", now: NOW });

    await expect(
      repo.create({ id: "s-2", medication_id: "med-1", time_of_day: "08:00", now: NOW })
    ).rejects.toThrow(/UNIQUE constraint failed/);
  });
});
