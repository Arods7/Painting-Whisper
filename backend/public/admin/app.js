(function(){
'use strict';
const $=id=>document.getElementById(id),form=$('editor-form');
let epoch=0,post=null,page=1,busy=false,idle,blobUrls=[],replaceWebhook=false,createId='',dirty=false,authenticated=false,accountConfigured=false,lastActivity=0,currentView='posts';
const labels={draft:'پیش‌نویس',published:'منتشرشده',archived:'بایگانی'};
function notice(message,tone='success'){$('notice').textContent=message||'';$('notice').dataset.tone=tone;}
function releaseImages(){blobUrls.forEach(URL.revokeObjectURL);blobUrls=[];$('images').replaceChildren();}
function resetIdle(){lastActivity=Date.now();clearTimeout(idle);if(authenticated)idle=setTimeout(()=>task(()=>endSession('نشست مدیریت پایان یافت؛ دوباره وارد شو.')),15*60*1000);}
function clearSession(message){authenticated=false;epoch++;post=null;dirty=false;createId='';clearTimeout(idle);releaseImages();form.reset();$('post-list').replaceChildren();$('source-caption').textContent='';$('source-link').removeAttribute('href');$('post-title').textContent='';$('app').hidden=true;$('logout').hidden=true;$('editor-content').hidden=true;$('empty-editor').hidden=false;$('login-view').hidden=false;$('connection').hidden=true;$('password').value='';$('recovery-key').value='';$('setup-password').value='';$('confirm-password').value='';resetAnalytics();showView('posts');showLogin();notice(message);}
async function api(path,method='GET',body,raw=false,headers={}){
 const session=epoch,response=await fetch('/api/admin'+path,{method,headers:{...(body===undefined?{}:{'content-type':body instanceof Blob?body.type:'application/json'}),...headers},body:body===undefined?undefined:body instanceof Blob?body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(session!==epoch)throw Error('نشست پایان یافته است.');
 if(!response.ok){let error;try{error=await response.json();}catch{}if(response.status===401)clearSession('برای ادامه دوباره وارد شو.');throw Error(error?.message||'درخواست انجام نشد.');}
 return raw?response:response.json();
}
async function task(fn){if(busy)return;busy=true;form.inert=true;$('analytics-range').disabled=true;$('status').disabled=true;$('image-files').disabled=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{notice('');await fn();resetIdle();}catch(error){notice(error.name==='TimeoutError'?'پاسخ دیر رسید؛ وضعیت را تازه‌سازی کن و دوباره بررسی کن.':error.message,'error');}finally{busy=false;form.inert=false;$('analytics-range').disabled=false;$('status').disabled=false;$('image-files').disabled=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);if(authenticated&&post)actions();}}
function values(){const result={};for(const input of form.elements){if(input.name)result[input.name]=input.value;}result.styles_fa=result.styles_fa.split(/[،,؛;\n]/).map(s=>s.trim()).filter(Boolean);result.palette=result.palette.split(/[،,\s]+/).map(s=>s.trim()).filter(Boolean);return result;}
function actions(){const archived=post.status==='archived';$('upload-area').hidden=post.origin!=='manual'||archived;$('telegram-original').hidden=post.origin==='manual';$('post-state').dataset.state=post.status;$('fields').disabled=archived;$('save').hidden=archived;$('publish').hidden=archived;$('archive').hidden=archived;$('unpublish').hidden=post.status!=='published';$('restore').hidden=!archived;$('publish').textContent=post.status==='published'?'تأیید و انتشار نسخهٔ تازه':'تأیید و انتشار';}
async function renderPost(data){
 post=data;dirty=false;$('editor-content').hidden=false;$('empty-editor').hidden=true;$('post-title').textContent=data.fields.fa||'پست بدون عنوان';$('post-state').textContent=labels[data.status];$('review-warning').hidden=!(data.status==='published'&&data.needs_review);$('source-caption').textContent=data.source_caption||'بدون کپشن';if(data.source_url)$('source-link').href=data.source_url;else $('source-link').removeAttribute('href');$('image-count').textContent=data.images.length.toLocaleString('fa-IR')+' تصویر';
 for(const input of form.elements){if(input.name)input.value=Array.isArray(data.fields[input.name])?data.fields[input.name].join(input.name==='palette'?', ':'، '):data.fields[input.name]||'';}
 releaseImages();const session=epoch;
 for(let n=0;n<data.images.length;n++){
  const response=await api('/media/'+data.images[n].key,'GET',undefined,true),blob=await response.blob();if(session!==epoch)return;
  const objectUrl=URL.createObjectURL(blob);blobUrls.push(objectUrl);const image=document.createElement('img');image.src=objectUrl;image.alt='تصویر '+(n+1).toLocaleString('fa-IR')+' از تابلو';const frame=document.createElement('figure');frame.className='image-card';const caption=document.createElement('figcaption');caption.textContent=n===0?'تصویر جلد':'تصویر '+(n+1).toLocaleString('fa-IR');frame.append(image,caption);if(data.origin==='manual'&&data.status!=='archived'){const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label','برداشتن تصویر '+(n+1).toLocaleString('fa-IR')+' از پیش‌نویس');remove.textContent='×';remove.onclick=()=>task(async()=>{if(dirty)await save();await renderPost(await api('/posts/'+post.id+'/images/'+data.images[n].key,'DELETE',undefined,false,{'if-match':String(post.revision)}));await list();notice('تصویر از پیش‌نویس برداشته شد؛ نسخهٔ منتشرشده تغییر نکرد.');});frame.appendChild(remove);}$('images').appendChild(frame);
 }
 actions();
 document.querySelectorAll('#post-list button').forEach(b=>b.classList.toggle('is-active',b.dataset.id===data.id));
}
async function list(){
 const data=await api('/posts?status='+$('status').value+'&page='+page);$('post-list').replaceChildren();
 for(const row of data.items){const button=document.createElement('button');button.type='button';button.dataset.id=row.id;button.classList.toggle('is-active',row.id===post?.id);const title=document.createElement('strong');title.textContent=row.title||'تابلوی بدون عنوان';const detail=document.createElement('small');detail.textContent=(row.origin==='manual'?'مستقیم':'تلگرام')+' · '+(labels[row.status]||'')+(row.needs_review?' · نیازمند بررسی':'')+' · '+new Date(row.updated_at).toLocaleDateString('fa-IR');button.append(title,detail);button.onclick=()=>task(async()=>{if(dirty&&!confirm('تغییرات ذخیره نشده کنار گذاشته شوند؟'))return;await renderPost(await api('/posts/'+row.id));});$('post-list').appendChild(button);}
 if(!data.items.length){const p=document.createElement('p');p.className='empty-list';p.textContent='در این بخش پستی نیست.';$('post-list').appendChild(p);}
 $('page-number').textContent=page.toLocaleString('fa-IR');$('previous').hidden=page===1;$('next').hidden=!data.has_more;
}
async function save(){const data=values();if(!form.reportValidity())throw Error('پیوند منبع یا طول متن‌ها را بررسی کن.');post=await api('/posts/'+post.id,'PATCH',{expected_revision:post.revision,fields:data});dirty=false;$('post-title').textContent=post.fields.fa||'پست بدون عنوان';actions();}
form.addEventListener('input',()=>{dirty=true;});
window.addEventListener('beforeunload',event=>{if(authenticated&&dirty){event.preventDefault();event.returnValue='';}});
async function newPost(){
 showView('posts');
 if(dirty&&!confirm('تغییرات ذخیره نشده کنار گذاشته شوند؟'))return;
 if(!createId)createId='tg_manual_'+crypto.randomUUID().replaceAll('-','');
 const created=await api('/posts','POST',{id:createId,fields:{styles_fa:[],palette:[]}});createId='';
 $('status').value='draft';page=1;await renderPost(created);await list();notice('پیش‌نویس جدید آماده است. یک تصویر اضافه کن و روایتش را بنویس.');
 $('editor').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}
$('new-post').onclick=$('empty-new-post').onclick=()=>task(newPost);
async function prepareImage(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('تصویر JPG، PNG یا WebP انتخاب کن.');
 if(file.size>20000000)throw Error('حجم تصویر ورودی باید کمتر از ۲۰ مگابایت باشد.');
 const bitmap=await createImageBitmap(file);
 try{
  if(bitmap.width*bitmap.height>50000000)throw Error('ابعاد تصویر خیلی بزرگ است؛ نسخهٔ کوچک‌تری انتخاب کن.');
  let scale=Math.min(1,2200/Math.max(bitmap.width,bitmap.height));
  for(let n=0;n<6;n++){
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.86-n*.05));
   if(blob&&blob.size<=1000000)return blob;scale*=.75;
  }
  throw Error('سبک‌سازی تصویر ممکن نشد؛ نسخهٔ کوچک‌تری انتخاب کن.');
 }finally{bitmap.close();}
}
async function uploadFiles(files){
 if(!post||post.origin!=='manual'||post.status==='archived')return;
 const queue=Array.from(files);if(!queue.length)return;if(post.images.length+queue.length>8)throw Error('هر پست می‌تواند حداکثر ۸ تصویر داشته باشد.');
 if(dirty)await save();let uploaded=0;
 for(const file of queue){
  notice('در حال آماده‌سازی تصویر '+(uploaded+1).toLocaleString('fa-IR')+' از '+queue.length.toLocaleString('fa-IR')+'…');
  const blob=await prepareImage(file);await renderPost(await api('/posts/'+post.id+'/images','POST',blob,false,{'if-match':String(post.revision)}));uploaded++;
 }
 await list();notice('تصاویر به پیش‌نویس اضافه شدند.');
}
$('image-files').onchange=event=>{const files=Array.from(event.target.files);task(async()=>{try{await uploadFiles(files);}finally{$('image-files').value='';}});};
const zone=document.querySelector('.upload-zone');
for(const type of ['dragenter','dragover'])zone.addEventListener(type,event=>{event.preventDefault();if(!busy)zone.classList.add('is-dragging');});
for(const type of ['dragleave','drop'])zone.addEventListener(type,event=>{event.preventDefault();zone.classList.remove('is-dragging');});
zone.addEventListener('drop',event=>{const files=Array.from(event.dataTransfer.files);task(()=>uploadFiles(files));});
const formatNumber=value=>Number(value||0).toLocaleString('fa-IR');
function dayLabel(value,short=false){return new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:'Asia/Tehran',day:'numeric',month:short?'short':'long',...(short?{}:{year:'numeric'})}).format(new Date(value+'T12:00:00Z'));}
function showView(view){
 currentView=view;const stats=view==='analytics';const url=new URL(location.href);if(stats)url.searchParams.set('view','analytics');else url.searchParams.delete('view');history.replaceState(null,'',url.pathname+url.search+url.hash);$('posts-view').hidden=stats;$('analytics-view').hidden=!stats;
 $('view-posts').setAttribute('aria-selected',String(!stats));$('view-analytics').setAttribute('aria-selected',String(stats));$('view-posts').tabIndex=stats?-1:0;$('view-analytics').tabIndex=stats?0:-1;
 document.querySelector('.toolbar h1').textContent=stats?'آمار بازدید سایت':'استودیوی تابلوها';
 document.querySelector('.toolbar-description').textContent=stats?'نبض گالری، در یک نگاه.':'از اولین پیش‌نویس تا لحظهٔ نمایش در گالری.';
}
function resetAnalytics(){
 for(const id of ['metric-today','metric-week','metric-month','metric-total','analytics-range-total'])$(id).textContent='—';
 for(const id of ['analytics-chart','analytics-top-pages','analytics-daily-table'])$(id).replaceChildren();
 $('analytics-status').textContent='';$('analytics-start').textContent='';
}
async function loadAnalytics(){
 $('analytics-status').textContent='در حال دریافت آمار…';
 let data;try{data=await api('/analytics?days='+$('analytics-range').value);}catch(error){$('analytics-status').textContent='آمار دریافت نشد؛ دوباره تازه‌سازی کن.';throw error;}
 const m=data.metrics;
 $('metric-today').textContent=formatNumber(m.today);$('metric-week').textContent=formatNumber(m.last7);$('metric-month').textContent=formatNumber(m.last30);$('metric-total').textContent=formatNumber(m.total);
 $('metric-comparison').textContent=m.yesterday?formatNumber(Math.round(Math.abs(m.today-m.yesterday)/m.yesterday*100))+'٪ '+(m.today>=m.yesterday?'بیشتر':'کمتر')+' از کل دیروز':m.today?'اولین بازدیدهای امروز':'در انتظار اولین بازدید امروز';
 $('analytics-range-total').textContent=formatNumber(data.range_total);$('analytics-period').textContent=dayLabel(data.daily[0].date)+' تا '+dayLabel(data.daily.at(-1).date);
 const maximum=Math.max(0,...data.daily.map(d=>d.views)),scale=Math.max(1,Math.ceil(maximum/4)*4);
 $('analytics-chart-empty').hidden=maximum>0;$('analytics-chart-wrap').hidden=!maximum;
 $('chart-scale-top').textContent=formatNumber(scale);$('chart-scale-mid').textContent=formatNumber(scale/2);
 const chart=$('analytics-chart');chart.replaceChildren();chart.style.setProperty('--chart-days',data.daily.length);
 $('analytics-daily-table').replaceChildren();
 data.daily.forEach((day,index)=>{
  const column=document.createElement('div');column.className='chart-column';
  const area=document.createElement('div');area.className='chart-bar-area';const bar=document.createElement('div');bar.className='chart-bar';bar.style.height=(day.views/scale*100)+'%';if(index===data.daily.length-1)bar.classList.add('is-today');
  column.tabIndex=0;column.setAttribute('aria-label',dayLabel(day.date)+': '+formatNumber(day.views)+' بازدید');column.title=dayLabel(day.date)+' · '+formatNumber(day.views)+' بازدید';
  const count=document.createElement('span');count.className='chart-bar-count';count.textContent=formatNumber(day.views);area.append(count,bar);
  const label=document.createElement('small');label.textContent=data.daily.length<=7||index%5===0||index===data.daily.length-1?dayLabel(day.date,true):'';column.append(area,label);chart.appendChild(column);
  const tr=document.createElement('tr'),date=document.createElement('th'),views=document.createElement('td');date.scope='row';date.textContent=dayLabel(day.date);views.textContent=formatNumber(day.views);tr.append(date,views);$('analytics-daily-table').appendChild(tr);
 });
 $('analytics-top-pages').replaceChildren();$('analytics-pages-empty').hidden=!!data.top_pages.length;
 const best=Math.max(1,...data.top_pages.map(p=>p.views));
 data.top_pages.forEach((page,index)=>{
  const row=document.createElement('li'),rank=document.createElement('span'),body=document.createElement('div'),line=document.createElement('div'),title=document.createElement('strong'),views=document.createElement('span'),track=document.createElement('div'),fill=document.createElement('span');
  rank.className='page-rank';rank.textContent=formatNumber(index+1);body.className='popular-page-body';line.className='popular-page-line';title.textContent=page.title;title.title=page.path;views.textContent=formatNumber(page.views);line.append(title,views);track.className='popular-page-track';fill.style.width=(page.views/best*100)+'%';track.appendChild(fill);body.append(line,track);row.append(rank,body);$('analytics-top-pages').appendChild(row);
 });
 $('analytics-start').textContent=data.enabled_at?'شروع ثبت: '+new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:'Asia/Tehran',year:'numeric',month:'long',day:'numeric'}).format(new Date(data.enabled_at))+'؛ آمار پیش از این زمان در این اعداد نیست.':'';
 $('analytics-status').textContent='آخرین به‌روزرسانی: '+new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit'}).format(new Date(data.as_of));
}
for(const [index,id] of ['view-posts','view-analytics'].entries())$(id).addEventListener('keydown',event=>{let next;if(event.key==='ArrowLeft')next=(index+1)%2;else if(event.key==='ArrowRight')next=(index+1)%2;else if(event.key==='Home')next=0;else if(event.key==='End')next=1;else return;event.preventDefault();const button=$(['view-posts','view-analytics'][next]);button.focus();button.click();});
$('view-posts').onclick=()=>showView('posts');$('view-analytics').onclick=()=>task(async()=>{showView('analytics');await loadAnalytics();});$('analytics-range').onchange=()=>task(loadAnalytics);
async function auth(path,body,headers={}){
 const response=await fetch('/api/auth'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:{...(body===undefined?{}:{'content-type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
 let result;try{result=await response.json();}catch{}if(!response.ok)throw Error(result?.message||'ورود انجام نشد؛ دوباره امتحان کن.');return result;
}
function showLogin(){ $('login-form').hidden=false;$('setup-form').hidden=true;$('open-setup').hidden=false; }
async function openStudio(){authenticated=true;epoch++;$('password').value='';$('recovery-key').value='';$('setup-password').value='';$('confirm-password').value='';$('login-view').hidden=true;$('app').hidden=false;$('logout').hidden=false;await list();if(new URLSearchParams(location.search).get('view')==='analytics'){showView('analytics');await loadAnalytics();}}
async function endSession(message){await auth('/logout',{});clearSession(message);showLogin();}
$('login-form').onsubmit=e=>{e.preventDefault();task(async()=>{try{await auth('/login',{username:$('username').value,password:$('password').value});}finally{$('password').value='';}await openStudio();});};
$('open-setup').onclick=()=>task(async()=>{const status=await auth('/status');accountConfigured=status.configured;$('login-form').hidden=true;$('setup-form').hidden=false;$('open-setup').hidden=true;$('setup-heading').textContent=accountConfigured?'بازیابی حساب مدیریت':'راه‌اندازی حساب مدیریت';$('setup-description').textContent=accountConfigured?'با کلید بازیابی می‌توانی نام کاربری و رمز تازه تعیین کنی. نشست‌های قبلی پس از ذخیره پایان می‌یابند.':'با کلید فعلی مالکیت پنل را تأیید کن؛ سپس نام کاربری و رمز دلخواهت را بساز.';$('setup-submit').textContent=accountConfigured?'جایگزینی حساب و ورود':'ذخیرهٔ حساب و ورود';});
$('back-to-login').onclick=()=>{showLogin();$('recovery-key').value='';$('setup-password').value='';$('confirm-password').value='';};
$('setup-form').onsubmit=e=>{e.preventDefault();task(async()=>{if($('setup-password').value!==$('confirm-password').value)throw Error('رمز عبور و تکرارش یکسان نیستند.');if(accountConfigured&&!confirm('نام کاربری و رمز فعلی جایگزین و نشست‌های قبلی بسته شوند؟'))return;await auth('/setup',{username:$('setup-username').value,password:$('setup-password').value,replace_existing:accountConfigured},{authorization:'Bearer '+$('recovery-key').value});await openStudio();notice('حساب مدیریت ذخیره شد؛ از این به بعد با نام کاربری و رمز وارد شو.');});};
$('logout').onclick=()=>task(async()=>{if(!dirty||confirm('تغییرات ذخیره نشده کنار گذاشته شوند؟'))await endSession('از پنل خارج شدی.');});
$('refresh').onclick=()=>task(currentView==='analytics'?loadAnalytics:list);$('status').onchange=()=>task(async()=>{page=1;await list();});$('previous').onclick=()=>task(async()=>{page--;await list();});$('next').onclick=()=>task(async()=>{page++;await list();});
form.onsubmit=e=>{e.preventDefault();task(async()=>{await save();await list();notice('پیش‌نویس ذخیره شد؛ نسخهٔ عمومی تغییر نکرده است.');});};
$('publish').onclick=()=>task(async()=>{const data=values();if(!data.fa.trim()||!data.artist_name_fa.trim()||!data.desc_fa.trim())throw Error('نام تابلو، نام هنرمند و توضیحات را تکمیل کن.');await save();await renderPost(await api('/posts/'+post.id+'/publish','POST',{expected_revision:post.revision}));await list();notice('نسخهٔ بررسی‌شده در سایت منتشر شد.');});
for(const action of ['unpublish','archive','restore'])$(action).onclick=()=>task(async()=>{await renderPost(await api('/posts/'+post.id+'/'+action,'POST',{expected_revision:post.revision}));await list();notice(action==='unpublish'?'تابلو از انتشار خارج شد.':action==='archive'?'پست بایگانی شد؛ بازگرداندن آن ممکن است.':'پست به پیش‌نویس‌ها برگشت.');});
$('reload-post').onclick=()=>task(async()=>{await renderPost(await api('/posts/'+post.id));notice('نسخهٔ تازه بارگذاری شد.');});
async function connection(){const data=await api('/telegram');replaceWebhook=data.has_other_webhook;$('connection').hidden=false;$('connection-text').textContent=data.webhook_installed?'دریافت پست‌ها فعال است.'+(data.has_error?' تلگرام خطای دریافت گزارش کرده؛ تنظیمات را بررسی کن.':'')+(data.pending?' رویدادهای در انتظار: '+data.pending.toLocaleString('fa-IR'):''):data.has_other_webhook?'این ربات به سرویس دیگری وصل است. جایگزینی اتصال، دریافت رویدادها در سرویس قبلی را متوقف می‌کند.':'دریافت پست‌ها هنوز فعال نیست. ربات باید مدیر کانال باشد.';$('connect-telegram').hidden=data.webhook_installed;$('connect-telegram').textContent=data.has_other_webhook?'جایگزینی اتصال قبلی':'فعال‌کردن دریافت پست‌ها';}
$('telegram-status').onclick=()=>task(connection);$('connect-telegram').onclick=()=>task(async()=>{if(replaceWebhook&&!confirm('اتصال قبلی این ربات متوقف و به این سایت منتقل شود؟'))return;await api('/telegram/setup','POST',{replace_existing:replaceWebhook});await connection();notice('دریافت پست‌های تازه و ویرایش‌ها فعال شد.');});
(async()=>{try{const status=await auth('/status');accountConfigured=status.configured;$('open-setup').textContent=accountConfigured?'راه‌اندازی یا بازیابی حساب':'اولین ورود؟ حساب مدیریتت را بساز';const response=await fetch('/api/admin/session',{cache:'no-store',credentials:'same-origin'});if(response.ok)await task(openStudio);}catch{notice('ارتباط با سرویس برقرار نشد؛ صفحه را تازه‌سازی کن.','error');}})();
setInterval(()=>{if(authenticated&&!busy&&Date.now()-lastActivity<15*60*1000)api('/session').catch(error=>notice(error.message,'error'));},4*60*1000);
['pointerdown','keydown'].forEach(event=>document.addEventListener(event,resetIdle,{passive:true}));
})();
