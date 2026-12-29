import React from 'react';
import {
  CheckCircle2,
  Heart,
  Loader2,
  Pause,
  Play,
  SkipForward,
  X,
} from 'lucide-react';
import { useMusic } from '../context/MusicContext';
import { PLAY_MODE_LABELS } from '../services/playbackLogic';
import { TrackArtwork } from './TrackArtwork';
import { PlayModeIcon } from './PlayModeIcon';

export const MiniPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    isLoadingAudio,
    isPlayingFromCache,
    currentTime,
    duration,
    playMode,
    togglePlayPause,
    nextTrack,
    openFavoritePicker,
    cycleMode,
    closePlayer,
    setFullPlayerOpen,
  } = useMusic();

  if (!currentTrack) return null;

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div className="mini-player" role="region" aria-label="迷你播放器">
      <div className="mini-progress-rail">
        <div className="mini-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="mini-player-inner">
        <button
          type="button"
          className="mini-track-btn"
          onClick={() => setFullPlayerOpen(true)}
          aria-label="展开全屏播放器"
        >
          <div className="mini-art">
            <TrackArtwork track={currentTrack} />
          </div>
          <div className="mini-meta">
            <div className="mini-title">{currentTrack.title}</div>
            <div className="mini-sub">
              {isPlayingFromCache && (
                <span className="mini-cache-dot">
                  <CheckCircle2 size={11} />
                  离线
                </span>
              )}
              <span className="mini-sub-text">{currentTrack.artist}</span>
            </div>
          </div>
        </button>

        <div className="mini-controls">
          <button
            type="button"
            className={`icon-btn mini-mode-btn ${playMode === 'repeat-one' ? 'fav-active' : ''}`}
            title={`当前：${PLAY_MODE_LABELS[playMode].label}（点击切换）`}
            aria-label={`切换播放模式，当前${PLAY_MODE_LABELS[playMode].label}`}
            onClick={cycleMode}
          >
            <PlayModeIcon mode={playMode} size={17} />
          </button>

          <button
            type="button"
            className={`icon-btn ${currentTrack.isFavorite ? 'fav-active' : ''}`}
            title={currentTrack.isFavorite ? '调整收藏目录 / 取消收藏' : '加入最爱'}
            aria-label={currentTrack.isFavorite ? '调整收藏目录或取消收藏' : '加入最爱'}
            onClick={() => openFavoritePicker(currentTrack)}
          >
            <Heart
              size={18}
              fill={currentTrack.isFavorite ? 'currentColor' : 'none'}
            />
          </button>

          <button
            type="button"
            className="mini-play-btn"
            aria-label={isPlaying ? '暂停' : '播放'}
            onClick={() => void togglePlayPause()}
          >
            {isLoadingAudio ? (
              <Loader2 size={18} className="spinner" />
            ) : isPlaying ? (
              <Pause size={18} fill="currentColor" />
            ) : (
              <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="下一首"
            title="下一首"
            onClick={() => void nextTrack()}
          >
            <SkipForward size={18} />
          </button>

          <button
            type="button"
            className="icon-btn mini-close-btn"
            aria-label="关闭播放条"
            title="停止播放并关闭播放条"
            onClick={closePlayer}
          >
            <X size={17} />
          </button>
        </div>
      </div>
    </div>
  );
};
