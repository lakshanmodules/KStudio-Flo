// Probe: what can this browser decode and encode? Decides the pipeline shape.
(async () => {
  const dec = {};
  for (const codec of ['avc1.42E01E', 'avc1.64001F', 'hvc1.1.6.L93.B0', 'vp09.00.10.08', 'vp8', 'av01.0.04M.08']) {
    try {
      const s = await VideoDecoder.isConfigSupported({ codec, codedWidth: 960, codedHeight: 540 });
      dec[codec] = !!s.supported;
    } catch (e) {
      dec[codec] = 'err:' + e.name;
    }
  }
  const enc = {};
  for (const codec of ['avc1.42E01E', 'avc1.42001F', 'vp09.00.10.08', 'vp8', 'av01.0.04M.08']) {
    try {
      const s = await VideoEncoder.isConfigSupported({ codec, width: 960, height: 540, bitrate: 6000000, framerate: 30 });
      enc[codec] = !!s.supported;
    } catch (e) {
      enc[codec] = 'err:' + e.name;
    }
  }
  const aud = {};
  for (const codec of ['mp4a.40.2', 'opus']) {
    try {
      const s = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
      aud[codec] = !!s.supported;
    } catch (e) {
      aud[codec] = 'err:' + e.name;
    }
  }
  return {
    probe: { decode: dec, encode: enc, audioEncode: aud, hasWebCodecs: typeof VideoDecoder !== 'undefined' },
  };
})();
