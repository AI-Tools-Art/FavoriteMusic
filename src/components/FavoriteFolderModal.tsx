import React, { useEffect, useState } from 'react';
import {
  Baby,
  Check,
  Clock,
  Heart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { FavoriteFolderId } from '../types/music';
import { useMusic } from '../context/MusicContext';
import {
  DEFAULT_FAVORITE_FOLDER_ID,
  getTrackFolderId,
} from '../services/favoriteFolders';
import { TrackArtwork } from './TrackArtwork';

export const FOLDER_META: Record<
  FavoriteFolderId,
  { color: string; softBg: string; border: string }
> = {
  heartbeat: {
    color: '#ff4d6d',
    softBg: 'rgba(255, 77, 109, 0.16)',
    border: 'rgba(255, 77, 109, 0.42)',
  },
  nostalgia: {
    color: '#fbbf24',
    softBg: 'rgba(251, 191, 36, 0.16)',
    border: 'rgba(251, 191, 36, 0.42)',
  },
  flow: {
    color: '#2dd4bf',
    softBg: 'rgba(45, 212, 191, 0.16)',
    border: 'rgba(45, 212, 191, 0.42)',
  },
  parenting: {
    color: '#818cf8',
    softBg: 'rgba(129, 140, 248, 0.16)',
    border: 'rgba(129, 140, 248, 0.42)',
  },
};

export const FavoriteFolderIcon: React.FC<{
  folderId: FavoriteFolderId;
  size?: number;
  filled?: boolean;
}> = ({ folderId, size = 16, filled = false }) => {
  const color = FOLDER_META[folderId].color;
  switch (folderId) {
    case 'heartbeat':
      return (
        <Heart
          size={size}
          color={color}
          fill={filled ? color : 'none'}
        />
      );
    case 'nostalgia':
      return <Clock size={size} color={color} />;
    case 'flow':
      return <Sparkles size={size} color={color} />;
    case 'parenting':
      return <Baby size={size} color={color} />;
  }
};

export const FavoriteFolderModal: React.FC = () => {
  const {
    favoritePickerTrack,
    favoriteFolders,
    favoriteFolderTracksMap,
    closeFavoritePicker,
    saveFavoriteToFolder,
    removeFavorite,
  } = useMusic();

  const [selectedFolderId, setSelectedFolderId] = useState<FavoriteFolderId>(
    DEFAULT_FAVORITE_FOLDER_ID,
  );
  const [isSaving, setIsSaving] = useState(false);

  const currentFolderId = favoritePickerTrack
    ? getTrackFolderId(favoriteFolders, favoritePickerTrack.id)
    : null;
  const isAlreadyFavorite = Boolean(favoritePickerTrack?.isFavorite);

  useEffect(() => {
    if (!favoritePickerTrack) return;
    // Default to "心动" (heartbeat) when newly favoriting, or current folder if already favorited
    const existingFolder = getTrackFolderId(
      favoriteFolders,
      favoritePickerTrack.id,
    );
    setSelectedFolderId(existingFolder ?? DEFAULT_FAVORITE_FOLDER_ID);
    setIsSaving(false);
  }, [favoritePickerTrack, favoriteFolders]);

  useEffect(() => {
    if (!favoritePickerTrack) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeFavoritePicker();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [favoritePickerTrack, closeFavoritePicker]);

  if (!favoritePickerTrack) return null;

  const handleConfirm = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await saveFavoriteToFolder(favoritePickerTrack, selectedFolderId);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await removeFavorite(favoritePickerTrack);
    } finally {
      setIsSaving(false);
    }
  };

  const defaultFolderName =
    favoriteFolders.find((f) => f.id === DEFAULT_FAVORITE_FOLDER_ID)?.name ?? '心动';

  return (
    <div
      className="folder-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="选择收藏目录"
      onClick={closeFavoritePicker}
    >
      <div
        className="folder-modal-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folder-modal-head">
          <div className="folder-modal-track">
            <div className="folder-modal-art">
              <TrackArtwork track={favoritePickerTrack} />
            </div>
            <div className="folder-modal-track-meta">
              <div className="folder-modal-title">{favoritePickerTrack.title}</div>
              <div className="folder-modal-artist">{favoritePickerTrack.artist}</div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="关闭"
            onClick={closeFavoritePicker}
          >
            <X size={20} />
          </button>
        </div>

        <div className="folder-modal-body">
          <div className="folder-modal-hint">
            {isAlreadyFavorite
              ? '选择要保存的目录，或取消收藏'
              : `默认已选中「${defaultFolderName}」目录，点击确认即可收藏`}
          </div>

          <div
            className="folder-picker-list"
            role="radiogroup"
            aria-label="收藏目录列表"
          >
            {favoriteFolders.map((folder) => {
              const selected = selectedFolderId === folder.id;
              const isCurrent = currentFolderId === folder.id;
              const count = favoriteFolderTracksMap[folder.id]?.length ?? 0;
              const meta = FOLDER_META[folder.id];
              return (
                <button
                  key={folder.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`folder-picker-option ${selected ? 'selected' : ''}`}
                  style={
                    selected
                      ? {
                          borderColor: meta.border,
                          background: meta.softBg,
                        }
                      : undefined
                  }
                  onClick={() => setSelectedFolderId(folder.id)}
                >
                  <span
                    className="folder-picker-icon"
                    style={{ background: meta.softBg }}
                  >
                    <FavoriteFolderIcon
                      folderId={folder.id}
                      size={18}
                      filled={selected}
                    />
                  </span>

                  <span className="folder-picker-info">
                    <span className="folder-picker-name">
                      {folder.name}
                      {isCurrent && (
                        <span className="folder-current-tag">当前</span>
                      )}
                    </span>
                    <span className="folder-picker-count tabular-nums">
                      {count} 首歌曲
                    </span>
                  </span>

                  <span
                    className={`folder-picker-radio ${selected ? 'checked' : ''}`}
                    style={
                      selected
                        ? { background: meta.color, borderColor: meta.color }
                        : undefined
                    }
                  >
                    {selected && <Check size={13} color="#090a0f" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="folder-modal-footer">
          {isAlreadyFavorite ? (
            <button
              type="button"
              className="btn-danger-ghost"
              style={{ height: 44, padding: '0 14px', borderRadius: 'var(--radius-md)' }}
              disabled={isSaving}
              onClick={() => void handleRemove()}
            >
              <Trash2 size={15} />
              取消收藏
            </button>
          ) : (
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 44 }}
              disabled={isSaving}
              onClick={closeFavoritePicker}
            >
              取消
            </button>
          )}

          <button
            type="button"
            className="btn-primary folder-modal-confirm-btn"
            disabled={isSaving}
            autoFocus
            onClick={() => void handleConfirm()}
          >
            <Check size={16} />
            确认
          </button>
        </div>
      </div>
    </div>
  );
};
