# Privacy Policy

Last updated: 2026-12-16

medication-reminder (version 1.0) is a personal medication reminder app for Android. This policy explains what the app does with your information.

## What the app stores

- Your medications: name, form, dosage, instructions, prescriber, and reminder schedule.
- Your dose history: when each dose was taken, skipped, or missed, and any note you add.
- Your app settings, such as when you accepted the first-launch notice, whether notifications were already requested, and your Reduce Motion choice.

## Where your data is stored

All of this is stored only on your phone, in a local SQLite database. The app has no account, no sign-up, and no server. It does not send your medication or dose data over the network.

## Backups and new phones

The app sets android:allowBackup to false, so Android does not copy the database to Google Backup. In version 1.0, your data does not transfer when you switch phones.

## Notifications and alarms

The app asks for permission to show notifications (POST_NOTIFICATIONS) and, on Android 12 and later, to schedule exact alarms (SCHEDULE_EXACT_ALARM). These permissions are used only to show your medication reminders at the times you set. Lock screen reminders use generic text by default.

## No ads, analytics, or tracking

The app contains no advertising, no analytics, and no tracking of your activity.

## Deleting your data

- To remove one medication, open it in the app and tap Delete Medication. Its reminders are cancelled and it no longer appears in your list. Past dose history stays on your phone.
- To remove all app data, clear the app's storage in Android Settings (Apps, medication-reminder, Storage, Clear data), or uninstall the app.

## Medical notice

This app is not a medical device. It is a reminder tool only and does not provide medical advice, diagnosis, or treatment recommendations.

## Changes to this policy

If a later version uses your data differently, such as the cloud sync planned for version 1.1, this policy will be updated before that version is released.

## Contact

Questions about this policy: open an issue at https://github.com/jisunpark28/medication-reminder/issues
