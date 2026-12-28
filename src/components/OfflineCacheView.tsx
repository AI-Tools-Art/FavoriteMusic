import React, { useState } from 'react';
import {
  HardDrive,
  Play,
  ShieldCheck,
  Trash2,
  WifiOff,
  Download,
} from 'lucide-react';
import type { ActiveTab } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { formatBytes } from '../services/playbackLogic';
import { TrackRow } from './TrackRow';

interface OfflineCacheViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

export const OfflineCacheView: React.FC<OfflineCacheViewProps> = ({ onNavigate }) => {
  const {
    cachedTracks,
    storageStats,
    playTrack,
    setPlayMode,
    removeCachedAudio,
    deleteTrackCompletely,
    clearDownloadedCache,
    requestPersist,
  } = useMusic();

  const [confirmClear, setConfirmClear] = useState(false);

  const onlineCachedCount = cachedTracks.filter((t) => t.source !== 'local').length;
  const usageRatio =
    storageStats.quotaBytes > 0
      ? Math.min(100, (storageStats.usageBytes / storageStats.quotaBytes) * 100)
      : 0;

  const handlePlayAllOffline = () => {
    if (cachedTracks.length === 0) return;
    setPlayMode('sequential');
    void playTrack(cachedTracks[0], cachedTracks);
  };

  return (
    <div className="view-container">
      <section className="hero-card offline-theme">
        <div className="hero-top">
          <div>
            <h2 className="hero-title">离线音频缓存库</h2>
            <p className="hero-sub">
              所有歌曲以二进制保存在 App 的 IndexedDB 中，播放时优先读取本地缓存，无需流量且断网秒开。
            </p>
          </div>
          <HardDrive size={28} color="var(--offline)" />
        </div>

        <div className="storage-meter">
          <div className="storage-stats-row tabular-nums">
            <span>
              已缓存音频：<strong style={{ color: 'var(--offline)' }}>{storageStats.cachedCount} 首</strong> ·{' '}
              <strong>{formatBytes(storageStats.cachedBytes)}</strong>
            </span>
            {storageStats.quotaBytes > 0 && (
              <span>
                设备可用配额：{formatBytes(storageStats.usageBytes)} /{' '}
                {formatBytes(storageStats.quotaBytes)}
              </span>
            )}
          </div>
          <div className="storage-bar-track">
            <div
              className="storage-bar-fill"
              style={{ width: `${Math.max(usageRatio, storageStats.cachedCount > 0 ? 4 : 0)}%` }}
            />
          </div>
        </div>

        <div className="hero-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={cachedTracks.length === 0}
            onClick={handlePlayAllOffline}
          >
            <Play size={16} fill="currentColor" />
            离线顺序播放 ({cachedTracks.length})
          </button>

          <button
            type="button"
            className="btn-secondary offline-accent"
            onClick={() => void requestPersist()}
          >
            <ShieldCheck size={15} />
            {storageStats.isPersisted ? '持久存储已保护' : '开启持久存储保护'}
          </button>

          {onlineCachedCount > 0 && (
            confirmClear ? (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn-danger-ghost"
                  onClick={() => {
                    void clearDownloadedCache();
                    setConfirmClear(false);
                  }}
                >
                  确认清空 {onlineCachedCount} 首下载缓存
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 36 }}
                  onClick={() => setConfirmClear(false)}
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-danger-ghost"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={14} />
                清空在线下载缓存
              </button>
            )
          )}
        </div>
      </section>

      {cachedTracks.length === 0 ? (
        <div className="empty-state">
          <WifiOff size={32} color="var(--offline)" />
          <h3>暂无离线缓存歌曲</h3>
          <p>
            在搜索列表或最爱列表中点击任意歌曲右侧的下载图标，即可把音频保存到 App 内部，下次没网也能直接播放。
          </p>
          <div className="hero-actions" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => onNavigate('discover')}
            >
              <Download size={15} />
              去下载第一首歌
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onNavigate('library')}
            >
              导入手机/电脑音频
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="section-head">
            <h3 className="section-title">全部离线可播曲目</h3>
            <span className="section-meta">点击垃圾桶图标可释放单首缓存空间</span>
          </div>
          <div className="track-list">
            {cachedTracks.map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                playlist={cachedTracks}
                showDeleteCache
                onRemoveCache={() => {
                  if (track.source === 'local') {
                    void deleteTrackCompletely(track.id);
                  } else {
                    void removeCachedAudio(track.id);
                  }
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};
