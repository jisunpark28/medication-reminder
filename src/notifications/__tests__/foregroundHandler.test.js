import { createFakeNotifications } from "../../test-utils/fakeNotifications";
import { createForegroundHandler, installForegroundHandler } from "../foregroundHandler";

describe("foreground handler", () => {
  test("TC-223: a reminder that arrives in the foreground shows as banner and list, with sound and no badge", async () => {
    const handler = createForegroundHandler();

    expect(await handler.handleNotification({ request: { identifier: "dose-08:00" } })).toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });

  test("TC-224: installForegroundHandler registers the handler with the notifications module once", () => {
    const notifications = createFakeNotifications();

    const handler = installForegroundHandler({ notifications });

    expect(notifications.setNotificationHandler).toHaveBeenCalledTimes(1);
    expect(notifications.setNotificationHandler).toHaveBeenCalledWith(handler);
    expect(typeof handler.handleNotification).toBe("function");
  });
});