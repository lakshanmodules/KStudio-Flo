# KStudio Flo (desktop-first): state, build order, and what needs Windows

Revised 18 Dec 2026, 23:40, after his decision at 23:37: "If browser can't do it then let's focus
on desktop only." Keep what the industry does best, keep what is uniquely ours, and make our output
follow the leaders: DaVinci, Adobe, EDIUS, Topaz.

Scope: KStudio Flo (Flo Stabilise, Flo Upscale, Flo Transcode, Flo Repair). Remux UltraHD stays out by his earlier
instruction. Free and open source only. Nothing is deployed or pushed without his word.

## 1. Desktop-first scope

**Desktop is the product.** Everything that needs a real encoder, a GPU path, full-quality rotation
solving, or minutes of model time per second of footage lives here, and only here.

**The browser keeps what it does properly:** preview, analysis, short-clip work, and the light
paths. Where a feature cannot be done properly in a page, the page says so with the reason and does
not offer a crippled version. The engine gate already enforces this in code: a desktop engine can
never come back "ready" in the browser build, and every absent engine carries a reason.

| Capability | Desktop | Browser | Why |
| --- | --- | --- | --- |
| Lossless master (FFV1) | yes, default master | no | no browser encoder writes FFV1 |
| ProRes 4444 / 422 HQ, DNxHR HQX | yes, presets | no | not exposed to a page |
| Delivery H.264 / HEVC | yes | yes (H.264 only) | HEVC encode is not in WebCodecs here |
| Two tracks in one pass (master plus delivery) | yes | yes (PNG master plus MP4 delivery) | already built and measured |
| Audio copied byte for byte | yes | yes | proven: identical payload bytes both sides |
| Rotation solving at full quality, vid.stab two-pass | yes | no (translation only) | the browser pass is the light one |
| GPU upscale (ncnn-Vulkan) | yes | no (no WebGPU adapter in the test browser) | cannot verify, so not offered |
| Video upscale | yes, whole files | no | minutes of model time per second of footage in a page |
| Preview, analysis, short clips | yes | yes | the light path, kept deliberately |
| Runs entirely on his machine, nothing uploaded | yes | yes | uniquely ours |
| Mounts inside the KStudio One launcher as a module | yes | yes | uniquely ours |

## 2. Output presets, with the parameters each one writes

Defined as the exact ffmpeg argument sets the desktop runtime runs, then proven by rendering the
5 s 960x540 fixture and ffprobing the result on this box (Linux, ffmpeg 8.1.3). Colour tags are
written for H.264 and HEVC through `-x264-params` / `-x265-params`, because the plain
`-color_primaries` flags alone do not land primaries and transfer for those encoders; that was found
by the test failing, not assumed.

| Preset | Lossless? | Codec / profile | Bit depth, chroma | Container | Audio | Measured size | PSNR vs source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ProRes 4444 | near lossless | prores_ks, 4444 | 12-bit 4:4:4:4 | MOV | PCM s24le | 58.9 dB | 58.92 dB |
| ProRes 422 HQ | near lossless | prores_ks, HQ | 10-bit 4:2:2 | MOV | PCM s24le | measured | see test |
| DNxHR HQX | near lossless | dnxhd, DNXHR HQX | 10-bit 4:2:2 | MOV | PCM s24le | 35,075,415 B | 56.36 dB |
| FFV1 | lossless | ffv1, level 3, slices 4, slicecrc 1 | source pix_fmt (yuv420p) | MKV | copied | 32,364,617 B | inf (identical) |
| H.264 delivery | lossy | libx264, High, CRF 20 | 8-bit 4:2:0 | MP4 faststart | copied | 290,595 B | 48.31 dB |
| HEVC delivery | lossy | libx265, Main, CRF 23, hvc1 | 8-bit 4:2:0 | MP4 faststart | copied | 202,657 B | 47.47 dB |
| PNG sequence | lossless | png, rgb24 | 8-bit RGB | image2 | none | 87,842,033 B (150 files) | exact |

