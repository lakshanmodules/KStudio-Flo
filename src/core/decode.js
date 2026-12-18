// Frame access through WebCodecs. Decodes an MP4 with VideoDecoder and hands
// each frame to a callback in presentation order. No <video> element, so it
// does not depend on a compositor (headless Chrome cannot seek a media element,
// which is what made the first harness pass read the same frame 150 times).

import { readMp4 } from './mp4.js';

export async function readClipInfo(src) {
  const res = await fetch(src);
  const buf = await res.arrayBuffer();
  const info = readMp4(buf);
  if (!info.video) throw new Error('this file has no video track the page can read');
  const v = info.video;
  const frames = v.sizes.length;
  const duration = frames ? (v.cts[frames - 1] + (v.dts[1] - v.dts[0] || 0)) / v.timescale : 0;
  return {
    buffer: buf,
    track: v,
    width: v.width,
    height: v.height,
    frames,
    timescale: v.timescale,
    duration,
    fps: frames > 1 ? v.timescale / (v.dts[1] - v.dts[0]) : 0,
    codec: v.codec,
    audio: info.audio || null,
    hasAudio: !!info.audio,
  };
}

export async function forEachFrame(clip, onFrame, { maxInFlight = 6 } = {}) {
  const v = clip.track;
  const config = {
    codec: v.codec,
    codedWidth: clip.width,
    codedHeight: clip.height,
    description: v.description || undefined,
  };
  let supported = true;
  try {
    const s = await VideoDecoder.isConfigSupported(config);
    supported = !!s.supported;
  } catch {
    supported = false;
  }
  if (!supported) throw new Error('this browser cannot decode ' + v.codec);

  let failure = null;
  let chain = Promise.resolve();
  let index = 0;
  const decoder = new VideoDecoder({
    output: (frame) => {
      const i = index++;
      chain = chain
        .then(() => onFrame(frame, i))
        .catch((e) => { failure = failure || e; })
        .finally(() => frame.close());
    },
    error: (e) => { failure = failure || e; },
  });
  decoder.configure(config);

  const usPerTick = 1e6 / v.timescale;
  for (let k = 0; k < v.sizes.length; k++) {
    if (failure) break;
    const isKey = v.sync ? v.sync.has(k) : k === 0;
    const chunk = new EncodedVideoChunk({
      type: isKey ? 'key' : 'delta',
      timestamp: Math.round(v.cts[k] * usPerTick),
      duration: Math.round((v.dts[1] !== undefined ? v.dts[1] - v.dts[0] : 0) * usPerTick),
      data: new Uint8Array(clip.buffer, v.sampleOffsets[k], v.sizes[k]),
    });
    decoder.decode(chunk);
    while (decoder.decodeQueueSize > maxInFlight && !failure) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await decoder.flush();
  await chain;
  decoder.close();
  if (failure) throw failure;
  return index;
}
