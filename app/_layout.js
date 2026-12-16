// Root layout. Expo Router renders this file first and puts the current screen inside
// it. Start-up (database, alarm sync, permissions, notification taps) runs here once,
// so it happens a single time no matter which screen is open.
// OnboardingGate (rendered above the screens) shows the first-launch notice
// before agreement and keeps a loading screen on top while settings load.

import { View } from "react-native";
import { Stack } from "expo-router";
import { useAppStartup } from "../src/bootstrap/useAppStartup";
import { StartupProvider } from "../src/bootstrap/startupContext";
import OpenTodayFromNotification from "../src/bootstrap/OpenTodayFromNotification";
import OnboardingGate from "../src/bootstrap/OnboardingGate";

export default function RootLayout() {
  const startup = useAppStartup();

  return (
    <StartupProvider value={startup}>
      <View style={{ flex: 1 }}>
      <OpenTodayFromNotification />
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="medication/new" options={{ title: "Add Medication" }} />
        <Stack.Screen name="medication/[id]" options={{ title: "Edit Medication" }} />
        <Stack.Screen name="safety-notice" options={{ title: "Safety & Privacy Notice" }} />
        <Stack.Screen name="privacy-policy" options={{ title: "Privacy Policy" }} />
        <Stack.Screen
          name="onboarding"
          options={{ headerShown: false, gestureEnabled: false }}
        />
      </Stack>
      <OnboardingGate />
      </View>
    </StartupProvider>
  );
}
