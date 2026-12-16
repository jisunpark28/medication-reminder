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
