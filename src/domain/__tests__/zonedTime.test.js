import { toZonedDateKey, toZonedTimeKey, zonedTimeToInstant } from "../zonedTime";

const TZ = "America/Toronto";

describe("zonedTime", () => {
  test("TC-113: a winter time uses the standard offset (UTC-5)", () => {
    expect(zonedTimeToInstant("2026-12-01", "08:00", TZ)).toBe(Date.UTC(2026, 11, 1, 13, 0));
  });

  test("TC-114: a summer time uses the daylight offset (UTC-4)", () => {
    expect(zonedTimeToInstant("2026-07-01", "08:00", TZ)).toBe(Date.UTC(2026, 6, 1, 12, 0));
  });

  test("TC-115: a time skipped by spring-forward shifts forward", () => {
    expect(zonedTimeToInstant("2027-03-14", "01:30", TZ)).toBe(Date.UTC(2027, 2, 14, 6, 30));
    expect(zonedTimeToInstant("2027-03-14", "02:30", TZ)).toBe(Date.UTC(2027, 2, 14, 7, 30));
    expect(zonedTimeToInstant("2027-03-14", "03:30", TZ)).toBe(Date.UTC(2027, 2, 14, 7, 30));
  });

  test("TC-116: a time repeated by fall-back picks the first occurrence", () => {
    expect(zonedTimeToInstant("2026-11-01", "01:30", TZ)).toBe(Date.UTC(2026, 10, 1, 5, 30));
    expect(zonedTimeToInstant("2026-11-01", "02:30", TZ)).toBe(Date.UTC(2026, 10, 1, 7, 30));
  });

  test("TC-117: instants convert back to local date and time keys; bad date keys throw", () => {
    const instant = Date.UTC(2026, 11, 2, 3, 30);

    expect(toZonedDateKey(instant, TZ)).toBe("2026-12-01");
    expect(toZonedTimeKey(instant, TZ)).toBe("22:30");
    expect(() => zonedTimeToInstant("2026-1-1", "08:00", TZ)).toThrow("Invalid date key");
    expect(() => zonedTimeToInstant("2026-12-01", "8:00", TZ)).toThrow("Invalid time key");
  });
});
