import Database from "better-sqlite3";
import { createExpoAdapter, createSqliteTestAdapter } from "../adapters";

describe("createSqliteTestAdapter", () => {
  let raw;
  let db;

  beforeEach(() => {
    raw = new Database(":memory:");
    raw.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT NOT NULL UNIQUE)");
    db = createSqliteTestAdapter(raw);
  });

  afterEach(() => {
    raw.close();
  });

  const count = () => raw.prepare("SELECT COUNT(*) AS n FROM t").get().n;

  test("TC-73: run, get and all work with positional parameters and return promises", async () => {
    const pending = db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
    expect(pending).toBeInstanceOf(Promise);
    const result = await pending;
    expect(result).toEqual({ changes: 1, lastInsertRowId: 1 });

    await db.run("INSERT INTO t (v) VALUES (?)", ["b"]);
    expect(await db.get("SELECT v FROM t WHERE id = ?", [2])).toEqual({ v: "b" });
    expect(await db.all("SELECT v FROM t ORDER BY id")).toEqual([{ v: "a" }, { v: "b" }]);
  });

  test("TC-74: get returns null when no row matches", async () => {
    expect(await db.get("SELECT v FROM t WHERE id = ?", [99])).toBeNull();
  });

  test("TC-75: a failing statement rejects the promise instead of throwing synchronously", async () => {
    await expect(db.run("INSERT INTO t (v) VALUES (?)", [null])).rejects.toThrow(
      /NOT NULL constraint failed/
    );
  });

  test("TC-76: transaction commits on success and returns the function result", async () => {
    const result = await db.transaction(async () => {
      await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
      await db.run("INSERT INTO t (v) VALUES (?)", ["b"]);
      return "done";
    });

    expect(result).toBe("done");
    expect(count()).toBe(2);
    expect(raw.inTransaction).toBe(false);
  });

  test("TC-77: transaction rolls back and rethrows when the function throws", async () => {
    await expect(
      db.transaction(async () => {
        await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    expect(count()).toBe(0);
    expect(raw.inTransaction).toBe(false);
  });

  test("TC-78: transaction rolls back earlier writes when a later statement fails", async () => {
    await expect(
      db.transaction(async () => {
        await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
        await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
      })
    ).rejects.toThrow(/UNIQUE constraint failed/);

    expect(count()).toBe(0);
  });

  test("TC-79: transaction works across awaited async steps", async () => {
    await db.transaction(async () => {
      await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
      await new Promise((resolve) => setTimeout(resolve, 5));
      await db.run("INSERT INTO t (v) VALUES (?)", ["b"]);
    });

    expect(count()).toBe(2);
  });

  test("TC-80: a new transaction works after a failed one", async () => {
    await expect(
      db.transaction(async () => {
        await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    await db.transaction(async () => {
      await db.run("INSERT INTO t (v) VALUES (?)", ["b"]);
    });

    expect(count()).toBe(1);
  });

  test("TC-81: a transaction started inside another one throws, like SQLite, and the outer one rolls back", async () => {
    await expect(
      db.transaction(async () => {
        await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
        await db.transaction(async () => {
          await db.run("INSERT INTO t (v) VALUES (?)", ["b"]);
        });
      })
    ).rejects.toThrow("cannot start a transaction within a transaction");

    expect(count()).toBe(0);
    expect(raw.inTransaction).toBe(false);
  });

  test("TC-210: after a rejected nested transaction, the next transaction starts and commits normally", async () => {
    await expect(
      db.transaction(async () => {
        await db.transaction(async () => {});
      })
    ).rejects.toThrow("cannot start a transaction within a transaction");

    await db.transaction(async () => {
      await db.run("INSERT INTO t (v) VALUES (?)", ["a"]);
    });

    expect(count()).toBe(1);
    expect(raw.inTransaction).toBe(false);
  });
});

describe("createExpoAdapter", () => {
  function fakeExpoDb() {
    return {
      runAsync: jest.fn(async () => ({ changes: 2, lastInsertRowId: 7 })),
      getFirstAsync: jest.fn(async () => undefined),
      getAllAsync: jest.fn(async () => [{ v: "a" }]),
      withTransactionAsync: jest.fn(async (task) => {
        await task();
      }),
    };
  }

  test("TC-82: run, get and all delegate to the expo-sqlite methods", async () => {
    const expoDb = fakeExpoDb();
    const db = createExpoAdapter(expoDb);

    expect(await db.run("UPDATE t SET v = ?", ["x"])).toEqual({ changes: 2, lastInsertRowId: 7 });
    expect(expoDb.runAsync).toHaveBeenCalledWith("UPDATE t SET v = ?", ["x"]);

    expect(await db.get("SELECT 1", [])).toBeNull();
    expect(expoDb.getFirstAsync).toHaveBeenCalledWith("SELECT 1", []);

    expect(await db.all("SELECT v FROM t")).toEqual([{ v: "a" }]);
    expect(expoDb.getAllAsync).toHaveBeenCalledWith("SELECT v FROM t", []);
  });

  test("TC-83: transaction uses withTransactionAsync and returns the function result", async () => {
    const expoDb = fakeExpoDb();
    const db = createExpoAdapter(expoDb);

    const result = await db.transaction(async () => "done");

    expect(result).toBe("done");
    expect(expoDb.withTransactionAsync).toHaveBeenCalledTimes(1);
  });

  test("TC-84: transaction rethrows the function's error", async () => {
    const db = createExpoAdapter(fakeExpoDb());

    await expect(
      db.transaction(async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
  });

  // Like expo-sqlite: a second transaction started while one is open throws.
  function strictExpoDb() {
    let open = false;
    return {
      withTransactionAsync: jest.fn(async (task) => {
        if (open) {
          throw new Error("cannot start a transaction within a transaction");
        }
        open = true;
        try {
          await task();
        } finally {
          open = false;
        }
      }),
    };
  }
  const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

  test("TC-215: transactions started at the same time run one after the other, in call order", async () => {
    const db = createExpoAdapter(strictExpoDb());
    const order = [];

    const first = db.transaction(async () => {
      order.push("a start");
      await pause();
      order.push("a end");
      return "a";
    });
    const second = db.transaction(async () => {
      order.push("b start");
      return "b";
    });

    expect(await Promise.all([first, second])).toEqual(["a", "b"]);
    expect(order).toEqual(["a start", "a end", "b start"]);
  });

  test("TC-216: a failed transaction does not block the ones queued behind it", async () => {
    const db = createExpoAdapter(strictExpoDb());

    const first = db.transaction(async () => {
      await pause();
      throw new Error("boom");
    });
    const second = db.transaction(async () => "b");

    await expect(first).rejects.toThrow("boom");
    expect(await second).toBe("b");
  });

  test("TC-217: a transaction nested inside another fails with a timeout instead of hanging, and the queue recovers", async () => {
    jest.useFakeTimers();
    try {
      const db = createExpoAdapter(strictExpoDb(), { queueTimeoutMs: 1000 });

      const outer = db.transaction(async () => {
        await db.transaction(async () => {});
      });
      const outcome = expect(outer).rejects.toThrow(/Timed out after 1000 ms/);
      await jest.advanceTimersByTimeAsync(1000);
      await outcome;

      await expect(db.transaction(async () => "ok")).resolves.toBe("ok");
    } finally {
      jest.useRealTimers();
    }
  });
});
