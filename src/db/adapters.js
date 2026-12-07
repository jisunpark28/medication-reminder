/**
 * Tiny async DB interface shared by all repositories. Positional `?` params only.
 *   run(sql, params)  -> Promise<{ changes, lastInsertRowId }>
 *   get(sql, params)  -> Promise<row | null>   (first row)
 *   all(sql, params)  -> Promise<row[]>
 *   transaction(fn)   -> Promise<result of fn>  (COMMIT on success, ROLLBACK on error;
 *                        never call it inside another transaction)
 * This file imports nothing, so Jest can load it without expo-sqlite.
 */

/**
 * Wrap an expo-sqlite SQLiteDatabase (the object getDatabase() resolves to).
 * @param {import("expo-sqlite").SQLiteDatabase} expoDb
 */
export function createExpoAdapter(expoDb) {
  return {
    async run(sql, params = []) {
      const result = await expoDb.runAsync(sql, params);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowId };
    },
    async get(sql, params = []) {
      return (await expoDb.getFirstAsync(sql, params)) ?? null;
    },
    async all(sql, params = []) {
      return expoDb.getAllAsync(sql, params);
    },
    async transaction(fn) {
      let result;
      await expoDb.withTransactionAsync(async () => {
        result = await fn();
      });
      return result;
    },
  };
}

/**
 * Wrap a better-sqlite3 Database with async methods, for Jest only.
 * better-sqlite3's db.transaction() cannot take async functions, so the
 * transaction uses explicit BEGIN / COMMIT / ROLLBACK. Like SQLite and
 * expo-sqlite, a transaction started inside another one throws
 * ("cannot start a transaction within a transaction"), so code that nests
 * fails in Jest and not only on a device.
 * @param {import("better-sqlite3").Database} betterDb
 */
export function createSqliteTestAdapter(betterDb) {
  let depth = 0;
  return {
    async run(sql, params = []) {
      const result = betterDb.prepare(sql).run(...params);
      return {
        changes: result.changes,
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    async get(sql, params = []) {
      return betterDb.prepare(sql).get(...params) ?? null;
    },
    async all(sql, params = []) {
      return betterDb.prepare(sql).all(...params);
    },
    async transaction(fn) {
      if (depth > 0) {
        throw new Error("cannot start a transaction within a transaction");
      }
      betterDb.exec("BEGIN");
      depth = 1;
      try {
        const result = await fn();
        betterDb.exec("COMMIT");
        return result;
      } catch (error) {
        if (betterDb.inTransaction) {
          betterDb.exec("ROLLBACK");
        }
        throw error;
      } finally {
        depth = 0;
      }
    },
  };
}
