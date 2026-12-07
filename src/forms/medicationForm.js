// Pure form logic for the add/edit Medication form. No React and no expo imports,
// so every rule can be checked in Jest without a screen.
// Rules come from docs/02-ux-ui-wireframes.md section 5.4 and the existing
// medicationService validation (same messages where the rule is the same).

import { buildIntervalSlots, parseTimeKey } from "../domain/time";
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
 * Label under the schedule fields: "First reminder: today at HH:MM" or
 * "First reminder: tomorrow at HH:MM". The wireframe (5.4) defines the
 * tomorrow wording; the today wording mirrors it.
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
    return `First reminder: today at ${nextToday}`;
  }
  return `First reminder: tomorrow at ${sorted[0]}`;
}
