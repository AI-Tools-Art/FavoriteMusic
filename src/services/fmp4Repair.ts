/**
 * Lossless ISO 14496-12 fragmented MP4 (fMP4 / DASH .m4a) header repair.
 *
 * YouTube DASH `.m4a` files contain a `moov/mvex` box alongside non-zero
 * durations in `mvhd`, `tkhd`, and `mdhd`. Apple AVFoundation / iOS Safari
 * adds `moov` duration + summed `moof` fragment durations, reporting 2x track
 * length with trailing silence.
 *
 * This repairer zeroes `mvhd`/`tkhd`/`mdhd` durations and inserts `mvex/mehd`
 * with the original duration, matching ISO 14496-12 and leaving all audio
 * frames (`sidx`/`moof`/`mdat`) byte-for-byte untouched.
 */

const HEADER_PROBE_BYTES = 65536;

interface BoxInfo {
  type: string;
  start: number;
  headerSize: number;
  size: number;
  end: number;
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function readUint64BigInt(view: DataView, offset: number): bigint {
  const hi = BigInt(view.getUint32(offset, false));
  const lo = BigInt(view.getUint32(offset + 4, false));
  return (hi << 32n) | lo;
}

function writeUint64BigInt(view: DataView, offset: number, value: bigint): void {
  view.setUint32(offset, Number((value >> 32n) & 0xffffffffn), false);
  view.setUint32(offset + 4, Number(value & 0xffffffffn), false);
}

function readBox(bytes: Uint8Array, view: DataView, pos: number, limit: number): BoxInfo | null {
  if (pos + 8 > limit) return null;
  let size = view.getUint32(pos, false);
  const type = readFourCC(bytes, pos + 4);
  let headerSize = 8;

  if (size === 1) {
    if (pos + 16 > limit) return null;
    const size64 = readUint64BigInt(view, pos + 8);
    if (size64 > BigInt(limit - pos)) return null;
    size = Number(size64);
    headerSize = 16;
  } else if (size === 0) {
    size = limit - pos;
  }

  if (size < headerSize || pos + size > limit) return null;
  return {
    type,
    start: pos,
    headerSize,
    size,
    end: pos + size,
  };
}

function listChildBoxes(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
): BoxInfo[] {
  const boxes: BoxInfo[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    const box = readBox(bytes, view, pos, end);
    if (!box) break;
    boxes.push(box);
    pos = box.end;
  }
  return boxes;
}

function getMvhdOrMdhdDuration(bytes: Uint8Array, view: DataView, box: BoxInfo): bigint {
  const payload = box.start + box.headerSize;
  if (payload + 20 > box.end) return 0n;
  const version = bytes[payload];
  if (version === 0) {
    return BigInt(view.getUint32(payload + 16, false));
  }
  if (version === 1 && payload + 32 <= box.end) {
    return readUint64BigInt(view, payload + 24);
  }
  return 0n;
}

function zeroMvhdOrMdhdDuration(bytes: Uint8Array, view: DataView, box: BoxInfo): boolean {
  const payload = box.start + box.headerSize;
  if (payload + 20 > box.end) return false;
  const version = bytes[payload];
  if (version === 0) {
    if (view.getUint32(payload + 16, false) === 0) return false;
    view.setUint32(payload + 16, 0, false);
    return true;
  }
  if (version === 1 && payload + 32 <= box.end) {
    if (readUint64BigInt(view, payload + 24) === 0n) return false;
    writeUint64BigInt(view, payload + 24, 0n);
    return true;
  }
  return false;
}

function zeroTkhdDuration(bytes: Uint8Array, view: DataView, box: BoxInfo): boolean {
  const payload = box.start + box.headerSize;
  if (payload + 24 > box.end) return false;
  const version = bytes[payload];
  if (version === 0) {
    if (view.getUint32(payload + 20, false) === 0) return false;
    view.setUint32(payload + 20, 0, false);
    return true;
  }
  if (version === 1 && payload + 36 <= box.end) {
    if (readUint64BigInt(view, payload + 28) === 0n) return false;
    writeUint64BigInt(view, payload + 28, 0n);
    return true;
  }
  return false;
}

function buildMehdBox(duration: bigint): Uint8Array {
  if (duration <= 0xffffffffn) {
    const out = new Uint8Array(16);
    const v = new DataView(out.buffer);
    v.setUint32(0, 16, false);
    out[4] = 0x6d; // m
    out[5] = 0x65; // e
    out[6] = 0x68; // h
    out[7] = 0x64; // d
    v.setUint32(8, 0, false); // version=0, flags=0
    v.setUint32(12, Number(duration), false);
    return out;
  }

  const out = new Uint8Array(20);
  const v = new DataView(out.buffer);
  v.setUint32(0, 20, false);
  out[4] = 0x6d;
  out[5] = 0x65;
  out[6] = 0x68;
  out[7] = 0x64;
  out[8] = 1; // version=1, flags=0
  writeUint64BigInt(v, 12, duration);
  return out;
}

export interface RepairedMoovResult {
  moovStart: number;
  moovEnd: number;
  repairedMoov: Uint8Array;
}

/**
 * Inspects MP4 header bytes containing `ftyp` + `moov`. Returns a patched
 * `moov` box when the file is a fragmented MP4 (`moov/mvex`) with non-zero
 * `mvhd`/`tkhd`/`mdhd` durations, or `null` if no repair is needed.
 */
export function repairFragmentedMp4HeaderBytes(
  headerBytes: Uint8Array,
): RepairedMoovResult | null {
  if (headerBytes.byteLength < 16) return null;
  const view = new DataView(
    headerBytes.buffer,
    headerBytes.byteOffset,
    headerBytes.byteLength,
  );

  const firstBox = readBox(headerBytes, view, 0, headerBytes.byteLength);
  if (!firstBox || firstBox.type !== 'ftyp') return null;

  let moovBox: BoxInfo | null = null;
  let pos = firstBox.end;
  while (pos + 8 <= headerBytes.byteLength) {
    const box = readBox(headerBytes, view, pos, headerBytes.byteLength);
    if (!box) break;
    if (box.type === 'moov') {
      moovBox = box;
      break;
    }
    if (box.type === 'mdat' || box.type === 'moof') {
      // Audio payload starts before moov; not a standard YouTube DASH fMP4
      break;
    }
    pos = box.end;
  }

  if (!moovBox || moovBox.headerSize !== 8) return null;

  // Work on a mutable copy of the moov box
  const moovCopy = new Uint8Array(headerBytes.slice(moovBox.start, moovBox.end));
  const moovView = new DataView(moovCopy.buffer);
  const children = listChildBoxes(moovCopy, moovView, 8, moovCopy.byteLength);

  const mvexBox = children.find((b) => b.type === 'mvex');
  if (!mvexBox || mvexBox.headerSize !== 8) {
    // Non-fragmented MP4/M4A: do not touch
    return null;
  }

  const mvhdBox = children.find((b) => b.type === 'mvhd');
  const origMvhdDuration = mvhdBox ? getMvhdOrMdhdDuration(moovCopy, moovView, mvhdBox) : 0n;

  let changed = false;
  if (mvhdBox && zeroMvhdOrMdhdDuration(moovCopy, moovView, mvhdBox)) {
    changed = true;
  }

  for (const child of children) {
    if (child.type !== 'trak') continue;
    const trakChildren = listChildBoxes(
      moovCopy,
      moovView,
      child.start + child.headerSize,
      child.end,
    );
    for (const tc of trakChildren) {
      if (tc.type === 'tkhd') {
        if (zeroTkhdDuration(moovCopy, moovView, tc)) changed = true;
      } else if (tc.type === 'mdia') {
        const mdiaChildren = listChildBoxes(
          moovCopy,
          moovView,
          tc.start + tc.headerSize,
          tc.end,
        );
        for (const mc of mdiaChildren) {
          if (mc.type === 'mdhd') {
            if (zeroMvhdOrMdhdDuration(moovCopy, moovView, mc)) changed = true;
          }
        }
      }
    }
  }

  const mvexChildren = listChildBoxes(
    moovCopy,
    moovView,
    mvexBox.start + mvexBox.headerSize,
    mvexBox.end,
  );
  const hasMehd = mvexChildren.some((b) => b.type === 'mehd');

  if (!changed) {
    return null;
  }

  if (!hasMehd && origMvhdDuration > 0n) {
    const mehd = buildMehdBox(origMvhdDuration);
    const insertAt = mvexBox.start + mvexBox.headerSize;
    const patched = new Uint8Array(moovCopy.byteLength + mehd.byteLength);
    patched.set(moovCopy.subarray(0, insertAt), 0);
    patched.set(mehd, insertAt);
    patched.set(moovCopy.subarray(insertAt), insertAt + mehd.byteLength);

    const patchedView = new DataView(patched.buffer);
    // Update moov size & mvex size
    patchedView.setUint32(0, patched.byteLength, false);
    patchedView.setUint32(mvexBox.start, mvexBox.size + mehd.byteLength, false);

    return {
      moovStart: moovBox.start,
      moovEnd: moovBox.end,
      repairedMoov: patched,
    };
  }

  return {
    moovStart: moovBox.start,
    moovEnd: moovBox.end,
    repairedMoov: moovCopy,
  };
}

/**
 * Ensures a valid audio MIME type so iOS Safari's HTMLAudioElement never
 * rejects a `blob:` URL due to empty or `application/octet-stream` type.
 */
export function normalizeAudioMimeType(
  mimeType?: string,
  hint?: string,
): string {
  const cleaned = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleaned.startsWith('audio/') && cleaned !== 'audio/octet-stream') {
    return cleaned === 'audio/x-m4a' || cleaned === 'audio/m4a' ? 'audio/mp4' : cleaned;
  }

