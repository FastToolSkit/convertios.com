'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {videoOptions,audioBitrateOptions}=require('../backend/media-options');
const ROOT=path.join(__dirname,'..');
test('video options default and resolution bounds are safe',()=>{
  assert.deepEqual(videoOptions({}),{start:0,before:[],after:[],scale:[]});
  assert.equal(videoOptions({resolution:'../../etc/passwd'}),null);
  assert.equal(videoOptions({resolution:'4k'}),null);
  const medium=videoOptions({resolution:'720p',trimStart:'1.5',trimEnd:'3'});
  assert.deepEqual(medium.before,['-ss','1.5']);
  assert.deepEqual(medium.after,['-t','1.5']);
  assert.match(medium.scale[1],/min\(iw,1280\)/);
  assert.match(medium.scale[1],/min\(ih,720\)/);
  for(const x of [-1,'-1','1e5','NaN','Infinity','0;rm','3601','1.234','12:34',' 2'])
    assert.equal(videoOptions({trimStart:x}),null,'bad start '+x);
  for(const data of [
    {trimStart:'3',trimEnd:'3'}, {trimStart:'5',trimEnd:'4'},
    {trimStart:'1',trimEnd:'302'}, {trimEnd:'3601'}
  ])assert.equal(videoOptions(data),null,'bad trim '+JSON.stringify(data));
  assert.ok(videoOptions({trimStart:'1',trimEnd:'301'}));
});
test('bitrate options permit only MP3 and M4A, never free-form FFmpeg flags',()=>{
  for(const f of ['mp3','m4a'])for(const b of ['128','192','256','320'])
    assert.deepEqual(audioBitrateOptions({bitrate:b},f),{bitrate:b});
  for(const b of ['0','400','100000','-ac 1','128k','128;','64','',null])
    if(b!==''&&b!==null)assert.equal(audioBitrateOptions({bitrate:b},'mp3'),null);
  assert.deepEqual(audioBitrateOptions({},'flac'),{bitrate:null});
  assert.equal(audioBitrateOptions({bitrate:'256'},'flac'),null);
});
test('four languages expose real controls and guide content, not empty placeholders',()=>{
  for(const prefix of ['','es/','ar/','pt-br/']){
    for(const slug of ['video-converter','avi-to-mp4']){
      const s=fs.readFileSync(path.join(ROOT,prefix,slug,'index.html'),'utf8');
      for(const id of ['videoResolution','videoTrimStart','videoTrimEnd'])
        assert.ok(s.includes('id="'+id+'"'),prefix+slug+':'+id);
    }
    const audio=fs.readFileSync(path.join(ROOT,prefix,'audio-formats/index.html'),'utf8');
    assert.ok(audio.includes('id="audioBitrateWrap"'));
    assert.ok(audio.includes('value="320"'));
    for(const slug of ['avi-to-mp4','convert-to-jpeg','audio-formats']){
      const s=fs.readFileSync(path.join(ROOT,prefix,slug,'index.html'),'utf8');
      assert.ok(s.includes('media-guide-details'),prefix+slug);
    }
  }
  const server=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
  assert.ok(server.includes('UNDECODABLE_MEDIA'));
  assert.ok(server.includes('audioBitrateOptions(req.body,format)'));
  assert.ok(server.includes('videoOptions(req.body)'));
});
test('smoke: FFmpeg creates playable 720p trimmed MP4 and selected bitrate audio',t=>{
  const ff=spawnSync('ffmpeg',['-version'],{encoding:'utf8'});
  const fp=spawnSync('ffprobe',['-version'],{encoding:'utf8'});
  if(ff.error||fp.error){t.skip('FFmpeg not installed');return;}
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'convertios-ux-v2-'));
  const run=(...args)=>{
    const p=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y',...args],{encoding:'utf8',timeout:30000});
    assert.equal(p.status,0,p.stderr||'ffmpeg conversion failed');
  };
  const probe=(file,stream,key)=>{
    const p=spawnSync('ffprobe',['-v','error','-select_streams',stream,
     '-show_entries','stream='+key,'-of','default=noprint_wrappers=1',file],{encoding:'utf8'});
    assert.equal(p.status,0,p.stderr);
    return p.stdout;
  };
  try{
    const input=path.join(dir,'source.mp4');
    run('-f','lavfi','-i','testsrc2=size=960x540:rate=10','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','4','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-c:a','aac',input);
    const options=videoOptions({resolution:'480p',trimStart:'1',trimEnd:'2.5'});
    const output=path.join(dir,'result.mp4');
    run(...options.before,'-i',input,...options.after,...options.scale,'-c:v','libx264','-preset','veryfast','-crf','23','-c:a','aac','-b:a','128k',output);
    const video=probe(output,'v:0','codec_name,width,height');
    assert.match(video,/codec_name=h264/);
    assert.match(video,/width=854/);
    assert.match(video,/height=480/);
    const audio=probe(output,'a:0','codec_name');assert.match(audio,/codec_name=aac/);
    const duration=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1',output],{encoding:'utf8'}).stdout;
    const secs=Number(duration.match(/duration=([\d.]+)/)?.[1]);assert.ok(secs>=1.3&&secs<=1.9,'trimmed duration '+secs);
    const wav=path.join(dir,'source.wav');
    run('-f','lavfi','-i','sine=frequency=700:sample_rate=44100','-t','1','-c:a','pcm_s16le',wav);
    for(const [format,codec] of [['mp3','mp3'],['m4a','aac']]){
      const dest=path.join(dir,'audio.'+format);
      const b=audioBitrateOptions({bitrate:'256'},format);
      const params=format==='mp3'?['-c:a','libmp3lame','-b:a',b.bitrate+'k']:['-c:a','aac','-b:a',b.bitrate+'k'];
      run('-i',wav,'-map','0:a:0','-vn',...params,dest);
      assert.match(probe(dest,'a:0','codec_name'),new RegExp('codec_name='+codec));
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
