// Pure display logic for the Settings screen (wireframe 5.6): what each
// permission row says, and the "Reminders not firing?" checklist.
// The actions and button labels are the ones getReminderBanner already uses,
// so the banner, the rows and the first-save explainer stay in step.
// No React and no expo imports, so it is tested in Jest.

import {
  ACTION_OPEN_SETTINGS,
  ACTION_REQUEST_EXACT_ALARM,
  ACTION_REQUEST_NOTIFICATIONS,
} from "./permissionBanner";

const CHECKING = "Checking...";

function notificationsRow(status) {
  if (!status) {
    return { id: "notifications", title: "Notifications", value: CHECKING };
  }
  if (status.notifications === "granted") {
    return { id: "notifications", title: "Notifications", value: "On", ok: true };
  }
  if (status.notifications === "undetermined") {
    return {
      id: "notifications",
      title: "Notifications",
      value: "Not asked yet",
      ok: false,
      actionLabel: "Turn on notifications",
      action: ACTION_REQUEST_NOTIFICATIONS,
    };
  }
  return {
    id: "notifications",
    title: "Notifications",
    value: "Off",
    ok: false,
    actionLabel: "Open settings",
    action: ACTION_OPEN_SETTINGS,
  };
}

function exactAlarmRow(status) {
  if (!status) {
    return { id: "exact-alarm", title: "Exact alarms", value: CHECKING };
  }
  if (status.exactAlarm === "denied") {
    return {
      id: "exact-alarm",
      title: "Exact alarms",
      value: "Not allowed",
      ok: false,
      actionLabel: "Allow exact alarms",
      action: ACTION_REQUEST_EXACT_ALARM,
    };
  }
  if (status.exactAlarm === "granted") {
    return { id: "exact-alarm", title: "Exact alarms", value: "Allowed", ok: true };
  }
  return { id: "exact-alarm", title: "Exact alarms", value: "Not needed on this phone", ok: true };
}

/**
 * The two permission rows of Settings, from what getReminderPermissionStatus()
 * returns (or null before it has been read).
 * @param {{ notifications?: string, exactAlarm?: string } | null | undefined} status
 * @returns {{ id: string, title: string, value: string, ok?: boolean,
 *   actionLabel?: string, action?: string }[]} notifications row, then exact alarm row
 */
export function getPermissionRows(status) {
  return [notificationsRow(status), exactAlarmRow(status)];
}

/**
 * The "Reminders not firing?" checklist. Steps 1 and 2 follow the real
 * permission status: "ok", "fix", or "check" when it is not known yet.
 * The other steps cannot be read by the app, so they are always "check".
 * @param {{ notifications?: string, exactAlarm?: string } | null | undefined} status
 * @returns {{ id: string, text: string, state: "ok"|"fix"|"check" }[]}
 */
export function getReminderGuide(status) {
  const notificationsState = !status
    ? "check"
    : status.notifications === "granted"
      ? "ok"
      : "fix";
  const exactState = !status ? "check" : status.exactAlarm === "denied" ? "fix" : "ok";
  return [
    {
      id: "notifications",
      text: "Notifications are allowed for this app.",
      state: notificationsState,
    },
    {
      id: "exact-alarm",
      text: "Exact alarms are allowed, so reminders arrive on time.",
      state: exactState,
    },
    {
      id: "battery",
      text: "Battery use is Unrestricted: open app settings, then Battery.",
      state: "check",
    },
    {
      id: "do-not-disturb",
      text: "Do Not Disturb is off, or it allows this app.",
      state: "check",
    },
    {
      id: "clock",
      text: "Your phone's date, time, and time zone are set automatically.",
      state: "check",
    },
  ];
}
