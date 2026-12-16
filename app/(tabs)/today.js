// Today tab: wireframes 02 (empty), 03 (On Track), 04 (Due Now), 05 (Overdue),
// and 06 (All Done). The list comes from checkInService.getToday(), which runs
// the Step 1 buildTodayView calculation, and src/ui/todayScreenView.js turns it
// into the pill, date, group titles, and dose cards.
// The list reloads every time the tab gains focus, like the Medications list.
// Take saves the dose at the current time and then reloads the list.
// The undo snackbar (Step 4), "Log all as taken", the dose action sheet
// (Step 5), and banner placement and notification taps (Step 6) come later, so
// the existing reminder banner and "Opened from reminder" line stay for now.

import { useCallback, useState } from "react";
import { Button, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useStartup } from "../../src/bootstrap/startupContext";
import { getFormIcon } from "../../src/ui/medicationFormIcons";
import { toTodayScreen } from "../../src/ui/todayScreenView";

const EMPTY_MASCOT = require("../../assets/capsule.png");
const ALL_DONE_IMAGE = require("../../assets/all_done_celebration.png");

const PILL_TONES = {
  teal: { backgroundColor: "#E6F7F5", color: "#1E7E73" },
  amber: { backgroundColor: "#FEF5E7", color: "#D9822B" },
  green: { backgroundColor: "#EAF8F1", color: "#2E9E6B" },
};

function StatusHeader({ pill, dateLabel }) {
  const tone = PILL_TONES[pill.tone] ?? PILL_TONES.teal;
  return (
    <View style={styles.statusHeader}>
      <View style={[styles.pill, { backgroundColor: tone.backgroundColor }]} accessibilityRole="text">
        <Text style={[styles.pillText, { color: tone.color }]}>{pill.label}</Text>
      </View>
      <Text style={styles.date}>{dateLabel}</Text>
    </View>
  );
}

function EmptyState({ onAdd }) {
  return (
    <View style={styles.empty}>
      <Image source={EMPTY_MASCOT} style={styles.mascot} resizeMode="contain" />
      <Text style={styles.emptyTitle}>No medications yet</Text>
      <Text style={styles.emptyHelper}>Add your first medication to start today's tray.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add Medication"
        onPress={onAdd}
        style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed]}
      >
        <Text style={styles.primaryButtonText}>Add Medication</Text>
      </Pressable>
    </View>
  );
}

function AllDoneCard({ text }) {
  return (
    <View style={styles.allDone} accessibilityRole="summary">
      <Image source={ALL_DONE_IMAGE} style={styles.allDoneImage} resizeMode="contain" />
      <Text style={styles.allDoneTitle}>{text}</Text>
      <Text style={styles.allDoneHelper}>Nice work. Your tray resets at midnight.</Text>
    </View>
  );
}

function DoseCard({ card, busy, onTake }) {
  const statusColor = card.state === "skipped" ? styles.skippedText : styles.mutedText;
  return (
    <View style={styles.doseRow}>
      <View style={styles.formTile}>
        <Image source={getFormIcon(card.form)} style={styles.formIcon} resizeMode="contain" />
      </View>
      <View style={styles.copy}>
        <View style={styles.nameRow}>
          <Text style={styles.name}>{card.name}</Text>
          {card.doseLabel ? <Text style={styles.doseLabel}>{card.doseLabel}</Text> : null}
          {card.showOverdueChip ? (
            <View style={styles.overdueChip}>
              <Text style={styles.overdueChipText}>Overdue</Text>
            </View>
          ) : null}
        </View>
        {card.detail ? <Text style={styles.detail}>{card.detail}</Text> : null}
      </View>
      {card.action === "take" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Take " + card.name}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => onTake(card)}
          style={({ pressed }) => [styles.takeButton, pressed && styles.primaryButtonPressed]}
        >
          <Text style={styles.takeButtonText}>Take</Text>
        </Pressable>
      ) : null}
      {card.action === "take-disabled" ? (
        <View
          accessibilityRole="button"
          accessibilityLabel={"Take " + card.name}
          accessibilityState={{ disabled: true }}
          style={[styles.takeButton, styles.takeButtonDisabled]}
        >
          <Text style={styles.takeButtonText}>Take</Text>
        </View>
      ) : null}
      {card.action === "taken" ? (
        <View style={styles.takenStamp} accessibilityRole="image" accessibilityLabel="Taken">
          <Ionicons name="checkmark" size={24} color="#FFFFFF" />
        </View>
      ) : null}
      {card.statusText ? <Text style={[styles.statusText, statusColor]}>{card.statusText}</Text> : null}
    </View>
  );
}

