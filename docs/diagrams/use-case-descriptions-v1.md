# Medication Reminder v1.0 - Use Case Descriptions

SYD466 Class Work 3 format. Use case names match the v1.0 Use Case Diagram. Data names match the Class Diagram (Medication, MedicationSchedule, DoseLog, AppSettings).

---

## 1. Accept privacy notice

**Sequence Diagram:** [US-01 Accept safety notice](./Sequence%20Diagram-us01-v1.0.png)

| | |
| :--- | :--- |
| **Use Case Name** | Accept privacy notice |
| **Triggering Event** | The user opens the app for the first time. |
| **Brief Description** | Allows the User to accept the non-medical disclaimer and local storage notice, then enter Today without creating an account. |
| **Actors** | User |
| **Related Use Cases** | None |
| **Preconditions** | The app is installed. AppSettings.onboardingAcceptedAt is empty. |
| **Post Conditions** | AppSettings.onboardingAcceptedAt is set. Today is available. No login or network call has occurred. |
| **Exception Conditions** | The user leaves without accepting. The notice remains the gate and onboardingAcceptedAt stays empty. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Launches the app. | Detects that onboarding has not been accepted. Presents the non-medical disclaimer and local storage notice. Does not request notification permission, battery guidance, login, or caregiver sharing. |
| 2 | Agrees and continues. | Records onboardingAcceptedAt on AppSettings. Opens Today (empty if no Medication exists). Makes no network call and does not prompt for a login. |

---

## 2. Manage medications

**Sequence Diagram:** [US-02 Add medication](./Sequence%20Diagram-us02-v1.0.png)

| | |
| :--- | :--- |
| **Use Case Name** | Manage medications |
| **Triggering Event** | The user needs to add, change, or remove a medication and its reminder times. |
| **Brief Description** | Allows the User to add, edit, or delete a Medication and its MedicationSchedule so daily reminders stay accurate. |
| **Actors** | User |
| **Related Use Cases** | Includes Set schedule. Includes Resync alarms. |
| **Preconditions** | The user has accepted the privacy notice (AppSettings.onboardingAcceptedAt is set). For edit or delete, a Medication exists. |
| **Post Conditions** | The Medication and its MedicationSchedule records are saved, or the Medication is soft-deleted (deletedAt set). Past DoseLog history is preserved. Past unlogged days have been reconciled, then local alarms have been resynced. If the schedule changed, today's unlogged slots were removed and existing DoseLog records were kept. |
| **Exception Conditions** | The user cancels without saving. Required data is missing or invalid (name, a schedule, or interval values outside dosesPerDay 2-12 or intervalMinutes 60-720). The Medication is not saved. If the user declines notification permission after the first Medication is saved, the Medication is still saved; reminder issues are shown later in Settings and on Today. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Requests to add or edit a Medication. | Presents medication details and schedule choices. Name is required. Form, dosage, instructions, and prescriber are optional. Form values are Tablet, Capsule, Syrup, Bundle, Sachet, or Pen. Schedule type is Fixed times or Every N hours. |
| 2 | Enters or updates the details and provides a schedule. | Includes Set schedule. |
| 3 | Requests to save. | Validates the input and persists the Medication and MedicationSchedule records with unique identifiers. If scheduleType, dosesPerDay, intervalMinutes, or the first-dose time changed, removes today's unlogged slots and keeps existing DoseLog records. Name or dosage edits keep today's slots. Reconciles past unlogged days, then includes Resync alarms. If a saved time has already passed today, indicates that the first reminder is tomorrow at that time. After the first Medication is saved, may request notification permission (skipped on Android 12 or lower) and, if exact alarms are not allowed, explain that reminders may arrive late. |
| 4 | Alternatively, requests to delete a Medication and confirms. | Soft-deletes the Medication (sets deletedAt), cancels future alarms, and preserves past DoseLog history. Reconciles past unlogged days, then includes Resync alarms. |

---

## 3. Pause or resume medication

