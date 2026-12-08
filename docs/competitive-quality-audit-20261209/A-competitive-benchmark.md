# Report A: Competitive benchmark (9 Dec 2026)

## How the evidence was gathered

- **Competitors:** real converter pages were read with a web fetcher: CloudConvert AVI to MP4 and PNG to JPG, Convertio AVI to MP4, FreeConvert AVI to MP4, Online-Convert AVI to MP4 and iLovePDF JPG to PDF.
- **Smallpdf and Adobe:** their own product, help and trust pages were found through web search, because a direct fetch needed an approval that was still pending.
- **Not done:** no files were uploaded to any competitor. Their conversion quality, speed and error handling are **not verified**.
- **Convertios:** read from the repository at `d936a05`, which matches the live backend's `/health` version, and tested in production (Report B).
- **AdSense:** no claim is made about whether any competitor uses AdSense or was approved for it.

## What each competitor shows on a real converter page

| Competitor | Page checked | Conversion controls | Limits stated | Privacy on the page | Identity |
|---|---|---|---|---|---|
| CloudConvert | `/avi-to-mp4`, `/png-to-jpg` | Says you can control resolution, quality and size; no named settings in the page text | None in page text | Only links to Privacy and Security | Lunaweb GmbH, Munich |
| Convertio | `/avi-mp4/` | Codec choice (copy, AV1, H.264, H.265, MPEG-1/2/4, VP9, XviD), H.264 profile and level | 1 GB per file, more with an account | Footer links only | Convertio ltd |
| FreeConvert | `/avi-to-mp4` | Codec auto or copy, resolution or aspect ratio, frame rate, rotate, flip, subtitles, audio codec, volume, fade, remove audio, trim, crop | 1 GB free | 256-bit SSL; deleted after 8 hours | FreeConvert.com |
| Online-Convert | `video.online-convert.com/convert/avi-to-mp4` | Size, bitrate, target file size, frame rate, cut, rotate, mirror, codec, crop, deinterlace, audio channels, bitrate, codec, normalize, sample rate | Not in page text | Footer links only | QaamGo Media GmbH, Radolfzell |
| iLovePDF | `/jpg_to_pdf` | Orientation, page size (fit, A4, Letter), margin, merge into one PDF; Google Drive and Dropbox import | Not in page text | Links to a help page; ISO/IEC 27001 per its security page | iLovePDF |
| Smallpdf | JPG to PDF and Trust Center (search) | Margins, orientation, page size | Not verified | Deleted after one hour; TLS; ISO/IEC 27001; GDPR/CCPA | Smallpdf (Swiss) |
| Adobe Acrobat online | JPG to PDF and HelpX FAQ (search) | Converts JPG, PNG, BMP, GIF, TIFF | 100 MB; one free transaction without sign-in | Deleted unless the user signs in | Adobe |

## Convertios, same dimensions

| Area | Convertios now | Evidence |
|---|---|---|
| Video conversion | 19 input extensions and 13 output formats. **Format choice is the only control.** Fixed settings: H.264 CRF 23 and AAC 128 kbps for MP4 | `server.js`, `video-converter/index.html`; production test B-1 |
| Audio | Browser-only MP3/WAV converter, plus a server converter: 20 inputs, 9 outputs, fixed bitrates | `server.js` `AUDIO_OUTPUTS`; tests B-3 to B-6 |
| Images | 8 outputs encoded in the browser, batch selection, no upload | `js/image-converter.js` |
| JPG to PDF | Browser-only. Page size "same as image" or A4, and include/remove per image. **No orientation, margin or Letter size** | `js/jpg-to-pdf.js` |
| Limits | Stated on each tool: 50 MiB for video and audio, 25 MB for PDF to Word, 10–15 MiB for smart tools | Tool pages; 413 verified in B-17 |
| Privacy on the page | Every tool says whether it uploads, and that files are deleted when the request ends | Tool Information panels |
| Identity | Named operator (Mohamed Albadareen, Jordan) on About and article bylines | `about/index.html`; PR #312 |
| Accounts | None needed | — |

