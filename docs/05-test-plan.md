# Test Plan

## Scope

- In scope: SQLite schema v1 (`src/db/schemaSql.js`) and the v1 migration rule.
- In scope: pure time helpers in `src/domain/time.js`, plus time zone and reconcile helpers in `src/domain/zonedTime.js` and `src/domain/reconcile.js`.
- In scope: repositories in `src/repositories/` and the DB adapter in `src/db/adapters.js`.
- In scope: services in `src/services/` (medication and schedule CRUD, pause and resume, dose reconciliation).
- In scope: notification helpers, alarm plan, schedule service, start-up runtime, and foreground refresh in `src/notifications/`, `src/services/`, and `src/bootstrap/` (TC-156 to TC-242).
- In scope: Jest tests for the screen models, form state, Today, History, and the dose sheet (TC-243 to TC-463).
- Out of scope: on-device behaviour, which is checked on the emulator or a device.

## Approach

- Tools: Jest. DB tests use better-sqlite3 with a fresh in-memory DB for each test.
- `PRAGMA foreign_keys = ON` is set in every DB test, the same as in the app.
- Domain tests call pure functions directly, with no database.
- Repository tests run through the test adapter, the same async interface the app uses. The Expo adapter is checked with a fake `expoDb` object.
- Techniques: boundary value analysis and equivalence partitioning.
- Pass criteria: all test cases pass with `npm test`.
- Defects: reported as GitHub Issues.

## Test Cases

### Schema v1 (DB)

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-01 | medications | interval, `doses_per_day` = 1 / 2 / 12 / 13 | Reject / accept / accept / reject | Interval meds repeat 2-12 times a day; once-a-day meds use the fixed type. |
| TC-02 | medications | interval, `interval_minutes` = 59 / 60 / 720 / 721 | Reject / accept / accept / reject | The gap between doses must be 1-12 hours; longer gaps use fixed times. |
| TC-03 | medications | fixed with `doses_per_day` set | Reject | Fixed meds keep their times in `medication_schedules`, so the two types cannot mix. |
| TC-04 | medications | `form` = 'tablet' / 'pill' | Accept / reject | Only values from the allowed form list can be saved. |
| TC-05 | dose_logs | `status` = 'taken', 'skipped', 'missed' / 'late' | Accept / reject | A dose log can only have one of three known statuses. |
| TC-06 | dose_logs | 'taken' without `taken_at`; 'skipped' with `taken_at` | Reject | A taken dose needs a time, and a skipped dose must not have one. |
| TC-07 | dose_logs | same medication, date and time logged twice (fixed) | Second row rejected | Tapping check-in twice must not create a duplicate record. |
| TC-08 | medication_schedules | same medication and time twice; again after soft delete | Reject / accept | No duplicate times, but a deleted time can be added again. |
| TC-09 | foreign keys | dose log with unknown `medication_id` | Reject | A dose log must belong to an existing medication. |
| TC-10 | foreign keys | delete a medication that has schedules | Reject (RESTRICT) | Schedules must not be left without their medication. |
| TC-11 | app_settings | `id` other than 'local' | Reject | The app keeps only one settings row. |
| TC-12 | v_active_schedules | soft-deleted or inactive rows present | Only active rows returned | The view shows only schedules that should trigger reminders now. |
| TC-13 | migration | apply v1, then run the version check again | `user_version` = 1, schema not re-applied | Restarting the app must not rebuild existing tables. |
| TC-14 | schema objects | apply schema v1 | 4 tables and 1 view exist | Every expected table and view is created. |
| TC-15 | schema sync | compare `schemaSql.js` with `docs/schema-v1.sql` | Same SQL after normalization | The readable SQL file and the runtime schema stay in sync. |

### Domain - time helpers

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-16 | parseTimeKey | '00:00' / '08:00' / '23:59' | 0 / 480 / 1439 | Converts a time key to minutes since midnight. |
| TC-17 | parseTimeKey | '24:00', '8:00', '08:60', '08:00:00', and other bad strings | Throw | Only zero-padded HH:MM from 00:00 to 23:59 is valid. |
| TC-18 | formatTimeKey | 0 / 63 / 1439 | '00:00' / '01:03' / '23:59' | Converts minutes back to a zero-padded time key. |
| TC-19 | formatTimeKey | -1 / 1440 | Throw | Minutes must stay within one day. |
| TC-20 | buildIntervalSlots | '22:00', 60, 3 | 22:00, 23:00 | A slot after 23:59 is dropped. |
| TC-21 | buildIntervalSlots | '21:59', 120, 2 | 21:59, 23:59 | A slot at exactly 23:59 is kept. |
| TC-22 | buildIntervalSlots | '23:59', 60, 2 | 23:59 only | An anchor at 23:59 leaves no room for a second dose. |
| TC-23 | buildIntervalSlots | '08:00', 720, 2 | 08:00, 20:00 | The longest interval (12 hours) works. |
| TC-24 | buildIntervalSlots | '08:00', 240, 4 | 08:00, 12:00, 16:00, 20:00 | Normal case: every planned slot fits in the day. |
| TC-25 | buildIntervalSlots | interval 59 / 721 | Throw | Same 60-720 range as the schema. |
| TC-26 | buildIntervalSlots | doses 1 / 13 | Throw | Same 2-12 range as the schema. |
| TC-27 | buildIntervalSlots | anchor '24:00' | Throw | The anchor must be a valid time key. |
| TC-28 | toDateKey / toTimeKey | new Date(2026, 0, 5, 7, 3) | '2026-01-05' / '07:03' | Uses the device's local time. |
| TC-29 | toDateKey / toTimeKey | local midnight | '2026-01-05' / '00:00' | Midnight is zero-padded and stays on the same date. |
| TC-30 | toDateKey / toTimeKey | invalid Date or a string | Throw | Only a valid Date object is accepted. |

### Repositories - medications

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-31 | create / getById | fixed medication with only required fields | Row with defaults returned | Defaults such as `form` = 'tablet' are filled in. |
| TC-32 | create | interval medication | Interval fields stored | `doses_per_day` and `interval_minutes` are saved. |
| TC-33 | getById | unknown id | `null` | A missing row returns null, not an error. |
| TC-34 | update | changed fields | Only those fields and `updated_at` change | Other columns stay the same. |
| TC-35 | update | unknown column; empty fields | Throw, row unchanged | Only allow-listed columns can be updated. |
| TC-36 | update | value the schema rejects | Throw, row unchanged | Schema CHECKs still protect updates. |
| TC-37 | softDelete | call twice | `deleted_at` set once, row kept | Soft delete keeps history. |
| TC-38 | listActive | soft-deleted and paused rows | Deleted hidden, paused shown, sorted by name | "Active" means not deleted. |
| TC-39 | update | soft-deleted medication | No change | Deleted rows are read-only. |

### Repositories - schedules

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-40 | create | no `effective_from` | `effective_from` = now | A new time applies from now. |
| TC-41 | create | given `effective_from` | Stored as given | The caller can set the start time. |
| TC-42 | listByMedication | schedules of two medications | Only that medication's, sorted by time | No rows from other medications. |
| TC-43 | softDelete | delete, then add the same time | Hidden, time slot free again | Soft delete frees the unique slot. |
| TC-44 | countActiveByMedication | live, paused and deleted rows | Counts live active rows only | Used by the service for the interval one-row rule. |
| TC-45 | create | several schedules for one interval medication | All accepted | The one-row rule belongs to the service, not the repository. |
| TC-46 | softDeleteByMedication | two medications | Only that medication's rows deleted | Deleting a medication clears its times. |
| TC-47 | listActiveView | inactive or deleted rows | Only active rows, with medication fields | Reads `v_active_schedules`. |
| TC-48 | update | `is_active`, `effective_from`; unknown column | Updated; unknown column throws | Pause and resume support. |
| TC-49 | create | same live time twice | Second rejected | No duplicate reminder times. |

### Repositories - dose logs

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-50 | create | medication name and dosage | Copied to snapshot columns | History shows what was taken at the time. |
| TC-51 | create | rename medication after logging | Snapshot unchanged | Renaming does not rewrite history. |
| TC-52 | create | no medication | Throw | A log needs its medication. |
| TC-53 | create | taken without `taken_at`; duplicate fixed slot | Throw | Schema rules still apply. |
| TC-54 | createIfAbsent | same fixed slot twice | Inserted once | Safe to run reconciliation again. |
| TC-55 | createIfAbsent | same interval dose index twice | Inserted once | Same for interval doses. |
| TC-56 | listByDate | logs on several dates | Only that date, sorted | Feeds the Today screen. |
| TC-57 | listByDateRange | from / to dates | Both end dates included | Feeds History and reconciliation. |
| TC-58 | findSlot | time or dose index | Matching log | Finds fixed and interval slots. |
| TC-59 | findSlot | no match | `null` | Empty slot. |
| TC-60 | findSlot | neither time nor dose index | Throw | The slot key is required. |
| TC-61 | updateStatus | taken | `taken_at` and `updated_at` set | Check-in records the time. |
| TC-62 | updateStatus | skipped | `taken_at` cleared | Skipped has no taken time. |
| TC-63 | updateStatus | taken without time | Throw, row unchanged | The `taken_at` CHECK holds. |
| TC-64 | remove | existing log | Deleted, slot free | Supports Undo. |
| TC-65 | soft delete medication | existing logs | Logs kept | History survives deletion. |

### Repositories - settings

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-66 | get | fresh DB | 'local' row with defaults | The seeded settings row exists. |
| TC-67 | update | allowed columns | Updated with `updated_at` | Normal settings change. |
| TC-68 | update | unknown or injection-style column; empty fields | Throw, row unchanged | Only allow-listed columns, no SQL injection. |
| TC-69 | update | value the schema rejects | Throw, row unchanged | Schema CHECKs still apply. |
| TC-70 | getLastReconciledDate | fresh DB | `null` | Never reconciled yet. |
| TC-71 | setLastReconciledDate | date key | Stored with `updated_at` | Remembers the last reconciled day. |
| TC-72 | update | several updates | Still one row | Settings stay a single row. |

