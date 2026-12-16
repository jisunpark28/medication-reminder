import {
  countOverdueDoses,
  formatOverdueBannerText,
  chooseTodayBanner,
  findFirstOverdueDose,
} from "../todayBanner";

const NOTIFICATIONS_OFF = {
  kind: "notifications-off",
  message: "Notifications are off, so reminders will not appear.",
  actionLabel: "Open settings",
  action: "open-settings",
};
const EXACT_ALARM_OFF = {
  kind: "exact-alarm-off",
  message: "Exact alarm not allowed. Reminders may arrive late.",
  actionLabel: "Allow exact alarms",
  action: "request-exact-alarm",
};
const NONE = { kind: "none" };

const card = (key, state) => ({ key, state });
const screen = (groups, mode = "list") => ({ mode, groups });

describe("Today overdue count and banner text", () => {
  test("TC-409: countOverdueDoses counts only today's overdue unlogged doses", () => {
    const today = screen([
      { time: "08:00", cards: [card("a", "taken"), card("b", "overdue")] },
      { time: "12:00", cards: [card("c", "overdue"), card("d", "pending")] },
      { time: "20:00", cards: [card("e", "upcoming"), card("f", "due-now"), card("g", "skipped")] },
    ]);
    expect(countOverdueDoses(today)).toBe(2);
    expect(countOverdueDoses(screen([{ time: "08:00", cards: [card("a", "taken")] }]))).toBe(0);
    expect(countOverdueDoses(screen([], "empty"))).toBe(0);
    expect(countOverdueDoses(null)).toBe(0);
  });

  test("TC-410: the overdue banner text is singular for one dose and plural for more", () => {
    expect(formatOverdueBannerText(1)).toBe("1 dose overdue · Tap to log");
    expect(formatOverdueBannerText(3)).toBe("3 doses overdue · Tap to log");
  });
});

describe("chooseTodayBanner", () => {
  test("TC-411: notifications off wins over the exact alarm and overdue banners", () => {
    expect(chooseTodayBanner({ permissionBanner: NOTIFICATIONS_OFF, overdueCount: 2 })).toEqual({
      kind: "permission",
      banner: NOTIFICATIONS_OFF,
    });
  });

  test("TC-412: exact alarm not allowed wins over the overdue banner", () => {
    expect(chooseTodayBanner({ permissionBanner: EXACT_ALARM_OFF, overdueCount: 1 })).toEqual({
      kind: "permission",
      banner: EXACT_ALARM_OFF,
    });
  });

  test("TC-413: the overdue banner shows only when no permission banner applies", () => {
    expect(chooseTodayBanner({ permissionBanner: NONE, overdueCount: 1 })).toEqual({
      kind: "overdue",
      count: 1,
      text: "1 dose overdue · Tap to log",
    });
    expect(chooseTodayBanner({ permissionBanner: null, overdueCount: 2 })).toEqual({
      kind: "overdue",
      count: 2,
      text: "2 doses overdue · Tap to log",
    });
  });

  test("TC-414: no banner when permissions are fine and nothing is overdue", () => {
    expect(chooseTodayBanner({ permissionBanner: NONE, overdueCount: 0 })).toEqual({ kind: "none" });
    expect(chooseTodayBanner({ permissionBanner: undefined, overdueCount: 0 })).toEqual({ kind: "none" });
  });
});

describe("findFirstOverdueDose", () => {
  test("TC-415: finds the first overdue dose in list order, with its group", () => {
    const today = screen([
      { time: "08:00", cards: [card("a", "taken"), card("b", "due-now")] },
      { time: "12:00", cards: [card("c", "pending"), card("d", "overdue")] },
      { time: "14:00", cards: [card("e", "overdue")] },
    ]);
    expect(findFirstOverdueDose(today)).toEqual({ groupTime: "12:00", key: "d" });
    expect(findFirstOverdueDose(screen([{ time: "08:00", cards: [card("a", "taken")] }]))).toBeNull();
    expect(findFirstOverdueDose(null)).toBeNull();
  });
});
