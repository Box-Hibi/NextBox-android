'use strict';
// Use the same queue as the notification, downloads and mini-player.
let exploration=null;
const localExplore=()=>db.src==='local'||navigator.onLine===false||isPaused('streaming');
function exploreBatch(past,remote=[]){
 const local=localExplore(),mode=local?'offline':'personal';
 const valid=t=>!db.skips?.[t.id]&&!(db.hideClips&&t.clip);
 const takeNew=(a,avoid)=>{
  const ids=new Set(avoid.map(t=>t.id)),keys=new Set(avoid.map(mixKey)),out=[];
  for(const t of a){
   const k=mixKey(t);
   if(!valid(t)||ids.has(t.id)||keys.has(k))continue;
   ids.add(t.id);keys.add(k);out.push(t);
   if(out.length===8)break
  }
  return out
 };
 const fresh=local?[]:flowTracks('discover',past);
 const pool=[...(local?[]:remote),...fresh];
 let batch=takeNew(pool,past);
 if(batch.length<4)batch=takeNew([...pool,...flowTracks(mode,past)],past);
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
 return `<article class="expCard" data-index="${i}">
  ${db.lightMode?'':artwork(t,false,'expBlur')}
  ${B('expToggle',artwork(t,i===0,'expCover')+'<span class="expState"></span>','expArt',i,'Reproducir o pausar')}
  <div class="expDetails">
   <div class="expText"><h2>${esc(t.title)}</h2><p>${esc(t.artist)}</p>
    <small class="expHint"></small>
   </div>
   <div class="expActs">
    ${I('expLike','heart','Favorito',i,fav(t),26)}
    ${I('expSave','plus','Añadir a playlist',i,false,25)}
   </div>
  </div>
  <div class="expRail"><i></i></div>
 </article>`
}
function exploreLabel(){
 return tr('Explora','Explore')
}
function beginExplore(){
 if(exploration)leaveExplore();
 const root=$('#discovery'),tracks=exploreBatch([]);
 const d=exploration={tracks,idx:0,seen:[],pending:null,ready:false,buffer:[],request:null};
 main.inert=true;$('footer').inert=true;
 root.hidden=false;root.setAttribute('aria-label',exploreLabel());
 root.innerHTML='<div class="expTop">'+I('expExit','close','Cerrar')+'<strong>'+icon('explore',false,21)+exploreLabel()+'</strong></div>'+
  (tracks.length?'<div class="expScroll"></div><div class="expNav">'+I('expMove','up','Anterior',-1)+I('expMove','down','Siguiente',1)+'</div>':
  '<div class="expEmpty">'+empty('music',tr('Busca canciones o añade música a tu biblioteca para empezar.','Find songs or add music to your library to get started.'))+primary('explore','sync','Reintentar')+'</div>');
 root.querySelector('button').focus({preventScroll:true});
 if(!tracks.length)return;
 const sc=d.sc=$('.expScroll');
 sc.addEventListener('scroll',()=>{
  clearTimeout(d.timer);
  d.timer=setTimeout(()=>{
   if(exploration!==d||!sc.clientHeight)return;
   const i=Math.round(sc.scrollTop/sc.clientHeight);
   if(i!==d.idx)moveExplore(i)
  },100)
 },{passive:true});
 d.resize=new ResizeObserver(()=>{if(exploration===d)sc.scrollTop=d.idx*sc.clientHeight});
 d.resize.observe(sc);
 renderExplore(d);
 flowSession=null;autoTail=null;opening='';
 send('start',{queue:tracks,i:0,video:false,flow:true,explore:true})
}
function leaveExplore(){
 const d=exploration;if(!d)return;
 exploration=null;clearTimeout(d.timer);clearTimeout(d.timeout);d.resize?.disconnect();
 $('#discovery').hidden=true;$('#discovery').replaceChildren();
 main.inert=false;$('footer').inert=false;
 if(d.sc)send('endFlow');
 $('.openExplore')?.focus({preventScroll:true})
}
function renderExplore(d){
 const sc=d.sc;
 sc.innerHTML=d.tracks.map(exploreCard).join('');
 sc.scrollTop=d.idx*sc.clientHeight;
 updateExplore(d)
}
function updateExplore(d){
 const i=d.idx,el=d.sc.children[i];if(!el)return;
 const active=d.ready&&current()?.id===d.tracks[i].id;
 const status=!active||state.waiting&&state.play?'wait':state.error?'retry':state.play?'play':'pause';
 const bubble=el.querySelector('.expState');
 if(bubble.dataset.mode!==status){
  bubble.dataset.mode=status;
  bubble.innerHTML=status==='play'?'':status==='wait'?'<i></i>':icon(status==='retry'?'sync':'play',false,28)
 }
 el.querySelector('.expRail i').style.transform='scaleX('+(active&&state.dur?Math.min(1,state.ms/state.dur):0)+')';
 const hint=el.querySelector('.expHint');
 const label=status==='retry'?tr('Toca para reintentar','Tap to retry'):i===d.tracks.length-1?
  (d.request?tr('Buscando más música…','Finding more music…'):tr('Sin más canciones disponibles','No more songs available')):
  tr('Desliza hacia arriba ↑','Swipe up ↑');
 if(hint.textContent!==label)hint.textContent=label;
 for(const btn of $$('.expNav button'))btn.disabled=!d.tracks[i+(+btn.dataset.a)];
 for(const node of d.sc.children)node.inert=node!==el
}
function moveExplore(i){
 const d=exploration,t=d?.tracks[i];if(!t||i===d.idx)return;
 d.idx=i;d.sc.scrollTop=i*d.sc.clientHeight;
 d.pending=t.id;d.since=performance.now();
 send('skip',{i,exploreId:t.id});
 updateExplore(d)
}
function syncExplore(v){
 const d=exploration;if(!d.sc)return;
 if(v.exploring===false){
  if(d.ready)leaveExplore();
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
 expToggle(i){
  const d=exploration;
  if(+i!==d.idx)return moveExplore(+i);
  if(state.error)send('skip',{i:+i,exploreId:d.tracks[i].id});else send('toggle')
 },
 expLike(i){
  const d=exploration,t=d.tracks[i];toggleLike(t);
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
