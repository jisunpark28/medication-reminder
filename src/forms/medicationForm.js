// Pure form logic for the add/edit Medication form. No React and no expo imports,
// so every rule can be checked in Jest without a screen.
// Rules come from docs/02-ux-ui-wireframes.md section 5.4 and the existing
// medicationService validation (same messages where the rule is the same).

import { buildIntervalSlots, formatClockTime, parseTimeKey } from "../domain/time";
import { toZonedDateKey, zonedTimeToInstant } from "../domain/zonedTime";

const SCHEDULE_TYPES = ["fixed", "interval"];
const MIN_DOSES_PER_DAY = 2;
const MAX_DOSES_PER_DAY = 12;
const MIN_INTERVAL_HOURS = 1;
const MAX_INTERVAL_HOURS = 12;
const MINUTES_PER_HOUR = 60;

function isWholeNumberInRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

// Returns an error message for a list of "HH:MM" times, or null when all are valid.
function findTimeError(times) {
  try {
    times.forEach((time) => parseTimeKey(time));
    return null;
  } catch (error) {
    return error.message;
  }
}

/**
 * Check the medication form values and collect every error, so the form can
 * show them all at once. Values are only checked, never suggested or defaulted.
 * @param {{ name?: string, scheduleType?: "fixed"|"interval", times?: string[],
 *   dosesPerDay?: number, intervalHours?: number }} values
 * @returns {{ valid: boolean, errors: { [field: string]: string } }}
 */
