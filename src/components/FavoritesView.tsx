import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  DownloadCloud,
  Heart,
  Loader2,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { ActiveTab } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { TrackRow } from './TrackRow';

interface FavoritesViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({ onNavigate }) => {
  const {
    favoriteTracks,
    playTrack,
    setPlayMode,
    downloadAllFavorites,
    isBatchDownloading,
  } = useMusic();

  const [filterText, setFilterText] = useState('');
  const [cachedOnly, setCachedOnly] = useState(false);

  const cachedFavoriteCount = useMemo(
    () => favoriteTracks.filter((t) => t.isCached).length,
    [favoriteTracks],
  );

  const uncachedDownloadableCount = useMemo(
    () => favoriteTracks.filter((t) => !t.isCached && Boolean(t.streamUrl)).length,
    [favoriteTracks],
  );

  const visibleTracks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return favoriteTracks.filter((t) => {
      if (cachedOnly && !t.isCached) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album && t.album.toLowerCase().includes(q))
      );
    });
  }, [favoriteTracks, filterText, cachedOnly]);

  const handlePlayAllSequential = () => {
    if (visibleTracks.length === 0) return;
    setPlayMode('sequential');
    void playTrack(visibleTracks[0], visibleTracks);
  };

  return (
    <div className="view-container">
      <section className="hero-card">
        <div className="hero-top">
          <div>
            <h2 className="hero-title">我最喜欢的音乐</h2>
            <p className="hero-sub">
              共收藏 {favoriteTracks.length} 首 · 其中 {cachedFavoriteCount} 首已离线缓存，断网也能直接播放
            </p>
          </div>
          <Heart size={28} color="#ff4d6d" fill="#ff4d6d" />
        </div>

        <div className="hero-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={visibleTracks.length === 0}
            onClick={handlePlayAllSequential}
          >
            <Play size={16} fill="currentColor" />
            顺序播放最爱
          </button>

          {uncachedDownloadableCount > 0 && (
            <button
              type="button"
              className="btn-secondary offline-accent"
              disabled={isBatchDownloading}
              onClick={() => void downloadAllFavorites()}
            >
              {isBatchDownloading ? (
                <Loader2 size={15} className="spinner" />
              ) : (
                <DownloadCloud size={16} />
              )}
              {isBatchDownloading
                ? '正在批量缓存…'
                : `一键离线缓存 (${uncachedDownloadableCount})`}
            </button>
          )}
        </div>
      </section>

      {favoriteTracks.length > 0 && (
        <div className="section-head">
          <div className="search-input-wrap" style={{ minWidth: 200 }}>
            <Search size={16} className="search-icon" />
            <input
              type="search"
              className="search-input"
              style={{ height: 40, fontSize: 13.5 }}
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="筛选我的最爱…"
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
            仅看离线可播 ({cachedFavoriteCount})
          </button>
        </div>
      )}

      {favoriteTracks.length === 0 ? (
        <div className="empty-state">
          <Heart size={32} color="var(--accent)" />
          <h3>还没有收藏最爱的歌曲</h3>
          <p>
            去「发现搜索」给喜欢的音乐点亮爱心，或去「导入」上传自己的 MP3/FLAC 文件吧。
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
      ) : visibleTracks.length === 0 ? (
        <div className="empty-state">
          <Search size={28} />
          <h3>当前筛选条件下没有歌曲</h3>
          <p>
            {cachedOnly
              ? '还没有已缓存的最爱歌曲，点击上方「一键离线缓存」即可下载到 App。'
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
            />
          ))}
        </div>
      )}
    </div>
  );
};
