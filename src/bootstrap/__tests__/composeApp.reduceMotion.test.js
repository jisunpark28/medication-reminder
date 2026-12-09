import { createFakeNotifications } from "../../test-utils/fakeNotifications";
import { openTestDatabase } from "../../test-utils/testDb";
import { createAppServices } from "../composeApp";

describe("app wiring: reduce motion", () => {
  test("TC-313: createAppServices exposes a reduce-motion store that uses the app's own settings row", async () => {
    const { raw, db } = openTestDatabase();
    const services = createAppServices({
      db,
      notifications: createFakeNotifications(),
      platform: { OS: "android", Version: 34 },
      newId: () => "id-1",
      timeZone: "America/Toronto",
      clock: () => "2026-12-09T22:00:00.000Z",
    });

    await services.reduceMotion.setFromToggle({ os: false, desired: true });

    const row = raw.prepare("SELECT reduce_motion_override AS v FROM app_settings").get();
    expect(row.v).toBe(1);
    raw.close();
  });
});
