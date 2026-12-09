'use strict';
// F-11: media uploads reserve a slot before the body is read, are stored on disk in private job directories,
// are streamed back, and always release the slot and remove their files. Runs a real server child process
// with its own temporary directory, synthetic FFmpeg media and only local requests.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');

const ROOT = path.join(__dirname, '..');
const BOUNDARY = 'convertiosTestBoundary';

test('F-11: media upload code paths no longer buffer whole files in memory (static check)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  for (const route of ['/convert/video-to-mp3', '/convert/audio-formats', '/convert/video']) {
    assert.ok(src.includes(`app.post('${route}', videoConversionRateLimit, mediaJob('file', `), route);
  }
  assert.doesNotMatch(src, /const videoUpload = multer\(\{ storage: multer\.memoryStorage\(\)/);
  assert.equal((src.match(/streamFile\(res, output/g) || []).length, 3);
  assert.equal((src.match(/\.\.\.MEDIA_OUTPUT_ARGS, ?output\]/g) || []).length, 3);
});

function available() {
  try { require.resolve('express'); } catch { return 'express is not installed (run npm ci)'; }
  for (const bin of ['ffmpeg', 'ffprobe']) if (spawnSync(bin, ['-version']).error) return bin + ' is not installed';
  return null;
}

function ff(...args) {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8', timeout: 120000 });
  assert.equal(run.status, 0, run.stderr);
}

function probe(file) {
  const run = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,bit_rate:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const info = JSON.parse(run.stdout);
  return { duration: Number(info.format.duration), streams: info.streams };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, label, timeoutMs = 10000) {
  const started = Date.now();
  for (;;) {
    if (await check()) return Date.now() - started;
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for ' + label);
    await delay(25);
  }
}

async function freePort() {
  return new Promise((resolve) => {
    const probeServer = http.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probeServer.address();
      probeServer.close(() => resolve(port));
    });
  });
}

let client = 0;
// A distinct client address per request keeps the 10-per-15-minutes limiter out of the way.
function clientIp() {
  client += 1;
  return '10.11.' + (client >> 8) + '.' + (client & 255);
}

async function startServer(extraEnv = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'convertios-f11-server-'));
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, PORT: String(port), TMP: tmp, TEMP: tmp, TMPDIR: tmp, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => { if (/listening on port/.test(String(chunk))) resolve(); });
    child.once('exit', () => reject(new Error('server exited: ' + stderr)));
  });
  const server = {
    port,
    tmp,
    base: 'http://127.0.0.1:' + port,
    stderr: () => stderr,
    alive: () => child.exitCode === null && child.signalCode === null,
    jobDirs: () => fs.readdirSync(tmp).filter((name) => name.startsWith('convertios-')),
    storedBytes() {
      let total = 0;
      for (const dir of server.jobDirs()) {
        for (const name of fs.readdirSync(path.join(tmp, dir))) {
          try { total += fs.statSync(path.join(tmp, dir, name)).size; } catch { /* removed meanwhile */ }
        }
      }
      return total;
    },
    async health() {
      const res = await fetch(server.base + '/health');
      return res.json();
    },
    // The slot count and the temporary directory both return to zero.
    async idle(label) {
      return waitFor(async () => (await server.health()).activeJobs === 0 && server.jobDirs().length === 0, label);
    },
    stop() {
      child.kill();
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
    }
  };
  return server;
}

function partHead(fields, filename) {
  let text = '';
  for (const [key, value] of Object.entries(fields)) {
    text += `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`;
  }
  if (filename !== undefined) {
    text += `--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`;
  }
  return Buffer.from(text);
}
const TAIL = Buffer.from(`\r\n--${BOUNDARY}--\r\n`);

function multipart(fields, filename, bytes) {
  return filename === undefined ? Buffer.concat([partHead(fields), Buffer.from(`--${BOUNDARY}--\r\n`)])
    : Buffer.concat([partHead(fields, filename), bytes, TAIL]);
}

// Starts a raw POST; the caller writes the body. Chunked encoding is used, so there is no Content-Length.
function openPost(server, route, contentType = `multipart/form-data; boundary=${BOUNDARY}`) {
  const req = http.request({ host: '127.0.0.1', port: server.port, path: route, method: 'POST',
    headers: { 'Content-Type': contentType, 'X-Forwarded-For': clientIp() } });
  req.on('error', () => {});
  const response = once(req, 'response').then(([res]) => res);
  response.catch(() => {});
  return { req, response };
}

