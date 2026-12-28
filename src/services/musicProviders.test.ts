import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchRepoPreloadedTracks,
  searchItunes,
  searchJamendo,
} from './musicProviders';

describe('musicProviders', () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('uses direct CORS fetch first for iTunes and parses text/javascript JSON payloads', async () => {
    Object.defineProperty(globalThis, 'window', {
      value: globalThis,
      configurable: true,
      writable: true,
    });

    const mockPayload = JSON.stringify({
      resultCount: 1,
      results: [
        {
          trackId: 12345,
          trackName: '七里香',
          artistName: '周杰伦',
          collectionName: '七里香',
          previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg',
          primaryGenreName: 'Mandopop',
        },
      ],
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => mockPayload,
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const tracks = await searchItunes('周杰伦', 5);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('https://itunes.apple.com/search?');
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      id: 'itunes:12345',
      title: '七里香',
      artist: '周杰伦',
      source: 'itunes',
      isPreview: true,
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/600x600bb.jpg',
      streamUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
    });
  });

  it('returns empty list for blank iTunes query without making network requests', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const tracks = await searchItunes('   ');
    expect(tracks).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps Jamendo search results to CORS-friendly full MP3 stream URLs', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        headers: { status: 'success' },
        results: [
          {
            id: '1214935',
            name: 'Wish You Were Here',
            artist_name: 'The.madpix.project',
            album_name: 'Liquid',
            duration: 270,
            image: 'https://usercontent.jamendo.com?type=album&id=1&width=300&trackid=1214935',
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const tracks = await searchJamendo('piano', 10);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      id: 'jamendo:1214935',
      title: 'Wish You Were Here',
      artist: 'The.madpix.project',
      duration: 270,
      source: 'jamendo',
      isPreview: false,
      streamUrl: 'https://mp3d.jamendo.com/?trackid=1214935&format=mp32',
      artworkUrl: 'https://usercontent.jamendo.com?type=album&id=1&width=400&trackid=1214935',
    });
  });

  it('maps GitHub repo preloaded tracks from music/manifest.json with encoded URLs', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        tracks: [
          {
            file: '华语/周杰伦 - 晴天.mp3',
            title: '晴天',
            artist: '周杰伦',
            artwork: '华语/周杰伦 - 晴天.jpg',
            size: 4200000,
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const tracks = await fetchRepoPreloadedTracks();
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      id: 'repo:华语/周杰伦 - 晴天.mp3',
      title: '晴天',
      artist: '周杰伦',
      source: 'repo',
      isPreview: false,
    });
    expect(tracks[0].streamUrl).toContain('music/%E5%8D%8E%E8%AF%AD/%E5%91%A8%E6%9D%B0%E4%BC%A6%20-%20%E6%99%B4%E5%A4%A9.mp3');
    expect(tracks[0].artworkUrl).toContain('music/%E5%8D%8E%E8%AF%AD/%E5%91%A8%E6%9D%B0%E4%BC%A6%20-%20%E6%99%B4%E5%A4%A9.jpg');
  });
});