| | |
| :--- | :--- |
| **Use Case Name** | Pause or resume medication |
| **Triggering Event** | The user wants to temporarily stop or restart reminders for a medication without deleting it. |
| **Brief Description** | Allows the User to pause or resume a Medication so reminders stop or start again while the record and past history remain. |
| **Actors** | User |
| **Related Use Cases** | Includes Resync alarms. |
| **Preconditions** | The user has accepted the privacy notice. A Medication exists. |
| **Post Conditions** | Medication.isActive is updated. If resumed, effectiveFrom on each of its active MedicationSchedule rows is set to now in the same transaction, so earlier slots are not treated as overdue or missed. If paused, today's unlogged slots are dropped and existing DoseLog records are kept. Past unlogged days have been reconciled, then local alarms have been resynced. Past DoseLog history is preserved. |
| **Exception Conditions** | The user cancels the change. isActive is not changed and alarms are not resynced. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Requests to pause or resume a Medication. | Presents the current isActive state. |
| 2 | Confirms the change. | Reconciles past unlogged days first. Sets Medication.isActive. If resumed, updates effectiveFrom on all of its active MedicationSchedule rows in the same transaction. If paused, drops today's unlogged slots and keeps existing DoseLog records. Includes Resync alarms. |

---

## 4. View Today

**Sequence Diagram:** [US-04a View Today](./Sequence%20Diagram-us04a-v1.0.png)

| | |
| :--- | :--- |
| **Use Case Name** | View Today |
| **Triggering Event** | The user wants to see today's doses, or returns to the app (including from a reminder, or after midnight while the app stays open). |
| **Brief Description** | Allows the User to review today's dose slots with accurate missed-dose history from previous days. |
| **Actors** | User |
| **Related Use Cases** | None |
| **Preconditions** | The user has accepted the privacy notice. |
| **Post Conditions** | Today's slots are available, grouped by time. Unlogged past slots whose slot instant is at or after MedicationSchedule.effectiveFrom have been recorded as DoseLog status missed. AppSettings.lastReconciledDate is yesterday. Existing past DoseLog records have not been changed by later schedule edits. |
| **Exception Conditions** | There are no slots today: the empty / default state is shown. Notification permission is off, or exact alarms are not allowed: Today still loads and at most one banner is shown (notifications off, then exact alarm not allowed, then overdue). When exact alarms are not allowed, reminders continue as inexact and may arrive late. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Opens Today, launches or resumes the app, or opens a reminder. | Reads AppSettings. If lastReconciledDate is empty, sets it to yesterday without backfilling older days. If lastReconciledDate is before yesterday, records a DoseLog with status missed for each unlogged past slot whose slot instant (scheduledDate + scheduledTime in the local timezone) is at or after MedicationSchedule.effectiveFrom, then sets lastReconciledDate to yesterday. Does not change existing past logs. |
| 2 | Reviews today's doses. | Builds today's slots from active schedules and today's DoseLog records (a log wins, using snapshots) and groups them by time. Due Now is the scheduled time to +60 minutes; Overdue is +60 minutes to 23:59; Take stays available until midnight. For an interval Medication, dose 1 appears at the first-dose time; each later dose stays pending until the previous dose is logged, then receives its computed time. Doses after 23:59 are omitted. If at least one slot exists and every slot has a DoseLog (taken or skipped), marks the day complete. Shows at most one banner, in this order: notifications off, exact alarm not allowed, overdue. |

---

## 5. Take or skip dose

**Sequence Diagram:** [US-04b Take dose](./Sequence%20Diagram-us04b-v1.0.png)

