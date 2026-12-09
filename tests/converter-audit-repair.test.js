// Regressions for the 9 Dec 2026 browser audit (F-1 to F-10). Run with: npm test
// The HTTP tests use the real Express app with real FFmpeg/FFprobe and synthetic media; they skip when
// express (npm ci) or FFmpeg/FFprobe are missing. The page-script tests run anywhere.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn, spawnSync } = require('node:child_process');
const { videoOptions } = require('../backend/media-options');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LANGS = { en: '', es: 'es/', ar: 'ar/', pt: 'pt-br/' };

// ---------- Page scripts in a minimal fake DOM ----------

function fakeElement(id, init = {}) {
  return Object.assign({
    id, value: '', textContent: '', disabled: false, hidden: false, style: {}, options: [], files: [],
    listeners: {},
    add(option) { this.options.push(option); },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    fire(type, event) { return (this.listeners[type] || []).map((fn) => fn(event || { preventDefault() {} })); },
    classList: { add() {}, remove() {} }
  }, init);
}

function loadScript(file, { lang, body, elements }) {
  let dict = null;
  let fetchResult = () => Promise.reject(new Error('no fetch configured'));
  const log = [];
  const UI = {
    extend(d) { dict = d; },
    t(key) { return (dict && dict[lang] && dict[lang][key]) || 'tool-ui:' + key; },
    notify(message, options) { log.push({ message, retry: Boolean(options && options.retry) }); },
    clear() { log.push({ clear: true }); },
    busy(_button, run) { return Promise.resolve().then(run); },
    backendFetch() { return fetchResult(); },
    warmUp() {}, download() {}, safeName(name, ext) { return name + ext; }
  };
  const context = {
    window: { ConvertiosUI: UI },
    document: { body: { dataset: body }, documentElement: { lang }, getElementById: (id) => elements[id] || null },
    Option: function Option(text, value) { this.text = text; this.value = value; },
    FormData: class { constructor() { this.entries = []; } append(...args) { this.entries.push(args); } }
  };
  vm.runInNewContext(read(file), context, { filename: file });
  return { get dict() { return dict; }, log, setFetch(fn) { fetchResult = fn; } };
}

function videoPage({ lang = 'en', mode = 'video', source, target } = {}) {
  const elements = {
    videoFile: fakeElement('videoFile'), videoConvert: fakeElement('videoConvert', { disabled: true }),
    videoStatus: fakeElement('videoStatus'), videoFileNote: fakeElement('videoFileNote', { textContent: 'DEFAULT NOTE' }),
    videoDropzone: fakeElement('videoDropzone'), videoProgress: fakeElement('videoProgress')
  };
  if (mode === 'video') {
    elements.videoFormat = fakeElement('videoFormat');
    elements.videoResolution = fakeElement('videoResolution', { value: 'original' });
    elements.videoTrimStart = fakeElement('videoTrimStart');
    elements.videoTrimEnd = fakeElement('videoTrimEnd');
  }
  const page = loadScript('video-tools.js', { lang, elements, body: { videoMode: mode, videoSource: source, videoTarget: target } });
  page.el = elements;
  page.choose = (file) => { elements.videoFile.files = [file]; elements.videoFile.value = 'C:\\fakepath\\' + file.name; elements.videoFile.fire('change'); };
  page.convert = () => elements.videoConvert.fire('click')[0];
  return page;
}

function audioPage({ lang = 'en' } = {}) {
  const elements = {
    audioFormatFile: fakeElement('audioFormatFile'), audioFormatOutput: fakeElement('audioFormatOutput', { value: 'mp3' }),
    audioFormatConvert: fakeElement('audioFormatConvert', { disabled: true }), audioFormatStatus: fakeElement('audioFormatStatus'),
    audioFormatNote: fakeElement('audioFormatNote', { textContent: 'DEFAULT NOTE' }), audioFormatDrop: fakeElement('audioFormatDrop'),
    audioBitrateWrap: fakeElement('audioBitrateWrap'), audioBitrate: fakeElement('audioBitrate', { value: '192' })
  };
  const page = loadScript('js/audio-formats.js', { lang, elements, body: { audioFormats: 'true' } });
  page.el = elements;
  page.choose = (file) => { elements.audioFormatFile.files = [file]; elements.audioFormatFile.value = 'C:\\fakepath\\' + file.name; elements.audioFormatFile.fire('change'); };
  return page;
}

