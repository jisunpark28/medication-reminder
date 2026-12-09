import {
  addTime,
  createEmptyFormState,
  getFirstReminderLabel,
  getFitBeforeMidnightMessage,
  removeTime,
  switchScheduleType,
  toCreateMedicationInput,
  toFormState,
  toFormValues,
  validateMedicationForm,
} from "../medicationForm";

const TZ = "America/Toronto";

describe("validateMedicationForm", () => {
  test("TC-243: a fixed form with a name and one valid time is valid", () => {
    // Arrange
    const values = { name: "Aspirin", scheduleType: "fixed", times: ["08:00"] };

    // Act
    const result = validateMedicationForm(values);

    // Assert
    expect(result).toEqual({ valid: true, errors: {} });
  });

  test("TC-244: an interval form with valid doses per day, interval hours, and one first-dose time is valid", () => {
    const values = {
      name: "Ibuprofen",
      scheduleType: "interval",
      times: ["08:00"],
      dosesPerDay: 3,
      intervalHours: 4,
    };

    const result = validateMedicationForm(values);

    expect(result).toEqual({ valid: true, errors: {} });
  });

  test("TC-245: a blank or spaces-only name is rejected, and other errors are still collected", () => {
    const blank = validateMedicationForm({ name: "", scheduleType: "fixed", times: ["08:00"] });
    const spaces = validateMedicationForm({ name: "   ", scheduleType: "fixed", times: [] });

    expect(blank).toEqual({ valid: false, errors: { name: "Name is required" } });
    expect(spaces.valid).toBe(false);
    expect(spaces.errors.name).toBe("Name is required");
    expect(spaces.errors.times).toBe("A fixed medication needs at least one time");
  });

  test("TC-246: a missing or unknown schedule type is rejected", () => {
    const missing = validateMedicationForm({ name: "Aspirin", times: ["08:00"] });
    const unknown = validateMedicationForm({
      name: "Aspirin",
      scheduleType: "weekly",
      times: ["08:00"],
    });

    expect(missing.errors.scheduleType).toBe("Schedule is required");
    expect(unknown.errors.scheduleType).toBe("Schedule type must be fixed or interval");
  });

  test("TC-247: a fixed schedule needs at least one time, and duplicate times are rejected", () => {
    const none = validateMedicationForm({ name: "Aspirin", scheduleType: "fixed", times: [] });
    const duplicate = validateMedicationForm({
      name: "Aspirin",
      scheduleType: "fixed",
      times: ["08:00", "20:00", "08:00"],
    });

    expect(none.errors.times).toBe("A fixed medication needs at least one time");
    expect(duplicate.errors.times).toBe("Duplicate times are not allowed");
  });

  test("TC-248: a time that is not zero-padded HH:MM is rejected", () => {
    const result = validateMedicationForm({
      name: "Aspirin",
      scheduleType: "fixed",
      times: ["8:00"],
    });

    expect(result.errors.times).toBe("Invalid time key: expected HH:MM");
  });

  test("TC-249: an interval schedule needs exactly one first-dose time", () => {
    const none = validateMedicationForm({
      name: "Ibuprofen",
      scheduleType: "interval",
      times: [],
      dosesPerDay: 3,
      intervalHours: 4,
    });
    const two = validateMedicationForm({
      name: "Ibuprofen",
      scheduleType: "interval",
      times: ["08:00", "12:00"],
      dosesPerDay: 3,
      intervalHours: 4,
    });

    expect(none.errors.times).toBe("An interval medication needs exactly one first-dose time");
    expect(two.errors.times).toBe("An interval medication needs exactly one first-dose time");
  });

  test("TC-250: doses per day must be a whole number from 2 to 12", () => {
    const base = { name: "Ibuprofen", scheduleType: "interval", times: ["08:00"], intervalHours: 4 };

    expect(validateMedicationForm({ ...base, dosesPerDay: 1 }).errors.dosesPerDay).toBe(
      "Doses per day must be a whole number between 2 and 12"
    );
    expect(validateMedicationForm({ ...base, dosesPerDay: 13 }).errors.dosesPerDay).toBe(
      "Doses per day must be a whole number between 2 and 12"
    );
    expect(validateMedicationForm({ ...base, dosesPerDay: 2.5 }).errors.dosesPerDay).toBe(
      "Doses per day must be a whole number between 2 and 12"
    );
    expect(validateMedicationForm({ ...base, dosesPerDay: 2 }).valid).toBe(true);
    expect(validateMedicationForm({ ...base, dosesPerDay: 12 }).valid).toBe(true);
  });

  test("TC-251: interval hours must be a whole number from 1 to 12", () => {
    const base = { name: "Ibuprofen", scheduleType: "interval", times: ["08:00"], dosesPerDay: 3 };

    expect(validateMedicationForm({ ...base, intervalHours: 0 }).errors.intervalHours).toBe(
      "Interval must be a whole number of hours between 1 and 12"
    );
    expect(validateMedicationForm({ ...base, intervalHours: 13 }).errors.intervalHours).toBe(
      "Interval must be a whole number of hours between 1 and 12"
    );
    expect(validateMedicationForm({ ...base, intervalHours: 1 }).valid).toBe(true);
    expect(validateMedicationForm({ ...base, intervalHours: 12 }).valid).toBe(true);
  });

  test("TC-252: leftover interval fields are ignored when the schedule is fixed", () => {
    const values = {
      name: "Aspirin",
      scheduleType: "fixed",
      times: ["08:00"],
      dosesPerDay: 99,
      intervalHours: 99,
    };

    expect(validateMedicationForm(values)).toEqual({ valid: true, errors: {} });
  });
});

