import { buildUpdateSet } from "./buildUpdate";

const UPDATABLE_COLUMNS = [
  "onboarding_accepted_at",
  "reduce_motion_override",
  "show_med_name_on_lock_screen",
  "notification_permission_asked_at",
  "last_reconciled_date",
];

/**
 * SQL only, for the single app_settings row with id = 'local'.
 * @param {ReturnType<import("../db/adapters").createExpoAdapter>} db
 */
export function createSettingsRepository(db) {
  return {
    /** Read the 'local' settings row. */
    async get() {
      return db.get("SELECT * FROM app_settings WHERE id = 'local'");
    },

    /**
     * Update allow-listed columns and updated_at. Throws on unknown columns
     * (including id and updated_at) or an empty `fields`.
     * @returns {Promise<number>} rows changed
     */
    async update(fields, now) {
      const { setSql, values } = buildUpdateSet(UPDATABLE_COLUMNS, fields);
      const result = await db.run(
        `UPDATE app_settings SET ${setSql}, updated_at = ? WHERE id = 'local'`,
        [...values, now]
      );
      return result.changes;
    },

    /** Read last_reconciled_date (`YYYY-MM-DD` or null). */
    async getLastReconciledDate() {
      const row = await db.get(
        "SELECT last_reconciled_date FROM app_settings WHERE id = 'local'"
      );
      return row ? row.last_reconciled_date : null;
    },

    /** Write last_reconciled_date and updated_at. @returns {Promise<number>} rows changed */
    async setLastReconciledDate(dateKey, now) {
      return this.update({ last_reconciled_date: dateKey }, now);
    },
  };
}
