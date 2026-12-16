import { openTestDatabase, NOW, LATER } from "../../test-utils/testDb";
import { createMedicationRepository } from "../medicationRepository";
import { createDoseLogRepository } from "../doseLogRepository";

describe("doseLogRepository", () => {
  let raw;
  let meds;
  let repo;
  let aspirin;

  function fixedLog(overrides = {}) {
    return {
      id: "log-1",
      medication: aspirin,
      scheduled_date: "2026-12-02",
      scheduled_time: "08:00",
      tz: "America/Toronto",
      status: "taken",
      taken_at: NOW,
      now: NOW,
      ...overrides,
    };
  }

  function intervalLog(overrides = {}) {
    return fixedLog({ id: "log-i1", scheduled_time: "08:00", dose_index: 1, ...overrides });
  }

  beforeEach(async () => {
    const opened = openTestDatabase();
    raw = opened.raw;
    meds = createMedicationRepository(opened.db);
    repo = createDoseLogRepository(opened.db);
    aspirin = await meds.create({ id: "med-1", name: "Aspirin", dosage: "100mg", now: NOW });
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-50: create copies medication name and dosage into the snapshot columns", async () => {
    const row = await repo.create(fixedLog());

    expect(row).toMatchObject({
      id: "log-1",
      medication_id: "med-1",
      schedule_id: null,
      medication_name_snapshot: "Aspirin",
      dosage_snapshot: "100mg",
      scheduled_date: "2026-12-02",
      scheduled_time: "08:00",
      tz: "America/Toronto",
      dose_index: null,
      status: "taken",
      taken_at: NOW,
      note: null,
      created_at: NOW,
      updated_at: NOW,
    });
  });

  test("TC-51: snapshots stay unchanged after the medication is renamed", async () => {
    await repo.create(fixedLog());

    await meds.update("med-1", { name: "Aspirin EC", dosage: "81mg" }, LATER);

    const row = await repo.getById("log-1");
    expect(row.medication_name_snapshot).toBe("Aspirin");
    expect(row.dosage_snapshot).toBe("100mg");
    expect((await meds.getById("med-1")).name).toBe("Aspirin EC");
  });

  test("TC-52: create without a medication throws", async () => {
    await expect(repo.create(fixedLog({ medication: undefined }))).rejects.toThrow(
      /medication is required/
    );
  });

  test("TC-53: create enforces the schema (taken needs taken_at, one log per fixed slot)", async () => {
    await expect(
      repo.create(fixedLog({ id: "log-x", status: "taken", taken_at: null }))
    ).rejects.toThrow(/CHECK constraint failed/);

    await repo.create(fixedLog());
    await expect(repo.create(fixedLog({ id: "log-2" }))).rejects.toThrow(/UNIQUE constraint failed/);
  });

  test("TC-54: createIfAbsent inserts once and ignores a second log for the same fixed slot", async () => {
    expect(await repo.createIfAbsent(fixedLog({ status: "missed", taken_at: null }))).toBe(true);
    expect(await repo.createIfAbsent(fixedLog({ id: "log-2", status: "missed", taken_at: null }))).toBe(false);

    expect(await repo.listByDate("2026-12-02")).toHaveLength(1);
  });

  test("TC-55: createIfAbsent ignores a second log for the same interval dose index", async () => {
    expect(await repo.createIfAbsent(intervalLog({ status: "missed", taken_at: null }))).toBe(true);
    expect(
      await repo.createIfAbsent(
        intervalLog({ id: "log-i1b", scheduled_time: "09:00", status: "missed", taken_at: null })
      )
    ).toBe(false);

    expect(await repo.listByDate("2026-12-02")).toHaveLength(1);
  });

  test("TC-56: listByDate returns only that date, sorted by time then dose index", async () => {
    await repo.create(fixedLog({ id: "log-late", scheduled_time: "20:00" }));
    await repo.create(fixedLog({ id: "log-early", scheduled_time: "08:00" }));
    await repo.create(fixedLog({ id: "log-other-day", scheduled_date: "2026-12-03" }));

    const rows = await repo.listByDate("2026-12-02");

    expect(rows.map((row) => row.id)).toEqual(["log-early", "log-late"]);
    expect(await repo.listByDate("2026-12-31")).toEqual([]);
  });

  test("TC-57: listByDateRange includes both end dates and sorts by date", async () => {
    await repo.create(fixedLog({ id: "d1", scheduled_date: "2026-12-01" }));
    await repo.create(fixedLog({ id: "d2", scheduled_date: "2026-12-02" }));
    await repo.create(fixedLog({ id: "d3", scheduled_date: "2026-12-03" }));
    await repo.create(fixedLog({ id: "d4", scheduled_date: "2026-12-04" }));

    const rows = await repo.listByDateRange("2026-12-02", "2026-12-03");

    expect(rows.map((row) => row.id)).toEqual(["d2", "d3"]);
  });

  test("TC-58: findSlot finds a fixed slot by time and an interval slot by dose index", async () => {
    await repo.create(fixedLog());
    await repo.create(intervalLog({ id: "log-i2", scheduled_time: "12:00", dose_index: 2 }));

    expect((await repo.findSlot("med-1", "2026-12-02", { time: "08:00" })).id).toBe("log-1");
    expect((await repo.findSlot("med-1", "2026-12-02", { doseIndex: 2 })).id).toBe("log-i2");
  });

  test("TC-59: findSlot returns null when there is no matching log", async () => {
    await repo.create(fixedLog());

    expect(await repo.findSlot("med-1", "2026-12-02", { time: "09:00" })).toBeNull();
    expect(await repo.findSlot("med-1", "2026-12-02", { doseIndex: 1 })).toBeNull();
    expect(await repo.findSlot("med-1", "2026-12-03", { time: "08:00" })).toBeNull();
    expect(await repo.findSlot("other-med", "2026-12-02", { time: "08:00" })).toBeNull();
  });

  test("TC-60: findSlot throws when the slot has neither doseIndex nor time", async () => {
    await expect(repo.findSlot("med-1", "2026-12-02", {})).rejects.toThrow(/doseIndex or time/);
  });

  test("TC-61: updateStatus to taken sets taken_at and updated_at", async () => {
    await repo.create(fixedLog({ status: "missed", taken_at: null }));

    expect(await repo.updateStatus("log-1", "taken", LATER, LATER)).toBe(1);

    const row = await repo.getById("log-1");
    expect(row.status).toBe("taken");
    expect(row.taken_at).toBe(LATER);
    expect(row.updated_at).toBe(LATER);
    expect(row.created_at).toBe(NOW);
  });

  test("TC-62: updateStatus to skipped clears taken_at", async () => {
    await repo.create(fixedLog());

    await repo.updateStatus("log-1", "skipped", null, LATER);

    const row = await repo.getById("log-1");
    expect(row.status).toBe("skipped");
    expect(row.taken_at).toBeNull();
  });

  test("TC-63: updateStatus respects the taken_at CHECK and leaves the row unchanged on failure", async () => {
    await repo.create(fixedLog());

    await expect(repo.updateStatus("log-1", "skipped", LATER, LATER)).rejects.toThrow(
      /CHECK constraint failed/
    );
    await expect(repo.updateStatus("log-1", "taken", null, LATER)).rejects.toThrow(
      /CHECK constraint failed/
    );

    const row = await repo.getById("log-1");
    expect(row.status).toBe("taken");
    expect(row.taken_at).toBe(NOW);
    expect(row.updated_at).toBe(NOW);
  });

  test("TC-64: remove hard-deletes a log and frees the slot", async () => {
    await repo.create(fixedLog());

    expect(await repo.remove("log-1")).toBe(1);
    expect(await repo.getById("log-1")).toBeNull();
    expect(await repo.remove("log-1")).toBe(0);
    expect(await repo.createIfAbsent(fixedLog({ id: "log-2" }))).toBe(true);
  });

  test("TC-65: a log keeps its history after the medication is soft-deleted", async () => {
    await repo.create(fixedLog());

    await meds.softDelete("med-1", LATER);

    const rows = await repo.listByDate("2026-12-02");
    expect(rows).toHaveLength(1);
    expect(rows[0].medication_name_snapshot).toBe("Aspirin");
  });
  test("TC-327: updateNote stores the note and updated_at, and keeps status and taken_at", async () => {
    await repo.create(fixedLog());

    expect(await repo.updateNote("log-1", "With breakfast", LATER)).toBe(1);

    const row = await repo.getById("log-1");
    expect(row.note).toBe("With breakfast");
    expect(row.updated_at).toBe(LATER);
    expect(row.status).toBe("taken");
    expect(row.taken_at).toBe(NOW);
    expect(row.created_at).toBe(NOW);
  });

  test("TC-328: updateNote with null clears the note, and a missing id changes nothing", async () => {
    await repo.create(fixedLog({ note: "Old note" }));

    expect(await repo.updateNote("log-1", null, LATER)).toBe(1);
    expect((await repo.getById("log-1")).note).toBeNull();
    expect(await repo.updateNote("missing", "x", LATER)).toBe(0);
  });
});
