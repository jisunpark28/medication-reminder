import { createFakeNotifications } from "../../test-utils/fakeNotifications";
import { openTestDatabase } from "../../test-utils/testDb";
import { createAppServices } from "../composeApp";

describe("app wiring: first-save permission", () => {
  test("TC-302: createAppServices exposes a first-save step that uses the app's own settings row", async () => {
    const { raw, db } = openTestDatabase();
    const notifications = createFakeNotifications([], { permission: "granted", exactAlarm: "denied" });
    const services = createAppServices({
      db,
      notifications,
      platform: { OS: "android", Version: 34 },
      newId: () => "id-1",
      timeZone: "America/Toronto",
      clock: () => "2026-12-09T21:00:00.000Z",
    });

    const result = await services.firstSavePermission.run();

    expect(result.explainer).not.toBeNull();
    const row = raw.prepare("SELECT notification_permission_asked_at AS at FROM app_settings").get();
    expect(row.at).toBe("2026-12-09T21:00:00.000Z");
    raw.close();
  });
});
