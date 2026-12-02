import {
  parseTimeKey,
  formatTimeKey,
  buildIntervalSlots,
  toDateKey,
  toTimeKey,
} from "../time";

describe("parseTimeKey", () => {
  test("parses midnight, morning, and 23:59 into minutes since midnight", () => {
    expect(parseTimeKey("00:00")).toBe(0);
    expect(parseTimeKey("08:00")).toBe(480);
    expect(parseTimeKey("23:59")).toBe(1439);
  });

  test("rejects 24:00, unpadded 8:00, and other invalid time strings", () => {
    // Require zero-padded HH:MM in 00:00-23:59, matching schema time snapshots.
    const invalid = ["24:00", "8:00", "08:0", "08:60", "", "ab:cd", "08:00:00", " 08:00"];
    for (const bad of invalid) {
      expect(() => parseTimeKey(bad)).toThrow(/Invalid time key/);
    }
  });
});

describe("formatTimeKey", () => {
  test("zero-pads hours and minutes", () => {
    expect(formatTimeKey(0)).toBe("00:00");
    expect(formatTimeKey(63)).toBe("01:03");
    expect(formatTimeKey(1439)).toBe("23:59");
  });

  test("rejects minutes outside 0-1439", () => {
    expect(() => formatTimeKey(-1)).toThrow(
      /minutes must be an integer between 0 and 1439/
    );
    expect(() => formatTimeKey(1440)).toThrow(
      /minutes must be an integer between 0 and 1439/
    );
  });
});

describe("buildIntervalSlots", () => {
  test("22:00 / 60 / 3 keeps 22:00 and 23:00 and drops the 00:00 slot", () => {
    expect(buildIntervalSlots("22:00", 60, 3)).toEqual([
      { doseIndex: 1, time: "22:00" },
      { doseIndex: 2, time: "23:00" },
    ]);
  });

  test("keeps a slot that lands exactly at 23:59", () => {
    expect(buildIntervalSlots("21:59", 120, 2)).toEqual([
      { doseIndex: 1, time: "21:59" },
      { doseIndex: 2, time: "23:59" },
    ]);
  });

  test("23:59 as the anchor keeps only that slot", () => {
    expect(buildIntervalSlots("23:59", 60, 2)).toEqual([
      { doseIndex: 1, time: "23:59" },
    ]);
  });

  test("08:00 / 720 / 2 returns 08:00 and 20:00", () => {
    expect(buildIntervalSlots("08:00", 720, 2)).toEqual([
      { doseIndex: 1, time: "08:00" },
      { doseIndex: 2, time: "20:00" },
    ]);
  });

  test("08:00 / 240 / 4 returns four planned slots", () => {
    expect(buildIntervalSlots("08:00", 240, 4)).toEqual([
      { doseIndex: 1, time: "08:00" },
      { doseIndex: 2, time: "12:00" },
      { doseIndex: 3, time: "16:00" },
      { doseIndex: 4, time: "20:00" },
    ]);
  });

  test("intervalMinutes 59 and 721 are rejected", () => {
    expect(() => buildIntervalSlots("08:00", 59, 2)).toThrow(
      /intervalMinutes must be an integer between 60 and 720/
    );
    expect(() => buildIntervalSlots("08:00", 721, 2)).toThrow(
      /intervalMinutes must be an integer between 60 and 720/
    );
  });

  test("dosesPerDay 1 and 13 are rejected", () => {
    expect(() => buildIntervalSlots("08:00", 60, 1)).toThrow(
      /dosesPerDay must be an integer between 2 and 12/
    );
    expect(() => buildIntervalSlots("08:00", 60, 13)).toThrow(
      /dosesPerDay must be an integer between 2 and 12/
    );
  });

  test("rejects an invalid anchor time", () => {
    expect(() => buildIntervalSlots("24:00", 60, 2)).toThrow(/Invalid time key/);
  });
});

describe("toDateKey and toTimeKey", () => {
  test("formats new Date(2026, 0, 5, 7, 3) as 2026-01-05 and 07:03 in local time", () => {
    const date = new Date(2026, 0, 5, 7, 3);
    expect(toDateKey(date)).toBe("2026-01-05");
    expect(toTimeKey(date)).toBe("07:03");
  });

  test("zero-pads midnight", () => {
    const date = new Date(2026, 0, 5, 0, 0);
    expect(toDateKey(date)).toBe("2026-01-05");
    expect(toTimeKey(date)).toBe("00:00");
  });

  test("rejects an invalid Date", () => {
    expect(() => toDateKey(new Date(NaN))).toThrow(/Invalid date/);
    expect(() => toTimeKey("2026-01-05")).toThrow(/Invalid date/);
  });
});