Colour tags on the MP4 presets read back bt709 / bt709 / bt709 / tv. The MOV and MKV outputs report
partial colour metadata, which is an open item (see item 9); it is recorded here rather than papered
over. Every row above is produced by `node harness/presets.test.mjs`, which asserts the codec,
profile, pixel format, container and duration each preset claims, and measures PSNR against the
source instead of assuming fidelity.

## 3. What moved, what the browser keeps, what is cut

**Moved to desktop-only:** the lossless master (FFV1), the ProRes and DNxHR presets, HEVC delivery,
rotation solving and the vid.stab two-pass stabiliser, the GPU upscale path, and video upscale.

**The browser keeps:** the real stabiliser (translation pass, correct frame count, correct frame
rate, audio copied, two tracks in one pass), the image upscaler with PNG output, analysis and
preview, the engine gate, and the reference pages.

**Cut, because they only existed to paper over a browser limit:**
- the "light video upscale" item, as a browser feature. It is a desktop feature now.
- the browser COOP/COEP threads work. With desktop as the product, threading a page that will not
  be the product is not worth a deployment.
- the browser lossless-video investigation. It answered the question (no browser encoder is
  lossless) and it does not need to go further.

## 4. The ordered build order, desktop-first

Each item: what done means, how it is tested, what it needs.

1. **Output presets and the codec/container panel.** Done: every preset above implemented as one
   argument set, a panel that exposes codec, container, bit depth, CRF or bitrate, audio mode and
   the lossless flag, with lossless marked lossless and lossy marked lossy. Test: one render per
   preset, ffprobe asserted against what it claims, PSNR measured. Needs: nothing.
   **Status: presets done and proven on Linux; the panel is not built.**

2. **Two-track output in one pass.** Done: one render writes the master and the delivery file.
   Test: both files exist, both ffprobe clean, audio payload hashes equal the source. Needs:
   nothing. **Status: built and measured in the browser core; porting to the desktop runtime is the
   remaining step.**

3. **Stabilisation at full quality on desktop.** Done: vid.stab two-pass (analyse, then transform)
   with rotation, crop-limited path and auto-zoom, output through any preset. Test: same clip
   through vid.stab and through the browser pass, jitter measured on both written files, and the
   desktop number must beat the browser's 42.7% reduction and ffmpeg deshake's 51.5%. Needs: a
   Windows or Mac host, because the desktop runtime does not exist yet and this box cannot run it.

4. **Batch queue.** Done: add many files, one preset for the set, per-file progress as frames per
   second processed, cancel one or all, result list naming what each file became. Test: five files
   including one that fails; the four good outputs exist with the right codecs and the failure is
   named without stopping the queue. Needs: nothing to build; running it needs a host.

5. **Export controls.** Done: quick export with the last-used preset, export as with the full panel,
   cancel that leaves no partial file, source never modified. Test: cancel at three points, assert
   no output and no orphan temp file, and the source hash unchanged after every render.

6. **Restore module (candidate).** Done: the PostSaver corrupt-video repair tool as a module in the
   same set, with the free desktop route named (container rebuild, ffmpeg error tolerance,
   untrunc-style reference recovery). Test: repair a deliberately truncated file and show the
   recovered duration and a playable output. Needs: his go-ahead to include it.

7. **Metadata, colour and timecode carry.** Done: primaries, transfer, matrix, range, rotation and
   start timecode carried into every preset that can hold them, including MOV and MKV where the
   plain flags did not work. Test: ffprobe each output against a fixture with non-default tags; the
   MOV/MKV gap above is the acceptance test.

8. **Module boundary and launcher mount.** Done: framework-free core, React UI inside one scoped
   root, mount contract that does not assume it owns the shell, per-instance state. Test: the engine
   gate tests (39 assertions, passing) plus one mount inside a stub launcher page.
   **Status: gate and contract done; UI not built.**

9. **Restyle against the KStudio One frontend.md.** Done: every screen rebuilt against the document
   when it lands, mounted in the launcher. Test: routes at 320/390/768/1024/1440/1920 with zero
   overflow and zero console errors, plus a mount in the real shell. Needs: frontend.md; his word
   for any deployment.

