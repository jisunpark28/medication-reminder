import { buildUpdateSet } from "./buildUpdate";

const UPDATABLE_COLUMNS = ["time_of_day", "is_active", "effective_from"];

/**
 * SQL only. Rules such as "an interval medication has exactly one schedule row"
 * belong to the service layer, not here.
 * @param {ReturnType<import("../db/adapters").createExpoAdapter>} db
 */
export function createScheduleRepository(db) {
  return {
    /**
     * Insert a schedule. effective_from defaults to `now`.
     * @param {{ id: string, medication_id: string, time_of_day: string,
     *   is_active?: number, effective_from?: string, now: string }} input
     * @returns {Promise<object>} the stored row
     */
    async create(input) {
      await db.run(
        `INSERT INTO medication_schedules (
          id, medication_id, time_of_day, is_active,
          created_at, effective_from, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id,
          input.medication_id,
          input.time_of_day,
          input.is_active ?? 1,
          input.now,
          input.effective_from ?? input.now,
          input.now,
        ]
      );
      return this.getById(input.id);
    },

    /** Get one schedule by id, including soft-deleted rows. Null if missing. */
    async getById(id) {
      return db.get("SELECT * FROM medication_schedules WHERE id = ?", [id]);
    },

    /** List a medication's schedules that are not soft-deleted, by time. */
    async listByMedication(medicationId) {
      return db.all(
        `SELECT * FROM medication_schedules
         WHERE medication_id = ? AND deleted_at IS NULL
         ORDER BY time_of_day, id`,
        [medicationId]
      );
    },

    /** Count schedules that are not soft-deleted and have is_active = 1. */
    async countActiveByMedication(medicationId) {
      const row = await db.get(
        `SELECT COUNT(*) AS n FROM medication_schedules
         WHERE medication_id = ? AND deleted_at IS NULL AND is_active = 1`,
        [medicationId]
      );
      return row.n;
    },

    /**
     * Update allow-listed columns and updated_at on a non-deleted row.
     * @returns {Promise<number>} rows changed
     */
    async update(id, fields, now) {
      const { setSql, values } = buildUpdateSet(UPDATABLE_COLUMNS, fields);
      const result = await db.run(
        `UPDATE medication_schedules SET ${setSql}, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [...values, now, id]
      );
      return result.changes;
    },

    /** Soft-delete one schedule. @returns {Promise<number>} rows changed */
    async softDelete(id, now) {
      const result = await db.run(
        `UPDATE medication_schedules SET deleted_at = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [now, now, id]
      );
      return result.changes;
    },

    /** Soft-delete all live schedules of a medication. @returns {Promise<number>} rows changed */
    async softDeleteByMedication(medicationId, now) {
      const result = await db.run(
        `UPDATE medication_schedules SET deleted_at = ?, updated_at = ?
         WHERE medication_id = ? AND deleted_at IS NULL`,
        [now, now, medicationId]
      );
      return result.changes;
    },

    /** Read v_active_schedules (active, non-deleted schedule + medication). */
    async listActiveView() {
      return db.all(
        "SELECT * FROM v_active_schedules ORDER BY time_of_day, schedule_id"
      );
    },
  };
}
