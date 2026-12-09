# Convertios F-11 — Upload memory hardening, implementation and supervised acceptance

Date: 2026-12-09
Branch: `harden/media-upload-memory-20261209`
Baseline: `origin/main` at `28b65983400c6790b0e5f4501d6b7e95ab2307a4` (PR #320 already released)

## What was changed

Only the backend's three media routes were migrated from Multer `memoryStorage` to a disk-backed streaming multipart handler:
- `/convert/video`
- `/convert/video-to-mp3`
- `/convert/audio-formats`

The new `mediaJob` mechanism reserves a slot synchronously **before** reading the multipart body. The slot is shared with the existing `withJob` logic, keeping the configured `MAX_ACTIVE_JOBS` (default 2) and exclusive-job checks. A WeakMap holds per-request job state and a private random temporary directory. Multipart files are streamed to disk with mode 0600, with randomized filenames. Input still must respect the existing 50 MiB cap. Rejecting a third concurrent job returns the existing 503 BUSY before its body is buffered or stored.

On success, the generated file is sent through a read stream with the same Content-Type, Content-Disposition and no-store semantics instead of loading the complete output into Node memory. The job slot and directory remain held until the response closes and all in-flight work is complete. Client cancellation triggers an AbortController that stops the spawned FFmpeg/FFprobe process; cleanup is guarded to occur once. Output is bounded with a configurable `MEDIA_OUTPUT_MAX_BYTES` (default 512 MiB) and a temporary-disk free-space admission check `MEDIA_MIN_FREE_BYTES` (default 256 MiB).

The conversion presets, codecs, input allowlists, output formats, localized frontend scripts, 422 `TRIM_OUT_OF_RANGE`, 422 `EMPTY_OUTPUT`, and local-only FFmpeg protocol policy are preserved. Unrelated server upload routes, SEO pages, translations, and external APIs are unchanged.

## Independently observed evidence

- New `tests/media-upload-hardening.test.js`: **14/14 PASS, 0 skips** in a real local Node/Express/FFmpeg server. Includes a third upload receiving BUSY before the body finishes, two abandoned multipart uploads cleaned, malformed forms, missing file, oversized chunked file -> 413, zero-byte/corrupt media, path traversal in upload filenames, aborting FFmpeg during a 30-second sample, aborting while streaming a large WAV download, 20 sequential conversions with clean temporary directories and activeSlots=0, a 5-request concurrency set with 2 successful and 3 BUSY responses, trimming, bitrate/FFprobe compatibility, output cap and low-free-disk guard.
- Cleanup observations from independent run: aborted upload slots/files cleaned within ~60 ms; interrupted FFmpeg job cleaned in ~65 ms. These are local synthetic test observations, not production guarantees.
- The oversized test observed 50,958,834 bytes temporarily stored (at or under the 50 MiB configured limit).
- Full **`npm test` 77/77 PASS, 0 skips**; the site checker reported **558 pages, 556 indexable URLs and sitemap URLs, zero problems and zero warnings**.
- No existing page content or asset stamp was changed.
- Renderer source risk checked against Render data: production RAM quota is approximately 512 MiB, and observed idle memory usage is far lower. These metrics do not prove the free ephemeral disk capacity or throughput.
- Local Docker binary was unavailable, so the Docker image build and Linux FFmpeg validation must be supplied by the GitHub Actions production-container workflow.
- Production load/stress was intentionally not run.

## Risks and caveats

1. **Storage is ephemeral.** Render's standard service filesystem is not persistent. That is appropriate for temporary media, but the actual available ephemeral disk capacity is not independently established; the startup admission free-space guard declines a request if space is low. Full worst-case simultaneous output can exceed the guard's minimum: do not claim this is a hard disk reservation. Real workloads may return 500 if output fills the filesystem; monitoring remains important.
2. The default 512 MiB output limit is a new compatibility boundary. FFmpeg can produce more bytes than its `-fs` threshold due to muxer buffering; the result is checked after encoding. If exceeded, the server returns 413 `FILE_TOO_LARGE`, not a truncated successful download. The `FILE_TOO_LARGE` UI label is a generic size error; output-specific language can be improved separately if needed.
3. The change to streaming moves memory pressure to disk and can hold a job slot while a client downloads slowly. This is deliberate to protect cleanup and bounded concurrency.
4. Real mobile connections, Render's exact disk size, full CPU/memory load under simultaneous 50 MiB uploads, container runtime FFmpeg, and production download interruptions have not been independently measured. CI Docker/build and a small production smoke test are release gates.
5. `fs.statfs` failures (not expected on supported Linux) leave the space guard without a number; the output cap and concurrency slot still apply. Future hardening may choose fail-closed on statfs errors.
6. No paid storage, persistence, external services or new secrets were added.

## Release gates and rollback

Before merging, require all relevant GitHub Actions checks to pass, including building the actual Docker image. Then confirm the Render auto-deploy commit and state, exercise synthetic valid/invalid real media and a modest upload, and verify active job counts and Render memory metrics. If deployment becomes unhealthy, roll back to verified commit `28b65983400c6790b0e5f4501d6b7e95ab2307a4` by the appropriate non-destructive revert/deploy procedure; do not force push or rewrite history.

This report is based on observed tests; it does not claim unexecuted production stress tests or staging disk measurements.
