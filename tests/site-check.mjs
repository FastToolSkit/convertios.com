// Static site checks for convertios.com. Run: node tests/site-check.mjs   (also part of `npm test`)
// No dependencies. Exits non-zero when a check fails; prints every problem found.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://convertios.com';
const SKIP = new Set(['node_modules', '.git', 'tests', 'test-results', 'backend', 'docs', 'scripts', 'js', 'tool-template', 'design-preview']);
const problems = [];
const warn = [];
const fail = (cat, page, msg) => problems.push(`[${cat}] ${page}: ${msg}`);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name === 'index.html') out.push(path.relative(ROOT, full).split(path.sep).join('/'));
  }
  return out;
}
const pages = walk(ROOT).sort();
const src = Object.fromEntries(pages.map((p) => [p, fs.readFileSync(path.join(ROOT, p), 'utf8')]));
const langOf = (p) => (p.startsWith('ar/') ? 'ar' : p.startsWith('es/') ? 'es' : p.startsWith('pt-br/') ? 'pt-BR' : 'en');
const prefixOf = (p) => (p.startsWith('ar/') ? 'ar/' : p.startsWith('es/') ? 'es/' : p.startsWith('pt-br/') ? 'pt-br/' : '');
const urlOf = (p) => `${BASE}/${p.slice(0, -'index.html'.length)}`;
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const meta = (s, name, attr = 'name') => { const m = s.match(new RegExp(`<meta\\s+${attr}="${name}"\\s+content="([^"]*)"`)); return m ? decode(m[1]) : null; };
const robots = (s) => (meta(s, 'robots') || 'index, follow').toLowerCase();
const indexable = pages.filter((p) => !robots(src[p]).includes('noindex'));
const exists = (urlPath) => {
  const rel = urlPath.replace(/^\//, '');
  const full = path.join(ROOT, rel);
  return rel === '' || (fs.existsSync(full) && fs.statSync(full).isFile()) || fs.existsSync(path.join(full, 'index.html'));
};

// 1. language + direction
for (const p of pages) {
  const html = src[p].match(/<html([^>]*)>/)?.[1] || '';
  const lang = html.match(/lang="([^"]+)"/)?.[1];
  if (langOf(p) === 'pt-BR' ? lang !== 'pt-BR' : lang?.slice(0, 2) !== langOf(p)) fail('lang', p, `lang=${lang}`);
  const dir = html.match(/dir="([^"]+)"/)?.[1];
  if (langOf(p) === 'ar' && dir !== 'rtl') fail('lang', p, 'Arabic page without dir="rtl"');
}

