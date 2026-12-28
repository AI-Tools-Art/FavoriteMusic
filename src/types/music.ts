export type TrackSource = 'audius' | 'itunes' | 'local' | 'url';

export type PlayMode = 'sequential' | 'repeat-one' | 'repeat-all' | 'shuffle';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  artworkUrl?: string;
  artworkMirrors?: string[];
  streamUrl?: string;
  source: TrackSource;
  genre?: string;
  isPreview?: boolean;
  isFavorite: boolean;
  favoriteAddedAt?: number;
  isCached: boolean;
  cachedAt?: number;
  cachedSize?: number;
  mimeType?: string;
  addedAt: number;
}

export interface AudioBlobRecord {
  id: string;
  blob: Blob;
  size: number;
  mimeType: string;
  cachedAt: number;
}

export interface ArtworkBlobRecord {
  id: string;
  blob: Blob;
  mimeType: string;
}

export interface DownloadProgress {
  trackId: string;
  status: 'downloading' | 'saving' | 'error';
  loaded: number;
  total: number;
  percent: number;
  error?: string;
}

export interface StorageStats {
  cachedCount: number;
  cachedBytes: number;
  quotaBytes: number;
  usageBytes: number;
  isPersisted: boolean;
}

export type ActiveTab = 'discover' | 'favorites' | 'offline' | 'library';

export type SearchProvider = 'audius' | 'itunes' | 'local';
