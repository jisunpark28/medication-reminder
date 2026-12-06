import { ensureReminderChannel } from "./channel";

const EXACT_ALARM_MIN_API = 31;

function isExactAlarmRequired(platform) {
  return platform.OS === "android" && Number(platform.Version) >= EXACT_ALARM_MIN_API;
}

function notificationStatusFrom(result) {
  if (result && (result.granted === true || result.status === "granted")) {
    return "granted";
  }
  if (result && result.status === "undetermined") {
    return "undetermined";
  }
  return "denied";
}

function exactAlarmStatusFrom(result) {
  if (result && (result.granted === true || result.status === "granted")) {
    return "granted";
  }
  return "denied";
}

/**
 * Helpers for notification and exact-alarm permission.
 * `notifications` is the expo-notifications module; `platform` matches
 * React Native's Platform (`OS` and `Version`).
 * @param {{ notifications: object, platform: { OS: string, Version?: number|string } }} deps
 */
export function createPermissions({ notifications, platform }) {
  /**
   * Read the current notification and exact-alarm status without prompting.
   * exactAlarm is `not-required` off Android, below API 31, or when the
   * exact-alarm API is missing from the notifications module.
   * @returns {Promise<{ notifications: 'granted'|'denied'|'undetermined',
   *   exactAlarm: 'granted'|'denied'|'not-required' }>}
   */
  async function getReminderPermissionStatus() {
    const notificationResult = await notifications.getPermissionsAsync();
    let exactAlarm = "not-required";
    if (
      isExactAlarmRequired(platform) &&
      typeof notifications.getExactAlarmPermissionsAsync === "function"
    ) {
      const exactResult = await notifications.getExactAlarmPermissionsAsync();
      exactAlarm = exactAlarmStatusFrom(exactResult);
    }
    return {
      notifications: notificationStatusFrom(notificationResult),
      exactAlarm,
    };
  }

  /**
   * Ensure the reminder channel exists, then request notification permission
   * unless it is already granted. The channel is created first because
   * Android 13+ should show the prompt after the channel exists.
   * @returns {Promise<{ notifications: 'granted'|'denied'|'undetermined',
   *   exactAlarm: 'granted'|'denied'|'not-required' }>}
   */
  async function requestNotificationPermission() {
    await ensureReminderChannel({ notifications, platform });
    const current = await getReminderPermissionStatus();
    if (current.notifications === "granted") {
      return current;
    }
    await notifications.requestPermissionsAsync();
    return getReminderPermissionStatus();
  }

  /**
   * Request exact-alarm permission when it is required and not yet granted.
   * Otherwise returns the current status without prompting.
   * @returns {Promise<{ notifications: 'granted'|'denied'|'undetermined',
   *   exactAlarm: 'granted'|'denied'|'not-required' }>}
   */
  async function requestExactAlarmPermission() {
    const current = await getReminderPermissionStatus();
    if (
      current.exactAlarm !== "denied" ||
      typeof notifications.requestExactAlarmPermissionsAsync !== "function"
    ) {
      return current;
    }
    await notifications.requestExactAlarmPermissionsAsync();
    return getReminderPermissionStatus();
  }

  return {
    getReminderPermissionStatus,
    requestNotificationPermission,
    requestExactAlarmPermission,
  };
}
