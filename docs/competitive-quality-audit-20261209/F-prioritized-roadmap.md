# Report F: Prioritized roadmap

"Cost" here means server CPU and memory on the free Render instance, which runs 2 jobs at a time with 512 MB. No item requires paid infrastructure unless marked.

## Critical verified defects

| # | Item | Status |
|---|---|---|
| F-1 | Trust pages understated server processing (C-1) | **Fixed in this branch** |
| F-2 | Image Converter, Video to MP3 and About documentation mismatches (C-3 to C-5) | **Fixed in this branch** |

No functional conversion defect was found: 22 of 22 production checks and 23 of 23 local engine checks behaved as designed.

## High-value user experience improvements

| # | Item | Benefit | Complexity | Server cost | Risk |
|---|---|---|---|---|---|
| F-3 | Give the three thin new pages (AVI to MP4, Convert to JPEG, Audio Formats) tool-specific content: what changes in the file, codec and compatibility notes, failure cases, a short FAQ. Real facts only, in all 4 languages. | Brings them to the site's own standard; helps the next AdSense review | Low (copy) | None | Low |
| F-4 | Video Converter: optional resolution (keep, 1080p, 720p, 480p) and trim start/end, both as validated FFmpeg arguments (`-vf scale`, `-ss`/`-t`) | Closes the biggest verified gap with Convertio, FreeConvert and Online-Convert. Downscaling **reduces** CPU and output size | Medium | Same or lower | Low–medium; needs argument validation and tests |
| F-5 | JPG to PDF: orientation, margins and US Letter (browser only) | Parity with iLovePDF and Smallpdf | Low | None | Low |
| F-6 | Return `422 UNDECODABLE_MEDIA` with a localized "this file could not be read; it may be damaged or use an unsupported codec" when FFmpeg fails on input, instead of a generic 500 | Clearer failure explanation | Low | None | Low |
| F-7 | Audio Formats: optional bitrate for MP3 and M4A (128, 192, 256, 320) | Common request at competitors | Low | Negligible | Low |

## Optional enhancements

| # | Item | Notes |
|---|---|---|
| F-8 | A "Your file never leaves your device" filter or badge in All Tools, driven by the Tool Information data | Makes Convertios's real differentiator visible |
| F-9 | Video rotate (90/180/270) | Cheap FFmpeg transpose |
| F-10 | Clarify the "Secure" hero badge and the FAQ "no hidden costs" | Owner's wording decision |
| F-11 | A test that derives the server-tool list from `server.js` and `backend/smart-tools.js` and fails when Security or Privacy omit a tool; another that checks the Audio Formats bitrates against `AUDIO_OUTPUTS` | Prevents C-1 and E-5 from going stale again |
| F-12 | Update `tests/test_utility_seo.py` (expects 544 URLs; now 556) and fix the generator so it is idempotent, or stop the test rewriting pages in place | Test hygiene. The test currently modifies 24 tracked files when run. |
| F-13 | Remove the unused `/remove-background` server route, or document it as a fallback | Reduces attack surface |

## Deferred or unproven

| # | Item | Why deferred |
|---|---|---|
| F-14 | Raise the 50 MiB limit toward competitors' 100 MB–1 GB | Needs paid compute and memory; out of scope |
| F-15 | Batch video, cloud-drive import, API | Infrastructure and abuse cost; no evidence of demand |
| F-16 | Per-pair landing pages (for example MOV to MP4) | No evidence they help users; increases the templated-page count that Report D lists as a plausible AdSense factor |
| F-17 | Noindexing articles or Portuguese pages | Owner decided on 29 Nov to keep PT-BR indexed. Revisit only with traffic data. |
| F-18 | Expanding all tool pages with generic text | Not supported by evidence; explicitly avoided |
