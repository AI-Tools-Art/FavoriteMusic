import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ArrowUpToLine,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DownloadCloud,
  GripVertical,
  Loader2,
  Pencil,
  Play,
  Search,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import type { ActiveTab, FavoriteFolderId } from '../types/music';
import { useMusic } from '../context/MusicContext';
import {
  DEFAULT_FAVORITE_FOLDER_ID,
  MAX_FOLDER_NAME_LENGTH,
} from '../services/favoriteFolders';
import { TrackArtwork } from './TrackArtwork';
import { TrackRow } from './TrackRow';
import { FavoriteFolderIcon, FOLDER_META } from './FavoriteFolderModal';

interface FavoritesViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({ onNavigate }) => {
  const {
    favoriteTracks,
    favoriteFolders,
    favoriteFolderTracksMap,
    currentTrack,
    isPlaying,
    playFolderTracks,
    renameFolder,
    reorderFolderTracks,
    downloadAllFavorites,
    isBatchDownloading,
  } = useMusic();

  const [activeFolderId, setActiveFolderId] = useState<FavoriteFolderId>(
    DEFAULT_FAVORITE_FOLDER_ID,
  );
  const [filterText, setFilterText] = useState('');
  const [cachedOnly, setCachedOnly] = useState(false);

  // Local folder rename state
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  // Reorder state
  const [isReordering, setIsReordering] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const activeFolder = useMemo(
    () =>
      favoriteFolders.find((f) => f.id === activeFolderId) ?? favoriteFolders[0],
    [favoriteFolders, activeFolderId],
  );

  const folderTracks = useMemo(
    () => (activeFolder ? favoriteFolderTracksMap[activeFolder.id] ?? [] : []),
    [activeFolder, favoriteFolderTracksMap],
  );

  const cachedFolderCount = useMemo(
    () => folderTracks.filter((t) => t.isCached).length,
    [folderTracks],
  );

  const uncachedDownloadableCount = useMemo(
    () => folderTracks.filter((t) => !t.isCached && Boolean(t.streamUrl)).length,
    [folderTracks],
  );

