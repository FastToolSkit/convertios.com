// Independent review probe: serves the repository locally, blocks all third-party traffic, mocks the media backend,
// and records the exact analytics events (window.dataLayer) plus the new compression comparison text per locale.
// Usage: NODE_PATH=<playwright node_modules> PW_CHROMIUM=<chrome.exe> node browser-probe.mjs OUT_DIR
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = path.resolve(process.argv[2]);
const FIXTURES = path.join(ROOT, 'tests', 'fixtures', 'files');
const BACKEND = 'https://convertios-backend-sn5u.onrender.com';
const SECRET = 'private-name-secret';
const MIME = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg'};
fs.mkdirSync(OUT, {recursive: true});

const server = await new Promise(resolve => {
  const s = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(ROOT, urlPath);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream'});
    res.end(fs.readFileSync(file));
  }).listen(0, '127.0.0.1', () => resolve(s));
});
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({executablePath: process.env.PW_CHROMIUM || undefined});
const results = {date: new Date().toISOString(), compress: [], video: [], outbound: []};
let videoMode = 'fail';

async function open(url) {
  const context = await browser.newContext();
  await context.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(base)) return route.continue();
    if (u.startsWith(BACKEND + '/convert/video')) {
      results.outbound.push({url: u, bodyHasSecretName: (route.request().postDataBuffer() || Buffer.alloc(0)).includes(SECRET)});
      return videoMode === 'fail'
        ? route.fulfill({status: 415, contentType: 'application/json', body: JSON.stringify({error: 'Unsupported input video file.', code: 'UNSUPPORTED_FORMAT'})})
        : route.fulfill({status: 200, contentType: 'video/mp4', body: fs.readFileSync(path.join(FIXTURES, 'video.mp4'))});
    }
    if (u.startsWith(BACKEND)) return route.fulfill({status: 200, contentType: 'application/json', body: '{"ok":true}'});
    results.outbound.push({blocked: u.split('?')[0]});
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto(base + url, {waitUntil: 'domcontentloaded'});
  return {page, context};
}
const events = page => page.evaluate(() => (window.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === 'event').map(a => ({name: a[1], params: a[2]})));
const leaks = page => page.evaluate(secret => JSON.stringify((window.dataLayer || []).map(a => Array.from(a))).includes(secret), SECRET);

const photo = path.join(OUT, SECRET + '.jpg');
fs.copyFileSync(path.join(FIXTURES, 'large.jpg'), photo);
for (const locale of ['', 'es/', 'ar/', 'pt-br/']) {
  const {page, context} = await open('/' + locale + 'compress-image-to-50kb/');
  await page.setInputFiles('#upload', photo);
  await page.waitForFunction(() => document.querySelector('.compress-info')?.textContent);
  const advice = await page.evaluate(() => document.getElementById('format').nextElementSibling.textContent);
  await page.click('[onclick^="runCompression"]');
  await page.waitForSelector('section[aria-label]:not([hidden])', {timeout: 30000});
  const comparison = await page.evaluate(() => [...document.querySelectorAll('section[aria-label]:not([hidden]) p, section[aria-label]:not([hidden]) figcaption')].map(n => n.textContent));
  await page.locator('section[aria-label]:not([hidden])').screenshot({path: path.join(OUT, `compress-${locale.replace('/', '') || 'en'}.png`)});
  results.compress.push({locale: locale || 'en/', advice, comparison, events: await events(page), secretInDataLayer: await leaks(page)});
  await context.close();
}
fs.rmSync(photo);

const clips = {mp4: path.join(OUT, SECRET + '.mp4'), avi: path.join(OUT, SECRET + '.avi')};
for (const [ext, clip] of Object.entries(clips)) fs.copyFileSync(path.join(FIXTURES, 'video.' + ext), clip);
for (const [url, mode] of [['/video-converter/', 'fail'], ['/video-converter/', 'ok'], ['/ar/video-to-mp3/', 'fail'], ['/pt-br/avi-to-mp4/', 'ok']]) {
  videoMode = mode;
  const {page, context} = await open(url);
  await page.setInputFiles('#videoFile', url.includes('avi-') ? clips.avi : clips.mp4);
  await page.click('#videoConvert');
  await page.waitForFunction(() => (window.dataLayer || []).some(a => /^tool_conversion_(success|failure)$/.test(a[1])), null, {timeout: 30000});
  results.video.push({url, mode, events: await events(page), secretInDataLayer: await leaks(page)});
  await context.close();
}
Object.values(clips).forEach(clip => fs.rmSync(clip));
await browser.close();
server.close();
results.outbound = [...new Map(results.outbound.map(o => [JSON.stringify(o), o])).values()];
fs.writeFileSync(path.join(OUT, 'browser-probe.json'), JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
