const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname,'..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const locales = ['', 'es/', 'ar/', 'pt-br/'];
test('localized audio format converter is linked, canonical, indexable, and securely uploaded', () => {
  const sitemap=read('sitemap.xml');
  for (const locale of locales) {
    const html=read(locale+'audio-formats/index.html');
    const url='https://convertios.com/'+locale+'audio-formats/';
    assert.ok(html.includes('<link rel="canonical" href="'+url+'">'),url);
    assert.ok(html.includes('data-audio-formats="true"'),url);
    assert.ok(html.includes('/js/audio-formats.js?v='),url);
    assert.ok(html.includes('audioFormatFile'),url);
    assert.ok(html.includes('audioFormatOutput'),url);
    assert.match(html,/50 (MiB|ميبيبايت)/,url);
    assert.ok(sitemap.includes('<loc>'+url+'</loc>'),url);
    assert.ok(read(locale+'audio-tools/index.html').includes('href="/'+locale+'audio-formats/"'),url);
    assert.ok(read(locale+'all-tools/index.html').includes('href="/'+locale+'audio-formats/"'),url);
  }
  const srv=read('server.js');
  assert.ok(srv.includes("app.post('/convert/audio-formats', videoConversionRateLimit"),'audio endpoint');
  assert.ok(srv.includes("'-map','0:a:0','-vn'"),'audio only');
  assert.ok(srv.includes('audioInputExtension(req.file)'),'audio input extension whitelist');
  assert.ok(srv.includes('Object.hasOwn(AUDIO_OUTPUTS, format)'),'output whitelist');
  for(const x of ['mp3','wav','flac','ogg','opus','m4a','aac','aiff','wma'])
    assert.ok(srv.includes('  '+x+': { mime:'),'audio output '+x);
  const script=read('js/audio-formats.js');
  assert.ok(script.includes("UI.backendFetch('/convert/audio-formats'"));
  assert.ok(script.includes("50*1024*1024"));
});
test('additional video input formats are allowed only through existing FFmpeg converter',()=>{
  const src=read('video-tools.js');
  const server=read('server.js');
  for(const ext of ['mts','m2ts','vob','asf','3g2','f4v']){
    assert.ok(src.includes(ext),ext+' front-end');
    assert.ok(server.includes("'.'"+ext)||server.includes("'. "+ext)||server.includes("'."+ext+"'"),ext+' server');
    for(const locale of locales)
      assert.ok(read(locale+'video-converter/index.html').includes(',.'+ext),ext+' '+locale);
  }
  assert.ok(server.includes("app.post('/convert/video'"),'existing video endpoint retained');
});
test('new image outputs have genuine encoders with protected signatures',async()=>{
  const src=read('js/image-converter.js');
  const segment=src.slice(src.indexOf('  // True uncompressed RGB TIFF;'),src.indexOf('  function encode(img, mime)'));
  assert.ok(segment.includes('function encodeTiff'));
  assert.ok(segment.includes('function encodeTga'));
  assert.ok(segment.includes('function encodeIco'));
  const rgba=new Uint8ClampedArray([255,0,0,255,0,255,0,255,0,0,255,255,255,255,0,0]);
  const canvas={width:2,height:2,getContext(){return {getImageData(){return {data:rgba}}}}};
  const ctx={Blob,Uint8Array,Uint8ClampedArray,DataView,ArrayBuffer,Promise,Math,document:{
    createElement(){return {width:0,height:0,getContext(){return {drawImage(){}}},toBlob(cb){cb(new Blob([fs.readFileSync(path.join(root,'convertios-logo.png'))],{type:'image/png'}))}}}
  }};
  vm.runInNewContext(segment,ctx);
  const tiff=new Uint8Array(await ctx.encodeTiff(canvas).arrayBuffer());
  const tga=new Uint8Array(await ctx.encodeTga(canvas).arrayBuffer());
  assert.deepEqual([...tiff.slice(0,4)],[73,73,42,0],'TIFF signature');
  assert.deepEqual([...tga.slice(0,3)],[0,0,2],'TGA signature');
  assert.equal(tga[16],32,'32-bit TGA');
  const ico=new Uint8Array(await ctx.encodeIco({naturalWidth:2,naturalHeight:2}).then(x=>x.arrayBuffer()));
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'convertios-image-formats-'));
  try {
    for(const [ext,bytes] of [['tiff',tiff],['tga',tga]]){
      const f=path.join(temp,'sample.'+ext);
      fs.writeFileSync(f,bytes);
      const probe=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','default=noprint_wrappers=1',f],{encoding:'utf8'});
      if(!probe.error){assert.equal(probe.status,0,ext+' must be decodable');assert.match(probe.stdout,/width=2/);assert.match(probe.stdout,/height=2/);}
    }
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
  assert.deepEqual([...ico.slice(0,6)],[0,0,1,0,1,0],'ICO header');
  assert.equal(new DataView(ico.buffer).getUint32(18,true),22,'PNG offset');
  for(const locale of locales){
    const h=read(locale+'image-converter/index.html');
    for(const m of ['image/tiff','image/x-icon','image/x-tga'])
      assert.ok(h.includes('value="'+m+'"'),m+' '+locale);
  }
  assert.ok(src.includes('return verify().then(function (ok)'));
});