export function validateMedicationForm(values) {
  const { name, scheduleType, times = [], dosesPerDay, intervalHours } = values ?? {};
  const errors = {};

  if (typeof name !== "string" || name.trim() === "") {
    errors.name = "Name is required";
  }

  if (scheduleType == null || scheduleType === "") {
    errors.scheduleType = "Schedule is required";
    return { valid: false, errors };
  }
  if (!SCHEDULE_TYPES.includes(scheduleType)) {
    errors.scheduleType = "Schedule type must be fixed or interval";
    return { valid: false, errors };
  }

  const timeError = findTimeError(times);
  if (timeError) {
    errors.times = timeError;
  } else if (scheduleType === "fixed") {
    if (times.length < 1) {
      errors.times = "A fixed medication needs at least one time";
    } else if (new Set(times).size !== times.length) {
      errors.times = "Duplicate times are not allowed";
    }
  } else if (times.length !== 1) {
    errors.times = "An interval medication needs exactly one first-dose time";
  }

  if (scheduleType === "interval") {
    if (!isWholeNumberInRange(dosesPerDay, MIN_DOSES_PER_DAY, MAX_DOSES_PER_DAY)) {
      errors.dosesPerDay = "Doses per day must be a whole number between 2 and 12";
    }
    if (!isWholeNumberInRange(intervalHours, MIN_INTERVAL_HOURS, MAX_INTERVAL_HOURS)) {
      errors.intervalHours = "Interval must be a whole number of hours between 1 and 12";
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Helper text for "Every N hours" when later doses would pass 23:59.
 * Saving stays allowed, so this is a warning, not an error.
 * Planned dose k is firstTime + (k - 1) x interval (buildIntervalSlots).
 * @param {{ firstTime: string, dosesPerDay: number, intervalHours: number }} input
 * @returns {string|null} "Only N of M doses fit before midnight." or null
 */
export function getFitBeforeMidnightMessage({ firstTime, dosesPerDay, intervalHours }) {
  const inputsValid =
    findTimeError([firstTime]) === null &&
    isWholeNumberInRange(dosesPerDay, MIN_DOSES_PER_DAY, MAX_DOSES_PER_DAY) &&
    isWholeNumberInRange(intervalHours, MIN_INTERVAL_HOURS, MAX_INTERVAL_HOURS);
  if (!inputsValid) {
    return null;
  }

  const slots = buildIntervalSlots(firstTime, intervalHours * MINUTES_PER_HOUR, dosesPerDay);
  if (slots.length === dosesPerDay) {
    return null;
  }
  return `Only ${slots.length} of ${dosesPerDay} doses fit before midnight.`;
}

/**
 * Label under the schedule fields: "First reminder: today at 8:00 PM" or
 * "First reminder: tomorrow at 8:00 AM". Times use the app-wide 12-hour format.
 * The wireframe (5.4) defines the tomorrow wording; the today wording mirrors it.
 * A time is "already passed" when its instant today is before `now`. A time
 * equal to now still counts as today. Each time is turned into an instant
 * with zonedTimeToInstant, so a time skipped by spring-forward uses the
 * shifted instant, the same way the alarms are planned.
 * @param {{ times: string[], now: number|Date, timeZone: string }} input
 *   `times`: fixed times, or the one first-dose time of an interval schedule
 * @returns {string|null} null when there is no valid time
 */
export function getFirstReminderLabel({ times, now, timeZone }) {
  if (!Array.isArray(times) || times.length === 0 || findTimeError(times) !== null) {
    return null;
  }
  const nowMs = now instanceof Date ? now.getTime() : now;
  const today = toZonedDateKey(nowMs, timeZone);
  const sorted = [...new Set(times)].sort();

  const nextToday = sorted.find((time) => zonedTimeToInstant(today, time, timeZone) >= nowMs);
  if (nextToday) {
    return `First reminder: today at ${formatClockTime(nextToday)}`;
  }
  return `First reminder: tomorrow at ${formatClockTime(sorted[0])}`;
}

/**
 * A fresh Add Medication form. Number fields are text because that is what a
 * TextInput holds. Interval values start empty on purpose: the app never
 * suggests a dose count or an interval.
 */
export function createEmptyFormState() {
  return {
    name: "",
    scheduleType: "fixed",
    times: [],
    dosesPerDay: "",
    intervalHours: "",
    form: "tablet",
    dosage: "",
    instructions: "",
    prescriber: "",
  };
}

/**
 * Add a time to a list of `HH:MM` times. The result is sorted, has no
 * duplicates, and is a new array.
 */
export function addTime(times, time) {
  return [...new Set([...times, time])].sort();
}

/** Remove one time from a list of `HH:MM` times. Returns a new array. */
export function removeTime(times, time) {
  return times.filter((existing) => existing !== time);
}

// "" -> undefined (missing). Other text -> Number(text), so "abc" is NaN and
// "2.5" is 2.5; validateMedicationForm rejects both instead of guessing.
function parseNumberText(text) {
  const trimmed = String(text ?? "").trim();
  return trimmed === "" ? undefined : Number(trimmed);
}

/**
 * Turn the screen state (number fields as text) into the values that
 * validateMedicationForm expects.
 */
export function toFormValues(state) {
  return {
    name: state.name,
    scheduleType: state.scheduleType,
    times: state.times,
    dosesPerDay: parseNumberText(state.dosesPerDay),
    intervalHours: parseNumberText(state.intervalHours),
  };
}

function textOrNull(text) {
  const trimmed = String(text ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Turn a VALID form state into the arguments of
 * medicationService.createMedication(medication, times). Call it only after
 * validateMedicationForm passed. A fixed medication carries no
 * doses_per_day or interval_minutes; an interval medication stores its
 * interval in minutes (hours x 60) and one first-dose time.
 * @returns {{ medication: object, times: string[] }}
 */
export function toCreateMedicationInput(state) {
  const medication = {
    name: state.name.trim(),
    form: state.form,
    dosage: textOrNull(state.dosage),
    instructions: textOrNull(state.instructions),
    prescriber: textOrNull(state.prescriber),
    schedule_type: state.scheduleType,
  };
  if (state.scheduleType === "interval") {
    const values = toFormValues(state);
    medication.doses_per_day = values.dosesPerDay;
    medication.interval_minutes = values.intervalHours * 60;
  }
  return { medication, times: [...new Set(state.times)].sort() };
}

/**
 * Change the schedule mode of the form state. An interval medication has
 * exactly one first-dose time, so going to "interval" keeps only the
 * earliest time. Going to "fixed" keeps what is there. Returns a new state.
 */
export function switchScheduleType(state, scheduleType) {
  if (scheduleType === state.scheduleType) {
    return state;
  }
  const times = scheduleType === "interval" ? [...state.times].sort().slice(0, 1) : state.times;
  return { ...state, scheduleType, times };
}

/**
 * Turn a stored medication (a row with its `schedules` array, as returned by
 * medicationService.getMedication) into the form state for the Edit screen.
 * It is the inverse of toCreateMedicationInput: interval_minutes becomes hours
 * (minutes / 60), missing optional fields become empty text, and times are sorted.
 */
export function toFormState(medication) {
  const isInterval = medication.schedule_type === "interval";
  return {
    name: medication.name,
    scheduleType: medication.schedule_type,
    times: (medication.schedules ?? []).map((row) => row.time_of_day).sort(),
    dosesPerDay:
      isInterval && medication.doses_per_day != null ? String(medication.doses_per_day) : "",
    intervalHours:
      isInterval && medication.interval_minutes != null
        ? String(medication.interval_minutes / MINUTES_PER_HOUR)
        : "",
    form: medication.form ?? "tablet",
    dosage: medication.dosage ?? "",
    instructions: medication.instructions ?? "",
    prescriber: medication.prescriber ?? "",
  };
}
