const crypto = require('crypto');
const fsSync = require('fs');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { pipeline } = require('stream');
const { pipeline: pipelineAsync } = require('stream/promises');
const { spawn } = require('child_process');
const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const api = require('./backend/api');
const {videoOptions, audioBitrateOptions} = require('./backend/media-options');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const PYTHON_BIN = process.env.PYTHON_BIN || 'python3';
const FFPROBE_BIN = process.env.FFPROBE_BIN || 'ffprobe';
const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const PROCESS_TIMEOUT_MS = 120_000;
const VIDEO_PROCESS_TIMEOUT_MS = 300_000;
// Two probes (input header, first output packet) plus the 300 s FFmpeg cap stay under the pages' 330 s timeout.
const PROBE_TIMEOUT_MS = 10_000;
// Uploaded media may only read the local job file: no network or other protocols from playlists or references.
const MEDIA_INPUT_ARGS = ['-protocol_whitelist', 'file'];
const MAX_ACTIVE_JOBS = Math.max(1, Number(process.env.MAX_ACTIVE_JOBS || 2));
// Media jobs keep their input (≤ 50 MiB) and output on local disk instead of in memory. FFmpeg stops writing at this
// output size, so worst-case temporary disk use is about MAX_ACTIVE_JOBS × (50 MiB + this limit).
const MAX_MEDIA_OUTPUT_BYTES = Math.max(1024, Number(process.env.MEDIA_OUTPUT_MAX_BYTES || 512 * 1024 * 1024));
// A media job is refused as BUSY when the temporary directory has less free space than this (0 disables the check).
const MIN_MEDIA_FREE_BYTES = Math.max(0, Number(process.env.MEDIA_MIN_FREE_BYTES ?? 256 * 1024 * 1024));
// Render sets RENDER_GIT_COMMIT for every deploy; /health exposes it so a deploy can be verified.
const SERVICE_VERSION = (process.env.RENDER_GIT_COMMIT || process.env.SERVICE_VERSION || 'local').slice(0, 12);
const apiConfig = api.loadConfig();
const allowedOrigins = new Set([
  'https://convertios.com',
  'https://www.convertios.com',
  ...(process.env.EXTRA_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean)
]);

let activeJobs = 0;
let exclusiveJob = false;

const documentUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: MAX_DOCUMENT_BYTES } });
const imageUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: MAX_IMAGE_BYTES } });
const mediaJobs = new WeakMap();
// Streams the media upload straight into the request's private job directory under a random name.
const mediaJobStorage = {
  _handleFile(req, file, callback) {
    const job = mediaJobs.get(req);
    const target = path.join(job.dir, `upload-${crypto.randomUUID()}`);
    const done = job.hold();
    const output = fsSync.createWriteStream(target, { flags: 'wx', mode: 0o600 });
    pipeline(file.stream, output, (error) => {
      if (!error) {
        done();
        return callback(null, { path: target, size: output.bytesWritten });
      }
      fs.rm(target, { force: true }).catch(() => {}).finally(() => { done(); callback(error); });
    });
  },
  _removeFile(_req, file, callback) {
    fs.rm(file.path, { force: true }).then(() => callback(null), callback);
  }
};
const videoUpload = multer({ storage: mediaJobStorage, limits: { files: 1, fileSize: MAX_VIDEO_BYTES, fields: 20, fieldSize: 16 * 1024 } });
const enhanceUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: api.LIMITS.enhanceUploadBytes } });

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  exposedHeaders: ['Content-Disposition']
}));

// Every error response carries a stable `code` so the pages can show a translated message.
function fail(res, status, code, message) {
  return res.status(status).json({ error: message, code });
}

function limiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => fail(res, 429, 'RATE_LIMITED', 'Too many requests. Please wait a few minutes and retry.')
  });
}
const conversionRateLimit = limiter(30);
const videoConversionRateLimit = limiter(10);
const shortenRateLimit = limiter(40);

// Kills the child when `signal` aborts (the media client went away). The returned check is true once that happened;
// callers reject only on 'close', so a media job keeps its slot and files until the process has really exited.
function killOnAbort(child, signal) {
  if (!signal) return () => false;
  const onAbort = () => child.kill('SIGKILL');
  signal.addEventListener('abort', onAbort, { once: true });
  child.once('close', () => signal.removeEventListener('abort', onAbort));
  return () => signal.aborted;
}

