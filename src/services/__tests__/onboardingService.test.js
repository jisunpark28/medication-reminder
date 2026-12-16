import { openTestDatabase, NOW, LATER } from "../../test-utils/testDb";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import { needsOnboarding } from "../../domain/onboarding";
import { createOnboardingService } from "../onboardingService";

describe("onboardingService.accept", () => {
  let raw;
  let settings;

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    settings = createSettingsRepository(opened.db);
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-468: accept stores the clock time in onboarding_accepted_at and updated_at", async () => {
    const service = createOnboardingService({ settings, clock: () => NOW });

    await service.accept();

    const row = await settings.get();
    expect(row.onboarding_accepted_at).toBe(NOW);
    expect(row.updated_at).toBe(NOW);
  });

  test("TC-469: after accept, needsOnboarding is false", async () => {
    const service = createOnboardingService({ settings, clock: () => NOW });

    await service.accept();

    expect(needsOnboarding(await settings.get())).toBe(false);
  });

  test("TC-470: accepting again keeps the first acceptance time", async () => {
    const first = createOnboardingService({ settings, clock: () => NOW });
    await first.accept();

    const second = createOnboardingService({ settings, clock: () => LATER });
    await second.accept();

    const row = await settings.get();
    expect(row.onboarding_accepted_at).toBe(NOW);
  });

  test("TC-471: accept does not change the other settings columns", async () => {
    const before = await settings.get();
    const service = createOnboardingService({ settings, clock: () => NOW });

    await service.accept();

    const after = await settings.get();
    expect(after.reduce_motion_override).toBe(before.reduce_motion_override);
    expect(after.show_med_name_on_lock_screen).toBe(before.show_med_name_on_lock_screen);
    expect(after.notification_permission_asked_at).toBe(before.notification_permission_asked_at);
    expect(after.last_reconciled_date).toBe(before.last_reconciled_date);
  });
});

describe("onboardingService.readSettings", () => {
  let raw;
  let settings;

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    settings = createSettingsRepository(opened.db);
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-491: readSettings returns the settings row, which needs onboarding before accept", async () => {
    const service = createOnboardingService({ settings, clock: () => NOW });

    const row = await service.readSettings();

    expect(row.id).toBe("local");
    expect(row.onboarding_accepted_at).toBe(null);
    expect(needsOnboarding(row)).toBe(true);
  });

  test("TC-492: readSettings after accept returns the saved acceptance time", async () => {
    const service = createOnboardingService({ settings, clock: () => NOW });
    await service.accept();

    const row = await service.readSettings();

    expect(row.onboarding_accepted_at).toBe(NOW);
    expect(needsOnboarding(row)).toBe(false);
  });
});