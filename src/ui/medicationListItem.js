// Pure display logic for one card on the Medications list (Figma frame 09).
// No React and no expo imports, so it is tested in Jest.

import { formatClockTime } from "../domain/time";

// The 12-hour formatter lives in the domain layer so the form logic can share it.
export { formatClockTime };

function scheduleTimes(medication) {
  return (medication.schedules ?? [])
    .map((row) => row.time_of_day)
    .sort(); // "HH:MM" strings sort in time order
}

function formatInterval(minutes) {
  return minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;
}

/**
 * The teal schedule line of a card:
 * - one fixed time: "8:00 AM daily"
 * - several fixed times: "8:00 AM, 8:00 PM"
 * - interval: "Every 4 h from 8:00 AM, 3 doses"
 * @param {{ schedule_type: string, doses_per_day?: number|null,
 *   interval_minutes?: number|null, schedules?: { time_of_day: string }[] }} medication
 * @returns {string} "" when the medication has no schedule rows
 */
export function formatScheduleSummary(medication) {
  const times = scheduleTimes(medication);
  if (times.length === 0) {
    return "";
  }
  if (medication.schedule_type === "interval") {
    return `Every ${formatInterval(medication.interval_minutes)} from ${formatClockTime(times[0])}, ${medication.doses_per_day} doses`;
  }
  if (times.length === 1) {
    return `${formatClockTime(times[0])} daily`;
  }
  return times.map(formatClockTime).join(", ");
}

/**
 * Pick the fields one list card shows from a medication row with a `schedules` array.
 * @returns {{ id: string, name: string, dosage: string|null, form: string,
 *   scheduleSummary: string, isActive: boolean }}
 */
export function toMedicationListItem(medication) {
  return {
    id: medication.id,
    name: medication.name,
    dosage: medication.dosage ?? null,
    form: medication.form,
    scheduleSummary: formatScheduleSummary(medication),
    isActive: medication.is_active === 1,
  };
}
