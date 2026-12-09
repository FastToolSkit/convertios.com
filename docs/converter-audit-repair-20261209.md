# Converter audit repair: implementation and evidence (9 Dec 2026)

**Branch:** `fix/converter-browser-qa-20261209`. The worktree is based on `main` at `faf1511a3b40`.

**Source of truth:** `docs/browser-acceptance-20261209.md`, the preserved earlier read-only browser audit. The plan is in `docs/converter-audit-repair-plan-20261209.md`.

**Status:** implementation on a dedicated repair branch for review. No merge, deployment, production conversion requests, paid services or Render configuration changes were performed as part of this repair.
- Supervisor mission files and execution logs are preserved outside the tracked code in `C:\Users\ASUS\qa-repair-20261209-evidence\supervisor\` (the active stream may be retained in the worktree until the runner closes).

## 1. What changed, per finding

### F-1 (critical): the server no longer returns 200 with an empty or broken file

**Measured root cause.** I ran the exact server arguments with local FFmpeg 9.0 on a 4 s 320×240 H.264/AAC clip:

| Trim start | Output containers | What FFmpeg does |
|---|---|---|
| ≥ end | MP4, M4V, MOV, 3GP | Exit 0, 164–261 B, **0 streams** |
| ≥ end | AVI, WMV | Exit 0, **10 004 B and 965 B with stream headers but 0 packets** |
| ≥ end | MKV, WEBM, FLV, OGV | Exit 0, a file ffprobe can't parse |
| ≥ end | MPG, MPEG, TS | FFmpeg fails (422 with the wrong message) |
| 3.95 s (after the last frame) | MP4, MOV, M4V, 3GP, FLV | Exit 0, **audio-only** file |

So neither "0 streams" nor "< 1 KB" is a reliable test. A real 0.2 s trim produced **11 982 B**, and a broken AVI is 10 KB.

**Fix** (`server.js`):

1. **`runProbe()`.** It runs `ffprobe` (binary from `FFPROBE_BIN`, defaulting to `ffprobe`, like `PYTHON_BIN`).
   - It keeps at most 4 KB of stdout and discards stderr, so no paths are captured.
   - Timeout is 10 s. On timeout it kills the process and returns `PROCESSING_TIMEOUT`, which becomes 504.
   - If ffprobe can't be started it returns `FFPROBE_UNAVAILABLE`. The route then answers 500 `PROCESSING_FAILED` and logs only that code. This **fails closed**: unvalidated output is never sent.
   - A non-zero ffprobe exit counts as "unreadable output".
2. **`hasPacket(file, 'v' | 'a')`** runs `ffprobe -select_streams v:0 -read_intervals %+#1 -show_entries packet=stream_index`. It reads only up to the **first packet of the required stream type**. I verified that it skips 3 s of leading audio packets to find a late video packet.
3. **`/convert/video`**:
   - **Pre-check:** if `trimStart > 0`, read the input's container duration from its headers. If `start ≥ duration`, return 422 `TRIM_OUT_OF_RANGE` without encoding. This also gives MPG/MPEG/TS the right message.
   - **Output validation:** after FFmpeg, require a video packet. If there isn't one, return 422 `TRIM_OUT_OF_RANGE` when a start was given, otherwise 422 `EMPTY_OUTPUT`.
4. **`/convert/audio-formats` and `/convert/video-to-mp3`:** require an audio packet, otherwise return 422 `EMPTY_OUTPUT`.
5. **No extra load.** The probes run one after another **inside the existing `withJob` slot**. There are no new concurrent processes, no extra file buffering, and the 2-job limit is unchanged.
6. **Timing.** The worst case is 300 s FFmpeg + 2 × 10 s probes = 320 s, which is still under the pages' 330 s client timeout. In practice each probe takes milliseconds.

**New error codes:**

| Code | HTTP | English server text |
|---|---|---|
| `TRIM_OUT_OF_RANGE` | 422 | "The trim start is at or after the end of the video." |
| `EMPTY_OUTPUT` | 422 | "The conversion produced no playable media. The file may not contain a usable track." |

Both have localized UI text in EN, ES, AR and PT-BR, in `video-tools.js` and `js/audio-formats.js`. On Video to MP3, `EMPTY_OUTPUT` says "no audio"; on the video pages it says "no video".

**Behavior change to review.** An **audio-only file sent to the Video Converter** used to download as an audio-only "video" container. It now returns 422 `EMPTY_OUTPUT`. I made this choice because the tool promises video output.

