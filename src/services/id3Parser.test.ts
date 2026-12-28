import { describe, expect, it } from 'vitest';
import { parseFilenameMetadata, parseID3v2Buffer } from './id3Parser';

function createID3v23Tag(frames: { id: string; text: string }[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const frameChunks: Uint8Array[] = [];

  for (const frame of frames) {
    const payload = encoder.encode(frame.text);
    const frameBody = new Uint8Array(1 + payload.length);
    frameBody[0] = 3; // UTF-8
    frameBody.set(payload, 1);

    const header = new Uint8Array(10);
    for (let i = 0; i < 4; i++) header[i] = frame.id.charCodeAt(i);
    const size = frameBody.length;
    header[4] = (size >>> 24) & 0xff;
    header[5] = (size >>> 16) & 0xff;
    header[6] = (size >>> 8) & 0xff;
    header[7] = size & 0xff;

    const combined = new Uint8Array(10 + size);
    combined.set(header, 0);
    combined.set(frameBody, 10);
    frameChunks.push(combined);
  }

  const totalBodySize = frameChunks.reduce((sum, c) => sum + c.length, 0);
  const tag = new Uint8Array(10 + totalBodySize);
  tag[0] = 0x49; // I
  tag[1] = 0x44; // D
  tag[2] = 0x33; // 3
  tag[3] = 3; // v2.3
  tag[4] = 0;
  tag[5] = 0;
  tag[6] = (totalBodySize >>> 21) & 0x7f;
  tag[7] = (totalBodySize >>> 14) & 0x7f;
  tag[8] = (totalBodySize >>> 7) & 0x7f;
  tag[9] = totalBodySize & 0x7f;

  let offset = 10;
  for (const chunk of frameChunks) {
    tag.set(chunk, offset);
    offset += chunk.length;
  }

  return tag.buffer;
}

describe('id3Parser', () => {
  it('parses UTF-8 TIT2, TPE1, TALB frames from ID3v2 buffer', () => {
    const buf = createID3v23Tag([
      { id: 'TIT2', text: '夜曲' },
      { id: 'TPE1', text: '周杰伦' },
      { id: 'TALB', text: '十一月的萧邦' },
    ]);
    const parsed = parseID3v2Buffer(buf);
    expect(parsed.title).toBe('夜曲');
    expect(parsed.artist).toBe('周杰伦');
    expect(parsed.album).toBe('十一月的萧邦');
  });

  it('parses Artist - Title filenames gracefully', () => {
    expect(parseFilenameMetadata('Nujabes - Feather.mp3')).toEqual({
      artist: 'Nujabes',
      title: 'Feather',
    });
    expect(parseFilenameMetadata('Relaxing Rain.flac')).toEqual({
      artist: '本地音乐',
      title: 'Relaxing Rain',
    });
  });
});
