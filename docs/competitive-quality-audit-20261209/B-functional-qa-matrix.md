# Report B: Functional QA matrix (9 Dec 2026)

All inputs were **synthetic**: FFmpeg test patterns and sine tones, a generated PDF, an AVIF frame, a rendered text image, and a small CSV. No personal or customer files were used.

## B-P: Production tests

**Setup:**
- **Backend:** `https://convertios-backend-sn5u.onrender.com`. `/health` reported version `d936a05fa7b1`, which is current `main`.
- **Client:** curl from the owner's Windows machine, with `Origin: https://convertios.com`.
- **Checks:** outputs were checked with ffprobe 9.0, file signatures and content inspection.
- **Run time:** 9 Dec 2026, 02:36–02:42 +03:00.

| # | Tool / route | Input | Expected | Actual | Result |
|---|---|---|---|---|---|
| B-1 | Video Converter `/convert/video` | 3 s AVI (MPEG-4 + MP3) → mp4 | H.264/AAC MP4 | 200 `video/mp4`, `ftypisom`, h264 640×360 + aac, 3.04 s, 4.1 s | Pass |
| B-2 | Video Converter | 3 s MP4 → webm | VP9/Opus WebM | 200, EBML signature, vp9 + opus, 3.03 s | Pass |
| B-3 | Video to MP3 | MP4 | MP3 | 200 `audio/mpeg`, ID3, mp3 stream 3.02 s | Pass |
| B-4 | Audio Formats `/convert/audio-formats` | WAV → flac | FLAC | 200 `audio/flac`, `fLaC`, flac 3.00 s | Pass |
| B-5 | Audio Formats | WAV → opus | Opus in Ogg | 200 `audio/ogg`, `OggS`, opus | Pass |
| B-6 | Audio Formats | WAV → wma; MP4 → m4a | WMA v2; AAC in M4A | Both 200, wmav2/asf and aac/m4a | Pass |
| B-7 | PDF to Word | Generated 1-page PDF | Usable DOCX with the text | 200, ZIP signature, `word/document.xml` contains the page text | Pass |
| B-8 | Video Converter | Text bytes named `.avi` | Clear rejection | 500 `PROCESSING_FAILED`, "Processing failed. Check the file and try again." | Pass, with a note: HTTP 500 for a user error |
| B-9 | Video Converter | `format=exe` | Rejected | 400 `UNSUPPORTED_OUTPUT` | Pass |
| B-10 | Audio Formats | `.xyz` extension | Rejected | 415 `UNSUPPORTED_FORMAT` | Pass |
| B-11 | PDF to Word | Text file named `.pdf` | Rejected by signature | 415 "Uploaded file must be a PDF." | Pass |
| B-12 | PDF to Text (smart) | Generated PDF | Extracted text | 200 `text/plain`, the page text | Pass |
| B-13 | AVIF to PNG (smart) | 320×240 AVIF | PNG | 200, PNG signature, png 320×240 | Pass |
| B-14 | MP4 to GIF (smart) | 3 s MP4 | Animated GIF | 200 `GIF89a`, 320×180, 3.0 s | Pass |
| B-15 | Video Compressor (smart) | 51 KB MP4 | Smaller MP4, or an honest refusal | 422 `NO_GAIN` (already minimal) | Pass (expected) |
| B-16 | Image to Text (smart, OCR) | PNG with "CONVERTIOS OCR TEST" | Same text | 200, `CONVERTIOS OCR TEST` | Pass |
| B-17 | HEIC to JPG (smart) | Non-HEIC bytes | Rejected | 422 `INVALID_FILE` | Pass |
| B-18 | CORS | `Origin: https://evil.example` | Rejected | 403 `ORIGIN_NOT_ALLOWED` | Pass |
| B-19 | CSV/XLSX (artifact) | CSV with a `=1+1` cell | XLSX | 200, ZIP with `xl/workbook.xml` and `sheet1.xml` | Pass |
| B-20 | Compress PDF (artifact) | PDF | PDF | 200, `%PDF-1.6` | Pass |
| B-21 | Searchable PDF OCR (artifact) | PDF | PDF | 200, `%PDF-1.5`, 21.5 s | Pass |
| B-22 | Audio Formats size limit | 51 MiB file | 413 | 413 `FILE_TOO_LARGE`, "Uploaded file is too large." | Pass |