### F-2: Portuguese error messages are no longer shown in English

- I moved `UNDECODABLE_MEDIA` and `BAD_OPTIONS` from the `fetch()` options into the `pt` dictionary.
- The `fetch()` options are back to `{ method: 'POST', body: data }`.
- A test now checks that every locale table has the **same keys**, that none is empty, and that no value is still English.

### F-3: portrait resolution

**Decision: an orientation-aware bounding box.** This was the smallest correction.
- **Landscape and square** sources keep exactly today's box (1920×1080, 1280×720 or 854×480).
- **Portrait** sources (`ih > iw`) use the same box turned upright (1080×1920, 1280×720 → 720×1280, 854×480 → 480×854).
- `force_original_aspect_ratio=decrease:force_divisible_by=2` stays, so **there's no upscaling**.

I measured old vs new across 11 shapes × 3 presets:
- Landscape, square, odd-sized and ultra-wide outputs are **identical**.
- Portrait changes as intended: 1080×1920 at 1080p was 608×1080 and is now 1080×1920.
- A phone clip stored as 1920×1080 with 90° rotation metadata gives 720×1280 at 720p, because FFmpeg auto-rotates before scaling.

I rejected the alternative, "short side ≤ N", because it would change today's output for ultra-wide landscape videos: 3840×1080 at 1080p would become 3840×1080 instead of 1920×540.

**Disclosure.** The note on all 8 Video Converter and AVI→MP4 pages now states the exact box, gives the vertical example and says smaller videos aren't enlarged. In Arabic, the dimensions are wrapped in `<span dir="ltr">` so the RTL paragraph doesn't reorder them; I checked this in a screenshot. The existing guide wording ("maximum resolution… never enlarged") is still accurate.

### F-4: Audio Formats bitrate error

`BAD_OPTIONS` on the Audio Formats page now says, in all four languages: "Choose a supported bitrate: 128, 192, 256 or 320 kbps. Bitrate can only be set for MP3 and M4A." The video wording is no longer used on that page.

### F-5: file selection resets

The `select()` function in both scripts now:
- clears the old message and status first;
- restores the default file note;
- on a rejected file (wrong type or over 50 MiB), also resets the file input.

### F-6: AVI page error

The AVI page (any page with `data-video-source`) now says "This page converts AVI files only. For other video formats, use the Video Converter." in all four languages.

### F-7: accessibility

- `.media-options` on the 8 video pages has `role="group"` with the localized name "Video options" (Opciones de vídeo / خيارات الفيديو / Opções de vídeo). The old name, "Maximum resolution", was wrong for a group that also contains the trim fields.
- The `aria-label` on `#videoFormat` that overrode the visible label is removed, on **EN and AR** (AR had the same problem).
- `<progress>` has a localized name on all 12 video pages.
- The audio bitrate group (one labelled select) was left alone.

### F-8: Retry button

Retry is offered only for `NETWORK`, `TIMEOUT`, `BUSY`, `RATE_LIMITED` and gateway `HTTP_502/503/504`. All other errors show their actionable message without Retry. `tests/browser/video-initialization.py` previously expected Retry for a corrupt file; it now asserts the localized message and **no** Retry.

### F-9: 50 MiB wording

- "50 MB" becomes "50 MiB" on the 4 Video Converter and 4 Video to MP3 pages: tool note, how-to step, and the FAQ question in both the visible text and the JSON-LD, which are kept identical. Arabic uses "ميبيبايت", as the AVI and Audio pages already did.
- The ES, AR and PT Audio Formats pages showed the English note "50 MiB maximum"; it is now localized.
- The JavaScript messages now say MiB, and the selected-file note says "MiB".

### F-10: FFmpeg protocols (minimal fix, implemented)

- `-protocol_whitelist file` now comes before every FFmpeg `-i` in the three routes and in every ffprobe call. There's precedent in `backend/smart_tools.py`.
- An HLS playlist pointing to a local trap server, uploaded as `.mp4` to both video routes, gets **422 and zero network hits**.
- **Honest scope:** local FFmpeg 9.0 already refuses HLS with a non-`.m3u8` extension, and HLS loaded from a file already limits itself to `file,crypto,data`. So this test passes even without the flag. The flag is defense in depth for production's **Debian bookworm FFmpeg 5.1**, which I could not test here. It blocks `crypto`, `data` and every network protocol for all nested opens.
- **Not implemented: `-format_whitelist`** (restricting demuxers to the expected list).
  - Benefit: it removes the playlist and manifest demuxers (hls, dash, concat-like) from the attack surface entirely.
  - Risk: real uploads whose content doesn't match the usual demuxer for their extension would start failing, for example raw MPEG-ES in `.mpeg`, DV in `.avi`, or ADTS in `.mp4`.
  - Recommendation: build the list from production logs or a sample corpus, then test on staging with FFmpeg 5.1 before turning it on.

