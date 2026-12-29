import { deepEqual, diffSnapshots } from '../src/sync/diff';
import { mergeTableAfterPushAndPull } from '../src/sync/merge';
import { prepareCacheForUser } from '../src/sync/cacheIsolation';
import { applyLocalSnapshot, readLocalSnapshot } from '../src/sync/localCache';
import { getCacheOwner } from '../src/sync/metaStore';
import { STORAGE_KEYS, storage } from '../src/utils/storage';
import { hasSeenWelcome, markWelcomeSeen } from '../src/utils/welcome';
import { getSyncDisplayStatus } from '../src/sync/status';
import type { SyncRow, SyncSnapshot } from '../src/types/sync';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// --- display status precedence ---
check(getSyncDisplayStatus('idle', false) === 'idle', 'idle with no local changes');
check(getSyncDisplayStatus('idle', true) === 'pending', 'local changes show pending');
check(getSyncDisplayStatus('syncing', true) === 'syncing', 'syncing wins over pending');
check(getSyncDisplayStatus('offline', true) === 'offline', 'offline wins over pending');
check(getSyncDisplayStatus('error', true) === 'error', 'error wins over pending');
check(getSyncDisplayStatus('signed_out', true) === 'signed_out', 'signed out stays local only');
check(getSyncDisplayStatus('disabled', true) === 'disabled', 'disabled stays not configured');

// --- diff ---
check(deepEqual({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 }), 'key order ignored');
check(!deepEqual({ a: 1 }, { a: 1, b: 2 }), 'extra key differs');
const firstDiff = diffSnapshots({ a: { x: 1 }, b: { y: 2 }, c: { z: 3 } }, { a: { x: 1 }, b: { y: 9 }, d: { n: 1 } });
check(firstDiff.deleted.join() === 'c', 'delete diff');
check(firstDiff.changed.map(([id]) => id).sort().join() === 'b,d', 'change diff');

// --- merge ---
const ts = '2026-01-01T00:00:00.000Z';
function row(id: string, data: unknown, deleted_at: string | null = null): SyncRow {
  return { user_id: 'u', id, data, updated_at: ts, deleted_at };
}

{
  const result = mergeTableAfterPushAndPull({
    table: 'habits',
    previousServer: { a: { v: 0 } },
    localAtPush: { a: { v: 0 } },
    localNow: { a: { v: 0 } },
    remoteRows: [row('a', { v: 2 })],
  });
  check(deepEqual(result.local, { a: { v: 2 } }), 'remote update applies');
  check(deepEqual(result.server, { a: { v: 2 } }), 'server snapshot updates');
  check(result.applied, 'reports applied');
}

{
  const localAtPush: SyncSnapshot = { a: { v: 1 } };
  const localNow: SyncSnapshot = { a: { v: 2 } };
  const result = mergeTableAfterPushAndPull({
    table: 'habits',
    previousServer: { a: { v: 0 } },
    localAtPush,
    localNow,
    remoteRows: [row('a', { v: 1 })],
  });
  check(deepEqual(result.local, localNow), 'local edit made during sync survives');
  check(deepEqual(result.server, { a: { v: 1 } }), 'server keeps pushed value');
  check(!result.applied, 'no local rewrite needed');
  const next = diffSnapshots(result.server, result.local);
  check(next.changed.length === 1 && next.changed[0][0] === 'a', 'next sync pushes local edit');
}

{
  const result = mergeTableAfterPushAndPull({
    table: 'habits',
    previousServer: { a: { v: 1 } },
    localAtPush: { a: { v: 1 } },
    localNow: { a: { v: 1 } },
    remoteRows: [row('a', null, ts)],
  });
  check(deepEqual(result.local, {}), 'remote tombstone removes local row');
  check(deepEqual(result.server, {}), 'tombstone removed from server snapshot');
  check(result.applied, 'tombstone reports applied');
}

{
  const localNow: SyncSnapshot = { a: { v: 2 } };
  const result = mergeTableAfterPushAndPull({
    table: 'habits',
    previousServer: { a: { v: 1 } },
    localAtPush: { a: { v: 1 } },
    localNow,
    remoteRows: [row('a', null, ts)],
  });
  check(deepEqual(result.local, localNow), 'local edit beats remote tombstone until next push');
  check(deepEqual(result.server, {}), 'server knows tombstone');
  check(diffSnapshots(result.server, result.local).changed.length === 1, 'local edit resurrects next sync');
}

