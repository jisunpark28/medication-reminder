import { buildUpdateSet } from "./buildUpdate";

const UPDATABLE_COLUMNS = [
  "name",
  "form",
  "dosage",
  "instructions",
  "prescriber",
  "schedule_type",
  "doses_per_day",
  "interval_minutes",
  "is_active",
];

/**
 * SQL only. The caller passes `id` and `now` (ISO string); rows use column names.
 * @param {ReturnType<import("../db/adapters").createExpoAdapter>} db
 */
export function createMedicationRepository(db) {
  return {
    /**
     * Insert a medication. created_at and updated_at are set to `now`.
     * @param {{ id: string, name: string, form?: string, dosage?: string|null,
     *   instructions?: string|null, prescriber?: string|null, schedule_type?: string,
     *   doses_per_day?: number|null, interval_minutes?: number|null,
     *   is_active?: number, now: string }} input
     * @returns {Promise<object>} the stored row
     */
    async create(input) {
      await db.run(
        `INSERT INTO medications (
          id, name, form, dosage, instructions, prescriber,
          schedule_type, doses_per_day, interval_minutes,
          is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id,
          input.name,
          input.form ?? "tablet",
          input.dosage ?? null,
          input.instructions ?? null,
          input.prescriber ?? null,
          input.schedule_type ?? "fixed",
          input.doses_per_day ?? null,
          input.interval_minutes ?? null,
          input.is_active ?? 1,
          input.now,
          input.now,
        ]
      );
      return this.getById(input.id);
    },

    /** Get one medication by id, including soft-deleted rows. Null if missing. */
    async getById(id) {
      return db.get("SELECT * FROM medications WHERE id = ?", [id]);
    },

    /** List medications with deleted_at IS NULL (paused ones included), by name. */
    async listActive() {
      return db.all(
        `SELECT * FROM medications WHERE deleted_at IS NULL
         ORDER BY name COLLATE NOCASE, id`
      );
    },

    /**
     * Update allow-listed columns and updated_at on a non-deleted row.
     * Throws on unknown columns or an empty `fields`.
     * @returns {Promise<number>} rows changed (0 if missing or soft-deleted)
     */
    async update(id, fields, now) {
      const { setSql, values } = buildUpdateSet(UPDATABLE_COLUMNS, fields);
      const result = await db.run(
        `UPDATE medications SET ${setSql}, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [...values, now, id]
      );
      return result.changes;
    },

    /**
     * Set deleted_at and updated_at to `now`. Already-deleted rows are untouched.
     * @returns {Promise<number>} rows changed
     */
    async softDelete(id, now) {
      const result = await db.run(
        `UPDATE medications SET deleted_at = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [now, now, id]
      );
      return result.changes;
    },
  };
}
