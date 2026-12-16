// Opens the Today tab when a reminder is tapped (PRD: "Tapping a notification
// opens the app directly to Today."). The root layout renders it once, so it
// works no matter which screen is open:
// - cold start: the tap that launched the app is counted by useAppStartup; if
//   the navigator is not ready yet, the request waits until it is;
// - another tab: navigate switches the tab to Today;
// - a stack screen on top (Settings, a medication form): navigate pops it back
//   to the tabs and then shows Today.
// navigate is used instead of dismissTo: the tab navigator ignores the POP_TO
// action that dismissTo sends, so a tap left Medications selected.
// A normal launch has no request, so it keeps opening the first tab.

import { useEffect, useRef } from "react";
import { useRootNavigationState, useRouter } from "expo-router";
import { planNotificationTodayNavigation } from "../notifications/notificationTodayNavigation";
import { useStartup } from "./startupContext";

export default function OpenTodayFromNotification() {
  const { openTodayRequest } = useStartup();
  const router = useRouter();
  const rootState = useRootNavigationState();
  const handledRequest = useRef(0);
  const navigationReady = Boolean(rootState?.key);

  useEffect(() => {
    const plan = planNotificationTodayNavigation({
      requestId: openTodayRequest,
      handledRequestId: handledRequest.current,
      navigationReady,
    });
    if (!plan.navigate) {
      return;
    }
    handledRequest.current = openTodayRequest;
    router[plan.method](plan.href);
  }, [openTodayRequest, navigationReady, router]);

  return null;
}