describe("getFitBeforeMidnightMessage", () => {
  test("TC-253: returns null when every planned dose fits before midnight", () => {
    // 08:00, 12:00, 16:00
    const message = getFitBeforeMidnightMessage({
      firstTime: "08:00",
      dosesPerDay: 3,
      intervalHours: 4,
    });

    expect(message).toBeNull();
  });

  test("TC-254: warns how many doses fit when later doses pass 23:59", () => {
    // 20:00, 23:00, then 02:00 next day (dropped) -> 2 of 3
    const message = getFitBeforeMidnightMessage({
      firstTime: "20:00",
      dosesPerDay: 3,
      intervalHours: 3,
    });

    expect(message).toBe("Only 2 of 3 doses fit before midnight.");
  });

  test("TC-255: a dose exactly at 23:59 still counts as fitting", () => {
    // 22:59, 23:59
    const message = getFitBeforeMidnightMessage({
      firstTime: "22:59",
      dosesPerDay: 2,
      intervalHours: 1,
    });

    expect(message).toBeNull();
  });

  test("TC-256: returns null when the interval inputs are not valid yet", () => {
    expect(
      getFitBeforeMidnightMessage({ firstTime: "", dosesPerDay: 3, intervalHours: 4 })
    ).toBeNull();
    expect(
      getFitBeforeMidnightMessage({ firstTime: "08:00", dosesPerDay: 1, intervalHours: 4 })
    ).toBeNull();
    expect(
      getFitBeforeMidnightMessage({ firstTime: "08:00", dosesPerDay: 3, intervalHours: 0 })
    ).toBeNull();
  });
});

