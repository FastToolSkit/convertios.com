'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
test('published processing claims track every public server converter route',()=>{
  const server=read('server.js'),smart=read('backend/smart-tools.js');
  const contract=[
   ["'/convert/pdf-to-word'",'PDF to Word','server'],
   ["'/convert/video-to-mp3'",'Video to MP3','server'],
   ["'/convert/video'",'Video Converter','server'],
   ["'/convert/audio-formats'",'Audio Format Converter','server'],
   ["'heic-to-jpg'",'HEIC to JPG','smart'],
   ["'heic-to-pdf'",'HEIC to PDF','smart'],
   ["'avif-to-png'",'AVIF to PNG','smart'],
   ["'gif-compressor'",'GIF Compressor','smart'],
   ["'mp4-to-gif'",'MP4 to GIF','smart'],
   ["'video-compressor'",'Video Compressor','smart'],
   ["'image-to-text'",'Image to Text','smart'],
   ["'pdf-to-text'",'PDF to Text','smart'],
   ["'compress-pdf'",'Compress PDF','smart'],
   ["'searchable-pdf-ocr'",'Searchable PDF (OCR)','smart'],
   ["'invoice-generator'",'Invoice Generator','smart'],
   ["'csv-xlsx-converter'",'CSV/XLSX Converter','smart']
  ];
  const trust=['security/index.html','privacy/index.html'].map(read);
  for(const [route,name,source] of contract){
    assert.ok((source==='server'?server:smart).includes(route),'implemented route: '+route);
    for(const page of trust)assert.ok(page.includes(name),'missing processing disclosure: '+name);
  }
  assert.ok(read('security/index.html').includes('AVI to MP4'), 'dedicated route alias');
  assert.ok(server.includes("app.post('/convert/audio-formats'"));
});
test('audio guide default rates still agree with backend settings',()=>{
 const server=read('server.js');
 const guide=read('audio-formats/index.html');
 assert.match(server,/mp3: \{ mime: 'audio\/mpeg', args: \["-c:a", "libmp3lame", "-b:a", "192k"\]/);
 assert.match(server,/m4a: \{ mime: 'audio\/mp4', args: \["-c:a", "aac", "-b:a", "192k"\]/);
 assert.match(guide,/MP3: 192 kbps by default/);
 assert.match(guide,/M4A: AAC at 192 kbps by default/);
 assert.match(guide,/128.{1,10}320 kbps/);
});

test('localized trust pages disclose memory and temporary file processing', () => {
 const wording = [
  ['', 'memory', 'temporary'],
  ['es/', 'memoria', 'temporales'],
  ['ar/', 'الذاكرة', 'المؤقتة'],
  ['pt-br/', 'memória', 'temporários']
 ];
 for (const [locale, memory, temporary] of wording) {
  for (const page of ['privacy/index.html', 'security/index.html']) {
   const html = read(locale + page);
   assert.ok(html.includes(memory), locale + page + ': memory processing');
   assert.ok(html.includes(temporary), locale + page + ': temporary file processing');
  }
 }
});
