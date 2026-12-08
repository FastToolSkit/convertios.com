/* Convertios Image Converter (all languages).
   Every output contains real bytes of the chosen format: JPG/PNG/WEBP from the browser encoder,
   BMP from a built-in encoder and GIF from gifenc. Each file's signature is checked before download. */
(function () {
  'use strict';
  var UI = window.ConvertiosUI;
  var GIFENC_URL = 'https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js';
  UI.extend({
    en: { notImage: 'Some files are not images and were skipped.', converting: 'Converting {n} of {total}…', converted: '{n} image(s) converted. Download them individually or as a ZIP.', failedOne: 'Could not convert {name}.', convertFirst: 'Convert at least one image before downloading.', download: 'Download' },
    ar: { notImage: 'بعض الملفات ليست صورًا وتم تجاوزها.', converting: 'جارٍ تحويل {n} من {total}…', converted: 'تم تحويل {n} صورة. نزّلها كل واحدة على حدة أو كملف ZIP.', failedOne: 'تعذّر تحويل {name}.', convertFirst: 'حوّل صورة واحدة على الأقل قبل التنزيل.', download: 'تنزيل' },
    es: { notImage: 'Algunos archivos no son imágenes y se omitieron.', converting: 'Convirtiendo {n} de {total}…', converted: '{n} imagen(es) convertida(s). Descárgalas por separado o en un ZIP.', failedOne: 'No se pudo convertir {name}.', convertFirst: 'Convierte al menos una imagen antes de descargar.', download: 'Descargar' },
    pt: { notImage: 'Alguns arquivos não são imagens e foram ignorados.', converting: 'Convertendo {n} de {total}…', converted: '{n} imagem(ns) convertida(s). Baixe separadamente ou em um ZIP.', failedOne: 'Não foi possível converter {name}.', convertFirst: 'Converta pelo menos uma imagem antes de baixar.', download: 'Baixar' }
  });
  function fmt(key, vars) {
    return UI.t(key).replace(/\{(\w+)\}/g, function (_, k) { return vars[k]; });
  }

  var dropArea = document.getElementById('drop-area');
  var fileInput = document.getElementById('upload');
  var preview = document.getElementById('preview');
  var formatSel = document.getElementById('format');
  var menuWrap = document.getElementById('downloadMenu');
  var menu = document.getElementById('menu');
  var convertBtn = document.querySelector('[onclick^="convertImage"]');
  var files = [];
  var outputs = [];
  var previewUrls = [];

  function setFiles(list) {
    var all = Array.prototype.slice.call(list || []);
    files = all.filter(function (f) { return /^image\//.test(f.type); });
    outputs = [];
    menuWrap.style.display = 'none';
    UI.clear();
    if (files.length < all.length) UI.notify(UI.t('notImage'), { type: 'info' });
    previewUrls.forEach(URL.revokeObjectURL);
    previewUrls = [];
    preview.innerHTML = '';
    files.forEach(function (f) {
      var img = document.createElement('img');
      var url = URL.createObjectURL(f);
      previewUrls.push(url);
      img.src = url;
      img.alt = f.name;
      preview.appendChild(img);
    });
  }

  function decode(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  function draw(img, flattenWhite) {
    var c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    var ctx = c.getContext('2d');
    if (flattenWhite) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0);
    return c;
  }

  // 24-bit BMP (BITMAPINFOHEADER, bottom-up rows padded to 4 bytes).
  function encodeBmp(canvas) {
    var w = canvas.width, h = canvas.height;
    var rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    var rowSize = Math.ceil(w * 3 / 4) * 4;
    var size = 54 + rowSize * h;
    var buf = new ArrayBuffer(size);
    var v = new DataView(buf);
    var bytes = new Uint8Array(buf);
    v.setUint8(0, 0x42); v.setUint8(1, 0x4d);
    v.setUint32(2, size, true); v.setUint32(10, 54, true);
    v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true);
    v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, rowSize * h, true);
    v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
    for (var y = 0; y < h; y++) {
      var row = 54 + (h - 1 - y) * rowSize;
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4, o = row + x * 3;
        bytes[o] = rgba[i + 2]; bytes[o + 1] = rgba[i + 1]; bytes[o + 2] = rgba[i];
      }
    }
    return new Blob([buf], { type: 'image/bmp' });
  }

  var gifencPromise = null;
  function encodeGif(canvas) {
    gifencPromise = gifencPromise || import(GIFENC_URL);
    return gifencPromise.then(function (g) {
      var w = canvas.width, h = canvas.height;
      var rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      var palette = g.quantize(rgba, 256, { format: 'rgba4444', oneBitAlpha: true });
      var index = g.applyPalette(rgba, palette, 'rgba4444');
      var transparentIndex = palette.findIndex(function (c) { return c[3] === 0; });
      var gif = g.GIFEncoder();
      gif.writeFrame(index, w, h, { palette: palette, transparent: transparentIndex >= 0, transparentIndex: Math.max(0, transparentIndex) });
      gif.finish();
      return new Blob([gif.bytes()], { type: 'image/gif' });
    });
  }


  // True uncompressed RGB TIFF; single image strip, little-endian baseline.
  function encodeTiff(canvas) {
    var w=canvas.width,h=canvas.height;
    if (w*h>20000000) throw new Error('TIFF image too large');
    var px=canvas.getContext('2d').getImageData(0,0,w,h).data;
    var count=10, bitsOffset=8+2+count*12+4, dataOffset=bitsOffset+6;
    var buf=new ArrayBuffer(dataOffset+w*h*3), v=new DataView(buf),b=new Uint8Array(buf);
    v.setUint16(0,0x4949,true); v.setUint16(2,42,true); v.setUint32(4,8,true); v.setUint16(8,count,true);
    var o=10;
    function tag(id,type,n,val){v.setUint16(o,id,true);v.setUint16(o+2,type,true);v.setUint32(o+4,n,true);if(type===3&&n===1)v.setUint16(o+8,val,true);else v.setUint32(o+8,val,true);o+=12;}
    tag(256,4,1,w);tag(257,4,1,h);tag(258,3,3,bitsOffset);tag(259,3,1,1);tag(262,3,1,2);
    tag(273,4,1,dataOffset);tag(277,3,1,3);tag(278,4,1,h);tag(279,4,1,w*h*3);tag(284,3,1,1);
    v.setUint32(o,0,true);
    for(var z=0;z<3;z++)v.setUint16(bitsOffset+z*2,8,true);
    for(var i=0,j=dataOffset;i<px.length;i+=4){var a=px[i+3]/255;b[j++]=Math.round(px[i]*a+255*(1-a));b[j++]=Math.round(px[i+1]*a+255*(1-a));b[j++]=Math.round(px[i+2]*a+255*(1-a));}
    return new Blob([buf],{type:'image/tiff'});
  }
  // Uncompressed 32-bit top-left-origin TGA.
  function encodeTga(canvas) {
    var w=canvas.width,h=canvas.height;
    if(w>65535||h>65535||w*h>20000000)throw new Error('TGA image too large');
    var px=canvas.getContext('2d').getImageData(0,0,w,h).data;
    var buf=new Uint8Array(18+w*h*4);
    buf[2]=2;buf[12]=w&255;buf[13]=w>>8;buf[14]=h&255;buf[15]=h>>8;buf[16]=32;buf[17]=0x28;
    for(var i=0,j=18;i<px.length;i+=4){buf[j++]=px[i+2];buf[j++]=px[i+1];buf[j++]=px[i];buf[j++]=px[i+3];}
    return new Blob([buf],{type:'image/x-tga'});
  }
  // PNG inside a standards-compliant single-image 256x256 ICO container.
  function encodeIco(img) {
    var c=document.createElement('canvas');c.width=256;c.height=256;
    var ctx=c.getContext('2d'),scale=Math.min(256/img.naturalWidth,256/img.naturalHeight);
    var w=Math.max(1,Math.round(img.naturalWidth*scale)),h=Math.max(1,Math.round(img.naturalHeight*scale));
    ctx.drawImage(img,(256-w)/2,(256-h)/2,w,h);
    return new Promise(function(resolve,reject){c.toBlob(function(png){
      if(!png){reject(new Error('ICO PNG encoding failed'));return;}
      png.arrayBuffer().then(function(b){
        var buf=new Uint8Array(22+b.byteLength),dv=new DataView(buf.buffer);
        dv.setUint16(2,1,true);dv.setUint16(4,1,true);
        buf[6]=0;buf[7]=0;dv.setUint16(10,1,true);dv.setUint16(12,32,true);
        dv.setUint32(14,b.byteLength,true);dv.setUint32(18,22,true);
        buf.set(new Uint8Array(b),22);
        resolve(new Blob([buf],{type:'image/x-icon'}));
      }).catch(reject);
    },'image/png');});
  }
  function encode(img, mime) {
    if (mime === 'image/bmp') return Promise.resolve(encodeBmp(draw(img, true)));
    if (mime === 'image/tiff') return Promise.resolve(encodeTiff(draw(img, false)));
    if (mime === 'image/x-tga') return Promise.resolve(encodeTga(draw(img, false)));
    if (mime === 'image/x-icon') return encodeIco(img);
    if (mime === 'image/gif') return encodeGif(draw(img, false));
    var canvas = draw(img, mime === 'image/jpeg');
    return new Promise(function (resolve) { canvas.toBlob(resolve, mime, 0.92); });
  }

  function uniqueName(name, used) {
    var candidate = name, n = 2;
    while (used[candidate]) { candidate = name.replace(/(\.[a-z0-9]+)$/i, '-' + n + '$1'); n += 1; }
    used[candidate] = true;
    return candidate;
  }

  function convertImage() {
    if (!files.length) { UI.notify(UI.t('noFile')); return; }
    var mime = formatSel.value;
    var ext = document.body.dataset.jpegExtension === 'jpeg' && mime === 'image/jpeg' ? '.jpeg' : UI.extensionFor(mime);
    outputs = [];
    menuWrap.style.display = 'none';
    var used = {};
    var failed = [];
    return UI.busy(convertBtn, function () {
      return files.reduce(function (chain, file, idx) {
        return chain.then(function () {
          UI.notify(fmt('converting', { n: idx + 1, total: files.length }), { type: 'info' });
          return decode(file).then(function (img) { return encode(img, mime); }).then(function (blob) {
            if (!blob) throw new Error('encode');
            var verify = function () {
              if (mime !== 'image/tiff' && mime !== 'image/x-icon' && mime !== 'image/x-tga')
                return UI.verifyBlob(blob, mime);
              return blob.slice(0, 18).arrayBuffer().then(function (ab) {
                var b = new Uint8Array(ab);
                if (mime === 'image/tiff') return b[0] === 73 && b[1] === 73 && b[2] === 42 && b[3] === 0;
                if (mime === 'image/x-icon') return b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b[4] === 1;
                return b[0] === 0 && b[1] === 0 && b[2] === 2 && b[16] === 32 && (b[17] & 32) !== 0;
              });
            };
            return verify().then(function (ok) {
              if (!ok) throw new Error('signature');
              outputs.push({ blob: blob, name: uniqueName(UI.safeName(file.name, ext, 'image'), used) });
            });
          }).catch(function () { failed.push(file.name); });
        });
      }, Promise.resolve()).then(function () {
        if (outputs.length) {
          menuWrap.style.display = 'block';
          UI.notify(fmt('converted', { n: outputs.length }) + (failed.length ? ' ' + fmt('failedOne', { name: failed.join(', ') }) : ''), { type: failed.length ? 'error' : 'success' });
        } else {
          UI.notify(fmt('failedOne', { name: failed.join(', ') }), { retry: true });
        }
      });
    });
  }

  function toggleMenu() {
    menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
  }

  function downloadImages() {
    if (!outputs.length) { UI.notify(UI.t('convertFirst')); return; }
    outputs.forEach(function (o, i) { setTimeout(function () { UI.download(o.blob, o.name); }, i * 350); });
  }

  function downloadZip() {
    if (!outputs.length) { UI.notify(UI.t('convertFirst')); return; }
    if (!window.JSZip) { UI.notify(UI.t('generic'), { retry: true }); return; }
    var zip = new window.JSZip();
    outputs.forEach(function (o) { zip.file(o.name, o.blob); });
    return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' }).then(function (content) {
      UI.download(content, 'convertios-images.zip');
    });
  }

  dropArea.addEventListener('click', function () { fileInput.click(); });
  dropArea.addEventListener('dragover', function (e) { e.preventDefault(); });
  dropArea.addEventListener('drop', function (e) { e.preventDefault(); setFiles(e.dataTransfer.files); });
  fileInput.addEventListener('change', function () { setFiles(fileInput.files); });
  menuWrap.style.display = 'none';
  window.convertImage = convertImage;
  window.toggleMenu = toggleMenu;
  window.downloadImages = downloadImages;
  window.downloadZip = downloadZip;
})();
