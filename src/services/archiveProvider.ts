import type { Track } from '../types/music';

const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
const ARCHIVE_META_BASE = 'https://archive.org/metadata';
const ARCHIVE_DOWNLOAD_BASE = 'https://archive.org/download';
const ARCHIVE_IMG_BASE = 'https://archive.org/services/img';

/**
 * 1-to-1 Simplified <-> Traditional Chinese character table covering common
 * Mandopop / Cantopop artist names, song titles, and genres so users searching
 * in Simplified Chinese also match Traditional Chinese Archive.org albums.
 */
const SIMPLIFIED_CHARS =
  '华语粤国经典爱恋梦岁邓丽张学荣陈杰伦刘梅艳忆莲叶娴谭咏罗桦黄驹钟伟韵诗筝钢谣乐听别伤泪记远错难过欢离归独风云烟飞蓝红绿银铁声响动静净温暖轻柔问话说讲见觉变换选终结续给缘线纸细绝满浅湾岭边进退遗还这谁认让词试谢读买卖贝贵费赏赠车载轮转辉辈达运迎违连递遥邻钱锦镜长门闭闲间闻阅阳阴际陆随隐双雾愿颜飘饮马骄验鸟鸣鹰麦齐龙庞郑谢孙杨赵萧苏卢韦冯蔡凤健阔倾痴缠绵旧尘叹凄凉尽残烛兰樱树桥楼帘灯醒忧郁笑调节奏弹唱摇滚戏影视题辑录现场演创编谱诺誓骗谎谜寒晴黑闪耀荡坠碎断寻觅伴孤宝儿妈爷亲乡园城街船鱼蝶草丝书画铃鼓萧琴胡';
const TRADITIONAL_CHARS =
  '華語粵國經典愛戀夢歲鄧麗張學榮陳傑倫劉梅艷憶蓮葉嫻譚詠羅樺黃駒鍾偉韻詩箏鋼謠樂聽別傷淚記遠錯難過歡離歸獨風雲煙飛藍紅綠銀鐵聲響動靜淨溫暖輕柔問話說講見覺變換選終結續給緣線紙細絕滿淺灣嶺邊進退遺還這誰認讓詞試謝讀買賣貝貴費賞贈車載輪轉輝輩達運迎違連遞遙鄰錢錦鏡長門閉閒間聞閱陽陰際陸隨隱雙霧願顏飄飲馬驕驗鳥鳴鷹麥齊龍龐鄭謝孫楊趙蕭蘇盧韋馮蔡鳳健闊傾癡纏綿舊塵歎淒涼盡殘燭蘭櫻樹橋樓簾燈醒憂鬱笑調節奏彈唱搖滾戲影視題輯錄現場演創編譜諾誓騙謊謎寒晴黑閃耀蕩墜碎斷尋覓伴孤寶兒媽爺親鄉園城街船魚蝶草絲書畫鈴鼓蕭琴胡';

const S2T_MAP = new Map<string, string>();
const T2S_MAP = new Map<string, string>();

for (let i = 0; i < Math.min(SIMPLIFIED_CHARS.length, TRADITIONAL_CHARS.length); i++) {
  const s = SIMPLIFIED_CHARS[i];
  const t = TRADITIONAL_CHARS[i];
  if (s !== t) {
    if (!S2T_MAP.has(s)) S2T_MAP.set(s, t);
    if (!T2S_MAP.has(t)) T2S_MAP.set(t, s);
  }
}

export function toTraditionalChinese(text: string): string {
  let out = '';
  for (const ch of text) {
    out += S2T_MAP.get(ch) ?? ch;
  }
  return out;
}

export function toSimplifiedChinese(text: string): string {
  let out = '';
  for (const ch of text) {
    out += T2S_MAP.get(ch) ?? ch;
  }
  return out;
}

export function expandChineseVariants(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const variants = new Set<string>([trimmed]);
  const trad = toTraditionalChinese(trimmed);
  const simp = toSimplifiedChinese(trimmed);
  if (trad) variants.add(trad);
  if (simp) variants.add(simp);
  return Array.from(variants);
}

/**
 * Parse Internet Archive duration strings:
 * supports numeric seconds ("243.7"), MM:SS ("03:49"), and HH:MM:SS ("1:02:15").
 */
export function parseArchiveDuration(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => Number.parseFloat(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 2) {
      return Math.round(parts[0] * 60 + parts[1]);
    }
    if (parts.length === 3) {
      return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    }
    return 0;
  }

  const num = Number.parseFloat(trimmed);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