### DB adapter

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-73 | test adapter | run / get / all with `?` params | Promises with correct results | Same async interface as the app. |
| TC-74 | test adapter get | no match | `null` | Same empty result as Expo. |
| TC-75 | test adapter | failing SQL | Promise rejects | Errors behave like async errors. |
| TC-76 | test adapter transaction | successful function | Commit, returns result | Normal transaction. |
| TC-77 | test adapter transaction | function throws | Rollback and rethrow | All or nothing. |
| TC-78 | test adapter transaction | later statement fails | Earlier writes rolled back | All or nothing across statements. |
| TC-79 | test adapter transaction | awaited async steps | Commit after all steps | Works with `await`. |
| TC-80 | test adapter transaction | new transaction after a failure | Works | Failure does not block later work. |
| TC-81 | test adapter transaction | transaction started inside another one, outer then fails | Nested call rejects with "cannot start a transaction within a transaction"; outer rolled back | The test adapter rejects nesting like SQLite and expo-sqlite. |
| TC-82 | Expo adapter | run / get / all | Calls `runAsync`, `getFirstAsync`, `getAllAsync` | Uses a fake `expoDb`. |
| TC-83 | Expo adapter transaction | successful function | Uses `withTransactionAsync`, returns result | Result is passed back out. |
| TC-84 | Expo adapter transaction | function throws | Rethrows the error | The caller sees the failure. |

### Services - medications

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-85 | createMedication | fixed, name with spaces, two times | Medication row plus one schedule row per time, `effective_from` = now | Saving a fixed medication creates its reminder times in one go. |
| TC-86 | createMedication | interval with one first-dose time | One anchor schedule row | An interval medication stores only dose 1; later doses are computed. |
| TC-87 | createMedication validation | name missing, blank or not text | Throw, nothing saved | A medication must have a name. |
| TC-88 | createMedication validation | fixed with no time, duplicate times, `25:00`, no list | Throw, nothing saved | A fixed medication needs valid, unique times. |
| TC-89 | createMedication validation | interval: 0 or 2 times, doses 1 / 13, interval 59 / 721, missing values; also 2 / 60 and 12 / 720 | Reject / accept at the edges | Interval values must stay inside the allowed ranges, and are never filled in for the user. |
| TC-90 | createMedication validation | unknown field, `form` = 'pill', fixed with `doses_per_day` | Throw, nothing saved | Bad fields are rejected before the database sees them. |
| TC-91 | createMedication rollback | 2nd schedule row hits the unique (medication, time) index | Throw, no medication row and no schedule rows | If a later insert fails, the medication row is undone too. |
| TC-92 | createMedication rollback | 2nd schedule insert throws | Throw, no medication row and no schedule rows | All or nothing for any failure, not only a duplicate. |
| TC-93 | updateMedication | name and dosage only, no times | Fields and `updated_at` change, schedule rows untouched | Editing the label does not touch reminders. |
| TC-94 | updateMedication diff | times 08:00, 12:00, 20:00 become 08:00, 20:00, 22:00 | 12:00 soft-deleted, 22:00 new with `effective_from` = now, others kept | Only changed times are touched, so unchanged rows keep their history. |
| TC-95 | updateMedication diff | add back a time removed earlier | New row created | A deleted time can be used again. |
| TC-96 | updateMedication type change | fixed to interval without times; with times; interval back to fixed | Throw / all rows replaced / interval fields cleared | Changing the schedule type rebuilds the schedule. |
| TC-97 | updateMedication interval | change interval and move the anchor | Old anchor soft-deleted, one active row | An interval medication keeps exactly one anchor row. |
| TC-98 | updateMedication interval rule | two times; a repository that fails to delete the old row | Throw, rows unchanged | The service enforces the one-row rule that repositories do not (TC-45). |
| TC-99 | updateMedication validation | `doses_per_day` 1, blank name, `is_active`, `deleted_at` | Throw, row unchanged | The final result is checked, and pause or delete cannot sneak in through an edit. |
| TC-100 | updateMedication rollback | schedule insert throws after field update and delete | Throw, name and schedule rows unchanged | An edit is all or nothing. |
| TC-101 | updateMedication | missing id; deleted medication | Throw 'not found' / 'deleted' | Edits only work on live medications. |
| TC-102 | deleteMedication | medication with schedules and a dose log | Medication and schedules soft-deleted, other medications and the log kept | History survives deletion. |
| TC-103 | deleteMedication | missing id; deleting twice | Throw 'not found' / 'deleted' | A medication can be deleted only once. |
| TC-104 | setMedicationActive | pause | `is_active` = 0, schedule rows unchanged, absent from `v_active_schedules` | Pausing stops reminders without deleting anything. |
| TC-105 | setMedicationActive | resume with one inactive schedule row | `effective_from` = now on active rows only | Earlier slots are not counted as missed after a resume. |
| TC-106 | setMedicationActive | set the state it already has | No change | A repeated tap does not reset `effective_from`. |
| TC-107 | setMedicationActive | non-boolean; missing id; deleted medication | Throw | Only real pause or resume requests are accepted. |
| TC-108 | factory | no `newId` | Throw at creation | Ids are always supplied by the caller. |
| TC-109 | updateMedication interval | change `interval_minutes`, times omitted | Old anchor soft-deleted, new row same time, `effective_from` = now, one active row | A new interval starts a new anchor even when the first-dose time stays the same. |
| TC-110 | updateMedication interval | change `doses_per_day`, same first-dose time passed | Old anchor soft-deleted, new row same time, `effective_from` = now, one active row | Changing doses per day is treated the same as changing the interval. |
| TC-111 | updateMedication | name only, on an interval medication | Same anchor id and `effective_from` | Editing the label does not restart the schedule. |
| TC-112 | updateMedication interval | change `interval_minutes` when a dose log exists | Log kept, still pointing at the old schedule id | History survives a rule change. |

### Domain - zoned time

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-113 | zonedTimeToInstant | winter date, 08:00, `America/Toronto` | 13:00 UTC | A local time becomes the right instant (UTC-5). |
| TC-114 | zonedTimeToInstant | summer date, 08:00 | 12:00 UTC | The daylight offset (UTC-4) is used in summer. |
| TC-115 | zonedTimeToInstant | 2027-03-14 at 01:30 / 02:30 / 03:30 | 06:30 UTC / 07:30 UTC / 07:30 UTC | A time skipped by spring-forward shifts forward. |
| TC-116 | zonedTimeToInstant | 2026-11-01 at 01:30 / 02:30 | 05:30 UTC / 07:30 UTC | A repeated time on fall-back picks the first occurrence. |
| TC-117 | toZonedDateKey, toZonedTimeKey, bad keys | an instant late in the evening in Toronto; `2026-1-1`; `8:00` | Local date and time; throw on bad keys | The local day is not the UTC day, and bad input is rejected. |

### Domain - reconcile

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-118 | addDays | month end, year end, leap day, negative, 0 | Correct date keys | Date arithmetic does not depend on the device time zone. |
| TC-119 | listDateKeys | gap of 3 days; same day; end before start | Start excluded, end included; empty lists | The scan range is (last reconciled date, yesterday]. |
| TC-120 | slotKey | slots and dose_logs rows, fixed and interval | Same key for the same slot | Fixed slots are keyed by time and interval doses by dose index. |
| TC-121 | buildSlotsForDate fixed | `effective_from` after / equal to / before the slot | Excluded / kept / kept | Effective-From Rule: the slot instant must be at or after `effective_from`. |
| TC-122 | buildSlotsForDate fixed | one fixed schedule | One slot with time, `doseIndex` null, local instant | The shape of a fixed slot. |
| TC-123 | buildSlotsForDate fixed | 02:30 on 2027-03-14 | Key `02:30`, instant shifted to 03:30 local | A skipped DST time keeps its identity but uses the shifted instant. |
| TC-124 | buildSlotsForDate interval | nothing logged, 08:00, every 6 h, 3 doses | 08:00, 14:00, 20:00 with indexes 1-3 | Planned doses are anchor + (k - 1) x interval. |
| TC-125 | buildSlotsForDate interval | last dose at 23:59 / at 00:00 next day | Kept / dropped | The 23:59 boundary: 23:59 is kept, later is dropped. |
| TC-126 | buildSlotsForDate interval | `effective_from` one minute after dose 1 | No slots | The whole day is skipped if dose 1 fails the Effective-From Rule. |
| TC-127 | buildSlotsForDate interval | dose 1 taken at 10:30 | 08:00, 16:30, 22:30 | A late taken dose moves the later doses. |
| TC-128 | buildSlotsForDate interval | dose 1 skipped or missed; dose 1 taken late, dose 2 skipped | 14:00, 20:00; 14:20, 20:20 | A skipped or missed dose chains from its due time. |
| TC-129 | buildSlotsForDate interval | dose 1 taken at 18:30 | Only dose 1 | A dose pushed past 23:59 is dropped. |
| TC-130 | buildSlotsForDate interval | dose 2 logged at 15:10 | 08:00, 15:10, 21:10 | A logged dose keeps its stored time. |
| TC-131 | buildSlotsForDate interval | logs of another medication or another date | Chain unchanged | Only this medication's logs of this day count. |
| TC-132 | buildSlotsForDate interval | 00:30 every 2 h on 2027-03-14 | 00:30, 03:30, 05:30 | Chains use absolute instants across the DST change. |
| TC-133 | findMissingSlots | slots before, at and after now | Only slots before now | A slot exactly at now is not past yet. |
| TC-134 | findMissingSlots | taken, skipped, missed logs and an unlogged slot | Only the unlogged slot | Any existing log counts as logged. |
| TC-135 | findMissingSlots | logs with a different dose index, time, medication or date | Only the exact slot key is removed | Matching uses the slot key, not just the time. |
| TC-136 | findMissingSlots | no slots; everything logged | Empty list | Nothing to fill. |

