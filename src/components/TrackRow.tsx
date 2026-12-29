import React from 'react';
import {
  CheckCircle2,
  Download,
  Heart,
  ListPlus,
  Trash2,
  X,
} from 'lucide-react';
import type { Track } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { formatBytes, formatTime } from '../services/playbackLogic';
import { TrackArtwork } from './TrackArtwork';

interface TrackRowProps {
  track: Track;
  playlist: Track[];
  showDeleteCache?: boolean;
  onRemoveCache?: () => void;
  showFolderBadge?: boolean;
}

const SOURCE_LABEL: Record<Track['source'], string> = {
  archive: '华语档案',
  audius: 'Audius',
  jamendo: 'Jamendo',
  itunes: 'iTunes',
  local: '本地导入',
  repo: '仓库预存',
  url: '直链',
};

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  playlist,
  showDeleteCache = false,
  onRemoveCache,
  showFolderBadge = true,
}) => {
  const {
    currentTrack,
    isPlaying,
    downloads,
    playTrack,
    openFavoritePicker,
    getTrackFolder,
    downloadTrack,
    cancelDownload,
    addToQueue,
  } = useMusic();

  const isActive = currentTrack?.id === track.id;
  const dl = downloads[track.id];
  const favFolder =
    showFolderBadge && track.isFavorite ? getTrackFolder(track.id) : null;

  return (
    <div className={`track-row ${isActive ? 'active' : ''}`}>
      <button
        type="button"
        className="track-main"
        onClick={() => void playTrack(track, playlist)}
      >
        <div className="track-art-wrap">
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
            {track.duration > 0 && (
              <span className="tabular-nums">· {formatTime(track.duration)}</span>
            )}
          </div>
          <div className="track-badges">
            {favFolder && (
              <span className="badge badge-fav-folder">
                <Heart size={9} fill="currentColor" />
                {favFolder.name}
              </span>
            )}
            {track.isCached && (
              <span className="badge badge-offline">
                <CheckCircle2 size={10} />
                已离线缓存
                {track.cachedSize ? ` · ${formatBytes(track.cachedSize)}` : ''}
              </span>
            )}
            {track.isPreview && <span className="badge badge-preview">30s 试听</span>}
            <span
              className={`badge ${track.source === 'repo' ? 'badge-repo' : 'badge-source'}`}
            >
              {SOURCE_LABEL[track.source]}
            </span>
          </div>
        </div>
      </button>

      <div className="track-actions">
        <button
          type="button"
          className={`icon-btn ${track.isFavorite ? 'fav-active' : ''}`}
          aria-label={track.isFavorite ? '调整收藏目录或取消收藏' : '加入最爱'}
          title={track.isFavorite ? '调整收藏目录 / 取消收藏' : '加入最爱'}
          onClick={() => openFavoritePicker(track)}
        >
          <Heart size={18} fill={track.isFavorite ? 'currentColor' : 'none'} />
        </button>

        {dl ? (
          <button
            type="button"
            className="download-progress-btn tabular-nums"
            title="点击取消下载"
            onClick={() => cancelDownload(track.id)}
          >
            <span>{dl.percent}%</span>
            <X size={12} />
          </button>
        ) : track.isCached ? (
          showDeleteCache && onRemoveCache ? (
            <button
              type="button"
              className="icon-btn"
              aria-label="删除离线缓存"
              title="删除离线缓存"
              onClick={onRemoveCache}
            >
              <Trash2 size={17} />
            </button>
          ) : (
            <span
              className="icon-btn cached-active"
              title="已下载到 App 离线缓存，下次离线直接播放"
            >
              <CheckCircle2 size={18} />
            </span>
          )
        ) : track.streamUrl ? (
          <button
            type="button"
            className="icon-btn"
            aria-label="下载缓存到 App"
            title="下载到 App 离线缓存"
            onClick={() => void downloadTrack(track)}
          >
            <Download size={18} />
          </button>
        ) : null}

        <button
          type="button"
          className="icon-btn"
          aria-label="加入播放队列"
          title="加入播放队列"
          onClick={() => addToQueue(track)}
        >
          <ListPlus size={18} />
        </button>
      </div>
    </div>
  );
};
