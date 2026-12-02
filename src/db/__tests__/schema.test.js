import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { SCHEMA_V1_SQL } from "../schemaSql";

const NOW = "2026-12-01T12:00:00.000Z";

// Mirrors the app's v1 migration rule without importing expo-sqlite.
function applySchemaV1(db) {
  const currentVersion =
    db.prepare("PRAGMA user_version;").get()?.user_version ?? 0;
  if (currentVersion < 1) {
    const apply = db.transaction(() => {
      db.exec(SCHEMA_V1_SQL);
      db.exec("PRAGMA user_version = 1;");
    });
    apply();
  }
}

function openTestDb() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

function insertMedication(db, overrides = {}) {
  const row = {
    id: "med-1",
    name: "Aspirin",
    form: "tablet",
    dosage: "100mg",
    instructions: null,
    prescriber: null,
    schedule_type: "fixed",
    doses_per_day: null,
    interval_minutes: null,
    is_active: 1,
    created_at: NOW,
    updated_at: NOW,
    deleted_at: null,
    ...overrides,
  };
  db.prepare(
    `INSERT INTO medications (
      id, name, form, dosage, instructions, prescriber,
      schedule_type, doses_per_day, interval_minutes,
      is_active, created_at, updated_at, deleted_at
    ) VALUES (
      @id, @name, @form, @dosage, @instructions, @prescriber,
      @schedule_type, @doses_per_day, @interval_minutes,
      @is_active, @created_at, @updated_at, @deleted_at
    )`
  ).run(row);
  return row;
}

function insertSchedule(db, overrides = {}) {
  const row = {
    id: "sched-1",
    medication_id: "med-1",
    time_of_day: "08:00",
    is_active: 1,
    created_at: NOW,
    effective_from: "2026-12-01",
    updated_at: NOW,
    deleted_at: null,
    ...overrides,
  };
  db.prepare(
    `INSERT INTO medication_schedules (
      id, medication_id, time_of_day, is_active,
      created_at, effective_from, updated_at, deleted_at
    ) VALUES (
      @id, @medication_id, @time_of_day, @is_active,
      @created_at, @effective_from, @updated_at, @deleted_at
    )`
  ).run(row);
  return row;
}

