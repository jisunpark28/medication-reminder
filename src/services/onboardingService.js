import { needsOnboarding } from "../domain/onboarding";

/**
 * Save the first-launch agreement from "Agree & Continue".
 * accept() writes the clock time to app_settings.onboarding_accepted_at.
 * If an acceptance time is already saved, it keeps that first time.
 * It does not ask for notification permission.
 * @param {{ settings: { get: Function, update: Function }, clock?: () => string }} deps
 *   clock returns an ISO string.
 */
export function createOnboardingService({ settings, clock = () => new Date().toISOString() }) {
  return {
    /**
     * @returns {Promise<string | null>} the saved acceptance time
     */
    async accept() {
      const row = await settings.get();
      if (!needsOnboarding(row)) {
        return row.onboarding_accepted_at;
      }
      const now = clock();
      await settings.update({ onboarding_accepted_at: now }, now);
      return now;
    },
  };
}