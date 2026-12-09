const TIME_KEY = /^([01]\d|2[0-3]):([0-5]\d)$/;
const LAST_MINUTE = 23 * 60 + 59; // 23:59
const MIN_INTERVAL_MINUTES = 60;
const MAX_INTERVAL_MINUTES = 720;
const MIN_DOSES_PER_DAY = 2;
const MAX_DOSES_PER_DAY = 12;

/**
 * Parse a 24-hour `HH:MM` time into minutes since midnight.
 * @param {string} timeKey
 * @returns {number}
 */
export function parseTimeKey(timeKey) {
  if (typeof timeKey !== "string") {
    throw new Error("Invalid time key: expected HH:MM");
  }
  const match = TIME_KEY.exec(timeKey);
  if (!match) {
    throw new Error("Invalid time key: expected HH:MM");
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Format minutes since midnight as zero-padded `HH:MM`.
 * @param {number} minutes
 * @returns {string}
 */
export function formatTimeKey(minutes) {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > LAST_MINUTE) {
    throw new Error("minutes must be an integer between 0 and 1439");
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/**
 * Build planned interval slots from the dose 1 anchor time.
 * A slot exactly at 23:59 is kept; any later slot is dropped.
 * Planned times use anchor + (k - 1) * interval, not live taken_at chaining.
 * @param {string} anchorTime
 * @param {number} intervalMinutes
 * @param {number} dosesPerDay
 * @returns {{ doseIndex: number, time: string }[]}
 */
export function buildIntervalSlots(anchorTime, intervalMinutes, dosesPerDay) {
  if (
    !Number.isInteger(intervalMinutes) ||
    intervalMinutes < MIN_INTERVAL_MINUTES ||
    intervalMinutes > MAX_INTERVAL_MINUTES
  ) {
    throw new Error("intervalMinutes must be an integer between 60 and 720");
  }
  if (
    !Number.isInteger(dosesPerDay) ||
    dosesPerDay < MIN_DOSES_PER_DAY ||
    dosesPerDay > MAX_DOSES_PER_DAY
  ) {
    throw new Error("dosesPerDay must be an integer between 2 and 12");
  }

  const anchorMinutes = parseTimeKey(anchorTime);
  const slots = [];
  for (let doseIndex = 1; doseIndex <= dosesPerDay; doseIndex += 1) {
    const minutes = anchorMinutes + (doseIndex - 1) * intervalMinutes;
    if (minutes > LAST_MINUTE) {
      break;
    }
    slots.push({ doseIndex, time: formatTimeKey(minutes) });
  }
  return slots;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function assertValidDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new Error("Invalid date");
  }
}

/**
 * Format a Date as a local calendar date `YYYY-MM-DD`.
 * Uses the Date's local time, not UTC, and does not read dose_logs.tz.
 * @param {Date} date
 * @returns {string}
 */
export function toDateKey(date) {
  assertValidDate(date);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Format a Date as local 24-hour time `HH:MM`.
 * Uses the Date's local time, not UTC, and does not read dose_logs.tz.
 * @param {Date} date
 * @returns {string}
 */
export function toTimeKey(date) {
  assertValidDate(date);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * Turn a 24-hour `HH:MM` time into a 12-hour clock time, the one format the
 * whole app shows: "08:00" -> "8:00 AM", "20:00" -> "8:00 PM",
 * "00:00" -> "12:00 AM", "12:00" -> "12:00 PM".
 * @param {string} timeKey
 * @returns {string}
 */
export function formatClockTime(timeKey) {
  const minutes = parseTimeKey(timeKey);
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour24 < 12 ? "AM" : "PM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}