  const visibleTracks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return folderTracks.filter((t) => {
      if (cachedOnly && !t.isCached) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album && t.album.toLowerCase().includes(q))
      );
    });
  }, [folderTracks, filterText, cachedOnly]);

  const handleSelectFolder = (folderId: FavoriteFolderId) => {
    if (folderId === activeFolderId) return;
    setActiveFolderId(folderId);
    setFilterText('');
    setCachedOnly(false);
    setIsEditingName(false);
    setIsReordering(false);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleStartRename = () => {
    if (!activeFolder) return;
    setDraftName(activeFolder.name);
    setIsEditingName(true);
  };

  const handleSaveRename = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeFolder) return;
    await renameFolder(activeFolder.id, draftName);
    setIsEditingName(false);
  };

  const handleToggleReorder = () => {
    if (!isReordering) {
      // Clear filters when entering reorder mode so indices match folder order 1:1
      setFilterText('');
      setCachedOnly(false);
    }
    setDragIndex(null);
    setDragOverIndex(null);
    setIsReordering((prev) => !prev);
  };

  const handleMoveTrack = (fromIndex: number, toIndex: number) => {
    if (!activeFolder) return;
    if (toIndex < 0 || toIndex >= folderTracks.length || fromIndex === toIndex) return;
    void reorderFolderTracks(activeFolder.id, fromIndex, toIndex);
  };

  const handleDropOnRow = (targetIndex: number) => {
    if (dragIndex !== null && dragIndex !== targetIndex) {
      handleMoveTrack(dragIndex, targetIndex);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const activeMeta = activeFolder ? FOLDER_META[activeFolder.id] : FOLDER_META.heartbeat;

  return (
    <div className="view-container">
      {/* 4 Editable Favorite Directories */}
      <section className="folder-grid" role="tablist" aria-label="最爱音乐目录">
        {favoriteFolders.map((folder) => {
          const isSelected = activeFolder?.id === folder.id;
          const count = favoriteFolderTracksMap[folder.id]?.length ?? 0;
          const meta = FOLDER_META[folder.id];
          return (
            <button
              key={folder.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`folder-card ${isSelected ? 'active' : ''}`}
              style={
                isSelected
                  ? {
                      borderColor: meta.border,
                      background: `linear-gradient(145deg, ${meta.softBg} 0%, rgba(25, 28, 42, 0.92) 75%)`,
                    }
                  : undefined
              }
              onClick={() => handleSelectFolder(folder.id)}
            >
              <div className="folder-card-top">
                <span
                  className="folder-card-icon"
                  style={{ background: meta.softBg }}
                >
                  <FavoriteFolderIcon
                    folderId={folder.id}
                    size={16}
                    filled={isSelected}
                  />
                </span>
                <span className="folder-card-count tabular-nums">{count} 首</span>
              </div>
              <div className="folder-card-name">{folder.name}</div>
            </button>
          );
        })}
      </section>

      {/* Active Directory Hero & Controls */}
      {activeFolder && (
        <section
          className="hero-card"
          style={{
            background: `linear-gradient(145deg, ${activeMeta.softBg} 0%, rgba(25, 28, 42, 0.92) 60%), var(--bg-surface)`,
            borderColor: activeMeta.border,
          }}
        >
          <div className="hero-top">
            <div style={{ flex: 1, minWidth: 0 }}>
              {isEditingName ? (
                <form className="folder-rename-form" onSubmit={handleSaveRename}>
                  <input
                    type="text"
                    className="field-input folder-rename-input"
                    value={draftName}
                    maxLength={MAX_FOLDER_NAME_LENGTH}
                    autoFocus
                    placeholder="输入目录名称…"
                    aria-label="编辑目录名称"
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setIsEditingName(false);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="btn-primary folder-rename-btn"
                    title="保存目录名称"
                  >
                    <Check size={15} />
                    保存
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="取消编辑"
                    onClick={() => setIsEditingName(false)}
                  >
                    <X size={16} />
                  </button>
                </form>
              ) : (
                <div className="folder-hero-title-row">
                  <h2 className="hero-title" style={{ margin: 0 }}>
                    {activeFolder.name}
                  </h2>
                  <button
                    type="button"
                    className="folder-edit-btn"
                    aria-label={`编辑「${activeFolder.name}」目录名称`}
                    title="本地编辑目录名称"
                    onClick={handleStartRename}
                  >
                    <Pencil size={12} />
                    改名
                  </button>
                </div>
              )}

              <p className="hero-sub" style={{ marginTop: 6 }}>
                本目录 {folderTracks.length} 首 · 其中 {cachedFolderCount} 首已离线缓存（全部最爱共{' '}
                {favoriteTracks.length} 首）
              </p>
            </div>

            <span
              className="folder-hero-badge-icon"
              style={{ background: activeMeta.softBg }}
            >
              <FavoriteFolderIcon
                folderId={activeFolder.id}
                size={22}
                filled
              />
            </span>
          </div>

          <div className="hero-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={visibleTracks.length === 0}
              onClick={() =>
                void playFolderTracks(activeFolder.id, 'sequential', visibleTracks)
              }
            >
              <Play size={16} fill="currentColor" />
              顺序播放
            </button>

            <button
              type="button"
              className="btn-secondary"
              disabled={visibleTracks.length === 0}
              onClick={() =>
                void playFolderTracks(activeFolder.id, 'shuffle', visibleTracks)
              }
            >
              <Shuffle size={15} />
              随机播放
            </button>

            {folderTracks.length >= 2 && (
              <button
                type="button"
                className={`btn-secondary ${isReordering ? 'reorder-active' : ''}`}
                onClick={handleToggleReorder}
              >
                {isReordering ? <Check size={15} /> : <ArrowUpDown size={15} />}
                {isReordering ? '完成排序' : '调整顺序'}
              </button>
            )}

            {uncachedDownloadableCount > 0 && (
              <button
                type="button"
                className="btn-secondary offline-accent"
                disabled={isBatchDownloading}
                onClick={() => void downloadAllFavorites(folderTracks)}
              >
                {isBatchDownloading ? (
                  <Loader2 size={15} className="spinner" />
                ) : (
                  <DownloadCloud size={16} />
                )}
                {isBatchDownloading
                  ? '正在批量缓存…'
                  : `缓存本目录 (${uncachedDownloadableCount})`}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Filter bar (hidden while reordering so positions are unambiguous) */}
      {folderTracks.length > 0 && !isReordering && (
        <div className="section-head">
          <div className="search-input-wrap" style={{ minWidth: 200 }}>
            <Search size={16} className="search-icon" />
            <input
              type="search"
              className="search-input"
              style={{ height: 40, fontSize: 13.5 }}
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`筛选「${activeFolder?.name ?? ''}」中的歌曲…`}
            />
            {filterText && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setFilterText('')}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            className={`segment-btn ${cachedOnly ? 'active' : ''}`}
            onClick={() => setCachedOnly((prev) => !prev)}
          >
            <CheckCircle2 size={14} />
            仅看离线可播 ({cachedFolderCount})
          </button>
        </div>
      )}

      {/* Reorder hint banner */}
      {isReordering && folderTracks.length >= 2 && (
        <div className="reorder-hint-bar">
          <span>
            点击上下箭头或置顶即可调整播放顺序（桌面端也支持拖拽），修改自动保存在本地
          </span>
          <button
            type="button"
            className="btn-primary"
            style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}
            onClick={handleToggleReorder}
          >
            完成
          </button>
        </div>
      )}

      {/* Track list or Empty states */}
      {folderTracks.length === 0 ? (
        <div className="empty-state">
          <FavoriteFolderIcon
            folderId={activeFolder?.id ?? DEFAULT_FAVORITE_FOLDER_ID}
            size={32}
          />
          <h3>「{activeFolder?.name}」目录暂时为空</h3>
          <p>
            去「搜索发现」点击喜欢的歌曲旁的 ❤️，选择「{activeFolder?.name}」并确认即可加入此目录。
          </p>
          <div className="hero-actions" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => onNavigate('discover')}
            >
              <Sparkles size={15} />
              去搜索音乐
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onNavigate('library')}
            >
              导入本地音频
            </button>
          </div>
        </div>
      ) : isReordering ? (
        <div className="track-list">
          {folderTracks.map((track, idx) => {
            const isActive = currentTrack?.id === track.id;
            const isFirst = idx === 0;
            const isLast = idx === folderTracks.length - 1;
            const isDraggingThis = dragIndex === idx;
            const isDragTarget =
              dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

            return (
              <div
                key={track.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverIndex !== idx) setDragOverIndex(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === idx) setDragOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnRow(idx);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`track-row reorder-row ${isActive ? 'active' : ''} ${
                  isDraggingThis ? 'dragging' : ''
                } ${isDragTarget ? 'drag-over-target' : ''}`}
              >
                <div className="reorder-handle" title="拖拽调整顺序">
                  <GripVertical size={16} />
                  <span className="reorder-index tabular-nums">{idx + 1}</span>
                </div>

                <div className="track-art-wrap" style={{ width: 42, height: 42 }}>
                  <TrackArtwork
                    track={track}
                    showEqualizer={isActive}
                    isPlaying={isPlaying}
                  />
                </div>

                <div className="track-info">
                  <div className="track-title">{track.title}</div>
                  <div className="track-sub">
                    <span className="track-artist">{track.artist}</span>
                  </div>
                </div>

                <div className="reorder-controls">
                  <button
                    type="button"
                    className="icon-btn reorder-btn"
                    disabled={isFirst}
                    aria-label="置顶"
                    title="置顶到第一位"
                    onClick={() => handleMoveTrack(idx, 0)}
                  >
                    <ArrowUpToLine size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn reorder-btn"
                    disabled={isFirst}
                    aria-label="上移一位"
                    title="上移一位"
                    onClick={() => handleMoveTrack(idx, idx - 1)}
                  >
                    <ChevronUp size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn reorder-btn"
                    disabled={isLast}
                    aria-label="下移一位"
                    title="下移一位"
                    onClick={() => handleMoveTrack(idx, idx + 1)}
                  >
                    <ChevronDown size={18} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : visibleTracks.length === 0 ? (
        <div className="empty-state">
          <Search size={28} />
          <h3>当前筛选条件下没有歌曲</h3>
          <p>
            {cachedOnly
              ? '当前目录还没有已缓存的歌曲，点击上方「缓存本目录」即可下载到 App。'
              : '试试清空筛选关键词。'}
          </p>
        </div>
      ) : (
        <div className="track-list">
          {visibleTracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              playlist={visibleTracks}
              showFolderBadge={false}
            />
          ))}
        </div>
      )}
    </div>
  );
};
