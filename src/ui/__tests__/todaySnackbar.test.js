import {
  SNACKBAR_DURATION_MS,
  buildTakeSnackbar,
  buildLogAllSnackbar,
  formatSnackbarText,
  canLogAllInGroup,
  selectLogAllSlots,
} from "../todaySnackbar";
import { toTodayScreen } from "../todayScreenView";

const TZ = "America/Toronto";
// 2026-12-15 08:05 in Toronto (EST, UTC-5).
const TAKEN_AT = "2026-12-15T13:05:00.000Z";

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

describe("Undo snackbar text", () => {
  test("TC-369: the snackbar stays visible for 7 seconds, inside the 6 to 8 second rule", () => {
    expect(SNACKBAR_DURATION_MS).toBe(7000);
  });

  test("TC-370: a single Take shows 'Taken at 8:05 AM' with Edit time and Undo", () => {
    const snackbar = buildTakeSnackbar({ logId: "log-1", takenAt: TAKEN_AT, timeZone: TZ });

    expect(snackbar).toEqual({
      kind: "single",
      message: "Taken at 8:05 AM",
      showEditTime: true,
      logIds: ["log-1"],
    });
    expect(formatSnackbarText(snackbar)).toBe("Taken at 8:05 AM · Edit time · Undo");
  });

  test("TC-371: 'Log all as taken' shows '2 doses taken at 8:05 AM' with Undo only", () => {
    const snackbar = buildLogAllSnackbar({ logIds: ["log-2", "log-3"], takenAt: TAKEN_AT, timeZone: TZ });

    expect(snackbar).toEqual({
      kind: "group",
      message: "2 doses taken at 8:05 AM",
      showEditTime: false,
      logIds: ["log-2", "log-3"],
    });
    expect(formatSnackbarText(snackbar)).toBe("2 doses taken at 8:05 AM · Undo");
  });

  test("TC-372: 'Log all as taken' with one dose says '1 dose', and the time uses the app time zone in 12-hour format", () => {
    const snackbar = buildLogAllSnackbar({
      logIds: ["log-4"],
      takenAt: "2026-12-16T01:05:00.000Z",
      timeZone: TZ,
    });

    expect(formatSnackbarText(snackbar)).toBe("1 dose taken at 8:05 PM · Undo");
  });
});

describe("Log all as taken selection", () => {
  const group = (items, time = "08:00") => ({ time, items });

  test("TC-373: 'Log all as taken' selects only unlogged due-now and overdue doses of the group", () => {
    const slots = selectLogAllSlots(
      group([
        item({ medicationId: "m-1", scheduleId: "s-1", state: "taken", logId: "log-1" }),
        item({ medicationId: "m-2", scheduleId: "s-2", state: "due-now" }),
        item({ medicationId: "m-3", scheduleId: "s-3", state: "overdue" }),
        item({ medicationId: "m-4", scheduleId: "s-4", state: "skipped", logId: "log-4" }),
        item({ medicationId: "m-5", scheduleId: "s-5", state: "upcoming" }),
        item({
          medicationId: "m-6",
          scheduleId: "s-6",
          state: "pending",
          doseIndex: 2,
          pendingAfter: 1,
        }),
      ])
    );

    expect(slots).toEqual([
      { medicationId: "m-2", scheduleId: "s-2" },
      { medicationId: "m-3", scheduleId: "s-3" },
    ]);
  });

  test("TC-374: a loggable interval dose is selected with its dose index", () => {
    const slots = selectLogAllSlots(
      group([item({ medicationId: "m-7", scheduleId: "s-7", state: "overdue", doseIndex: 1 })])
    );

    expect(slots).toEqual([{ medicationId: "m-7", scheduleId: "s-7", doseIndex: 1 }]);
  });

  test("TC-375: a group shows 'Log all as taken' only when it has at least one dose Take can log now", () => {
    expect(canLogAllInGroup(group([item({ state: "due-now" })]))).toBe(true);
    expect(canLogAllInGroup(group([item({ state: "overdue" })]))).toBe(true);
    expect(
      canLogAllInGroup(
        group([
          item({ state: "taken", logId: "log-1" }),
          item({ medicationId: "m-2", state: "upcoming" }),
          item({ medicationId: "m-3", state: "pending", doseIndex: 2, pendingAfter: 1 }),
        ])
      )
    ).toBe(false);
  });

  test("TC-376: the Today screen model marks each group with showLogAll", () => {
    const screen = toTodayScreen({
      view: {
        dateKey: "2026-12-15",
        status: "due-now",
        groups: [
          group([item({ state: "taken", logId: "log-1" }), item({ medicationId: "m-2", state: "due-now" })]),
          group([item({ medicationId: "m-3", time: "20:00", state: "upcoming" })], "20:00"),
        ],
      },
      hasMedications: true,
    });

    expect(screen.groups.map((g) => g.showLogAll)).toEqual([true, false]);
  });
});
