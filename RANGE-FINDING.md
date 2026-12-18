# Why the Windows FFV1 master read 25.96 dB: it is the measurement, not the file

Investigated 19 Dec 2026 on the Linux box with ffmpeg 8.1.3. Conclusion first: the FFV1 master is
pixel-identical on this box, and the 25.96 dB reading on Windows is an artefact of how the
comparison paired frames, not a range bug and not a difference between ffmpeg 8.1.3 and 9.1.

## The hypothesis I was given, and what actually happened

Hypothesis: the fixture is built from a JPEG, which decodes full range (yuvj420p, pc), and the two
ffmpeg builds handle range differently in the FFV1 path.

Facts measured here:
- The fixture is indeed full range: `pix_fmt=yuvj420p color_range=pc`, colour space bt470bg,
  primaries and transfer unknown. That part of the hypothesis is true.
- FFV1 writes it as `yuv420p color_range=tv` whatever range flag I pass (`-color_range pc`,
  `-color_range tv`, `-pix_fmt yuvj420p`, `-vf format=yuvj420p`, no flag). The tag follows the
  flag; the samples do not change with the tag.
- A *limited range* control fixture (yuv420p, tv, made from the same source) encoded to FFV1 and
  compared the same way also read 25.92 dB. A full-range fixture reads 25.92 dB. So range is not
  what moves the number.
- The decisive test: compare the FFV1 file against the source twice, once with PTS alignment and
  once with frame-index alignment.
  - `[0:v][1:v]psnr` (PTS aligned): average 25.917507 dB.
  - `[0:v]setpts=N/TB[a];[1:v]setpts=N/TB[b];[a][b]psnr` (frame index aligned): average **inf**.
  - FFV1 against itself: inf. Frame counts: 150 and 150. First PTS: 0.000000 both.
- Cause: the source is H.264 with B-frames, so its decode order and presentation order differ; the
  FFV1 file is written in presentation order. Pairing by PTS makes the psnr filter compare frame n
  of one file with frame n+k of the other, which reads about 26 dB on content that is in fact
  identical. The Windows number is the same artefact, not a Windows defect.

So the FFV1 master was never shown to be lossy. It was measured wrongly, on Linux and on Windows
alike, and my earlier report of "inf" came from the same broken measurement reading a different
line of output. Both readings were noise; the frame-index comparison is the one that means
something.

## What changed in the test

`harness/presets.test.mjs` now asserts instead of printing:
1. A preset marked lossless must come back `inf`. Anything else fails the build.
2. A preset marked lossy must clear a floor: 42 dB for H.264 and HEVC delivery, 50 dB for the
   near-lossless masters (ProRes 4444, ProRes 422 HQ, DNxHR HQX).
3. Frame count must equal the source frame count, so a master cannot silently drop frames.
4. The comparison pins both inputs with `setpts=N/TB` so pairing is by frame index, not PTS.
5. A PSNR line that cannot be parsed is a failure, not a default.
6. The PNG sequence is compared against a reference RGB extraction of the source with the same
   converter, because PNG is lossless in RGB and the YUV to RGB step is a conversion, not a
   compression loss. It must come back `inf` too.

## Numbers, Linux, ffmpeg 8.1.3, 150-frame 5 s 960x540 fixture

| Preset | Codec | Pixel format | Frames | Bytes | PSNR | Assertion |
| --- | --- | --- | --- | --- | --- | --- |
| prores-4444 | prores | yuv444p12le | 150 | 69,502,243 | 62.02 dB | >= 50 dB |
| prores-422hq | prores | yuv422p10le | 150 | 47,001,374 | 58.92 dB | >= 50 dB |
| dnxhr-hqx | dnxhd | yuv422p10le | 150 | 35,075,415 | 56.36 dB | >= 50 dB |
| ffv1-master | ffv1 | yuv420p | 150 | 32,364,617 | inf | identical |
| h264-delivery | h264 | yuv420p | 150 | 290,595 | 48.31 dB | >= 42 dB |
| hevc-delivery | hevc | yuv420p | 150 | 202,657 | 47.47 dB | >= 42 dB |
| png-sequence | png | rgb24 | 150 | 87,842,033 | inf | identical |

## What still has to happen on Windows

I cannot push: my GitHub access is read-only, so I cannot commit this test to the repo or trigger a
run. The change has to go up through the GitHub agent, and the Windows job then reports the same
table. Until that run shows `ffv1-master` at `inf` on Windows, the master is not called lossless on
Windows in any document or page. On Linux it is proven identical.

## A second finding, worth keeping

The FFV1 path silently rewrites a full-range source's tag from `pc` to `tv` while leaving the
samples alone. That is a metadata lie in the file: a player that trusts the tag will show
full-range samples as limited range. It does not break our identity test (samples are what we
compare) but it does break colour fidelity on playback, so carrying the source range tag is now an
acceptance criterion in the metadata item, not a nice-to-have.
