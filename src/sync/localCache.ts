import type {
  BrainDumpItem,
  FocusSession,
  Habit,
  SpaceItem,
  TimeLog,
  TimeTask,
  UserPreferences,
} from '../types';
import type { BujoEntry } from '../types';
import type { SyncSnapshot, SyncTable } from '../types/sync';
import { STORAGE_KEYS, runWithoutStorageNotifications, storage } from '../utils/storage';

/** Device-local settings. Never written to Supabase. */
const LOCAL_ONLY_PREFS_KEYS = [
  'aiProvider',
  'openRouterApiKey',
  'openRouterModel',
  'customOpenAiBaseUrl',
  'customOpenAiApiKey',
  'customOpenAiModel',
  'customOpenAiApiVersion',
] as const;

const ARRAY_TABLE_KEYS: Record<string, string> = {
  habits: STORAGE_KEYS.HABITS,
  journal_entries: STORAGE_KEYS.BUJO,
  focus_sessions: STORAGE_KEYS.FOCUS,
  space_items: STORAGE_KEYS.SPACE_ITEMS,
  time_tasks: STORAGE_KEYS.TIME_TASKS,
  time_logs: STORAGE_KEYS.TIME_LOGS,
  brain_dump_items: STORAGE_KEYS.BRAIN_DUMP,
};

function parseJson(raw: string | null): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function arrayToSnapshot(value: unknown): SyncSnapshot {
  const snapshot: SyncSnapshot = {};
  if (!Array.isArray(value)) return snapshot;
  for (const item of value) {
    if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
      snapshot[(item as { id: string }).id] = item;
    }
  }
  return snapshot;
}

function stripLegacyHabitStreak(item: unknown): unknown {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
  if (!('streakCount' in item)) return item;
  const { streakCount: _legacyStreak, ...rest } = item as Record<string, unknown>;
  return rest;
}

export function pickSyncablePreferences(raw: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...raw };
  for (const key of LOCAL_ONLY_PREFS_KEYS) delete copy[key];
  return copy;
}

function pickLocalOnlyPreferences(prefs: UserPreferences): Record<string, unknown> {
  const source = prefs as unknown as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of LOCAL_ONLY_PREFS_KEYS) {
    if (key in source) result[key] = source[key];
  }
  return result;
}

/**
 * Reads only what is actually stored in localStorage. Defaults are never treated as user data,
 * so a fresh install with no stored rows does not upload demo content.
 */
export function readLocalSnapshot(table: SyncTable): SyncSnapshot {
  try {
    if (table === 'day_plans') {
      const parsed = parseJson(localStorage.getItem(STORAGE_KEYS.PLANS));
      const snapshot: SyncSnapshot = {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [date, plan] of Object.entries(parsed as Record<string, unknown>)) {
          if (plan && typeof plan === 'object') snapshot[date] = plan;
        }
      }
      return snapshot;
    }

    if (table === 'user_settings') {
      const parsed = parseJson(localStorage.getItem(STORAGE_KEYS.PREFS));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const syncable = pickSyncablePreferences(parsed as Record<string, unknown>);
      // A raw row holding only device-local AI settings is not a synced settings change.
      return Object.keys(syncable).length > 0 ? { default: syncable } : {};
    }

    const key = ARRAY_TABLE_KEYS[table];
    if (!key) return {};
    const snapshot = arrayToSnapshot(parseJson(localStorage.getItem(key)));
    if (table === 'habits') {
      for (const [id, item] of Object.entries(snapshot)) {
        snapshot[id] = stripLegacyHabitStreak(item);
      }
    }
    return snapshot;
  } catch {
    return {};
  }
}

export function resetLocalSyncedData(): void {
  runWithoutStorageNotifications(() => {
    storage.saveHabits([]);
    storage.saveBujoEntries([]);
    storage.saveFocusSessions([]);
    storage.saveSpaceItems([]);
    storage.saveTimeTasks([]);
    storage.saveTimeLogs([]);
    storage.saveBrainDumpItems([]);
    storage.saveActiveTimeTracker(null);
    storage.saveActiveFocusTimer(null);
    const localOnly = pickLocalOnlyPreferences(storage.getPreferences());
    try {
      localStorage.setItem(STORAGE_KEYS.PLANS, '{}');
      localStorage.setItem(STORAGE_KEYS.PROJECTS_MERGED, '1');
      for (const key of [
        STORAGE_KEYS.PREFS,
        STORAGE_KEYS.PROJECTS,
        STORAGE_KEYS.PROJECT_TASKS,
        'kinetic_habits_v1',
        'kinetic_bujo_v1',
        'kinetic_focus_v1',
        'kinetic_prefs_v1',
      ]) {
        localStorage.removeItem(key);
      }
      // Keep only device-local AI settings; materializing defaults here would overwrite
      // the next account's remote settings before its first pull.
      if (Object.keys(localOnly).length > 0) {
        localStorage.setItem(STORAGE_KEYS.PREFS, JSON.stringify(localOnly));
      } else {
        localStorage.removeItem(STORAGE_KEYS.PREFS);
      }
    } catch {
      // If storage is unavailable the in-memory reload still lands on defaults.
    }
  });
}

function readStoredArrayIds(table: SyncTable): string[] {
  const key = ARRAY_TABLE_KEYS[table];
  if (!key) return [];
  const value = parseJson(localStorage.getItem(key));
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is { id: string } =>
        Boolean(item) && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
    )
    .map((item) => item.id);
}

export function applyLocalSnapshot(table: SyncTable, snapshot: SyncSnapshot): void {
  runWithoutStorageNotifications(() => {
    if (table === 'user_settings') {
      const remote = snapshot.default;
      if (!remote || typeof remote !== 'object' || Array.isArray(remote)) return;
      const current = storage.getPreferences();
      // Keep this device's AI configuration out of the synced data, and never copy
      // local-only keys back even if an old server row contains them.
      const remoteSynced = pickSyncablePreferences(remote as Record<string, unknown>);
      storage.savePreferences({
        ...(remoteSynced as Partial<UserPreferences>),
        ...pickLocalOnlyPreferences(current),
      } as UserPreferences);
      return;
    }

    if (table === 'day_plans') {
      const plans: Record<string, unknown> = {};
      for (const [date, plan] of Object.entries(snapshot)) {
        if (plan && typeof plan === 'object') plans[date] = plan;
      }
      localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify(plans));
      return;
    }

    const ordered: unknown[] = [];
    const seen = new Set<string>();
    for (const id of readStoredArrayIds(table)) {
      if (id in snapshot && !seen.has(id)) {
        ordered.push(snapshot[id]);
        seen.add(id);
      }
    }
    for (const [id, item] of Object.entries(snapshot)) {
      if (!seen.has(id)) {
        ordered.push(item);
        seen.add(id);
      }
    }

    switch (table) {
      case 'habits':
        storage.saveHabits(ordered as Habit[]);
        break;
      case 'journal_entries':
        storage.saveBujoEntries(ordered as BujoEntry[]);
        break;
      case 'focus_sessions':
        storage.saveFocusSessions(ordered as FocusSession[]);
        break;
      case 'space_items':
        storage.saveSpaceItems(ordered as SpaceItem[]);
        break;
      case 'time_tasks':
        storage.saveTimeTasks(ordered as TimeTask[]);
        break;
      case 'time_logs':
        storage.saveTimeLogs(ordered as TimeLog[]);
        break;
      case 'brain_dump_items':
        storage.saveBrainDumpItems(ordered as BrainDumpItem[]);
        break;
      default:
        break;
    }
  });
}
