import { CHANNEL_ID, ensureReminderChannel } from "../channel";

const IMPORTANCE_HIGH = 6;
const LOCKSCREEN_VISIBILITY_PRIVATE = 2;

function fakeNotifications() {
  return {
    setNotificationChannelAsync: jest.fn().mockResolvedValue(null),
  };
}

describe("ensureReminderChannel", () => {
  test("TC-156: creates the reminders channel on Android with HIGH importance and PRIVATE lock-screen visibility", async () => {
    const notifications = fakeNotifications();

    await ensureReminderChannel({ notifications, platform: { OS: "android", Version: 34 } });

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith(CHANNEL_ID, {
      name: "Medication reminders",
      importance: IMPORTANCE_HIGH,
      lockscreenVisibility: LOCKSCREEN_VISIBILITY_PRIVATE,
    });
    expect(CHANNEL_ID).toBe("reminders");
  });

  test("TC-157: is a no-op on non-Android platforms", async () => {
    const notifications = fakeNotifications();

    await ensureReminderChannel({ notifications, platform: { OS: "ios", Version: "18.0" } });

    expect(notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });

  test("TC-158: calling twice repeats setNotificationChannelAsync with the same arguments", async () => {
    const notifications = fakeNotifications();
    const deps = { notifications, platform: { OS: "android", Version: 34 } };

    await ensureReminderChannel(deps);
    await ensureReminderChannel(deps);

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(2);
    expect(notifications.setNotificationChannelAsync.mock.calls[0]).toEqual(
      notifications.setNotificationChannelAsync.mock.calls[1]
    );
  });

  test("TC-494: keeps the reminders channel id, which was created with the Android default sound", () => {
    expect(CHANNEL_ID).toBe("reminders");
  });

  test("TC-495: creates the reminders channel with the Android default sound, keeping HIGH importance and PRIVATE lock-screen visibility", async () => {
    const notifications = fakeNotifications();

    await ensureReminderChannel({ notifications, platform: { OS: "android", Version: 34 } });

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith("reminders", {
      name: "Medication reminders",
      importance: IMPORTANCE_HIGH,
      lockscreenVisibility: LOCKSCREEN_VISIBILITY_PRIVATE,
    });
  });

  test("TC-497: CHANNEL_ID is reminders, the channel that was created with the Android default sound", () => {
    expect(CHANNEL_ID).toBe("reminders");
  });

  test("TC-498: creates the reminder channel without a custom sound, keeping HIGH importance and PRIVATE lock-screen visibility", async () => {
    const notifications = fakeNotifications();

    await ensureReminderChannel({ notifications, platform: { OS: "android", Version: 34 } });

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith(CHANNEL_ID, {
      name: "Medication reminders",
      importance: IMPORTANCE_HIGH,
      lockscreenVisibility: LOCKSCREEN_VISIBILITY_PRIVATE,
    });
  });
});
