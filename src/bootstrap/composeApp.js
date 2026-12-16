import { createDoseLogRepository } from "../repositories/doseLogRepository";
import { createMedicationRepository } from "../repositories/medicationRepository";
import { createScheduleRepository } from "../repositories/scheduleRepository";
import { createSettingsRepository } from "../repositories/settingsRepository";
import { createDoseReconciler } from "../services/doseReconciler";
import { createMedicationService } from "../services/medicationService";
import { createCheckInService } from "../services/checkInService";
import { createHistoryService } from "../services/historyService";
import { createScheduleService } from "../services/scheduleService";
import { createReduceMotionSettings } from "../accessibility/reduceMotion";
import { createFirstSavePermission } from "../notifications/firstSavePermission";
import { createOnboardingService } from "../services/onboardingService";
import { createPermissions } from "../notifications/permissions";

/**
 * Build the app's services from one DB adapter and the platform pieces, so the
 * wiring can run in Jest with a test adapter and a fake notifications module.
 * @param {{ db: object, notifications: object, platform: { OS: string, Version?: number|string },
 *   newId: () => string, timeZone?: string, clock?: () => string,
 *   onResyncError?: (error: unknown) => void }} deps
 */
export function createAppServices({ db, notifications, platform, newId, timeZone, clock, onResyncError }) {
  const medications = createMedicationRepository(db);
  const schedules = createScheduleRepository(db);
  const doseLogs = createDoseLogRepository(db);
  const settings = createSettingsRepository(db);
  const timing = { timeZone, ...(clock ? { clock } : {}) };

  const reconciler = createDoseReconciler({ db, schedules, doseLogs, settings, newId, ...timing });
  const scheduler = createScheduleService({
    notifications,
    platform,
    schedules,
    doseLogs,
    settings,
    ...timing,
  });
  const permissions = createPermissions({ notifications, platform });
  const medicationService = createMedicationService({
    db,
    medications,
    schedules,
    newId,
    reconciler,
    scheduler,
    ...(clock ? { clock } : {}),
    ...(onResyncError ? { onResyncError } : {}),
  });
  const checkInService = createCheckInService({
    db,
    medications,
    schedules,
    doseLogs,
    newId,
    reconciler,
    scheduler,
    ...timing,
    ...(onResyncError ? { onResyncError } : {}),
  });
  const historyService = createHistoryService({
    db,
    doseLogs,
    reconciler,
    ...timing,
  });
  const firstSavePermission = createFirstSavePermission({
    settings,
    permissions,
    ...(clock ? { clock } : {}),
  });
  const reduceMotion = createReduceMotionSettings({ settings, ...(clock ? { clock } : {}) });
  const onboardingService = createOnboardingService({
    settings,
    ...(clock ? { clock } : {}),
  });
  return {
    reconciler,
    scheduler,
    permissions,
    medicationService,
    checkInService,
    historyService,
    firstSavePermission,
    reduceMotion,
    onboardingService,
  };
}