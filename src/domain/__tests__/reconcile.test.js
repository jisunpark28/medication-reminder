import { addDays, buildSlotsForDate, findMissingSlots, listDateKeys, slotKey } from "../reconcile";
import { zonedTimeToInstant } from "../zonedTime";

const TZ = "America/Toronto";
const DAY = "2026-12-01";
const EARLY = "2026-11-01T00:00:00.000Z";

const at = (date, time) => zonedTimeToInstant(date, time, TZ);
const iso = (date, time) => new Date(at(date, time)).toISOString();
const times = (slots) => slots.map((slot) => slot.time);

function fixedSchedule(over = {}) {
  return {
    schedule_id: "s-1",
    medication_id: "m-1",
    time_of_day: "08:00",
    schedule_effective_from: EARLY,
    schedule_type: "fixed",
    doses_per_day: null,
    interval_minutes: null,
    ...over,
  };
}

function intervalSchedule(over = {}) {
  return fixedSchedule({ schedule_type: "interval", doses_per_day: 3, interval_minutes: 360, ...over });
}

function intervalLog(doseIndex, status, scheduledTime, takenTime = null, over = {}) {
  return {
    medication_id: "m-1",
    scheduled_date: DAY,
    scheduled_time: scheduledTime,
    dose_index: doseIndex,
    status,
    taken_at: takenTime ? iso(DAY, takenTime) : null,
    ...over,
  };
}

describe("date helpers", () => {
  test("TC-118: addDays crosses month, year and leap-day boundaries in both directions", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-01", 0)).toBe("2026-12-01");
  });

  test("TC-119: listDateKeys excludes the start, includes the end, and is empty when there is no gap", () => {
    expect(listDateKeys("2026-11-29", "2026-12-02")).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(listDateKeys("2026-12-01", "2026-12-01")).toEqual([]);
    expect(listDateKeys("2026-12-02", "2026-12-01")).toEqual([]);
  });

  test("TC-120: slotKey matches slots and logs: fixed by time, interval by dose index", () => {
    const fixedSlot = { medicationId: "m-1", dateKey: DAY, time: "08:00", doseIndex: null };
    const fixedLog = { medication_id: "m-1", scheduled_date: DAY, scheduled_time: "08:00", dose_index: null };
    const doseSlot = { medicationId: "m-1", dateKey: DAY, time: "14:00", doseIndex: 2 };
    const doseLog = { medication_id: "m-1", scheduled_date: DAY, scheduled_time: "15:10", dose_index: 2 };

    expect(slotKey(fixedSlot)).toBe(slotKey(fixedLog));
    expect(slotKey(doseSlot)).toBe(slotKey(doseLog));
    expect(slotKey(fixedSlot)).not.toBe(slotKey(doseSlot));
  });
});

describe("buildSlotsForDate - fixed schedules", () => {
  describe("partition: slot before / at / after effective_from", () => {
    test("TC-121: the slot counts only when its instant is at or after effective_from", () => {
      const slot = at(DAY, "08:00");
      const build = (effectiveFrom) =>
        buildSlotsForDate({
          schedule: fixedSchedule({ schedule_effective_from: new Date(effectiveFrom).toISOString() }),
          dateKey: DAY,
          logs: [],
          timeZone: TZ,
        });

      expect(build(slot + 1)).toEqual([]);
      expect(build(slot)).toHaveLength(1);
      expect(build(slot - 1)).toHaveLength(1);
    });
  });

  test("TC-122: a fixed slot has the schedule time, no dose index and the local instant", () => {
    const slots = buildSlotsForDate({ schedule: fixedSchedule(), dateKey: DAY, logs: [], timeZone: TZ });

    expect(slots).toEqual([
      { medicationId: "m-1", scheduleId: "s-1", dateKey: DAY, time: "08:00", doseIndex: null, instant: at(DAY, "08:00") },
    ]);
  });

  test("TC-123: a fixed time inside the spring-forward gap keeps its key and uses the shifted instant", () => {
    const slots = buildSlotsForDate({
      schedule: fixedSchedule({ time_of_day: "02:30" }),
      dateKey: "2027-03-14",
      logs: [],
      timeZone: TZ,
    });

    expect(slots).toHaveLength(1);
    expect(slots[0].time).toBe("02:30");
    expect(slots[0].instant).toBe(Date.UTC(2027, 2, 14, 7, 30));
  });
});

