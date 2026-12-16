import {
  startOfWeek,
  addDays,
  formatWeekRange,
  formatDayHeading,
  getWeekNavigation,
  getDayDot,
  toHistoryRow,
  buildHistoryScreen,
  shiftWeekSelection,
} from "../historyView";

const TZ = "America/Toronto";

// A stored dose_logs row, as listByDateRange returns it.
const log = (fields) => ({
  id: "l-1",
  medication_id: "m-1",
  schedule_id: "s-1",
  medication_name_snapshot: "Lisinopril",
  dosage_snapshot: "10 mg",
  scheduled_date: "2026-10-28",
  scheduled_time: "08:00",
  tz: TZ,
  dose_index: null,
  status: "taken",
  taken_at: "2026-10-28T12:05:00.000Z",
  note: null,
  ...fields,
});

describe("History week and date helpers", () => {
  test("TC-421: startOfWeek returns the Monday of the week, and a Sunday belongs to the week before", () => {
    expect(startOfWeek("2026-10-28")).toBe("2026-10-26");
    expect(startOfWeek("2026-10-26")).toBe("2026-10-26");
    expect(startOfWeek("2026-11-01")).toBe("2026-10-26");
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
  });

  test("TC-422: formatWeekRange shows 'Oct 26 - Nov 1' with a plain hyphen, across months and years", () => {
    expect(formatWeekRange("2026-10-26")).toBe("Oct 26 - Nov 1");
    expect(formatWeekRange("2026-12-28")).toBe("Dec 28 - Jan 3");
    expect(formatWeekRange("2026-10-05")).toBe("Oct 5 - Oct 11");
  });

  test("TC-423: formatDayHeading shows the selected day as 'Wednesday, Oct 28'", () => {
    expect(formatDayHeading("2026-10-28")).toBe("Wednesday, Oct 28");
  });
});

describe("History week navigation limits", () => {
  test("TC-424: the next week is blocked on the current week and allowed on an earlier week", () => {
    expect(getWeekNavigation({ weekStart: "2026-10-26", today: "2026-10-28", earliestDate: "2026-10-01" })).toEqual({
      canGoPrevious: true,
      canGoNext: false,
    });
    expect(getWeekNavigation({ weekStart: "2026-10-19", today: "2026-10-28", earliestDate: "2026-10-01" })).toEqual({
      canGoPrevious: true,
      canGoNext: true,
    });
  });

  test("TC-425: the previous week is blocked on the week of the earliest record, and both are blocked with no records", () => {
    expect(getWeekNavigation({ weekStart: "2026-09-28", today: "2026-10-28", earliestDate: "2026-10-01" })).toEqual({
      canGoPrevious: false,
      canGoNext: true,
    });
    expect(getWeekNavigation({ weekStart: "2026-10-26", today: "2026-10-28", earliestDate: null })).toEqual({
      canGoPrevious: false,
      canGoNext: false,
    });
  });

  test("TC-426: moving a week keeps the same weekday, but never selects a day after today", () => {
    expect(shiftWeekSelection({ weekStart: "2026-10-26", selectedDate: "2026-10-28", weeks: -1, today: "2026-10-30" })).toEqual({
      weekStart: "2026-10-19",
      selectedDate: "2026-10-21",
    });
    expect(shiftWeekSelection({ weekStart: "2026-10-19", selectedDate: "2026-10-24", weeks: 1, today: "2026-10-28" })).toEqual({
      weekStart: "2026-10-26",
      selectedDate: "2026-10-28",
    });
  });
});

describe("History day dots", () => {
  test("TC-427: a day dot is green when every record is taken, orange when one is missed, grey when skipped or mixed", () => {
    expect(getDayDot({ dateKey: "2026-10-26", today: "2026-10-30", logs: [log({ status: "taken" }), log({ status: "taken" })] })).toBe("taken");
    expect(getDayDot({ dateKey: "2026-10-27", today: "2026-10-30", logs: [log({ status: "taken" }), log({ status: "missed", taken_at: null })] })).toBe("missed");
    expect(getDayDot({ dateKey: "2026-10-28", today: "2026-10-30", logs: [log({ status: "taken" }), log({ status: "skipped", taken_at: null })] })).toBe("skipped");
    expect(getDayDot({ dateKey: "2026-10-29", today: "2026-10-30", logs: [log({ status: "skipped", taken_at: null })] })).toBe("skipped");
  });

  test("TC-428: a future day has a light dot, and today or a past day without records has no dot", () => {
    expect(getDayDot({ dateKey: "2026-10-31", today: "2026-10-30", logs: [] })).toBe("future");
    expect(getDayDot({ dateKey: "2026-10-30", today: "2026-10-30", logs: [] })).toBeNull();
    expect(getDayDot({ dateKey: "2026-10-25", today: "2026-10-30", logs: [] })).toBeNull();
  });
});

