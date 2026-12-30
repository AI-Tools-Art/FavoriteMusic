import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ArtworkBlobRecord,
  AudioBlobRecord,
  FavoriteFolder,
  StorageStats,
  Track,
} from '../types/music';
import {
  isLikelyValidAudioBytes,
  normalizeAudioMimeType,
  repairFragmentedMp4Blob,
} from './fmp4Repair';

interface FavoriteMusicDB extends DBSchema {
  tracks: {
    key: string;
    value: Track;
    indexes: {
      'by-favorite': number;
      'by-cached': number;
    };
  };
  audioBlobs: {
    key: string;
    value: AudioBlobRecord;
  };
  artworkBlobs: {
    key: string;
    value: ArtworkBlobRecord;
  };
  favoriteFolders: {
    key: string;
    value: FavoriteFolder;
  };
}

const DB_NAME = 'favorite-music-db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<FavoriteMusicDB>> | null = null;

/**
 * Drops any cached IDBDatabase handle. Essential on iOS Safari/PWA where
 * overnight or long background suspension kills the backing IndexedDB daemon,
 * leaving old connections throwing InvalidStateError / UnknownError.
 */
export function resetDBConnection(): void {
  const current = dbPromise;
  dbPromise = null;
  if (current) {
    void current
      .then((db) => {
        try {
          db.close();
        } catch {
          // ignore
        }
      })
      .catch(() => {});
  }
}

function isStaleDBError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string };
  const name = e.name || '';
  const msg = (e.message || '').toLowerCase();
  return (
    name === 'InvalidStateError' ||
    name === 'UnknownError' ||
    name === 'TransactionInactiveError' ||
    msg.includes('closing') ||
    msg.includes('connection') ||
    msg.includes('terminated') ||
    msg.includes('lost')
  );
}

function getDB(): Promise<IDBPDatabase<FavoriteMusicDB>> {
  if (!dbPromise) {
    const opened = openDB<FavoriteMusicDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('tracks')) {
          const trackStore = db.createObjectStore('tracks', { keyPath: 'id' });
          trackStore.createIndex('by-favorite', 'favoriteAddedAt');
          trackStore.createIndex('by-cached', 'cachedAt');
        }
        if (!db.objectStoreNames.contains('audioBlobs')) {
          db.createObjectStore('audioBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('artworkBlobs')) {
          db.createObjectStore('artworkBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('favoriteFolders')) {
          db.createObjectStore('favoriteFolders', { keyPath: 'id' });
        }
      },
      terminated() {
        if (dbPromise === opened) {
          dbPromise = null;
        }
      },
      blocking() {
        if (dbPromise === opened) {
          resetDBConnection();
        }
      },
    });
    opened.catch(() => {
      if (dbPromise === opened) {
        dbPromise = null;
      }
    });
    dbPromise = opened;
  }
  return dbPromise;
}

async function withDB<T>(op: (db: IDBPDatabase<FavoriteMusicDB>) => Promise<T>): Promise<T> {
  try {
    const db = await getDB();
    return await op(db);
  } catch (err) {
    if (isStaleDBError(err)) {
      resetDBConnection();
      const freshDb = await getDB();
      return await op(freshDb);
    }
    throw err;
  }
}

export async function getAllTracks(): Promise<Track[]> {
  return withDB(async (db) => {
    const tracks = await db.getAll('tracks');
    // Reconcile cached flags against actual audioBlobs store so UI never lies
    const blobKeys = new Set(await db.getAllKeys('audioBlobs'));
    return tracks.map((t) => ({
      ...t,
      isCached: blobKeys.has(t.id),
    }));
  });
}

export async function getTrack(id: string): Promise<Track | undefined> {
  return withDB((db) => db.get('tracks', id));
}

export async function upsertTrack(track: Track): Promise<Track> {
  await withDB((db) => db.put('tracks', track));
  return track;
}

export async function deleteTrackRecord(id: string): Promise<void> {
  await withDB(async (db) => {
    const tx = db.transaction(['tracks', 'audioBlobs', 'artworkBlobs'], 'readwrite');
    await Promise.all([
      tx.objectStore('tracks').delete(id),
      tx.objectStore('audioBlobs').delete(id),
      tx.objectStore('artworkBlobs').delete(id),
      tx.done,
    ]);
  });
}

