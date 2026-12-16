import { openTestDatabase } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createDoseLogRepository } from "../../repositories/doseLogRepository";
import { createCheckInService } from "../checkInService";
import { zonedTimeToInstant } from "../../domain/zonedTime";

const TZ = "America/Toronto";
const DAY = "2026-12-15";
const EARLY = "2026-11-01T00:00:00.000Z";
const at = (time, date = DAY) => new Date(zonedTimeToInstant(date, time, TZ)).toISOString();

describe("checkInService getLog", () => {
  let raw;
  let db;
  let meds;
  let schedules;
  let doseLogs;
  let now;
  let idCounter;

  const newId = () => "log-" + ++idCounter;

  function buildService() {
    return createCheckInService({
      db,
      medications: meds,
      schedules,
      doseLogs,
      newId,
      clock: () => now,
      timeZone: TZ,
    });
  }

  async function addFixed(id, name, time) {
    await meds.create({ id, name, now: EARLY });
    const scheduleId = id + "-s1";
    await schedules.create({ id: scheduleId, medication_id: id, time_of_day: time, now: EARLY });
    return scheduleId;
  }

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    db = opened.db;
    meds = createMedicationRepository(db);
    schedules = createScheduleRepository(db);
    doseLogs = createDoseLogRepository(db);
    now = at("08:05");
    idCounter = 0;
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-407: getLog returns today's log with its note, so the dose sheet can show the saved note", async () => {
    const scheduleId = await addFixed("m-1", "Lisinopril", "08:00");
    const service = buildService();
    const log = await service.take({ medicationId: "m-1", scheduleId });
    await service.updateNote(log.id, "With breakfast");

    const loaded = await service.getLog(log.id);

    expect(loaded).toMatchObject({ id: log.id, status: "taken", note: "With breakfast" });
  });

  test("TC-408: getLog rejects a missing log and a log from another day", async () => {
    const scheduleId = await addFixed("m-1", "Lisinopril", "08:00");
    const service = buildService();
    const log = await service.take({ medicationId: "m-1", scheduleId });

    await expect(service.getLog("missing")).rejects.toThrow("Dose record not found");

    now = at("08:05", "2026-12-16");
    await expect(service.getLog(log.id)).rejects.toThrow("Only today's records can be changed");
  });
});
