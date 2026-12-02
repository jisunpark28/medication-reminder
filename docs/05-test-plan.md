# Test Plan - Schema v1

## Scope

- In scope: SQLite schema v1 (`src/db/schemaSql.js`) and the v1 migration rule.
- Out of scope: UI, notifications, and on-device behaviour.

## Approach

- Tools: Jest with better-sqlite3, using a fresh in-memory DB for each test.
- `PRAGMA foreign_keys = ON` is set in every test, the same as in the app.
- Techniques: boundary value analysis and equivalence partitioning.
- Pass criteria: all test cases pass with `npm test`.
- Defects: reported as GitHub Issues.

## Test Cases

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
