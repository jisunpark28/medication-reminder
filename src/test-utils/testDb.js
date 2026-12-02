import Database from "better-sqlite3";
import { SCHEMA_V1_SQL } from "../db/schemaSql";
import { createSqliteTestAdapter } from "../db/adapters";

/**
 * Open an in-memory better-sqlite3 DB with foreign keys on and schema v1
 * applied. Returns the raw connection (to close) and the async adapter.
 */
export function openTestDatabase() {
  const raw = new Database(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;");
  raw.exec(SCHEMA_V1_SQL);
  return { raw, db: createSqliteTestAdapter(raw) };
}

export const NOW = "2026-12-02T10:00:00.000Z";
export const LATER = "2026-12-02T11:00:00.000Z";
