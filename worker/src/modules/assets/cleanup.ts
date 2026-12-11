import { DEFAULT_LIMITS } from '../../config/environment';
import type { Database } from '../../database/connection';
import type { ObjectStorage } from '../../storage/object-storage';
import { AssetsRepository } from './repository';

export interface CleanupOptions {
  /** `CLEANUP_BATCH`: uploads, and deleted images, handled per run (each). */
  batch: number;
  /** `CLEANUP_GRACE_MINUTES`. After a presigned URL expired, nothing can write its staging key any more. */
  graceMinutes: number;
}

/** Deletes staged files whose URL has expired, and the files of deleted images. Failures are retried next time. */
export async function cleanUp(
  db: Database,
  storage: ObjectStorage,
  now: Date,
  { batch, graceMinutes }: CleanupOptions = { batch: DEFAULT_LIMITS.cleanupBatch, graceMinutes: DEFAULT_LIMITS.cleanupGraceMinutes },
): Promise<{ uploads: number; assets: number; failed: number }> {
  const repo = new AssetsRepository(db);
  const result = { uploads: 0, assets: 0, failed: 0 };
  const attempt = async (key: string, done: () => Promise<void>, kind: 'uploads' | 'assets') => {
    try {
      await storage.delete(key);
      await done();
      result[kind]++;
    } catch {
      result.failed++;
    }
  };
  for (const u of await repo.uncleaned(new Date(now.getTime() - graceMinutes * 60_000).toISOString(), batch)) {
    await repo.fail(u.id, 'expired');
    await attempt(u.pending_key, () => repo.markCleaned(u.id), 'uploads');
  }
  for (const a of await repo.unpurged(batch)) await attempt(a.object_key, () => repo.markPurged(a.id), 'assets');
  return result;
}
