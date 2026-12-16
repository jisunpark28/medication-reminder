// History tab: wireframes 12 (empty) and 13 (weekly and daily log).
// A week navigator (Monday to Sunday) with previous and next arrows, a day
// strip with status dots, and the selected day's dose records. Names and
// dosages come from the snapshots saved on each dose log.
//
// Tapping a row opens the dose action sheet. A past record can be changed to
// Taken or Skipped, with its time and note, and cannot be cleared; the change
// is saved by the history service without recomputing later doses or alarms.
// Today's record uses the same check-in steps as the Today sheet, including
// Clear record.

import { useCallback, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useStartup } from "../../src/bootstrap/startupContext";
import { shiftWeekSelection } from "../../src/domain/historyView";
import DoseActionSheet from "../../src/ui/DoseSheetModal";
import {
  createHistorySheetDraft,
  chooseHistorySheetStatus,
  setHistorySheetTime,
  setHistorySheetNote,
  planHistorySheetSave,
  planHistorySheetClear,
} from "../../src/ui/historySheet";

const EMPTY_MASCOT = require("../../assets/capsule.png");

const DOT_COLORS = {
  taken: "#2E9E6B",
  missed: "#D9822B",
  skipped: "#7C8B9E",
  future: "#E2E8F0",
};

const DOT_LABELS = {
  taken: "all doses taken",
  missed: "has a missed dose",
  skipped: "has a skipped dose",
  future: "upcoming",
};

const BADGE_TONES = {
  taken: { backgroundColor: "#EAF8F1", color: "#2E9E6B" },
  skipped: { backgroundColor: "#F1F5F9", color: "#7C8B9E" },
  missed: { backgroundColor: "#FEF5E7", color: "#D9822B" },
};

function WeekNavigator({ screen, onShift }) {
  return (
    <View style={styles.navigator}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous week"
        accessibilityState={{ disabled: !screen.canGoPrevious }}
        disabled={!screen.canGoPrevious}
        onPress={() => onShift(-1)}
        style={styles.arrowButton}
      >
        <Ionicons name="chevron-back" size={24} color={screen.canGoPrevious ? "#0F172A" : "#CBD5E1"} />
      </Pressable>
      <Text style={styles.range} accessibilityRole="header">
        {screen.rangeLabel}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next week"
        accessibilityState={{ disabled: !screen.canGoNext }}
        disabled={!screen.canGoNext}
        onPress={() => onShift(1)}
        style={styles.arrowButton}
      >
        <Ionicons name="chevron-forward" size={24} color={screen.canGoNext ? "#0F172A" : "#CBD5E1"} />
      </Pressable>
    </View>
  );
}

