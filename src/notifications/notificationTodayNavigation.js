// Decides when a reminder tap should open the Today tab (PRD: "Tapping a
// notification opens the app directly to Today."). Detection of the tap lives
// in notificationOpen.js; the root layout counts each tap as a new request.
// dismissTo pops stack screens such as Settings or a medication form back to
// the tabs and then shows the Today tab. It never pushes a new screen.

export const TODAY_HREF = "/today";

/**
 * @param {{ requestId?: number, handledRequestId?: number, navigationReady?: boolean }} input
 *   requestId counts reminder taps (0 = none yet); handledRequestId is the last
 *   request that already navigated; navigationReady is true once the root
 *   navigator has state (a cold-start tap can arrive before that).
 * @returns {{ navigate: false } | { navigate: true, href: string, method: "dismissTo" }}
 */
export function planNotificationTodayNavigation({
  requestId = 0,
  handledRequestId = 0,
  navigationReady = false,
} = {}) {
  if (!navigationReady || requestId <= 0 || requestId === handledRequestId) {
    return { navigate: false };
  }
  return { navigate: true, href: TODAY_HREF, method: "dismissTo" };
}
