# Test Plan

## Scope

- In scope: SQLite schema v1 (`src/db/schemaSql.js`) and the v1 migration rule.
- In scope: pure time helpers in `src/domain/time.js`.
- Out of scope: UI, notifications, and on-device behaviour.

## Approach

- Tools: Jest. DB tests use better-sqlite3 with a fresh in-memory DB for each test.
- `PRAGMA foreign_keys = ON` is set in every DB test, the same as in the app.
- Domain tests call pure functions directly, with no database.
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
