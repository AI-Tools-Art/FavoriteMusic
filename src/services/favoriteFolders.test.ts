import { describe, expect, it } from 'vitest';
import type { FavoriteFolder, Track } from '../types/music';
import {
  assignTrackToFolder,
  createDefaultFavoriteFolders,
  DEFAULT_FAVORITE_FOLDER_ID,
  getFolderTracks,
  getTrackFolderId,
  normalizeFavoriteFolders,
  removeTrackFromFolders,
  renameFavoriteFolder,
  reorderTrackInFolder,
} from './favoriteFolders';

function makeTrack(id: string, isFavorite = true, favoriteAddedAt = 1000): Track {
  return {
    id,
    title: `Track ${id}`,
    artist: 'Artist',
    duration: 180,
    source: 'repo',
    isFavorite,
    favoriteAddedAt,
    isCached: false,
    addedAt: 1000,
  };
}

describe('favoriteFolders service', () => {
  it('creates the 4 default directories in the expected order', () => {
    const folders = createDefaultFavoriteFolders();
    expect(folders.map((f) => f.id)).toEqual([
      'heartbeat',
      'nostalgia',
      'flow',
      'parenting',
    ]);
    expect(folders.map((f) => f.name)).toEqual([
      '心动',
      '怀旧记忆',
      '心流疗愈',
      '育儿',
    ]);
    expect(DEFAULT_FAVORITE_FOLDER_ID).toBe('heartbeat');
  });

  it('normalizes legacy favorites into the default 心动 directory and prunes non-favorites', () => {
    const t1 = makeTrack('t1', true, 100);
    const t2 = makeTrack('t2', true, 300);
    const t3 = makeTrack('t3', false, 200);
    const stored: FavoriteFolder[] = [
      { id: 'nostalgia', name: '经典老歌', trackIds: ['t1', 't3', 't1'] },
    ];

    const normalized = normalizeFavoriteFolders(stored, [t1, t2, t3]);
    expect(normalized).toHaveLength(4);
    expect(normalized[0].id).toBe('heartbeat');
    expect(normalized[0].trackIds).toEqual(['t2']);
    expect(normalized[1].id).toBe('nostalgia');
    expect(normalized[1].name).toBe('经典老歌');
    expect(normalized[1].trackIds).toEqual(['t1']);
  });

  it('assigns and moves tracks between directories without duplicates', () => {
    let folders = createDefaultFavoriteFolders();
    folders = assignTrackToFolder(folders, 'a', 'heartbeat');
    folders = assignTrackToFolder(folders, 'b', 'heartbeat');
    expect(getTrackFolderId(folders, 'a')).toBe('heartbeat');
    expect(folders[0].trackIds).toEqual(['a', 'b']);

    // Re-assigning to same folder keeps position
    folders = assignTrackToFolder(folders, 'a', 'heartbeat');
    expect(folders[0].trackIds).toEqual(['a', 'b']);

    // Moving to another folder removes from old and adds to new
    folders = assignTrackToFolder(folders, 'a', 'parenting');
    expect(getTrackFolderId(folders, 'a')).toBe('parenting');
    expect(folders[0].trackIds).toEqual(['b']);
    expect(folders[3].trackIds).toEqual(['a']);

    // Removing deletes from all folders
    folders = removeTrackFromFolders(folders, 'a');
    expect(getTrackFolderId(folders, 'a')).toBeNull();
    expect(folders[3].trackIds).toEqual([]);
  });

  it('renames directories locally and falls back to default name when blank', () => {
    let folders = createDefaultFavoriteFolders();
    folders = renameFavoriteFolder(folders, 'flow', '  专注冥想  ');
    expect(folders.find((f) => f.id === 'flow')?.name).toBe('专注冥想');

    folders = renameFavoriteFolder(folders, 'flow', '   ');
    expect(folders.find((f) => f.id === 'flow')?.name).toBe('心流疗愈');
  });

  it('reorders tracks inside a directory accurately and safely', () => {
    let folders = createDefaultFavoriteFolders();
    folders = assignTrackToFolder(folders, 't1', 'heartbeat');
    folders = assignTrackToFolder(folders, 't2', 'heartbeat');
    folders = assignTrackToFolder(folders, 't3', 'heartbeat');

    // Move last track to top
    folders = reorderTrackInFolder(folders, 'heartbeat', 2, 0);
    expect(folders[0].trackIds).toEqual(['t3', 't1', 't2']);

    // Move first track down one
    folders = reorderTrackInFolder(folders, 'heartbeat', 0, 1);
    expect(folders[0].trackIds).toEqual(['t1', 't3', 't2']);

    // Out-of-bounds indices are ignored
    const unchanged = reorderTrackInFolder(folders, 'heartbeat', 0, 99);
    expect(unchanged[0].trackIds).toEqual(['t1', 't3', 't2']);

    // getFolderTracks resolves in the exact custom order
    const map = new Map<string, Track>([
      ['t1', makeTrack('t1')],
      ['t2', makeTrack('t2')],
      ['t3', makeTrack('t3')],
    ]);
    expect(getFolderTracks(folders[0], map).map((t) => t.id)).toEqual([
      't1',
      't3',
      't2',
    ]);
  });
});
