// Startup gate for the first-launch Safety and Privacy Notice (US-01).
// The root layout renders it once, inside the navigator:
// - while settings load, a loading screen covers the navigator, so neither the
//   tabs nor the notice flash before the decision is known;
// - before agreement, any screen other than the notice and the Privacy Policy
//   is replaced by the notice (this also catches a reminder tap or a deep link);
// - after agreement, it does nothing, so launches and reminder taps work as before.
// The decisions live in src/domain/onboardingGate.js.

import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { usePathname, useRootNavigationState, useRouter } from "expo-router";
import { planOnboardingRedirect, shouldCoverStartup } from "../domain/onboardingGate";
import { useStartup } from "./startupContext";

export default function OnboardingGate() {
  const { onboardingGate: status } = useStartup();
  const pathname = usePathname();
  const router = useRouter();
  const rootState = useRootNavigationState();
  const navigationReady = Boolean(rootState?.key);

  useEffect(() => {
    if (!navigationReady) {
      return;
    }
    const href = planOnboardingRedirect({ status, pathname });
    if (href) {
      // replace, not push: the notice becomes the only screen, so Android back
      // cannot return to the tabs before agreement.
      router.replace(href);
    }
  }, [navigationReady, status, pathname, router]);

  if (!shouldCoverStartup({ status, pathname })) {
    return null;
  }
  return (
    <View style={styles.cover} accessibilityLiveRegion="polite">
      <Text style={styles.message}>Loading...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
    elevation: 10,
  },
  message: { fontSize: 16, color: "#64748B" },
});