// `signal` kills the process when the client has gone away (media jobs).
function runProcess(command, args, timeoutMs = PROCESS_TIMEOUT_MS, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(mediaError('CLIENT_CLOSED'));
    const child = spawn(command, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1' }
    });
    const aborted = killOnAbort(child, signal);
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      const timeout = new Error('Processing timed out.');
      timeout.code = 'PROCESSING_TIMEOUT';
      reject(timeout);
    }, timeoutMs);

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 8_000) stderr += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (aborted()) return reject(mediaError('CLIENT_CLOSED'));
      if (code === 0) return resolve();
      const failure = new Error(stderr.trim() || `Processor exited with code ${code}`);
      if (command === 'ffmpeg') failure.code = 'UNDECODABLE_MEDIA';
      return reject(failure);
    });
  });
}

function mediaError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

// Runs ffprobe and resolves with its stdout, or null when it cannot read the file.
// Rejects with PROCESSING_TIMEOUT or FFPROBE_UNAVAILABLE. Only a few KB of stdout are kept; stderr is discarded.
function runProbe(args, timeoutMs = PROBE_TIMEOUT_MS, command = FFPROBE_BIN, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(mediaError('CLIENT_CLOSED'));
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const aborted = killOnAbort(child, signal);
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(mediaError('PROCESSING_TIMEOUT'));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      if (stdout.length < 4_000) stdout += chunk.toString();
    });
    child.on('error', () => {
      clearTimeout(timer);
      reject(mediaError('FFPROBE_UNAVAILABLE'));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (aborted()) return reject(mediaError('CLIENT_CLOSED'));
      return resolve(code === 0 ? stdout : null);
    });
  });
}

// True when the file has at least one packet of the stream type ('v' or 'a').
// Reads only up to that first packet, so a valid output of any size passes quickly.
async function hasPacket(file, streamType, signal) {
  const stdout = await runProbe(['-v', 'error', ...MEDIA_INPUT_ARGS, '-select_streams', `${streamType}:0`,
    '-read_intervals', '%+#1', '-show_entries', 'packet=stream_index', '-of', 'csv=p=0', file], PROBE_TIMEOUT_MS, FFPROBE_BIN, signal);
  return Boolean(stdout && stdout.trim());
}

