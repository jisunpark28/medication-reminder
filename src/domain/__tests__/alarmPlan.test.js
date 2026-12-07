import {
  buildAlarmPlan,
  buildIntervalOneShots,
  dailyAlarmId,
  oneShotAlarmId,
} from "../alarmPlan";
import { CHANNEL_ID } from "../../notifications/channel";
import { zonedTimeToInstant } from "../zonedTime";

const TZ = "America/Toronto";
const DAY = "2026-12-01";
const EARLY = "2026-11-01T00:00:00.000Z";
const GENERIC_BODY = "Time to take your medication.";

const at = (time, date = DAY) => zonedTimeToInstant(date, time, TZ);
const iso = (time, date = DAY) => new Date(at(time, date)).toISOString();

function fixed(over = {}) {
  return {
    schedule_id: "s-1",
    medication_id: "m-1",
    time_of_day: "08:00",
    schedule_effective_from: EARLY,
    name: "Aspirin",
    dosage: "100 mg",
    form: "tablet",
    schedule_type: "fixed",
    doses_per_day: null,
    interval_minutes: null,
    ...over,
  };
}

function interval(over = {}) {
  return fixed({
    schedule_id: "s-2",
    medication_id: "m-2",
    name: "Tylenol",
    dosage: "500 mg",
    schedule_type: "interval",
    doses_per_day: 3,
    interval_minutes: 360,
    ...over,
  });
}

function log(medicationId, doseIndex, status, scheduledTime, takenTime = null, date = DAY) {
  return {
    medication_id: medicationId,
    scheduled_date: date,
    scheduled_time: scheduledTime,
    dose_index: doseIndex,
    status,
    taken_at: takenTime ? iso(takenTime, date) : null,
  };
}

function oneShots(schedule, logs, now, extra = {}) {
  return buildIntervalOneShots({ schedule, logs, now, timeZone: TZ, ...extra });
}

const ids = (alarms) => alarms.map((alarm) => alarm.identifier);

describe("buildAlarmPlan - daily alarms", () => {
  const NOW = at("07:00");

  test("TC-169: no schedules gives an empty plan", () => {
    expect(buildAlarmPlan({ schedules: [], logs: [], now: NOW, timeZone: TZ })).toEqual([]);
  });

  test("TC-170: one fixed medication gives one daily alarm with the agreed shape", () => {
    const plan = buildAlarmPlan({ schedules: [fixed()], logs: [], now: NOW, timeZone: TZ });

    expect(plan).toEqual([
      {
        identifier: "dose-08:00",
        kind: "daily",
        title: "Medication reminder",
        body: GENERIC_BODY,
        channelId: CHANNEL_ID,
        delivery: "alarmClock",
        trigger: { type: "daily", hour: 8, minute: 0 },
        data: { medicationIds: ["m-1"] },
      },
    ]);
  });

  test("TC-171: medications at the same time share one alarm; different times stay separate and sorted", () => {
    const schedules = [
      fixed({ schedule_id: "s-3", medication_id: "m-3", name: "Zyrtec", dosage: null }),
      fixed(),
      fixed({ schedule_id: "s-4", medication_id: "m-4", name: "Vitamin D", time_of_day: "20:00" }),
    ];

    const plan = buildAlarmPlan({ schedules, logs: [], now: NOW, timeZone: TZ, showMedNames: true });

    expect(ids(plan)).toEqual(["dose-08:00", "dose-20:00"]);
    expect(plan[0].body).toBe("Time to take: Aspirin 100 mg, Zyrtec");
    expect(plan[0].data.medicationIds).toEqual(["m-1", "m-3"]);
    expect(plan[1].data.medicationIds).toEqual(["m-4"]);
  });

  test("TC-172: an interval medication adds only its dose 1 time, and shares an alarm with a fixed time", () => {
    const schedules = [interval(), fixed()];

    const plan = buildAlarmPlan({ schedules, logs: [], now: NOW, timeZone: TZ, showMedNames: true });

    expect(ids(plan)).toEqual(["dose-08:00"]);
    expect(plan[0].body).toBe("Time to take: Aspirin 100 mg, Tylenol 500 mg");
    expect(plan[0].data.medicationIds).toEqual(["m-1", "m-2"]);
  });

  test("TC-173: lock-screen privacy: the body is generic by default and names appear only when allowed", () => {
    const schedules = [fixed(), fixed({ schedule_id: "s-3", medication_id: "m-3", name: "Zyrtec", dosage: null })];

    const hidden = buildAlarmPlan({ schedules, logs: [], now: NOW, timeZone: TZ });
    const shown = buildAlarmPlan({ schedules, logs: [], now: NOW, timeZone: TZ, showMedNames: true });

    expect(hidden[0].body).toBe(GENERIC_BODY);
    expect(hidden[0].title).toBe("Medication reminder");
    expect(JSON.stringify(hidden)).not.toMatch(/Aspirin|Zyrtec|100 mg/);
    expect(shown[0].body).toBe("Time to take: Aspirin 100 mg, Zyrtec");
    expect(shown[0].title).toBe("Medication reminder");
  });

  test("TC-174: the first and last minute of the day map to hour and minute", () => {
    const schedules = [fixed({ time_of_day: "23:59" }), fixed({ schedule_id: "s-3", medication_id: "m-3", time_of_day: "00:00" })];

    const plan = buildAlarmPlan({ schedules, logs: [], now: NOW, timeZone: TZ });

    expect(ids(plan)).toEqual(["dose-00:00", "dose-23:59"]);
    expect(plan[0].trigger).toEqual({ type: "daily", hour: 0, minute: 0 });
    expect(plan[1].trigger).toEqual({ type: "daily", hour: 23, minute: 59 });
  });

  test("TC-175: every alarm uses the reminders channel and alarmClock; the channel can be overridden", () => {
    const schedules = [fixed(), interval({ time_of_day: "09:00" })];
    const logs = [log("m-2", 1, "taken", "09:00", "09:00")];

    const plan = buildAlarmPlan({ schedules, logs, now: at("09:05"), timeZone: TZ });
    const custom = buildAlarmPlan({ schedules, logs, now: at("09:05"), timeZone: TZ, channelId: "reminders-v2" });

    expect(plan).toHaveLength(3);
    expect(plan.every((alarm) => alarm.channelId === "reminders" && alarm.delivery === "alarmClock")).toBe(true);
    expect(custom.every((alarm) => alarm.channelId === "reminders-v2")).toBe(true);
  });

  test("TC-176: a bad time of day, now, or missing timeZone throws", () => {
    expect(() =>
      buildAlarmPlan({ schedules: [fixed({ time_of_day: "8:00" })], logs: [], now: NOW, timeZone: TZ })
    ).toThrow(/Invalid time key/);
    for (const now of [undefined, "now", NaN, new Date("x")]) {
      expect(() => buildAlarmPlan({ schedules: [], logs: [], now, timeZone: TZ })).toThrow(/Invalid now/);
    }
    for (const timeZone of [undefined, ""]) {
      expect(() => buildAlarmPlan({ schedules: [], logs: [], now: NOW, timeZone })).toThrow(
        "timeZone is required"
      );
    }
  });
});

