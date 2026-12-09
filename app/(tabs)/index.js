// Medications tab: Figma frame 08 (empty) and frame 09 (list).
// The list reloads every time the tab gains focus, for example after coming
// back from the add form. Add and edit open placeholder screens until Step 5/6.

import { useCallback, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useStartup } from "../../src/bootstrap/startupContext";
import { toMedicationListItem } from "../../src/ui/medicationListItem";
import { getFormIcon } from "../../src/ui/medicationFormIcons";
import PermissionBanner from "../../src/ui/PermissionBanner";

const EMPTY_MASCOT = require("../../assets/capsule.png");

function MedicationCard({ item, onPress, onToggle }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${item.name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.formTile}>
        <Image source={getFormIcon(item.form)} style={styles.formIcon} resizeMode="contain" />
      </View>
      <View style={styles.copy}>
        <Text style={styles.name}>{item.name}</Text>
        {item.dosage ? <Text style={styles.dosage}>{item.dosage}</Text> : null}
        {item.scheduleSummary ? <Text style={styles.schedule}>{item.scheduleSummary}</Text> : null}
      </View>
      <Switch
        value={item.isActive}
        onValueChange={onToggle}
        trackColor={{ false: "#CBD5E1", true: "#2A9D8F" }}
        thumbColor="#FFFFFF"
        accessibilityLabel={`${item.name} reminders`}
      />
    </Pressable>
  );
}

function EmptyState({ onAdd }) {
  return (
    <View style={styles.empty}>
      <Image source={EMPTY_MASCOT} style={styles.mascot} resizeMode="contain" />
      <Text style={styles.emptyTitle}>No medications added yet</Text>
      <Text style={styles.emptyHelper}>Add your medications to build your daily schedule.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add Medication"
        onPress={onAdd}
        style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed]}
      >
        <Text style={styles.primaryButtonText}>+ Add Medication</Text>
      </Pressable>
    </View>
  );
}

export default function MedicationsScreen() {
  const router = useRouter();
  const { medicationService, dbStatus, banner, onBannerAction } = useStartup();
  const [items, setItems] = useState(null); // null = not loaded yet
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!medicationService) {
      return;
    }
    try {
      const medications = await medicationService.listMedications();
      setItems(medications.map(toMedicationListItem));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [medicationService]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openNew = () => router.push("/medication/new");
  const openEdit = (id) => router.push(`/medication/${id}`);

  const toggle = async (item, isActive) => {
    try {
      await medicationService.setMedicationActive(item.id, isActive);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (dbStatus.startsWith("DB error")) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{dbStatus}</Text>
      </View>
    );
  }
  if (!medicationService || (items === null && !error)) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>Loading...</Text>
      </View>
    );
  }
  if (error && items === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>Could not load medications ({error})</Text>
      </View>
    );
  }
  if (items.length === 0) {
    return (
      <View style={styles.screen}>
        <PermissionBanner banner={banner} onAction={onBannerAction} />
        <EmptyState onAdd={openNew} />
      </View>
    );
  }
  return (
    <View style={styles.screen}>
      <PermissionBanner banner={banner} onAction={onBannerAction} />
      {error ? <Text style={styles.errorLine}>Could not update ({error})</Text> : null}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <MedicationCard
            item={item}
            onPress={() => openEdit(item.id)}
            onToggle={(value) => toggle(item, value)}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  center: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  message: {
    fontSize: 16,
    color: "#64748B",
    textAlign: "center",
  },
  errorLine: {
    paddingHorizontal: 20,
    paddingTop: 8,
    fontSize: 13,
    color: "#DC2626",
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 12,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  cardPressed: {
    backgroundColor: "#F1F5F9",
  },
  formTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#E6F7F5",
    alignItems: "center",
    justifyContent: "center",
  },
  formIcon: {
    width: 36,
    height: 36,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    color: "#0F172A",
  },
  dosage: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  schedule: {
    fontSize: 13,
    lineHeight: 18,
    color: "#1E7E73",
  },
  empty: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  mascot: {
    width: 120,
    height: 140,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#0F172A",
    textAlign: "center",
  },
  emptyHelper: {
    fontSize: 16,
    color: "#64748B",
    textAlign: "center",
  },
  primaryButton: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: "#2A9D8F",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonPressed: {
    backgroundColor: "#1E7E73",
  },
  primaryButtonText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
