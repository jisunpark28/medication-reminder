# Test Plan

## Scope

- In scope: SQLite schema v1 (`src/db/schemaSql.js`) and the v1 migration rule.
- In scope: pure time helpers in `src/domain/time.js`, plus time zone and reconcile helpers in `src/domain/zonedTime.js` and `src/domain/reconcile.js`.
- In scope: repositories in `src/repositories/` and the DB adapter in `src/db/adapters.js`.
- In scope: services in `src/services/` (medication and schedule CRUD, pause and resume, dose reconciliation).
- Out of scope: UI, notifications, and on-device behaviour.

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
