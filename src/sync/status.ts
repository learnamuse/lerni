import type { SyncPhase } from '../types/sync';

export type SyncDisplayStatus =
  | 'disabled'
  | 'signed_out'
  | 'idle'
  | 'syncing'
  | 'offline'
  | 'error'
  | 'pending';

/** Precedence: active transport states win, then local pending edits, then idle. */
export function getSyncDisplayStatus(phase: SyncPhase, pending: boolean): SyncDisplayStatus {
  if (
    phase === 'syncing' ||
    phase === 'offline' ||
    phase === 'error' ||
    phase === 'signed_out' ||
    phase === 'disabled'
  ) {
    return phase;
  }
  return pending ? 'pending' : 'idle';
}
