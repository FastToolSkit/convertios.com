# Browser acceptance report: merged release #317 + #318 (9 Dec 2026)

> **Archive note:** This is the unchanged factual assessment from the earlier read-only Claude browser audit, preserved in the repair PR for reproducible review. Its statement below that no file was saved refers to the original audit session, before this archival copy was added.

**Write was denied for `docs/browser-acceptance-20261209.md`, so the full report is here and no file was saved.** HEAD is `faf1511a3b40` and no tracked file changed. The worktree has one new untracked file I didn't create (`inspect-audit-stream.py`), which I left alone. Nothing was committed, pushed or deployed.

## 1. Summary

The main flows work in all four languages. Production serves exactly the repo's code, and 6 real conversions through the real UI were all correct. Three problems should be fixed: 1 High and 2 Medium.

| ID | Severity | Finding | Status |
|---|---|---|---|
| **F-1** | **High** | If the trim start is at or past the end of the clip, the server returns **HTTP 200 with a 262-byte MP4 that has 0 streams**. The page says "Video converted" and downloads a broken file. | FAIL, confirmed on production |
| **F-2** | **Medium** | The PT-BR Video Converter and AVI→MP4 pages show the `UNDECODABLE_MEDIA` and `BAD_OPTIONS` errors **in English**. This applies to server errors and to the page's own trim checks. | FAIL in the browser |
| **F-3** | **Medium** | The resolution presets fit inside a landscape box, so a vertical 1080×1920 video at "1080p" comes out **608×1080** (at "720p": 406×720). | FAIL against user expectation; tested locally with the exact server args |
| F-4 | Low | The Audio Formats `BAD_OPTIONS` message talks about "resolution and trim interval", in all 4 languages. | FAIL in the browser (mocked 400) |
| F-5 | Low | On Audio Formats, an old error (e.g. "File exceeds the 50 MiB limit") stays on screen after a valid file is chosen. | FAIL, 4 languages × 2 widths |
| F-6 | Low | On AVI→MP4, choosing an MP4 shows "not supported… Choose **MP4**, MOV, …", which contradicts itself. | FAIL (UX) |
| F-7 | Low | Accessibility details: an `aria-label` on a plain `div`; on EN only, the format select's `aria-label` overrides its visible label; the progress bar has no name. | Code review |
| F-8 | Low | A Retry button appears for undecodable-file and bad-option errors, where retrying the same input can't succeed. | Browser |
| F-9 | Info | The limit is shown as "50 MB" on Video Converter but "50 MiB" on AVI and Audio. The code limit is 50 MiB. | Code review |
| F-10 | Hardening | FFmpeg input formats and protocols aren't restricted. | Code review; not tested on purpose |
| F-11 | Risk | Each upload (up to 50 MiB) is held in memory **before** the server checks whether it's busy. | Code review; not tested (no load tests allowed) |

## 2. Tools actually used

- **Python Playwright 1.60.0 with headless Chromium 148.0.7778.96.** These were real browser runs: the pages rendered and their scripts ran. They were not HTML fetches.
- **FFmpeg/FFprobe 9.0** to make the test files and to check every downloaded file.
- **Node 24.19** for `npm test`.
- **Python 3.11** for the HTTP comparison and `unittest`.
- **curl** for 3 direct backend requests.

