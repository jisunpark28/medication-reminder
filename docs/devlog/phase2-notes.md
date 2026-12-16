# Phase 2 SQLite Setup - Code Notes

**Branch:** feat/phase2-sqlite-setup

## database.js

**Imports and constants**

- Opens the local SQLite file and applies schema migrations.
- The DB file lives in the app's private storage (local-first, no server).
- Bump TARGET_SCHEMA_VERSION when adding a new migration.

**dbInstance and getDatabase**

- Singleton: reuse one connection for the whole app.
- Not safe for concurrent first calls yet (fix in step 2).

**openDatabaseAsync and PRAGMA foreign_keys = ON**

- SQLite disables foreign-key checks by default; must enable them on each connection.

**PRAGMA user_version**

- Integer stored in the DB file (0 = brand-new DB).
- ?. and ?? default a missing value to 0.

**Migration block**

- Moves the schema from v0 to v1 inside one transaction (all or nothing).
- SQLite DDL is transactional, unlike Oracle auto-commit DDL.
- execAsync takes no bound parameters; never pass user input (use runAsync with params).
- Rethrow the error so the caller knows DB init failed.

**Cache and closeDatabase**

- Set dbInstance only after a successful migration.
- closeDatabase closes the connection and clears the cache (tests or reset).

## schemaSql.js

- Runtime copy of docs/schema-v1.sql; keep both in sync.
- Template literal holds the multi-line SQL.

**medications**

- UUID text primary key (safe for future cloud sync).
- SQLite has no BOOLEAN or DATE: use 0/1 and ISO 8601 text.
- Soft delete via deleted_at instead of DELETE.
- Table CHECK: fixed type requires interval columns to be NULL; interval type requires both, with ranges 2-12 doses and 60-720 minutes.

**medication_schedules**

- ON DELETE RESTRICT: cannot hard-delete a medication that still has schedules.
- effective_from: slots before this instant are never marked Missed.
- Partial unique index: no duplicate times among non-deleted rows.
- Plain index speeds active-schedule lookup.

**dose_logs**

- ON DELETE SET NULL keeps logs if a schedule is hard-deleted.
- Snapshots keep history accurate after a medication is renamed (intentional denormalization).
- tz is stored per log so dates stay correct across time zones and DST.
- dose_index is used for interval doses and is NULL for fixed doses.
- CHECK: taken if and only if taken_at is not NULL.
- One log per slot: fixed doses are keyed by time, interval doses by dose_index.
- Date index supports Today and History queries.

**app_settings**

- Singleton row (id must be local).
- INSERT OR IGNORE is an idempotent seed.
- strftime supplies the current UTC ISO time.

**v_active_schedules**

- View of active, non-deleted schedules joined with their medication.
- Single source for Today and resyncAll().

## app.json

- name: display name on the home screen.
- slug: Expo project ID (URL-safe; do not change).
- version: user-facing SemVer.
- orientation is portrait; userInterfaceStyle is light only.
- ios.supportsTablet has no effect on Android.
- adaptiveIcon: layered Android icon (foreground, background, and monochrome for themed icons).
- web.favicon: icon for the web build.
- plugins: config plugins edit native Android config at build time (expo-sqlite).

**Add before feat/phase2-notifications**

- android.package: permanent store ID.
- expo-notifications plugin and permissions.
- android.allowBackup false, to keep health data out of cloud backup.

## Step 2 - Concurrent init

When the app starts, several parts of it can ask for the database at the same time. So I didn't want the database to open more than once, or the setup to run twice. To prevent that, I saved the setup work itself in a variable called `dbPromise`. Only the first request actually runs it. Any requests that come in after that just wait for the same work to finish. And if it fails, I clear the variable, so the next call can try again. I can use the same approach for other things that only need to happen once, like refreshing a login token or loading a config file.

## Step 3 - Test environment setup

**What Jest is**

Jest runs test files that state the expected result, so I can catch broken code without opening the app each time. It is useful for error-prone logic like DB constraints and date/time calculations.

**Why two install commands**

- `npx expo install jest-expo jest -- --save-dev`: picks versions that match the Expo SDK.
- `npm install --save-dev better-sqlite3`: a plain test helper with no Expo version to match.

**Why two SQLite packages**

- `expo-sqlite`: used by the app on the phone.
- `better-sqlite3`: used only in Jest, so tests run fast in Node without a device.
  Both test tools are devDependencies, so they never ship in the app.

## Step 4 - Schema tests

- `:memory:` creates a temporary database in RAM that disappears when the connection closes. Each test gets a fresh, fast database with no files left behind.

## med-schedule Step 2 - DB adapter

**Branch:** feat/phase2-med-schedule

**Polymorphism without classes**

`adapters.js` works like C++ polymorphism. In C++, I would write an abstract class `DbAdapter` with four pure virtual functions (`run`, `get`, `all`, `transaction`), and two child classes, `ExpoAdapter` and `TestAdapter`, would each implement them. JavaScript has no abstract classes or pure virtual functions, so instead I use plain objects that have methods with the same names. The repositories only call those four methods, so the same code runs on expo-sqlite in the app and on better-sqlite3 in Jest.