  const lowerHint = (hint || '').toLowerCase();
  if (/\.m4a(\?|$)|\.mp4(\?|$)/.test(lowerHint)) return 'audio/mp4';
  if (/\.mp3(\?|$)/.test(lowerHint)) return 'audio/mpeg';
  if (/\.aac(\?|$)/.test(lowerHint)) return 'audio/aac';
  if (/\.wav(\?|$)/.test(lowerHint)) return 'audio/wav';
  if (/\.flac(\?|$)/.test(lowerHint)) return 'audio/flac';
  if (/\.ogg(\?|$)/.test(lowerHint)) return 'audio/ogg';
  if (/\.webm(\?|$)/.test(lowerHint)) return 'audio/webm';
  return 'audio/mp4';
}

/**
 * Quick integrity check on cached audio bytes to detect truncated or
 * corrupted IndexedDB blobs (or accidentally cached HTML/JSON error pages).
 */
export function isLikelyValidAudioBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 512) return false;
  // Reject HTML / JSON responses accidentally saved as audio
  let i = 0;
  while (i < Math.min(bytes.byteLength, 32) && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) {
    i += 1;
  }
  if (i < bytes.byteLength && (bytes[i] === 0x3c /* '<' */ || bytes[i] === 0x7b /* '{' */)) {
    return false;
  }
  return true;
}

