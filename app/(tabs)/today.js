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
// Step 5: the dose action sheet (wireframe 07) opens from the "..." button on
// a dose card, from a tap on the card, or from "Edit time" in the snackbar.
// It edits a draft: Cancel closes it without saving, and Save applies the
// changes through the check-in service. Clear record deletes today's log.
// Step 6: one banner at most, below the status header (pill and date) and above
// the dose groups: notifications off, else exact alarm not allowed, else
// overdue ("1 dose overdue · Tap to log", wireframe 05). "Tap to log" scrolls
// the list to the first overdue dose; it does not log anything or open the
// sheet. A reminder tap opens the Today tab (handled in the root layout).

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useStartup } from "../../src/bootstrap/startupContext";
import { getFormIcon } from "../../src/ui/medicationFormIcons";
import { toTodayScreen } from "../../src/ui/todayScreenView";
import { splitDoseCardStatus } from "../../src/ui/doseCardLayout";
import { createTodayAutoRefresh } from "../../src/ui/todayAutoRefresh";
import PermissionBanner from "../../src/ui/PermissionBanner";
import { countOverdueDoses, chooseTodayBanner, findFirstOverdueDose } from "../../src/ui/todayBanner";
import DoseActionSheet from "../../src/ui/DoseSheetModal";
import {
  createDoseSheetDraft,
  chooseDoseSheetStatus,
  setDoseSheetTime,
  setDoseSheetNote,
  planDoseSheetSave,
  planDoseSheetClear,
  findCardByLogId,
  findCardBySlot,
} from "../../src/ui/doseActionSheet";
import {
  SNACKBAR_DURATION_MS,
  buildTakeSnackbar,
  buildLogAllSnackbar,
} from "../../src/ui/todaySnackbar";

const EMPTY_MASCOT = require("../../assets/capsule.png");
const ALL_DONE_IMAGE = require("../../assets/all_done_celebration.png");
const OVERDUE_MASCOT = require("../../assets/missed_pill.png");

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

