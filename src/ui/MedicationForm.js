// The Medication form used by Add (Step 5) and later Edit (Step 6).
// Figma frame 8 (Fixed times) and frame 15 (Every N hours).
// All rules live in src/forms/medicationForm.js; this file only draws them.
// Times are picked with the native Android time dialog from
// @react-native-community/datetimepicker (needs the EAS dev build).

import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { formatClockTime, parseTimeKey, toTimeKey } from "../domain/time";
import {
  addTime,
  getFirstReminderLabel,
  getFitBeforeMidnightMessage,
  removeTime,
  switchScheduleType,
  toFormValues,
  validateMedicationForm,
} from "../forms/medicationForm";
import { FORM_ICONS } from "./medicationFormIcons";

const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const FORM_OPTIONS = Object.keys(FORM_ICONS); // tablet, capsule, syrup, bundle, sachet, pen
const FORM_ROWS = [FORM_OPTIONS.slice(0, 3), FORM_OPTIONS.slice(3, 6)];
const PICKER_START_TIME = "08:00"; // where the dialog opens when no time is chosen yet

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function openTimePicker(currentTime, onPick) {
  const minutes = parseTimeKey(currentTime ?? PICKER_START_TIME);
  const value = new Date();
  value.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  DateTimePickerAndroid.open({
    mode: "time",
    value,
    is24Hour: false,
    onValueChange: (event, date) => onPick(toTimeKey(date)),
  });
}

function Field({ label, error, children, style }) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function Segment({ label, selected, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.segment, selected && styles.segmentSelected]}
    >
      <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function TimeChip({ time, onEdit, onRemove }) {
  return (
    <View style={styles.chip}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Change time ${formatClockTime(time)}`}
        onPress={onEdit}
        hitSlop={{ top: 6, bottom: 6, left: 4 }}
      >
        <Text style={styles.chipText}>{formatClockTime(time)}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove time ${formatClockTime(time)}`}
        onPress={onRemove}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 8 }}
      >
        <Text style={styles.chipRemove}>×</Text>
      </Pressable>
    </View>
  );
}

/**
/**
 * @param {{
 *   initialState: object,
 *   submitLabel: string,
 *   onSubmit: (state: object) => Promise<void>,
 *   onDelete?: () => void,
 * }} props
 * `onSubmit` receives a state that already passed validation. If it throws,
 * the error message is shown above the button.
 * When `onDelete` is given (Edit screen), a "Delete Medication" button is shown
 * under Save. The screen decides how to confirm and delete.
 */
