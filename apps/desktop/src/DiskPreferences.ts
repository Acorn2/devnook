import { usePreference } from './WorkbenchPreferences';

export type DiskPreferences = {
  staleDays: number;
  minCleanableMb: number;
  lowSpaceGb: number;
  criticalSpaceGb: number;
  dockBadge: boolean;
};

export const DISK_PREFS_KEY = 'devnook.diskAlert.v1';

export const DEFAULT_DISK_PREFERENCES: DiskPreferences = {
  staleDays: 7,
  minCleanableMb: 500,
  lowSpaceGb: 50,
  criticalSpaceGb: 20,
  dockBadge: true,
};

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function readDiskPreferences(raw: unknown): DiskPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DISK_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  const staleDays = clampInt(obj.staleDays, DEFAULT_DISK_PREFERENCES.staleDays, 1, 90);
  const minCleanableMb = clampInt(
    obj.minCleanableMb,
    DEFAULT_DISK_PREFERENCES.minCleanableMb,
    100,
    20_480,
  );
  const lowSpaceGb = clampInt(obj.lowSpaceGb, DEFAULT_DISK_PREFERENCES.lowSpaceGb, 10, 300);
  const criticalSpaceGb = Math.min(
    lowSpaceGb,
    clampInt(obj.criticalSpaceGb, DEFAULT_DISK_PREFERENCES.criticalSpaceGb, 5, 100),
  );
  const dockBadge =
    typeof obj.dockBadge === 'boolean' ? obj.dockBadge : DEFAULT_DISK_PREFERENCES.dockBadge;
  return { staleDays, minCleanableMb, lowSpaceGb, criticalSpaceGb, dockBadge };
}

export function readStoredDiskPreferences(): DiskPreferences {
  try {
    return readDiskPreferences(JSON.parse(localStorage.getItem(DISK_PREFS_KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_DISK_PREFERENCES };
  }
}

export function useDiskPreferences() {
  const pref = usePreference(DISK_PREFS_KEY, readDiskPreferences);
  return {
    value: pref.value,
    failed: pref.failed,
    update: (patch: Partial<DiskPreferences>) =>
      pref.change(readDiskPreferences({ ...pref.value, ...patch })),
    reset: () => pref.change({ ...DEFAULT_DISK_PREFERENCES }),
  };
}

export type DiskPreferencesController = ReturnType<typeof useDiskPreferences>;
