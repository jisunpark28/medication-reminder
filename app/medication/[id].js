// Edit Medication screen: Figma frame 14 (Edit Form with Delete Medication).
// Loads the medication through medicationService, shows the shared form
// (src/ui/MedicationForm.js), saves with updateMedication and deletes with
// deleteMedication (a soft delete: past dose history is kept and future
// reminders are cancelled by the service). Both go back to the list, which
// reloads when it regains focus.

import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useStartup } from "../../src/bootstrap/startupContext";
import { toCreateMedicationInput, toFormState } from "../../src/forms/medicationForm";
import MedicationForm from "../../src/ui/MedicationForm";
import { runAfterSave } from "../../src/ui/runAfterSave";

export default function EditMedicationScreen() {
  const params = useLocalSearchParams();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { medicationService, afterMedicationSaved, onBannerAction } = useStartup();
  // status: loading | ready | notFound | error
  const [loaded, setLoaded] = useState({ status: "loading" });

  useEffect(() => {
    if (!medicationService) {
      return undefined;
    }
    let cancelled = false;
    medicationService
      .getMedication(id)
      .then((medication) => {
        if (cancelled) return;
        setLoaded(
          medication
            ? { status: "ready", name: medication.name, initialState: toFormState(medication) }
            : { status: "notFound" }
        );
      })
      .catch((error) => {
        if (!cancelled) setLoaded({ status: "error", message: error.message });
      });
    return () => {
      cancelled = true;
    };
  }, [medicationService, id]);

  const handleSubmit = async (state) => {
    const { medication, times } = toCreateMedicationInput(state);
    await medicationService.updateMedication(id, medication, times);
    await runAfterSave({ afterMedicationSaved, onBannerAction });
    router.back();
  };

  const confirmDelete = () => {
    Alert.alert(
      `Delete ${loaded.name}?`,
      "Future reminders will be cancelled. Past dose history is kept.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await medicationService.deleteMedication(id);
              router.back();
            } catch (error) {
              Alert.alert("Could not delete", error.message);
            }
          },
        },
      ]
    );
  };

  if (loaded.status === "ready") {
    return (
      <MedicationForm
        initialState={loaded.initialState}
        submitLabel="Save Changes"
        onSubmit={handleSubmit}
        onDelete={confirmDelete}
      />
    );
  }

  const message =
    loaded.status === "notFound"
      ? "This medication was not found. It may have been deleted."
      : loaded.status === "error"
        ? `Could not load this medication (${loaded.message})`
        : "Loading...";

  return (
    <View style={styles.center}>
      <Text style={styles.message}>{message}</Text>
      {loaded.status === "loading" ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
        >
          <Text style={styles.backButtonText}>Go back</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 16,
  },
  message: { fontSize: 16, lineHeight: 24, color: "#64748B", textAlign: "center" },
  backButton: {
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    backgroundColor: "#2A9D8F",
    borderRadius: 12,
  },
  backButtonPressed: { opacity: 0.85 },
  backButtonText: { fontSize: 16, fontWeight: "600", color: "#FFFFFF" },
});
