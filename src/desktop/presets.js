// Desktop output presets, defined as the exact ffmpeg argument sets the desktop
// runtime runs, with the ffprobe values each one must produce. Names and shapes
// follow the leaders: DaVinci Resolve, Premiere, EDIUS, Topaz.
// Every preset is labelled lossless or lossy. Nothing here is claimed to work on
// Windows until it has run there; these definitions are verified on Linux ffmpeg.

export const PRESETS = [
  {
    id: 'prores-4444',
    label: 'ProRes 4444 (master, lossless-ish)',
    lossless: false,
    note: '12-bit 4:4:4:4, the Mac master. Not mathematically lossless; PSNR is measured in the test.',
    container: 'mov',
    ext: 'mov',
    video: ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuv444p12le', '-vendor', 'apl0'],
    audio: ['-c:a', 'pcm_s24le'],
    expect: { codec: 'prores', profile: '4444', pix_fmt: 'yuv444p12le' },
  },
  {
    id: 'prores-422hq',
    label: 'ProRes 422 HQ (master, lossless-ish)',
    lossless: false,
    note: '10-bit 4:2:2, the common broadcast master.',
    container: 'mov',
    ext: 'mov',
    video: ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0'],
    audio: ['-c:a', 'pcm_s24le'],
    expect: { codec: 'prores', profile: 'HQ', pix_fmt: 'yuv422p10le' },
  },
  {
    id: 'dnxhr-hqx',
    label: 'DNxHR HQX (master, lossless-ish)',
    lossless: false,
    note: '12-bit 4:2:2, the Avid and EDIUS interchange master.',
    container: 'mov',
    ext: 'mov',
    video: ['-c:v', 'dnxhd', '-profile:v', 'dnxhr_hqx', '-pix_fmt', 'yuv422p10le'],
    audio: ['-c:a', 'pcm_s24le'],
    expect: { codec: 'dnxhd', profile: 'HQX', pix_fmt: 'yuv422p10le' },
  },
  {
    id: 'ffv1-master',
    label: 'FFV1 (master, lossless)',
    lossless: true,
    note: 'Mathematically lossless. Keeps the source pixel format so the round trip is exact.',
    container: 'mkv',
    ext: 'mkv',
    video: ['-c:v', 'ffv1', '-level', '3', '-g', '1', '-slices', '4', '-slicecrc', '1'],
    audio: ['-c:a', 'copy'],
    expect: { codec: 'ffv1', pix_fmt: 'yuv420p' },
  },
  {
    id: 'h264-delivery',
    label: 'H.264 delivery (lossy)',
    lossless: false,
    note: 'For sharing. High profile, CRF 20, faststart, audio copied.',
    container: 'mp4',
    ext: 'mp4',
    video: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv'],
    audio: ['-c:a', 'copy'],
    expect: { codec: 'h264', profile: 'High', pix_fmt: 'yuv420p' },
  },
  {
    id: 'hevc-delivery',
    label: 'HEVC delivery (lossy)',
    lossless: false,
    note: 'For sharing when size matters. hvc1 tag so it plays on Apple devices, audio copied.',
    container: 'mp4',
    ext: 'mp4',
    video: ['-c:v', 'libx265', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', '-movflags', '+faststart', '-x265-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709:range=limited'],
    audio: ['-c:a', 'copy'],
    expect: { codec: 'hevc', pix_fmt: 'yuv420p' },
  },
  {
    id: 'png-sequence',
    label: 'PNG image sequence (lossless, intermediate)',
    lossless: true,
    note: 'One file per frame. An intermediate, not a deliverable.',
    container: 'image2',
    ext: 'png',
    video: ['-c:v', 'png', '-pix_fmt', 'rgb24', '-start_number', '1'],
    audio: null,
    expect: { codec: 'png' },
  },
];

// Colour tags written on every preset that can carry them, so a master and a
// delivery file agree with each other and with the source.
export const COLOUR_ARGS = [
  '-color_primaries', 'bt709',
  '-color_trc', 'bt709',
  '-colorspace', 'bt709',
  '-color_range', 'tv',
];

export function argsFor(preset, input, output) {
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', input];
  args.push(...preset.video);
  if (preset.container !== 'image2') args.push(...COLOUR_ARGS);
  if (preset.audio) args.push(...preset.audio);
  if (preset.container === 'image2') args.push('-f', 'image2');
  args.push(output);
  return args;
}
