/* Convertios Video to MP3 and Video Converter (all languages). Uses the Convertios server. */
(function () {
  'use strict';
  var root = document.body;
  var mode = root.dataset.videoMode;
  if (!mode) return;
  var UI = window.ConvertiosUI;
  var MAX_BYTES = 50 * 1024 * 1024;
  var ALLOWED = /\.(mp4|mov|webm|mkv|avi|m4v|mpeg|mpg|3gp|ogv|flv|wmv|ts|mts|m2ts|vob|asf|3g2|f4v)$/i;
  UI.extend({
    en: { tooLarge: 'The file is larger than 50 MB. Please choose a smaller video.', badType: 'This file type is not supported. Choose MP4, MOV, WEBM, MKV, AVI, M4V, MPEG, MPG, 3GP, OGV, FLV, WMV, TS, MTS, M2TS, VOB, ASF, 3G2 or F4V.', working: 'Uploading and converting… larger videos can take several minutes. Keep this page open.', successMp3: 'MP3 created. Your download has started.', successVideo: 'Video converted. Your download has started.', UNDECODABLE_MEDIA: 'The media file could not be decoded or converted. It may be damaged or use an unsupported codec.', BAD_OPTIONS: 'Enter a valid resolution and trim interval (end after start, maximum five minutes).' },
    ar: { tooLarge: 'حجم الملف أكبر من 50 ميغابايت. يُرجى اختيار فيديو أصغر.', badType: 'نوع هذا الملف غير مدعوم. اختر MP4 أو MOV أو WEBM أو MKV أو AVI أو M4V أو MPEG أو MPG أو 3GP أو OGV أو FLV أو WMV أو TS أو MTS أو M2TS أو VOB أو ASF أو 3G2 أو F4V.', working: 'جارٍ رفع الفيديو وتحويله… قد تستغرق الملفات الكبيرة عدة دقائق. أبقِ هذه الصفحة مفتوحة.', successMp3: 'تم إنشاء ملف MP3 وبدأ التنزيل.', successVideo: 'تم تحويل الفيديو وبدأ التنزيل.', UNDECODABLE_MEDIA: 'تعذر فك ترميز الملف أو تحويله. قد يكون تالفًا أو يستخدم ترميزًا غير مدعوم.', BAD_OPTIONS: 'اختر دقة صحيحة ومدة قص صالحة (النهاية بعد البداية، بحد أقصى خمس دقائق).' },
    es: { tooLarge: 'El archivo supera los 50 MB. Elige un vídeo más pequeño.', badType: 'Este tipo de archivo no es compatible. Elige MP4, MOV, WEBM, MKV, AVI, M4V, MPEG, MPG, 3GP, OGV, FLV, WMV, TS, MTS, M2TS, VOB, ASF, 3G2 o F4V.', working: 'Subiendo y convirtiendo… los vídeos grandes pueden tardar varios minutos. Mantén esta página abierta.', successMp3: 'MP3 creado. La descarga ha comenzado.', successVideo: 'Vídeo convertido. La descarga ha comenzado.', UNDECODABLE_MEDIA: 'El archivo no se pudo decodificar o convertir. Puede estar dañado o usar un códec incompatible.', BAD_OPTIONS: 'Indica una resolución y un intervalo de recorte válidos (final posterior al inicio; máximo cinco minutos).' },
    pt: { tooLarge: 'O arquivo tem mais de 50 MB. Escolha um vídeo menor.', badType: 'Este tipo de arquivo não é compatível. Escolha MP4, MOV, WEBM, MKV, AVI, M4V, MPEG, MPG, 3GP, OGV, FLV, WMV, TS, MTS, M2TS, VOB, ASF, 3G2 ou F4V.', working: 'Enviando e convertendo… vídeos grandes podem levar alguns minutos. Mantenha esta página aberta.', successMp3: 'MP3 criado. O download começou.', successVideo: 'Vídeo convertido. O download começou.' }
  });
  var formats = [['mp4', 'MP4'], ['webm', 'WEBM'], ['mov', 'MOV'], ['mkv', 'MKV'], ['avi', 'AVI'], ['m4v', 'M4V'], ['mpg', 'MPG'], ['mpeg', 'MPEG'], ['flv', 'FLV'], ['wmv', 'WMV'], ['3gp', '3GP'], ['ogv', 'OGV'], ['ts', 'TS']];
  var file = document.getElementById('videoFile');
  var button = document.getElementById('videoConvert');
  var status = document.getElementById('videoStatus');
  var note = document.getElementById('videoFileNote');
  var dropzone = document.getElementById('videoDropzone');
  var progress = document.getElementById('videoProgress');
  var format = document.getElementById('videoFormat');
  var fixedSource = root.dataset.videoSource;
  var fixedTarget = root.dataset.videoTarget;
  var chosen = null;
  var resolution = document.getElementById('videoResolution');
  var trimStart = document.getElementById('videoTrimStart');
  var trimEnd = document.getElementById('videoTrimEnd');

  if (format && !format.options.length) formats.forEach(function (f) { format.add(new Option(f[1], f[0])); });
  if (fixedTarget && format) { format.value = fixedTarget; format.disabled = true; }
  progress.style.display = 'none';

  function select(f) {
    UI.clear();
    chosen = null;
    button.disabled = true;
    status.textContent = '';
    if (!f) return;
    if ((fixedSource && !f.name.toLowerCase().endsWith('.' + fixedSource)) || !ALLOWED.test(f.name)) { UI.notify(UI.t('badType')); file.value = ''; return; }
    if (f.size > MAX_BYTES) { UI.notify(UI.t('tooLarge')); file.value = ''; return; }
    chosen = f;
    note.textContent = f.name + ' · ' + (f.size / 1048576).toFixed(1) + ' MB';
    button.disabled = false;
    UI.warmUp();
  }

  function convert() {
    if (!chosen) { UI.notify(UI.t('noFile')); return; }
    var start = trimStart ? trimStart.value.trim() : '';
    var end = trimEnd ? trimEnd.value.trim() : '';
    var valid = /^(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?$/;
    if (mode === 'video' && ((start && (!valid.test(start) || Number(start) > 3600)) ||
        (end && (!valid.test(end) || Number(end) > 3600)) ||
        (end && (Number(end) <= Number(start || 0) || Number(end) - Number(start || 0) > 300)))) {
      UI.notify(UI.t('BAD_OPTIONS')); return;
    }
    UI.clear();
    return UI.busy(button, function () {
      progress.style.display = 'block';
      status.textContent = UI.t('working');
      var data = new FormData();
      data.append('file', chosen, chosen.name);
      if (mode === 'video') {
        data.append('format', fixedTarget || format.value);
        data.append('resolution', resolution ? resolution.value : 'original');
        if (start) data.append('trimStart', start);
        if (end) data.append('trimEnd', end);
      }
      var endpoint = mode === 'mp3' ? '/convert/video-to-mp3' : '/convert/video';
      var extension = mode === 'mp3' ? '.mp3' : '.' + (fixedTarget || format.value);
      return UI.backendFetch(endpoint, { method: 'POST', body: data, UNDECODABLE_MEDIA: 'Não foi possível decodificar ou converter o arquivo. Ele pode estar danificado ou usar um codec incompatível.', BAD_OPTIONS: 'Insira uma resolução e um intervalo válidos (fim após início; máximo cinco minutos).' }, { timeoutMs: 330000, slowAfterMs: 10000, onSlow: function (msg) { status.textContent = UI.t('working') + ' ' + msg; } })
        .then(function (response) { return response.blob(); })
        .then(function (blob) {
          if (!blob.size) throw Object.assign(new Error('empty'), { userMessage: UI.t('PROCESSING_FAILED') });
          UI.download(blob, UI.safeName(chosen.name, extension, mode === 'mp3' ? 'audio' : 'video'));
          status.textContent = mode === 'mp3' ? UI.t('successMp3') : UI.t('successVideo');
        })
        .catch(function (error) {
          status.textContent = '';
          UI.notify(error.userMessage || UI.t('generic'), { retry: convert });
        })
        .finally(function () { progress.style.display = 'none'; });
    });
  }

  file.addEventListener('change', function () { select(file.files[0]); });
  ['dragenter', 'dragover'].forEach(function (name) { dropzone.addEventListener(name, function (e) { e.preventDefault(); dropzone.classList.add('is-dragging'); }); });
  ['dragleave', 'drop'].forEach(function (name) { dropzone.addEventListener(name, function (e) { e.preventDefault(); dropzone.classList.remove('is-dragging'); }); });
  dropzone.addEventListener('drop', function (e) { select(e.dataTransfer.files[0]); });
  button.addEventListener('click', convert);
  UI.warmUp();
})();
