/**
 * Decide whether the first-launch Safety and Privacy Notice should be shown.
 * The default app_settings row has onboarding_accepted_at = null, so a first
 * launch needs onboarding. A saved acceptance time means it is already done.
 * A missing row is treated the same as not accepted yet.
 * The caller should read settings before using this, so a returning user does
 * not briefly see the notice while the row is still loading.
 * @param {{ onboarding_accepted_at?: string | null } | null | undefined} settings
 * @returns {boolean}
 */
export function needsOnboarding(settings) {
  if (settings == null) {
    return true;
  }
  const acceptedAt = settings.onboarding_accepted_at;
  return acceptedAt == null || acceptedAt === "";
}