**Factory function (instead of a constructor)**

- `createExpoAdapter(expoDb)` and `createSqliteTestAdapter(betterDb)` build and return an object with the four methods.
- They play the role of a C++ constructor: each call creates a new adapter object.

**Closure**

- The returned methods still remember `expoDb` (or `betterDb`) after the factory function has finished.
- This works like a private member variable in a C++ object: only the methods can reach it.
- In the test adapter, `depth` is also kept in the closure to track nested transactions.

## med-schedule Step 3 - Medication service

**Branch:** feat/phase2-med-schedule

**Proving the rollback with a test**

- The service rejects duplicate times before the database sees them, so a normal duplicate never reaches the unique index.
- To force a real database error, the test wraps the schedules repository so the 2nd `create` reuses the 1st time. The unique index `uq_sched_active` then fails after the medication row was inserted.
- After the error, both `medications` and `medication_schedules` have 0 rows, so the whole transaction rolled back.
- Check of the test itself: with the transaction removed, 4 service tests failed. The tests really catch a missing transaction.

**COMMIT is final**

- Before COMMIT, ROLLBACK undoes every change in the transaction.
- After COMMIT, a normal ROLLBACK can no longer undo it. Old values can only be recovered if they were saved somewhere else, for example an audit table filled by a trigger (DBS311).
- This app has no audit tables. Soft delete (`deleted_at`) and new schedule rows with `effective_from` keep old rows readable instead.

**Where rules live**

- Repositories run SQL only. The service holds the rules: input checks, one active schedule row for interval medications, and a final row count check before COMMIT.
- Repositories do not enforce the one-row rule (TC-45), so the service is the last guard.

**Dependency injection**

- `clock` and `newId` are passed in, not created inside the service.
- Tests pass a fixed time and fake repositories. In C++, this is like passing a function pointer instead of calling `time()` directly.

**Two JavaScript traps**

- `await` inside `forEach` does not wait, so the service uses `for...of`.
- The string `"false"` is truthy, so `setMedicationActive` accepts only a real boolean (`typeof isActive === "boolean"`).

**Decision: interval rule changes start a new anchor row**

- If `doses_per_day` or `interval_minutes` changes on an interval medication and the first-dose time stays the same, the service soft-deletes the current anchor and inserts a new row with the same time and `effective_from` = now.
- This follows Manage medications step 3 in `docs/diagrams/use-case-descriptions-v1.md`: a change to scheduleType, dosesPerDay, intervalMinutes, or the first-dose time removes today's unlogged slots and keeps existing DoseLog records. A new `effective_from` marks when the new rule starts.

## med-schedule Step 4 - Dose reconciler

**Branch:** feat/phase2-med-schedule

**Pure vs DB split**

- `src/domain/reconcile.js` and `src/domain/zonedTime.js` are pure: they build the expected slots of a past day and compute `findMissingSlots(expectedSlots, existingLogs, now)`. No database, no clock.
- `src/services/doseReconciler.js` reads the repositories, calls the pure functions, and saves the result in one transaction together with `last_reconciled_date`.
- In C++ terms: the pure part is a function over structs, and the service is the one that does the file I/O.

**Idempotency**

- `createIfAbsent` is INSERT OR IGNORE. The unique indexes `uq_dose_fixed` and `uq_dose_interval` make a second insert of the same slot a no-op, so running twice (or after a lost date) adds 0 rows.
- The transaction means `last_reconciled_date` moves only if every insert worked.
- Idempotent = running it again changes nothing (like `x = 5;`, not `x++;`).
- Two layers: `last_reconciled_date` makes a second run scan an empty range, and INSERT OR IGNORE blocks duplicates if a day is scanned again.
- First run (NULL date) only saves yesterday, so repeated first runs never backfill.
- Same idea in medicationService: `setMedicationActive` with the current state is a no-op (resume twice keeps `effective_from`), `updateMedication` writes only changed fields, and unchanged times keep their schedule rows.
- Not idempotent on purpose: `createMedication` makes a new id each call, and a second `deleteMedication` throws "Medication is deleted" without changing data.

**Doc rules that differ from the first plan**

- Today is not reconciled. The range is (last_reconciled_date, yesterday], so "not yet past" is the day-end cutoff. `findMissingSlots` still drops slots that are not before `now` as a second guard.
- A NULL `last_reconciled_date` is set to yesterday without backfill.
- Interval days replay the chain: taken dose = taken_at + interval, skipped or missed = due time + interval. A dose after 23:59 is dropped, and the whole day is skipped if dose 1 fails the Effective-From Rule.
- Time zone and DST: the service gets an IANA `timeZone`, stored in each log's `tz`. Spring-forward gaps shift forward, fall-back picks the first occurrence.

**Equivalence partitioning (SFT221)**

