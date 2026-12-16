import fs from "fs";
import path from "path";
import { DISCLAIMER, NOTICE_CARDS } from "../safetyNotice";
import { PRIVACY_POLICY, toPrivacyMarkdown } from "../privacyPolicy";

const readDoc = (name) =>
  fs.readFileSync(path.join(__dirname, "..", "..", "..", "docs", name), "utf8").replace(/\r\n/g, "\n");

describe("safety notice text", () => {
  test("TC-314: the disclaimer is exactly the PRD disclaimer, and both onboarding cards are present", () => {
    expect(readDoc("01-prd.md")).toContain(DISCLAIMER);
    expect(NOTICE_CARDS.map((card) => card.title)).toEqual([
      "Not a medical device",
      "Stored only on this device",
    ]);
  });
});

describe("privacy policy text", () => {
  test("TC-315: the policy shown in the app is the same text as docs/privacy-policy.md", () => {
    expect(toPrivacyMarkdown(PRIVACY_POLICY)).toBe(readDoc("privacy-policy.md"));
  });

  test("TC-316: the policy covers the real app behavior and uses no em dash", () => {
    const headings = PRIVACY_POLICY.sections.map((section) => section.heading);
    const text = toPrivacyMarkdown(PRIVACY_POLICY);

    expect(headings).toEqual(
      expect.arrayContaining([
        "Where your data is stored",
        "Backups and new phones",
        "Notifications and alarms",
        "Deleting your data",
        "Contact",
      ])
    );
    expect(text).toContain("android:allowBackup");
    expect(text).toContain("POST_NOTIFICATIONS");
    expect(text).not.toContain("\u2014");
  });

  test("TC-493: the finalized policy names dose notes and the settings saved on this device", () => {
    const text = toPrivacyMarkdown(PRIVACY_POLICY);

    expect(text).toContain("any note you add");
    expect(text).toContain("when you accepted the first-launch notice");
    expect(text).toContain("Reduce Motion");
    expect(text).toContain("Last updated: 2026-12-16");
  });
});
