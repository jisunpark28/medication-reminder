import {
  ACTION_OPEN_SETTINGS,
  ACTION_REQUEST_EXACT_ALARM,
  ACTION_REQUEST_NOTIFICATIONS,
  getReminderBanner,
} from "../permissionBanner";

describe("getReminderBanner", () => {
  test("TC-218: no banner when notifications and exact alarms are allowed, or nothing was read yet", () => {
    expect(getReminderBanner({ notifications: "granted", exactAlarm: "granted" })).toEqual({ kind: "none" });
    expect(getReminderBanner(null)).toEqual({ kind: "none" });
    expect(getReminderBanner(undefined)).toEqual({ kind: "none" });
  });

  test("TC-219: notifications off shows one banner: ask when undetermined, open settings when denied", () => {
    expect(getReminderBanner({ notifications: "undetermined", exactAlarm: "granted" })).toEqual({
      kind: "notifications-off",
      message: "Notifications are off, so reminders will not appear.",
      actionLabel: "Turn on notifications",
      action: ACTION_REQUEST_NOTIFICATIONS,
    });
    expect(getReminderBanner({ notifications: "denied", exactAlarm: "granted" })).toEqual({
      kind: "notifications-off",
      message: "Notifications are off, so reminders will not appear.",
      actionLabel: "Open settings",
      action: ACTION_OPEN_SETTINGS,
    });
  });

  test("TC-220: exact alarm not allowed explains that reminders may be late", () => {
    expect(getReminderBanner({ notifications: "granted", exactAlarm: "denied" })).toEqual({
      kind: "exact-alarm-off",
      message: "Exact alarm not allowed. Reminders may arrive late.",
      actionLabel: "Allow exact alarms",
      action: ACTION_REQUEST_EXACT_ALARM,
    });
  });

  test("TC-221: when both are off, only the notifications banner shows", () => {
    expect(getReminderBanner({ notifications: "denied", exactAlarm: "denied" }).kind).toBe("notifications-off");
    expect(getReminderBanner({ notifications: "undetermined", exactAlarm: "denied" }).kind).toBe("notifications-off");
  });

  test("TC-222: exact alarm not-required (iOS, Android 11 or lower) never shows the exact alarm banner", () => {
    expect(getReminderBanner({ notifications: "granted", exactAlarm: "not-required" })).toEqual({ kind: "none" });
  });
});