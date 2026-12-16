// React side of app start. All logic lives in startup.js, composeApp.js and the
// notifications modules (tested in Jest); this hook only connects them to the
// device (expo-sqlite, expo-notifications, AppState) and to screen state.

import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Linking, Platform } from "react-native";
import { uuid } from "expo";
import * as Notifications from "expo-notifications";
import { overrideForToggle, resolveReduceMotion } from "../accessibility/reduceMotion";
import { createExpoAdapter } from "../db/adapters";
import { getDatabase } from "../db/database";
import { installForegroundHandler } from "../notifications/foregroundHandler";
import { attachNotificationOpen } from "../notifications/notificationOpen";
import { getReminderBanner } from "../notifications/permissionBanner";
import { attachAppStateRefresh } from "./appStateRefresh";
import { createAppServices } from "./composeApp";
import { createAppRuntime } from "./startup";
import { onboardingGateStatus } from "../domain/onboardingGate";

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
  // Counts reminder taps. Each tap is a new request to open the Today tab.
  const [openTodayRequest, setOpenTodayRequest] = useState(0);
  const [medicationService, setMedicationService] = useState(null);
  const [checkInService, setCheckInService] = useState(null);
  const [historyService, setHistoryService] = useState(null);
  const [onboardingService, setOnboardingService] = useState(null);
  const [osReduceMotion, setOsReduceMotion] = useState(false);
  const [motionOverride, setMotionOverride] = useState(null);
  const runtimeRef = useRef(null);
  const firstSaveRef = useRef(null);
  const reduceMotionRef = useRef(null);
  const osReduceMotionRef = useRef(false);
  // Onboarding gate: the settings row is read once start-up has the services.
  const [onboardingSettings, setOnboardingSettings] = useState({ loaded: false, row: null, error: false });
  const [acceptedInSession, setAcceptedInSession] = useState(false);
  // Set synchronously by markOnboardingAccepted, before Agree & Continue opens Today,
  // so the gate never sees the old "needed" status after a successful save.
  const acceptedInSessionRef = useRef(false);

  // Follow the OS "remove animations" setting, also while the app is open.
  useEffect(() => {
    let active = true;
    const apply = (enabled) => {
      osReduceMotionRef.current = Boolean(enabled);
      if (active) {
        setOsReduceMotion(Boolean(enabled));
      }
    };
    AccessibilityInfo.isReduceMotionEnabled().then(apply).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", apply);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let detachAppState = () => {};

    // Show reminders while the app is open, and react to taps on them.
    installForegroundHandler({ notifications: Notifications });
    const detachOpen = attachNotificationOpen({
      notifications: Notifications,
      onOpenToday: () => {
        if (active) {
          setOpenTodayRequest((count) => count + 1);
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
          checkInService: checkIn,
          historyService: history,
          firstSavePermission,
          reduceMotion: reduceMotionStore,
          onboardingService: onboarding,
        } = createAppServices({
          db: createExpoAdapter(db),
          notifications: Notifications,
          platform: Platform,
          newId: () => uuid.v4(),
          timeZone: DEVICE_ZONE,
        });
        firstSaveRef.current = firstSavePermission;
        reduceMotionRef.current = reduceMotionStore;
        reduceMotionStore.getOverride().then(
          (value) => active && setMotionOverride(value),
          (error) => console.warn("Reading the Reduce Motion override failed", error)
        );
        try {
          const row = await onboarding.readSettings();
          if (active) {
            setOnboardingSettings({ loaded: true, row, error: false });
          }
        } catch (error) {
          console.warn("Reading the onboarding settings failed", error);
          if (active) {
            setOnboardingSettings({ loaded: false, row: null, error: true });
          }
        }
        if (active) {
          setMedicationService(service);
          setCheckInService(checkIn);
          setHistoryService(history);
          setOnboardingService(onboarding);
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
          setOnboardingSettings({ loaded: false, row: null, error: true });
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

  // Called by the onboarding screen after the agreement was saved, before it opens Today.
  const markOnboardingAccepted = useCallback(() => {
    acceptedInSessionRef.current = true;
    setAcceptedInSession(true);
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

  // Read the permissions again and resync alarms. Settings calls it when it gets focus;
  // coming back from the system settings is already covered by the foreground refresh.
  const refreshPermissions = useCallback(() => runtimeRef.current?.refresh(), []);

  // The Reduce Motion switch: a choice equal to the OS setting clears the override.
  const setReduceMotion = useCallback(async (desired) => {
    const os = osReduceMotionRef.current;
    setMotionOverride(overrideForToggle({ os, desired }));
    try {
      await reduceMotionRef.current?.setFromToggle({ os, desired });
    } catch (error) {
      console.warn("Saving the Reduce Motion choice failed", error);
    }
  }, []);

  return {
    dbStatus,
    syncStatus,
    permissionStatus,
    banner: getReminderBanner(permissionStatus),
    refreshPermissions,
    openTodayRequest,
    onBannerAction,
    afterMedicationSaved,
    timeZone: DEVICE_ZONE,
    // null until the database is open; screens wait for it before reading data.
    medicationService,
    // null until the database is open; Today waits for it before reading or taking.
    checkInService,
    // null until the database is open; History waits for it before reading.
    historyService,
    // null until the database is open; onboarding waits for it before saving agreement.
    onboardingService,
    // Effective value for animations: the override if set, else the OS setting.
    reduceMotion: resolveReduceMotion({ os: osReduceMotion, override: motionOverride }),
    osReduceMotion,
    reduceMotionOverridden: motionOverride !== null,
    setReduceMotion,
    // "loading" | "needed" | "done" | "error": decides the first screen and notification taps.
    onboardingGate: onboardingGateStatus({
      settingsLoaded: onboardingSettings.loaded,
      settings: onboardingSettings.row,
      settingsError: onboardingSettings.error,
      acceptedInSession: acceptedInSession || acceptedInSessionRef.current,
    }),
    markOnboardingAccepted,
  };
}
