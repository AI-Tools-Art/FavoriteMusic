export interface ParsedID3Metadata {
  title?: string;
  artist?: string;
  album?: string;
  artworkBlob?: Blob;
}

function readSynchsafeInt(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function decodeTextFrame(data: Uint8Array): string {
  if (data.length < 2) return '';
  const encoding = data[0];
  const payload = data.subarray(1);

  try {
    let text = '';
    if (encoding === 0) {
      text = new TextDecoder('iso-8859-1').decode(payload);
    } else if (encoding === 1) {
      // UTF-16 with BOM
      if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
        text = new TextDecoder('utf-16le').decode(payload.subarray(2));
      } else if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
        text = new TextDecoder('utf-16be').decode(payload.subarray(2));
      } else {
        text = new TextDecoder('utf-16le').decode(payload);
      }
    } else if (encoding === 2) {
      text = new TextDecoder('utf-16be').decode(payload);
    } else {
      text = new TextDecoder('utf-8').decode(payload);
    }
    return text.replace(/\0+$/g, '').trim();
  } catch {
    return '';
  }
}

function parseApicFrame(data: Uint8Array): Blob | undefined {
  if (data.length < 6) return undefined;
  const encoding = data[0];
  let cursor = 1;

  // Null-terminated MIME type (Latin-1)
  const mimeEnd = data.indexOf(0, cursor);
  if (mimeEnd === -1 || mimeEnd > 64) return undefined;
  const mimeRaw = new TextDecoder('iso-8859-1').decode(data.subarray(cursor, mimeEnd));
  const mimeType = mimeRaw.includes('/') ? mimeRaw : 'image/jpeg';
  cursor = mimeEnd + 1;

  // Picture type byte
  cursor += 1;
  if (cursor >= data.length) return undefined;

  // Skip description (terminated by 0x00 or 0x00 0x00 for UTF-16)
  if (encoding === 1 || encoding === 2) {
    while (cursor + 1 < data.length) {
      if (data[cursor] === 0 && data[cursor + 1] === 0) {
        cursor += 2;
        break;
      }
      cursor += 2;
    }
  } else {
    const descEnd = data.indexOf(0, cursor);
    if (descEnd === -1) return undefined;
    cursor = descEnd + 1;
  }

  if (cursor >= data.length) return undefined;
  const imageBytes = data.slice(cursor);
  if (imageBytes.length < 16) return undefined;
  return new Blob([imageBytes], { type: mimeType });
}

/**
 * Lightweight browser-native ID3v2.3 / ID3v2.4 metadata parser.
 * Reads TIT2 (title), TPE1 (artist), TALB (album), and APIC (cover image).
 */
export function parseID3v2Buffer(buffer: ArrayBuffer): ParsedID3Metadata {
  const bytes = new Uint8Array(buffer);
  const result: ParsedID3Metadata = {};

  if (bytes.length < 10) return result;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return result;
  }

  const versionMajor = bytes[3];
  if (versionMajor !== 3 && versionMajor !== 4) return result;

  const flags = bytes[5];
  const tagSize = readSynchsafeInt(bytes, 6);
  const endOffset = Math.min(bytes.length, 10 + tagSize);

  let offset = 10;
  // Skip extended header if present (bit 6)
  if (flags & 0x40) {
    if (offset + 4 > endOffset) return result;
    const extSize =
      versionMajor === 4
        ? readSynchsafeInt(bytes, offset)
        : readUint32BE(bytes, offset);
    offset += versionMajor === 4 ? extSize : extSize + 4;
  }

  while (offset + 10 <= endOffset) {
    if (bytes[offset] === 0) break;

    const frameId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3],
    );

    const frameSize =
      versionMajor === 4
        ? readSynchsafeInt(bytes, offset + 4)
        : readUint32BE(bytes, offset + 4);

    if (frameSize <= 0 || offset + 10 + frameSize > endOffset) break;

    const frameData = bytes.subarray(offset + 10, offset + 10 + frameSize);

    if (frameId === 'TIT2' && !result.title) {
      const val = decodeTextFrame(frameData);
      if (val) result.title = val;
    } else if (frameId === 'TPE1' && !result.artist) {
      const val = decodeTextFrame(frameData);
      if (val) result.artist = val;
    } else if (frameId === 'TALB' && !result.album) {
      const val = decodeTextFrame(frameData);
      if (val) result.album = val;
    } else if (frameId === 'APIC' && !result.artworkBlob) {
      result.artworkBlob = parseApicFrame(frameData);
    }

    offset += 10 + frameSize;
  }

  return result;
}

export function parseFilenameMetadata(filename: string): {
  title: string;
  artist: string;
} {
  const withoutExt = filename.replace(/\.[^/.]+$/, '').trim();
  const dashSplit = withoutExt.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2 && dashSplit[0].trim() && dashSplit[1].trim()) {
    return {
      artist: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(' - ').trim(),
    };
  }
  return {
    title: withoutExt || '未知曲目',
    artist: '本地音乐',
  };
}