### Services - dose reconciler

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-137 | reconcile | `last_reconciled_date` NULL | Set to yesterday, 0 inserted | A first run does not backfill older days. |
| TC-138 | reconcile | `last_reconciled_date` = yesterday | Nothing changes | Opening the app twice in a day does no work. |
| TC-139 | reconcile | 3-day gap, 2 fixed times | 6 missed logs, correct fields, date = yesterday | Every unlogged past slot on every day gets a missed log with snapshots and tz. |
| TC-140 | reconcile | run twice; run again after resetting the date | 2nd and 3rd run insert 0 | No duplicates, thanks to INSERT OR IGNORE and the unique index. |
| TC-141 | reconcile | a past slot earlier today | No log for today | Today's past slots stay Overdue until midnight. |
| TC-142 | reconcile | taken and skipped logs already exist | Kept unchanged, only the gap filled | Reconciliation never edits existing logs. |
| TC-143 | reconcile | soft-deleted schedule; soft-deleted medication | Excluded | Deleted items produce no missed logs. |
| TC-144 | reconcile | paused medication | Excluded | Paused medications produce no missed logs. |
| TC-145 | reconcile | schedule created in the middle of the gap | Only slots at or after `effective_from` | Slots from before the schedule existed are not missed. |
| TC-146 | reconcile | interval medication, nothing logged | Doses 1-3 with chained times | Interval doses are stored by dose index. |
| TC-147 | reconcile | dose 1 taken late | Missed doses 2 and 3 at shifted times | The chain replay uses the real taken time. |
| TC-148 | reconcile | interval dose due after 23:59 | Dropped, no log | A dose past midnight is not missed. |
| TC-149 | reconcile rollback | 3rd insert throws | No logs, date unchanged, a retry works | All or nothing: the date moves only if every insert succeeded. |
| TC-150 | reconcile | clock 22:30 local, but already the next day in UTC | Range ends at the local yesterday | The injected time zone decides what today is. |
| TC-151 | factory | no `newId` | Throw at creation | Ids are always supplied by the caller. |

### Services - reconcile hook

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-152 | hook order | create, update, pause, and delete with a reconciler | `reconcileInTransaction()` is called, then the write | Past days are filled before the medication is changed. |
| TC-153 | hook rollback | real reconciler, then a schedule insert throws | Missed logs and `last_reconciled_date` rolled back, existing medication kept | A failed mutation also undoes the reconcile, because they share one transaction. |
| TC-154 | hook abort | `reconcileInTransaction()` throws | No medication or schedule row | A failed reconcile aborts the mutation. |
| TC-155 | hook validation | bad name, unknown field, non-boolean `isActive`; then a missing id | Reconcile is not called; then it is called once | Checks that run before the transaction leave the database alone. Checks inside it still start with reconcile. |

### Notifications - channel

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-156 | ensureReminderChannel | Android | Channel `reminders` created with name "Medication reminders", importance HIGH (6), lockscreenVisibility PRIVATE (2) | The lock-screen hides the body by default, matching the privacy rule. |
| TC-157 | ensureReminderChannel | iOS or any non-Android platform | `setNotificationChannelAsync` is not called | Channels are an Android API, so other platforms are a no-op. |
| TC-158 | ensureReminderChannel | Android, called twice | `setNotificationChannelAsync` is called twice with the same arguments | Creating the channel is idempotent; the Expo API is safe to repeat. |

### Notifications - permissions

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-159 | requestNotificationPermission | Android, permission not granted | `setNotificationChannelAsync` runs before `requestPermissionsAsync` | The channel must exist before the Android 13+ permission prompt. |
| TC-160 | requestNotificationPermission | Already granted | Channel is still ensured; `requestPermissionsAsync` is not called; status stays granted | A second visit must not re-prompt. |
| TC-161 | requestNotificationPermission | Status is denied | `requestPermissionsAsync` is called and the returned status is used | The denied path still requests, then reports the new status. |
| TC-162 | getReminderPermissionStatus | Android API 30 | exactAlarm is `not-required`; `getExactAlarmPermissionsAsync` is not called | Exact alarms are always allowed below Android 12. |
| TC-163 | getReminderPermissionStatus | iOS | exactAlarm is `not-required` | Exact-alarm permission is Android-only. |
| TC-164 | requestExactAlarmPermission | Android 31+, exactAlarm denied | `requestExactAlarmPermissionsAsync` is called, then the new status is returned | The settings screen is opened only when the permission is required and missing. |
| TC-165 | requestExactAlarmPermission | Android 31+, exactAlarm granted | `requestExactAlarmPermissionsAsync` is not called | Already-allowed exact alarms are left alone. |
| TC-166 | getReminderPermissionStatus | Android 31+, `getExactAlarmPermissionsAsync` is undefined | exactAlarm is `not-required` and no throw | The helper tolerates an older or incomplete notifications module. |
| TC-167 | getReminderPermissionStatus | Notification status `undetermined` / `granted` / `denied` | Mapped to the same three strings | Status values stay in a small, documented set. |
| TC-168 | requestExactAlarmPermission | Android API 30 | `requestExactAlarmPermissionsAsync` is not called; exactAlarm stays `not-required` | The request is skipped when exact alarms are not required. |
### Notifications - alarm plan

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-169 | buildAlarmPlan | No schedules | Empty plan | Nothing to remind about means nothing to schedule. |
| TC-170 | buildAlarmPlan | One fixed medication at 08:00 | One `daily` alarm `dose-08:00`, title "Medication reminder", channel `reminders`, delivery `alarmClock`, trigger daily 08:00, `data.medicationIds` | Fixes the shape that the sync step passes to expo-notifications. |
| TC-171 | buildAlarmPlan | Two medications at 08:00 and one at 20:00 | Two alarms (`dose-08:00`, `dose-20:00`) sorted by time; names sorted inside the body | Medications that share a time share one grouped alarm. |
| TC-172 | buildAlarmPlan | Interval medication with a fixed medication at the same time | Only dose 1 time `dose-08:00`, shared with the fixed medication; no daily alarm for doses 2+ | Interval doses 2+ are never daily alarms. |
| TC-173 | buildAlarmPlan | `showMedNames` off (default) / on | Generic body "Time to take your medication." / body lists names and dosage; title generic in both | Lock-screen text is generic unless `show_med_name_on_lock_screen` is on. |
| TC-174 | buildAlarmPlan | Times 00:00 and 23:59 | Triggers hour 0 minute 0 / hour 23 minute 59; ids `dose-00:00`, `dose-23:59` | Boundary values of the day. |
| TC-175 | buildAlarmPlan | Default channel / `channelId` override | All alarms use `reminders` and `alarmClock` / the override | Every alarm is delivered as an exact alarm on the reminder channel. |
| TC-176 | buildAlarmPlan | Time `8:00`; `now` undefined, 'now', NaN, invalid Date; missing or empty `timeZone` | Throw (Invalid time key / Invalid now / timeZone is required) | Bad input fails loudly instead of scheduling a wrong alarm. |
| TC-177 | buildIntervalOneShots | Dose 1 taken at 08:10, interval 360, now 08:15 | One one-shot `dose-m-2-2026-12-01-2` at 14:10 | A taken dose chains from `taken_at` + interval. |
| TC-178 | buildIntervalOneShots | Dose 1 skipped (due 08:00), interval 360 | One-shot at 14:00 | A skipped dose chains from its due time + interval. |
| TC-179 | buildIntervalOneShots | Dose 1 not logged | No one-shot | Later doses stay pending until the previous dose is logged. |
| TC-180 | buildIntervalOneShots | Doses 1-2 logged; then all 3 logged | Only dose 3 at 20:00; then none | Only the next unlogged dose gets a one-shot. |
| TC-181 | buildIntervalOneShots | now = due - 1 ms / due / due + 1 ms | Kept / dropped / dropped | A reminder must be strictly in the future. |
| TC-182 | buildIntervalOneShots | Next dose due 23:59 / 00:00 | Kept at 23:59 / dropped | End-of-day rule matches Today and reconciliation. |
| TC-183 | buildIntervalOneShots | `effective_from` after dose 1 / equal to dose 1 | None / one-shot kept | Effective-From Rule: the day is skipped when dose 1 is earlier. |
| TC-184 | buildIntervalOneShots | Fixed schedule; logs of another medication or another date | No one-shots | Only the schedule's own logs for today count. |
| TC-185 | buildIntervalOneShots | now 22:30 Toronto (already the next day in UTC) | Id and trigger use the local date 2026-12-01 | The injected time zone decides what today is. |
| TC-186 | buildIntervalOneShots | `showMedNames` off / on | Generic body / "Time to take: Tylenol 500 mg" | One-shots follow the same lock-screen rule as daily alarms. |
| TC-187 | buildIntervalOneShots | Spring-forward day, dose 1 taken 01:30, interval 60 | Trigger = taken_at + 60 minutes = 03:30 local | Due times are absolute instants, so DST is handled. |
| TC-188 | buildAlarmPlan | Fixed and interval medications with dose 1 logged | Daily alarms by time, then one-shots by due time; all ids unique | Defines the order and uniqueness the sync step diffs on. |
| TC-189 | buildAlarmPlan | Frozen input; `now` as Date and as number | No mutation; same result | The plan is a pure function of its arguments. |
| TC-190 | dailyAlarmId, oneShotAlarmId | `08:00`; `m-2`, 2026-12-01, 3 | `dose-08:00`; `dose-m-2-2026-12-01-3` | Identifier formats from the architecture doc. |
### Notifications - schedule service