function insertDoseLog(db, overrides = {}) {
  const row = {
    id: "log-1",
    medication_id: "med-1",
    schedule_id: null,
    medication_name_snapshot: "Aspirin",
    dosage_snapshot: "100mg",
    scheduled_date: "2026-12-01",
    scheduled_time: "08:00",
    tz: "America/Toronto",
    dose_index: null,
    status: "taken",
    taken_at: NOW,
    note: null,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
  db.prepare(
    `INSERT INTO dose_logs (
      id, medication_id, schedule_id, medication_name_snapshot, dosage_snapshot,
      scheduled_date, scheduled_time, tz, dose_index, status, taken_at, note,
      created_at, updated_at
    ) VALUES (
      @id, @medication_id, @schedule_id, @medication_name_snapshot, @dosage_snapshot,
      @scheduled_date, @scheduled_time, @tz, @dose_index, @status, @taken_at, @note,
      @created_at, @updated_at
    )`
  ).run(row);
  return row;
}

function setupSchemaDb() {
  const db = openTestDb();
  db.exec(SCHEMA_V1_SQL);
  return db;
}

describe("medications", () => {
  let db;

  beforeEach(() => {
    db = setupSchemaDb();
  });

  afterEach(() => {
    db.close();
  });

  test("TC-01 interval, doses_per_day = 1 / 2 / 12 / 13 is reject / accept / accept / reject", () => {
    const interval = { schedule_type: "interval", interval_minutes: 60 };

    expect(() =>
      insertMedication(db, { id: "med-doses-1", ...interval, doses_per_day: 1 })
    ).toThrow(/CHECK constraint failed/);

    expect(() =>
      insertMedication(db, { id: "med-doses-2", ...interval, doses_per_day: 2 })
    ).not.toThrow();

    expect(() =>
      insertMedication(db, { id: "med-doses-12", ...interval, doses_per_day: 12 })
    ).not.toThrow();

    expect(() =>
      insertMedication(db, { id: "med-doses-13", ...interval, doses_per_day: 13 })
    ).toThrow(/CHECK constraint failed/);
  });

  test("TC-02 interval, interval_minutes = 59 / 60 / 720 / 721 is reject / accept / accept / reject", () => {
    const interval = { schedule_type: "interval", doses_per_day: 2 };

    expect(() =>
      insertMedication(db, { id: "med-mins-59", ...interval, interval_minutes: 59 })
    ).toThrow(/CHECK constraint failed/);

    expect(() =>
      insertMedication(db, { id: "med-mins-60", ...interval, interval_minutes: 60 })
    ).not.toThrow();

    expect(() =>
      insertMedication(db, { id: "med-mins-720", ...interval, interval_minutes: 720 })
    ).not.toThrow();

    expect(() =>
      insertMedication(db, { id: "med-mins-721", ...interval, interval_minutes: 721 })
    ).toThrow(/CHECK constraint failed/);
  });

  test("TC-03 fixed with doses_per_day set is rejected", () => {
    expect(() =>
      insertMedication(db, { schedule_type: "fixed", doses_per_day: 2 })
    ).toThrow(/CHECK constraint failed/);
  });

  test("TC-04 form = 'tablet' / 'pill' is accept / reject", () => {
    expect(() =>
      insertMedication(db, { id: "med-tablet", form: "tablet" })
    ).not.toThrow();
    expect(() =>
      insertMedication(db, { id: "med-pill", form: "pill" })
    ).toThrow(/CHECK constraint failed/);
  });
});

describe("dose_logs", () => {
  let db;

  beforeEach(() => {
    db = setupSchemaDb();
    insertMedication(db);
  });

  afterEach(() => {
    db.close();
  });

  test("TC-05 status = 'taken', 'skipped', 'missed' / 'late' is accept / reject", () => {
    expect(() =>
      insertDoseLog(db, { id: "log-taken", status: "taken", taken_at: NOW })
    ).not.toThrow();

    expect(() =>
      insertDoseLog(db, {
        id: "log-skipped",
        scheduled_time: "12:00",
        status: "skipped",
        taken_at: null,
      })
    ).not.toThrow();

    expect(() =>
      insertDoseLog(db, {
        id: "log-missed",
        scheduled_time: "18:00",
        status: "missed",
        taken_at: null,
      })
    ).not.toThrow();

    expect(() =>
      insertDoseLog(db, {
        id: "log-late",
        scheduled_time: "20:00",
        status: "late",
        taken_at: null,
      })
    ).toThrow(/CHECK constraint failed/);
  });

  test("TC-06 'taken' without taken_at and 'skipped' with taken_at are rejected", () => {
    expect(() =>
      insertDoseLog(db, { id: "log-taken-no-time", status: "taken", taken_at: null })
    ).toThrow(/CHECK constraint failed/);

    expect(() =>
      insertDoseLog(db, {
        id: "log-skipped-with-time",
        status: "skipped",
        taken_at: NOW,
      })
    ).toThrow(/CHECK constraint failed/);
  });

  test("TC-07 same medication, date and time logged twice (fixed) is rejected", () => {
    insertDoseLog(db, { id: "log-first" });
    expect(() => insertDoseLog(db, { id: "log-second" })).toThrow(
      /UNIQUE constraint failed/
    );
  });
});

describe("medication_schedules", () => {
  let db;

  beforeEach(() => {
    db = setupSchemaDb();
    insertMedication(db);
  });

  afterEach(() => {
    db.close();
  });

  test("TC-08 same medication and time twice is rejected; accepted after soft delete", () => {
    insertSchedule(db, { id: "sched-1", time_of_day: "08:00" });

    expect(() =>
      insertSchedule(db, { id: "sched-2", time_of_day: "08:00" })
    ).toThrow(/UNIQUE constraint failed/);

    db.prepare(
      "UPDATE medication_schedules SET deleted_at = ? WHERE id = ?"
    ).run(NOW, "sched-1");

    expect(() =>
      insertSchedule(db, { id: "sched-3", time_of_day: "08:00" })
    ).not.toThrow();
  });
});

describe("foreign keys", () => {
  let db;

  beforeEach(() => {
    db = setupSchemaDb();
  });

  afterEach(() => {
    db.close();
  });

  test("TC-09 dose log with unknown medication_id is rejected", () => {
    expect(() =>
      insertDoseLog(db, { medication_id: "does-not-exist" })
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  test("TC-10 deleting a medication that has schedules is rejected (RESTRICT)", () => {
    insertMedication(db);
    insertSchedule(db);

    expect(() =>
      db.prepare("DELETE FROM medications WHERE id = ?").run("med-1")
    ).toThrow(/FOREIGN KEY constraint failed/);
  });
});

describe("app_settings", () => {
  let db;

  beforeEach(() => {
    db = setupSchemaDb();
  });

  afterEach(() => {
    db.close();
  });

  test("TC-11 id other than 'local' is rejected", () => {
    expect(() =>
      db.prepare("INSERT INTO app_settings (id, updated_at) VALUES (?, ?)").run(
        "other",
        NOW
      )
    ).toThrow(/CHECK constraint failed/);
  });
});

describe("v_active_schedules", () => {
  let db;

  beforeEach(() => {
    db = setupSchemaDb();
  });

  afterEach(() => {
    db.close();
  });

  test("TC-12 soft-deleted or inactive rows are excluded; only active rows are returned", () => {
    insertMedication(db, { id: "med-active", name: "Active Med" });
    insertSchedule(db, {
      id: "sched-active",
      medication_id: "med-active",
      time_of_day: "08:00",
    });
    insertSchedule(db, {
      id: "sched-soft-deleted",
      medication_id: "med-active",
      time_of_day: "09:00",
      deleted_at: NOW,
    });
    insertSchedule(db, {
      id: "sched-inactive",
      medication_id: "med-active",
      time_of_day: "10:00",
      is_active: 0,
    });

    insertMedication(db, {
      id: "med-deleted",
      name: "Deleted Med",
      deleted_at: NOW,
    });
    insertSchedule(db, {
      id: "sched-on-deleted-med",
      medication_id: "med-deleted",
      time_of_day: "08:00",
    });

    insertMedication(db, {
      id: "med-inactive",
      name: "Inactive Med",
      is_active: 0,
    });
    insertSchedule(db, {
      id: "sched-on-inactive-med",
      medication_id: "med-inactive",
      time_of_day: "08:00",
    });

    const rows = db
      .prepare("SELECT schedule_id FROM v_active_schedules ORDER BY schedule_id")
      .all();
    expect(rows.map((row) => row.schedule_id)).toEqual(["sched-active"]);
  });
});

describe("migration", () => {
  let db;

  beforeEach(() => {
    db = openTestDb();
  });

  afterEach(() => {
    db.close();
  });

  test("TC-13 applying v1 twice sets user_version to 1 and does not re-apply the schema", () => {
    expect(() => {
      applySchemaV1(db);
      applySchemaV1(db);
    }).not.toThrow();

    expect(db.prepare("PRAGMA user_version;").get().user_version).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS n FROM app_settings").get().n).toBe(1);
  });
});

function normalizeSql(sql) {
  return sql
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

describe("schema objects", () => {
  let db;

  beforeEach(() => {
    db = setupSchemaDb();
  });

  afterEach(() => {
    db.close();
  });

  test("TC-14 apply schema v1 creates 4 tables and 1 view", () => {
    const objects = db
      .prepare(
        `SELECT type, name FROM sqlite_master
         WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
         ORDER BY name`
      )
      .all();

    expect(objects).toEqual([
      { type: "table", name: "app_settings" },
      { type: "table", name: "dose_logs" },
      { type: "table", name: "medication_schedules" },
      { type: "table", name: "medications" },
      { type: "view", name: "v_active_schedules" },
    ]);
  });
});

describe("schema source sync", () => {
  test("TC-15 SCHEMA_V1_SQL matches docs/schema-v1.sql after normalization", () => {
    const docsSql = fs.readFileSync(
      path.join(__dirname, "../../../docs/schema-v1.sql"),
      "utf8"
    );
    expect(normalizeSql(SCHEMA_V1_SQL)).toBe(normalizeSql(docsSql));
  });
});
