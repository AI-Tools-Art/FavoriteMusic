import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  DownloadProgress,
  FavoriteFolder,
  FavoriteFolderId,
  PlayMode,
  StorageStats,
  Track,
} from '../types/music';
import {
  clearOnlineAudioCache,
  deleteAudioBlob,
  deleteTrackRecord,
  getAllFavoriteFolders,
  getAllTracks,
  getArtworkBlob,
  getAudioBlob,
  getStorageStats,
  requestPersistentStorage,
  saveFavoriteFolders,
  upsertTrack,
} from '../services/db';
import {
  assignTrackToFolder,
  createDefaultFavoriteFolders,
  DEFAULT_FAVORITE_FOLDER_ID,
  getFolderTracks,
  getTrackFolderId,
  normalizeFavoriteFolders,
  removeTrackFromFolders,
  renameFavoriteFolder,
  reorderTrackInFolder,
} from '../services/favoriteFolders';
import {
  cancelTrackDownload,
  downloadTrackToCache,
} from '../services/downloadManager';
import {
  createDirectUrlTrack,
  fetchRepoPreloadedTracks,
  importLocalAudioFiles,
} from '../services/musicProviders';
import {
  cyclePlayMode,
  getNextTrackIndex,
  getPrevTrackIndex,
  PLAY_MODE_LABELS,
} from '../services/playbackLogic';
import { invalidateArtworkCache } from '../hooks/useTrackArtwork';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface MusicContextValue {
  // Library
  libraryTracks: Track[];
  repoTracks: Track[];
  favoriteTracks: Track[];
  favoriteFolders: FavoriteFolder[];
  favoriteFolderTracksMap: Record<FavoriteFolderId, Track[]>;
  getTrackFolder: (trackId: string) => FavoriteFolder | null;
  favoritePickerTrack: Track | null;
  openFavoritePicker: (track: Track) => void;
  closeFavoritePicker: () => void;
  saveFavoriteToFolder: (track: Track, folderId: FavoriteFolderId) => Promise<void>;
  removeFavorite: (track: Track) => Promise<void>;
  renameFolder: (folderId: FavoriteFolderId, newName: string) => Promise<void>;
  reorderFolderTracks: (
    folderId: FavoriteFolderId,
    fromIndex: number,
    toIndex: number,
  ) => Promise<void>;
  playFolderTracks: (
    folderId: FavoriteFolderId,
    mode: 'sequential' | 'shuffle',
    customTracks?: Track[],
  ) => Promise<void>;
  cachedTracks: Track[];
  storageStats: StorageStats;
  isLibraryLoaded: boolean;
  mergeWithLibrary: (tracks: Track[]) => Track[];
  toggleFavorite: (track: Track) => Promise<void>;
  downloadTrack: (track: Track) => Promise<boolean>;
  cancelDownload: (trackId: string) => void;
  downloadAllFavorites: (subset?: Track[]) => Promise<void>;
  downloadAllRepoTracks: () => Promise<void>;
  removeCachedAudio: (trackId: string) => Promise<void>;
  deleteTrackCompletely: (trackId: string) => Promise<void>;
  clearDownloadedCache: () => Promise<void>;
  importFiles: (files: FileList | File[], addToFavorites?: boolean) => Promise<Track[]>;
  addDirectUrl: (input: {
    url: string;
    title?: string;
    artist?: string;
    artworkUrl?: string;
    addToFavorites?: boolean;
    autoCache?: boolean;
  }) => Promise<Track>;
  requestPersist: () => Promise<boolean>;
  downloads: Record<string, DownloadProgress>;
  isBatchDownloading: boolean;

  // Player
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  isPlayingFromCache: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playMode: PlayMode;
  playbackError: string | null;
  isFullPlayerOpen: boolean;
  isQueueOpen: boolean;
  setFullPlayerOpen: (open: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  playTrack: (track: Track, list?: Track[]) => Promise<void>;
  playQueueAt: (index: number) => Promise<void>;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  togglePlayPause: () => Promise<void>;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  setPlayMode: (mode: PlayMode, silent?: boolean) => void;
  cycleMode: () => void;
  closePlayer: () => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const MusicContext = createContext<MusicContextValue | null>(null);

const MODE_STORAGE_KEY = 'fm_play_mode';
const VOL_STORAGE_KEY = 'fm_volume';
const LAST_QUEUE_KEY = 'fm_last_queue_v1';

function readInitialPlayMode(): PlayMode {
  try {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    if (
      saved === 'sequential' ||
      saved === 'repeat-one' ||
      saved === 'repeat-all' ||
      saved === 'shuffle'
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'sequential';
}

function readInitialVolume(): number {
  try {
    const saved = Number(localStorage.getItem(VOL_STORAGE_KEY));
    if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved;
  } catch {
    // ignore
  }
  return 0.9;
}

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [libraryMap, setLibraryMap] = useState<Map<string, Track>>(new Map());
  const [favoriteFolders, setFavoriteFolders] = useState<FavoriteFolder[]>(
    createDefaultFavoriteFolders,
  );
  const [favoritePickerTrack, setFavoritePickerTrack] = useState<Track | null>(null);
  const [rawRepoTracks, setRawRepoTracks] = useState<Track[]>([]);
  const [isLibraryLoaded, setIsLibraryLoaded] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageStats>({
    cachedCount: 0,
    cachedBytes: 0,
    quotaBytes: 0,
    usageBytes: 0,
    isPersisted: false,
  });
  const [downloads, setDownloads] = useState<Record<string, DownloadProgress>>({});
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);

  // Player state
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [isPlayingFromCache, setIsPlayingFromCache] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(readInitialVolume);
  const [playMode, setPlayModeState] = useState<PlayMode>(readInitialPlayMode);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isFullPlayerOpen, setFullPlayerOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const activeMediaArtUrlRef = useRef<string | null>(null);
  const queueRef = useRef<Track[]>(queue);
  const currentIndexRef = useRef<number>(currentIndex);
  const playModeRef = useRef<PlayMode>(playMode);
  const loadRequestIdRef = useRef<number>(0);

  queueRef.current = queue;
  currentIndexRef.current = currentIndex;
  playModeRef.current = playMode;

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3400);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshStats = useCallback(async () => {
    const stats = await getStorageStats();
    setStorageStats(stats);
  }, []);

  const favoriteFoldersRef = useRef<FavoriteFolder[]>(favoriteFolders);
  favoriteFoldersRef.current = favoriteFolders;

  const refreshLibrary = useCallback(async () => {
    const [all, storedFolders] = await Promise.all([
      getAllTracks(),
      getAllFavoriteFolders(),
    ]);
    const map = new Map<string, Track>();
    for (const track of all) {
      map.set(track.id, track);
    }

    const favTracks = all.filter((t) => t.isFavorite);
    const normalizedFolders = normalizeFavoriteFolders(storedFolders, favTracks);

    const storedById = new Map(storedFolders.map((f) => [f.id, f]));
    const foldersChanged =
      storedFolders.length !== normalizedFolders.length ||
      normalizedFolders.some((f) => {
        const prev = storedById.get(f.id);
        if (!prev || prev.name !== f.name || prev.trackIds.length !== f.trackIds.length) {
          return true;
        }
        return prev.trackIds.some((id, idx) => id !== f.trackIds[idx]);
      });

    if (foldersChanged) {
      await saveFavoriteFolders(normalizedFolders);
    }

    setLibraryMap(map);
    setFavoriteFolders(normalizedFolders);
    favoriteFoldersRef.current = normalizedFolders;
    setQueue((prev) =>
      prev.map((qTrack) => {
        const latest = map.get(qTrack.id);
        return latest ? { ...qTrack, ...latest } : { ...qTrack, isFavorite: false, isCached: false };
      }),
    );
    await refreshStats();
    return map;
  }, [refreshStats]);

  // Initial load from IndexedDB + GitHub repo preloaded catalog + restore last queue
  useEffect(() => {
    let active = true;
    void (async () => {
      const [map, repoList] = await Promise.all([
        refreshLibrary(),
        fetchRepoPreloadedTracks(),
      ]);
      if (!active) return;

      setRawRepoTracks(repoList);

      try {
        const raw = localStorage.getItem(LAST_QUEUE_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as { queue: Track[]; currentIndex: number };
          if (Array.isArray(saved.queue) && saved.queue.length > 0) {
            const repoMap = new Map(repoList.map((r) => [r.id, r]));
            const synced = saved.queue.map((t) => {
              const lib = map.get(t.id);
              const repo = repoMap.get(t.id);
              return lib ? { ...(repo ?? {}), ...t, ...lib } : repo ?? t;
            });
            const idx = Math.min(
              Math.max(0, saved.currentIndex ?? 0),
              synced.length - 1,
            );
            setQueue(synced);
            setCurrentIndex(idx);
            setDuration(synced[idx]?.duration || 0);
          }
        }
      } catch {
        // ignore corrupted saved queue
      }

      setIsLibraryLoaded(true);
    })();

    return () => {
      active = false;
    };
  }, [refreshLibrary]);

  // Persist queue snapshot so reopening PWA restores last track
  useEffect(() => {
    if (!isLibraryLoaded) return;
    try {
      if (queue.length > 0 && currentIndex >= 0) {
        const compact = queue.slice(0, 100);
        localStorage.setItem(
          LAST_QUEUE_KEY,
          JSON.stringify({
            queue: compact,
            currentIndex: Math.min(currentIndex, compact.length - 1),
          }),
        );
      } else {
        localStorage.removeItem(LAST_QUEUE_KEY);
      }
    } catch {
      // ignore quota
    }
  }, [queue, currentIndex, isLibraryLoaded]);

  const currentTrack = useMemo(() => {
    if (currentIndex < 0 || currentIndex >= queue.length) return null;
    const t = queue[currentIndex];
    return libraryMap.get(t.id) ?? t;
  }, [queue, currentIndex, libraryMap]);

  // Sync audio.loop for reliable background/lock-screen single-track loop
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = playMode === 'repeat-one';
    }
    try {
      localStorage.setItem(MODE_STORAGE_KEY, playMode);
    } catch {
      // ignore
    }
  }, [playMode]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
    try {
      localStorage.setItem(VOL_STORAGE_KEY, String(volume));
    } catch {
      // ignore
    }
  }, [volume]);

  const updateMediaSession = useCallback(async (track: Track) => {
    if (!('mediaSession' in navigator)) return;
    try {
      if (activeMediaArtUrlRef.current) {
        URL.revokeObjectURL(activeMediaArtUrlRef.current);
        activeMediaArtUrlRef.current = null;
      }

      let artSrc = track.artworkUrl || `${import.meta.env.BASE_URL}pwa-512x512.png`;
      const cachedArt = await getArtworkBlob(track.id);
      if (cachedArt?.blob) {
        artSrc = URL.createObjectURL(cachedArt.blob);
        activeMediaArtUrlRef.current = artSrc;
      }

      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'FavoriteMusic',
        artwork: [{ src: artSrc, sizes: '512x512', type: 'image/png' }],
      });
    } catch {
      // MediaSession not supported or failed silently
    }
  }, []);

  const loadAndPlayTrack = useCallback(
    async (track: Track, autoPlay = true) => {
      const audio = audioRef.current;
      if (!audio) return;

      const reqId = ++loadRequestIdRef.current;
      setIsLoadingAudio(true);
      setPlaybackError(null);
      setCurrentTime(0);
      setDuration(track.duration || 0);

      // Revoke previous object URL cleanly
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }

      try {
        // 1. Offline-first: ALWAYS check local IndexedDB cache first!
        const cachedBlob = await getAudioBlob(track.id);
        if (reqId !== loadRequestIdRef.current) return;

        let src: string;
        if (cachedBlob?.blob) {
          src = URL.createObjectURL(cachedBlob.blob);
          activeObjectUrlRef.current = src;
          setIsPlayingFromCache(true);
        } else if (track.streamUrl) {
          if (!navigator.onLine) {
            setIsLoadingAudio(false);
            setIsPlaying(false);
            setIsPlayingFromCache(false);
            const msg = '当前处于离线状态，该曲目尚未下载缓存';
            setPlaybackError(msg);
            pushToast(msg, 'error');
            return;
          }
          src = track.streamUrl;
          setIsPlayingFromCache(false);
        } else {
          setIsLoadingAudio(false);
          setIsPlaying(false);
          const msg = '本地音频缓存已不存在，请重新导入';
          setPlaybackError(msg);
          pushToast(msg, 'error');
          return;
        }

        audio.loop = playModeRef.current === 'repeat-one';
        audio.src = src;
        audio.load();
        void updateMediaSession(track);

        if (autoPlay) {
          await audio.play();
          if (reqId === loadRequestIdRef.current) {
            setIsPlaying(true);
            setIsLoadingAudio(false);
          }
        } else {
          setIsLoadingAudio(false);
        }
      } catch (err) {
        if (reqId !== loadRequestIdRef.current) return;
        setIsLoadingAudio(false);
        setIsPlaying(false);
        const name = (err as Error)?.name;
        if (name === 'NotAllowedError') {
          setPlaybackError('浏览器拦截了自动播放，请点击播放按钮继续');
        } else {
          const msg =
            track.source === 'audius'
              ? '该曲目节点暂时受限或无法播放，请尝试其他曲目'
              : '音频加载失败，请检查网络或先缓存到本地';
          setPlaybackError(msg);
          pushToast(msg, 'error');
        }
      }
    },
    [pushToast, updateMediaSession],
  );

  const playQueueAt = useCallback(
    async (index: number) => {
      const list = queueRef.current;
      if (index < 0 || index >= list.length) return;
      setCurrentIndex(index);
      currentIndexRef.current = index;
      const target = list[index];
      await loadAndPlayTrack(target, true);
    },
    [loadAndPlayTrack],
  );

  const nextTrack = useCallback(async () => {
    const list = queueRef.current;
    if (list.length === 0) return;

    // If offline, try to find next cached track cleanly
    if (!navigator.onLine) {
      for (let step = 1; step <= list.length; step++) {
        const candidateIdx = (currentIndexRef.current + step) % list.length;
        const candidate = list[candidateIdx];
        const latest = libraryMap.get(candidate.id) ?? candidate;
        if (latest.isCached) {
          await playQueueAt(candidateIdx);
          return;
        }
      }
      pushToast('当前离线，队列中没有已缓存的其他歌曲', 'error');
      return;
    }

    const nextIdx = getNextTrackIndex(
      list.length,
      currentIndexRef.current,
      playModeRef.current,
      'manual-next',
    );
    if (nextIdx !== null) {
      await playQueueAt(nextIdx);
    }
  }, [libraryMap, playQueueAt, pushToast]);

  const prevTrack = useCallback(async () => {
    const audio = audioRef.current;
    // Standard music player UX: if past 4 seconds, restart current song first
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const list = queueRef.current;
    if (list.length === 0) return;
    const prevIdx = getPrevTrackIndex(
      list.length,
      currentIndexRef.current,
      playModeRef.current,
    );
    if (prevIdx !== null) {
      await playQueueAt(prevIdx);
    }
  }, [playQueueAt]);

  // Create and wire singleton HTMLAudioElement
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = volume;
    audio.loop = playModeRef.current === 'repeat-one';
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
      if ('mediaSession' in navigator && Number.isFinite(audio.duration) && audio.duration > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: audio.duration,
            playbackRate: audio.playbackRate || 1,
            position: Math.min(audio.currentTime, audio.duration),
          });
        } catch {
          // ignore
        }
      }
    };

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      setIsLoadingAudio(false);
    };

    const handleCanPlay = () => {
      setIsLoadingAudio(false);
    };

    const handlePlay = () => {
      setIsPlaying(true);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    };

    const handlePause = () => {
      setIsPlaying(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    };

    const handleWaiting = () => {
      setIsLoadingAudio(true);
    };

    const handleEnded = () => {
      const list = queueRef.current;
      const mode = playModeRef.current;
      const idx = currentIndexRef.current;

      if (mode === 'repeat-one') {
        audio.currentTime = 0;
        void audio.play();
        return;
      }

      const nextIdx = getNextTrackIndex(list.length, idx, mode, 'ended');
      if (nextIdx === null) {
        // Sequential playback reached end of queue
        setIsPlaying(false);
        return;
      }

      setCurrentIndex(nextIdx);
      currentIndexRef.current = nextIdx;
      void loadAndPlayTrack(list[nextIdx], true);
    };

    const handleError = () => {
      setIsLoadingAudio(false);
      setIsPlaying(false);
      if (audio.src) {
        setPlaybackError('音频播放出错，该音源可能暂时不可用');
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      if (activeMediaArtUrlRef.current) {
        URL.revokeObjectURL(activeMediaArtUrlRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wire Media Session action handlers
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler('play', () => {
        void audioRef.current?.play();
      });
      ms.setActionHandler('pause', () => {
        audioRef.current?.pause();
      });
      ms.setActionHandler('nexttrack', () => {
        void nextTrack();
      });
      ms.setActionHandler('previoustrack', () => {
        void prevTrack();
      });
      ms.setActionHandler('seekto', (details) => {
        if (audioRef.current && typeof details.seekTime === 'number') {
          audioRef.current.currentTime = details.seekTime;
          setCurrentTime(details.seekTime);
        }
      });
    } catch {
      // ignore unsupported handlers
    }
  }, [nextTrack, prevTrack]);

  const playTrack = useCallback(
    async (track: Track, list?: Track[]) => {
      const syncedTrack = libraryMap.get(track.id) ?? track;
      if (list && list.length > 0) {
        const syncedList = list.map((item) => libraryMap.get(item.id) ?? item);
        let idx = syncedList.findIndex((item) => item.id === syncedTrack.id);
        if (idx === -1) {
          syncedList.unshift(syncedTrack);
          idx = 0;
        }
        setQueue(syncedList);
        queueRef.current = syncedList;
        setCurrentIndex(idx);
        currentIndexRef.current = idx;
        await loadAndPlayTrack(syncedList[idx], true);
        return;
      }

      const existingIdx = queueRef.current.findIndex((item) => item.id === syncedTrack.id);
      if (existingIdx !== -1) {
        // Toggle play/pause if clicking currently active loaded track
        if (existingIdx === currentIndexRef.current && audioRef.current?.src) {
          if (audioRef.current.paused) {
            await audioRef.current.play();
          } else {
            audioRef.current.pause();
          }
          return;
        }
        setCurrentIndex(existingIdx);
        currentIndexRef.current = existingIdx;
        await loadAndPlayTrack(queueRef.current[existingIdx], true);
      } else {
        const nextQueue = [syncedTrack, ...queueRef.current];
        setQueue(nextQueue);
        queueRef.current = nextQueue;
        setCurrentIndex(0);
        currentIndexRef.current = 0;
        await loadAndPlayTrack(syncedTrack, true);
      }
    },
    [libraryMap, loadAndPlayTrack],
  );

  const addToQueue = useCallback(
    (track: Track) => {
      const synced = libraryMap.get(track.id) ?? track;
      setQueue((prev) => {
        if (prev.some((t) => t.id === synced.id)) {
          pushToast(`《${synced.title}》已在播放队列中`, 'info');
          return prev;
        }
        pushToast(`已将《${synced.title}》加入播放队列`, 'success');
        return [...prev, synced];
      });
    },
    [libraryMap, pushToast],
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = prev.filter((_, i) => i !== index);
      if (index < currentIndexRef.current) {
        const updatedIdx = currentIndexRef.current - 1;
        setCurrentIndex(updatedIdx);
        currentIndexRef.current = updatedIdx;
      } else if (index === currentIndexRef.current) {
        if (next.length === 0) {
          audioRef.current?.pause();
          setCurrentIndex(-1);
          currentIndexRef.current = -1;
        } else {
          const nextIdx = Math.min(index, next.length - 1);
          setCurrentIndex(nextIdx);
          currentIndexRef.current = nextIdx;
          void loadAndPlayTrack(next[nextIdx], false);
        }
      }
      return next;
    });
  }, [loadAndPlayTrack]);

  const togglePlayPause = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!currentTrack) return;

    if (!audio.src) {
      await loadAndPlayTrack(currentTrack, true);
      return;
    }

    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        await loadAndPlayTrack(currentTrack, true);
      }
    } else {
      audio.pause();
    }
  }, [currentTrack, loadAndPlayTrack]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(seconds, audio.duration || seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
  }, []);

  const setPlayMode = useCallback(
    (mode: PlayMode, silent = false) => {
      setPlayModeState(mode);
      playModeRef.current = mode;
      if (!silent) {
        pushToast(`已切换为：${PLAY_MODE_LABELS[mode].label}`, 'info');
      }
    },
    [pushToast],
  );

  const cycleMode = useCallback(() => {
    const next = cyclePlayMode(playModeRef.current);
    setPlayMode(next);
  }, [setPlayMode]);

  const closePlayer = useCallback(() => {
    loadRequestIdRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    if (activeMediaArtUrlRef.current) {
      URL.revokeObjectURL(activeMediaArtUrlRef.current);
      activeMediaArtUrlRef.current = null;
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // ignore
      }
    }
    setIsPlaying(false);
    setIsLoadingAudio(false);
    setIsPlayingFromCache(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(null);
    setFullPlayerOpen(false);
    setQueueOpen(false);
    setQueue([]);
    queueRef.current = [];
    setCurrentIndex(-1);
    currentIndexRef.current = -1;
    try {
      localStorage.removeItem(LAST_QUEUE_KEY);
    } catch {
      // ignore
    }
  }, []);

  // Library actions
  const mergeWithLibrary = useCallback(
    (tracks: Track[]) =>
      tracks.map((track) => {
        const saved = libraryMap.get(track.id);
        if (!saved) return track;
        return {
          ...track,
          isFavorite: saved.isFavorite,
          favoriteAddedAt: saved.favoriteAddedAt,
          isCached: saved.isCached,
          cachedAt: saved.cachedAt,
          cachedSize: saved.cachedSize,
          mimeType: saved.mimeType,
        };
      }),
    [libraryMap],
  );

  const openFavoritePicker = useCallback(
    (track: Track) => {
      const synced = libraryMap.get(track.id) ?? track;
      setFavoritePickerTrack(synced);
    },
    [libraryMap],
  );

  const closeFavoritePicker = useCallback(() => {
    setFavoritePickerTrack(null);
  }, []);

  const saveFavoriteToFolder = useCallback(
    async (track: Track, folderId: FavoriteFolderId) => {
      const existing = libraryMap.get(track.id);
      const wasFavorite = Boolean(existing?.isFavorite ?? track.isFavorite);
      const prevFolderId = getTrackFolderId(favoriteFoldersRef.current, track.id);

      const updated: Track = {
        ...(existing ?? track),
        ...track,
        isFavorite: true,
        favoriteAddedAt: existing?.favoriteAddedAt ?? Date.now(),
        isCached: existing?.isCached ?? track.isCached,
        cachedAt: existing?.cachedAt ?? track.cachedAt,
        cachedSize: existing?.cachedSize ?? track.cachedSize,
      };
      await upsertTrack(updated);

      const nextFolders = assignTrackToFolder(
        favoriteFoldersRef.current,
        updated.id,
        folderId,
      );
      await saveFavoriteFolders(nextFolders);
      setFavoriteFolders(nextFolders);
      favoriteFoldersRef.current = nextFolders;

      const folderName =
        nextFolders.find((f) => f.id === folderId)?.name ?? '心动';
      if (wasFavorite && prevFolderId && prevFolderId !== folderId) {
        pushToast(`已将《${updated.title}》移动至「${folderName}」`, 'success');
      } else {
        pushToast(`已收藏《${updated.title}》到「${folderName}」`, 'success');
      }

      setFavoritePickerTrack(null);
      await refreshLibrary();
    },
    [libraryMap, pushToast, refreshLibrary],
  );

  const removeFavorite = useCallback(
    async (track: Track) => {
      const existing = libraryMap.get(track.id);
      if (existing) {
        if (existing.isCached) {
          await upsertTrack({
            ...existing,
            isFavorite: false,
            favoriteAddedAt: undefined,
          });
        } else {
          await deleteTrackRecord(existing.id);
        }
      }

      const nextFolders = removeTrackFromFolders(
        favoriteFoldersRef.current,
        track.id,
      );
      await saveFavoriteFolders(nextFolders);
      setFavoriteFolders(nextFolders);
      favoriteFoldersRef.current = nextFolders;

      pushToast(`已从最爱移除《${track.title}》`, 'info');
      setFavoritePickerTrack(null);
      await refreshLibrary();
    },
    [libraryMap, pushToast, refreshLibrary],
  );

  const toggleFavorite = useCallback(
    async (track: Track) => {
      openFavoritePicker(track);
    },
    [openFavoritePicker],
  );

  const renameFolder = useCallback(
    async (folderId: FavoriteFolderId, newName: string) => {
      const nextFolders = renameFavoriteFolder(
        favoriteFoldersRef.current,
        folderId,
        newName,
      );
      await saveFavoriteFolders(nextFolders);
      setFavoriteFolders(nextFolders);
      favoriteFoldersRef.current = nextFolders;
      const updatedName =
        nextFolders.find((f) => f.id === folderId)?.name ?? newName;
      pushToast(`目录名称已更新为「${updatedName}」`, 'success');
    },
    [pushToast],
  );

  const reorderFolderTracks = useCallback(
    async (folderId: FavoriteFolderId, fromIndex: number, toIndex: number) => {
      const nextFolders = reorderTrackInFolder(
        favoriteFoldersRef.current,
        folderId,
        fromIndex,
        toIndex,
      );
      await saveFavoriteFolders(nextFolders);
      setFavoriteFolders(nextFolders);
      favoriteFoldersRef.current = nextFolders;

      // If the active playback queue matches this folder's tracks, keep queue order in sync
      const updatedFolder = nextFolders.find((f) => f.id === folderId);
      const curQueue = queueRef.current;
      if (
        updatedFolder &&
        curQueue.length > 0 &&
        curQueue.length === updatedFolder.trackIds.length
      ) {
        const idSet = new Set(updatedFolder.trackIds);
        if (curQueue.every((t) => idSet.has(t.id))) {
          const queueById = new Map(curQueue.map((t) => [t.id, t]));
          const activeTrackId = curQueue[currentIndexRef.current]?.id;
          const reorderedQueue = updatedFolder.trackIds
            .map((id) => queueById.get(id))
            .filter((t): t is Track => Boolean(t));
          if (reorderedQueue.length === curQueue.length) {
            setQueue(reorderedQueue);
            queueRef.current = reorderedQueue;
            if (activeTrackId) {
              const nextIdx = reorderedQueue.findIndex((t) => t.id === activeTrackId);
              if (nextIdx !== -1) {
                setCurrentIndex(nextIdx);
                currentIndexRef.current = nextIdx;
              }
            }
          }
        }
      }
    },
    [],
  );

  const downloadTrack = useCallback(
    async (track: Track): Promise<boolean> => {
      const existing = libraryMap.get(track.id);
      if (existing?.isCached) {
        pushToast(`《${track.title}》已在本地缓存中`, 'info');
        return true;
      }

      try {
        const saved = await downloadTrackToCache(existing ?? track, (progress) => {
          setDownloads((prev) => ({ ...prev, [track.id]: progress }));
        });
        invalidateArtworkCache(track.id);
        setDownloads((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
        await refreshLibrary();
        pushToast(`《${saved.title}》已缓存至 App，离线可直接播放`, 'success');
        return true;
      } catch (err) {
        setDownloads((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
        const msg = (err as Error).message || '下载失败';
        if (msg !== '已取消下载') {
          pushToast(`下载失败：${msg}`, 'error');
        } else {
          pushToast('已取消下载', 'info');
        }
        return false;
      }
    },
    [libraryMap, pushToast, refreshLibrary],
  );

  const cancelDownload = useCallback((trackId: string) => {
    cancelTrackDownload(trackId);
    setDownloads((prev) => {
      const next = { ...prev };
      delete next[trackId];
      return next;
    });
  }, []);

  const favoriteFolderTracksMap = useMemo(() => {
    const result = {} as Record<FavoriteFolderId, Track[]>;
    for (const folder of favoriteFolders) {
      result[folder.id] = getFolderTracks(folder, libraryMap);
    }
    return result;
  }, [favoriteFolders, libraryMap]);

  const getTrackFolder = useCallback(
    (trackId: string): FavoriteFolder | null => {
      const folderId = getTrackFolderId(favoriteFolders, trackId);
      if (!folderId) return null;
      return favoriteFolders.find((f) => f.id === folderId) ?? null;
    },
    [favoriteFolders],
  );

  const playFolderTracks = useCallback(
    async (
      folderId: FavoriteFolderId,
      mode: 'sequential' | 'shuffle',
      customTracks?: Track[],
    ) => {
      const list = customTracks ?? favoriteFolderTracksMap[folderId] ?? [];
      if (list.length === 0) return;

      const folderName =
        favoriteFoldersRef.current.find((f) => f.id === folderId)?.name ?? '最爱';
      setPlayMode(mode, true);

      const startIdx =
        mode === 'shuffle' && list.length > 1
          ? Math.floor(Math.random() * list.length)
          : 0;

      pushToast(
        mode === 'shuffle'
          ? `正在随机播放「${folderName}」(${list.length} 首)`
          : `正在顺序播放「${folderName}」(${list.length} 首)`,
        'info',
      );
      await playTrack(list[startIdx], list);
    },
    [favoriteFolderTracksMap, playTrack, pushToast, setPlayMode],
  );

  const favoriteTracks = useMemo(
    () =>
      Array.from(libraryMap.values())
        .filter((t) => t.isFavorite)
        .sort((a, b) => (b.favoriteAddedAt ?? b.addedAt) - (a.favoriteAddedAt ?? a.addedAt)),
    [libraryMap],
  );

  const cachedTracks = useMemo(
    () =>
      Array.from(libraryMap.values())
        .filter((t) => t.isCached)
        .sort((a, b) => (b.cachedAt ?? b.addedAt) - (a.cachedAt ?? a.addedAt)),
    [libraryMap],
  );

  const repoTracks = useMemo(
    () =>
      rawRepoTracks.map((track) => {
        const saved = libraryMap.get(track.id);
        if (!saved) return track;
        return {
          ...track,
          isFavorite: saved.isFavorite,
          favoriteAddedAt: saved.favoriteAddedAt,
          isCached: saved.isCached,
          cachedAt: saved.cachedAt,
          cachedSize: saved.cachedSize,
          mimeType: saved.mimeType,
        };
      }),
    [rawRepoTracks, libraryMap],
  );

  const libraryTracks = useMemo(() => {
    const seen = new Set<string>();
    const combined: Track[] = [];
    // Show GitHub repo preloaded songs first, followed by local/saved library tracks
    for (const r of repoTracks) {
      seen.add(r.id);
      combined.push(r);
    }
    const savedSorted = Array.from(libraryMap.values()).sort(
      (a, b) => b.addedAt - a.addedAt,
    );
    for (const s of savedSorted) {
      if (!seen.has(s.id)) {
        combined.push(s);
      }
    }
    return combined;
  }, [repoTracks, libraryMap]);

  const downloadAllRepoTracks = useCallback(async () => {
    const targets = repoTracks.filter((t) => !t.isCached && Boolean(t.streamUrl));
    if (targets.length === 0) {
      pushToast('所有仓库预存曲目均已离线缓存', 'info');
      return;
    }
    if (!navigator.onLine) {
      pushToast('当前离线，联网后即可一键缓存仓库曲目', 'error');
      return;
    }

    setIsBatchDownloading(true);
    let okCount = 0;
    let failCount = 0;
    const pool = [...targets];
    const worker = async () => {
      while (pool.length > 0) {
        const item = pool.shift();
        if (!item) break;
        const ok = await downloadTrack(item);
        if (ok) okCount += 1;
        else failCount += 1;
      }
    };
    await Promise.all([worker(), worker()]);
    setIsBatchDownloading(false);
    pushToast(
      failCount === 0
        ? `已将全部 ${okCount} 首仓库曲目缓存至本机离线曲库`
        : `已缓存 ${okCount} 首，${failCount} 首失败`,
      failCount === 0 ? 'success' : 'info',
    );
  }, [repoTracks, downloadTrack, pushToast]);

  const downloadAllFavorites = useCallback(
    async (subset?: Track[]) => {
      const sourceList = subset ?? favoriteTracks;
      const targets = sourceList.filter((t) => !t.isCached && Boolean(t.streamUrl));
      if (targets.length === 0) {
        pushToast('当前歌曲均已完成离线缓存', 'info');
        return;
      }
      if (!navigator.onLine) {
        pushToast('当前离线，联网后即可一键缓存歌单', 'error');
        return;
      }

      setIsBatchDownloading(true);
      let okCount = 0;
      let failCount = 0;

      // Run with concurrency 2 for mobile stability
      const pool = [...targets];
      const worker = async () => {
        while (pool.length > 0) {
          const item = pool.shift();
          if (!item) break;
          const ok = await downloadTrack(item);
          if (ok) okCount += 1;
          else failCount += 1;
        }
      };

      await Promise.all([worker(), worker()]);
      setIsBatchDownloading(false);
      pushToast(
        failCount === 0
          ? `全部 ${okCount} 首曲目已完成离线缓存`
          : `已缓存 ${okCount} 首，${failCount} 首因音源限制失败`,
        failCount === 0 ? 'success' : 'info',
      );
    },
    [favoriteTracks, downloadTrack, pushToast],
  );

  const removeCachedAudio = useCallback(
    async (trackId: string) => {
      await deleteAudioBlob(trackId);
      invalidateArtworkCache(trackId);
      await refreshLibrary();
      pushToast('已清除该曲目的本地音频缓存', 'info');
    },
    [pushToast, refreshLibrary],
  );

  const deleteTrackCompletely = useCallback(
    async (trackId: string) => {
      await deleteTrackRecord(trackId);
      invalidateArtworkCache(trackId);
      await refreshLibrary();
      pushToast('已彻底移除该曲目及其本地缓存', 'info');
    },
    [pushToast, refreshLibrary],
  );

  const clearDownloadedCache = useCallback(async () => {
    await clearOnlineAudioCache();
    await refreshLibrary();
    pushToast('已清空所有在线下载缓存（本地导入文件已保留）', 'info');
  }, [pushToast, refreshLibrary]);

  const importFiles = useCallback(
    async (files: FileList | File[], addToFavorites = true) => {
      const imported = await importLocalAudioFiles(files, addToFavorites);
      if (addToFavorites && imported.length > 0) {
        let nextFolders = favoriteFoldersRef.current;
        for (const item of imported) {
          nextFolders = assignTrackToFolder(
            nextFolders,
            item.id,
            DEFAULT_FAVORITE_FOLDER_ID,
          );
        }
        await saveFavoriteFolders(nextFolders);
      }
      await requestPersistentStorage();
      await refreshLibrary();
      if (imported.length > 0) {
        pushToast(`成功导入 ${imported.length} 首本地音乐并缓存至 App`, 'success');
      }
      return imported;
    },
    [pushToast, refreshLibrary],
  );

  const addDirectUrl = useCallback(
    async (input: {
      url: string;
      title?: string;
      artist?: string;
      artworkUrl?: string;
      addToFavorites?: boolean;
      autoCache?: boolean;
    }) => {
      const track = await createDirectUrlTrack(input);
      if (track.isFavorite) {
        const nextFolders = assignTrackToFolder(
          favoriteFoldersRef.current,
          track.id,
          DEFAULT_FAVORITE_FOLDER_ID,
        );
        await saveFavoriteFolders(nextFolders);
      }
      await refreshLibrary();
      pushToast(`已添加音频直链《${track.title}》`, 'success');
      if (input.autoCache) {
        void downloadTrack(track);
      }
      return track;
    },
    [downloadTrack, pushToast, refreshLibrary],
  );

  const requestPersist = useCallback(async () => {
    const granted = await requestPersistentStorage();
    await refreshStats();
    pushToast(
      granted
        ? '已开启浏览器持久存储保护，离线音乐不易被系统清理'
        : '浏览器暂未授予持久存储权限，安装到主屏幕后会自动提升保留优先级',
      granted ? 'success' : 'info',
    );
    return granted;
  }, [pushToast, refreshStats]);

  const value: MusicContextValue = {
    libraryTracks,
    repoTracks,
    favoriteTracks,
    favoriteFolders,
    favoriteFolderTracksMap,
    getTrackFolder,
    favoritePickerTrack,
    openFavoritePicker,
    closeFavoritePicker,
    saveFavoriteToFolder,
    removeFavorite,
    renameFolder,
    reorderFolderTracks,
    playFolderTracks,
    cachedTracks,
    storageStats,
    isLibraryLoaded,
    mergeWithLibrary,
    toggleFavorite,
    downloadTrack,
    cancelDownload,
    downloadAllFavorites,
    downloadAllRepoTracks,
    removeCachedAudio,
    deleteTrackCompletely,
    clearDownloadedCache,
    importFiles,
    addDirectUrl,
    requestPersist,
    downloads,
    isBatchDownloading,

    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isLoadingAudio,
    isPlayingFromCache,
    currentTime,
    duration,
    volume,
    playMode,
    playbackError,
    isFullPlayerOpen,
    isQueueOpen,
    setFullPlayerOpen,
    setQueueOpen,
    playTrack,
    playQueueAt,
    addToQueue,
    removeFromQueue,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    setPlayMode,
    cycleMode,
    closePlayer,

    toasts,
    pushToast,
    dismissToast,
  };

  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
};

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error('useMusic must be used within MusicProvider');
  return ctx;
}