| ID | Area | Input | Expected | Description |
|----|------|-------|----------|-------------|
| TC-191 | resyncAll | Empty plan; stale `dose-08:00` and one-shot on the device | Both cancelled, nothing scheduled, channel not touched | Alarms of deleted or paused medications do not stay on the phone. |
| TC-192 | resyncAll | One fixed medication, nothing on the device | One `scheduleNotificationAsync` with identifier, title, body, `data.medicationIds`, trigger `daily` + `channelId` + `delivery: 'alarmClock'`; channel set first | Maps the plan to the expo-notifications request shape. |
| TC-193 | resyncAll | Run twice with the same data | Second run has no cancel, schedule or channel call; all ids reported as unchanged | Idempotent: restarting the app does no work. |
| TC-194 | resyncAll | Time changed 08:00 to 09:30 | `dose-08:00` cancelled, `dose-09:30` scheduled | A moved reminder replaces the old one. |
| TC-195 | resyncAll | Dosage edited with names shown; second medication added at the same time | Same identifier cancelled and scheduled again; body and `medicationIds` updated | Compare title, body, channel, delivery, trigger and medication ids, not just the identifier. |
| TC-196 | resyncAll | Foreign ids (`reminder-legacy`, `spike-S2`, `dosage-note`) next to a stale `dose-07:00` | Only `dose-07:00` cancelled | Only identifiers that start with `dose-` belong to us. |
| TC-197 | resyncAll | `show_med_name_on_lock_screen` 0, then 1, then 0 | Body generic, then names and dosage, then generic again | The setting is read on every run and passed to the plan. |
| TC-198 | resyncAll | Interval medication, dose 1 taken 08:10, interval 360 | One-shot `dose-{id}-{date}-2` scheduled with a `date` trigger at 14:10; `dose-08:00` unchanged | Logging a dose adds the next interval reminder. |
| TC-199 | resyncAll | Dose 2 logged at 14:12 | Dose 2 one-shot cancelled, dose 3 one-shot scheduled at 20:12 | The one-shot moves on with each logged dose. |
| TC-200 | resyncAll | Platform is iOS | `skipped: true`; no read, cancel or schedule call | Alarms and channels are Android only in v1.0. |
| TC-201 | resyncAll | Two calls started at once | One schedule call; second call reports the alarm as unchanged | Calls are queued, so an alarm is never scheduled twice. |
| TC-202 | resyncAll | `scheduleNotificationAsync` rejects once | `resyncAll` rejects; the next run schedules the alarm | The service reports failure and the next resync repairs it. |
| TC-203 | medicationService hook | Create with a scheduler | `resyncAll` called once, after COMMIT, not in a transaction, rows already visible | Alarms are built from committed data. |
| TC-204 | medicationService hook | Create, pause, resume, change time, delete with a real scheduler | Device alarms: `dose-08:00`, none, `dose-08:00`, `dose-09:00`, none | Every mutation keeps the phone in step with the database. |
| TC-205 | medicationService hook | `resyncAll` rejects | Mutation resolves with its rows saved; `onResyncError` called once with the error | A resync failure never fails or rolls back the mutation. |
| TC-206 | medicationService hook | Blank name; delete of a missing id | Reject; `resyncAll` not called; nothing saved | A failed mutation does not trigger a resync. |
| TC-207 | runStartupSync | Reconciler and scheduler succeed | `reconcile` then `resyncAll`; the resync result is returned | Past days are filled before alarms are rebuilt. |
| TC-208 | runStartupSync | `reconcile` rejects | `onError('reconcile', error)`; `resyncAll` still runs | A reconcile failure does not leave the phone without alarms. |
| TC-209 | runStartupSync | `resyncAll` rejects | `onError('resync', error)`; resolves to `null`, no throw | App start never crashes because of alarms. |

### Services - transactions

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-210 | test adapter transaction | Nested transaction rejects, then a new transaction starts | The next transaction commits normally; no transaction is left open | A rejected nesting attempt does not poison the connection. |
| TC-211 | doseReconciler | Count `db.transaction` calls for `reconcile()` and `reconcileInTransaction()` | `reconcile()` opens exactly one; `reconcileInTransaction()` opens none | Only the app-start entry point owns a transaction. |
| TC-212 | doseReconciler | `reconcileInTransaction()` inside a caller transaction that throws, then one that commits | Throw: no logs, date unchanged. Commit: 3 missed logs and the date moves to yesterday | Reconcile commits or rolls back together with the caller. |
| TC-213 | medicationService hook | Real reconciler on the strict adapter; create, update, pause, delete | All resolve; the new medication and 3 missed logs commit together | Regression for "cannot start a transaction within a transaction". |
| TC-214 | medicationService hook | App wiring (real reconciler, scheduler, service) on the strict adapter; create | Resolves; `dose-08:00` on the device; `onResyncError` not called; date is yesterday | The device flow works end to end. |

### DB adapter - transaction queue

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-215 | createExpoAdapter transaction | Two transactions started at the same time on a database that rejects overlap | Both resolve; the second starts after the first ends | App start and a user save cannot collide. |
| TC-216 | createExpoAdapter transaction | The first queued transaction fails | It rejects; the one behind it still runs | One failure does not block the queue. |
| TC-217 | createExpoAdapter transaction | A transaction started inside another one (fake timers) | Rejects with "Timed out after N ms ..." instead of hanging; the next transaction works | A nested call fails loudly and the queue recovers. |

### Notifications - permission banner

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-218 | getReminderBanner | Both granted; status `null` or `undefined` | `{ kind: 'none' }` | No banner when healthy or not read yet. |
| TC-219 | getReminderBanner | Notifications `undetermined` / `denied` | `notifications-off`; action request / open settings | One banner; the prompt can still be shown only when undetermined. |
| TC-220 | getReminderBanner | Notifications granted, exact alarm `denied` | `exact-alarm-off`, "Exact alarm not allowed. Reminders may arrive late." | Matches the PRD wording. |
| TC-221 | getReminderBanner | Notifications off and exact alarm denied | Only `notifications-off` | At most one banner, in the UX order. |
| TC-222 | getReminderBanner | Exact alarm `not-required` | `{ kind: 'none' }` | iOS and Android 11 or lower never show it. |

### Notifications - foreground handler

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-223 | foreground handler | A reminder arrives while the app is open | Banner and list shown, sound on, badge off | Reminders are not hidden while the app is open. |
| TC-224 | installForegroundHandler | Install with a fake notifications module | `setNotificationHandler` called once with the handler | The handler is registered exactly once. |

### Notifications - notification tap

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-225 | notification open handler | Tap on a `dose-` reminder with `medicationIds` | `onOpenToday({ target: 'today', medicationIds })` once | A tap opens Today for the right medications. |
| TC-226 | notification open handler | Foreign id, non-default action, `null`, `{}`; missing or bad `medicationIds` | Ignored; bad ids give `[]` or only the strings | Only our plain taps count; bad data never throws. |
| TC-227 | attachNotificationOpen | Same tap seen by the listener and the cold-start read | `onOpenToday` once | No double navigation at cold start. |
| TC-228 | attachNotificationOpen | Cold-start tap, a later tap, then detach | First read and cleared; later tap opens again; none after detach | The cold-start response is consumed once. |
| TC-229 | attachNotificationOpen | No cold-start tap; the read throws | Nothing opens or is cleared; a warning, no throw | A failed read never breaks app start. |

### App - startup runtime

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-230 | createAppRuntime.start | Normal start | Order: permissions, reconcile, resync; status and result reported | One start path for the app. |
| TC-231 | createAppRuntime.start | Permission read and reconcile both fail | Both reported to `onError`; resync still runs; start resolves | A failing step never blocks the next one. |
| TC-232 | createAppRuntime.refresh | Foreground refresh | Permissions read, then resync; no reconcile | Covers returning from the exact-alarm settings screen. |
| TC-233 | createAppRuntime.refresh | Three calls while one is running | The two waiting calls share one follow-up run; never two resyncs at once | Refreshes never overlap and are not piled up. |
| TC-234 | createAppRuntime | `refresh` called while `start` is reconciling | Refresh waits until start ends | Startup and foreground work never overlap. |
| TC-235 | createAppRuntime.refresh | `resyncAll` rejects once | Reported as `resync`; refresh resolves; the next refresh works | A resync failure never breaks the app. |
| TC-236 | handleBannerAction | `request-notifications`, `request-exact-alarm`, `open-settings` | The matching call, new status reported, then a refresh | Banner buttons do what they say and re-check. |
| TC-237 | handleBannerAction | Unknown action; `openSettings` rejects | Unknown: nothing. Failure: reported as `action`, refresh still runs | Bad input and failures stay contained. |

### App - foreground return

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-238 | attachAppStateRefresh | `background` then `active`, starting active | No refresh on `background`; one refresh on `active` | Refresh when the user comes back. |
| TC-239 | attachAppStateRefresh | `active` while active; inactive and background moves | No refresh until a real return to `active` | A permission dialog or a duplicate event does not trigger a refresh. |
| TC-240 | attachAppStateRefresh | Start in `background`; refresh rejects; detach | First `active` refreshes; failure only logged; detach removes the listener | No leaks and no unhandled rejections. |

### App - wiring

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-241 | createAppServices + start | Saved medication, device alarms lost | `dose-08:00` is scheduled again; permission status reported; no errors | Start repairs the phone from the database. |
| TC-242 | createAppServices | `start()` and a user save at the same time on a database that rejects overlapping transactions | Both succeed; one medication; `dose-08:00` scheduled; no errors | Regression for overlapping transactions on a device. |

