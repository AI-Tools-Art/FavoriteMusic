import type { FavoriteFolder, FavoriteFolderId, Track } from '../types/music';

export const DEFAULT_FAVORITE_FOLDER_ID: FavoriteFolderId = 'heartbeat';

export const FAVORITE_FOLDER_IDS: readonly FavoriteFolderId[] = [
  'heartbeat',
  'nostalgia',
  'flow',
  'parenting',
] as const;

export const DEFAULT_FAVORITE_FOLDER_NAMES: Record<FavoriteFolderId, string> = {
  heartbeat: '心动',
  nostalgia: '怀旧记忆',
  flow: '心流疗愈',
  parenting: '育儿',
};

export const MAX_FOLDER_NAME_LENGTH = 24;

export function createDefaultFavoriteFolders(): FavoriteFolder[] {
  return FAVORITE_FOLDER_IDS.map((id) => ({
    id,
    name: DEFAULT_FAVORITE_FOLDER_NAMES[id],
    trackIds: [],
  }));
}

/**
 * Reconciles stored folders with current favorite tracks:
 * - Always returns the 4 canonical folders in stable order
 * - Preserves locally customized names (falling back to defaults if empty)
 * - Removes non-favorite / stale track IDs and deduplicates across folders
 * - Migrates any orphaned favorite tracks (e.g. legacy favorites) into the default folder ("心动")
 */
export function normalizeFavoriteFolders(
  stored: FavoriteFolder[] | undefined,
  favoriteTracks: Track[],
): FavoriteFolder[] {
  const storedMap = new Map<FavoriteFolderId, FavoriteFolder>();
  for (const folder of stored ?? []) {
    if (FAVORITE_FOLDER_IDS.includes(folder.id)) {
      storedMap.set(folder.id, folder);
    }
  }

  const validFavoriteIds = new Set(
    favoriteTracks.filter((t) => t.isFavorite).map((t) => t.id),
  );
  const assignedIds = new Set<string>();

  const normalized: FavoriteFolder[] = FAVORITE_FOLDER_IDS.map((id) => {
    const existing = storedMap.get(id);
    const trimmedName = existing?.name?.trim() ?? '';
    const safeName = trimmedName
      ? trimmedName.slice(0, MAX_FOLDER_NAME_LENGTH)
      : DEFAULT_FAVORITE_FOLDER_NAMES[id];

    const cleanTrackIds: string[] = [];
    for (const trackId of existing?.trackIds ?? []) {
      if (validFavoriteIds.has(trackId) && !assignedIds.has(trackId)) {
        assignedIds.add(trackId);
        cleanTrackIds.push(trackId);
      }
    }

    return {
      id,
      name: safeName,
      trackIds: cleanTrackIds,
    };
  });

  // Assign any orphaned favorites (e.g. from previous app versions or imports) to default folder
  const orphaned = favoriteTracks
    .filter((t) => t.isFavorite && !assignedIds.has(t.id))
    .sort((a, b) => (b.favoriteAddedAt ?? b.addedAt) - (a.favoriteAddedAt ?? a.addedAt));

  if (orphaned.length > 0) {
    const defaultFolder = normalized.find((f) => f.id === DEFAULT_FAVORITE_FOLDER_ID);
    if (defaultFolder) {
      for (const track of orphaned) {
        defaultFolder.trackIds.push(track.id);
        assignedIds.add(track.id);
      }
    }
  }

  return normalized;
}

export function getTrackFolderId(
  folders: FavoriteFolder[],
  trackId: string,
): FavoriteFolderId | null {
  for (const folder of folders) {
    if (folder.trackIds.includes(trackId)) {
      return folder.id;
    }
  }
  return null;
}

export function assignTrackToFolder(
  folders: FavoriteFolder[],
  trackId: string,
  targetFolderId: FavoriteFolderId,
): FavoriteFolder[] {
  const alreadyInTarget = folders
    .find((f) => f.id === targetFolderId)
    ?.trackIds.includes(trackId);

  return folders.map((folder) => {
    if (folder.id === targetFolderId) {
      if (alreadyInTarget) {
        return folder;
      }
      return {
        ...folder,
        trackIds: [...folder.trackIds, trackId],
      };
    }

    if (folder.trackIds.includes(trackId)) {
      return {
        ...folder,
        trackIds: folder.trackIds.filter((id) => id !== trackId),
      };
    }

    return folder;
  });
}

export function removeTrackFromFolders(
  folders: FavoriteFolder[],
  trackId: string,
): FavoriteFolder[] {
  return folders.map((folder) =>
    folder.trackIds.includes(trackId)
      ? { ...folder, trackIds: folder.trackIds.filter((id) => id !== trackId) }
      : folder,
  );
}

export function renameFavoriteFolder(
  folders: FavoriteFolder[],
  folderId: FavoriteFolderId,
  rawName: string,
): FavoriteFolder[] {
  const trimmed = rawName.trim().slice(0, MAX_FOLDER_NAME_LENGTH);
  const nextName = trimmed || DEFAULT_FAVORITE_FOLDER_NAMES[folderId];

  return folders.map((folder) =>
    folder.id === folderId ? { ...folder, name: nextName } : folder,
  );
}

export function reorderTrackInFolder(
  folders: FavoriteFolder[],
  folderId: FavoriteFolderId,
  fromIndex: number,
  toIndex: number,
): FavoriteFolder[] {
  return folders.map((folder) => {
    if (folder.id !== folderId) return folder;
    const len = folder.trackIds.length;
    if (
      len < 2 ||
      fromIndex < 0 ||
      fromIndex >= len ||
      toIndex < 0 ||
      toIndex >= len ||
      fromIndex === toIndex
    ) {
      return folder;
    }

    const nextIds = [...folder.trackIds];
    const [moved] = nextIds.splice(fromIndex, 1);
    nextIds.splice(toIndex, 0, moved);
    return {
      ...folder,
      trackIds: nextIds,
    };
  });
}

export function getFolderTracks(
  folder: FavoriteFolder,
  trackMap: Map<string, Track>,
): Track[] {
  const result: Track[] = [];
  for (const id of folder.trackIds) {
    const track = trackMap.get(id);
    if (track && track.isFavorite) {
      result.push(track);
    }
  }
  return result;
}
