// KStudio Flo: engine registry and capability gate. One rule, in code: the desktop build is
// the full experience, the browser build is the light one, and an engine that is
// not present is reported absent with a reason instead of being faked or hidden
// behind a button that does nothing.

export const PRODUCT = 'KStudio Flo';

export const MODULES = {
  stabilise: 'Flo Stabilise',
  upscale: 'Flo Upscale',
  proxy: 'Flo Transcode',
  repair: 'Flo Repair',
};

export const ENGINES = {
  vidstab: { name: 'vid.stab', licence: 'GPL-2.0+', runs: 'desktop', what: 'Two-pass stabiliser: analyse, then transform. Estimates translation and rotation.' },
  gyroflow: { name: 'Gyroflow', licence: 'GPL-3.0', runs: 'desktop', what: 'Gyro-based stabilisation with rolling-shutter and lens correction.' },
  'realesrgan-ncnn': { name: 'realesrgan-ncnn-vulkan', licence: 'BSD-3-Clause', runs: 'desktop', what: 'Real-ESRGAN on the GPU through Vulkan, batch folders.' },
  'libx264': { name: 'libx264', licence: 'GPL-2.0+', runs: 'desktop', what: 'Software H.264 for proxies and lossless-ish encodes.' },
  nvenc: { name: 'NVENC / QSV / AMF', licence: 'platform', runs: 'desktop', what: 'Hardware H.264/H.265 encode.' },
  'ort-web': { name: 'ONNX Runtime Web', licence: 'MIT', runs: 'browser', what: 'Runs Real-ESRGAN weights in the page, WebGPU when present, WASM otherwise.' },
  webcodecs: { name: 'WebCodecs', licence: 'platform', runs: 'browser', what: 'Frame-exact decode and encode, no media element needed.' },
  png: { name: 'PNG', licence: 'public domain', runs: 'browser', what: 'The only lossless video output a browser page can write.' },
  webgpu: { name: 'WebGPU', licence: 'platform', runs: 'browser', what: 'GPU execution provider for ONNX Runtime.' },
  threads: { name: 'WASM threads', licence: 'platform', runs: 'browser', what: 'Multi-threaded WASM, needs COOP/COEP headers and more than one core.' },
};

export async function detectBrowserCapabilities() {
  const caps = {
    webcodecs: typeof VideoDecoder !== 'undefined' && typeof VideoEncoder !== 'undefined',
    webgpu: false,
    webgpuReason: null,
    h264Encode: false,
    vp9Encode: false,
    opusEncode: false,
    threads: false,
    cores: navigator.hardwareConcurrency || 1,
  };
  try {
    if (navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      caps.webgpu = !!adapter;
      if (!adapter) caps.webgpuReason = 'no adapter: the browser reports no usable GPU';
    } else {
      caps.webgpuReason = 'navigator.gpu is absent';
    }
  } catch (e) {
    caps.webgpuReason = e.message;
  }
  caps.threads = self.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined' && caps.cores > 1;
  if (caps.webcodecs) {
    try {
      caps.h264Encode = (await VideoEncoder.isConfigSupported({ codec: 'avc1.42001F', width: 640, height: 360, bitrate: 2000000 })).supported === true;
    } catch {}
    try {
      caps.vp9Encode = (await VideoEncoder.isConfigSupported({ codec: 'vp09.00.10.08', width: 640, height: 360, bitrate: 2000000 })).supported === true;
    } catch {}
    try {
      caps.opusEncode = (await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported === true;
    } catch {}
  }
  return caps;
}

const state = (id, status, reason) => ({ id, ...ENGINES[id], status, reason: reason || null });

// What each tool can offer in a given build. status: ready, absent, unverified.
export function resolveTool(toolId, { build = 'browser', caps = {} } = {}) {
  if (toolId === 'repair') {
    return build === 'desktop'
      ? [state('libx264', 'ready'), state('vidstab', 'absent', 'not used by repair')]
      : [state('webcodecs', 'absent', 'container rebuild needs a desktop FFmpeg build')];
  }
  const desktop = build === 'desktop';
  if (toolId === 'stabilise') {
    return desktop
      ? [
        state('vidstab', 'ready'),
        state('gyroflow', 'unverified', 'offered per clip, once the clip is known to carry gyro metadata'),
      ]
      : [
        state('webcodecs', caps.webcodecs ? 'ready' : 'absent', caps.webcodecs ? null : 'this browser has no WebCodecs'),
        state('png', 'ready', 'lossless output, the only lossless video a page can write'),
        state('vidstab', 'absent', 'the two-pass vid.stab algorithm runs in the desktop build; the page uses its own translation pass'),
        state('gyroflow', 'absent', 'needs gyro metadata and a lens profile, which a page cannot read or apply here'),
      ];
  }
  if (toolId === 'upscale') {
    return desktop
      ? [state('realesrgan-ncnn', 'ready'), state('nvenc', 'unverified', 'confirmed on the first run, not assumed')]
      : [
        state('ort-web', 'ready'),
        state('webgpu', caps.webgpu ? 'ready' : 'absent', caps.webgpu ? null : caps.webgpuReason),
        state('threads', caps.threads ? 'ready' : 'absent', caps.threads ? null : (caps.cores <= 1 ? 'this machine reports one core' : 'needs COOP/COEP headers on the host')),
        state('realesrgan-ncnn', 'absent', 'desktop binary, not reachable from a page'),
      ];
  }
  if (toolId === 'proxy') {
    return desktop
      ? [state('libx264', 'ready'), state('nvenc', 'unverified', 'confirmed on the first run, not assumed')]
      : [
        state('libx264', 'absent', 'no ffmpeg in the browser build'),
        state('nvenc', 'absent', 'browsers expose no NVENC/QSV/AMF encoder to a page'),
      ];
  }
  throw new Error('unknown tool: ' + toolId);
}

// The mount contract. The launcher passes an element and where it lives; the
// module never assumes it owns the document, the window chrome or the router.
export function createModule({ basePath = '/', build = 'browser', routes = ['stabilise', 'upscale', 'proxy', 'stack', 'about'] } = {}) {
  return {
    basePath,
    build,
    routes,
    urlFor(route) {
      const clean = String(route || '').replace(/^#?\/?/, '');
      return basePath.replace(/\/$/, '') + '/#' + '/' + (routes.includes(clean) ? clean : routes[0]);
    },
    async capabilities() {
      return build === 'desktop' ? { build: 'desktop' } : detectBrowserCapabilities();
    },
    async engines(toolId) {
      const caps = build === 'desktop' ? {} : await detectBrowserCapabilities();
      return resolveTool(toolId, { build, caps });
    },
  };
}
