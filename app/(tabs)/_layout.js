// Tab bar for the three main screens, in wireframe order: Medications, Today, History.
// A gear in the header opens Settings on the root stack.

import { Pressable, StyleSheet } from "react-native";
import { Link, Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";

function SettingsButton() {
  return (
    <Link href="/settings" asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Settings"
        style={styles.gearButton}
      >
        <Ionicons name="settings-outline" size={24} color="#0F172A" />
      </Pressable>
    </Link>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerRight: () => <SettingsButton />,
        tabBarActiveTintColor: "#2A9D8F",
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Medications",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="medical-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="today"
        options={{
          title: "Today",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="today-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="time-outline" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  gearButton: {
    minWidth: 48,
    minHeight: 48,
    marginRight: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});
