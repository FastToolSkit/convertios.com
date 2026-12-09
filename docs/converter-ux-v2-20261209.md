# Convertios Converter UX V2 — Development Handoff
Date: 2026-12-09

## Release dependencies and isolation
This branch (`feat/converter-ux-v2-20261209`) is based directly on `audit/competitive-quality-20261209`, the unmerged draft PR #317. **Merge PR #317 first, then review/merge this follow-up.** This branch intentionally preserves the trust/privacy/FAQ/Terms and format-accuracy fixes and all six competitive-audit reports from PR #317.

- Production not changed.
- Original developer worktrees and their uncommitted files untouched.
- No new hosting services or paid dependencies.
- AdSense review was not requested.
- No changes to existing sitemap URLs, canonicals, hreflang, or file-format allowlists.

## Implemented

### 1. Video controls
On the existing Video Converter and AVI → MP4 pages in EN, ES, AR, and PT-BR:
- Max resolution **Original, 1080p, 720p, 480p**, with FFmpeg `scale` bound so small videos are not upscaled.
- Optional trim start/end in seconds, up to 3600s absolute time and a maximum 300s interval when both start/end are given; a missing end means convert the remainder. End must be later than start.
- Both client and server validate values. The backend builds arguments from a whitelist in `backend/media-options.js`, never from user-provided FFmpeg flags.
- Default (blank trim, original resolution) keeps the original conversion behavior.
- Existing 50 MiB upload and 300-second backend timeout unchanged.

### 2. Advanced audio settings
On Audio Formats pages in all four languages:
- MP3 or M4A bitrates 128, 192 (default), 256, or 320 kbps.
- Other seven outputs retain their original codec/bitrate, with no misleading bitrate control.
- Server rejects invalid bitrates or attempting to set a bitrate for a non-MP3/M4A format.
- Other existing audio output formats and the browser-only audio converter are unchanged.

### 3. Better error response
An FFmpeg exit error now yields HTTP **422 `UNDECODABLE_MEDIA`** with localized explanatory text in the media tools instead of a generic 500. Server spawn errors and processing timeouts retain their existing handling. This covers failed *decoding or encoding*, so messaging avoids claiming every failure originates in the source codec.

### 4. Content and trust maintenance
The three recently added conversion pages (Convert to JPEG, AVI → MP4, and Audio Formats) now include concrete help for users, in all four languages, explaining quality, format compatibility, privacy, available options, and common failure cases. This responds to Report F-3 without imposing arbitrary word counts or creating new URLs. Existing PR #317 trust fixes are preserved.

A new contract regression test checks advertised server-processing tools against published backend route declarations. A second checks audio bitrate guide defaults against the actual backend settings.

### 5. Test hygiene
`tests/test_utility_seo.py` no longer assumes the sitemap stops at 544 URLs, nor does it write to tracked files. The generator test runs twice in a **temporary copy** and compares output after each run. This verifies deterministic reruns without damaging the checkout. The old historical 504-URL digest is not used as a current sitemap invariant.

## Verification completed
- `npm test`: **42/42 passed**; `tests/site-check.mjs`: 558 pages, 556 indexable URLs/sitemap URLs, 0 problems, 0 warnings.
- `python -m unittest tests.test_utility_seo -v`: **4/4 passed**; sandbox generator test ran successfully.
- `node --test tests/converter-ux-v2.test.js tests/trust-processing-contract.test.js`: **6/6 passed**.
- Local real FFmpeg smoke: trimmed video -> valid H.264/AAC MP4; MP3/M4A bitrate output decodable by FFprobe.
- Local backend **HTTP acceptance**, using the actual Express routes with synthetic files: valid MP4 and MP3 downloads, invalid resolution -> 400, invalid trim -> 400, invalid audio bitrate -> 400, corrupt AVI -> 422, existing WAV conversion -> 200.
- Asset version check: 0 stale references. All relevant media pages stamped for updated CSS/JS.

## Explicitly not verified
- Actual deployment to Render/GitHub Pages of this new branch.
- Full interactive browser QA (mobile touch/keyboard across all four languages).
- High-concurrency, large-file, memory or CPU stress testing on the Render instance.
- Video codec compatibility across every original source format (previous audit covered baseline formats, not all possible codecs).
- No claim that these improvements guarantee Google AdSense approval.

## Follow-on work (outside this PR)
- JPG to PDF orientation/margins and US Letter (Report F-5).
- Browser verification and performance tests before deployment.
- Further original converter improvements according to analytics, not mass-generated SEO pages.
- Evaluate the current 50 MiB limit only with real Render resources/cost measurements.