describe("getFirstReminderLabel", () => {
  test("TC-257: a time later today is labeled as today, in 12-hour format", () => {
    // 2026-12-07 10:00 in Toronto (EST, UTC-5) = 15:00 UTC
    const now = Date.UTC(2026, 11, 7, 15, 0);

    const label = getFirstReminderLabel({ times: ["18:00"], now, timeZone: TZ });

    expect(label).toBe("First reminder: today at 6:00 PM");
  });

  test("TC-258: a time that already passed today is labeled as tomorrow", () => {
    const now = Date.UTC(2026, 11, 7, 15, 0); // 10:00 Toronto

    const label = getFirstReminderLabel({ times: ["08:00"], now, timeZone: TZ });

    expect(label).toBe("First reminder: tomorrow at 8:00 AM");
  });

  test("TC-259: a time exactly equal to now has not passed yet, so it is labeled as today", () => {
    const now = Date.UTC(2026, 11, 7, 13, 0); // 08:00 Toronto

    const label = getFirstReminderLabel({ times: ["08:00"], now, timeZone: TZ });

    expect(label).toBe("First reminder: today at 8:00 AM");
  });

  test("TC-260: with several fixed times, the label uses the next upcoming time", () => {
    const now = Date.UTC(2026, 11, 7, 15, 0); // 10:00 Toronto

    const label = getFirstReminderLabel({
      times: ["08:00", "12:00", "20:00"],
      now,
      timeZone: TZ,
    });

    expect(label).toBe("First reminder: today at 12:00 PM");
  });

  test("TC-261: when every fixed time has passed, tomorrow uses the earliest time", () => {
    const now = Date.UTC(2026, 11, 8, 3, 30); // 22:30 Toronto on 2026-12-07

    const label = getFirstReminderLabel({
      times: ["20:00", "08:00", "12:00"],
      now,
      timeZone: TZ,
    });

    expect(label).toBe("First reminder: tomorrow at 8:00 AM");
  });

  test("TC-262: on the spring-forward day, a skipped 02:30 is still today when now is 03:10", () => {
    // 2027-03-14 clocks jump 02:00 -> 03:00. 02:30 does not exist and shifts to 03:30.
    // 03:10 Toronto (EDT, UTC-4) = 07:10 UTC. 03:30 EDT = 07:30 UTC, still ahead.
    const now = Date.UTC(2027, 2, 14, 7, 10);

    const label = getFirstReminderLabel({ times: ["02:30"], now, timeZone: TZ });

    expect(label).toBe("First reminder: today at 2:30 AM");
  });

  test("TC-263: returns null when there is no valid time to label", () => {
    const now = Date.UTC(2026, 11, 7, 15, 0);

    expect(getFirstReminderLabel({ times: [], now, timeZone: TZ })).toBeNull();
    expect(getFirstReminderLabel({ times: ["8:00"], now, timeZone: TZ })).toBeNull();
  });
});

describe("form state helpers", () => {
  test("TC-273: an empty form starts as fixed times with no times and no suggested interval values", () => {
    const state = createEmptyFormState();

    expect(state).toEqual({
      name: "",
      scheduleType: "fixed",
      times: [],
      dosesPerDay: "",
      intervalHours: "",
      form: "tablet",
      dosage: "",
      instructions: "",
      prescriber: "",
    });
  });

  test("TC-274: addTime keeps times in order, ignores a duplicate, and does not change the old list", () => {
    const original = ["20:00"];

    const added = addTime(original, "08:00");
    const again = addTime(added, "08:00");

    expect(added).toEqual(["08:00", "20:00"]);
    expect(again).toEqual(["08:00", "20:00"]);
    expect(original).toEqual(["20:00"]);
  });

  test("TC-275: removeTime drops one time and leaves the others", () => {
    expect(removeTime(["08:00", "12:00", "20:00"], "12:00")).toEqual(["08:00", "20:00"]);
    expect(removeTime(["08:00"], "09:00")).toEqual(["08:00"]);
  });
});

describe("toFormValues", () => {
  const interval = {
    ...createEmptyFormState(),
    name: "Ibuprofen",
    scheduleType: "interval",
    times: ["08:00"],
  };

  test("TC-276: number text becomes numbers, and blank text becomes missing", () => {
    const values = toFormValues({ ...interval, dosesPerDay: " 3 ", intervalHours: "" });

    expect(values.dosesPerDay).toBe(3);
    expect(values.intervalHours).toBeUndefined();
  });

  test("TC-277: text that is not a whole number fails validation instead of being fixed silently", () => {
    const decimal = toFormValues({ ...interval, dosesPerDay: "2.5", intervalHours: "4" });
    const letters = toFormValues({ ...interval, dosesPerDay: "3", intervalHours: "abc" });

    expect(validateMedicationForm(decimal).errors.dosesPerDay).toBeDefined();
    expect(validateMedicationForm(letters).errors.intervalHours).toBeDefined();
  });
});

