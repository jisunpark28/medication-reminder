import { formatClockTime, formatScheduleSummary, toMedicationListItem } from "../medicationListItem";

describe("formatClockTime", () => {
  test("TC-264: 24-hour HH:MM becomes a 12-hour clock time with AM or PM", () => {
    expect(formatClockTime("00:00")).toBe("12:00 AM");
    expect(formatClockTime("08:00")).toBe("8:00 AM");
    expect(formatClockTime("12:00")).toBe("12:00 PM");
    expect(formatClockTime("20:05")).toBe("8:05 PM");
  });
});

describe("formatScheduleSummary", () => {
  test("TC-265: one fixed time is shown with 'daily', as in Figma frame 09", () => {
    const medication = { schedule_type: "fixed", schedules: [{ time_of_day: "08:00" }] };

    expect(formatScheduleSummary(medication)).toBe("8:00 AM daily");
  });

  test("TC-266: several fixed times are listed in time order, separated by commas", () => {
    const medication = {
      schedule_type: "fixed",
      schedules: [{ time_of_day: "20:00" }, { time_of_day: "08:00" }],
    };

    expect(formatScheduleSummary(medication)).toBe("8:00 AM, 8:00 PM");
  });

  test("TC-267: an interval schedule shows the interval, the first-dose time, and the doses per day", () => {
    const medication = {
      schedule_type: "interval",
      doses_per_day: 3,
      interval_minutes: 240,
      schedules: [{ time_of_day: "08:00" }],
    };

    expect(formatScheduleSummary(medication)).toBe("Every 4 h from 8:00 AM, 3 doses");
  });

  test("TC-268: an interval that is not whole hours is shown in minutes", () => {
    const medication = {
      schedule_type: "interval",
      doses_per_day: 2,
      interval_minutes: 90,
      schedules: [{ time_of_day: "08:00" }],
    };

    expect(formatScheduleSummary(medication)).toBe("Every 90 min from 8:00 AM, 2 doses");
  });

  test("TC-269: a medication with no schedule rows has an empty summary", () => {
    expect(formatScheduleSummary({ schedule_type: "fixed", schedules: [] })).toBe("");
  });
});

describe("toMedicationListItem", () => {
  test("TC-270: maps a medication with schedules to the fields one list card shows", () => {
    const medication = {
      id: "m1",
      name: "Metformin",
      dosage: "500 mg",
      form: "tablet",
      schedule_type: "fixed",
      is_active: 1,
      schedules: [{ time_of_day: "08:00" }, { time_of_day: "20:00" }],
    };

    expect(toMedicationListItem(medication)).toEqual({
      id: "m1",
      name: "Metformin",
      dosage: "500 mg",
      form: "tablet",
      scheduleSummary: "8:00 AM, 8:00 PM",
      isActive: true,
    });
  });

  test("TC-271: a paused medication is marked inactive, and a missing dosage becomes null", () => {
    const medication = {
      id: "m2",
      name: "Cough Syrup",
      dosage: null,
      form: "syrup",
      schedule_type: "fixed",
      is_active: 0,
      schedules: [{ time_of_day: "20:00" }],
    };

    const item = toMedicationListItem(medication);

    expect(item.isActive).toBe(false);
    expect(item.dosage).toBeNull();
  });
});
