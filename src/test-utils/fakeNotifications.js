/**
 * Fake expo-notifications for the schedule service. It keeps scheduled requests
 * by identifier and returns them in the shape Android reads back: a date
 * trigger reports `value` (ms), and `delivery` is always set.
 * It also fakes permission status, the foreground handler, and notification taps:
 * change state to change what the device reports, and call emitResponse to tap.
 * Every method is a jest.fn, so tests can check calls and order.
 */
export function createFakeNotifications(
  initial = [],
  { permission = "granted", exactAlarm = "granted" } = {}
) {
  const store = new Map(initial.map((request) => [request.identifier, request]));
  const state = { permission, exactAlarm, lastResponse: null };
  const listeners = new Set();

  const readBack = (request) => {
    const { type, channelId, delivery = "bestEffort", hour, minute, date } = request.trigger;
    const trigger =
      type === "daily"
        ? { type, channelId, hour, minute, delivery }
        : { type, channelId, repeats: false, value: date, delivery };
    return { identifier: request.identifier, content: request.content, trigger };
  };

  return {
    store,
    state,
    setNotificationChannelAsync: jest.fn().mockResolvedValue(null),
    getPermissionsAsync: jest.fn(async () => ({
      status: state.permission,
      granted: state.permission === "granted",
    })),
    requestPermissionsAsync: jest.fn(async () => ({
      status: state.permission,
      granted: state.permission === "granted",
    })),
    getExactAlarmPermissionsAsync: jest.fn(async () => ({
      status: state.exactAlarm,
      granted: state.exactAlarm === "granted",
    })),
    requestExactAlarmPermissionsAsync: jest.fn(async () => ({
      status: state.exactAlarm,
      granted: state.exactAlarm === "granted",
    })),
    setNotificationHandler: jest.fn(),
    addNotificationResponseReceivedListener: jest.fn((listener) => {
      listeners.add(listener);
      return { remove: jest.fn(() => listeners.delete(listener)) };
    }),
    emitResponse: (response) => {
      state.lastResponse = response;
      listeners.forEach((listener) => listener(response));
    },
    getLastNotificationResponse: jest.fn(() => state.lastResponse),
    clearLastNotificationResponse: jest.fn(() => {
      state.lastResponse = null;
    }),
    getAllScheduledNotificationsAsync: jest.fn(async () => [...store.values()]),
    scheduleNotificationAsync: jest.fn(async (request) => {
      store.set(request.identifier, readBack(request));
      return request.identifier;
    }),
    cancelScheduledNotificationAsync: jest.fn(async (identifier) => {
      store.delete(identifier);
    }),
  };
}

/** A request as already scheduled on the device (any trigger, for foreign or stale ones). */
export function existingRequest(identifier, over = {}) {
  return {
    identifier,
    content: { title: "x", body: "x", data: {} },
    trigger: { type: "daily", channelId: "other", hour: 1, minute: 0, delivery: "bestEffort" },
    ...over,
  };
}