const MiB = 1024 * 1024;
const lastMessage = (page) => page.log.filter((x) => x.message).at(-1);

test('F-2: video-tools.js defines the same non-empty, translated messages in all four languages', () => {
  for (const mode of ['video', 'mp3']) {
    const dict = videoPage({ mode }).dict;
    assert.deepEqual(Object.keys(dict).sort(), ['ar', 'en', 'es', 'pt']);
    const keys = Object.keys(dict.en).sort();
    for (const required of ['UNDECODABLE_MEDIA', 'BAD_OPTIONS', 'TRIM_OUT_OF_RANGE', 'EMPTY_OUTPUT', 'badTypeFixed', 'tooLarge'])
      assert.ok(keys.includes(required), required);
    for (const lang of ['es', 'ar', 'pt']) {
      assert.deepEqual(Object.keys(dict[lang]).sort(), keys, lang + ' has the same keys as en');
      for (const key of keys) {
        assert.equal(typeof dict[lang][key], 'string');
        assert.ok(dict[lang][key].trim(), lang + ':' + key + ' is empty');
        assert.notEqual(dict[lang][key], dict.en[key], lang + ':' + key + ' is still English');
      }
    }
    for (const lang of Object.keys(dict)) {
      assert.equal(dict[lang].EMPTY_OUTPUT, dict[lang][mode === 'mp3' ? 'emptyAudio' : 'emptyVideo']);
      assert.ok(dict[lang].badTypeFixed.includes('{format}'), lang);
    }
  }
  // The strings used to sit inside the fetch options, where nothing ever read them.
  const src = read('video-tools.js');
  assert.match(src, /UI\.backendFetch\(endpoint, \{ method: 'POST', body: data \}, \{/);
});

test('F-4/F-9: audio-formats.js messages are complete, translated and describe bitrates, not video settings', () => {
  const dict = audioPage().dict;
  const src = read('js/audio-formats.js');
  const translations = vm.runInNewContext('(' + src.match(/var translations = (\{[\s\S]*?\n  \});/)[1] + ')');
  for (const table of [dict, translations]) {
    const keys = Object.keys(table.en).sort();
    for (const lang of ['es', 'ar', 'pt']) {
      assert.deepEqual(Object.keys(table[lang]).sort(), keys, lang);
      for (const key of keys) assert.ok(table[lang][key].trim() && table[lang][key] !== table.en[key], lang + ':' + key);
    }
  }
  for (const lang of Object.keys(dict)) {
    assert.match(dict[lang].BAD_OPTIONS, /128.*192.*256.*320/, lang);
    assert.match(dict[lang].BAD_OPTIONS, /MP3.*M4A/, lang);
    assert.doesNotMatch(dict[lang].BAD_OPTIONS, /resolution|resolución|resolução|دقة|trim|recorte|corte|قص/i, lang);
    assert.ok(dict[lang].EMPTY_OUTPUT, lang);
    assert.match(translations[lang].large, /50 (MiB|ميبيبايت)/, lang);
  }
});

test('F-9: limit messages say MiB, never MB', () => {
  for (const mode of ['video', 'mp3']) {
    const dict = videoPage({ mode }).dict;
    for (const lang of Object.keys(dict)) {
      assert.match(dict[lang].tooLarge, /50 (MiB|ميبيبايت)/, lang);
      for (const value of Object.values(dict[lang])) assert.doesNotMatch(value, /\b50 MB\b|ميغابايت|ميجابايت/, lang);
    }
  }
});

test('F-5: video file note and messages reset on every new selection', () => {
  const page = videoPage();
  page.choose({ name: 'clip.mp4', size: 3 * MiB });
  assert.equal(page.el.videoConvert.disabled, false);
  assert.equal(page.el.videoFileNote.textContent, 'clip.mp4 · 3.0 MiB');
  page.choose({ name: 'huge.mp4', size: 50 * MiB + 1 });
  assert.equal(lastMessage(page).message, page.dict.en.tooLarge);
  assert.equal(page.el.videoConvert.disabled, true);
  assert.equal(page.el.videoFile.value, '', 'input is reset');
  assert.equal(page.el.videoFileNote.textContent, 'DEFAULT NOTE', 'old file name is not left behind');
  page.log.length = 0;
  page.choose({ name: 'ok.webm', size: MiB });
  assert.deepEqual(page.log[0], { clear: true }, 'the old error is cleared first');
  assert.equal(page.el.videoConvert.disabled, false);
  page.choose({ name: 'notes.txt', size: 10 });
  assert.equal(lastMessage(page).message, page.dict.en.badType);
  assert.equal(page.el.videoFileNote.textContent, 'DEFAULT NOTE');
  assert.equal(page.el.videoConvert.disabled, true);
});

test('F-5: audio file note and messages reset on every new selection', () => {
  for (const lang of Object.keys(LANGS)) {
    const page = audioPage({ lang });
    page.choose({ name: 'big.wav', size: 50 * MiB + 1 });
    const tooLarge = lastMessage(page).message;
    assert.match(tooLarge, /50 (MiB|ميبيبايت)/);
    assert.equal(page.el.audioFormatFile.value, '');
    assert.equal(page.el.audioFormatNote.textContent, 'DEFAULT NOTE');
    page.log.length = 0;
    page.choose({ name: 'song.wav', size: 2 * MiB });
    assert.deepEqual(page.log[0], { clear: true }, lang + ': old error cleared on a valid file');
    assert.equal(page.el.audioFormatConvert.disabled, false);
    assert.equal(page.el.audioFormatNote.textContent, 'song.wav · 2.0 MiB');
    page.choose({ name: 'song.xyz', size: 10 });
    assert.equal(page.el.audioFormatConvert.disabled, true);
    assert.equal(page.el.audioFormatNote.textContent, 'DEFAULT NOTE');
    assert.equal(page.el.audioFormatFile.value, '');
  }
});

test('F-6: a fixed-source page names the one format it accepts', () => {
  for (const lang of Object.keys(LANGS)) {
    const page = videoPage({ lang, source: 'avi', target: 'mp4' });
    page.choose({ name: 'movie.mp4', size: MiB });
    const message = lastMessage(page).message;
    assert.equal(message, page.dict[lang].badTypeFixed.replace('{format}', 'AVI'));
    assert.ok(message.includes('AVI') && !message.includes('MP4'), message);
    assert.equal(page.el.videoConvert.disabled, true);
    page.choose({ name: 'movie.AVI', size: MiB });
    assert.equal(page.el.videoConvert.disabled, false);
  }
});

test('F-8: Retry is offered only for temporary failures', async () => {
  const cases = { NETWORK: true, TIMEOUT: true, BUSY: true, RATE_LIMITED: true, HTTP_502: true, HTTP_503: true, HTTP_504: true,
    UNDECODABLE_MEDIA: false, BAD_OPTIONS: false, TRIM_OUT_OF_RANGE: false, EMPTY_OUTPUT: false, FILE_TOO_LARGE: false,
    UNSUPPORTED_FORMAT: false, UNSUPPORTED_OUTPUT: false, PROCESSING_TIMEOUT: false, PROCESSING_FAILED: false, HTTP_500: false };
  for (const mode of ['video', 'mp3']) {
    const page = videoPage({ mode, lang: 'pt' });
    page.choose({ name: 'clip.mp4', size: MiB });
    for (const [code, retry] of Object.entries(cases)) {
      page.setFetch(() => Promise.reject(Object.assign(new Error(code), { code, userMessage: 'msg ' + code })));
      await page.convert();
      assert.deepEqual(lastMessage(page), { message: 'msg ' + code, retry }, mode + ' ' + code);
    }
  }
});

test('F-3: resolution presets are an orientation-aware box', () => {
  const opts = videoOptions({ resolution: '1080p' });
  assert.equal(opts.start, 0);
  assert.equal(opts.scale[0], '-vf');
  assert.equal(opts.scale[1], "scale=w='if(gt(ih,iw),min(iw,1080),min(iw,1920))':h='if(gt(ih,iw),min(ih,1920),min(ih,1080))':force_original_aspect_ratio=decrease:force_divisible_by=2");
  assert.equal(videoOptions({ trimStart: '12.5' }).start, 12.5);
  assert.deepEqual(videoOptions({ resolution: 'original' }).scale, []);
});

test('F-7/F-9: media pages have named groups, progress names and MiB wording', () => {
  for (const [lang, prefix] of Object.entries(LANGS)) {
    for (const slug of ['video-converter', 'avi-to-mp4', 'video-to-mp3', 'audio-formats']) {
      const html = read(prefix + slug + '/index.html');
      const where = prefix + slug;
      assert.doesNotMatch(html, /(?<!\d)50 MB\b|50 ميجابايت|50 ميغابايت/, where);
      if (slug !== 'audio-formats') assert.match(html, /<progress class="video-progress" id="videoProgress" aria-label="[^"]+">/, where);
      if (slug === 'video-converter' || slug === 'avi-to-mp4') {
        assert.match(html, /<div class="media-options" role="group" aria-label="[^"]+">/, where);
        assert.ok(html.includes('<select id="videoFormat"></select>'), where + ': visible label names the select');
        assert.ok(html.includes('1080×1920'), where + ': portrait semantics disclosed');
      }
      if (slug === 'audio-formats' && lang !== 'en') assert.doesNotMatch(html, /id="audioFormatNote">50 MiB maximum</, where);
    }
  }
  // Arabic dimensions must not be reordered by the RTL paragraph.
  assert.ok(read('ar/video-converter/index.html').includes('<span dir="ltr">1080×1920</span>'));
});

test('F-10: every FFmpeg input in the media routes is limited to the local file protocol', () => {
  const src = read('server.js');
  const calls = src.match(/runProcess\('ffmpeg', \[[^\]]*?'-i'/g) || [];
  assert.equal(calls.length, 3);
  for (const call of calls) assert.match(call, /\.\.\.MEDIA_INPUT_ARGS, ?'-i'$/);
  assert.match(src, /const MEDIA_INPUT_ARGS = \['-protocol_whitelist', 'file'\];/);
});

// ---------- Real HTTP + FFmpeg ----------

function available() {
  try { require.resolve('express'); } catch { return 'express is not installed (run npm ci)'; }
  for (const bin of ['ffmpeg', 'ffprobe']) if (spawnSync(bin, ['-version']).error) return bin + ' is not installed';
  return null;
}

function ff(...args) {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8', timeout: 60000 });
  assert.equal(run.status, 0, run.stderr);
}

function probe(file) {
  const run = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const info = JSON.parse(run.stdout);
  const video = info.streams.find((s) => s.codec_type === 'video');
  return { duration: Number(info.format.duration), video, audio: info.streams.some((s) => s.codec_type === 'audio') };
}

let client = 0;
async function post(base, route, file, fields = {}) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  // A distinct client address per request keeps the 10-per-15-minutes limiter out of the way.
  client += 1;
  const res = await fetch(base + route, { method: 'POST', body: form, headers: { 'X-Forwarded-For': '10.9.' + (client >> 8) + '.' + (client & 255) } });
  const bytes = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get('content-type'), bytes, json: res.ok ? null : JSON.parse(bytes.toString('utf8')) };
}

test('F-1/F-3/F-10: real conversions are validated by FFprobe (synthetic media)', { skip: available() || false }, async (t) => {
  const { app, runProbe } = require('../server');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'convertios-audit-repair-'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const file = (name) => path.join(dir, name);
  const save = (name, res) => { fs.writeFileSync(file(name), res.bytes); return file(name); };
  try {
    ff('-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=10', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
      '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file('src.mp4'));
    ff('-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=10', '-f', 'lavfi', '-i', 'sine=sample_rate=44100',
      '-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file('short.mp4'));
    ff('-f', 'lavfi', '-i', 'sine=frequency=700:sample_rate=44100', '-t', '1', '-c:a', 'pcm_s16le', file('tone.wav'));
    ff('-f', 'lavfi', '-i', 'sine=sample_rate=44100', '-t', '1', '-c:a', 'aac', '-f', 'mp4', file('audio-only.mp4'));

    await t.test('trim start exactly at the end, past the end and in the last 50 ms is rejected', async () => {
      for (const [format, start] of [['mp4', '4'], ['mp4', '10'], ['mpg', '4'], ['ts', '10'], ['mp4', '3.95'], ['avi', '3.95'], ['wmv', '3.95'], ['webm', '3.95'], ['mkv', '10']]) {
        const res = await post(base, '/convert/video', file('src.mp4'), { format, trimStart: start });
        assert.equal(res.status, 422, format + ' start ' + start);
        assert.deepEqual(res.json, { error: 'The trim start is at or after the end of the video.', code: 'TRIM_OUT_OF_RANGE' });
        assert.doesNotMatch(res.bytes.toString(), /convertios-|[A-Z]:\\|\/tmp\//, 'no server paths');
      }
    });

    await t.test('a valid tiny trim and an end past the clip are accepted', async () => {
      const tiny = await post(base, '/convert/video', file('src.mp4'), { format: 'mp4', trimStart: '1', trimEnd: '1.2' });
      assert.equal(tiny.status, 200);
      const info = probe(save('tiny.mp4', tiny));
      assert.ok(info.video && info.duration > 0.1 && info.duration < 0.5, JSON.stringify(info));
      t.diagnostic('valid 0.2 s trim output is ' + tiny.bytes.length + ' bytes');
      const rest = await post(base, '/convert/video', file('src.mp4'), { format: 'mp4', trimStart: '1', trimEnd: '10' });
      assert.equal(rest.status, 200);
      const restInfo = probe(save('rest.mp4', rest));
      assert.ok(Math.abs(restInfo.duration - 3) < 0.2, String(restInfo.duration));
    });

    await t.test('defaults keep the original size and full length', async () => {
      const res = await post(base, '/convert/video', file('src.mp4'), { format: 'mp4', resolution: 'original' });
      assert.equal(res.status, 200);
      assert.equal(res.type, 'video/mp4');
      const info = probe(save('default.mp4', res));
      assert.deepEqual([info.video.width, info.video.height, info.audio], [320, 240, true]);
      assert.ok(Math.abs(info.duration - 4) < 0.15, String(info.duration));
    });

    await t.test('all 13 output containers pass validation for a valid source', async () => {
      for (const format of ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'mpg', 'mpeg', 'flv', 'wmv', '3gp', 'ogv', 'ts']) {
        const res = await post(base, '/convert/video', file('short.mp4'), { format });
        assert.equal(res.status, 200, format + ' ' + (res.json && res.json.code));
        assert.ok(probe(save('out.' + format, res)).video, format);
      }
    });

    await t.test('audio-only input to the video converter is reported, not downloaded', async () => {
      const res = await post(base, '/convert/video', file('audio-only.mp4'), { format: 'mp4' });
      assert.equal(res.status, 422);
      assert.equal(res.json.code, 'EMPTY_OUTPUT');
    });

    await t.test('resolution presets: landscape, portrait, square, small and rotated', async () => {
      const shapes = [['1280x720', '480p', [854, 480]], ['720x1280', '480p', [480, 854]], ['720x720', '480p', [480, 480]],
        ['1080x1920', '720p', [720, 1280]], ['360x640', '720p', [360, 640]], ['641x361', '480p', [640, 360]], ['1920x480', '480p', [854, 214]]];
      for (const [size, resolution, expected] of shapes) {
        ff('-f', 'lavfi', '-i', 'testsrc2=size=' + size + ':rate=5', '-t', '0.4', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', file('shape.mkv'));
        const res = await post(base, '/convert/video', file('shape.mkv'), { format: 'mp4', resolution });
        assert.equal(res.status, 200, size);
        const { video } = probe(save('shape.mp4', res));
        assert.deepEqual([video.width, video.height], expected, size + ' at ' + resolution);
      }
      // Phone clips are often stored landscape with a 90° display rotation; FFmpeg rotates before scaling.
      const rotated = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-display_rotation', '90', '-i', file('default.mp4'), '-c', 'copy', file('rotated.mp4')]);
      if (rotated.status !== 0) return t.diagnostic('this FFmpeg has no -display_rotation; rotated case not run');
      const res = await post(base, '/convert/video', file('rotated.mp4'), { format: 'mp4', resolution: '480p' });
      assert.equal(res.status, 200);
      const { video } = probe(save('rotated-out.mp4', res));
      assert.deepEqual([video.width, video.height], [240, 320]);
    });

    await t.test('audio routes validate their output and keep working for all formats', async () => {
      for (const format of ['mp3', 'wav', 'flac', 'ogg', 'opus', 'm4a', 'aac', 'aiff', 'wma']) {
        const res = await post(base, '/convert/audio-formats', file('tone.wav'), { format });
        assert.equal(res.status, 200, format + ' ' + (res.json && res.json.code));
        const info = probe(save('tone-out.' + format, res));
        assert.ok(info.audio && Math.abs(info.duration - 1) < 0.2, format + ' ' + info.duration);
      }
      const mp3 = await post(base, '/convert/video-to-mp3', file('src.mp4'));
      assert.equal(mp3.status, 200);
      assert.ok(probe(save('src.mp3', mp3)).audio);
    });

    await t.test('an HLS playlist disguised as .mp4 never reaches the network', async () => {
      const hits = [];
      const trap = http.createServer((req, res) => { hits.push(req.url); res.writeHead(404); res.end(); });
      await new Promise((resolve) => trap.listen(0, '127.0.0.1', resolve));
      try {
        fs.writeFileSync(file('playlist.mp4'), '#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\nhttp://127.0.0.1:' + trap.address().port + '/seg.ts\n#EXT-X-ENDLIST\n');
        for (const route of ['/convert/video', '/convert/video-to-mp3']) {
          const res = await post(base, route, file('playlist.mp4'), { format: 'mp4' });
          assert.equal(res.status, 422, route);
        }
        assert.deepEqual(hits, []);
      } finally { trap.close(); }
    });

    await t.test('FFprobe timeouts and a missing FFprobe fail with stable codes', async () => {
      await assert.rejects(runProbe(['-e', 'setTimeout(()=>{}, 5000)'], 300, process.execPath), { code: 'PROCESSING_TIMEOUT' });
      await assert.rejects(runProbe([], 5000, 'convertios-no-such-ffprobe'), { code: 'FFPROBE_UNAVAILABLE' });
      assert.equal(await runProbe(['-e', 'process.exit(3)'], 5000, process.execPath), null);
    });

    await t.test('without FFprobe the server fails closed instead of sending unvalidated output', async () => {
      const port = await new Promise((resolve) => {
        const probeServer = http.createServer().listen(0, '127.0.0.1', () => { const { port: free } = probeServer.address(); probeServer.close(() => resolve(free)); });
      });
      const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
        env: { ...process.env, PORT: String(port), FFPROBE_BIN: 'convertios-no-such-ffprobe' }, stdio: ['ignore', 'pipe', 'pipe']
      });
      let stderr = '';
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      try {
        await new Promise((resolve, reject) => {
          child.stdout.on('data', (chunk) => { if (/listening on port/.test(String(chunk))) resolve(); });
          child.once('exit', () => reject(new Error('server exited: ' + stderr)));
        });
        const res = await post('http://127.0.0.1:' + port, '/convert/video', file('short.mp4'), { format: 'mp4' });
        assert.equal(res.status, 500);
        assert.equal(res.json.code, 'PROCESSING_FAILED');
        assert.match(stderr, /Request failed: FFPROBE_UNAVAILABLE/);
        assert.doesNotMatch(stderr, /convertios-[A-Za-z0-9]{6}/, 'no temporary paths in logs');
      } finally { child.kill(); }
    });
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
