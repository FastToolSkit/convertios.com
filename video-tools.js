/* Convertios Video to MP3 and Video Converter (all languages). Uses the Convertios server. */
(function () {
  'use strict';
  var root = document.body;
  var mode = root.dataset.videoMode;
  if (!mode) return;
  var UI = window.ConvertiosUI;
  var MAX_BYTES = 50 * 1024 * 1024;
  var ALLOWED = /\.(mp4|mov|webm|mkv|avi|m4v|mpeg|mpg|3gp|ogv|flv|wmv|ts|mts|m2ts|vob|asf|3g2|f4v)$/i;
  var STRINGS = {
    en: { tooLarge: 'The file is larger than 50 MiB. Please choose a smaller video.', badType: 'This file type is not supported. Choose MP4, MOV, WEBM, MKV, AVI, M4V, MPEG, MPG, 3GP, OGV, FLV, WMV, TS, MTS, M2TS, VOB, ASF, 3G2 or F4V.', badTypeFixed: 'This page converts {format} files only. For other video formats, use the Video Converter.', working: 'Uploading and converting… larger videos can take several minutes. Keep this page open.', successMp3: 'MP3 created. Your download has started.', successVideo: 'Video converted. Your download has started.', UNDECODABLE_MEDIA: 'The media file could not be decoded or converted. It may be damaged or use an unsupported codec.', BAD_OPTIONS: 'Enter a valid resolution and trim interval (end after start, maximum five minutes).', TRIM_OUT_OF_RANGE: 'The start time is at or after the end of the video. Choose a start time within the video’s length.', emptyVideo: 'The conversion produced no playable video. The file may not contain a usable video track.', emptyAudio: 'No playable audio was produced. The video may not contain a usable audio track.' },
    ar: { tooLarge: 'حجم الملف أكبر من 50 ميبيبايت. يُرجى اختيار فيديو أصغر.', badType: 'نوع هذا الملف غير مدعوم. اختر MP4 أو MOV أو WEBM أو MKV أو AVI أو M4V أو MPEG أو MPG أو 3GP أو OGV أو FLV أو WMV أو TS أو MTS أو M2TS أو VOB أو ASF أو 3G2 أو F4V.', badTypeFixed: 'تحوّل هذه الصفحة ملفات {format} فقط. لتحويل صيغ الفيديو الأخرى استخدم محول الفيديو.', working: 'جارٍ رفع الفيديو وتحويله… قد تستغرق الملفات الكبيرة عدة دقائق. أبقِ هذه الصفحة مفتوحة.', successMp3: 'تم إنشاء ملف MP3 وبدأ التنزيل.', successVideo: 'تم تحويل الفيديو وبدأ التنزيل.', UNDECODABLE_MEDIA: 'تعذر فك ترميز الملف أو تحويله. قد يكون تالفًا أو يستخدم ترميزًا غير مدعوم.', BAD_OPTIONS: 'اختر دقة صحيحة ومدة قص صالحة (النهاية بعد البداية، بحد أقصى خمس دقائق).', TRIM_OUT_OF_RANGE: 'وقت البداية عند نهاية الفيديو أو بعدها. اختر وقت بداية ضمن مدة الفيديو.', emptyVideo: 'لم ينتج التحويل فيديو قابلًا للتشغيل. قد لا يحتوي الملف على مسار فيديو صالح.', emptyAudio: 'لم يُنتَج صوت قابل للتشغيل. قد لا يحتوي الفيديو على مسار صوتي صالح.' },
    es: { tooLarge: 'El archivo supera los 50 MiB. Elige un vídeo más pequeño.', badType: 'Este tipo de archivo no es compatible. Elige MP4, MOV, WEBM, MKV, AVI, M4V, MPEG, MPG, 3GP, OGV, FLV, WMV, TS, MTS, M2TS, VOB, ASF, 3G2 o F4V.', badTypeFixed: 'Esta página solo convierte archivos {format}. Para otros formatos de vídeo, usa el Convertidor de vídeo.', working: 'Subiendo y convirtiendo… los vídeos grandes pueden tardar varios minutos. Mantén esta página abierta.', successMp3: 'MP3 creado. La descarga ha comenzado.', successVideo: 'Vídeo convertido. La descarga ha comenzado.', UNDECODABLE_MEDIA: 'El archivo no se pudo decodificar o convertir. Puede estar dañado o usar un códec incompatible.', BAD_OPTIONS: 'Indica una resolución y un intervalo de recorte válidos (final posterior al inicio; máximo cinco minutos).', TRIM_OUT_OF_RANGE: 'El inicio está en el final del vídeo o después. Elige un inicio dentro de la duración del vídeo.', emptyVideo: 'La conversión no generó un vídeo reproducible. Puede que el archivo no tenga una pista de vídeo utilizable.', emptyAudio: 'No se generó audio reproducible. Puede que el vídeo no tenga una pista de audio utilizable.' },
    pt: { tooLarge: 'O arquivo tem mais de 50 MiB. Escolha um vídeo menor.', badType: 'Este tipo de arquivo não é compatível. Escolha MP4, MOV, WEBM, MKV, AVI, M4V, MPEG, MPG, 3GP, OGV, FLV, WMV, TS, MTS, M2TS, VOB, ASF, 3G2 ou F4V.', badTypeFixed: 'Esta página converte apenas arquivos {format}. Para outros formatos de vídeo, use o Conversor de vídeo.', working: 'Enviando e convertendo… vídeos grandes podem levar alguns minutos. Mantenha esta página aberta.', successMp3: 'MP3 criado. O download começou.', successVideo: 'Vídeo convertido. O download começou.', UNDECODABLE_MEDIA: 'Não foi possível decodificar ou converter o arquivo. Ele pode estar danificado ou usar um codec incompatível.', BAD_OPTIONS: 'Escolha uma resolução e um intervalo de corte válidos (fim depois do início; máximo de cinco minutos).', TRIM_OUT_OF_RANGE: 'O início está no fim do vídeo ou depois dele. Escolha um início dentro da duração do vídeo.', emptyVideo: 'A conversão não gerou um vídeo reproduzível. O arquivo pode não ter uma faixa de vídeo utilizável.', emptyAudio: 'Nenhum áudio reproduzível foi gerado. O vídeo pode não ter uma faixa de áudio utilizável.' }
  };
  // The server's EMPTY_OUTPUT code means "no video" on video pages and "no audio" on Video to MP3.
  Object.keys(STRINGS).forEach(function (code) { STRINGS[code].EMPTY_OUTPUT = STRINGS[code][mode === 'mp3' ? 'emptyAudio' : 'emptyVideo']; });
  UI.extend(STRINGS);
  // Retrying the same file only helps when the failure was temporary; other errors need a different file or setting.
  var RETRYABLE = /^(NETWORK|TIMEOUT|BUSY|RATE_LIMITED|HTTP_50[234])$/;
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
  // Only fixed event names, tool identifiers and bounded error codes leave the page.
  function trackConversion(stage, code) {
    if (typeof window.gtag !== 'function') return;
    var known = ['NETWORK', 'TIMEOUT', 'BUSY', 'RATE_LIMITED', 'BAD_OPTIONS', 'TRIM_OUT_OF_RANGE', 'UNDECODABLE_MEDIA', 'EMPTY_OUTPUT', 'FILE_TOO_LARGE',
      'UNSUPPORTED_FORMAT', 'UNSUPPORTED_OUTPUT', 'NO_FILE', 'INVALID_UPLOAD', 'PROCESSING_FAILED', 'PROCESSING_TIMEOUT'];
    window.gtag('event', 'tool_conversion_' + stage, {
      tool_id: mode === 'mp3' ? 'video-to-mp3' : 'video-converter',
      page_language: document.documentElement.lang,
      ...(code ? { error_code: known.indexOf(code) >= 0 ? code : 'OTHER' } : {})
    });
  }

  if (format && !format.options.length) formats.forEach(function (f) { format.add(new Option(f[1], f[0])); });
  if (fixedTarget && format) { format.value = fixedTarget; format.disabled = true; }
  progress.style.display = 'none';
  var defaultNote = note.textContent;

  function reject(message) {
    UI.notify(message);
    file.value = '';
  }

  function select(f) {
    UI.clear();
    chosen = null;
    button.disabled = true;
    status.textContent = '';
    note.textContent = defaultNote;
    if (!f) return;
    if (fixedSource && !f.name.toLowerCase().endsWith('.' + fixedSource)) { reject(UI.t('badTypeFixed').replace('{format}', fixedSource.toUpperCase())); return; }
    if (!ALLOWED.test(f.name)) { reject(UI.t('badType')); return; }
    if (f.size > MAX_BYTES) { reject(UI.t('tooLarge')); return; }
    chosen = f;
    note.textContent = f.name + ' · ' + (f.size / 1048576).toFixed(1) + ' MiB';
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
    trackConversion('attempt');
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
      return UI.backendFetch(endpoint, { method: 'POST', body: data }, { timeoutMs: 330000, slowAfterMs: 10000, onSlow: function (msg) { status.textContent = UI.t('working') + ' ' + msg; } })
        .then(function (response) { return response.blob(); })
        .then(function (blob) {
          if (!blob.size) throw Object.assign(new Error('empty'), { userMessage: UI.t('PROCESSING_FAILED') });
          UI.download(blob, UI.safeName(chosen.name, extension, mode === 'mp3' ? 'audio' : 'video'));
          status.textContent = mode === 'mp3' ? UI.t('successMp3') : UI.t('successVideo');
          trackConversion('success');
        })
        .catch(function (error) {
          status.textContent = '';
          trackConversion('failure', error.code || 'OTHER');
          UI.notify(error.userMessage || UI.t('generic'), RETRYABLE.test(error.code || '') ? { retry: convert } : {});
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