export default function MedicationForm({ initialState, submitLabel, onSubmit, onDelete }) {
  const [state, setState] = useState(initialState);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const update = (changes) => setState((current) => ({ ...current, ...changes }));
  const values = toFormValues(state);
  const errors = submitted ? validateMedicationForm(values).errors : {};
  const isInterval = state.scheduleType === "interval";

  const fitMessage = isInterval
    ? getFitBeforeMidnightMessage({
        firstTime: state.times[0],
        dosesPerDay: values.dosesPerDay,
        intervalHours: values.intervalHours,
      })
    : null;
  const reminderLabel = getFirstReminderLabel({
    times: state.times,
    now: Date.now(),
    timeZone: DEVICE_ZONE,
  });

  const handleSave = async () => {
    setSubmitted(true);
    setSubmitError(null);
    if (!validateMedicationForm(values).valid) {
      return;
    }
    setSaving(true);
    try {
      await onSubmit(state);
    } catch (error) {
      setSubmitError(error?.message ?? "Could not save the medication.");
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Field label="Medication name *" error={errors.name}>
        <TextInput
          style={styles.input}
          value={state.name}
          onChangeText={(name) => update({ name })}
          placeholder="e.g. Lisinopril"
          placeholderTextColor="#94A3B8"
          autoCapitalize="words"
          accessibilityLabel="Medication name"
        />
      </Field>

      <View style={styles.row}>
        <Segment
          label="Fixed times"
          selected={!isInterval}
          onPress={() => setState((current) => switchScheduleType(current, "fixed"))}
        />
        <Segment
          label="Every N hours"
          selected={isInterval}
          onPress={() => setState((current) => switchScheduleType(current, "interval"))}
        />
      </View>

      {isInterval ? (
        <View>
          <View style={styles.row}>
            <Field label="First dose time *" style={styles.column}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="First dose time"
                onPress={() => openTimePicker(state.times[0], (time) => update({ times: [time] }))}
                style={[styles.timeField, state.times[0] && styles.timeFieldSet]}
              >
                <Text style={state.times[0] ? styles.chipText : styles.timeFieldPlaceholder}>
                  {state.times[0] ? formatClockTime(state.times[0]) : "Set time"}
                </Text>
              </Pressable>
            </Field>
            <Field label="Doses per day *" style={styles.column}>
              <TextInput
                style={styles.input}
                value={state.dosesPerDay}
                onChangeText={(dosesPerDay) => update({ dosesPerDay })}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="2-12"
                placeholderTextColor="#94A3B8"
                accessibilityLabel="Doses per day"
              />
            </Field>
            <Field label="Interval (hours) *" style={styles.column}>
              <TextInput
                style={styles.input}
                value={state.intervalHours}
                onChangeText={(intervalHours) => update({ intervalHours })}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="1-12"
                placeholderTextColor="#94A3B8"
                accessibilityLabel="Interval in hours"
              />
            </Field>
          </View>
          {errors.times ? <Text style={styles.error}>{errors.times}</Text> : null}
          {errors.dosesPerDay ? <Text style={styles.error}>{errors.dosesPerDay}</Text> : null}
          {errors.intervalHours ? <Text style={styles.error}>{errors.intervalHours}</Text> : null}
          {fitMessage || reminderLabel ? (
            <View style={styles.helpers}>
              {fitMessage ? <Text style={styles.fitMessage}>{fitMessage}</Text> : null}
              {reminderLabel ? <Text style={styles.reminderLabel}>{reminderLabel}</Text> : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View>
          <Field label="Reminder times *" error={errors.times}>
            <View style={styles.chips}>
              {state.times.map((time) => (
                <TimeChip
                  key={time}
                  time={time}
                  onEdit={() =>
                    openTimePicker(time, (picked) =>
                      update({ times: addTime(removeTime(state.times, time), picked) })
                    )
                  }
                  onRemove={() => update({ times: removeTime(state.times, time) })}
                />
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add time"
                onPress={() =>
                  openTimePicker(null, (picked) => update({ times: addTime(state.times, picked) }))
                }
                style={styles.chip}
                hitSlop={{ top: 6, bottom: 6 }}
              >
                <Text style={styles.chipText}>+ Add time</Text>
              </Pressable>
            </View>
          </Field>
          {reminderLabel ? (
            <View style={styles.helpers}>
              <Text style={styles.reminderLabel}>{reminderLabel}</Text>
            </View>
          ) : null}
        </View>
      )}

      <Field label="Form">
        <View style={styles.formRows}>
          {FORM_ROWS.map((row) => (
            <View key={row[0]} style={styles.row}>
              {row.map((option) => (
                <Segment
                  key={option}
                  label={capitalize(option)}
                  selected={state.form === option}
                  onPress={() => update({ form: option })}
                />
              ))}
            </View>
          ))}
        </View>
      </Field>

      <Field label="Dosage">
        <TextInput
          style={styles.input}
          value={state.dosage}
          onChangeText={(dosage) => update({ dosage })}
          placeholder="e.g. 10 mg"
          placeholderTextColor="#94A3B8"
          accessibilityLabel="Dosage"
        />
      </Field>
      <Field label="Instructions">
        <TextInput
          style={styles.input}
          value={state.instructions}
          onChangeText={(instructions) => update({ instructions })}
          placeholder="e.g. 30 minutes after meals"
          placeholderTextColor="#94A3B8"
          accessibilityLabel="Instructions"
        />
      </Field>
      <Field label="Prescriber">
        <TextInput
          style={styles.input}
          value={state.prescriber}
          onChangeText={(prescriber) => update({ prescriber })}
          placeholder="e.g. Dr. Kim"
          placeholderTextColor="#94A3B8"
          accessibilityLabel="Prescriber"
        />
      </Field>

      {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={submitLabel}
        accessibilityState={{ disabled: saving }}
        disabled={saving}
        onPress={handleSave}
        style={({ pressed }) => [
          styles.saveButton,
          (pressed || saving) && styles.saveButtonPressed,
        ]}
      >
        <Text style={styles.saveButtonText}>{submitLabel}</Text>
      </Pressable>
      {onDelete ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete Medication"
          onPress={onDelete}
          style={({ pressed }) => [styles.deleteButton, pressed && styles.saveButtonPressed]}
        >
          <Text style={styles.deleteButtonText}>Delete Medication</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingHorizontal: 20, paddingVertical: 12, gap: 14, paddingBottom: 32 },
  field: { gap: 6 },
  column: { flex: 1 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#64748B" },
  input: {
    minHeight: 48,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    lineHeight: 24,
    color: "#0F172A",
  },
  row: { flexDirection: "row", gap: 8 },
  formRows: { gap: 8 },
  segment: {
    flex: 1,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
  },
  segmentSelected: { backgroundColor: "#E6F7F5", borderColor: "#2A9D8F" },
  segmentText: { fontSize: 14, fontWeight: "600", color: "#64748B" },
  segmentTextSelected: { color: "#1E7E73" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#E6F7F5",
    borderWidth: 1,
    borderColor: "#2A9D8F",
    borderRadius: 10,
  },
  chipText: { fontSize: 13, fontWeight: "600", color: "#1E7E73" },
  chipRemove: { fontSize: 16, lineHeight: 18, fontWeight: "600", color: "#1E7E73" },
  // The first-dose picker sits in a row with number inputs, so it uses the input height.
  timeField: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
  },
  timeFieldSet: { backgroundColor: "#E6F7F5", borderColor: "#2A9D8F" },
  timeFieldPlaceholder: { fontSize: 13, fontWeight: "600", color: "#94A3B8" },
  helpers: { alignItems: "flex-end", gap: 2, marginTop: 6 },
  fitMessage: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#D9822B", textAlign: "right" },
  reminderLabel: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#64748B", textAlign: "right" },
  error: { fontSize: 13, lineHeight: 18, color: "#DC2626" },
  saveButton: {
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2A9D8F",
    borderRadius: 12,
  },
  saveButtonPressed: { opacity: 0.85 },
  saveButtonText: { fontSize: 16, fontWeight: "600", color: "#FFFFFF" },
  deleteButton: {
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#DC2626",
    borderRadius: 12,
  },
  deleteButtonText: { fontSize: 16, fontWeight: "600", color: "#DC2626" },
});
