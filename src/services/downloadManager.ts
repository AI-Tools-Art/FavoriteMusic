import type { DownloadProgress, Track } from '../types/music';
import {
  getTrack,
  requestPersistentStorage,
  saveArtworkBlob,
  saveAudioBlob,
  upsertTrack,
} from './db';

const activeControllers = new Map<string, AbortController>();

export function cancelTrackDownload(trackId: string): void {
  const controller = activeControllers.get(trackId);
  if (controller) {
    controller.abort();
    activeControllers.delete(trackId);
  }
}

async function fetchArtworkBestEffort(track: Track): Promise<void> {
  const candidates = [
    ...(track.artworkUrl ? [track.artworkUrl] : []),
    ...(track.artworkMirrors ?? []),
  ];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) continue;
      const blob = await res.blob();
      if (blob.size > 200) {
        await saveArtworkBlob(track.id, blob);
        return;
      }
    } catch {
      // Try next mirror
    }
  }
}

export async function downloadTrackToCache(
  track: Track,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<Track> {
  if (!track.streamUrl) {
    throw new Error('该曲目没有可下载的网络地址');
  }

  // Cancel any in-flight duplicate download for this track
  cancelTrackDownload(track.id);
  const controller = new AbortController();
  activeControllers.set(track.id, controller);

  onProgress?.({
    trackId: track.id,
    status: 'downloading',
    loaded: 0,
    total: 0,
    percent: 0,
  });

  try {
    const response = await fetch(track.streamUrl, {
      signal: controller.signal,
      mode: 'cors',
    });

    if (!response.ok) {
      if (response.status === 403) {
        throw new Error('该音源受版权或节点限制 (403)，无法下载');
      }
      throw new Error(`音频下载失败 (HTTP ${response.status})`);
    }

    const contentType = response.headers.get('content-type') || 'audio/mpeg';
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      throw new Error('返回的内容不是有效音频文件');
    }

    const totalHeader = response.headers.get('content-length');
    const total = totalHeader ? Number.parseInt(totalHeader, 10) : 0;

    let blob: Blob;
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          const percent = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
          onProgress?.({
            trackId: track.id,
            status: 'downloading',
            loaded,
            total,
            percent,
          });
        }
      }
      blob = new Blob(chunks, { type: contentType });
    } else {
      blob = await response.blob();
    }

    if (blob.size < 1024) {
      throw new Error('下载的音频文件过小或已损坏');
    }

    onProgress?.({
      trackId: track.id,
      status: 'saving',
      loaded: blob.size,
      total: blob.size,
      percent: 100,
    });

    // Ask browser to preserve our offline audio cache against eviction
    void requestPersistentStorage();

    await saveAudioBlob(track.id, blob, contentType);
    // Cache artwork in parallel (best effort)
    await fetchArtworkBestEffort(track);

    const existing = await getTrack(track.id);
    const updated: Track = {
      ...(existing ?? track),
      ...track,
      isFavorite: existing?.isFavorite ?? track.isFavorite,
      favoriteAddedAt: existing?.favoriteAddedAt ?? track.favoriteAddedAt,
      isCached: true,
      cachedAt: Date.now(),
      cachedSize: blob.size,
      mimeType: contentType,
    };

    await upsertTrack(updated);
    return updated;
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      throw new Error('已取消下载');
    }
    const message =
      err instanceof TypeError
        ? '跨域限制或网络中断，无法缓存该音频直链'
        : (err as Error).message || '下载失败';
    onProgress?.({
      trackId: track.id,
      status: 'error',
      loaded: 0,
      total: 0,
      percent: 0,
      error: message,
    });
    throw new Error(message);
  } finally {
    activeControllers.delete(track.id);
  }
}
