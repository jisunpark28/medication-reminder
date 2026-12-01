import * as SQLite from "expo-sqlite";
import { SCHEMA_V1_SQL } from "./schemaSql";
const DB_NAME = "medication_reminder.db";
const TARGET_SCHEMA_VERSION = 1;

// Singleton: reuse one connection for the whole app.
let dbInstance = null;
export async function getDatabase() {
  if (dbInstance) {
    return dbInstance; // Needs to fix!
  }

  const db = await SQLite.openDatabaseAsync(DB_NAME);
  // SQLite disables FK checks by default; must enable per connection.
  await db.execAsync("PRAGMA foreign_keys = ON;");

  // user_version: integer stored in the DB file (0 = brand-new DB).
  const versionRow = await db.getFirstAsync("PRAGMA user_version;");
  const currentVersion = versionRow?.user_version ?? 0; // ?? nullish coalescing

  // Migration v0 -> v1 inside one transaction (all or nothing).
  // execAsync: no params; never pass user input here.
  // Rethrow so the caller knows DB init failed.
  if (currentVersion < 1) {
    await db.execAsync("BEGIN TRANSACTION;");
    try {
      await db.execAsync(SCHEMA_V1_SQL);
      await db.execAsync(`PRAGMA user_version = ${TARGET_SCHEMA_VERSION};`);
      await db.execAsync("COMMIT;");
    } catch (error) {
      await db.execAsync("ROLLBACK;");
      throw error;
    }
  }

  dbInstance = db;
  return dbInstance;
}

export async function closeDatabase() {
  if (dbInstance) {
    await dbInstance.closeAsync();
    dbInstance = null;
  }
}
