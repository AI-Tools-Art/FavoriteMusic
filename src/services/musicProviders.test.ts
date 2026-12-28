import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchItunes } from './musicProviders';

describe('searchItunes', () => {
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

  it('uses direct CORS fetch first and parses text/javascript JSON payloads', async () => {
    // Provide minimal window timers in node vitest environment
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

  it('returns empty list for blank query without making network requests', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const tracks = await searchItunes('   ');
    expect(tracks).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