| Input                  | Partitions                                                        | Test IDs                 |
| ---------------------- | ----------------------------------------------------------------- | ------------------------ |
| Slot time vs now       | past / exactly now / future (today)                               | TC-133, TC-141           |
| Log state              | taken, skipped, missed / unlogged                                 | TC-134, TC-142           |
| `effective_from`       | before slot / equal / after slot                                  | TC-121, TC-126, TC-145   |
| Medication state       | active / paused / soft-deleted schedule / soft-deleted medication | TC-143, TC-144           |
| Schedule type          | fixed / interval                                                  | TC-121 to TC-132, TC-146 |
| Interval end of day    | 23:59 kept / 00:00 dropped                                        | TC-125, TC-129, TC-148   |
| `last_reconciled_date` | NULL / yesterday / older                                          | TC-137, TC-138, TC-139   |

**Compared with the US-04a sequence diagram (SYD466)**

- The diagram has the same loop (create DoseLog, setStatus missed, persist, setLastReconciledDate). It does not show the NULL branch, the transaction, the interval chain, or that today is excluded; the use case text covers those. Its guard `lastReconciledDate < yesterday` also skips NULL, so NULL needs its own branch.

**Hooked into medicationService**

- When a `reconciler` is passed, each mutation calls `reconcile()` first, inside the same transaction. A failed mutation rolls back the missed logs and `last_reconciled_date`, and a failed reconcile aborts the mutation.
- If no `reconciler` is passed, the service behaves as before. Validation that runs before the transaction (for example a missing name) never starts a reconcile.

## med-schedule - Branch summary

- Built: pure time and reconcile helpers, a DB adapter, four repositories, a transactional medication service, and a DoseReconciler hooked into every medication mutation.
- Tests: 13 suites, 156 tests (TC-01 to TC-155), all on in-memory SQLite.
- Deferred: alarm resync (feat/phase2-notifications), check-in and history (feat/phase2-checkin-history), one device check of expo-sqlite and Hermes `Intl`, and time zone travel (v1.1 backlog).

## notifications Step 2 - Dev build and device check

- Built a development client with EAS (free tier) and ran it on the Android Emulator (Medium Phone, API 37, Google Play image).
- Device check passed: `DB ready (user_version: 1)`, and Hermes `Intl` returned `08:00 / 07:00` for Toronto in July and December. The emulator zone was `America/New_York`, which uses the same offsets and DST rules as Toronto.

## notifications Step 3 - Spike results

Throwaway spike on `spike/notifications` (not merged). Emulator API 37, `expo-notifications` 58.1.11, one-shot `date` triggers.

| #   | Test                                                   | Result                                                                                              |
| --- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| S1  | Create channel, then request permission                | Pass: prompt shown, `granted`                                                                       |
| S2  | Exact alarm permission                                 | `denied` by default; `granted` after allowing it in settings                                        |
| S2  | `bestEffort` and `alarmClock`, 60 s, app in foreground | Pass: both on time (0-1 s)                                                                          |
| S3  | `alarmClock`, 3 min, reboot, app not opened            | Pass: on time, alarm icon shown                                                                     |
| S4  | `alarmClock`, 2 min, light Doze (`force-idle light`)   | Pass: posted at the target second                                                                   |
| -   | Deep Doze                                              | Not tested: the emulator stays at `INACTIVE` (no motion sensor); verify on a real device in Phase 4 |

**Decisions**

- Use `delivery: 'alarmClock'` for reminders. Without the exact alarm permission it falls back to `bestEffort`, so the Today banner must explain that reminders may be late (Step 7).
- Create the channel before asking for notification permission.
- Doze tests need `adb shell dumpsys battery unplug` and the screen off first; reset with `deviceidle unforce` and `battery reset`.

## notifications Step 4 - Channel and permission helpers

- Added `src/notifications/channel.js` and `src/notifications/permissions.js` with tests (TC-156 to TC-168).
- Both modules take `notifications` and `platform` as arguments (DI), so tests use fakes instead of a device. Enum values are written as numbers to avoid importing expo-notifications.

Things to remember:

- Channel settings (importance, visibility) cannot be changed by the app after creation. Only the user can change them. A new importance needs a new channel ID (for example `reminders-v2`).
- `requestExactAlarmPermissionsAsync` opens the settings screen and returns before the user decides. Re-check status when the app returns to the foreground (Step 7).
- Revoking exact alarm permission can restart the app, so check status on every launch.

## notifications Step 5 - Alarm plan (pure function)

- Added `src/domain/alarmPlan.js`: `buildAlarmPlan` turns active schedule rows and today's logs into a list of alarms. It has no expo import, no database, and takes `now` and `timeZone` as arguments (TC-169 to TC-190).
- Daily alarms are grouped per unique time as `dose-HH:MM` (fixed times and interval dose 1). Later interval doses become one-shots `dose-{medicationId}-{date}-{index}`, planned only after the previous dose is logged.
- It reuses `buildSlotsForDate`, so the Effective-From Rule, the 23:59 cut-off and DST handling match Today and reconciliation. A one-shot must be strictly after `now`.
- Lock-screen privacy: the title is always generic and the body is generic unless `showMedNames` is on (`show_med_name_on_lock_screen`, default off). Every alarm uses the `reminders` channel and `delivery: 'alarmClock'`.
- Next (Step 6): a sync step that diffs this plan against the scheduled notifications and calls expo-notifications.

