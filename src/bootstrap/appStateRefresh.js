/**
 * Call `refresh` each time the app comes back to the foreground (any state ->
 * 'active'). Moving between 'inactive' and 'background' does nothing, and an
 * 'active' event while already active is ignored. Covers returning from the
 * exact-alarm settings screen. Returns a function that stops listening.
 * @param {{ appState: { currentState: string, addEventListener: Function },
 *   refresh: () => Promise<unknown> | unknown }} deps
 *   `appState` is React Native's AppState (or a fake).
 * @returns {() => void}
 */
export function attachAppStateRefresh({ appState, refresh }) {
  let previous = appState.currentState;
  const subscription = appState.addEventListener("change", (next) => {
    const becameActive = next === "active" && previous !== "active";
    previous = next;
    if (becameActive) {
      Promise.resolve(refresh()).catch((error) => console.warn("Foreground refresh failed", error));
    }
  });
  return () => subscription.remove();
}