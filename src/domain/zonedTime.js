import { parseTimeKey } from "./time";

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const SECOND_MS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const formatters = new Map();

function getFormatter(timeZone) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * Wall-clock parts of an instant in an IANA time zone.
 * @param {number} instantMs epoch milliseconds
 * @param {string} timeZone IANA name such as `America/Toronto`
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, second: number }}
 */
export function getZonedParts(instantMs, timeZone) {
  const parts = {};
  for (const { type, value } of getFormatter(timeZone).formatToParts(new Date(instantMs))) {
    if (type !== "literal") parts[type] = Number(value);
  }
  return parts;
}

function offsetMs(instantMs, timeZone) {
  const whole = Math.floor(instantMs / SECOND_MS) * SECOND_MS;
  const p = getZonedParts(whole, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - whole;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

/**
 * Local calendar date `YYYY-MM-DD` of an instant in a time zone.
 * @param {number} instantMs
 * @param {string} timeZone
 * @returns {string}
 */
export function toZonedDateKey(instantMs, timeZone) {
  const p = getZonedParts(instantMs, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/**
 * Local time `HH:MM` of an instant in a time zone (seconds are dropped).
 * @param {number} instantMs
 * @param {string} timeZone
 * @returns {string}
 */
export function toZonedTimeKey(instantMs, timeZone) {
  const p = getZonedParts(instantMs, timeZone);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/**
 * Convert a local date and `HH:MM` in a time zone to an instant.
 * A time skipped by spring-forward shifts forward (02:30 becomes 03:30);
 * a time repeated by fall-back picks the first occurrence.
 * @param {string} dateKey `YYYY-MM-DD`
 * @param {string} timeKey `HH:MM`
 * @param {string} timeZone IANA name
 * @returns {number} epoch milliseconds
 */
export function zonedTimeToInstant(dateKey, timeKey, timeZone) {
  const match = DATE_KEY.exec(dateKey);
  if (!match) {
    throw new Error("Invalid date key: expected YYYY-MM-DD");
  }
  const minutes = parseTimeKey(timeKey);
  const wall = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Math.floor(minutes / 60),
    minutes % 60
  );
  const before = offsetMs(wall - DAY_MS, timeZone);
  const after = offsetMs(wall + DAY_MS, timeZone);
  const valid = [...new Set([before, after])]
    .map((offset) => wall - offset)
    .filter((candidate) => offsetMs(candidate, timeZone) === wall - candidate)
    .sort((a, b) => a - b);
  // No valid candidate means the time falls in a spring-forward gap.
  return valid.length > 0 ? valid[0] : wall - before;
}
