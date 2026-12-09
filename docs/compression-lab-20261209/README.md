# Compression pilot — 9 December 2026

Baseline: F-11 worktree a256d32a; local Chromium browser, external requests blocked, synthetic PNG inputs (gradient, text, seeded random noise, geometric graphics), widths 320/800/1600, 4:3 aspect ratio. Targets 20/50/100 KiB (1024 bytes per UI KB). 12 images × 3 targets × 3 output formats = 108 downloaded files decoded with Pillow.

| Format | Within target | Original dimensions | Mean elapsed seconds |
|---|---:|---:|---:|
| JPG | 36/36 | 24/36 | 0.398 |
| WebP | 36/36 | 27/36 | 0.515 |
| PNG | 28/36 | 22/36 | 0.339 |

All eight misses were noise PNGs; the UI reported close or missed. Time includes browser interaction and download, not isolated encoder timing. No perceptual quality metric, real-photo corpus, competitor comparison or cross-browser claim. Original dimensions do not prove visual quality. This is a small exploratory pilot, not a representative success rate.

Candidate changes: contextual format advice (never auto-switch output format), pixel-area retention and actual before/after previews, all four locales. No upload or server changes.