async function readAll(res) {
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function send(server, route, body, contentType) {
  const { req, response } = openPost(server, route, contentType);
  req.end(body);
  const res = await response;
  const bytes = await readAll(res);
  return { status: res.statusCode, headers: res.headers, bytes, json: res.statusCode === 200 ? null : JSON.parse(bytes.toString('utf8')) };
}

function upload(server, route, file, fields = {}, name = path.basename(file)) {
  return send(server, route, multipart(fields, name, fs.readFileSync(file)));
}

test('F-11: bounded media uploads, admission control, streaming and cleanup', { skip: available() || false }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'convertios-f11-media-'));
  const file = (name) => path.join(dir, name);
  const servers = [];
  try {
    ff('-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=10', '-f', 'lavfi', '-i', 'sine=sample_rate=44100',
      '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file('small.mp4'));
    ff('-f', 'lavfi', '-i', 'sine=sample_rate=44100', '-t', '1', '-c:a', 'aac', '-f', 'mp4', file('audio-only.mp4'));
    ff('-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=48000', '-ac', '2', '-t', '120', '-c:a', 'libmp3lame', '-b:a', '32k', file('long.mp3'));
    ff('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25', '-t', '30', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file('slow.mp4'));

    const server = await startServer();
    servers.push(server);

    await t.test('two busy jobs: a third upload is rejected with 503 BUSY before its body is read or stored', async () => {
      const slow = [];
      for (let i = 0; i < 2; i += 1) {
        const post = openPost(server, '/convert/video');
        post.req.write(partHead({ format: 'mp4' }, 'slow-' + i + '.mp4'));
        post.req.write(Buffer.alloc(64 * 1024, 1));
        slow.push(post);
      }
      await waitFor(async () => (await server.health()).activeJobs === 2, 'two admitted uploads');
      await waitFor(() => server.storedBytes() > 0, 'upload bytes streamed to disk');

      const third = openPost(server, '/convert/video');
      third.req.write(partHead({ format: 'mp4' }, 'third.mp4'));
      third.req.write(Buffer.alloc(256 * 1024, 2));
      // The body is never finished: the 503 must arrive while the client is still uploading.
      const res = await third.response;
      assert.equal(res.statusCode, 503);
      assert.deepEqual(JSON.parse((await readAll(res)).toString()), { error: 'The converter is busy. Please retry in a moment.', code: 'BUSY' });
      assert.equal(server.jobDirs().length, 2, 'the rejected upload got no job directory');
      assert.ok(server.storedBytes() <= 2 * 64 * 1024, 'the rejected body was not stored: ' + server.storedBytes());
      assert.equal((await server.health()).activeJobs, 2, 'a rejection does not release someone else\'s slot');
      third.req.destroy();

      // Abort both uploads mid-body: partial files are removed and each slot is released exactly once.
      for (const post of slow) post.req.destroy();
      t.diagnostic('slots and partial uploads cleaned ' + (await server.idle('aborted uploads cleaned')) + ' ms after abort');
      assert.equal((await server.health()).activeJobs, 0);
    });

    await t.test('malformed and malicious multipart requests fail with stable codes and leave nothing behind', async () => {
      const small = fs.readFileSync(file('small.mp4'));
      const cases = [
        ['truncated multipart', multipart({ format: 'mp4' }, 'a.mp4', small).subarray(0, 2000), undefined, 400, 'INVALID_UPLOAD'],
        ['missing boundary', multipart({ format: 'mp4' }, 'a.mp4', small), 'multipart/form-data', 400, 'INVALID_UPLOAD'],
        ['two files', Buffer.concat([partHead({ format: 'mp4' }, 'a.mp4'), small, Buffer.from('\r\n'), partHead({}, 'b.mp4').subarray(0), small, TAIL]), undefined, 400, 'INVALID_UPLOAD'],
        ['too many fields', multipart(Object.fromEntries(Array.from({ length: 25 }, (_, i) => ['f' + i, 'x'])), 'a.mp4', small), undefined, 400, 'INVALID_UPLOAD'],
        ['oversized field', multipart({ format: 'x'.repeat(20 * 1024) }, 'a.mp4', small), undefined, 400, 'INVALID_UPLOAD'],
        ['missing file', multipart({ format: 'mp4' }), undefined, 400, 'NO_FILE'],
        ['not multipart', Buffer.from('{"format":"mp4"}'), 'application/json', 400, 'NO_FILE'],
        ['wrong extension', multipart({ format: 'mp4' }, 'payload.exe', small), undefined, 415, 'UNSUPPORTED_FORMAT'],
        ['bad output', multipart({ format: 'exe' }, 'a.mp4', small), undefined, 400, 'UNSUPPORTED_OUTPUT'],
        ['bad options', multipart({ format: 'mp4', resolution: '8k' }, 'a.mp4', small), undefined, 400, 'BAD_OPTIONS'],
        ['zero-byte file', multipart({ format: 'mp4' }, 'empty.mp4', Buffer.alloc(0)), undefined, 422, 'UNDECODABLE_MEDIA'],
        ['garbage bytes', multipart({ format: 'mp4' }, 'noise.mp4', Buffer.alloc(4096, 7)), undefined, 422, 'UNDECODABLE_MEDIA']
      ];
      for (const [label, body, type, status, code] of cases) {
        const res = await send(server, '/convert/video', body, type);
        assert.equal(res.status, status, label);
        assert.equal(res.json.code, code, label);
        assert.doesNotMatch(res.bytes.toString(), /convertios-|upload-|[A-Z]:\\|\/tmp\//, label + ': no server paths');
      }
      await server.idle('invalid requests cleaned');
    });

    await t.test('a path-traversal filename is only used, sanitized, for the download name', async () => {
      const res = await upload(server, '/convert/video', file('small.mp4'), { format: 'mp4' }, '../../..\\evil name.mp4');
      assert.equal(res.status, 200);
      const disposition = res.headers['content-disposition'];
      assert.match(disposition, /^attachment; filename="[^"/\\]+\.mp4"$/);
      assert.equal(Number(res.headers['content-length']), res.bytes.length);
      await server.idle('traversal request cleaned');
      assert.deepEqual(fs.readdirSync(server.tmp), [], 'nothing written outside the job directory');
    });

    await t.test('an upload over 50 MiB without Content-Length is rejected with 413 and removed', async () => {
      const post = openPost(server, '/convert/audio-formats');
      post.req.write(partHead({ format: 'wav' }, 'huge.wav'));
      const chunk = Buffer.alloc(1024 * 1024, 3);
      let peak = 0;
      for (let i = 0; i < 51; i += 1) {
        if (!post.req.write(chunk)) await once(post.req, 'drain');
        peak = Math.max(peak, server.storedBytes());
      }
      post.req.end(TAIL);
      const res = await post.response;
      assert.equal(res.statusCode, 413);
      assert.equal(JSON.parse((await readAll(res)).toString()).code, 'FILE_TOO_LARGE');
      assert.ok(peak <= 50 * 1024 * 1024 + 1, 'stored bytes stay within the limit: ' + peak);
      t.diagnostic('peak bytes stored for the oversized upload: ' + peak);
      await server.idle('oversized upload cleaned');
    });

    await t.test('cancelling during conversion stops FFmpeg, releases the slot and removes files', async () => {
      const post = openPost(server, '/convert/video');
      post.req.end(multipart({ format: 'webm' }, 'slow.mp4', fs.readFileSync(file('slow.mp4'))));
      await waitFor(() => server.jobDirs().some((d) => fs.readdirSync(path.join(server.tmp, d)).some((n) => n.endsWith('.webm'))), 'FFmpeg output started', 20000);
      post.req.destroy();
      const ms = await server.idle('cancelled conversion cleaned');
      t.diagnostic('slot released ' + ms + ' ms after cancelling a 30 s 720p VP9 conversion');
      assert.ok(ms < 5000, 'FFmpeg was killed instead of finishing: ' + ms);
    });

    await t.test('the download is streamed; the job is held until the response closes, also on cancel', async () => {
      const post = openPost(server, '/convert/audio-formats');
      post.req.end(multipart({ format: 'wav' }, 'long.mp3', fs.readFileSync(file('long.mp3'))));
      const res = await post.response;
      assert.equal(res.statusCode, 200);
      const size = Number(res.headers['content-length']);
      assert.ok(size > 20 * 1024 * 1024, 'large WAV output: ' + size);
      await once(res, 'readable');
      res.pause();
      await delay(300);
      assert.equal((await server.health()).activeJobs, 1, 'slot held while the client downloads');
      assert.equal(server.jobDirs().length, 1, 'output kept until the response closes');
      res.destroy();
      post.req.destroy();
      await server.idle('cancelled download cleaned');

      const full = await upload(server, '/convert/audio-formats', file('long.mp3'), { format: 'wav' });
      assert.equal(full.status, 200);
      assert.equal(full.bytes.length, Number(full.headers['content-length']));
      fs.writeFileSync(file('long.wav'), full.bytes);
      assert.ok(Math.abs(probe(file('long.wav')).duration - 120) < 0.5);
      await server.idle('complete download cleaned');
    });

    await t.test('20 sequential conversions leave no temporary files or slots behind', async () => {
      const routes = [['/convert/video', { format: 'mp4' }, 'small.mp4'], ['/convert/video-to-mp3', {}, 'small.mp4'],
        ['/convert/audio-formats', { format: 'ogg' }, 'audio-only.mp4'], ['/convert/video', { format: 'webm', resolution: '480p' }, 'small.mp4']];
      for (let i = 0; i < 20; i += 1) {
        const [route, fields, name] = routes[i % routes.length];
        const res = await upload(server, route, file(name), fields);
        assert.equal(res.status, 200, route + ' #' + i);
        await server.idle('request ' + i + ' cleaned');
      }
    });

    await t.test('concurrent requests: at most two run, the rest get BUSY, every slot comes back', async () => {
      const results = await Promise.all(Array.from({ length: 5 }, () => upload(server, '/convert/video', file('small.mp4'), { format: 'mp4' })));
      const statuses = results.map((res) => res.status);
      assert.ok(statuses.every((status) => status === 200 || status === 503), statuses.join(','));
      assert.ok(statuses.filter((status) => status === 200).length >= 2, statuses.join(','));
      for (const res of results.filter((r) => r.status === 503)) assert.equal(res.json.code, 'BUSY');
      t.diagnostic('statuses: ' + statuses.join(','));
      await server.idle('concurrent requests cleaned');
    });

    await t.test('formats, trimming, bitrate and FFprobe validation still behave', async () => {
      const trimmed = await upload(server, '/convert/video', file('small.mp4'), { format: 'mkv', trimStart: '0.5', trimEnd: '1.5' });
      assert.equal(trimmed.status, 200);
      assert.equal(trimmed.headers['content-type'], 'video/x-matroska');
      fs.writeFileSync(file('trimmed.mkv'), trimmed.bytes);
      assert.ok(Math.abs(probe(file('trimmed.mkv')).duration - 1) < 0.2);
      const late = await upload(server, '/convert/video', file('small.mp4'), { format: 'mp4', trimStart: '5' });
      assert.deepEqual([late.status, late.json.code], [422, 'TRIM_OUT_OF_RANGE']);
      const noVideo = await upload(server, '/convert/video', file('audio-only.mp4'), { format: 'mp4' });
      assert.deepEqual([noVideo.status, noVideo.json.code], [422, 'EMPTY_OUTPUT']);
      const mp3 = await upload(server, '/convert/audio-formats', file('long.mp3'), { format: 'mp3', bitrate: '128' });
      assert.equal(mp3.status, 200);
      assert.equal(mp3.headers['content-type'], 'audio/mpeg');
      fs.writeFileSync(file('rate.mp3'), mp3.bytes);
      assert.ok(Math.abs(Number(probe(file('rate.mp3')).streams[0].bit_rate) - 128000) < 2000);
      const badRate = await upload(server, '/convert/audio-formats', file('long.mp3'), { format: 'wav', bitrate: '128' });
      assert.deepEqual([badRate.status, badRate.json.code], [400, 'BAD_OPTIONS']);
      await server.idle('format checks cleaned');
    });

    await t.test('an output above the configured maximum is refused as FILE_TOO_LARGE and removed', async () => {
      const capped = await startServer({ MEDIA_OUTPUT_MAX_BYTES: String(1024 * 1024) });
      servers.push(capped);
      const res = await upload(capped, '/convert/audio-formats', file('long.mp3'), { format: 'wav' });
      assert.equal(res.status, 413);
      assert.equal(res.json.code, 'FILE_TOO_LARGE');
      const ok = await upload(capped, '/convert/audio-formats', file('long.mp3'), { format: 'ogg' });
      assert.equal(ok.status, 200);
      await capped.idle('capped output cleaned');
    });

    await t.test('too little free temporary disk space is refused as BUSY before the upload is read', async () => {
      const full = await startServer({ MEDIA_MIN_FREE_BYTES: String(Number.MAX_SAFE_INTEGER) });
      servers.push(full);
      const post = openPost(full, '/convert/video');
      post.req.write(partHead({ format: 'mp4' }, 'a.mp4'));
      const res = await post.response;
      assert.equal(res.statusCode, 503);
      assert.equal(JSON.parse((await readAll(res)).toString()).code, 'BUSY');
      post.req.destroy();
      await full.idle('disk guard cleaned');
    });

    await t.test('no unhandled rejections or crashes in any server', () => {
      for (const s of servers) {
        assert.ok(s.alive(), 'server still running');
        assert.doesNotMatch(s.stderr(), /Unhandled|unhandled|TypeError|ReferenceError|ERR_/, s.stderr());
      }
    });
  } finally {
    for (const s of servers) s.stop();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
