# Convertios — Media upload memory hardening (F-11)

Date: 2026-12-09
Baseline: `origin/main` at `28b65983400c6790b0e5f4501d6b7e95ab2307a4` (merged PR #320).
Worktree: `C:\Users\ASUS\convertios-upload-hardening-20261209`
Status: **planning only; not implemented, not deployed, and not ready to merge**.

## Confirmed source-level risk

In `server.js`, the three media routes `/convert/video`, `/convert/video-to-mp3`, and `/convert/audio-formats` use `videoUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: MAX_VIDEO_BYTES }})`, where `MAX_VIDEO_BYTES = 50 * 1024 * 1024`. Multer finishes buffering the incoming file **before** route logic calls `withJob()` to check `activeJobs` against `MAX_ACTIVE_JOBS` (default 2). A request rejected as `BUSY` can therefore already have buffered up to 50 MiB. After admission, each route copies that buffer to a temporary disk file, FFmpeg writes its output, and `fs.readFile()` buffers the entire converted result before `res.send()`.

Two processing slots limit concurrent FFmpeg jobs; they do not directly bound the memory occupied by concurrent uploads or downloads. Rate limits and maximum input size reduce exposure but are not admission control.

This is a **risk from code analysis**, not an observed production memory incident. No production stress tests were performed.

## Proposed smallest safe architecture (requires implementation and staging tests)

1. **Atomic admission before reading upload bytes.** Create one shared acquire/release mechanism for media jobs. A successful admission reserves a slot synchronously before calling the multipart parser, and the slot is released *exactly once* on all terminal paths (normal response completion, upload parsing error, client disconnect, FFmpeg/probe error, timeout). Preserve `503 BUSY`, `429 RATE_LIMITED`, and the existing `MAX_ACTIVE_JOBS` policy. Avoid a separate non-atomic 'check, then reserve' gap. Keep unrelated tools' `withJob` semantics intact.
2. **Disk-backed bounded upload.** Store only the three media routes' inputs in private `0700` job directories under `os.tmpdir()`, with randomized filenames, size-limited multipart parsing, and `0600` file permissions. Never derive filesystem paths from the supplied filename. Keep the original name only for the sanitized download filename. Clean all partial upload data after parsing errors, disconnects, request aborts, and malformed requests.
3. **Stream output rather than `fs.readFile`.** Return the converted file as a stream with the existing Content-Type, Content-Disposition, no-store headers and error codes. Hold the job directory until the response completes or closes. Handle stream errors without sending a second response once headers have been sent. Release the slot and remove the job directory even when a slow client disconnects mid-download.
4. **Bound disk use.** Keep the 50 MiB input cap, add a documented maximum expected output footprint and space guard, and test the effect of two simultaneous accepted uploads plus one rejected upload on the chosen Render plan. Disk is ephemeral and may be limited; moving pressure from RAM to disk without measuring available storage is not automatically safer.
5. **Preserve all existing functionality.** Keep FFmpeg/FFprobe protocol restrictions, `TRIM_OUT_OF_RANGE` and `EMPTY_OUTPUT`, file-extension and bitrate allowlists, conversion presets, CORS, all translations and frontend error handling.

## Required acceptance tests (local first, then staging)

- Two accepted uploads and a third rejected with `503 BUSY` **before its file body is stored**, with correct single release and no partial files.
- Malformed multipart, missing file, wrong extension, oversized input (413), absent Content-Length and zero-byte file.
- Abort during multipart upload, conversion, FFprobe validation, and response streaming; no leftover files, no leaked slots, no unhandled promise rejection.
- 20 sequential requests and a small bounded concurrency matrix; temporary-directory count returns to baseline.
- All 13 video output formats, all 9 advanced audio output formats and Video to MP3, including selected bitrate, trimming and portrait resolution.
- FFprobe empty-output detection, missing FFprobe failure, timing limits, and corrupt files remain correct.
- Compare process RSS and peak temporary-disk bytes with the old implementation under the same synthetic workload in an **isolated staging environment**, never on production.
- Retain GitHub Pages/SEO/asset checks and full local test suites. Validate Docker image and FFmpeg/FFprobe compatibility.

## Release decision

**Do not merge or auto-deploy upload architecture changes until these conditions are met**: an implementation passes abort/cleanup/streaming tests, measured staging disk/RAM use fits the available Render resources, and the conversion matrix and error codes are unchanged.

The owner has authorized merges generally, but this is a separate, higher-risk infrastructure change with no completed implementation or staging evidence. PR #320 and its production verification remain unaffected.

## Execution record

- Isolated worktree was created at the current post-merge main.
- Baseline tests were reported by Claude as 63/63 passing.
- Claude started examining Multer's error and abort behavior but did not deliver a finished plan or source modification during this pass; its stalled session was terminated safely.
- No files other than this plan and helper runner/mission logs were changed in this branch.