### F-11: in-memory upload before the busy check (documented only, no change)

This is the current flow for every media route:
1. `multer.memoryStorage()` buffers up to 50 MiB.
2. `withJob` checks the slot.
3. The buffer is written to disk.
4. FFmpeg writes its output.
5. `fs.readFile` loads the result into memory again.

Peak memory per request is about input + output, and requests rejected as `BUSY` have already been fully buffered.

Hardening plan, for a separate PR that needs approval:
1. **Check the slot before reading the body.** Run a small middleware before `uploadSingle` that returns 503 `BUSY` early. Trade-off: the client has already started sending, so the connection must be drained or closed. The check and the reservation must be atomic to avoid a race.
2. **Use `multer.diskStorage` inside a per-job temp folder.** This removes the 50 MiB buffer and the `writeFile` copy. Trade-off: cleanup must also cover aborted uploads, and Render's disk is ephemeral and small, so its free space needs measuring.
3. **Stream the result with `res.sendFile` or a read stream** instead of `readFile`. Trade-off: delete the temp folder only after `finish`/`close`, and handle a client disconnecting mid-stream.
4. Measure peak RSS on **staging** with 2 concurrent 50 MiB jobs before and after. Never measure on production.

## 2. Test results

| Check | Result |
|---|---|
| `npm test` (with `NODE_PATH` pointing at an existing `node_modules` with the same lockfile; express 5.3.0) | **PASS: 63/63** (was 42). Site check: 558 pages, 556 sitemap URLs, 0 problems, 0 warnings |
| `tests/converter-audit-repair.test.js` (new, 21 tests: 11 script/page + 10 real HTTP/FFmpeg subtests) | **PASS: 21/21** |
| Mutation check: new tests run against the original `server.js`, `media-options.js`, `video-tools.js` and `audio-formats.js` | **15 FAIL** as expected (F-1, F-2, F-3, F-4, F-5, F-6, F-8, F-9, F-10 static, probe and fail-closed). Original files restored afterwards; the diff matches |
| `python -m unittest tests.test_utility_seo` | **PASS: 4/4** |
| `python tests/stamp-assets.test.py` | **PASS: 3/3** |
| `python scripts/stamp-assets.py --check` | **PASS: 0 problems**. Stamping touched only the 16 pages that load `video-tools.js` or `js/audio-formats.js` |
| SEO invariants (title, every meta, canonical, `alternate`/hreflang, `<html lang/dir>`) on the 16 pages vs HEAD | **PASS**: 304 elements identical. JSON-LD differs **only** in "50 MB" → "50 MiB" on 4 pages |
| `git status` before and after the test runs | **PASS**: tests write no tracked files |
| New browser regression `tests/browser/converter-audit-repair.py` (Chromium 148, Python Playwright 1.60; local static site + **real local Node/FFmpeg backend**, 4 languages, 1280 px + 390 px; only the Retry case mocks a 503) | **PASS: 100/100** (first run 96/100: the test read the container bitrate instead of the MP3 stream bitrate; the assertion was fixed, not the product) |
| Existing `tests/browser/video-initialization.py` (Chromium/Firefox/WebKit × 2 viewports × EN/ES/AR, real local conversions; updated for F-8) | **PASS: 36/36 recorded scenarios**, verified from `C:\Users\ASUS\qa-repair-20261209-evidence\cv-001\results.json` (Chromium/Firefox/WebKit, desktop and mobile-emulated widths, EN/ES/AR); 0 failed records. Runner terminal exit/footer not captured. |

**What the real HTTP and FFmpeg tests cover**, using synthetic media:

