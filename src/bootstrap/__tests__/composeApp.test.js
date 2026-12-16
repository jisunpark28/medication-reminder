import { createExpoAdapter } from "../../db/adapters";
import { createFakeNotifications } from "../../test-utils/fakeNotifications";
import { createExpoLikeDb } from "../../test-utils/expoLikeDb";
import { openTestDatabase } from "../../test-utils/testDb";
import { createAppServices } from "../composeApp";
import { createAppRuntime } from "../startup";

const TZ = "America/Toronto";
const NOW = "2026-12-02T10:00:00.000Z";
const ANDROID = { OS: "android", Version: 34 };

describe("app wiring", () => {
  let raw;
  let adapter;
  let notifications;
  let idCounter;
  let services;
  let onError;
  let onPermissionStatus;
  let runtime;

  const count = (table) => raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

  function wire(db) {
    notifications = createFakeNotifications();
    services = createAppServices({
      db,
      notifications,
      platform: ANDROID,
      newId: () => `id-${++idCounter}`,
      timeZone: TZ,
      clock: () => NOW,
    });
    onError = jest.fn();
    onPermissionStatus = jest.fn();
    runtime = createAppRuntime({
      reconciler: services.reconciler,
      scheduler: services.scheduler,
      permissions: services.permissions,
      openSettings: jest.fn(),
      onPermissionStatus,
      onError,
    });
  }

  beforeEach(() => {
    idCounter = 0;
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-241: start restores a lost alarm for a saved medication and reports the permission status", async () => {
    const opened = openTestDatabase();
    raw = opened.raw;
    wire(opened.db);
    await services.medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);
    notifications.store.clear();

    await runtime.start();

    expect([...notifications.store.keys()]).toEqual(["dose-08:00"]);
    expect(onPermissionStatus).toHaveBeenCalledWith({ notifications: "granted", exactAlarm: "granted" });
    expect(onError).not.toHaveBeenCalled();
  });

  test("TC-242: app start and a user save started at the same time both succeed on a database that rejects overlapping transactions", async () => {
    const opened = openTestDatabase();
    raw = opened.raw;
    wire(createExpoAdapter(createExpoLikeDb(raw)));

    const started = runtime.start();
    const saved = services.medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);
    await Promise.all([started, saved]);

    expect(onError).not.toHaveBeenCalled();
    expect(count("medications")).toBe(1);
    expect([...notifications.store.keys()]).toEqual(["dose-08:00"]);
  });


  test("TC-368: the wired check-in service reads Today from the same database the medication service writes", async () => {
    const opened = openTestDatabase();
    raw = opened.raw;
    wire(createExpoAdapter(createExpoLikeDb(raw)));
    await services.medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);

    expect(services.checkInService).toBeDefined();
    const before = await services.checkInService.getToday();
    expect(before.hasMedications).toBe(true);
    expect(before.view.dateKey).toBe("2026-12-02");
    const slot = before.view.groups[0].items[0];
    expect(slot).toMatchObject({ name: "Aspirin", state: "upcoming" });

    await services.checkInService.take({ medicationId: slot.medicationId, scheduleId: slot.scheduleId });

    const after = await services.checkInService.getToday();
    expect(after.view.status).toBe("all-done");
    expect(count("dose_logs")).toBe(1);
  });
});