function DoseCard({ card, busy, onTake, onOpen, onLayout }) {
  const statusColor = card.state === "skipped" ? styles.skippedText : styles.mutedText;
  // A pending dose moves its status under the form detail so the name keeps its width.
  const status = splitDoseCardStatus(card);
  return (
    <View style={styles.doseRow} onLayout={onLayout}>
      {/* Tapping the icon, name, or detail opens the dose action sheet. Take keeps its own press. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"Open " + card.name}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => onOpen(card)}
        style={styles.cardBody}
      >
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
          {status.inCopy ? (
            <Text style={[styles.detail, statusColor]}>{status.inCopy}</Text>
          ) : null}
        </View>
      </Pressable>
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
      {status.onSide ? <Text style={[styles.statusText, statusColor]}>{status.onSide}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"More actions for " + card.name}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => onOpen(card)}
        hitSlop={8}
        style={styles.moreButton}
      >
        <Ionicons name="ellipsis-horizontal" size={22} color="#94A3B8" />
      </Pressable>
    </View>
  );
}

function DoseGroup({ group, busy, onTake, onLogAll, onOpen, onLayout, onCardLayout }) {
  return (
    <View style={styles.group} onLayout={onLayout}>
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
        <DoseCard
          key={card.key}
          card={card}
          busy={busy}
          onTake={onTake}
          onOpen={onOpen}
          onLayout={(event) => onCardLayout?.(card.key, event.nativeEvent.layout.y)}
        />
      ))}
    </View>
  );
}

// Overdue banner under the date (wireframe 05). Tapping it scrolls to the first
// overdue dose so the user can log it there.
function OverdueBanner({ text, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint="Scrolls to the first overdue dose"
      onPress={onPress}
      style={({ pressed }) => [styles.overdueBanner, pressed && styles.overdueBannerPressed]}
    >
      <Image source={OVERDUE_MASCOT} style={styles.overdueMascot} resizeMode="contain" />
      <Text style={styles.overdueBannerText}>{text}</Text>
    </Pressable>
  );
}

// Dark bar above the tab bar (wireframe 04). "Edit time" opens the dose sheet.
function UndoSnackbar({ snackbar, busy, onUndo, onEditTime }) {
  return (
    <View style={styles.snackbar} accessibilityLiveRegion="polite">
      <Text style={styles.snackbarMessage}>{snackbar.message}</Text>
      {snackbar.showEditTime ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit time"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={onEditTime}
          hitSlop={8}
        >
          <Text style={styles.snackbarEditTime}>Edit time</Text>
        </Pressable>
      ) : null}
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
  const { dbStatus, checkInService, timeZone, banner, onBannerAction, reduceMotion } = useStartup();
  const [screen, setScreen] = useState(null); // null = not loaded yet
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [snackbar, setSnackbar] = useState(null); // null = hidden
  const snackbarTimer = useRef(null);
  const [sheet, setSheet] = useState(null); // draft of the dose action sheet, null = closed
  const [sheetError, setSheetError] = useState(null);
  const scrollRef = useRef(null);
  const groupY = useRef({}); // group time -> y inside the scroll content
  const cardY = useRef({}); // card key -> y inside its group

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

  // While Today stays open, reload every 30 seconds and on return to the
  // foreground, so Upcoming, Due Now, Overdue, and a new day follow the clock
  // without leaving the tab (src/ui/todayAutoRefresh.js).
  const loadRef = useRef(load);
  loadRef.current = load;
  const autoRefreshRef = useRef(null);
  if (autoRefreshRef.current == null) {
    autoRefreshRef.current = createTodayAutoRefresh({ reload: () => loadRef.current() });
  }

  useEffect(() => {
    const autoRefresh = autoRefreshRef.current;
    autoRefresh.setAppActive(AppState.currentState == null || AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", (next) => {
      autoRefresh.setAppActive(next === "active");
    });
    return () => {
      subscription.remove();
      autoRefresh.stop();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      autoRefreshRef.current.setFocused(true);
      return () => {
        autoRefreshRef.current.setFocused(false);
      };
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

  // Open the dose action sheet for one card. A logged dose loads its saved note.
  const openSheet = async (card) => {
    try {
      const note = card.logId ? (await checkInService.getLog(card.logId)).note : null;
      setSheetError(null);
      setSheet(createDoseSheetDraft(card, { now: new Date().toISOString(), timeZone, note }));
    } catch (err) {
      setError(err.message);
      await load();
    }
  };

  // "Edit time" in the snackbar opens the sheet of the dose that was just taken.
  const editTimeFromSnackbar = async () => {
    if (!snackbar) {
      return;
    }
    const card = findCardByLogId(screen, snackbar.logIds[0]);
    hideSnackbar();
    if (card) {
      await openSheet(card);
    }
  };

  const closeSheet = () => {
    setSheet(null);
    setSheetError(null);
  };

  // Run the steps planned by the sheet in order. A step without a logId uses
  // the log that take or skip just made.
  const runSheetSteps = async (steps) => {
    let createdLogId = null;
    for (const step of steps) {
      const logId = step.logId ?? createdLogId;
      if (step.type === "take") {
        createdLogId = (await checkInService.take(step.slot)).id;
      } else if (step.type === "skip") {
        createdLogId = (await checkInService.skip(step.slot)).id;
      } else if (step.type === "setStatus") {
        await checkInService.setStatus(step.logId, step.status);
      } else if (step.type === "editTakenAt") {
        await checkInService.editTakenAt(logId, step.takenAt);
      } else if (step.type === "updateNote") {
        await checkInService.updateNote(logId, step.note);
      } else if (step.type === "clearRecord") {
        await checkInService.clearRecord(step.logId);
      }
    }
  };

  // After Save or Clear record fails partway, reopen the sheet from the
  // reloaded list so a retry does not try to log the dose twice.
  const refreshSheetAfterError = async (draft, message) => {
    await load();
    try {
      const today = toTodayScreen(await checkInService.getToday());
      setScreen(today);
      const card = findCardBySlot(today, draft.slot);
      if (card) {
        const note = card.logId ? (await checkInService.getLog(card.logId)).note : null;
        setSheet(createDoseSheetDraft(card, { now: new Date().toISOString(), timeZone, note }));
      } else {
        setSheet(null);
      }
    } catch (err) {
      setSheet(null);
    }
    setSheetError(message);
  };

  const applySheetPlan = async (plan) => {
    if (!plan.ok) {
      setSheetError(plan.error);
      return;
    }
    setBusy(true);
    try {
      await runSheetSteps(plan.steps);
      closeSheet();
      hideSnackbar();
      await load();
    } catch (err) {
      await refreshSheetAfterError(sheet, err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveSheet = async () => {
    if (sheet) {
      await applySheetPlan(planDoseSheetSave(sheet, { now: new Date().toISOString(), timeZone }));
    }
  };

  const clearSheetRecord = async () => {
    if (sheet) {
      await applySheetPlan(planDoseSheetClear(sheet));
    }
  };

  // The one Today banner (UX spec 5.2): permission banner first, then overdue.
  const todayBanner = chooseTodayBanner({
    permissionBanner: banner,
    overdueCount: countOverdueDoses(screen),
  });

  // "Tap to log" only scrolls to the first overdue dose. It logs nothing and
  // does not open the dose sheet.
  const scrollToFirstOverdue = () => {
    const target = findFirstOverdueDose(screen);
    if (!target || !scrollRef.current) {
      return;
    }
    const y = (groupY.current[target.groupTime] ?? 0) + (cardY.current[target.key] ?? 0);
    scrollRef.current.scrollTo({ y, animated: !reduceMotion });
  };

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
      <StatusHeader pill={screen.pill} dateLabel={screen.dateLabel} />
      {todayBanner.kind === "permission" ? (
        <PermissionBanner banner={todayBanner.banner} onAction={onBannerAction} />
      ) : null}
      {todayBanner.kind === "overdue" ? (
        <OverdueBanner text={todayBanner.text} onPress={scrollToFirstOverdue} />
      ) : null}
      {screen.mode === "empty" ? (
        <EmptyState onAdd={() => router.push("/medication/new")} />
      ) : (
        <ScrollView ref={scrollRef} contentContainerStyle={styles.list}>
          {error ? <Text style={styles.errorLine}>Could not update ({error})</Text> : null}
          {screen.showAllDone ? <AllDoneCard text={screen.allDoneText} /> : null}
          {screen.mode === "no-doses" ? (
            <Text style={styles.message}>No doses scheduled today</Text>
          ) : null}
          {screen.groups.map((group) => (
            <DoseGroup
              key={group.time}
              group={group}
              busy={busy}
              onTake={take}
              onLogAll={logAll}
              onOpen={openSheet}
              onLayout={(event) => {
                groupY.current[group.time] = event.nativeEvent.layout.y;
              }}
              onCardLayout={(key, y) => {
                cardY.current[key] = y;
              }}
            />
          ))}
        </ScrollView>
      )}
      {snackbar && !sheet ? (
        <UndoSnackbar snackbar={snackbar} busy={busy} onUndo={undoSnackbar} onEditTime={editTimeFromSnackbar} />
      ) : null}
      <DoseActionSheet
        draft={sheet}
        busy={busy}
        error={sheetError}
        onStatus={(status) => {
          setSheetError(null);
          setSheet((draft) => chooseDoseSheetStatus(draft, status, { now: new Date().toISOString(), timeZone }));
        }}
        onTime={(timeKey) => {
          setSheetError(null);
          setSheet((draft) => setDoseSheetTime(draft, timeKey));
        }}
        onNote={(note) => setSheet((draft) => setDoseSheetNote(draft, note))}
        onCancel={closeSheet}
        onSave={saveSheet}
        onClear={clearSheetRecord}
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
    paddingVertical: 24,
  },
  overdueBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: "#FEF5E7",
  },
  overdueBannerPressed: {
    backgroundColor: "#FBE8CC",
  },
  overdueMascot: {
    width: 32,
    height: 32,
  },
  overdueBannerText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: "#D9822B",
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
  cardBody: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
  },
  moreButton: {
    width: 32,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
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