| | |
| :--- | :--- |
| **Use Case Name** | Take or skip dose |
| **Triggering Event** | A dose is due or pending today and the user wants to record it as taken or skipped. |
| **Brief Description** | Allows the User to log a today's dose as taken or skipped in one action and to keep later interval reminders in line. |
| **Actors** | User |
| **Related Use Cases** | Includes Resync alarms. Extended by Change dose record at extension point logged dose. |
| **Preconditions** | Today's slots are available. The selected slot does not already have a DoseLog. |
| **Post Conditions** | A DoseLog is saved with status taken (takenAt set to now) or skipped (takenAt empty). medicationNameSnapshot, dosageSnapshot, scheduledDate, scheduledTime, tz, and doseIndex are stored. For an interval Medication with a remaining dose today, later doses are recomputed; a next reminder is scheduled only if the next time is at or before 23:59. Alarms have been resynced. |
| **Exception Conditions** | The user cancels a skip without saving. No DoseLog is written. If the computed next interval time is after 23:59, that later dose is dropped for the day (not an error). |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Reviews a today's slot and requests to take it, or to log all pending doses in a group as taken. | Immediately records each affected DoseLog with status taken, takenAt set to now, tz set, and frozen medicationNameSnapshot and dosageSnapshot. For a group request, completes pending slots only. Offers a short undo window (about 6 to 8 seconds). Includes Resync alarms. For an interval Medication, if doseIndex is less than dosesPerDay, computes the next due time as takenAt plus intervalMinutes (or the previous due time plus intervalMinutes if that dose was skipped or missed). If the next time is after 23:59, drops that later dose for the day; otherwise schedules the next one-shot reminder. Later doses stay pending until the previous dose is logged. After a dose is logged, extension point logged dose may invoke Change dose record. |
| 2 | Alternatively, requests to skip the dose. | Records a DoseLog with status skipped and takenAt empty, then includes Resync alarms and recomputes later interval doses as in step 1. After a dose is logged, extension point logged dose may invoke Change dose record. |

---

## 6. Change dose record

| | |
| :--- | :--- |
| **Use Case Name** | Change dose record |
| **Triggering Event** | A dose already logged today needs to be undone, cleared, or corrected. |
| **Brief Description** | Allows the User to undo, clear, or edit a today's DoseLog when a dose is already logged. |
| **Actors** | User |
| **Related Use Cases** | Extends Take or skip dose at extension point logged dose. Includes Resync alarms. |
| **Preconditions** | A DoseLog exists for today's slot (status taken or skipped). The extension condition [dose already logged] is true. |
| **Post Conditions** | The DoseLog is updated or removed. If status is skipped, takenAt is empty. If the record is cleared or undone, the DoseLog is deleted and the slot returns to pending, due now, or overdue. Later interval doses for today and their reminders have been recomputed. Alarms have been resynced. Doses on later dates have not been recomputed. |
| **Exception Conditions** | The user cancels without changing the record. Clear record is not offered for past dates (see Edit past record). |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Requests to change a dose already logged today (undo, clear the record, edit takenAt, add a note, or switch taken and skipped). | Presents the current DoseLog (status, takenAt, note). |
| 2 | Confirms the change. | Applies the change. If status becomes skipped, clears takenAt. If the record is cleared or undone, deletes the DoseLog and returns the slot to pending, due now, or overdue. A group undo reverts only the completions created by that group request. For an interval Medication, recomputes later doses for today and their reminders. Includes Resync alarms. Does not recompute doses on later dates. |

---

## 7. Review history

| | |
| :--- | :--- |
| **Use Case Name** | Review history |
| **Triggering Event** | The user wants to review past and daily dose records. |
| **Brief Description** | Allows the User to review weekly and daily DoseLog records, including after an app restart, with frozen medication name and dosage. |
| **Actors** | User |
| **Related Use Cases** | Extended by Edit past record at extension point past date. |
| **Preconditions** | The user has accepted the privacy notice. |
| **Post Conditions** | Weekly and daily DoseLog records are presented in chronological order using medicationNameSnapshot and dosageSnapshot. Records remain available after app restart. |
| **Exception Conditions** | No DoseLog exists yet: an empty history is shown. Future weeks cannot be opened. Weeks earlier than the week of the earliest local record cannot be opened. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Requests to review history. | Presents weekly and daily DoseLog records in chronological order, using medicationNameSnapshot and dosageSnapshot. Future weeks are not offered. Earlier weeks stop at the week of the earliest local record. |
| 2 | Selects a date or a log. | Presents that day's records. If a past date is selected, extension point past date may invoke Edit past record. For a today's log, clear record may be used; that action is hidden for past dates. |

