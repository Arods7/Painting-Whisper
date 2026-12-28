import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SqliteD1} from './d1.mjs';
const {default:worker}=await import(new URL('../src/worker.js',import.meta.url).href+'?tests='+Date.now());
const schema=(await Promise.all(['0001_gallery.sql','0002_direct_posts.sql','0003_admin_login.sql','0004_site_analytics.sql'].map(name=>readFile(new URL('../migrations/'+name,import.meta.url),'utf8')))).join('\n');
const adminToken='TEST_ONLY_ADMIN_0123456789abcdefghijklmnopqrstuvwxyz';
const hookToken='TEST_ONLY_WEBHOOK_0123456789abcdefghijklmnopqrstuvwxyz';
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'));
const cases=[];
function test(name,fn){cases.push({name,fn});}
function update(id=1,message=10,extra={}) {return {update_id:id,channel_post:{message_id:message,date:1700000000,chat:{id:-1001234567890,type:'channel'},photo:[{file_id:'fixture_'+id,width:600,height:400,file_size:png.length}],caption:'تابلوی آزمایشی\nمتن اولیهٔ کانال',...extra}};}
function request(path,method='GET',body,headers={}) {return new Request('https://api.example.test'+path,{method,headers:{...(body===undefined?{}:{'content-type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});}
async function fixture(fn){
  const DB=new SqliteD1();DB.exec(schema);
  const calls=[];let upstreamFail=false,otherWebhook='',member='administrator',image=png,redirectAt='';
  const env={DB,ADMIN_TOKEN:adminToken,AUTH_PEPPER:'TEST_ONLY_PEPPER_0123456789abcdefghijklmnopqrstuvwxyz',TELEGRAM_WEBHOOK_SECRET:hookToken,TELEGRAM_BOT_TOKEN:'12345:TEST_ONLY_NOT_A_REAL_BOT',TELEGRAM_CHANNEL_ID:'-1001234567890',TELEGRAM_CHANNEL_USERNAME:'painting_whisper',SITE_ORIGIN:'https://paintingwhisper.art',ASSETS:{fetch:async()=>new Response('<!doctype html><title>پنل</title>',{headers:{'content-type':'text/html'}})}};
  const original=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{
    calls.push({url:String(url),body:options?.body?JSON.parse(options.body):null});
    assert.equal(options?.redirect,'manual','Pinned Workers runtime requires manual redirect handling');
    if(redirectAt && String(url).includes(redirectAt))return new Response(null,{status:302,headers:{location:'https://untrusted.example/'}});
    if(upstreamFail)throw new Error('Failure including private upstream URL '+url);
    if(String(url).includes('/file/bot'))return new Response(image,{headers:{'content-type':'image/png'}});
    let result={};
    if(String(url).endsWith('/getFile'))result={file_path:'photos/fixture.png',file_size:image.length};
    if(String(url).endsWith('/getWebhookInfo'))result={url:otherWebhook,pending_update_count:0};
    if(String(url).endsWith('/getMe'))result={id:12345,username:'test_gallery_bot'};
    if(String(url).endsWith('/getChat'))result={id:-1001234567890,type:'channel',username:'painting_whisper'};
    if(String(url).endsWith('/getChatMember'))result={status:member};
    return new Response(JSON.stringify({ok:true,result}),{headers:{'content-type':'application/json'}});
  };
  const call=(path,method,body,headers)=>worker.fetch(request(path,method,body,headers),env);
  const api=(path,method='GET',body,headers={})=>call('/api/admin'+path,method,body,{authorization:'Bearer '+adminToken,...headers});
  const receive=(value=update())=>call('/api/telegram/webhook','POST',value,{'x-telegram-bot-api-secret-token':hookToken});
  const first=async()=>DB.prepare('SELECT id FROM posts ORDER BY id').first();
  const open=async()=>{const {id}=await first();return (await api('/posts/'+id)).json();};
  const complete=async(post)=>{
    const response=await api('/posts/'+post.id,'PATCH',{expected_revision:post.revision,fields:{...post.fields,fa:'تابلوی بررسی‌شده',artist_name_fa:'هنرمند آزمایشی',desc_fa:'توضیحِ بازبینی‌شده برای آزمون محلی.'}});
    assert.equal(response.status,200);return response.json();
  };
  const publish=async(post)=>{const response=await api('/posts/'+post.id+'/publish','POST',{expected_revision:post.revision});assert.equal(response.status,200);return response.json();};
  try {await fn({DB,env,call,api,receive,first,open,complete,publish,calls,setFailure:v=>upstreamFail=v,setWebhook:v=>otherWebhook=v,setMember:v=>member=v,setImage:v=>image=v,setRedirect:v=>redirectAt=v});}
  finally {globalThis.fetch=original;DB.close();}
}
test('Authentication, CSRF and webhook signatures are enforced',async t=>{
 assert.equal((await t.call('/api/admin/posts')).status,401);
 assert.equal((await t.api('/posts','GET',undefined,{origin:'https://attacker.test'})).status,403);
 assert.equal((await t.call('/api/telegram/webhook','POST',update(),{'x-telegram-bot-api-secret-token':'invalid'})).status,403);
 assert.equal(await t.first(),null);
});
test('Password login uses private HttpOnly sessions and rejects foreign-origin writes',async t=>{
 const origin={origin:'https://api.example.test'},account={username:'Gallery_Admin',password:'TEST ONLY long passphrase 012345'};
 assert.equal((await t.call('/api/auth/setup','POST',account,origin)).status,401);
 assert.equal((await t.call('/api/auth/setup','POST',account,{...origin,authorization:'Bearer '+adminToken})).status,200);
 const stored=await t.DB.prepare('SELECT * FROM admin_account').first();assert.equal(stored.username,'gallery_admin');assert.equal(stored.password_hash.length,64);assert.ok(!JSON.stringify(stored).includes(account.password));
 assert.equal((await t.call('/api/auth/login','POST',account,{origin:'https://attacker.test'})).status,403);
 assert.equal((await t.call('/api/auth/login','POST',{...account,password:'incorrect'},origin)).status,401);
 const response=await t.call('/api/auth/login','POST',account,origin);assert.equal(response.status,200);const cookie=response.headers.get('set-cookie');
 for(const flag of ['__Host-pw_admin=','HttpOnly','Secure','SameSite=Strict','Path=/'])assert.ok(cookie.includes(flag));
 const headers={cookie:cookie.split(';')[0]};assert.equal((await t.call('/api/admin/session','GET',undefined,headers)).status,200);
 const id='tg_manual_'+'c'.repeat(32),body={id,fields:{styles_fa:[],palette:[]}};
 assert.equal((await t.call('/api/admin/posts','POST',body,headers)).status,403);
 assert.equal((await t.call('/api/admin/posts','POST',body,{...headers,...origin})).status,200);
 assert.equal((await t.call('/api/auth/logout','POST',{},origin)).status,200);
 assert.equal((await t.call('/api/auth/logout','POST',{}, {...headers,...origin})).status,200);
 assert.equal((await t.call('/api/admin/session','GET',undefined,headers)).status,401);
});
test('Account recovery requires the recovery key and invalidates earlier sessions',async t=>{
 const origin={origin:'https://api.example.test'},account={username:'gallery_admin',password:'TEST ONLY first long password'};
 const setup=await t.call('/api/auth/setup','POST',account,{...origin,authorization:'Bearer '+adminToken}),cookie=setup.headers.get('set-cookie').split(';')[0];
 assert.equal((await t.call('/api/auth/setup','POST',account,{...origin,authorization:'Bearer '+adminToken})).status,409);
 assert.equal((await t.call('/api/auth/setup','POST',{...account,replace_existing:true},origin)).status,401);
 assert.equal((await t.call('/api/auth/setup','POST',{...account,password:'TEST ONLY second long password',replace_existing:true},{...origin,authorization:'Bearer '+adminToken})).status,200);
 assert.equal((await t.call('/api/admin/session','GET',undefined,{cookie})).status,401);
 assert.equal((await t.call('/api/auth/login','POST',account,origin)).status,401);
 const login=await t.call('/api/auth/login','POST',{...account,password:'TEST ONLY second long password'},origin);assert.equal(login.status,200);
 await t.DB.prepare('UPDATE admin_sessions SET last_seen=?').bind(Date.now()-16*60*1000).run();
 assert.equal((await t.call('/api/admin/session','GET',undefined,{cookie:login.headers.get('set-cookie').split(';')[0]})).status,401);
});
test('Password attempts are limited before expensive verification and cannot reveal the account',async t=>{
 const origin={origin:'https://api.example.test'},account={username:'gallery_admin',password:'TEST ONLY long passphrase for limits'};
 await t.call('/api/auth/setup','POST',account,{...origin,authorization:'Bearer '+adminToken});
 for(let n=0;n<10;n++)assert.equal((await t.call('/api/auth/login','POST',{...account,password:'wrong'},origin)).status,401);
 assert.equal((await t.call('/api/auth/login','POST',account,origin)).status,429);
 await t.DB.prepare('UPDATE login_limits SET window_start=?').bind(Date.now()-16*60*1000).run();
 const response=await t.call('/api/auth/login','POST',account,origin);assert.equal(response.status,200);
 await t.DB.prepare('UPDATE admin_sessions SET expires_at=?').bind(Date.now()-1).run();
 assert.equal((await t.call('/api/admin/session','GET',undefined,{cookie:response.headers.get('set-cookie').split(';')[0]})).status,401);
});
test('Upstream redirects are rejected without importing images or exposing credentials',async t=>{
 t.setRedirect('/getMe');
 const api=await t.api('/telegram/resolve');assert.equal(api.status,502);assert.ok(!(await api.text()).includes('TEST_ONLY'));
 t.setRedirect('/file/bot');assert.equal((await t.receive()).status,502);assert.equal(await t.first(),null);
 assert.ok(t.calls.every(c=>!c.url.includes('untrusted.example')));
});
test('Direct posts support private uploads, approved snapshots and revision-safe image removal',async t=>{
 const id='tg_manual_'+ 'a'.repeat(32),body={id,fields:{styles_fa:[],palette:[]}};
 assert.equal((await t.call('/api/admin/posts','POST',body)).status,401);
 let r=await t.api('/posts','POST',body),post=await r.json();assert.equal(r.status,200);assert.equal(post.origin,'manual');assert.equal(post.images.length,0);
 const duplicate=await (await t.api('/posts','POST',body)).json();assert.equal(duplicate.revision,1);
 const upload=(revision,bytes=png,type='image/png')=>worker.fetch(new Request('https://api.example.test/api/admin/posts/'+id+'/images',{method:'POST',headers:{authorization:'Bearer '+adminToken,'content-type':type,'if-match':String(revision)},body:bytes}),t.env);
 assert.equal((await upload(1,new Uint8Array(1000001))).status,413);
 assert.equal((await upload(1,new TextEncoder().encode('<svg/>'),'image/svg+xml')).status,415);
 assert.equal((await upload(1,new Uint8Array([0,1,2]))).status,422);
 r=await upload(1);assert.equal(r.status,200);post=await r.json();const key=post.images[0].key;
 assert.equal((await t.call('/api/media/'+key)).status,404);assert.equal((await upload(1)).status,409);
 assert.equal((await upload(post.revision)).status,409);assert.equal((await t.api('/posts/'+id)).status,200);
 post=await t.publish(await t.complete(post));
 const publicItem=(await (await t.call('/api/artworks')).json()).items[0];assert.equal(publicItem.source_kind,'manual');assert.equal((await t.call('/api/media/'+key)).status,200);
 r=await t.api('/posts/'+id+'/images/'+key,'DELETE',undefined,{'if-match':String(post.revision)});assert.equal(r.status,200);post=await r.json();assert.equal(post.images.length,0);
 assert.equal((await t.call('/api/media/'+key)).status,200);assert.equal((await t.api('/posts/'+id+'/publish','POST',{expected_revision:post.revision})).status,422);
 assert.equal((await t.api('/posts/'+id+'/images/'+key,'DELETE',undefined,{'if-match':String(post.revision-1)})).status,409);
 post=await (await upload(post.revision)).json();assert.equal(post.images[0].key,key);
 await t.api('/posts/'+id+'/unpublish','POST',{expected_revision:post.revision});assert.equal((await t.call('/api/media/'+key)).status,404);
 assert.equal((await t.DB.prepare('SELECT COUNT(*) AS n FROM telegram_messages').first()).n,0);
});
test('Direct image writes enforce concurrency and the eight-image limit',async t=>{
 const id='tg_manual_'+'b'.repeat(32);let post=await(await t.api('/posts','POST',{id,fields:{styles_fa:[],palette:[]}})).json();
 const upload=(revision,n)=>worker.fetch(new Request('https://api.example.test/api/admin/posts/'+id+'/images',{method:'POST',headers:{authorization:'Bearer '+adminToken,'content-type':'image/png','if-match':String(revision)},body:new Uint8Array([...png,n])}),t.env);
 const first=await Promise.all([upload(1,1),upload(1,2)]);assert.deepEqual(first.map(r=>r.status).sort(),[200,409]);
 post=await(await t.api('/posts/'+id)).json();for(let n=3;n<10;n++){const r=await upload(post.revision,n);assert.equal(r.status,200);post=await r.json();}
 assert.equal(post.images.length,8);assert.equal((await upload(post.revision,10)).status,409);
 assert.equal((await t.DB.prepare('SELECT COUNT(*) AS n FROM media').first()).n,8);
 await t.api('/posts/'+id+'/archive','POST',{expected_revision:post.revision});assert.equal((await upload(post.revision+1,11)).status,409);
});
test('Only the configured channel and supported image messages are imported',async t=>{
 const wrong=update();wrong.channel_post.chat.id=-1009999999999;
 assert.equal((await t.receive(wrong)).status,200);
 const audio=update(2,11,{photo:undefined,audio:{file_id:'music'}});
 assert.equal((await t.receive(audio)).status,200);
 assert.equal(await t.first(),null);assert.equal(t.calls.length,0);
});
test('Draft metadata and images stay private until explicit approval',async t=>{
 assert.equal((await t.receive()).status,200);const post=await t.open();
 assert.equal(post.status,'draft');assert.equal(post.revision,1);
 const list=await (await t.api('/posts?status=review')).json();assert.equal(list.items.length,1);assert.ok(list.items[0].title.includes('تابلوی آزمایشی'));
 assert.equal((await (await t.call('/api/artworks')).json()).items.length,0);
 assert.equal((await t.call('/api/artworks/'+post.id)).status,404);
 assert.equal((await t.call('/api/media/'+post.images[0].key)).status,404);
 assert.equal((await t.api('/media/'+post.images[0].key)).status,200);
});
test('Duplicate and simultaneous webhook deliveries are idempotent',async t=>{
 const result=await Promise.all([t.receive(),t.receive()]);assert.deepEqual(result.map(r=>r.status),[200,200]);
 await t.receive();assert.equal((await t.open()).revision,1);
 assert.equal((await t.DB.prepare('SELECT COUNT(*) AS n FROM media').first()).n,1);
});
test('Album messages form one draft and preserve a caption arriving later',async t=>{
 await t.receive(update(2,12,{media_group_id:'123456789',caption:''}));
 await t.receive(update(1,11,{media_group_id:'123456789',caption:'نام تابلو\nشرح کامل'}));
 const post=await t.open();assert.equal(post.images.length,2);assert.equal(post.source_caption,'نام تابلو\nشرح کامل');
 assert.equal((await t.DB.prepare('SELECT COUNT(*) AS n FROM posts').first()).n,1);
});
test('An album edit without a media-group field retains its original draft',async t=>{
 await t.receive(update(1,11,{media_group_id:'123456789'}));const original=await t.open();
 await t.receive(update(2,11,{caption:'کپشن ویرایش‌شده'}));const edited=await t.open();
 assert.equal(edited.id,original.id);assert.equal(edited.images.length,1);assert.equal(edited.source_caption,'کپشن ویرایش‌شده');
 assert.equal((await t.DB.prepare('SELECT COUNT(*) AS n FROM posts').first()).n,1);
});
test('Publication requires reviewed title, artist and description',async t=>{
 await t.receive();const post=await t.open();
 assert.equal((await t.api('/posts/'+post.id+'/publish','POST',{expected_revision:post.revision})).status,400);
 assert.equal((await t.open()).status,'draft');
});
test('Approved snapshots expose only gallery fields and approved image bytes',async t=>{
 await t.receive();await t.publish(await t.complete(await t.open()));
 const data=await (await t.call('/api/artworks')).json();assert.equal(data.items.length,1);
 const item=data.items[0];assert.equal(item.fa,'تابلوی بررسی‌شده');assert.equal(item.source_kind,'telegram');
 assert.ok(!JSON.stringify(data).includes('fixture_'));assert.ok(!JSON.stringify(data).includes('TEST_ONLY'));
 assert.equal(item.permalink,'https://paintingwhisper.art/channel.html?id='+item.key);
 const response=await t.call(new URL(item.image_file).pathname);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');
 assert.deepEqual(new Uint8Array(await response.arrayBuffer()),png);
});
test('Channel edits require reapproval and cannot mutate a public snapshot',async t=>{
 await t.receive();await t.publish(await t.complete(await t.open()));
 const before=(await (await t.call('/api/artworks')).json()).items[0];
 const edit=update(2,10,{caption:'عنوانِ تغییرکرده\nمتن تازه'});edit.edited_channel_post=edit.channel_post;delete edit.channel_post;
 await t.receive(edit);const current=await t.open();assert.equal(current.needs_review,true);assert.equal(current.status,'published');
 const after=(await (await t.call('/api/artworks')).json()).items[0];assert.deepEqual(after,before);
 assert.equal((await t.call('/api/media/'+current.images[0].key)).status,404);
 await t.publish(current);const published=(await (await t.call('/api/artworks')).json()).items[0];
 assert.notEqual(published.image_file,before.image_file);assert.equal((await t.call(new URL(before.image_file).pathname)).status,404);
});
test('Stale edits do not overwrite a newer revision or newer Telegram message',async t=>{
 await t.receive(update(5));const old=await t.open();await t.receive(update(6));
 assert.equal((await t.api('/posts/'+old.id,'PATCH',{expected_revision:old.revision,fields:old.fields})).status,409);
 const latest=await t.open();await t.receive(update(4));assert.equal((await t.open()).revision,latest.revision);
});
test('Unpublishing and recoverable archiving remove public metadata and media',async t=>{
 await t.receive();let post=await t.publish(await t.complete(await t.open()));const key=post.images[0].key;
 let response=await t.api('/posts/'+post.id+'/unpublish','POST',{expected_revision:post.revision});assert.equal(response.status,200);post=await response.json();
 assert.equal((await t.call('/api/artworks/'+post.id)).status,404);assert.equal((await t.call('/api/media/'+key)).status,404);
 response=await t.api('/posts/'+post.id+'/archive','POST',{expected_revision:post.revision});post=await response.json();assert.equal(post.status,'archived');
 assert.equal((await t.api('/posts/'+post.id+'/publish','POST',{expected_revision:post.revision})).status,409);
 response=await t.api('/posts/'+post.id+'/restore','POST',{expected_revision:post.revision});post=await response.json();assert.equal(post.status,'draft');
 await t.publish(post);
});
test('Unsafe URLs, invalid colors and oversized bodies are rejected',async t=>{
 await t.receive();const post=await t.open();
 for(const source_url of ['javascript:alert(1)','https://user:pass@example.com','http://example.com']) assert.equal((await t.api('/posts/'+post.id,'PATCH',{expected_revision:post.revision,fields:{...post.fields,source_url}})).status,400);
 assert.equal((await t.api('/posts/'+post.id,'PATCH',{expected_revision:post.revision,fields:{...post.fields,palette:['red']}})).status,400);
 assert.equal((await t.api('/posts/'+post.id,'PATCH',{text:'x'.repeat(128001)})).status,413);
});
test('Failed upstream downloads are retried without losing the update or leaking credentials',async t=>{
 t.setFailure(true);let response=await t.receive();assert.equal(response.status,502);assert.ok(!(await response.text()).includes('TEST_ONLY'));
 assert.equal(await t.first(),null);t.setFailure(false);assert.equal((await t.receive()).status,200);assert.ok(await t.first());
});
test('Non-image bytes and oversized image variants cannot be published',async t=>{
 t.setImage(new TextEncoder().encode('<script>alert(1)</script>'));assert.equal((await t.receive()).status,422);assert.equal(await t.first(),null);
 t.setImage(new Uint8Array(1000001));assert.equal((await t.receive()).status,422);assert.equal(await t.first(),null);
});
test('Public CORS is restricted and admin/static pages use no-store security headers',async t=>{
 let response=await t.call('/api/artworks','GET',undefined,{origin:'https://paintingwhisper.art'});assert.equal(response.headers.get('access-control-allow-origin'),'https://paintingwhisper.art');
 response=await t.call('/api/artworks','GET',undefined,{origin:'https://attacker.test'});assert.equal(response.headers.get('access-control-allow-origin'),null);
 response=await t.call('/admin/');assert.equal(response.headers.get('cache-control'),'no-store');assert.ok(response.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
});
test('The configured public channel can be resolved without exposing bot credentials',async t=>{
 const response=await t.api('/telegram/resolve');assert.equal(response.status,200);const data=await response.json();
 assert.equal(data.channel_id,'-1001234567890');assert.equal(data.bot_username,'test_gallery_bot');assert.equal(data.bot_is_admin,true);
 assert.ok(!JSON.stringify(data).includes('TEST_ONLY'));
 assert.equal(t.calls.find(c=>c.url.endsWith('/getChat')).body.chat_id,'@painting_whisper');
});
test('Webhook setup preserves queued messages and refuses replacing an existing integration without confirmation',async t=>{
 t.setWebhook('https://other.example.test/private-path');
 let response=await t.api('/telegram/setup','POST',{});assert.equal(response.status,409);assert.ok(!t.calls.some(c=>c.url.endsWith('/setWebhook')));
 t.setMember('member');response=await t.api('/telegram/setup','POST',{replace_existing:true});assert.equal(response.status,409);
 t.setMember('administrator');response=await t.api('/telegram/setup','POST',{replace_existing:true});assert.equal(response.status,200);
 const body=t.calls.find(c=>c.url.endsWith('/setWebhook')).body;assert.equal(body.drop_pending_updates,false);assert.deepEqual(body.allowed_updates,['channel_post','edited_channel_post']);
});
test('A custom API domain keeps the existing Telegram webhook canonical',async t=>{
 t.env.TELEGRAM_WEBHOOK_ORIGIN='https://telegram-origin.example.test';
 t.setWebhook('https://telegram-origin.example.test/api/telegram/webhook');
 const status=await(await t.api('/telegram')).json();assert.equal(status.webhook_installed,true);assert.equal(status.has_other_webhook,false);
 assert.equal((await t.api('/telegram/setup','POST',{})).status,200);
 const setup=t.calls.find(c=>c.url.endsWith('/setWebhook'));assert.equal(setup.body.url,'https://telegram-origin.example.test/api/telegram/webhook');
});
test('Page views are aggregate, idempotent and only accepted for public gallery pages',async t=>{
 const headers={origin:'https://paintingwhisper.art','content-type':'text/plain'};
 const view=(event_id,path,extra={})=>t.call('/api/analytics/view','POST',{event_id,path},{...headers,...extra});
 assert.equal((await t.call('/api/admin/analytics')).status,401);
 assert.equal((await view('a'.repeat(32),'/',{origin:'https://attacker.test'})).status,403);
 assert.equal((await view('a'.repeat(32),'/admin/')).status,400);
 assert.equal((await view('a'.repeat(32),'/archive.html?q=private')).status,400);
 assert.equal((await view('invalid','/')).status,400);
 assert.equal((await view('a'.repeat(32),'/art/not_a_real_artwork/')).status,400);
 assert.equal((await view('a'.repeat(32),'/',{'user-agent':'Googlebot'})).status,204);
 assert.equal((await view('a'.repeat(32),'/')).status,204);
 assert.equal((await view('a'.repeat(32),'/index.html')).status,204);
 const concurrent=await Promise.all([view('b'.repeat(32),'/archive.html'),view('b'.repeat(32),'/archive.html')]);assert.ok(concurrent.every(r=>r.status===204));
 const stats=await(await t.api('/analytics?days=7')).json();assert.equal(stats.metrics.total,2);assert.equal(stats.metrics.today,2);assert.equal(stats.daily.length,7);assert.equal(stats.range_total,2);assert.equal(stats.top_pages.length,2);
 assert.equal((await t.DB.prepare('SELECT COUNT(*) AS n FROM analytics_events').first()).n,2);
 assert.ok(stats.enabled_at);assert.equal(stats.timezone,'Asia/Tehran');
 assert.equal((await t.api('/analytics?days=365')).status,400);
});
test('Analytics fills empty days, handles Tehran midnight and never counts private drafts',async t=>{
 const {tehranDay}=await import('../src/analytics.js');assert.equal(tehranDay(new Date('2026-12-27T20:29:59Z')),'2026-12-27');assert.equal(tehranDay(new Date('2026-12-27T20:30:00Z')),'2026-12-28');
 const day=tehranDay(),yesterday=new Date(day+'T00:00:00Z');yesterday.setUTCDate(yesterday.getUTCDate()-1);
 await t.DB.prepare('INSERT INTO analytics_daily(day,views) VALUES(?,?)').bind(yesterday.toISOString().slice(0,10),9).run();
 await t.receive();let post=await t.open();const path='/channel.html?id='+post.id,headers={origin:'https://paintingwhisper.art','content-type':'text/plain'};
 assert.equal((await t.call('/api/analytics/view','POST',{event_id:'c'.repeat(32),path},headers)).status,400);
 post=await t.publish(await t.complete(post));
 assert.equal((await t.call('/api/analytics/view','POST',{event_id:'c'.repeat(32),path},headers)).status,204);
 const stats=await(await t.api('/analytics?days=30')).json();assert.equal(stats.daily.length,30);assert.equal(stats.metrics.today,1);assert.equal(stats.metrics.yesterday,9);assert.equal(stats.metrics.total,10);assert.equal(stats.range_total,10);assert.ok(stats.daily.slice(0,-2).every(d=>d.views===0));
 assert.equal(stats.top_pages[0].title,'تابلوی بررسی‌شده');
 assert.equal((await t.call('/api/analytics/view','POST',{event_id:'d'.repeat(32),path:'x'.repeat(1500)},headers)).status,413);
});
test('Public pagination is deterministic and invalid cursors are rejected',async t=>{
 for(let n=1;n<=3;n++){await t.receive(update(n,n));const row=await t.DB.prepare('SELECT post_id AS id FROM telegram_messages WHERE message_id=?').bind(n).first();await t.publish(await t.complete(await (await t.api('/posts/'+row.id)).json()));}
 const one=await (await t.call('/api/artworks?limit=2')).json();assert.equal(one.items.length,2);assert.ok(one.next_cursor);
 const two=await (await t.call('/api/artworks?limit=2&cursor='+encodeURIComponent(one.next_cursor))).json();assert.equal(two.items.length,1);assert.equal(two.next_cursor,null);
 assert.equal(new Set([...one.items,...two.items].map(x=>x.key)).size,3);
 assert.equal((await t.call('/api/artworks?cursor=bad')).status,400);
});
export async function runTests(){const passed=[];for(const item of cases){try{await fixture(item.fn);passed.push(item.name);}catch(error){error.message=item.name+': '+error.message;throw error;}}return {passed:passed.length,tests:passed};}