export async function saveAudioBlob(
  id: string,
  blob: Blob,
  mimeType: string,
): Promise<AudioBlobRecord> {
  const repaired = await repairFragmentedMp4Blob(blob).catch(() => null);
  const rawBlob = repaired ?? blob;
  const resolvedMime = normalizeAudioMimeType(mimeType || rawBlob.type, id);
  // Materialize into a clean standalone Blob to avoid iOS WebKit sliced-blob bugs
  const buf = await rawBlob.arrayBuffer();
  const finalBlob = new Blob([buf], { type: resolvedMime });

  const record: AudioBlobRecord = {
    id,
    blob: finalBlob,
    size: finalBlob.size,
    mimeType: resolvedMime,
    cachedAt: Date.now(),
  };
  await withDB((db) => db.put('audioBlobs', record));
  return record;
}

/**
 * Retrieves a cached audio Blob from IndexedDB, verifies it is readable and
 * intact by materializing it into an in-memory Blob (avoiding iOS WebKit's
 * overnight IDB file-handle revocation bug), repairs fMP4 headers if needed,
 * and ensures an explicit audio MIME type for Safari's HTMLAudioElement.
 */
export async function getAudioBlob(
  id: string,
  mimeHint?: string,
): Promise<AudioBlobRecord | undefined> {
  const record = await withDB((db) => db.get('audioBlobs', id));
  if (!record?.blob) return undefined;

  let bytes: Uint8Array;
  try {
    const buf = await record.blob.arrayBuffer();
    bytes = new Uint8Array(buf);
  } catch {
    // Stale or corrupted WebKit IDB file handle: retry once with fresh DB connection
    resetDBConnection();
    const retryRecord = await withDB((db) => db.get('audioBlobs', id));
    if (!retryRecord?.blob) return undefined;
    try {
      const buf = await retryRecord.blob.arrayBuffer();
      bytes = new Uint8Array(buf);
    } catch {
      return undefined;
    }
  }

  if (!isLikelyValidAudioBytes(bytes)) {
    return undefined;
  }

  const resolvedMime = normalizeAudioMimeType(
    record.mimeType || record.blob.type,
    mimeHint || id,
  );
  const materializedBlob = new Blob([new Uint8Array(bytes)], { type: resolvedMime });

  // On-the-fly lossless repair for any pre-36d0d6b cached fMP4 blobs still in IndexedDB
  const repaired = await repairFragmentedMp4Blob(materializedBlob).catch(() => null);
  const finalBlob = repaired ?? materializedBlob;

  if (repaired) {
    const updatedRecord: AudioBlobRecord = {
      ...record,
      blob: repaired,
      size: repaired.size,
      mimeType: resolvedMime,
    };
    await withDB(async (db) => {
      await db.put('audioBlobs', updatedRecord);
      const track = await db.get('tracks', id);
      if (track) {
        await db.put('tracks', {
          ...track,
          cachedSize: repaired.size,
          mimeType: resolvedMime,
        });
      }
    }).catch(() => {});
    return updatedRecord;
  }

  return {
    ...record,
    blob: finalBlob,
    size: finalBlob.size,
    mimeType: resolvedMime,
  };
}

/**
 * Audits all cached audio blobs in IndexedDB:
 * - Materializes & losslessly repairs any pre-36d0d6b YouTube DASH fMP4 headers
 *   using contiguous memory buffers (never sliced IDB Blobs).
 * - Removes any corrupted/unreadable cached blobs (e.g. broken by iOS WebKit
 *   sliced-blob serialization) so tracks cleanly fall back to streaming/re-caching.
 */
export async function repairAllCachedFragmentedMp4Blobs(): Promise<{
  repairedCount: number;
  purgedCorruptedCount: number;
}> {
  const keys = await withDB((db) => db.getAllKeys('audioBlobs'));
  let repairedCount = 0;
  let purgedCorruptedCount = 0;

  for (const id of keys) {
    const record = await withDB((db) => db.get('audioBlobs', id));
    if (!record?.blob) continue;

    let bytes: Uint8Array | null = null;
    try {
      const buf = await record.blob.arrayBuffer();
      bytes = new Uint8Array(buf);
    } catch {
      bytes = null;
    }

    if (!bytes || !isLikelyValidAudioBytes(bytes)) {
      // Remove unreadable/corrupted cache entry for streamable tracks so playback heals
      await withDB(async (db) => {
        const track = await db.get('tracks', id);
        if (track && track.source !== 'local') {
          await db.delete('audioBlobs', id);
          if (track.isFavorite) {
            await db.put('tracks', {
              ...track,
              isCached: false,
              cachedAt: undefined,
              cachedSize: undefined,
            });
          } else {
            await db.delete('tracks', id);
          }
          purgedCorruptedCount += 1;
        }
      }).catch(() => {});
      continue;
    }

    const resolvedMime = normalizeAudioMimeType(record.mimeType || record.blob.type, id);
    const cleanBlob = new Blob([new Uint8Array(bytes)], { type: resolvedMime });
    const repaired = await repairFragmentedMp4Blob(cleanBlob).catch(() => null);
    const finalBlob = repaired ?? cleanBlob;

    // Re-persist cleanly materialized contiguous Blob (heals any previously sliced-blob records)
    await withDB(async (db) => {
      await db.put('audioBlobs', {
        ...record,
        blob: finalBlob,
        size: finalBlob.size,
        mimeType: resolvedMime,
      });
      const track = await db.get('tracks', id);
      if (track && (track.cachedSize !== finalBlob.size || track.mimeType !== resolvedMime)) {
        await db.put('tracks', {
          ...track,
          cachedSize: finalBlob.size,
          mimeType: resolvedMime,
        });
      }
    });

    if (repaired) {
      repairedCount += 1;
    }
  }

  return { repairedCount, purgedCorruptedCount };
}

