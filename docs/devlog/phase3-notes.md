# Phase 3 Onboarding - Code Notes

## onboarding Step 1 - Decide whether the notice is needed

- Added `needsOnboarding(settings)` in `src/domain/onboarding.js`. It returns true when the settings row is missing, or when `onboarding_accepted_at` is null or an empty string. A saved acceptance time returns false.
- TDD: the tests were written first and run against a stub that always returned false. TC-464, TC-466, and TC-467 failed with Expected true, Received false. TC-465 expected false, so it passed against that stub. After the real decision was added, TC-464 to TC-467 passed.
- Commit: `7518684 feat(onboarding): decide whether the first-launch notice is needed`.

## onboarding Step 2 - Save the acceptance time

- Added `createOnboardingService` in `src/services/onboardingService.js`. `accept()` stores the clock time in `onboarding_accepted_at` and `updated_at`. If an acceptance time is already stored, a later `accept()` keeps the first time. It does not ask for notification permission.
- TDD: the tests were written first and run while `accept()` did nothing. TC-468, TC-469, and TC-470 failed on an assertion mismatch. TC-471 checks that the other settings columns stay unchanged, so it passed before the save logic. After the implementation, TC-468 to TC-471 passed.
- Commit: `d7669e4 feat(onboarding): save the acceptance time on Agree and Continue`.

## onboarding Step 3 - First-launch notice screen

- Added the wireframe 01 screen in `app/onboarding.js`: the capsule mascot, "Before you start", the same two cards as the Settings Safety & Privacy Notice, a Privacy Policy link, "Agree & Continue", and "Stored locally on this device". The screen does not ask for notification permission.
- `agreeAndContinue` in `src/ui/onboardingAgree.js` saves the agreement with `accept()`, and opens Today only after the save succeeds. If the save fails, or the database is not ready, the screen stays and shows the error.
- `app/_layout.js` registers the onboarding route with the header hidden. `composeApp.js` and `useAppStartup.js` expose `onboardingService`.
- TDD: TC-472, TC-473, and TC-474 were run before the implementation and failed on an assertion mismatch. After the implementation, all three passed.
- At this step the app still opened the tabs on launch. Connecting the notice to app start was Step 4.
- Commit: `ba7d383 feat(onboarding): add the first-launch notice screen`.

## onboarding Step 4 - Show the notice before agreement

- Added the pure decisions in `src/domain/onboardingGate.js`. `onboardingGateStatus` returns loading, needed, done, or error. `planOnboardingRedirect` sends any path except `/onboarding` and `/privacy-policy` to `/onboarding` when the notice is needed. `shouldCoverStartup` keeps a loading cover while settings are loading, and while the notice is needed but the current path is not the notice or the Privacy Policy.
- `src/bootstrap/OnboardingGate.js` replaces the route with `/onboarding` and draws a white "Loading..." cover. The root layout renders it above the stack.
- Agree & Continue calls `markOnboardingAccepted` after the save and before `router.replace("/today")`, so the gate does not send Today back to the notice.
- Before agreement, a reminder tap is held instead of opening Today. The held tap opens Today once the gate is done. After agreement, a reminder tap opens Today as before.
- Android back on the notice exits the app when the notice is the screen that can go back. Back from the Privacy Policy returns to the notice. The notice also sets `gestureEnabled: false`.
- If the database or the settings read fails, the gate is error and the app is shown as before, so the "DB error" message stays visible.
- `readSettings()` was added to `onboardingService` so start-up can read the settings row without saving anything.
- TDD: TC-475 to TC-486 failed against a placeholder that returned "stub", then passed after the implementation. TC-487, TC-488, and TC-490 failed because a tap before agreement opened Today, then passed. TC-489 checks the existing behavior after agreement, so it passed before the change.
- Commit: `85c1105 feat(onboarding): show the first-launch notice before agreement`.

**Lesson learned: TDD order**

- Step 4: TC-491 and TC-492 first failed with a TypeError, because `readSettings` did not exist yet. That is not an assertion failure. They were run again against a placeholder that returned `{}`, which produced assertion failures, and then the implementation made them pass.

## onboarding Step 5 - Device checks

