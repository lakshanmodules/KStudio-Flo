# KStudio Flo

The media engine for KStudio One: **Flo Stabilise**, **Flo Upscale**, **Flo Transcode** and **Flo
Repair**, with a desktop runtime that does the heavy work and a browser core that keeps the light
paths. It runs on your own machine. Nothing is uploaded, there is no account, no API key and no
per-minute cost.

**Desktop is the product.** Anything that needs a real encoder, a GPU path, full-quality rotation
solving or minutes of model time per second of footage lives in the desktop runtime, and only there.
The browser keeps what a page does properly: preview, analysis, short clips, the image upscaler and
the engine gate. Where a feature cannot be done properly in a page, the page says so with the reason
and does not offer a crippled version of it.

That rule is enforced in code, not in a document. `src/core/engines.js` holds one registry, and a
desktop engine can never report itself ready in the browser build. An engine that is not present is
reported absent, with a reason.

## What runs where

| Capability | Desktop | Browser | Why |
| --- | --- | --- | --- |
| Lossless master (FFV1) | yes, default master | no | no browser encoder writes FFV1 |
| ProRes 4444 / 422 HQ, DNxHR HQX | yes, presets | no | not exposed to a page |
| Delivery H.264 / HEVC | yes | yes (H.264 only) | HEVC encode is not in WebCodecs here |
| Two tracks in one pass (master plus delivery) | yes | yes (PNG master plus MP4 delivery) | built and measured |
| Audio copied byte for byte | yes | yes | proven: identical payload bytes both sides |
| Rotation solving, vid.stab two-pass | yes | no (translation only) | the browser pass is the light one |
| GPU upscale (ncnn-Vulkan) | yes | no | no WebGPU adapter to verify against |
| Video upscale | yes, whole files | no | minutes of model time per second of footage |
| Preview, analysis, short clips | yes | yes | the light path, kept deliberately |
| Mounts inside the KStudio One launcher | yes | yes | framework-free core, one scoped root |

## The four modules

| Module | What it does | Where it runs |
| --- | --- | --- |
| Flo Stabilise | two-pass stabilisation: the light translation pass in the browser, vid.stab analyse-then-transform with rotation on desktop | both, at different quality |
| Flo Upscale | Real-ESRGAN x4v3 on ONNX Runtime Web for stills; ncnn-Vulkan for whole files on desktop | both |
| Flo Transcode | the output presets: ProRes, DNxHR, FFV1, H.264, HEVC, PNG sequence, with the ffprobe values each one must produce | both, the lossless masters desktop-only |
| Flo Repair | container rebuild and error-tolerant remux for a truncated or unplayable file | desktop |

## Layout

```
src/core/        the engine, framework-free
  engines.js       registry and capability gate: what exists, what is absent, and why
  mp4.js           minimal MP4 reader: sample table, codec description, per-sample timestamps
  decode.js        frames through WebCodecs, in presentation order, no <video> in the path
  motion.js        frame-to-frame motion: coarse grid search, integer refine, sub-pixel parabola
  path.js          camera path: accumulate, smooth, and turn the difference into a correction
  stabilise.js     the browser stabiliser: delivery track plus lossless master, two tracks in one pass
  audio.js         audio that is never re-encoded: encoded samples handed to the muxer unchanged
  upscale.js       Real-ESRGAN x4v3 through ONNX Runtime Web, tiled
  media.js         canvas draws for both an HTMLVideoElement and a VideoFrame
  zip.js           store-only ZIP writer for a lossless frame sequence
src/desktop/     the desktop runtime's own definitions
  presets.js       every output preset as the exact ffmpeg argument set, with the ffprobe values it must produce
harness/         the proofs, not the product
vendor/          ONNX Runtime Web, mp4-muxer, webm-muxer, vendored as shipped
.github/workflows/windows-desktop.yml   the Windows build and preset proof
BUILD-ORDER.md   scope, the ordered build order, and what still needs a Windows host
```

## Running it

Node 22 or later. `ffmpeg` and `ffprobe` on `PATH` for the preset proof.

```
npm ci                 # no runtime dependencies; the lockfile keeps CI honest
npm run serve          # harness on http://localhost:8123
node harness/engines.test.mjs    # the engine gate and the mount contract
node harness/presets.test.mjs    # one render per preset, ffprobe assertions, PSNR against the source
node harness/run.mjs stabilise   # the browser stabiliser on the fixture
```

## Output presets

Every preset is one ffmpeg argument set and one set of ffprobe assertions. `node
harness/presets.test.mjs` renders the 5 s 960x540 fixture through each one, asserts the codec,
profile, pixel format, container and duration it claims, and measures PSNR against the source
instead of assuming fidelity.

| Preset | Lossless? | Codec / profile | Bit depth, chroma | Container | Audio |
| --- | --- | --- | --- | --- | --- |
| ProRes 4444 | near lossless | prores_ks 4444 | 12-bit 4:4:4:4 | MOV | PCM s24le |
| ProRes 422 HQ | near lossless | prores_ks HQ | 10-bit 4:2:2 | MOV | PCM s24le |
| DNxHR HQX | near lossless | dnxhd DNXHR HQX | 10-bit 4:2:2 | MOV | PCM s24le |
| FFV1 | lossless | ffv1 level 3, slices 4, slicecrc 1 | source pix_fmt | MKV | copied |
| H.264 delivery | lossy | libx264 High, CRF 20 | 8-bit 4:2:0 | MP4 faststart | copied |
| HEVC delivery | lossy | libx265 Main, CRF 23, hvc1 | 8-bit 4:2:0 | MP4 faststart | copied |
| PNG sequence | lossless | png rgb24 | 8-bit RGB | image2 | none |

The preset definitions are verified on Linux with ffmpeg 8.1.3. Nothing here is claimed to work on
Windows until the workflow below has run there; the run is the claim.

## Windows

`.github/workflows/windows-desktop.yml` runs on a standard `windows-latest` runner, free on a public
repository: checkout, Node 22, FFmpeg, `npm ci`, the engine gate, the fixture build, the preset proof
with ffprobe and PSNR, and the rendered outputs kept as a build artifact for seven days.

What the runner proves is the build, the ffprobe assertions and the preset tests on Windows. What it
cannot prove is the GPU encode path, because hosted runners have no GPU, and a real camera clip.

## Licence

GPL-3.0-only. See `LICENSE`.

The engines it drives keep their own licences: vid.stab and Gyroflow are GPL, realesrgan-ncnn-vulkan
and the Real-ESRGAN weights are BSD-3-Clause, ONNX Runtime, mp4-muxer and webm-muxer are MIT, FFmpeg
is LGPL or GPL depending on the build shipped. `BUILD-ORDER.md` lists each one with the obligation it
puts on us.

© 2026 Lakshan I R