## 5. What I can build and test here, and what needs his PC or a runner

**Testable on this box (Linux, 1 core, ffmpeg 8.1.3, headless Chrome 159):** every ffmpeg preset
and its ffprobe assertions, PSNR fidelity, the browser stabiliser and upscaler, the audio copy
proof, the engine gate, the ZIP and manifest output, the module contract, and all unit tests.

**Needs a Windows host, and will not be claimed until it runs there:** the desktop runtime itself,
the bundled ffmpeg on Windows, vid.stab and ncnn-Vulkan as shipped binaries, the GPU encode path
(NVENC/QSV/AMF), the batch queue under Windows file locking, the launcher mount inside the real
KStudio One app, and any installer. A GitHub Actions Windows runner could cover the build and the
ffprobe assertions; the GPU and the real camera clip need his PC.

## 6. What is uniquely ours, to protect

1. It runs entirely on his machine. Nothing is uploaded, no account, no API key, no per-minute cost.
2. It mounts inside the KStudio One launcher as a module with its own route and state.
3. It writes the lossless master and the delivery file in one pass, so a job is not run twice.
4. The engine gate refuses to fake a capability: an engine that is not present is reported absent
   with a reason, in both builds.

## 7. Decisions still his

1. Delete the broken deployment `9e1e1b74`? It returns 500s and the alias does not point at it.
2. FFV1 in MKV as the default desktop master, or ProRes 4444 when the host is a Mac? Recommendation:
   FFV1 by default (free, cross-platform, verified identical, PSNR inf), ProRes 4444 as a preset.
3. Does he want the PostSaver restore tool included as a module in this set?
4. For desktop testing: does he want a GitHub Actions Windows runner set up (free tier) so every
   build is proven on Windows before it reaches his PC, or would he rather run builds himself?

## 8. Free and open-source stack, with licences

| Engine | Licence | Where |
| --- | --- | --- |
| vid.stab | GPL-2.0+ | desktop |
| Gyroflow | GPL-3.0 | desktop |
| realesrgan-ncnn-vulkan | BSD-3-Clause | desktop |
| Real-ESRGAN x4v3 weights | BSD-3-Clause | both |
| ONNX Runtime Web | MIT | browser |
| FFmpeg (FFV1, ProRes, DNxHR, x264, x265) | LGPL-2.1+ / GPL-2.0+ | desktop |
| webm-muxer / mp4-muxer | MIT | browser |
| PNG | public domain | both |

No paid model, no paid API, no licence to buy anywhere in this list.

## 9. Input matrix: what we accept, and what is proven

Decoding goes through FFmpeg's libraries, not hand-written decoders. The table below is what my
probe produced on this box tonight: each file was generated with ffmpeg from the same 5 s fixture,
then read with ffprobe and fully decoded with `ffmpeg -f null -`. "proven" means both reads passed
on a real file here.

| Container | Codecs in the sample | Analysis | Render | Proven |
| --- | --- | --- | --- | --- |
| mp4 | h264 + aac | yes | yes | yes |
| mov | prores + pcm_s16le | yes | yes | yes |
| mkv | h264 + aac | yes | yes | yes |
| webm | vp9 + opus | yes | yes | yes |
| m4v | h264 + aac | yes | yes | yes |
| ts | h264 + aac | yes | yes | yes |
| mts | h264 + aac | yes | yes | yes |
| m2ts | h264 + aac | yes | yes | yes |
| avi | mpeg4 + mp3 | yes | yes | yes |
| wmv | wmv2 + wmav2 | yes | yes | yes |
| flv | flv1 + mp3 | yes | yes | yes |
| mpg / mpeg | mpeg2video + mp2 | yes | yes | yes |
| vob | mpeg2video + mp2 | yes | yes | yes |
| 3gp | h264 + aac | yes | yes | yes |
| mxf | intended dnxhd + pcm | yes | yes | NOT proven: my ffmpeg line failed to write a valid MXF (invalid data), so there is no sample to read yet |
| dv | intended dvvideo + pcm | yes | yes | NOT proven: same, my line failed to produce a valid DV header |
| image sequences (png, tiff, exr) | n/a | yes | yes | png sequence written and read here (150 frames) |
| stills (jpg, png, tiff, exr) | n/a | yes | yes | jpg and png read here |

