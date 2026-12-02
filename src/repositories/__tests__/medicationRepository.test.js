import { openTestDatabase, NOW, LATER } from "../../test-utils/testDb";
import { createMedicationRepository } from "../medicationRepository";

describe("medicationRepository", () => {
  let raw;
  let repo;

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    repo = createMedicationRepository(opened.db);
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-31: create stores a fixed medication with defaults and getById returns it", async () => {
    const created = await repo.create({ id: "med-1", name: "Aspirin", dosage: "100mg", now: NOW });

    expect(created).toEqual({
      id: "med-1",
      name: "Aspirin",
      form: "tablet",
      dosage: "100mg",
      instructions: null,
      prescriber: null,
      schedule_type: "fixed",
      doses_per_day: null,
      interval_minutes: null,
      is_active: 1,
      created_at: NOW,
      updated_at: NOW,
      deleted_at: null,
    });
    expect(await repo.getById("med-1")).toEqual(created);
  });

  test("TC-32: create stores interval fields", async () => {
    const created = await repo.create({
      id: "med-2",
      name: "Antibiotic",
      form: "capsule",
      schedule_type: "interval",
      doses_per_day: 3,
      interval_minutes: 480,
      now: NOW,
    });

    expect(created.schedule_type).toBe("interval");
    expect(created.doses_per_day).toBe(3);
    expect(created.interval_minutes).toBe(480);
  });

  test("TC-33: getById returns null for an unknown id", async () => {
    expect(await repo.getById("nope")).toBeNull();
  });

  test("TC-34: update changes the given fields and updated_at only", async () => {
    await repo.create({ id: "med-1", name: "Aspirin", dosage: "100mg", now: NOW });

    const changes = await repo.update("med-1", { name: "Aspirin EC", dosage: "81mg", is_active: 0 }, LATER);

    expect(changes).toBe(1);
    const row = await repo.getById("med-1");
    expect(row.name).toBe("Aspirin EC");
    expect(row.dosage).toBe("81mg");
    expect(row.is_active).toBe(0);
    expect(row.created_at).toBe(NOW);
    expect(row.updated_at).toBe(LATER);
  });

  test("TC-35: update rejects unknown columns and empty fields without changing the row", async () => {
    await repo.create({ id: "med-1", name: "Aspirin", now: NOW });

    await expect(repo.update("med-1", { id: "other" }, LATER)).rejects.toThrow(/Unknown column/);
    await expect(repo.update("med-1", { deleted_at: LATER }, LATER)).rejects.toThrow(/Unknown column/);
    await expect(repo.update("med-1", {}, LATER)).rejects.toThrow(/No fields to update/);

    const row = await repo.getById("med-1");
    expect(row.id).toBe("med-1");
    expect(row.deleted_at).toBeNull();
    expect(row.updated_at).toBe(NOW);
  });

  test("TC-36: update with a value the schema rejects fails and leaves the row unchanged", async () => {
    await repo.create({ id: "med-1", name: "Aspirin", now: NOW });

    await expect(repo.update("med-1", { form: "pill" }, LATER)).rejects.toThrow(/CHECK constraint failed/);

    const row = await repo.getById("med-1");
    expect(row.form).toBe("tablet");
    expect(row.updated_at).toBe(NOW);
  });

  test("TC-37: softDelete sets deleted_at, keeps the row, and a second call changes nothing", async () => {
    await repo.create({ id: "med-1", name: "Aspirin", now: NOW });

    expect(await repo.softDelete("med-1", LATER)).toBe(1);
    expect(await repo.softDelete("med-1", "2026-12-03T00:00:00.000Z")).toBe(0);

    const row = await repo.getById("med-1");
    expect(row).not.toBeNull();
    expect(row.deleted_at).toBe(LATER);
    expect(row.updated_at).toBe(LATER);
  });

  test("TC-38: listActive hides soft-deleted rows, keeps paused ones, and sorts by name", async () => {
    await repo.create({ id: "med-b", name: "banana pill", now: NOW });
    await repo.create({ id: "med-a", name: "Aspirin", now: NOW });
    await repo.create({ id: "med-c", name: "Paused Med", is_active: 0, now: NOW });
    await repo.create({ id: "med-d", name: "Deleted Med", now: NOW });
    await repo.softDelete("med-d", LATER);

    const rows = await repo.listActive();

    expect(rows.map((row) => row.id)).toEqual(["med-a", "med-b", "med-c"]);
  });

  test("TC-39: update does nothing on a soft-deleted medication", async () => {
    await repo.create({ id: "med-1", name: "Aspirin", now: NOW });
    await repo.softDelete("med-1", LATER);

    expect(await repo.update("med-1", { name: "Renamed" }, LATER)).toBe(0);
    expect((await repo.getById("med-1")).name).toBe("Aspirin");
  });
});
