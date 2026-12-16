import { createTodayAutoRefresh, TODAY_REFRESH_INTERVAL_MS } from "../todayAutoRefresh";

describe("createTodayAutoRefresh", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test("TC-456: while Today is focused and the app is active, the list reloads every 30 seconds", () => {
    const reload = jest.fn();
    const refresh = createTodayAutoRefresh({ reload });
    expect(TODAY_REFRESH_INTERVAL_MS).toBe(30000);

    refresh.setFocused(true);
    jest.advanceTimersByTime(29999);
    expect(reload).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(60000);
    expect(reload).toHaveBeenCalledTimes(3);
    refresh.stop();
  });

  test("TC-457: while Today is not focused, or after it loses focus, the timer does not reload", () => {
    const reload = jest.fn();
    const refresh = createTodayAutoRefresh({ reload });

    jest.advanceTimersByTime(90000);
    expect(reload).not.toHaveBeenCalled();

    refresh.setFocused(true);
    refresh.setFocused(false);
    jest.advanceTimersByTime(90000);
    expect(reload).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("TC-458: returning to the foreground reloads right away only while Today is focused", () => {
    const reload = jest.fn();
    const refresh = createTodayAutoRefresh({ reload });

    refresh.setAppActive(false);
    refresh.setAppActive(true);
    expect(reload).not.toHaveBeenCalled();

    refresh.setFocused(true);
    refresh.setAppActive(false);
    jest.advanceTimersByTime(90000);
    expect(reload).not.toHaveBeenCalled();

    refresh.setAppActive(true);
    expect(reload).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(30000);
    expect(reload).toHaveBeenCalledTimes(2);
    refresh.stop();
  });

  test("TC-459: stop ends the timer, and a failing reload is only logged", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const reload = jest.fn().mockRejectedValue(new Error("db busy"));
    const refresh = createTodayAutoRefresh({ reload });

    refresh.setFocused(true);
    jest.advanceTimersByTime(30000);
    await Promise.resolve();
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);

    refresh.stop();
    jest.advanceTimersByTime(90000);
    expect(reload).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});