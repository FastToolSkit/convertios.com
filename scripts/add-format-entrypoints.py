from pathlib import Path
import re, json, html, subprocess, sys
ROOT=Path(__file__).resolve().parents[1]
BASE="https://convertios.com"
LANGS={"en":"","es":"es/","ar":"ar/","pt":"pt-br/"}
DATA={
"en":{"jpeg":("Convert to JPEG Online","Convert images to JPEG in your browser. Save PNG, WEBP and browser-supported photos as real .jpeg files without uploading them.","Convert to JPEG (.jpeg)","Upload an image to create a JPEG file.","JPEG is the same image format as JPG. This tool saves files with the .jpeg extension. Transparent pixels become white, and conversion does not improve an already blurry photo.","How JPEG conversion works","Choose a PNG, WEBP, BMP or another image your browser can decode. Convert locally, then download each JPEG or a ZIP. The original stays on your device."),"avi":("AVI to MP4 Converter","Convert AVI video files to MP4 with H.264 video and AAC audio. Files are processed temporarily on the Convertios server.","Convert AVI to MP4","Choose an AVI video up to 50 MiB, then download the resulting MP4.","AVI is an older video container. MP4 with H.264 and AAC is compatible with many modern devices. Some uncommon source codecs may not decode; a conversion may take several minutes.","How AVI to MP4 works","Your AVI is uploaded to the conversion backend, transcoded using FFmpeg and returned as MP4. Temporary job files are removed after processing. Do not close this tab while converting.")},
"es":{"jpeg":("Convertir a JPEG online","Convierte imágenes a JPEG en el navegador. Guarda PNG, WEBP y otras imágenes compatibles como archivos .jpeg sin subirlos al servidor.","Convertir a JPEG (.jpeg)","Elige una imagen para obtener un archivo JPEG.","JPG y JPEG son el mismo formato. Esta herramienta descarga archivos con extensión .jpeg. Las zonas transparentes se vuelven blancas; convertir no recupera la calidad perdida.","Cómo convertir imágenes a JPEG","Selecciona una imagen PNG, WEBP, BMP u otra compatible con tu navegador, convierte localmente y descarga los JPEG o un ZIP. Los originales permanecen en tu equipo."),"avi":("Convertir AVI a MP4","Convierte vídeos AVI a MP4 con vídeo H.264 y audio AAC. El archivo se procesa temporalmente en el servidor de Convertios.","Convertir AVI a MP4","Elige un AVI de hasta 50 MiB y descarga el archivo MP4.","AVI es un contenedor de vídeo antiguo. MP4 con H.264 y AAC es compatible con muchos dispositivos modernos. Algunos códecs poco habituales pueden fallar; la conversión puede tardar varios minutos.","Cómo funciona la conversión de AVI a MP4","Se envía el AVI al servidor, FFmpeg lo transforma en MP4 y el archivo se devuelve para descargar. Los archivos temporales se eliminan al terminar. Mantén esta pestaña abierta.")},
"ar":{"jpeg":("تحويل الصور إلى JPEG أونلاين","حوّل الصور إلى JPEG داخل متصفحك، واحفظ PNG وWEBP والصور المدعومة بصيغة .jpeg دون رفعها إلى الخادم.","التحويل إلى JPEG (.jpeg)","اختر صورة لإنشاء ملف JPEG.","JPEG وJPG اسمان للصيغة نفسها. تُنزّل هذه الأداة ملفات بامتداد .jpeg. تتحول المناطق الشفافة إلى اللون الأبيض، ولن يؤدي التحويل إلى استعادة جودة صورة ضعيفة.","طريقة تحويل الصور إلى JPEG","اختر صورة PNG أو WEBP أو BMP أو أي صورة يدعم المتصفح فك ترميزها، ثم حوّلها محليًا ونزّل ملفات JPEG أو ملف ZIP. تبقى الصور الأصلية على جهازك."),"avi":("تحويل AVI إلى MP4","حوّل فيديو AVI إلى MP4 بترميز H.264 للفيديو وAAC للصوت. تتم المعالجة مؤقتًا على خادم Convertios.","تحويل AVI إلى MP4","اختر ملف AVI بحجم لا يتجاوز 50 ميبيبايت ثم نزّل ملف MP4.","AVI حاوية فيديو قديمة. تعمل ملفات MP4 بترميز H.264 وAAC على الكثير من الأجهزة الحديثة. قد لا تُفك بعض الترميزات النادرة، وقد يستغرق التحويل عدة دقائق.","كيف يجري تحويل AVI إلى MP4","يُرفع ملف AVI إلى الخادم، ويحوّله FFmpeg إلى MP4 ثم يُعاد للتنزيل. تُحذف الملفات المؤقتة بعد انتهاء المعالجة. أبقِ علامة التبويب مفتوحة.")},
"pt":{"jpeg":("Converter para JPEG online","Converta imagens para JPEG no navegador. Salve PNG, WEBP e outras imagens compatíveis como arquivos .jpeg sem enviá-las ao servidor.","Converter para JPEG (.jpeg)","Escolha uma imagem para criar um arquivo JPEG.","JPEG e JPG são o mesmo formato. Esta ferramenta baixa arquivos com extensão .jpeg. As áreas transparentes ficam brancas, e converter não recupera detalhes perdidos.","Como converter imagens para JPEG","Escolha PNG, WEBP, BMP ou outra imagem que o navegador consiga abrir. Converta localmente e baixe os JPEGs ou um ZIP. Seus originais ficam no dispositivo."),"avi":("Converter AVI para MP4","Converta vídeos AVI para MP4 com vídeo H.264 e áudio AAC. O processamento ocorre temporariamente no servidor do Convertios.","Converter AVI para MP4","Escolha um AVI de até 50 MiB e baixe o MP4.","AVI é um contêiner de vídeo antigo. MP4 com H.264 e AAC funciona em muitos aparelhos modernos. Alguns codecs raros podem falhar e a conversão pode levar alguns minutos.","Como funciona a conversão de AVI para MP4","O AVI é enviado ao servidor, convertido para MP4 pelo FFmpeg e devolvido para download. Arquivos temporários são apagados após a operação. Mantenha esta aba aberta.")}
}
def must_replace(t,old,new,context):
    if old not in t: raise AssertionError((context,old[:130]))
    return t.replace(old,new,1)
