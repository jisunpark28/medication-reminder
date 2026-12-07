import { openTestDatabase } from "../../test-utils/testDb";
import { createFakeNotifications, existingRequest } from "../../test-utils/fakeNotifications";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import { createMedicationService } from "../medicationService";
import { createScheduleService, isOwnAlarmId } from "../scheduleService";
import { zonedTimeToInstant } from "../../domain/zonedTime";

const TZ = "America/Toronto";
const CREATED = "2026-11-20T12:00:00.000Z";
const DAY = "2026-12-02";
const GENERIC_BODY = "Time to take your medication.";

const at = (time) => zonedTimeToInstant(DAY, time, TZ);
const iso = (time) => new Date(at(time)).toISOString();

describe("scheduleService.resyncAll", () => {
  let raw;
  let db;
  let meds;
  let schedules;
  let doseLogs;
  let settings;
  let medicationService;
  let notifications;
  let currentTime;
  let idCounter;

  const newId = () => `id-${++idCounter}`;

  function buildScheduler(overrides = {}) {
    return createScheduleService({
      notifications,
      platform: { OS: "android", Version: 34 },
      schedules,
      doseLogs,
      settings,
      clock: () => currentTime,
      timeZone: TZ,
      ...overrides,
    });
  }

  function addIntervalLog(medicationId, doseIndex, status, scheduledTime, takenTime = null) {
    return doseLogs.create({
      id: newId(),
      medication: { id: medicationId, name: "Tylenol", dosage: null },
      scheduled_date: DAY,
      scheduled_time: scheduledTime,
      tz: TZ,
      dose_index: doseIndex,
      status,
      taken_at: takenTime ? iso(takenTime) : null,
      now: currentTime,
    });
  }

  const callsOf = (fn) => fn.mock.calls.map(([arg]) => arg);
  const scheduledIds = () => callsOf(notifications.scheduleNotificationAsync).map((r) => r.identifier);
  const noWrites = () => {
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    meds = createMedicationRepository(db);
    schedules = createScheduleRepository(db);
    doseLogs = createDoseLogRepository(db);
    settings = createSettingsRepository(db);
    medicationService = createMedicationService({ db, medications: meds, schedules, newId, clock: () => CREATED });
    notifications = createFakeNotifications();
    currentTime = iso("07:00");
    idCounter = 0;
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-191: with nothing planned, our stale dose- alarms are cancelled and nothing is scheduled", async () => {
    notifications = createFakeNotifications([
      existingRequest("dose-08:00"),
      existingRequest("dose-m-9-2026-12-02-2", { trigger: { type: "date", channelId: "reminders", value: at("14:00"), delivery: "alarmClock" } }),
    ]);

    const result = await buildScheduler().resyncAll();

    expect(callsOf(notifications.cancelScheduledNotificationAsync)).toEqual([
      "dose-08:00",
      "dose-m-9-2026-12-02-2",
    ]);
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(result).toEqual({ scheduled: [], cancelled: ["dose-08:00", "dose-m-9-2026-12-02-2"], unchanged: [] });
  });

  test("TC-192: a missing alarm is scheduled with expo shapes, after the channel is ensured", async () => {
    await medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);

    const result = await buildScheduler().resyncAll();

    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: "dose-08:00",
      content: { title: "Medication reminder", body: GENERIC_BODY, data: { medicationIds: ["id-1"] } },
      trigger: { type: "daily", hour: 8, minute: 0, channelId: "reminders", delivery: "alarmClock" },
    });
    expect(notifications.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(
      notifications.scheduleNotificationAsync.mock.invocationCallOrder[0]
    );
    expect(result.scheduled).toEqual(["dose-08:00"]);
  });

  test("TC-193: a second run with the same data makes no cancel or schedule call", async () => {
    await medicationService.createMedication({ name: "Aspirin" }, ["08:00", "20:00"]);
    const scheduler = buildScheduler();
    await scheduler.resyncAll();
    jest.clearAllMocks();

    const result = await scheduler.resyncAll();

    noWrites();
    expect(notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(result).toEqual({ scheduled: [], cancelled: [], unchanged: ["dose-08:00", "dose-20:00"] });
  });

  test("TC-194: a changed time cancels the old alarm and schedules the new one", async () => {
    const saved = await medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);
    const scheduler = buildScheduler();
    await scheduler.resyncAll();
    jest.clearAllMocks();

    await medicationService.updateMedication(saved.id, {}, ["09:30"]);
    const result = await scheduler.resyncAll();

    expect(result.cancelled).toEqual(["dose-08:00"]);
    expect(result.scheduled).toEqual(["dose-09:30"]);
    expect([...notifications.store.keys()]).toEqual(["dose-09:30"]);
  });

  test("TC-195: a changed body or medication list replaces the alarm with the same identifier", async () => {
    const saved = await medicationService.createMedication({ name: "Aspirin", dosage: "100 mg" }, ["08:00"]);
    await settings.update({ show_med_name_on_lock_screen: 1 }, CREATED);
    const scheduler = buildScheduler();
    await scheduler.resyncAll();
    jest.clearAllMocks();

    await medicationService.updateMedication(saved.id, { dosage: "200 mg" });
    const renamed = await scheduler.resyncAll();
    jest.clearAllMocks();
    await medicationService.createMedication({ name: "Zyrtec" }, ["08:00"]);
    const grouped = await scheduler.resyncAll();

    expect(renamed.cancelled).toEqual(["dose-08:00"]);
    expect(renamed.scheduled).toEqual(["dose-08:00"]);
    expect(grouped.scheduled).toEqual(["dose-08:00"]);
    const stored = notifications.store.get("dose-08:00");
    expect(stored.content.body).toBe("Time to take: Aspirin 200 mg, Zyrtec");
    expect(stored.content.data.medicationIds).toEqual(["id-1", "id-3"]);
  });

  test("TC-196: notifications that are not ours are never cancelled or replaced", async () => {
    notifications = createFakeNotifications([
      existingRequest("reminder-legacy"),
      existingRequest("spike-S2"),
      existingRequest("dosage-note"),
      existingRequest("dose-07:00"),
    ]);

    await buildScheduler().resyncAll();

    expect(callsOf(notifications.cancelScheduledNotificationAsync)).toEqual(["dose-07:00"]);
    expect([...notifications.store.keys()].sort()).toEqual(["dosage-note", "reminder-legacy", "spike-S2"]);
    expect(isOwnAlarmId("dose-08:00")).toBe(true);
    expect(isOwnAlarmId("dosage-note")).toBe(false);
    expect(isOwnAlarmId(undefined)).toBe(false);
  });

  test("TC-197: the lock-screen setting is read on every run and changes the body", async () => {
    await medicationService.createMedication({ name: "Aspirin", dosage: "100 mg" }, ["08:00"]);
    const scheduler = buildScheduler();

    await scheduler.resyncAll();
    expect(notifications.store.get("dose-08:00").content.body).toBe(GENERIC_BODY);

    await settings.update({ show_med_name_on_lock_screen: 1 }, CREATED);
    const shown = await scheduler.resyncAll();
    expect(shown.cancelled).toEqual(["dose-08:00"]);
    expect(notifications.store.get("dose-08:00").content.body).toBe("Time to take: Aspirin 100 mg");

    await settings.update({ show_med_name_on_lock_screen: 0 }, CREATED);
    await scheduler.resyncAll();
    expect(notifications.store.get("dose-08:00").content.body).toBe(GENERIC_BODY);
  });

  test("TC-198: logging dose 1 of an interval medication adds the dose 2 one-shot with a date trigger", async () => {
    const saved = await medicationService.createMedication(
      { name: "Tylenol", schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 },
      ["08:00"]
    );
    currentTime = iso("08:15");
    const scheduler = buildScheduler();
    await scheduler.resyncAll();
    expect(scheduledIds()).toEqual(["dose-08:00"]);
    jest.clearAllMocks();

    await addIntervalLog(saved.id, 1, "taken", "08:00", "08:10");
    const result = await scheduler.resyncAll();

    expect(result.scheduled).toEqual([`dose-${saved.id}-${DAY}-2`]);
    expect(result.unchanged).toEqual(["dose-08:00"]);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: `dose-${saved.id}-${DAY}-2`,
      content: { title: "Medication reminder", body: GENERIC_BODY, data: { medicationIds: [saved.id] } },
      trigger: { type: "date", date: at("14:10"), channelId: "reminders", delivery: "alarmClock" },
    });
  });

  test("TC-199: logging the next dose replaces the one-shot with the one for the following dose", async () => {
    const saved = await medicationService.createMedication(
      { name: "Tylenol", schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 },
      ["08:00"]
    );
    currentTime = iso("08:15");
    await addIntervalLog(saved.id, 1, "taken", "08:00", "08:10");
    const scheduler = buildScheduler();
    await scheduler.resyncAll();
    jest.clearAllMocks();

    currentTime = iso("14:15");
    await addIntervalLog(saved.id, 2, "taken", "14:10", "14:12");
    const result = await scheduler.resyncAll();

    expect(result.cancelled).toEqual([`dose-${saved.id}-${DAY}-2`]);
    expect(result.scheduled).toEqual([`dose-${saved.id}-${DAY}-3`]);
    expect(callsOf(notifications.scheduleNotificationAsync)[0].trigger.date).toBe(at("20:12"));
  });

  test("TC-200: on a platform other than Android nothing is read or scheduled", async () => {
    await medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);

    const result = await buildScheduler({ platform: { OS: "ios", Version: "18.0" } }).resyncAll();

    expect(result).toEqual({ scheduled: [], cancelled: [], unchanged: [], skipped: true });
    expect(notifications.getAllScheduledNotificationsAsync).not.toHaveBeenCalled();
    noWrites();
  });

  test("TC-201: overlapping calls run one after another, so an alarm is scheduled once", async () => {
    await medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);
    const scheduler = buildScheduler();

    const [first, second] = await Promise.all([scheduler.resyncAll(), scheduler.resyncAll()]);

    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(first.scheduled).toEqual(["dose-08:00"]);
    expect(second.scheduled).toEqual([]);
    expect(second.unchanged).toEqual(["dose-08:00"]);
  });

  test("TC-202: a notifications API failure rejects, and the next run recovers", async () => {
    await medicationService.createMedication({ name: "Aspirin" }, ["08:00"]);
    const scheduler = buildScheduler();
    notifications.scheduleNotificationAsync.mockRejectedValueOnce(new Error("scheduler down"));

    await expect(scheduler.resyncAll()).rejects.toThrow("scheduler down");
    const retry = await scheduler.resyncAll();

    expect(retry.scheduled).toEqual(["dose-08:00"]);
    expect([...notifications.store.keys()]).toEqual(["dose-08:00"]);
  });
});
