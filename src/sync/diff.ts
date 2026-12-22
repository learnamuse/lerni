import type { SyncSnapshot } from '../types/sync';

export interface SnapshotDiff {
  changed: [string, unknown][];
  deleted: string[];
}

/** Structural equality that ignores object key order (jsonb does not preserve it). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const aKeys = Object.keys(aObj).filter((key) => aObj[key] !== undefined);
    const bKeys = Object.keys(bObj).filter((key) => bObj[key] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => key in bObj && deepEqual(aObj[key], bObj[key]));
  }
  return false;
}

export function diffSnapshots(
  lastSynced: SyncSnapshot | undefined,
  local: SyncSnapshot
): SnapshotDiff {
  const previous = lastSynced ?? {};
  const changed: [string, unknown][] = [];
  for (const [id, value] of Object.entries(local)) {
    if (!(id in previous) || !deepEqual(previous[id], value)) {
      changed.push([id, value]);
    }
  }
  const deleted = Object.keys(previous).filter((id) => !(id in local));
  return { changed, deleted };
}
