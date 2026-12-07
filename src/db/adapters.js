/**
 * Tiny async DB interface shared by all repositories. Positional `?` params only.
 *   run(sql, params)  -> Promise<{ changes, lastInsertRowId }>
 *   get(sql, params)  -> Promise<row | null>   (first row)
 *   all(sql, params)  -> Promise<row[]>
 *   transaction(fn)   -> Promise<result of fn>  (COMMIT on success, ROLLBACK on error;
 *                        never call it inside another transaction; the app adapter queues
 *                        concurrent top-level calls, the test adapter throws on overlap)
 * This file imports nothing, so Jest can load it without expo-sqlite.
 */

// How long a transaction waits for the one before it. A real wait lasts milliseconds;
// a wait this long means the call is nested inside the running transaction.
const DEFAULT_QUEUE_TIMEOUT_MS = 10000;

// Resolves when `previous` settles; rejects after `ms` (the timer is always cleared).
function waitFor(previous, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `Timed out after ${ms} ms waiting for another transaction to finish (is a transaction nested inside another one?)`
          )
        ),
      ms
    );
  });
  return Promise.race([previous, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Wrap an expo-sqlite SQLiteDatabase (the object getDatabase() resolves to).
 * Top-level transactions run one at a time, in call order. expo-sqlite's
 * withTransactionAsync is not exclusive: a second one started while the first
 * is open fails with "cannot start a transaction within a transaction", for
 * example app-start reconcile overlapping a tap. JavaScript cannot tell a
 * nested call from a concurrent one, so a nested call waits for its own outer
 * transaction and fails with a timeout error instead of hanging forever.
 * Code must not nest; createSqliteTestAdapter throws on nesting so Jest catches it.
 * @param {import("expo-sqlite").SQLiteDatabase} expoDb
 * @param {{ queueTimeoutMs?: number }} [options]
 */
export function createExpoAdapter(expoDb, { queueTimeoutMs = DEFAULT_QUEUE_TIMEOUT_MS } = {}) {
  // `tail` settles when every transaction queued so far has finished. It never rejects.
  let tail = Promise.resolve();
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
      const previous = tail;
      let finish;
      const done = new Promise((resolve) => {
        finish = resolve;
      });
      // This slot ends only after the previous one ended AND this call is done,
      // so a call that times out never lets a later one overtake a running one.
      tail = previous.then(() => done);
      try {
        await waitFor(previous, queueTimeoutMs);
        let result;
        await expoDb.withTransactionAsync(async () => {
          result = await fn();
        });
        return result;
      } finally {
        finish();
      }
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