Refused, with the reason: nothing is refused by format. The refusals are capability refusals, not
container refusals: an encode preset a build cannot do (FFV1 and ProRes in the browser), a decode
the bundled build lacks (HEVC in the browser), and any input the FFmpeg build was not compiled to
read (for example a codec behind `--enable-nonfree`), which we do not ship.

Open: MXF and DV need a correct sample. They are standard camera formats for broadcast, so they get
proven next, on Windows as well as here.

## 10. What we build on, licence by licence

| Component | Licence | Can it ship inside a free product? | Obligation on us | Source |
| --- | --- | --- | --- | --- |
| FFmpeg (LGPL build, no `--enable-gpl`, no `--enable-nonfree`) | LGPL-2.1-or-later | yes | dynamic link to the DLLs, publish the FFmpeg source we ship (modified or not) with our configure line and any diff, keep it replaceable | ffmpeg.org/legal.html |
| FFmpeg with `--enable-gpl` (needed for x264/x265/libvidstab) | GPL-2.0-or-later | yes, but the whole app becomes GPL | if we ship a GPL FFmpeg build, our application that links it must be GPL and its source published | ffmpeg.org/legal.html |
| libvidstab | GPL-2.0-or-later | only in a GPL build | same as above: GPL propagates to the app | vid.stab README |
| x264 / x265 | GPL-2.0 (x264), GPL-2.0 (x265) plus a commercial option from the x265 rights holders | only in a GPL build, or by buying a commercial licence | GPL build means publishing our app source; a commercial licence means paying | x264/x265 project pages |
| ProRes and DNxHD encoders inside FFmpeg (prores_ks, dnxhd) | LGPL (they are native FFmpeg encoders) | yes | LGPL terms only | ffmpeg.org/legal.html |
| FFV1 | LGPL (native FFmpeg encoder) | yes | LGPL terms only | ffmpeg.org/legal.html |
| Real-ESRGAN weights (realesr-general-x4v3) | BSD-3-Clause | yes | keep the copyright notice | model card |
| realesrgan-ncnn-vulkan | BSD-3-Clause | yes | keep the notice | project repo |
| ncnn / Vulkan runtime | BSD-3-Clause / Apache-2.0 | yes | keep the notices | project repos |
| ONNX Runtime (desktop and Web) | MIT | yes | keep the notice | project repo |
| webm-muxer / mp4-muxer | MIT | yes | keep the notice | project repos |
| Packaging: Electron or Tauri plus NSIS/WiX | MIT / Apache-2.0 | yes | keep the notices | project repos |

**The one that matters:** a GPL FFmpeg build (which is what x264, x265 and libvidstab need) would
force us to publish the application's source. If the product must stay closed, the route is an LGPL
FFmpeg build for ProRes, DNxHD and FFV1 (all native, all LGPL) with the H.264/HEVC delivery presets
either dropped or handled by an LGPL-licensed alternative, and stabilisation done by our own code
instead of vid.stab. That is a real fork in the road and it is his call, not mine.

## 11. Windows runner on the free tier

- GitHub Free includes 2,000 CI/CD minutes per month (github.com/pricing).
- Standard runners on a PUBLIC repository are free and do not draw the included allowance (GitHub
  billing docs). Self-hosted runners are free too.
- On a PRIVATE repository, Windows minutes bill at a 2x multiplier, so 2,000 included minutes buys
  about 1,000 Windows minutes per month.
- One build of this app, as the workflow is written: checkout, Node, install FFmpeg, npm ci, unit
  tests, fixture build, preset proof, artifact upload. Estimate 6 to 10 minutes per run, so roughly
  100 to 160 Windows builds a month inside the private allowance, or unlimited on a public repo.
- What the runner proves: the build, the ffprobe assertions and the preset tests on Windows.
  What it cannot prove: the GPU encode path (no GPU on hosted runners) and a real camera clip.
