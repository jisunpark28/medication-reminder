// Tab bar for the three main screens, in wireframe order: Medications, Today, History.
// A gear in the header opens Settings on the root stack.
// Tab icons are the Figma bottom tab bar icons (assets/tabs). Medications and
// History are black glyphs on transparent, tinted with the tab color. Today is
// the capsule mascot from Figma, so it keeps its own colors.

import { Image, Pressable, StyleSheet, View } from "react-native";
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

const TAB_ICONS = {
  medications: require("../../assets/tabs/medications.png"),
  today: require("../../assets/tabs/today.png"),
  history: require("../../assets/tabs/history.png"),
};

function TabIcon({ name, color }) {
  if (name === "today") {
    // Figma: 12 x 24 capsule mascot, full color.
    return <Image source={TAB_ICONS.today} style={styles.todayIcon} resizeMode="contain" />;
  }
  return (
    <Image
      source={TAB_ICONS[name]}
      style={[styles.tabIcon, { tintColor: color }]}
      resizeMode="contain"
    />
  );
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerRight: () => <SettingsButton />,
        tabBarActiveTintColor: "#2A9D8F",
        tabBarInactiveTintColor: "#64748B",
        tabBarActiveBackgroundColor: "#E6F7F5",
        tabBarItemStyle: styles.tabItem,
        tabBarLabelStyle: styles.tabLabel,
        tabBarStyle: styles.tabBar,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Medications",
          headerRight: () => <MedicationsHeaderRight />,
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="medications" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="today"
        options={{
          title: "Today",
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="today" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="history" color={color} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabIcon: {
    width: 24,
    height: 24,
  },
  todayIcon: {
    width: 12,
    height: 24,
  },
  tabItem: {
    borderRadius: 16,
    overflow: "hidden",
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
  },
  tabBar: {
    backgroundColor: "#FFFFFF",
    borderTopColor: "#E2E8F0",
  },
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
