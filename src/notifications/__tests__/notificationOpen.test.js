import { createFakeNotifications } from "../../test-utils/fakeNotifications";
import {
  attachNotificationOpen,
  createNotificationOpenHandler,
  readOpenTarget,
} from "../notificationOpen";

const DEFAULT_ACTION = "expo.modules.notifications.actions.DEFAULT";

function tap({ id = "dose-08:00", ids = ["m-1"], date = 1000, action = DEFAULT_ACTION, data } = {}) {
  return {
    actionIdentifier: action,
    notification: {
      date,
      request: {
        identifier: id,
        content: { title: "Medication reminder", body: "x", data: data ?? { medicationIds: ids } },
      },
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("notification tap", () => {
  test("TC-225: a tap on a dose reminder opens Today with the medication ids", () => {
    const onOpenToday = jest.fn();
    const handler = createNotificationOpenHandler({ onOpenToday });

    expect(handler.handle(tap({ ids: ["m-1", "m-2"] }))).toBe(true);

    expect(onOpenToday).toHaveBeenCalledTimes(1);
    expect(onOpenToday).toHaveBeenCalledWith({ target: "today", medicationIds: ["m-1", "m-2"] });
  });

  test("TC-226: other apps' notifications, buttons, and empty responses are ignored; missing ids give []", () => {
    const onOpenToday = jest.fn();
    const handler = createNotificationOpenHandler({ onOpenToday });

    expect(handler.handle(tap({ id: "spike-1" }))).toBe(false);
    expect(handler.handle(tap({ action: "snooze" }))).toBe(false);
    expect(handler.handle(null)).toBe(false);
    expect(handler.handle({})).toBe(false);
    expect(onOpenToday).not.toHaveBeenCalled();

    expect(readOpenTarget(tap({ data: {} })).medicationIds).toEqual([]);
    expect(readOpenTarget(tap({ data: { medicationIds: "m-1" } })).medicationIds).toEqual([]);
    expect(readOpenTarget(tap({ ids: ["m-1", 7, null] })).medicationIds).toEqual(["m-1"]);
  });

  test("TC-227: the same tap seen by the listener and by the cold-start read opens Today once", async () => {
    const notifications = createFakeNotifications();
    const onOpenToday = jest.fn();
    const response = tap();
    notifications.state.lastResponse = response;

    attachNotificationOpen({ notifications, onOpenToday });
    notifications.emitResponse(response);
    await flush();

    expect(onOpenToday).toHaveBeenCalledTimes(1);
  });

  test("TC-228: a cold-start tap is read and cleared, later taps open Today again, and detaching stops it", async () => {
    const notifications = createFakeNotifications();
    const onOpenToday = jest.fn();
    notifications.state.lastResponse = tap({ date: 1000 });

    const detach = attachNotificationOpen({ notifications, onOpenToday });
    await flush();

    expect(onOpenToday).toHaveBeenCalledTimes(1);
    expect(onOpenToday).toHaveBeenCalledWith({ target: "today", medicationIds: ["m-1"] });
    expect(notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);

    notifications.emitResponse(tap({ date: 2000, ids: ["m-2"] }));
    expect(onOpenToday).toHaveBeenCalledTimes(2);
    expect(onOpenToday).toHaveBeenLastCalledWith({ target: "today", medicationIds: ["m-2"] });

    detach();
    notifications.emitResponse(tap({ date: 3000 }));
    expect(onOpenToday).toHaveBeenCalledTimes(2);
  });

  test("TC-229: with no cold-start tap nothing opens and nothing is cleared; a read failure does not throw", async () => {
    const notifications = createFakeNotifications();
    const onOpenToday = jest.fn();

    attachNotificationOpen({ notifications, onOpenToday });
    await flush();
    expect(onOpenToday).not.toHaveBeenCalled();
    expect(notifications.clearLastNotificationResponse).not.toHaveBeenCalled();

    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    notifications.getLastNotificationResponse.mockImplementation(() => {
      throw new Error("native unavailable");
    });
    expect(() => attachNotificationOpen({ notifications, onOpenToday })).not.toThrow();
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});