### Forms - medication form validation

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-243 | validateMedicationForm | Fixed form, name "Aspirin", one time `08:00` | `valid: true`, no errors | A fixed form with a name and one valid time is valid. |
| TC-244 | validateMedicationForm | Interval form, doses per day 3, interval 4 h, first-dose time `08:00` | `valid: true`, no errors | An interval form with valid doses per day, interval hours, and one first-dose time is valid. |
| TC-245 | validateMedicationForm | Name "" / "   " (also no times) | "Name is required"; the spaces-only case also reports "A fixed medication needs at least one time" | A blank or spaces-only name is rejected, and other errors are still collected. |
| TC-246 | validateMedicationForm | Schedule type missing / "weekly" | "Schedule is required" / "Schedule type must be fixed or interval" | A missing or unknown schedule type is rejected. |
| TC-247 | validateMedicationForm | Fixed, no times / times `08:00`, `20:00`, `08:00` | "A fixed medication needs at least one time" / "Duplicate times are not allowed" | A fixed schedule needs at least one time, and duplicate times are rejected. |
| TC-248 | validateMedicationForm | Fixed, time "8:00" | "Invalid time key: expected HH:MM" | A time that is not zero-padded HH:MM is rejected. |
| TC-249 | validateMedicationForm | Interval, no first-dose time / two times | "An interval medication needs exactly one first-dose time" | An interval schedule needs exactly one first-dose time. |
| TC-250 | validateMedicationForm | Interval, doses per day 1 / 13 / 2.5 / 2 / 12 | Error "Doses per day must be a whole number between 2 and 12" for 1, 13, 2.5; valid for 2 and 12 | Doses per day must be a whole number from 2 to 12. |
| TC-251 | validateMedicationForm | Interval, interval hours 0 / 13 / 1 / 12 | Error "Interval must be a whole number of hours between 1 and 12" for 0 and 13; valid for 1 and 12 | Interval hours must be a whole number from 1 to 12. |
| TC-252 | validateMedicationForm | Fixed form that still holds interval field values | `valid: true`, no errors | Leftover interval fields are ignored when the schedule is fixed. |
| TC-253 | getFitBeforeMidnightMessage | Interval values whose planned doses all fit before midnight | `null` | No warning when every planned dose fits before midnight. |
| TC-254 | getFitBeforeMidnightMessage | Interval values whose later doses pass 23:59 | "Only 2 of 3 doses fit before midnight." | Warns how many doses fit when later doses pass 23:59. |
| TC-255 | getFitBeforeMidnightMessage | A planned dose exactly at 23:59 | `null` | A dose exactly at 23:59 still counts as fitting. |
| TC-256 | getFitBeforeMidnightMessage | First-dose time empty; doses per day 1; interval hours 0 | `null` | No warning when the interval inputs are not valid yet. |
| TC-257 | getFirstReminderLabel | A time later today | "First reminder: today at 6:00 PM" | A time later today is labeled as today, in 12-hour format. |
| TC-258 | getFirstReminderLabel | A time that already passed today | "First reminder: tomorrow at 8:00 AM" | A time that already passed today is labeled as tomorrow. |
| TC-259 | getFirstReminderLabel | A time exactly equal to now | "First reminder: today at 8:00 AM" | A time exactly equal to now has not passed yet, so it is labeled as today. |
| TC-260 | getFirstReminderLabel | Several fixed times, some already passed | "First reminder: today at 12:00 PM" | With several fixed times, the label uses the next upcoming time. |
| TC-261 | getFirstReminderLabel | Every fixed time has passed | "First reminder: tomorrow at 8:00 AM" | When every fixed time has passed, tomorrow uses the earliest time. |
| TC-262 | getFirstReminderLabel | Spring-forward day, time 02:30, now 03:10 | "First reminder: today at 2:30 AM" | On the spring-forward day, a skipped 02:30 is still today when now is 03:10. |
| TC-263 | getFirstReminderLabel | No times; time "8:00" | `null` | No label when there is no valid time to label. |

### Medications - list items

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-264 | formatClockTime | `00:00` / `08:00` / `12:00` / `20:05` | "12:00 AM" / "8:00 AM" / "12:00 PM" / "8:05 PM" | 24-hour HH:MM becomes a 12-hour clock time with AM or PM. |
| TC-265 | formatScheduleSummary | Fixed medication with one time | "8:00 AM daily" | One fixed time is shown with "daily". |
| TC-266 | formatScheduleSummary | Fixed medication with several times, out of order | "8:00 AM, 8:00 PM" | Several fixed times are listed in time order, separated by commas. |
| TC-267 | formatScheduleSummary | Interval medication, 4 h, 3 doses | "Every 4 h from 8:00 AM, 3 doses" | An interval schedule shows the interval, the first-dose time, and the doses per day. |
| TC-268 | formatScheduleSummary | Interval of 90 minutes | "Every 90 min from 8:00 AM, 2 doses" | An interval that is not whole hours is shown in minutes. |
| TC-269 | formatScheduleSummary | Medication with no schedule rows | "" | A medication with no schedule rows has an empty summary. |
| TC-270 | toMedicationListItem | Medication with schedules | id, name, dosage, form, schedule summary, `isActive: true` | Maps a medication with schedules to the fields one list card shows. |
| TC-271 | toMedicationListItem | Paused medication without dosage | `isActive: false`, `dosage: null` | A paused medication is marked inactive, and a missing dosage becomes null. |

### Services - medication list and lookup

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-272 | medicationService | `listMedications()` with active, paused, and deleted medications | Non-deleted medications by name, paused included, each with its schedules | The Medications list shows paused medications too, but not deleted ones. |
| TC-286 | medicationService.getMedication | Existing id | The medication with its schedule rows | The edit form can load one medication. |
| TC-287 | medicationService.getMedication | Unknown id | `null` | An unknown id is reported as not found. |
| TC-288 | medicationService.getMedication | Id of a deleted medication | `null` | A deleted medication is reported as not found. |

### Forms - form state

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-273 | form state helpers | `createEmptyFormState()` | Fixed times, no times, no interval values | An empty form starts as fixed times with no times and no suggested interval values. |
| TC-274 | form state helpers | `addTime(["20:00"], "08:00")`, then add `08:00` again | `["08:00", "20:00"]`; duplicate ignored; original list unchanged | addTime keeps times in order, ignores a duplicate, and does not change the old list. |
| TC-275 | form state helpers | `removeTime` with a present time / an absent time | Only that time removed / list unchanged | removeTime drops one time and leaves the others. |
| TC-276 | toFormValues | Doses per day " 3 ", interval hours "" | 3 / missing | Number text becomes numbers, and blank text becomes missing. |
| TC-277 | toFormValues | Doses per day "2.5"; interval hours "abc" | Validation errors on those fields | Text that is not a whole number fails validation instead of being fixed silently. |
| TC-278 | toCreateMedicationInput | Valid fixed form | Trimmed text, empty fields as `null`, sorted times, no interval fields | A fixed form becomes a medication with trimmed text, empty fields as null, sorted times, and no interval fields. |
| TC-279 | toCreateMedicationInput | Valid interval form | Doses per day, interval in minutes, one first-dose time | An interval form becomes doses per day, interval in minutes, and one first-dose time. |
| TC-280 | add form state with the real medicationService | Valid fixed form state | `createMedication` accepts it; listed with its times | A valid fixed form is accepted by createMedication and listed with its times. |
| TC-281 | add form state with the real medicationService | Valid interval form state | `createMedication` accepts it with one anchor row | A valid interval form is accepted by createMedication with one anchor row. |
| TC-282 | switchScheduleType | Switch to interval, then back to fixed | Interval keeps only the earliest time; switching back keeps the list | Switching to interval keeps only the earliest time, and switching back keeps the list. |
| TC-283 | toFormState (stored medication -> form state) | Stored fixed medication | Sorted times, empty text for missing fields | A fixed medication becomes form state with sorted times and empty text for missing fields. |
| TC-284 | toFormState (stored medication -> form state) | Stored interval medication | Doses per day and interval in hours (minutes / 60) | An interval medication shows doses per day and the interval in hours. |
| TC-285 | toFormState (stored medication -> form state) | Fixed and interval medications | Round trip equals the stored values | toFormState is the inverse of toCreateMedicationInput for fixed and interval medications. |
| TC-289 | edit form state with the real medicationService | Edit a fixed medication without changing its time | Unchanged time row kept; paused state kept | Editing a fixed medication keeps the unchanged time row and the paused state. |
| TC-290 | edit form state with the real medicationService | Edit the interval hours | New minutes stored; exactly one schedule row | Editing the interval hours stores new minutes and keeps exactly one schedule row. |
| TC-291 | edit form state with the real medicationService | Switch an interval medication to fixed | Doses per day and interval cleared | Switching an interval medication to fixed clears doses per day and the interval. |

### Notifications - first-save permission

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-292 | shouldAskPermissionOnSave | Not asked yet, status undetermined | `true` | Asks on the first save when the permission was never asked and is undetermined. |
| TC-293 | shouldAskPermissionOnSave | First-save step already recorded, status undetermined | `false` | Never asks again once the first-save step has been recorded. |
| TC-294 | shouldAskPermissionOnSave | Not asked yet, status granted / denied | `false` | Does not ask when the answer is already granted or denied. |
| TC-295 | getExactAlarmExplainer | Notifications granted, exact alarm denied | Explainer with "Allow exact alarms" action | Explains exact alarms when notifications are on but exact alarms are not allowed. |
| TC-296 | getExactAlarmExplainer | Exact alarm granted / not required; notifications denied; `null` | `null` | Shows no explainer when exact alarms are fine, not required, or notifications are off. |
| TC-297 | createFirstSavePermission.run | First save, permission undetermined, user allows | Prompt once; asked-at stored; status granted; no explainer | The first save asks once, stores the time, and reports the new status. |
| TC-298 | createFirstSavePermission.run | A later save while still undetermined | `null`; prompt still called only once | A later save does nothing, even if the permission is still undetermined. |
| TC-299 | createFirstSavePermission.run | First save when notifications are already denied | No prompt; asked-at stored; status denied | A first save when notifications are already denied records the step without prompting. |
| TC-300 | createFirstSavePermission.run | User allows notifications, exact alarms off | Result carries the exact-alarm explainer | When the user allows notifications but exact alarms are off, the result carries the explainer. |
| TC-301 | createFirstSavePermission.run | User denies the prompt, then saves again | Denied recorded; second save returns `null`; prompt once | When the user denies the prompt, the answer is recorded and the user is not asked again. |
| TC-302 | app wiring: first-save permission | `createAppServices` first-save step | Explainer returned; asked-at written to the app settings row | createAppServices exposes a first-save step that uses the app's own settings row. |

