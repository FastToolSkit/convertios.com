# Independent review of the recovery changes — 9 December 2026

Scope: the uncommitted recovery diff on `feat/compression-lab-improvements-20261209` (65 tracked files plus `tests/file-privacy.test.js`) and [recovery-evidence.md](../recovery-evidence.md). Synthetic inputs only, local tools only, free tools only. No deploy, merge, AdSense application or competitor upload.

## Environment

- Windows 11, Node 24.19.0, FFmpeg/FFprobe 9.0 (Gyan full build, on the normal PATH, with `libvmaf`, `psnr` and `ssim` filters).
- Tesseract 5.4.0.20240606 (UB Mannheim build). It was extracted with portable 7-Zip and **not installed**, because the installer requests elevation. `eng`/`osd` are from the installer; `ara`, `spa` and `por` come from `tesseract-ocr/tessdata_fast` (SHA-256 recorded in the scratch workspace `tessdata.sha256`). Production uses Debian's `tesseract-ocr-*` packages, so model builds may differ.
- Python 3.11 venv in a scratch directory outside the repo, with the pinned `Pillow==13.0.0`, `pillow-heif==1.8.1`, `arabic-reshaper==3.0.0` and `python-bidi==0.4.2` from `requirements.txt`.
- Playwright 1.65.2 in the scratch directory, driving installed Google Chrome (`PW_CHROMIUM`). No Docker is available.
- Browser fixtures in `tests/fixtures/files/` (gitignored) were regenerated with `tests/fixtures/make-fixtures.py`.

## Results

| Check | Result | Evidence |
|---|---|---|
| `npm test`, FFmpeg present, before fix | 79 tests, 79 pass, 0 fail, 0 skipped; site audit 558 pages, 0 problems, 0 warnings | [npm-test-initial.log](npm-test-initial.log) |
| `npm test` after fix | 79 tests, 79 pass, 0 fail, 0 skipped; 558 pages, 0 problems, 0 warnings | [npm-test-final.log](npm-test-final.log) |
| `stamp-assets.py --check`, `node --check`, `git diff --check` | 0 asset reference problems; syntax OK; no whitespace errors | rerun after fix |
| Browser tool tests (repo runner) | compress-image (16 page × locale runs, 7 checks each), video-converter (4), video-to-mp3 (4): all pass | [browser-tools.log](browser-tools.log) |
| Browser full page crawl | **Aborted**: `/audio-speed-changer/` (an unchanged page) timed out loading third-party CDN scripts | [browser-suite.log](browser-suite.log) |
| Analytics payloads (real Chrome, dataLayer captured) | Only `tool_id`, `page_language` and, on failure, `error_code`. A synthetic filename `private-name-secret.*` never appeared in dataLayer for 4 compress locales or 4 video runs. It does appear in the multipart upload to the conversion backend, which is expected. | [browser-probe.json](browser/browser-probe.json) |
| Compression comparison UI | EN/ES/AR/PT-BR advice and before/after text render as intended. AR grid is mirrored correctly. | `browser/compress-*.png` |
| Server upload cleanup | 44 real server requests (12 OCR + 32 video): every response followed by 0 active jobs and 0 `convertios-*` job directories. All 200 responses had `Cache-Control: no-store`. No fixture text in server stdout/stderr. | [bench-results.json](bench-results.json) |
| Failure-path cleanup | `tests/file-privacy.test.js` (empty and nonempty uploads, processor missing) and `media-upload-hardening.test.js` (invalid, truncated, oversized and aborted uploads) both pass with FFmpeg live | npm logs |
| Oversized source (lossless noisy 720p, > 50 MiB) | 8/8 requests rejected with 413 and cleaned up | first benchmark attempt, replaced by a 360p source |
| Encoding | No mojibake patterns (`Ã`, `Ø§`, `â€`, U+FFFD) and no BOMs in changed files | grep scan |
| AdSense loader removal | Exactly 32 pages lose the loader, all in the `{,ar/,es/,pt-br/}{all-tools,other-tools,about,faq,contact,privacy,terms,security}` set. Tool pages keep it. `ads.txt` remains. | diff scan + site-check |

### Multilingual OCR (`/convert/smart/image-to-text`, real server, real Tesseract)

Character error rate (CER) = Levenshtein distance ÷ reference length, after whitespace normalisation. Fixtures are two rendered Arial sentences per language: `clean` 36 px PNG, `medium` 28 px PNG, `small` 22 px JPEG q60.

| Lang | clean | medium | small | Note |
|---|---:|---:|---:|---|
| eng | 0.000 | 0.000 | 0.000 | |
| spa | 0.011 | 0.011 | 0.011 | `pingüino` read as `pingúino` each time |
| por | 0.000 | 0.000 | 0.000 | |
| ara | 0.473 | 0.000 | 0.122 | 36 px: the first line is dropped completely, under psm 3, 4 and 6 alike, so it is a recognition issue and not page segmentation. 22 px JPEG: several words misread. |

These are 12 synthetic images, not a representative accuracy figure. The Arabic result shows the server runs `ara` correctly end to end. It also shows Arabic OCR quality varies with font size on clean text. No OCR code was changed on the strength of one fixture.

### Synthetic video quality (real server routes)

