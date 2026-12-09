// Independent review benchmark: drives the real server.js over HTTP with synthetic inputs only.
// Usage: node bench-server.mjs SCRATCH_DIR PYTHON_BIN TESSERACT_DIR RESULTS_JSON
// Measures multilingual OCR accuracy (character error rate), video output size/time/PSNR/SSIM/VMAF,
// and checks after every request that no job slot or temporary job directory remains.
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const [scratch, python, tesseractDir, resultsPath] = process.argv.slice(2);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const work = path.join(scratch, 'bench');
fs.rmSync(work, {recursive: true, force: true});
fs.mkdirSync(work, {recursive: true});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'convertios-review-bench-'));
const pause = ms => new Promise(r => setTimeout(r, ms));

function ff(args) {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], {encoding: 'utf8', maxBuffer: 64 << 20});
  if (run.status !== 0) throw new Error('ffmpeg failed: ' + run.stderr.slice(-800));
  return run.stderr;
}
function probe(file) {
  const run = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height:format=duration', '-of', 'json', file], {encoding: 'utf8'});
  return JSON.parse(run.stdout);
}
// PSNR/SSIM/VMAF of distorted vs reference, scaling the distorted clip back to the reference size if needed.
// Frames are paired by decode index in one shared 1/30 timebase. Pairing by raw timestamps, or setpts=N in each
// input's own timebase (MKV 1/1000 vs MP4 1/15360), misaligns MKV/WebM/AVI frames and reports false ~22 dB PSNR.
function frames(file) {
  const run = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', file], {encoding: 'utf8'});
  return Number(run.stdout.trim());
}
function metrics(distorted, reference) {
  const ref = probe(reference).streams.find(s => s.codec_type === 'video');
  const prep = `[0:v]scale=${ref.width}:${ref.height}:flags=bicubic,format=yuv420p,settb=1/30,setpts=N[d];[1:v]format=yuv420p,settb=1/30,setpts=N[r]`;
  const run = f => ff(['-i', distorted, '-i', reference, '-filter_complex', `${prep};[d][r]${f}`, '-f', 'null', '-']);
  const psnr = Number(/PSNR .*average:([\d.]+|inf)/.exec(run('psnr'))?.[1]);
  const ssim = Number(/SSIM .*All:([\d.]+)/.exec(run('ssim'))?.[1]);
  const vmaf = Number(/VMAF score: ([\d.]+)/.exec(run('libvmaf=n_threads=4'))?.[1]);
  return {frames: frames(distorted), ref_frames: frames(reference), psnr_db: psnr, ssim, vmaf};
}
function levenshtein(a, b) {
  a = [...a]; b = [...b];
  let prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const norm = s => s.normalize('NFC').replace(/\s+/g, ' ').trim();

const port = await new Promise(resolve => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const base = 'http://127.0.0.1:' + port;
const child = spawn(process.execPath, [path.join(root, 'server.js')], {
  cwd: root,
  env: {...process.env, PORT: String(port), TMP: tmp, TEMP: tmp, TMPDIR: tmp, PYTHON_BIN: python,
    PATH: tesseractDir + path.delimiter + process.env.PATH},
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
child.stdout.on('data', c => { serverLog += c; });
child.stderr.on('data', c => { serverLog += c; });
for (let i = 0; i < 200 && !/listening on port/.test(serverLog); i++) await pause(50);

let client = 0;
async function post(route, fields, file, name) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('file', new Blob([fs.readFileSync(file)]), name);
  client++;
  const started = performance.now();
  const res = await fetch(base + route, {method: 'POST', body: form, headers: {'X-Forwarded-For': `10.77.${client >> 8}.${client & 255}`}});
  const bytes = Buffer.from(await res.arrayBuffer());
  const elapsed = (performance.now() - started) / 1000;
  // Cleanup check after the response: no active slot and no convertios- job directory left in TMP.
  let clean = false;
  for (let i = 0; i < 100 && !clean; i++) {
    const health = await (await fetch(base + '/health')).json();
    clean = health.activeJobs === 0 && !fs.readdirSync(tmp).some(n => n.startsWith('convertios-'));
    if (!clean) await pause(50);
  }
  return {status: res.status, bytes, elapsed, clean, cacheControl: res.headers.get('cache-control')};
}

const results = {date: new Date().toISOString(), ffmpeg: ff(['-version']).split('\n')[0], ocr: [], video: [], reference: [], cleanupFailures: 0};

// ---- OCR ----
const fixtures = path.join(scratch, 'ocr-fixtures');
const truth = JSON.parse(fs.readFileSync(path.join(fixtures, 'truth.json'), 'utf8'));
for (const lang of Object.keys(truth.text)) {
  for (const variant of ['clean.png', 'medium.png', 'small.jpg']) {
    const r = await post('/convert/smart/image-to-text', {lang}, path.join(fixtures, `${lang}-${variant}`), `${lang}-${variant}`);
    const expected = norm(truth.text[lang].join(' '));
    const got = r.status === 200 ? norm(r.bytes.toString('utf8')) : '';
    const cer = got ? levenshtein(got, expected) / [...expected].length : null;
    results.ocr.push({lang, variant, status: r.status, cer: cer === null ? null : Number(cer.toFixed(4)), elapsed_s: Number(r.elapsed.toFixed(2)), clean: r.clean, cacheControl: r.cacheControl, text: got || r.bytes.toString('utf8').slice(0, 200)});
    if (!r.clean) results.cleanupFailures++;
  }
}

// ---- Video: synthetic near-lossless sources ----
const sources = {
  'testsrc2-720p': 'testsrc2=size=1280x720:rate=30',
  'mandelbrot-720p': 'mandelbrot=size=1280x720:rate=30',
  // 360p: a lossless 720p temporal-noise clip exceeds the 50 MiB upload limit (the server correctly returns 413).
  'noisy-360p': 'testsrc2=size=640x360:rate=30,noise=alls=18:allf=t+u',
  'portrait-gradient': 'gradients=size=720x1280:rate=30:speed=0.02,drawtext=fontfile=C\\\\:/Windows/Fonts/arial.ttf:text=Convertios:fontsize=64:x=40:y=(h-text_h)/2:fontcolor=white'
};
for (const [name, filter] of Object.entries(sources)) {
  const src = path.join(work, name + '.mp4');
  ff(['-f', 'lavfi', '-i', filter, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '4',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', src]);
  const srcBytes = fs.statSync(src).size;
  const jobs = [
    ['/convert/video', {format: 'mp4'}, 'mp4'], ['/convert/video', {format: 'webm'}, 'webm'],
    ['/convert/video', {format: 'mkv'}, 'mkv'], ['/convert/video', {format: 'avi'}, 'avi'],
    ['/convert/video', {format: 'mp4', resolution: '480p'}, 'mp4'],
    ['/convert/smart/video-compressor', {preset: 'light'}, 'mp4'],
    ['/convert/smart/video-compressor', {preset: 'balanced'}, 'mp4'],
    ['/convert/smart/video-compressor', {preset: 'small'}, 'mp4']
  ];
  for (const [route, fields, ext] of jobs) {
    const r = await post(route, fields, src, name + '.mp4');
    const label = route.split('/').at(-1) + ' ' + JSON.stringify(fields);
    const row = {source: name, source_bytes: srcBytes, job: label, status: r.status, out_bytes: r.bytes.length,
      ratio: Number((r.bytes.length / srcBytes).toFixed(4)), elapsed_s: Number(r.elapsed.toFixed(2)), clean: r.clean, cacheControl: r.cacheControl};
    if (r.status === 200) {
      const out = path.join(work, `${name}--${label.replace(/[^a-z0-9]+/gi, '_')}.${ext}`);
      fs.writeFileSync(out, r.bytes);
      const v = probe(out).streams.find(s => s.codec_type === 'video');
      Object.assign(row, {codec: v.codec_name, width: v.width, height: v.height}, metrics(out, src));
    } else row.error = r.bytes.toString('utf8').slice(0, 200);
    if (!r.clean) results.cleanupFailures++;
    results.video.push(row);
    console.log(JSON.stringify(row));
  }
  // Local reference encoder (not a competitor): stock FFmpeg libx264 defaults (preset medium, CRF 23).
  const ref = path.join(work, name + '--reference-x264-medium-crf23.mp4');
  const t0 = performance.now();
  ff(['-i', src, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', ref]);
  results.reference.push({source: name, job: 'local ffmpeg libx264 preset=medium crf=23', out_bytes: fs.statSync(ref).size,
    ratio: Number((fs.statSync(ref).size / srcBytes).toFixed(4)), elapsed_s: Number(((performance.now() - t0) / 1000).toFixed(2)), ...metrics(ref, src)});
}

child.kill();
await pause(300);
fs.rmSync(tmp, {recursive: true, force: true, maxRetries: 3});
results.serverLogLeaksFixtureText = Object.values(truth.text).flat().some(line => serverLog.includes(line));
fs.writeFileSync(resultsPath, JSON.stringify(results, null, 1));
console.log(JSON.stringify({ocr: results.ocr.map(o => [o.lang, o.variant, o.status, o.cer]), cleanupFailures: results.cleanupFailures, leak: results.serverLogLeaksFixtureText}));
