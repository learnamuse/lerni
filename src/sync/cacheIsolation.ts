import { resetLocalSyncedData } from './localCache';
import { clearSyncMeta, getCacheOwner, setCacheOwner } from './metaStore';

export interface CachePreparation {
  /** Local data belonged to another user and was replaced with defaults. */
  cacheReplaced: boolean;
  cancelled: boolean;
}

let prepareQueue: Promise<unknown> = Promise.resolve();

async function doPrepare(userId: string, signal?: AbortSignal): Promise<CachePreparation> {
  if (signal?.aborted) return { cacheReplaced: false, cancelled: true };
  if (getCacheOwner() === userId) return { cacheReplaced: false, cancelled: false };

  await clearSyncMeta(userId);
  if (signal?.aborted) return { cacheReplaced: false, cancelled: true };

  const owner = getCacheOwner();
  if (owner === userId) return { cacheReplaced: false, cancelled: false };

  let cacheReplaced = false;
  if (owner !== null) {
    // Never upload one account's cached rows into another account.
    resetLocalSyncedData();
    cacheReplaced = true;
  }
  setCacheOwner(userId);
  return { cacheReplaced, cancelled: false };
}

export function prepareCacheForUser(
  userId: string,
  signal?: AbortSignal
): Promise<CachePreparation> {
  if (getCacheOwner() === userId && !signal?.aborted) {
    return Promise.resolve({ cacheReplaced: false, cancelled: false });
  }
  const task = prepareQueue.then(() => doPrepare(userId, signal));
  prepareQueue = task.catch(() => {});
  return task;
}
