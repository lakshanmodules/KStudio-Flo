# Changelog

Every release gets an entry here, newest first. The date is the day it went out.

## v0.1.0 — 2026-12-18

First cut of KStudio Flo, the media engine, desktop-first.

- Engine registry and capability gate. A desktop engine cannot report itself ready in the browser
  build, and an engine that is absent is reported absent with a reason.
- Output presets as exact ffmpeg argument sets, each with the ffprobe values it must produce:
  ProRes 4444, ProRes 422 HQ, DNxHR HQX, FFV1, H.264 delivery, HEVC delivery and a PNG sequence.
  Every one is rendered and ffprobed by `harness/presets.test.mjs`, with PSNR measured against the
  source rather than assumed.
- Browser stabiliser: translation pass with a camera path smoothed into a per-frame correction, a
  delivery track (H.264 in MP4) and a lossless master (PNG sequence in a ZIP plus the source audio),
  two tracks in one pass, audio carried byte for byte.
- Image upscale through Real-ESRGAN x4v3 on ONNX Runtime Web, tiled so a large photo does not need
  the whole 4x tensor in memory at once.
- Vendored ONNX Runtime Web, mp4-muxer and webm-muxer as shipped, no build step and no bundler.
- Windows workflow: `windows-desktop.yml` builds, runs the engine gate, builds the fixture, runs the
  preset proof on Windows and keeps the rendered outputs as an artifact.

Verified on Linux with ffmpeg 8.1.3. The Windows run is the claim for Windows.

© 2026 Lakshan I R
