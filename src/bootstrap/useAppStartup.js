// React side of app start. All logic lives in startup.js, composeApp.js and the
// notifications modules (tested in Jest); this hook only connects them to the
// device (expo-sqlite, expo-notifications, AppState) and to screen state.

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { uuid } from "expo";
import * as Notifications from "expo-notifications";
import { createExpoAdapter } from "../db/adapters";
import { getDatabase } from "../db/database";
import { installForegroundHandler } from "../notifications/foregroundHandler";
import { attachNotificationOpen } from "../notifications/notificationOpen";
import { getReminderBanner } from "../notifications/permissionBanner";
import { attachAppStateRefresh } from "./appStateRefresh";
import { createAppServices } from "./composeApp";
import { createAppRuntime } from "./startup";

const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function describeSync(result) {
  return `Alarm sync: ${result.scheduled.length} added, ${result.cancelled.length} removed, ${result.unchanged.length} kept`;
}

/**
 * Start the app once: handlers, database, startup sync, foreground refresh.
 * Returns the status lines and banner for the screen.
 */
export function useAppStartup() {
  const [dbStatus, setDbStatus] = useState("Initializing DB...");
  const [syncStatus, setSyncStatus] = useState("Alarm sync: waiting for DB...");
  const [permissionStatus, setPermissionStatus] = useState(null);
  const [openedFrom, setOpenedFrom] = useState(null);
  const [medicationService, setMedicationService] = useState(null);
  const runtimeRef = useRef(null);
  const firstSaveRef = useRef(null);

  useEffect(() => {
    let active = true;
    let detachAppState = () => {};

    // Show reminders while the app is open, and react to taps on them.
    installForegroundHandler({ notifications: Notifications });
    const detachOpen = attachNotificationOpen({
      notifications: Notifications,
      onOpenToday: ({ medicationIds }) => {
        if (active) {
          setOpenedFrom(
            medicationIds.length > 0
              ? `Opened from reminder: ${medicationIds.join(", ")}`
              : "Opened from reminder"
          );
        }
      },
    });

    (async () => {
      try {
        const db = await getDatabase();
        const row = await db.getFirstAsync("PRAGMA user_version;");
        if (active) {
          setDbStatus(`DB ready (user_version: ${row?.user_version ?? 0})`);
        }
        const {
          reconciler,
          scheduler,
          permissions,
          medicationService: service,
          firstSavePermission,
        } = createAppServices({
          db: createExpoAdapter(db),
          notifications: Notifications,
          platform: Platform,
          newId: () => uuid.v4(),
          timeZone: DEVICE_ZONE,
        });
        firstSaveRef.current = firstSavePermission;
        if (active) {
          setMedicationService(service);
        }
        const runtime = createAppRuntime({
          reconciler,
          scheduler,
          permissions,
          openSettings: () => Linking.openSettings(),
          onPermissionStatus: (status) => active && setPermissionStatus(status),
          onSyncResult: (result) => active && setSyncStatus(describeSync(result)),
          onError: (step, error) => {
            if (active) {
              setSyncStatus(`App ${step} failed (${error.message})`);
            }
          },
        });
        runtimeRef.current = runtime;
        if (!active) {
          return;
        }
        detachAppState = attachAppStateRefresh({ appState: AppState, refresh: runtime.refresh });
        await runtime.start();
      } catch (err) {
        if (active) {
          setDbStatus(`DB error: ${err.message}`);
        }
      }
    })();

    return () => {
      active = false;
      detachOpen();
      detachAppState();
    };
  }, []);

  const onBannerAction = useCallback((action) => {
    runtimeRef.current?.handleBannerAction(action);
  }, []);

  // Call after a medication was saved. On the first save it asks for notification
  // permission once. Returns the exact-alarm explainer to show, or null. Never throws:
  // the medication is already saved, so a permission problem must not undo or block it.
  const afterMedicationSaved = useCallback(async () => {
    try {
      const result = await firstSaveRef.current?.run();
      if (!result) {
        return null;
      }
      setPermissionStatus(result.status);
      return result.explainer;
    } catch (error) {
      console.warn("First-save permission step failed", error);
      return null;
    }
  }, []);

  return {
    dbStatus,
    syncStatus,
    banner: getReminderBanner(permissionStatus),
    openedFrom,
    onBannerAction,
    afterMedicationSaved,
    timeZone: DEVICE_ZONE,
    // null until the database is open; screens wait for it before reading data.
    medicationService,
  };
}
