// Dose action bottom sheet (wireframe 07), opened from a Today dose card.
// Built with the React Native Modal, sliding up from the bottom over a dimmed
// screen. It shows the medication name, "Scheduled 8:00 AM", a Taken / Skipped
// control, the actual intake time (Taken only), the note, and Cancel / Save.
// Clear record shows only when today's dose already has a log.
// The draft rules and the Save decisions live in src/ui/doseActionSheet.js.
// The intake time is picked with the native Android time dialog, like the
// medication form.

import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { parseTimeKey, toTimeKey } from "../domain/time";
import { getDoseSheetLocks } from "./doseActionSheet";

function openTimePicker(currentTime, onPick) {
  const minutes = parseTimeKey(currentTime);
  const value = new Date();
  value.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  DateTimePickerAndroid.open({
    mode: "time",
    value,
    is24Hour: false,
    onValueChange: (event, date) => onPick(toTimeKey(date)),
  });
}

function StatusOption({ label, selected, disabled, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.segment, selected && styles.segmentSelected]}
    >
      <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
    </Pressable>
  );
}

/**
 * @param {{ draft: object|null, busy: boolean, error: string|null,
 *   onStatus: (status: "taken"|"skipped") => void, onTime: (timeKey: string) => void,
 *   onNote: (note: string) => void, onCancel: () => void, onSave: () => void,
 *   onClear: () => void }} props
 *   draft is null when the sheet is closed.
 */
export default function DoseActionSheet({ draft, busy, error, onStatus, onTime, onNote, onCancel, onSave, onClear }) {
  const visible = draft != null;
  const { editDisabled, saveDisabled } = getDoseSheetLocks(draft, busy);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} statusBarTranslucent>
      {draft ? (
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={styles.backdrop} accessibilityLabel="Close dose sheet" onPress={onCancel} />
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.handle} />
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              <View style={styles.titleRow}>
                <Text style={styles.title}>{draft.name}</Text>
                {draft.doseLabel ? <Text style={styles.doseLabel}>{draft.doseLabel}</Text> : null}
              </View>
              <Text style={styles.scheduled}>{draft.scheduledLabel}</Text>

              <View style={styles.segments} accessibilityRole="radiogroup">
                <StatusOption
                  label="Taken"
                  selected={draft.status === "taken"}
                  disabled={editDisabled}
                  onPress={() => onStatus("taken")}
                />
                <StatusOption
                  label="Skipped"
                  selected={draft.status === "skipped"}
                  disabled={editDisabled}
                  onPress={() => onStatus("skipped")}
                />
              </View>

              {draft.showTime ? (
                <View style={styles.field}>
                  <Text style={styles.label}>Actual intake time</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"Actual intake time, " + draft.timeLabel}
                    accessibilityState={{ disabled: editDisabled }}
                    disabled={editDisabled}
                    onPress={() => openTimePicker(draft.timeKey, onTime)}
                    style={styles.input}
                  >
                    <Text style={styles.inputText}>{draft.timeLabel}</Text>
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>Note</Text>
                <TextInput
                  accessibilityLabel="Note"
                  value={draft.note}
                  onChangeText={onNote}
                  placeholder="Add a short note"
                  placeholderTextColor="#94A3B8"
                  editable={!editDisabled}
                  style={[styles.input, styles.inputText]}
                />
              </View>

              {draft.blockedMessage ? <Text style={styles.blocked}>{draft.blockedMessage}</Text> : null}
              {error ? <Text style={styles.error}>Could not save ({error})</Text> : null}

              {draft.showClearRecord ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear record"
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={onClear}
                  style={styles.clearButton}
                >
                  <Text style={styles.clearText}>Clear record</Text>
                </Pressable>
              ) : null}

              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  onPress={onCancel}
                  style={({ pressed }) => [styles.button, styles.cancelButton, pressed && styles.cancelPressed]}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Save"
                  accessibilityState={{ disabled: saveDisabled }}
                  disabled={saveDisabled}
                  onPress={onSave}
                  style={({ pressed }) => [
                    styles.button,
                    styles.saveButton,
                    pressed && styles.savePressed,
                    saveDisabled && styles.saveDisabled,
                  ]}
                >
                  <Text style={styles.saveText}>Save</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  sheet: {
    maxHeight: "85%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingBottom: 20,
  },
  handle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#E2E8F0",
    marginBottom: 12,
  },
  content: {
    paddingHorizontal: 20,
    gap: 14,
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "700",
    color: "#0F172A",
    textAlign: "center",
  },
  doseLabel: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  scheduled: {
    marginTop: -8,
    fontSize: 14,
    lineHeight: 20,
    color: "#64748B",
    textAlign: "center",
  },
  segments: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentSelected: {
    backgroundColor: "#FFFFFF",
  },
  segmentText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#64748B",
  },
  segmentTextSelected: {
    color: "#1E7E73",
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: "#64748B",
  },
  input: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  inputText: {
    fontSize: 16,
    lineHeight: 24,
    color: "#0F172A",
  },
  blocked: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
    textAlign: "center",
  },
  error: {
    fontSize: 13,
    lineHeight: 18,
    color: "#DC2626",
  },
  clearButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  clearText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#DC2626",
  },
  actions: {
    flexDirection: "row",
    gap: 12,
  },
  button: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButton: {
    borderWidth: 1,
    borderColor: "#2A9D8F",
    backgroundColor: "#FFFFFF",
  },
  cancelPressed: {
    backgroundColor: "#E6F7F5",
  },
  cancelText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#1E7E73",
  },
  saveButton: {
    backgroundColor: "#2A9D8F",
  },
  savePressed: {
    backgroundColor: "#1E7E73",
  },
  saveDisabled: {
    backgroundColor: "#CBD5E1",
  },
  saveText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
