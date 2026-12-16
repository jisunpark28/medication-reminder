import { buildTodayView } from "../todayView";
import { zonedTimeToInstant } from "../zonedTime";

const TZ = "America/Toronto";
const DAY = "2026-12-15";
const EARLY = "2026-11-01T00:00:00.000Z";

const at = (time, date = DAY) => zonedTimeToInstant(date, time, TZ);

function fixedSchedule(over = {}) {
  return {
    schedule_id: "s-1",
    medication_id: "m-1",
    time_of_day: "08:00",
    schedule_effective_from: EARLY,
    name: "Aspirin",
    dosage: "100mg",
    form: "tablet",
    schedule_type: "fixed",
    doses_per_day: null,
    interval_minutes: null,
    ...over,
  };
}

describe("buildTodayView", () => {
  test("TC-317: no schedules and no logs gives the empty state", () => {
    const view = buildTodayView({ schedules: [], logs: [], now: at("09:00"), timeZone: TZ });

    expect(view).toEqual({ dateKey: DAY, status: "empty", groups: [] });
  });
  test("TC-318: a fixed dose before its time is upcoming and the day is on track", () => {
    const view = buildTodayView({
      schedules: [fixedSchedule()],
      logs: [],
      now: at("07:00"),
      timeZone: TZ,
    });

    expect(view.status).toBe("on-track");
    expect(view.groups).toHaveLength(1);
    expect(view.groups[0].time).toBe("08:00");
    expect(view.groups[0].items).toEqual([
      expect.objectContaining({
        medicationId: "m-1",
        scheduleId: "s-1",
        name: "Aspirin",
        dosage: "100mg",
        time: "08:00",
        doseIndex: null,
        state: "upcoming",
      }),
    ]);
  });
  test("TC-319: from the scheduled time until 60 minutes later the dose is due now", () => {
    const atStart = buildTodayView({ schedules: [fixedSchedule()], logs: [], now: at("08:00"), timeZone: TZ });
    const beforeHour = buildTodayView({ schedules: [fixedSchedule()], logs: [], now: at("08:59"), timeZone: TZ });

    expect(atStart.groups[0].items[0].state).toBe("due-now");
    expect(atStart.status).toBe("due-now");
    expect(beforeHour.groups[0].items[0].state).toBe("due-now");
    expect(beforeHour.status).toBe("due-now");
  });
  test("TC-320: from 60 minutes after the scheduled time the dose is overdue", () => {
    const view = buildTodayView({ schedules: [fixedSchedule()], logs: [], now: at("09:00"), timeZone: TZ });

    expect(view.groups[0].items[0].state).toBe("overdue");
    expect(view.status).toBe("overdue");
  });

  test("TC-321: a logged dose keeps its status, and the day is all done when every dose is logged", () => {
    const log = {
      id: "log-1",
      medication_id: "m-1",
      medication_name_snapshot: "Aspirin",
      dosage_snapshot: "100mg",
      scheduled_date: DAY,
      scheduled_time: "08:00",
      dose_index: null,
      status: "taken",
      taken_at: "2026-12-15T13:05:00.000Z",
    };
    const view = buildTodayView({ schedules: [fixedSchedule()], logs: [log], now: at("10:00"), timeZone: TZ });

    expect(view.groups[0].items[0]).toEqual(
      expect.objectContaining({ state: "taken", logId: "log-1", takenAt: "2026-12-15T13:05:00.000Z" })
    );
    expect(view.status).toBe("all-done");
  });
  test("TC-322: doses are grouped by time, and times are in order", () => {
    const schedules = [
      fixedSchedule({ schedule_id: "s-2", medication_id: "m-2", name: "Vitamin D", time_of_day: "20:00" }),
      fixedSchedule(),
      fixedSchedule({ schedule_id: "s-3", medication_id: "m-3", name: "Calcium", time_of_day: "08:00" }),
    ];
    const view = buildTodayView({ schedules, logs: [], now: at("07:00"), timeZone: TZ });

    expect(view.groups.map((group) => group.time)).toEqual(["08:00", "20:00"]);
    expect(view.groups[0].items.map((item) => item.name)).toEqual(["Aspirin", "Calcium"]);
    expect(view.groups[1].items.map((item) => item.name)).toEqual(["Vitamin D"]);
  });

  test("TC-323: later interval doses stay pending until the previous dose is logged", () => {
    const schedule = fixedSchedule({
      schedule_type: "interval",
      doses_per_day: 3,
      interval_minutes: 240,
      time_of_day: "08:00",
    });
    const view = buildTodayView({ schedules: [schedule], logs: [], now: at("07:00"), timeZone: TZ });
    const items = view.groups.flatMap((group) => group.items);

    expect(items.map((item) => [item.doseIndex, item.state, item.pendingAfter])).toEqual([
      [1, "upcoming", null],
      [2, "pending", 1],
      [3, "pending", 2],
    ]);
  });
  test("TC-324: after dose 1 is logged, dose 2 is no longer pending and dose 3 still waits for dose 2", () => {
    const schedule = fixedSchedule({
      schedule_type: "interval",
      doses_per_day: 3,
      interval_minutes: 240,
      time_of_day: "08:00",
    });
    const log = {
      id: "log-d1",
      medication_id: "m-1",
      medication_name_snapshot: "Aspirin",
      dosage_snapshot: "100mg",
      scheduled_date: DAY,
      scheduled_time: "08:00",
      dose_index: 1,
      status: "taken",
      taken_at: "2026-12-15T13:10:00.000Z",
    };
    const view = buildTodayView({ schedules: [schedule], logs: [log], now: at("08:30"), timeZone: TZ });
    const items = view.groups.flatMap((group) => group.items).sort((a, b) => a.doseIndex - b.doseIndex);

    expect(items.map((item) => [item.doseIndex, item.time, item.state, item.pendingAfter])).toEqual([
      [1, "08:00", "taken", null],
      [2, "12:10", "upcoming", null],
      [3, "16:10", "pending", 2],
    ]);
  });

  test("TC-325: a slot before the schedule effective time is not on Today", () => {
    const view = buildTodayView({
      schedules: [fixedSchedule({ schedule_effective_from: "2026-12-15T14:00:00.000Z" })],
      logs: [],
      now: at("07:00"),
      timeZone: TZ,
    });

    expect(view.status).toBe("empty");
    expect(view.groups).toEqual([]);
  });

  test("TC-326: today's log stays on Today even when its schedule is no longer active", () => {
    const log = {
      id: "log-old",
      medication_id: "m-9",
      medication_name_snapshot: "Old Med",
      dosage_snapshot: "5mg",
      scheduled_date: DAY,
      scheduled_time: "09:00",
      dose_index: null,
      status: "skipped",
      taken_at: null,
    };
    const view = buildTodayView({ schedules: [], logs: [log], now: at("10:00"), timeZone: TZ });

    expect(view.groups).toHaveLength(1);
    expect(view.groups[0].items[0]).toEqual(
      expect.objectContaining({ medicationId: "m-9", name: "Old Med", dosage: "5mg", state: "skipped", logId: "log-old" })
    );
    expect(view.status).toBe("all-done");
  });
});