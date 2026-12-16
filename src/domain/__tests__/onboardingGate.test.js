import {
  onboardingGateStatus,
  planOnboardingRedirect,
  shouldCoverStartup,
} from "../onboardingGate";

describe("onboardingGateStatus", () => {
  test("TC-475: before settings are read, the gate is still loading", () => {
    expect(onboardingGateStatus({ settingsLoaded: false, settings: null })).toBe("loading");
  });

  test("TC-476: settings read with no acceptance time means the notice is needed", () => {
    expect(
      onboardingGateStatus({ settingsLoaded: true, settings: { onboarding_accepted_at: null } })
    ).toBe("needed");
  });

  test("TC-477: settings read with a saved acceptance time means onboarding is done", () => {
    expect(
      onboardingGateStatus({
        settingsLoaded: true,
        settings: { onboarding_accepted_at: "2026-12-16T18:00:00.000Z" },
      })
    ).toBe("done");
  });

  test("TC-478: a successful accept in this session makes onboarding done even if the settings read is older", () => {
    expect(
      onboardingGateStatus({
        settingsLoaded: true,
        settings: { onboarding_accepted_at: null },
        acceptedInSession: true,
      })
    ).toBe("done");
  });

  test("TC-479: if settings cannot be read, the gate is an error and does not show the notice", () => {
    expect(onboardingGateStatus({ settingsLoaded: false, settingsError: true })).toBe("error");
  });
});

describe("planOnboardingRedirect", () => {
  test("TC-480: before agreement, the tabs and other app screens go to the notice", () => {
    for (const pathname of ["/", "/today", "/history", "/settings", "/medication/new", "/safety-notice"]) {
      expect(planOnboardingRedirect({ status: "needed", pathname })).toBe("/onboarding");
    }
  });

  test("TC-481: before agreement, the notice itself and the Privacy Policy stay open", () => {
    expect(planOnboardingRedirect({ status: "needed", pathname: "/onboarding" })).toBe(null);
    expect(planOnboardingRedirect({ status: "needed", pathname: "/privacy-policy" })).toBe(null);
  });

  test("TC-482: after agreement, Today opened by Agree & Continue is not sent back to the notice", () => {
    expect(planOnboardingRedirect({ status: "done", pathname: "/today" })).toBe(null);
    expect(planOnboardingRedirect({ status: "done", pathname: "/" })).toBe(null);
  });

  test("TC-483: while loading or on a settings read error, no redirect happens", () => {
    expect(planOnboardingRedirect({ status: "loading", pathname: "/" })).toBe(null);
    expect(planOnboardingRedirect({ status: "error", pathname: "/" })).toBe(null);
  });
});

describe("shouldCoverStartup", () => {
  test("TC-484: while settings are loading, the loading screen covers the app", () => {
    expect(shouldCoverStartup({ status: "loading", pathname: "/" })).toBe(true);
  });

  test("TC-485: before agreement, the tabs stay covered until the notice is the current screen", () => {
    expect(shouldCoverStartup({ status: "needed", pathname: "/" })).toBe(true);
    expect(shouldCoverStartup({ status: "needed", pathname: "/today" })).toBe(true);
    expect(shouldCoverStartup({ status: "needed", pathname: "/onboarding" })).toBe(false);
    expect(shouldCoverStartup({ status: "needed", pathname: "/privacy-policy" })).toBe(false);
  });

  test("TC-486: after agreement, or on a settings read error, nothing is covered", () => {
    expect(shouldCoverStartup({ status: "done", pathname: "/" })).toBe(false);
    expect(shouldCoverStartup({ status: "done", pathname: "/today" })).toBe(false);
    expect(shouldCoverStartup({ status: "error", pathname: "/" })).toBe(false);
  });
});