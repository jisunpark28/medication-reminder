import {
  validateMedicationForm,
  getFitBeforeMidnightMessage,
  getFirstReminderLabel,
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
  test("TC-257: a time later today is labeled as today", () => {
    // 2026-12-07 10:00 in Toronto (EST, UTC-5) = 15:00 UTC
    const now = Date.UTC(2026, 11, 7, 15, 0);

    const label = getFirstReminderLabel({ times: ["18:00"], now, timeZone: TZ });

    expect(label).toBe("First reminder: today at 18:00");
  });

  test("TC-258: a time that already passed today is labeled as tomorrow", () => {
    const now = Date.UTC(2026, 11, 7, 15, 0); // 10:00 Toronto

    const label = getFirstReminderLabel({ times: ["08:00"], now, timeZone: TZ });

    expect(label).toBe("First reminder: tomorrow at 08:00");
  });

  test("TC-259: a time exactly equal to now has not passed yet, so it is labeled as today", () => {
    const now = Date.UTC(2026, 11, 7, 13, 0); // 08:00 Toronto

    const label = getFirstReminderLabel({ times: ["08:00"], now, timeZone: TZ });

    expect(label).toBe("First reminder: today at 08:00");
  });

  test("TC-260: with several fixed times, the label uses the next upcoming time", () => {
    const now = Date.UTC(2026, 11, 7, 15, 0); // 10:00 Toronto

    const label = getFirstReminderLabel({
      times: ["08:00", "12:00", "20:00"],
      now,
      timeZone: TZ,
    });

    expect(label).toBe("First reminder: today at 12:00");
  });

  test("TC-261: when every fixed time has passed, tomorrow uses the earliest time", () => {
    const now = Date.UTC(2026, 11, 8, 3, 30); // 22:30 Toronto on 2026-12-07

    const label = getFirstReminderLabel({
      times: ["20:00", "08:00", "12:00"],
      now,
      timeZone: TZ,
    });

    expect(label).toBe("First reminder: tomorrow at 08:00");
  });

  test("TC-262: on the spring-forward day, a skipped 02:30 is still today when now is 03:10", () => {
    // 2027-03-14 clocks jump 02:00 -> 03:00. 02:30 does not exist and shifts to 03:30.
    // 03:10 Toronto (EDT, UTC-4) = 07:10 UTC. 03:30 EDT = 07:30 UTC, still ahead.
    const now = Date.UTC(2027, 2, 14, 7, 10);

    const label = getFirstReminderLabel({ times: ["02:30"], now, timeZone: TZ });

    expect(label).toBe("First reminder: today at 02:30");
  });

  test("TC-263: returns null when there is no valid time to label", () => {
    const now = Date.UTC(2026, 11, 7, 15, 0);

    expect(getFirstReminderLabel({ times: [], now, timeZone: TZ })).toBeNull();
    expect(getFirstReminderLabel({ times: ["8:00"], now, timeZone: TZ })).toBeNull();
  });
});
