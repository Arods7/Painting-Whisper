(function(){
'use strict';
var origin=(window.PW_CONFIG&&window.PW_CONFIG.apiOrigin)||'';
try{var parsed=new URL(origin);if(parsed.protocol!=='https:'&&!(parsed.protocol==='http:'&&['127.0.0.1','localhost'].includes(parsed.hostname)))origin='';else origin=parsed.origin;}catch(e){origin='';}
function mediaUrl(value){if(typeof value!=='string')return false;try{var u=new URL(value);return u.origin===origin&&!u.username&&!u.password&&/^\/api\/media\/[a-f0-9]{64}$/.test(u.pathname)&&!u.search&&!u.hash;}catch(e){return false;}}
function normalize(a){
 if(!a||typeof a!=='object'||!/^tg_[a-z0-9_]{1,100}$/.test(a.key)||!mediaUrl(a.image_file))return null;
 var required=['fa','artist_name_fa','desc_fa'];if(required.some(k=>typeof a[k]!=='string'||!a[k].trim()))return null;
 var clean={key:a.key,source_kind:a.source_kind==='manual'?'manual':'telegram',image_file:a.image_file,thumb_file:a.image_file,style_sources:[]};
 ['fa','en','artist_name_fa','artist_en','year_fa','en_year','medium_fa','dims_fa','location_fa','nationality_fa','desc_fa','source_name','published_at'].forEach(k=>{clean[k]=typeof a[k]==='string'?a[k].slice(0,k==='desc_fa'?6000:300):'';});
 clean.artist_fa=clean.artist_name_fa;clean.styles_fa=Array.isArray(a.styles_fa)?a.styles_fa.filter(v=>typeof v==='string'&&v.length<=80).slice(0,12):[];clean.palette=Array.isArray(a.palette)?a.palette.filter(v=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)).slice(0,8):[];
 clean.images=Array.isArray(a.images)?a.images.filter(mediaUrl).slice(0,30):[clean.image_file];
 try{var source=new URL(a.source_url);clean.source_url=source.protocol==='https:'&&!source.username&&!source.password?source.href:'';}catch(e){clean.source_url='';}
 return clean;
}
async function get(path,signal){var response=await fetch(origin+path,{signal,credentials:'omit',cache:'no-store'});if(!response.ok)throw Error('catalog_unavailable');return response.json();}
window.PW_getChannelArtwork=async function(id){if(!origin||!/^tg_[a-z0-9_]{1,100}$/.test(id))return null;try{return normalize(await get('/api/artworks/'+encodeURIComponent(id),AbortSignal.timeout(10000)));}catch(e){return null;}};
window.PW_CATALOG_READY=(async function(){
 if(!origin||document.body.classList.contains('channel-page'))return [];
 var result=[],seen=new Set(),cursor='',cursors=new Set(),signal=AbortSignal.timeout(10000);
 try{
  for(var page=0;page<50;page++){
   var data=await get('/api/artworks?limit=100'+(cursor?'&cursor='+encodeURIComponent(cursor):''),signal);
   if(!Array.isArray(data.items))throw Error('invalid_catalog');
   data.items.forEach(a=>{var clean=normalize(a);if(clean&&!seen.has(clean.key)){seen.add(clean.key);result.push(clean);}});
   if(!data.next_cursor)return result;
   if(typeof data.next_cursor!=='string'||data.next_cursor.length>300||cursors.has(data.next_cursor))throw Error('invalid_cursor');
   cursor=data.next_cursor;cursors.add(cursor);
  }
  return result;
 }catch(e){window.PW_CATALOG_ERROR=true;return [];}
})();
})();
