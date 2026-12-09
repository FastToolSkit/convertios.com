# Convertios self-hosted backend

The backend performs most conversions with open-source software (FFmpeg,
pdf2docx, rembg and the Python tools in `backend/`) inside its own Docker
container. Two routes call outside services: `/api/enhance-image` uploads the
image to Cloudinary for its AI enhancement effects, and `/api/shorten-url`
passes the address to TinyURL (is.gd as fallback). The public Security and
Privacy pages must name every route below that receives a user file.

## Enabled routes

- `GET /health`: service status, version and engine names.
- `POST /convert/pdf-to-word`: one PDF (`file`, 25 MB), `pdf2docx`.
- `POST /remove-background`: one image (`image_file`, 10 MB), local `rembg`
  `u2netp`. The public Remove BG page currently runs in the browser instead.
- `POST /convert/video`: one video (`file`, 50 MB) to 13 output formats, FFmpeg.
- `POST /convert/video-to-mp3`: one video (`file`, 50 MB) to 192 kbps MP3.
- `POST /convert/audio-formats`: one audio file (`file`, 50 MB) to MP3, WAV,
  FLAC, OGG, OPUS, M4A, AAC, AIFF or WMA.
- `POST /convert/smart/:tool`: HEIC to JPG/PDF, AVIF to PNG, GIF compressor,
  MP4 to GIF, video compressor, image to text and PDF to text.
- `POST /convert/artifact/:tool`: invoice PDF, CSV/XLSX, compress PDF and
  searchable PDF (OCR).
- `POST /api/enhance-image`: Cloudinary AI enhancement (8 MB).
- `POST /api/shorten-url`: TinyURL / is.gd.

Uploaded files use a unique private temporary directory and are deleted after
every request, including failed requests. The service limits upload size,
request rate, processing time, and concurrent jobs (`MAX_ACTIVE_JOBS`, 2).

## Local Docker test

```bash
docker build -t convertios-backend .
docker run --rm -p 3000:3000 convertios-backend
curl http://localhost:3000/health
```

## Render deployment

The included `render.yaml` creates a free Docker web service for initial testing.
The free instance can sleep when inactive and its 512 MB memory limit might be
insufficient for background removal. Upgrade only if real testing shows that it
is necessary.

After deployment, keep the existing Render URL in the pages or attach
`api.convertios.com` to the service. Add preview domains to
`EXTRA_ALLOWED_ORIGINS` as a comma-separated list when needed.

No API keys are required; Cloudinary uses an unsigned upload preset.
