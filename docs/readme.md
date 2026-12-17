## Roadmap & Deliverables

### Phase 1: Design & Architecture

- `docs/01-prd.md` - Product requirements, MVP scope, and core user rules _(Completed)_
- `docs/02-ux-ui-wireframes.md` - Screen flows, state rules, and Figma wireframes _(Completed)_
- `docs/03-architecture-erd.md` - Local-first SQLite schema (ERD) and app architecture _(Completed)_
- `docs/04-api-sequence-diagrams.md` - Notification, check-in, and sync sequence flows _(Completed)_
- `docs/diagrams/architecture_v1.1.png` - System architecture diagram _(Completed)_
- `assets/` - 3D clay mascots, icons, and UI graphics _(Completed)_

### Phase 2: Local-First MVP Build

Built bottom-up: each layer is tested before the next one depends on it.

**`feat/phase2-sqlite-setup`** _(Merged)_

- `package.json` & `app.json` - Dependencies, Jest setup, and Expo configuration _(Completed)_
- `src/db/` - SQLite schema v1, migration, and safe init (the base layer) _(Completed)_
- `docs/05-test-plan.md` - Schema test cases TC-01 to TC-15 _(Completed)_

**`feat/phase2-med-schedule`** _(Merged)_

- `src/domain/time.js` - Pure time helpers and interval slots with the 23:59 cutoff; no DB needed _(Completed)_
- `src/domain/zonedTime.js` - IANA time zone helpers for local dates, times, and DST _(Completed)_
- `src/domain/reconcile.js` - Pure slot builder and findMissingSlots; no DB needed _(Completed)_
- `src/db/adapters.js` - Shared async DB adapter for the app (expo-sqlite) and Jest (better-sqlite3) _(Completed)_
- `src/repositories/` - SQL-only data access for medications, schedules, dose logs, and settings _(Completed)_
- `src/services/medicationService.js` - Medication and schedule CRUD in one transaction, with schedule rules _(Completed)_
- `src/services/doseReconciler.js` - Marks past unlogged dose slots as missed, using time helpers and repositories _(Completed)_

**`feat/phase2-notifications`** _(Merged)_

- `app.json` - Android notification and exact alarm permissions, plus the expo-notifications plugin _(Completed)_
- `src/domain/alarmPlan.js` - Pure alarm plan for daily and interval reminders _(Completed)_
- `src/services/scheduleService.js` and `startupSync.js` - Diffs and re-syncs `dose-` alarms; start-up reconcile then resync _(Completed)_
- `src/notifications/` - Channel, permissions, foreground handler, permission banner, and reminder tap handling _(Completed)_
- `src/bootstrap/` - Testable start-up runtime and foreground refresh _(Completed)_
- `src/db/adapters.js` - Expo adapter queues top-level transactions _(Completed)_
- `docs/05-test-plan.md` - Notification and start-up test cases TC-156 to TC-242 _(Completed)_

**`feat/phase2-medications-ui`** _(Merged)_

- `app/` - expo-router tab navigation (Medications, Today, History) with the Figma tab icons and a Settings gear _(Completed)_
- `app/` - Medications list, empty state, and add/edit form for fixed times and every-N-hours schedules, with soft delete _(Completed)_
- `src/notifications/firstSavePermission.js` - Notification permission on the first save and the exact-alarm explainer _(Completed)_
- `app/settings.js` - Permission status, reminders guide, local-only note, Reduce Motion, Safety & Privacy Notice, Privacy Policy, and version _(Completed)_
- `docs/privacy-policy.md` - Draft privacy policy, matching the in-app Privacy Policy screen _(Completed)_

**`feat/phase2-checkin-history`** _(Merged)_

- `app/` - Today check-in with Undo, next interval alarm, and History screens _(Completed)_

### Phase 3: Android MVP Launch (v1.0)

**`feat/phase3-onboarding`** _(Merged)_

- `app/onboarding.js` - First-launch Safety and Privacy Notice, shown until Agree & Continue _(Completed)_

**`chore/phase3-release`** _(In progress)_

- `eas.json` - EAS build and release profiles _(Completed)_
- `docs/privacy-policy.md` - Finalized privacy policy for distribution _(Completed)_
- `CHANGELOG.md` - v1.0 release notes _(Completed)_

### Phase 4: Cloud & Caregiver Sync (v1.1)

- `.env.example` - Environment variable template _(Planned)_
- `firestore.rules` - Cloud access and caregiver sharing rules _(Planned)_
- `functions/` - Backend/cloud sync handlers _(Planned)_
- `CHANGELOG.md` - v1.1 update notes _(Planned)_