describe("buildIntervalOneShots", () => {
  describe("partition: state of the previous dose", () => {
    test("TC-177: dose 1 taken late gives a one-shot at taken_at + interval", () => {
      const logs = [log("m-2", 1, "taken", "08:00", "08:10")];

      const alarms = oneShots(interval(), logs, at("08:15"));

      expect(alarms).toEqual([
        {
          identifier: "dose-m-2-2026-12-01-2",
          kind: "oneShot",
          title: "Medication reminder",
          body: GENERIC_BODY,
          channelId: CHANNEL_ID,
          delivery: "alarmClock",
          trigger: { type: "date", date: at("14:10") },
          data: { medicationIds: ["m-2"] },
        },
      ]);
    });

    test("TC-178: dose 1 skipped gives a one-shot at its due time + interval", () => {
      const logs = [log("m-2", 1, "skipped", "08:00")];

      const alarms = oneShots(interval(), logs, at("08:15"));

      expect(alarms).toHaveLength(1);
      expect(alarms[0].trigger.date).toBe(at("14:00"));
    });

    test("TC-179: dose 1 not logged gives no one-shot, because later doses stay pending", () => {
      expect(oneShots(interval(), [], at("08:15"))).toEqual([]);
    });

    test("TC-180: only the next unlogged dose is scheduled, and none when every dose is logged", () => {
      const twoLogged = [log("m-2", 1, "taken", "08:00", "08:00"), log("m-2", 2, "taken", "14:00", "14:00")];
      const allLogged = [...twoLogged, log("m-2", 3, "skipped", "20:00")];

      const next = oneShots(interval(), twoLogged, at("14:05"));

      expect(ids(next)).toEqual(["dose-m-2-2026-12-01-3"]);
      expect(next[0].trigger.date).toBe(at("20:00"));
      expect(oneShots(interval(), allLogged, at("20:05"))).toEqual([]);
    });
  });

  describe("partition: due time against now", () => {
    const logs = [log("m-2", 1, "taken", "08:00", "08:10")];
    const due = at("14:10");

    test("TC-181: the one-shot is kept 1 ms before the due time and dropped at or after it", () => {
      expect(oneShots(interval(), logs, due - 1)).toHaveLength(1);
      expect(oneShots(interval(), logs, due)).toEqual([]);
      expect(oneShots(interval(), logs, due + 1)).toEqual([]);
    });
  });

  describe("partition: end of day", () => {
    const schedule = interval({ time_of_day: "17:00" });

    test("TC-182: a dose due at 23:59 is kept and a dose due at 00:00 is dropped", () => {
      const keep = oneShots(schedule, [log("m-2", 1, "taken", "17:00", "17:59")], at("18:00"));
      const drop = oneShots(schedule, [log("m-2", 1, "taken", "17:00", "18:00")], at("18:01"));

      expect(keep).toHaveLength(1);
      expect(keep[0].trigger.date).toBe(at("23:59"));
      expect(drop).toEqual([]);
    });
  });

  describe("partition: effective_from and other input", () => {
    const logs = [log("m-2", 1, "taken", "08:00", "08:10")];

    test("TC-183: no one-shots when dose 1 is before effective_from; kept when it is equal", () => {
      const later = interval({ schedule_effective_from: iso("08:30") });
      const equal = interval({ schedule_effective_from: iso("08:00") });

      expect(oneShots(later, logs, at("08:15"))).toEqual([]);
      expect(oneShots(equal, logs, at("08:15"))).toHaveLength(1);
    });

    test("TC-184: a fixed schedule gives no one-shots, and logs of other medications or dates are ignored", () => {
      const foreign = [
        log("m-9", 1, "taken", "08:00", "08:10"),
        log("m-2", 1, "taken", "08:00", "08:10", "2026-11-30"),
      ];

      expect(oneShots(fixed(), logs, at("08:15"))).toEqual([]);
      expect(oneShots(interval(), foreign, at("08:15"))).toEqual([]);
    });

    test("TC-185: today is the local date: 22:30 Toronto is already the next day in UTC", () => {
      const schedule = interval({ time_of_day: "20:00", interval_minutes: 60 });
      const now = at("22:30");

      const alarms = oneShots(schedule, [log("m-2", 1, "taken", "20:00", "22:00")], now);

      expect(new Date(now).toISOString().slice(0, 10)).toBe("2026-12-02");
      expect(ids(alarms)).toEqual(["dose-m-2-2026-12-01-2"]);
      expect(alarms[0].trigger.date).toBe(at("23:00"));
    });

    test("TC-186: the one-shot body is generic by default and lists the medication when names are allowed", () => {
      const hidden = oneShots(interval(), logs, at("08:15"));
      const shown = oneShots(interval(), logs, at("08:15"), { showMedNames: true });

      expect(hidden[0].body).toBe(GENERIC_BODY);
      expect(shown[0].body).toBe("Time to take: Tylenol 500 mg");
    });

    test("TC-187: spring-forward day: the due time is an absolute instant, taken_at + 60 minutes", () => {
      const day = "2027-03-14";
      const schedule = interval({ time_of_day: "01:00", interval_minutes: 60 });
      const dayLogs = [log("m-2", 1, "taken", "01:00", "01:30", day)];

      const alarms = oneShots(schedule, dayLogs, at("01:35", day));

      expect(alarms).toHaveLength(1);
      expect(alarms[0].identifier).toBe("dose-m-2-2027-03-14-2");
      expect(alarms[0].trigger.date).toBe(at("01:30", day) + 60 * 60 * 1000);
      expect(alarms[0].trigger.date).toBe(at("03:30", day));
    });
  });
});

