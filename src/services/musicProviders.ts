import type { Track } from '../types/music';
import { parseFilenameMetadata, parseID3v2Buffer } from './id3Parser';
import { saveArtworkBlob, saveAudioBlob, upsertTrack } from './db';

const AUDIUS_API_BASE = 'https://api.audius.co/v1';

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

/**
 * Search iTunes via JSONP so static GitHub Pages deployments never hit CORS blocks.
 * Note: iTunes preview streams are 30-second AAC/M4A clips with CORS `*` (downloadable!).
 */
export function searchItunes(query: string, limit = 25): Promise<Track[]> {
  const trimmed = query.trim();
  if (!trimmed) return Promise.resolve([]);

  return new Promise((resolve, reject) => {
    const callbackName = `__fmItunesCb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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
      reject(new Error('iTunes 搜索超时，请检查网络连接'));
    }, 12000);

    win[callbackName] = (data: { results?: ItunesRawItem[] }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();

      const items = Array.isArray(data?.results) ? data.results : [];
      const tracks: Track[] = items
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
      resolve(tracks);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('无法连接到 iTunes 曲库'));
    };

    const params = new URLSearchParams({
      term: trimmed,
      media: 'music',
      entity: 'song',
      limit: String(limit),
      country: 'US',
      callback: callbackName,
    });
    script.src = `https://itunes.apple.com/search?${params.toString()}`;
    document.head.appendChild(script);
  });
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
