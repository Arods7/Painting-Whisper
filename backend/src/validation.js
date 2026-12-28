export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export function fail(status, code, message) { throw new HttpError(status, code, message); }
export function text(value, max, label, required = false) {
  if (typeof value !== 'string') fail(400, 'invalid_field', label + ' باید متن باشد.');
  const clean = value.trim();
  if (clean.length > max || (required && !clean)) fail(400, 'invalid_field', label + ' را بررسی کنید.');
  return clean;
}
export function httpsUrl(value, label) {
  if (!value) return '';
  const clean = text(value, 2048, label);
  let parsed;
  try { parsed = new URL(clean); } catch { fail(400, 'invalid_url', label + ' معتبر نیست.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) fail(400, 'invalid_url', label + ' باید یک نشانی HTTPS باشد.');
  return parsed.href;
}
export function fields(input, complete = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'invalid_fields', 'اطلاعات تابلو معتبر نیست.');
  const result = {};
  const lengths = {fa:160,en:160,artist_name_fa:160,artist_en:160,year_fa:80,en_year:40,medium_fa:160,dims_fa:160,location_fa:200,nationality_fa:100,desc_fa:6000,source_name:200};
  for (const [key,max] of Object.entries(lengths)) result[key] = text(input[key] ?? '', max, key, complete && ['fa','artist_name_fa','desc_fa'].includes(key));
  result.source_url = httpsUrl(input.source_url ?? '', 'منبع');
  if (!Array.isArray(input.styles_fa) || input.styles_fa.length > 12) fail(400, 'invalid_styles', 'حداکثر ۱۲ سبک انتخاب کنید.');
  result.styles_fa = [...new Set(input.styles_fa.map(v => text(v, 80, 'سبک', true)))];
  if (!Array.isArray(input.palette) || input.palette.length > 8 || input.palette.some(v => typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v))) fail(400, 'invalid_palette', 'رنگ‌ها باید کد شش‌رقمی باشند.');
  result.palette = [...new Set(input.palette)];
  return result;
}
export function expectedRevision(value) {
  if (!Number.isSafeInteger(value) || value < 1) fail(400, 'invalid_revision', 'نسخهٔ پیش‌نویس معتبر نیست.');
  return value;
}
export function imageType(bytes) {
  const b = new Uint8Array(bytes);
  if (b[0]===255 && b[1]===216 && b[2]===255) return 'image/jpeg';
  if ([137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)) return 'image/png';
  if (b.length>=12 && String.fromCharCode(...b.slice(0,4))==='RIFF' && String.fromCharCode(...b.slice(8,12))==='WEBP') return 'image/webp';
  fail(422, 'invalid_image', 'قالب تصویر پشتیبانی نمی‌شود.');
}
export async function boundedBytes(response, max) {
  const size = Number(response.headers.get('content-length'));
  if (size > max) fail(413, 'too_large', 'اندازهٔ فایل بیش از حد مجاز است.');
  if (!response.body) fail(400, 'empty_body', 'محتوا دریافت نشد.');
  const reader = response.body.getReader(), chunks = []; let length = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      length += part.value.byteLength;
      if (length > max) { await reader.cancel(); fail(413, 'too_large', 'اندازهٔ فایل بیش از حد مجاز است.'); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const result = new Uint8Array(length); let offset = 0;
  for (const part of chunks) { result.set(part,offset); offset += part.length; }
  return result.buffer;
}
export async function jsonBody(request) {
  if (!(request.headers.get('content-type')||'').includes('application/json')) fail(415,'json_required','بدنهٔ JSON لازم است.');
  const bytes = await boundedBytes(request, 128000);
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { fail(400,'invalid_json','JSON معتبر نیست.'); }
}