**One function for one or many items**

- `buildBody(entries, showMedNames)` always takes an array. Daily alarms pass every medication at that time; one-shots wrap a single schedule as `[schedule]`.
- One function and one code path for both cases, so there is no second version to keep in sync. Passing the object itself would break `[...entries]` and `.map` when names are shown.
- In C terms: a function that takes `const Entry *entries, int count`, called with `&one, 1` for a single item.

**filter + map chain**

- `filter` keeps every item whose callback returns `true` and returns a new array (`[]` if none match). It is not `find`, which returns only the first match.
- `map` turns each remaining item into one new value; the count stays the same.
- `slots.filter((s) => a && b && c && d).map((s) => toAlarm(s))` is the same as a C `for` loop with `if (a && b && c && d) result[n++] = toAlarm(s);`.
- Both return new arrays and leave the input unchanged, which keeps the function pure. Wrap a returned object literal in parentheses: `(s) => ({ ... })`.

## notifications Step 6 - Schedule service

- Added `src/services/scheduleService.js`: `createScheduleService({ notifications, platform, schedules, doseLogs, settings, clock, timeZone })` with `resyncAll()`. It reads the active schedules, today's logs and `show_med_name_on_lock_screen`, builds the plan, and makes the phone's `dose-` notifications match it (TC-191 to TC-209).
- Diff rule: our ids are the ones that start with `dose-`. An alarm is cancelled when it is not in the plan, and cancelled and scheduled again when its title, body, channel, delivery, trigger or medication ids differ. Unchanged alarms get no call, so a second run does nothing. Other apps' and spike notifications are never touched.
- Reading back from Android differs from the input: a date trigger reports `value` (not `date`) and `delivery` is always set. The comparison reduces both sides to the same fields. `delivery: 'alarmClock'` sits on the trigger and is kept even without the exact alarm permission (Android falls back at alarm time), so the read-back stays stable.
- Wiring: `medicationService` takes an optional `scheduler` and calls `resyncAll()` after the transaction commits, never inside it. A resync error goes to `onResyncError` and never fails or rolls back the mutation. `runStartupSync` (reconcile, then resync) runs from `App.js` once the DB is ready. Calls are queued, so two quick mutations cannot schedule the same alarm twice.
- Deferred: the dose log service does not exist yet, so the "after each dose log" call is added with check-in (feat/phase2-checkin-history). Resync on resume, a foreground notification handler, and the Settings and Today banners come in Step 7.

**Idempotent sync, in C terms**

- Think of `resyncAll` as syncing a directory: list what exists, compare with what should exist, then delete the extras and write only the differences. Running it again finds no differences, so it does nothing.
- Cancel first, then schedule: a changed alarm briefly does not exist, which is safe because the next resync repairs any failure in between.

**Device bug: nested transaction**

- `medicationService` called `reconciler.reconcile()` inside its own `db.transaction`, so expo-sqlite threw "cannot start a transaction within a transaction". The Jest adapter used to join nested transactions, which hid it.
- Fix: `reconcile()` owns a transaction (app start); `reconcileInTransaction()` runs inside the caller's transaction (mutations).
- The Jest adapter now throws on nested transactions like expo-sqlite (TC-210 to TC-214).
- Open risk: two overlapping top-level transactions (startup reconcile and a user tap) could still collide. Serialize them in Step 7.
- Device check: the TEMP button created a test med; the `dose-HH:MM` alarmClock reminder showed as a heads-up with the generic body, then moved to the notification shade.

## notifications Step 7 - Start-up, permissions banner, foreground and taps

- Moved start-up out of `App.js` into `src/bootstrap/`: `startup.js` (`createAppRuntime`: `start`, `refresh`, `handleBannerAction`, no expo import), `composeApp.js` (builds the services from one DB adapter), `appStateRefresh.js` (refresh when the app returns to the foreground) and `useAppStartup.js` (the thin React hook). `App.js` now shows only the status lines and the banner (TC-215 to TC-242, 243 tests in total).
- Transactions: `createExpoAdapter` runs top-level transactions one at a time, in call order, so app-start reconcile and a user save cannot hit "cannot start a transaction within a transaction". JavaScript cannot tell a nested call from a concurrent one, so a nested call would wait for its own outer transaction forever; it fails after 10 s with a clear timeout error instead. The Jest adapter still throws on any overlap, so tests catch nesting.
- Foreground: `setNotificationHandler` shows reminders as banner and list with sound. On Android, `shouldPlaySound: false` also hides the heads-up banner, and the handler overrides the channel sound, so it stays true. The runtime re-reads permissions and runs `resyncAll` each time the app becomes active; overlapping refreshes are merged into one follow-up run.
- Banner: `getReminderBanner` maps the status to one banner in the UX order: notifications off, then "Exact alarm not allowed. Reminders may arrive late." Platform and API level are already folded into `exactAlarm: not-required`, so the function does not check them again. Notifications denied opens app settings; undetermined asks.
- Taps: `attachNotificationOpen` listens for a plain tap on a `dose-` reminder and reads the last response at cold start (then clears it). It calls `onOpenToday({ target: 'today', medicationIds })`; for now `App.js` shows "Opened from reminder: ids".
- Deferred to feat/phase2-checkin-history: the Today screen and navigation (real routing for the tap, the banner placement and the overdue banner), resync after each dose log, reconcile when the app stays open past midnight, and the first-save permission prompt with `notificationPermissionAskedAt`. Settings screen banners come with the Settings screen.

