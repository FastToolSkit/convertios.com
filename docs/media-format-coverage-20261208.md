# Convertios — Media Format Coverage Expansion (2026-12-08)

## Scope and guardrails
Add real format choices to the **existing** converters and one advanced audio converter per locale, without generating hundreds of similar SEO pages. No production deployment or merge has been authorized.

## Image — /image-converter/
- Outputs: **JPG/JPEG, PNG, WEBP, BMP, GIF, TIFF, ICO, TGA** (8 formats).
- Existing JPEG/JPG destination and existing specialized HEIC/AVIF/SVG tools are preserved.
- New uncompressed RGB TIFF, 32-bit TGA, and PNG-in-ICO encoders run entirely inside the visitor's browser. ICO output is a 256×256 icon with letterboxing.
- Input must be decoded by the visitor's browser. Browser input support **is not** equivalent to output support. TIFF, TGA, ICO, HEIC and camera RAW are not promised as general browser inputs.
- Existing single-frame limitations for animated input, alpha limitations, and image-memory limitations remain. No uploads for this general image tool.

## Video — /video-converter/
- Existing 13 FFmpeg **output** formats remain: MP4, WEBM, MOV, MKV, AVI, M4V, MPG, MPEG, FLV, WMV, 3GP, OGV and TS.
- Input extension allowlist expanded from 13 to **19**: MP4, MOV, WEBM, MKV, AVI, M4V, MPEG, MPG, 3GP, OGV, FLV, WMV, TS, MTS, M2TS, VOB, ASF, 3G2 and F4V.
- An extension being permitted does not guarantee its codec can be decoded by the deployed FFmpeg build.
- Existing 50 MiB upload and backend rate/concurrency/time limits remain.

## Audio — /audio-formats/
- Four new localized **advanced audio format** pages: EN, ES, AR, PT-BR.
- Inputs allowed (20): MP3, WAV, FLAC, OGG, OGA, OPUS, M4A, AAC, AIFF, AIF, WMA, AMR, AC3, CAF, WEBM, MP4, MKA, APE, WV, MP2.
- Outputs (9): MP3, WAV, FLAC, OGG/Vorbis, OPUS, M4A/AAC, AAC/ADTS, AIFF/PCM, WMA.
- FFmpeg processes an audio stream only using `-map 0:a:0 -vn`, with a strict input extension and output-format allowlist.
- 50 MiB max upload; bounded conversion time, rate limiting, temporary job directory cleanup and generic failure handling reused from existing backend.
- Existing `/audio-converter/` remains **browser-only** for private MP3/WAV conversion. The new advanced audio page clearly says that it uploads temporarily.

## Multilingual discoverability
- All four languages link to advanced audio from Audio Tools, All Tools and the existing browser-only Audio Converter.
- Four URLs added to sitemap with canonical and hreflang. Existing video and image pages have localized information about expanded formats.
- No bulk new combination-specific SEO pages.

## Verification
- `npm test`: full suite and `tests/site-check.mjs` (record results when run).
- `node --test tests/media-coverage.test.js`: 4-locale routes and link checks, server allowlist checks, TIFF/TGA/ICO encoder byte tests; optional FFprobe decodability check.
- Local FFmpeg audio smoke test verified nine output formats by successfully probing an actual audio stream.
- Interactive browser QA and live deployed backend testing are not yet complete.
- Review performance, memory, mobile layout and Render FFmpeg build before merging and deploying.
