import {
  formatTodayDate,
  formatGroupTitle,
  getStatusPill,
  toTodayDoseCard,
  toTodayScreen,
} from "../todayScreenView";

const item = (over = {}) => ({
  medicationId: "m-1",
  scheduleId: "s-1",
  name: "Lisinopril",
  dosage: "10 mg",
  form: "tablet",
  time: "08:00",
  doseIndex: null,
  instant: 0,
  state: "due-now",
  logId: null,
  takenAt: null,
  pendingAfter: null,
  ...over,
});

describe("Today status pill and date", () => {
  test("TC-351: each day status has its wireframe pill label", () => {
    expect(getStatusPill("empty").label).toBe("Today");
    expect(getStatusPill("on-track").label).toBe("On Track");
    expect(getStatusPill("due-now").label).toBe("Due Now");
    expect(getStatusPill("overdue").label).toBe("Overdue");
    expect(getStatusPill("all-done").label).toBe("All Done");
  });

  test("TC-352: the date under the pill reads like 'Thu, Nov 26'", () => {
    expect(formatTodayDate("2026-11-26")).toBe("Thu, Nov 26");
    expect(formatTodayDate("2026-12-15")).toBe("Tue, Dec 15");
  });

  test("TC-353: a group title shows the 12-hour time and the part of the day", () => {
    expect(formatGroupTitle("08:00")).toBe("8:00 AM · Morning");
    expect(formatGroupTitle("13:30")).toBe("1:30 PM · Afternoon");
    expect(formatGroupTitle("20:00")).toBe("8:00 PM · Evening");
    expect(formatGroupTitle("22:15")).toBe("10:15 PM · Night");
  });
});

describe("Today dose cards", () => {
  test("TC-354: a due-now dose shows an enabled Take button", () => {
    const card = toTodayDoseCard(item({ state: "due-now" }));

    expect(card).toMatchObject({
      name: "Lisinopril",
      detail: "10 mg · Tablet",
      action: "take",
      statusText: null,
      showOverdueChip: false,
    });
  });

  test("TC-355: an overdue dose shows the Overdue chip and an enabled Take button", () => {
    const card = toTodayDoseCard(item({ state: "overdue" }));

    expect(card).toMatchObject({ action: "take", showOverdueChip: true, statusText: null });
  });

  test("TC-356: an upcoming dose shows 'Upcoming' with its time and no Take button", () => {
    const card = toTodayDoseCard(item({ state: "upcoming", time: "20:00" }));

    expect(card).toMatchObject({ action: "none", statusText: "Upcoming · 8:00 PM" });
  });

  test("TC-357: a later interval dose shows 'Pending - after dose N' with Take disabled", () => {
    const card = toTodayDoseCard(item({ state: "pending", doseIndex: 2, pendingAfter: 1, time: "12:00" }));

    expect(card).toMatchObject({
      action: "take-disabled",
      statusText: "Pending - after dose 1",
      doseLabel: "Dose 2",
    });
  });

  test("TC-358: a taken dose shows the check stamp, and a skipped dose shows 'Skipped'", () => {
    const taken = toTodayDoseCard(item({ state: "taken", logId: "log-1" }));
    const skipped = toTodayDoseCard(item({ state: "skipped", logId: "log-2" }));

    expect(taken).toMatchObject({ action: "taken", statusText: null });
    expect(skipped).toMatchObject({ action: "none", statusText: "Skipped" });
  });

  test("TC-359: a card without dosage shows only the form, and a log of a removed schedule falls back to the tablet icon", () => {
    const card = toTodayDoseCard(item({ dosage: null, form: null }));

    expect(card.detail).toBe("Tablet");
    expect(card.form).toBe("tablet");
    expect(toTodayDoseCard(item({ dosage: "5 ml", form: "syrup" })).detail).toBe("5 ml · Syrup");
  });
});

describe("Today screen model", () => {
  const view = (status, groups) => ({ dateKey: "2026-11-26", status, groups });

  test("TC-360: no medications shows the empty screen", () => {
    const screen = toTodayScreen({ view: view("empty", []), hasMedications: false });

    expect(screen).toMatchObject({
      mode: "empty",
      pill: expect.objectContaining({ label: "Today" }),
      dateLabel: "Thu, Nov 26",
    });
  });

  test("TC-361: groups become sections with a title and one card per dose", () => {
    const screen = toTodayScreen({
      view: view("on-track", [
        { time: "08:00", items: [item({ state: "upcoming" })] },
        { time: "20:00", items: [item({ medicationId: "m-2", name: "Vitamin D", time: "20:00", state: "upcoming" })] },
      ]),
      hasMedications: true,
    });

    expect(screen.mode).toBe("list");
    expect(screen.pill.label).toBe("On Track");
    expect(screen.groups.map((group) => group.title)).toEqual(["8:00 AM · Morning", "8:00 PM · Evening"]);
    expect(screen.groups[1].cards[0].name).toBe("Vitamin D");
    expect(screen.showAllDone).toBe(false);
  });

  test("TC-362: all done shows the celebration with 'All doses logged today'", () => {
    const screen = toTodayScreen({
      view: view("all-done", [{ time: "08:00", items: [item({ state: "taken", logId: "log-1" })] }]),
      hasMedications: true,
    });

    expect(screen.showAllDone).toBe(true);
    expect(screen.allDoneText).toBe("All doses logged today");
    expect(screen.pill.label).toBe("All Done");
  });

  test("TC-363: medications exist but no dose is on Today, so the list mode has no groups and is not the empty screen", () => {
    const screen = toTodayScreen({ view: view("empty", []), hasMedications: true });

    expect(screen.mode).toBe("no-doses");
    expect(screen.groups).toEqual([]);
  });
});
