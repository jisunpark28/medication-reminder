// Layout of the status text on a Today dose card.
// A pending interval dose shows a disabled Take button and the text
// "Pending - after dose N". With the text on the right of the row, the name,
// "Dose N", and the form were squeezed into a narrow column and wrapped after
// one or two letters. For a pending dose the status text moves under the form
// detail, inside the card body, so the name keeps its width.

/**
 * Where the status text of a dose card goes.
 * @param {{ action?: string, statusText?: string | null }} card
 * @returns {{ inCopy: string | null, onSide: string | null }}
 */
export function splitDoseCardStatus(card) {
  const statusText = card?.statusText ?? null;
  if (statusText && card.action === "take-disabled") {
    return { inCopy: statusText, onSide: null };
  }
  return { inCopy: null, onSide: statusText };
}