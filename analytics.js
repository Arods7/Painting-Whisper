// Aggregate page loads only: no visitor identifier, cookie, IP, query search or referrer.
(function(){
 'use strict';
 if(navigator.webdriver||navigator.doNotTrack==='1'||document.visibilityState==='prerender')return;
 var configured=window.PW_CONFIG&&window.PW_CONFIG.apiOrigin;
 var production=['paintingwhisper.art','www.paintingwhisper.art'].includes(location.hostname);
 if(!production&&!configured)return;
 var origin=configured||(production?'https://api.paintingwhisper.art':'');
 try{var api=new URL(origin);if(api.protocol!=='https:'&&!(api.protocol==='http:'&&['127.0.0.1','localhost'].includes(api.hostname)))return;origin=api.origin;}catch{return;}
 var path=location.pathname;
 if(path==='/index.html')path='/';
 if(path==='/channel.html'){
  var id=new URLSearchParams(location.search).get('id')||'';if(!/^tg_[a-z0-9_]{1,100}$/.test(id))return;
  path+='?id='+id;
 }else if(!['/','/archive.html','/about.html'].includes(path)&&!/^\/art\/[a-z0-9_]+\/$/.test(path))return;
 var eventId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 var sent=false;
 function count(){
  if(sent||document.visibilityState!=='visible')return;sent=true;
  fetch(origin+'/api/analytics/view',{method:'POST',headers:{'content-type':'text/plain;charset=UTF-8'},body:JSON.stringify({event_id:eventId,path}),credentials:'omit',keepalive:true,referrerPolicy:'no-referrer'}).catch(function(){});
 }
 // Counting must never delay rendering or a gallery interaction.
 if('requestIdleCallback' in window)requestIdleCallback(count,{timeout:2500});else setTimeout(count,1200);
 document.addEventListener('visibilitychange',count);
})();
