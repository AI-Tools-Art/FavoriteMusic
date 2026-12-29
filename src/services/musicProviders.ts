import type { Track } from '../types/music';
import { parseFilenameMetadata, parseID3v2Buffer } from './id3Parser';
import { saveArtworkBlob, saveAudioBlob, upsertTrack } from './db';
export {
  fetchArchiveChineseTrending,
  searchArchiveChinese,
} from './archiveProvider';

const AUDIUS_API_BASE = 'https://api.audius.co/v1';
const JAMENDO_API_BASE = 'https://api.jamendo.com/v3.0';
const JAMENDO_CLIENT_ID = '2c9a11b9';
const REPO_CACHE_STORAGE_KEY = 'fm_repo_catalog_v1';

interface AudiusArtwork {
  '150x150'?: string;
  '480x480'?: string;
  '1000x1000'?: string;
  mirrors?: string[];
}

interface AudiusRawTrack {
  id: string;
  title?: string;
  duration?: number;
  genre?: string;
  is_streamable?: boolean;
  stream_conditions?: unknown;
  artwork?: AudiusArtwork | null;
  user?: {
    name?: string;
    handle?: string;
  };
}

function buildAudiusArtMirrors(artwork?: AudiusArtwork | null): {
  primary?: string;
  mirrors?: string[];
} {
  if (!artwork) return {};
  const primary = artwork['480x480'] || artwork['150x150'] || artwork['1000x1000'];
  if (!primary) return {};

  const mirrors: string[] = [];
  if (Array.isArray(artwork.mirrors)) {
    try {
      const parsed = new URL(primary);
      for (const host of artwork.mirrors) {
        if (typeof host === 'string' && host.startsWith('http')) {
          mirrors.push(`${host.replace(/\/+$/, '')}${parsed.pathname}`);
        }
      }
    } catch {
      // ignore malformed url
    }
  }

  return { primary, mirrors };
}

function mapAudiusTrack(raw: AudiusRawTrack): Track {
  const { primary, mirrors } = buildAudiusArtMirrors(raw.artwork);
  return {
    id: `audius:${raw.id}`,
    title: raw.title?.trim() || 'Untitled Track',
    artist: raw.user?.name?.trim() || raw.user?.handle || 'Audius Artist',
    duration: typeof raw.duration === 'number' && raw.duration > 0 ? raw.duration : 0,
    artworkUrl: primary,
    artworkMirrors: mirrors,
    streamUrl: `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(raw.id)}/stream`,
    source: 'audius',
    genre: raw.genre || undefined,
    isPreview: false,
    isFavorite: false,
    isCached: false,
    addedAt: Date.now(),
  };
}

export async function fetchAudiusTrending(limit = 24): Promise<Track[]> {
  const res = await fetch(
    `${AUDIUS_API_BASE}/tracks/trending?limit=${limit}&app_name=FavoriteMusicPWA`,
  );
  if (!res.ok) {
    throw new Error(`Audius 热门列表请求失败 (${res.status})`);
  }
  const payload = (await res.json()) as { data?: AudiusRawTrack[] };
  const list = Array.isArray(payload.data) ? payload.data : [];
  return list
    .filter((item) => item.id && item.is_streamable !== false && !item.stream_conditions)
    .map(mapAudiusTrack);
}

export async function searchAudius(query: string, limit = 25): Promise<Track[]> {
  const trimmed = query.trim();
  if (!trimmed) return fetchAudiusTrending(limit);

  const res = await fetch(
    `${AUDIUS_API_BASE}/tracks/search?query=${encodeURIComponent(trimmed)}&limit=${limit}&app_name=FavoriteMusicPWA`,
  );
  if (!res.ok) {
    throw new Error(`Audius 搜索失败 (${res.status})`);
  }
  const payload = (await res.json()) as { data?: AudiusRawTrack[] };
  const list = Array.isArray(payload.data) ? payload.data : [];
  return list
    .filter((item) => item.id && item.is_streamable !== false && !item.stream_conditions)
    .map(mapAudiusTrack);
}

interface JamendoRawTrack {
  id?: string | number;
  name?: string;
  artist_name?: string;
  album_name?: string;
  duration?: number;
  image?: string;
  album_image?: string;
  audio?: string;
}

