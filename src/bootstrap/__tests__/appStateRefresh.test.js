import { attachAppStateRefresh } from "../appStateRefresh";

function fakeAppState(currentState) {
  const handlers = [];
  const remove = jest.fn();
  return {
    currentState,
    addEventListener: jest.fn((type, handler) => {
      handlers.push(handler);
      return { remove };
    }),
    emit: (next) => handlers.forEach((handler) => handler(next)),
    remove,
  };
}

describe("attachAppStateRefresh", () => {
  test("TC-238: coming back to the foreground refreshes once; going to the background does not", () => {
    const appState = fakeAppState("active");
    const refresh = jest.fn().mockResolvedValue(undefined);
    attachAppStateRefresh({ appState, refresh });

    appState.emit("background");
    expect(refresh).not.toHaveBeenCalled();

    appState.emit("active");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("TC-239: an active event while already active, or a move between inactive and background, does nothing", () => {
    const appState = fakeAppState("active");
    const refresh = jest.fn().mockResolvedValue(undefined);
    attachAppStateRefresh({ appState, refresh });

    appState.emit("active");
    appState.emit("inactive");
    appState.emit("background");
    appState.emit("inactive");
    expect(refresh).not.toHaveBeenCalled();

    appState.emit("active");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("TC-240: starting in the background refreshes on the first active event; detaching removes the listener; a failing refresh is only logged", async () => {
    const appState = fakeAppState("background");
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const refresh = jest.fn().mockRejectedValue(new Error("boom"));
    const detach = attachAppStateRefresh({ appState, refresh });

    appState.emit("active");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();

    detach();
    expect(appState.remove).toHaveBeenCalledTimes(1);
  });
});