import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { isSyncCancelledError, syncNow as runSyncService } from '../services/sync';
import { prepareCacheForUser } from '../sync/cacheIsolation';
import { loadSyncMeta } from '../sync/metaStore';
import { subscribeStorageChanges } from '../utils/storage';
import type { AuthUser, SyncController, SyncPhase } from '../types/sync';

interface SyncSession {
  userId: string;
  controller: AbortController;
}

export function useSync(user: AuthUser | null): SyncController & { remoteVersion: number } {
  const [phase, setPhase] = useState<SyncPhase>(
    !isSupabaseConfigured ? 'disabled' : user ? 'idle' : 'signed_out'
  );
  const [pending, setPending] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remoteVersion, setRemoteVersion] = useState(0);

  const mountedRef = useRef(true);
  const userRef = useRef<AuthUser | null>(user);
  userRef.current = user;
  const sessionRef = useRef<SyncSession | null>(null);
  const syncingRef = useRef(false);
  const changeVersionRef = useRef(0);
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
    if (syncingRef.current) return;

    const runUserId = currentUser.id;
    const versionAtStart = changeVersionRef.current;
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
      if (changeVersionRef.current === versionAtStart) setPending(false);
      setLastSyncedAt(new Date().toISOString());
      if (result.applied) setRemoteVersion((v) => v + 1);
      setPhase(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle');
    } catch (err) {
      if (!isCurrent() || isSyncCancelledError(err)) return;
      setError(err instanceof Error && err.message ? err.message : 'Sync failed');
      setPhase('error');
    } finally {
      syncingRef.current = false;
    }
  }, []);
  runSyncRef.current = runSync;

  // User changes: abort old work, claim/clear the local cache if needed, then sync once.
  useEffect(() => {
    sessionRef.current?.controller.abort();
    sessionRef.current = null;
    changeVersionRef.current = 0;
    setPending(false);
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

  // Local saves only mark changes pending. Sync runs on sign-in and manual clicks
  // so editing stays quiet and does not send requests to Supabase on every save.
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeStorageChanges(() => {
      changeVersionRef.current += 1;
      setPending(true);
    });
    return unsubscribe;
  }, [user?.id]);

  // Reflect connectivity state only; getting back online does not auto-sync.
  useEffect(() => {
    if (!user) return;
    const handleOnline = () => {
      setPhase((prev) => (prev === 'offline' ? 'idle' : prev));
    };
    const handleOffline = () => {
      setPhase((prev) => (prev === 'idle' ? 'offline' : prev));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user?.id]);

  return {
    phase,
    pending,
    lastSyncedAt,
    error,
    remoteVersion,
    syncNow: runSync,
  };
}
