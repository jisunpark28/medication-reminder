import { openTestDatabase } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createCheckInService } from "../checkInService";
import { zonedTimeToInstant } from "../../domain/zonedTime";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import { createScheduleService } from "../scheduleService";
import { createFakeNotifications } from "../../test-utils/fakeNotifications";

const TZ = "America/Toronto";
const DAY = "2026-12-15";
const EARLY = "2026-11-01T00:00:00.000Z";

const at = (time, date = DAY) => new Date(zonedTimeToInstant(date, time, TZ)).toISOString();

describe("checkInService", () => {
  let raw;
  let db;
  let meds;
  let schedules;
  let doseLogs;
  let now;
  let idCounter;

  const newId = () => `log-${++idCounter}`;

  function buildService(overrides = {}) {
    return createCheckInService({
      db,
      medications: meds,
      schedules,
      doseLogs,
      newId,
      clock: () => now,
      timeZone: TZ,
      ...overrides,
    });
  }

  async function addFixed(id, name, times, over = {}) {
    await meds.create({ id, name, now: EARLY, ...over });
    const ids = [];
    for (const [index, time] of times.entries()) {
      const scheduleId = `${id}-s${index + 1}`;
      await schedules.create({ id: scheduleId, medication_id: id, time_of_day: time, now: EARLY });
      ids.push(scheduleId);
    }
    return ids;
  }

  function buildScheduler(notifications) {
    return createScheduleService({
      notifications,
      platform: { OS: "android", Version: 34 },
      schedules,
      doseLogs,
      settings: createSettingsRepository(db),
      clock: () => now,
      timeZone: TZ,
    });
  }

  const ids = (notifications) => [...notifications.store.keys()].sort();

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    meds = createMedicationRepository(db);
    schedules = createScheduleRepository(db);
    doseLogs = createDoseLogRepository(db);
    now = at("08:05");
    idCounter = 0;
  });

  afterEach(() => {
    raw.close();
  });



  test("TC-329: Take saves a taken log at the current time with the medication name and dosage snapshots", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"], { dosage: "100mg" });

    const log = await buildService().take({ medicationId: "m-1", scheduleId });

    expect(log).toMatchObject({
      id: "log-1",
      medication_id: "m-1",
      schedule_id: scheduleId,
      medication_name_snapshot: "Aspirin",
      dosage_snapshot: "100mg",
      scheduled_date: DAY,
      scheduled_time: "08:00",
      tz: TZ,
      dose_index: null,
      status: "taken",
      taken_at: at("08:05"),
      note: null,
      created_at: at("08:05"),
      updated_at: at("08:05"),
    });
    expect(await doseLogs.listByDate(DAY)).toHaveLength(1);
  });


  test("TC-330: Take on a slot that is already logged is rejected and adds no second log", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    await service.take({ medicationId: "m-1", scheduleId });

    await expect(service.take({ medicationId: "m-1", scheduleId })).rejects.toThrow(
      "Dose is already logged"
    );
    expect(await doseLogs.listByDate(DAY)).toHaveLength(1);
  });


  test("TC-331: Skip saves a skipped log with no taken time and the medication snapshots", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"], { dosage: "100mg" });
    now = at("08:20");

    const log = await buildService().skip({ medicationId: "m-1", scheduleId });

    expect(log).toMatchObject({
      medication_id: "m-1",
      schedule_id: scheduleId,
      medication_name_snapshot: "Aspirin",
      dosage_snapshot: "100mg",
      scheduled_date: DAY,
      scheduled_time: "08:00",
      status: "skipped",
      taken_at: null,
    });
    expect(await doseLogs.listByDate(DAY)).toHaveLength(1);
  });

  async function addInterval(id, name, anchor, dosesPerDay, intervalMinutes, over = {}) {
    await meds.create({
      id,
      name,
      schedule_type: "interval",
      doses_per_day: dosesPerDay,
      interval_minutes: intervalMinutes,
      now: EARLY,
      ...over,
    });
    const scheduleId = id + "-s1";
    await schedules.create({ id: scheduleId, medication_id: id, time_of_day: anchor, now: EARLY });
    return scheduleId;
  }



  test("TC-332: an interval dose 2 cannot be logged before dose 1, and its log keeps the dose index and the chained due time", async () => {
    const scheduleId = await addInterval("m-2", "Antibiotic", "08:00", 3, 240);
    const service = buildService();

    await expect(
      service.take({ medicationId: "m-2", scheduleId, doseIndex: 2 })
    ).rejects.toThrow("Previous dose is not logged yet");
    expect(await doseLogs.listByDate(DAY)).toHaveLength(0);

    now = at("08:30");
    const first = await service.take({ medicationId: "m-2", scheduleId, doseIndex: 1 });
    expect(first).toMatchObject({ dose_index: 1, scheduled_time: "08:00", taken_at: at("08:30") });

    now = at("12:40");
    const second = await service.skip({ medicationId: "m-2", scheduleId, doseIndex: 2 });
    // Dose 1 was taken at 8:30 AM, so dose 2 is due at 12:30 PM.
    expect(second).toMatchObject({ dose_index: 2, scheduled_time: "12:30", status: "skipped" });
  });


  test("TC-333: Undo hard-deletes today's log, and the slot can be logged again", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    const log = await service.take({ medicationId: "m-1", scheduleId });

    await service.undo(log.id);

    expect(await doseLogs.getById(log.id)).toBeNull();
    expect(await doseLogs.listByDate(DAY)).toHaveLength(0);
    const again = await service.take({ medicationId: "m-1", scheduleId });
    expect(again.status).toBe("taken");
  });



  test("TC-334: Clear record hard-deletes today's skipped log", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    const log = await service.skip({ medicationId: "m-1", scheduleId });

    await service.clearRecord(log.id);

    expect(await doseLogs.getById(log.id)).toBeNull();
    expect(raw.prepare("SELECT COUNT(*) AS n FROM dose_logs").get().n).toBe(0);
  });



  test("TC-335: Undo and Clear record reject a past log or a missing log and keep the past log", async () => {
    await addFixed("m-1", "Aspirin", ["08:00"]);
    await doseLogs.create({
      id: "past-1",
      medication: { id: "m-1", name: "Aspirin", dosage: null },
      scheduled_date: "2026-12-14",
      scheduled_time: "08:00",
      tz: TZ,
      status: "missed",
      now: at("08:00", "2026-12-14"),
    });
    const service = buildService();

    await expect(service.undo("past-1")).rejects.toThrow("Only today's records can be changed");
    await expect(service.clearRecord("past-1")).rejects.toThrow("Only today's records can be changed");
    await expect(service.undo("missing")).rejects.toThrow("Dose record not found");
    expect(await doseLogs.getById("past-1")).not.toBeNull();
  });


  test("TC-336: switching today's Taken log to Skipped clears taken_at", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    const log = await service.take({ medicationId: "m-1", scheduleId });

    now = at("09:00");
    const changed = await service.setStatus(log.id, "skipped");

    expect(changed).toMatchObject({ id: log.id, status: "skipped", taken_at: null, updated_at: at("09:00") });
    expect(changed.created_at).toBe(at("08:05"));
  });



  test("TC-337: switching today's Skipped log to Taken sets taken_at to now, and a taken log stays as it is", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    const log = await service.skip({ medicationId: "m-1", scheduleId });

    now = at("09:10");
    const taken = await service.setStatus(log.id, "taken");
    expect(taken).toMatchObject({ status: "taken", taken_at: at("09:10") });

    now = at("10:00");
    const same = await service.setStatus(log.id, "taken");
    expect(same).toMatchObject({ status: "taken", taken_at: at("09:10"), updated_at: at("09:10") });
  });



  test("TC-338: setStatus rejects missed or unknown status, a past log, and a missing log", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    await doseLogs.create({
      id: "past-1",
      medication: { id: "m-1", name: "Aspirin", dosage: null },
      scheduled_date: "2026-12-14",
      scheduled_time: "08:00",
      tz: TZ,
      status: "missed",
      now: at("08:00", "2026-12-14"),
    });
    const service = buildService();
    const log = await service.take({ medicationId: "m-1", scheduleId });

    await expect(service.setStatus(log.id, "missed")).rejects.toThrow("Status must be taken or skipped");
    await expect(service.setStatus(log.id, "done")).rejects.toThrow("Status must be taken or skipped");
    await expect(service.setStatus("past-1", "taken")).rejects.toThrow("Only today's records can be changed");
    await expect(service.setStatus("missing", "taken")).rejects.toThrow("Dose record not found");
    expect((await doseLogs.getById(log.id)).status).toBe("taken");
    expect((await doseLogs.getById("past-1")).status).toBe("missed");
  });


  test("TC-339: editing the dose time of today's taken log changes taken_at and keeps the scheduled time", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    const log = await service.take({ medicationId: "m-1", scheduleId });

    now = at("09:30");
    const edited = await service.editTakenAt(log.id, at("07:45"));

    expect(edited).toMatchObject({
      id: log.id,
      status: "taken",
      taken_at: at("07:45"),
      scheduled_time: "08:00",
      updated_at: at("09:30"),
    });
  });



  test("TC-340: editing the dose time rejects a skipped log, a time on another day, a future time, an invalid time, and a past log", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    const skipped = await service.skip({ medicationId: "m-1", scheduleId });
    await doseLogs.create({
      id: "past-1",
      medication: { id: "m-1", name: "Aspirin", dosage: null },
      scheduled_date: "2026-12-14",
      scheduled_time: "20:00",
      tz: TZ,
      status: "taken",
      taken_at: at("20:00", "2026-12-14"),
      now: at("20:00", "2026-12-14"),
    });

    await expect(service.editTakenAt(skipped.id, at("08:00"))).rejects.toThrow(
      "Only a taken dose has a taken time"
    );
    const taken = await service.setStatus(skipped.id, "taken");
    await expect(service.editTakenAt(taken.id, at("23:00", "2026-12-14"))).rejects.toThrow(
      "Taken time must be today"
    );
    await expect(service.editTakenAt(taken.id, at("09:00"))).rejects.toThrow(
      "Taken time cannot be in the future"
    );
    await expect(service.editTakenAt(taken.id, "not a time")).rejects.toThrow("Invalid taken time");
    await expect(service.editTakenAt("past-1", at("20:30", "2026-12-14"))).rejects.toThrow(
      "Only today's records can be changed"
    );
    expect((await doseLogs.getById(taken.id)).taken_at).toBe(at("08:05"));
  });



  test("TC-341: updating the note trims it, an empty note clears it, and status and taken_at stay", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const service = buildService();
    const log = await service.take({ medicationId: "m-1", scheduleId });

    now = at("09:00");
    const noted = await service.updateNote(log.id, "  With breakfast  ");
    expect(noted).toMatchObject({ note: "With breakfast", status: "taken", taken_at: at("08:05"), updated_at: at("09:00") });

    const cleared = await service.updateNote(log.id, "   ");
    expect(cleared.note).toBeNull();
    const clearedAgain = await service.updateNote(log.id, null);
    expect(clearedAgain.note).toBeNull();
  });


  test("TC-342: taking dose 1 of an interval medication schedules the next dose one-shot alarm", async () => {
    const scheduleId = await addInterval("m-2", "Antibiotic", "08:00", 3, 240);
    const notifications = createFakeNotifications();
    const service = buildService({ scheduler: buildScheduler(notifications) });
    await buildScheduler(notifications).resyncAll();
    expect(ids(notifications)).toEqual(["dose-08:00"]);

    now = at("08:30");
    await service.take({ medicationId: "m-2", scheduleId, doseIndex: 1 });

    // Dose 2 is due at 8:30 AM + 4 h = 12:30 PM.
    expect(ids(notifications)).toEqual(["dose-08:00", "dose-m-2-2026-12-15-2"]);
    expect(notifications.store.get("dose-m-2-2026-12-15-2").trigger.value).toBe(
      zonedTimeToInstant(DAY, "12:30", TZ)
    );
  });



  test("TC-343: Undo of dose 1 removes the dose 2 one-shot alarm again", async () => {
    const scheduleId = await addInterval("m-2", "Antibiotic", "08:00", 3, 240);
    const notifications = createFakeNotifications();
    const service = buildService({ scheduler: buildScheduler(notifications) });
    now = at("08:30");
    const first = await service.take({ medicationId: "m-2", scheduleId, doseIndex: 1 });
    expect(ids(notifications)).toContain("dose-m-2-2026-12-15-2");

    await service.undo(first.id);

    expect(ids(notifications)).toEqual(["dose-08:00"]);
  });



  test("TC-344: Skip of dose 1 schedules dose 2 from dose 1's due time, and Clear record removes it", async () => {
    const scheduleId = await addInterval("m-2", "Antibiotic", "08:00", 3, 240);
    const notifications = createFakeNotifications();
    const service = buildService({ scheduler: buildScheduler(notifications) });
    now = at("09:00");
    const first = await service.skip({ medicationId: "m-2", scheduleId, doseIndex: 1 });

    // Skipped: dose 2 is due at 8:00 AM + 4 h = 12:00 PM.
    const dose2 = notifications.store.get("dose-m-2-2026-12-15-2");
    expect(dose2).toBeDefined();
    expect(dose2.trigger.value).toBe(zonedTimeToInstant(DAY, "12:00", TZ));

    await service.clearRecord(first.id);
    expect(ids(notifications)).toEqual(["dose-08:00"]);
  });



  test("TC-345: editing dose 1's taken time moves the dose 2 alarm, and switching dose 1 to Skipped moves it to due time + interval", async () => {
    const scheduleId = await addInterval("m-2", "Antibiotic", "08:00", 3, 240);
    const notifications = createFakeNotifications();
    const service = buildService({ scheduler: buildScheduler(notifications) });
    now = at("08:30");
    const first = await service.take({ medicationId: "m-2", scheduleId, doseIndex: 1 });
    const dose2 = () => {
      const alarm = notifications.store.get("dose-m-2-2026-12-15-2");
      expect(alarm).toBeDefined();
      return alarm?.trigger.value;
    };

    await service.editTakenAt(first.id, at("08:10"));
    expect(dose2()).toBe(zonedTimeToInstant(DAY, "12:10", TZ));

    await service.setStatus(first.id, "skipped");
    expect(dose2()).toBe(zonedTimeToInstant(DAY, "12:00", TZ));

    await service.setStatus(first.id, "taken");
    expect(dose2()).toBe(zonedTimeToInstant(DAY, "12:30", TZ));
  });

  test("TC-346: reconcile runs inside the same transaction before the log is written, and resync runs after the commit", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const order = [];
    const reconciler = {
      reconcileInTransaction: jest.fn(async () => {
        order.push({ step: "reconcile", inTransaction: raw.inTransaction, logs: raw.prepare("SELECT COUNT(*) AS n FROM dose_logs").get().n });
      }),
    };
    const scheduler = {
      resyncAll: jest.fn(async () => {
        order.push({ step: "resync", inTransaction: raw.inTransaction, logs: raw.prepare("SELECT COUNT(*) AS n FROM dose_logs").get().n });
      }),
    };

    await buildService({ reconciler, scheduler }).take({ medicationId: "m-1", scheduleId });

    expect(order).toEqual([
      { step: "reconcile", inTransaction: true, logs: 0 },
      { step: "resync", inTransaction: false, logs: 1 },
    ]);
  });


  test("TC-347: a resync failure is reported and the check-in still succeeds with its log saved", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const failure = new Error("scheduler down");
    const scheduler = { resyncAll: jest.fn().mockRejectedValue(failure) };
    const onResyncError = jest.fn();

    let log = null;
    let thrown = null;
    try {
      log = await buildService({ scheduler, onResyncError }).take({ medicationId: "m-1", scheduleId });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeNull();
    expect(log.status).toBe("taken");
    expect(await doseLogs.listByDate(DAY)).toHaveLength(1);
    expect(onResyncError).toHaveBeenCalledWith(failure);
  });


  test("TC-348: no resync when the change is rejected, and a failed reconcile rolls back the new log", async () => {
    const [scheduleId] = await addFixed("m-1", "Aspirin", ["08:00"]);
    const scheduler = { resyncAll: jest.fn().mockResolvedValue(undefined) };
    const service = buildService({ scheduler });
    await service.take({ medicationId: "m-1", scheduleId });
    scheduler.resyncAll.mockClear();

    await expect(service.take({ medicationId: "m-1", scheduleId })).rejects.toThrow("Dose is already logged");
    await expect(service.undo("missing")).rejects.toThrow("Dose record not found");
    expect(scheduler.resyncAll).not.toHaveBeenCalled();

    const [otherId] = await addFixed("m-3", "Vitamin D", ["09:00"]);
    const reconciler = { reconcileInTransaction: jest.fn().mockRejectedValue(new Error("reconcile failed")) };
    await expect(
      buildService({ reconciler, scheduler }).take({ medicationId: "m-3", scheduleId: otherId })
    ).rejects.toThrow("reconcile failed");
    expect(await doseLogs.listByDate(DAY)).toHaveLength(1);
    expect(scheduler.resyncAll).not.toHaveBeenCalled();
  });


  test("TC-349: a note change on an interval dose resyncs alarms but does not move the next dose", async () => {
    const scheduleId = await addInterval("m-2", "Antibiotic", "08:00", 3, 240);
    const notifications = createFakeNotifications();
    const service = buildService({ scheduler: buildScheduler(notifications) });
    now = at("08:30");
    const first = await service.take({ medicationId: "m-2", scheduleId, doseIndex: 1 });

    const noted = await service.updateNote(first.id, "After lunch");

    expect(noted.note).toBe("After lunch");
    const alarm = notifications.store.get("dose-m-2-2026-12-15-2");
    expect(alarm).toBeDefined();
    expect(alarm.trigger.value).toBe(zonedTimeToInstant(DAY, "12:30", TZ));
  });


  test("TC-350: when the next interval dose would fall after 23:59 it is dropped, so no one-shot is scheduled", async () => {
    const scheduleId = await addInterval("m-2", "Antibiotic", "20:00", 3, 240);
    const notifications = createFakeNotifications();
    const service = buildService({ scheduler: buildScheduler(notifications) });
    now = at("21:00");

    await service.take({ medicationId: "m-2", scheduleId, doseIndex: 1 });

    // 9:00 PM + 4 h = 1:00 AM next day: dropped.
    expect(ids(notifications)).toEqual(["dose-20:00"]);
  });


  test("TC-364: getToday with no medications returns the empty view and hasMedications false", async () => {
    const today = await buildService().getToday();

    expect(today.hasMedications).toBe(false);
    expect(today.view).toEqual({ dateKey: DAY, status: "empty", groups: [] });
  });

  test("TC-365: getToday returns today's active schedules grouped by time, with the day status for now", async () => {
    await addFixed("m-1", "Lisinopril", ["08:00"], { dosage: "10 mg" });
    await addFixed("m-2", "Vitamin D", ["20:00"]);
    now = at("08:10");

    const today = await buildService().getToday();

    expect(today.hasMedications).toBe(true);
    expect(today.view.status).toBe("due-now");
    expect(today.view.groups.map((group) => group.time)).toEqual(["08:00", "20:00"]);
    expect(today.view.groups[0].items[0]).toMatchObject({ name: "Lisinopril", state: "due-now" });
  });

  test("TC-366: getToday shows a dose as taken after Take", async () => {
    const [scheduleId] = await addFixed("m-1", "Lisinopril", ["08:00"]);
    const service = buildService();
    await service.take({ medicationId: "m-1", scheduleId });

    const today = await service.getToday();

    expect(today.view.status).toBe("all-done");
    expect(today.view.groups[0].items[0].state).toBe("taken");
  });

  test("TC-367: a paused medication still counts as a medication, but its doses are not on Today", async () => {
    await addFixed("m-1", "Lisinopril", ["08:00"]);
    raw.prepare("UPDATE medications SET is_active = 0 WHERE id = 'm-1'").run();

    const today = await buildService().getToday();

    expect(today.hasMedications).toBe(true);
    expect(today.view.groups).toEqual([]);
  });
  describe("logAllAsTaken (Log all as taken)", () => {
    const rows = async () =>
      (await doseLogs.listByDate(DAY))
        .sort((a, b) => a.medication_id.localeCompare(b.medication_id))
        .map((log) => ({
        medication_id: log.medication_id,
        scheduled_time: log.scheduled_time,
        dose_index: log.dose_index,
        status: log.status,
        taken_at: log.taken_at,
      }));

    test("TC-377: logs the unlogged due-now doses of one time group at one shared time, and leaves doses already logged alone", async () => {
      const [s1] = await addFixed("m-1", "Lisinopril", ["08:00"]);
      await addFixed("m-2", "Metformin", ["08:00"]);
      await addFixed("m-3", "Aspirin", ["07:30"]);
      const service = buildService();
      now = at("07:05");
      const early = await service.take({ medicationId: "m-1", scheduleId: s1 });
      now = at("08:05");

      const result = await service.logAllAsTaken("08:00");

      expect(result.takenAt).toBe(at("08:05"));
      expect(result.logs.map((log) => log.medication_id).sort()).toEqual(["m-2"]);
      expect(result.logs.every((log) => log.status === "taken" && log.taken_at === at("08:05"))).toBe(true);
      expect(await rows()).toEqual([
        { medication_id: "m-1", scheduled_time: "08:00", dose_index: null, status: "taken", taken_at: at("07:05") },
        { medication_id: "m-2", scheduled_time: "08:00", dose_index: null, status: "taken", taken_at: at("08:05") },
      ]);
      expect((await doseLogs.getById(early.id)).taken_at).toBe(at("07:05"));
    });

    test("TC-385: an overdue group is logged too, because Take stays available until midnight", async () => {
      await addFixed("m-3", "Aspirin", ["07:30"]);
      const service = buildService();
      now = at("11:00");

      const result = await service.logAllAsTaken("07:30");

      expect(result.logs.map((log) => log.medication_id)).toEqual(["m-3"]);
      expect(result.logs[0].taken_at).toBe(at("11:00"));
    });

    test("TC-378: does not log upcoming doses, skipped doses, or doses of other time groups", async () => {
      await addFixed("m-1", "Lisinopril", ["08:00"]);
      const [s2] = await addFixed("m-2", "Metformin", ["08:00"]);
      await addFixed("m-3", "Vitamin D", ["20:00"]);
      const service = buildService();
      now = at("08:05");
      await service.skip({ medicationId: "m-2", scheduleId: s2 });

      const result = await service.logAllAsTaken("08:00");

      expect(result.logs.map((log) => log.medication_id)).toEqual(["m-1"]);
      expect(await rows()).toEqual([
        { medication_id: "m-1", scheduled_time: "08:00", dose_index: null, status: "taken", taken_at: at("08:05") },
        { medication_id: "m-2", scheduled_time: "08:00", dose_index: null, status: "skipped", taken_at: null },
      ]);
    });

    test("TC-379: a group with nothing to log saves nothing, and an invalid group time is rejected", async () => {
      await addFixed("m-1", "Vitamin D", ["20:00"]);
      const service = buildService();
      now = at("08:05");

      expect(await service.logAllAsTaken("20:00")).toEqual({ logs: [], takenAt: at("08:05") });
      expect(await doseLogs.listByDate(DAY)).toHaveLength(0);
      await expect(service.logAllAsTaken("8 PM")).rejects.toThrow("Group time must be HH:MM");
    });

    test("TC-380: logs a loggable interval dose, but not a later dose that is still pending after it", async () => {
      await addInterval("m-5", "Antibiotic", "08:00", 3, 60);
      const service = buildService();
      now = at("08:05");

      const first = await service.logAllAsTaken("08:00");

      expect(first.logs).toHaveLength(1);
      expect(first.logs[0]).toMatchObject({ medication_id: "m-5", dose_index: 1, scheduled_time: "08:00" });
      // Dose 2 is due at 9:05 AM (taken 8:05 AM + 60 min), so it is not in the 08:00 group and not due yet.
      const today = await service.getToday();
      const dose2 = today.view.groups.flatMap((g) => g.items).find((i) => i.doseIndex === 2);
      expect(dose2).toMatchObject({ time: "09:05", state: "upcoming" });
      expect(await doseLogs.listByDate(DAY)).toHaveLength(1);
    });

    test("TC-381: a later interval dose that is overdue is logged by its own group, and a pending one in that group is not", async () => {
      const s5 = await addInterval("m-5", "Antibiotic", "08:00", 3, 60);
      const service = buildService();
      now = at("10:30");

      // Dose 1 is overdue. Doses 2 and 3 are pending, so no group logs them yet.
      expect((await service.logAllAsTaken("09:00")).logs).toEqual([]);
      const result = await service.logAllAsTaken("08:00");
      expect(result.logs.map((log) => log.dose_index)).toEqual([1]);

      // Dose 2 is due at 11:30 AM, and dose 3 waits for dose 2.
      now = at("12:45");
      const second = await service.logAllAsTaken("11:30");
      expect(second.logs.map((log) => log.dose_index)).toEqual([2]);
      expect(s5).toBe("m-5-s1");
    });

    test("TC-382: Undo of 'Log all as taken' deletes only the logs that action created, even when a new interval dose follows one of them", async () => {
      const [s1] = await addFixed("m-1", "Lisinopril", ["08:00"]);
      await addFixed("m-2", "Metformin", ["08:00"]);
      const s5 = await addInterval("m-5", "Antibiotic", "08:00", 3, 240);
      const service = buildService();
      now = at("08:05");
      const earlier = await service.take({ medicationId: "m-1", scheduleId: s1 });

      const result = await service.logAllAsTaken("08:00");
      expect(result.logs.map((log) => log.medication_id).sort()).toEqual(["m-2", "m-5"]);
      const intervalLog = result.logs.find((log) => log.medication_id === "m-5");
      now = at("12:10");
      const later = await service.take({ medicationId: "m-5", scheduleId: s5, doseIndex: 2 });

      await service.undoLogAll(result.logs.map((log) => log.id));

      const left = (await doseLogs.listByDate(DAY)).map((log) => log.id).sort();
      expect(left).toEqual([earlier.id, later.id].sort());
      expect(await doseLogs.getById(intervalLog.id)).toBeNull();
    });

    test("TC-383: undoLogAll deletes nothing when one of the ids is not today's record", async () => {
      await addFixed("m-2", "Metformin", ["08:00"]);
      const service = buildService();
      const result = await service.logAllAsTaken("08:00");
      expect(result.logs).toHaveLength(1);

      await expect(service.undoLogAll([result.logs[0].id, "missing"])).rejects.toThrow(
        "Dose record not found"
      );
      expect(await doseLogs.listByDate(DAY)).toHaveLength(1);
    });

    test("TC-384: logAllAsTaken runs reconcile inside one transaction and resyncs alarms once after the commit", async () => {
      await addFixed("m-1", "Lisinopril", ["08:00"]);
      await addFixed("m-2", "Metformin", ["08:00"]);
      const order = [];
      const reconciler = {
        reconcileInTransaction: jest.fn(async () => {
          order.push({ step: "reconcile", inTransaction: raw.inTransaction });
        }),
      };
      const scheduler = {
        resyncAll: jest.fn(async () => {
          order.push({ step: "resync", logs: raw.prepare("SELECT COUNT(*) AS n FROM dose_logs").get().n });
        }),
      };

      const result = await buildService({ reconciler, scheduler }).logAllAsTaken("08:00");

      expect(result.logs).toHaveLength(2);
      expect(order).toEqual([
        { step: "reconcile", inTransaction: true },
        { step: "resync", logs: 2 },
      ]);
    });
  });
});