describe("toCreateMedicationInput", () => {
  test("TC-278: a fixed form becomes a medication with trimmed text, empty fields as null, sorted times, and no interval fields", () => {
    const state = {
      ...createEmptyFormState(),
      name: "  Metformin ",
      form: "capsule",
      times: ["20:00", "08:00"],
      dosage: " 500 mg ",
      instructions: "   ",
    };

    const input = toCreateMedicationInput(state);

    expect(input).toEqual({
      medication: {
        name: "Metformin",
        form: "capsule",
        dosage: "500 mg",
        instructions: null,
        prescriber: null,
        schedule_type: "fixed",
      },
      times: ["08:00", "20:00"],
    });
  });

  test("TC-279: an interval form becomes doses per day, interval in minutes, and one first-dose time", () => {
    const state = {
      ...createEmptyFormState(),
      name: "Ibuprofen",
      scheduleType: "interval",
      times: ["08:00"],
      dosesPerDay: "3",
      intervalHours: "4",
    };

    const input = toCreateMedicationInput(state);

    expect(input.medication).toMatchObject({
      name: "Ibuprofen",
      schedule_type: "interval",
      doses_per_day: 3,
      interval_minutes: 240,
    });
    expect(input.times).toEqual(["08:00"]);
  });
});

describe("switchScheduleType", () => {
  test("TC-282: switching to interval keeps only the earliest time, and switching back keeps the list", () => {
    const fixed = { ...createEmptyFormState(), times: ["20:00", "08:00", "12:00"] };

    const interval = switchScheduleType(fixed, "interval");
    const back = switchScheduleType(interval, "fixed");

    expect(interval.scheduleType).toBe("interval");
    expect(interval.times).toEqual(["08:00"]);
    expect(back.scheduleType).toBe("fixed");
    expect(back.times).toEqual(["08:00"]);
    expect(fixed.times).toEqual(["20:00", "08:00", "12:00"]);
    expect(switchScheduleType(fixed, "fixed")).toBe(fixed);
  });
});

describe("toFormState (stored medication -> form state)", () => {
  const storedFixed = {
    id: "m1",
    name: "Lisinopril",
    form: "capsule",
    dosage: "10 mg",
    instructions: null,
    prescriber: "Dr. Kim",
    schedule_type: "fixed",
    doses_per_day: null,
    interval_minutes: null,
    is_active: 1,
    schedules: [{ time_of_day: "20:00" }, { time_of_day: "08:00" }],
  };
  const storedInterval = {
    ...storedFixed,
    name: "Ibuprofen",
    schedule_type: "interval",
    doses_per_day: 3,
    interval_minutes: 240,
    schedules: [{ time_of_day: "08:00" }],
  };

  test("TC-283: a fixed medication becomes form state with sorted times and empty text for missing fields", () => {
    expect(toFormState(storedFixed)).toEqual({
      name: "Lisinopril",
      scheduleType: "fixed",
      times: ["08:00", "20:00"],
      dosesPerDay: "",
      intervalHours: "",
      form: "capsule",
      dosage: "10 mg",
      instructions: "",
      prescriber: "Dr. Kim",
    });
  });

  test("TC-284: an interval medication shows doses per day and the interval in hours (minutes / 60)", () => {
    const state = toFormState(storedInterval);

    expect(state.scheduleType).toBe("interval");
    expect(state.times).toEqual(["08:00"]);
    expect(state.dosesPerDay).toBe("3");
    expect(state.intervalHours).toBe("4");
  });

  test("TC-285: toFormState is the inverse of toCreateMedicationInput for fixed and interval medications", () => {
    const fixed = toCreateMedicationInput(toFormState(storedFixed));
    const interval = toCreateMedicationInput(toFormState(storedInterval));

    expect(fixed.medication).toEqual({
      name: "Lisinopril",
      form: "capsule",
      dosage: "10 mg",
      instructions: null,
      prescriber: "Dr. Kim",
      schedule_type: "fixed",
    });
    expect(fixed.times).toEqual(["08:00", "20:00"]);
    expect(interval.medication).toMatchObject({
      schedule_type: "interval",
      doses_per_day: 3,
      interval_minutes: 240,
    });
    expect(interval.times).toEqual(["08:00"]);
  });
});
