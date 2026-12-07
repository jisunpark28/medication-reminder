import { runStartupSync } from "../startupSync";

describe("runStartupSync", () => {
  test("TC-207: reconcile runs first, then resync, and the resync result is returned", async () => {
    const order = [];
    const reconciler = { reconcile: jest.fn(async () => order.push("reconcile")) };
    const scheduler = { resyncAll: jest.fn(async () => { order.push("resync"); return { scheduled: ["dose-08:00"] }; }) };

    const result = await runStartupSync({ reconciler, scheduler });

    expect(order).toEqual(["reconcile", "resync"]);
    expect(result).toEqual({ scheduled: ["dose-08:00"] });
  });

  test("TC-208: a reconcile failure is reported and the resync still runs", async () => {
    const failure = new Error("db busy");
    const reconciler = { reconcile: jest.fn().mockRejectedValue(failure) };
    const scheduler = { resyncAll: jest.fn().mockResolvedValue("ok") };
    const onError = jest.fn();

    const result = await runStartupSync({ reconciler, scheduler, onError });

    expect(onError).toHaveBeenCalledWith("reconcile", failure);
    expect(scheduler.resyncAll).toHaveBeenCalledTimes(1);
    expect(result).toBe("ok");
  });

  test("TC-209: a resync failure is reported, not thrown, and the result is null", async () => {
    const failure = new Error("scheduler down");
    const reconciler = { reconcile: jest.fn().mockResolvedValue(undefined) };
    const scheduler = { resyncAll: jest.fn().mockRejectedValue(failure) };
    const onError = jest.fn();

    await expect(runStartupSync({ reconciler, scheduler, onError })).resolves.toBeNull();

    expect(onError).toHaveBeenCalledWith("resync", failure);
  });
});
