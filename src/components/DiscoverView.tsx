import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  DownloadCloud,
  Headphones,
  Loader2,
  Music2,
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
  fetchArchiveChineseTrending,
  fetchAudiusTrending,
  fetchJamendoTrending,
  searchArchiveChinese,
  searchAudius,
  searchItunes,
  searchJamendo,
} from '../services/musicProviders';
import { TrackRow } from './TrackRow';

const QUICK_TAGS: Record<Exclude<SearchProvider, 'local'>, string[]> = {
  archive: ['邓丽君', '张学友', '陈奕迅', '张国荣', '王菲', '周杰伦', 'Beyond', '粤语经典', '国语情歌'],
  audius: ['Lo-Fi', 'Piano', 'Synthwave', 'Chill', 'Jazz', 'Acoustic', 'House', 'Ambient'],
  jamendo: ['Piano', 'Lo-Fi', 'Ambient', 'Chillout', 'Acoustic', 'Jazz', 'Rock', 'Electronic'],
  itunes: ['周杰伦', '陈奕迅', '林俊杰', 'Taylor Swift', 'Daft Punk', '久石让', 'City Pop'],
};

interface DiscoverViewProps {
  isOnline: boolean;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({ isOnline }) => {
  const {
    libraryTracks,
    repoTracks,
    mergeWithLibrary,
    playTrack,
    setPlayMode,
    playMode,
    downloadAllRepoTracks,
    isBatchDownloading,
  } = useMusic();

  // Local + GitHub repo preloaded library is the 1st-priority default tab
  const [provider, setProvider] = useState<SearchProvider>('local');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const searchReqIdRef = useRef(0);

  const uncachedRepoCount = useMemo(
    () => repoTracks.filter((t) => !t.isCached).length,
    [repoTracks],
  );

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
        setError('当前处于离线状态，请切换到「本地已存曲库」或「离线缓存」播放已保存的音乐');
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        if (targetProvider === 'archive') {
          const data = term.trim()
            ? await searchArchiveChinese(term, 30)
            : await fetchArchiveChineseTrending(28);
          if (reqId !== searchReqIdRef.current) return;
          setResults(data);
          setHasSearched(Boolean(term.trim()));
        } else if (targetProvider === 'audius') {
          const data = term.trim()
            ? await searchAudius(term, 25)
            : await fetchAudiusTrending(24);
          if (reqId !== searchReqIdRef.current) return;
          setResults(data);
          setHasSearched(Boolean(term.trim()));
        } else if (targetProvider === 'jamendo') {
          const data = term.trim()
            ? await searchJamendo(term, 25)
            : await fetchJamendoTrending(24);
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

  // Switch automatically to local library if user goes offline with no online results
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
    if (next === 'local') {
      setIsLoading(false);
      return;
    }
    setResults([]);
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
                ? '搜索仓库预存、已收藏与本地音乐…'
                : provider === 'archive'
                  ? '搜索华语歌手或歌名（支持简繁 · 完整 MP3）…'
                  : provider === 'jamendo'
                    ? '搜索免费完整曲目（Jamendo 曲库）…'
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
                if (provider === 'archive' || provider === 'audius' || provider === 'jamendo') {
                  void runSearch('', provider);
                }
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
          aria-selected={provider === 'local'}
          className={`segment-btn ${provider === 'local' ? 'active' : ''}`}
          onClick={() => handleProviderChange('local')}
        >
          <Disc3 size={14} />
          本地
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={provider === 'archive'}
          className={`segment-btn ${provider === 'archive' ? 'active' : ''}`}
          onClick={() => handleProviderChange('archive')}
        >
          <Music2 size={14} />
          华语
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={provider === 'audius'}
          className={`segment-btn ${provider === 'audius' ? 'active' : ''}`}
          onClick={() => handleProviderChange('audius')}
        >
          <Sparkles size={14} />
          Audius
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={provider === 'jamendo'}
          className={`segment-btn ${provider === 'jamendo' ? 'active' : ''}`}
          onClick={() => handleProviderChange('jamendo')}
        >
          <Headphones size={14} />
          Jamendo
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={provider === 'itunes'}
          className={`segment-btn ${provider === 'itunes' ? 'active' : ''}`}
          onClick={() => handleProviderChange('itunes')}
        >
          <Radio size={14} />
          iTunes(30s)
        </button>
      </div>

      {!isOnline && provider !== 'local' && (
        <div className="pwa-banner" style={{ margin: 0 }}>
          <div className="pwa-banner-text">
            <strong>
              <WifiOff size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              当前网络已断开
            </strong>
            <span>在线搜索需要网络，您可以直接切换到本地已存曲库或离线缓存畅听已保存歌曲。</span>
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
              ? '本地与仓库预存曲库'
              : provider === 'archive'
                ? hasSearched && query.trim()
                  ? `华语档案搜索：${query}`
                  : '华语经典完整曲库'
                : provider === 'jamendo'
                  ? hasSearched && query.trim()
                    ? `Jamendo 搜索：${query}`
                    : 'Jamendo 热门完整曲目'
                  : provider === 'itunes'
                    ? query.trim()
                      ? `iTunes 搜索：${query}`
                      : 'iTunes 主流曲库试听'
                    : hasSearched && query.trim()
                      ? `Audius 搜索：${query}`
                      : 'Audius 热门完整曲目'}
          </h2>
          <div className="section-meta">
            {provider === 'local'
              ? '优先展示 GitHub 仓库 public/music/ 预存歌曲、本地导入文件及已收藏/缓存曲目'
              : provider === 'archive'
                ? 'Internet Archive 开放公共华语曲库 · 免费完整 MP3，支持简繁搜索与离线缓存'
                : provider === 'jamendo'
                  ? 'Creative Commons 免版权完整 MP3 曲库 · 支持直接播放与下载离线缓存'
                  : provider === 'audius'
                    ? '免费开放完整音频 · 点击右侧下载图标即可缓存到 App 离线播放'
                    : '涵盖主流华语与欧美曲库（30 秒高质量试听片段，同样支持离线缓存）'}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {provider === 'local' && uncachedRepoCount > 0 && (
            <button
              type="button"
              className="btn-secondary offline-accent"
              disabled={isBatchDownloading}
              onClick={() => void downloadAllRepoTracks()}
            >
              {isBatchDownloading ? (
                <Loader2 size={14} className="spinner" />
              ) : (
                <DownloadCloud size={14} />
              )}
              缓存仓库曲目 ({uncachedRepoCount})
            </button>
          )}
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
          <p>
            正在连接{' '}
            {provider === 'archive'
              ? '华语档案 (Archive.org)'
              : provider === 'audius'
                ? 'Audius'
                : provider === 'jamendo'
                  ? 'Jamendo'
                  : 'iTunes'}{' '}
            曲库，请稍候
          </p>
        </div>
      ) : displayedTracks.length === 0 ? (
        <div className="empty-state">
          <Disc3 size={30} />
          <h3>
            {provider === 'local' ? '本地已存曲库暂时为空' : '没有找到匹配的曲目'}
          </h3>
          <p>
            {provider === 'local'
              ? '你可以把 MP3/M4A/FLAC 音频直接放入 GitHub 仓库的 public/music/ 目录推送上线，或切换上方 华语 / Audius / Jamendo / iTunes 搜索并收藏下载。'
              : '换个关键词试试，或点击上方推荐标签探索新音乐。'}
          </p>
          {provider === 'local' && (
            <div className="hero-actions" style={{ marginTop: 6 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleProviderChange('archive')}
              >
                <Music2 size={15} />
                逛逛 华语完整曲库
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleProviderChange('jamendo')}
              >
                <Headphones size={15} />
                逛逛 Jamendo 热门
              </button>
            </div>
          )}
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
