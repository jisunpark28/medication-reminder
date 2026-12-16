// Root layout. Expo Router renders this file first and puts the current screen inside
// it. Start-up (database, alarm sync, permissions, notification taps) runs here once,
// so it happens a single time no matter which screen is open.

import { Stack } from "expo-router";
import { useAppStartup } from "../src/bootstrap/useAppStartup";
import { StartupProvider } from "../src/bootstrap/startupContext";
import OpenTodayFromNotification from "../src/bootstrap/OpenTodayFromNotification";

export default function RootLayout() {
  const startup = useAppStartup();

  return (
    <StartupProvider value={startup}>
      <OpenTodayFromNotification />
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="medication/new" options={{ title: "Add Medication" }} />
        <Stack.Screen name="medication/[id]" options={{ title: "Edit Medication" }} />
        <Stack.Screen name="safety-notice" options={{ title: "Safety & Privacy Notice" }} />
        <Stack.Screen name="privacy-policy" options={{ title: "Privacy Policy" }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack>
    </StartupProvider>
  );
}
