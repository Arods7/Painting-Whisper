// Local-only review environment. No live Telegram account or Cloudflare resources.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SqliteD1} from './d1.mjs';
const {default:worker}=await import(new URL('../src/worker.js',import.meta.url).href+'?demo='+Date.now());
export const DEMO_TOKEN='LOCAL_DEMO_ONLY_0123456789abcdefghijklmnopqrstuvwxyz';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.mp3':'audio/mpeg'};
async function staticResponse(base,pathname){
 let path;try{path=decodeURIComponent(pathname);}catch{return new Response('Bad path',{status:400});}
 const target=resolve(base,'.'+path+(path.endsWith('/')?'index.html':''));
 if(!target.startsWith(base+'/'))return new Response('Not found',{status:404});
 try{return new Response(await readFile(target),{headers:{'content-type':types[extname(target)]||'application/octet-stream'}});}catch{return new Response('Not found',{status:404});}
}
function server(handler,port){return new Promise((resolveServer,reject)=>{
 const service=createServer(async(req,res)=>{try{const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks);const request=new Request('http://127.0.0.1:'+port+req.url,{method:req.method,headers:req.headers,body:body.length?body:undefined});const response=await handler(request);res.writeHead(response.status,Object.fromEntries(response.headers));if(req.method==='HEAD')res.end();else res.end(Buffer.from(await response.arrayBuffer()));}catch{res.writeHead(500);res.end('Local demo error');}});
 service.once('error',reject);service.listen(port,'127.0.0.1',()=>resolveServer(service));
});}
export async function startDemo({apiPort=8787,sitePort=8002,catalogDelay=0}={}){
 const DB=new SqliteD1();for(const name of ['0001_gallery.sql','0002_direct_posts.sql','0003_admin_login.sql','0004_site_analytics.sql'])DB.exec(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
 const bytes=await readFile(resolve(root,'thumbs/grande_jatte.webp'));
 const key='a'.repeat(64),id='tg_1001234567890_m_1',date=new Date().toISOString();
 await DB.prepare('INSERT INTO posts(id,created_at,updated_at) VALUES(?,?,?)').bind(id,date,date).run();
 await DB.prepare('INSERT INTO media(storage_key,post_id,bytes,content_type,created_at) VALUES(?,?,?,?,?)').bind(key,id,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'image/webp',date).run();
 await DB.prepare('INSERT INTO telegram_messages(channel_id,message_id,post_id,update_id,caption,file_id,media_key,width,height,sent_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind('-1001234567890',1,id,1,'نمونهٔ محلی برای بررسی پنل\nاین پست آزمایشی فقط در پیش‌نمایش محلی است و از تلگرام دریافت نشده.','LOCAL_FIXTURE',key,600,400,1700000000).run();
 const env={DB,ADMIN_TOKEN:DEMO_TOKEN,AUTH_PEPPER:'LOCAL_ONLY_PEPPER_0123456789abcdefghijklmnopqrstuvwxyz',TELEGRAM_WEBHOOK_SECRET:'LOCAL_DEMO_WEBHOOK_0123456789abcdefghijklmnopqrstuvwxyz',TELEGRAM_CHANNEL_ID:'-1001234567890',TELEGRAM_CHANNEL_USERNAME:'painting_whisper',SITE_ORIGIN:'http://127.0.0.1:'+sitePort,ASSETS:{fetch:request=>staticResponse(resolve(root,'backend/public'),new URL(request.url).pathname)}};
 const apiServer=await server(async request=>{if(catalogDelay&&new URL(request.url).pathname==='/api/artworks')await new Promise(done=>setTimeout(done,catalogDelay));return worker.fetch(request,env);},apiPort);
 const siteServer=await server(request=>new URL(request.url).pathname==='/config.js'?new Response("window.PW_CONFIG={apiOrigin:'http://127.0.0.1:"+apiPort+"'};",{headers:{'content-type':'application/javascript'}}):staticResponse(root,new URL(request.url).pathname),sitePort);
 return {id,close:async()=>{await Promise.all([new Promise(done=>apiServer.close(done)),new Promise(done=>siteServer.close(done))]);DB.close();}};
}
