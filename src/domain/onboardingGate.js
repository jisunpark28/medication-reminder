// Startup gate for the first-launch Safety and Privacy Notice (US-01).
// Pure decisions used by the root layout and the notification opener:
// - onboardingGateStatus: is the app still loading settings, does it need the
//   notice, or is onboarding done?
// - planOnboardingRedirect: before agreement, send any app screen back to the
//   notice, except the notice itself and the Privacy Policy opened from it.
// - shouldCoverStartup: keep a loading screen on top until the right first
//   screen is showing, so neither the tabs nor the notice flash by mistake.

import { needsOnboarding } from "./onboarding";

export const ONBOARDING_HREF = "/onboarding";

// Screens a user may open before agreeing: the notice and the Privacy Policy.
const OPEN_BEFORE_AGREEMENT = [ONBOARDING_HREF, "/privacy-policy"];

/**
 * @param {{ settingsLoaded?: boolean, settings?: object | null,
 *   settingsError?: boolean, acceptedInSession?: boolean }} input
 *   settingsLoaded is true once the settings row was read; settingsError is true
 *   when the database or the settings read failed; acceptedInSession is true
 *   after Agree & Continue saved the agreement in this run of the app.
 * @returns {"loading" | "needed" | "done" | "error"}
 */
export function onboardingGateStatus({
  settingsLoaded = false,
  settings = null,
  settingsError = false,
  acceptedInSession = false,
} = {}) {
  if (acceptedInSession) {
    return "done";
  }
  if (settingsError) {
    return "error";
  }
  if (!settingsLoaded) {
    return "loading";
  }
  return needsOnboarding(settings) ? "needed" : "done";
}

function isOpenBeforeAgreement(pathname) {
  return OPEN_BEFORE_AGREEMENT.includes(pathname);
}

/**
 * @param {{ status: string, pathname?: string }} input
 * @returns {string | null} the href to replace the current screen with, or null
 */
export function planOnboardingRedirect({ status, pathname } = {}) {
  if (status !== "needed" || isOpenBeforeAgreement(pathname)) {
    return null;
  }
  return ONBOARDING_HREF;
}

/**
 * @param {{ status: string, pathname?: string }} input
 * @returns {boolean} true while a loading screen should cover the navigator
 */
export function shouldCoverStartup({ status, pathname } = {}) {
  if (status === "loading") {
    return true;
  }
  return status === "needed" && !isOpenBeforeAgreement(pathname);
}