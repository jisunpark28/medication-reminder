import { openTestDatabase, NOW, LATER } from "../../test-utils/testDb";
import { createSettingsRepository } from "../settingsRepository";

describe("settingsRepository", () => {
  let raw;
  let repo;

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    repo = createSettingsRepository(opened.db);
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-66: get returns the single 'local' row with defaults", async () => {
    const row = await repo.get();

    expect(row).toMatchObject({
      id: "local",
      onboarding_accepted_at: null,
      reduce_motion_override: null,
      show_med_name_on_lock_screen: 0,
      notification_permission_asked_at: null,
      last_reconciled_date: null,
    });
    expect(typeof row.updated_at).toBe("string");
  });

  test("TC-67: update changes allow-listed columns and updated_at", async () => {
    const changes = await repo.update(
      { onboarding_accepted_at: NOW, show_med_name_on_lock_screen: 1, reduce_motion_override: 0 },
      LATER
    );

    expect(changes).toBe(1);
    const row = await repo.get();
    expect(row.onboarding_accepted_at).toBe(NOW);
    expect(row.show_med_name_on_lock_screen).toBe(1);
    expect(row.reduce_motion_override).toBe(0);
    expect(row.updated_at).toBe(LATER);
  });

  test("TC-68: update rejects unknown columns and empty fields without changing the row", async () => {
    const before = await repo.get();

    await expect(repo.update({ id: "other" }, LATER)).rejects.toThrow(/Unknown column/);
    await expect(repo.update({ updated_at: LATER }, LATER)).rejects.toThrow(/Unknown column/);
    await expect(repo.update({ not_a_column: 1 }, LATER)).rejects.toThrow(/Unknown column/);
    await expect(
      repo.update({ show_med_name_on_lock_screen: 1, "id = 'x'; --": 1 }, LATER)
    ).rejects.toThrow(/Unknown column/);
    await expect(repo.update({}, LATER)).rejects.toThrow(/No fields to update/);

    expect(await repo.get()).toEqual(before);
  });

  test("TC-69: update with a value the schema rejects fails and leaves the row unchanged", async () => {
    const before = await repo.get();

    await expect(repo.update({ show_med_name_on_lock_screen: 2 }, LATER)).rejects.toThrow(
      /CHECK constraint failed/
    );

    expect(await repo.get()).toEqual(before);
  });

  test("TC-70: getLastReconciledDate is null at first", async () => {
    expect(await repo.getLastReconciledDate()).toBeNull();
  });

  test("TC-71: setLastReconciledDate stores the date and updated_at", async () => {
    expect(await repo.setLastReconciledDate("2026-12-01", LATER)).toBe(1);

    expect(await repo.getLastReconciledDate()).toBe("2026-12-01");
    expect((await repo.get()).updated_at).toBe(LATER);
  });

  test("TC-72: there is still exactly one settings row after updates", async () => {
    await repo.update({ onboarding_accepted_at: NOW }, LATER);
    await repo.setLastReconciledDate("2026-12-01", LATER);

    expect(raw.prepare("SELECT COUNT(*) AS n FROM app_settings").get().n).toBe(1);
  });
});