| Case | Expected and observed |
|---|---|
| Start exactly at the end (4 s), past the end (10 s), in the last 50 ms (3.95 s) for MP4, AVI, WMV and WEBM; MPG/TS/MKV pre-check | 422 `TRIM_OUT_OF_RANGE`, no paths in the body |
| Valid 0.2 s trim | 200, 11 982 B, 0.1–0.5 s |
| End past the clip | 200, the remaining 3 s |
| Defaults | 200, 320×240, 4 s, with audio |
| All 13 video containers | 200, each with a video packet |
| All 9 audio outputs | 200, ~1 s of audio each |
| Video to MP3 | 200 |
| Audio-only input to the Video Converter | 422 `EMPTY_OUTPUT` |
| Resolutions (output sizes) | 1280×720 → 854×480; 720×1280 → 480×854; 720×720 → 480×480; 1080×1920 at 720p → 720×1280; 360×640 at 720p stays 360×640 (no upscaling); 641×361 → 640×360; 1920×480 → 854×214; a rotated phone clip comes out upright |
| HLS in `.mp4` | 422, 0 network hits |
| `runProbe` timeout | `PROCESSING_TIMEOUT` |
| Missing ffprobe binary | `FFPROBE_UNAVAILABLE` |
| Non-zero ffprobe exit | `null` |
| Server started with `FFPROBE_BIN` set to a missing binary | 500 `PROCESSING_FAILED`; the log shows only `FFPROBE_UNAVAILABLE` and no temp paths |

**NOT TESTED:**
- Production's FFmpeg/FFprobe **5.1 (Debian bookworm)**. Every check used local FFmpeg 9.0, so check on staging first. `-read_intervals`, `-select_streams` and `-protocol_whitelist` have existed in FFprobe and FFmpeg for many major versions, but I didn't run them on 5.1.
- The Docker image build.
- Render.
- Real phones and screen readers.
- `npm run test:browser` (tools.mjs). Its Retry assertions target other tools (link shortener, PDF to Word) that this patch doesn't change.
- Concurrency, memory and load tests (not allowed).

## 3. Limitations and risks

1. **MPG/MPEG/TS edge case.** A start that falls after the last frame but before the container's end (for example 3.95 s on a 10 fps, 4.0 s clip) still makes FFmpeg fail. The user gets 422 `UNDECODABLE_MEDIA` instead of `TRIM_OUT_OF_RANGE`. It's still non-2xx, with no broken download, but the message is less precise.
2. **Duration pre-check uses the container duration.** When that is unknown, the output check still catches the problem.
3. **Video route needs video.** If a source's video stream ends long before its audio and the trim starts in between, the request is now rejected with `TRIM_OUT_OF_RANGE`. Before, it produced an audio-only file.
4. **Probes cost a little time.** Each probe adds one short process per request. If ffprobe were missing from the image, **every media conversion would return 500**. This fail-closed choice is deliberate; Debian's `ffmpeg` package includes `ffprobe`.
5. **F-3 changes portrait output only**, by design. Users who relied on the old 608×1080 output now get 1080×1920, which is larger and slower to encode.
6. **Text is my translation.** The ES, AR and PT-BR wording should get a native-speaker review.
7. **Local test dependencies.** `node_modules` wasn't installed in this worktree. Tests ran with `NODE_PATH` set to `../convertios-ux-v2-20261209/node_modules` (same lockfile). The HTTP tests **skip** when express or FFmpeg is missing, as the existing FFmpeg smoke test does. CI with `npm ci` but no FFmpeg would skip them.

## 4. Files changed

- **Backend:** `server.js`, `backend/media-options.js`.
- **Scripts:** `video-tools.js`, `js/audio-formats.js`.
- **Pages (asset stamps and copy):** `{,es/,ar/,pt-br/}{video-converter,avi-to-mp4,video-to-mp3,audio-formats}/index.html`.
- **Tests:**
  - new: `tests/converter-audit-repair.test.js`, `tests/browser/converter-audit-repair.py`;
  - updated: `tests/converter-ux-v2.test.js` (`start` field), `tests/media-coverage.test.js` (accepts the Arabic unit), `tests/browser/video-initialization.py` (F-8);
  - `package.json` (adds the new test to `npm test`).
- **Docs:** `docs/converter-audit-repair-plan-20261209.md`, this file.

**Evidence outside the repo:** `C:\Users\ASUS\qa-repair-20261209-evidence\`
- `browser\results.json`: 100 records, with downloads, 390 px screenshots and backend logs;
- `browser-run.log`;
- `cv-001\` and `cv-001.log`;
- `ar-note.png` and `en-shell.png`.

FFmpeg experiment files are in `C:\Users\ASUS\qa-repair-20261209-scratch\`.
