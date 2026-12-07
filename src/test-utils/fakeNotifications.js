/**
 * Fake expo-notifications for the schedule service. It keeps scheduled requests
 * by identifier and returns them in the shape Android reads back: a date
 * trigger reports `value` (ms), and `delivery` is always set.
 * Every method is a jest.fn, so tests can check calls and order.
 */
export function createFakeNotifications(initial = []) {
  const store = new Map(initial.map((request) => [request.identifier, request]));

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
    setNotificationChannelAsync: jest.fn().mockResolvedValue(null),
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