### Settings - status rows and guide

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-303 | getPermissionRows | Status not read yet | Both rows "Checking..." with no action | Before the status is read, both rows say Checking and offer no action. |
| TC-304 | getPermissionRows | Notifications granted / undetermined / denied | "On" / "Not asked yet" with "Turn on notifications" / "Off" with "Open settings" | The notifications row shows On, Not asked yet, or Off with the matching action. |
| TC-305 | getPermissionRows | Exact alarm granted / denied / not required | "Allowed" / "Not allowed" with "Allow exact alarms" / "Not needed on this phone" | The exact alarm row shows Allowed, Not allowed with an action, or Not needed. |
| TC-306 | getReminderGuide | Notifications or exact alarms off / on / unknown | Off steps "fix", on steps "ok", unknown "check"; battery, Do Not Disturb, and clock steps always "check" | The notification and exact alarm steps follow the status; the other steps are always check. |
| TC-307 | getReminderGuide | Any status | Steps in order: notifications, exact-alarm, battery, do-not-disturb, clock; each with text | The guide has the five steps in a fixed order, each with text. |

### Settings - Reduce Motion

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-308 | resolveReduceMotion | No override / override set | OS value / override value | With no override the OS setting is used, and an override wins over the OS. |
| TC-309 | overrideForToggle | Toggle differs from OS / matches OS | Override true or false / `null` | A toggle that differs from the OS becomes an override, one that matches the OS clears it. |
| TC-310 | createReduceMotionSettings | Fresh database | Override `null` | A fresh database has no override, so the app follows the OS. |
| TC-311 | createReduceMotionSettings | Turn Reduce Motion on while the OS has it off | `reduce_motion_override` = 1 | Turning Reduce Motion on while the OS has it off is stored and read back as true. |
| TC-312 | createReduceMotionSettings | Turn it back to the OS value | `reduce_motion_override` = `null` | Turning it back to the OS value clears the override in the database. |
| TC-313 | app wiring: reduce motion | `createAppServices` reduce-motion store | Writes the app's own settings row | createAppServices exposes a reduce-motion store that uses the app's own settings row. |

### Content - safety notice and privacy policy

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-314 | safety notice text | Onboarding notice content | Disclaimer equals the PRD disclaimer; cards "Not a medical device" and "Stored only on this device" | The disclaimer is exactly the PRD disclaimer, and both onboarding cards are present. |
| TC-315 | privacy policy text | `toPrivacyMarkdown(PRIVACY_POLICY)` | Same text as `docs/privacy-policy.md` | The policy shown in the app is the same text as docs/privacy-policy.md. |
| TC-316 | privacy policy text | Policy text | Required headings present; mentions `android:allowBackup` and `POST_NOTIFICATIONS`; no em dash | The policy covers the real app behavior and uses no em dash. |

### Domain - Today view

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-317 | buildTodayView | No schedules and no logs | `status: "empty"`, no groups | No schedules and no logs gives the empty state. |
| TC-318 | buildTodayView | Fixed dose before its scheduled time | Item `upcoming`, day `on-track` | A fixed dose before its time is upcoming and the day is on track. |
| TC-319 | buildTodayView | Now at the scheduled time and 59 minutes later | Item and day `due-now` | From the scheduled time until 60 minutes later the dose is due now. |
| TC-320 | buildTodayView | Now 60 minutes after the scheduled time | Item and day `overdue` | From 60 minutes after the scheduled time the dose is overdue. |
| TC-321 | buildTodayView | Every dose logged | Item keeps `taken` with log id and taken time; day `all-done` | A logged dose keeps its status, and the day is all done when every dose is logged. |
| TC-322 | buildTodayView | Doses at `08:00` and `20:00` | Groups in time order, items grouped by time | Doses are grouped by time, and times are in order. |
| TC-323 | buildTodayView | Interval medication, nothing logged | Dose 1 upcoming; doses 2 and 3 pending after the previous dose | Later interval doses stay pending until the previous dose is logged. |
| TC-324 | buildTodayView | Interval medication, dose 1 taken at 08:10 | Dose 2 at `12:10` upcoming; dose 3 at `16:10` pending after dose 2 | After dose 1 is logged, dose 2 is no longer pending and dose 3 still waits for dose 2. |
| TC-325 | buildTodayView | Slot before the schedule `effective_from` | Empty view | A slot before the schedule effective time is not on Today. |
| TC-326 | buildTodayView | Today's log whose schedule is no longer active | Log shown with its snapshots | Today's log stays on Today even when its schedule is no longer active. |

### Repositories - dose log notes

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-327 | doseLogRepository | `updateNote` on an existing taken log | 1 row changed; note and `updated_at` stored; status, `taken_at`, `created_at` kept | updateNote stores the note and updated_at, and keeps status and taken_at. |
| TC-328 | doseLogRepository | `updateNote` with `null`; missing id | Note cleared / 0 rows changed | updateNote with null clears the note, and a missing id changes nothing. |

### Services - check-in

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-329 | checkInService | Take a due dose | Taken log at now with name and dosage snapshots, date, time, tz; one log | Take saves a taken log at the current time with the medication name and dosage snapshots. |
| TC-330 | checkInService | Take a slot that is already logged | Rejected; still one log | Take on a slot that is already logged is rejected and adds no second log. |
| TC-331 | checkInService | Skip a dose | Skipped log, `taken_at` null, snapshots stored | Skip saves a skipped log with no taken time and the medication snapshots. |
| TC-332 | checkInService | Interval dose 2 before dose 1; then dose 1 taken at 08:30 and dose 2 skipped | Dose 2 rejected before dose 1; dose 2 log keeps dose index 2 and chained time `12:30` | An interval dose 2 cannot be logged before dose 1, and its log keeps the dose index and the chained due time. |
| TC-333 | checkInService | Undo today's log, then log again | Log hard-deleted; slot can be logged again | Undo hard-deletes today's log, and the slot can be logged again. |
| TC-334 | checkInService | Clear record on today's skipped log | Log hard-deleted | Clear record hard-deletes today's skipped log. |
| TC-335 | checkInService | Undo or Clear record on a past log or missing log | Rejected; past log kept | Undo and Clear record reject a past log or a missing log and keep the past log. |
| TC-336 | checkInService | Switch today's Taken log to Skipped | `skipped`, `taken_at` null, `created_at` kept | Switching today's Taken log to Skipped clears taken_at. |
| TC-337 | checkInService | Switch Skipped to Taken; set Taken on a taken log | `taken_at` = now; unchanged taken log keeps its time | Switching today's Skipped log to Taken sets taken_at to now, and a taken log stays as it is. |
| TC-338 | checkInService | setStatus with missed or unknown status, a past log, a missing log | Rejected; logs unchanged | setStatus rejects missed or unknown status, a past log, and a missing log. |
| TC-339 | checkInService | Edit the taken time of today's taken log | `taken_at` changed; scheduled time kept | Editing the dose time of today's taken log changes taken_at and keeps the scheduled time. |
| TC-340 | checkInService | Edit time on a skipped log, another day, future time, invalid time, past log | Rejected; taken time unchanged | Editing the dose time rejects a skipped log, a time on another day, a future time, an invalid time, and a past log. |
| TC-341 | checkInService | Note with spaces; empty note; empty again | Trimmed note; note cleared | Updating the note trims it, an empty note clears it, and status and taken_at stay. |
| TC-342 | checkInService | Take dose 1 of an interval medication | One-shot `dose-m-2-2026-12-15-2` at taken time + interval | Taking dose 1 of an interval medication schedules the next dose one-shot alarm. |
| TC-343 | checkInService | Undo dose 1 | Dose 2 one-shot removed | Undo of dose 1 removes the dose 2 one-shot alarm again. |
| TC-344 | checkInService | Skip dose 1, then Clear record | Dose 2 one-shot from dose 1 due time + interval; then removed | Skip of dose 1 schedules dose 2 from dose 1's due time, and Clear record removes it. |
| TC-345 | checkInService | Edit dose 1 taken time; switch dose 1 to Skipped; switch back | Dose 2 alarm moves with the change | Editing dose 1's taken time moves the dose 2 alarm, and switching dose 1 to Skipped moves it to due time + interval. |
| TC-346 | checkInService | A check-in change | Reconcile inside the transaction before the write; resync after commit | Reconcile runs inside the same transaction before the log is written, and resync runs after the commit. |
| TC-347 | checkInService | Resync throws after a check-in | No throw; log saved; error reported | A resync failure is reported and the check-in still succeeds with its log saved. |
| TC-348 | checkInService | Rejected change; reconcile fails | No resync; failed reconcile rolls back the new log | No resync when the change is rejected, and a failed reconcile rolls back the new log. |
| TC-349 | checkInService | Note change on an interval dose | Alarms resynced; next dose alarm unchanged | A note change on an interval dose resyncs alarms but does not move the next dose. |
| TC-350 | checkInService | Next interval dose would fall after 23:59 | No one-shot scheduled | When the next interval dose would fall after 23:59 it is dropped, so no one-shot is scheduled. |
| TC-364 | checkInService | `getToday()` with no medications | Empty view, `hasMedications: false` | getToday with no medications returns the empty view and hasMedications false. |
| TC-365 | checkInService | `getToday()` with active schedules | Groups by time, day status for now, `hasMedications: true` | getToday returns today's active schedules grouped by time, with the day status for now. |
| TC-366 | checkInService | `getToday()` after Take | Dose taken, day all done | getToday shows a dose as taken after Take. |
| TC-367 | checkInService | `getToday()` with only a paused medication | `hasMedications: true`, no groups | A paused medication still counts as a medication, but its doses are not on Today. |