**Queue in C terms**

- A mutex around `BEGIN ... COMMIT`: the second caller blocks until the first releases it. A function that locks the same mutex again while holding it would deadlock, so the timeout turns that mistake into an error.

## notifications Step 7 - Device tests

- Emulator: Medium Phone, API 37 (Medium_Phone_API_37.0). TEMP test buttons were used, then removed with `git restore`.
- Test 1: Base screen, no banner when notifications and exact alarms are allowed.
- Test 2: Exact alarm off shows the yellow banner "Exact alarm not allowed. Reminders may arrive late." "Allow exact alarms" opens settings; turning the permission on and returning hides the banner.
  - Lesson: the uid mode overrides the package mode. `adb shell appops set <pkg> SCHEDULE_EXACT_ALARM deny` alone does not revoke it. Use `adb shell appops set --uid com.jisunpark.medicationreminder SCHEDULE_EXACT_ALARM deny`, the Settings UI, or `adb shell am start -a android.settings.REQUEST_SCHEDULE_EXACT_ALARM -d package:com.jisunpark.medicationreminder`.
- Test 3: Notifications off shows the banner "Notifications are off, so reminders will not appear."
- Test 4: A reminder in the foreground still shows as a heads-up with sound.
- Test 5: A warm start and a cold start both show "Opened from reminder"; reloading the app does not show it again.

## notifications Step 8 - Branch wrap-up

- Built: Android notification and exact alarm permissions, a pure alarm plan, `ScheduleService.resyncAll()` (idempotent diff of `dose-` alarms, hooked after medication mutations and at start-up), start-up runtime in `src/bootstrap/`, permission banner, foreground handler, and reminder tap handling. The Expo adapter queues top-level transactions.
- Tests: 25 suites, 243 tests (TC-156 to TC-242, plus earlier cases), all passing with `npm test`. Step 7 device tests 1-5 passed on the emulator.
- Deferred: Today screen and navigation (real routing for a reminder tap, banner placement, and the overdue banner), resync after each dose log, reconcile when the app stays open past midnight, and the first-save permission prompt (`notificationPermissionAskedAt`) go to `feat/phase2-checkin-history`. Settings screen banners go to `feat/phase2-medications-ui`.
- Next branches: `feat/phase2-medications-ui` (tab navigation, medication list and form, Settings banners), then `feat/phase2-checkin-history`.

## medications-ui Step 1 - expo-router root layout

- Switched to expo-router (`"main": "expo-router/entry"`); `App.js` and the root `index.js` were removed. Start-up runs once in `app/_layout.js`, and screens read the result through `src/bootstrap/startupContext.js` (`useStartup()`).

**Folder rule: `app/` vs `src/`**

- Every file in `app/` is a screen with its own route (`app/index.js` is `/`), like `app.get("/", ...)` in Express, but the file name picks the route.
- Helpers that are not screens (services, hooks, context, pure logic) live in `src/`, so expo-router never treats them as routes.

**`<Stack />` in C terms**

- Stack keeps screens like a pile of cards: opening a screen pushes it on top, and Back pops the top card, just like push/pop on a C stack.
- Stack adds a header bar automatically, which is why the temporary home screen shows an "index" title.

## medications-ui Step 5 - add form

**Lesson learned: TDD order**

- TC-282 (`switchScheduleType`) was written together with the code, and the six 12-hour `getFirstReminderLabel` tests (TC-257 to TC-262) never showed a clean red: a load-time error from the new, not-yet-written helpers crashed the whole test file first.
- Fixed by a retroactive red check: temporarily break the code in a realistic way, run only the target tests and see them fail for the right reason, restore the original code, and see them pass again.
- Rule going forward: run each new test on its own (`npx jest <file> -t "TC-xxx"`) and see it fail for the right reason before writing the code. Write new helpers in a separate step, so a missing import cannot hide a red test.

## medications-ui Step 9 - Device tests and wrap-up

**Automated checks (2026-12-09)**

- `npm test`: 36 suites, 317 tests, all passing (TC-243 to TC-316, plus earlier cases).
- `npx expo export --platform android`: bundles without errors.
- Read-only emulator check (Medium_Phone_API_37.0, emulator-5554): `POST_NOTIFICATIONS` is granted now; one active medication, "test", daily at 4:54 PM; a reminder with the tag `dose-16:54` was posted today at 4:54 PM; the next alarm is scheduled for 4:54 PM on 2026-12-10. No TEMP test buttons are left in `app/` or `src/`. Jisun still needs to do the device tests below.

**Device test checklist (Android Emulator, to be filled in by Jisun)**

