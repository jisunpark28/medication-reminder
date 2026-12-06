import { CHANNEL_ID } from "../channel";
import { createPermissions } from "../permissions";

function android(version = 34) {
  return { OS: "android", Version: version };
}

function fakeNotifications(overrides = {}) {
  return {
    setNotificationChannelAsync: jest.fn().mockResolvedValue(null),
    getPermissionsAsync: jest.fn().mockResolvedValue({ status: "undetermined", granted: false }),
    requestPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
    getExactAlarmPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
    requestExactAlarmPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
    ...overrides,
  };
}

describe("createPermissions", () => {
  test("TC-159: requestNotificationPermission creates the channel before requesting permission", async () => {
    const notifications = fakeNotifications();
    const api = createPermissions({ notifications, platform: android() });

    await api.requestNotificationPermission();

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      CHANNEL_ID,
      expect.objectContaining({ name: "Medication reminders" })
    );
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(notifications.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(
      notifications.requestPermissionsAsync.mock.invocationCallOrder[0]
    );
  });

  test("TC-160: requestNotificationPermission skips the prompt when already granted", async () => {
    const notifications = fakeNotifications({
      getPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
    });
    const api = createPermissions({ notifications, platform: android() });

    const status = await api.requestNotificationPermission();

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(status).toEqual({ notifications: "granted", exactAlarm: "granted" });
  });

  test("TC-161: requestNotificationPermission requests when denied and returns the new status", async () => {
    const notifications = fakeNotifications({
      getPermissionsAsync: jest
        .fn()
        .mockResolvedValueOnce({ status: "denied", granted: false })
        .mockResolvedValueOnce({ status: "denied", granted: false }),
      requestPermissionsAsync: jest.fn().mockResolvedValue({ status: "denied", granted: false }),
    });
    const api = createPermissions({ notifications, platform: android() });

    const status = await api.requestNotificationPermission();

    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(status.notifications).toBe("denied");
  });

  test("TC-162: exactAlarm is not-required on Android below API 31", async () => {
    const notifications = fakeNotifications();
    const api = createPermissions({ notifications, platform: android(30) });

    const status = await api.getReminderPermissionStatus();

    expect(status.exactAlarm).toBe("not-required");
    expect(notifications.getExactAlarmPermissionsAsync).not.toHaveBeenCalled();
  });

  test("TC-163: exactAlarm is not-required on iOS", async () => {
    const notifications = fakeNotifications();
    const api = createPermissions({ notifications, platform: { OS: "ios", Version: "18.0" } });

    const status = await api.getReminderPermissionStatus();

    expect(status.exactAlarm).toBe("not-required");
    expect(notifications.getExactAlarmPermissionsAsync).not.toHaveBeenCalled();
  });

  test("TC-164: requestExactAlarmPermission requests when exactAlarm is denied", async () => {
    const notifications = fakeNotifications({
      getPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
      getExactAlarmPermissionsAsync: jest
        .fn()
        .mockResolvedValueOnce({ status: "denied", granted: false })
        .mockResolvedValueOnce({ status: "granted", granted: true }),
      requestExactAlarmPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
    });
    const api = createPermissions({ notifications, platform: android(31) });

    const status = await api.requestExactAlarmPermission();

    expect(notifications.requestExactAlarmPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(status).toEqual({ notifications: "granted", exactAlarm: "granted" });
  });

  test("TC-165: requestExactAlarmPermission does not request when exactAlarm is already granted", async () => {
    const notifications = fakeNotifications({
      getPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
      getExactAlarmPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
    });
    const api = createPermissions({ notifications, platform: android() });

    const status = await api.requestExactAlarmPermission();

    expect(notifications.requestExactAlarmPermissionsAsync).not.toHaveBeenCalled();
    expect(status).toEqual({ notifications: "granted", exactAlarm: "granted" });
  });

  test("TC-166: missing getExactAlarmPermissionsAsync is treated as not-required", async () => {
    const notifications = fakeNotifications({
      getPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", granted: true }),
      getExactAlarmPermissionsAsync: undefined,
    });
    const api = createPermissions({ notifications, platform: android() });

    const status = await api.getReminderPermissionStatus();

    expect(status).toEqual({ notifications: "granted", exactAlarm: "not-required" });
  });

  test("TC-167: getReminderPermissionStatus maps granted, denied, and undetermined", async () => {
    const notifications = fakeNotifications({
      getExactAlarmPermissionsAsync: jest.fn().mockResolvedValue({ status: "denied", granted: false }),
    });
    const api = createPermissions({ notifications, platform: android() });

    notifications.getPermissionsAsync.mockResolvedValueOnce({ status: "granted", granted: true });
    expect(await api.getReminderPermissionStatus()).toEqual({
      notifications: "granted",
      exactAlarm: "denied",
    });

    notifications.getPermissionsAsync.mockResolvedValueOnce({ status: "denied", granted: false });
    expect(await api.getReminderPermissionStatus()).toEqual({
      notifications: "denied",
      exactAlarm: "denied",
    });

    notifications.getPermissionsAsync.mockResolvedValueOnce({ status: "undetermined", granted: false });
    expect(await api.getReminderPermissionStatus()).toEqual({
      notifications: "undetermined",
      exactAlarm: "denied",
    });
  });

  test("TC-168: requestExactAlarmPermission does not request when exactAlarm is not-required", async () => {
    const notifications = fakeNotifications();
    const api = createPermissions({ notifications, platform: android(30) });

    const status = await api.requestExactAlarmPermission();

    expect(notifications.requestExactAlarmPermissionsAsync).not.toHaveBeenCalled();
    expect(status.exactAlarm).toBe("not-required");
  });
});
