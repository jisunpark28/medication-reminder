// Today tab: wireframes 02 (empty), 03 (On Track), 04 (Due Now), 05 (Overdue),
// and 06 (All Done). The list comes from checkInService.getToday(), which runs
// the Step 1 buildTodayView calculation, and src/ui/todayScreenView.js turns it
// into the pill, date, group titles, and dose cards.
// The list reloads every time the tab gains focus, like the Medications list.
// Take saves the dose at the current time and then reloads the list.
// Step 4: after Take, an Undo snackbar shows above the tab bar for 7 seconds:
// "Taken at 8:05 AM · Edit time · Undo". "Log all as taken" on a time group
// logs the doses of that group that Take can log now, and shows
// "2 doses taken at 8:05 AM · Undo". Undo reverts only the logs of that action.
// A new snackbar replaces the current one and restarts the 7 seconds.
// "Edit time" is only a label here; editing the time comes with the dose
// action sheet (Step 5). Banner placement and notification taps (Step 6) come
// later, so the existing reminder banner and "Opened from reminder" line stay.

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useStartup } from "../../src/bootstrap/startupContext";
import { getFormIcon } from "../../src/ui/medicationFormIcons";
import { toTodayScreen } from "../../src/ui/todayScreenView";
import {
  SNACKBAR_DURATION_MS,
  buildTakeSnackbar,
  buildLogAllSnackbar,
} from "../../src/ui/todaySnackbar";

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

function DoseGroup({ group, busy, onTake, onLogAll }) {
  return (
    <View style={styles.group}>
      <View style={styles.groupHeader}>
        <Text style={styles.groupTitle}>{group.title}</Text>
        {group.showLogAll ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={"Log all as taken, " + group.title}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => onLogAll(group)}
            hitSlop={8}
            style={({ pressed }) => [styles.logAllButton, pressed && styles.logAllButtonPressed]}
          >
            <Text style={styles.logAllText}>Log all as taken</Text>
          </Pressable>
        ) : null}
      </View>
      {group.cards.map((card) => (
        <DoseCard key={card.key} card={card} busy={busy} onTake={onTake} />
      ))}
    </View>
  );
}

// Dark bar above the tab bar (wireframe 04). "Edit time" is plain text for now.
function UndoSnackbar({ snackbar, busy, onUndo }) {
  return (
    <View style={styles.snackbar} accessibilityLiveRegion="polite">
      <Text style={styles.snackbarMessage}>{snackbar.message}</Text>
      {snackbar.showEditTime ? <Text style={styles.snackbarEditTime}>Edit time</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Undo"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={onUndo}
        hitSlop={8}
        style={styles.snackbarUndo}
      >
        <Text style={styles.snackbarUndoText}>Undo</Text>
      </Pressable>
    </View>
  );
}

export default function TodayScreen() {
  const router = useRouter();
  const { dbStatus, checkInService, timeZone, banner, openedFrom, onBannerAction } = useStartup();
  const [screen, setScreen] = useState(null); // null = not loaded yet
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [snackbar, setSnackbar] = useState(null); // null = hidden
  const snackbarTimer = useRef(null);

  const clearSnackbarTimer = () => {
    if (snackbarTimer.current != null) {
      clearTimeout(snackbarTimer.current);
      snackbarTimer.current = null;
    }
  };

  const hideSnackbar = () => {
    clearSnackbarTimer();
    setSnackbar(null);
  };

  // Show a snackbar and hide it after 7 seconds. A new one replaces the old one.
  const showSnackbar = (next) => {
    clearSnackbarTimer();
    setSnackbar(next);
    snackbarTimer.current = setTimeout(() => {
      snackbarTimer.current = null;
      setSnackbar(null);
    }, SNACKBAR_DURATION_MS);
  };

  // Clear the timer when the screen unmounts, so it never updates a gone screen.
  useEffect(() => () => clearSnackbarTimer(), []);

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
      const log = await checkInService.take(slot);
      await load();
      showSnackbar(buildTakeSnackbar({ logId: log.id, takenAt: log.taken_at, timeZone }));
    } catch (err) {
      setError(err.message);
      await load();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const logAll = async (group) => {
    setBusy(true);
    try {
      const result = await checkInService.logAllAsTaken(group.time);
      await load();
      if (result.logs.length > 0) {
        showSnackbar(
          buildLogAllSnackbar({
            logIds: result.logs.map((log) => log.id),
            takenAt: result.takenAt,
            timeZone,
          })
        );
      }
    } catch (err) {
      await load();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Undo reverts only the logs of the action that showed this snackbar.
  const undoSnackbar = async () => {
    if (!snackbar) {
      return;
    }
    const { kind, logIds } = snackbar;
    hideSnackbar();
    setBusy(true);
    try {
      if (kind === "single") {
        await checkInService.undo(logIds[0]);
      } else {
        await checkInService.undoLogAll(logIds);
      }
      await load();
    } catch (err) {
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
            <DoseGroup key={group.time} group={group} busy={busy} onTake={take} onLogAll={logAll} />
          ))}
        </ScrollView>
      )}
      {snackbar ? <UndoSnackbar snackbar={snackbar} busy={busy} onUndo={undoSnackbar} /> : null}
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
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  logAllButton: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "#E6F7F5",
    alignItems: "center",
    justifyContent: "center",
  },
  logAllButtonPressed: {
    backgroundColor: "#CCEFEB",
  },
  logAllText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: "#1E7E73",
  },
  snackbar: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 12,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#0F172A",
  },
  snackbarMessage: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: "#FFFFFF",
  },
  snackbarEditTime: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: "#5EEAD4",
  },
  snackbarUndo: {
    minHeight: 32,
    justifyContent: "center",
  },
  snackbarUndoText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    color: "#FFFFFF",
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
