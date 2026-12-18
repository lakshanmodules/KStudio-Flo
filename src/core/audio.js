// Audio track handling that never re-encodes: read the encoded AAC samples out
// of the source MP4, hand them to a muxer unchanged, or write them to an ADTS
// file beside a lossless frame sequence. The payload bytes are the source bytes.

function readDescriptorLength(dv, p, end) {
  let len = 0;
  let b;
  do {
    if (p >= end) break;
    b = dv.getUint8(p++);
    len = (len << 7) | (b & 0x7f);
  } while (b & 0x80);
  return { len, next: p };
}

// Pull the AudioSpecificConfig out of the esds descriptor chain.
export function readAsc(dv, esds) {
  let p = esds.dataStart + 4;
  const end = esds.end;
  let asc = null;
  while (p < end) {
    const tag = dv.getUint8(p++);
    const { len, next } = readDescriptorLength(dv, p, end);
    const body = next;
    if (tag === 0x03) {
      p = body + 3; // ES_ID(2) + flags(1)
    } else if (tag === 0x04) {
      p = body + 13; // oti(1) + streamType(1) + buffer(3) + maxBr(4) + avgBr(4)
    } else if (tag === 0x05) {
      asc = new Uint8Array(dv.buffer, dv.byteOffset + body, len);
      break;
    } else {
      p = body + len;
    }
  }
  return asc;
}

const SR_INDEX = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

function adtsHeader(payloadLength, sampleRate, channels, profile = 1) {
  const total = payloadLength + 7;
  const sri = Math.max(0, SR_INDEX.indexOf(sampleRate));
  const h = new Uint8Array(7);
  h[0] = 0xff;
  h[1] = 0xf1; // MPEG-4, layer 0, no CRC
  h[2] = ((profile - 1) << 6) | (sri << 2) | ((channels >> 2) & 1);
  h[3] = ((channels & 3) << 6) | ((total >> 11) & 3);
  h[4] = (total >> 3) & 0xff;
  h[5] = ((total & 7) << 5) | 0x1f;
  h[6] = 0xfc;
  return h;
}

export function audioInfo(clip) {
  const a = clip.audio;
  if (!a) return { hasAudio: false };
  return {
    hasAudio: true,
    codec: a.format,
    sampleRate: Math.round(a.sampleRate || 0),
    channels: a.channels || 0,
    samples: a.sizes.length,
    ascBytes: a.asc ? a.asc.length : 0,
    ascHex: a.asc ? Array.from(a.asc).map((b) => b.toString(16).padStart(2, '0')).join('') : null,
  };
}

// The source samples as muxer-ready chunks: same bytes, same timing, no encode.
export function encodedAudioChunks(clip) {
  const a = clip.audio;
  if (!a) return [];
  const usPerTick = 1e6 / a.timescale;
  const out = [];
  for (let k = 0; k < a.sizes.length; k++) {
    const data = new Uint8Array(clip.buffer, a.sampleOffsets[k], a.sizes[k]);
    out.push(new EncodedAudioChunk({
      type: 'key',
      timestamp: Math.round(a.dts[k] * usPerTick),
      duration: Math.round(((a.dts[1] ?? 0) - a.dts[0] || 0) * usPerTick),
      data,
    }));
  }
  return out;
}

// The same samples as a playable ADTS (.aac) file, byte-identical payloads.
export function adtsStream(clip) {
  const a = clip.audio;
  if (!a) return null;
  const sr = Math.round(a.sampleRate || 44100);
  const ch = a.channels || 2;
  const parts = [];
  let total = 0;
  for (let k = 0; k < a.sizes.length; k++) {
    const payload = new Uint8Array(clip.buffer, a.sampleOffsets[k], a.sizes[k]);
    const head = adtsHeader(payload.length, sr, ch);
    parts.push(head, payload);
    total += head.length + payload.length;
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const part of parts) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

// FNV over the encoded payloads, so a test can show the bytes did not change.
export function audioPayloadHash(clip) {
  const a = clip.audio;
  if (!a) return null;
  let h = 2166136261;
  let bytes = 0;
  for (let k = 0; k < a.sizes.length; k++) {
    const view = new Uint8Array(clip.buffer, a.sampleOffsets[k], a.sizes[k]);
    bytes += view.length;
    for (let i = 0; i < view.length; i++) {
      h ^= view[i];
      h = Math.imul(h, 16777619);
    }
  }
  return { hash: (h >>> 0).toString(16).padStart(8, '0'), bytes, samples: a.sizes.length };
}
