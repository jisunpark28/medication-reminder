/**
 * Handle the "Agree & Continue" button on the first-launch notice.
 * Saves the agreement first, and opens Today only after the save succeeds.
 * If the database is not ready, or the save fails, the notice stays open.
 * @param {{ accept: null | (() => Promise<unknown>), goToToday: () => void }} deps
 * @returns {Promise<{ ok: true } | { ok: false, message: string }>}
 */
export async function agreeAndContinue({ accept, goToToday }) {
  if (typeof accept !== "function") {
    return { ok: false, message: "The app is still starting." };
  }
  try {
    await accept();
  } catch (error) {
    return { ok: false, message: error?.message || "Could not save your agreement." };
  }
  goToToday();
  return { ok: true };
}