Sources: 4 s, 30 fps, lossless x264 (`-qp 0`) with a sine audio track. The sources are FFmpeg `testsrc2` 720p, `mandelbrot` 720p, `testsrc2`+temporal noise 360p, and a 720×1280 portrait `gradients` clip with text. The `gradients` filter is randomly seeded, so the portrait source differs between runs. Metrics compare against the source after scaling back to its size. Frames are paired by index in a shared 1/30 timebase. VMAF uses the libvmaf default model. Time is the wall-clock HTTP round trip on this PC.

Selected rows (all 32 rows plus frame counts are in `bench-results.json`):

| Source | Job | Output/source bytes | PSNR dB | SSIM | VMAF |
|---|---|---:|---:|---:|---:|
| testsrc2 720p | video → mp4 (x264 veryfast CRF 23) | 0.177 | 42.57 | 0.9939 | 95.25 |
| testsrc2 720p | video → webm (VP9 realtime CRF 34) | 0.252 | 43.53 | 0.9927 | 96.57 |
| testsrc2 720p | compressor light / balanced / small | 0.169 / 0.089 / 0.054 | 42.61 / 38.79 / 36.32 | 0.994 / 0.985 / 0.977 | 95.1 / 90.6 / 83.0 |
| testsrc2 720p | local reference: stock FFmpeg x264 medium CRF 23 | 0.199 | 44.55 | 0.9956 | 96.99 |
| mandelbrot 720p | video → mp4 | 0.065 | 38.88 | 0.9873 | 86.47 |
| mandelbrot 720p | compressor light / balanced / small | 0.064 / 0.029 / 0.012 | 38.89 / 35.29 / 32.44 | 0.987 / 0.976 / 0.957 | 86.4 / 75.6 / 57.4 |
| mandelbrot 720p | local reference x264 medium CRF 23 | 0.075 | 40.67 | 0.9907 | 90.01 |
| noisy 360p | compressor light / balanced / small | 0.039 / 0.010 / 0.007 | 33.27 / 32.30 / 31.10 | 0.747 / 0.722 / 0.708 | 94.2 / 89.2 / 80.5 |

Observations:

- MKV and MP4 outputs are identical in quality, as expected from identical encoder arguments.
- The `small` preset drops VMAF to 57 on the high-detail mandelbrot clip. A UI note that `small` can visibly soften detailed footage would be justified, but no copy was changed.
- `resolution=480p` on a 360p source correctly leaves the size unchanged (no upscaling).

A first metric pass paired frames by raw timestamps and reported about 22 dB for MKV/WebM/AVI. That was a measurement error caused by mismatched container timebases (MKV 1/1000 vs MP4 1/15360), not converter quality. It was fixed in `bench-server.mjs` before the figures above were produced.

## Defect fixed

- `video-tools.js`: the analytics `error_code` whitelist omitted the codes the media routes actually return for common failures: `UNSUPPORTED_FORMAT` (415), `UNSUPPORTED_OUTPUT`, `NO_FILE`, `INVALID_UPLOAD`, `PROCESSING_FAILED` and `PROCESSING_TIMEOUT`. All of those were reported as `OTHER`, so the new failure events could not tell bad input from server faults. They are fixed server constants, so adding them sends no user data. The browser probe now records `UNSUPPORTED_FORMAT` for a mocked 415. The asset stamp was refreshed on the same 12 pages (`video-tools.js?v=3eb3b369`).

## Reviewed, no change needed

- The object spread in `video-tools.js` does not raise the browser baseline, because the shared `js/tool-ui.js` already uses it.
- `js/compress.js` keeps the user's explicit format choice (`dataset.userSet`), resets the comparison on a new file, and fires success only after `verifyBlob`. The `pt-BR` `lang` maps to the `pt` copy.
- The privacy and security wording matches `server.js`: memory storage for PDF-to-Word/background/enhance uploads, per-request `convertios-*` directories for media and smart jobs, and `no-store` on downloads.

## Research claims

- MDN image-format page: it loads and states PNG is lossless and JPEG lossy (verified verbatim). The WebP lossy/lossless wording was not verified verbatim.
- Tesseract `eng`/`spa`/`ara`/`por` models and FFmpeg `psnr`/`ssim`/`libvmaf` filters: confirmed by running them locally. The cited web pages could not be fetched in this session (fetch permission denied).
- Google Publisher Policies (ads on navigation and low-value screens): **not independently re-verified** in this session (fetch denied). The recovery document already states the narrower interpretation.

## Not done / limits

- **Competitor comparison: not performed.** Uploading files to third-party converters needs automated use of their websites or an account-bound API key. Neither was clearly permitted without accepting terms or signing up. No competitor result is claimed. The only comparison is the local stock-FFmpeg reference above, which is not a competitor.
- No real-photo or real-footage corpus and no cross-browser run (Chrome only). The Docker/Debian production image was not tested.
- Cloudinary (AI enhancer) retention and hosting-provider logs are outside what local tests can verify.
- Raw benchmark media stays in the scratch workspace `C:\Users\ASUS\convertios-review-scratch-20261209` and is not committed.

## Reproduce

```sh
python -I docs/compression-lab-20261209/review/make-ocr-fixtures.py <scratch>/ocr-fixtures
node docs/compression-lab-20261209/review/bench-server.mjs <scratch> <venv python.exe> <tesseract dir> <results.json>
NODE_PATH=<playwright node_modules> PW_CHROMIUM=<chrome.exe> node docs/compression-lab-20261209/review/browser-probe.mjs <out dir>
```
