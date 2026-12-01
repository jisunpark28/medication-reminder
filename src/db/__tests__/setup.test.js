import Database from "better-sqlite3";

// Smoke test: Jest runs and better-sqlite3 works.
test("better-sqlite3 runs in Jest", () => {
  const db = new Database(":memory:");
  expect(db.prepare("SELECT 1 AS n").get().n).toBe(1);
  db.close();
});
