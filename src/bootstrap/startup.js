import { runStartupSync } from "../services/startupSync";
import {
  ACTION_OPEN_SETTINGS,
  ACTION_REQUEST_EXACT_ALARM,
  ACTION_REQUEST_NOTIFICATIONS,
} from "../notifications/permissionBanner";

/**
 * The app's start and foreground work, with no React and no expo import.
 *  - start(): read permission status, then reconcile past days and resync alarms.
 *  - refresh(): read permission status again and resync alarms (foreground).
 *  - handleBannerAction(action): ask for a permission or open settings, then refresh().
 * All jobs run one after another, so they never overlap. A refresh asked for
 * while another job runs waits its turn, and several waiting refreshes become one
 * (nothing changed between them that the next run would miss). No method throws:
 * failures go to `onError(step, error)`, step is 'permissions', 'reconcile',
 * 'resync' or 'action'.
 * @param {{ reconciler: { reconcile: Function },
 *   scheduler: { resyncAll: Function },
 *   permissions: { getReminderPermissionStatus: Function,
 *     requestNotificationPermission: Function, requestExactAlarmPermission: Function },
 *   openSettings: () => Promise<unknown>,
 *   onPermissionStatus?: (status: object) => void,
 *   onSyncResult?: (result: object) => void,
 *   onError?: (step: string, error: unknown) => void }} deps
 */
export function createAppRuntime({
  reconciler,
  scheduler,
  permissions,
  openSettings,
  onPermissionStatus = () => {},
  onSyncResult = () => {},
  onError = (step, error) => console.warn(`App ${step} failed`, error),
}) {
  let tail = Promise.resolve();
  let queuedRefresh = null;

  // Jobs never reject (each catches its own errors), so the chain never breaks.
  function enqueue(job) {
    const run = tail.then(job);
    tail = run.catch(() => {});
    return run;
  }

  async function readPermissions() {
    try {
      onPermissionStatus(await permissions.getReminderPermissionStatus());
    } catch (error) {
      onError("permissions", error);
    }
  }

  async function refreshJob() {
    await readPermissions();
    try {
      onSyncResult(await scheduler.resyncAll());
    } catch (error) {
      onError("resync", error);
    }
  }

  function refresh() {
    if (!queuedRefresh) {
      queuedRefresh = enqueue(async () => {
        queuedRefresh = null;
        await refreshJob();
      });
    }
    return queuedRefresh;
  }

  return {
    start() {
      return enqueue(async () => {
        await readPermissions();
        const result = await runStartupSync({ reconciler, scheduler, onError });
        if (result) {
          onSyncResult(result);
        }
      });
    },
    refresh,
    async handleBannerAction(action) {
      try {
        let status = null;
        if (action === ACTION_REQUEST_NOTIFICATIONS) {
          status = await permissions.requestNotificationPermission();
        } else if (action === ACTION_REQUEST_EXACT_ALARM) {
          status = await permissions.requestExactAlarmPermission();
        } else if (action === ACTION_OPEN_SETTINGS) {
          await openSettings();
        } else {
          return;
        }
        if (status) {
          onPermissionStatus(status);
        }
      } catch (error) {
        onError("action", error);
      }
      await refresh();
    },
  };
}