**Not tested in production:**
- **AI Image Enhancer:** it would send the test image to Cloudinary, a third party.
- **Link Shortener:** it would create a public short link.
- **Invoice Generator, HEIC with a real HEIC file, and server `/remove-background`:** no HEIC encoder was available, and the public Remove BG page runs in the browser instead.
- **Rate limiting and the busy (503) path:** triggering them deliberately would load the shared free instance.

## B-L: Local engine tests

**Setup:** Linux workspace, FFmpeg 6.1.1. The **exact argument lists** were parsed from `server.js` and applied to a 3 s AVI (MPEG-4 + MP3) and a 3 s stereo WAV.

| Output | Probed result |
|---|---|
| mp4, mov, m4v, 3gp | h264 + aac, 3.04 s |
| webm | vp9 + opus |
| mkv | h264 + aac (matroska) |
| avi | mpeg4 + mp3 |
| mpg, mpeg, ts | mpeg2video + mp2 |
| flv | flv1 + mp3 |
| wmv | wmv2 + wmav2 (asf) |
| ogv | theora + vorbis |
| Audio: mp3, wav, flac, ogg, opus, m4a, aac, aiff, wma | mp3, pcm_s16le, flac, vorbis, opus, aac, aac (ADTS), pcm_s16be, wmav2. All decode at 3.0 s |
| Video to MP3 | mp3 192 kbps |
| Corrupt input | FFmpeg exits non-zero, which maps to a generic 500 |

**Result:** 13/13 video and 9/9 audio outputs decode with the intended codecs.

## Repository test suites

| Suite | Where | Result |
|---|---|---|
| `npm test`: 9 node test files (36 tests) plus `tests/site-check.mjs` | Fresh clone of this branch on the owner's Windows machine (Node 24.19) | **36/36 pass.** Site check: 558 pages, 556 indexable, 556 sitemap URLs, **0 problems, 0 warnings**. Run on the first commit and again on the final one. |
| `media-coverage.test.js` (part of the above) | Same | Pass. This covers the TIFF/TGA/ICO/BMP/GIF encoder byte tests and the 4-locale audio-formats routes. |
| `pytest tests/test_utility_seo.py tests/test_content_library.py tests/test_utility_artifacts.py` | Linux workspace | 14 pass, 2 skipped, 3 fail. **All 3 fail identically on unmodified `main`** (see below). |
| `tests/verify-jekyll-redirects.py` | Windows | **Not run meaningfully.** It needs a Jekyll build output that was not produced; it stops at the first missing generated page. |
| `npm test:browser` (Playwright suite) | — | **Not run.** Package installs are blocked in the workspace. |
| Visual and layout check of changed pages (headless Chrome, 390 px and 1280 px) | Linux workspace | No horizontal overflow, Arabic `dir=rtl` correct, no page errors. External scripts were blocked during the check. |

**The three pre-existing pytest failures:**
1. `test_sitemap_and_indexnow_manifest_are_exact` still expects 544 URLs; the sitemap has 556 since #315 and #316.
2. `test_generator_is_idempotent`: re-running the generator changes the stamped asset versions in 24 utility pages.
3. `test_scanned_pdf_becomes_searchable`: the font is missing in this workspace.

**Warning:** `test_generator_is_idempotent` **rewrites 24 pages in place**. Those changes were discarded and are not part of this branch.

## Browser tools (not automated here)

The general Image Converter, compressors, JPG to PDF and the PDF browser tools run client-side. Their encoders are covered by `media-coverage.test.js`. A real upload-and-download run in a browser was **not** performed in this session, because the browser available here could not load the local preview server.

The encoder code checks the output signature before download: TIFF `II*\0`, ICO `00 00 01 00 01`, and canvas formats by MIME type.
