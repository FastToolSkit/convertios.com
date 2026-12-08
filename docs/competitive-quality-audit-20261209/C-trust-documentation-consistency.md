# Report C: Trust and documentation consistency (9 Dec 2026)

**Method:**
- Every statement below was checked against the code (`server.js`, `backend/*`, `js/*`) and, where possible, against the production backend (Report B).
- The **live site** (convertios.com) was confirmed to still serve the outdated Security and Image Converter text on 9 Dec, checked with curl.

## A. Operator identity: no change needed

- About (EN/ES/AR/PT-BR) and the article bylines (60 articles per language, 240 in total) name **Mohamed Albadareen, based in Jordan**. The name appears 484 times across the site's pages, including schema markup.
- This was added in PR #312 (merged 29 Nov) at the owner's explicit choice, which is recorded in the project's notes from that day.
- No other identity appears in the repository's public pages.
- **Status:** consistent and owner-approved. Not changed.

## B. Processing, privacy and retention

**How tools actually process files (from code):**

| Method | Tools |
|---|---|
| Browser only (no upload) | Image Converter, Convert to JPEG, PNG/JPG/WEBP converters, compressors, resizers, Social Media Resizer, JPG to PDF, PDF merge/split/rotate, PDF to JPG, **Audio Converter (MP3/WAV)**, MP3 cutter/trim, Speed Changer, **Remove BG** (IMG.LY model downloaded from a CDN; the image stays local), Image Metadata Remover, SVG to PNG, text, JSON, regex, QR, password and unit tools, Bulk File Renamer |
| Convertios server (Render), deleted after the request | PDF to Word, Compress PDF, Searchable PDF (OCR), PDF to Text, Image to Text, HEIC to JPG, HEIC to PDF, AVIF to PNG, GIF Compressor, MP4 to GIF, Video Converter, AVI to MP4, Video Compressor, Video to MP3, **Audio Format Converter**, CSV/XLSX Converter, Invoice Generator (**17 tools**) |
| Third party | AI Image Enhancer: Cloudinary, via the server. Link Shortener: TinyURL, with is.gd as fallback |
| Retention | Each server job runs in its own temp directory, removed in a `finally` block (`withJob`). Smart and artifact tools use the same `withJob`. |
| Limits | 25 MB PDF to Word; 10 MB images; 50 MiB video and audio; 2–15 MiB smart and artifact tools; 8 MB enhancer. Two concurrent jobs. |
| Analytics and ads | Google Analytics (`G-0CH8NE5WDH`) and AdSense Auto ads (`ca-pub-8386549343296072`), disclosed in Privacy §2–4 |

**Confirmed problems and fixes:**

| # | Page(s) | Problem | Fix |
|---|---|---|---|
| C-1 | Security, Privacy, FAQ, Terms in EN, ES, AR and PT-BR (14 files; ES/PT FAQs use generic wording and were already accurate) | Said only **PDF to Word, Video Converter and Video to MP3** use the server, and called them "the few tools". In fact 17 tools upload, including the new Audio Format Converter, AVI to MP4 and all smart and artifact tools. Each of those tool pages already disclosed its own upload correctly, so the site-wide pages contradicted the tool pages. | Listed all 17 in each language. Removed "few", "pocas", "القليلة" and "poucas". Privacy "Last updated" changed to 9 Dec 2026 in all four languages. |
| C-2 | `BACKEND.md` (internal) | Said the backend does not use Cloudinary and listed 3 routes. The code calls Cloudinary and TinyURL/is.gd and serves 10 route groups. | Rewrote the routes section from `server.js`. |
| C-3 | About (EN) | "English, Arabic and Spanish versions"; Brazilian Portuguese has been live since about 20 Nov. | Added Brazilian Portuguese. The ES/AR/PT About pages have no such sentence. |

**Checked and consistent:**
- The tool pages' own Tool Information panels for all 17 server tools, Audio Converter (browser) and Remove BG (browser).
- Security's statement that 2 conversions run at a time (matches `MAX_ACTIVE_JOBS=2`).
- The Cloudinary and TinyURL disclosures in Security and Privacy.

**Not changed, flagged for the owner:**
- **Terms "Last updated: October 12, 2026".** The Terms text gained the longer tool list. The list is factual and the obligations are unchanged, so the date was left alone. Update it if you consider the list part of the terms.
- **Homepage hero badge "⚡ 100% Free · Secure · No Sign-Up".** "Free" and "No Sign-Up" are true. "Secure" is unqualified marketing, while 17 tools upload to a free-tier server. This was flagged on 29 Nov and is not a factual error, so it was left for the owner to decide.
- **FAQ (EN) "completely free with no hidden costs".** True as stated (no paid tier exists), but this is the generic phrasing the November content review removed elsewhere.

## C. Supported formats

| # | Page(s) | Problem | Fix |
|---|---|---|---|
| C-4 | Image Converter in EN/ES/AR/PT-BR | The tool offers 8 outputs (`<option>` list and `js/image-converter.js` encoders). The info panel said "→ JPG, PNG or WEBP" (ES/PT: "JPG, PNG y WebP"), and the intro said "JPG, PNG, WEBP, BMP or GIF". The ES/PT meta, OG and Twitter descriptions also listed 5 formats, and PT said "Mude entre…", implying TIFF/ICO/TGA are accepted inputs, which they are not. | The panel, intro and ES/PT descriptions now list all 8 outputs and say input must be a format the browser can open. The EN/AR meta descriptions do not list formats, so they were not touched. |
| C-5 | Video to MP3 in 4 locales | The script (`video-tools.js` `ALLOWED`) and server accept 19 extensions. The page's `accept=` attribute and its "You can upload…" sentence listed 13, so `.mts`, `.m2ts`, `.vob`, `.asf`, `.3g2` and `.f4v` were hidden in the file picker. | Aligned the `accept` list and the sentence with Video Converter. |
| C-6 | Audio Formats in 4 locales | Listed 9 outputs but not what each one produces. | Added an "Output settings" list taken from `AUDIO_OUTPUTS`: MP3 192 kbps, WAV/AIFF 16-bit PCM, FLAC lossless, OGG Vorbis q5, OPUS 128 kbps, M4A and AAC 192 kbps, WMA v2 192 kbps. |

**Checked and consistent:**
- Video Converter: 13 outputs in the meta, panel and FAQ JSON-LD; 17 extensions plus `video/*` in `accept`.
- AVI to MP4: states H.264/AAC.
- Audio Converter: states browser-only MP3/WAV and links to Audio Formats.
- Audio Formats inputs: 20 listed, matching the server.

## Remaining documentation risks (not fixed)

- **No single source of truth.** Server-tool lists are written by hand into 16 pages. The next server tool will make them stale again. A test that compares the list with `server.js` and `backend/smart-tools.js` would catch this (Report F).
- **Remove BG.** `server.js` still exposes `/remove-background` (rembg), but the public page runs in the browser. This is harmless, but it is an unused upload route.
