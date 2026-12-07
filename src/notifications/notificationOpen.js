import { isOwnAlarmId } from "../services/scheduleService";

// expo-notifications DEFAULT_ACTION_IDENTIFIER: the value for a plain tap on a notification.
const DEFAULT_ACTION = "expo.modules.notifications.actions.DEFAULT";

/**
 * Read a notification response. Returns the open target for a plain tap on one
 * of our `dose-` reminders, or null for anything else (other apps' or spike
 * notifications, buttons, malformed input). `medicationIds` comes from the
 * request data and is [] when missing.
 * @param {object | null | undefined} response expo-notifications NotificationResponse
 * @returns {{ target: 'today', medicationIds: string[], key: string } | null}
 */
export function readOpenTarget(response) {
  if (!response || response.actionIdentifier !== DEFAULT_ACTION) {
    return null;
  }
  const request = response.notification?.request;
  if (!request || !isOwnAlarmId(request.identifier)) {
    return null;
  }
  const ids = request.content?.data?.medicationIds;
  return {
    target: "today",
    medicationIds: Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [],
    key: `${request.identifier}@${response.notification.date}`,
  };
}

/**
 * Turns notification responses into one `onOpenToday({ target, medicationIds })`
 * call each. The same response arriving twice (cold-start read and listener)
 * is reported once.
 * @param {{ onOpenToday: (event: { target: 'today', medicationIds: string[] }) => void }} deps
 * @returns {{ handle: (response: object) => boolean }} handle returns true when it called onOpenToday
 */
export function createNotificationOpenHandler({ onOpenToday }) {
  let lastKey = null;
  return {
    handle(response) {
      const open = readOpenTarget(response);
      if (!open || open.key === lastKey) {
        return false;
      }
      lastKey = open.key;
      onOpenToday({ target: open.target, medicationIds: open.medicationIds });
      return true;
    },
  };
}

/**
 * Listen for taps on reminders while the app runs, and read the tap that
 * started the app (cold start). The listener is added first so no tap is
 * missed; the cold-start response is cleared after it is read, so a later
 * reload does not open it again. Returns a function that stops listening.
 * @param {{ notifications: { addNotificationResponseReceivedListener: Function,
 *   getLastNotificationResponse: Function, clearLastNotificationResponse: Function },
 *   onOpenToday: Function }} deps
 * @returns {() => void}
 */
export function attachNotificationOpen({ notifications, onOpenToday }) {
  const handler = createNotificationOpenHandler({ onOpenToday });
  const subscription = notifications.addNotificationResponseReceivedListener(handler.handle);
  let stopped = false;
  (async () => {
    try {
      const last = await notifications.getLastNotificationResponse();
      if (last && !stopped) {
        handler.handle(last);
        notifications.clearLastNotificationResponse();
      }
    } catch (error) {
      console.warn("Reading the last notification response failed", error);
    }
  })();
  return () => {
    stopped = true;
    subscription.remove();
  };
}