def meta(t,selector,value):
    pat=r'(<meta\s+'+re.escape(selector)+r'="[^"]+"\s+content=")[^"]*(")'
    t,n=re.subn(pat,lambda m:m[1]+html.escape(value,quote=True)+m[2],t,count=1)
    if n!=1: raise AssertionError(("meta",selector))
    return t
def make_page(lang,kind):
    prefix=LANGS[lang]
    src="image-converter" if kind=="jpeg" else "video-converter"
    dst="convert-to-jpeg" if kind=="jpeg" else "avi-to-mp4"
    original=ROOT/prefix/src/"index.html"
    t=original.read_text(encoding="utf-8")
    d=DATA[lang]["jpeg" if kind=="jpeg" else "avi"]
    title,description,h1,lead,notes,how,steps=d
    t,n=re.subn(r"<title>.*?</title>","<title>"+html.escape(title)+" | Convertios</title>",t,count=1)
    assert n==1
    t=meta(t,"name","x") if False else t
    t=meta(t,"name",description) if False else t
    t,n=re.subn(r'(<meta name="description" content=")[^"]*(")',lambda m:m[1]+html.escape(description,quote=True)+m[2],t,count=1)
    assert n==1
    t,n=re.subn(r'(<meta property="og:title" content=")[^"]*(")',lambda m:m[1]+html.escape(title,quote=True)+m[2],t,count=1)
    assert n==1
    t,n=re.subn(r'(<meta property="og:description" content=")[^"]*(")',lambda m:m[1]+html.escape(description,quote=True)+m[2],t,count=1)
    assert n==1
    old_path="/"+prefix+src+"/"
    new_path="/"+prefix+dst+"/"
    t=must_replace(t,'<link rel="canonical" href="'+BASE+old_path+'">','<link rel="canonical" href="'+BASE+new_path+'">',"canonical")
    head,body=t.split("</head>",1)
    for code,pfx in LANGS.items():
        head=head.replace(BASE+"/"+pfx+src+"/",BASE+"/"+pfx+dst+"/")
        body=body.replace('href="'+BASE+'/'+pfx+src+'/" lang=', 'href="'+BASE+'/'+pfx+dst+'/" lang=')
    t=head+"</head>"+body
    t,n=re.subn(r'<script type="application/ld\+json">.*?</script>',lambda m:'<script type="application/ld+json">'+json.dumps({"@context":"https://schema.org","@type":"WebApplication","name":title,"description":description,"url":BASE+new_path,"inLanguage":{"en":"en","es":"es","ar":"ar","pt":"pt-BR"}[lang],"applicationCategory":"MultimediaApplication","operatingSystem":"Web","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}},ensure_ascii=False,separators=(",",":"))+'</script>',t,count=1,flags=re.S)
    # Older localized image pages may have no JSON-LD; add a minimal entry when absent.
    if not n:
        schema=json.dumps({'@context':'https://schema.org','@type':'WebApplication','name':title,'url':BASE+new_path,'inLanguage':lang,'offers':{'@type':'Offer','price':'0','priceCurrency':'USD'}},ensure_ascii=False)
        t=t.replace('</head>','<script type="application/ld+json">'+schema+'</script></head>',1)
    t,n=re.subn(r'<h1[^>]*>.*?</h1>',lambda m:'<h1>'+html.escape(h1)+'</h1>',t,count=1,flags=re.S);assert n==1
    if kind=="jpeg":
        t,n=re.subn(r'(<h1>.*?</h1>\s*)<p>.*?</p>',lambda m:m[1]+'<p>'+html.escape(lead)+'</p>',t,count=1,flags=re.S);assert n==1
        t,n=re.subn(r'<select[^>]+id="format"[^>]*>.*?</select>',lambda m:'<p class="format-note">'+html.escape(h1)+'</p><input type="hidden" id="format" value="image/jpeg">',t,count=1,flags=re.S);assert n==1
        t=t.replace('<body class="neon-site-header">','<body class="neon-site-header" data-jpeg-extension="jpeg">',1)
        guide='<section class="tool-description page-guide" aria-labelledby="guide-heading"><h2 id="guide-heading">'+html.escape(how)+'</h2><p>'+html.escape(steps)+'</p><h2>'+html.escape(h1)+'</h2><p>'+html.escape(notes)+'</p><p><a href="/'+prefix+'image-converter/">'+html.escape({"en":"Use the full image converter","es":"Abrir el conversor de imágenes","ar":"فتح محول الصور الشامل","pt":"Abrir o conversor de imagens"}[lang])+'</a></p></section>\n'
        t,n=re.subn(r'<!-- SEO CONTENT -->.*?(?=<!-- MORE TOOLS -->)',lambda m:'<!-- SEO CONTENT -->\n'+guide+'\n',t,count=1,flags=re.S);assert n==1
        t=t.replace('<div><strong>Supported formats:</strong><span>JPG, PNG, WEBP and browser-supported images → JPG, PNG or WEBP depending on browser support</span></div>','<div><strong>JPEG output:</strong><span>JPEG (.jpeg), with white background for transparent pixels</span></div>') if lang=="en" else t
    else:
        t,n=re.subn(r'<p class="tool-lead">.*?</p>',lambda m:'<p class="tool-lead">'+html.escape(lead)+'</p>',t,count=1);assert n==1
        t=t.replace('data-video-mode="video"', 'data-video-mode="video" data-video-source="avi" data-video-target="mp4"',1)
        t,n=re.subn(r'(<input id="videoFile" type="file" accept=")[^"]*(")',r'\g<1>.avi,video/x-msvideo\2',t,count=1);assert n==1
        t,n=re.subn(r'(<span class="video-file-note" id="videoFileNote">).*?(</span>)',lambda m:m[1]+html.escape(lead)+m[2],t,count=1);assert n==1
        guide='<article class="video-content"><h2>'+html.escape(how)+'</h2><p>'+html.escape(steps)+'</p><h2>'+html.escape(h1)+'</h2><p>'+html.escape(notes)+'</p><p><a href="/'+prefix+'video-converter/">'+html.escape({"en":"Explore all video output formats","es":"Ver todos los formatos de vídeo","ar":"عرض جميع صيغ الفيديو","pt":"Ver todos os formatos de vídeo"}[lang])+'</a></p></article>'
        t,n=re.subn(r'<article class="video-content">.*?</article>',lambda m:guide,t,count=1,flags=re.S);assert n==1
    if kind=='jpeg':
        t=t.replace('/js/image-converter.js?v=c4b917ac','/js/image-converter.js?v=jpeg20261208')
    else:
        t=t.replace('/video-tools.js?v=b5500335','/video-tools.js?v=avi20261208')
    target=ROOT/prefix/dst/"index.html"
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(t,encoding="utf-8")
    return new_path

for lang in LANGS:
    for kind in ("jpeg","avi"):
        print("CREATED",make_page(lang,kind))

# Restrict AVI entry point to AVI only, and lock its output to MP4. The general video converter remains untouched.
js=ROOT/"video-tools.js";t=js.read_text(encoding="utf-8")
if "var fixedSource = root.dataset.videoSource;" not in t:
    t=must_replace(t,"  var format = document.getElementById('videoFormat');","  var format = document.getElementById('videoFormat');\n  var fixedSource = root.dataset.videoSource;\n  var fixedTarget = root.dataset.videoTarget;","video var")
    t=must_replace(t,"  progress.style.display = 'none';","  if (fixedTarget && format) { format.value = fixedTarget; format.disabled = true; }\n  progress.style.display = 'none';","video select")
    t=must_replace(t,"    if (!ALLOWED.test(f.name)) {","    if ((fixedSource && !f.name.toLowerCase().endsWith('.' + fixedSource)) || !ALLOWED.test(f.name)) {","video source")
    t=must_replace(t,"      if (mode === 'video') data.append('format', format.value);","      if (mode === 'video') data.append('format', fixedTarget || format.value);","video format")
    t=must_replace(t,"      var extension = mode === 'mp3' ? '.mp3' : '.' + format.value;","      var extension = mode === 'mp3' ? '.mp3' : '.' + (fixedTarget || format.value);","video ext")
js.write_text(t,encoding="utf-8")
js=ROOT/"js/image-converter.js";t=js.read_text(encoding="utf-8")
if "document.body.dataset.jpegExtension === 'jpeg'" not in t:
    t=must_replace(t,"    var ext = UI.extensionFor(mime);","    var ext = document.body.dataset.jpegExtension === 'jpeg' && mime === 'image/jpeg' ? '.jpeg' : UI.extensionFor(mime);","jpeg ext")
js.write_text(t,encoding="utf-8")

# Add category cards outside generated smart-tools sections to avoid generator overwrite.
for lang,prefix in LANGS.items():
    for category,anchor,kind in (("image-tools","image-converter","jpeg"),("audio-tools","video-converter","avi"),("all-tools","image-converter","jpeg"),("all-tools","video-converter","avi")):
        f=ROOT/prefix/category/"index.html"
        t=f.read_text(encoding="utf-8")
        title=DATA[lang][kind][2]
        slug="convert-to-jpeg" if kind=="jpeg" else "avi-to-mp4"
        target="/"+prefix+slug+"/"
        if 'href="'+target+'"' in t:
            continue
        marker='<!-- smart-tools:'+anchor+' -->'
        card='<a href="'+target+'" class="tool-card"><div class="tool-icon-wrap" aria-hidden="true">'+('JPEG' if kind=="jpeg" else 'MP4')+'</div><h3>'+html.escape(title)+'</h3><p>'+html.escape(DATA[lang][kind][1])+'</p></a>\n'
        if category=='image-tools' and lang=='ar':
            card='<a class="tool-link" href="'+target+'"><h2>'+html.escape(title)+'</h2><p>'+html.escape(DATA[lang][kind][1])+'</p></a>\n'
            t=must_replace(t,'<!-- smart-tools:png-to-jpg -->',card+'<!-- smart-tools:png-to-jpg -->',f.as_posix())
        elif category=='all-tools' and lang=='ar' and kind=='avi':
            t=must_replace(t,'<!-- smart-tools:mp3-cutter -->',card+'<!-- smart-tools:mp3-cutter -->',f.as_posix())
        elif marker in t:
            t=must_replace(t,marker,card+marker,f.as_posix())
        else:
            pattern=r'(<a\s+href="/'+re.escape(prefix+anchor)+r'/"\s+class="tool-card"[^>]*>.*?</a>)'
            t,n=re.subn(pattern,lambda m:m[1]+'\n'+card,t,count=1,flags=re.S)
            if n!=1 and category=='all-tools' and kind=='jpeg':
                t=must_replace(t,'<!-- smart-tools:png-to-jpg -->',card+'<!-- smart-tools:png-to-jpg -->',f.as_posix())
            elif n!=1: raise AssertionError(('missing category card',f.as_posix(),anchor))
        f.write_text(t,encoding="utf-8")

# Add every new language URL and its correct hreflang equivalents to the existing sitemap.
sitemap=ROOT/"sitemap.xml";s=sitemap.read_text(encoding="utf-8")
for slug in ("convert-to-jpeg","avi-to-mp4"):
    for prefix in LANGS.values():
        path="/"+prefix+slug+"/"
        if '<loc>'+BASE+path+'</loc>' in s:
            continue
        alternates="".join('  <xhtml:link rel="alternate" hreflang="'+{"en":"en","es":"es","ar":"ar","pt":"pt-BR"}[lang]+'" href="'+BASE+"/"+pfx+slug+'"/>\n' for lang,pfx in LANGS.items())
        block="<url>\n  <loc>"+BASE+path+"</loc>\n"+alternates+'  <xhtml:link rel="alternate" hreflang="x-default" href="'+BASE+"/"+slug+'/"/>\n</url>\n'
        s=s.replace("</urlset>",block+"</urlset>",1)
sitemap.write_text(s,encoding="utf-8")
subprocess.run([sys.executable,str(ROOT/'scripts/stamp-assets.py')],check=True)
print("DONE: Eight localized pages, four category hubs per locale, two shared JS changes, sitemap")
