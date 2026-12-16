# 04. API & Sequence Diagrams

## 1. Layers

| Controller | v1.0 module |
| :--------- | :---------- |
| UIController | Screens and hooks |
| DomainController | DoseReconciler, ScheduleService, and UndoManager |
| EntityManager | Repositories (Expo SQLite) |
| NotificationController | NotificationScheduler (Expo Notifications) |
| CloudController | v1.1 Firebase callable client |

The actor talks only to UIController. EntityManager receives only get, persist, and remove.

## 2. Internal API (v1.0)

| Controller | Operation | Purpose |
| :--------- | :-------- | :------ |
| UIController | openApp() | Opens the app. |
| UIController | acceptNotice() | Accepts the safety notice. |
| UIController | saveMedication() | Saves a medication and schedule. |
| UIController | resumeApp() | Resumes the app and checks reminder health. |
| UIController | openToday() | Opens Today's dose list. |
| UIController | takeDose() | Logs a dose as taken. |
| UIController | undoDose() | Clears today's dose record. |
| DomainController | getOnboardingStatus() | Returns whether the safety notice was accepted. |
| DomainController | acceptOnboarding() | Saves first-launch consent. |
| DomainController | addMedication() | Creates medication and schedule records, then resyncs alarms. |
| DomainController | checkReminderHealth() | Requests permission once, then reads reminder status. |
| DomainController | getTodayDoses() | Reconciles past unlogged slots, then returns today's doses. |
| DomainController | recordTakenDose() | Persists a taken log and may schedule the next interval reminder. |
| DomainController | clearDoseRecord() | Deletes today's dose record. |
| EntityManager | get() | Loads records. |
| EntityManager | persist() | Saves records. |
| EntityManager | remove() | Deletes records. |
| NotificationController | requestPermission() | Creates the channel and requests notification permission. |
| NotificationController | getReminderHealth() | Reads permission and exact-alarm status. |
| NotificationController | scheduleNextReminder() | Schedules a one-shot interval reminder. |
| NotificationController | cancelReminder() | Cancels a scheduled reminder. |
| NotificationController | resyncAll() | Rebuilds local alarms from active schedules. |

## 3. Sequence Diagrams (v1.0)

**Design Tool:** Visual Paradigm - [Medication Reminder.vpp](./diagrams/Medication%20Reminder.vpp)

US-04a and US-04b split PRD US-04 into viewing Today and taking a dose.

### 3.1 US-01 Accept safety notice

Checks whether the notice was accepted and saves consent only on first launch.

![US-01 Accept safety notice](./diagrams/Sequence%20Diagram-us01-v1.0.png)

### 3.2 US-02 Add medication

Fixed times create one schedule per time; Every N hours creates one anchor schedule; then alarms are resynced.

![US-02 Add medication](./diagrams/Sequence%20Diagram-us02-v1.0.png)

### 3.3 US-03 Check reminder health

Checks notification permission and exact alarms on every launch or resume. The app does not read battery optimization; Settings only shows it as a guide step. Notification permission is requested once, after the first medication is saved, or from the Today banner or Settings; the diagram still shows the request on resume and a battery optimization status read.

![US-03 Check reminder health](./diagrams/Sequence%20Diagram-us03-v1.0.png)

### 3.4 US-04a View Today

Marks unlogged past slots as Missed, then loads today's doses.

![US-04a View Today](./diagrams/Sequence%20Diagram-us04a-v1.0.png)

### 3.5 US-04b Take dose

Logs the dose; for interval medications with doses left, schedules the next reminder only if it falls before 23:59.

![US-04b Take dose](./diagrams/Sequence%20Diagram-us04b-v1.0.png)

## 4. Cloud Functions (v1.1)

| Function | Caller | Request | Response |
| :------- | :----- | :------ | :------- |
| createInviteCode | Patient | - | code, expires_at |
| redeemInviteCode | Caregiver | code | caregiver_links/{subject_uid}_{viewer_uid}; sets used_by_uid |
| endCaregiverLink | Patient or caregiver | subject_uid, viewer_uid | ended_at, ended_by |
| deleteAccount | Patient | - | Cloud data and Firebase Auth account removed |

Read-only caregiver access is enforced by Firestore Security Rules.
