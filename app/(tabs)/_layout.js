// Tab bar for the three main screens, in wireframe order: Medications, Today, History.
// A gear in the header opens Settings on the root stack.

import { Pressable, StyleSheet, View } from "react-native";
import { Link, Tabs, useRouter } from "expo-router";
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

// Plus button on the Medications tab only (Figma frames 08 and 09): opens the add form.
function AddMedicationButton() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add Medication"
      onPress={() => router.push("/medication/new")}
      style={({ pressed }) => [styles.plusButton, pressed && styles.plusButtonPressed]}
    >
      <Ionicons name="add" size={24} color="#2A9D8F" />
    </Pressable>
  );
}

function MedicationsHeaderRight() {
  return (
    <View style={styles.headerRight}>
      <AddMedicationButton />
      <SettingsButton />
    </View>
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
          headerRight: () => <MedicationsHeaderRight />,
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
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  plusButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#E6F7F5",
    alignItems: "center",
    justifyContent: "center",
  },
  plusButtonPressed: {
    backgroundColor: "#CCEFEB",
  },
  gearButton: {
    minWidth: 48,
    minHeight: 48,
    marginRight: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});
