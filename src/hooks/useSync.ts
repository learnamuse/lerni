import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { isSyncCancelledError, syncNow as runSyncService } from '../services/sync';
import { prepareCacheForUser } from '../sync/cacheIsolation';
import { loadSyncMeta } from '../sync/metaStore';
import { subscribeStorageChanges } from '../utils/storage';
import type { AuthUser, SyncController, SyncPhase } from '../types/sync';

const SAVE_SYNC_DEBOUNCE_MS = 1500;
const PERIODIC_SYNC_MS = 60_000;

interface SyncSession {
  userId: string;
  controller: AbortController;
}

export function useSync(user: AuthUser | null): SyncController & { remoteVersion: number } {
  const [phase, setPhase] = useState<SyncPhase>(
    !isSupabaseConfigured ? 'disabled' : user ? 'idle' : 'signed_out'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remoteVersion, setRemoteVersion] = useState(0);

  const mountedRef = useRef(true);
  const userRef = useRef<AuthUser | null>(user);
  userRef.current = user;
  const sessionRef = useRef<SyncSession | null>(null);
  const syncingRef = useRef(false);
  const rerunRef = useRef(false);
  const debounceRef = useRef<number | null>(null);
  const runSyncRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runSync = useCallback(async () => {
    const currentUser = userRef.current;
    const session = sessionRef.current;
    if (!isSupabaseConfigured || !currentUser || !session || session.userId !== currentUser.id) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPhase('offline');
      return;
    }
    if (syncingRef.current) {
      rerunRef.current = true;
      return;
    }

    const runUserId = currentUser.id;
    const isCurrent = () =>
      mountedRef.current &&
      userRef.current?.id === runUserId &&
      sessionRef.current?.userId === runUserId;

    syncingRef.current = true;
    setPhase('syncing');
    setError(null);
    try {
      const result = await runSyncService(runUserId, session.controller.signal);
      if (!isCurrent()) return;
      setLastSyncedAt(new Date().toISOString());
      if (result.applied) setRemoteVersion((v) => v + 1);
      setPhase(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle');
    } catch (err) {
      if (!isCurrent() || isSyncCancelledError(err)) return;
      setError(err instanceof Error && err.message ? err.message : 'Sync failed');
      setPhase('error');
    } finally {
      syncingRef.current = false;
      if (rerunRef.current && mountedRef.current) {
        rerunRef.current = false;
        window.setTimeout(() => {
          void runSyncRef.current();
        }, 0);
      }
    }
  }, []);
  runSyncRef.current = runSync;

  // User changes: abort old work, claim/clear the local cache if needed, then sync once.
  useEffect(() => {
    sessionRef.current?.controller.abort();
    sessionRef.current = null;
    rerunRef.current = false;
    setError(null);
    if (!isSupabaseConfigured) {
      setPhase('disabled');
      setLastSyncedAt(null);
      return;
    }
    if (!user) {
      setPhase('signed_out');
      setLastSyncedAt(null);
      return;
    }

    const userId = user.id;
    const controller = new AbortController();
    sessionRef.current = { userId, controller };
    let cancelled = false;
    setPhase('idle');

    void (async () => {
      try {
        const preparation = await prepareCacheForUser(userId, controller.signal);
        if (cancelled || controller.signal.aborted) return;
        if (preparation.cacheReplaced) {
          setRemoteVersion((v) => v + 1);
        }
        const meta = await loadSyncMeta(userId);
        if (cancelled || controller.signal.aborted) return;
        setLastSyncedAt(meta.lastSyncedAt);
        void runSyncRef.current();
      } catch (err) {
        if (cancelled || controller.signal.aborted || isSyncCancelledError(err)) return;
        setError(err instanceof Error && err.message ? err.message : 'Sync failed');
        setPhase('error');
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (sessionRef.current?.controller === controller) {
        sessionRef.current = null;
      }
    };
  }, [user?.id]);

  // Local saves trigger a debounced sync. Remote applies are suppressed by the storage layer.
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeStorageChanges(() => {
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        void runSyncRef.current();
      }, SAVE_SYNC_DEBOUNCE_MS);
    });
    return () => {
      unsubscribe();
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [user?.id]);

  // Connectivity, visibility, and a slow background poll for changes from other devices.
  useEffect(() => {
    if (!user) return;
    const handleOnline = () => {
      setError(null);
      void runSyncRef.current();
    };
    const handleOffline = () => {
      setPhase((prev) => (prev === 'syncing' ? prev : 'offline'));
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void runSyncRef.current();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runSyncRef.current();
    }, PERIODIC_SYNC_MS);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, [user?.id]);

  return {
    phase,
    lastSyncedAt,
    error,
    remoteVersion,
    syncNow: runSync,
  };
}
