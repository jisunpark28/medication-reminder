import * as SQLite from "expo-sqlite";
import { SCHEMA_V1_SQL } from "./schemaSql";
const DB_NAME = "medication_reminder.db";
const TARGET_SCHEMA_VERSION = 1;

// Singleton: reuse one connection for the whole app.
let dbInstance = null;
// Shared promise: concurrent first calls all await the same init.
export function getDatabase() {
  if (!dbPromise) {
    dbPromise = initDatabase().catch((error) => {
      dbPromise = null; // allow a retry after a failed init
      throw error;
    });
  }
  return dbPromise;
}
async function initDatabase() {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync("PRAGMA foreign_keys = ON;");
  const versionRow = await db.getFirstAsync("PRAGMA user_version;");
  const currentVersion = versionRow?.user_version ?? 0;
  if (currentVersion < TARGET_SCHEMA_VERSION) {
    // Commits on success, rolls back automatically on error.
    await db.withTransactionAsync(async () => {
      await db.execAsync(SCHEMA_V1_SQL);
      await db.execAsync(`PRAGMA user_version = ${TARGET_SCHEMA_VERSION};`);
    });
  }
  return db;
}

export async function closeDatabase() {
  if (!dbPromise) return;
  const db = await dbPromise;
  dbPromise = null;
  await db.closeAsync();
}
