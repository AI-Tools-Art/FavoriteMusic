import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isLikelyValidAudioBytes,
  normalizeAudioMimeType,
  repairFragmentedMp4Blob,
  repairFragmentedMp4HeaderBytes,
} from './fmp4Repair';

/**
 * Constructs a broken YouTube-DASH-style fMP4 copy from a fixed fMP4 file by
 * stripping `mvex/mehd` and restoring non-zero durations in `mvhd`, `tkhd`, `mdhd`.
 */
function simulatePre36d0d6bBrokenFmp4(fixedBytes: Uint8Array, durationSamples: number): Uint8Array {
  const ftypSize = new DataView(fixedBytes.buffer, fixedBytes.byteOffset).getUint32(0, false);
  const moovStart = ftypSize;
  const moovSize = new DataView(fixedBytes.buffer, fixedBytes.byteOffset).getUint32(moovStart, false);
  const moovEnd = moovStart + moovSize;

  const moov = new Uint8Array(fixedBytes.slice(moovStart, moovEnd));
  const mv = new DataView(moov.buffer);

  // Locate mvex/mehd inside moov (right after mvhd)
  let pos = 8;
  let mvexStart = -1;
  let mvexSize = 0;
  let mehdStart = -1;
  let mehdSize = 0;

  while (pos + 8 <= moov.byteLength) {
    const sz = mv.getUint32(pos, false);
    const type = String.fromCharCode(moov[pos + 4], moov[pos + 5], moov[pos + 6], moov[pos + 7]);
    if (type === 'mvhd') {
      mv.setUint32(pos + 8 + 16, durationSamples, false);
    } else if (type === 'mvex') {
      mvexStart = pos;
      mvexSize = sz;
      let p2 = pos + 8;
      while (p2 + 8 <= pos + sz) {
        const s2 = mv.getUint32(p2, false);
        const t2 = String.fromCharCode(moov[p2 + 4], moov[p2 + 5], moov[p2 + 6], moov[p2 + 7]);
        if (t2 === 'mehd') {
          mehdStart = p2;
          mehdSize = s2;
          break;
        }
        p2 += s2;
      }
    } else if (type === 'trak') {
      let p2 = pos + 8;
      while (p2 + 8 <= pos + sz) {
        const s2 = mv.getUint32(p2, false);
        const t2 = String.fromCharCode(moov[p2 + 4], moov[p2 + 5], moov[p2 + 6], moov[p2 + 7]);
        if (t2 === 'tkhd') {
          mv.setUint32(p2 + 8 + 20, durationSamples, false);
        } else if (t2 === 'mdia') {
          let p3 = p2 + 8;
          while (p3 + 8 <= p2 + s2) {
            const s3 = mv.getUint32(p3, false);
            const t3 = String.fromCharCode(moov[p3 + 4], moov[p3 + 5], moov[p3 + 6], moov[p3 + 7]);
            if (t3 === 'mdhd') {
              mv.setUint32(p3 + 8 + 16, durationSamples, false);
            }
            p3 += s3;
          }
        }
        p2 += s2;
      }
    }
    pos += sz;
  }

  expect(mvexStart).toBeGreaterThan(0);
  expect(mehdStart).toBeGreaterThan(0);

  // Strip mehd and adjust mvex & moov sizes
  const brokenMoov = new Uint8Array(moov.byteLength - mehdSize);
  brokenMoov.set(moov.subarray(0, mehdStart), 0);
  brokenMoov.set(moov.subarray(mehdStart + mehdSize), mehdStart);
  const bmv = new DataView(brokenMoov.buffer);
  bmv.setUint32(0, brokenMoov.byteLength, false);
  bmv.setUint32(mvexStart, mvexSize - mehdSize, false);

  const out = new Uint8Array(fixedBytes.byteLength - mehdSize);
  out.set(fixedBytes.subarray(0, moovStart), 0);
  out.set(brokenMoov, moovStart);
  out.set(fixedBytes.subarray(moovEnd), moovStart + brokenMoov.byteLength);
  return out;
}

describe('fmp4Repair', () => {
  it('returns null for non-MP4 buffers (e.g., MP3)', () => {
    const mp3Bytes = new Uint8Array([
      0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(repairFragmentedMp4HeaderBytes(mp3Bytes)).toBeNull();
  });

  it('repairs broken fMP4 byte-for-byte identically to public/music/房東的貓 - 雲煙成雨.m4a', async () => {
    const fixedPath = path.resolve(process.cwd(), 'public/music/房東的貓 - 雲煙成雨.m4a');
    const expectedFixed = fs.readFileSync(fixedPath);

    // 10638336 is the exact mehd fragment_duration of 房東的貓 - 雲煙成雨.m4a
    const brokenBytes = simulatePre36d0d6bBrokenFmp4(expectedFixed, 10638336);
    expect(brokenBytes.byteLength).toBe(expectedFixed.byteLength - 16);

    const brokenBlob = new Blob([brokenBytes], { type: 'audio/mp4' });
    const repairedBlob = await repairFragmentedMp4Blob(brokenBlob);

    expect(repairedBlob).not.toBeNull();
    const repairedBytes = new Uint8Array(await repairedBlob!.arrayBuffer());
    expect(repairedBytes.byteLength).toBe(expectedFixed.byteLength);
    expect(Buffer.compare(Buffer.from(repairedBytes), expectedFixed)).toBe(0);

    // Idempotent: second pass returns null
    expect(await repairFragmentedMp4Blob(repairedBlob!)).toBeNull();
  });

  it('is a no-op on already-repaired repo m4a files', async () => {
    const fixedPath = path.resolve(process.cwd(), 'public/music/房東的貓 - 雲煙成雨.m4a');
    const fixedBytes = fs.readFileSync(fixedPath);
    const fixedBlob = new Blob([fixedBytes], { type: 'audio/mp4' });
    expect(await repairFragmentedMp4Blob(fixedBlob)).toBeNull();
  });

  it('normalizes missing or generic audio MIME types for Safari blob playback', () => {
    expect(normalizeAudioMimeType('', 'repo:song.m4a')).toBe('audio/mp4');
    expect(normalizeAudioMimeType('application/octet-stream', 'https://example.com/a.mp3')).toBe(
      'audio/mpeg',
    );
    expect(normalizeAudioMimeType('audio/x-m4a')).toBe('audio/mp4');
    expect(normalizeAudioMimeType('audio/mpeg; charset=binary')).toBe('audio/mpeg');
  });

  it('rejects truncated or HTML/JSON error payloads in audio integrity check', () => {
    expect(isLikelyValidAudioBytes(new Uint8Array(100))).toBe(false);
    const htmlPayload = new Uint8Array(1024);
    htmlPayload.set(new TextEncoder().encode('<!DOCTYPE html><html>404</html>'));
    expect(isLikelyValidAudioBytes(htmlPayload)).toBe(false);

    const jsonPayload = new Uint8Array(1024);
    jsonPayload.set(new TextEncoder().encode('  {"error":"not found"}'));
    expect(isLikelyValidAudioBytes(jsonPayload)).toBe(false);

    const validAudio = new Uint8Array(2048);
    validAudio.set([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    expect(isLikelyValidAudioBytes(validAudio)).toBe(true);
  });
});
