// Add Medication screen: Figma frames 8 (Fixed times) and 15 (Every N hours).
// The form UI is src/ui/MedicationForm.js. Saving goes through the
// medicationService from the startup context (one shared DB connection), then
// the screen goes back; the Medications list reloads when it regains focus.

import { useRouter } from "expo-router";
import { useStartup } from "../../src/bootstrap/startupContext";
import { createEmptyFormState, toCreateMedicationInput } from "../../src/forms/medicationForm";
import MedicationForm from "../../src/ui/MedicationForm";
import { runAfterSave } from "../../src/ui/runAfterSave";

const INITIAL_STATE = createEmptyFormState();

export default function AddMedicationScreen() {
  const router = useRouter();
  const { medicationService, afterMedicationSaved, onBannerAction } = useStartup();

  const handleSubmit = async (state) => {
    if (!medicationService) {
      throw new Error("The database is not ready yet. Try again in a moment.");
    }
    const { medication, times } = toCreateMedicationInput(state);
    await medicationService.createMedication(medication, times);
    await runAfterSave({ afterMedicationSaved, onBannerAction });
    router.back();
  };

  return (
    <MedicationForm initialState={INITIAL_STATE} submitLabel="Save" onSubmit={handleSubmit} />
  );
}
