import fs from "fs";
import path from "path";

const root = path.join(__dirname, "..", "..", "..");

describe("expo-notifications sound config", () => {
  test("TC-496: app.json lists the expo-notifications plugin without a sounds list, so the spoken reminder_alarm.mp3 is not bundled", () => {
    const app = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
    const plugin = app.expo.plugins.find(
      (entry) => entry === "expo-notifications" || (Array.isArray(entry) && entry[0] === "expo-notifications")
    );

    expect(plugin).toBe("expo-notifications");
  });

  test("TC-499: the expo-notifications plugin in app.json does not list reminder_alarm.mp3", () => {
    const app = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
    const plugin = app.expo.plugins.find(
      (entry) => entry === "expo-notifications" || (Array.isArray(entry) && entry[0] === "expo-notifications")
    );

    expect(plugin).toBeDefined();
    expect(JSON.stringify(plugin)).not.toContain("reminder_alarm.mp3");
    expect(plugin).toBe("expo-notifications");
  });
});