describe("History rows", () => {
  test("TC-429: a taken row shows the 12-hour scheduled time, snapshot name and dosage, taken time, note, and Taken badge", () => {
    expect(toHistoryRow(log({ note: "With breakfast" }), { timeZone: TZ })).toMatchObject({
      id: "l-1",
      title: "8:00 AM \u00b7 Lisinopril",
      dosage: "10 mg",
      detail: "Taken at 8:05 AM",
      note: "With breakfast",
      badge: "Taken",
      tone: "taken",
      status: "taken",
    });
  });

  test("TC-430: skipped and missed rows show 'Skipped' and 'Not logged', and an interval dose shows its dose number", () => {
    expect(toHistoryRow(log({ status: "skipped", taken_at: null, scheduled_time: "13:00", medication_name_snapshot: "Metformin", note: "Felt nauseous" }), { timeZone: TZ })).toMatchObject({
      title: "1:00 PM \u00b7 Metformin",
      detail: "Skipped",
      note: "Felt nauseous",
      badge: "Skipped",
      tone: "skipped",
    });
    expect(toHistoryRow(log({ status: "missed", taken_at: null, scheduled_time: "20:00", medication_name_snapshot: "Vitamin D", dosage_snapshot: null, dose_index: 2 }), { timeZone: TZ })).toMatchObject({
      title: "8:00 PM \u00b7 Vitamin D",
      doseLabel: "Dose 2",
      dosage: null,
      detail: "Not logged",
      note: null,
      badge: "Missed",
      tone: "missed",
    });
  });

  test("TC-431: the taken time is shown in the app time zone, not the zone saved on the log", () => {
    // 12:05 UTC is 8:05 AM in Toronto and 5:05 AM in Vancouver.
    expect(toHistoryRow(log({ tz: "America/Vancouver" }), { timeZone: TZ }).detail).toBe("Taken at 8:05 AM");
  });
});

describe("History screen model", () => {
  const week = [
    log({ id: "a", scheduled_date: "2026-10-26" }),
    log({ id: "b", scheduled_date: "2026-10-28", scheduled_time: "20:00", status: "missed", taken_at: null }),
    log({ id: "c", scheduled_date: "2026-10-28", scheduled_time: "08:00" }),
    log({ id: "d", scheduled_date: "2026-10-30" }),
  ];

  test("TC-432: the screen lists Monday to Sunday with day numbers, dots, and the selected day, and shows the selected day's rows in time order", () => {
    const screen = buildHistoryScreen({
      weekStart: "2026-10-26",
      selectedDate: "2026-10-28",
      today: "2026-10-30",
      earliestDate: "2026-10-20",
      weekLogs: week,
      timeZone: TZ,
    });
    expect(screen.mode).toBe("week");
    expect(screen.rangeLabel).toBe("Oct 26 - Nov 1");
    expect(screen.canGoPrevious).toBe(true);
    expect(screen.canGoNext).toBe(false);
    expect(screen.days.map((day) => [day.weekday, day.dayNumber, day.dot, day.selected])).toEqual([
      ["Mon", 26, "taken", false],
      ["Tue", 27, null, false],
      ["Wed", 28, "missed", true],
      ["Thu", 29, null, false],
      ["Fri", 30, "taken", false],
      ["Sat", 31, "future", false],
      ["Sun", 1, "future", false],
    ]);
    expect(screen.dayHeading).toBe("Wednesday, Oct 28");
    expect(screen.rows.map((row) => row.id)).toEqual(["c", "b"]);
    expect(screen.selectedIsToday).toBe(false);
  });

  test("TC-433: with no dose record at all the screen is the empty state, on the current week with today selected", () => {
    const screen = buildHistoryScreen({
      weekStart: "2026-10-26",
      selectedDate: "2026-10-28",
      today: "2026-10-28",
      earliestDate: null,
      weekLogs: [],
      timeZone: TZ,
    });
    expect(screen.mode).toBe("empty");
    expect(screen.emptyTitle).toBe("No dose history yet");
    expect(screen.emptyHelper).toBe("Your taken, skipped, and missed doses will appear here.");
    expect(screen.rangeLabel).toBe("Oct 26 - Nov 1");
    expect(screen.days.map((day) => day.dot)).toEqual([null, null, null, null, null, null, null]);
    expect(screen.days[2].selected).toBe(true);
    expect(screen.canGoPrevious).toBe(false);
    expect(screen.canGoNext).toBe(false);
    expect(screen.rows).toEqual([]);
  });

  test("TC-434: a selected day with no records in a week that has history shows no rows and a short message", () => {
    const screen = buildHistoryScreen({
      weekStart: "2026-10-26",
      selectedDate: "2026-10-27",
      today: "2026-10-30",
      earliestDate: "2026-10-20",
      weekLogs: week,
      timeZone: TZ,
    });
    expect(screen.mode).toBe("week");
    expect(screen.rows).toEqual([]);
    expect(screen.noRecordsText).toBe("No dose records for this day");
  });
});
