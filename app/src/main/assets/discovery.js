'use strict';
// Use the same queue as the notification, downloads and mini-player.
let exploration=null;
const localExplore=()=>db.src==='local'||navigator.onLine===false||isPaused('streaming');
function exploreBatch(past,remote=[]){
 const local=localExplore(),mode=local?'offline':'personal';
 const hidden=new Set(db.hiddenTracks||[]);
 const valid=t=>!hidden.has(t.id)&&!db.skips?.[t.id]&&!(db.hideClips&&t.clip);
 const takeNew=(a,avoid)=>{
  const ids=new Set(avoid.map(t=>t.id)),keys=new Set(avoid.map(mixKey)),out=[];
  // Spread clips through the queue and avoid back-to-back artists when possible.
  const pool=a.filter(valid);
  let last=avoid.length?performer(avoid.at(-1)):'';
  while(pool.length){
   const wantClip=out.length%3===0;
   let pick=pool.findIndex(t=>!!t.clip===wantClip&&performer(t)!==last);
   if(pick<0)pick=pool.findIndex(t=>performer(t)!==last);
   const [t]=pool.splice(Math.max(0,pick),1);
   const k=mixKey(t);
   if(ids.has(t.id)||keys.has(k))continue;
   ids.add(t.id);keys.add(k);out.push(t);last=performer(t);
   if(out.length===8)break
  }
  return out
 };
 const fresh=local?[]:flowTracks('discover',past);
 const clips=local||db.hideClips?[]:personalized(feedTracks().filter(t=>t.clip)).slice(0,24);
 const pool=[...(local?[]:remote),...fresh,...clips];
 let batch=takeNew(pool,past);
 if(batch.length<8)batch=takeNew([...pool,...flowTracks(mode,past)],past);
 if(batch.length||!past.length)return batch;
 // Recycle a small collection only after running out of new matches.
 const available=flowTracks(mode);
 for(const n of [12,5,2,1]){
  batch=takeNew(available,past.slice(-n));
  if(batch.length)return batch
 }
 return []
}
function exploreCard(t,i){
 const label=t.clip?tr('Videoclip','Music video'):tr('Canción','Song');
 return `<article class="expCard" data-index="${i}">
  ${db.lightMode?'':artwork(t,false,'expBlur')}
  <div class="expStage">
   ${B('expToggle',artwork(t,'onview','expCover')+'<span class="expState"></span>','expArt',i,'Reproducir o pausar')}
  </div>
  <div class="expDetails">
   <div class="expText">
    <div class="expKind">${icon(t.clip?'video':'music',false,16)}${label}</div>
    <h2>${esc(t.title)}</h2><p>${esc(t.artist)}</p>
    <small class="expHint"></small>
   </div>
   <div class="expActs">
    ${I('expLike','heart','Favorito',i,fav(t),26)}
    ${I('expSave','plus','Añadir a playlist',i,false,25)}
   </div>
  </div>
  <div class="expTimeline"><div class="expRail"><i></i></div><span></span></div>
 </article>`
}
// The video is a native TextureView over the WebView. Hide it during a drag,
// while a sheet is open or while Android confirms the new queue position.
// Attach before the first frame. The native view stays transparent until ready.
function exploreBox(){
 const d=exploration;
 if(!d?.sc||!d.ready||d.pending||d.scrolling||!foreground||document.hidden||
    !state.video||d.tracks[d.idx]?.id!==current()?.id)return null;
 return d.sc.children[d.idx]?.querySelector('.expArt')
}
function exploreVideo(d,el,active){
 const t=d.tracks[d.idx],button=$('[data-do=expVideo]');
 const capable=videoCapable(t)&&!localExplore()&&!isPaused('video')&&!db.hideClips;
 const enabled=active&&!!state.video;
 button.hidden=!capable&&!enabled;
 button.disabled=!active;
 const label=enabled?tr('Solo audio','Audio only'):tr('Ver vídeo','Watch video');
 if(button.getAttribute('aria-label')!==label){
  button.innerHTML=icon(enabled?'headphones':'video',false,23);
  button.setAttribute('aria-label',label);button.title=label
 }
 button.classList.toggle('active',enabled);
 const key=t.id+'|'+enabled+'|'+!!state.videoReady+'|'+state.aspect;
 if(d.layout!==key){
  d.layout=key;
  el.classList.toggle('withClip',enabled);
  el.style.setProperty('--clipRatio',Math.max(.65,Math.min(2.4,state.aspect||16/9)));
  requestAnimationFrame(videoBox)
 }
 if(!active||!capable||enabled||!t.clip||d.manualAudio||d.attempt===t.id||
   !state.playing||state.metered!==false||state.low||state.dataRestricted||
   db.lightMode||!foreground||document.hidden||dialog||d.scrolling||d.autoplay)return;
 // Defer the extra stream so fast swipes never start a series of decoders.
 d.autoplay=setTimeout(()=>{
  d.autoplay=null;
  if(exploration!==d||d.pending||d.scrolling||current()?.id!==t.id||state.video||db.lightMode||db.hideClips||
   d.manualAudio||d.attempt===t.id||!state.playing||state.metered!==false||state.low||
   state.dataRestricted||!foreground||document.hidden||dialog||localExplore()||isPaused('video'))return;
  d.attempt=t.id;send('exploreVideo',{track:t.id,enabled:true,auto:true})
 },380)
}
function exploreLabel(){
 return tr('Explora','Explore')
}
// Count only short, stationary taps on the current card. Keep keyboard
// activation and dedicated action buttons immediate.
function exploreTaps(d){
 const sc=d.sc;
 let down,count=0,timer;
 const reset=d.resetTaps=()=>{clearTimeout(timer);count=0;down=null};
 sc.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||e.target.closest('button:not(.expArt)'))return reset();
  down={x:e.clientX,y:e.clientY,time:e.timeStamp}
 });
 sc.addEventListener('pointercancel',reset);
 sc.addEventListener('pointermove',e=>{
  if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>14)reset()
 });
 sc.addEventListener('click',e=>{
  if(!e.detail||e.target.closest('button:not(.expArt)'))return reset();
  e.stopPropagation();
  const card=e.target.closest('.expCard'),t=d.tracks[d.idx];
  const currentCard=()=>exploration===d&&card===d.focused&&d.ready&&!d.pending&&
   !d.scrolling&&!dialog&&!document.hidden&&t.id===current()?.id;
  if(!down||e.timeStamp-down.time>380||!currentCard())return reset();
  down=null;
  clearTimeout(timer);
  if(++count===3){
   reset();
   if(!fav(t))discoveryActions.expLike(d.idx,false);
   if(!fav(t))return;
   const like=card.querySelector('[data-do=expLike]');
   animate(like,[{transform:'scale(.85)'},{transform:'scale(1.32)'},{transform:'none'}],400);
   // The native video surface covers the artwork. Show feedback beside
   // the like button in that case, outside the video rectangle.
   const heart=document.createElement('span');
   heart.className='expBurst';heart.setAttribute('aria-hidden','true');
   heart.innerHTML=icon('heart',true,86);
   const b=card.getBoundingClientRect(),a=like.getBoundingClientRect();
   const clip=card.classList.contains('withClip');
   heart.style.left=(clip?a.left-b.left-50:Math.max(50,Math.min(b.width-50,e.clientX-b.left)))+'px';
   heart.style.top=(clip?a.top-b.top+23:Math.max(96,Math.min(b.height-94,e.clientY-b.top)))+'px';
   card.append(heart);
   const fx=animate(heart,[{transform:'scale(.38) rotate(-12deg)',opacity:0},
    {transform:'scale(1.14)',opacity:1,offset:.28},{transform:'scale(1)',opacity:1,offset:.72},
    {transform:'translateY(-22px) scale(.85)',opacity:0}],760);
   if(fx)fx.onfinish=()=>heart.remove();else setTimeout(()=>heart.remove(),600);
   return
  }
  const toggle=e.target.closest('.expArt');
  timer=setTimeout(()=>{
   if(count===1&&toggle&&currentCard())discoveryActions.expToggle(d.idx);
   reset()
  },320)
 },true)
}
function beginExplore(){
 if(exploration)leaveExplore();
 const root=$('#discovery'),tracks=exploreBatch([]);
 const d=exploration={tracks,idx:0,seen:[],pending:null,ready:false,buffer:[],request:null};
 main.inert=true;$('footer').inert=true;
 root.hidden=false;root.setAttribute('aria-label',exploreLabel());
 root.innerHTML='<div class="expTop">'+I('expExit','close','Cerrar')+'<strong>'+icon('explore',false,21)+exploreLabel()+'</strong>'+(tracks.length?I('expVideo','video','Ver vídeo'):'')+'</div>'+
  (tracks.length?'<div class="expScroll"></div><div class="expNav">'+I('expMove','up','Anterior',-1)+B('expFull',icon('expand',false,18)+tr('Reproductor','Player'),'expFull')+I('expMove','down','Siguiente',1)+'</div>':
  '<div class="expEmpty">'+empty('music',tr('Busca canciones o añade música a tu biblioteca para empezar.','Find songs or add music to your library to get started.'))+primary('explore','sync','Reintentar')+'</div>');
 root.querySelector('button').focus({preventScroll:true});
 if(!tracks.length)return;
 const sc=d.sc=$('.expScroll');
 exploreTaps(d);
 sc.addEventListener('scroll',()=>{
  d.resetTaps();
  if(!d.scrolling){d.scrolling=true;if(state.video)videoBox()}
  clearTimeout(d.timer);
  d.timer=setTimeout(()=>{
   if(exploration!==d||!sc.clientHeight)return;
   const i=Math.round(sc.scrollTop/sc.clientHeight);
   d.scrolling=false;
   if(i!==d.idx)moveExplore(i);
   else {updateExplore(d);if(state.video)videoBox()}
  },100)
 },{passive:true});
 // The first notification is not a rotation. It may arrive after a fast first swipe.
 let lastHeight=sc.clientHeight;
 d.resize=new ResizeObserver(()=>{
  if(exploration!==d)return;
  const height=sc.clientHeight;
  if(height&&height!==lastHeight){
   if(!d.scrolling)sc.scrollTop=d.idx*height;
   lastHeight=height
  }
  if(state.video)requestAnimationFrame(videoBox)
 });
 d.resize.observe(sc);
 renderExplore(d);
 flowSession=null;autoTail=null;opening='';
 send('start',{queue:tracks,i:0,video:false,flow:true,explore:true})
}
function leaveExplore(keepVideo=false,ended=false){
 const d=exploration;if(!d)return;
 d.resetTaps?.();
 exploration=null;clearTimeout(d.autoplay);clearTimeout(d.timer);clearTimeout(d.timeout);d.resize?.disconnect();
 $('#discovery').hidden=true;$('#discovery').replaceChildren();
 main.inert=false;$('footer').inert=false;
 if(d.sc){
  send('texture',{w:0});
  if(!ended)send('endFlow',{keepVideo:keepVideo===true})
 }
 if(d.ready&&tab==='home'&&!page()&&player.hidden)draw();
 $('.openExplore')?.focus({preventScroll:true})
}
function renderExplore(d){
 const sc=d.sc;
 // Reuse decoded covers when the rolling queue drops old entries.
 const cards=new Map();
 for(const el of sc.children){
  if(!cards.has(el.key))cards.set(el.key,[]);
  cards.get(el.key).push(el)
 }
 const wanted=[];
 d.tracks.forEach((t,i)=>{
  const key=JSON.stringify([t.id,t.title,t.artist,t.cover,t.clip]);
  let el=cards.get(key)?.shift();
  if(!el){
   const template=document.createElement('template');template.innerHTML=exploreCard(t,i);el=template.content.firstElementChild;el.key=key
  }else{
   el.dataset.index=i;
   for(const b of el.querySelectorAll('[data-do]'))b.dataset.a=i
  }
  wanted.push(el)
 });
 // Preserve the visible card and its decoded artwork during pagination.
 const keep=new Set(wanted);
 for(const el of [...sc.children])if(!keep.has(el))el.remove();
 wanted.forEach((el,i)=>{if(sc.children[i]!==el)sc.insertBefore(el,sc.children[i]||null)});
 d.layout=null;
 sc.scrollTop=d.idx*sc.clientHeight;
 updateExplore(d)
}
function updateExplore(d){
 const i=d.idx,el=d.sc.children[i];if(!el)return;
 const active=d.ready&&!d.pending&&current()?.id===d.tracks[i].id;
 if(d.focused!==el){
  d.resetTaps();
  d.focused?.classList.remove('isCurrent','withClip');
  d.focused=el;el.classList.add('isCurrent');
  clearTimeout(d.autoplay);d.autoplay=null;
  if(d.track!==d.tracks[i].id){d.attempt=null;d.track=d.tracks[i].id}
  d.layout=null;
  animate(el.querySelector('.expText'),[{opacity:.35,transform:'translateY(10px)'},{opacity:1,transform:'none'}],300)
 }
 exploreVideo(d,el,active);
 $('[data-do=expFull]').disabled=!active;
 const stamp=el.querySelector('.expTimeline span');
 const clock=active?time(state.ms/1000)+(state.dur?' / '+time(state.dur/1000):''):'';
 if(stamp.textContent!==clock)stamp.textContent=clock;
 const status=!active||state.waiting&&state.play?'wait':state.error?'retry':state.play?'play':'pause';
 const bubble=el.querySelector('.expState');
 if(bubble.dataset.mode!==status){
  bubble.dataset.mode=status;
  bubble.innerHTML=status==='play'?'':status==='wait'?'<i></i>':icon(status==='retry'?'sync':'play',false,28)
 }
 el.querySelector('.expRail i').style.transform='scaleX('+(active&&state.dur?Math.min(1,state.ms/state.dur):0)+')';
 const hint=el.querySelector('.expHint');
 const label=active&&state.video&&!state.videoReady?tr('Cargando vídeo…','Loading video…'):status==='retry'?tr('Toca para reintentar','Tap to retry'):i===d.tracks.length-1?
  (d.request?tr('Buscando más música…','Finding more music…'):tr('Sin más canciones disponibles','No more songs available')):
  tr('Desliza hacia arriba ↑','Swipe up ↑');
 if(hint.textContent!==label)hint.textContent=label;
 for(const btn of $$('.expNav [data-do=expMove]'))btn.disabled=!d.tracks[i+(+btn.dataset.a)];
 for(const node of d.sc.children)node.inert=node!==el
}
function moveExplore(i){
 const d=exploration,t=d?.tracks[i];if(!t||i===d.idx)return;
 d.idx=i;
 d.sc.scrollTo({top:i*d.sc.clientHeight,behavior:motion()&&Math.abs(d.sc.scrollTop-i*d.sc.clientHeight)>d.sc.clientHeight*.9?'smooth':'instant'});
 d.pending=t.id;d.since=performance.now();
 send('skip',{i,exploreId:t.id});
 updateExplore(d)
}
function syncExplore(v){
 const d=exploration;if(!d.sc)return;
 if(v.exploring===false){
  if(d.ready)leaveExplore(false,true);
  return
 }
 if(!d.ready){
  if((!v.queue&&!v.exploring)||queue[0]?.id!==d.tracks[0].id)return;
  d.ready=true
 }
 if(!current()){leaveExplore();return}
 if(d.pending&&current().id!==d.pending&&performance.now()-d.since<1800)return;
 d.pending=null;
 const different=queue.length!==d.tracks.length||queue.some((t,i)=>t.id!==d.tracks[i].id);
 const moved=d.idx!==v.idx;
 d.idx=v.idx;
 if(different){
  d.tracks=queue.slice();d.sent=null;renderExplore(d)
 }else if(moved)d.sc.scrollTop=d.idx*d.sc.clientHeight;
 if(d.seen.at(-1)?.id!==current().id)d.seen=[...d.seen,current()].slice(-96);
 extendExplore(d);
 updateExplore(d)
}
function extendExplore(d){
 if(!d.ready||d.pending||!current())return;
 const left=queue.length-state.idx;
 if(left>6||d.sent&&performance.now()-d.sent<2500)return;
 const seed=current(),key=queue.length+'|'+state.idx+'|'+seed.id;
 if(!localExplore()&&!d.request&&!d.buffer.length&&canMixOnline(seed)&&d.lastSeed!==seed.id){
  d.lastSeed=seed.id;
  d.request={token:++token,seed};
  requestMix(seed,d.request.token);
  d.timeout=setTimeout(()=>{
   if(exploration===d&&d.request){d.request=null;extendExplore(d);updateExplore(d)}
  },7000)
 }
 if(left>3||d.request&&left>1||d.empty===key&&!d.buffer.length)return;
 const tracks=exploreBatch([...d.seen,...queue],d.buffer);
 d.buffer=[];
 if(!tracks.length){d.empty=key;return}
 d.sent=performance.now();d.empty='';
 send('flowMore',{i:state.idx,expected:queue.map(t=>t.id),tracks})
}
function exploreResponse(v){
 const d=exploration;
 if(!d?.request||v.token!==d.request.token)return false;
 const seed=d.request.seed;d.request=null;clearTimeout(d.timeout);
 const data=Array.isArray(v.data)?v.data:[];
 if(!localExplore()&&data.length){
  polish(data);rememberMix(seed,data);
  d.buffer=rankMix(seed,data,true,[...d.seen,...queue],12).filter(t=>!db.skips?.[t.id])
 }
 extendExplore(d);updateExplore(d);return true
}
const discoveryActions={
 explore:beginExplore,expExit:leaveExplore,expMove:n=>moveExplore(exploration.idx+(+n)),
 expFull(){
  if(!exploration?.ready||exploration.pending||!current())return;
  leaveExplore(true);full()
 },
 expVideo(){
  const d=exploration;
  if(!d?.ready||d.pending||!current()||d.scrolling)return;
  clearTimeout(d.autoplay);d.autoplay=null;
  d.attempt=current().id;d.manualAudio=!!state.video;
  send('exploreVideo',{track:d.attempt,enabled:!state.video})
 },
 expToggle(i){
  const d=exploration;
  if(+i!==d.idx)return moveExplore(+i);
  if(!d.ready||d.pending)return;
  if(state.error)send('skip',{i:+i,exploreId:d.tracks[i].id});else send('toggle')
 },
 expLike(i,feedback=true){
  const d=exploration,t=d.tracks[i];toggleLike(t,feedback);
  for(const el of d.sc.children){
   const index=+el.dataset.index;if(d.tracks[index].id!==t.id)continue;
   const b=el.querySelector('[data-do=expLike]');
   b.classList.toggle('active',fav(t));b.innerHTML=icon('heart',fav(t),26)
  }
 },
 expSave:i=>pickList([exploration.tracks[i]])
};
document.addEventListener('keydown',e=>{
 if(!exploration||dialog)return;
 if(e.key==='Escape')leaveExplore();
 if(e.key==='ArrowUp'||e.key==='ArrowDown'){
  e.preventDefault();moveExplore(exploration.idx+(e.key==='ArrowUp'?-1:1))
 }
});