describe("buildAlarmPlan - full plan", () => {
  const schedules = [
    interval({ schedule_id: "s-5", medication_id: "m-5", name: "Amoxicillin", dosage: null, time_of_day: "09:00", interval_minutes: 180 }),
    fixed({ schedule_id: "s-3", medication_id: "m-3", name: "Vitamin D", time_of_day: "20:00" }),
    interval(),
    fixed(),
  ];
  const logs = [log("m-2", 1, "taken", "08:00", "08:00"), log("m-5", 1, "taken", "09:00", "09:00")];

  test("TC-188: daily alarms come first by time, then one-shots by due time, all with unique identifiers", () => {
    const plan = buildAlarmPlan({ schedules, logs, now: at("09:05"), timeZone: TZ });

    expect(ids(plan)).toEqual([
      "dose-08:00",
      "dose-09:00",
      "dose-20:00",
      "dose-m-5-2026-12-01-2",
      "dose-m-2-2026-12-01-2",
    ]);
    expect(plan.map((alarm) => alarm.kind)).toEqual(["daily", "daily", "daily", "oneShot", "oneShot"]);
    expect(plan[3].trigger.date).toBe(at("12:00"));
    expect(plan[4].trigger.date).toBe(at("14:00"));
    expect(new Set(ids(plan)).size).toBe(plan.length);
  });

  test("TC-189: the plan is pure: frozen input is not changed, and a Date or a number for now gives the same result", () => {
    const frozenSchedules = Object.freeze(schedules.map((row) => Object.freeze({ ...row })));
    const frozenLogs = Object.freeze(logs.map((row) => Object.freeze({ ...row })));
    const nowMs = at("09:05");

    const first = buildAlarmPlan({ schedules: frozenSchedules, logs: frozenLogs, now: nowMs, timeZone: TZ });
    const second = buildAlarmPlan({ schedules: frozenSchedules, logs: frozenLogs, now: new Date(nowMs), timeZone: TZ });

    expect(second).toEqual(first);
    expect(frozenSchedules.map((row) => row.time_of_day)).toEqual(schedules.map((row) => row.time_of_day));
  });

  test("TC-190: identifier helpers build dose-HH:MM and dose-{medicationId}-{date}-{index}", () => {
    expect(dailyAlarmId("08:00")).toBe("dose-08:00");
    expect(oneShotAlarmId("m-2", DAY, 3)).toBe("dose-m-2-2026-12-01-3");
  });
});
