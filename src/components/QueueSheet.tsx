import React from 'react';
import { CheckCircle2, Trash2, X } from 'lucide-react';
import { useMusic } from '../context/MusicContext';
import { PLAY_MODE_LABELS } from '../services/playbackLogic';

export const QueueSheet: React.FC = () => {
  const {
    queue,
    currentIndex,
    playMode,
    isQueueOpen,
    setQueueOpen,
    playQueueAt,
    removeFromQueue,
  } = useMusic();

  if (!isQueueOpen) return null;

  return (
    <div
      className="queue-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="播放队列"
      onClick={() => setQueueOpen(false)}
    >
      <div className="queue-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="queue-sheet-head">
          <div>
            <h3>播放队列 ({queue.length})</h3>
            <span className="section-meta">
              当前模式：{PLAY_MODE_LABELS[playMode].label}
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="关闭队列"
            onClick={() => setQueueOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="queue-sheet-list">
          {queue.length === 0 ? (
            <div className="empty-state" style={{ border: 'none' }}>
              <p>当前播放队列为空</p>
            </div>
          ) : (
            queue.map((track, idx) => {
              const isActive = idx === currentIndex;
              return (
                <div
                  key={`${track.id}-${idx}`}
                  className={`queue-item ${isActive ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className="queue-item-btn"
                    onClick={() => void playQueueAt(idx)}
                  >
                    <span className="queue-index tabular-nums">{idx + 1}</span>
                    <div className="track-info">
                      <div className="track-title" style={{ fontSize: 13.5 }}>
                        {track.title}
                      </div>
                      <div className="track-sub">
                        <span className="track-artist">{track.artist}</span>
                        {track.isCached && (
                          <span className="mini-cache-dot">
                            <CheckCircle2 size={11} />
                            已缓存
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="从队列移除"
                    onClick={() => removeFromQueue(idx)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
