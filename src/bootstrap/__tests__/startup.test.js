import { createAppRuntime } from "../startup";

const GRANTED = { notifications: "granted", exactAlarm: "granted" };
const RESULT = { scheduled: ["dose-08:00"], cancelled: [], unchanged: [] };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function build(over = {}) {
  const events = [];
  const deps = {
    reconciler: { reconcile: jest.fn(async () => { events.push("reconcile"); }) },
    scheduler: { resyncAll: jest.fn(async () => { events.push("resync"); return RESULT; }) },
    permissions: {
      getReminderPermissionStatus: jest.fn(async () => { events.push("permissions"); return GRANTED; }),
      requestNotificationPermission: jest.fn(async () => ({ notifications: "granted", exactAlarm: "denied" })),
      requestExactAlarmPermission: jest.fn(async () => ({ notifications: "granted", exactAlarm: "denied" })),
    },
    openSettings: jest.fn(async () => {}),
    onPermissionStatus: jest.fn(),
    onSyncResult: jest.fn(),
    onError: jest.fn(),
    ...over,
  };
  return { runtime: createAppRuntime(deps), events, ...deps };
}

describe("createAppRuntime", () => {
  test("TC-230: start reads the permission status, then reconciles, then resyncs, and reports both", async () => {
    const { runtime, events, onPermissionStatus, onSyncResult, onError } = build();

    await runtime.start();

    expect(events).toEqual(["permissions", "reconcile", "resync"]);
    expect(onPermissionStatus).toHaveBeenCalledWith(GRANTED);
    expect(onSyncResult).toHaveBeenCalledWith(RESULT);
    expect(onError).not.toHaveBeenCalled();
  });

  test("TC-231: a failed permission read or reconcile is reported and start carries on to the resync", async () => {
    const failure = new Error("denied by system");
    const { runtime, scheduler, onError, onPermissionStatus } = build({
      permissions: {
        getReminderPermissionStatus: jest.fn().mockRejectedValue(failure),
      },
      reconciler: { reconcile: jest.fn().mockRejectedValue(new Error("db busy")) },
    });

    await expect(runtime.start()).resolves.toBeUndefined();

    expect(onError).toHaveBeenCalledWith("permissions", failure);
    expect(onError).toHaveBeenCalledWith("reconcile", expect.objectContaining({ message: "db busy" }));
    expect(onPermissionStatus).not.toHaveBeenCalled();
    expect(scheduler.resyncAll).toHaveBeenCalledTimes(1);
  });

  test("TC-232: refresh reads the permission status again and resyncs, without reconciling", async () => {
    const { runtime, events, reconciler, onPermissionStatus, onSyncResult } = build();

    await runtime.refresh();

    expect(events).toEqual(["permissions", "resync"]);
    expect(reconciler.reconcile).not.toHaveBeenCalled();
    expect(onPermissionStatus).toHaveBeenCalledWith(GRANTED);
    expect(onSyncResult).toHaveBeenCalledWith(RESULT);
  });

  test("TC-233: refresh calls never overlap, and calls made while one runs become a single follow-up run", async () => {
    let running = 0;
    let maxRunning = 0;
    const finishers = [];
    const resyncAll = jest.fn(
      () =>
        new Promise((resolve) => {
          running += 1;
          maxRunning = Math.max(maxRunning, running);
          finishers.push(() => {
            running -= 1;
            resolve(RESULT);
          });
        })
    );
    const { runtime } = build({ scheduler: { resyncAll } });

    const first = runtime.refresh();
    await flush();
    const second = runtime.refresh();
    const third = runtime.refresh();

    expect(third).toBe(second);
    expect(resyncAll).toHaveBeenCalledTimes(1);

    finishers[0]();
    await first;
    await flush();
    expect(resyncAll).toHaveBeenCalledTimes(2);
    finishers[1]();
    await second;

    expect(resyncAll).toHaveBeenCalledTimes(2);
    expect(maxRunning).toBe(1);
  });

  test("TC-234: a refresh asked for during start waits until start has finished", async () => {
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const events = [];
    const { runtime } = build({
      reconciler: { reconcile: jest.fn(async () => { events.push("reconcile start"); await gate; events.push("reconcile end"); }) },
      scheduler: { resyncAll: jest.fn(async () => { events.push("resync"); return RESULT; }) },
    });

    const started = runtime.start();
    await flush();
    const refreshed = runtime.refresh();
    await flush();
    expect(events).toEqual(["reconcile start"]);

    release();
    await Promise.all([started, refreshed]);

    expect(events).toEqual(["reconcile start", "reconcile end", "resync", "resync"]);
  });

  test("TC-235: a failed resync during refresh is reported, not thrown, and later refreshes still run", async () => {
    const failure = new Error("scheduler down");
    const resyncAll = jest.fn().mockRejectedValueOnce(failure).mockResolvedValue(RESULT);
    const { runtime, onError, onSyncResult } = build({ scheduler: { resyncAll } });

    await expect(runtime.refresh()).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith("resync", failure);
    expect(onSyncResult).not.toHaveBeenCalled();

    await runtime.refresh();
    expect(onSyncResult).toHaveBeenCalledWith(RESULT);
  });

  test("TC-236: banner actions ask for the permission or open settings, report the new status, then refresh", async () => {
    const { runtime, permissions, openSettings, onPermissionStatus, scheduler } = build();

    await runtime.handleBannerAction("request-notifications");
    expect(permissions.requestNotificationPermission).toHaveBeenCalledTimes(1);
    expect(onPermissionStatus).toHaveBeenCalledWith({ notifications: "granted", exactAlarm: "denied" });
    expect(scheduler.resyncAll).toHaveBeenCalledTimes(1);

    await runtime.handleBannerAction("request-exact-alarm");
    expect(permissions.requestExactAlarmPermission).toHaveBeenCalledTimes(1);
    expect(scheduler.resyncAll).toHaveBeenCalledTimes(2);

    await runtime.handleBannerAction("open-settings");
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(scheduler.resyncAll).toHaveBeenCalledTimes(3);
  });

  test("TC-237: an unknown banner action does nothing; a failing action is reported and the refresh still runs", async () => {
    const failure = new Error("no settings app");
    const { runtime, openSettings, scheduler, onError } = build({
      openSettings: jest.fn().mockRejectedValue(failure),
    });

    await runtime.handleBannerAction("dance");
    expect(scheduler.resyncAll).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();

    await expect(runtime.handleBannerAction("open-settings")).resolves.toBeUndefined();
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith("action", failure);
    expect(scheduler.resyncAll).toHaveBeenCalledTimes(1);
  });
});