function DayStrip({ days, onSelect }) {
  return (
    <View style={styles.strip}>
      {days.map((day) => {
        const dotLabel = day.dot ? ", " + DOT_LABELS[day.dot] : "";
        return (
          <Pressable
            key={day.dateKey}
            accessibilityRole="button"
            accessibilityLabel={day.weekday + " " + day.dayNumber + dotLabel}
            accessibilityState={{ selected: day.selected }}
            onPress={() => onSelect(day.dateKey)}
            style={[styles.day, day.selected && styles.daySelected]}
          >
            <Text style={[styles.weekday, day.selected && styles.daySelectedText]}>{day.weekday}</Text>
            <Text style={[styles.dayNumber, day.selected && styles.daySelectedNumber]}>{day.dayNumber}</Text>
            <View
              style={[styles.dot, day.dot ? { backgroundColor: DOT_COLORS[day.dot] } : null]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

function EmptyState({ screen }) {
  return (
    <View style={styles.empty}>
      <Image source={EMPTY_MASCOT} style={styles.mascot} resizeMode="contain" />
      <Text style={styles.emptyTitle}>{screen.emptyTitle}</Text>
      <Text style={styles.emptyHelper}>{screen.emptyHelper}</Text>
    </View>
  );
}

function HistoryRow({ row, onOpen }) {
  const tone = BADGE_TONES[row.tone] ?? BADGE_TONES.skipped;
  const label = [row.title, row.doseLabel, row.dosage, row.detail, row.note, row.badge].filter(Boolean).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens the dose record"
      onPress={() => onOpen(row)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowCopy}>
        <View style={styles.titleRow}>
          <Text style={styles.rowTitle}>{row.title}</Text>
          {row.doseLabel ? <Text style={styles.doseLabel}>{row.doseLabel}</Text> : null}
        </View>
        {row.dosage ? <Text style={styles.rowDosage}>{row.dosage}</Text> : null}
        <Text style={[styles.rowDetail, row.status === "skipped" && styles.skippedText]}>{row.detail}</Text>
        {row.note ? <Text style={styles.rowNote}>{row.note}</Text> : null}
      </View>
      <View style={[styles.badge, { backgroundColor: tone.backgroundColor }]}>
        <Text style={[styles.badgeText, { color: tone.color }]}>{row.badge}</Text>
      </View>
    </Pressable>
  );
}

export default function HistoryScreen() {
  const { historyService, checkInService, timeZone } = useStartup();
  const [screen, setScreen] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [sheetError, setSheetError] = useState(null);
  // The week and day the user is looking at. Null means the current week and today.
  const viewRef = useRef({ weekStart: null, selectedDate: null });

  const load = useCallback(async () => {
    if (!historyService) {
      return;
    }
    try {
      const request = {};
      if (viewRef.current.weekStart) {
        request.weekStart = viewRef.current.weekStart;
        request.selectedDate = viewRef.current.selectedDate;
      }
      const next = await historyService.getHistory(request);
      viewRef.current = { weekStart: next.weekStart, selectedDate: next.selectedDate };
      setScreen(next);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [historyService]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const show = async (weekStart, selectedDate) => {
    viewRef.current = { weekStart, selectedDate };
    await load();
  };

  const shiftWeek = (weeks) => {
    if (!screen) return;
    const next = shiftWeekSelection({
      weekStart: screen.weekStart,
      selectedDate: screen.selectedDate,
      weeks,
      today: screen.today,
    });
    show(next.weekStart, next.selectedDate);
  };

  const selectDay = (dateKey) => {
    if (screen) {
      show(screen.weekStart, dateKey);
    }
  };

  const closeSheet = () => {
    setSheet(null);
    setSheetError(null);
  };

  const openSheet = async (row) => {
    try {
      const log = await historyService.getLog(row.id);
      const today = (await historyService.getHistory(viewRef.current.weekStart ? viewRef.current : {})).today;
      setSheetError(null);
      setSheet(createHistorySheetDraft(log, { now: new Date().toISOString(), timeZone, today }));
    } catch (err) {
      setError(err.message);
      await load();
    }
  };

  // Today's record: the same check-in steps as the Today sheet.
  const runTodaySteps = async (steps) => {
    for (const step of steps) {
      if (step.type === "setStatus") {
        await checkInService.setStatus(step.logId, step.status);
      } else if (step.type === "editTakenAt") {
        await checkInService.editTakenAt(step.logId, step.takenAt);
      } else if (step.type === "updateNote") {
        await checkInService.updateNote(step.logId, step.note);
      } else if (step.type === "clearRecord") {
        await checkInService.clearRecord(step.logId);
      }
    }
  };

  const applyPlan = async (plan) => {
    if (!plan.ok) {
      setSheetError(plan.error);
      return;
    }
    setBusy(true);
    try {
      if (plan.kind === "past") {
        await historyService.savePastRecord(plan.change);
      } else {
        await runTodaySteps(plan.steps);
      }
      closeSheet();
      await load();
    } catch (err) {
      await load();
      // Show the saved record again, so a retry starts from what is stored.
      try {
        const log = await historyService.getLog(sheet.logId);
        const today = (await historyService.getHistory({})).today;
        setSheet(createHistorySheetDraft(log, { now: new Date().toISOString(), timeZone, today }));
      } catch (reloadError) {
        setSheet(null);
      }
      setSheetError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveSheet = () => {
    if (sheet) {
      return applyPlan(planHistorySheetSave(sheet, { now: new Date().toISOString(), timeZone }));
    }
    return undefined;
  };

  const clearSheetRecord = () => {
    if (sheet) {
      return applyPlan(planHistorySheetClear(sheet));
    }
    return undefined;
  };

  if (!screen) {
    return (
      <View style={styles.center}>
        {error ? <Text style={styles.errorLine}>Could not load history ({error})</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <WeekNavigator screen={screen} onShift={shiftWeek} />
      <DayStrip days={screen.days} onSelect={selectDay} />
      {error ? <Text style={styles.errorLine}>Could not load history ({error})</Text> : null}
      {screen.mode === "empty" ? (
        <EmptyState screen={screen} />
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          <Text style={styles.dayHeading}>{screen.dayHeading}</Text>
          {screen.noRecordsText ? <Text style={styles.message}>{screen.noRecordsText}</Text> : null}
          {screen.rows.map((row) => (
            <HistoryRow key={row.id} row={row} onOpen={openSheet} />
          ))}
        </ScrollView>
      )}
      <DoseActionSheet
        draft={sheet}
        busy={busy}
        error={sheetError}
        onStatus={(status) => {
          setSheetError(null);
          setSheet((draft) => chooseHistorySheetStatus(draft, status, { now: new Date().toISOString(), timeZone }));
        }}
        onTime={(timeKey) => {
          setSheetError(null);
          setSheet((draft) => setHistorySheetTime(draft, timeKey));
        }}
        onNote={(note) => setSheet((draft) => setHistorySheetNote(draft, note))}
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
  navigator: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  arrowButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  range: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    color: "#0F172A",
  },
  strip: {
    flexDirection: "row",
    marginHorizontal: 20,
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  day: {
    flex: 1,
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 12,
    paddingVertical: 6,
  },
  daySelected: {
    backgroundColor: "#E6F7F5",
  },
  weekday: {
    fontSize: 12,
    lineHeight: 16,
    color: "#94A3B8",
  },
  dayNumber: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: "#0F172A",
  },
  daySelectedText: {
    color: "#1E7E73",
  },
  daySelectedNumber: {
    color: "#1E7E73",
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    gap: 12,
  },
  dayHeading: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: "#64748B",
  },
  message: {
    fontSize: 16,
    color: "#64748B",
    textAlign: "center",
    paddingVertical: 24,
  },
  errorLine: {
    fontSize: 13,
    color: "#DC2626",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  rowPressed: {
    backgroundColor: "#E6F7F5",
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  rowTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: "#0F172A",
  },
  doseLabel: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  rowDosage: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  rowDetail: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  skippedText: {
    color: "#7C8B9E",
  },
  rowNote: {
    fontSize: 13,
    lineHeight: 18,
    color: "#94A3B8",
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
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
});
