import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import { useMusic } from '../context/MusicContext';
import { useTrackArtwork } from '../hooks/useTrackArtwork';
import {
  formatTime,
  PLAY_MODE_LABELS,
  PLAY_MODE_ORDER,
} from '../services/playbackLogic';
import { TrackArtwork } from './TrackArtwork';
import { PlayModeIcon } from './PlayModeIcon';

export const FullPlayerModal: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    isLoadingAudio,
    isPlayingFromCache,
    currentTime,
    duration,
    volume,
    playMode,
    playbackError,
    downloads,
    queue,
    isFullPlayerOpen,
    setFullPlayerOpen,
    setQueueOpen,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    setPlayMode,
    cycleMode,
    openFavoritePicker,
    downloadTrack,
    cancelDownload,
  } = useMusic();

  const { src: ambientSrc } = useTrackArtwork(currentTrack);

  if (!isFullPlayerOpen || !currentTrack) return null;

  const dl = downloads[currentTrack.id];
  const safeDuration = duration > 0 ? duration : currentTrack.duration || 0;

  return (
    <div className="full-player-backdrop" role="dialog" aria-modal="true" aria-label="正在播放">
      {ambientSrc && (
        <div
          className="full-player-ambient"
          style={{ backgroundImage: `url(${ambientSrc})` }}
        />
      )}
      <div className="full-player-gradient" />

      <div className="full-player-content">
        {/* Top bar */}
        <div className="full-player-header">
          <button
            type="button"
            className="icon-btn"
            aria-label="收起播放器"
            onClick={() => setFullPlayerOpen(false)}
          >
            <ChevronDown size={24} />
          </button>

          <div
            className={`playback-source-pill ${isPlayingFromCache ? 'cached' : ''}`}
          >
            {isPlayingFromCache ? (
              <>
                <CheckCircle2 size={13} />
                本地缓存播放 · 零流量
              </>
            ) : (
              <>
                <Radio size={13} />
                在线流式播放
              </>
            )}
          </div>

          <button
            type="button"
            className="icon-btn"
            aria-label="播放队列"
            title={`播放队列 (${queue.length})`}
            onClick={() => setQueueOpen(true)}
          >
            <ListMusic size={20} />
          </button>
        </div>

        {/* Cover art */}
        <div className={`full-art-stage ${isPlaying ? '' : 'paused'}`}>
          <TrackArtwork track={currentTrack} />
        </div>

        {/* Title + Favorite + Offline Download */}
        <div className="full-track-header">
          <div className="full-track-titles">
            <h2>{currentTrack.title}</h2>
            <p>
              {currentTrack.artist}
              {currentTrack.isPreview ? ' · 30s 试听' : ''}
            </p>
          </div>
          <div className="full-track-actions">
            <button
              type="button"
              className={`icon-btn ${currentTrack.isFavorite ? 'fav-active' : ''}`}
              aria-label={currentTrack.isFavorite ? '调整收藏目录或取消收藏' : '加入最爱'}
              onClick={() => openFavoritePicker(currentTrack)}
            >
              <Heart
                size={22}
                fill={currentTrack.isFavorite ? 'currentColor' : 'none'}
              />
            </button>

            {dl ? (
              <button
                type="button"
                className="download-progress-btn tabular-nums"
                onClick={() => cancelDownload(currentTrack.id)}
              >
                <span>{dl.percent}%</span>
                <X size={13} />
              </button>
            ) : currentTrack.isCached ? (
              <span
                className="icon-btn cached-active"
                title="已下载到 App 离线缓存"
              >
                <CheckCircle2 size={21} />
              </span>
            ) : currentTrack.streamUrl ? (
              <button
                type="button"
                className="icon-btn"
                aria-label="下载缓存到 App"
                title="下载缓存到 App，下次离线直接播放"
                onClick={() => void downloadTrack(currentTrack)}
              >
                <Download size={21} />
              </button>
            ) : null}
          </div>
        </div>

        {playbackError && <div className="full-error-banner">{playbackError}</div>}

        {/* Seek scrubber */}
        <div className="scrubber-wrap">
          <input
            type="range"
            className="range-slider"
            min={0}
            max={safeDuration || 100}
            step={0.5}
            value={Math.min(currentTime, safeDuration || 100)}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="播放进度"
          />
          <div className="time-row tabular-nums">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(safeDuration)}</span>
          </div>
        </div>

        {/* Main transport controls */}
        <div className="transport-row">
          <button
            type="button"
            className={`transport-btn ${playMode === 'repeat-one' ? 'mode-highlight' : ''}`}
            aria-label={`当前模式：${PLAY_MODE_LABELS[playMode].label}`}
            title={PLAY_MODE_LABELS[playMode].desc}
            onClick={cycleMode}
          >
            <PlayModeIcon mode={playMode} size={20} />
          </button>

          <button
            type="button"
            className="transport-btn"
            aria-label="上一首"
            onClick={() => void prevTrack()}
          >
            <SkipBack size={25} fill="currentColor" />
          </button>

          <button
            type="button"
            className="transport-play-btn"
            aria-label={isPlaying ? '暂停' : '播放'}
            onClick={() => void togglePlayPause()}
          >
            {isLoadingAudio ? (
              <Loader2 size={28} className="spinner" />
            ) : isPlaying ? (
              <Pause size={28} fill="currentColor" />
            ) : (
              <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
            )}
          </button>

          <button
            type="button"
            className="transport-btn"
            aria-label="下一首"
            onClick={() => void nextTrack()}
          >
            <SkipForward size={25} fill="currentColor" />
          </button>

          <button
            type="button"
            className="transport-btn"
            aria-label="打开播放列表"
            onClick={() => setQueueOpen(true)}
          >
            <ListMusic size={21} />
          </button>
        </div>

        {/* Explicit 1-tap PlayMode Selector */}
        <div className="mode-selector-strip" role="radiogroup" aria-label="播放模式选择">
          {PLAY_MODE_ORDER.map((mode) => {
            const active = playMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={active}
                className={`mode-pill-btn ${active ? 'active' : ''}`}
                onClick={() => setPlayMode(mode)}
              >
                <PlayModeIcon mode={mode} size={15} />
                <span>{PLAY_MODE_LABELS[mode].label}</span>
              </button>
            );
          })}
        </div>

        {/* Volume */}
        <div className="volume-row">
          <Volume2 size={17} />
          <input
            type="range"
            className="range-slider"
            min={0}
            max={1}
            step={0.02}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="音量"
          />
        </div>
      </div>
    </div>
  );
};
