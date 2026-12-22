import { deepEqual, diffSnapshots } from './diff';
import type { SyncRow, SyncSnapshot, SyncTable } from '../types/sync';

export interface MergeTableParams {
  table: SyncTable;
  /** Last snapshot known to match the server before this sync. */
  previousServer: SyncSnapshot;
  /** Local snapshot that was read before pushing. */
  localAtPush: SyncSnapshot;
  /** Fresh local snapshot read after network round-trips. */
  localNow: SyncSnapshot;
  remoteRows: SyncRow[];
}

export interface MergeTableResult {
  local: SyncSnapshot;
  server: SyncSnapshot;
  applied: boolean;
}

export function mergeTableAfterPushAndPull({
  table,
  previousServer,
  localAtPush,
  localNow,
  remoteRows,
}: MergeTableParams): MergeTableResult {
  const isSingleton = table === 'user_settings';

  // What we know the server holds after our push, then after applying pulled rows.
  const server: SyncSnapshot = { ...previousServer };
  const pushDiff = diffSnapshots(previousServer, localAtPush);
  for (const [id, data] of pushDiff.changed) server[id] = data;
  if (!isSingleton) {
    for (const id of pushDiff.deleted) delete server[id];
  }

  const remoteIds = new Set<string>();
  for (const row of remoteRows) {
    const id = isSingleton ? 'default' : row.id;
    remoteIds.add(id);
    if (row.deleted_at) {
      if (!isSingleton) delete server[id];
    } else {
      server[id] = row.data;
    }
  }

  // Local rows edited while the network calls were running win over pulled rows;
  // the next diff sees them against `server` and pushes them.
  const local: SyncSnapshot = { ...localNow };
  for (const id of remoteIds) {
    if (!deepEqual(localAtPush[id], localNow[id])) continue;
    if (Object.prototype.hasOwnProperty.call(server, id)) {
      if (!deepEqual(local[id], server[id])) local[id] = server[id];
    } else if (!isSingleton && id in local) {
      delete local[id];
    }
  }

  return {
    local,
    server,
    applied: !deepEqual(local, localNow),
  };
}
