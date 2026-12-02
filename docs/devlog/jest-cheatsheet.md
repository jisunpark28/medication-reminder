# Jest and better-sqlite3 Cheat Sheet

Syntax used in `src/db/__tests__/`. Pattern: arrange with `beforeEach`, act with `prepare().run()` or `.get()`, assert with `expect()`.

## 1. Jest structure

| Syntax | Meaning | C++ CppUnitTest |
|---|---|---|
| `describe("name", () => {...})` | Group of tests | `TEST_CLASS` |
| `test("name", () => {...})` | One test | `TEST_METHOD` |
| `beforeEach(() => {...})` | Runs before each test (open a fresh DB) | `TEST_METHOD_INITIALIZE` |
| `afterEach(() => {...})` | Runs after each test (close the DB) | `TEST_METHOD_CLEANUP` |

## 2. Jest assertions

| Syntax | Meaning | Example |
|---|---|---|
| `expect(value).toBe(x)` | Exactly equal (numbers, strings) | `.toBe(1)` |
| `expect(array).toEqual([...])` | Same content (arrays, objects) | `.toEqual(["sched-active"])` |
| `expect(() => code).toThrow(/pattern/)` | Code throws an error matching the pattern | `/CHECK constraint failed/` |
| `.not.toThrow()` | Code does not throw | Valid input cases |
| `.not` | Reverses any matcher | `.not.toBe(0)` |

Wrap code in `() =>` for `toThrow`, so Jest runs it and catches the error.

## 3. better-sqlite3

| Syntax | Meaning | Returns |
|---|---|---|
| `new Database(":memory:")` | Temporary DB in RAM | DB object |
| `db.exec(sql)` | Run one or more statements (CREATE, PRAGMA) | Nothing |
| `db.prepare(sql)` | Prepare one statement | Statement |
| `.get(params)` | Run and return the first row | `{ n: 1 }` or `undefined` |
| `.all(params)` | Run and return all rows | `[{...}, {...}]` |
| `.run(params)` | Run INSERT, UPDATE, DELETE | Change info |
| `db.transaction(fn)` | Wrap `fn` in one transaction | Function to call |
| `db.close()` | Close the DB | Nothing |

`:memory:` creates a temporary database in RAM that disappears when the connection closes.

## 4. JavaScript basics

| Syntax | Meaning | Example |
|---|---|---|
| `obj.n` | Read a property | `row.n` is `1` |
| `?.` | Returns `undefined` instead of an error if missing | `row?.user_version` |
| `??` | Default value if the left side is null or undefined | `?? 0` |
| `{ ...a, ...b }` | Merge objects (later wins) | Default row + `overrides` |
| `arr.map(fn)` | New array from each item | `rows.map((r) => r.schedule_id)` |
| `/pattern/` | Regular expression | `/UNIQUE constraint failed/` |

## 5. SQL used in tests

| Syntax | Meaning |
|---|---|
| `SELECT 1 AS n` | Returns 1 in a column named `n` |
| `@id` | Named parameter, filled from an object; prevents SQL injection |
| `?` | Positional parameter (`.run(NOW, "sched-1")`) |
| `PRAGMA foreign_keys = ON` | Turn on foreign key checks (off by default in SQLite) |
| `PRAGMA user_version` | Read or set the schema version number |
| `sqlite_master` | System table listing tables and views (TC-14) |

## Example

```js
const row = db.prepare("SELECT 1 AS n").get(); // { n: 1 }
expect(row.n).toBe(1);
```