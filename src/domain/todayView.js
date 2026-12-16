import { buildSlotsForDate, slotKey } from "./reconcile";
import { toZonedDateKey, zonedTimeToInstant } from "./zonedTime";

const HOUR_MS = 60 * 60 * 1000;

function itemState(slot, log, nowMs) {
  if (log) {
    return log.status;
  }
  if (nowMs < slot.instant) {
    return "upcoming";
  }
  if (nowMs < slot.instant + HOUR_MS) {
    return "due-now";
  }
  return "overdue";
}

function groupByTime(items) {
  const groups = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.time === item.time) {
      last.items.push(item);
    } else {
      groups.push({ time: item.time, items: [item] });
    }
  }
  return groups;
}

function dayStatus(items) {
  if (items.length === 0) {
    return "empty";
  }
  if (items.every((item) => item.logId != null)) {
    return "all-done";
  }
  if (items.some((item) => item.state === "overdue")) {
    return "overdue";
  }
  if (items.some((item) => item.state === "due-now")) {
    return "due-now";
  }
  return "on-track";
}

/**
 * Build the Today screen model from active schedules and today's dose logs.
 * Pure: no database, no clock. Today is the local date of `now` in `timeZone`.
 *
 * Slots come from the active schedules (effective-from rule included) plus any
 * of today's logs whose slot is no longer scheduled, so a dose logged before a
 * pause or delete still shows. Items are grouped by scheduled time.
 *
 * Item state: the log status when logged; otherwise "upcoming" before the
 * scheduled time, "due-now" from that time to +60 min, then "overdue".
 * Day status: empty, all-done (every item logged), overdue, due-now, on-track.
 *
 * @param {{ schedules: object[], logs: object[], now: number|Date, timeZone: string }} input
 *   schedules are v_active_schedules rows. logs are dose_logs rows.
 * @returns {{ dateKey: string, status: string, groups: { time: string, items: object[] }[] }}
 */
export function buildTodayView({ schedules, logs, now, timeZone }) {
  const nowMs = now instanceof Date ? now.getTime() : now;
  const dateKey = toZonedDateKey(nowMs, timeZone);
  const todayLogs = logs.filter((log) => log.scheduled_date === dateKey);
  const logsByKey = new Map(todayLogs.map((log) => [slotKey(log), log]));

  const items = [];
  const seen = new Set();
  for (const schedule of schedules) {
    const slots = buildSlotsForDate({ schedule, dateKey, logs: todayLogs, timeZone });
    for (const slot of slots) {
      const key = slotKey(slot);
      seen.add(key);
      const log = logsByKey.get(key) ?? null;
      const previousKey =
        slot.doseIndex != null && slot.doseIndex > 1
          ? slotKey({ medicationId: slot.medicationId, dateKey, doseIndex: slot.doseIndex - 1 })
          : null;
      const waiting = !log && previousKey != null && !logsByKey.has(previousKey);
      items.push({
        medicationId: slot.medicationId,
        scheduleId: slot.scheduleId,
        name: log?.medication_name_snapshot ?? schedule.name,
        dosage: log ? log.dosage_snapshot : schedule.dosage ?? null,
        form: schedule.form,
        time: slot.time,
        doseIndex: slot.doseIndex,
        instant: slot.instant,
        state: waiting ? "pending" : itemState(slot, log, nowMs),
        logId: log?.id ?? null,
        takenAt: log?.taken_at ?? null,
        pendingAfter: waiting ? slot.doseIndex - 1 : null,
      });
    }
  }

  for (const log of todayLogs) {
    const key = slotKey(log);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    items.push({
      medicationId: log.medication_id,
      scheduleId: log.schedule_id ?? null,
      name: log.medication_name_snapshot,
      dosage: log.dosage_snapshot ?? null,
      form: null,
      time: log.scheduled_time,
      doseIndex: log.dose_index ?? null,
      instant: zonedTimeToInstant(dateKey, log.scheduled_time, timeZone),
      state: log.status,
      logId: log.id,
      takenAt: log.taken_at ?? null,
      pendingAfter: null,
    });
  }

  items.sort((a, b) => a.time.localeCompare(b.time) || String(a.name).localeCompare(String(b.name)));
  return { dateKey, status: dayStatus(items), groups: groupByTime(items) };
}