{
  const result = mergeTableAfterPushAndPull({
    table: 'habits',
    previousServer: { a: { v: 1 } },
    localAtPush: { a: { v: 1 } },
    localNow: {},
    remoteRows: [row('a', { v: 1 })],
  });
  check(deepEqual(result.local, {}), 'local delete during sync is not undone by pull');
  const next = diffSnapshots(result.server, result.local);
  check(next.deleted.join() === 'a', 'next sync pushes tombstone');
}

{
  const result = mergeTableAfterPushAndPull({
    table: 'brain_dump_items',
    previousServer: {},
    localAtPush: {},
    localNow: { fresh: { text: 'new' } },
    remoteRows: [row('other', { text: 'remote' })],
  });
  check(deepEqual(result.local, { fresh: { text: 'new' }, other: { text: 'remote' } }), 'new local row preserved alongside remote');
  check(deepEqual(result.server, { other: { text: 'remote' } }), 'new local row not marked synced yet');
}

{
  const localNow: SyncSnapshot = { default: { theme: 'light', shared: 1 } };
  const result = mergeTableAfterPushAndPull({
    table: 'user_settings',
    previousServer: { default: { theme: 'dark', shared: 1 } },
    localAtPush: { default: { theme: 'dark', shared: 1 } },
    localNow,
    remoteRows: [row('default', { theme: 'dark', shared: 1 })],
  });
  check(deepEqual(result.local, localNow), 'local settings edit during sync survives');
  check(result.server.default && deepEqual(result.server.default, { theme: 'dark', shared: 1 }), 'settings server snapshot stays authoritative');
}

// --- cache ownership ---
const memory = new Map<string, string>();
const fakeStorage: Storage = {
  get length() {
    return memory.size;
  },
  clear: () => memory.clear(),
  getItem: (key) => memory.get(key) ?? null,
  key: (index) => Array.from(memory.keys())[index] ?? null,
  removeItem: (key) => {
    memory.delete(key);
  },
  setItem: (key, value) => {
    memory.set(key, String(value));
  },
};
Object.defineProperty(globalThis, 'localStorage', { value: fakeStorage, configurable: true });

check(!hasSeenWelcome(), 'welcome starts unseen');
markWelcomeSeen();
check(hasSeenWelcome(), 'welcome seen flag persists locally');
check(memory.get(STORAGE_KEYS.WELCOME_SEEN) === '1', 'welcome uses its own device-local key');

storage.savePreferences({
  ...storage.getPreferences(),
  userName: 'Alice',
  openRouterApiKey: 'device-only-key',
  theme: 'light',
});
storage.saveHabits([
  {
    id: 'habit-a',
    title: 'A habit',
    timeBucket: 'morning',
    energyCost: 'low',
    createdAt: '2026-01-01',
    completedDates: [],
    totalCompletions: 0,
  },
]);

const legacyHabitWithStreak = { ...storage.getHabits()[0], totalCompletions: 7, streakCount: 3 };
localStorage.setItem(STORAGE_KEYS.HABITS, JSON.stringify([legacyHabitWithStreak]));
const syncHabitSnapshot = readLocalSnapshot('habits')['habit-a'] as Record<string, unknown>;
check(!('streakCount' in syncHabitSnapshot), 'sync snapshot strips legacy streak fields');
check(syncHabitSnapshot.totalCompletions === 7, 'sync snapshot keeps total wins');
storage.saveHabits([legacyHabitWithStreak]);
const cleanedHabit = storage.getHabits()[0];
check(!('streakCount' in cleanedHabit), 'legacy streak field is stripped from stored habits');
check(cleanedHabit.totalCompletions === 7, 'total wins survive streak removal');

