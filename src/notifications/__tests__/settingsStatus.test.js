import {
  ACTION_OPEN_SETTINGS,
  ACTION_REQUEST_EXACT_ALARM,
  ACTION_REQUEST_NOTIFICATIONS,
} from "../permissionBanner";
import { getPermissionRows, getReminderGuide } from "../settingsStatus";

const byId = (items, id) => items.find((item) => item.id === id);
const status = (notifications, exactAlarm) => ({ notifications, exactAlarm });

describe("getPermissionRows", () => {
  test("TC-303: before the status is read, both rows say Checking and offer no action", () => {
    const rows = getPermissionRows(null);

    for (const id of ["notifications", "exact-alarm"]) {
      expect(byId(rows, id).value).toBe("Checking...");
      expect(byId(rows, id).action).toBeUndefined();
    }
  });

  test("TC-304: the notifications row shows On, Not asked yet, or Off with the matching action", () => {
    const on = byId(getPermissionRows(status("granted", "granted")), "notifications");
    const asked = byId(getPermissionRows(status("undetermined", "granted")), "notifications");
    const off = byId(getPermissionRows(status("denied", "granted")), "notifications");

    expect(on).toMatchObject({ title: "Notifications", value: "On", ok: true });
    expect(on.action).toBeUndefined();
    expect(asked).toMatchObject({
      value: "Not asked yet",
      ok: false,
      actionLabel: "Turn on notifications",
      action: ACTION_REQUEST_NOTIFICATIONS,
    });
    expect(off).toMatchObject({
      value: "Off",
      ok: false,
      actionLabel: "Open settings",
      action: ACTION_OPEN_SETTINGS,
    });
  });

  test("TC-305: the exact alarm row shows Allowed, Not allowed with an action, or Not needed", () => {
    const allowed = byId(getPermissionRows(status("granted", "granted")), "exact-alarm");
    const denied = byId(getPermissionRows(status("granted", "denied")), "exact-alarm");
    const notNeeded = byId(getPermissionRows(status("granted", "not-required")), "exact-alarm");

    expect(allowed).toMatchObject({ title: "Exact alarms", value: "Allowed", ok: true });
    expect(denied).toMatchObject({
      value: "Not allowed",
      ok: false,
      actionLabel: "Allow exact alarms",
      action: ACTION_REQUEST_EXACT_ALARM,
    });
    expect(notNeeded).toMatchObject({ value: "Not needed on this phone", ok: true });
    expect(notNeeded.action).toBeUndefined();
  });
});

describe("getReminderGuide", () => {
  test("TC-306: the notification and exact alarm steps follow the status; the other steps are always check", () => {
    const bad = getReminderGuide(status("denied", "denied"));
    const good = getReminderGuide(status("granted", "granted"));
    const notRequired = getReminderGuide(status("granted", "not-required"));
    const unknown = getReminderGuide(null);

    expect(byId(bad, "notifications").state).toBe("fix");
    expect(byId(bad, "exact-alarm").state).toBe("fix");
    expect(byId(good, "notifications").state).toBe("ok");
    expect(byId(good, "exact-alarm").state).toBe("ok");
    expect(byId(notRequired, "exact-alarm").state).toBe("ok");
    expect(byId(unknown, "notifications").state).toBe("check");
    for (const id of ["battery", "do-not-disturb", "clock"]) {
      expect(byId(bad, id).state).toBe("check");
      expect(byId(good, id).state).toBe("check");
    }
  });

  test("TC-307: the guide has the five steps in a fixed order, each with text", () => {
    const guide = getReminderGuide(status("granted", "granted"));

    expect(guide.map((step) => step.id)).toEqual([
      "notifications",
      "exact-alarm",
      "battery",
      "do-not-disturb",
      "clock",
    ]);
    for (const step of guide) {
      expect(step.text.length).toBeGreaterThan(10);
    }
  });
});