export async function deleteAudioBlob(id: string): Promise<void> {
  await withDB(async (db) => {
    await db.delete('audioBlobs', id);
    const existing = await db.get('tracks', id);
    if (existing) {
      if (existing.source === 'local') {
        // Local files cannot stream without their blob, remove completely
        await db.delete('tracks', id);
        await db.delete('artworkBlobs', id);
      } else if (!existing.isFavorite) {
        await db.delete('tracks', id);
        await db.delete('artworkBlobs', id);
      } else {
        await db.put('tracks', {
          ...existing,
          isCached: false,
          cachedAt: undefined,
          cachedSize: undefined,
        });
      }
    }
  });
}

export async function saveArtworkBlob(
  id: string,
  blob: Blob,
): Promise<ArtworkBlobRecord> {
  const buf = await blob.arrayBuffer();
  const mimeType = blob.type || 'image/jpeg';
  const record: ArtworkBlobRecord = {
    id,
    blob: new Blob([buf], { type: mimeType }),
    mimeType,
  };
  await withDB((db) => db.put('artworkBlobs', record));
  return record;
}

export async function getArtworkBlob(
  id: string,
): Promise<ArtworkBlobRecord | undefined> {
  return withDB((db) => db.get('artworkBlobs', id));
}

export async function clearOnlineAudioCache(): Promise<void> {
  await withDB(async (db) => {
    const allTracks = await db.getAll('tracks');
    const tx = db.transaction(['tracks', 'audioBlobs', 'artworkBlobs'], 'readwrite');
    const trackStore = tx.objectStore('tracks');
    const audioStore = tx.objectStore('audioBlobs');
    const artStore = tx.objectStore('artworkBlobs');

    for (const track of allTracks) {
      if (track.source === 'local') continue;
      await audioStore.delete(track.id);
      if (track.isFavorite) {
        await trackStore.put({
          ...track,
          isCached: false,
          cachedAt: undefined,
          cachedSize: undefined,
        });
      } else {
        await trackStore.delete(track.id);
        await artStore.delete(track.id);
      }
    }
    await tx.done;
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore storage persistence errors on unsupported browsers
  }
  return false;
}

export async function getAllFavoriteFolders(): Promise<FavoriteFolder[]> {
  return withDB((db) => db.getAll('favoriteFolders'));
}

export async function saveFavoriteFolders(folders: FavoriteFolder[]): Promise<void> {
  await withDB(async (db) => {
    const tx = db.transaction('favoriteFolders', 'readwrite');
    const store = tx.objectStore('favoriteFolders');
    await Promise.all([
      ...folders.map((folder) => store.put(folder)),
      tx.done,
    ]);
  });
}

export async function getStorageStats(): Promise<StorageStats> {
  const blobs = await withDB((db) => db.getAll('audioBlobs'));
  const cachedCount = blobs.length;
  const cachedBytes = blobs.reduce((sum, item) => sum + (item.size || 0), 0);

  let quotaBytes = 0;
  let usageBytes = cachedBytes;
  let isPersisted = false;

  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota ?? 0;
      usageBytes = est.usage ?? cachedBytes;
    }
    if (navigator.storage?.persisted) {
      isPersisted = await navigator.storage.persisted();
    }
  } catch {
    // Fallback gracefully
  }

  return {
    cachedCount,
    cachedBytes,
    quotaBytes,
    usageBytes,
    isPersisted,
  };
}
