import { splitDoseCardStatus } from "../doseCardLayout";

describe("splitDoseCardStatus", () => {
  test("TC-453: a pending interval dose shows its status under the form detail, not beside the disabled Take", () => {
    expect(
      splitDoseCardStatus({ action: "take-disabled", statusText: "Pending - after dose 1" })
    ).toEqual({ inCopy: "Pending - after dose 1", onSide: null });
  });

  test("TC-454: upcoming, skipped, and missed keep their status on the right side of the row", () => {
    expect(splitDoseCardStatus({ action: "none", statusText: "Upcoming · 8:31 PM" })).toEqual({
      inCopy: null,
      onSide: "Upcoming · 8:31 PM",
    });
    expect(splitDoseCardStatus({ action: "none", statusText: "Missed" })).toEqual({
      inCopy: null,
      onSide: "Missed",
    });
  });

  test("TC-455: a card without status text has none in either place", () => {
    expect(splitDoseCardStatus({ action: "take", statusText: null })).toEqual({ inCopy: null, onSide: null });
    expect(splitDoseCardStatus({ action: "taken" })).toEqual({ inCopy: null, onSide: null });
  });
});