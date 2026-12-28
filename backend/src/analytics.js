import {fail,boundedBytes} from './validation.js';
import {GALLERY_PAGES} from './gallery-pages.js';
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export function tehranDay(date=new Date()){
 const parts={};new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).forEach(p=>parts[p.type]=p.value);
 return parts.year+'-'+parts.month+'-'+parts.day;
}
function shift(day,n){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function analyticsOrigin(request,env){
 const origin=request.headers.get('origin');
 const allowed=[env.SITE_ORIGIN];if(env.SITE_ORIGIN==='https://paintingwhisper.art')allowed.push('https://www.paintingwhisper.art');
 return allowed.includes(origin)?origin:'';
}
async function validPage(path,env){
 if(typeof path!=='string'||path.length>180)return null;
 if(path==='/index.html')return '/';
 if(GALLERY_PAGES.has(path))return path;
 const match=path.match(/^\/channel\.html\?id=(tg_[a-z0-9_]{1,100})$/);
 if(match&&await q(env,"SELECT id FROM posts WHERE id=? AND status='published' AND published_json IS NOT NULL",match[1]).first())return path;
 return null;
}
export async function recordView(request,env){
 if(!analyticsOrigin(request,env))fail(403,'origin_denied','این درخواست مجاز نیست.');
 if(/bot\b|spider|crawler|headless|preview/i.test(request.headers.get('user-agent')||''))return new Response(null,{status:204});
 const type=(request.headers.get('content-type')||'').split(';')[0];if(!['text/plain','application/json'].includes(type))fail(415,'invalid_content','نوع درخواست معتبر نیست.');
 const bytes=await boundedBytes(request,1024);let body;
 try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{fail(400,'invalid_json','درخواست معتبر نیست.');}
 if(!body||typeof body!=='object'||typeof body.event_id!=='string'||!/^([a-f0-9]{32})$/.test(body.event_id||''))fail(400,'invalid_event','رویداد معتبر نیست.');
 const path=await validPage(body.path,env);if(!path)fail(400,'invalid_page','صفحه معتبر نیست.');
 const day=tehranDay(),time=Date.now(),guard='NOT EXISTS(SELECT 1 FROM analytics_events WHERE event_id=?)';
 await env.DB.batch([
  q(env,`INSERT INTO analytics_daily(day,views) SELECT ?,1 WHERE ${guard} ON CONFLICT(day) DO UPDATE SET views=views+1`,day,body.event_id),
  q(env,`INSERT INTO analytics_pages(day,path,views) SELECT ?,?,1 WHERE ${guard} ON CONFLICT(day,path) DO UPDATE SET views=views+1`,day,path,body.event_id),
  q(env,'INSERT INTO analytics_events(event_id,created_at) VALUES(?,?) ON CONFLICT(event_id) DO NOTHING',body.event_id,time),
  q(env,'DELETE FROM analytics_events WHERE created_at<?',time-2*86400000)
 ]);
 return new Response(null,{status:204,headers:{'cache-control':'no-store'}});
}
export async function analyticsSummary(request,env){
 const days=Number(new URL(request.url).searchParams.get('days')||7);if(![7,30,90].includes(days))fail(400,'invalid_range','بازهٔ آماری معتبر نیست.');
 const today=tehranDay(),yesterday=shift(today,-1),since=shift(today,1-days);
 const [metrics,series,pages,meta]=await Promise.all([
  q(env,'SELECT COALESCE(SUM(views),0) AS total,COALESCE(SUM(CASE WHEN day=? THEN views ELSE 0 END),0) AS today,COALESCE(SUM(CASE WHEN day=? THEN views ELSE 0 END),0) AS yesterday,COALESCE(SUM(CASE WHEN day>=? THEN views ELSE 0 END),0) AS last7,COALESCE(SUM(CASE WHEN day>=? THEN views ELSE 0 END),0) AS last30 FROM analytics_daily',today,yesterday,shift(today,-6),shift(today,-29)).first(),
  q(env,'SELECT day,views FROM analytics_daily WHERE day>=? AND day<=? ORDER BY day',since,today).all(),
  q(env,"SELECT a.path,SUM(a.views) AS views,MAX(json_extract(p.published_json,'$.fields.fa')) AS artwork_title FROM analytics_pages a LEFT JOIN posts p ON a.path='/channel.html?id='||p.id WHERE a.day>=? AND a.day<=? GROUP BY a.path ORDER BY views DESC,a.path LIMIT 8",since,today).all(),
  q(env,"SELECT value FROM analytics_meta WHERE key='enabled_at'").first()
 ]);
 const seen=new Map(series.results.map(row=>[row.day,Number(row.views)]));
 const daily=Array.from({length:days},(_,n)=>{const date=shift(since,n);return {date,views:seen.get(date)||0};});
 return json({timezone:'Asia/Tehran',enabled_at:meta?.value||null,as_of:new Date().toISOString(),range_days:days,range_total:daily.reduce((sum,row)=>sum+row.views,0),metrics,daily,top_pages:pages.results.map(row=>({path:row.path,title:GALLERY_PAGES.get(row.path)||row.artwork_title||'تابلوی گالری',views:Number(row.views)}))});
}
