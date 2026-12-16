import { agreeAndContinue } from "../onboardingAgree";

describe("agreeAndContinue", () => {
  test("TC-472: Agree & Continue saves the agreement, then opens Today", async () => {
    const order = [];
    const accept = jest.fn(async () => {
      order.push("accept");
    });
    const goToToday = jest.fn(() => {
      order.push("today");
    });

    const result = await agreeAndContinue({ accept, goToToday });

    expect(result).toEqual({ ok: true });
    expect(order).toEqual(["accept", "today"]);
  });

  test("TC-473: if saving the agreement fails, Today is not opened", async () => {
    const accept = jest.fn(async () => {
      throw new Error("disk full");
    });
    const goToToday = jest.fn();

    const result = await agreeAndContinue({ accept, goToToday });

    expect(result).toEqual({ ok: false, message: "disk full" });
    expect(goToToday).not.toHaveBeenCalled();
  });

  test("TC-474: if the database is not ready yet, nothing is saved and Today is not opened", async () => {
    const goToToday = jest.fn();

    const result = await agreeAndContinue({ accept: null, goToToday });

    expect(result).toEqual({ ok: false, message: "The app is still starting." });
    expect(goToToday).not.toHaveBeenCalled();
  });
});