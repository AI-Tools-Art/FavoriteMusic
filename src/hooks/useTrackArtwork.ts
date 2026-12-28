import { useEffect, useState } from 'react';
import type { Track } from '../types/music';
import { getArtworkBlob } from '../services/db';

const blobUrlCache = new Map<string, string>();

export function invalidateArtworkCache(trackId: string): void {
  const existing = blobUrlCache.get(trackId);
  if (existing) {
    URL.revokeObjectURL(existing);
    blobUrlCache.delete(trackId);
  }
}

export function useTrackArtwork(track: Track | null | undefined): {
  src: string | null;
  onError: () => void;
} {
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(() =>
    track?.id ? blobUrlCache.get(track.id) ?? null : null,
  );
  const [candidateIndex, setCandidateIndex] = useState(0);

  const trackId = track?.id;
  const isCached = track?.isCached;
  const artworkUrl = track?.artworkUrl;
  const mirrorsKey = track?.artworkMirrors?.join('|') ?? '';

  useEffect(() => {
    setCandidateIndex(0);
    if (!trackId) {
      setLocalBlobUrl(null);
      return;
    }

    const existing = blobUrlCache.get(trackId);
    if (existing) {
      setLocalBlobUrl(existing);
      return;
    }

    let cancelled = false;
    void getArtworkBlob(trackId).then((record) => {
      if (cancelled) return;
      if (record?.blob) {
        const url = URL.createObjectURL(record.blob);
        blobUrlCache.set(trackId, url);
        setLocalBlobUrl(url);
      } else {
        setLocalBlobUrl(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [trackId, isCached, artworkUrl, mirrorsKey]);

  const candidates: string[] = [];
  if (localBlobUrl) candidates.push(localBlobUrl);
  if (track?.artworkUrl) candidates.push(track.artworkUrl);
  if (track?.artworkMirrors) {
    for (const mirror of track.artworkMirrors) {
      if (mirror && !candidates.includes(mirror)) {
        candidates.push(mirror);
      }
    }
  }

  const src = candidates[candidateIndex] ?? null;

  const onError = () => {
    setCandidateIndex((prev) => prev + 1);
  };

  return { src, onError };
}