// 2. canonical, hreflang, metadata, headings
const titles = new Map();
const descs = new Map();
const alternates = {};
for (const p of indexable) {
  const s = src[p];
  const canon = [...s.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
  if (canon.length !== 1 || canon[0] !== urlOf(p)) fail('canonical', p, canon.join(',') || 'missing');
  const alt = Object.fromEntries([...s.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  alternates[p] = alt;
  for (const l of ['en', 'ar', 'es', 'x-default']) if (!alt[l]) fail('hreflang', p, `missing ${l}`);
  // Portuguese (Brazil) alternates are required wherever a /pt-br/ counterpart exists.
  const ptTarget = `pt-br/${p.slice(prefixOf(p).length)}`;
  if (src[ptTarget] && !robots(src[ptTarget]).includes('noindex') && !alt['pt-BR']) fail('hreflang', p, 'missing pt-BR');
  if (alt[langOf(p)] !== urlOf(p)) fail('hreflang', p, `self link ${alt[langOf(p)]}`);
  const title = decode((s.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim();
  if (!title) fail('title', p, 'missing');
  else {
    if (title.length > 65) warn.push(`[title-length] ${p}: ${title.length} chars`);
    titles.set(title, [...(titles.get(title) || []), p]);
  }
  const desc = meta(s, 'description');
  if (!desc) fail('description', p, 'missing');
  else {
    if (desc.length < 50 || desc.length > 170) warn.push(`[description-length] ${p}: ${desc.length} chars`);
    descs.set(desc, [...(descs.get(desc) || []), p]);
  }
  const h1 = (s.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) fail('h1', p, `${h1} h1 elements`);
  if (!/name="viewport"/.test(s)) fail('viewport', p, 'missing');
  if (!meta(s, 'og:title', 'property')) fail('open-graph', p, 'missing og:title');
  const ogUrl = meta(s, 'og:url', 'property');
  if (ogUrl && ogUrl !== urlOf(p)) fail('open-graph', p, `og:url ${ogUrl} differs from canonical ${urlOf(p)}`);
}
for (const [t, ps] of titles) if (ps.length > 1) fail('duplicate-title', ps.join(' + '), t);
for (const [d, ps] of descs) if (ps.length > 1) fail('duplicate-description', ps.join(' + '), d.slice(0, 80));
for (const [p, alt] of Object.entries(alternates)) {
  for (const [l, href] of Object.entries(alt)) {
    if (l === 'x-default') continue;
    const target = href.slice(BASE.length + 1) + 'index.html';
    if (!src[target]) { fail('hreflang', p, `${l} -> missing page ${href}`); continue; }
    if (alternates[target] && alternates[target][langOf(p)] !== urlOf(p)) fail('hreflang', p, `${target} does not link back`);
  }
}

// 3. links and assets
for (const p of pages) {
  const s = src[p];
  for (const [, href] of s.matchAll(/<a\s[^>]*href="([^"#]+)/g)) {
    let u = href.startsWith(BASE) ? href.slice(BASE.length) || '/' : href;
    if (/^[a-z]+:/i.test(u) || u.startsWith('//') || u.includes('${')) {
      if (/^(https?:)?\/\/(localhost|127\.|[^/]*onrender\.com|[^/]*github\.io)/.test(u)) fail('link', p, `internal/staging link ${u}`);
      continue;
    }
    u = u.split('?')[0];
    if (!u.startsWith('/')) u = path.posix.join('/' + path.posix.dirname(p), u);
    if (!exists(u)) fail('link', p, `broken ${href}`);
    else if (u.endsWith('.html') && !u.includes('google')) fail('link', p, `legacy .html link ${href}`);
  }
  for (const [, ref] of s.matchAll(/(?:src|href)="(\/[^"?#]+\.(?:css|js|png|jpg|svg|ico|webp))/g)) if (!exists(ref)) fail('asset', p, `missing ${ref}`);
  // language switcher points at the equivalent page
  const sw = s.match(/<details class="language-selector[\s\S]*?<\/details>/)?.[0];
  if (!sw) fail('language-switcher', p, 'missing');
  else {
    const stem = p.replace(/^(ar|es|pt-br)\//, '').slice(0, -'index.html'.length);
    for (const [l, pre] of [['en', ''], ['ar', 'ar/'], ['es', 'es/'], ['pt-BR', 'pt-br/']]) {
      const want = `${BASE}/${pre}${stem}`;
      const got = sw.match(new RegExp(`<a href="([^"]+)"[^>]*hreflang="${l}"`))?.[1];
      // Portuguese has no news articles: blog posts fall back to the Portuguese guides hub.
      const fallback = l === 'pt-BR' && stem.startsWith('blog/') ? `${BASE}/${pre}blog/` : `${BASE}/${pre}all-tools/`;
      const equivalentExists = Boolean(src[`${pre}${stem}index.html`]);
      if (got !== want && !(!equivalentExists && got === fallback)) fail('language-switcher', p, `${l} -> ${got}`);
    }
  }
  // All published pages must use the complete localized footer, not an abbreviated copyright-only stub.
  const footer = s.match(/<footer class="site-footer(?: [^"]+)?">([\s\S]*?)<\/footer>/)?.[1];
  if (!footer?.includes('class="footer-container"') ||
      !footer.includes('class="footer-brand"') ||
      !footer.includes('class="footer-links"') ||
      !footer.includes('class="footer-bottom"')) {
    fail('footer-design', p, 'missing complete centered site footer');
  }
  // The approved shared header keeps Blog before About and Contact, with one All Tools dropdown.
  const nav = s.match(/<nav class="nav-menu">([\s\S]*?)<\/nav>/)?.[1];
  const localePrefix = prefixOf(p);
  const blogHref = `href="/${localePrefix}blog/"`;
  const aboutHref = `href="/${localePrefix}about/"`;
  const contactHref = `href="/${localePrefix}contact/"`;
  const blogPosition = nav?.indexOf(blogHref) ?? -1;
  const aboutPosition = nav?.indexOf(aboutHref) ?? -1;
  const contactPosition = nav?.indexOf(contactHref) ?? -1;
  const blogCount = (nav?.match(/class="nav-blog-link(?: active)?"/g) || []).length;
  if (blogCount !== 1 || !(blogPosition >= 0 && blogPosition < aboutPosition && aboutPosition < contactPosition)) {
    fail('header-blog', p, 'Blog must appear once before About and Contact');
  }
  if (!nav?.includes(`href="/${localePrefix}all-tools/" class="view-all"`) ||
      nav.includes('class="nav-all-tools"')) {
    fail('header-all-tools', p, 'Expected the shared All Tools dropdown with all-tools destination');
  }
  const usesSharedHeader = /<body[^>]*class="[^"]*(?:neon-site-header|neon-homepage)[^"]*"/.test(s);
  if (!usesSharedHeader || !s.includes('src="/neon-convertios-logo.png"') ||
      !s.includes('href="/neon-home.css?')) {
    fail('header-design', p, 'Shared neon header stylesheet, logo, or page class missing');
  }
  // Homepage dropdowns must have their final geometry before navigation JS runs.
  if (/<body[^>]*class="[^"]*neon-homepage/.test(s) &&
      (s.match(/<span class="dropdown-trigger">/g) || []).length !== 4) {
    fail('homepage-nav-cls', p, 'Expected four dropdown triggers initialized in HTML before first paint');
  }
  // The shared video controller needs these attributes before it registers upload handlers.
  const videoTool = p.match(/(?:^|\/)(video-converter|video-to-mp3)\/index\.html$/)?.[1];
  if (videoTool) {
    const body = s.match(/<body\b[^>]*>/)?.[0] || '';
    const mode = videoTool === 'video-converter' ? 'video' : 'mp3';
    if (!body.includes(`data-video-mode="${mode}"`) || !body.includes(`data-locale="${langOf(p)}"`)) {
      fail('video-initialization', p, `Expected body data-video-mode="${mode}" data-locale="${langOf(p)}"`);
    }
  }
  if (!sw?.includes('class="language-selector__globe"') || !sw?.includes('class="language-selector__label"')) {
    fail('language-selector-ui', p, 'missing shared globe/label markup');
  }
}
for (const prefix of ['', 'es/', 'ar/', 'pt-br/']) {
  const hub = `${prefix}audio-tools/index.html`;
  if (!src[hub]?.includes(`href="/${prefix}trim-audio-online/"`)) {
    fail('navigation', hub, 'missing Trim Audio hub link');
  }
}

// 4. structured data
const schemaTypes = new Map();
for (const p of pages) {
  for (const [, block] of src[p].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(block); } catch (e) { fail('json-ld', p, 'invalid JSON: ' + e.message); continue; }
    const roots = Array.isArray(data) ? data : [data];
    const nodes = roots.flatMap((root) => root['@graph'] || [root]);
    for (const node of nodes) {
      if (!node || typeof node !== 'object' || !node['@type']) { fail('json-ld', p, 'node missing @type'); continue; }
      const type = node['@type'];
      schemaTypes.set(type, (schemaTypes.get(type) || 0) + 1);
      if (!robots(src[p]).includes('noindex') && ['WebPage', 'AboutPage', 'CollectionPage', 'WebApplication'].includes(type) && node.url && node.url !== urlOf(p)) {
        fail('json-ld', p, `${type} URL ${node.url} differs from canonical`);
      }
      if (['NewsArticle', 'BlogPosting'].includes(type) && node.mainEntityOfPage && node.mainEntityOfPage !== urlOf(p)) {
        fail('json-ld', p, `${type} mainEntityOfPage differs from canonical`);
      }
      if (type === 'BreadcrumbList') {
        const items = node.itemListElement;
        if (!Array.isArray(items) || items.length < 2) fail('json-ld', p, 'breadcrumb needs at least two items');
        else items.forEach((item, i) => {
          if (item['@type'] !== 'ListItem' || item.position !== i + 1 || !item.name || (i < items.length - 1 && !item.item)) {
            fail('json-ld', p, `malformed breadcrumb item ${i + 1}`);
          }
        });
      }
      if (type === 'WebApplication' && (!node.name || node.offers?.price === undefined)) {
        fail('json-ld', p, 'WebApplication missing name or offers.price');
      }
    }
    const text = JSON.stringify(data);
    if (/aggregateRating|"review"|ratingValue|reviewCount/i.test(text)) fail('json-ld', p, 'ratings/reviews present');
    if (/fasttools/i.test(text)) fail('json-ld', p, 'old brand name');
    for (const [, u] of text.matchAll(/"(https:\/\/convertios\.com\/[^"?{]*)"/g)) {
      const pathPart = u.slice(BASE.length);
      if (!exists(pathPart) && !/\.(png|ico|svg)$/.test(pathPart)) fail('json-ld', p, `URL not found ${u}`);
      const l = pathPart.startsWith('/ar/') ? 'ar' : pathPart.startsWith('/es/') ? 'es' : pathPart.startsWith('/pt-br/') ? 'pt-BR' : 'en';
      // Shared editorial image assets do not have a page language. Existence is
      // still checked above, including JPEG/WebP cover URLs.
      if (l !== langOf(p) && pathPart !== '/' && !/\.(png|ico|svg|jpe?g|webp)$/i.test(pathPart)) fail('json-ld', p, `links other language ${u}`);
    }
  }
}

// 5. sitemap and robots
const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (new Set(locs).size !== locs.length) fail('sitemap', 'sitemap.xml', 'duplicate URLs');
for (const u of locs) {
  const p = u.slice(BASE.length + 1) + 'index.html';
  if (!src[p]) fail('sitemap', 'sitemap.xml', `no page for ${u}`);
  else if (!indexable.includes(p)) fail('sitemap', 'sitemap.xml', `noindex page listed ${u}`);
}
for (const p of indexable) if (!locs.includes(urlOf(p))) fail('sitemap', 'sitemap.xml', `missing ${urlOf(p)}`);
const robotsTxt = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
if (!robotsTxt.includes(`Sitemap: ${BASE}/sitemap.xml`)) fail('robots', 'robots.txt', 'sitemap line missing');
if (/Disallow:\s*\/(\s|$)/m.test(robotsTxt)) fail('robots', 'robots.txt', 'blocks the whole site');
if (!fs.readFileSync(path.join(ROOT, 'ads.txt'), 'utf8').includes('pub-8386549343296072, DIRECT')) fail('ads.txt', 'ads.txt', 'publisher line missing');
const redirectRules = fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8');
if (!redirectRules.split(/\r?\n/).includes('/*.html /:splat/ 301')) fail('redirect', '_redirects', 'generic legacy .html 301 missing');
for (const oldPath of ['/password-generator.html', '/compress-image-to-100kb.html', '/ar/compress-image-to-50kb.html', '/ar/word-counter.html', '/ar/audio-converter.html', '/ar/other-tools.html', '/ar/terms.html']) {
  const target = oldPath.replace(/\.html$/, '/');
  if (!redirectRules.split(/\r?\n/).includes(`${oldPath} ${target} 301`) || !exists(target)) {
    fail('redirect', '_redirects', `missing 301 or target for ${oldPath}`);
  }
}
for (const oldPath of ['/ar/ai-image-enhancer.html', '/ar/image-converter.html', '/ar/pdf-to-jpg.html', '/ar/split-pdf.html', '/ar/webp-to-png.html', '/text-formatter.html', '/trim-audio-online.html']) {
  if (!exists(oldPath.replace(/\.html$/, '/'))) fail('redirect', '_redirects', `legacy canonical target missing for ${oldPath}`);
}

// 6. content hygiene
for (const p of pages) {
  const s = src[p];
  const footerCount = (s.match(/<footer\b/g) || []).length;
  if (footerCount !== 1) fail('footer', p, `${footerCount} footer elements; expected one`);
  const copyrightCount = (s.match(/©\s*2026\s*Convertios/g) || []).length;
  if (copyrightCount !== 1) fail('footer', p, `${copyrightCount} copyright notices; expected one`);
  if (/^(?:ar\/|es\/|pt-br\/)?index\.html$/.test(p) && /Everything runs instantly in your browser|يعمل كل شيء فورًا في المتصفح|Todo funciona al instante|Tudo funciona na hora/.test(s)) {
    fail('privacy', p, 'homepage implies universal instant/local processing');
  }
  if (/fasttools/i.test(s)) fail('branding', p, 'old FastTools reference');
  if (/temporary-tool-notice|being improved|coming soon|lorem ipsum/i.test(s)) fail('unfinished', p, 'unfinished-looking notice');
  if ((s.match(/adsbygoogle\.js/g) || []).length > 1) fail('adsense', p, 'duplicate AdSense script');
  // Navigation, contact and policy pages do not load advertising. Verification files and ads.txt stay available.
  const isListing = /(^|\/)blog\/(index\.html$|page\/|category\/)/.test(p.replace(/\\/g, '/'));
  const noAds = /^(?:(?:ar|es|pt-br)\/)?(?:all-tools|other-tools|about|faq|contact|privacy|terms|security)\/index\.html$/.test(p);
  if ((isListing || noAds) && /adsbygoogle\.js/.test(s)) fail('adsense', p, 'AdSense script on an information or navigation page');
  if (!isListing && !noAds && !robots(s).includes('noindex') && !/adsbygoogle\.js\?client=ca-pub-8386549343296072/.test(s)) fail('adsense', p, 'AdSense script missing');
  for (const img of s.match(/<img\b[^>]*>/g) || []) if (!/\balt="/.test(img)) fail('a11y', p, `img without alt ${img.slice(0, 60)}`);
  // inline handlers must call functions that exist somewhere on the page or in its scripts
  const scripts = [...s.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
    + [...s.matchAll(/<script[^>]*\bsrc="(\/[^"?]+)/g)].map((m) => (exists(m[1]) ? fs.readFileSync(path.join(ROOT, m[1]), 'utf8') : '')).join('\n');
  for (const [, fn] of s.matchAll(/\bon(?:click|change|input|submit)="\s*(?:return\s+)?([A-Za-z_$][\w$]*)\s*\(/g)) {
    if (!new RegExp(`(function\\s+${fn}\\b|\\b${fn}\\s*=|window\\.${fn}\\s*=)`).test(scripts)) fail('handler', p, `${fn}() is not defined`);
  }
}

// 7. asset version stamps
try {
  execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(ROOT, 'scripts', 'stamp-assets.py'), '--check'], { stdio: 'pipe' });
} catch (e) {
  fail('asset-version', 'scripts/stamp-assets.py', String(e.stdout || e.message).trim().split('\n').slice(-1)[0]);
}

for (const w of warn) console.log('warning ' + w);
for (const p of problems) console.log(p);
console.log(`\n${pages.length} pages (${indexable.length} indexable), ${locs.length} sitemap URLs: ${problems.length} problem(s), ${warn.length} warning(s)`);
console.log('JSON-LD types: ' + [...schemaTypes].sort(([a], [b]) => a.localeCompare(b)).map(([type, count]) => `${type} ${count}`).join(', '));
process.exit(problems.length ? 1 : 0);