### Today - screen model

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-351 | Today status pill and date | Day status empty / on-track / due-now / overdue / all-done | "Today" / "On Track" / "Due Now" / "Overdue" / "All Done" | Each day status has its wireframe pill label. |
| TC-352 | Today status pill and date | `2026-11-26` / `2026-12-15` | "Thu, Nov 26" / "Tue, Dec 15" | The date under the pill reads like "Thu, Nov 26". |
| TC-353 | Today status pill and date | `08:00` / `13:30` / `20:00` / `22:15` | "8:00 AM · Morning" / "1:30 PM · Afternoon" / "8:00 PM · Evening" / "10:15 PM · Night" | A group title shows the 12-hour time and the part of the day. |
| TC-354 | Today dose cards | Due-now dose | Take enabled, no status text, no Overdue chip | A due-now dose shows an enabled Take button. |
| TC-355 | Today dose cards | Overdue dose | Take enabled, Overdue chip shown | An overdue dose shows the Overdue chip and an enabled Take button. |
| TC-356 | Today dose cards | Upcoming dose | No action, "Upcoming · 8:00 PM" | An upcoming dose shows "Upcoming" with its time and no Take button. |
| TC-357 | Today dose cards | Later interval dose still waiting | Take disabled, "Pending - after dose 1", "Dose 2" | A later interval dose shows "Pending - after dose N" with Take disabled. |
| TC-358 | Today dose cards | Taken dose / skipped dose | Check stamp / "Skipped" | A taken dose shows the check stamp, and a skipped dose shows "Skipped". |
| TC-359 | Today dose cards | No dosage; log of a removed schedule | Detail "Tablet"; tablet icon fallback; "5 ml · Syrup" when dosage exists | A card without dosage shows only the form, and a log of a removed schedule falls back to the tablet icon. |
| TC-360 | Today screen model | No medications | `mode: "empty"`, pill "Today" | No medications shows the empty screen. |
| TC-361 | Today screen model | Groups at 08:00 and 20:00 | `mode: "list"`, section titles, one card per dose, no celebration | Groups become sections with a title and one card per dose. |
| TC-362 | Today screen model | All doses logged | Celebration shown, "All doses logged today", pill "All Done" | All done shows the celebration with "All doses logged today". |
| TC-363 | Today screen model | Medications exist but nothing is on Today | `mode: "no-doses"`, no groups | Medications exist but no dose is on Today, so the list mode has no groups and is not the empty screen. |

### App - wiring

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-368 | app wiring | Save a medication, read Today, take the dose | Check-in service sees the medication; dose taken; one dose log | The wired check-in service reads Today from the same database the medication service writes. |

### Today - Undo snackbar and Log all as taken

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-369 | Undo snackbar text | Snackbar duration constant | 7000 ms | The snackbar stays visible for 7 seconds, inside the 6 to 8 second rule. |
| TC-370 | Undo snackbar text | One Take at 8:05 AM | "Taken at 8:05 AM · Edit time · Undo" | A single Take shows "Taken at 8:05 AM" with Edit time and Undo. |
| TC-371 | Undo snackbar text | Log all as taken, two doses | "2 doses taken at 8:05 AM · Undo" | "Log all as taken" shows "2 doses taken at 8:05 AM" with Undo only. |
| TC-372 | Undo snackbar text | Log all as taken, one dose | "1 dose taken at 8:05 PM · Undo" | "Log all as taken" with one dose says "1 dose taken". |
| TC-373 | Log all as taken selection | Group with mixed dose states | Only unlogged due-now and overdue doses | "Log all as taken" selects only unlogged due-now and overdue doses of the group. |
| TC-374 | Log all as taken selection | Loggable interval dose | Slot includes its dose index | A loggable interval dose is selected with its dose index. |
| TC-375 | Log all as taken selection | Group with / without a dose Take can log now | Shown / hidden | A group shows "Log all as taken" only when it has at least one dose Take can log now. |
| TC-376 | Log all as taken selection | Today screen with two groups | `showLogAll` true for the group with a loggable dose, false for the other | The Today screen model marks each group with showLogAll. |
| TC-377 | logAllAsTaken (Log all as taken) | Group with one unlogged dose and one already taken earlier | Only the unlogged dose logged at one shared time; earlier log kept | Logs the unlogged due-now doses of one time group at one shared time, and leaves doses already logged alone. |
| TC-378 | logAllAsTaken (Log all as taken) | Group with upcoming, skipped, and other-group doses | Only the loggable dose of that group logged | Does not log upcoming doses, skipped doses, or doses of other time groups. |
| TC-379 | logAllAsTaken (Log all as taken) | Group with nothing to log; invalid group time | Nothing saved / rejected | A group with nothing to log saves nothing, and an invalid group time is rejected. |
| TC-380 | logAllAsTaken (Log all as taken) | Interval dose 1 due, dose 2 pending | Dose 1 logged; dose 2 not logged | Logs a loggable interval dose, but not a later dose that is still pending after it. |
| TC-381 | logAllAsTaken (Log all as taken) | Later interval dose overdue in its own group | Overdue later dose logged; pending one not | A later interval dose that is overdue is logged by its own group, and a pending one in that group is not. |
| TC-382 | logAllAsTaken (Log all as taken) | Undo after Log all as taken | Only logs created by that action deleted | Undo of "Log all as taken" deletes only the logs that action created, even when a new interval dose follows one of them. |
| TC-383 | logAllAsTaken (Log all as taken) | undoLogAll with an id that is not today's record | Rejected; nothing deleted | undoLogAll deletes nothing when one of the ids is not today's record. |
| TC-384 | logAllAsTaken (Log all as taken) | Log all as taken | Reconcile inside one transaction; one resync after commit | logAllAsTaken runs reconcile inside one transaction and resyncs alarms once after the commit. |
| TC-385 | logAllAsTaken (Log all as taken) | Overdue group | Overdue doses logged | An overdue group is logged too, because Take stays available until midnight. |

### Dose action sheet

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-386 | Dose action sheet draft | Unlogged dose | Taken selected, current time, empty note, no Clear record, "Scheduled 8:00 AM" | An unlogged dose opens with Taken selected, the current time, an empty note, and no Clear record. |
| TC-387 | Dose action sheet draft | Taken dose | Taken selected, its taken time 7:50 AM, its note, Clear record shown | A taken dose opens with Taken selected, its taken time, and its note, and shows Clear record. |
| TC-388 | Dose action sheet draft | Skipped dose | Skipped selected, time hidden, Clear record shown | A skipped dose opens with Skipped selected and the time hidden, and shows Clear record. |
| TC-389 | Dose action sheet draft | Interval dose 2 | "Dose 2" label; slot keeps dose index 2 | An interval dose shows its dose number next to the name. |
| TC-390 | Dose action sheet draft | Choose Skipped, then Taken | Time hidden for Skipped; shown again for Taken | Choosing Skipped hides the intake time, and choosing Taken shows it again. |
| TC-391 | Dose action sheet draft | Choose Taken on a skipped dose; a time was picked earlier | Time starts at now; picked time kept | Choosing Taken on a skipped dose starts the time at now, unless a time was picked. |
| TC-392 | Dose action sheet draft | Pending interval dose | `canSave: false`, "Previous dose is not logged yet"; Save plan refused | A pending interval dose can open, but Save is blocked until the previous dose is logged. |
| TC-393 | Dose action sheet draft | Type "After lunch " | Draft keeps the text as typed | Typing a note keeps the text as typed in the draft. |
| TC-394 | Dose action sheet Save plan | Unlogged dose, Taken at the current time | Steps: take | Save on an unlogged dose with Taken at the current time only takes it. |
| TC-395 | Dose action sheet Save plan | Unlogged dose, Taken at an earlier time | Steps: take, then edit taken time | Save on an unlogged dose with an earlier time takes it, then edits the taken time. |
| TC-396 | Dose action sheet Save plan | Unlogged dose, Skipped, with a note | Steps: skip, then update note | Save on an unlogged dose with Skipped skips it, and a note is saved after the log exists. |
| TC-397 | Dose action sheet Save plan | Taken dose changed to Skipped | Steps: set status skipped | Save on a taken dose changed to Skipped sets Skipped, which clears the taken time. |
| TC-398 | Dose action sheet Save plan | Skipped dose changed to Taken at now / at an earlier time | Steps: set status taken / set status taken, then edit taken time | Save on a skipped dose changed to Taken sets Taken, then edits the time when it is not now. |
| TC-399 | Dose action sheet Save plan | Taken dose with changed time / unchanged | Steps: edit taken time / no steps | Save on a taken dose with a changed time edits the taken time, and an unchanged time saves nothing. |
| TC-400 | Dose action sheet Save plan | Intake time in the future | "Taken time cannot be in the future" | Save rejects a future intake time with a message and plans nothing. |
| TC-401 | Dose action sheet Save plan | Intake time no longer today, after midnight | "Taken time must be today" | Save rejects an intake time that is no longer today, for example after midnight. |
| TC-402 | Dose action sheet Save plan | Skipped dose whose hidden time is in the future | Saved as skipped | A skipped dose does not check the time, even when the hidden time would be in the future. |
| TC-403 | Dose action sheet Save plan | Note unchanged after trim / changed / blank | No steps / update note / update note to `null` | Save updates the note only when the trimmed note changed, and an empty note clears it. |
| TC-404 | Dose action sheet Save plan | Clear record on a logged dose / unlogged dose | Clear step / "This dose has no record to clear" | Clear record deletes the log of a logged dose and is not available for an unlogged dose. |
| TC-405 | Finding the dose for the sheet | Log id of the dose just taken / unknown id | Matching card / `null` | The snackbar Edit time finds the card of the dose that was just taken by its log id. |
| TC-406 | Finding the dose for the sheet | Slot after reload, including interval dose index | Matching card; wrong dose index gives `null` | After a reload, the same dose is found again by its slot, including the interval dose index. |
| TC-407 | checkInService getLog | `getLog` for today's log | Log with its note | getLog returns today's log with its note, so the dose sheet can show the saved note. |
| TC-408 | checkInService getLog | Missing log / log from another day | "Dose record not found" / "Only today's records can be changed" | getLog rejects a missing log and a log from another day. |

