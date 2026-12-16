# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - Unreleased

First Android release of medication-reminder. The app stores medication data only on the device.

### Added

- First-launch Safety and Privacy Notice. Agree & Continue saves the acceptance time and opens Today. The notice is not shown again after agreement, and a reminder tap cannot skip it before agreement.
- Medications list, and an add or edit form for fixed daily times and every-N-hours schedules.
- Pause, resume, and soft delete for a medication. Deleting a medication cancels its reminders and keeps past dose history.
- Local Android reminders for daily times and interval doses, rescheduled when medications or dose records change.
- Notification permission on the first medication save, and an exact-alarm explanation when exact alarms are not allowed.
- Privacy-safe lock-screen reminders, which use generic text by default.
- Today check-in with Taken and Skipped, Undo, Log all as taken, and a dose action sheet for the intake time and an optional note.
- History with weekly and daily dose records.
- Settings with notification and exact-alarm status, a reminders guide, a local-only data note, Reduce Motion, the Safety & Privacy Notice, the Privacy Policy, and the app version.
- Local SQLite storage, with Android backup turned off.

### Not included in 1.0.0

- Sorting active medications to the top of the Medications list.
- Swipe to delete a medication.
- A setting to show medication names on the lock screen.
- Cloud sync and caregiver sharing, planned for version 1.1.
