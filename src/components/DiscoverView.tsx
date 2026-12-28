import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import type { SearchProvider, Track } from '../types/music';
import { useMusic } from '../context/MusicContext';
import {
  fetchAudiusTrending,
  searchAudius,
  searchItunes,
} from '../services/musicProviders';
import { TrackRow } from './TrackRow';

const QUICK_TAGS: Record<Exclude<SearchProvider, 'local'>, string[]> = {
  audius: ['Lo-Fi', 'Piano', 'Synthwave', 'Chill', 'Jazz', 'Acoustic', 'House', 'Ambient'],
  itunes: ['周杰伦', '陈奕迅', '林俊杰', 'Taylor Swift', 'Daft Punk', '久石让', 'City Pop'],
};

interface DiscoverViewProps {
  isOnline: boolean;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({ isOnline }) => {
  const { libraryTracks, mergeWithLibrary, playTrack, setPlayMode, playMode } = useMusic();

  const [provider, setProvider] = useState<SearchProvider>(() =>
    isOnline ? 'audius' : 'local',
  );
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const searchReqIdRef = useRef(0);

  const runSearch = useCallback(
    async (term: string, targetProvider: SearchProvider) => {
      const reqId = ++searchReqIdRef.current;

      if (targetProvider === 'local') {
        setIsLoading(false);
        setError(null);
        setHasSearched(Boolean(term.trim()));
        return;
      }

      if (!navigator.onLine) {
        setIsLoading(false);
        setError('当前处于离线状态，请切换到「本地曲库」或「离线缓存」播放已保存的音乐');
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        if (targetProvider === 'audius') {
          const data = term.trim()
            ? await searchAudius(term, 25)
            : await fetchAudiusTrending(24);
          if (reqId !== searchReqIdRef.current) return;
          setResults(data);
          setHasSearched(Boolean(term.trim()));
        } else {
          const q = term.trim() || '周杰伦';
          const data = await searchItunes(q, 25);
          if (reqId !== searchReqIdRef.current) return;
          setResults(data);
          setHasSearched(true);
        }
      } catch (err) {
        if (reqId !== searchReqIdRef.current) return;
        setError((err as Error).message || '搜索失败，请稍后重试');
      } finally {
        if (reqId === searchReqIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  // Load Audius trending on first visit while online
  useEffect(() => {
    if (provider === 'audius' && results.length === 0 && isOnline && !hasSearched) {
      void runSearch('', 'audius');
    }
  }, [provider, results.length, isOnline, hasSearched, runSearch]);

  // Switch automatically to local library if user starts offline
  useEffect(() => {
    if (!isOnline && provider !== 'local' && results.length === 0) {
      setProvider('local');
    }
  }, [isOnline, provider, results.length]);

  const displayedTracks = useMemo(() => {
    if (provider === 'local') {
      const q = query.trim().toLowerCase();
      if (!q) return libraryTracks;
      return libraryTracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          (t.album && t.album.toLowerCase().includes(q)),
      );
    }
    return mergeWithLibrary(results);
  }, [provider, query, libraryTracks, results, mergeWithLibrary]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query, provider);
  };

  const handleProviderChange = (next: SearchProvider) => {
    setProvider(next);
    setError(null);
    if (next === 'local') return;
    if (next === 'itunes' && !query.trim()) {
      void runSearch('周杰伦', 'itunes');
    } else {
      void runSearch(query, next);
    }
  };

  const handleTagClick = (tag: string) => {
    setQuery(tag);
    void runSearch(tag, provider);
  };

  const handlePlayAllSequential = () => {
    if (displayedTracks.length === 0) return;
    if (playMode === 'repeat-one') {
      setPlayMode('sequential');
    }
    void playTrack(displayedTracks[0], displayedTracks);
  };

  return (
    <div className="view-container">
      <form className="search-form" onSubmit={handleSubmit}>
        <div className="search-input-wrap">
          <Search size={18} className="search-icon" />
          <input
            type="search"
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              provider === 'local'
                ? '离线搜索我的收藏与本地音乐…'
                : provider === 'itunes'
                  ? '搜索主流歌手或歌名（iTunes 30s 试听）…'
                  : '搜索曲名、艺人或风格（Audius 完整曲目）…'
            }
          />
          {query && (
            <button
              type="button"
              className="search-clear-btn"
              aria-label="清除搜索词"
              onClick={() => {
                setQuery('');
                if (provider === 'audius') void runSearch('', 'audius');
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
        {provider !== 'local' && (
          <button type="submit" className="btn-primary" disabled={isLoading}>
            {isLoading ? <Loader2 size={16} className="spinner" /> : '搜索'}
          </button>
        )}
      </form>

      <div className="segment-row" role="tablist" aria-label="选择音乐搜索源">
        <button
          type="button"
          role="tab"
          aria-selected={provider === 'audius'}
          className={`segment-btn ${provider === 'audius' ? 'active' : ''}`}
          onClick={() => handleProviderChange('audius')}
        >
          <Sparkles size={14} />
          Audius 完整曲目
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={provider === 'itunes'}
          className={`segment-btn ${provider === 'itunes' ? 'active' : ''}`}
          onClick={() => handleProviderChange('itunes')}
        >
          <Radio size={14} />
          iTunes 主流曲库 (30s)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={provider === 'local'}
          className={`segment-btn ${provider === 'local' ? 'active' : ''}`}
          onClick={() => handleProviderChange('local')}
        >
          <Disc3 size={14} />
          本地已存曲库 ({libraryTracks.length})
        </button>
      </div>

      {!isOnline && provider !== 'local' && (
        <div className="pwa-banner" style={{ margin: 0 }}>
          <div className="pwa-banner-text">
            <strong>
              <WifiOff size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              当前网络已断开
            </strong>
            <span>在线搜索需要网络，您可以直接切换到本地曲库或离线缓存畅听已下载歌曲。</span>
          </div>
          <button
            type="button"
            className="btn-secondary offline-accent"
            onClick={() => setProvider('local')}
          >
            切到本地
          </button>
        </div>
      )}

      {provider !== 'local' && (
        <div className="chip-row">
          {QUICK_TAGS[provider].map((tag) => (
            <button
              key={tag}
              type="button"
              className="quick-chip"
              onClick={() => handleTagClick(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      <div className="section-head">
        <div>
          <h2 className="section-title">
            {provider === 'local'
              ? '本地与收藏曲库检索'
              : provider === 'itunes'
                ? query.trim()
                  ? `iTunes 搜索：${query}`
                  : 'iTunes 主流曲库试听'
                : hasSearched && query.trim()
                  ? `Audius 搜索：${query}`
                  : 'Audius 热门完整曲目'}
          </h2>
          <div className="section-meta">
            {provider === 'audius'
              ? '免费开放完整音频 · 点击右侧下载图标即可缓存到 App 离线播放'
              : provider === 'itunes'
                ? '涵盖主流华语与欧美曲库（30 秒高质量试听片段，同样支持离线缓存）'
                : '完全离线检索 · 包含您收藏、下载缓存和本地导入的全部歌曲'}
          </div>
        </div>
        {displayedTracks.length > 0 && (
          <button
            type="button"
            className="btn-secondary"
            onClick={handlePlayAllSequential}
          >
            <Play size={14} fill="currentColor" />
            顺序播放 ({displayedTracks.length})
          </button>
        )}
      </div>

      {error && (
        <div
          className="full-error-banner"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            textAlign: 'left',
          }}
        >
          <span>{error}</span>
          {provider !== 'local' && (
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 32, padding: '0 10px', flexShrink: 0 }}
              onClick={() => void runSearch(query, provider)}
            >
              <RefreshCw size={13} />
              重试
            </button>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="empty-state">
          <Loader2 size={30} className="spinner" style={{ color: 'var(--accent)' }} />
          <h3>正在检索音乐…</h3>
          <p>正在连接 {provider === 'audius' ? 'Audius' : 'iTunes'} 曲库，请稍候</p>
        </div>
      ) : displayedTracks.length === 0 ? (
        <div className="empty-state">
          <Search size={30} />
          <h3>没有找到匹配的曲目</h3>
          <p>
            {provider === 'local'
              ? '本地曲库中还没有匹配结果，试试在线搜索或前往「导入」页上传本地 MP3/FLAC 文件。'
              : '换个关键词试试，或点击上方推荐标签探索新音乐。'}
          </p>
        </div>
      ) : (
        <div className="track-list">
          {displayedTracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              playlist={displayedTracks}
            />
          ))}
        </div>
      )}
    </div>
  );
};