---

## 8. Edit past record

| | |
| :--- | :--- |
| **Use Case Name** | Edit past record |
| **Triggering Event** | The user wants to correct a dose record on a past date. |
| **Brief Description** | Allows the User to change a past DoseLog to taken or skipped without clearing it or returning it to missed. |
| **Actors** | User |
| **Related Use Cases** | Extends Review history at extension point past date. |
| **Preconditions** | A DoseLog exists for a past date. The extension condition [past date selected] is true. |
| **Post Conditions** | The DoseLog status is taken or skipped. If skipped, takenAt is empty; if taken, takenAt is set. A note may be stored. Status is not returned to missed. The record is not deleted. Later doses are not recomputed. |
| **Exception Conditions** | The user cancels without saving. An attempt to set status back to missed is rejected. Clear record is not available for past dates. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Selects a past DoseLog. | Presents the existing record (status, takenAt, note, and snapshots). Does not offer to clear the record. |
| 2 | Sets status to taken or skipped, and may edit takenAt or a note. | Saves the DoseLog. If status is skipped, clears takenAt. If status is taken, requires takenAt. Does not set status back to missed. Does not recompute later doses or change reminders for later dates. |

---

## 9. Receive reminder

| | |
| :--- | :--- |
| **Use Case Name** | Receive reminder |
| **Triggering Event** | A scheduled reminder time is reached, including a one-shot reminder for a later interval dose. |
| **Brief Description** | Allows the User to receive a local reminder at the scheduled time, even when offline, without showing the medication name on the lock screen by default. |
| **Actors** | User, Android System |
| **Related Use Cases** | None |
| **Preconditions** | A reminder has been scheduled (via Resync alarms). A Medication is active. |
| **Post Conditions** | The user has been notified at or near the scheduled time. If the user opens the reminder, Today is shown. Lock-screen text is generic unless AppSettings.showMedNameOnLockScreen is on. |
| **Exception Conditions** | Notification permission is off: the reminder is not presented; the issue is shown later in Settings and on the Today banner. Exact alarms are not allowed: the reminder may arrive late (inexact). The app was force-stopped or battery optimization blocked delivery: the reminder may not fire; guidance is in Settings. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Android System reaches the scheduled reminder time. | Presents the reminder through Android System. Groups notifications that share the same clock time. Later interval doses use a one-shot reminder scheduled after the previous dose is logged. Lock-screen text is generic unless showMedNameOnLockScreen is on. Works with no network connection. |
| 2 | User receives the reminder and may request to open it. | Opens Today. |

---

## 10. Change settings

**Sequence Diagram:** [US-03 Check reminder health](./Sequence%20Diagram-us03-v1.0.png)

| | |
| :--- | :--- |
| **Use Case Name** | Change settings |
| **Triggering Event** | The user wants to review reminder health or change app preferences, or the app is launched or resumed and reminder health must be checked. |
| **Brief Description** | Allows the User to check notification and alarm health with Android System and to change reminder and display preferences. |
| **Actors** | User, Android System |
| **Related Use Cases** | Includes Resync alarms when showMedNameOnLockScreen changes. |
| **Preconditions** | The user has accepted the privacy notice. |
| **Post Conditions** | Reminder health is known and presented. AppSettings may be updated (showMedNameOnLockScreen, notificationPermissionAskedAt, and the Reduce Motion preference). If showMedNameOnLockScreen changed, scheduled notification text has been resynced. Re-reading the notice does not change onboardingAcceptedAt. |
| **Exception Conditions** | The user declines notification permission: notificationPermissionAskedAt is still recorded; reminders will not fire; a banner can appear on Today. Exact alarms are not allowed: reminders continue as inexact and may arrive late. The user leaves Settings without changing a preference. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | User resumes the app or opens Settings. | Reads AppSettings and requests reminder health from Android System: notification permission, exact-alarm allowance, and battery optimization state. If notificationPermissionAskedAt is empty and at least one Medication exists, creates the notification channel, then requests notification permission (skipped on Android 12 or lower) and records notificationPermissionAskedAt. |
| 2 | Android System returns permission, exact-alarm, and battery status. | Presents current status and reliability guidance, including when exact alarms are not allowed. |
| 3 | User may turn showMedNameOnLockScreen on or off, change the Reduce Motion preference, or re-read the safety and privacy notice. | Saves the AppSettings change. If showMedNameOnLockScreen changed, includes Resync alarms so already scheduled notifications use the new lock-screen text. Re-reading the notice does not change onboardingAcceptedAt. |

