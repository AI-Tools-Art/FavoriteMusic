import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ArtworkBlobRecord,
  AudioBlobRecord,
  FavoriteFolder,
  StorageStats,
  Track,
} from '../types/music';
import { repairFragmentedMp4Blob } from './fmp4Repair';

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

function getDB(): Promise<IDBPDatabase<FavoriteMusicDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FavoriteMusicDB>(DB_NAME, DB_VERSION, {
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
    });
  }
  return dbPromise;
}

export async function getAllTracks(): Promise<Track[]> {
  const db = await getDB();
  const tracks = await db.getAll('tracks');
  // Reconcile cached flags against actual audioBlobs store so UI never lies
  const blobKeys = new Set(await db.getAllKeys('audioBlobs'));
  return tracks.map((t) => ({
    ...t,
    isCached: blobKeys.has(t.id),
  }));
}

export async function getTrack(id: string): Promise<Track | undefined> {
  const db = await getDB();
  return db.get('tracks', id);
}

export async function upsertTrack(track: Track): Promise<Track> {
  const db = await getDB();
  await db.put('tracks', track);
  return track;
}

export async function deleteTrackRecord(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['tracks', 'audioBlobs', 'artworkBlobs'], 'readwrite');
  await Promise.all([
    tx.objectStore('tracks').delete(id),
    tx.objectStore('audioBlobs').delete(id),
    tx.objectStore('artworkBlobs').delete(id),
    tx.done,
  ]);
}

export async function saveAudioBlob(
  id: string,
  blob: Blob,
  mimeType: string,
): Promise<AudioBlobRecord> {
  const repaired = await repairFragmentedMp4Blob(blob).catch(() => null);
  const finalBlob = repaired ?? blob;
  const db = await getDB();
  const record: AudioBlobRecord = {
    id,
    blob: finalBlob,
    size: finalBlob.size,
    mimeType: mimeType || finalBlob.type || 'audio/mpeg',
    cachedAt: Date.now(),
  };
  await db.put('audioBlobs', record);
  return record;
}

export async function getAudioBlob(id: string): Promise<AudioBlobRecord | undefined> {
  const db = await getDB();
  const record = await db.get('audioBlobs', id);
  if (!record?.blob) return record;

  // On-the-fly lossless repair for any pre-36d0d6b cached fMP4 blobs still in IndexedDB
  const repaired = await repairFragmentedMp4Blob(record.blob).catch(() => null);
  if (!repaired) return record;

  const updatedRecord: AudioBlobRecord = {
    ...record,
    blob: repaired,
    size: repaired.size,
  };
  await db.put('audioBlobs', updatedRecord);

  const track = await db.get('tracks', id);
  if (track) {
    await db.put('tracks', {
      ...track,
      cachedSize: repaired.size,
    });
  }
  return updatedRecord;
}

/**
 * Scans all cached audio blobs in IndexedDB and losslessly repairs any
 * pre-36d0d6b YouTube DASH fMP4 headers in-place (100% offline, zero download).
 */
export async function repairAllCachedFragmentedMp4Blobs(): Promise<number> {
  const db = await getDB();
  const keys = await db.getAllKeys('audioBlobs');
  let repairedCount = 0;

  for (const id of keys) {
    const record = await db.get('audioBlobs', id);
    if (!record?.blob) continue;

    const repaired = await repairFragmentedMp4Blob(record.blob).catch(() => null);
    if (!repaired) continue;

    await db.put('audioBlobs', {
      ...record,
      blob: repaired,
      size: repaired.size,
    });

    const track = await db.get('tracks', id);
    if (track) {
      await db.put('tracks', {
        ...track,
        cachedSize: repaired.size,
      });
    }
    repairedCount += 1;
  }

  return repairedCount;
}

export async function deleteAudioBlob(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('audioBlobs', id);
  const existing = await db.get('tracks', id);
  if (existing) {
    if (existing.source === 'local' && !existing.isFavorite) {
      await db.delete('tracks', id);
      await db.delete('artworkBlobs', id);
    } else if (existing.source === 'local') {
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
}

export async function saveArtworkBlob(
  id: string,
  blob: Blob,
): Promise<ArtworkBlobRecord> {
  const db = await getDB();
  const record: ArtworkBlobRecord = {
    id,
    blob,
    mimeType: blob.type || 'image/jpeg',
  };
  await db.put('artworkBlobs', record);
  return record;
}

export async function getArtworkBlob(
  id: string,
): Promise<ArtworkBlobRecord | undefined> {
  const db = await getDB();
  return db.get('artworkBlobs', id);
}

export async function clearOnlineAudioCache(): Promise<void> {
  const db = await getDB();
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
  const db = await getDB();
  return db.getAll('favoriteFolders');
}

export async function saveFavoriteFolders(folders: FavoriteFolder[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('favoriteFolders', 'readwrite');
  const store = tx.objectStore('favoriteFolders');
  await Promise.all([
    ...folders.map((folder) => store.put(folder)),
    tx.done,
  ]);
}

export async function getStorageStats(): Promise<StorageStats> {
  const db = await getDB();
  const blobs = await db.getAll('audioBlobs');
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