- [ ] D1 Tabs and icons: Medications, Today, History in that order. The Medications and History icons are tinted teal when active and grey when not; Today shows the capsule mascot in its own colors; the active tab has the light teal pill.
- [ ] D2 List and empty state: with no medications (for example on a fresh install) the Medications tab shows the capsule mascot and the Add button. After adding one, the card shows the form icon, name, dosage, and schedule summary (for example "4:54 PM daily").
- [ ] D3 Add form, fixed times: add a medication with "Fixed times" and one or two reminder times. Save, and the card shows in the list with the right times.
- [ ] D4 Add form, interval: add a medication with "Every N hours" (first dose time, doses per day, interval). The reminder label and the card summary match the chosen values; validation errors show for missing or invalid fields.
- [ ] D5 Edit: tap a card. The form is prefilled. Change the name or time, save, and the list shows the change.
- [ ] D6 Delete: on the Edit screen, tap "Delete Medication" and confirm in "Delete <name>?". The medication disappears from the list.
- [ ] D7 Row switch: tap the switch on a card. The medication turns off or on, and the Edit screen does not open. Tapping the rest of the card still opens Edit.
- [ ] D8 First-save permission: this check needs a fresh install or cleared app data, which deletes all medications, so do it last or on a separate emulator. On the first save the Android notification prompt appears once. It does not appear on later saves. If notifications are on but exact alarms are not allowed, the "Allow exact alarms?" explainer appears after saving.
- [ ] D9 Banners: with notifications off, the banner says "Notifications are off, so reminders will not appear." Earlier today the notification permission was off and hid the 4:33 PM alarm, so confirm the banner is visible on the Medications and Today tabs in that state. With exact alarms off, the banner says "Exact alarm not allowed. Reminders may arrive late." Turning the permission on and returning hides the banner.
- [ ] D10 Settings, Notifications & Reliability: the gear opens Settings. The Notifications and Exact alarms rows show the current status with a fix button. "Reminders not firing?" expands the guide steps and an "Open app settings" button. The green local-only note is below.
- [ ] D11 Settings, Reduce Motion: by default the subtitle says "Follows your phone setting" and the switch matches the phone's "Remove animations" setting. Flip the switch: the subtitle says "Set in this app", and the choice is kept after closing and reopening the app. Flip it back to the phone's value: the subtitle says "Follows your phone setting" again.
- [ ] D12 Settings, Safety & Legal: "Safety & Privacy Notice" opens the "Before you start" screen with the two cards, the disclaimer, the local-only bar, and a Privacy Policy link. "Privacy Policy" opens the policy, and its text matches `docs/privacy-policy.md`.
- [ ] D13 Settings, bottom: "Account & Caregiver Sync (Coming in v1.1)" is greyed and does nothing when tapped. The line "v1.0.0" is centered at the bottom.
- [ ] D14 S3 reboot test with the real form (no TEMP buttons):
  1. Make sure notifications are allowed (Settings shows Notifications on) and exact alarms are allowed.
  2. With the real Add form, create a medication with a fixed reminder 3 to 5 minutes ahead.
  3. Check the alarm is scheduled: `adb shell dumpsys alarm | findstr medicationreminder` shows a wake-up alarm.
  4. Reboot the emulator (`adb reboot`) and do not open the app.
  5. At the reminder time, the notification appears with generic text. Optional: also try with the app force-closed.

## medications-ui Step 9 - Branch summary

- Built: expo-router root layout and three tabs (Medications, Today, History) with the Figma tab icons and a Settings gear; Medications list, empty state, and active switch; Add and Edit form for fixed times and every-N-hours schedules with pure validation; soft delete with confirmation; notification permission on the first save and the exact-alarm explainer; Settings with permission status rows, the "Reminders not firing?" guide, the local-only note, a Reduce Motion switch that follows the phone unless overridden, Safety & Privacy Notice and Privacy Policy screens, a disabled caregiver sync card, and the version line. `docs/privacy-policy.md` holds the draft policy, kept identical to the screen by a test.
- Tests: 36 suites, 317 tests, all passing with `npm test`. The Android export bundles. The Step 9 device tests (D1 to D14, including the S3 reboot test) are not run yet.
- Deferred: active-first sorting and swipe-to-delete (backlog); the Today and History screens stay placeholders for `feat/phase2-checkin-history`; the lock-screen medication name setting.
- Next branch: `feat/phase2-checkin-history`.

## checkin-history Step 8 - Device tests and wrap-up

