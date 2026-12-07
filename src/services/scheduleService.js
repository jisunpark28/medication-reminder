import { ensureReminderChannel } from "../notifications/channel";
import { buildAlarmPlan } from "../domain/alarmPlan";
import { toZonedDateKey } from "../domain/zonedTime";

// Only identifiers with this prefix belong to us; other notifications are left alone.
const OWN_PREFIX = "dose-";

/**
 * True for an identifier made by the alarm plan (`dose-HH:MM` or `dose-{id}-{date}-{n}`).
 * @param {string} identifier
 * @returns {boolean}
 */
export function isOwnAlarmId(identifier) {
  return typeof identifier === "string" && identifier.startsWith(OWN_PREFIX);
}

// Compare what matters on screen and at fire time, in one string.
// Both sides are reduced to the same fields, so the read-back from Android
// (`value` for a date trigger, `delivery` always set) matches the plan.
function signature({ title, body, channelId, delivery, trigger, medicationIds }) {
  const when =
    trigger.type === "daily" ? [trigger.hour, trigger.minute] : [trigger.date];
  return JSON.stringify([
    title ?? null,
    body ?? null,
    channelId ?? null,
    delivery ?? "bestEffort",
    trigger.type,
    ...when,
    medicationIds ?? [],
  ]);
}

function planSignature(alarm) {
  return signature({ ...alarm, medicationIds: alarm.data.medicationIds });
}

function scheduledSignature(request) {
  const trigger = request.trigger ?? {};
  return signature({
    title: request.content?.title,
    body: request.content?.body,
    channelId: trigger.channelId,
    delivery: trigger.delivery,
    trigger: {
      type: trigger.type,
      hour: trigger.hour,
      minute: trigger.minute,
      date: trigger.value ?? trigger.date,
    },
    medicationIds: request.content?.data?.medicationIds,
  });
}

// Map one planned alarm to the expo-notifications request. `delivery` sits
// on the trigger; the daily and date types are the 'daily' and 'date' values
// of SchedulableTriggerInputTypes.
function toExpoRequest(alarm) {
  const base = { channelId: alarm.channelId, delivery: alarm.delivery };
  const trigger =
    alarm.trigger.type === "daily"
      ? { type: "daily", hour: alarm.trigger.hour, minute: alarm.trigger.minute, ...base }
      : { type: "date", date: alarm.trigger.date, ...base };
  return {
    identifier: alarm.identifier,
    content: { title: alarm.title, body: alarm.body, data: alarm.data },
    trigger,
  };
}

/**
 * Keeps the phone's scheduled notifications equal to buildAlarmPlan().
 * Runs after the database commit, never inside a transaction.
 * @param {{ notifications: { getAllScheduledNotificationsAsync: Function,
 *     scheduleNotificationAsync: Function, cancelScheduledNotificationAsync: Function,
 *     setNotificationChannelAsync: Function },
 *   platform: { OS: string },
 *   schedules: ReturnType<import("../repositories/scheduleRepository").createScheduleRepository>,
 *   doseLogs: ReturnType<import("../repositories/doseLogRepository").createDoseLogRepository>,
 *   settings: ReturnType<import("../repositories/settingsRepository").createSettingsRepository>,
 *   clock?: () => string, timeZone?: string }} deps
 *   `notifications` is the expo-notifications module (or a fake); `clock` returns an ISO string.
 */
export function createScheduleService({
  notifications,
  platform,
  schedules,
  doseLogs,
  settings,
  clock = () => new Date().toISOString(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}) {
  async function runResync() {
    const result = { scheduled: [], cancelled: [], unchanged: [] };
    if (platform.OS !== "android") {
      return { ...result, skipped: true };
    }

    const nowMs = Date.parse(clock());
    const dateKey = toZonedDateKey(nowMs, timeZone);
    const [entries, logs, settingsRow] = await Promise.all([
      schedules.listActiveView(),
      doseLogs.listByDate(dateKey),
      settings.get(),
    ]);
    const plan = buildAlarmPlan({
      schedules: entries,
      logs,
      now: nowMs,
      timeZone,
      showMedNames: settingsRow?.show_med_name_on_lock_screen === 1,
    });

    const scheduled = (await notifications.getAllScheduledNotificationsAsync()).filter(
      (request) => isOwnAlarmId(request.identifier)
    );
    const scheduledById = new Map(scheduled.map((request) => [request.identifier, request]));
    const plannedIds = new Set(plan.map((alarm) => alarm.identifier));

    const toCancel = [];
    const toAdd = [];
    for (const request of scheduled) {
      if (!plannedIds.has(request.identifier)) {
        toCancel.push(request.identifier);
      }
    }
    for (const alarm of plan) {
      const current = scheduledById.get(alarm.identifier);
      if (!current) {
        toAdd.push(alarm);
      } else if (scheduledSignature(current) !== planSignature(alarm)) {
        toCancel.push(alarm.identifier);
        toAdd.push(alarm);
      } else {
        result.unchanged.push(alarm.identifier);
      }
    }

    for (const identifier of toCancel) {
      await notifications.cancelScheduledNotificationAsync(identifier);
      result.cancelled.push(identifier);
    }
    if (toAdd.length > 0) {
      // Android drops a notification whose channel does not exist yet.
      await ensureReminderChannel({ notifications, platform });
    }
    for (const alarm of toAdd) {
      await notifications.scheduleNotificationAsync(toExpoRequest(alarm));
      result.scheduled.push(alarm.identifier);
    }
    return result;
  }

  // Calls run one after another, so two quick mutations cannot schedule the same alarm twice.
  let queue = Promise.resolve();

  return {
    /**
     * Make the scheduled `dose-` notifications match the alarm plan.
     * Cancels our alarms that are not planned or differ, then schedules the
     * missing or changed ones. Other notifications are not touched. Running it
     * again with the same data makes no cancel or schedule call.
     * Rejects when the notifications API or the database fails; the caller
     * decides what to do (mutations log it and carry on).
     * @returns {Promise<{ scheduled: string[], cancelled: string[],
     *   unchanged: string[], skipped?: boolean }>} the identifiers touched
     */
    resyncAll() {
      const run = queue.then(runResync);
      queue = run.catch(() => {});
      return run;
    },
  };
}
