// Keeps the Today list current while the Today tab stays open.
//
// Problem: Today loaded its list only when the tab gained focus
// (useFocusEffect). While the user stayed on Today, time kept passing but the
// list did not reload, so an Upcoming dose did not change to Due Now at its
// time, and Due Now did not change to Overdue after 60 minutes. The states
// depend on the current time (buildTodayView), so they only changed after
// leaving the tab and coming back.
//
// Solution: while Today is focused and the app is in the foreground, reload
// the list every 30 seconds. Each reload calls checkInService.getToday(),
// which builds the view with the current time, so Upcoming, Due Now, Overdue,
// and a new day after midnight appear without leaving the tab. Coming back to
// the foreground while Today is focused reloads right away. The timer stops
// when Today loses focus, when the app goes to the background, and on unmount.

export const TODAY_REFRESH_INTERVAL_MS = 30000;

/**
 * @param {{ reload: () => unknown, intervalMs?: number }} deps
 *   reload reads the Today list again (for example the screen's load()).
 * @returns {{ setFocused: (focused: boolean) => void,
 *   setAppActive: (active: boolean) => void, stop: () => void }}
 *   setFocused is called when Today gains or loses focus; setAppActive when
 *   the app enters or leaves the foreground; stop on unmount.
 */
export function createTodayAutoRefresh({ reload, intervalMs = TODAY_REFRESH_INTERVAL_MS } = {}) {
  let focused = false;
  let appActive = true;
  let timer = null;

  const run = () => {
    try {
      Promise.resolve(reload()).catch((error) => console.warn("Today auto refresh failed", error));
    } catch (error) {
      console.warn("Today auto refresh failed", error);
    }
  };

  const stopTimer = () => {
    if (timer != null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const syncTimer = () => {
    if (focused && appActive) {
      if (timer == null) {
        timer = setInterval(run, intervalMs);
      }
    } else {
      stopTimer();
    }
  };

  return {
    setFocused(next) {
      focused = Boolean(next);
      syncTimer();
    },
    setAppActive(next) {
      const becameActive = Boolean(next) && !appActive;
      appActive = Boolean(next);
      syncTimer();
      if (becameActive && focused) {
        run();
      }
    },
    stop() {
      focused = false;
      stopTimer();
    },
  };
}