function mapJamendoTrack(raw: JamendoRawTrack): Track {
  const idStr = String(raw.id ?? '');
  const rawImage = raw.image || raw.album_image;
  const artworkUrl = rawImage
    ? rawImage.replace(/width=\d+/i, 'width=400')
    : undefined;
  return {
    id: `jamendo:${idStr}`,
    title: raw.name?.trim() || 'Untitled Track',
    artist: raw.artist_name?.trim() || 'Jamendo Artist',
    album: raw.album_name?.trim() || undefined,
    duration: typeof raw.duration === 'number' && raw.duration > 0 ? raw.duration : 0,
    artworkUrl,
    // mp3d.jamendo.com serves full-length MP3 with Access-Control-Allow-Origin: * & Content-Length
    streamUrl: `https://mp3d.jamendo.com/?trackid=${encodeURIComponent(idStr)}&format=mp32`,
    source: 'jamendo',
    isPreview: false,
    isFavorite: false,
    isCached: false,
    addedAt: Date.now(),
  };
}

export async function fetchJamendoTrending(limit = 24): Promise<Track[]> {
  const params = new URLSearchParams({
    client_id: JAMENDO_CLIENT_ID,
    format: 'json',
    limit: String(limit),
    order: 'popularity_total',
    audioformat: 'mp32',
  });
  const res = await fetch(`${JAMENDO_API_BASE}/tracks/?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Jamendo 热门曲目请求失败 (${res.status})`);
  }
  const payload = (await res.json()) as {
    headers?: { status?: string; error_message?: string };
    results?: JamendoRawTrack[];
  };
  if (payload.headers?.status === 'failed') {
    throw new Error(payload.headers.error_message || 'Jamendo 接口返回错误');
  }
  const list = Array.isArray(payload.results) ? payload.results : [];
  return list.filter((item) => item.id).map(mapJamendoTrack);
}

export async function searchJamendo(query: string, limit = 25): Promise<Track[]> {
  const trimmed = query.trim();
  if (!trimmed) return fetchJamendoTrending(limit);

  const params = new URLSearchParams({
    client_id: JAMENDO_CLIENT_ID,
    format: 'json',
    limit: String(limit),
    search: trimmed,
    order: 'popularity_total',
    audioformat: 'mp32',
  });
  const res = await fetch(`${JAMENDO_API_BASE}/tracks/?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Jamendo 搜索失败 (${res.status})`);
  }
  const payload = (await res.json()) as {
    headers?: { status?: string; error_message?: string };
    results?: JamendoRawTrack[];
  };
  if (payload.headers?.status === 'failed') {
    throw new Error(payload.headers.error_message || 'Jamendo 搜索失败');
  }
  const list = Array.isArray(payload.results) ? payload.results : [];
  return list.filter((item) => item.id).map(mapJamendoTrack);
}

export interface RepoManifestEntry {
  file: string;
  title?: string;
  artist?: string;
  album?: string;
  artwork?: string;
  duration?: number;
  genre?: string;
  size?: number;
}

function encodeRelativePath(relPath: string): string {
  return relPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function mapRepoEntries(entries: RepoManifestEntry[], baseUrl: string): Track[] {
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return entries
    .filter((entry) => entry && typeof entry.file === 'string' && entry.file.trim())
    .map((entry, idx) => {
      const normalizedFile = entry.file.replace(/^\/+/, '');
      const fallback = parseFilenameMetadata(normalizedFile.split('/').pop() || normalizedFile);
      let artworkUrl: string | undefined;
      if (entry.artwork) {
        artworkUrl = /^https?:\/\//i.test(entry.artwork)
          ? entry.artwork
          : `${cleanBase}music/${encodeRelativePath(entry.artwork.replace(/^\/+/, ''))}`;
      }
      return {
        id: `repo:${normalizedFile}`,
        title: entry.title?.trim() || fallback.title,
        artist: entry.artist?.trim() || fallback.artist || '仓库预存',
        album: entry.album?.trim() || undefined,
        duration: typeof entry.duration === 'number' && entry.duration > 0 ? entry.duration : 0,
        artworkUrl,
        streamUrl: `${cleanBase}music/${encodeRelativePath(normalizedFile)}`,
        source: 'repo' as const,
        genre: entry.genre?.trim() || undefined,
        isPreview: false,
        isFavorite: false,
        isCached: false,
        addedAt: idx,
      };
    });
}

export async function fetchRepoPreloadedTracks(): Promise<Track[]> {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const manifestUrl = `${baseUrl}music/manifest.json`;

  try {
    const res = await fetch(manifestUrl, { cache: 'no-cache' });
    if (res.ok) {
      const payload = (await res.json()) as { tracks?: RepoManifestEntry[] } | RepoManifestEntry[];
      const entries = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.tracks)
          ? payload.tracks
          : [];
      try {
        localStorage.setItem(REPO_CACHE_STORAGE_KEY, JSON.stringify(entries));
      } catch {
        // ignore storage errors
      }
      return mapRepoEntries(entries, baseUrl);
    }
  } catch {
    // Offline fallback below
  }

  try {
    const cachedRaw = localStorage.getItem(REPO_CACHE_STORAGE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as RepoManifestEntry[];
      if (Array.isArray(parsed)) {
        return mapRepoEntries(parsed, baseUrl);
      }
    }
  } catch {
    // ignore
  }

  return [];
}