// Container duration in seconds from the file headers, or null when unknown. Advisory only:
// output validation stays authoritative, so probe failures here are ignored.
async function mediaDuration(file, signal) {
  try {
    const stdout = await runProbe(['-v', 'error', ...MEDIA_INPUT_ARGS, '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], PROBE_TIMEOUT_MS, FFPROBE_BIN, signal);
    const duration = Number(String(stdout || '').trim());
    return Number.isFinite(duration) && duration > 0 ? duration : null;
  } catch {
    return null;
  }
}

function runPython(scriptName, args) {
  return runProcess(PYTHON_BIN, [path.join(__dirname, 'backend', scriptName), ...args]);
}

function videoInputExtension(file) {
  const extension = path.extname(file.originalname || '').toLowerCase();
  const allowed = new Set(['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v', '.mpeg', '.mpg', '.3gp', '.ogv', '.flv', '.wmv', '.ts', '.mts', '.m2ts', '.vob', '.asf', '.3g2', '.f4v']);
  return allowed.has(extension) ? extension : null;
}

const AUDIO_INPUT_EXTENSIONS = new Set([".mp3", ".wav", ".flac", ".ogg", ".oga", ".opus", ".m4a", ".aac", ".aiff", ".aif", ".wma", ".amr", ".ac3", ".caf", ".webm", ".mp4", ".mka", ".ape", ".wv", ".mp2"]);
const AUDIO_OUTPUTS = Object.freeze({
  mp3: { mime: 'audio/mpeg', args: ["-c:a", "libmp3lame", "-b:a", "192k"] },
  wav: { mime: 'audio/wav', args: ["-c:a", "pcm_s16le"] },
  flac: { mime: 'audio/flac', args: ["-c:a", "flac"] },
  ogg: { mime: 'audio/ogg', args: ["-c:a", "libvorbis", "-q:a", "5"] },
  opus: { mime: 'audio/ogg', args: ["-c:a", "libopus", "-b:a", "128k"] },
  m4a: { mime: 'audio/mp4', args: ["-c:a", "aac", "-b:a", "192k"] },
  aac: { mime: 'audio/aac', args: ["-c:a", "aac", "-b:a", "192k", "-f", "adts"] },
  aiff: { mime: 'audio/aiff', args: ["-c:a", "pcm_s16be"] },
  wma: { mime: 'audio/x-ms-wma', args: ["-c:a", "wmav2", "-b:a", "192k"] },
});

function audioInputExtension(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  return AUDIO_INPUT_EXTENSIONS.has(ext) ? ext : null;
}

function videoFormatSettings(format) {
  const settings = {
    mp4: { extension: '.mp4', contentType: 'video/mp4', args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'] },
    webm: { extension: '.webm', contentType: 'video/webm', args: ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-crf', '34', '-b:v', '0', '-c:a', 'libopus', '-b:a', '96k'] },
    mov: { extension: '.mov', contentType: 'video/quicktime', args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'] },
    mkv: { extension: '.mkv', contentType: 'video/x-matroska', args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k'] },
    avi: { extension: '.avi', contentType: 'video/x-msvideo', args: ['-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'libmp3lame', '-b:a', '128k'] },
    m4v: { extension: '.m4v', contentType: 'video/x-m4v', args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'] },
    mpg: { extension: '.mpg', contentType: 'video/mpeg', args: ['-c:v', 'mpeg2video', '-q:v', '5', '-c:a', 'mp2', '-b:a', '192k'] },
    mpeg: { extension: '.mpeg', contentType: 'video/mpeg', args: ['-c:v', 'mpeg2video', '-q:v', '5', '-c:a', 'mp2', '-b:a', '192k'] },
    flv: { extension: '.flv', contentType: 'video/x-flv', args: ['-c:v', 'flv', '-q:v', '5', '-c:a', 'libmp3lame', '-b:a', '128k'] },
    wmv: { extension: '.wmv', contentType: 'video/x-ms-wmv', args: ['-c:v', 'wmv2', '-q:v', '5', '-c:a', 'wmav2', '-b:a', '128k'] },
    '3gp': { extension: '.3gp', contentType: 'video/3gpp', args: ['-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'baseline', '-level', '3.0', '-crf', '25', '-c:a', 'aac', '-b:a', '96k'] },
    ogv: { extension: '.ogv', contentType: 'video/ogg', args: ['-c:v', 'libtheora', '-q:v', '7', '-c:a', 'libvorbis', '-q:a', '4'] },
    ts: { extension: '.ts', contentType: 'video/mp2t', args: ['-c:v', 'mpeg2video', '-q:v', '5', '-c:a', 'mp2', '-b:a', '192k'] }
  };
  return settings[format] || null;
}

// Reserves a processing slot synchronously. Returns a release function that only acts once, or null when busy.
function acquireJob({exclusive = false} = {}) {
  if (exclusiveJob || activeJobs >= MAX_ACTIVE_JOBS || (exclusive && activeJobs > 0)) return null;
  activeJobs += 1;
  if (exclusive) exclusiveJob = true;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeJobs -= 1;
    if (exclusive) exclusiveJob = false;
  };
}

async function withJob(res, handler, {exclusive = false} = {}) {
  const release = acquireJob({exclusive});
  if (!release) return fail(res, 503, 'BUSY', 'The converter is busy. Please retry in a moment.');
  let jobDir;
  try {
    jobDir = await fs.mkdtemp(path.join(os.tmpdir(), 'convertios-'));
    return await handler(jobDir);
  } finally {
    release();
    if (jobDir) await fs.rm(jobDir, { recursive: true, force: true });
  }
}

// Media routes (video, video to MP3, audio formats) reserve their slot before any upload byte is read and keep it
// until the response has closed and no upload write, FFmpeg/FFprobe process or download stream is still running.
// Only then is the private job directory removed and the slot released, exactly once.
function mediaJob(field, handler) {
  return (req, res, next) => {
    if (req.socket.destroyed) return undefined;
    const release = acquireJob();
    if (!release) return fail(res, 503, 'BUSY', 'The converter is busy. Please retry in a moment.');
    const controller = new AbortController();
    let pending = 0;
    let closed = false;
    let finished = false;
    const job = {
      dir: null,
      signal: controller.signal,
      // Keeps the job (slot and directory) alive until the returned function is called.
      hold() {
        pending += 1;
        let done = false;
        return () => {
          if (done) return;
          done = true;
          pending -= 1;
          finish();
        };
      }
    };
    function finish() {
      if (finished || !closed || pending > 0) return;
      finished = true;
      const removal = job.dir ? fs.rm(job.dir, { recursive: true, force: true, maxRetries: 3 }) : Promise.resolve();
      removal.catch(() => console.error('[server] Temporary media cleanup failed')).finally(release);
    }
    res.once('close', () => {
      closed = true;
      // A response that closes before it finished means the client went away: stop any running FFmpeg/FFprobe.
      if (!res.writableFinished) controller.abort();
      finish();
    });
    mediaJobs.set(req, job);

    const done = job.hold();
    (async () => {
      if (MIN_MEDIA_FREE_BYTES > 0 && await freeTempBytes() < MIN_MEDIA_FREE_BYTES) {
        return fail(res, 503, 'BUSY', 'The converter is busy. Please retry in a moment.');
      }
      job.dir = await fs.mkdtemp(path.join(os.tmpdir(), 'convertios-'));
      if (job.signal.aborted || !(await receiveUpload(videoUpload, field, req, res)) || job.signal.aborted) return undefined;
      return await handler(req, res, job);
    })().catch((error) => {
      if (job.signal.aborted) return;
      if (!res.headersSent) return next(error);
      // Headers are out, so the client already has a status; end the broken download.
      console.error('[server] Media response failed:', error.code || String(error.message || '').split('\n')[0].slice(0, 200));
      res.destroy();
    }).finally(done);
  };
}

// Free bytes in the temporary directory, or Infinity when the platform cannot report it.
async function freeTempBytes() {
  try {
    const stats = await fs.statfs(os.tmpdir());
    return stats.bavail * stats.bsize;
  } catch {
    return Infinity;
  }
}

// multer reports non-ASCII file names as latin1; restore the UTF-8 name.
function restoreUtf8Name(file) {
  if (file && file.originalname) {
    const utf8 = Buffer.from(file.originalname, 'latin1').toString('utf8');
    if (!utf8.includes('\uFFFD')) file.originalname = utf8;
  }
}

function uploadFailure(res, error) {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return fail(res, 413, 'FILE_TOO_LARGE', 'Uploaded file is too large.');
  }
  return fail(res, 400, 'INVALID_UPLOAD', 'Invalid upload.');
}

// Resolves true when the request may continue; otherwise the error response has been sent (or the client left).
function receiveUpload(upload, field, req, res) {
  return new Promise((resolve) => upload.single(field)(req, res, (error) => {
    if (!error) {
      restoreUtf8Name(req.file);
      return resolve(true);
    }
    if (!res.headersSent && !res.destroyed) uploadFailure(res, error);
    return resolve(false);
  }));
}

function uploadSingle(upload, field) {
  return (req, res, next) => upload.single(field)(req, res, (error) => {
    if (!error) {
      restoreUtf8Name(req.file);
      return next();
    }
    return uploadFailure(res, error);
  });
}

function sendFile(res, buffer, contentType, filename) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.send(buffer);
}

// Gives the validated upload its allow-listed extension inside the job directory (FFmpeg uses it as a format hint).
async function mediaInput(job, file, extension) {
  const input = path.join(job.dir, `${crypto.randomUUID()}${extension}`);
  await fs.rename(file.path, input);
  return input;
}

// FFmpeg output options that stop writing once the output reaches the size limit.
const MEDIA_OUTPUT_ARGS = ['-fs', String(MAX_MEDIA_OUTPUT_BYTES)];

// Streams a finished media file to the client instead of loading it into memory.
async function streamFile(res, file, contentType, filename) {
  const { size } = await fs.stat(file);
  if (size >= MAX_MEDIA_OUTPUT_BYTES) throw mediaError('OUTPUT_TOO_LARGE');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(size));
  await pipelineAsync(fsSync.createReadStream(file), res);
}

app.get('/', (_req, res) => {
  res.json({ service: 'Convertios conversion backend', status: 'ok' });
});

app.get('/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    status: 'ok',
    version: SERVICE_VERSION,
    activeJobs,
    maxActiveJobs: MAX_ACTIVE_JOBS,
    engines: {
      pdfToWord: 'pdf2docx',
      backgroundRemoval: 'rembg/u2netp',
      videoToMp3: 'ffmpeg',
      videoConverter: 'ffmpeg',
      linkShortener: apiConfig.shortenerProviders.map((provider) => provider.name).join('+'),
      imageEnhancement: 'cloudinary-ai'
    }
  });
});

app.post('/api/shorten-url', shortenRateLimit, express.json({ limit: '4kb' }), async (req, res) => {
  const result = await api.handleShorten(req.body, apiConfig);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.body);
});

app.post('/api/enhance-image', conversionRateLimit, uploadSingle(enhanceUpload, 'image'), async (req, res) => {
  if (!req.file) return fail(res, 400, 'NO_FILE', 'No image uploaded.');
  if (exclusiveJob || activeJobs >= MAX_ACTIVE_JOBS) return fail(res, 503, 'BUSY', 'The server is busy. Please retry in a moment.');
  activeJobs += 1;
  try {
    const result = await api.handleEnhance(req.file, apiConfig);
    if (result.status !== 200) return res.status(result.status).json(result.body);
    return sendFile(res, result.buffer, result.mime, result.filename);
  } finally {
    activeJobs -= 1;
  }
});

app.post('/convert/pdf-to-word', conversionRateLimit, uploadSingle(documentUpload, 'file'), async (req, res) => {
  if (!req.file) return fail(res, 400, 'NO_FILE', 'No PDF uploaded.');
  if (!api.isPdf(req.file.buffer)) return fail(res, 415, 'UNSUPPORTED_FORMAT', 'Uploaded file must be a PDF.');

  return withJob(res, async (jobDir) => {
    const input = path.join(jobDir, `${crypto.randomUUID()}.pdf`);
    const output = path.join(jobDir, `${crypto.randomUUID()}.docx`);
    await fs.writeFile(input, req.file.buffer, { mode: 0o600 });
    await runPython('pdf_to_docx.py', [input, output]);
    const result = await fs.readFile(output);
    return sendFile(res, result, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', api.safeDownloadName(req.file.originalname, '.docx', 'converted'));
  });
});

app.post('/remove-background', conversionRateLimit, uploadSingle(imageUpload, 'image_file'), async (req, res) => {
  if (!req.file) return fail(res, 400, 'NO_FILE', 'No image uploaded.');
  const type = api.detectImageType(req.file.buffer);
  if (!type) return fail(res, 415, 'UNSUPPORTED_FORMAT', 'Upload a JPG, PNG or WEBP image.');

  return withJob(res, async (jobDir) => {
    const input = path.join(jobDir, `${crypto.randomUUID()}${type.ext}`);
    const output = path.join(jobDir, `${crypto.randomUUID()}.png`);
    await fs.writeFile(input, req.file.buffer, { mode: 0o600 });
    await runPython('remove_background.py', [input, output]);
    const result = await fs.readFile(output);
    return sendFile(res, result, 'image/png', api.safeDownloadName(req.file.originalname, '-no-bg.png', 'image'));
  });
});

app.post('/convert/video-to-mp3', videoConversionRateLimit, mediaJob('file', async (req, res, job) => {
  if (!req.file) return fail(res, 400, 'NO_FILE', 'No video uploaded.');
  const extension = videoInputExtension(req.file);
  if (!extension) return fail(res, 415, 'UNSUPPORTED_FORMAT', 'Unsupported video file.');

  const input = await mediaInput(job, req.file, extension);
  const output = path.join(job.dir, `${crypto.randomUUID()}.mp3`);
  await runProcess('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...MEDIA_INPUT_ARGS, '-i', input, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', ...MEDIA_OUTPUT_ARGS, output], VIDEO_PROCESS_TIMEOUT_MS, job.signal);
  if (!(await hasPacket(output, 'a', job.signal))) throw mediaError('EMPTY_OUTPUT');
  return streamFile(res, output, 'audio/mpeg', api.safeDownloadName(req.file.originalname, '.mp3', 'audio'));
}));

app.post('/convert/audio-formats', videoConversionRateLimit, mediaJob('file', async (req, res, job) => {
  if (!req.file) return fail(res, 400, 'NO_FILE', 'No audio uploaded.');
  const extension = audioInputExtension(req.file);
  const format = String(req.body?.format || '').toLowerCase();
  const settings = Object.hasOwn(AUDIO_OUTPUTS, format) ? AUDIO_OUTPUTS[format] : null;
  if (!extension) return fail(res, 415, 'UNSUPPORTED_FORMAT', 'Unsupported input audio format.');
  if (!settings) return fail(res, 400, 'UNSUPPORTED_OUTPUT', 'Unsupported output audio format.');
  const audioOptions=audioBitrateOptions(req.body,format);
  if (!audioOptions) return fail(res, 400, 'BAD_OPTIONS', 'Unsupported bitrate for this output format.');
  const input = await mediaInput(job, req.file, extension);
  const output = path.join(job.dir, crypto.randomUUID() + '.' + format);
  const outputArgs=[...settings.args];
  if (audioOptions.bitrate) {
    const position=outputArgs.indexOf('-b:a');
    if (position >= 0) outputArgs[position+1]=audioOptions.bitrate+'k';
  }
  await runProcess('ffmpeg', ['-hide_banner','-loglevel','error','-nostdin','-y',...MEDIA_INPUT_ARGS,'-i',input,
    '-map','0:a:0','-vn',...outputArgs,...MEDIA_OUTPUT_ARGS,output], VIDEO_PROCESS_TIMEOUT_MS, job.signal);
  if (!(await hasPacket(output, 'a', job.signal))) throw mediaError('EMPTY_OUTPUT');
  return streamFile(res, output, settings.mime, api.safeDownloadName(req.file.originalname, '.' + format, 'converted-audio'));
}));

app.post('/convert/video', videoConversionRateLimit, mediaJob('file', async (req, res, job) => {
  if (!req.file) return fail(res, 400, 'NO_FILE', 'No video uploaded.');
  const extension = videoInputExtension(req.file);
  const format = String(req.body?.format || '').toLowerCase();
  const settings = videoFormatSettings(format);
  if (!extension) return fail(res, 415, 'UNSUPPORTED_FORMAT', 'Unsupported input video file.');
  if (!settings) return fail(res, 400, 'UNSUPPORTED_OUTPUT', 'Unsupported output format.');
  const options=videoOptions(req.body);
  if (!options) return fail(res, 400, 'BAD_OPTIONS', 'Invalid video resolution or trim interval.');

  const input = await mediaInput(job, req.file, extension);
  const output = path.join(job.dir, `${crypto.randomUUID()}${settings.extension}`);
  if (options.start > 0) {
    const duration = await mediaDuration(input, job.signal);
    if (duration !== null && options.start >= duration) throw mediaError('TRIM_OUT_OF_RANGE');
  }
  await runProcess('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...options.before, ...MEDIA_INPUT_ARGS, '-i', input, ...options.after, ...options.scale, ...settings.args, ...MEDIA_OUTPUT_ARGS, output], VIDEO_PROCESS_TIMEOUT_MS, job.signal);
  // FFmpeg exits 0 with a stream-less or packet-less file when the start is past the last video frame.
  if (!(await hasPacket(output, 'v', job.signal))) throw mediaError(options.start > 0 ? 'TRIM_OUT_OF_RANGE' : 'EMPTY_OUTPUT');
  return streamFile(res, output, settings.contentType, api.safeDownloadName(req.file.originalname, settings.extension, 'converted-video'));
}));

require('./backend/smart-tools')(app, {withJob, limiter: limiter(24), python: PYTHON_BIN, fail});

app.use((_req, res) => fail(res, 404, 'NOT_FOUND', 'Not found.'));

app.use((error, _req, res, _next) => {
  if (error.message === 'Origin not allowed by CORS') return fail(res, 403, 'ORIGIN_NOT_ALLOWED', 'Origin not allowed.');
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') return fail(res, 400, 'INVALID_REQUEST', 'Invalid request.');
  // Log only a short reason: processor output can contain temporary file paths.
  console.error('[server] Request failed:', error.code || String(error.message || '').split('\n')[0].slice(0, 200));
  if (error.code === 'PROCESSING_TIMEOUT') return fail(res, 504, 'PROCESSING_TIMEOUT', 'Processing took too long. Try a smaller file.');
  if (error.code === 'UNDECODABLE_MEDIA') return fail(res, 422, 'UNDECODABLE_MEDIA', 'The media file could not be decoded or converted. It may be damaged or use an unsupported codec.');
  if (error.code === 'TRIM_OUT_OF_RANGE') return fail(res, 422, 'TRIM_OUT_OF_RANGE', 'The trim start is at or after the end of the video.');
  if (error.code === 'EMPTY_OUTPUT') return fail(res, 422, 'EMPTY_OUTPUT', 'The conversion produced no playable media. The file may not contain a usable track.');
  if (error.code === 'OUTPUT_TOO_LARGE') return fail(res, 413, 'FILE_TOO_LARGE', 'The converted file would be too large. Try a shorter clip or a compressed format.');
  return fail(res, 500, 'PROCESSING_FAILED', 'Processing failed. Check the file and try again.');
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Convertios backend ${SERVICE_VERSION} listening on port ${PORT}`);
  });
}

module.exports = { app, runProbe };