- Emulator: emulator-5554, development build. The emulator date during these checks was Wednesday, Dec 9, 2026. After a force-stop, opening the app shows the Expo Dev Launcher first, and the development server `http://10.0.0.201:8081` has to be opened to load the app.
- Before agreement, the saved `onboarding_accepted_at` was empty.
- The notice matched wireframe 01: mascot, "Before you start", the two cards, Privacy Policy, Agree & Continue, and "Stored locally on this device".
- Privacy Policy opened from the notice before agreement. The header back button and Android back both returned to the notice.
- Android back on the notice left the app for the launcher and did not show the tabs.
- Relaunch before agreement ended on the notice.
- A reminder tap that started the app before agreement ended on the notice, not Today. The process was stopped with `am kill` while the app was in the background, because force-stop removes the posted reminder. The tap opened the Dev Launcher first, and the notice appeared after the bundle loaded.
- A reminder that arrived while the notice was in the foreground left the notice on screen. Tapping that reminder from the notification shade also left the notice on screen.
- Agree & Continue opened Today and saved `onboarding_accepted_at` as `2026-12-10T04:02:54.094Z`.
- Relaunch after agreement opened Medications and did not show the notice.
- After agreement, tapping a reminder while the app was in the background opened Today.
- After agreement, the process was stopped with `am kill` while the reminder stayed posted. Tapping it opened the Dev Launcher, and after the bundle loaded the app opened Today. The notice did not appear.
- Known and left as is: before agreement, for about one second while settings are still loading, the Medications header, the plus button, and the bottom tabs stay visible around "Loading...". The white cover hides the middle of the screen, but not the stack header or the tab bar. On the reminder-tap start before agreement, a back chevron was also visible for one frame when the notice first appeared. This was reviewed and left unchanged.
- The Step8Tap schedule time was changed to create reminders for these checks, then restored to 19:38. The acceptance time saved by Agree & Continue was left in place.
- Tests: `npm test`, 54 suites, 493 tests, all passing.

## onboarding Step 6 - Branch summary

- Built: `needsOnboarding`, saving the acceptance time, the first-launch notice screen, and the start-up gate that shows the notice until agreement and holds a reminder tap until then.
- Tests: 54 suites, 493 tests, all passing with `npm test`.
- Device: first launch, relaunch, and reminder taps were checked before and after agreement on the emulator.
- Left as is: the brief header and tab bar visibility while settings load before agreement.
- Next branch: `chore/phase3-release`.

## release Step 1 - Review the production profile

- Branch: `chore/phase3-release` for issue #14, Phase 3: Release preparation.
- Reviewed the `production` profile in `eas.json`. It uses `autoIncrement: true`, and `cli.appVersionSource` is `remote`, so EAS manages the Android versionCode. `submit.production` is empty.
- No file was changed in this step. `eas.json` was added earlier in `e2a6485`.

## release Step 2 - Finalize the privacy policy

- Finalized `docs/privacy-policy.md` for distribution and kept the in-app Privacy Policy in `src/content/privacyPolicy.js` identical to it. The date changed to 2026-12-16, the dose history now names any note added to a dose, and the app settings now name the first-launch acceptance time and the Reduce Motion choice.
- TC-493 checks the finalized wording.
- Commit: `2859ec8 docs(privacy): finalize the v1.0 privacy policy`.

## release Step 3 - Add the v1.0 release notes

- Added `CHANGELOG.md` with the v1.0.0 release notes, based on Keep a Changelog. The version is marked Unreleased.
- Commit: `027f142 docs(changelog): add v1.0 release notes`.

## release Step 4 - Update the README progress

- `README.md` now shows Phase 3 as in progress. `docs/readme.md` lists `feat/phase3-onboarding` as merged and `chore/phase3-release` as in progress, with `eas.json`, `docs/privacy-policy.md`, and `CHANGELOG.md` marked completed.
- Commit: `473d694 docs(readme): mark Phase 3 in progress and record release preparation`.

## release Step 5 - First production build

- Production build `0246775e-2a36-4d00-8ceb-774c4eb81b5a` finished. Version 1.0.0, versionCode 2. The artifact is an Android App Bundle, `app-release.aab`.
- The build log shows expo doctor with 18/20 checks passed and 2 checks failed: the missing direct peer dependency `expo-font`, and version mismatches for `expo`, `expo-dev-client`, `expo-notifications`, `expo-router`, `expo-sqlite`, `expo-status-bar`, `react-native`, `react-native-screens`, and `jest-expo`.
- After this build, the short reminder alarm and the dependency fixes were added, and the Gradle security warning was reviewed.

## release Step 5a - Reminder alarm sound

- Added `assets/sounds/reminder_alarm.mp3`, about 7 seconds long.
- The `expo-notifications` plugin in `app.json` now lists `./assets/sounds/reminder_alarm.mp3` in its `sounds` option, so the sound is bundled in the app.
- In `src/notifications/channel.js`, the channel id changed from `reminders` to `reminders-v2`. Android keeps the sound of a channel that already exists, so a device that created `reminders` with the default sound needs a new channel to play the custom sound. `CHANNEL_SOUND` is `reminder_alarm.mp3`, and the channel is created with that sound.
- HIGH importance and PRIVATE lock-screen visibility are unchanged.
- TDD: each new test was run alone before the implementation and failed.
  - TC-494 failed with Expected "reminders-v2", Received "reminders".
  - TC-495 failed because the channel was created without the sound.
  - TC-496 failed because the `expo-notifications` plugin was still the plain string `"expo-notifications"`.
  - After the implementation, TC-494, TC-495, and TC-496 passed.
- Test update: TC-156, TC-175, TC-192, and TC-198 asserted the old channel id `reminders`, so they were updated to `reminders-v2` after the code change. They are existing tests that were adjusted, not new red-first tests.

## release Step 5b - Dependency fixes