### Today - banners

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-409 | Today overdue count and banner text | Today with overdue, taken, empty, and `null` screens | Only overdue unlogged doses counted | countOverdueDoses counts only today's overdue unlogged doses. |
| TC-410 | Today overdue count and banner text | 1 / 3 overdue doses | "1 dose overdue · Tap to log" / "3 doses overdue · Tap to log" | The overdue banner text is singular for one dose and plural for more. |
| TC-411 | chooseTodayBanner | Notifications off, doses overdue | Notifications-off permission banner | Notifications off wins over the exact alarm and overdue banners. |
| TC-412 | chooseTodayBanner | Exact alarm not allowed, a dose overdue | Exact-alarm permission banner | Exact alarm not allowed wins over the overdue banner. |
| TC-413 | chooseTodayBanner | No permission banner, doses overdue | Overdue banner with count and text | The overdue banner shows only when no permission banner applies. |
| TC-414 | chooseTodayBanner | Permissions fine, nothing overdue | `kind: "none"` | No banner when permissions are fine and nothing is overdue. |
| TC-415 | findFirstOverdueDose | Today with overdue doses / none / `null` | First overdue dose with its group / `null` | Finds the first overdue dose in list order, with its group. |

### Notifications - reminder tap opens Today

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-416 | planNotificationTodayNavigation | New reminder tap, navigation ready | Navigate to `/today` with method `navigate` | A new reminder tap opens the Today tab with navigate. |
| TC-417 | planNotificationTodayNavigation | Cold-start tap before / after the navigator is ready | Waits / navigates to `/today` | A cold-start tap waits until the root navigator is ready. |
| TC-418 | planNotificationTodayNavigation | Request already handled | No navigation | A request that was already handled does not navigate again. |
| TC-419 | planNotificationTodayNavigation | Launch without a tap; empty input | No navigation | A normal launch without a reminder tap does not navigate. |
| TC-420 | planNotificationTodayNavigation | A later tap after an earlier one was handled | Navigates to `/today` again | A later tap is a new request and navigates to Today again. |
| TC-452 | planNotificationTodayNavigation | Reminder tap | `method: "navigate"`, `href: "/today"` | A reminder tap navigates to Today with navigate, which tab navigators handle (dismissTo left Medications selected). |

### History - view model

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-421 | History week and date helpers | Wednesday, Monday, Sunday | Monday of that week; Sunday belongs to the week before | startOfWeek returns the Monday of the week, and a Sunday belongs to the week before. |
| TC-422 | History week and date helpers | Weeks across months and years | "Oct 26 - Nov 1", "Dec 28 - Jan 3", "Oct 5 - Oct 11" | formatWeekRange shows "Oct 26 - Nov 1" with a plain hyphen, across months and years. |
| TC-423 | History week and date helpers | `2026-10-28` | "Wednesday, Oct 28" | formatDayHeading shows the selected day as "Wednesday, Oct 28". |
| TC-424 | History week navigation limits | Current week / earlier week | Next blocked on current week; both allowed on earlier week | The next week is blocked on the current week and allowed on an earlier week. |
| TC-425 | History week navigation limits | Week of earliest record; no records | Previous blocked; both blocked with no records | The previous week is blocked on the week of the earliest record, and both are blocked with no records. |
| TC-426 | History week navigation limits | Move one week back / forward | Same weekday kept; never after today | Moving a week keeps the same weekday, but never selects a day after today. |
| TC-427 | History day dots | All taken / one missed / skipped or mixed | `taken` / `missed` / `skipped` | A day dot is green when every record is taken, orange when one is missed, grey when skipped or mixed. |
| TC-428 | History day dots | Future day; today or past day without records | `future` / `null` | A future day has a light dot, and today or a past day without records has no dot. |
| TC-429 | History rows | Taken log with note | "8:00 AM · Lisinopril", dosage, "Taken at 8:05 AM", note, Taken badge | A taken row shows the 12-hour scheduled time, snapshot name and dosage, taken time, note, and Taken badge. |
| TC-430 | History rows | Skipped log / missed interval dose | "Skipped" / "Not logged", dose label for the interval dose | Skipped and missed rows show "Skipped" and "Not logged". |
| TC-431 | History rows | Log saved with tz America/Vancouver | "Taken at 8:05 AM" in the app time zone | The taken time is shown in the app time zone, not the zone saved on the log. |
| TC-432 | History screen model | Week with records, Wednesday selected | Monday to Sunday days with dots, selected day, rows in time order | The screen lists Monday to Sunday with day numbers, dots, and the selected day, and shows the selected day's rows in time order. |
| TC-433 | History screen model | No dose records | "No dose history yet" empty state, current week, today selected, both arrows off | With no dose record at all the screen is the empty state, on the current week with today selected. |
| TC-434 | History screen model | Selected day without records in a week with history | No rows, "No dose records for this day" | A selected day with no records in a week that has history shows no rows and a short message. |

### History - dose sheet and service

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-435 | History sheet draft | Past Missed record | No status chosen, Save blocked, no Clear record | A past Missed record opens with neither Taken nor Skipped chosen, Save blocked, and no Clear record. |
| TC-436 | History sheet draft | Choose Taken on a past Missed record | Time starts at the scheduled time, Save allowed | Choosing Taken on a past Missed record starts the time at the scheduled time and allows Save. |
| TC-437 | History sheet draft | Past Taken / past Skipped record | Saved time and note shown; Clear record hidden | A past Taken record opens with its saved time and note, and Clear record stays hidden. |
| TC-438 | History sheet draft | Today's record opened from History | Like the Today sheet, Clear record shown | Today's record opens like the Today sheet, with Clear record shown. |
| TC-439 | History sheet save | Past Missed record saved as Taken | One past change with status taken, chosen time on that date, note | Saving a past Missed record as Taken plans one past change with the chosen time on that date. |
| TC-440 | History sheet save | Past record saved as Skipped | Past change with `takenAt: null` | Saving a past record as Skipped plans a change with no taken time. |
| TC-441 | History sheet save | Past Missed with no choice; past time after now | "Choose Taken or Skipped" / "Taken time cannot be in the future" | Save is refused while a past Missed record has no status chosen, and a past time after now is refused. |
| TC-442 | History sheet save | Today's record changed in History | Same check-in steps as the Today sheet | Saving today's record plans the same check-in steps as the Today sheet. |
| TC-443 | History sheet save | Clear record on today's / a past record | Clear step / "Clear record is not available for past dates" | Clear record is planned only for today's record and refused for a past record. |
| TC-444 | historyService | `getHistory()` with no records | Empty screen, current week, today selected, both arrows off; reconcile runs once | getHistory with no dose record returns the empty screen on the current week, with both arrows off. |
| TC-445 | historyService | `getHistory()` with today's records | Current week, today's rows from snapshots | getHistory shows the current week with today's records, using the snapshots saved when the dose was logged. |
| TC-446 | historyService | Earlier week / future week / week before earliest record | Earlier week shown; future clamped to current week; too early clamped to earliest record's week | getHistory opens an earlier week and clamps a future week to the current week and a week before the earliest record to that record's week. |
| TC-447 | historyService | Save a past Missed record as Taken | Taken with chosen time and note; no alarm resync | savePastRecord changes a past Missed record to Taken with the chosen time and note, and does not resync alarms. |
| TC-448 | historyService | Save a past Taken record as Skipped | Skipped, `taken_at` null, note kept | savePastRecord changes a past Taken record to Skipped and clears its taken time. |
| TC-449 | historyService | Status missed, today's record, missing record, time outside date or after now | Rejected; record unchanged | savePastRecord rejects Missed, today's record, a missing record, and a taken time outside the record's date or after now. |
| TC-450 | historyService | Change a past interval dose | Later doses of that day and today's records unchanged | Changing a past interval dose leaves the later doses of that day and today's records unchanged. |
| TC-451 | historyService | `getLog` for a stored record / missing id | Record with note / rejected | getLog returns any stored record with its note, and rejects a missing one. |

### Today - pending dose layout, refresh, and sheet locks

| ID | Area | Input | Expected | Description |
|---|---|---|---|---|
| TC-453 | splitDoseCardStatus | Pending interval dose, Take disabled | Status text in the card body, none on the side | A pending interval dose shows its status under the form detail, not beside the disabled Take. |
| TC-454 | splitDoseCardStatus | Upcoming / missed status text | Status text on the right side | Upcoming, skipped, and missed keep their status on the right side of the row. |
| TC-455 | splitDoseCardStatus | Card without status text | None in either place | A card without status text has none in either place. |
| TC-456 | createTodayAutoRefresh | Today focused and app active, time passes | Reload every 30 seconds | While Today is focused and the app is active, the list reloads every 30 seconds. |
| TC-457 | createTodayAutoRefresh | Today not focused, or focus lost | No reload; timer cleared | While Today is not focused, or after it loses focus, the timer does not reload. |
| TC-458 | createTodayAutoRefresh | App returns to foreground | Reload right away only while Today is focused | Returning to the foreground reloads right away only while Today is focused. |
| TC-459 | createTodayAutoRefresh | `stop()`; reload rejects | Timer ends; failure only logged | stop ends the timer, and a failing reload is only logged. |
| TC-460 | Dose sheet locks | Past Missed record, no status chosen | Choices enabled, Save disabled | A past Missed record lets the user choose Taken or Skipped while Save waits for a choice. |
| TC-461 | Dose sheet locks | Past Missed record after choosing Taken or Skipped | Save enabled | After choosing Taken or Skipped on a past Missed record, Save is enabled. |
| TC-462 | Dose sheet locks | Pending interval dose | Choices and Save disabled | A pending interval dose opens with Taken, Skipped, the note, and Save disabled. |
| TC-463 | Dose sheet locks | Save running / normal draft | All disabled while saving; nothing disabled otherwise | While a save is running, the choices and Save are disabled, and a normal draft has nothing disabled. |
