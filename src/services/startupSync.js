/**
 * App start: fill past days with missed logs, then resync alarms. A failure in
 * one step is reported to `onError` and does not stop the next step or the app.
 * @param {{ reconciler: { reconcile: () => Promise<unknown> },
 *   scheduler: { resyncAll: () => Promise<unknown> },
 *   onError?: (step: "reconcile"|"resync", error: unknown) => void }} deps
 * @returns {Promise<unknown>} the resync result, or null when it failed
 */
export async function runStartupSync({
  reconciler,
  scheduler,
  onError = (step, error) => console.warn(`Startup ${step} failed`, error),
}) {
  try {
    await reconciler.reconcile();
  } catch (error) {
    onError("reconcile", error);
  }
  try {
    return await scheduler.resyncAll();
  } catch (error) {
    onError("resync", error);
    return null;
  }
}
