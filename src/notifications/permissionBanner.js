export const ACTION_REQUEST_NOTIFICATIONS = "request-notifications";
export const ACTION_OPEN_SETTINGS = "open-settings";
export const ACTION_REQUEST_EXACT_ALARM = "request-exact-alarm";

const NONE = { kind: "none" };

/**
 * Pick the one banner to show for the current reminder permissions. Order
 * (UX spec 5.2): notifications off first, then exact alarm not allowed.
 * `status` is what getReminderPermissionStatus() returns. Platform and API
 * level are already folded into it: exactAlarm is `not-required` on iOS and
 * on Android 11 or lower, so no banner is shown there. A missing status
 * (not read yet) shows nothing.
 * @param {{ notifications?: string, exactAlarm?: string } | null | undefined} status
 * @returns {{ kind: 'none' } | { kind: 'notifications-off' | 'exact-alarm-off',
 *   message: string, actionLabel: string, action: string }}
 */
export function getReminderBanner(status) {
  if (!status) {
    return NONE;
  }
  if (status.notifications === "undetermined") {
    return {
      kind: "notifications-off",
      message: "Notifications are off, so reminders will not appear.",
      actionLabel: "Turn on notifications",
      action: ACTION_REQUEST_NOTIFICATIONS,
    };
  }
  if (status.notifications === "denied") {
    return {
      kind: "notifications-off",
      message: "Notifications are off, so reminders will not appear.",
      actionLabel: "Open settings",
      action: ACTION_OPEN_SETTINGS,
    };
  }
  if (status.notifications === "granted" && status.exactAlarm === "denied") {
    return {
      kind: "exact-alarm-off",
      message: "Exact alarm not allowed. Reminders may arrive late.",
      actionLabel: "Allow exact alarms",
      action: ACTION_REQUEST_EXACT_ALARM,
    };
  }
  return NONE;
}