- Updated dependencies within SDK 58, as `npx expo install` suggested:
  - `expo` ~58.1.0 to ~58.1.4
  - `expo-dev-client` ~58.0.22 to ~58.0.23
  - `expo-notifications` ~58.1.11 to ~58.1.12
  - `expo-router` ~58.0.34 to ~58.1.1
  - `expo-sqlite` ~58.0.18 to ~58.0.19
  - `expo-status-bar` ~58.0.5 to ~58.0.6
  - `react-native` 0.88.1 to 0.88.2
  - `react-native-screens` ~4.30.1 to ~4.31.0
  - `jest-expo` ~58.0.16 to ~58.0.17
  - `expo-font` added as a direct dependency, ~58.0.12
- `npx expo install` also appended `expo-font` and `expo-status-bar` to the `plugins` list in `app.json`. Without props they do not change the app config, so they were left in place.
- After the fix, local `npx expo-doctor` reports 20/20 checks passed.

## release Step 5c - Gradle security warning review

- The earlier build showed the Gradle advisory GHSA-586q-8676-p43q for Gradle 9.4.1. It was reviewed and does not apply to this project.
- The advisory applies only when the build uses precompiled script plugins: `*.gradle.kts` files in `buildSrc`, or an included build that applies `kotlin-dsl`. The generated `android` project had no `buildSrc` and no such `kotlin-dsl` usage.
- Gradle 9.4.1 comes from the Expo SDK 58 template, and EAS regenerates `/android` for each build, so the Gradle version was not changed.
- The later production build log does not contain the advisory text.

## release Step 5d - Second production build

- Production build `a97d65fc-a359-48ef-ae32-139f0fbca978` finished on 2026-12-16 at 5:24 PM ET. Version 1.0.0, versionCode 4. The artifact is `app-release.aab`.
- The build log shows "20/20 checks passed. No issues detected!", "Welcome to Gradle 9.4.1!", and "BUILD SUCCESSFUL in 20m 47s". The app config read by the builder includes the `sounds` entry with `./assets/sounds/reminder_alarm.mp3`.
- EAS labeled the build with commit `473d694`, but the upload also included the local uncommitted reminder sound and dependency changes.
- The build was not submitted to Google Play.

## release Step 5e - Revert to the Android default reminder sound

- The short reminder sound repeats the word medication aloud. That can reveal a medication reminder to people nearby, and hearing it repeat can feel tiring. The spoken sound is deferred, and it may be considered later as an optional choice in Settings.
- `src/notifications/channel.js` is back to the committed version. `CHANNEL_ID` is `reminders` again, and the channel is created without a custom sound, so Android plays its default notification sound. HIGH importance and PRIVATE lock-screen visibility are unchanged.
- The earlier `reminders` channel was created without a custom sound. Devices that installed the spoken-sound build already have `reminders-v2` with that sound, so the app returns to `reminders` instead of keeping `reminders-v2` and removing its sound.
- In `app.json`, the `expo-notifications` plugin is the plain string `"expo-notifications"` again, with no `sounds` list. The `expo-font` and `expo-status-bar` plugins from the dependency fix stay.
- `assets/sounds/reminder_alarm.mp3` is kept locally for later and is not bundled in the app.
- TDD: each new test was run alone before the implementation and failed.
  - TC-497 failed with Expected "reminders", Received "reminders-v2".
  - TC-498 failed because the channel was still `reminders-v2` and still included `sound: "reminder_alarm.mp3"`.
  - TC-499 failed because the `expo-notifications` plugin still listed `./assets/sounds/reminder_alarm.mp3`.
- Test update: TC-156, TC-175, TC-192, TC-198, TC-494, TC-495, and TC-496 were existing tests that asserted the spoken sound or `reminders-v2`. They were adjusted to the default sound and `reminders`. They are not new red-first tests.
- `npm test`: 55 suites, 500 tests, all passing.
- The second production build still contains the spoken sound, so another production build is needed.

## release Step 5f - Third production build

- Production build `20380c16-d016-430a-af6b-2c791b337b56` finished on 2026-12-16 at 10:31 PM ET. Version 1.0.0, versionCode 5. The artifact is `app-release.aab`.
- The build log shows "20/20 checks passed. No issues detected!", "Welcome to Gradle 9.4.1!", and "BUILD SUCCESSFUL in 14m 39s". The app config read by the builder lists `"expo-notifications"` as a plain plugin with no `sounds` list, and the log does not mention `reminder_alarm.mp3`, so the spoken sound is not included.
- EAS labeled the build with commit `473d694`, but the upload also included the local uncommitted revert to the Android default reminder sound. That revert was committed later as `4c86b66`.
- The build was not submitted to Google Play.

## release Step 6 - Branch summary

- Built: finalized privacy policy, v1.0 release notes, README progress, dependency updates, and three production Android App Bundles. A short reminder alarm was added on the `reminders-v2` channel, then reverted so reminders use the Android default sound on the `reminders` channel again.
- Tests: `npm test`, 55 suites, 500 tests, all passing.
- Not committed yet: these devlog notes.
- Later, outside this branch: notification checks on a real Android device, then the Google Play Console steps. The app is not published.

