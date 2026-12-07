export const CHANNEL_ID = "reminders";

// Values from expo-notifications AndroidImportance.HIGH and AndroidNotificationVisibility.PRIVATE.
const IMPORTANCE_HIGH = 6;
const LOCKSCREEN_VISIBILITY_PRIVATE = 2;

/**
 * Create the medication reminder channel on Android. Safe to call again.
 * Does nothing on other platforms. Lock-screen visibility is PRIVATE so
 * the body is hidden until the device is unlocked.
 * @param {{ notifications: { setNotificationChannelAsync: Function },
 *   platform: { OS: string } }} deps
 */
export async function ensureReminderChannel({ notifications, platform }) {
  if (platform.OS !== "android") {
    return;
  }
  await notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Medication reminders",
    importance: IMPORTANCE_HIGH,
    lockscreenVisibility: LOCKSCREEN_VISIBILITY_PRIVATE,
  });
}
