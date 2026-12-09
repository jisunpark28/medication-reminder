import { openTestDatabase } from "../../test-utils/testDb";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import {
  createReduceMotionSettings,
  overrideForToggle,
  resolveReduceMotion,
} from "../reduceMotion";

const NOW = "2026-12-09T22:00:00.000Z";

describe("resolveReduceMotion", () => {
  test("TC-308: with no override the OS setting is used, and an override wins over the OS", () => {
    expect(resolveReduceMotion({ os: true, override: null })).toBe(true);
    expect(resolveReduceMotion({ os: false, override: null })).toBe(false);
    expect(resolveReduceMotion({ os: false, override: true })).toBe(true);
    expect(resolveReduceMotion({ os: true, override: false })).toBe(false);
  });
});

describe("overrideForToggle", () => {
  test("TC-309: a toggle that differs from the OS becomes an override, one that matches the OS clears it", () => {
    expect(overrideForToggle({ os: false, desired: true })).toBe(true);
    expect(overrideForToggle({ os: true, desired: false })).toBe(false);
    expect(overrideForToggle({ os: false, desired: false })).toBeNull();
    expect(overrideForToggle({ os: true, desired: true })).toBeNull();
  });
});

describe("createReduceMotionSettings", () => {
  let raw;
  let settings;
  let store;

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    settings = createSettingsRepository(opened.db);
    store = createReduceMotionSettings({ settings, clock: () => NOW });
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-310: a fresh database has no override, so the app follows the OS", async () => {
    await expect(store.getOverride()).resolves.toBeNull();
  });

  test("TC-311: turning Reduce Motion on while the OS has it off is stored and read back as true", async () => {
    await store.setFromToggle({ os: false, desired: true });

    await expect(store.getOverride()).resolves.toBe(true);
    expect((await settings.get()).reduce_motion_override).toBe(1);
  });

  test("TC-312: turning it back to the OS value clears the override in the database", async () => {
    await store.setFromToggle({ os: false, desired: true });

    await store.setFromToggle({ os: false, desired: false });

    await expect(store.getOverride()).resolves.toBeNull();
    expect((await settings.get()).reduce_motion_override).toBeNull();
  });
});