/**
 * Inspects a Blob and returns a fully materialized, contiguous repaired Blob
 * if it is a fragmented MP4 with the iOS 2x-duration bug, or `null` if already
 * healthy / not an fMP4.
 *
 * NOTE: We intentionally materialize the full contiguous Uint8Array rather than
 * passing `blob.slice(...)` into `new Blob(...)`, because iOS Safari/WebKit can
 * corrupt sliced IndexedDB-backed Blobs when stored back into IndexedDB.
 */
export async function repairFragmentedMp4Blob(blob: Blob): Promise<Blob | null> {
  if (blob.size < 64) return null;

  const probeLen = Math.min(blob.size, HEADER_PROBE_BYTES);
  const probeBuf = await blob.slice(0, probeLen).arrayBuffer();
  const probeBytes = new Uint8Array(probeBuf);

  // Fast reject non-MP4 (e.g. MP3/FLAC/OGG/WAV) before reading full payload
  if (
    probeBytes.byteLength < 16 ||
    probeBytes[4] !== 0x66 || // f
    probeBytes[5] !== 0x74 || // t
    probeBytes[6] !== 0x79 || // y
    probeBytes[7] !== 0x70 // p
  ) {
    return null;
  }

  const repaired = repairFragmentedMp4HeaderBytes(probeBytes);
  if (!repaired) return null;

  // Materialize full contiguous bytes to avoid WebKit sliced-IDB-Blob bugs
  const fullBuf = await blob.arrayBuffer();
  const fullBytes = new Uint8Array(fullBuf);
  if (fullBytes.byteLength < repaired.moovEnd) {
    return null;
  }

  const tailLen = fullBytes.byteLength - repaired.moovEnd;
  const out = new Uint8Array(repaired.moovStart + repaired.repairedMoov.byteLength + tailLen);
  out.set(fullBytes.subarray(0, repaired.moovStart), 0);
  out.set(repaired.repairedMoov, repaired.moovStart);
  out.set(fullBytes.subarray(repaired.moovEnd), repaired.moovStart + repaired.repairedMoov.byteLength);

  return new Blob([out], {
    type: normalizeAudioMimeType(blob.type, '.m4a'),
  });
}
