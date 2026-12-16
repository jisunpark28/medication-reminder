// Pure logic for the single banner on the Today tab (UX spec 5.2, wireframe 05).
// One banner at most, in order: notifications off, exact alarm not allowed,
// overdue. No React and no expo imports, so it is tested in Jest.

const NONE = { kind: "none" };

function groupsOf(screen) {
  return screen && Array.isArray(screen.groups) ? screen.groups : [];
}

/**
 * Number of today's overdue, unlogged doses on the Today screen model.
 * @param {{ groups: { cards: { state: string }[] }[] } | null | undefined} screen
 */
export function countOverdueDoses(screen) {
  let count = 0;
  for (const group of groupsOf(screen)) {
    for (const card of group.cards ?? []) {
      if (card.state === "overdue") {
        count += 1;
      }
    }
  }
  return count;
}

/**
 * "1 dose overdue · Tap to log", or "N doses overdue · Tap to log".
 * @param {number} count
 */
export function formatOverdueBannerText(count) {
  return count === 1 ? "1 dose overdue · Tap to log" : count + " doses overdue · Tap to log";
}

/**
 * Pick the one banner for Today.
 * @param {{ permissionBanner?: { kind: string } | null, overdueCount?: number }} input
 *   permissionBanner is the result of getReminderBanner.
 * @returns {{ kind: "none" } | { kind: "permission", banner: object }
 *   | { kind: "overdue", count: number, text: string }}
 */
export function chooseTodayBanner({ permissionBanner, overdueCount = 0 } = {}) {
  if (
    permissionBanner &&
    (permissionBanner.kind === "notifications-off" || permissionBanner.kind === "exact-alarm-off")
  ) {
    return { kind: "permission", banner: permissionBanner };
  }
  if (overdueCount > 0) {
    return { kind: "overdue", count: overdueCount, text: formatOverdueBannerText(overdueCount) };
  }
  return NONE;
}

/**
 * The first overdue dose in list order, so "Tap to log" can scroll to it.
 * @returns {{ groupTime: string, key: string } | null}
 */
export function findFirstOverdueDose(screen) {
  for (const group of groupsOf(screen)) {
    for (const card of group.cards ?? []) {
      if (card.state === "overdue") {
        return { groupTime: group.time, key: card.key };
      }
    }
  }
  return null;
}
