import { needsOnboarding } from "../onboarding";

describe("needsOnboarding", () => {
  test("TC-464: the default settings row, with no acceptance time, needs onboarding", () => {
    expect(needsOnboarding({ onboarding_accepted_at: null })).toBe(true);
  });

  test("TC-465: a saved acceptance time means onboarding is already done", () => {
    expect(needsOnboarding({ onboarding_accepted_at: "2026-12-16T18:00:00.000Z" })).toBe(false);
  });

  test("TC-466: an empty acceptance time still needs onboarding", () => {
    expect(needsOnboarding({ onboarding_accepted_at: "" })).toBe(true);
  });

  test("TC-467: a missing settings row needs onboarding", () => {
    expect(needsOnboarding(null)).toBe(true);
    expect(needsOnboarding(undefined)).toBe(true);
  });
});