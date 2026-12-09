import { openTestDatabase, NOW } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createMedicationService } from "../../services/medicationService";
import { createEmptyFormState, toCreateMedicationInput, validateMedicationForm, toFormValues } from "../medicationForm";

describe("add form state with the real medicationService", () => {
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

  test("TC-280: a valid fixed form is accepted by createMedication and listed with its times", async () => {
    const state = {
      ...createEmptyFormState(),
      name: "Metformin",
      times: ["20:00", "08:00"],
      dosage: "500 mg",
    };
    expect(validateMedicationForm(toFormValues(state)).valid).toBe(true);

    const { medication, times } = toCreateMedicationInput(state);
    await service.createMedication(medication, times);

    const [saved] = await service.listMedications();
    expect(saved).toMatchObject({ name: "Metformin", dosage: "500 mg", schedule_type: "fixed" });
    expect(saved.schedules.map((row) => row.time_of_day)).toEqual(["08:00", "20:00"]);
  });

  test("TC-281: a valid interval form is accepted by createMedication with one anchor row", async () => {
    const state = {
      ...createEmptyFormState(),
      name: "Ibuprofen",
      scheduleType: "interval",
      times: ["08:00"],
      dosesPerDay: "3",
      intervalHours: "4",
    };
    expect(validateMedicationForm(toFormValues(state)).valid).toBe(true);

    const { medication, times } = toCreateMedicationInput(state);
    await service.createMedication(medication, times);

    const [saved] = await service.listMedications();
    expect(saved).toMatchObject({ schedule_type: "interval", doses_per_day: 3, interval_minutes: 240 });
    expect(saved.schedules).toHaveLength(1);
  });
});
