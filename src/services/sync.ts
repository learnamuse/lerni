import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '../lib/supabase';
import { prepareCacheForUser } from '../sync/cacheIsolation';
import { diffSnapshots } from '../sync/diff';
import { applyLocalSnapshot, readLocalSnapshot } from '../sync/localCache';
import { mergeTableAfterPushAndPull } from '../sync/merge';
import { getCacheOwner, loadSyncMeta, saveSyncMeta } from '../sync/metaStore';
import {
  SYNC_TABLES,
  type SyncMeta,
  type SyncRow,
  type SyncSnapshot,
  type SyncTable,
} from '../types/sync';

export interface SyncResult {
  applied: boolean;
  pushed: number;
  pulled: number;
}

export class SyncCancelledError extends Error {
  constructor() {
    super('Sync cancelled');
    this.name = 'SyncCancelledError';
  }
}

export function isSyncCancelledError(err: unknown): boolean {
  return err instanceof SyncCancelledError || (err instanceof Error && err.name === 'SyncCancelledError');
}

const PAGE_SIZE = 1000;
const PUSH_CHUNK_SIZE = 200;
const OVERLAP_MS = 60_000;
const EPOCH_ISO = new Date(0).toISOString();

function buildRowPayload(
  table: SyncTable,
  userId: string,
  id: string,
  data: unknown
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    user_id: userId,
    id,
    data,
    deleted_at: null,
  };
  if (table === 'journal_entries') {
    const entry =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    payload.date = typeof entry.date === 'string' ? entry.date : null;
    payload.type = typeof entry.type === 'string' ? entry.type : null;
    payload.status = typeof entry.status === 'string' ? entry.status : null;
    payload.is_priority = entry.isPriority === true;
    payload.content = typeof entry.content === 'string' ? entry.content : null;
  }
  return payload;
}

async function pushTableChanges(
  supabase: SupabaseClient,
  table: SyncTable,
  userId: string,
  changed: [string, unknown][],
  deleted: string[],
  ensureActive: () => void
): Promise<number> {
  let pushed = 0;
  for (let offset = 0; offset < changed.length; offset += PUSH_CHUNK_SIZE) {
    ensureActive();
    const chunk = changed.slice(offset, offset + PUSH_CHUNK_SIZE);
    const payload = chunk.map(([id, data]) => buildRowPayload(table, userId, id, data));
    const { error } = await supabase
      .from(table)
      .upsert(payload, { onConflict: 'user_id,id' });
    if (error) throw new Error(`${table} push failed: ${error.message}`);
    pushed += chunk.length;
  }
  if (table !== 'user_settings') {
    for (let offset = 0; offset < deleted.length; offset += PUSH_CHUNK_SIZE) {
      ensureActive();
      const chunk = deleted.slice(offset, offset + PUSH_CHUNK_SIZE);
      const { error } = await supabase
        .from(table)
        .update({ deleted_at: new Date().toISOString() })
        .eq('user_id', userId)
        .in('id', chunk);
      if (error) throw new Error(`${table} delete push failed: ${error.message}`);
      pushed += chunk.length;
    }
  }
  return pushed;
}

async function fetchRemoteRows(
  supabase: SupabaseClient,
  table: SyncTable,
  userId: string,
  sinceIso: string,
  ensureActive: () => void
): Promise<SyncRow[]> {
  const rows: SyncRow[] = [];
  let from = 0;
  while (true) {
    ensureActive();
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .gt('updated_at', sinceIso)
      .order('updated_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${table} pull failed: ${error.message}`);
    const page = (data ?? []) as SyncRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += page.length;
  }
  return rows;
}

export async function syncNow(userId: string, signal?: AbortSignal): Promise<SyncResult> {
  const ensureNotAborted = () => {
    if (signal?.aborted) throw new SyncCancelledError();
  };
  const ensureOwner = () => {
    ensureNotAborted();
    if (getCacheOwner() !== userId) throw new SyncCancelledError();
  };

  ensureNotAborted();
  const preparation = await prepareCacheForUser(userId, signal);
  if (preparation.cancelled) throw new SyncCancelledError();
  ensureOwner();

  const supabase = await getSupabase();
  ensureOwner();
  const meta = await loadSyncMeta(userId);
  ensureOwner();

  const localSnapshots = {} as Record<SyncTable, SyncSnapshot>;
  for (const table of SYNC_TABLES) {
    localSnapshots[table] = readLocalSnapshot(table);
  }

  // 1. Push local edits and tombstones computed against the last synced snapshot.
  // Conflict policy: push-then-pull, last write received by the server wins.
  // Checkpoint each table's pushed snapshot so a failure on a later table does not
  // cause earlier deletes to be re-sent with a fresh deleted_at on the next sync.
  const checkpointedLastSynced: Partial<Record<SyncTable, SyncSnapshot>> = { ...meta.lastSynced };
  let pushed = 0;
  for (const table of SYNC_TABLES) {
    ensureOwner();
    const diff = diffSnapshots(checkpointedLastSynced[table], localSnapshots[table]);
    if (table === 'user_settings') diff.deleted = [];
    const tablePushed = await pushTableChanges(
      supabase,
      table,
      userId,
      diff.changed,
      diff.deleted,
      ensureOwner
    );
    pushed += tablePushed;
    if (tablePushed > 0) {
      const pushedSnapshot: SyncSnapshot = { ...(checkpointedLastSynced[table] ?? {}) };
      for (const [id, data] of diff.changed) pushedSnapshot[id] = data;
      if (table !== 'user_settings') {
        for (const id of diff.deleted) delete pushedSnapshot[id];
      }
      checkpointedLastSynced[table] = pushedSnapshot;
      ensureOwner();
      await saveSyncMeta(userId, {
        ...meta,
        lastSynced: checkpointedLastSynced,
      });
    }
  }

  // 2. Pull everything changed on the server since the cursor (with a small overlap window).
  const sinceIso = meta.cursor
    ? new Date(new Date(meta.cursor).getTime() - OVERLAP_MS).toISOString()
    : EPOCH_ISO;

  const nextLastSynced: Partial<Record<SyncTable, SyncSnapshot>> = {};
  let nextCursor = meta.cursor;
  let pulled = 0;
  let applied = false;

  for (const table of SYNC_TABLES) {
    ensureOwner();
    const rows = await fetchRemoteRows(supabase, table, userId, sinceIso, ensureOwner);
    pulled += rows.length;
    for (const row of rows) {
      const rowMs = Date.parse(row.updated_at);
      const cursorMs = nextCursor ? Date.parse(nextCursor) : -Infinity;
      if (!nextCursor || (Number.isFinite(rowMs) && (!Number.isFinite(cursorMs) || rowMs > cursorMs))) {
        nextCursor = row.updated_at;
      }
    }

    ensureOwner();
    // Re-read local state after the network wait so saves made mid-sync survive.
    const freshLocal = readLocalSnapshot(table);
    const merged = mergeTableAfterPushAndPull({
      table,
      previousServer: meta.lastSynced[table] ?? {},
      localAtPush: localSnapshots[table],
      localNow: freshLocal,
      remoteRows: rows,
    });
    if (merged.applied) {
      ensureOwner();
      applyLocalSnapshot(table, merged.local);
      applied = true;
    }
    nextLastSynced[table] = merged.server;
  }

  ensureOwner();
  const nextMeta: SyncMeta = {
    lastSynced: nextLastSynced,
    cursor: nextCursor,
    lastSyncedAt: new Date().toISOString(),
  };
  await saveSyncMeta(userId, nextMeta);

  return { applied: applied || preparation.cacheReplaced, pushed, pulled };
}
