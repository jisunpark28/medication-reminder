import { openTestDatabase } from "../../test-utils/testDb";
import { createFakeNotifications } from "../../test-utils/fakeNotifications";
import { createSettingsRepository } from "../../repositories/settingsRepository";
import { createPermissions } from "../permissions";
import { ACTION_REQUEST_EXACT_ALARM } from "../permissionBanner";
import {
  createFirstSavePermission,
  getExactAlarmExplainer,
  shouldAskPermissionOnSave,
} from "../firstSavePermission";

const NOW = "2026-12-09T21:00:00.000Z";
const ANDROID = { OS: "android", Version: 34 };

describe("shouldAskPermissionOnSave", () => {
  const undetermined = { notifications: "undetermined", exactAlarm: "denied" };

  test("TC-292: asks on the first save when the permission was never asked and is undetermined", () => {
    expect(shouldAskPermissionOnSave({ askedAt: null, status: undetermined })).toBe(true);
  });

  test("TC-293: never asks again once the first-save step has been recorded", () => {
    expect(shouldAskPermissionOnSave({ askedAt: NOW, status: undetermined })).toBe(false);
  });

  test("TC-294: does not ask when the answer is already granted or denied", () => {
    const granted = { notifications: "granted", exactAlarm: "granted" };
    const denied = { notifications: "denied", exactAlarm: "granted" };

    expect(shouldAskPermissionOnSave({ askedAt: null, status: granted })).toBe(false);
    expect(shouldAskPermissionOnSave({ askedAt: null, status: denied })).toBe(false);
  });
});

describe("getExactAlarmExplainer", () => {
  test("TC-295: explains exact alarms when notifications are on but exact alarms are not allowed", () => {
    const explainer = getExactAlarmExplainer({ notifications: "granted", exactAlarm: "denied" });

    expect(explainer).toMatchObject({
      kind: "exact-alarm-explainer",
      actionLabel: "Allow exact alarms",
      action: ACTION_REQUEST_EXACT_ALARM,
    });
    expect(explainer.message).toMatch(/exact/i);
  });

  test("TC-296: shows no explainer when exact alarms are fine, not required, or notifications are off", () => {
    expect(getExactAlarmExplainer({ notifications: "granted", exactAlarm: "granted" })).toBeNull();
    expect(getExactAlarmExplainer({ notifications: "granted", exactAlarm: "not-required" })).toBeNull();
    expect(getExactAlarmExplainer({ notifications: "denied", exactAlarm: "denied" })).toBeNull();
    expect(getExactAlarmExplainer(null)).toBeNull();
  });
});

describe("createFirstSavePermission.run", () => {
  let raw;
  let settings;
  let notifications;
  let step;

  // `answer` is what the user picks in the system dialog.
  function build({ permission, exactAlarm = "granted", answer = "granted" }) {
    const opened = openTestDatabase();
    raw = opened.raw;
    settings = createSettingsRepository(opened.db);
    notifications = createFakeNotifications([], { permission, exactAlarm });
    notifications.requestPermissionsAsync.mockImplementation(async () => {
      notifications.state.permission = answer;
      return { status: answer, granted: answer === "granted" };
    });
    const permissions = createPermissions({ notifications, platform: ANDROID });
    step = createFirstSavePermission({ settings, permissions, clock: () => NOW });
  }

  afterEach(() => {
    raw.close();
  });

  test("TC-297: the first save asks once, stores the time, and reports the new status", async () => {
    build({ permission: "undetermined" });

    const result = await step.run();

    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect((await settings.get()).notification_permission_asked_at).toBe(NOW);
    expect(result.status.notifications).toBe("granted");
    expect(result.explainer).toBeNull();
  });

  test("TC-298: a later save does nothing, even if the permission is still undetermined", async () => {
    build({ permission: "undetermined", answer: "undetermined" });
    await step.run();

    const second = await step.run();

    expect(second).toBeNull();
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  test("TC-299: a first save when notifications are already denied records the step without prompting", async () => {
    build({ permission: "denied" });

    const result = await step.run();

    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect((await settings.get()).notification_permission_asked_at).toBe(NOW);
    expect(result.status.notifications).toBe("denied");
    expect(result.explainer).toBeNull();
  });

  test("TC-300: when the user allows notifications but exact alarms are off, the result carries the explainer", async () => {
    build({ permission: "undetermined", exactAlarm: "denied", answer: "granted" });

    const result = await step.run();

    expect(result.explainer).toMatchObject({ action: ACTION_REQUEST_EXACT_ALARM });
  });

  test("TC-301: when the user denies the prompt, the answer is recorded and the user is not asked again", async () => {
    build({ permission: "undetermined", answer: "denied" });

    const first = await step.run();
    const second = await step.run();

    expect(first.status.notifications).toBe("denied");
    expect(first.explainer).toBeNull();
    expect(second).toBeNull();
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });
});
