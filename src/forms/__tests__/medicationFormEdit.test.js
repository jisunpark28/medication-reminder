import { openTestDatabase, NOW } from "../../test-utils/testDb";
import { createMedicationRepository } from "../../repositories/medicationRepository";
import { createScheduleRepository } from "../../repositories/scheduleRepository";
import { createMedicationService } from "../../services/medicationService";
import {
  addTime,
  switchScheduleType,
  toCreateMedicationInput,
  toFormState,
  toFormValues,
  validateMedicationForm,
} from "../medicationForm";

describe("edit form state with the real medicationService", () => {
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

  async function saveEdit(id, state) {
    expect(validateMedicationForm(toFormValues(state)).valid).toBe(true);
    const { medication, times } = toCreateMedicationInput(state);
    return service.updateMedication(id, medication, times);
  }

  test("TC-289: editing a fixed medication keeps the unchanged time row and the paused state", async () => {
    const saved = await service.createMedication({ name: "Lisinopril", dosage: "10 mg" }, ["08:00"]);
    await service.setMedicationActive(saved.id, false);
    const before = await service.getMedication(saved.id);

    const state = toFormState(before);
    state.dosage = "20 mg";
    state.times = addTime(state.times, "20:00");
    const updated = await saveEdit(saved.id, state);

    expect(updated.dosage).toBe("20 mg");
    expect(updated.is_active).toBe(0);
    expect(updated.schedules.map((row) => row.time_of_day)).toEqual(["08:00", "20:00"]);
    expect(updated.schedules[0].id).toBe(before.schedules[0].id);
  });

  test("TC-290: editing the interval hours stores new minutes and keeps exactly one schedule row", async () => {
    const saved = await service.createMedication(
      { name: "Ibuprofen", schedule_type: "interval", doses_per_day: 3, interval_minutes: 240 },
      ["08:00"]
    );

    const state = toFormState(await service.getMedication(saved.id));
    state.intervalHours = "6";
    const updated = await saveEdit(saved.id, state);

    expect(updated).toMatchObject({ schedule_type: "interval", doses_per_day: 3, interval_minutes: 360 });
    expect(updated.schedules).toHaveLength(1);
  });

  test("TC-291: switching an interval medication to fixed clears doses per day and the interval", async () => {
    const saved = await service.createMedication(
      { name: "Ibuprofen", schedule_type: "interval", doses_per_day: 3, interval_minutes: 240 },
      ["08:00"]
    );

    const state = switchScheduleType(toFormState(await service.getMedication(saved.id)), "fixed");
    state.times = addTime(state.times, "20:00");
    const updated = await saveEdit(saved.id, state);

    expect(updated).toMatchObject({ schedule_type: "fixed", doses_per_day: null, interval_minutes: null });
    expect(updated.schedules.map((row) => row.time_of_day)).toEqual(["08:00", "20:00"]);
  });
});
