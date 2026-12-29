(function(){
 'use strict';
 const $=id=>document.getElementById(id),all=window.ARTWORKS||[],host=$('cinema');if(!host||!all.length)return;
 const dayParts={};new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Tehran',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date()).forEach(p=>dayParts[p.type]=p.value);
 const day=Math.floor(Date.UTC(+dayParts.year,+dayParts.month-1,+dayParts.day)/86400000),today=all[((day%all.length)+all.length)%all.length];
 const curated=['grande_jatte','paris_rainy','water_lilies','pourville','wheatstacks','normandy_train','starry_night','great_wave','cafe_terrace','impression_sunrise','poppy_field','wheatfield_crows'];
 const wide=all.filter(a=>a.key!==today.key&&curated.includes(a.key)),pool=wide.length>=5?wide:all.filter(a=>a.key!==today.key);
 const start=day%pool.length,artworks=[today];for(let n=0;n<Math.min(5,pool.length);n++)artworks.push(pool[(start+n)%pool.length]);
 let index=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,infoOpen=false,pinned=false,hover=false,focus=false,loadingPlayer=null,touchX=null,renderToken=0;
 const figures=[],link=$('cinema-info-link'),caption=$('cinema-caption');caption.inert=true;
 const detail=a=>['manual','telegram'].includes(a.source_kind)?'channel.html?id='+encodeURIComponent(a.key):'art/'+a.key+'/';
 function imageFor(a,img,priority){
  img.alt=a.fa+' — '+(a.artist_name_fa||a.artist_fa||'');img.decoding='async';img.fetchPriority=priority;
  if(a.responsive_sources){img.srcset=a.responsive_sources.map(s=>s.src+' '+s.width+'w').join(', ');img.sizes='100vw';}
  img.onerror=function(){if(a.source_kind)return;img.onerror=null;img.removeAttribute('srcset');img.src='thumbs/'+a.key+'.webp';};
  img.src=a.image_file||'web_images/'+a.key+'.webp';
 }
 function add(a){const figure=document.createElement('figure');figure.className='cinema-slide';figure.setAttribute('role','group');figure.setAttribute('aria-roledescription','اسلاید');figure.setAttribute('aria-label',a.fa);figure.setAttribute('aria-hidden','true');figure.appendChild(document.createElement('img'));$('cinema-images').appendChild(figure);figures.push(figure);}
 artworks.forEach(add);
 function load(n,priority='low'){const img=figures[n].querySelector('img');if(!img.hasAttribute('src'))imageFor(artworks[n],img,priority);}
 function setInfo(value){infoOpen=value;link.setAttribute('aria-expanded',String(value));$('cinema-info').hidden=!value;if(value&&window.PW_closePlayer)window.PW_closePlayer();}
 function render(announce=false){
  const target=index,a=artworks[target],ticket=++renderToken;load(target,'high');const image=figures[target].querySelector('img');
  function show(){
   if(ticket!==renderToken)return;
   host.classList.add('has-image');caption.inert=false;
   figures.forEach((f,n)=>{f.classList.toggle('is-active',n===target);f.setAttribute('aria-hidden',String(n!==target));});
   $('cinema-title').textContent=a.fa;link.href=detail(a);$('cinema-art-link').href=detail(a);$('cinema-artist').textContent=a.artist_name_fa||a.artist_fa||'';$('cinema-concept').textContent=a.desc_fa||'';$('cinema-year').textContent=a.year_fa||'';
   $('cinema-count').textContent=String(target+1).padStart(2,'0')+' — '+String(artworks.length).padStart(2,'0');
   if(announce)$('cinema-status').textContent=a.fa+'، '+(target+1).toLocaleString('fa-IR')+' از '+artworks.length.toLocaleString('fa-IR');
   const next=()=>load((target+1)%artworks.length);if('requestIdleCallback' in window)requestIdleCallback(next,{timeout:3500});else setTimeout(next,1800);
  }
  if(image.complete&&image.naturalWidth)show();else image.addEventListener('load',show,{once:true});
 }
 function move(direction,manual=false){index=(index+direction+artworks.length)%artworks.length;pinned=false;setInfo(false);render(manual);}
 function pauseUI(){const button=$('cinema-pause');button.setAttribute('aria-pressed',String(paused));button.setAttribute('aria-label',paused?'شروع نمایش خودکار':'توقف نمایش خودکار');button.innerHTML=window.pwIcon(paused?'play':'pause');}
 $('cinema-prev').onclick=()=>move(-1,true);$('cinema-next').onclick=()=>move(1,true);$('cinema-pause').onclick=()=>{paused=!paused;pauseUI();};
 link.addEventListener('pointerenter',()=>{if(matchMedia('(hover:hover)').matches)setInfo(true);});caption.addEventListener('pointerleave',()=>{if(!pinned&&!caption.contains(document.activeElement))setInfo(false);});
 link.addEventListener('focus',()=>setInfo(true));caption.addEventListener('focusout',event=>{if(!pinned&&!caption.contains(event.relatedTarget))setInfo(false);});
 link.addEventListener('keydown',event=>{if(event.key===' '){event.preventDefault();link.click();}});
 link.onclick=event=>{event.preventDefault();pinned=!pinned;setInfo(pinned);};
 $('cinema-info-close').onclick=()=>{link.focus({preventScroll:true});pinned=false;setInfo(false);};
 document.addEventListener('click',event=>{if(infoOpen&&!caption.contains(event.target)){pinned=false;setInfo(false);}});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){pinned=false;setInfo(false);}if(event.target.closest('input,select,textarea,.mplayer')||infoOpen)return;if(event.key==='ArrowRight')move(1,true);if(event.key==='ArrowLeft')move(-1,true);});
 host.addEventListener('pointerenter',()=>hover=true);host.addEventListener('pointerleave',()=>hover=false);host.addEventListener('focusin',()=>focus=true);host.addEventListener('focusout',event=>focus=host.contains(event.relatedTarget));
 $('cinema-images').addEventListener('touchstart',event=>{touchX=event.touches[0]?.clientX;},{passive:true});$('cinema-images').addEventListener('touchend',event=>{if(touchX===null)return;const delta=event.changedTouches[0].clientX-touchX;if(Math.abs(delta)>55)move(delta<0?1:-1,true);touchX=null;},{passive:true});
 $('cinema-music').onclick=async()=>{
  const button=$('cinema-music');pinned=false;setInfo(false);
  if(button.getAttribute('aria-expanded')==='true'){window.PW_closePlayer?.();return;}
  button.disabled=true;button.setAttribute('aria-busy','true');
  try{window.PW_PLAYER_DAY=day;if(!loadingPlayer)loadingPlayer=import('./player.js?v=cinema-20261228-1');await loadingPlayer;window.PW_openPlayer?.();}
  catch{loadingPlayer=null;$('cinema-status').textContent='پلیر بارگذاری نشد؛ دوباره امتحان کن.';}
  finally{button.disabled=false;button.removeAttribute('aria-busy');}
 };
 window.addEventListener('pw:player-state',event=>$('cinema-music').setAttribute('aria-expanded',String(event.detail.open)));
 render();pauseUI();setInterval(()=>{if(!paused&&(!hover||document.activeElement===$('cinema-pause'))&&(!focus||document.activeElement===$('cinema-pause'))&&!infoOpen&&!document.hidden&&!document.querySelector('.mplayer.is-expanded'))move(1);},10000);
 Promise.resolve(window.PW_CATALOG_READY||[]).then(imported=>{imported.slice(0,2).forEach(a=>{if(artworks.some(x=>x.key===a.key))return;artworks.push(a);add(a);});$('cinema-count').textContent=String(index+1).padStart(2,'0')+' — '+String(artworks.length).padStart(2,'0');});
 const initialDay=day;function checkDay(){const p={};new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Tehran',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date()).forEach(x=>p[x.type]=x.value);if(Math.floor(Date.UTC(+p.year,+p.month-1,+p.day)/86400000)!==initialDay)location.reload();}
 setInterval(checkDay,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});
})();
