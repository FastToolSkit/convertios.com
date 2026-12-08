const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const prefixes=['','es/','ar/','pt-br/'];
const langs=['en','es','ar','pt-BR'];
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('Eight localized format entry points are indexable, canonical and mutually translated',()=>{
  const sitemap=read('sitemap.xml');
  for(const prefix of prefixes){
    for(const kind of ['convert-to-jpeg','avi-to-mp4']){
      const p=prefix+kind+'/';
      const html=read(p+'index.html');
      const url='https://convertios.com/'+p;
      assert.match(html,/<h1[^>]*>.+?<\/h1>/s,p);
      assert.match(html,/<meta name="robots" content="index, follow">/,p);
      assert.ok(html.includes('<link rel="canonical" href="'+url+'">'),p);
      assert.ok(sitemap.includes('<loc>'+url+'</loc>'),p);
      assert.ok(html.includes('href="'+url+'"'),p);
      prefixes.forEach((other,i)=>assert.ok(html.includes('hreflang="'+langs[i]+'" href="https://convertios.com/'+other+kind+'/"'),p+':'+langs[i]));
      const cat=kind==='convert-to-jpeg'?'image-tools':'audio-tools';
      assert.ok(read(prefix+cat+'/index.html').includes('href="/'+p+'"'),p+' in '+cat);
      assert.ok(read(prefix+'all-tools/index.html').includes('href="/'+p+'"'),p+' in all-tools');
      if(kind==='convert-to-jpeg'){
        assert.ok(html.includes('data-jpeg-extension="jpeg"'),p);
        assert.ok(html.includes('id="format" value="image/jpeg"'),p);
        assert.match(html,/\/js\/image-converter\.js\?v=[a-f0-9]{8}/,p);
      }else{
        assert.ok(html.includes('data-video-source="avi" data-video-target="mp4"'),p);
        assert.ok(html.includes('accept=".avi,video/x-msvideo"'),p);
        assert.match(html,/\/video-tools\.js\?v=[a-f0-9]{8}/,p);
      }
    }
  }
});
test('Existing general converter routes and controls remain intact',()=>{
  const genericImage=read('image-converter/index.html');
  const genericVideo=read('video-converter/index.html');
  assert.ok(genericImage.includes('<option value="image/png">'));
  assert.ok(genericImage.includes('<option value="image/jpeg">'));
  assert.ok(!genericImage.includes('data-jpeg-extension="jpeg"'));
  assert.ok(!genericVideo.includes('data-video-source="avi"'));
  const img=read('js/image-converter.js'),video=read('video-tools.js');
  assert.ok(img.includes("document.body.dataset.jpegExtension === 'jpeg'"));
  assert.ok(video.includes("f.name.toLowerCase().endsWith('.' + fixedSource)"));
  assert.ok(video.includes("fixedTarget || format.value"));
});