interface ItunesRawItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
}

interface DeezerRawItem {
  id?: number;
  title?: string;
  preview?: string;
  artist?: { name?: string };
  album?: {
    title?: string;
    cover_big?: string;
    cover_medium?: string;
    cover_xl?: string;
  };
}

function mapItunesItems(items: ItunesRawItem[]): Track[] {
  return items
    .filter((item) => item.trackId && item.previewUrl)
    .map((item) => ({
      id: `itunes:${item.trackId}`,
      title: item.trackName?.trim() || '未知曲目',
      artist: item.artistName?.trim() || '未知艺人',
      album: item.collectionName?.trim(),
      // Preview clip is ~30s even though full track duration may be longer
      duration: 30,
      artworkUrl: item.artworkUrl100
        ? item.artworkUrl100.replace(/100x100bb/i, '600x600bb')
        : undefined,
      streamUrl: item.previewUrl,
      source: 'itunes',
      genre: item.primaryGenreName,
      isPreview: true,
      isFavorite: false,
      isCached: false,
      addedAt: Date.now(),
    }));
}

function mapDeezerItems(items: DeezerRawItem[]): Track[] {
  return items
    .filter((item) => item.id && item.preview)
    .map((item) => ({
      id: `itunes:dz_${item.id}`,
      title: item.title?.trim() || '未知曲目',
      artist: item.artist?.name?.trim() || '未知艺人',
      album: item.album?.title?.trim(),
      duration: 30,
      artworkUrl:
        item.album?.cover_big ||
        item.album?.cover_medium ||
        item.album?.cover_xl ||
        undefined,
      streamUrl: item.preview,
      source: 'itunes',
      isPreview: true,
      isFavorite: false,
      isCached: false,
      addedAt: Date.now(),
    }));
}

async function fetchItunesDirect(query: string, limit: number): Promise<Track[]> {
  const params = new URLSearchParams({
    term: query,
    media: 'music',
    entity: 'song',
    limit: String(limit),
    country: 'US',
  });
  const url = `https://itunes.apple.com/search?${params.toString()}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const rawText = await res.text();
    const data = JSON.parse(rawText) as { results?: ItunesRawItem[] };
    const items = Array.isArray(data?.results) ? data.results : [];
    return mapItunesItems(items);
  } finally {
    window.clearTimeout(timer);
  }
}

function loadJsonp<T>(buildUrl: (callbackName: string) => string, timeoutMs = 9000): Promise<T> {
  return new Promise((resolve, reject) => {
    const callbackName = `__fmJsonp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement('script');
    const win = window as unknown as Record<string, unknown>;

    let settled = false;
    const cleanup = () => {
      if (script.parentNode) script.parentNode.removeChild(script);
      delete win[callbackName];
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('请求超时'));
    }, timeoutMs);

    win[callbackName] = (data: T) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('脚本加载被拦截或网络不可达'));
    };

    script.async = true;
    script.src = buildUrl(callbackName);
    document.head.appendChild(script);
  });
}

async function fetchItunesJsonp(query: string, limit: number): Promise<Track[]> {
  const data = await loadJsonp<{ results?: ItunesRawItem[] }>((callbackName) => {
    const params = new URLSearchParams({
      term: query,
      media: 'music',
      entity: 'song',
      limit: String(limit),
      country: 'US',
      callback: callbackName,
    });
    return `https://itunes.apple.com/search?${params.toString()}`;
  });
  const items = Array.isArray(data?.results) ? data.results : [];
  return mapItunesItems(items);
}