describe("buildSlotsForDate - interval schedules", () => {
  const build = (logs = [], over = {}, dateKey = DAY) =>
    buildSlotsForDate({ schedule: intervalSchedule(over), dateKey, logs, timeZone: TZ });

  describe("partition: nothing logged", () => {
    test("TC-124: doses are anchor + (k - 1) x interval, with dose indexes 1..n", () => {
      const slots = build();

      expect(times(slots)).toEqual(["08:00", "14:00", "20:00"]);
      expect(slots.map((slot) => slot.doseIndex)).toEqual([1, 2, 3]);
    });
  });

  describe("partition: the 23:59 boundary", () => {
    test("TC-125: a dose at exactly 23:59 is kept and a dose after it is dropped", () => {
      expect(times(build([], { time_of_day: "11:59", doses_per_day: 2, interval_minutes: 720 }))).toEqual([
        "11:59",
        "23:59",
      ]);
      expect(times(build([], { time_of_day: "12:00", doses_per_day: 2, interval_minutes: 720 }))).toEqual(["12:00"]);
    });
  });

  describe("partition: dose 1 before / after effective_from", () => {
    test("TC-126: nothing is expected when dose 1 is earlier than effective_from", () => {
      const late = new Date(at(DAY, "08:01")).toISOString();

      expect(build([], { schedule_effective_from: late })).toEqual([]);
    });
  });

  describe("partition: logged doses move later doses", () => {
    test("TC-127: a taken dose 1 shifts doses 2 and 3 from its taken time", () => {
      const slots = build([intervalLog(1, "taken", "08:00", "10:30")]);

      expect(times(slots)).toEqual(["08:00", "16:30", "22:30"]);
    });

    test("TC-128: a skipped or missed dose chains from its due time, not from a taken time", () => {
      expect(times(build([intervalLog(1, "skipped", "08:00")]))).toEqual(["08:00", "14:00", "20:00"]);
      expect(times(build([intervalLog(1, "missed", "08:00")]))).toEqual(["08:00", "14:00", "20:00"]);

      const mixed = build([
        intervalLog(1, "taken", "08:00", "08:20"),
        intervalLog(2, "skipped", "14:20"),
      ]);
      expect(times(mixed)).toEqual(["08:00", "14:20", "20:20"]);
    });

    test("TC-129: a late taken dose that pushes the next dose past 23:59 drops it", () => {
      const slots = build([intervalLog(1, "taken", "08:00", "18:30")]);

      expect(times(slots)).toEqual(["08:00"]);
    });

    test("TC-130: a logged dose keeps its stored time instead of the recomputed one", () => {
      const slots = build([intervalLog(2, "taken", "15:10", "15:10")]);

      expect(times(slots)).toEqual(["08:00", "15:10", "21:10"]);
    });

    test("TC-131: logs of another medication or another date do not move the chain", () => {
      const slots = build([
        intervalLog(1, "taken", "08:00", "10:30", { medication_id: "m-2" }),
        intervalLog(1, "taken", "08:00", "10:30", { scheduled_date: "2026-11-30" }),
      ]);

      expect(times(slots)).toEqual(["08:00", "14:00", "20:00"]);
    });
  });

  describe("partition: DST", () => {
    test("TC-132: doses use absolute instants across the 2027-03-14 spring-forward", () => {
      const slots = build([], { time_of_day: "00:30", interval_minutes: 120 }, "2027-03-14");

      expect(times(slots)).toEqual(["00:30", "03:30", "05:30"]);
    });
  });
});

describe("findMissingSlots", () => {
  const NOW = at(DAY, "12:00");
  const slot = (time, over = {}) => ({
    medicationId: "m-1",
    scheduleId: "s-1",
    dateKey: DAY,
    time,
    doseIndex: null,
    instant: at(DAY, time),
    ...over,
  });
  const fixedLog = (time, status = "taken") => ({
    medication_id: "m-1",
    scheduled_date: DAY,
    scheduled_time: time,
    dose_index: null,
    status,
  });

  describe("partition: past / exactly now / future", () => {
    test("TC-133: only slots before now are returned", () => {
      const expected = [slot("08:00"), slot("11:59"), slot("12:00"), slot("12:01"), slot("20:00")];

      expect(times(findMissingSlots(expected, [], NOW))).toEqual(["08:00", "11:59"]);
      expect(times(findMissingSlots(expected, [], new Date(NOW)))).toEqual(["08:00", "11:59"]);
    });
  });

  describe("partition: logged (any status) / unlogged", () => {
    test("TC-134: taken, skipped and missed logs all remove their slot", () => {
      const expected = [slot("06:00"), slot("07:00"), slot("08:00"), slot("09:00")];
      const logs = [fixedLog("06:00", "taken"), fixedLog("07:00", "skipped"), fixedLog("08:00", "missed")];

      expect(times(findMissingSlots(expected, logs, NOW))).toEqual(["09:00"]);
    });
  });

  describe("partition: slot key kinds", () => {
    test("TC-135: fixed logs match by time, interval logs by dose index, and other logs do not match", () => {
      const doseSlot = slot("10:00", { doseIndex: 2 });
      const expected = [slot("08:00"), doseSlot];

      const intervalLogDifferentTime = { ...fixedLog("10:40"), dose_index: 2 };
      expect(times(findMissingSlots(expected, [intervalLogDifferentTime], NOW))).toEqual(["08:00"]);

      expect(findMissingSlots(expected, [fixedLog("09:00")], NOW)).toHaveLength(2);
      expect(findMissingSlots(expected, [{ ...fixedLog("08:00"), medication_id: "m-2" }], NOW)).toHaveLength(2);
      expect(findMissingSlots(expected, [{ ...fixedLog("08:00"), scheduled_date: "2026-11-30" }], NOW)).toHaveLength(2);
    });
  });

  test("TC-136: no expected slots or nothing missing gives an empty list", () => {
    expect(findMissingSlots([], [fixedLog("08:00")], NOW)).toEqual([]);
    expect(findMissingSlots([slot("08:00")], [fixedLog("08:00")], NOW)).toEqual([]);
  });
});
