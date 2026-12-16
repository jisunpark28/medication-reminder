const SLOT_COLUMNS = `
  id, medication_id, schedule_id, medication_name_snapshot, dosage_snapshot,
  scheduled_date, scheduled_time, tz, dose_index, status, taken_at, note,
  created_at, updated_at`;

/**
 * SQL only. The medication name and dosage are copied into the log row as
 * snapshots, so later renames do not change history.
 * @param {ReturnType<import("../db/adapters").createExpoAdapter>} db
 */
export function createDoseLogRepository(db) {
  function toParams(input) {
    if (!input.medication) {
      throw new Error("medication is required for the snapshot");
    }
    return [
      input.id,
      input.medication.id,
      input.schedule_id ?? null,
      input.medication.name,
      input.medication.dosage ?? null,
      input.scheduled_date,
      input.scheduled_time,
      input.tz,
      input.dose_index ?? null,
      input.status,
      input.taken_at ?? null,
      input.note ?? null,
      input.now,
      input.now,
    ];
  }

  const INSERT_COLUMNS = `(${SLOT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  return {
    /**
     * Insert a log. `medication` is the medication row ({ id, name, dosage });
     * name and dosage are copied into the *_snapshot columns.
     * @param {{ id: string, medication: { id: string, name: string, dosage?: string|null },
     *   schedule_id?: string|null, scheduled_date: string, scheduled_time: string,
     *   tz: string, dose_index?: number|null, status: string, taken_at?: string|null,
     *   note?: string|null, now: string }} input
     * @returns {Promise<object>} the stored row
     */
    async create(input) {
      await db.run(`INSERT INTO dose_logs ${INSERT_COLUMNS}`, toParams(input));
      return this.getById(input.id);
    },

    /**
     * Like create, but INSERT OR IGNORE: a slot that already has a log is skipped.
     * @returns {Promise<boolean>} true if a row was inserted
     */
    async createIfAbsent(input) {
      const result = await db.run(
        `INSERT OR IGNORE INTO dose_logs ${INSERT_COLUMNS}`,
        toParams(input)
      );
      return result.changes > 0;
    },

    /** Get one log by id. Null if missing. */
    async getById(id) {
      return db.get("SELECT * FROM dose_logs WHERE id = ?", [id]);
    },

    /** List logs for one local date `YYYY-MM-DD`, by time then dose index. */
    async listByDate(dateKey) {
      return db.all(
        `SELECT * FROM dose_logs WHERE scheduled_date = ?
         ORDER BY scheduled_time, dose_index, id`,
        [dateKey]
      );
    },

    /** List logs from `fromDate` to `toDate` (both inclusive, `YYYY-MM-DD`). */
    async listByDateRange(fromDate, toDate) {
      return db.all(
        `SELECT * FROM dose_logs WHERE scheduled_date BETWEEN ? AND ?
         ORDER BY scheduled_date, scheduled_time, dose_index, id`,
        [fromDate, toDate]
      );
    },

    /**
     * Find the log of one slot. Interval slots use `{ doseIndex }`, fixed slots
     * use `{ time }` (`HH:MM`). Null if there is no log.
     * @param {string} medicationId
     * @param {string} dateKey
     * @param {{ doseIndex?: number, time?: string }} slot
     */
    async findSlot(medicationId, dateKey, slot) {
      if (slot?.doseIndex != null) {
        return db.get(
          `SELECT * FROM dose_logs
           WHERE medication_id = ? AND scheduled_date = ? AND dose_index = ?`,
          [medicationId, dateKey, slot.doseIndex]
        );
      }
      if (slot?.time != null) {
        return db.get(
          `SELECT * FROM dose_logs
           WHERE medication_id = ? AND scheduled_date = ?
             AND dose_index IS NULL AND scheduled_time = ?`,
          [medicationId, dateKey, slot.time]
        );
      }
      throw new Error("slot needs doseIndex or time");
    },

    /**
     * Set status, taken_at and updated_at. The schema CHECK requires taken_at
     * to be set only for 'taken'.
     * @returns {Promise<number>} rows changed
     */
    async updateStatus(id, status, takenAt, now) {
      const result = await db.run(
        "UPDATE dose_logs SET status = ?, taken_at = ?, updated_at = ? WHERE id = ?",
        [status, takenAt ?? null, now, id]
      );
      return result.changes;
    },

    /**
     * Set note and updated_at. Pass null to clear the note. Status and taken_at stay as they are.
     * @param {string} id
     * @param {string|null} note
     * @param {string} now ISO string
     * @returns {Promise<number>} rows changed
     */
    async updateNote(id, note, now) {
      const result = await db.run(
        "UPDATE dose_logs SET note = ?, updated_at = ? WHERE id = ?",
        [note ?? null, now, id]
      );
      return result.changes;
    },

    /** Hard-delete one log (Undo / Clear record). @returns {Promise<number>} rows changed */
    async remove(id) {
      const result = await db.run("DELETE FROM dose_logs WHERE id = ?", [id]);
      return result.changes;
    },
  };
}