- Emulator: emulator-5554. The emulator date during these checks was Wednesday, Dec 9, 2026, time zone America/New_York.
- Check-in: saving Taken from the dose action sheet worked for an upcoming dose. Today then showed All Done and "All doses logged today".
- Take: a Due Now dose showed the snackbar "Taken at 7:25 PM" with Edit time and Undo.
- Undo: an earlier tap happened after the snackbar had closed, so it was not counted. On the retry, Undo was tapped while the snackbar was still visible. The card returned to Take, Today showed Due Now, and dose_logs was empty.
- Log all as taken: the 7:25 PM group logged Step8Fixed as Taken. The snackbar said "1 dose taken at 7:31 PM" with Undo.
- Interval next dose: before dose 1 was logged, the scheduled requests were dose-19:25, dose-19:30, and dose-08:00, and there was no next interval alarm. After Step8Interval dose 1 was logged at 7:31 PM, dose 2 changed from "Pending - after dose 1" to "Upcoming · 8:31 PM". A new request dose-3ef375ac-5bbe-4098-b149-680d8be8ed21-2026-12-09-2 was scheduled, with an alarm at 8:31:40 PM on Dec 9, 2026, one hour after taken_at.
- History: the empty state was seen before any log. After the logs, Wednesday, Dec 9 listed "7:25 PM · Step8Fixed" Taken at 7:31 PM and "7:30 PM · Step8Interval" Dose 1 Taken at 7:31 PM. The day was announced as "all doses taken". Previous week and Next week were both disabled. Clear record had earlier removed a log and returned History to the empty state.
- Notification tap: with Medications open, tapping the posted dose-19:25 reminder and later the dose-19:30 reminder dismissed the notification and left Medications selected. From the background, tapping dose-19:38 brought the app forward on Medications, not Today. The deep link medicationreminder://today did open Today, so the Today route itself works.
- Cold start tap: not verified. Force-stopping the app removed the posted dose-19:44 notification before it could be tapped.
- Layout bug: a pending interval Dose 2 card squeezes the name, "Dose 2", and "Tablet" into a narrow vertical column, about one or two letters per line. The disabled Take button and "Pending - after dose 1" stay on one row.
- Refresh: Today did not update a dose from Upcoming to Due Now while the screen stayed open. Leaving the tab and coming back updated it.
- Not exercised: the overdue banner, because a dose becomes overdue 60 minutes after its scheduled time, and editing a past Missed record in History, because there was no past missed record.

**Lesson learned: TDD order**

- Step 5: the TC-398 expectation was corrected after the implementation, to include logId on the recorded dose editTakenAt. The implementation was not changed, so this was not a clean red before green.
- Step 7: TC-444, TC-445, and TC-446 failed before implementation because the temporary getHistory returned undefined, which threw a TypeError. That is weaker than an assertion mismatch.

## checkin-history Step 8 - Branch summary

- Built: Today list calculation, check-in service with the next interval alarm, Today screen, Undo snackbar and Log all as taken, dose action bottom sheet, reminder tap navigation and Today banner placement, and the weekly and daily History screen.
- Tests: 47 suites, 452 tests, all passing with npm test.
- Device issue still open: a reminder tap opens the app but does not switch to Today.
- Next: fix the reminder tap and the pending Dose 2 layout before the pull request, unless those are deferred.

## checkin-history Step 8 - Fixes after the device tests

The follow-up fixed the reminder tap, the pending Dose 2 layout, and the Today refresh while the screen stays open. It also checked the overdue banner. The emulator date was still Wednesday, Dec 9, 2026 (America/New_York).

### 1. Reminder tap did not open Today

- Root cause: the tap was detected. A temporary log showed the request count go from 0 to 1 and router.dismissTo("/today") be called, but Medications stayed selected. dismissTo sends the POP_TO action. POP_TO is resolved down into the tab navigator, and the tab navigator only handles NAVIGATE, JUMP_TO, PUSH, and REPLACE, so the tab did not change. The deep link medicationreminder://today worked because linking uses NAVIGATE. The temporary log was removed afterwards.
- Fix: planNotificationTodayNavigation now returns method "navigate", so the root layout calls router.navigate("/today").
- TDD: TC-452 expected method "navigate" and failed with Received "dismissTo" before the change. After the change, TC-416 to TC-420 and TC-452 passed (6 tests).
- Device, after the fix:
  - Medications open: tapping the posted dose-20:12 reminder (Step8Nav2) opened Today.
  - Settings open on the root stack: tapping the posted dose-20:18 reminder (Step8Bg) closed Settings and showed Today.
  - Background: with the app sent to the home screen, tapping the posted dose-20:23 reminder (Step8Cold2) brought the app forward on Today.
  - Cold start: the app was swiped away from the recent apps list, and its process was gone afterwards. The dose-20:27 reminder (Step8Refresh) was posted at 8:27 PM while the app was closed, and the notification stayed posted. Tapping it started the app on Today.

### 2. Pending Dose 2 layout

- Problem: a pending interval dose shows a disabled Take button and "Pending - after dose 1" on the same row, which left too little width for the name, "Dose 2", and the form.
- Fix: splitDoseCardStatus in src/ui/doseCardLayout.js puts the status text of a pending dose (take-disabled) under the form detail, inside the card body. Upcoming, Skipped, and Missed keep their status on the right side.
- TDD: the test file was written against a stub that kept the old layout. TC-453 failed on an assertion mismatch (expected inCopy "Pending - after dose 1", received onSide). After the change, TC-453 to TC-455 passed.
- Device: Step8Interval dose 1 was cleared with Clear record so Dose 2 became pending. The card showed "Step8Interval Dose 2" on one line, "Tablet", and "Pending - after dose 1" below it, with the disabled Take button on the right. Dose 1 was then logged again with Take at 8:14 PM, so its taken time is now 8:14 PM instead of 7:31 PM.