localStorage.setItem(
  STORAGE_KEYS.BUJO,
  JSON.stringify([
    { id: 'bujo-bad-steps', type: 'task', status: 'open', content: 'Keep me', date: '2026-01-01', createdAt: 1, microSteps: 'corrupted' },
  ])
);
const loadedBujo = storage.getBujoEntries();
check(loadedBujo.length === 1 && loadedBujo[0].id === 'bujo-bad-steps', 'malformed microSteps does not drop journal entries');
check(Array.isArray(loadedBujo[0].microSteps) && loadedBujo[0].microSteps.length === 0, 'malformed microSteps normalizes to empty array');

storage.saveActiveFocusTimer({
  mode: 'pomodoro_25',
  customMinutes: 20,
  durationSeconds: 1500,
  secondsRemaining: 1200,
  secondsElapsed: 300,
  isRunning: true,
  runAnchor: Date.now() + 1200 * 1000,
  taskName: 'Deep work',
});
const restoredFocusTimer = storage.getActiveFocusTimer();
check(restoredFocusTimer?.mode === 'pomodoro_25', 'active focus timer restores its mode');
check(restoredFocusTimer?.secondsRemaining === 1200, 'active focus timer restores remaining seconds');
storage.saveActiveFocusTimer(null);
check(storage.getActiveFocusTimer() === null, 'clearing active focus timer persists');

const claimA = await prepareCacheForUser('user-a');
check(!claimA.cacheReplaced && getCacheOwner() === 'user-a', 'anonymous cache claimed by first user');
check(storage.getHabits().length === 1, 'first claim keeps local rows');
storage.saveActiveFocusTimer({
  mode: 'sprint_5',
  customMinutes: 20,
  durationSeconds: 300,
  secondsRemaining: 180,
  secondsElapsed: 120,
  isRunning: false,
  taskName: 'Warm up',
});

const switchB = await prepareCacheForUser('user-b');
check(switchB.cacheReplaced && getCacheOwner() === 'user-b', 'second user replaces cache');
check(storage.getHabits().length === 0, 'previous user rows cleared');
check(storage.getActiveFocusTimer() === null, 'active focus timer cleared with the cache');
check(memory.get(STORAGE_KEYS.PLANS) === '{}', 'day plans cleared');
const prefsB = storage.getPreferences();
check(prefsB.userName !== 'Alice', 'synced prefs reset');
check(prefsB.openRouterApiKey === 'device-only-key', 'device-local AI key preserved');
check(
  Object.keys(readLocalSnapshot('user_settings')).length === 0,
  'reset leaves no syncable settings row to overwrite the next account'
);
check(
  !localStorage.getItem(STORAGE_KEYS.PREFS)?.includes('userName'),
  'reset does not persist default synced preferences'
);

applyLocalSnapshot('user_settings', {
  default: { userName: 'Remote Name', theme: 'dark', openRouterApiKey: 'server-leak' },
});
const appliedPrefs = storage.getPreferences();
check(appliedPrefs.userName === 'Remote Name', 'remote settings apply');
check(appliedPrefs.openRouterApiKey === 'device-only-key', 'remote never overwrites local AI key');

const sameB = await prepareCacheForUser('user-b');
check(!sameB.cacheReplaced && getCacheOwner() === 'user-b', 'same user keeps cache');

const backA = await prepareCacheForUser('user-a');
check(backA.cacheReplaced && getCacheOwner() === 'user-a', 'switching back resets again');

storage.savePlannerConfig({
  dayStartTime: '08:00',
  dayEndTime: '20:00',
  includeBacklog: false,
  includeStarterSteps: true,
  schedulingConstraint: 'all_priority',
  oneTimeInstructions: 'Temp note',
});
check(Boolean(localStorage.getItem(STORAGE_KEYS.PLANNER_CONFIG)), 'planner config saved');
storage.cleanAllPredefinedData();
check(localStorage.getItem(STORAGE_KEYS.PLANNER_CONFIG) === null, 'cleanAllPredefinedData clears planner config');

storage.savePlannerConfig({
  dayStartTime: '08:00',
  dayEndTime: '20:00',
  includeBacklog: false,
  includeStarterSteps: true,
  schedulingConstraint: 'all_priority',
  oneTimeInstructions: 'Temp note 2',
});
storage.resetToDemoData();
check(localStorage.getItem(STORAGE_KEYS.PLANNER_CONFIG) === null, 'resetToDemoData clears planner config');

console.log('sync self-checks passed');
