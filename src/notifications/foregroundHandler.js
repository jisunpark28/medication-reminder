/**
 * What to do with a reminder that arrives while the app is open: show it as a
 * banner and in the list, and play the sound. On Android, `shouldPlaySound: false`
 * also hides the heads-up banner, so it stays true. The badge is iOS only and unused.
 * @returns {{ handleNotification: () => Promise<object> }}
 */
export function createForegroundHandler() {
  return {
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  };
}

/**
 * Register the foreground handler. Call once at app start, before any reminder can arrive.
 * `notifications` is the expo-notifications module (or a fake).
 * @param {{ notifications: { setNotificationHandler: Function } }} deps
 */
export function installForegroundHandler({ notifications }) {
  const handler = createForegroundHandler();
  notifications.setNotificationHandler(handler);
  return handler;
}