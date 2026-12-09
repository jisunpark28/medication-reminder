// The first-save permission step (feat/phase2-medications-ui Step 7).
// When a medication is saved for the first time, ask for notification
// permission once, and tell the screen whether to explain exact alarms.
// The "already done" marker is app_settings.notification_permission_asked_at.
// No React and no expo import: `permissions` and `settings` are injected.

import { getReminderBanner } from "./permissionBanner";

/**
 * True only on the first save, while the system has not been asked yet.
 * Once the step is recorded (askedAt is set) the user is never asked again,
 * whatever they answered. A granted or denied status needs no prompt.
 * @param {{ askedAt: string|null, status: { notifications?: string } }} input
 * @returns {boolean}
 */
export function shouldAskPermissionOnSave({ askedAt, status }) {
  return askedAt == null && status?.notifications === "undetermined";
}

/**
 * The exact-alarm explainer, or null. Shown only when notifications are on
 * but exact alarms are not allowed; the wording of the action comes from
 * getReminderBanner, so the banner and the explainer stay in step.
 * @param {{ notifications?: string, exactAlarm?: string } | null | undefined} status
 * @returns {{ kind: "exact-alarm-explainer", title: string, message: string,
 *   actionLabel: string, action: string } | null}
 */
export function getExactAlarmExplainer(status) {
  const banner = getReminderBanner(status);
  if (banner.kind !== "exact-alarm-off") {
    return null;
  }
  return {
    kind: "exact-alarm-explainer",
    title: "Allow exact alarms?",
    message:
      "Android needs your permission to fire medication reminders at the exact time. " +
      "Without it, reminders may arrive late.",
    actionLabel: banner.actionLabel,
    action: banner.action,
  };
}

/**
 * Build the step that runs after a medication was saved successfully.
 * run() does nothing (returns null) once the step has been recorded.
 * Otherwise it asks for notification permission if the status is
 * undetermined, records notification_permission_asked_at, and returns the
 * status together with the exact-alarm explainer (or null).
 * The marker is written for every first save, also when permission was
 * already granted or denied, so later saves stay quiet; the Medications
 * banner keeps reminding the user while notifications are off.
 * Edit saves count too: the step runs once, on whichever save comes first.
 * @param {{ settings: { get: Function, update: Function },
 *   permissions: { getReminderPermissionStatus: Function,
 *     requestNotificationPermission: Function },
 *   clock?: () => string }} deps `clock` returns an ISO string
 */
export function createFirstSavePermission({
  settings,
  permissions,
  clock = () => new Date().toISOString(),
}) {
  return {
    /**
     * @returns {Promise<null | { status: object, explainer: object|null }>}
     */
    async run() {
      const row = await settings.get();
      const askedAt = row?.notification_permission_asked_at ?? null;
      if (askedAt !== null) {
        return null;
      }
      let status = await permissions.getReminderPermissionStatus();
      if (shouldAskPermissionOnSave({ askedAt, status })) {
        status = await permissions.requestNotificationPermission();
      }
      const now = clock();
      await settings.update({ notification_permission_asked_at: now }, now);
      return { status, explainer: getExactAlarmExplainer(status) };
    },
  };
}
