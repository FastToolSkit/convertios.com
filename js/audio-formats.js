/* Shared localized audio format converter. Files upload to the existing FFmpeg backend. */
(function () {
  'use strict';
  if (!document.body.dataset.audioFormats) return;
  var UI = window.ConvertiosUI;
  var file = document.getElementById('audioFormatFile');
  var output = document.getElementById('audioFormatOutput');
  var button = document.getElementById('audioFormatConvert');
  var status = document.getElementById('audioFormatStatus');
  var note = document.getElementById('audioFormatNote');
  var drop = document.getElementById('audioFormatDrop');
  var allowed = new Set(['mp3','wav','flac','ogg','oga','opus','m4a','aac','aiff','aif','wma','amr','ac3','caf','webm','mp4','mka','ape','wv','mp2']);
  UI.extend({
    en: {UNDECODABLE_MEDIA: 'The media file could not be decoded or converted. It may be damaged or use an unsupported codec.', BAD_OPTIONS: 'Enter a valid resolution and trim interval (end after start, maximum five minutes).'},
    es: {UNDECODABLE_MEDIA: 'El archivo no se pudo decodificar o convertir. Puede estar dañado o usar un códec incompatible.', BAD_OPTIONS: 'Indica una resolución y un intervalo de recorte válidos (final posterior al inicio; máximo cinco minutos).'},
    ar: {UNDECODABLE_MEDIA: 'تعذر فك ترميز الملف أو تحويله. قد يكون تالفًا أو يستخدم ترميزًا غير مدعوم.', BAD_OPTIONS: 'اختر دقة صحيحة ومدة قص صالحة (النهاية بعد البداية، بحد أقصى خمس دقائق).'},
    pt: {UNDECODABLE_MEDIA: 'Não foi possível decodificar ou converter o arquivo. Ele pode estar danificado ou usar um codec incompatível.', BAD_OPTIONS: 'Insira uma resolução e um intervalo válidos (fim após início; máximo cinco minutos).'},
  });
  var formats = ['mp3','wav','flac','ogg','opus','m4a','aac','aiff','wma'];
  var translations = {
    en: { choose:'Choose an audio file first.', bad:'That file extension is not supported.', large:'File exceeds the 50 MiB limit.', work:'Uploading and converting audio…', success:'Audio conversion complete. Your download has started.' },
    es: { choose:'Primero elige un archivo de audio.', bad:'Esta extensión de audio no es compatible.', large:'El archivo supera el límite de 50 MiB.', work:'Subiendo y convirtiendo el audio…', success:'Audio convertido. La descarga ha comenzado.' },
    ar: { choose:'اختر ملفًا صوتيًا أولًا.', bad:'امتداد الملف الصوتي غير مدعوم.', large:'حجم الملف يتجاوز 50 ميبيبايت.', work:'جارٍ رفع الملف الصوتي وتحويله…', success:'اكتمل التحويل وبدأ التنزيل.' },
    pt: { choose:'Escolha um arquivo de áudio primeiro.', bad:'Essa extensão não é compatível.', large:'O arquivo excede o limite de 50 MiB.', work:'Enviando e convertendo áudio…', success:'Áudio convertido. O download começou.' }
  };
  var lang = document.documentElement.lang.toLowerCase();
  var t = translations[lang.startsWith('ar')?'ar':lang.startsWith('es')?'es':lang.startsWith('pt')?'pt':'en'];
  var selected = null;
  var bitrateWrap=document.getElementById('audioBitrateWrap');
  var bitrate=document.getElementById('audioBitrate');
  function updateBitrate() {
    if (!bitrateWrap) return;
    bitrateWrap.hidden = output.value !== 'mp3' && output.value !== 'm4a';
  }
  output.addEventListener('change',updateBitrate);
  formats.forEach(function (f) { output.add(new Option(f.toUpperCase(), f)); });
  updateBitrate();
  function select(f) {
    selected = null;
    button.disabled = true;
    if (!f) return;
    var ext = (f.name.split('.').pop()||'').toLowerCase();
    if (!allowed.has(ext)) { UI.notify(t.bad); return; }
    if (f.size > 50*1024*1024) { UI.notify(t.large); return; }
    selected = f;
    note.textContent = f.name + ' · ' + (f.size/1048576).toFixed(1) + ' MiB';
    button.disabled = false;
  }
  file.addEventListener('change', function () { select(file.files[0]); });
  ['dragover','dragenter'].forEach(function (name) { drop.addEventListener(name, function (e) { e.preventDefault(); }); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); if(e.dataTransfer.files[0]) select(e.dataTransfer.files[0]); });
  button.addEventListener('click', function () {
    if (!selected) { UI.notify(t.choose); return; }
    var format = output.value;
    UI.clear();
    UI.busy(button, function () {
      status.textContent = t.work;
      var form = new FormData();
      form.append('file', selected, selected.name);
      form.append('format', format);
      if ((format === 'mp3' || format === 'm4a') && bitrate) form.append('bitrate', bitrate.value);
      return UI.backendFetch('/convert/audio-formats',{method:'POST',body:form},{timeoutMs:330000,slowAfterMs:10000})
      .then(function (res) { return res.blob(); })
      .then(function (blob) {
        if (!blob.size) throw new Error('Empty output');
        UI.download(blob, UI.safeName(selected.name,'.'+format,'audio'));
        status.textContent = t.success;
      }).catch(function (e) { status.textContent=''; UI.notify(e.userMessage||UI.t('generic')); });
    });
  });
})();