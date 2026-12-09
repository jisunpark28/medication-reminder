import { openTestDatabase, NOW } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createMedicationService } from "../medicationService";

describe("medicationService.getMedication", () => {
  let raw;
  let service;

  beforeEach(() => {
    const opened = openTestDatabase();
    raw = opened.raw;
    let counter = 0;
    service = createMedicationService({
      db: opened.db,
      medications: createMedicationRepository(opened.db),
      schedules: createScheduleRepository(opened.db),
      newId: () => `id-${++counter}`,
      clock: () => NOW,
    });
  });

  afterEach(() => {
    raw.close();
  });

  test("TC-286: returns one medication with its schedule rows", async () => {
    const saved = await service.createMedication({ name: "Aspirin", dosage: "81 mg" }, ["20:00", "08:00"]);

    const found = await service.getMedication(saved.id);

    expect(found).toMatchObject({ id: saved.id, name: "Aspirin", dosage: "81 mg" });
    expect(found.schedules.map((row) => row.time_of_day)).toEqual(["08:00", "20:00"]);
  });

  test("TC-287: returns null for an id that does not exist", async () => {
    await expect(service.getMedication("missing")).resolves.toBeNull();
  });

  test("TC-288: returns null for a deleted medication", async () => {
    const saved = await service.createMedication({ name: "Aspirin" }, ["08:00"]);
    await service.deleteMedication(saved.id);

    await expect(service.getMedication(saved.id)).resolves.toBeNull();
  });
});