const reverseByteMapCache = new Map<string, Map<string, number> | null>();

function getReverseByteMap(encoding: string): Map<string, number> | null {
  if (reverseByteMapCache.has(encoding)) {
    return reverseByteMapCache.get(encoding) ?? null;
  }
  try {
    const decoder = new TextDecoder(encoding);
    const map = new Map<string, number>();
    for (let b = 0; b <= 0xff; b++) {
      const ch = decoder.decode(Uint8Array.of(b));
      if (ch.length === 1 && !map.has(ch)) {
        map.set(ch, b);
      }
    }
    reverseByteMapCache.set(encoding, map);
    return map;
  } catch {
    reverseByteMapCache.set(encoding, null);
    return null;
  }
}

function tryDecodeMojibakeWithEncoding(text: string, sourceEncoding: string): string | null {
  const byteMap = getReverseByteMap(sourceEncoding);
  if (!byteMap) return null;

  const bytes = new Uint8Array(text.length);
  let nonAsciiCount = 0;
  for (let i = 0; i < text.length; i++) {
    const b = byteMap.get(text[i]);
    if (b === undefined) return null;
    if (b >= 0x80) nonAsciiCount++;
    bytes[i] = b;
  }

  if (nonAsciiCount < 2 || nonAsciiCount / text.length < 0.35) return null;

  try {
    const decoded = new TextDecoder('gb18030', { fatal: false }).decode(bytes).trim();
    if (/[\u4e00-\u9fff]/.test(decoded) && !decoded.includes('\ufffd')) {
      return decoded;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Some older Chinese MP3s on Archive.org have GBK ID3 tags misread as Latin-1,
 * ISO-8859-2, or Windows-1252 (e.g. "ľËŔöžý" -> "邓丽君").
 * Detect non-CJK mojibake and re-decode the original bytes as GB18030.
 */
export function repairArchiveMojibake(input?: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  // Already contains CJK characters — leave untouched
  if (/[\u4e00-\u9fff]/.test(trimmed)) return trimmed;

  // Quick check: must contain non-ASCII characters
  if (!/[^\x00-\x7f]/.test(trimmed)) return trimmed;

  for (const enc of ['iso-8859-2', 'windows-1252', 'iso-8859-1']) {
    const repaired = tryDecodeMojibakeWithEncoding(trimmed, enc);
    if (repaired) return repaired;
  }
  return trimmed;
}

interface ArchiveSearchDoc {
  identifier: string;
  title?: string | string[];
  creator?: string | string[];
  downloads?: number;
}

interface ArchiveFileEntry {
  name?: string;
  source?: string;
  format?: string;
  title?: string;
  artist?: string;
  album?: string;
  length?: string | number;
  size?: string | number;
}

interface CuratedArchiveAlbum {
  identifier: string;
  albumTitle: string;
  defaultArtist: string;
  isCompilation?: boolean;
  takeLimit: number;
}

const CURATED_CHINESE_ALBUMS: CuratedArchiveAlbum[] = [
  {
    identifier: 'mandarin-classic-love-song',
    albumTitle: '國語經典情歌《被遺忘的時光》',
    defaultArtist: '华语群星',
    isCompilation: true,
    takeLimit: 8,
  },
  {
    identifier: 'Eason-Chan-My-Best-Time',
    albumTitle: '陳奕迅 粵語金曲精選',
    defaultArtist: '陳奕迅',
    takeLimit: 7,
  },
  {
    identifier: 'jacky-cheung-eternal-song-god',
    albumTitle: '張學友 永遠的歌神精選',
    defaultArtist: '張學友',
    takeLimit: 7,
  },
  {
    identifier: 'CompleteChineseCollection1',
    albumTitle: '鄧麗君 華語經典全曲集',
    defaultArtist: '鄧麗君',
    takeLimit: 6,
  },
  {
    identifier: 'anita-mui.2004.mei.memorial-golden-song',
    albumTitle: '梅艷芳 粵語金曲精選',
    defaultArtist: '梅艷芳',
    takeLimit: 6,
  },
];

const EXCLUDE_NON_MUSIC_FILTER =
  'AND NOT collection:librivoxaudio AND NOT subject:audiobook AND NOT subject:podcasts AND NOT title:有聲書 AND NOT title:有声书 AND NOT title:講古 AND NOT title:說書 AND NOT title:聖經 AND NOT title:圣经 AND NOT title:廣播劇 AND NOT title:广播剧 AND NOT title:朗誦 AND NOT title:經文';

function encodeArchivePath(relPath: string): string {
  return relPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function normalizeDocString(value?: string | string[]): string {
  if (Array.isArray(value)) return value.filter(Boolean).join(' / ').trim();
  return typeof value === 'string' ? value.trim() : '';
}

function cleanTrackFilename(fileName: string): string {
  const base = fileName.split('/').pop() || fileName;
  return base
    .replace(/\.[^/.]+$/, '')
    .replace(/^\s*(?:cd\s*\d+\s*[-_.\s]*)?(?:track\s*[-_.\s]*)?\d{1,3}\s*[.\-_、)）]+\s*/i, '')
    .replace(/^\s*\d{1,3}\s+(?=[\u4e00-\u9fffA-Za-z])/, '')
    .trim();
}

function pickArchiveCoverUrl(identifier: string, files: ArchiveFileEntry[]): string {
  const imageFiles = files.filter((f) => {
    const name = f.name || '';
    if (!/\.(jpe?g|png|webp)$/i.test(name)) return false;
    if (/_spectrogram\./i.test(name)) return false;
    // Skip Archive.org auto-generated per-track waveform PNGs
    if (f.source === 'derivative' && /\.png$/i.test(name)) return false;
    return true;
  });

  const preferred =
    imageFiles.find((f) => /^(?:front|cover|folder)\./i.test((f.name || '').split('/').pop() || '')) ||
    imageFiles.find((f) => f.source === 'original' && !/^__ia_thumb\./i.test(f.name || '')) ||
    imageFiles.find((f) => /^__ia_thumb\./i.test(f.name || ''));

  if (preferred?.name) {
    return `${ARCHIVE_DOWNLOAD_BASE}/${encodeURIComponent(identifier)}/${encodeArchivePath(preferred.name)}`;
  }

  return `${ARCHIVE_IMG_BASE}/${encodeURIComponent(identifier)}`;
}

function parseTitleAndArtist(
  file: ArchiveFileEntry,
  fallbackArtist: string,
  isCompilation: boolean,
): { title: string; artist: string } {
  const cleanedName = cleanTrackFilename(file.name || '未知曲目');
  const rawTitle = repairArchiveMojibake(file.title);
  const rawArtist = repairArchiveMojibake(file.artist);

  // Use filename if metadata title looks unusable or generic like "01" / "Track-01"
  const candidateTitle =
    rawTitle && !/^(?:track[-_\s]*)?\d+$/i.test(rawTitle) ? rawTitle : cleanedName;

  if (rawArtist && !/^(?:unknown|various|uploader)$/i.test(rawArtist)) {
    return {
      title: candidateTitle || cleanedName || '未知曲目',
      artist: rawArtist,
    };
  }

  // Split "Title - Artist" or "Artist - Title" for compilation / unnamed artist tracks
  const dashMatch = candidateTitle.match(/^(.+?)\s+-\s+(.+)$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = dashMatch[2].trim();
    if (isCompilation) {
      // In Chinese compilation albums ("夢醒時分 - 陳淑樺" or "何韵诗 - 劳斯莱斯"):
      // Heuristic: if right side is shorter or looks like a performer name, treat as Title - Artist;
      // otherwise if left side is short and right has parentheses/details, treat as Artist - Title.
      if (right.length <= 8 && !/[（(]/.test(right)) {
        return { title: left, artist: right };
      }
      if (left.length <= 6) {
        return { title: right, artist: left };
      }
    }
  }

  return {
    title: candidateTitle || cleanedName || '未知曲目',
    artist: fallbackArtist || '华语档案',
  };
}

function inferItemArtist(docTitle: string, docCreator: string): { artist: string; isCompilation: boolean } {
  const combined = `${docTitle} ${docCreator}`;
  const isCompilation = /群星|合集|精選大全|精选大全|經典情歌|经典情歌|填词|填詞|various/i.test(combined);
  if (isCompilation) {
    return { artist: '华语群星', isCompilation: true };
  }

  const cleanCreator = docCreator.trim();
  if (cleanCreator && !/veson|uploader|archive|unknown/i.test(cleanCreator)) {
    return { artist: cleanCreator, isCompilation: false };
  }

  // Extract concise artist label from album title like "A.57 陳奕迅 粵語金曲45首..."
  const stripped = docTitle
    .replace(/^[A-Z]\.\d+\s*/i, '')
    .replace(/\s*[-–—|｜·•].*$/, '')
    .replace(/[（(【\[《].*$/, '')
    .replace(/\s*(?:縱橫樂壇|纵横乐坛).*$/i, '')
    .replace(/\s+(?:粵語|粤语|國語|国语|華語|华语|金曲|精選|精选|經典|经典|全集|全曲|專輯|专辑|演唱會|演唱会|\d+\s*(?:首|CD|周年)).*$/i, '')
    .trim();

  return {
    artist: stripped.slice(0, 24) || '华语档案',
    isCompilation: false,
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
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
    return (await res.json()) as T;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function fetchItemTracks(params: {
  identifier: string;
  albumTitle: string;
  defaultArtist: string;
  isCompilation: boolean;
  maxTracks: number;
  queryVariants?: string[];
}): Promise<Track[]> {
  const { identifier, albumTitle, defaultArtist, isCompilation, maxTracks, queryVariants = [] } = params;
  const payload = await fetchJsonWithTimeout<{ result?: ArchiveFileEntry[] }>(
    `${ARCHIVE_META_BASE}/${encodeURIComponent(identifier)}/files`,
    8500,
  );
  const files = Array.isArray(payload?.result) ? payload.result : [];
  if (files.length === 0) return [];

  const artworkUrl = pickArchiveCoverUrl(identifier, files);
  const artworkFallback = `${ARCHIVE_IMG_BASE}/${encodeURIComponent(identifier)}`;

  const mp3Files = files.filter((f) => {
    const name = f.name || '';
    if (!/\.mp3$/i.test(name)) return false;
    // Skip Mac resource fork / hidden files
    if (/(?:^|\/)(?:\._|\.)/.test(name)) return false;
    return true;
  });

  if (mp3Files.length === 0) return [];

  const lowerVariants = queryVariants.map((v) => v.toLowerCase()).filter(Boolean);
  const seenTitles = new Set<string>();
  const scored: Array<{ track: Track; matchScore: number; order: number }> = [];

  for (let i = 0; i < mp3Files.length; i++) {
    const file = mp3Files[i];
    const fileName = file.name!;
    const duration = parseArchiveDuration(file.length);

    // Filter out tiny jingles (<25s) and long spoken-word/podcast files (>15m) when multiple tracks exist
    if (duration > 0 && duration < 25) continue;
    if (mp3Files.length > 1 && duration > 900) continue;

    const { title, artist } = parseTitleAndArtist(file, defaultArtist, isCompilation);
    const dedupKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    if (seenTitles.has(dedupKey)) continue;
    seenTitles.add(dedupKey);

    let matchScore = 0;
    if (lowerVariants.length > 0) {
      const hay = `${title} ${artist} ${fileName}`.toLowerCase();
      for (const variant of lowerVariants) {
        if (title.toLowerCase().includes(variant)) {
          matchScore = Math.max(matchScore, 3);
        } else if (artist.toLowerCase().includes(variant)) {
          matchScore = Math.max(matchScore, 2);
        } else if (hay.includes(variant)) {
          matchScore = Math.max(matchScore, 1);
        }
      }
    }

    const streamUrl = `${ARCHIVE_DOWNLOAD_BASE}/${encodeURIComponent(identifier)}/${encodeArchivePath(fileName)}`;
    const track: Track = {
      id: `archive:${identifier}/${fileName}`,
      title,
      artist,
      album: albumTitle || undefined,
      duration,
      artworkUrl,
      artworkMirrors: artworkUrl !== artworkFallback ? [artworkFallback] : undefined,
      streamUrl,
      source: 'archive',
      isPreview: false,
      isFavorite: false,
      isCached: false,
      addedAt: Date.now(),
    };

    scored.push({ track, matchScore, order: i });
  }

  // Prioritize direct track matches first while preserving original album order within equal score
  scored.sort((a, b) => b.matchScore - a.matchScore || a.order - b.order);
  return scored.slice(0, maxTracks).map((item) => item.track);
}

function escapeLuceneTerm(term: string): string {
  return term.replace(/["\\]/g, '').trim();
}

function buildArchiveSearchQuery(variants: string[]): string {
  const escaped = variants.map(escapeLuceneTerm).filter(Boolean);
  const termExpr =
    escaped.length === 1
      ? `"${escaped[0]}"`
      : `(${escaped.map((v) => `"${v}"`).join(' OR ')})`;
  return `${termExpr} AND mediatype:audio AND format:MP3 ${EXCLUDE_NON_MUSIC_FILTER}`;
}

export async function fetchArchiveChineseTrending(limit = 28): Promise<Track[]> {
  const settled = await Promise.allSettled(
    CURATED_CHINESE_ALBUMS.map((album) =>
      fetchItemTracks({
        identifier: album.identifier,
        albumTitle: album.albumTitle,
        defaultArtist: album.defaultArtist,
        isCompilation: Boolean(album.isCompilation),
        maxTracks: album.takeLimit,
      }),
    ),
  );

  const buckets: Track[][] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value.length > 0) {
      buckets.push(res.value);
    }
  }

  // Interleave tracks across curated albums for rich variety on first paint
  if (buckets.length > 0) {
    const merged: Track[] = [];
    const maxLen = Math.max(...buckets.map((b) => b.length));
    for (let idx = 0; idx < maxLen && merged.length < limit; idx++) {
      for (const bucket of buckets) {
        if (idx < bucket.length && merged.length < limit) {
          merged.push(bucket[idx]);
        }
      }
    }
    return merged;
  }

  // Live fallback if curated IDs are ever unreachable
  return searchArchiveChinese('华语经典', limit);
}

export async function searchArchiveChinese(query: string, limit = 30): Promise<Track[]> {
  const trimmed = query.trim();
  if (!trimmed) return fetchArchiveChineseTrending(limit);

  const variants = expandChineseVariants(trimmed);
  const luceneQuery = buildArchiveSearchQuery(variants);

  const params = new URLSearchParams();
  params.set('q', luceneQuery);
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'creator');
  params.append('fl[]', 'downloads');
  params.append('sort[]', 'downloads desc');
  params.set('rows', '8');
  params.set('page', '1');
  params.set('output', 'json');

  let docs: ArchiveSearchDoc[] = [];
  try {
    const searchPayload = await fetchJsonWithTimeout<{
      response?: { docs?: ArchiveSearchDoc[] };
    }>(`${ARCHIVE_SEARCH_URL}?${params.toString()}`, 10000);
    docs = Array.isArray(searchPayload?.response?.docs) ? searchPayload.response.docs : [];
  } catch (err) {
    throw new Error(`华语档案曲库搜索失败（${(err as Error).message || '网络受限'}）`);
  }

  if (docs.length === 0) return [];

  const targetDocs = docs.filter((d) => d && d.identifier).slice(0, 6);
  const perItemCap = targetDocs.length <= 2 ? 15 : 8;

  const settled = await Promise.allSettled(
    targetDocs.map((doc) => {
      const albumTitle = normalizeDocString(doc.title) || doc.identifier;
      const docCreator = normalizeDocString(doc.creator);
      const { artist, isCompilation } = inferItemArtist(albumTitle, docCreator);
      return fetchItemTracks({
        identifier: doc.identifier,
        albumTitle,
        defaultArtist: artist,
        isCompilation,
        maxTracks: perItemCap,
        queryVariants: variants,
      });
    }),
  );

  const allTracks: Track[] = [];
  const seenIds = new Set<string>();
  const lowerVariants = variants.map((v) => v.toLowerCase());

  const buckets: Track[][] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value.length > 0) {
      buckets.push(res.value);
    }
  }

  // First pull direct title/artist matches across all items
  for (const bucket of buckets) {
    for (const track of bucket) {
      const hay = `${track.title} ${track.artist}`.toLowerCase();
      if (lowerVariants.some((v) => hay.includes(v)) && !seenIds.has(track.id)) {
        seenIds.add(track.id);
        allTracks.push(track);
        if (allTracks.length >= limit) return allTracks;
      }
    }
  }

  // Then interleave remaining tracks from matched albums
  const maxLen = buckets.length > 0 ? Math.max(...buckets.map((b) => b.length)) : 0;
  for (let idx = 0; idx < maxLen && allTracks.length < limit; idx++) {
    for (const bucket of buckets) {
      if (idx < bucket.length && allTracks.length < limit) {
        const track = bucket[idx];
        if (!seenIds.has(track.id)) {
          seenIds.add(track.id);
          allTracks.push(track);
        }
      }
    }
  }

  return allTracks;
}
