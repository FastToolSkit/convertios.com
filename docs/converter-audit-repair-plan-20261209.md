# Converter audit repair plan (9 Dec 2026)

Branch: `fix/converter-browser-qa-20261209` (based on `main` at `faf1511a3b40`).
Source of truth: `docs/browser-acceptance-20261209.md` (preserved browser audit of merged PRs #317 and #318).
Scope: repair the audit findings only. Nothing gets merged or deployed, and no infrastructure changes.

## Pre-work findings (local FFmpeg/FFprobe 9.0)

These come from the exact server argument lists, a 4 s 320×240 H.264/AAC source, and all 13 video outputs:

| `-ss` | Result |
|---|---|
| 4 (exactly the end) or 10 | **MP4/M4V/MOV/3GP**: exit 0, 164–261 bytes, 0 streams. **AVI/WMV**: exit 0, 10 KB / 965 B, stream headers but **0 packets**. **MKV/WEBM/FLV/OGV**: exit 0, output ffprobe can't read. **MPG/MPEG/TS**: FFmpeg exits non-zero (422 today, wrong message). |
| 3.95 (last 50 ms, no video frame) | MP4/MOV/M4V/3GP/FLV: exit 0 with an **audio-only** file. |

So "0 streams" and "< 1 KB" are both unreliable signals: AVI is 10 KB, and a real 0.2 s clip can be a few KB. The reliable signal is whether the output has at least one packet of the expected media type. `ffprobe -select_streams v:0 -read_intervals %+#1 -show_entries packet=stream_index` reads only up to the first matching packet. I confirmed it skips 3 s of leading audio packets to find a later video packet.

## Plan per finding

**F-1 (critical): validate output.**
1. `backend/media-options.js` also returns `start` (seconds).
2. `server.js` gets `runProbe()`. It spawns `ffprobe` (binary from `FFPROBE_BIN`, like `PYTHON_BIN`) with a 10 s timeout and keeps at most 4 KB of stdout; stderr is ignored, so no paths are captured.
   - Timeout: `PROCESSING_TIMEOUT`.
   - Spawn failure: `FFPROBE_UNAVAILABLE`, which becomes a 500 `PROCESSING_FAILED`. This fails closed, so no unvalidated "success" is ever sent.
   - Non-zero exit: treated as unreadable output.
3. `/convert/video` pre-check: when `start > 0`, probe the input's container duration (headers only). If it's known and `start >= duration`, return 422 `TRIM_OUT_OF_RANGE` without encoding. Probe failure or an unknown duration skips this advisory check.
4. After FFmpeg succeeds:
   - `/convert/video`: require a video packet. If missing, return 422 `TRIM_OUT_OF_RANGE` when `start > 0`, otherwise 422 `EMPTY_OUTPUT`.
   - `/convert/audio-formats` and `/convert/video-to-mp3`: require an audio packet, otherwise 422 `EMPTY_OUTPUT`.
5. All probes run inside the existing `withJob` slot, one after another. There are no new concurrent processes and no extra file buffering.
6. Localized UI text for `TRIM_OUT_OF_RANGE` and `EMPTY_OUTPUT` (EN/ES/AR/PT).
7. Tests: real HTTP requests to the Express app with synthetic media:
   - start exactly at the end, past the end, and in the last 50 ms (MP4, AVI, WMV);
   - a valid 0.2 s trim;
   - defaults;
   - all 13 video containers and all 9 audio outputs succeed (no false positives);
   - unit tests for probe timeout and missing binary, and an end-to-end test with a missing ffprobe.

**F-2:** move the PT-BR `UNDECODABLE_MEDIA`/`BAD_OPTIONS` strings out of the `fetch` options and into the `pt` dictionary. Add a test that every locale table has the same non-empty keys.

**F-3:** use an **orientation-aware bounding box**. Landscape and square sources keep exactly today's box (1920×1080 / 1280×720 / 854×480). Portrait sources (`ih > iw`) use the same box turned upright (1080×1920 / 720×1280 / 480×854). There's still no upscaling, and `force_divisible_by=2` stays.
- Measured: landscape, square, odd-sized and ultra-wide outputs are identical to the current expression. 1080×1920 at 1080p goes from 608×1080 to 1080×1920. A rotated phone clip (1920×1080 + 90°) at 720p gives 720×1280.
- I chose this over "short side ≤ N" because that would change today's landscape output for ultra-wide sources.
- The note on the 8 video pages gets updated to describe this exactly.

**F-4:** Audio Formats `BAD_OPTIONS` text says: "Choose 128, 192, 256 or 320 kbps; bitrate applies to MP3 and M4A only". 4 locales.

**F-5:** both `select()` functions:
- clear the old message and status first;
- on a rejected file, reset the input and restore the default file note;
- on a valid file, show the new note.

**F-6:** add a `badTypeFixed` string ("This page converts AVI files only… use the Video Converter") for pages with `data-video-source`. 4 locales.

**F-7:**
- `.media-options` on the video pages gets `role="group"` and a localized "Video options" name. It contains resolution and trim, so "Maximum resolution" was the wrong name.
- Remove the `aria-label` on `#videoFormat` (EN and AR) that overrode the visible label.
- Give `<progress>` a localized `aria-label` on all 12 video pages.

**F-8:** offer Retry only for `NETWORK`, `TIMEOUT`, `BUSY`, `RATE_LIMITED` and gateway responses without a code (HTTP 502/503/504). Actionable errors show their message without Retry. Update `tests/browser/video-initialization.py`, which expected Retry on a corrupt file.

**F-9:** say "50 MiB" everywhere the 50 × 1024² limit is stated on the 16 media pages: tool note, how-to list, FAQ (visible and JSON-LD, kept in sync) and the JS messages. In Arabic, use "ميبيبايت" as the AVI/Audio pages already do. Also localize the English-only "50 MiB maximum" note on the ES/AR/PT Audio Formats pages. URLs, canonicals, hreflang and titles are not touched.

**F-10:** add `-protocol_whitelist file` before every FFmpeg `-i` in the three routes and on every ffprobe call. There's precedent in `backend/smart_tools.py`.
- Why: production uses Debian bookworm's FFmpeg 5.1. Local 9.0 already refuses HLS in a `.mp4`, but I can't verify 5.1 here.
- Test: all 19 accepted input extensions and all outputs still convert, and an HLS playlist named `.mp4` makes no network request.
- `-format_whitelist` is **documented only**, not implemented: it risks rejecting real uploads whose content doesn't match the extension's usual demuxer.

**F-11:** document a hardening plan only (disk storage, a slot check before reading the body, and streaming the response). No upload-architecture change in this PR.

**Assets:** run `python scripts/stamp-assets.py` only after the JS edits. It touches only pages that reference `video-tools.js` and `audio-formats.js`. Check with `--check`.
