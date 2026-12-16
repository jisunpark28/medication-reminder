import { planNotificationTodayNavigation, TODAY_HREF } from "../notificationTodayNavigation";

describe("planNotificationTodayNavigation", () => {
  test("TC-416: a new reminder tap opens the Today tab with dismissTo", () => {
    expect(TODAY_HREF).toBe("/today");
    expect(
      planNotificationTodayNavigation({ requestId: 1, handledRequestId: 0, navigationReady: true })
    ).toEqual({ navigate: true, href: "/today", method: "dismissTo" });
  });

  test("TC-417: a cold-start tap waits until the root navigator is ready", () => {
    expect(
      planNotificationTodayNavigation({ requestId: 1, handledRequestId: 0, navigationReady: false })
    ).toEqual({ navigate: false });
    // Once the navigator is ready, the same waiting request navigates.
    expect(
      planNotificationTodayNavigation({ requestId: 1, handledRequestId: 0, navigationReady: true })
    ).toEqual({ navigate: true, href: "/today", method: "dismissTo" });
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
    ).toEqual({ navigate: true, href: "/today", method: "dismissTo" });
  });
});
