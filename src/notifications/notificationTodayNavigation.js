// Decides when a reminder tap should open the Today tab (PRD: "Tapping a
// notification opens the app directly to Today."). Detection of the tap lives
// in notificationOpen.js; the root layout counts each tap as a new request.
// navigate is used because the tab navigator handles NAVIGATE. dismissTo sends
// POP_TO, which the tab navigator does not handle, so a tap left the current tab
// selected. navigate switches to the Today tab and pops stack screens such as
// Settings or a medication form back to the tabs. It never pushes a new screen.

export const TODAY_HREF = "/today";

/**
 * @param {{ requestId?: number, handledRequestId?: number, navigationReady?: boolean }} input
 *   requestId counts reminder taps (0 = none yet); handledRequestId is the last
 *   request that already navigated; navigationReady is true once the root
 *   navigator has state (a cold-start tap can arrive before that).
 *   gateStatus is the onboarding gate ("loading", "needed", "done", "error").
 *   While it is "loading" or "needed", a tap waits instead of opening Today,
 *   so the first-launch notice cannot be skipped. The waiting tap opens Today
 *   once the status becomes "done".
 * @returns {{ navigate: false } | { navigate: true, href: string, method: "navigate" }}
 */
export function planNotificationTodayNavigation({
  requestId = 0,
  handledRequestId = 0,
  navigationReady = false,
  gateStatus = "done",
} = {}) {
  if (gateStatus === "loading" || gateStatus === "needed") {
    return { navigate: false };
  }
  if (!navigationReady || requestId <= 0 || requestId === handledRequestId) {
    return { navigate: false };
  }
  return { navigate: true, href: TODAY_HREF, method: "navigate" };
}