---

## 11. Set schedule

Short description: this is an included use case.

| | |
| :--- | :--- |
| **Use Case Name** | Set schedule |
| **Triggering Event** | A Medication is being added or edited and a schedule must be defined. |
| **Brief Description** | Records the MedicationSchedule for a Medication as fixed daily times or an every-N-hours interval, using only values the user enters as prescribed. |
| **Actors** | User |
| **Related Use Cases** | Included by Manage medications. |
| **Preconditions** | Manage medications is in progress. A Medication is being added or edited. |
| **Post Conditions** | One or more MedicationSchedule records exist. For Fixed times, there is one row per timeOfDay. For Every N hours, there is exactly one row (dose 1 anchor) with the first-dose time, plus dosesPerDay and intervalMinutes on the Medication. effectiveFrom is set. |
| **Exception Conditions** | The schedule is missing or invalid (no time, dosesPerDay outside 2-12, or intervalMinutes outside 60-720). Manage medications does not save the Medication. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | Provides the schedule type and times. | Accepts Fixed times (one or more timeOfDay values) or Every N hours (dosesPerDay 2-12, intervalMinutes 60-720, and a first-dose time). Prompts the user to enter the schedule as prescribed and does not suggest interval or dose values. For fixed, creates one MedicationSchedule per timeOfDay. For interval, creates one MedicationSchedule as the dose 1 anchor. Sets effectiveFrom. |

---

## 12. Resync alarms

Short description: this is an included use case.

| | |
| :--- | :--- |
| **Use Case Name** | Resync alarms |
| **Triggering Event** | A Medication, schedule, today's dose record, or lock-screen reminder setting has changed and local alarms must be updated. |
| **Brief Description** | Rebuilds local Android reminders from active schedules and today's pending interval doses so alarms match the current records. |
| **Actors** | Android System (the included use case talks to the device notification service) |
| **Related Use Cases** | Included by Manage medications, Pause or resume medication, Take or skip dose, and Change dose record. Also used when Change settings updates showMedNameOnLockScreen. |
| **Preconditions** | The base use case has persisted its changes and, where required, reconciled past unlogged days. |
| **Post Conditions** | Android reminders match active Medication and MedicationSchedule records and today's pending later interval doses. Lock-screen text is generic unless showMedNameOnLockScreen is on. Saved records are left in place even if scheduling fails. |
| **Exception Conditions** | Android System cannot schedule a reminder (permission off, exact alarm not allowed, or battery restrictions). Saved Medication, MedicationSchedule, and DoseLog records are not rolled back. The sync is retried on the next launch or resume. Reminders may be missing or late. |

### Flow of Activities

| Step | Actor | System |
| ---: | :--- | :--- |
| 1 | The base use case continues. | Builds reminders from active Medication and MedicationSchedule records: one grouped reminder per unique timeOfDay (fixed times and interval dose 1), plus one-shot reminders for today's pending later interval doses. Uses generic lock-screen text unless showMedNameOnLockScreen is on. Updates Android System so the scheduled set matches this list. If scheduling fails, leaves saved records in place and retries on the next launch or resume. |
