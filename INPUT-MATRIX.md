# KStudio Flo: camera input matrix, by family, with the source of every sample

Rule for this file: a format is listed as proven only when a real file was read with ffprobe AND
fully decoded with `ffmpeg -f null -` on this box. No generated samples are used for mxf or dv, and
every sample records where it came from so the matrix can be rebuilt.

Probe date: 18 Dec 2026. Box: Linux, ffmpeg 8.1.3.

## Proven with a real file

| Family | Format | Sample | Codecs read | Result |
| --- | --- | --- | --- | --- |
| Broadcast MXF (generic op1a, MPEG-2 C-GOP) | .mxf | `MXFa003a_cgop.mxf`, 4,951,612 B, from https://samples.ffmpeg.org/MXF/MXFa003a_cgop.mxf | mpeg2video 720x480 29.97p, yuv420p, 4.004 s | ffprobe clean, decodes clean |
| Broadcast MXF (generic op1a, MPEG-4 part 2 with 4 audio tracks) | .mxf | `C0023S01.mxf`, 1,179,648 B, from https://samples.ffmpeg.org/MXF/C0023S01.mxf | mpeg4 352x288 25p, yuv420p, 4x pcm_alaw | container reads, ffprobe clean, decode reports "slice end not reached" warnings on some frames, so this one is a partially damaged sample and is recorded as such |
| Generic containers (15 formats) | mp4, mov, mkv, webm, m4v, ts, mts, m2ts, avi, wmv, flv, mpg/mpeg, vob, 3gp | generated from the project fixture with ffmpeg (allowed: these are not camera mxf/dv) | h264/aac, prores/pcm, vp9/opus, mpeg4/mp3, wmv2/wmav2, flv1/mp3, mpeg2video/mp2 | all read and decoded clean |
| Image sequences and stills | png sequence (150 frames), jpg, png | written by the pipeline itself | png, mjpeg | read and decoded clean |

## Constraints

| Constraint | Detail |
| --- | --- |
| No camera-originated MXF was found in the free sample archives (samples.ffmpeg.org/MXF: mxfwrap output, Snell & Wilcox Wrap Wizard, Avid Media Composer, and two defective files); the MXF proof rests on real post-production files, not a camera card |
| dnxhd_145_decode_error.mxf (samples.ffmpeg.org/MXF/issue2160) is not an MXF file at all despite the name: mxf2raw refuses it with MXF_RESULT_INVALID_FILE, no header partition |
| MXF wrap of MPEG-2 Long GOP (raw2bmx, bmx 1.6.0) | accepted vertical sizes only: 576i, 720p, 1080i, 1080p; a 480-line essence is refused with "Unexpected MPEG-2 Long GOP vertical size 480" |

## By camera family: what is proven, and what each one still needs

| Family | Formats he named | Status | What is needed to prove it |
| --- | --- | --- | --- |
| Sony | XAVC Intra and Long GOP in mxf, XDCAM HD and IMX in mxf, Sony mp4 | MXF container proven with the two generic files above; no Sony-specific file yet | one short XAVC-I mxf and one XAVC-L mxf (XDCAM HD or IMX also fine). Public Sony samples are behind registration forms, so the honest route is his own camera or a stock footage library that publishes originals |
| Panasonic | P2 AVC-Intra, AVC-LongG, AVC-Ultra in mxf | not proven | one AVC-Intra clip and one LongG clip. P2 cards also carry the clip's XML sidecar, which matters for metadata carry, so a whole card folder is better than a single mxf |
| Canon | XF-AVC in mxf, plus mp4 and mov | mov and mp4 proven generically; XF-AVC not proven | one XF-AVC mxf |
| Fujifilm | mov and mp4, H.264, HEVC and ProRes | mov with ProRes proven generically; HEVC decode not available in the browser build, desktop only | one HEVC mov and one ProRes mov. His Fujifilm clip becomes the reference fixture for colour tags and timecode |
| Nikon | mov and mp4, N-RAW, ProRes RAW | mov and mp4 proven generically; raw formats not proven | one Nikon mov/mp4, plus one N-RAW and one ProRes RAW if he has them. Raw needs a demosaic stage: N-RAW is not readable by a stock FFmpeg build, ProRes RAW is, so the page must say per format rather than per camera |
| Blackmagic | BRAW, ProRes | ProRes proven generically; BRAW not proven and not readable by FFmpeg without Blackmagic's own SDK, which is a separate licence decision | one ProRes clip; BRAW needs his call on shipping the Blackmagic SDK |
| GoPro / DJI | mp4, HEVC | mp4 proven; HEVC desktop-only | one GoPro HEVC mp4 and one DJI HEVC mp4 |

## Reserved: his own reference clips

Two placeholders, filled when the clips arrive. They become the reference fixtures for colour tags,
timecode and metadata carry, and every preset is checked against them.

| Slot | File | Purpose |
| --- | --- | --- |
| `fixtures/mxf/nikon-reference.*` | waiting on him | colour tags, timecode, metadata carry, Nikon mov/mp4 decode |
| `fixtures/mxf/fujifilm-reference.*` | waiting on him | colour tags, timecode, metadata carry, Fujifilm HEVC/ProRes decode |

## Writing mxf: what we promise and what we do not

We write **generic MXF op1a only**. That means a standards-shaped file that players and editors
open, not a camera-compliant file. A camera-compliant mxf (the kind Sony's own verifier accepts)
needs a certified muxer; the well-known one is MainConcept's, a paid plugin, and a generic muxer
does not pass those checks. So the page will say "generic op1a, not camera-compliant", and no
marketing line will claim Sony, Panasonic or Canon compliance for output.
