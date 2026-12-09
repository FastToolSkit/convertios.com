# Recovery implementation evidence — 9 December 2026

## Preserved baseline

- Isolated branch: `feat/compression-lab-improvements-20261209`; the pre-implementation diff was saved to `scratch/pre-implementation.patch` in the separate testing workspace before editing.
- Existing datasets inspected in the testing workspace: 108 compression outputs, 28 format outputs, 20 PDF-to-Word outputs, and a prior regression log reporting 77 passing tests. These are prior exploratory results, not rerun results.
- Compression pilot: JPG 36/36, WebP 36/36, PNG 28/36 within the selected byte target; original width remained in 24/36, 27/36, and 22/36 respectively. The eight misses were noise PNGs. See [pilot results](pilot-results.json) and [method and limits](README.md).
- Format pilot: 4 synthetic inputs × 7 formats. PNG, BMP, TIFF, and TGA outputs were pixel-identical in this sample; JPEG and WebP were lossy; icon output was not scored with PSNR. PDF pilot: 20 synthetic DOCX files across five layout families, with 192/192 selected text tokens preserved. These figures do not establish real-document layout fidelity.

## Changes and checks

- Restored the broken Spanish, Arabic and Portuguese compression labels and advice. The UI now displays original and output dimensions and byte sizes with readable separators, retains the explicit user choice of output format, and reports pixel area retained. Pixel area is a resolution measure, not perceptual quality.
- Removed the AdSense loader from 32 EN/ES/AR/PT-BR navigation, about, FAQ, contact, privacy, terms and security pages. Tool pages, `ads.txt`, and verification files remain. This follows Google's rule against Google-served ads on low-value and navigation screens; it does not imply that all information pages would independently violate policy. [Google Publisher Policies](https://support.google.com/adsense/answer/10502938?hl=en).
- Corrected all four locales' privacy and security wording to describe both memory-held uploads and per-request temporary files. Removed the claim that HTTPS prevents all unauthorized access or leaks. Server code uses memory upload on PDF-to-Word and disk-backed jobs on media and smart tools; downloaded responses use `Cache-Control: no-store`.
- Added conversion attempt, success and failure events to image compression and video conversion. These events send fixed tool identifiers, page language, and (video failures only) a bounded error code. They do not include filenames, file contents, byte counts, OCR text or target size. Existing smart-tool and download events remain.
- Added a local request-level privacy test: empty and nonempty synthetic uploads to the image-to-text route with an intentionally unavailable processor. Both paths leave no job directory or active slot, and responses/logs do not contain the synthetic filename or payload. This does not cover every converter, successful processing, provider logs, or Cloudinary retention.
- Final `npm.cmd test`: 54 passed, 0 failed, 3 FFmpeg-dependent skips; site audit: 558 pages checked, 0 problems and 0 warnings. The lower count than the prior 77-pass run reflects FFmpeg integration subtests being skipped in this environment. Full output is in `scratch/implementation-regression.log` in the testing workspace. `scripts/stamp-assets.py --check`, JavaScript syntax checks and `git diff --check` also passed.

## Localized research applied

| Locale | Compression advice now shown in the UI | Evidence and caution |
|---|---|---|
| EN | JPG or WebP may work better for a strict byte target; use PNG for lossless encoding. | The local synthetic pilot supports this for the tested inputs. The [MDN image format guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types) explains the format tradeoffs. |
| ES | JPG o WebP para un límite estricto; PNG si se necesita codificación sin pérdida. | Same local pilot; inspect output at full size. |
| AR | JPG أو WebP عند وجود حد صارم؛ PNG للضغط بلا فقد. | Same local pilot; inspect output at full size. |
| PT-BR | JPG ou WebP para um limite rígido; PNG para codificação sem perdas. | Same local pilot; inspect output at full size. |

Tesseract's documented model codes include `eng`, `spa`, `ara`, and `por`, matching the server's language allowlist and Dockerfile packages. That is dependency and configuration evidence, not a successful multilingual OCR run. [Tesseract language data](https://tesseract-ocr.github.io/tessdoc/Data-Files). FFmpeg documents SSIM, PSNR and optional VMAF filters for a future quality study, but no video quality metric was generated here. [FFmpeg filter documentation](https://ffmpeg.org/ffmpeg-filters.html).

## Limits and remaining work

- `ffmpeg`, `ffprobe`, and `tesseract` are absent from both allowed local workspaces, so OCR and video quality runs could not execute. Dockerfile lists FFmpeg and the four Tesseract language packs, but deployment state was not tested.
- The Playwright browser runner could not start because `playwright` is not installed. The available Chrome UI denied automation access. No new browser result is claimed; the earlier compression pilot used a browser in a different environment.
- No competitor file upload or actual output comparison was possible with the available browser access. No competitor result is claimed. A future benchmark should use the same non-sensitive synthetic inputs and compare decoded output, dimensions, bytes, and elapsed time without bypassing CAPTCHA or account limits.
- The current implementation was not deployed, merged, or submitted for AdSense review.
- Commit attempt was blocked by the workspace sandbox: Git could not create `C:/Users/ASUS/convertios.com/.git/worktrees/convertios-compression-lab-improvements/index.lock` because the shared Git metadata is outside the writable roots. Changes remain in this isolated worktree for the independent reviewer; no commit SHA for these edits exists yet.

## Independent review update (same day)

Superseding the FFmpeg, OCR, Playwright and test-count limits above. Details are in [review/REVIEW.md](review/REVIEW.md).

- FFmpeg 9.0 was on the normal PATH. Full `npm test`: 79 tests, 79 passed, 0 failed, 0 skipped; site audit 558 pages, 0 problems.
- A real Tesseract 5.4 run through the server route for `eng`/`spa`/`por`/`ara` gave CER 0–0.011 for the Latin scripts. Arabic varied from 0 to 0.47 by fixture.
- Synthetic video PSNR/SSIM/VMAF was measured for the converter and compressor routes. 44 server requests all left 0 active jobs and 0 job directories.
- Real-Chrome capture of analytics events showed no filename in the payloads.
- One defect was fixed: the video failure-event `error_code` whitelist missed the server's own media error codes.
- Still not done: competitor comparison, a production Docker run, and re-verification of the Google policy page.