### 3. Today did not update while the screen stayed open

- Problem: Today loaded its list only in useFocusEffect, when the tab gained focus. While the user stayed on Today, time passed but the list was not read again. An Upcoming dose did not change to Due Now at its time, and a Due Now dose did not change to Overdue 60 minutes later. The states come from the current time in buildTodayView, so they changed only after leaving the tab and coming back.
- Solution logic: createTodayAutoRefresh in src/ui/todayAutoRefresh.js reloads the list every 30 seconds while Today is focused and the app is in the foreground. Each reload calls checkInService.getToday(), which builds the view with the current time, so Upcoming, Due Now, Overdue, the overdue banner, and the new day after midnight appear without leaving the tab. When the app returns to the foreground while Today is focused, the list reloads right away. The timer stops when Today loses focus, when the app goes to the background, and when the screen unmounts. A failed reload is only logged.
- Midnight: the deferred "reconcile when the app stays open past midnight" is partly covered. The 30-second reload shows the new day on Today within 30 seconds after midnight. Missed records for the day that ended are written by reconcile, and History already reconciles when it loads, so History shows them. Today itself does not run reconcile.
- TDD: the tests were written against a stub that did nothing. TC-456, TC-458, and TC-459 failed with "Expected number of calls: 1, Received number of calls: 0". TC-457 checks that nothing reloads while Today is not focused, so it passed against the stub. After the implementation, TC-456 to TC-459 passed. One implementation slip: the first version called reload inside Promise.resolve().then(...), so the reload ran a microtask later and the three tests still failed. Calling reload directly fixed it.
- Device: Today stayed open and untouched from about 8:27 PM to 8:38 PM. At 8:38 PM, without leaving the tab, the status pill had changed to Overdue, the banner "1 dose overdue - Tap to log" was shown, and Step8Tap (7:38 PM) had the Overdue chip. The Upcoming to Due Now change itself was not watched on the device; it uses the same reload.

### 4. Checks

- Overdue banner: verified, see item 3.
- Editing a past Missed record in History: not verified. It needs a day that has ended, and the emulator was still on Dec 9 in the evening. The emulator clock cannot be changed (Operation not permitted).

### Tests

- npm test: 49 suites, 460 tests, all passing.

### Test data added on the emulator

- Step8Nav (8:06 PM), Step8Nav2 (8:12 PM), Step8Bg (8:18 PM), Step8Cold2 (8:23 PM), and Step8Refresh (8:27 PM) were added for the reminder tap and refresh checks. No medication was deleted.

### 5. Past Missed record in History could not be edited

- Problem: in History, the seeded past record "7:25 PM - Step8Fixed" on Tuesday, Dec 8 (Missed) opened the dose sheet, but Taken and Skipped were disabled and Save was disabled, so the record could never be changed.
- Cause: the shared dose sheet in src/ui/DoseSheetModal.js used one lock, locked = busy || !draft.canSave, for Taken, Skipped, the intake time, the note, and Save. A past Missed record starts with no status chosen and canSave false, because Save must wait until Taken or Skipped is chosen (TC-435). The sheet read that waiting state as locked, so the user could not choose a status. The draft rules themselves already allowed the choice (TC-436).
- Fix logic: getDoseSheetLocks in src/ui/doseActionSheet.js separates the two locks. editDisabled is true only while a save is running or when the dose is blocked, which is a pending interval dose that shows blockedMessage "Previous dose is not logged yet". saveDisabled is true when editing is disabled or when the draft has canSave false. The modal uses editDisabled for Taken, Skipped, the intake time, and the note, and saveDisabled for Save. So a past Missed record opens with Taken and Skipped enabled and Save disabled, and Save turns on after a choice. A pending interval dose still opens with its choices, note, and Save disabled, as before.
- TDD: getDoseSheetLocks was first added as a stub with the old rule (locked when !canSave). TC-460 failed on an assertion mismatch (expected editDisabled false, received true). TC-461 to TC-463 passed against the stub, because the old rule already matched them. After the change, TC-460 to TC-463 passed.
- Device: after a reload, History, Tue 8, the Missed row opened the sheet with Taken and Skipped enabled and Save disabled. Tapping Taken selected it, showed Actual intake time 7:25 PM, and enabled Save. After Save, the row showed "Taken at 7:25 PM" and Taken, and Tue 8 changed to "all doses taken". dose_logs row seed-past-missed-0001 changed from missed to taken, with taken_at 2026-12-09T00:25:00.000Z (7:25 PM on Dec 8, America/New_York). The app cannot set a past record back to Missed, so it stays Taken.
- Pending interval dose on Today: not checked on the device, because no pending dose existed. Step8Interval dose 1 was logged, so Dose 2 was "Upcoming - 9:14 PM". TC-462 covers the pending lock.
- Tests: npm test, 50 suites, 464 tests, all passing.
