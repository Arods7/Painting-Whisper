import {HttpError,fail,fields,expectedRevision,imageType,boundedBytes,jsonBody} from './validation.js';

const MAX_IMAGE = 1000000;
const POST_ID = /^tg_[a-z0-9_]{1,100}$/;
const MEDIA_ID = /^[a-f0-9]{64}$/;
const json = (value,status=200) => new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const now = () => new Date().toISOString();
const stmt = (env,sql,...args) => env.DB.prepare(sql).bind(...args);
async function sameSecret(supplied,expected) {
  if (typeof expected!=='string' || expected.length<32 || expected.length>256 || typeof supplied!=='string' || supplied.length>256) return false;
  const enc=new TextEncoder();
  const [a,b]=await Promise.all([supplied,expected].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
  const left=new Uint8Array(a),right=new Uint8Array(b);let difference=0;
  for(let n=0;n<left.length;n++) difference |= left[n]^right[n];
  return difference===0;
}
async function admin(request,env) {
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length<32) fail(503,'not_configured','ورود مدیر هنوز تنظیم نشده است.');
  const origin=request.headers.get('origin');
  if (origin && origin!==new URL(request.url).origin) fail(403,'origin_denied','این درخواست مجاز نیست.');
  const supplied=(request.headers.get('authorization')||'').replace(/^Bearer /,'');
  if (!await sameSecret(supplied,env.ADMIN_TOKEN)) fail(401,'unauthorized','کلید مدیریت معتبر نیست.');
}
function channelId(env) {
  const id=String(env.TELEGRAM_CHANNEL_ID||'');
  if (!/^-100\d{5,16}$/.test(id)) fail(503,'channel_not_configured','شناسهٔ عددی کانال تنظیم نشده است.');
  return id;
}
function messageUrl(env,messageId) {
  const name=String(env.TELEGRAM_CHANNEL_USERNAME||'');
  if (/^[A-Za-z0-9_]{5,32}$/.test(name)) return 'https://t.me/'+name+'/'+messageId;
  return 'https://t.me/c/'+channelId(env).slice(4)+'/'+messageId;
}
// Manual redirects are supported by the pinned Workers runtime; non-2xx
// responses are rejected below, so credentials never follow a redirect.
async function telegram(env,method,body) {
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN||'')) fail(503,'bot_not_configured','ربات تلگرام تنظیم نشده است.');
  let response;
  try {response=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(12000)});} catch {fail(502,'telegram_unavailable','ارتباط با تلگرام برقرار نشد.');}
  if (!response.ok) fail(502,'telegram_unavailable','تلگرام پاسخ مناسبی نداد.');
  let data;try {data=await response.json();} catch {fail(502,'telegram_unavailable','پاسخ تلگرام معتبر نبود.');}
  if (!data.ok) fail(502,'telegram_rejected','تلگرام درخواست را نپذیرفت؛ تنظیمات ربات و کانال را بررسی کنید.');
  return data.result;
}
async function downloadPhoto(env,photo) {
  if (typeof photo.file_id!=='string' || photo.file_id.length>1024) fail(422,'invalid_photo','تصویر معتبر نیست.');
  const file=await telegram(env,'getFile',{file_id:photo.file_id});
  if (typeof file.file_path!=='string' || !/^[a-zA-Z0-9_./-]+$/.test(file.file_path) || file.file_path.includes('..') || file.file_path.startsWith('/')) fail(502,'invalid_file','مسیر تصویر معتبر نیست.');
  if (file.file_size>MAX_IMAGE) fail(413,'too_large','نسخهٔ کوچک‌تری از تصویر لازم است.');
  let response;
  try {response=await fetch('https://api.telegram.org/file/bot'+env.TELEGRAM_BOT_TOKEN+'/'+file.file_path,{redirect:'manual',signal:AbortSignal.timeout(12000)});} catch {fail(502,'telegram_unavailable','دریافت تصویر از تلگرام ممکن نشد.');}
  if(!response.ok) fail(502,'telegram_unavailable','تصویر تلگرام دریافت نشد.');
  const bytes=await boundedBytes(response,MAX_IMAGE);
  return {bytes,contentType:imageType(bytes)};
}
function photoChoices(message) {
  if (Array.isArray(message.photo)) return message.photo.filter(p=>p && typeof p==='object' && (!p.file_size || p.file_size<=MAX_IMAGE)).sort((a,b)=>(b.width*b.height)-(a.width*a.height));
  const d=message.document;
  if (d && /^image\/(jpeg|png|webp)$/.test(d.mime_type||'')) {
    if (d.file_size && d.file_size<=MAX_IMAGE) return [{...d,width:d.thumbnail?.width||0,height:d.thumbnail?.height||0}];
    if(d.thumbnail) return [d.thumbnail];
  }
  return [];
}
async function importUpdate(update,env) {
  if (!update || !Number.isSafeInteger(update.update_id) || update.update_id<0) fail(400,'invalid_update','رویداد معتبر نیست.');
  const message=update.channel_post||update.edited_channel_post;
  if(!message || message.chat?.type!=='channel' || String(message.chat.id)!==channelId(env)) return {ok:true,ignored:true};
  if(!Number.isSafeInteger(message.message_id) || message.message_id<1 || !Number.isSafeInteger(message.date)) fail(400,'invalid_message','شناسهٔ پست معتبر نیست.');
  if(await stmt(env,'SELECT update_id FROM processed_updates WHERE update_id=?',update.update_id).first()) return {ok:true,duplicate:true};
  const existing=await stmt(env,'SELECT update_id,post_id FROM telegram_messages WHERE channel_id=? AND message_id=?',channelId(env),message.message_id).first();
  if(existing && existing.update_id>=update.update_id) return {ok:true,ignored:true};
  const choices=photoChoices(message);
  if(!choices.length) return {ok:true,ignored:true};
  let photo,image;
  for (const candidate of choices) {
    try {image=await downloadPhoto(env,candidate);photo=candidate;break;} catch(error) {if(!(error instanceof HttpError) || error.status!==413) throw error;}
  }
  if(!image) fail(422,'image_unavailable','نسخهٔ مناسب تصویر دریافت نشد.');
  const group=message.media_group_id;
  if(group!==undefined && (typeof group!=='string' || !/^\d{1,40}$/.test(group))) fail(400,'invalid_album','شناسهٔ آلبوم معتبر نیست.');
  const postId=existing?.post_id||'tg_'+channelId(env).slice(1)+'_'+(group?'a_'+group:'m_'+message.message_id);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(channelId(env)+':'+message.message_id+':'+update.update_id+':'+photo.file_id));
  const mediaKey=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  const time=now(),caption=typeof message.caption==='string'?message.caption.slice(0,6000):'';
  const guard='NOT EXISTS(SELECT 1 FROM processed_updates WHERE update_id=?) AND NOT EXISTS(SELECT 1 FROM telegram_messages WHERE channel_id=? AND message_id=? AND update_id>=?)';
  const guardArgs=[update.update_id,channelId(env),message.message_id,update.update_id];
  await env.DB.batch([
    stmt(env,`INSERT INTO posts(id,created_at,updated_at) SELECT ?,?,? WHERE ${guard} ON CONFLICT(id) DO UPDATE SET revision=posts.revision+1,needs_review=1,updated_at=excluded.updated_at`,postId,time,time,...guardArgs),
    stmt(env,`INSERT INTO media(storage_key,post_id,bytes,content_type,created_at) SELECT ?,?,?,?,? WHERE ${guard} ON CONFLICT(storage_key) DO NOTHING`,mediaKey,postId,image.bytes,image.contentType,time,...guardArgs),
    stmt(env,`INSERT INTO telegram_messages(channel_id,message_id,post_id,update_id,caption,file_id,media_key,width,height,sent_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${guard} ON CONFLICT(channel_id,message_id) DO UPDATE SET update_id=excluded.update_id,caption=excluded.caption,file_id=excluded.file_id,media_key=excluded.media_key,width=excluded.width,height=excluded.height,sent_at=excluded.sent_at WHERE excluded.update_id>telegram_messages.update_id`,channelId(env),message.message_id,postId,update.update_id,caption,photo.file_id,mediaKey,photo.width||0,photo.height||0,message.date,...guardArgs),
    stmt(env,'INSERT INTO processed_updates(update_id,received_at) VALUES(?,?) ON CONFLICT(update_id) DO NOTHING',update.update_id,time)
  ]);
  return {ok:true};
}
async function adminPost(env,id) {
  const post=await stmt(env,'SELECT * FROM posts WHERE id=?',id).first();
  if(!post) fail(404,'not_found','پیش‌نویس پیدا نشد.');
  const messages=(await stmt(env,'SELECT message_id,caption,media_key,width,height FROM telegram_messages WHERE post_id=? ORDER BY message_id',id).all()).results;
  const caption=messages.find(m=>m.caption.trim())?.caption||'';
  const lines=caption.split('\n').map(s=>s.trim()).filter(Boolean);
  const initial={fa:lines[0]?.length<=160?lines[0]:'',desc_fa:lines[0]?.length<=160?lines.slice(1).join('\n'):caption,artist_name_fa:'',en:'',artist_en:'',year_fa:'',en_year:'',medium_fa:'',dims_fa:'',location_fa:'',nationality_fa:'',styles_fa:[],palette:[],source_name:post.origin==='manual'?'':'کانال Painting Whisper',source_url:messages.length?messageUrl(env,messages[0].message_id):''};
  const images=post.origin==='manual'?JSON.parse(post.draft_image_keys).map(key=>({key,width:0,height:0})):messages.map(m=>({key:m.media_key,width:m.width,height:m.height}));
  return {id:post.id,origin:post.origin,status:post.status,revision:post.revision,needs_review:!!post.needs_review,created_at:post.created_at,updated_at:post.updated_at,published_at:post.published_at,fields:post.reviewed_json?JSON.parse(post.reviewed_json):initial,source_caption:caption,source_url:messages.length?messageUrl(env,messages[0].message_id):'',images};
}
function publicRecord(post,origin,env) {
  const saved=JSON.parse(post.published_json);
  const images=saved.image_keys.map(key=>origin+'/api/media/'+key);
  return {...saved.fields,key:post.id,artist_fa:saved.fields.artist_name_fa,source_kind:saved.origin==='manual'?'manual':'telegram',published_at:post.published_at,image_file:images[0],thumb_file:images[0],images,style_sources:[],permalink:env.SITE_ORIGIN+'/channel.html?id='+encodeURIComponent(post.id)};
}
function cursorOf(post) {return btoa(JSON.stringify([post.published_at,post.id]));}
function parseCursor(value) {
  if(!value) return null;
  if(value.length>300) fail(400,'invalid_cursor','نشانی صفحه معتبر نیست.');
  let result;try {result=JSON.parse(atob(value));} catch {fail(400,'invalid_cursor','نشانی صفحه معتبر نیست.');}
  if(!Array.isArray(result)||result.length!==2||typeof result[0]!=='string'||!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(result[0])||!POST_ID.test(result[1])) fail(400,'invalid_cursor','نشانی صفحه معتبر نیست.');
  return result;
}
async function publicList(url,env) {
  const limit=Number(url.searchParams.get('limit')||100);
  if(!Number.isInteger(limit)||limit<1||limit>100) fail(400,'invalid_limit','تعداد نتایج معتبر نیست.');
  const cursor=parseCursor(url.searchParams.get('cursor'));
  const where=cursor?' AND (published_at<? OR (published_at=? AND id<?))':'';
  const args=cursor?[cursor[0],cursor[0],cursor[1],limit+1]:[limit+1];
  const rows=(await stmt(env,"SELECT id,published_json,published_at FROM posts WHERE status='published' AND published_json IS NOT NULL"+where+' ORDER BY published_at DESC,id DESC LIMIT ?',...args).all()).results;
  const hasMore=rows.length>limit,items=rows.slice(0,limit);
  return json({items:items.map(p=>publicRecord(p,url.origin,env)),next_cursor:hasMore?cursorOf(items.at(-1)):null});
}
async function publish(env,id,revision) {
  const post=await adminPost(env,id);
  if(post.status==='archived') fail(409,'archived','ابتدا پیش‌نویس را از بایگانی برگردانید.');
  if(post.revision!==revision) fail(409,'stale_revision','پست تغییر کرده است؛ نسخهٔ تازه را دوباره بررسی کنید.');
  const approved=fields(post.fields,true);
  if(!post.images.length) fail(422,'image_required','تصویری برای انتشار وجود ندارد.');
  const snapshot=JSON.stringify({origin:post.origin,fields:approved,image_keys:post.images.map(m=>m.key)});
  const result=await stmt(env,"UPDATE posts SET status='published',published_json=?,reviewed_json=?,needs_review=0,published_at=COALESCE(published_at,?),updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND status!='archived'",snapshot,JSON.stringify(approved),now(),now(),id,revision).run();
  if(!result.meta.changes) fail(409,'stale_revision','پست تغییر کرده است؛ نسخهٔ تازه را دوباره بررسی کنید.');
  return json(await adminPost(env,id));
}
async function media(request,url,env,isAdmin) {
  const key=url.pathname.split('/').at(-1);
  if(!MEDIA_ID.test(key)) fail(404,'not_found','تصویر پیدا نشد.');
  const row=await stmt(env,isAdmin?'SELECT bytes,content_type FROM media WHERE storage_key=?':"SELECT m.bytes,m.content_type FROM media m WHERE m.storage_key=? AND EXISTS(SELECT 1 FROM posts p,json_each(p.published_json,'$.image_keys') AS image WHERE p.id=m.post_id AND p.status='published' AND image.value=m.storage_key)",key).first();
  if(!row) fail(404,'not_found','تصویر پیدا نشد.');
  const bytes=new Uint8Array(row.bytes);
  return new Response(request.method==='HEAD'?null:bytes,{headers:{'content-type':row.content_type,'content-length':String(bytes.byteLength),'cache-control':isAdmin?'no-store':'public, max-age=60, must-revalidate','content-disposition':'inline'}});
}
async function webhookStatus(env) {
  const hook=await telegram(env,'getWebhookInfo',{});
  return {url:hook.url||'',pending:hook.pending_update_count||0,has_error:!!hook.last_error_message};
}
async function route(request,env) {
  const url=new URL(request.url),path=url.pathname,method=request.method;
  if(path==='/') return Response.redirect(url.origin+'/admin/',302);
  if(path==='/admin') return Response.redirect(url.origin+'/admin/',302);
  if(path.startsWith('/admin/')) {
    if(!['GET','HEAD'].includes(method)) fail(405,'method_not_allowed','این روش مجاز نیست.');
    return env.ASSETS.fetch(request);
  }
  if(path==='/api/health' && method==='GET') {
    if(!env.DB) fail(503,'not_configured','پایگاه داده تنظیم نشده است.');
    await env.DB.prepare('SELECT 1').first();return json({ok:true});
  }
  if(path==='/api/telegram/webhook' && method==='POST') {
    if(!await sameSecret(request.headers.get('x-telegram-bot-api-secret-token'),env.TELEGRAM_WEBHOOK_SECRET)) fail(403,'invalid_webhook','رویداد مجاز نیست.');
    return json(await importUpdate(await jsonBody(request),env));
  }
  if(path.startsWith('/api/admin/')) {
    await admin(request,env);
    if(path==='/api/admin/session' && method==='GET') return json({ok:true});
    if(path==='/api/admin/telegram/resolve' && method==='GET') {
      const username=String(env.TELEGRAM_CHANNEL_USERNAME||'');
      if(!/^[A-Za-z0-9_]{5,32}$/.test(username)) fail(503,'channel_not_configured','نام کاربری کانال تنظیم نشده است.');
      const bot=await telegram(env,'getMe',{});
      const chat=await telegram(env,'getChat',{chat_id:'@'+username});
      const id=String(chat.id);
      if(chat.type!=='channel' || !/^-100\d{5,16}$/.test(id)) fail(409,'invalid_channel','این نشانی یک کانال معتبر نیست.');
      if(env.TELEGRAM_CHANNEL_ID && id!==String(env.TELEGRAM_CHANNEL_ID)) fail(409,'channel_mismatch','نام کاربری با شناسهٔ کانال تنظیم‌شده مطابقت ندارد.');
      const membership=await telegram(env,'getChatMember',{chat_id:id,user_id:bot.id});
      return json({channel_id:id,channel_username:chat.username||username,bot_username:bot.username||'',bot_is_admin:['administrator','creator'].includes(membership.status)});
    }
    if(path==='/api/admin/telegram' && method==='GET') {
      const hook=await webhookStatus(env);
      return json({channel_id:channelId(env),channel_username:env.TELEGRAM_CHANNEL_USERNAME,webhook_installed:hook.url===url.origin+'/api/telegram/webhook',has_other_webhook:!!hook.url&&hook.url!==url.origin+'/api/telegram/webhook',pending:hook.pending,has_error:hook.has_error});
    }
    if(path==='/api/admin/telegram/setup' && method==='POST') {
      const body=await jsonBody(request),hook=await webhookStatus(env),target=url.origin+'/api/telegram/webhook';
      channelId(env);
      if(hook.url && hook.url!==target && body.replace_existing!==true) fail(409,'existing_webhook','این ربات به سرویس دیگری وصل است؛ برای جایگزینی باید صریحاً تأیید کنید.');
      if(!/^[A-Za-z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET||'')) fail(503,'not_configured','رمز وبهوک تنظیم نشده است.');
      const bot=await telegram(env,'getMe',{});
      const membership=await telegram(env,'getChatMember',{chat_id:channelId(env),user_id:bot.id});
      if(!['administrator','creator'].includes(membership.status)) fail(409,'bot_not_admin','ربات باید مدیر کانال باشد.');
      await telegram(env,'setWebhook',{url:target,secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['channel_post','edited_channel_post'],drop_pending_updates:false});
      return json({ok:true});
    }
    if(path.startsWith('/api/admin/media/') && ['GET','HEAD'].includes(method)) return media(request,url,env,true);
    if(path==='/api/admin/posts' && method==='POST') {
      const body=await jsonBody(request);
      if(!/^tg_manual_[a-f0-9]{32}$/.test(body.id||'')) fail(400,'invalid_id','شناسهٔ پیش‌نویس معتبر نیست.');
      const approved=fields(body.fields),time=now();
      await stmt(env,"INSERT INTO posts(id,origin,reviewed_json,created_at,updated_at) VALUES(?,'manual',?,?,?) ON CONFLICT(id) DO NOTHING",body.id,JSON.stringify(approved),time,time).run();
      return json(await adminPost(env,body.id));
    }
    const imageRoute=path.match(/^\/api\/admin\/posts\/(tg_manual_[a-f0-9]{32})\/images(?:\/([a-f0-9]{64}))?$/);
    if(imageRoute) {
      const [,id,key]=imageRoute,revision=expectedRevision(Number(request.headers.get('if-match')));
      const guard="id=? AND revision=? AND origin='manual' AND status!='archived'";
      if(method==='POST' && !key) {
        if(!/^image\/(jpeg|png|webp)$/.test(request.headers.get('content-type')||'')) fail(415,'invalid_image','تصویر JPG، PNG یا WebP انتخاب کنید.');
        const bytes=await boundedBytes(request,MAX_IMAGE),contentType=imageType(bytes);
        const digest=await crypto.subtle.digest('SHA-256',bytes);
        const salted=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')));
        const mediaKey=Array.from(new Uint8Array(salted),n=>n.toString(16).padStart(2,'0')).join(''),time=now();
        const where=guard+" AND json_array_length(draft_image_keys)<8 AND NOT EXISTS(SELECT 1 FROM json_each(draft_image_keys) WHERE value=?)";
        const result=await env.DB.batch([
          stmt(env,"INSERT INTO media(storage_key,post_id,bytes,content_type,created_at) SELECT ?,?,?,?,? FROM posts WHERE "+where+" ON CONFLICT(storage_key) DO NOTHING",mediaKey,id,bytes,contentType,time,id,revision,mediaKey),
          stmt(env,"UPDATE posts SET draft_image_keys=json_insert(draft_image_keys,'$[#]',?),revision=revision+1,needs_review=1,updated_at=? WHERE "+where,mediaKey,time,id,revision,mediaKey)
        ]);
        if(!result[1].meta.changes) fail(409,'image_conflict','نسخه تغییر کرده، تصویر تکراری است یا سقف ۸ تصویر پر شده؛ پست را تازه‌سازی کنید.');
        return json(await adminPost(env,id));
      }
      if(method==='DELETE' && key) {
        const result=await stmt(env,"UPDATE posts SET draft_image_keys=(SELECT json_group_array(value) FROM json_each(posts.draft_image_keys) WHERE value!=?),revision=revision+1,needs_review=1,updated_at=? WHERE "+guard+" AND EXISTS(SELECT 1 FROM json_each(draft_image_keys) WHERE value=?)",key,now(),id,revision,key).run();
        if(!result.meta.changes) fail(409,'stale_revision','نسخه یا تصویر تغییر کرده است؛ پست را تازه‌سازی کنید.');
        return json(await adminPost(env,id));
      }
      fail(405,'method_not_allowed','این روش مجاز نیست.');
    }
    if(path==='/api/admin/posts' && method==='GET') {
      const status=url.searchParams.get('status')||'draft';
      if(!['draft','published','archived','review'].includes(status)) fail(400,'invalid_status','وضعیت معتبر نیست.');
      const page=Number(url.searchParams.get('page')||1);if(!Number.isInteger(page)||page<1||page>10000) fail(400,'invalid_page','شمارهٔ صفحه معتبر نیست.');
      const where=status==='review'?"status!='archived' AND needs_review=1":'status=?';
      const args=status==='review'?[]:[status];
      const rows=(await stmt(env,"SELECT id,origin,status,revision,needs_review,created_at,updated_at,published_at,COALESCE(json_extract(reviewed_json,'$.fa'),(SELECT substr(caption,1,160) FROM telegram_messages WHERE post_id=posts.id AND caption!='' ORDER BY message_id LIMIT 1),'پست بدون عنوان') AS title FROM posts WHERE "+where+' ORDER BY updated_at DESC,id LIMIT 31 OFFSET ?',...args,(page-1)*30).all()).results;
      return json({items:rows.slice(0,30),has_more:rows.length>30});
    }
    const match=path.match(/^\/api\/admin\/posts\/(tg_[a-z0-9_]{1,100})(?:\/(publish|unpublish|archive|restore))?$/);
    if(match) {
      const [,id,action]=match;
      if(!action && method==='GET') return json(await adminPost(env,id));
      if(!action && method==='PATCH') {
        const body=await jsonBody(request),revision=expectedRevision(body.expected_revision),approved=fields(body.fields);
        const result=await stmt(env,"UPDATE posts SET reviewed_json=?,revision=revision+1,needs_review=1,updated_at=? WHERE id=? AND revision=? AND status!='archived'",JSON.stringify(approved),now(),id,revision).run();
        if(!result.meta.changes) fail(409,'stale_revision','نسخه تغییر کرده یا بایگانی شده است؛ دوباره بارگذاری کنید.');
        return json(await adminPost(env,id));
      }
      if(action && method==='POST') {
        const body=await jsonBody(request),revision=expectedRevision(body.expected_revision);
        if(action==='publish') return publish(env,id,revision);
        const status={archive:'archived',unpublish:'draft',restore:'draft'}[action];
        const prior=action==='restore'?"status='archived'":action==='unpublish'?"status='published'":"status!='archived'";
        const result=await stmt(env,'UPDATE posts SET status=?,revision=revision+1,needs_review=1,updated_at=? WHERE id=? AND revision=? AND '+prior,status,now(),id,revision).run();
        if(!result.meta.changes) fail(409,'stale_revision','وضعیت یا نسخهٔ پست تغییر کرده است.');
        return json(await adminPost(env,id));
      }
    }
    fail(404,'not_found','مسیر پیدا نشد.');
  }
  if(path==='/api/artworks' && method==='GET') return publicList(url,env);
  const match=path.match(/^\/api\/artworks\/(tg_[a-z0-9_]{1,100})$/);
  if(match && method==='GET') {
    const post=await stmt(env,"SELECT id,published_json,published_at FROM posts WHERE id=? AND status='published' AND published_json IS NOT NULL",match[1]).first();
    if(!post) fail(404,'not_found','این تابلو منتشر نشده یا از انتشار خارج شده است.');
    return json(publicRecord(post,url.origin,env));
  }
  if(path.startsWith('/api/media/') && ['GET','HEAD'].includes(method)) return media(request,url,env,false);
  if(method==='OPTIONS' && (path==='/api/artworks'||path.startsWith('/api/artworks/'))) return new Response(null,{status:204});
  fail(404,'not_found','مسیر پیدا نشد.');
}
export default {
  async fetch(request,env) {
    let response;
    try {response=await route(request,env);} catch(error) {
      if(error instanceof HttpError) response=json({error:error.code,message:error.message},error.status);
      else response=json({error:'internal_error',message:'خطای موقتی پیش آمد؛ دوباره امتحان کنید.'},500);
    }
    const headers=new Headers(response.headers);
    headers.set('x-content-type-options','nosniff');headers.set('referrer-policy','no-referrer');headers.set('x-frame-options','DENY');
    const path=new URL(request.url).pathname;
    if(path.startsWith('/admin/')) {
      headers.set('cache-control','no-store');
      headers.set('content-security-policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    }
    const origin=request.headers.get('origin');
    if(origin===env.SITE_ORIGIN && (path==='/api/artworks'||path.startsWith('/api/artworks/'))) {
      headers.set('access-control-allow-origin',origin);headers.set('access-control-allow-methods','GET, OPTIONS');headers.set('vary','Origin');
    }
    return new Response(response.body,{status:response.status,headers});
  }
};
