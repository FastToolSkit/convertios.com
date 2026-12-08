# Report E: Engineering changes

**Branch:** `audit/competitive-quality-20261209`. It was created in an isolated worktree from `origin/main` at `d936a05`, which is the merge of #316; #315 and #316 were confirmed merged on 8 Dec. No other branch, worktree or local folder was modified. The owner's existing `convertios-*` folders on the Windows machine were left untouched. Tests ran in a new folder, `C:\Users\ASUS\convertios-quality-audit-20261209`, and production test files are in `C:\Users\ASUS\cqa-prod`.

**What changed:** visible copy, the meta descriptions of two pages, and one `accept` attribute. No URLs, canonicals, hreflang, sitemap entries, structured-data types, scripts or styles were changed. The FAQ JSON-LD answer text changed together with its visible twin, so they still match.

## E-1. Server-processing list on trust pages (C-1)

- **Files:** `security`, `privacy` and `terms` index pages in EN, ES, AR and PT-BR, plus `faq/index.html` and `ar/faq/index.html` (14 files).
- **Reason:** they named 3 server tools; 17 upload files (Report C).
- **Change:** the full localized list. Removed "few" and its translations. Privacy "Last updated" set to 9 Dec 2026.
- **Tests:** `npm test` and the site check pass (Report B); a tag-balance parse of the changed files passed; checked at 390 px and 1280 px, including RTL.
- **Regression risk:** low. The text is longer in one paragraph per page. The FAQ JSON-LD still parses: the site check validates JSON-LD, and the text contains no double quotes.
- **Before → after (EN Security):** "The few tools that need server processing (PDF to Word, Video Converter and Video to MP3) keep…" → "Tools that need server processing (PDF to Word, Compress PDF, … Invoice Generator) keep…"

## E-2. About languages (C-3)

- **File:** `about/index.html`. "English, Arabic and Spanish versions of many pages" → "English, Spanish, Arabic and Brazilian Portuguese versions of its pages".
- **Risk:** none.

## E-3. Image Converter format text (C-4)

- **Files:** `image-converter/index.html` in all four locales.
- **Changes:**
  - Info panel "Supported formats" and the intro sentence now list 8 outputs.
  - ES and PT meta, OG and Twitter descriptions: "Cambia JPG, PNG, WEBP, BMP y GIF al instante." → "Pasa a JPG, PNG, WEBP, BMP, GIF, TIFF, ICO o TGA al instante."; "Mude entre JPG, PNG, WEBP, BMP e GIF na hora." → "Gere JPG, PNG, WEBP, BMP, GIF, TIFF, ICO ou TGA na hora."
- **Evidence:** the `<option>` lists in all 4 locales and the encoders in `js/image-converter.js` (`encodeBmp`, `encodeGif`, `encodeTiff`, `encodeTga`, `encodeIco`). Encoder bytes are tested in `media-coverage.test.js`.
- **Risk:** a small SEO change to two meta descriptions, which now describe the tool accurately. Titles and URLs are unchanged.

## E-4. Video to MP3 accepted formats (C-5)

- **Files:** `video-to-mp3/index.html` in all four locales: the `accept` attribute and the "You can upload…" sentence.
- **Evidence:** `video-tools.js` `ALLOWED` and `server.js` `videoInputExtension` both list 19 extensions.
- **Risk:** low. Users can now pick `.mts`, `.m2ts`, `.vob`, `.asf`, `.3g2` and `.f4v`, which the server already accepts. An extension being allowed does not guarantee every codec inside it decodes; the existing 500 fallback message covers that.

## E-5. Audio Formats output settings (C-6)

- **Files:** `audio-formats/index.html` in all four locales. Added an `<h2>`, a list of 9 items and one note.
- **Evidence:** `server.js` `AUDIO_OUTPUTS`; local probes of all 9 outputs; production probes of FLAC, Opus, WMA and M4A.
- **Wording checks:**
  - "about 10 MB per minute in stereo" = 44.1 kHz × 16-bit × 2 ch ≈ 10.6 MB.
  - "Vorbis quality 5, roughly 160 kbps" is the encoder's nominal rate.
  - "FLAC usually about half the size of WAV" is typical for music, not guaranteed.
- **Risk:** the `media-coverage` test asserts the page markers, and it passes. If someone changes a bitrate in `server.js`, this text must change too (see F-11).

## E-6. BACKEND.md (C-2)

Internal documentation only. The routes and outside services are now listed from the code.

## E-7. Reports

This folder (`docs/competitive-quality-audit-20261209/`).

## Remaining issues not addressed in code

See Report F. Main items:
- The thin new pages.
- Fixed video and audio settings.
- The generic 500 on corrupt media.
- The stale `544` count and generator drift in the Python tests.
- The unqualified "Secure" homepage badge.
