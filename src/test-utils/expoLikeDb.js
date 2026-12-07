/**
 * A stand-in for an expo-sqlite SQLiteDatabase, backed by better-sqlite3, for
 * tests of createExpoAdapter. Like the real one, withTransactionAsync is not
 * exclusive: a second one started while the first is open throws SQLite's
 * "cannot start a transaction within a transaction". Awaits between statements
 * let other work run in between, as on a device.
 * @param {import("better-sqlite3").Database} raw
 */
export function createExpoLikeDb(raw) {
  return {
    async runAsync(sql, params = []) {
      const result = raw.prepare(sql).run(...params);
      return { changes: result.changes, lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async getFirstAsync(sql, params = []) {
      return raw.prepare(sql).get(...params);
    },
    async getAllAsync(sql, params = []) {
      return raw.prepare(sql).all(...params);
    },
    async withTransactionAsync(task) {
      raw.exec("BEGIN");
      try {
        await task();
        raw.exec("COMMIT");
      } catch (error) {
        if (raw.inTransaction) {
          raw.exec("ROLLBACK");
        }
        throw error;
      }
    },
  };
}