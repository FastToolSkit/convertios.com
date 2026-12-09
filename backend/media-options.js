'use strict';
// Parse only finite, bounded, decimal seconds. Never send arbitrary user strings to FFmpeg.
function seconds(value, optional) {
  if ((value === undefined || value === null || value === '') && optional) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const raw = String(value);
  if (!/^(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?$/.test(raw)) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 3600 ? parsed : undefined;
}
const RESOLUTIONS = Object.freeze({
  '1080p': [1920,1080],
  '720p': [1280,720],
  '480p': [854,480]
});
function videoOptions(body) {
  const resolution=body?.resolution || 'original';
  if (resolution !== 'original' && !Object.hasOwn(RESOLUTIONS,resolution)) return null;
  const start=seconds(body?.trimStart ?? '',true);
  const end=seconds(body?.trimEnd ?? '',true);
  if (start === undefined || end === undefined) return null;
  const startSec=start ?? 0;
  if (end !== null && (end <= startSec || end - startSec > 300)) return null;
  const before=startSec>0?['-ss',String(startSec)]:[];
  const after=end===null?[]:['-t',String(Number((end-startSec).toFixed(2)))];
  const dims=RESOLUTIONS[resolution];
  // Landscape and square videos fit the preset box (e.g. 1920x1080); portrait videos fit the same box
  // turned upright (1080x1920). FFmpeg auto-rotation runs first, so iw/ih are the displayed size. Never upscales.
  const [long,short]=dims||[];
  const scale=dims?["-vf", "scale=w='if(gt(ih,iw),min(iw,"+short+"),min(iw,"+long+"))':h='if(gt(ih,iw),min(ih,"+long+"),min(ih,"+short+"))':force_original_aspect_ratio=decrease:force_divisible_by=2"]: [];
  return {start:startSec,before,after,scale};
}
function audioBitrateOptions(body,format) {
  if(body?.bitrate === undefined || body?.bitrate === null || body?.bitrate === '') return {bitrate:null};
  if(format !== 'mp3' && format !== 'm4a') return null;
  const bitrate=String(body.bitrate);
  if(!['128','192','256','320'].includes(bitrate)) return null;
  return {bitrate};
}
module.exports={videoOptions,audioBitrateOptions};
