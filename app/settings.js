// Settings screen (Figma frame 10, wireframe 5.6), opened from the gear on each tab.
// Shows the notification and exact alarm status with buttons to fix them, the
// "Reminders not firing?" guide, and the local-only data note.
// Also: a Reduce Motion switch (follows the OS until the user flips it), the Safety &
// Legal links, a disabled "Account & Caregiver Sync (Coming in v1.1)" card, and the
// version line. There is no lock-screen medication name setting.
// All decisions live in src/notifications/settingsStatus.js (tested in Jest).

import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Constants from "expo-constants";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useStartup } from "../src/bootstrap/startupContext";
import { ACTION_OPEN_SETTINGS } from "../src/notifications/permissionBanner";
import { getPermissionRows, getReminderGuide } from "../src/notifications/settingsStatus";
import PermissionBanner from "../src/ui/PermissionBanner";

const ROW_ICONS = {
  notifications: "notifications-outline",
  "exact-alarm": "alarm-outline",
};
const STEP_MARKS = { ok: "\u2713", fix: "!", check: "\u2022" };
const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

function LinkRow({ icon, label, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.row}
    >
      <Ionicons name={icon} size={24} color="#0F172A" />
      <Text style={[styles.rowTitle, styles.rowCopy]}>{label}</Text>
      <Ionicons name="chevron-forward" size={24} color="#64748B" />
    </Pressable>
  );
}