function DoseGroup({ group, busy, onTake }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{group.title}</Text>
      {group.cards.map((card) => (
        <DoseCard key={card.key} card={card} busy={busy} onTake={onTake} />
      ))}
    </View>
  );
}

export default function TodayScreen() {
  const router = useRouter();
  const { dbStatus, checkInService, banner, openedFrom, onBannerAction } = useStartup();
  const [screen, setScreen] = useState(null); // null = not loaded yet
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!checkInService) {
      return;
    }
    try {
      setScreen(toTodayScreen(await checkInService.getToday()));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [checkInService]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const take = async (card) => {
    setBusy(true);
    try {
      const slot = { medicationId: card.medicationId, scheduleId: card.scheduleId };
      if (card.doseIndex != null) {
        slot.doseIndex = card.doseIndex;
      }
      await checkInService.take(slot);
      await load();
    } catch (err) {
      setError(err.message);
      await load();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const statusLines = (
    <>
      {banner.kind !== "none" && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{banner.message}</Text>
          <Button title={banner.actionLabel} onPress={() => onBannerAction(banner.action)} />
        </View>
      )}
      {openedFrom ? <Text style={styles.openedFrom}>{openedFrom}</Text> : null}
    </>
  );

  if (dbStatus.startsWith("DB error")) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{dbStatus}</Text>
      </View>
    );
  }
  if (!checkInService || (screen === null && !error)) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>Loading...</Text>
      </View>
    );
  }
  if (screen === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>Could not load today ({error})</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {statusLines}
      <StatusHeader pill={screen.pill} dateLabel={screen.dateLabel} />
      {screen.mode === "empty" ? (
        <EmptyState onAdd={() => router.push("/medication/new")} />
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {error ? <Text style={styles.errorLine}>Could not update ({error})</Text> : null}
          {screen.showAllDone ? <AllDoneCard text={screen.allDoneText} /> : null}
          {screen.mode === "no-doses" ? (
            <Text style={styles.message}>No doses scheduled today</Text>
          ) : null}
          {screen.groups.map((group) => (
            <DoseGroup key={group.time} group={group} busy={busy} onTake={take} />
          ))}
        </ScrollView>
      )}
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
    paddingVertical: 24,
  },
  banner: {
    margin: 16,
    marginBottom: 0,
    padding: 12,
    borderRadius: 8,
    backgroundColor: "#FFF4CE",
    alignItems: "center",
  },
  bannerText: {
    marginBottom: 8,
    textAlign: "center",
  },
  openedFrom: {
    paddingHorizontal: 20,
    paddingTop: 8,
    textAlign: "center",
  },
  statusHeader: {
    alignItems: "center",
    gap: 6,
    paddingTop: 12,
    paddingBottom: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  pillText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
  },
  date: {
    fontSize: 13,
    lineHeight: 18,
    color: "#94A3B8",
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 12,
  },
  errorLine: {
    fontSize: 13,
    color: "#DC2626",
  },
  group: {
    padding: 14,
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  groupTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: "#64748B",
  },
  doseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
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
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  name: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    color: "#0F172A",
  },
  doseLabel: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  detail: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  overdueChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "#FEF5E7",
  },
  overdueChipText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    color: "#D9822B",
  },
  takeButton: {
    minHeight: 48,
    minWidth: 72,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "#2A9D8F",
    alignItems: "center",
    justifyContent: "center",
  },
  takeButtonDisabled: {
    backgroundColor: "#CBD5E1",
  },
  takeButtonText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  takenStamp: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#2E9E6B",
    alignItems: "center",
    justifyContent: "center",
  },
  statusText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: "right",
  },
  mutedText: {
    color: "#64748B",
  },
  skippedText: {
    color: "#7C8B9E",
  },
  allDone: {
    alignItems: "center",
    gap: 6,
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#EAF8F1",
  },
  allDoneImage: {
    width: 140,
    height: 120,
  },
  allDoneTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    color: "#2E9E6B",
    textAlign: "center",
  },
  allDoneHelper: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
    textAlign: "center",
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 20,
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
