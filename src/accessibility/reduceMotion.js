/**
 * Reduce Motion: follow the OS setting unless the user chose otherwise.
 * app_settings.reduce_motion_override is a tri-state: NULL = follow the OS,
 * 0 = motion forced on, 1 = motion forced off (reduced).
 */

/**
 * The effective value: an override wins, otherwise the OS value.
 * @param {{ os: boolean, override: boolean|null }} input
 * @returns {boolean}
 */
export function resolveReduceMotion({ os, override }) {
  return override === null || override === undefined ? Boolean(os) : Boolean(override);
}

/**
 * What to store when the user flips the toggle. A choice equal to the OS value
 * is not an override, so it clears the override (null) and the app keeps
 * following the OS.
 * @param {{ os: boolean, desired: boolean }} input
 * @returns {boolean|null}
 */
export function overrideForToggle({ os, desired }) {
  return Boolean(desired) === Boolean(os) ? null : Boolean(desired);
}

/**
 * Read and write the override through the settings repository.
 * @param {{ settings: { get: () => Promise<object>, update: (fields: object, now: string) => Promise<number> },
 *   clock?: () => string }} deps
 */
export function createReduceMotionSettings({ settings, clock = () => new Date().toISOString() }) {
  return {
    /** @returns {Promise<boolean|null>} null when the app follows the OS */
    async getOverride() {
      const row = await settings.get();
      const value = row ? row.reduce_motion_override : null;
      return value === null || value === undefined ? null : value === 1;
    },

    /** Store the result of a toggle flip (or clear the override). */
    async setFromToggle({ os, desired }) {
      const override = overrideForToggle({ os, desired });
      await settings.update(
        { reduce_motion_override: override === null ? null : override ? 1 : 0 },
        clock()
      );
    },
  };
}