## Differences that matter

**Where competitors are clearly ahead (verified from their pages):**

1. **Video and audio controls.** Convertio, FreeConvert and Online-Convert all expose codec, resolution, trim, rotate and similar settings. Convertios exposes only the output format. This is the largest functional gap.
2. **File-size ceiling.** Convertio and FreeConvert state 1 GB free and Adobe states 100 MB. Convertios is capped at 50 MiB by a free Render instance running 2 jobs at a time. Raising this needs paid infrastructure, which is out of scope.
3. **JPG to PDF layout options.** iLovePDF and Smallpdf offer orientation and margins; Convertios does not. This is cheap to add in the browser.
4. **Trust signals.** Smallpdf and iLovePDF publish ISO/IEC 27001 and a named deletion window, and most competitors are registered companies. Convertios is a one-person project. That cannot be "fixed", only described honestly, which it now is.
5. **Cloud import, batch video and APIs.** These are out of scope for a free static site.

**Where Convertios is genuinely different or better:**

1. **Many tools never upload the file.** These include the image converter, the compressors, JPG to PDF, PDF merge and split, the audio cutter, browser background removal and metadata removal. Competitors upload by default. This is Convertios's clearest, verifiable advantage.
2. **Privacy is stated on each tool page.** The pages checked at CloudConvert, Convertio and Online-Convert only link to a policy; Convertios says on each page whether the file is uploaded and when it is deleted.
3. **No account, quota or queue** for any tool.
4. **Native four-language pages** with RTL Arabic.

## Initial observations from the brief, checked

| Brief's observation | Result |
|---|---|
| CloudConvert pages are concise, with strong functionality and docs | **Partly confirmed.** The pages have short format descriptions and link to API and Status pages. Functionality was not tested hands-on. |
| Convertio has wide format coverage and pair discovery | **Confirmed.** It claims 37 video output formats and lists related conversions. |
| FreeConvert has advanced settings and larger limits | **Confirmed.** It has the most settings of any page checked and states 1 GB. |
| Online-Convert exposes detailed video controls | **Confirmed.** |
| iLovePDF has streamlined task workflows | **Confirmed.** One action per page with few layout options. |
| Smallpdf emphasizes UX, support and trust | **Trust confirmed** (Trust Center, ISO 27001, one-hour deletion). UX was not assessed. |
| Adobe benefits from brand and integrated workflows | **Confirmed.** Sign-in unlocks storage, sharing and 25+ tools. |

## Opportunities in the current architecture

The full ranking is in Report F.

- **Video:** optional resolution presets (keep, 1080p, 720p, 480p) and a trim start/end on Video Converter. Both are FFmpeg arguments with bounded CPU, and they cover the most-requested settings at the competitors checked.
- **JPG to PDF:** orientation, margin and US Letter. These run in the browser and add no server cost.
- **Audio:** an optional bitrate choice for MP3 and M4A.
- **Error messages:** invalid media returns HTTP 500 with the generic `PROCESSING_FAILED` code, not a "file could not be decoded" message (B-8).

## Sources

- https://cloudconvert.com/avi-to-mp4, https://cloudconvert.com/png-to-jpg
- https://convertio.co/avi-mp4/
- https://www.freeconvert.com/avi-to-mp4
- https://video.online-convert.com/convert/avi-to-mp4
- https://www.ilovepdf.com/jpg_to_pdf, https://www.ilovepdf.com/help/security
- https://smallpdf.com/pro/jpg-to-pdf, https://smallpdf.com/trust-center, https://smallpdf.com/blog/is-smallpdf-safe
- https://www.adobe.com/acrobat/online/jpg-to-pdf.html, https://helpx.adobe.com/document-cloud/faq/free-online-pdf.html
