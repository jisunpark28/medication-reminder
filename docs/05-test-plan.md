# Test Plan

## Scope

- In scope: SQLite schema v1 (`src/db/schemaSql.js`) and the v1 migration rule.
- In scope: pure time helpers in `src/domain/time.js`.
- In scope: repositories in `src/repositories/` and the DB adapter in `src/db/adapters.js`.
- In scope: services in `src/services/` (medication and schedule CRUD, pause and resume).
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
| TC-81 | test adapter transaction | nested call, outer fails | Both rolled back | Nested calls join the outer transaction. |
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