function PermissionRow({ row, onAction }) {
  const valueStyle = row.ok === true ? styles.valueOk : row.ok === false ? styles.valueWarn : styles.valueMuted;
  return (
    <View style={styles.row}>
      <Ionicons name={ROW_ICONS[row.id]} size={24} color="#0F172A" />
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{row.title}</Text>
        <Text style={valueStyle}>{row.value}</Text>
      </View>
      {row.action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={row.actionLabel}
          onPress={() => onAction(row.action)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.actionText}>{row.actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function GuideStep({ step }) {
  return (
    <View style={styles.step}>
      <Text style={[styles.stepMark, step.state === "fix" && styles.stepMarkWarn, step.state === "ok" && styles.stepMarkOk]}>
        {STEP_MARKS[step.state]}
      </Text>
      <Text style={styles.stepText}>{step.text}</Text>
    </View>
  );
}

export default function SettingsScreen() {
  const {
    permissionStatus,
    banner,
    onBannerAction,
    refreshPermissions,
    reduceMotion,
    reduceMotionOverridden,
    setReduceMotion,
  } = useStartup();
  const router = useRouter();
  const [guideOpen, setGuideOpen] = useState(false);

  // Read the permissions again each time Settings gets focus.
  useFocusEffect(
    useCallback(() => {
      refreshPermissions();
    }, [refreshPermissions])
  );

  const rows = getPermissionRows(permissionStatus);
  const guide = getReminderGuide(permissionStatus);

  return (
    <View style={styles.screen}>
      <PermissionBanner banner={banner} onAction={onBannerAction} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.group}>
          <Text style={styles.groupTitle}>Notifications & Reliability</Text>
          {rows.map((row) => (
            <View key={row.id}>
              <PermissionRow row={row} onAction={onBannerAction} />
              <View style={styles.divider} />
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: guideOpen }}
            accessibilityLabel="Reminders not firing?"
            onPress={() => setGuideOpen((open) => !open)}
            style={styles.row}
          >
            <Ionicons name="information-circle-outline" size={24} color="#0F172A" />
            <Text style={[styles.rowTitle, styles.rowCopy]}>Reminders not firing?</Text>
            <Ionicons name={guideOpen ? "chevron-up" : "chevron-forward"} size={24} color="#64748B" />
          </Pressable>
          {guideOpen ? (
            <View style={styles.guide}>
              <Text style={styles.guideIntro}>Check these, in this order:</Text>
              {guide.map((step) => (
                <GuideStep key={step.id} step={step} />
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open app settings"
                onPress={() => onBannerAction(ACTION_OPEN_SETTINGS)}
                style={({ pressed }) => [styles.outlineButton, pressed && styles.outlineButtonPressed]}
              >
                <Text style={styles.outlineButtonText}>Open app settings</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.localOnly}>
          <Ionicons name="phone-portrait-outline" size={24} color="#047857" />
          <View style={styles.rowCopy}>
            <Text style={styles.localOnlyTitle}>Your data stays on this phone</Text>
            <Text style={styles.localOnlyText}>
              Medications and dose history are stored only on this phone. In v1.0, your data does
              not transfer when you switch phones.
            </Text>
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>Display & Accessibility</Text>
          <View style={styles.row}>
            <Ionicons name="pulse-outline" size={24} color="#0F172A" />
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Reduce Motion</Text>
              <Text style={styles.valueMuted}>
                {reduceMotionOverridden ? "Set in this app" : "Follows your phone setting"}
              </Text>
            </View>
            <Switch
              accessibilityLabel="Reduce Motion"
              value={reduceMotion}
              onValueChange={setReduceMotion}
              trackColor={{ false: "#CBD5E1", true: "#2A9D8F" }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>Safety & Legal</Text>
          <LinkRow
            icon="shield-checkmark-outline"
            label="Safety & Privacy Notice"
            onPress={() => router.push("/safety-notice")}
          />
          <View style={styles.divider} />
          <LinkRow
            icon="link-outline"
            label="Privacy Policy"
            onPress={() => router.push("/privacy-policy")}
          />
        </View>

        <View
          accessible
          accessibilityState={{ disabled: true }}
          accessibilityLabel="Account and Caregiver Sync, coming in version 1.1"
          style={styles.comingSoon}
        >
          <Image source={require("../assets/family_care.png")} style={styles.comingSoonImage} resizeMode="contain" />
          <Text style={styles.comingSoonText}>Account & Caregiver Sync (Coming in v1.1)</Text>
        </View>

        <Text style={styles.version}>v{APP_VERSION}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingHorizontal: 20, paddingVertical: 12, gap: 16 },
  group: {
    paddingTop: 12,
    paddingBottom: 4,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  groupTitle: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#64748B" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 12 },
  rowCopy: { flex: 1 },
  rowTitle: { fontSize: 16, lineHeight: 22, color: "#0F172A" },
  valueOk: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#1E7E73" },
  valueWarn: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#D9822B" },
  valueMuted: { fontSize: 13, lineHeight: 18, color: "#64748B" },
  actionText: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#1E7E73" },
  divider: { height: 1, backgroundColor: "#E2E8F0" },
  guide: { gap: 10, paddingBottom: 12 },
  guideIntro: { fontSize: 13, lineHeight: 18, color: "#64748B" },
  step: { flexDirection: "row", gap: 10 },
  stepMark: { width: 16, fontSize: 14, lineHeight: 20, fontWeight: "700", color: "#64748B", textAlign: "center" },
  stepMarkOk: { color: "#1E7E73" },
  stepMarkWarn: { color: "#D9822B" },
  stepText: { flex: 1, fontSize: 14, lineHeight: 20, color: "#0F172A" },
  outlineButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2A9D8F",
    backgroundColor: "#FFFFFF",
  },
  outlineButtonPressed: { backgroundColor: "#E6F7F5" },
  outlineButtonText: { fontSize: 16, fontWeight: "600", color: "#1E7E73" },
  localOnly: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#ECFDF5",
  },
  localOnlyTitle: { fontSize: 16, lineHeight: 22, fontWeight: "600", color: "#047857" },
  localOnlyText: { fontSize: 13, lineHeight: 18, color: "#047857" },
  comingSoon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  comingSoonImage: { width: 45, height: 32, opacity: 0.6 },
  comingSoonText: { flex: 1, fontSize: 16, lineHeight: 22, color: "#94A3B8" },
  version: { fontSize: 13, lineHeight: 18, color: "#94A3B8", textAlign: "center" },
});
