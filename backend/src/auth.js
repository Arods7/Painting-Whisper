import {fail,jsonBody} from './validation.js';
const enc=new TextEncoder(),WINDOW=15*60*1000,SESSION=8*60*60*1000,ITERATIONS=100000;
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
const unhex=value=>Uint8Array.from(value.match(/../g)||[],v=>parseInt(v,16));
const query=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const reply=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});
export async function sameSecret(supplied,expected) {
 if(typeof expected!=='string'||expected.length<32||expected.length>256||typeof supplied!=='string'||supplied.length>256)return false;
 const hashes=await Promise.all([supplied,expected].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
 const a=new Uint8Array(hashes[0]),b=new Uint8Array(hashes[1]);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
function browserOrigin(request){const origin=new URL(request.url).origin;if(request.headers.get('origin')!==origin)fail(403,'origin_denied','این درخواست مجاز نیست.');}
function local(request){const u=new URL(request.url);return u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname);}
function cookieName(request){return local(request)?'pw_admin_local':'__Host-pw_admin';}
function cookie(request,value,seconds){return cookieName(request)+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(local(request)?'':'; Secure');}
function sessionToken(request){const value=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName(request)+'='));return value?.slice(cookieName(request).length+1)||'';}
async function digest(value){return hex(await crypto.subtle.digest('SHA-256',enc.encode(value)));}
function credentials(body,setting=false){
 if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'invalid_credentials','اطلاعات ورود معتبر نیست.');
 if(typeof body.username!=='string'||typeof body.password!=='string')fail(400,'invalid_credentials','نام کاربری و رمز عبور را وارد کن.');
 const username=body.username.trim().toLowerCase(),password=body.password;
 if(!/^[a-z0-9][a-z0-9_.-]{2,63}$/.test(username))fail(400,'invalid_username','نام کاربری باید ۳ تا ۶۴ حرف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.');
 if(password.length>(256)||Array.from(password).length<(setting?15:1))fail(400,'invalid_password',setting?'رمز عبور باید بین ۱۵ تا ۲۵۶ نویسه باشد.':'نام کاربری یا رمز عبور درست نیست.');
 return {username,password};
}
async function passwordHash(env,password,salt,iterations=ITERATIONS){
 if(!env.AUTH_PEPPER||env.AUTH_PEPPER.length<32)fail(503,'auth_not_configured','ورود با رمز عبور هنوز آماده نشده است.');
 const pepper=await crypto.subtle.importKey('raw',enc.encode(env.AUTH_PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const prehash=await crypto.subtle.sign('HMAC',pepper,enc.encode(password));
 const key=await crypto.subtle.importKey('raw',prehash,'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:unhex(salt),iterations},key,256));
}
async function rateLimit(request,env,username){
 const time=Date.now(),ip=request.headers.get('cf-connecting-ip')||'local';
 for(const [name,max] of [['ip:'+ip,10],['username:'+username,10],['all',60]]){
  const bucket=await digest(String(env.AUTH_PEPPER)+':'+name);
  const row=await query(env,'INSERT INTO login_limits(bucket,window_start,attempts) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN window_start<=? THEN 1 ELSE attempts+1 END,window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END RETURNING attempts',bucket,time,time-WINDOW,time-WINDOW).first();
  if(row.attempts>max)fail(429,'login_limited','تعداد تلاش‌ها زیاد است؛ ۱۵ دقیقه بعد دوباره امتحان کن.');
 }
}
async function issueSession(request,env,revision){
 const token=hex(crypto.getRandomValues(new Uint8Array(32))),time=Date.now();
 await env.DB.batch([
  query(env,'DELETE FROM admin_sessions WHERE expires_at<=? OR last_seen<=?',time,time-WINDOW),
  query(env,'DELETE FROM login_limits WHERE window_start<=?',time-WINDOW),
  query(env,'INSERT INTO admin_sessions(token_hash,account_revision,expires_at,last_seen) VALUES(?,?,?,?)',await digest(token),revision,time+SESSION,time)
 ]);
 return reply({ok:true},200,{'set-cookie':cookie(request,token,SESSION/1000)});
}
export async function requireAdmin(request,env){
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)fail(403,'origin_denied','این درخواست مجاز نیست.');
 const authorization=request.headers.get('authorization');
 if(authorization){if(await sameSecret(authorization.replace(/^Bearer /,''),env.ADMIN_TOKEN))return;fail(401,'unauthorized','دسترسی مدیریت معتبر نیست.');}
 const token=sessionToken(request);if(!/^[a-f0-9]{64}$/.test(token))fail(401,'unauthorized','برای ادامه وارد حساب مدیریت شو.');
 if(!['GET','HEAD'].includes(request.method))browserOrigin(request);
 const time=Date.now(),tokenHash=await digest(token);
 const result=await query(env,'UPDATE admin_sessions SET last_seen=? WHERE token_hash=? AND expires_at>? AND last_seen>? AND account_revision=(SELECT revision FROM admin_account WHERE id=1) RETURNING token_hash',time,tokenHash,time,time-WINDOW).first();
 if(!result)fail(401,'unauthorized','نشست پایان یافته است؛ دوباره وارد شو.');
}
export async function authRoute(request,env){
 const path=new URL(request.url).pathname,method=request.method;
 if(path==='/api/auth/status'&&method==='GET'){const row=await query(env,'SELECT id FROM admin_account WHERE id=1').first();return reply({configured:!!row});}
 if(method!=='POST')fail(405,'method_not_allowed','این روش مجاز نیست.');
 browserOrigin(request);
 if(path==='/api/auth/logout'){
  const token=sessionToken(request);if(/^[a-f0-9]{64}$/.test(token))await query(env,'DELETE FROM admin_sessions WHERE token_hash=?',await digest(token)).run();
  return reply({ok:true},200,{'set-cookie':cookie(request,'',0)});
 }
 if(!['/api/auth/login','/api/auth/setup'].includes(path))fail(404,'not_found','مسیر پیدا نشد.');
 const body=await jsonBody(request),{username,password}=credentials(body,path.endsWith('/setup'));
 if(path.endsWith('/setup')){
  // Initial setup and recovery always require the existing recovery credential.
  const key=(request.headers.get('authorization')||'').replace(/^Bearer /,'');
  if(!await sameSecret(key,env.ADMIN_TOKEN))fail(401,'unauthorized','کلید راه‌اندازی معتبر نیست.');
  const old=await query(env,'SELECT revision FROM admin_account WHERE id=1').first();
  if(old&&body.replace_existing!==true)fail(409,'account_exists','حساب مدیریت از قبل ساخته شده است. برای تغییر، بازیابی حساب را انتخاب کن.');
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),hash=await passwordHash(env,password,salt),revision=(old?.revision||0)+1;
  const result=old?await query(env,'UPDATE admin_account SET username=?,password_hash=?,salt=?,iterations=?,revision=?,updated_at=? WHERE id=1 AND revision=?',username,hash,salt,ITERATIONS,revision,new Date().toISOString(),old.revision).run():await query(env,'INSERT INTO admin_account(id,username,password_hash,salt,iterations,revision,updated_at) VALUES(1,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',username,hash,salt,ITERATIONS,revision,new Date().toISOString()).run();
  if(!result.meta.changes)fail(409,'account_changed','حساب تغییر کرده است؛ صفحه را تازه‌سازی کن.');
  return issueSession(request,env,revision);
 }
 await rateLimit(request,env,username);
 const account=await query(env,'SELECT * FROM admin_account WHERE id=1').first();
 if(!account)fail(503,'account_not_configured','ابتدا حساب مدیریت را راه‌اندازی کن.');
 const hash=await passwordHash(env,password,account.salt,account.iterations);
 const valid=await sameSecret(hash,account.password_hash);
 if(!valid||username!==account.username)fail(401,'invalid_credentials','نام کاربری یا رمز عبور درست نیست.');
 return issueSession(request,env,account.revision);
}