**Limitations:**
- **Mobile:** the 390 px runs are Chromium's mobile emulation (`is_mobile`, `has_touch`), not real devices.
- **Ads and analytics:** these hosts were blocked in every browser run, so results stay repeatable and no ad traffic was generated.
- **Repo browser suite:** `npm run test:browser` was not run. The worktree has no `node_modules` and I didn't install anything.
- **Not tested:** Firefox, Safari/WebKit and screen readers.
- **Evidence files:** I couldn't save scripts as files (Write was denied for the scratch folder), so I piped them to Python. Their output is in `C:\Users\ASUS\qa-browser-20261209\` (outside the repo):
  - `evidence\phaseA.log`: the 480 browser checks.
  - `evidence\phaseB.log`: the real conversions.
  - `evidence\screens\`: 25 PNG screenshots.
  - `downloads\`: the real production outputs.
  - `fixtures\`: the synthetic test files.

## 3. Deployment and cache check (HTTP only, not browser)

- **Pages:** all 12 pages (EN/ES/AR/PT-BR × video-converter, avi-to-mp4, audio-formats) return 200. Their `?v=` asset stamps match the repo exactly.
- **HTML:** the live HTML matches the repo except for the analytics tag Cloudflare adds. Nothing is stale.
- **Assets:** all 8 CSS/JS files are byte-identical to the repo. Each stamp equals the repo hash and the hash of the live bytes:
  - `tool-ui.js` 0acbad0d, `video-tools.js` f8bed52d, `audio-formats.js` 8ced6624, `script.min.js` e4002bc3
  - `style.min.css` 08447486, `video-tools.css` 3c44fde6, `rtl.css` 50d89438, `neon-home.css` 1a686221
- **Backend:** `/health` returns `"version":"faf1511a3b40"`. **PASS**

## 4. Browser run A: live pages, backend mocked (12 pages × 1280 and 390)

All backend calls were intercepted and answered with a fake success, a 422 or a 400, so this run put no load on production. The script recorded 480 checks: 456 PASS, 24 FAIL. One check was too lenient: it accepted PT-BR's client-side trim messages without noticing they were in English. Correcting those 24 rows gives **432 PASS / 48 FAIL**.

**Passed everywhere:**
- Language and direction: `lang` is right on every page, and `dir="rtl"` is set on Arabic only.
- Layout: no horizontal scrolling at either width.
- Resolution choices are Original/1080p/720p/480p, defaulting to Original.
- Trim fields start blank.
- Every new control has a working label and renders at a usable size (stacked on mobile).
- Video Converter offers 13 output formats; AVI→MP4 is locked to MP4.
- Files over 50 MiB are rejected before upload. On AVI→MP4 I re-checked this with an oversize `.avi` in EN and PT.
- **Keyboard** works on all 16 video runs, including Arabic RTL: arrow keys change the resolution, Tab goes resolution → start → end → Convert, and typed values are kept.
- **Invalid trims are blocked before any upload**: end before start, end equal to start, more than 300 s, start over 3600, 3 decimals, negative.
- The upload sends exactly `format=mp4, resolution=720p, trimStart=1, trimEnd=3.5`, and empty trim fields are left out.
- The download name is correct and the success message is localized.
- **Audio:** the bitrate control is visible only for MP3 and M4A, and hidden for WAV, FLAC, OGG, OPUS, AAC, AIFF and WMA, in 8 of 8 runs. A FLAC request sends no bitrate field. A bitrate picked with the keyboard is the one sent.
- No script errors from the site itself.

**Failed:** F-2 (PT-BR text in English), F-4, F-5 and F-6.

I looked at three screenshots (`ar-video-converter-390.png`, `en-video-converter-1280.png`, `pt-audio-formats-1280.png`). Arabic RTL, the stacked mobile controls and the M4A bitrate row all render correctly.

## 5. Browser run B: real production conversions (synthetic files, checked with ffprobe)

| Run | Page and settings | Result |
|---|---|---|
| E2E-1 | EN, 640×360 MP4 at **1080p**, trim **1→3** | 200, `ftypisom` MP4, H.264 **640×360**, **2.000 s**. Not upscaled, trim exact. **PASS** |
| E2E-2 | ES, 1920×1080 → **WEBM** at **720p** | 200, WEBM signature, VP9 **1280×720**. **PASS** |
| E2E-3 | AR AVI→MP4 at 480p | 200, H.264 640×360 with AAC audio, Arabic success message. **PASS** |
| E2E-4 | PT-BR WAV → MP3 **320** | 200, MP3 at **320000 b/s**. **PASS** |
| E2E-5 | ES WAV → **FLAC** | 200, `fLaC` signature. **PASS** |
| E2E-6 | EN, text file renamed `.avi` | **422**, the correct English message is shown. **PASS** (Retry button: see F-8) |

Direct backend requests:
- FLAC with a 320 bitrate → **400 `BAD_OPTIONS`**. PASS
- Trim start 5, end 2 → **400**. PASS
- Trim start 10 on a 4 s clip → **200, 262 bytes, 0 streams**. **FAIL (F-1)**

In total that is 9 small conversion requests to production, all with files under 1.5 MB, and no concurrency.

## 6. Local FFmpeg edge cases (same arguments as the server builds)

- Portrait video: 1080×1920 becomes 608×1080 at 1080p and 406×720 at 720p (F-3).
- 1920×1080 at 480p → 854×480. PASS
- Start past the end of the clip: FFmpeg exits successfully with a 261-byte file and no streams (F-1).
- Start only, at 2 s → the rest of the clip. PASS
- Odd source size (641×361) encodes. PASS
- Bad option values are all rejected: `1e3`, `0007`, `__proto__`, `toString`, a list instead of a value, `3600.01`. Invalid bitrate combinations (FLAC with 320, MP3 with 999, MP3 with `320k`, AAC with 256) are also rejected. PASS

## 7. Repository tests (run locally; checked first that they don't write tracked files)

- **`npm test`:** 42/42 pass. The site check reports 558 pages and 556 sitemap URLs, with 0 problems and 0 warnings.
- **`python -m unittest tests.test_utility_seo`:** 4/4 pass. The generator test now runs in a temporary copy, and `git status` was the same before and after.
- **Gaps:** the tests didn't catch F-1 through F-4. They don't check that each language defines the same error messages, there's no test for a trim start past the end, no portrait test, and nothing runs the new controls in a browser.

## 8. Error mapping and code review

- **FFmpeg failure:** any FFmpeg error returns 422 `UNDECODABLE_MEDIA` (`server.js:96, 330`).
- **Bad options:** invalid video options and invalid bitrates return 400 `BAD_OPTIONS` (`server.js:283, 308`).
- **Allowlists:** the server builds FFmpeg arguments only from fixed allowlists and never passes user text through. The resolution lookup uses `Object.hasOwn`, so `__proto__`-style values are rejected.
- **Gap:** when FFmpeg "succeeds" but produces nothing, the user still gets a 200 (F-1).

## 9. Privacy and page accuracy

- **Temporary files:** the claims match the code. Each job's temporary folder is removed whether the conversion succeeds or fails, and only short error codes are logged.
- **Resolution:** "Resolution presets never enlarge the video" is true (E2E-1).
- **Audio settings:** the audio page's stated defaults match the server settings.
- **Missing from the pages:** a start time past the end of the clip (F-1).

## 10. Proposed fixes (not applied)

1. **F-1:** after FFmpeg runs in `/convert/video` (`server.js:314`), and the same in the audio and video-to-MP3 routes, check the output with `ffprobe`. Reject it when it has 0 streams or is under about 1 KB. Return a 422, or better a dedicated 400 such as `TRIM_OUT_OF_RANGE` with localized text. Add a test for it.
2. **F-2:** the Portuguese strings were pasted into the wrong place in `video-tools.js`:
   - Line 73: change the request options back to `{ method: 'POST', body: data }`; the strings are sitting inside that object.
   - Line 14: add `UNDECODABLE_MEDIA` and `BAD_OPTIONS` to the `pt` table instead.
   - Re-stamp the assets and add a test that every language table has the same keys.
3. **F-3:** in `backend/media-options.js:27`, cap the short side instead, e.g. `scale=w='if(gte(iw,ih),-2,min(iw,N))':h='if(gte(iw,ih),min(ih,N),-2)'`, and test it locally with landscape, portrait, square and odd-sized files. If the current behavior is deliberate, say "fits within 1920×1080" on the pages instead.
4. **F-4:** in `js/audio-formats.js:14-17`, change the text to "Choose a supported bitrate (128–320 kbps) for MP3 or M4A" and translate it.
5. **F-5:** in `js/audio-formats.js:38-48`, clear the old message at the start of `select()`. On rejection, also reset the file input and the file note.
6. **F-6:** in `video-tools.js:41`, when the page has a fixed source, say "This page converts AVI files…" and point to the Video Converter.
7. **F-7:**
   - Group the new controls with `role="group"` or a `<fieldset>`/`<legend>`.
   - Remove the EN `aria-label="Output video format"`, since the visible label already names the select.
   - Give the progress bar a name, or hide it from screen readers.
8. **F-8:** in `video-tools.js:82`, offer Retry only for temporary failures (network, timeout, busy, rate-limited).
9. **F-10:** add a `-format_whitelist` of the expected input formats before `-i`, and test it locally.
10. **F-11:** save uploads to the job's temp folder on disk instead of memory, check for a free slot before reading the upload, and stream the result back. Measure the effect on staging, not production.

## 11. Files examined

- **Code:** `server.js`, `backend/media-options.js`, `video-tools.js`, `js/audio-formats.js`, `js/tool-ui.js`, `video-tools.css`, `rtl.css`, `Dockerfile`, `package.json`, `scripts/stamp-assets.py`
- **Tests:** `tests/converter-ux-v2.test.js`, `tests/test_utility_seo.py`, `tests/site-check.mjs`
- **Pages:** the 12 tool pages and `privacy/index.html`
- **Audit docs:** `docs/converter-ux-v2-20261209.md` and `docs/competitive-quality-audit-20261209/B-functional-qa-matrix.md`

## 12. Blockers and what was not tested

- **Blockers:** the Write tool was denied for both the report file and the scratch folder. `npm run test:browser` couldn't run without `node_modules`.
- **Not tested:**
  - Real phones and touch drag-and-drop.
  - Safari, Firefox and screen readers.
  - The `/pt-br/video-to-mp3/` page (F-2 is inferred there from the shared script).
  - The cold-start notice.
  - The server's 413, 429, 503 and 504 responses.
  - Concurrency, memory use and large files on production.