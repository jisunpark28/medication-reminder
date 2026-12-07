// It’s a one-way startup flow that initializes SQLite to version one from the DDL (Data Definition Language)
// and updates the UI state in App.js.

import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { uuid } from "expo";
import * as Notifications from "expo-notifications";
import { createExpoAdapter } from "./src/db/adapters";
import { getDatabase } from "./src/db/database";
import { toZonedTimeKey } from "./src/domain/zonedTime";
import { createDoseLogRepository } from "./src/repositories/doseLogRepository";
import { createScheduleRepository } from "./src/repositories/scheduleRepository";
import { createSettingsRepository } from "./src/repositories/settingsRepository";
import { createDoseReconciler } from "./src/services/doseReconciler";
import { createScheduleService } from "./src/services/scheduleService";
import { runStartupSync } from "./src/services/startupSync";

// Device check for Hermes Intl: 2026-07-01 12:00 UTC is 08:00 in Toronto (EDT)
// and 2026-12-01 12:00 UTC is 07:00 (EST).
const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INTL_CHECK = [
  toZonedTimeKey(Date.UTC(2026, 6, 1, 12), "America/Toronto"),
  toZonedTimeKey(Date.UTC(2026, 11, 1, 12), "America/Toronto"),
].join(" / ");

export default function App() {
  const [dbStatus, setDbStatus] = useState("Initializing DB...");
  const [syncStatus, setSyncStatus] = useState("Alarm sync: waiting for DB...");

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const db = await getDatabase();
        const row = await db.getFirstAsync("PRAGMA user_version;");
        if (active) {
          setDbStatus(`DB ready (user_version: ${row?.user_version ?? 0})`);
        }

        // App start: reconcile past days, then make the phone's alarms match the database.
        // A failure is shown here and never blocks the app (Step 7 will move this to a startup hook).
        const adapter = createExpoAdapter(db);
        const schedules = createScheduleRepository(adapter);
        const doseLogs = createDoseLogRepository(adapter);
        const settings = createSettingsRepository(adapter);
        const reconciler = createDoseReconciler({
          db: adapter,
          schedules,
          doseLogs,
          settings,
          newId: () => uuid.v4(),
          timeZone: DEVICE_ZONE,
        });
        const scheduler = createScheduleService({
          notifications: Notifications,
          platform: Platform,
          schedules,
          doseLogs,
          settings,
          timeZone: DEVICE_ZONE,
        });
        let failure = null;
        const result = await runStartupSync({
          reconciler,
          scheduler,
          onError: (step, error) => {
            failure = `Alarm sync: ${step} failed (${error.message})`;
          },
        });
        if (active) {
          setSyncStatus(
            failure ??
              `Alarm sync: ${result.scheduled.length} added, ${result.cancelled.length} removed, ${result.unchanged.length} kept`
          );
        }
      } catch (err) {
        if (active) {
          setDbStatus(`DB error: ${err.message}`);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text>{dbStatus}</Text>
      <Text>{syncStatus}</Text>
      <Text>Time zone: {DEVICE_ZONE}</Text>
      <Text>Intl check (expect 08:00 / 07:00): {INTL_CHECK}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
});
