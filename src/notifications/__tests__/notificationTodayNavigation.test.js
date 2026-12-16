import { planNotificationTodayNavigation, TODAY_HREF } from "../notificationTodayNavigation";

describe("planNotificationTodayNavigation", () => {
  test("TC-416: a new reminder tap opens the Today tab with navigate", () => {
    expect(TODAY_HREF).toBe("/today");
    expect(
      planNotificationTodayNavigation({ requestId: 1, handledRequestId: 0, navigationReady: true })
    ).toEqual({ navigate: true, href: "/today", method: "navigate" });
  });

  test("TC-417: a cold-start tap waits until the root navigator is ready", () => {
    expect(
      planNotificationTodayNavigation({ requestId: 1, handledRequestId: 0, navigationReady: false })
    ).toEqual({ navigate: false });
    // Once the navigator is ready, the same waiting request navigates.
    expect(
      planNotificationTodayNavigation({ requestId: 1, handledRequestId: 0, navigationReady: true })
    ).toEqual({ navigate: true, href: "/today", method: "navigate" });
  });

  test("TC-418: a request that was already handled does not navigate again", () => {
    expect(
      planNotificationTodayNavigation({ requestId: 2, handledRequestId: 2, navigationReady: true })
    ).toEqual({ navigate: false });
  });

  test("TC-419: a normal launch without a reminder tap does not navigate", () => {
    expect(
      planNotificationTodayNavigation({ requestId: 0, handledRequestId: 0, navigationReady: true })
    ).toEqual({ navigate: false });
    expect(planNotificationTodayNavigation({})).toEqual({ navigate: false });
  });

  test("TC-420: a later tap is a new request and navigates to Today again", () => {
    expect(
      planNotificationTodayNavigation({ requestId: 3, handledRequestId: 2, navigationReady: true })
    ).toEqual({ navigate: true, href: "/today", method: "navigate" });
  });
  test("TC-452: a reminder tap navigates to Today with navigate, which tab navigators handle (dismissTo left Medications selected)", () => {
    const plan = planNotificationTodayNavigation({ requestId: 1, handledRequestId: 0, navigationReady: true });
    expect(plan.method).toBe("navigate");
    expect(plan.href).toBe("/today");
  });
});

describe("planNotificationTodayNavigation and the onboarding gate", () => {
  test("TC-487: before agreement, a reminder tap does not open Today", () => {
    expect(
      planNotificationTodayNavigation({
        requestId: 1,
        handledRequestId: 0,
        navigationReady: true,
        gateStatus: "needed",
      })
    ).toEqual({ navigate: false });
  });

  test("TC-488: while settings are loading, a reminder tap waits and does not open Today", () => {
    expect(
      planNotificationTodayNavigation({
        requestId: 1,
        handledRequestId: 0,
        navigationReady: true,
        gateStatus: "loading",
      })
    ).toEqual({ navigate: false });
  });

  test("TC-489: after agreement, a reminder tap opens Today as before", () => {
    expect(
      planNotificationTodayNavigation({
        requestId: 1,
        handledRequestId: 0,
        navigationReady: true,
        gateStatus: "done",
      })
    ).toEqual({ navigate: true, href: "/today", method: "navigate" });
  });

  test("TC-490: a tap held before agreement opens Today once onboarding is done", () => {
    const tap = { requestId: 1, handledRequestId: 0, navigationReady: true };
    expect(planNotificationTodayNavigation({ ...tap, gateStatus: "needed" })).toEqual({ navigate: false });
    expect(planNotificationTodayNavigation({ ...tap, gateStatus: "done" })).toEqual({
      navigate: true,
      href: "/today",
      method: "navigate",
    });
  });
});