async function fetchDeezerFallback(query: string, limit: number): Promise<Track[]> {
  const data = await loadJsonp<{ data?: DeezerRawItem[] }>((callbackName) => {
    const params = new URLSearchParams({
      q: query,
      limit: String(limit),
      output: 'jsonp',
      callback: callbackName,
    });
    return `https://api.deezer.com/search?${params.toString()}`;
  });
  const items = Array.isArray(data?.data) ? data.data : [];
  return mapDeezerItems(items);
}

/**
 * Search iTunes mainstream catalog with mobile-safe 3-tier strategy:
 * 1. Direct CORS fetch (itunes.apple.com returns Access-Control-Allow-Origin: *,
 *    avoiding mobile Chrome/ORB/content-blocker issues with Content-Disposition: attachment JSONP).
 * 2. iTunes JSONP fallback (for proxies that strip CORS headers).
 * 3. Deezer JSONP fallback (when iTunes is rate-limited or unreachable on mobile carrier networks).
 */
export async function searchItunes(query: string, limit = 25): Promise<Track[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const errors: string[] = [];

  try {
    return await fetchItunesDirect(trimmed, limit);
  } catch (err) {
    errors.push(`直连: ${(err as Error).message || '失败'}`);
  }

  try {
    return await fetchItunesJsonp(trimmed, limit);
  } catch (err) {
    errors.push(`JSONP: ${(err as Error).message || '失败'}`);
  }

  try {
    const fallback = await fetchDeezerFallback(trimmed, limit);
    if (fallback.length > 0) return fallback;
  } catch (err) {
    errors.push(`备用源: ${(err as Error).message || '失败'}`);
  }

  throw new Error(
    `无法连接到 iTunes 曲库（${errors[0] || '网络受限'}）。请检查网络或切换 Audius 曲库`,
  );
}

function measureAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';

    const finish = (duration: number) => {
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      audio.load();
      resolve(Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0);
    };

    const timer = window.setTimeout(() => finish(0), 4000);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = url;
  });
}

export async function importLocalAudioFiles(
  files: FileList | File[],
  addToFavorites = true,
): Promise<Track[]> {
  const fileArray = Array.from(files);
  const imported: Track[] = [];

  for (const file of fileArray) {
    const id = `local:${crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    const fallback = parseFilenameMetadata(file.name);

    // Read first 512KB to extract ID3 tags & embedded cover art quickly
    let parsed: { title?: string; artist?: string; album?: string; artworkBlob?: Blob } = {};
    try {
      const headerSlice = await file.slice(0, Math.min(file.size, 1024 * 1024)).arrayBuffer();
      parsed = parseID3v2Buffer(headerSlice);
    } catch {
      // ignore tag parse error
    }

    const duration = await measureAudioDuration(file);
    const now = Date.now();
    const mimeType = file.type || 'audio/mpeg';

    await saveAudioBlob(id, file, mimeType);
    if (parsed.artworkBlob) {
      await saveArtworkBlob(id, parsed.artworkBlob);
    }

    const track: Track = {
      id,
      title: parsed.title || fallback.title,
      artist: parsed.artist || fallback.artist,
      album: parsed.album,
      duration,
      source: 'local',
      isFavorite: addToFavorites,
      favoriteAddedAt: addToFavorites ? now : undefined,
      isCached: true,
      cachedAt: now,
      cachedSize: file.size,
      mimeType,
      addedAt: now,
    };

    await upsertTrack(track);
    imported.push(track);
  }

  return imported;
}

export async function createDirectUrlTrack(input: {
  url: string;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  addToFavorites?: boolean;
}): Promise<Track> {
  const parsedUrl = new URL(input.url.trim());
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('请输入有效的 HTTP/HTTPS 音频直链');
  }

  const rawName = decodeURIComponent(parsedUrl.pathname.split('/').pop() || '网络音频');
  const fallback = parseFilenameMetadata(rawName);
  const now = Date.now();
  const id = `url:${btoa(unescape(encodeURIComponent(parsedUrl.toString()))).replace(/[^a-zA-Z0-9]/g, '').slice(0, 28)}_${now.toString(36)}`;

  const track: Track = {
    id,
    title: input.title?.trim() || fallback.title,
    artist: input.artist?.trim() || fallback.artist || parsedUrl.hostname,
    duration: 0,
    artworkUrl: input.artworkUrl?.trim() || undefined,
    streamUrl: parsedUrl.toString(),
    source: 'url',
    isFavorite: input.addToFavorites ?? true,
    favoriteAddedAt: (input.addToFavorites ?? true) ? now : undefined,
    isCached: false,
    addedAt: now,
  };

  await upsertTrack(track);
  return track;
}
