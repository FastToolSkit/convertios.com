"""Browser regression for the 9 Dec 2026 converter audit (F-1 to F-9), EN/ES/AR/PT-BR.

Real Chromium against this checkout and its unchanged local Node/FFmpeg backend; synthetic media only.
Only the Retry check mocks a backend response (503 BUSY). Requires npm ci, Python Playwright + Chromium, FFmpeg/FFprobe.
  python tests/browser/converter-audit-repair.py --evidence-dir DIR
"""
import argparse
import contextlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
API = 'https://convertios-backend-sn5u.onrender.com'
PREFIX = {'en': '', 'es': 'es/', 'ar': 'ar/', 'pt': 'pt-br/'}
GROUP = {'en': 'Video options', 'es': 'Opciones de vídeo', 'ar': 'خيارات الفيديو', 'pt': 'Opções de vídeo'}


def run(args):
    return subprocess.run([str(x) for x in args], capture_output=True, check=True, timeout=60).stdout


def probe(file):
    info = json.loads(run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height,bit_rate:format=duration,bit_rate', '-of', 'json', file]))
    video = next((s for s in info['streams'] if s['codec_type'] == 'video'), None)
    audio = next((s for s in info['streams'] if s['codec_type'] == 'audio'), None)
    return {'duration': float(info['format']['duration']), 'size': [video['width'], video['height']] if video else None,
            'audio': bool(audio), 'bit_rate': int((audio or {}).get('bit_rate') or 0)}


class QuietFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


@contextlib.contextmanager
def backend(origin, log):
    env = {**os.environ, 'EXTRA_ALLOWED_ORIGINS': origin}
    code = "const {app}=require(process.argv[1]);const s=app.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:s.address().port})));"
    with log.open('w', encoding='utf-8') as errors:
        process = subprocess.Popen(['node', '-e', code, str(ROOT / 'server.js')], env=env, stdout=subprocess.PIPE,
                                   stderr=errors, text=True, encoding='utf-8')
        try:
            yield f'http://127.0.0.1:{json.loads(process.stdout.readline())["port"]}'
        finally:
            process.terminate()
            process.wait(timeout=10)


def message(page):
    box = page.locator('#toolMessage')
    box.wait_for(state='visible', timeout=60000)
    return box.locator('span').first.inner_text(), box.locator('.tool-retry-button').count()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--evidence-dir', type=Path, default=ROOT / 'test-results/converter-audit-repair')
    evidence = parser.parse_args().evidence_dir.resolve()
    fixtures = evidence / 'fixtures'
    fixtures.mkdir(parents=True, exist_ok=True)
    ff = ['ffmpeg', '-v', 'error', '-nostdin', '-y']
    src, portrait, tone = fixtures / 'clip.mp4', fixtures / 'portrait.mp4', fixtures / 'tone.wav'
    run(ff + ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=10', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4',
              '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src])
    run(ff + ['-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=10', '-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', portrait])
    run(ff + ['-f', 'lavfi', '-i', 'sine=frequency=700:sample_rate=44100', '-t', '2', '-c:a', 'pcm_s16le', tone])
    corrupt = fixtures / 'corrupt.mp4'
    corrupt.write_bytes(b'\x00\x00\x00\x18ftypmp42invalid')
    big = fixtures / 'big.wav'
    with big.open('wb') as fh:
        fh.truncate(50 * 1024 * 1024 + 1)
    big_video = fixtures / 'big.mp4'
    shutil.copyfile(big, big_video)

    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietFiles, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    local = f'http://127.0.0.1:{server.server_port}'
    english, results = {}, []

    def check(lang, name, ok, detail=''):
        results.append({'lang': lang, 'check': name, 'status': 'PASS' if ok else 'FAIL', 'detail': detail})
        print('PASS' if ok else 'FAIL', lang, name, detail, flush=True)

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            for lang, prefix in PREFIX.items():
                # Fresh backend per language keeps the local 10-per-15-minutes limiter out of the way (6 requests each).
                with backend(local, evidence / f'backend-{lang}.log') as api:
                    context = browser.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900})
                    ui = (ROOT / 'js/tool-ui.js').read_text(encoding='utf-8')
                    assert ui.count(API) == 1
                    configured_ui = ui.replace(API, api)
                    context.route(local + '/js/tool-ui.js*', lambda route:
                                  route.fulfill(status=200, content_type='text/javascript; charset=utf-8', body=configured_ui))
                    context.route(API + '/**', lambda route: route.abort('blockedbyclient'))
                    context.route('**/*google*/**', lambda route: route.abort())
                    errors = []

                    def open_page(slug):
                        page = context.new_page()
                        page.set_default_timeout(30000)
                        page.on('pageerror', lambda error: errors.append(str(error)))
                        assert page.goto(f'{local}/{prefix}{slug}/', wait_until='domcontentloaded').status == 200
                        page.wait_for_function("typeof ConvertiosUI !== 'undefined'")
                        return page

                    def t(page, key):
                        value = page.evaluate(f"ConvertiosUI.t('{key}')")
                        if lang == 'en':
                            english[key] = value
                        return value

                    def localized(page, key, text):
                        expected = t(page, key)
                        return text == expected and (lang == 'en' or text != english.get(key)), text

                    # ---- Video Converter ----
                    page = open_page('video-converter')
                    label = page.locator('label[for=videoFormat]').inner_text()
                    check(lang, 'F-7 format select named by its visible label', page.get_by_role('combobox', name=label, exact=True).count() == 1, label)
                    check(lang, 'F-7 options group has a role and name', page.get_by_role('group', name=GROUP[lang]).count() == 1)
                    page.evaluate("document.getElementById('videoProgress').style.display='block'")
                    check(lang, 'F-7 progress bar has a name', page.get_by_role('progressbar', name=page.locator('#videoProgress').get_attribute('aria-label')).count() == 1)
                    page.evaluate("document.getElementById('videoProgress').style.display='none'")
                    page.locator('#videoFile').set_input_files(str(src))
                    check(lang, 'F-9 selected file note uses MiB', page.locator('#videoFileNote').inner_text().endswith(' MiB'))
                    page.fill('#videoTrimStart', '5')
                    page.fill('#videoTrimEnd', '2')
                    page.click('#videoConvert')
                    text, retry = message(page)
                    ok, detail = localized(page, 'BAD_OPTIONS', text)
                    check(lang, 'F-2 client-side trim error is localized, no Retry', ok and retry == 0, detail)
                    downloads = []
                    page.on('download', lambda d: downloads.append(d))
                    page.fill('#videoTrimStart', '10')
                    page.fill('#videoTrimEnd', '')
                    page.click('#videoConvert')
                    text, retry = message(page)
                    page.wait_for_function("!document.getElementById('videoConvert').disabled")
                    ok, detail = localized(page, 'TRIM_OUT_OF_RANGE', text)
                    check(lang, 'F-1 start past end: real 422, localized, no download, no Retry',
                          ok and retry == 0 and not downloads and page.locator('#videoStatus').inner_text() == '', detail)
                    page.locator('#videoFile').set_input_files(str(portrait))
                    check(lang, 'F-5 new valid file clears the old error', not page.locator('#toolMessage').is_visible())
                    page.fill('#videoTrimStart', '')
                    page.select_option('#videoResolution', '480p')
                    with page.expect_download(timeout=120000) as pending:
                        page.click('#videoConvert')
                    out = evidence / f'{lang}-portrait-480p.mp4'
                    pending.value.save_as(out)
                    info = probe(out)
                    check(lang, 'F-3 portrait 720x1280 at 480p becomes 480x854', info['size'] == [480, 854], str(info['size']))
                    page.route(api + '/convert/video', lambda route: route.fulfill(status=503, content_type='application/json',
                               headers={'Access-Control-Allow-Origin': local}, body='{"error":"busy","code":"BUSY"}'))
                    page.click('#videoConvert')
                    text, retry = message(page)
                    check(lang, 'F-8 BUSY keeps Retry', retry == 1 and text == t(page, 'BUSY'), text)
                    page.close()

                    # ---- AVI to MP4 ----
                    page = open_page('avi-to-mp4')
                    default_note = page.locator('#videoFileNote').inner_text()
                    page.locator('#videoFile').set_input_files(str(src))
                    text, _ = message(page)
                    expected = t(page, 'badTypeFixed').replace('{format}', 'AVI')
                    check(lang, 'F-6 MP4 on AVI page names AVI only', text == expected and 'MP4, MOV' not in text, text)
                    check(lang, 'F-5 rejected file restores the default note', page.locator('#videoFileNote').inner_text() == default_note
                          and page.locator('#videoConvert').is_disabled() and page.locator('#videoFile').input_value() == '')
                    page.close()

                    # ---- Audio Formats ----
                    page = open_page('audio-formats')
                    default_note = page.locator('#audioFormatNote').inner_text()
                    check(lang, 'F-9 default note localized and MiB', ('maximum' not in default_note) == (lang != 'en') and
                          ('MiB' in default_note or 'ميبيبايت' in default_note), default_note)
                    page.locator('#audioFormatFile').set_input_files(str(big))
                    text, _ = message(page)
                    check(lang, 'F-9 oversize audio says 50 MiB', '50 MiB' in text or '50 ميبيبايت' in text, text)
                    check(lang, 'F-5 oversize resets input and note', page.locator('#audioFormatFile').input_value() == ''
                          and page.locator('#audioFormatNote').inner_text() == default_note)
                    page.locator('#audioFormatFile').set_input_files(str(tone))
                    check(lang, 'F-5 valid audio clears the old error', not page.locator('#toolMessage').is_visible())
                    page.select_option('#audioFormatOutput', 'mp3')
                    page.evaluate("document.getElementById('audioBitrate').add(new Option('999','999'))")
                    page.select_option('#audioBitrate', '999')
                    page.click('#audioFormatConvert')
                    text, retry = message(page)
                    ok, detail = localized(page, 'BAD_OPTIONS', text)
                    check(lang, 'F-4 real 400 BAD_OPTIONS describes bitrates', ok and '320' in text and 'MP3' in text, detail)
                    page.select_option('#audioBitrate', '320')
                    with page.expect_download(timeout=120000) as pending:
                        page.click('#audioFormatConvert')
                    out = evidence / f'{lang}-tone-320.mp3'
                    pending.value.save_as(out)
                    info = probe(out)
                    check(lang, 'Audio WAV to MP3 320 still works', info['audio'] and abs(info['bit_rate'] - 320000) < 8000, str(info['bit_rate']))
                    page.close()

                    # ---- Video to MP3 ----
                    page = open_page('video-to-mp3')
                    page.locator('#videoFile').set_input_files(str(big_video))
                    text, _ = message(page)
                    check(lang, 'F-9 oversize video says 50 MiB', '50 MiB' in text or '50 ميبيبايت' in text, text)
                    page.locator('#videoFile').set_input_files(str(corrupt))
                    page.click('#videoConvert')
                    text, retry = message(page)
                    page.wait_for_function("!document.getElementById('videoConvert').disabled")
                    ok, detail = localized(page, 'UNDECODABLE_MEDIA', text)
                    check(lang, 'F-2/F-8 corrupt file: localized 422, no Retry', ok and retry == 0, detail)
                    page.locator('#videoFile').set_input_files(str(src))
                    with page.expect_download(timeout=120000) as pending:
                        page.click('#videoConvert')
                    out = evidence / f'{lang}-clip.mp3'
                    pending.value.save_as(out)
                    info = probe(out)
                    check(lang, 'Video to MP3 still works', info['audio'] and abs(info['duration'] - 4) < 0.3, str(info['duration']))
                    page.close()

                    # ---- Layout at 390 px ----
                    for slug in ['video-converter', 'avi-to-mp4', 'audio-formats', 'video-to-mp3']:
                        page = open_page(slug)
                        page.set_viewport_size({'width': 390, 'height': 844})
                        overflow = page.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
                        direction = page.evaluate('document.documentElement.dir')
                        check(lang, f'390px no overflow, direction ok: {slug}', overflow <= 2 and (direction == 'rtl') == (lang == 'ar'), f'{overflow}px {direction}')
                        page.screenshot(path=str(evidence / f'{lang}-{slug}-390.png'), full_page=False)
                        page.close()
                    check(lang, 'no page script errors', not errors, '; '.join(errors)[:300])
                    context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    (evidence / 'results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
    failures = [r for r in results if r['status'] != 'PASS']
    print(f'{len(results) - len(failures)}/{len(results)} browser checks passed', flush=True)
    return bool(failures)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    raise SystemExit(main())
