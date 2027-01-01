'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const main=$('main'), player=$('#player'), mini=$('#mini'), sheet=$('#sheet'), shade=$('#shade');
const esc=(s='')=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const send=(cmd,data={})=>window.Nyx?.send(cmd,JSON.stringify(data));
const real=t=>t&&typeof t.id==='string'&&!t.id.startsWith('demo:');
const videoKey=t=>t?.id?.match(/[?&]v=([a-zA-Z0-9_-]{11})(?:[&#]|$)/)?.[1]||'';
const videoCapable=t=>!!videoKey(t)&&t?.source==='YouTube';
let appVersion='2.2.0';
let db={interfaceMode:'glass',liquidMax:false,prismaLens:true,lensPrefs:{},iconPack:'classic',skipStyle:'double',name:'',discovery:'new',colorMode:'manual',cinema:false,theme:'#c8adff',style:'ripple',radius:16,face:'sans',avatar:0,backdrop:'art',shape:'glass',lineStyle:'solid',homeStyle:'flow',letterSize:32,letterAlign:'left',letterMotion:'sweep',softLines:true,tempo:1,dock:true,motion:true,blur:true,dynamic:true,likes:[],lists:[],history:[],searches:[],lyrics:{},lyricSource:{},offset:{},fx:{bands:[0,0,0,0,0],on:false,bass:0,space:0},src:'yt'};
const profileStore=nextboxProfile(window.Nyx,localStorage,message=>setTimeout(()=>toast(message),0));
profileStore.load(db);
if(db.interfaceMode?.startsWith?.('pack:')&&!activePack())db.interfaceMode='glass';
window.radioStorage=radioPreferences(profileStore,()=>db,localStorage,window.Nyx);
function commitField(key,value){
 const old=db[key];db[key]=value;
 if(profileStore.save(db,[key]))return true;
 db[key]=old;return false
}
function newListId(){
 return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
}
function assignListIds(){
 const used=new Set();
 let changed=false;
 const lists=db.lists.map(p=>{
  if(/^[a-f0-9]{32}$/.test(p.uid)&&!used.has(p.uid)){used.add(p.uid);return p}
  changed=true;const uid=newListId();used.add(uid);return {...p,uid}
 });
 return !changed||commitField('lists',lists)
}
if(profileStore.readable()&&db.lists.length)assignListIds();
function editPlaylist(index,patch){
 if(!db.lists[index])return false;
 const lists=db.lists.slice();lists[index]={...lists[index],...patch};
 return commitField('lists',lists)
}
db.style=migrateStyle(db.style);db.visual11=true;
if(!['soft','natural','up'].includes(db.hibiMood))db.hibiMood='up';db.hibiSpeaker='pulso';db.hibiLook='pulse';db.hibiComment='radio';
document.documentElement.lang=db.uiLang==='en'?'en':'es';
const save=()=>profileStore.save(db);
if(!db.visual12){
 db.likes=db.likes.filter(real);db.history=db.history.filter(real);
 db.lists.forEach(p=>p.tracks=p.tracks.filter(real));
 for(const o of [db.lyrics,db.offset])for(const key in o)if(key.startsWith('demo:'))delete o[key];
 db.visual12=true;if(!db.dynamic)db.backdrop='black';save();
}
let state={idx:0,ms:0,dur:0,repeat:0,speed:1},queue=[],library=[],stats={},tab='home',stack=[],dialog='',modalSong=null;
let q='',kind='song',filter='all',results=[],busy=false,failed=false,token=0,lyricBusy='',lastLine=-1,offsetScroll=0,searchTimer,toastTimer,rangeHeld=false,connected=false;
const current=()=>queue[state.idx], songs=a=>a.filter(t=>t.kind==='song'), fav=t=>db.likes.some(s=>s.id===t?.id);
const uniq=a=>[...new Map(a.map(t=>[t.id,t])).values()];
const all=()=>uniq([...library,...db.likes,...db.lists.flatMap(p=>p.tracks)]);
const page=()=>stack[stack.length-1];
function toast(s){const t=$('#toast');t.hidden=false;t.textContent=s;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,2700)}
function time(sec){let n=Math.floor(Math.max(0,sec||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
const motion=()=>db.motion&&NextUI.active()?.motion!=='none'&&!db.lightMode&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
function animate(el,frames,ms=340,delay=0){
 if(!motion()||!el?.animate)return;
 return el.animate(frames,{duration:ms*db.tempo*(NextUI.active()?.speed??100)/100,delay,easing:'cubic-bezier(.18,.78,.19,1)',fill:'backwards'});
}
function apply(){
 if(connected)surfaceTheme();
 duoInit();
 document.body.classList.toggle('green',greenUI());
 document.body.classList.toggle('amoled',!!db.amoled);document.body.classList.toggle('highContrast',!!db.highContrast);
 document.body.classList.toggle('lightMode',!!db.lightMode);

 document.body.dataset.density=activePack()?.density||db.density||'normal';document.body.dataset.deck=db.deckMode||'panel';
 document.body.dataset.icons=activePack()?.icons||db.iconPack;player.dataset.skip=useDuo("skipStyle")?"double":db.skipStyle;
 player.style.setProperty('--radius',db.radius+'px');player.style.setProperty('--accent',playerAccent());
 const water=!duoOn()&&glassMax.enabled();
 document.body.classList.toggle('liquidMax',water);
 if(water)glassMax.optics();
 const root=document.documentElement.style;
 root.setProperty('--accent',accent());root.setProperty('--glass',(water||db.blur)&&!db.lightMode?'blur(16px) saturate(145%)':'none');root.setProperty('--motion',motion()?220*db.tempo+'ms':'0ms');
 root.setProperty('--radius',db.radius+'px');
 document.body.dataset.face=db.face;
 document.body.dataset.backdrop=db.backdrop;document.body.dataset.shape=useDuo("shape")?"plain":db.shape;document.body.dataset.line=useDuo("lineStyle")?"solid":db.lineStyle;
 document.body.dataset.home=db.homeStyle;root.setProperty('--lyricSize',db.letterSize+'px');document.body.classList.toggle('still',!motion());
 document.body.classList.toggle('flat',!water&&!db.dock);document.body.classList.toggle('clear',!water&&!db.blur);
 NextUI.paint();
}
const englishUI={"Inicio":"Home","Perfil":"Profile","Buscar":"Search","Biblioteca":"Library","Explorar":"Explore","Mi música":"My music","Explorar por género":"Browse by genre","Búsquedas recientes":"Recent searches","Todo":"All","Locales":"Local","Vídeos":"Videos","Listas":"Lists","Álbumes":"Albums","Artistas":"Artists","Canciones":"Songs","Descargas":"Downloads","Tus playlists":"Your playlists","Importar playlist":"Import playlist","Crear playlist":"Create playlist","Favoritos":"Favorites","Historial":"History","Más sonadas":"Most played","Escuchadas hace poco":"Recently played","Tu música":"Your music","Selección rápida":"Quick picks","Vídeos musicales":"Music videos","Buscar videoclips":"Find videos","Preferencias":"Preferences","Temas":"Themes","Abrir playlist o tema":"Open playlist or theme","Apariencia":"Appearance","Colores, portada y movimiento":"Colors, covers and motion","Sonido":"Sound","Control flotante":"Floating controls","Reproducción":"Playback","Búsqueda":"Search","Datos y almacenamiento":"Data and storage","Copias de seguridad y descargas":"Backups and downloads","Acerca de Nextbox":"About Nextbox","Idiomas":"Languages","Radio · Enérgica":"Radio · Energetic","Velocidad, calidad y temporizador":"Speed, quality and sleep timer","Minimizar":"Minimize","Cerrar":"Close","A continuación":"Up next","Reproducir":"Play","Reproducir o pausar":"Play or pause","Pausar":"Pause","Anterior":"Previous","Siguiente":"Next","Favorito":"Favorite","Letra":"Lyrics","Cancelar":"Cancel","Guardar":"Save","Añadir":"Add","Volver":"Back","Notificaciones":"Notifications","Actualizar":"Refresh","Reintentar":"Retry","Personalizar":"Customize","Ver estadísticas":"View statistics","Aleatorio":"Shuffle","Hablar con DJ Hibi":"Speak to DJ Hibi","Añadir a playlist":"Add to playlist","Descargar":"Download","Compartir":"Share","Ecualizador":"Equalizer","Temporizador":"Sleep timer","Editar nombre":"Edit name","Exportar copia JSON":"Export JSON backup","Importar copia JSON":"Import JSON backup","Buscar en mi música":"Search my library","Mostrar el gato sobre otras aplicaciones":"Show the cat over other apps","Modo de repetición":"Repeat mode"};
Object.assign(englishUI,{"Sesión privada":"Private session","Artistas que sigues":"Artists you follow","Más de este artista":"More from this artist","Ocultar de recomendaciones":"Hide from recommendations","Datos y almacenamiento":"Data and storage","Caché de reproducción":"Playback cache","Canciones anteriores":"Previous tracks","Próximas canciones":"Upcoming tracks","Ninguna":"None","Espacio máximo":"Maximum space","Precarga con datos móviles":"Preload on mobile data","Comprobar canciones precargadas":"Check preloaded tracks","Vaciar caché":"Clear cache","Mejorar portadas descargadas":"Improve downloaded covers","Diagnóstico de reproducción":"Playback diagnostics","Restablecer preferencias de recomendación":"Reset recommendation preferences","Borrar historial, búsquedas y estadísticas":"Clear history, searches and statistics","Acerca de Nextbox":"About Nextbox","Compartir informe":"Share report","Ver estadísticas":"View statistics","Control flotante":"Floating controls","Guardar sin conexión":"Save offline","Notificaciones":"Notifications","Novedades":"What's new","Avisos en el teléfono":"Phone notifications","Parches automáticos":"Automatic patches","Ver artista":"View artist","Otras plataformas":"Other platforms","Elegir vídeo del teléfono":"Choose video from phone","Buscar videoclip":"Find music video","Reproducir después":"Play next","Añadir al final":"Add to queue","Añadir a una playlist":"Add to playlist","Radio de la canción":"Track radio","Vídeos musicales":"Music videos","Selección rápida":"Quick picks","Descargar para escuchar sin conexión":"Download for offline listening","Mezcla de voz":"Voice mix","Solo original":"Original only","Volver a la letra":"Back to lyrics","Abrir en otra aplicación":"Open in another app","Español":"Spanish","Inglés":"English","Japonés":"Japanese","Coreano":"Korean","Portugués":"Portuguese","Francés":"French","Italiano":"Italian","Alemán":"German","Chino":"Chinese","Movimiento":"Motion","Desenfoque":"Blur","Navegación flotante":"Floating navigation","Detener la radio":"Stop radio","Radio en directo":"Live radio","Activada":"Enabled","Desactivada":"Disabled","Cambiar foto":"Change photo","Copias de seguridad y descargas":"Backups and downloads","Personalizar":"Customize","Licencias y atribuciones":"Licenses and credits","Código y créditos en GitHub":"Source and credits on GitHub"});
const ui=s=>db.uiLang==='en'&&Object.prototype.hasOwnProperty.call(englishUI,s)?englishUI[s]:s;
const B=(cmd,content,cls='',arg='',label='')=>`<button class="${cls}" data-do="${cmd}" data-a="${esc(arg)}" ${label?'aria-label="'+esc(ui(label))+'"':''}>${content}</button>`;
const I=(cmd,key,name,arg='',active=false,size=23)=>B(cmd,icon(key,active&&key==='heart',size),'icon'+(active?' active':''),arg,name);
const action=(cmd,key,name,arg='',hint='',tile=false)=>B(cmd,(cmd==='languages'?languageIcon:icon(key))+`<span class="grow">${esc(cmd==='group'?name:ui(name))}${hint?'<small>'+esc(ui(hint))+'</small>':''}</span>`+icon('arrow',false,17),'action'+(tile?' tile':''),arg);
const choice=(cmd,label,val,on)=>B(cmd,esc(cmd==='genre'?label:ui(label)),'choice'+(on?' active':''),val);
const primary=(cmd,key,label,arg='')=>B(cmd,icon(key,false,19)+esc(ui(label)),'primary',arg);
const empty=(key,s)=>`<div class="empty">${icon(key,false,36)}${esc(s)}</div>`;
const section=(s,cmd='',arg='')=>`<div class="section"><h2>${esc(ui(s))}</h2>${cmd?B(cmd,icon('arrow',false,20),'moreSection',arg,'Ver '+s):''}</div>`;
const head=(s,btn='')=>`<header>${stack.length?I('back','back','Volver'):''}<h1 class="grow">${esc(ui(s))}</h1>${btn}</header>`;
const title=(s,sub)=>`<span class="grow"><strong>${esc(s)}</strong><small>${esc(sub)}</small></span>`;
const placeholder='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#242428" d="M0 0h100v100H0z"/><path fill="none" stroke="#99999f" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round" d="M45 60V38l19-4v22M45 60a6 5 0 1 1-12 0 6 5 0 1 1 12 0M64 56a6 5 0 1 1-12 0 6 5 0 1 1 12 0"/></svg>');
// Start with the catalog thumbnail, then decode a larger variant before replacing it.
const offlineCovers=new Map(),knownArt=new Map(),pendingArt=new Map();
function hdOptions(t,src){
 if(!src.startsWith('https:'))return [];
 const url=new URL(src),host=url.hostname;
 if(/(^|\.)(googleusercontent\.com|ggpht\.com)$/.test(host)){
  return [src.replace(/=(?:w\d+(?:-h\d+)?|s\d+)(?=-|\?|$)/,'=w1200-h1200')].filter(x=>x!==src);
 }
 if(/(^|\.)ytimg\.com$/.test(host)&&videoKey(t)){
  return ['maxresdefault','sddefault'].map(n=>'https://i.ytimg.com/vi/'+videoKey(t)+'/'+n+'.jpg').filter(s=>s!==src);
 }
 return [];
}
function resolveArt(img){
 const raw=img.dataset.raw;
 if(db.lightMode||!raw||!img.isConnected||img.naturalWidth>=1000||!img.dataset.hd)return;
 if(img.loading==='lazy'&&img.closest('.hero')&&Math.abs(img.getBoundingClientRect().left)>innerWidth*1.15)return;
 if(knownArt.has(raw)){delete img.dataset.hd;img.src=knownArt.get(raw);return}
 if(!pendingArt.has(raw)){
  const candidates=JSON.parse(img.dataset.hd);
  const job=(async()=>{
   for(const url of candidates){
    const probe=new Image();probe.decoding='async';probe.src=url;
    try{await probe.decode();if(probe.naturalWidth>Math.max(160,img.naturalWidth))return url}catch{}
   }
   return '';
  })().finally(()=>pendingArt.delete(raw));
  pendingArt.set(raw,job);
 }
 pendingArt.get(raw).then(url=>{
  if(!url){delete img.dataset.hd;return}
  if(knownArt.size>=64)knownArt.delete(knownArt.keys().next().value);
  knownArt.set(raw,url);
  if(!img.isConnected||img.dataset.raw!==raw)return;
  const swap=new Image();swap.src=url;
  swap.decode().then(()=>{if(img.isConnected&&img.dataset.raw===raw){delete img.dataset.hd;img.src=url}}).catch(()=>{});
 });
}
function artwork(t,wide=false,cls=''){
 let url=offlineCovers.get(t?.id)||t?.cover||'';
 if(!profilePic(url)&&!/^https:\/\/[a-zA-Z0-9.-]+\//.test(url)&&!/^art\/[a-f0-9-]+\.jpg(?:\?v=\d+)?$/.test(url))url=placeholder;
 const hd=wide&&!db.lightMode&&url!==placeholder?hdOptions(t,url):[];
 const best=wide&&knownArt.get(url)||url;
 return `<img class="${cls}" alt="" ${offlineCovers.has(t?.id)&&/^https:\/\//.test(t.cover)?'data-fallback="'+esc(t.cover)+'"':''} decoding="async" ${wide===true?'fetchpriority="high"':'loading="lazy"'} ${url!==placeholder?'data-raw="'+esc(url)+'"':''} ${hd.length&&best===url?'data-hd="'+esc(JSON.stringify(hd))+'"':''} src="${esc(best)}">`;
}
// Reuse the decoded artwork without reading cross-origin pixels.
function lightHero(img){
 if(img.closest(".spotlight")||db.lightMode||!img.naturalWidth||!img.dataset.raw||!img.matches('.hero>img'))return;
 img.parentElement.style.setProperty('--sleeve','url('+JSON.stringify(img.currentSrc||img.src)+')')
}
document.addEventListener('load',e=>{
 if(e.target.tagName!=='IMG')return;
 lightHero(e.target);if(e.target.dataset.hd)resolveArt(e.target)
},true);
document.addEventListener('error',e=>{
 const el=e.target;if(el.tagName!=='IMG'||el.src.startsWith('data:'))return;
 if(el.classList.contains('targetApp')){el.remove();return}
 const original=el.dataset.raw;
 if(el.dataset.fallback){const source=el.dataset.fallback;delete el.dataset.fallback;el.src=source;return}
 if(original&&el.getAttribute('src')!==original){knownArt.delete(original);delete el.dataset.hd;el.src=original;return}
 if(el.dataset.hd&&el.dataset.hd!=='[]'){
  const urls=JSON.parse(el.dataset.hd);el.src=urls.shift();el.dataset.hd=JSON.stringify(urls);delete el.dataset.raw;return;
 }
 el.src=placeholder;
},true);
function shimmer(count=4,cat=false){
 return `<div class="shimmerList" role="status" aria-label="Cargando música">${cat?mascot():''}${'<div class="loadingRow"><i></i><span><b></b><b></b></span></div>'.repeat(count)}</div>`;
}
let catDelay;
function celebrate(){
 const el=$('#loveCat');clearTimeout(catDelay);
 if(state.video&&$('#cover.video')&&!player.hidden&&!dialog){el.hidden=true;send('loveOverlay',{motion:motion()});return}
 el.innerHTML=mascot('love');el.hidden=false;
 el.getAnimations().forEach(a=>a.cancel());
 if(motion())el.animate([{opacity:0,transform:'translate(-50%,18px) scale(.62)'},{opacity:1,transform:'translate(-50%,0) scale(1.1)',offset:.25},{opacity:1,transform:'translate(-50%,0) scale(1)',offset:.78},{opacity:0,transform:'translate(-50%,-20px) scale(.86)'}],{duration:1050*db.tempo,easing:'linear',fill:'forwards'});
 catDelay=setTimeout(()=>{el.hidden=true;el.innerHTML=''},motion()?1060*db.tempo:630);
}
// A playlist entry may outlive a download. Only the current library confirms it.
let downloadedIds=new Set();
function offlineMark(id){
 if(downloadedIds.has(id)){
  return '<i class="offlineMark saved" role="img" aria-label="'+tr('Descargada','Downloaded')+'">'+icon('download',false,13)+'</i>'
 }
 const task=transfers.get(id);
 if(!task||task.status==='failed')return '';
 const progress=task.total>0?Math.max(0,Math.min(99,Math.floor(100*task.bytes/task.total)||0)):null;
 const paused=task.status==='paused'||task.status==='waiting';
 return '<i class="offlineMark pending'+(paused?' paused':'')+'" role="img" aria-label="'+esc(transferLabel(task))+'" style="--complete:'+(progress??18)+'%"></i>'
}
function refreshOfflineMarks(id){
 for(const node of main.querySelectorAll('.trackStatus')){
  const key=node.closest('.row').dataset.track;
  if(id!==undefined&&key!==id)continue;
  const mark=offlineMark(key);
  if(mark!==node.dataset.mark){node.innerHTML=mark;node.dataset.mark=mark}

 }
}
function row(t,i,mode='row',reaction=''){
 let x=mode==='queue',info=t.kind!=='song'?t.kind==='artist'?'Artista':(t.artist||'Lista'):(t.artist||'Artista');
 const detail=x||t.kind!=='song'?title(t.title,info):
  '<span class="grow"><strong>'+esc(t.title)+'</strong><small><span class="trackStatus">'+offlineMark(t.id)+'</span>'+esc(info)+'</small></span>';
 const html=`<div class="row ${(x?state.idx===i:current()?.id===t.id)?'current':''}" data-track="${esc(t.id)}">${B(x?'skip':'row',listArt(t)+(t.kind==='list'&&t.source==='YouTube'?title(t.title,'Lista'):detail),'line grow',i)}
 ${x?I('remove','close','Quitar',i,false,19)+(state.shuffle?'':B('grip',icon('grip'),'icon grip',i,'Arrastrar o mover con las flechas')):
 (reaction||(t.duration?'<span class="duration"><i class="levels"><i></i><i></i><i></i><i></i></i><span>'+time(t.duration)+'</span></span>':''))+(t.kind==='song'?I('menu','more','Opciones de '+t.title,i):I('row','arrow','Abrir',i))}</div>`;
 return !x&&t.kind==='song'?swipeRow(html):html
}
let visibleTracks=[],take=60;
function rows(items,emptyText='Todavía no hay canciones aquí.'){
 visibleTracks=items;
 return items.length?items.slice(0,take).map((t,i)=>row(t,i)).join('')+(items.length>take?B('more','Mostrar más','choice'):''):empty('music',emptyText);
}
const trimmedName=()=>shop.linked?(shop.displayName||shop.username||'Discord'):(db.name.trim()||'Oyente');
const avatar=()=>shop.linked&&/^https:\/\/cdn\.discordapp\.com\/avatars\/\d{15,22}\/(a_)?[0-9a-f]{32}\.png\?size=256$/.test(shop.avatarUrl)?artwork({cover:shop.avatarUrl},false,'monogram'):!shop.linked&&profilePic(db.photo)?artwork({cover:db.photo},false,'monogram'):`<span class="monogram tint${+db.avatar||0}">${esc(trimmedName().charAt(0).toUpperCase())}</span>`;
const supplemental=new Map();
let feed={},requests=new Map(),feedSerial=120000,opening='',feedAttempted=false,feedError=false;
try{
 const cache=JSON.parse(localStorage.getItem('nyx-feed-v1')||'{}');
 if(Date.now()-cache.time<30*86400000)feed=cache.data||{};
}catch{}
const feedGroups=()=>[...(feed.taste||[]),...(feed.home||[]),...(feed.charts||[]),...(feed.extra||[]),...(feed.supplement||[])];
const feedItems=()=>uniq(feedGroups().flatMap(g=>g.items));
const feedTracks=()=>songs(feedItems());
const markets={EC:'Ecuador',AR:'Argentina',BO:'Bolivia',BR:'Brasil',CA:'Canadá',CL:'Chile',CO:'Colombia',CR:'Costa Rica',DO:'República Dominicana',ES:'España',US:'Estados Unidos',GT:'Guatemala',HN:'Honduras',MX:'México',NI:'Nicaragua',PA:'Panamá',PY:'Paraguay',PE:'Perú',PR:'Puerto Rico',SV:'El Salvador',UY:'Uruguay',VE:'Venezuela',DE:'Alemania',FR:'Francia',IN:'India',IT:'Italia',JP:'Japón',KR:'Corea del Sur',GB:'Reino Unido'};
function getFeed(force=false){
 if(!db.started||!connected||requests.size||(!force&&feedAttempted))return;
 if(navigator.onLine===false){feedError=true;if(tab==='home'&&!page())draw();return}
 feedAttempted=true;feedError=false;supplemental.clear();
 if(!force&&feed.home?.length&&feedTracks().length>40&&Date.now()-feed.updated<3*3600000)return;
 for(const area of ['home','charts']){
  const tag=++feedSerial;requests.set(tag,{area});send('feed',{area,token:tag,market:db.market||'EC',lang:db.uiLang||'es'});
 }
 if(tab==='home'&&!page())draw();
}
function feedAnswer(v){
 const req=requests.get(v.token);if(!req)return;
 requests.delete(v.token);
 const list=Array.isArray(v.data)?v.data:[];
 if(list.length){
  if(req.area==='extra'){
   const items=songs(list).slice(0,60).map(t=>req.clip?{...t,clip:true}:t);
   if(items.length)feed.extra=[{title:req.name,items,parent:req.id},...(feed.extra||[]).filter(g=>g.parent!==req.id)].slice(0,6);
  }else{
   feed[req.area]=list;
   if(req.area==='home')feed.updated=Date.now();
   const few=feedTracks().length<40,groups=list.flatMap(g=>g.items.map(t=>({t,label:g.title})));
   const charts=req.area==='charts';
   const limited=db.lightMode||state.low||state.metered||navigator.connection?.saveData;
   const busy=new Set([...requests.values()].map(r=>r.id));
   const available=groups.filter(({t})=>t.kind==='list'&&t.browse?.startsWith('VL')&&!busy.has(t.id));
   const selected=available.slice(0,limited?(few?1:0):charts?3:few?3:2);
   if(!selected.length&&few)selected.push(...groups.filter(({t})=>t.kind==='album'&&t.browse).slice(0,1));
   for(const {t,label} of selected){
    const tag=++feedSerial;requests.set(tag,{area:'extra',id:t.id,name:t.title,clip:/v[ií]deos?/i.test(label+' '+t.title)});
    send('collection',{token:tag,id:t.id,browse:t.browse});
   }
  }
  try{localStorage.setItem('nyx-feed-v1',JSON.stringify({data:feed,time:Date.now()}))}catch{}
 }else if(req.area!=='extra')feedError=true;
 if(!requests.size&&feedItems().length&&!db.lightMode&&!state.low&&!state.metered&&!navigator.connection?.saveData&&navigator.onLine!==false){
  const pool=feedTracks(),market=markets[db.market||'EC']||'Ecuador';
  const add=(kind,q)=>{
   // Negative IDs reserve interactive search cancellation for the user's own queries.
   const token=-20000000-(++feedSerial);
   supplemental.set(token,kind);send('search',{token,src:'yt',kind,q});
  };
  if(!db.hideClips&&pool.filter(t=>t.clip).length<12)add('clips','videos musicales '+market);
  if(pool.filter(t=>!t.clip).length<45)add('song','éxitos '+market);
  if(!db.hideAlbums&&feedItems().filter(t=>['album','list'].includes(t.kind)&&t.cover).length<10){
   const artist=pool.find(t=>t.artist&&!t.clip)?.artist?.split(/,| & | feat\.? /i)[0];
   add('album',artist||'pop latino')
  }
 }
 if(waitingForMusic&&(feedTracks().length||!requests.size)){
  waitingForMusic=false;
  if(foreground&&tab==='home'&&!page()&&player.hidden&&!dialog)requestHibi();else starting=false
 }
 if(tab==='home'&&!page()&&player.hidden)draw();
}
function playlistArt(t){
 // Use a real track from a chart when possible, without the service's playlist badge.
 if(t.kind!=='list'||t.source!=='YouTube')return t;
 const group=feed.extra?.find(g=>g.parent===t.id||g.title===t.title);
 const song=group?.items.find(s=>s.cover);
 const cover=song?.cover||(/^https:\/\/|^art\//.test(t.cover||'')?t.cover:'');
 return {...t,cover,unopened:!cover};
}
function feedCard(t,cmd='feature',wide=false){
 const preview=playlistArt(t);
 const label=(t.kind==='list'?'Lista':t.artist)||({album:'Álbum',list:'Lista',artist:'Artista',song:'Canción'})[t.kind];
 return B(cmd,`<span class="tileArt">${listArt(t)}${wide?icon('play',true,20):''}</span><strong>${esc(t.title)}</strong><small>${esc(label)}</small>`,'card '+(wide?'movie ':'')+(t.kind==='artist'?'portrait':''),t.id);
}
function topBar(){
 return `<header><span class="brand line">${logo}Nextbox</span><div class="line">${B('inbox',bell,'icon'+(hasNews()?' unread':''),'','Notificaciones')+seasonAvatar()}</div></header>`;
}
let tasteDraft=null,artistTicket=0,artistDelay,refreshSlot=Math.floor(Date.now()/3600000),mixSeed=Date.now()>>>0;
const tasteKey=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ - topic$/,'').trim();
const performer=t=>tasteKey(t?.artist).split(/,| & | x | feat\.? /)[0];
function chooseArtists(){
 tasteDraft=[...(db.followed||[])];draw(true)
}
const starterArtists=[
  'Bad Bunny','Karol G','Feid','Rauw Alejandro','Shakira','Soda Stereo','The Weeknd','Aventura','Julio Jaramillo','Morat','Romeo Santos','Mon Laferte','Enanitos Verdes','Anuel AA','Myke Towers','Taylor Swift','Kendrick Lamar','Billie Eilish','Metallica','Linkin Park','Dua Lipa','BTS','Coldplay','J Balvin'];
const artistPhotos=new Map(),askedPortraits=new Set();
let artistMatches=[],portraitObserver;
function paintArtists(){
 if($('#artistQuery'))return;
 $('footer').hidden=true;main.dataset.page='artists';main.classList.remove('listPage');
 main.innerHTML='<section class="taste"><div class="artistIntro"><small>Nextbox · Para ti</small><h1>¿A quién escuchas?</h1><p>Elige al menos tres artistas. Puedes cambiarlos en Perfil.</p></div>'+
 '<label class="field">'+icon('search')+'<input id="artistQuery" type="search" placeholder="Buscar artista" aria-label="Buscar artista" maxlength="65" autocomplete="off"></label>'+
 '<div id="artistList"></div><div class="tasteDone"><span aria-live="polite"></span>'+primary('finishTaste','arrow','Continuar')+'</div></section>';
 askedPortraits.clear();artistMatches=[];artistChoices()
}
function rememberArtists(rows){
 for(const t of rows)if(t?.kind==='artist'&&t.title&&t.cover&&!artistPhotos.get(tasteKey(t.title))?.startsWith('data:')&&/^https:\/\//.test(t.cover)&&t.cover.length<=1500)
  artistPhotos.set(tasteKey(t.title),t.cover)
}
function showPortrait(v){
 if(!v?.name||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]{20,100000}$/.test(v.image))return;
 const key=tasteKey(v.name);artistPhotos.set(key,v.image);
 for(const el of $$('#artistList .artistTile'))if(tasteKey(el.dataset.a)===key){
  const img=el.querySelector('img');img.hidden=false;img.src=v.image
 }
}
function markArtists(){
 const count=tasteDraft.length;
 for(const el of $$('#artistList .artistTile')){
  const picked=tasteDraft.some(n=>tasteKey(n)===tasteKey(el.dataset.a));
  el.classList.toggle('picked',picked);el.setAttribute('aria-pressed',String(picked))
 }
 $('.tasteDone span').textContent=count<3?count+' de 3 elegidos':count+' elegidos';
 $('[data-do=finishTaste]').disabled=count<3
}
function artistChoices(){
 const field=$('#artistQuery');if(!field||!tasteDraft)return;
 const typed=tasteKey(field.value),list=$('#artistList');
 const feedArtists=feedItems().filter(t=>t.kind==='artist');
 rememberArtists([...feedArtists,...artistMatches]);
 const known=[...starterArtists,...feedArtists.map(t=>t.title),...db.history.map(t=>t.artist),...tasteDraft];
 const names=typed?[...artistMatches.map(t=>t.title),...known.filter(n=>tasteKey(n).includes(typed))]:[...tasteDraft,...known];
 const unique=new Map();for(const n of names)if(n&&tasteKey(n)&&!unique.has(tasteKey(n)))unique.set(tasteKey(n),n);
 const visible=[...unique.values()].slice(0,Math.max(36,tasteDraft.length+12));
 portraitObserver?.disconnect();
 list.innerHTML=visible.length?'<div class="tasteGrid">'+visible.map(n=>{
  const photo=artistPhotos.get(tasteKey(n));
  return B('pickArtist','<span class="portrait">'+icon('user',false,32)+'<img alt="" '+(photo?'src="'+esc(photo)+'"':'hidden')+'><i>'+icon('plus',false,15)+'</i></span><strong>'+esc(n)+'</strong>','artistTile',n,n)
 }).join('')+'</div>':'<p class="artistWait" role="status">'+(navigator.onLine!==false&&typed.length>=2&&artistTicket!==-1?'Buscando artistas…':'Sin coincidencias. Prueba con otro nombre.')+'</p>';
 list.scrollTop=0;markArtists();
 const load=el=>{
  const name=el.dataset.a,k=tasteKey(name);
  if(askedPortraits.has(k)||artistPhotos.get(k)?.startsWith('data:'))return;
  askedPortraits.add(k);send('artistPortrait',{name,cover:artistPhotos.get(k)||'',lookup:!db.privateMode||starterArtists.includes(name)})
 };
 portraitObserver=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting&&e.target.isConnected){portraitObserver.unobserve(e.target);load(e.target)}
 },{root:list,rootMargin:'100px'});
 for(const el of $$('#artistList .artistTile')){
  el.querySelector('img').onerror=e=>{e.target.hidden=true};
  portraitObserver.observe(el)
 }
}
// Replaying an unacknowledged batch after a restart must never count the same play twice.
function acceptListening(events){
 if(!Array.isArray(events)||!events.length||db.privateMode||db.pendingErase||!profileStore.readable())return;
 const before=db,patch={history:db.history.slice(),bookmarks:{...db.bookmarks},skips:{...db.skips},finished:{...db.finished},lastPlaySignal:db.lastPlaySignal||0};
 const set=(map,key,value)=>{delete map[key];if(value>0)map[key]=value};
 for(const evt of events){
  const {id,serial,track,ms}=evt;
  if(!Number.isSafeInteger(serial)||serial<=patch.lastPlaySignal||typeof id!=='string')continue;
  if(track?.id===id&&real(track)){polish([track]);patch.history=[track,...patch.history.filter(song=>song.id!==id)].slice(0,100)}
  if(Number.isSafeInteger(ms))set(patch.bookmarks,id,ms);
  if(evt.finished){set(patch.finished,id,Math.min(5,(patch.finished[id]||0)+1));set(patch.skips,id,(patch.skips[id]||0)-1)}
  else if(evt.skip)set(patch.skips,id,Math.min(3,(patch.skips[id]||0)+1));
  patch.lastPlaySignal=serial
 }
 if(patch.lastPlaySignal>(before.lastPlaySignal||0)){
   for(const k of ['bookmarks','finished','skips'])patch[k]=Object.fromEntries(Object.entries(patch[k]).slice(-100));
   const next={...before,...patch};
   if(!profileStore.save(next,Object.keys(patch)))return;
   const changed=db.history[0]?.id!==patch.history[0]?.id;
   Object.assign(db,patch);
   if(changed&&foreground&&(page()?.key==='history'||tab==='home'&&!page()&&player.hidden))draw()
 }
 if(patch.lastPlaySignal)send('ackListening',{i:patch.lastPlaySignal})
}
let playObservation=null;
function observePlay(t,v){
 if(!t||db.privateMode||v.live||!(v.dur>=30000)){playObservation=null;return}
 if(!playObservation||playObservation.id!==t.id||playObservation.pos-v.ms>v.dur*.75)
    playObservation={id:t.id,pos:v.ms,heard:0,done:false};
 const delta=v.ms-playObservation.pos;
 playObservation.pos=v.ms;
 if(!v.playing||playObservation.done||delta<=0||delta>3000)return;
 playObservation.heard+=delta;
 if(playObservation.heard<v.dur*.85)return;
 playObservation.done=true;
 const finished=db.finished||{};
 const values=[...Object.entries(finished).filter(([id])=>id!==t.id),[t.id,Math.min(5,(finished[t.id]||0)+1)]];
 db.finished=Object.fromEntries(values.slice(-100));
 if(db.skips?.[t.id]>0)db.skips[t.id]--;
 profileStore.save(db,['finished','skips'])
}
const tasteId=t=>performer(t)+'|'+tasteKey(t?.title);
function varietyBoost(known){return db.discovery==='new'?(known?0:3):db.discovery==='familiar'&&known?3:0}
function discoveryNames(){return {familiar:tr('Mis gustos','Familiar'),balanced:tr('Equilibrado','Balanced'),new:tr('Descubrir','Discover')}}
function updateTaste(patch){
 const next={...db,...patch};
 if(!profileStore.save(next,Object.keys(patch)))return false;
 Object.assign(db,patch);
 if(air&&patch.hiddenTracks)send('hibiSettings',{hidden:patch.hiddenTracks});
 return true
}
function changeHidden(t,hide,extra={}){
 const ids=(db.hiddenTracks||[]).filter(id=>id!==t.id);
 if(hide)ids.unshift(t.id);
 const hiddenTracks=ids.slice(0,300),hiddenNames={};
 for(const id of hiddenTracks){
  const name=id===t.id?[t.title,t.artist].filter(Boolean).join(' · '):db.hiddenNames?.[id];
  if(typeof name==='string')hiddenNames[id]=name.slice(0,180)
 }
 const ok=updateTaste({hiddenTracks,hiddenNames,...extra});if(ok&&hide&&flowSession){flowSession=null;send('endFlow')}return ok
}
function hiddenView(){
 const ids=db.hiddenTracks||[];
 if(!ids.length)return commands.tasteSettings();
 const known=new Map([...db.history,...all(),...feedTracks()].map(t=>[t.id,t]));
 show('hidden',tr('Canciones ocultas','Hidden tracks'),'<p class="sub">'+tr('Toca una canción para permitir que vuelva a aparecer en tus recomendaciones.','Tap a track to allow it back into recommendations.')+'</p>'+
  ids.map(id=>action('unhide','plus',db.hiddenNames?.[id]||known.get(id)?.title||id,id,tr('Volver a recomendar','Allow again'))).join(''))
}
function personalized(items,seed=null){
 const blocked=new Set(db.hiddenTracks||[]);
 const weights=new Map(),seen=new Set(),recent=new Set(db.history.slice(0,12).map(tasteId));
 const add=(a,n)=>{if(a)weights.set(a,Math.min(6,(weights.get(a)||0)+n))};
 (db.followed||[]).forEach(a=>add(tasteKey(a),3));
 db.history.slice(0,32).forEach(t=>add(performer(t),db.skips?.[t.id]?0:.4+Math.min(2,db.finished?.[t.id]||0)));db.likes.slice(0,80).forEach(t=>add(performer(t),1));
 const ranked=[];
 items.forEach((t,i)=>{
   const by=performer(t),key=by+'|'+tasteKey(t.title);
   if(!real(t)||blocked.has(t.id)||seen.has(key)||t.id===seed?.id||seed&&key===performer(seed)+'|'+tasteKey(seed.title))return;
   seen.add(key);let x=mixSeed;
   for(const c of t.id)x=Math.imul(x^c.charCodeAt(0),16777619);
   x=Math.imul(x^(x>>>16),0x45d9f3b);
   const score=(weights.get(by)||0)+varietyBoost(weights.has(by))+Math.min(2,db.finished?.[t.id]||0)+(db.preferred?.includes(by)?2:0)-Math.min(6,2*(db.skips?.[t.id]||0))+(recent.has(key)?-10:0)+(seed&&by&&performer(seed)===by?3:0)
     +(seed?8/(1+i/5):0)+(x>>>0)/4294967296*(seed?.id?1:4);
   ranked.push({t,score,by})
 });
 if(items.length<4)return ranked.map(r=>r.t);
 ranked.sort((a,b)=>b.score-a.score);
 const out=[],last=[performer(seed)];
 while(ranked.length&&out.length<40){
   let k=ranked.findIndex(r=>(!r.by||!last.includes(r.by))&&r.score>=ranked[0].score-6);
   let r=ranked.splice(Math.max(0,k),1)[0];out.push(r.t);last.push(r.by);if(last.length>2)last.shift()
 }
 return out.concat(ranked.map(r=>r.t))
}
let artistFeed=0,autoTail=null;
function freshArtists(){
 if(!db.followed?.length||!connected||navigator.onLine===false)return;
 const name=db.followed[(db.turn||0)%db.followed.length];db.turn=(db.turn||0)+1;save();
 artistFeed=-(10000000+(++token));send('search',{src:'yt',kind:'song',q:name,token:artistFeed})
}
function refreshHome(){
 refreshSlot=Math.floor(Date.now()/3600000);mixSeed=Date.now()>>>0;draw();getFeed(true);freshArtists()
}
function rotateHome(){
 if(!db.lightMode&&!document.hidden&&foreground&&!worldFrame&&!tasteDraft&&db.started&&tab==='home'&&!page()&&!dialog&&player.hidden&&Math.floor(Date.now()/3600000)!==refreshSlot)refreshHome()
}
setInterval(rotateHome,60000);
// Only the station provider may introduce artists without a local match.
function mixStyle(t){
 const genre=clean(t.genre),label=genre+' '+clean(t.title)+' '+clean(t.album);
 const tag=label.match(/\b(salsa|bachata|merengue|vallenato|cumbia|reggaeton|regueton|dembow|bolero|tango|ranchera|corridos?|phonk|k pop|j pop|lo fi|jazz|metal|reggae|techno|house|dubstep|hip hop|trap|anime|clasica)\b/);
 if(tag)return tag[1].replace('regueton','reggaeton').replace('corridos','corrido');
 return /^(rock|pop|rap|edm|blues|country|classical|soul|punk|folk|instrumental)$/.test(genre)?genre:''
}
function mixKey(t){
 return clean(performer(t))+'|'+clean(t.title).replace(/(?: (?:official|oficial|audio|video|lyrics|letra|hd|remaster(?:ed)?|\d{4}))+$/,'')
}
function mixBy(t){
 const by=performer(t);
 return /^(?:unknown(?: artist)?|artista desconocido|various artists|varios artistas|desconocido|youtube|music)$/.test(by)?'':by
}
function rankMix(seed,items,station=false,exclude=[],limit=30){
 const base=mixBy(seed),style=mixStyle(seed),album=clean(seed.album);
 const used=[seed,...exclude],ids=new Set([...used.map(t=>t.id),...db.hiddenTracks||[]]);
 const keys=new Set(used.map(mixKey)),recent=new Set(db.history.slice(0,15).map(mixKey));
 const known=new Set([...(db.followed||[]).map(tasteKey),...db.history.slice(0,50).map(mixBy),...db.likes.slice(0,80).map(mixBy)]);
 const affinity=new Map();
 for(const x of db.history.slice(0,40)){
  const artist=mixBy(x);
  if(artist&&!db.skips?.[x.id])affinity.set(artist,Math.min(3,(affinity.get(artist)||0)+.3+.6*Math.min(3,db.finished?.[x.id]||0)))
 }
 const liked=new Set(db.likes.map(mixKey));
 const ranked=[];
 for(const [i,t] of items.entries()){
  if(!real(t)||t.kind!=='song'||!t.title||ids.has(t.id)||(db.hideClips&&t.clip)||(db.skips?.[t.id]||0)>=3)continue;
  const by=mixBy(t),same=base&&by===base;
  if(!station&&!same&&!style)continue;
  const genre=mixStyle(t);
  if(style&&genre&&genre!==style)continue;
  const match=style&&style===genre;
  if(!station&&!same&&!match)continue;
  if(db.artistMix&&!same)continue;
  const key=mixKey(t);
  if(keys.has(key))continue;
  ids.add(t.id);keys.add(key);
  // Keep provider order dominant. Taste only breaks nearby ties.
  const score=(station?18/(1+i/9):0)+(match?5:0)+(same?2:0)+(album&&clean(t.album)===album?1:0)
   +varietyBoost(known.has(by))+(db.preferred?.includes(by)?2:0)+(affinity.get(by)||0)
   +(liked.has(key)?1.5:0)+Math.min(2,db.finished?.[t.id]||0)
   -(recent.has(key)?10:0)-5*(db.skips?.[t.id]||0);
  ranked.push({t,by,score})
 }
 ranked.sort((a,b)=>b.score-a.score);
 const out=[],last=[...exclude.slice(-1).map(mixBy),base];
 while(ranked.length&&out.length<limit){
  const i=ranked.findIndex(x=>!last.includes(x.by)&&x.score>=ranked[0].score-4);
  const pick=ranked.splice(Math.max(i,0),1)[0];
  out.push(pick.t);last.push(pick.by);if(last.length>2)last.shift()
 }
 return out
}
// Keep only a few station responses in memory. Always re-rank against current preferences.
const mixCache=new Map();
function requestMix(t,ticket){
 const videoId=videoKey(t),hit=mixCache.get(videoId);
 if(!db.privateMode&&hit&&performance.now()-hit.time<180000){
  queueMicrotask(()=>receive('station',{token:ticket,data:hit.data.map(x=>({...x}))}));return
 }
 send('station',{videoId,token:ticket})
}
function rememberMix(t,data){
 const key=videoKey(t);
 if(!key||!data.length||db.privateMode||db.lightMode)return;
 const old=mixCache.get(key);
 if(old&&performance.now()-old.time<180000)return;
 mixCache.delete(key);
 if(mixCache.size>=4)mixCache.delete(mixCache.keys().next().value);
 mixCache.set(key,{time:performance.now(),data:data.slice(0,60).map(x=>({...x}))})
}
const canMixOnline=t=>videoKey(t)&&navigator.onLine!==false&&!isPaused('streaming');
function nearbyMix(t,exclude=[],limit=12){
 const items=navigator.onLine===false||isPaused('streaming')?library:
  [...feedTracks(),...db.history.slice(0,100),...library,...db.likes];
 return rankMix(t,items,false,exclude,limit)
}
function playSuggestion(t,resume=0){
 if(!t)return;
 const endless=state.endless&&!state.shuffle&&!state.repeat&&canMixOnline(t)&&db.src!=='local';
 const initial=endless?[t]:[t,...nearbyMix(t,[],8)];
 start(initial,0,false,resume);
 if(endless||!canMixOnline(t)||db.src==='local')return;
 autoTail={token:++token,t,expected:initial.map(s=>s.id)};
 requestMix(t,autoTail.token)
}
function mixResponse(v){
 const {t,expected}=autoTail;autoTail=null;
 if(!canMixOnline(t)||db.src==='local')return;
 const data=Array.isArray(v.data)?v.data:[];polish(data);
 rememberMix(t,data);
 const tracks=rankMix(t,data,true);
 if(tracks.length){
  if(tracks.length<8)tracks.push(...nearbyMix(t,tracks,8-tracks.length));
  send('relatedTail',{expected,tracks})
 }
}
const flowModes=()=>({
 personal:tr('Para ti','For you'),discover:tr('Descubrimiento','Discovery'),offline:tr('Sin conexión','Offline'),
 daily:tr('Mezcla diaria','Daily mix'),focus:tr('Concentración','Focus'),energy:tr('Entrenamiento','Workout'),night:tr('Madrugada','Late night'),
 vault:tr('Cápsula del tiempo','Time capsule'),skipped:tr('Volver a escuchar','Second chance')
});
let flowSession=null,flowDraft=null;
const flowTags={
 focus:/\b(lo ?fi|instrumental|piano|ambient|chill|estudio|study|focus|jazz)\b/,
 energy:/\b(rock|metal|workout|gym|dance|edm|phonk|remix|house|regueton|reggaeton|fiesta|techno)\b/,
 night:/\b(acoustic|acustic[ao]|suave|slow|balada|lento|noche|night|relax|dream|sleep|chill)\b/
};
function flowTracks(mode,exclude=[]){
 const hidden=new Set(db.hiddenTracks||[]),past=new Set(db.history.map(t=>t.id));
 const known=new Set([...past,...db.likes.map(t=>t.id),...Object.keys(db.finished||{})]);
 const local=mode==='offline'||navigator.onLine===false;
 const pool=uniq(songs(local?library:[...popular(),...db.history,...feedTracks(),...all(),...library]));
 const omit=new Set(exclude.map(tasteId));
 const eligible=pool.filter(t=>real(t)&&!hidden.has(t.id)&&!omit.has(tasteId(t)));
 if(mode==='skipped')return eligible.filter(t=>db.skips?.[t.id]>0).sort((a,b)=>db.skips[b.id]-db.skips[a.id]).slice(0,60);
 if(mode==='vault'){
  const index=new Map(eligible.map(t=>[t.id,t]));
  return popular().filter(t=>!past.has(t.id)&&index.has(t.id)).map(t=>index.get(t.id)).slice(0,60)
 }
 const candidates=eligible.filter(t=>!db.skips?.[t.id]&&(mode!=='discover'||!known.has(t.id)));
 if(mode==='daily'){
  const d=new Date(),seen=new Set();
  const rank=t=>{let x=d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();for(const ch of t.id)x=Math.imul(x^ch.charCodeAt(0),16777619);return Math.imul(x^(x>>>16),0x45d9f3b)>>>0};
  return candidates.map(t=>[rank(t),t]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]).filter(t=>{const key=tasteId(t);if(seen.has(key))return false;seen.add(key);return true}).slice(0,24)
 }
 if(flowTags[mode])return personalized(candidates.filter(t=>flowTags[mode].test(tasteKey([t.genre,t.title,t.album,t.artist].join(' '))))).slice(0,24);
 for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]]}
 return personalized(candidates).slice(0,24)
}
function flowPanel(mode='personal'){
 const labels=flowModes();if(!Object.hasOwn(labels,mode))mode='personal';
 const tracks=flowTracks(mode);flowDraft={mode,tracks};
 const hint={daily:'Selección por fecha. Cambia a medianoche y al actualizar el catálogo.',focus:'Piano, instrumental, jazz y lo-fi según título, género o álbum.',energy:'Rock, dance y ritmos de entrenamiento según los datos de las pistas.',night:'Acústicos, baladas y música tranquila según los datos de las pistas.',personal:'Mezcla tus gustos con recomendaciones del inicio.',discover:'Canciones fuera de tus favoritas y de tu historial reciente.',offline:'Solo archivos locales y descargas de tu biblioteca.',vault:'Las más escuchadas que ya salieron de tu historial reciente.',skipped:'Canciones que saltaste y todavía están disponibles.'}[mode];
 show('flow','Nextbox Flow',flowSelector(labels,mode)+'<p class="sub">'+esc(hint)+'</p>'+
 (tracks.length?'<div class="flowPreview">'+tracks.slice(0,4).map((t,i)=>B('flowAt',artwork(t)+title(t.title,t.artist||'')+icon('play',true,14),'line',i)).join('')+'</div><div class="line">'+primary('playFlow','play',tr('Reproducir','Play')+' · '+tracks.length)+I('flowPanel','sync','Otra mezcla',mode)+'</div>'+
 action('keepFlow','plus','Crear playlist con esta mezcla')+(tracks.some(t=>t.id.startsWith('https://')&&!library.some(x=>x.id===t.id))?action('saveFlow','download','Descargar las que faltan'):''):empty('music','Todavía no hay canciones para este modo.'))+
 (flowSession?action('endFlow','queue','Dejar de ampliar la cola'):''))
}
function growFlow(){
 const f=flowSession;if(!f||!queue.length)return;
 if(state.shuffle||state.repeat||state.live){flowSession=null;return}
 if(queue.length!==f.ids.length||queue.some((t,i)=>t.id!==f.ids[i])){flowSession=null;return}
 const i=state.idx;if(i<0||queue.length-i>3||!state.play||f.pending)return;
 let tracks=flowTracks(f.mode,queue);
 if(!tracks.length&&f.mode!=='discover')tracks=flowTracks(f.mode,queue.slice(-3));
 if(!tracks.length)return;
 const expected=f.ids;
 f.ids=expected.slice(Math.max(0,i-5)).concat(tracks.map(t=>t.id));
 f.pending=true;send('flowMore',{i,expected,tracks})
}
function home(){
 const tabs='<div class="homeNav"><h1>'+tr('Para ti','For you')+'</h1>'+
  B('explore',shortcutIcon(false)+title(tr('Explora','Explore'),tr('Desliza canciones','Swipe songs')),'openExplore')+
  B('openWorld',shortcutIcon(true)+title(tr('Radio mundo','World radio'),tr('Emisoras en vivo','Live stations')),'openFm')+'</div>';
 const mast=topBar()+tabs;
 const allTracks=personalized(feedTracks()),videos=allTracks.filter(t=>t.clip),collections=feedItems().filter(t=>t.kind!=='song');
 const featured=(allTracks.length?allTracks:collections.map(playlistArt).filter(t=>!t.unopened&&t.cover)).filter(t=>(!db.hideClips||!t.clip)&&(!db.hideAlbums||t.kind==='song')).slice(0,6);
 const recent=uniq([...db.history,...library,...db.likes]).slice(0,14);
 const heroes=featured.map((t,i)=>`<article class="hero">
  ${artwork(t,i===0?true:"onview")}
  <div class="story"><div class="kicker">${tr('Destacada','Featured')}</div>
  <h1>${esc(t.title)}</h1><p class="cut">${esc(t.artist)}</p>
  <div class="line">${B('feature',icon('play',true,17)+(t.kind==='song'?tr('Reproducir','Play'):tr('Explorar','Explore')),'primary',t.id,(t.kind==='song'?tr('Reproducir','Play'):tr('Explorar','Explore'))+' · '+t.title)}
  ${t.kind==='song'?I('heartFeature','heart','Favorito',t.id,fav(t),22):''}</div></div></article>`).join('');
 const board=featured.length?`<div class="billboard spotlight">${topBar()}<div class="heroes rail">${heroes}${stationHero()}</div>
 <div class="dots">${[null,...featured].map((_,i)=>`<span class="${i?'':'on'}"></span>`).join('')}</div></div>`:
 `<div class="noFeed">${requests.size?'<div class="feedLoad" role="status" aria-label="Cargando recomendaciones"><div class="mockHero"><b></b><b></b><b></b></div></div>':
 `<div class="offline"><h1>Descubrir</h1><p>Conéctate para cargar las recomendaciones de hoy.</p><div class="line">${primary('refresh','sync','Reintentar')+I('tab','library','Abrir biblioteca','library')}</div></div>`}</div>`;
 const familiar=new Set([...db.history,...db.likes].map(performer).concat((db.followed||[]).map(tasteKey),db.preferred||[]));
 const covered=new Set([...featured,...recent.slice(0,6)].map(mixKey));
 const fresh=allTracks.filter(t=>!t.clip&&!covered.has(mixKey(t))&&!db.skips?.[t.id]&&!db.finished?.[t.id]);
 const newArtists=new Set(),discoveries=[];
 for(const t of [...fresh.filter(x=>!familiar.has(performer(x))),...fresh]){
  const key=performer(t);if(!key||newArtists.has(key))continue;
  newArtists.add(key);discoveries.push(t);if(discoveries.length===16)break
 }
 const discoveryKeys=new Set(discoveries.map(mixKey));
 const quickTracks=allTracks.filter(t=>{
  const key=mixKey(t);
  if(t.clip||discoveryKeys.has(key)||covered.has(key))return false;
  discoveryKeys.add(key);return true
 });
 const quick=quickTracks.slice(0,18).map(t=>B('feature',artwork(t)+title(t.title,t.artist)+icon('play',true,16),'line pick',t.id)).join('');
 const old=recent.length?section(db.history.length?tr('Seguir escuchando','Keep listening'):'Tu música','list',db.history.length?'history':'all')+'<div class="recentGrid">'+recent.slice(0,6).map(t=>B('recent',artwork(t)+title(t.title,t.artist),'recentTile',t.id)).join('')+'</div>':'';
 const picks=quick?section('Selección rápida','shelf','quick')+`<div class="quickRail">${quick}</div>`:'';
 const clips=videos.length&&!db.hideClips?section('Vídeos musicales','shelf','clips')+'<div class="rail">'+videos.slice(0,24).map(t=>feedCard(t,'watch',true)).join('')+'</div>':'';
 const discover=discoveries.length?section(tr('Por descubrir','New to you'))+'<div class="rail">'+discoveries.map(t=>feedCard(t)).join('')+'</div>':'';
 const covers=new Set(),collectionsShown=[];
 for(const entry of collections){
  if(!['list','album'].includes(entry.kind))continue;
  const item=playlistArt(entry);
  if(item.unopened||!item.cover||covers.has(item.cover)||!/^(https:|art\/)/.test(item.cover))continue;
  covers.add(item.cover);collectionsShown.push(item);
  if(collectionsShown.length===20)break
 }
 const shelves=collectionsShown.length&&!db.hideAlbums?section(tr('Álbumes y colecciones','Albums and collections'))+'<div class="rail">'+collectionsShown.map(t=>feedCard(t)).join('')+'</div>':'';
 const extraRows=[];
 const remaining=new Map(quickTracks.slice(18).map(t=>[t.id,t]));
 for(const group of [...(feed.charts||[]),...(feed.extra||[]),...(feed.home||[])]){
  const items=group.items.filter(t=>remaining.has(t.id)).slice(0,16);
  if(items.length<4)continue;
  items.forEach(t=>remaining.delete(t.id));
  extraRows.push([group.title,items]);if(extraRows.length===3)break
 }
 if(remaining.size)extraRows.push([tr('Más para ti','More for you'),[...remaining.values()].slice(0,22)]);
 const more=extraRows.map(([name,items])=>section(name)+'<div class="rail">'+items.map(t=>feedCard(t)).join('')+'</div>').join('');
 const wall=(items,cmd='feature')=>'<div class="recordWall">'+items.map(t=>feedCard(t,cmd)).join('')+'</div>';
 const emptyHome=!quick&&requests.size?shimmer(4):'';
 const genresGrid=section('Explorar por género')+'<div class="grid">'+(greenUI()?greenGenres():genres.map(genre).join(''))+'</div>';
 const dj=B('dj',hibiImage()+stationHeading()+icon('play',true,17),'stationOffline');
 const warning=feedError&&featured.length&&!requests.size?B('refresh',icon('sync',false,16)+'Actualizar selección','cacheNotice'):'';
 if(greenUI())return greenHome({recent,allTracks,clips,discover,picks,shelves,more,warning,genresGrid,emptyHome});
 if(activePack())return packHome({featured,recent,discoveries,quickTracks,covers,videos,board:featured.length?board+tabs:mast+board+dj,warning,old,emptyHome,discover,picks,clips,shelves,more,genresGrid});
 if(db.homeStyle==='quick')return mast+dj+warning+old+(quick?section('Selección rápida','shelf','quick')+wall(quickTracks.slice(0,18)):'')+emptyHome+discover+clips+shelves+more+genresGrid;
 return (featured.length?board+tabs:mast+board+dj)+warning+old+emptyHome+discover+picks+clips+shelves+more+genresGrid;
}
const genres=['Lo-fi','Pop latino','Indie','Electrónica','K-pop','Rock','Anime','Salsa','Instrumental','Reguetón','Jazz','Bachata'];
function genre(g,i){
 const color=['#6c50a6','#bf4a40','#105877','#7460c0','#a1426a','#784630','#4c75b8','#c16a32','#42604d','#913854','#5c4a97','#3c7377'][i];
 return B('genre',`<span>${esc(g)}</span>${icon(['headphones','music','disc','eq','heart','bars','star','play','lyrics','moon','user','video'][i],false,56)}`,'genre',g).replace('class="genre"',`class="genre" style="--hue:${color}"`);
}
const providers={yt:'YouTube Music',sc:'SoundCloud',bc:'Bandcamp',local:'Mi música'};
function searchView(){
 return (greenUI()?greenHeader(ui('Buscar'),I('source','tune','Filtrar búsqueda')):head('Buscar',I('source','tune','Filtrar búsqueda')))+`<div class="field">${icon('search')}<input id="query" type="search" autocomplete="off" aria-label="${tr('Buscar música','Search music')}" placeholder="${tr('Canción, artista o enlace','Song, artist or link')}" value="${esc(q)}" enterkeyhint="search">${I('submit','arrow','Buscar')}</div>
 <div class="choices sourceTabs">${choice('provider','Explorar',db.src==='local'?'yt':db.src,db.src!=='local')+choice('provider','Mi música','local',db.src==='local')}</div>
 <div id="results">${searchResults()}</div>`;
}
function searchResults(){
 if(!q)return (db.searches.length?section('Búsquedas recientes')+`<div class="choices">${db.searches.map(s=>choice('genre',s,s,false)).join('')}</div>`:'')+
 section('Explorar por género')+`<div class="grid">${greenUI()?greenGenres():genres.map(genre).join('')}</div>`;
 const types=({yt:['song','artist','album','list','video'],sc:['song','artist','list'],bc:[],local:[]})[db.src];
 const names={song:'Canciones',artist:'Artistas',album:'Álbumes',list:'Listas',video:'Vídeos',clips:'Más clips'};
 return `<div class="choices">${types.map(v=>choice('kind',names[v],v,kind===v||v==='video'&&kind==='clips')).join('')}</div>`+
 (db.src==='yt'&&videoSearch()?`<div class="choices services">${choice('kind','Music','video',kind==='video')+choice('kind','YouTube','clips',kind==='clips')+choice('externalClip','Vimeo ↗','v',false)+choice('externalClip','Dailymotion ↗','d',false)}</div>${clipTarget&&clipTarget===current()?.id?'<p class="sub">Elige un vídeo para acompañar la canción actual. El audio seguirá sonando.</p>':''}`:'')+
 (busy||failed?
  (results.length?section('En este dispositivo')+rows(results):'')+
  (busy?shimmer(4,true):
  '<div class="retrySearch">'+empty('link',navigator.onLine===false?'Sin conexión. Tu música guardada sigue disponible.':'El catálogo no responde. Inténtalo de nuevo.')+primary('submit','repeat','Reintentar')+'</div>'):
 (!videoSearch()&&songs(results).length>1?`<div class="buttons">${primary('playAll','play','Reproducir')+choice('saveAll','Crear playlist','',false)}</div>`:'')+rows(results,'No hay coincidencias. Prueba con otro nombre.'));
}
function refreshResults(){
 const el=$('#results');if(!el)return;
 const x=$('#results .choices')?.scrollLeft;el.innerHTML=searchResults();
 if(x&&$('#results .choices'))$('#results .choices').scrollLeft=x;
}
const searchCache=new Map();
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
let pendingKey='',searchTicket=0,localMatches=[];
function clearSearchSession(){
 clearTimeout(searchTimer);searchTicket=++token;
 searchCache.clear();q='';pendingKey='';results=[];localMatches=[];busy=false;failed=false;clipTarget='';
 const field=$('#query');if(field)field.value=''
}
function searchNow(value=q,remember=true){
 clearTimeout(searchTimer);take=60;
 q=value.trim();
 if(shareKey(q)){if(remember)return openShared(shareKey(q));return}
 const key=JSON.stringify([db.src,kind,q.toLowerCase()]);
 if(q&&remember&&!db.privateMode){db.searches=[q,...db.searches.filter(s=>s!==q)].slice(0,12);save()}
 if(busy&&pendingKey===key)return;
 searchTicket=++token;failed=false;busy=false;results=[];pendingKey=key;localMatches=[];
 if(q){
  const terms=norm(q).split(/\s+/);
  const nearby=db.src==='local'?all():library;
  if(kind==='song'||db.src==='local')localMatches=nearby.filter(t=>{
   const title=norm([t.title,t.artist,t.album].join(' '));return terms.every(part=>title.includes(part));
  });
  results=localMatches;
  if(db.src!=='local'){
   const cached=searchCache.get(key);
   if(cached&&Date.now()-cached.at<300000)results=uniq([...localMatches,...cached.data]);
   else if(navigator.onLine===false)failed=true;
   else{busy=true;send('search',{q,kind,src:db.src,token:searchTicket})}
  }
 }
 refreshResults();
}
let folderFilter='';
function changeTrash(lists,trash){
 const next={...db,lists,trash};
 if(!profileStore.save(next,['lists','trash']))return false;
 Object.assign(db,{lists,trash});return true
}
function binPanel(){
 const rows=(db.trash||[]).map((p,i)=>action('restoreList','sync',p.name,i,'Recuperar · '+p.tracks.length+' canciones')).join('');
 show('bin','Papelera','<p class="sub">Se conservan las 10 últimas playlists eliminadas en este teléfono. Toca una para recuperarla.</p>'+(rows?rows+action('emptyBin','trash','Vaciar papelera'):empty('music','Sin playlists eliminadas')))
}
function downloadSelection(){
 return '<div class="line downloadSelection"><strong class="grow">'+tr('Descargas','Downloads')+'</strong>'+
  choice('selectDownloads',tr('Seleccionar','Select'),'',false)+'</div>'
}
function libraryView(){
 const folders=[...new Set(db.lists.map(p=>p.folder).filter(Boolean))].sort();
 if(!folders.includes(folderFilter))folderFilter='';
 const tabs=folders.length?'<div class="choices">'+['',...folders].map(v=>choice('chooseFolder',v||'Todas',v,v===folderFilter)).join('')+'</div>':'';
 const list=db.lists.map((p,i)=>({p,i})).filter(({p})=>!folderFilter||p.folder===folderFilter).sort((a,b)=>Number(!!b.p.pinned)-Number(!!a.p.pinned)).map(({p,i})=>B('playlist',playlistArt15(p)+title(p.name,(p.pinned?'Fijada · ':'')+(p.folder?p.folder+' · ':'')+p.tracks.length+' canciones')+icon('arrow',false,18),'action',i)).join('');
 const filters={all:'Todo',local:'Locales',offline:'Descargas',lists:'Playlists',artists:'Artistas',albums:'Álbumes'};
 const types=`<div class="choices">${Object.entries(filters).map(([v,n])=>choice('filter',n,v,v===filter)).join('')}</div>`;
 const controls=`<div class="grid libQuick">${[['heart','Favoritos','likes'],['download','Descargas','offline'],['clock','Historial','history'],['bars','Más sonadas','top']].map(([k,s,v])=>{
  const tracks=group(v),name=ui(s);
  const count=tracks.length.toLocaleString(db.uiLang==='en'?'en':'es-EC');
  const cover=tracks.some(t=>t.cover)?mosaic(tracks):icon(k);
  return B('list',cover+'<span>'+esc(name)+'</span><small>'+count+'</small>','quick',v,name+' · '+count)
 }).join('')}</div>`;
 const lists=section('Tus playlists','add')+tabs+((db.trash||[]).length?action('binPanel','trash','Papelera','',String(db.trash.length)):'')+(list?'<div class="sleeves">'+list+'</div>':'<p class="sub">'+tr('Aquí aparecerán tus playlists.','Your playlists will appear here.')+'</p>');
 let body=filter==='all'?NextUI.libraryPage({quick:greenUI()?greenLibrary():controls,lists,tracks:section('Canciones')+rows(all())}):'';
 if(filter==='lists')body=lists;
 if(filter==='local'||filter==='offline')body=(filter==='offline'&&group(filter).length?downloadSelection():'')+rows(group(filter),filter==='local'?'Usa el botón + para añadir audio del teléfono.':'Abre el menú de una canción en línea y elige Descargar.');
 if(filter==='artists'||filter==='albums'){
   const key=filter==='artists'?'artist':'album';
   body=[...new Set(all().map(t=>t[key]).filter(Boolean))].map(n=>action('group',key==='artist'?'user':'disc',n,n,'',true)).join('')||empty('disc','No hay metadatos disponibles.');
 }
 return (greenUI()?greenHeader(tr('Tu biblioteca','Your Library'),I('localSearch','search','Buscar en mi música')+I('importList','link','Importar playlist')+I('add','plus','Añadir')):head('Biblioteca',`<div class="tools libraryTools">${I('localSearch','search','Buscar en mi música')+I('importList','link','Importar playlist')+I('add','plus','Añadir')}</div>`))+types+'<div id="transfers">'+transferPanel()+'</div>'+body;
}
function popular(period=''){
 const map=new Map();
 for(const [month,data] of Object.entries(stats))if(month.startsWith(period)){
  for(const track of Object.values(data)){
   let t=map.get(track.id);
   if(!t)map.set(track.id,{...track});else t.seconds+=track.seconds;
  }
 }
 return [...map.values()].sort((a,b)=>b.seconds-a.seconds);
}
function group(k){
 switch(k){
  case 'history':return db.history;
  case 'likes':return db.likes;
  case 'local':return library.filter(t=>!t.downloaded);
  case 'offline':return library.filter(t=>t.downloaded);
  case 'top':return popular();
  case 'all':return all();
  default:return []
 }
}
const names={likes:'Favoritos',history:'Historial',offline:'Descargas',top:'Más sonadas',all:'Canciones'};
function tracksOf(p){return p.key?group(p.key):p.pl!==undefined?db.lists[p.pl]?.tracks||[]:p.tracks||[]}
function artistView(p,a){
 const profile=p.profile||{},cover=profile.cover?{cover:profile.cover}:p.cover;
 const count=profile.subscribers??p.cover?.subscribers;
 const subscribers=profile.subscriberLabel||(Number.isFinite(count)&&count>=0?new Intl.NumberFormat('es-EC').format(count)+' suscriptores':'Artista');
 const albums=profile.albums||[],bio=profile.description||'';
 return `<div class="artistHero">
 ${artwork(cover,true)}${head('',a.length?I('saveAll','list','Guardar canciones'):'')}
 <div class="artistText"><h1>${esc(profile.name||p.name)}</h1><p>${esc(subscribers)}</p>
 ${a.length?'<div class="line">'+primary('playAll','play','Reproducir')+I('mix','shuffle','Mezclar')+'</div>':''}</div></div>
 ${bio?'<p class="artistBio">'+esc(bio)+'</p>':''}
 ${albums.length?section('Álbumes y sencillos')+'<div class="rail">'+albums.map((t,i)=>B('artistRelease',artwork(t)+title(t.title,t.artist||'Álbum'),'card',i)).join('')+'</div>':''}
 ${p.busy?shimmer(4):p.failed?empty('link','No pudimos cargar el perfil.')+primary('retryCollection','repeat','Reintentar'):a.length?section('Canciones')+rows(a):''}`;
}
function albumView(p,a){
 const record=p.cover||{},pic=record.cover?record:a.find(t=>t.cover);
 const artists=[...new Set(a.map(t=>t.artist).filter(Boolean))];
 const artist=record.artist||(artists.length===1?artists[0]:artists.length?'Varios artistas':'');
 const duration=a.reduce((s,t)=>s+(+t.duration||0),0);
 const meta=['Álbum',record.year||'',a.length?a.length+(a.length===1?' canción':' canciones'):'',duration&&a.every(t=>t.duration>0)?(duration<60?time(duration):Math.round(duration/60)+' min'):''].filter(Boolean);
 visibleTracks=a;
 return `<div class="albumPage"><div class="albumHero">
 <div class="albumLight">${artwork(pic,true)}</div>
 ${head('',a.length?'<div class="tools">'+I('downloadList','download','Descargar álbum')+I('saveAll','list','Crear playlist con el álbum')+'</div>':'')}
 ${artwork(pic,true,'albumSleeve')}
 <div class="albumCaption"><h1>${esc(p.name)}</h1>${artist?'<p>'+esc(artist)+'</p>':''}<small>${esc(meta.join(' · '))}</small>
 ${a.length?'<div class="albumButtons">'+primary('albumStart','play','Reproducir')+primary('mix','shuffle','Aleatorio')+'</div>':''}</div></div>
 <div class="albumTracks">${p.busy?shimmer(5):p.failed?empty('link','No se pudo abrir el álbum.')+primary('retryCollection','repeat','Reintentar'):rows(a)}</div></div>`;
}
function paperStyle(style){return style==='ripple'||style==='turntable'}
// Normalized edge for the cover and fine concentric contour lines.
const ripplePath=(radius,phase)=>Array.from({length:180},(_,i)=>{
 const a=i*Math.PI/90,r=radius+1.65*Math.sin(9*a+phase)+.85*Math.cos(5*a-phase);
 return [(50+r*Math.cos(a)).toFixed(2),(50+r*Math.sin(a)).toFixed(2)]
});
const rippleClip='polygon('+ripplePath(39,0).map(([x,y])=>x+'% '+y+'%').join(',')+')';
const ripples='<svg class="ripples" viewBox="0 0 100 100" fill="none" aria-hidden="true">'+
 [41,42.9,44.8,46.6].map((r,i)=>'<polygon stroke="currentColor" opacity="'+(0.66-i*.12)+'" stroke-width=".22" points="'+ripplePath(r,i*.45).join(' ')+'"/>').join('')+'</svg>';
const arm='<svg class="arm" viewBox="0 0 100 100" aria-hidden="true"><circle cx="89" cy="12" r="8" fill="#1c1d21"/><circle cx="89" cy="12" r="6" fill="#a4a6ac"/><g class="needle"><path d="M89 12v39q0 5-4 9L73 72" stroke="#15161a" fill="none" stroke-width="3.5"/><path d="M88.5 12v39q0 5-4 9L73 72" stroke="#b4b6ba" fill="none" stroke-width="1.2"/><circle cx="89" cy="12" r="4" fill="#222328"/><g transform="rotate(45 73 72)"><rect x="70" y="66" width="6" height="13" rx="1.5" fill="#202127"/><rect x="71" y="76" width="4" height="2" rx=".8" fill="#fc8167"/></g></g></svg>';
document.documentElement.style.setProperty('--ripple',rippleClip);
function sleeve(style){return style==='ripple'?ripples:style==='turntable'?arm:''}
function detail(p){
 const a=tracksOf(p),pl=p.pl!==undefined,name=pl?db.lists[p.pl]?.name:p.name;
 if(pl)return playlistDetail(p,db.lists[p.pl]);
 if(p.album||p.cover?.kind==='album')return albumView(p,a);
 if(p.cover?.kind==='artist'&&!p.station){visibleTracks=a;return artistView(p,a)}
 const duration=a.reduce((sum,t)=>sum+(+t.duration||0),0);
 return `<div class="listScene">${artwork(pl&&db.lists[p.pl].image?{cover:db.lists[p.pl].image}:p.cover?.kind==='album'?p.cover:a.find(x=>x.cover),true,'listBackdrop')}${head('','<div class="tools">'+(a.length&&(pl||p.key)?I('arrangeTracks','search',pl?tr('Buscar y organizar','Find and organize'):tr('Buscar en esta lista','Find in list')):'')+(pl?I('editList','more','Editar lista'):I('saveAll','list','Crear playlist con esta lista'))+'</div>')}<div class="coverHero">${p.cover?.kind==='album'?artwork(p.cover,true):pl?playlistArt15(db.lists[p.pl],true):mosaic(a,true)}<h1>${esc(name)}</h1>`+`
 <p class="sub">${a.length} pistas · ${Math.round(duration/60)} min</p>
 <div class="buttons">${a.length?primary('playAll','play','Reproducir')+I('mix','shuffle','Mezclar')+(p.key?choice(p.key==='offline'?'selectDownloads':'selectGroup',tr('Seleccionar','Select'),'',false):I('downloadList','download','Descargar lista')):''}${!pl&&p.cover?.kind==='list'&&a.length?choice('saveAll','Crear playlist con esta lista','',false):''}${pl?I('pickTracks','plus','Añadir canciones'):''}</div></div></div>`+
 (p.key==='offline'?'<div id="transfers">'+transferPanel()+'</div>':'')+
 (p.busy?shimmer(4):p.failed?empty('link','No se pudo abrir esta colección.')+primary('retryCollection','repeat','Reintentar'):rows(a));
}
function user(){
 const top=popular(),mins=Math.floor(top.reduce((a,t)=>a+t.seconds,0)/60);
 const tile=(cmd,k,label,arg='')=>B(cmd,icon(k,false,24)+'<span>'+esc(ui(label))+'</span>','prefTile',arg);
 return '<div class="profileHub">'+profileIdentity()+
 '<div class="profileNumbers">'+[[mins,tr('Minutos','Minutes')],[top.length,ui('Canciones')],[db.likes.length,tr('Favoritas','Favorites')]].map(([v,k])=>'<div><b>'+v+'</b><small>'+k+'</small></div>').join('')+'</div>'+
 '<div class="profileLinks">'+B('replay',icon('disc',false,18)+'Replay','shortcut')+B('stats',icon('bars',false,18)+tr('Estadísticas','Statistics'),'shortcut')+'</div></div>'+
 '<div class="profileActions">'+profileSocial()+B('flowPanel',icon('flow',false,26)+title('Nextbox Flow',tr('Elige tu mezcla','Choose your mix'))+icon('arrow',false,18),'flowEntry','personal')+
 '<div class="prefGrid">'+tile('eq','eq','Hibi Audio')+tile('looks','custom','Apariencia')+tile('playback','headphones','Reproducción')+tile('data','library',tr('Almacenamiento','Storage'))+tile('djSetup','disc','DJ Hibi')+tile('tasteSettings','headphones','Recomendaciones')+'</div></div>'+
 '<div class="profileGroups">'+section(tr('Ajustes','Settings'))+
 action('pcOpen','monitorMusic','Nextbox Connect','',tr('Controlar la música de tu PC','Control music on your PC'))+
 action('settingsGroup','music',tr('Música y catálogo','Music and catalog'),'music',tr('Artistas, búsqueda y región','Artists, search and region'))+
 action('settingsGroup','tune',tr('Aplicación','App'),'app',tr('Temas, idiomas y controles','Themes, languages and controls'))+
 action('privacy','moon','Sesión privada','',db.privateMode?tr('Activa','On'):tr('Desactivada','Off'))+
 action('legalCenter','user',tr('Centro legal y privacidad','Legal and privacy'))+
 (availability.paused.length||availability.notice?action('services','tune',tr('Estado de servicios','Service status'),'',availability.notice||tr('Servicios en pausa','Paused services')):'')+
 action('about','disc','Acerca de Nextbox','',appVersion)+'</div>';
}
let availability={paused:[],notice:''};
const isPaused=k=>availability.paused.includes(k);
function serviceLabel(k){
 return ({streaming:tr('Música en línea','Online playback'),downloads:tr('Descargas','Downloads'),radio:'Nextbox Radio',lyrics:tr('Letras en línea','Online lyrics'),video:tr('Videoclips en línea','Online videos')})[k]
}
function pauseMessage(k){
 return serviceLabel(k)+tr(' en pausa. ',' paused. ')+(availability.notice||tr('Consulta Estado de servicios en Perfil.','See Service status in Profile.'))
}
function services(){
 const a=availability;
 const status=a.loading?tr('Consultando…','Checking…'):a.failed?tr('Sin conexión al servicio. Se conserva el último estado.','Unreachable. Keeping the last known status.'):a.enabled?tr('La consulta automática se realiza como máximo una vez por hora tras una respuesta correcta.','Automatic checks run at most once per hour after success.'):tr('Configuración local','Local settings');
 const checked=a.checked>0?tr('Última consulta · ','Last check · ')+new Date(a.checked).toLocaleString():'';
 const list=['streaming','downloads','video','radio','lyrics'].map(k=>'<div class="nbService">'+esc(serviceLabel(k))+'<b>'+ (isPaused(k)?tr('En pausa','Paused'):tr('Habilitado','Enabled'))+'</b></div>').join('');
 show('services',tr('Estado de servicios','Service status'),action('legalCenter','arrow',tr('Centro legal','Legal center'))+
 '<div class="noticeIntro" role="status"><small>NEXTBOX · '+esc(appVersion)+'</small>'+
 (a.outdated?'<h3>'+tr('Actualiza para usar los servicios en línea','Update to use online services')+'</h3>':'')+
 (a.notice?'<p>'+esc(a.notice)+'</p>':'')+list+'<p>'+tr('Puedes seguir escuchando tus archivos y descargas. La disponibilidad de cada proveedor puede variar.','Local files and saved downloads remain playable. Provider availability may vary.')+'</p></div>'+
 '<p class="sub">'+esc(status)+'<br>'+esc(checked)+'</p>')
}
function receiveAvailability(v){
 const previous=availability;
 availability={...v,paused:Array.isArray(v.paused)?v.paused:[],notice:String(v.notice||'').slice(0,600)};
 if(isPaused('radio')&&(worldFrame||$('#radioDock')))closeWorld();
 if(dialog==='services')services();
 if(dialog==='lyrics'&&previous.paused.includes('lyrics')!==isPaused('lyrics'))lyrics();
 if(tab==='user'&&!page()&&db.started&&!tasteDraft)draw()
}
const legalRevision='beta-5.1';
function legalCenter(){
 const read=db.noticeRead===legalRevision&&Number.isFinite(db.noticeTime);
 show('legal',tr('Centro legal y privacidad','Legal and privacy'),
 '<div class="noticeIntro"><small>NEXTBOX · '+esc(appVersion)+'</small><h3>'+tr('Tus datos en este teléfono','Your data on this phone')+'</h3><p>'+tr('La biblioteca y tus preferencias se guardan aquí. Al buscar, reproducir o cargar imágenes en línea, tu dispositivo se conecta con proveedores externos.','Your library and settings are stored here. Online searches, playback and artwork connect to external providers.')+'</p></div>'+
 action('services','tune',tr('Estado de servicios','Service status'))+
 action('policy','user',tr('Privacidad y permisos','Privacy and permissions'),'privacy')+
 action('policy','headphones',tr('Uso de la beta','Using the beta'),'terms')+
 action('policy','music',tr('Derechos y reclamaciones','Rights and reports'),'rights')+
 action('licenses','library',tr('Créditos y componentes','Credits and components'))+
 action('gpl','list','GNU GPL v3')+
 section(tr('Control de datos','Data controls'))+
 action('appSettings','tune',tr('Permisos de Android','Android permissions'))+
 (db.started?action('data','library',tr('Exportar o borrar actividad','Export or clear activity')):'')+
 action('policy','trash',tr('Cómo borrar todos mis datos','How to erase all data'),'erase')+
 (read?'<p class="sub">'+tr('Aviso leído el ','Notice read on ')+esc(new Date(db.noticeTime).toLocaleDateString())+' · '+legalRevision+'</p>':primary('readNotice','check',tr('Marcar aviso como leído','Mark notice as read'))))
}
function policy(key){
 const pages={
 privacy:[tr('Privacidad y permisos','Privacy and permissions'),
 tr('Este teléfono conserva el perfil, las fotos que eliges, tus playlists, favoritos, búsquedas, ajustes, caché, descargas y estadísticas mensuales. Las copias JSON pueden contener estos datos personales. Guarda tus copias en privado.','Your device stores your profile, selected photos, playlists, favorites, searches, settings, cache, downloads and monthly statistics. Keep JSON backups private.'),
 tr('La sesión privada detiene el registro de nuevas escuchas en el historial, las estadísticas y las búsquedas recientes. La cola, la caché, los favoritos y las descargas pueden permanecer. No oculta tu conexión.','Private sessions stop new play history, listening statistics and recent searches. Queue, cache, favorites and downloads may remain. Your connection is still visible.'),
 tr('YouTube Music, SoundCloud, Bandcamp, emisoras y proveedores de letras, portadas y modelos pueden recibir tu dirección IP y los términos o identificadores necesarios para la consulta. Los enlaces externos se rigen por las políticas de cada destino.','YouTube Music, SoundCloud, Bandcamp, stations and lyrics, artwork and model providers may receive your IP and relevant search terms or identifiers. External sites have their own policies.'),
 tr('Hibi usa el micrófono al pedir dictado. El reconocimiento local requiere el modelo. Si eliges el dictado o traductor del sistema, se aplican las condiciones de ese servicio. La burbuja requiere permiso para mostrarse sobre otras apps.','Hibi uses the microphone for dictation. Local recognition requires a model. System dictation and translation use their own services. Floating controls need overlay permission.'),
 tr('Nextbox consulta Firebase Remote Config para mostrar avisos y pausar servicios en línea por mantenimiento o disponibilidad. Firebase utiliza un identificador de instalación. El resumen musical se calcula aquí y no se envía a ese servicio.','Nextbox checks Firebase Remote Config for notices and service pauses. Firebase uses an installation ID. Your listening recap is computed locally and is not sent to this service.'),
 tr('Los avisos opcionales usan Firebase Cloud Messaging cuando está configurado y pueden requerir un identificador de registro. Puedes desactivarlos en la campana y revisar permisos en Android.','Optional alerts use Firebase Cloud Messaging when configured and may use a registration ID. Turn them off via the bell and review Android permissions.')],
 terms:[tr('Uso de la beta','Using the beta'),
 tr('Esta versión de prueba puede cambiar, fallar o perder acceso a servicios externos. Conserva copias de tus playlists antes de actualizar. No hay garantía de disponibilidad continua.','This test build may change, fail or lose access to online services. Back up playlists before updating. Availability is not guaranteed.'),
 tr('Usa únicamente contenidos y funciones autorizados por el servicio y los titulares. Consulta las condiciones de cada fuente antes de guardar o compartir música.','Use only content and features authorized by the service and rights holders. Check source terms before saving or sharing music.'),
 tr('Este aviso no limita derechos obligatorios ni las libertades de la licencia GPL. Marcarlo como leído no autoriza el micrófono, las notificaciones ni otros permisos.','This notice does not limit statutory rights or GPL freedoms. Reading it does not authorize access to the microphone, alerts or other permissions.')],
 rights:[tr('Derechos y reclamaciones','Rights and reports'),
 tr('Nextbox es independiente de las plataformas musicales. La licencia del programa no concede derechos sobre música, vídeos, letras, nombres, marcas, portadas o emisiones.','Nextbox is independent of the music platforms. The software license does not grant rights to music, videos, lyrics, names, trademarks, artwork or broadcasts.'),
 tr('Para pedir una revisión, contacta a quien te facilitó esta beta. Incluye la obra, el enlace o identificador, el motivo, tu relación con el contenido y un medio de respuesta. No adjuntes tu copia personal ni documentos sensibles.','For review, contact your beta distributor. Include the work, link or ID, reason, relationship to the content and a reply address. Do not send your personal backup or sensitive documents.')],
 erase:[tr('Borrar datos','Erase data'),
 tr('Para borrar solo el historial, entra en Perfil → Datos y almacenamiento. Para eliminar todos los datos privados de la app, primero desactiva los avisos y exporta lo que desees conservar.','To clear activity only, go to Profile → Data and storage. To erase all app data, first disable alerts and export anything you want to keep.'),
 tr('Abre los ajustes de Android → Almacenamiento → Borrar datos. Perderás el perfil, las playlists y las descargas privadas. Los archivos originales del teléfono y las copias exportadas se gestionan por separado.','Open Android settings → Storage → Clear data. Your profile, playlists and private downloads will be lost. Original phone files and exported backups are managed separately.')]
 };
 const [name,...paragraphs]=pages[key];
 show('policy',name,action('legalCenter','arrow',tr('Centro legal','Legal center'))+'<div class="noticeIntro">'+paragraphs.map(p=>'<p>'+esc(p)+'</p>').join('')+'</div>'+(key==='rights'?action('rightsReview','share',tr('Solicitar revisión','Request review')):'')+(key==='erase'||key==='privacy'?action('appSettings','tune',tr('Abrir ajustes de Android','Open Android settings')):''))
}
function rightsReview(){
 const field=(id,label,limit)=>'<label>'+esc(label)+'<textarea id="'+id+'" maxlength="'+limit+'" rows="2" autocomplete="off"></textarea></label>';
 show('rightsReview',tr('Solicitar revisión','Request review'),action('policy','arrow',tr('Derechos y reclamaciones','Rights and reports'),'rights')+
 '<div class="noticeIntro nbReview"><p>'+tr('Escribe solo lo necesario. Al continuar, elige cómo contactar a quien te dio esta beta. Tú decides si envías el mensaje.','Provide only what is needed. Next, choose how to contact your beta distributor. You decide whether to send the message.')+'</p>'+
 field('reviewWork',tr('Obra y enlace o identificador','Work and link or ID'),500)+
 field('reviewReason',tr('Motivo y relación con la obra','Reason and relationship to the work'),1000)+
 field('reviewContact',tr('Contacto de respuesta (opcional)','Reply contact (optional)'),160)+
 primary('draftReview','share',tr('Preparar mensaje','Prepare message'))+'</div>')
}
function draftReview(){
 const data=['reviewWork','reviewReason','reviewContact'].map(id=>$('#'+id).value.trim());
 if(!data[0]||!data[1])return toast(tr('Completa la obra y el motivo','Enter the work and reason'));
 send('share',{text:[tr('Solicitud de revisión · Nextbox','Review request · Nextbox'),...data].filter(Boolean).join('\n\n')})
}
function legalFile(doc){
 show(doc,doc==='gpl'?'GNU GPL v3':tr('Créditos','Credits'),action('legalCenter','arrow',tr('Centro legal','Legal center'))+'<div id="localLegal" class="noticeIntro" role="document"></div>');
 send('legalText',{doc})
}
function welcome(){
 $('footer').hidden=true;
 main.innerHTML=`<div class="splash"><div class="line brand">${logo}Nextbox</div><div class="welcomeNote">${icon('headphones',false,90)}</div><h1>¿Cómo te<br>llamamos?</h1><p>Puedes cambiar tu nombre en Perfil.</p><label class="field nameInput"><input id="nick" maxlength="28" placeholder="Tu nombre (opcional)" enterkeyhint="done"></label>${primary('begin','arrow','Continuar sin cuenta')+(shop.linked?B('useDiscord','Continuar como '+esc(trimmedName()),'primary shopDiscord'):discordButton())}${B('legalCenter','Privacidad y condiciones','legalLink')}</div>`;
}
const nav={home:'Inicio',search:'Buscar',library:'Biblioteca',user:'Perfil'};
function paintMain(html,reset){
 // Preserve already decoded posters when a second shelf, stats or downloads arrive.
 const fragment=document.createElement('template');fragment.innerHTML=html;
 if(!reset){
  const old=new Map();
  for(const img of main.querySelectorAll('img[data-raw]')){
   if(!img.complete||!img.naturalWidth)continue;
   const k=img.dataset.raw+'|'+img.className+'|'+img.fetchPriority;
   if(!old.has(k))old.set(k,[]);old.get(k).push(img);
  }
  for(const img of fragment.content.querySelectorAll('img[data-raw]')){
   const cached=old.get(img.dataset.raw+'|'+img.className+'|'+img.fetchPriority)?.shift();
   if(cached)img.replaceWith(cached);
  }
 }
 main.replaceChildren(fragment.content);
 main.querySelectorAll('.hero>img').forEach(lightHero);
}
function draw(reset=false){
 apply();if(tasteDraft)return paintArtists();
 if(main.dataset.page==='artists'){portraitObserver?.disconnect();clearTimeout(artistDelay);artistTicket=0;delete main.dataset.page;send('artistPortrait',{stop:true})}
 if(!db.started)return welcome();
 $('footer').hidden=false;
 main.classList.toggle('listPage',page()?.pl!==undefined&&!!db.lists[page().pl]);
 main.dataset.page=page()?'detail':tab;
 const y=reset?0:main.scrollTop;
 const scrolls=$$('.rail,.choices,.quickRail').map(el=>el.scrollLeft);
 if(page()?.pl!==undefined&&!db.lists[page().pl]){stack=[];tab='library'}
 paintMain(page()?detail(page()):({home,search:searchView,library:libraryView,user})[tab](),reset);
 main.scrollTop=y;foldList();
 if(!reset)$$('.rail,.choices,.quickRail').forEach((el,i)=>el.scrollLeft=scrolls[i]||0);
 const heroes=$('.heroes');if(heroes&&reset)nextSlide=Date.now()+6100;
 if(heroes)heroes.onscroll=()=>{
  const at=heroes.scrollLeft/Math.max(1,heroes.clientWidth);
  const next=heroes.children[Math.round(at)]?.querySelector('img[data-hd]');
  if(next?.complete&&!pendingArt.has(next.dataset.raw))resolveArt(next);
  $$('.dots span').forEach((el,i)=>el.classList.toggle('on',Math.round(at)===i));
 };
 const bar=$('nav');
 if(greenUI())bar.innerHTML=greenNav();
 else if(!bar.querySelector('.liquid')){dockLens.reset();bar.innerHTML=glassMax.lens+packNavigation().map(([key,label])=>B('tab',icon(key,false,23)+'<span>'+esc(ui(label))+'</span>','navitem',key,label)).join('')}
 dockLens.snap(packNavigation().map(x=>x[0]).indexOf(tab));
 $$('.navitem').forEach(el=>{const on=el.dataset.a===tab;el.classList.toggle('active',on);el.setAttribute('aria-current',on?'page':'false')});
 if(reset){
  animate(main,NextUI.transition()||[{transform:`translateX(${direction*15}px)`,opacity:.86},{transform:'none',opacity:1}],300);
  $$('.rail:not(.heroes) .card').slice(0,4).forEach((el,i)=>animate(el,[{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'none'}],320,35*i));
 }
 drawMini();
}
let direction=1;
const barNode=$('nav');
const dockLens=glassMax.bind(barNode,index=>{
 const key=packNavigation()[index]?.[0];if(key&&key!==tab)navigate(key)
});
function navigate(key){
 const again=tab===key;

 direction=Math.sign(packNavigation().map(x=>x[0]).indexOf(key)-packNavigation().map(x=>x[0]).indexOf(tab));
 if(!again){clearTimeout(searchTimer);if(busy){token++;busy=false;q='';results=[]}}
 if(key!=='search')clipTarget=''; stack=[];tab=key;take=60;hidePlayer(true);close();draw(true);
 if(key==='user')send('stats');
 if(key==='search' && again && !q)$('#query').focus();
}
function push(p){
 direction=1;p.scroll=main.scrollTop;stack.push(p);take=60;hidePlayer(true);close();draw(true);
}
window.motion=motion;
let worldFrame=null,closingWorld=false,liveSnapshot=null;
function clearDock(){
 $('#radioDock')?.remove();document.body.classList.remove('radioDocked')
}
function dockRadio(name){
 if(!worldFrame||!liveSnapshot)return;
 worldFrame.remove();worldFrame=null;document.body.classList.remove('worldOpen');
 clearDock();
 const dock=document.createElement('aside');dock.id='radioDock';dock.className='line';
 dock.innerHTML=B('openWorld',icon('disc')+title(name,'Nextbox Radio'),'line grow')+I('sleep','moon','Temporizador')+I('liveToggle','pause','Reproducir o pausar')+I('closeWorld','close','Detener la radio');
 mini.before(dock);document.body.classList.add('radioDocked');refreshDock(liveSnapshot);syncSleepIcons()
}
function refreshDock(v){
 const el=$('#radioDock [data-do=liveToggle]');if(!el)return;
 const key=v.playing||v.waiting?'pause':'play';
 if(el.dataset.key!==key){el.dataset.key=key;el.innerHTML=icon(key,true,21)}
 const label=$('#radioDock small');if(label)label.textContent=v.error?'Sin señal':v.waiting?'Conectando…':v.playing?'Radio · En directo':'Radio · En pausa'
}
window.isPrivateSession=()=>!!db.privateMode;
function openWorld(){
 if(isPaused('radio'))return toast(pauseMessage('radio'));
 if(worldFrame)return;
 clearDock();
 const panel=document.createElement('iframe');
 panel.addEventListener('load',()=>{
    const inner=panel.contentDocument;
    const info=inner?.getElementById('info');
    if(info){
     const b=inner.createElement('button');b.id='radioSleep';b.setAttribute('aria-label','Temporizador');
     b.innerHTML=icon('moon',false,21);b.onclick=()=>timer();info.before(b);
     const css=inner.createElement('style');
     css.textContent='header #radioSleep{display:grid!important;place-items:center;width:38px;min-width:34px;height:40px}#radioSleep.active{color:var(--lime);background:#adf8dd20}@media(max-width:420px){header b{display:none!important}header{gap:2px!important}}@media(max-height:530px) and (orientation:landscape){#radioSleep{position:fixed;top:8px;right:58px;z-index:5}}';
     inner.head.append(css);syncSleepIcons()
    }
    const update=inner?.getElementById('updateDirectory');
    if(update)update.hidden=true;
    const note=inner?.getElementById('directoryState');
    if(note)note.textContent=tr('Beta privada · Catálogo incluido en la aplicación.','Private beta · Station directory included in the app.')
 });
 panel.id='worldFrame';panel.title='Nextbox Radio · Beta';panel.src='world.html';
 worldFrame=panel;document.body.classList.add('worldOpen');document.body.append(panel)
}
function closeWorld(){
 if(!worldFrame&&!$('#radioDock'))return;
 clearDock();liveSnapshot=null;closingWorld=true;worldFrame?.remove();worldFrame=null;document.body.classList.remove('worldOpen');send('liveStop');
 nextSlide=Date.now()+6100
}
function goBack(){
 if(yearStory){endYear();return true}

 if(['pcSearch','pcQueue'].includes(dialog)){pcPanel();return true}
 if(dialog==='shopDetail'){storeView();return true}
 if(dialog==='overlay'){looks('app');return true}
 if(dialog==='betaNotes'){readInbox();return true}
 if(dialog==='inbox'&&inboxFilter==='prefs'){commands.inboxTab('all');return true}
 if(dialog==='largeDownloads'||dialog==='checkPartials'){dataView();return true}
 if(dialog==='rightsReview'){policy('rights');return true}
 if(['policy','credits','gpl','services'].includes(dialog)){legalCenter();return true}
 if(tasteDraft){tasteDraft=null;artistMatches=[];artistTicket=0;draw(true);return true}
 if(dialog==='sleep'&&worldFrame){close();return true}
 if(worldFrame){if(!worldFrame.contentWindow.radioBack?.())closeWorld();return true}
 if(dialog){close();return true}
 if(exploration){leaveExplore();return true}
 if(!player.hidden){hidePlayer();return true}
 if(stack.length){direction=-1;const p=stack.pop();draw(true);main.scrollTop=p.scroll;return true}
 if(tab!=='home'){navigate('home');return true}
 return false;
}
window.backNyx=goBack;

function start(a,index=0,video=false,resume=0,continuous=false,flow=false){
 flowSession=null;
 autoTail=null;
 const t=a[index];if(!t)return;
 if(t.kind!=='song')return remote(t);
 const list=songs(a),i=songs(a.slice(0,index)).length;
 if(video&&isPaused('video'))return toast(pauseMessage('video'));
 opening=!state.remote&&video&&videoCapable(t)?t.id:'';
 send('start',{queue:list,i,loop:db.shortClip!==false,...(flow?{flow}:{}),...(continuous?{continuous}:{}),...(resume?{resume}:{}),video:!!opening&&opening===t.id});close();
}
function remote(t){
 const p={name:t.title,cover:t,tracks:[],busy:true,token:++token};
 push(p);send('collection',{id:t.id,browse:t.browse,name:t.title,artist:t.kind==='artist',token:p.token});
}
let switchDir=1,folding=false,flip,sheetMotion;
const playIcon=()=>state.waiting&&state.play?loadingCat():icon(state.play?'pause':'play',true,23);
function drawMini(){
 const t=current();
 if(!t){mini.innerHTML='';hidePlayer(true);return}
 const first=!mini.childElementCount;
 const signature=JSON.stringify([state.remote,state.device,greenUI(),greenUI()&&fav(t),air,t.id,!!state.error,!!state.offlineWait,!!state.play,!!state.waiting,t.cover,offlineCovers.get(t.id),t.title,t.artist]);
 if(!first&&mini.dataset.key===signature){progress();return}
 const stable=JSON.stringify([state.remote,state.device,greenUI(),greenUI()&&fav(t),air,t.id,t.cover,offlineCovers.get(t.id),t.title,t.artist]);
 if(!first&&mini.dataset.stable===stable){
  mini.dataset.key=signature;
  const button=mini.querySelector('[data-do=toggle]'),label=mini.querySelector('small');
  if(button&&!(state.waiting&&state.play&&button.querySelector('.waitingCat')))button.innerHTML=playIcon();
  if(label)label.textContent=state.remote?state.device:state.offlineWait?tr('Esperando conexión…','Waiting for connection…'):state.error?'Toca ▶ para reintentar':t.artist||'';
  progress();return
 }
 const changedTrack=!first&&mini.dataset.track!==t.id;
 mini.dataset.track=t.id;
 mini.dataset.stable=stable;
 mini.dataset.key=signature;
 mini.innerHTML=`<div class="miniContent">${B('player',(air?hibiImage():artwork(t))+title(t.title,state.remote?state.device:state.offlineWait?tr('Esperando conexión…','Waiting for connection…'):state.error?'Toca ▶ para reintentar':t.artist),'line grow')}
 ${state.remote?I('pcOpen','monitorMusic','Salida de audio','',true,21):''}${greenUI()&&!air?I('likeNow','heart','Favorito','',fav(t),21)+B('toggle',playIcon(),'icon','','Reproducir o pausar'):B('toggle',playIcon(),'icon','','Reproducir o pausar')+B('next',icon('skip',true,24),'icon','','Siguiente')}</div><div id="miniBar"></div>`;
 if(first)animate(mini,[{transform:'translateY(32px) scale(.88)',opacity:0},{transform:'none',opacity:1}],390);
 else if(changedTrack)animate(mini.querySelector('.line'),[{opacity:.46,transform:'translate3d(0,5px,0)'},{opacity:1,transform:'none'}],205);
 progress();
}
function morph(open){
 flip?.cancel();
 if(state.video||!motion()){if(!open)finishFold();return}
 // Keep a single opaque surface, including on the last composited frame.
 const rest='translate3d(0,0,0)',down='translate3d(0,100%,0)';
 const start=player.style.transform||rest;
 player.style.transform='';
 flip=animate(player,open?[{transform:down},{transform:rest}]:[{transform:start},{transform:down}],open?330:260);
 if(!open)flip.onfinish=finishFold;
}
function syncSurface(){send('surface',{light:!dialog&&(player.hidden?duoOn()&&!stationVisible()&&!exploration:player.classList.contains('paper')||useDuo('style')&&player.dataset.style==='classic'),motion:motion()})}
function finishFold(){
 const wasVisible=!player.hidden;folding=false;player.style.transform='';player.hidden=true;player.innerHTML='';syncSurface();videoBox();if(wasVisible&&tab==='home'&&!page()&&db.started)draw();
}
function hidePlayer(immediate=false){
 relatedRequest=null;
 if(player.hidden)return;
 if(stationVisible())leaveHibi();
 if(immediate===true||folding){flip?.cancel();return finishFold()}
 folding=true;morph(false);
}
function videoBox(){
 syncMeter();const box=exploration?exploreBox():$('#cover.video');
 const behind=!!(box&&!exploration&&!player.hidden&&state.video&&!yearStory);
 document.body.classList.toggle('clipStage',!!behind);
 if(yearStory||!box||dialog&&!behind||(!exploration&&player.hidden)){send('texture',{w:0});return}
 const rect=box.getBoundingClientRect(),d=devicePixelRatio;
 send('texture',{behind,halo:false,show:!!state.videoReady,aspect:state.aspect||16/9,x:Math.round(rect.x*d),y:Math.round(rect.y*d),w:Math.round(rect.width*d),h:Math.round(rect.height*d)});
}
window.addEventListener('resize',videoBox);player.onscroll=videoBox;
function skipGlyph(next,size){
 const key=player.dataset.skip==='double'?(next?'skip':'rewind'):(next?'next':'prev');
 return icon(key,true,size)
}
function repeatGlyph(){return state.repeat===1?'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12V9a4 4 0 0 1 4-4h13l-3-3m3 3-3 3M21 12v3a4 4 0 0 1-4 4H4l3 3m-3-3 3-3M10.5 10.3l2-1.5V15"/></svg>':icon('repeat',false,21)}
function transport(){
 return I('shuffle','shuffle','Aleatorio','',state.shuffle,21)+B('prev',skipGlyph(false,39),'icon','','Anterior')+
 B('toggle',playIcon(),'icon playBtn','','Reproducir o pausar')+B('next',skipGlyph(true,39),'icon','','Siguiente')+
 B('repeat',repeatGlyph(),'icon'+(state.repeat?' active':''),'','Modo de repetición');
}
let previewKey='',previewData=[];
function syncPreview(){
 const t=current(),el=$('#verse');
 if(!el||!t)return;
 const words=verseText(t.id)||'';
 const content=words.startsWith('No hay letra disponible.')?'':words;
 el.parentElement.classList.toggle('withWords',!!content.trim());
 if(content!==previewKey){previewKey=content;previewData=letterLines(content)}
 const now=state.ms/1000+(db.offset[t.id]||0);
 let idx=-1,hi=previewData.length;
 while(hi-idx>1){const mid=(hi+idx)>>1;if(previewData[mid].s<=now)idx=mid;else hi=mid}
 const text=previewData[idx]?.text||(previewData.length?'···':content.split('\n')[0]||'Letra');
 if(el.textContent!==text){el.textContent=text;animate(el,[{transform:'translateY(7px)',opacity:.15},{transform:'none',opacity:1}],240)}
}
function drawPeek(){
 const panel=$('#deckPeek');if(!panel||!current())return;
 const order=playOrder(),position=order.indexOf(state.idx);
 const next=position>=0?queue[order[position+1]]:null;
 const key=[current().id,next?.id,state.shuffle,next?.cover].join('|');
 if(panel.dataset.key===key)return;
 panel.dataset.key=key;
 panel.innerHTML=next?B('queue',artwork(next)+title(next.title,tr('A continuación','Up next')+' · '+(next.artist||''))+icon('queue',false,20),'nextPreview'):
  B('queue',icon('queue',false,22)+title(tr('A continuación','Up next'),tr('Ver cola y sugerencias','Queue and suggestions'))+icon('arrow',false,18),'nextPreview')
}
function updateControls(){
 const cover=$('#cover');if(!cover)return;
 cover.classList.toggle('running',!!state.playing);
 replaceControls();
 transportStatus();
}
function full(change=false){
 const t=current();if(!t)return;
 const open=player.hidden||folding;folding=false;player.hidden=false;
 if(air&&!state.video)return stationPlayer(t,open);
 const style=state.video?'video':playerLook(),light=paperStyle(style);
 const like=I('likeNow','heart','Favorito','',fav(t),22);
 player.classList.toggle('paper',light);
 if(change&&!state.video&&!open&&player.dataset.style===style&&!!$('.prismDial')===prismaPlayer()&&$('#cover'))return switchPoster(t);
 posterTicket++;player.classList.toggle('hasHalo',!!state.video&&db.videoHalo!==false); const oldPoster=$('#cover img');
 player.dataset.style=style;player.classList.toggle('ready',!!state.videoReady);player.classList.toggle('cinema',!!db.cinema);player.style.setProperty('--ratio',Math.max(1.4,state.aspect||16/9));
 player.innerHTML=((!light&&!db.lightMode&&(db.dynamic||state.video&&db.videoHalo!==false))?artwork(t,true,'ambient'):'')+`<div class="playerBody">
 <div class="top">${I('minimize','down','Minimizar')}${`<div class="avSwitch" style="visibility:${!state.remote&&(state.video||videoCapable(t)||t.title)?'visible':'hidden'}">${B('audioOnly',tr('Canción','Song'),!state.video?'selected':'')+B('videoOnly',tr('Vídeo','Video'),state.video?'selected':'')}</div>`}${light?like:''}${state.video?'':B('dj',hibiImage(),'djKey','','DJ Hibi')}${state.video?I('screenOptions','tune','Ajustar vídeo'):I('nowMenu','more','Opciones')}</div>
 <div id="cover" class="${style}${state.playing?' running':''}">${artwork(t,true)+sleeve(style)}</div>
 <div class="playerInfo">${state.video?B('lyrics','<strong id="verse"></strong>','clipVerse','','Ver letra'):''}
 <div class="line trackBar">${state.video?'<div class="stageThumb">'+artwork(t)+'</div>':''}<div class="grow"><div class="trackTitle cut">${esc(t.title)}</div>${B('artist',esc(t.artist),'artist cut')}</div>${light?'':like}</div>
 <div class="timeline">${useDuo('lineStyle')&&!state.video?duoWave():''}<canvas id="barSeek" aria-hidden="true"></canvas><input id="seek" aria-label="Posición" type="range" min="0" max="1000" step="1" value="0">
 <div class="meta"><span id="pos"></span>${volumeButton()}<button id="retry" data-do="toggle" ${state.error?'':'hidden'}>Reintentar</button><span id="duration"></span></div></div>
 <div class="transport">${transport()}</div></div>
 <div class="dock">${B('pcOpen',icon('monitorMusic',false,20)+(state.remote?'<span class="cut">'+esc(state.device)+'</span>':''),'outputKey'+(state.remote?' connected':''),'','Salida de audio')}
 ${state.video?I('lyrics','lyrics','Letra'):B('lyrics',icon('lyrics',false,21)+'<strong class="cut" id="verse"></strong>'+icon('expand',false,16),'lyricCard','','Letra')}
 ${state.video?I('queue','queue','A continuación')+I('nowMenu','more','Opciones'):I('looks','custom','Personalizar')+I('eq','eq','Sonido')+I('playback','tune','Reproducción')}</div></div>`;
 if(prismaPlayer()&&!state.video)mountPrisma();
 else if(!state.video)NextUI.arrange();
 const poster=$('#cover img');poster.dataset.trackId=t.id;
 if(state.video&&!verseText(t.id)&&lyricBusy!==t.id)requestVerse(t);
 if(!state.video){
  const panel=document.createElement('div');panel.className='deckPeek';panel.id='deckPeek';
  player.querySelector('.playerBody').append(panel);drawPeek()
 }
 syncSurface();
 if(!open&&!state.video&&oldPoster?.naturalWidth&&!poster.complete){
  oldPoster.className='previousArt';delete oldPoster.dataset.hd;
  $('#cover').append(oldPoster);
  const finish=()=>{const fading=animate(oldPoster,[{opacity:1},{opacity:0}],240);if(fading)fading.onfinish=()=>oldPoster.remove();else oldPoster.remove()};
  poster.addEventListener('load',finish,{once:true});setTimeout(()=>oldPoster.remove(),6000);
 }
 progress();
 if(open)morph(true);
 else if(change===true&&!state.video){
  animate($('#cover'),[{transform:`translateX(${switchDir*34}%) scale(.91)`,opacity:.75},{transform:'none',opacity:1}],420);
  animate($('.trackBar'),[{transform:`translateX(${switchDir*18}px)`,opacity:0},{transform:'none',opacity:1}],320);
  animate($('.ambient'),[{opacity:0},{opacity:1}],540);
  switchDir=1;
 }
 requestAnimationFrame(videoBox);
}
function transportStatus(){
 const el=$('#retry');if(!el)return;
 if(state.error&&current()?.id?.startsWith('content://')){
  el.hidden=false;el.dataset.do='relink';el.textContent=tr('Vincular archivo','Relink file');return
 }
 const wait=!!state.offlineWait;
 el.hidden=!state.error&&!wait;
 el.dataset.do=wait?'queue':'toggle';
 el.textContent=wait?tr('Sin red · Ver cola','Offline · Queue'):tr('Reintentar','Retry')
}
function bufferedFraction(){
 const duration=state.dur||current()?.duration*1000||0;
 if(!duration)return 0;
 // getTotalBufferedDuration can span several items. Only paint this song.
 const end=state.bufferEnd??(state.ms+(state.bufferMs||0));
 return Math.min(1,Math.max(0,state.ms,end)/duration)
}
function progress(){
 if(dialog==='sleep')refreshSleepLabel();
 if($('#retry')&&$('#retry').dataset.do!==(state.error&&current()?.id?.startsWith('content://')?'relink':state.offlineWait?'queue':'toggle'))transportStatus();
 const d=state.dur||current()?.duration*1000||0,ratio=d?Math.min(1,state.ms/d):0;
 if($('#miniBar'))$('#miniBar').style.transform='scaleX('+Math.max(0,Math.min(1,ratio||0))+')';
 if($('#seek')&&!rangeHeld){
   const el=$('#seek');el.value=Math.round(ratio*1000);el.style.setProperty('--progress',ratio*100+'%');
   el.style.setProperty('--buffered',bufferedFraction()*100+'%');
   if(document.body.classList.contains('duoWaveOn'))duoProgress(el);
   if(el.closest('.prismDial'))prismaPosition(el,d);
   const label=time(state.ms/1000)+' '+tr('de','of')+' '+time(d/1000);
   if(el.getAttribute('aria-valuetext')!==label)el.setAttribute('aria-valuetext',label);
   const pos=$('#pos'),duration=$('#duration'),at=time(state.ms/1000),end=time(d/1000);
   if(pos&&pos.textContent!==at)pos.textContent=at;
   if(duration&&!el.closest('.prismDial')&&duration.textContent!==end)duration.textContent=end;
 }
 if(dialog==='lyrics')syncLyrics();if(!player.hidden)syncPreview();if(document.body.dataset.line==='bars')paintPulse();
}
  function parseLrc(lrc) {
    var lines = [], meta = {};
    var rawLines = String(lrc).replace(/^\uFEFF/,'').replace(/\r\n?/g, '\n').split('\n');
    var metaRe = /^\[(ti|ar|al|by|length|offset):(.*)\]$/i;
    var timeRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    var wordRe = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;

    function toMs(min, sec, frac) {
      var f = frac ? parseInt(String(frac).padEnd(3, '0').slice(0, 3), 10) : 0;
      return (parseInt(min, 10) * 60 + parseInt(sec, 10)) * 1000 + f;
    }

    for (var r = 0; r < rawLines.length; r++) {
      var raw = rawLines[r];
      if (!raw.trim()) continue;

      var mm = raw.trim().match(metaRe);
      if (mm) { meta[mm[1].toLowerCase()] = mm[2].trim(); continue; }

      var stamps = [], m;
      timeRe.lastIndex = 0;
      while ((m = timeRe.exec(raw)) !== null) {
        stamps.push(toMs(m[1], m[2], m[3]));
      }
      if (!stamps.length) continue;

      var textPart = raw.replace(timeRe,'');

      var wordTags = [], m2;
      wordRe.lastIndex = 0;
      while ((m2 = wordRe.exec(textPart)) !== null) {
        wordTags.push({
          time: toMs(m2[1], m2[2], m2[3]),
          start: m2.index,
          end: wordRe.lastIndex
        });
      }

      var words = [];
      for (var wi = 0; wi < wordTags.length; wi++) {
        var wStart = wordTags[wi].end;
        var wEnd = (wi + 1 < wordTags.length) ? wordTags[wi + 1].start : textPart.length;
        var wText = textPart.slice(wStart, wEnd).trim();
        if (wText) words.push({ text: wText, startTime: wordTags[wi].time, end:wordTags[wi+1]?.time });
      }

      var cleanText = textPart.replace(wordRe, '').replace(/\s+/g, ' ').trim();

      for (var si = 0; si < stamps.length; si++) {
        var offset = si === 0 ? 0 : (stamps[si] - stamps[0]);
        lines.push({
          startTime: stamps[si],
          endTime: null,
          text: cleanText,
          _words: words.map(function (w) {
            return { text: w.text, startTime: w.startTime + offset, endTime:w.end==null?null:w.end+offset };
          })
        });
      }
    }

    const shift=/^[+-]?\d{1,8}$/.test(meta.offset)?Number(meta.offset):0;
    if(Number.isFinite(shift)&&shift)for(const l of lines){
      l.startTime-=shift;
      for(const w of l._words){w.startTime-=shift;if(w.endTime!=null)w.endTime-=shift}
    }
    lines.sort(function (a, b) { return a.startTime - b.startTime; });

    for (var i = 0; i < lines.length; i++) {
      lines[i].endTime = (i + 1 < lines.length)
        ? lines[i + 1].startTime
        : lines[i].startTime + 5000;
    }

    if (meta.length) {
      var parts = String(meta.length).split(':');
      if (parts.length === 2) {
        var lenMs = (parseInt(parts[0], 10) * 60 + parseFloat(parts[1])) * 1000;
        var last = lines[lines.length - 1];
        if (last && lenMs > last.startTime) last.endTime = lenMs;
      }
    }

    for (var j = 0; j < lines.length; j++) {
      var line = lines[j];
      var ws = line._words;
      for (var w = 0; w < ws.length; w++) {
        if(ws[w].endTime==null)ws[w].endTime = (w + 1 < ws.length) ? ws[w + 1].startTime : line.endTime;
      }
      line.words = ws;
      delete line._words;
    }

    return { meta: meta, lines: lines };
  }

var PRESETS = [
  {n:'Neón', s:{font:6, hl:'#4dffb4', glow:'#4dffb4', glowAmt:34, shadow:6, theme:5, align:'center'}},
  {n:'Elegante', s:{font:3, hl:'#ffd84d', glow:'#ffd84d', glowAmt:14, shadow:16, theme:2, align:'left', size:30}},
  {n:'Retro', s:{font:7, hl:'#ff4fa3', glow:'#ff4fa3', glowAmt:28, shadow:10, theme:4, align:'center', size:30}},
  {n:'Minimal', s:{font:9, hl:'#ffffff', glow:'#ffffff', glowAmt:6, shadow:0, theme:5, align:'left', size:26, effect:'glow'}},
  {n:'Urbano', s:{font:5, hl:'#ffd84d', glow:'#ff7a45', glowAmt:22, shadow:18, theme:3, align:'right', size:36}}
];
const verseStyles=Object.fromEntries(PRESETS.map(p=>[p.n,p.s]));
let activeLyrics=[],wordFrame,clockStamp=0,externalClock,verseClock=-1,verseSong='';
let lyricRequest=0,verseFinder=null,calibrating='';
function requestVerse(t,source='auto'){
 if(!t||isPaused('lyrics'))return;
 lyricBusy=t.id;
 send('lyrics',{...t,lyricEngine:source,economy:!!(db.lightMode||state.low||state.metered),duration:state.dur>0?Math.round(state.dur/1000):t.duration,token:++lyricRequest})
}
const unsavedVerses=new Map();
function verseText(id){return unsavedVerses.get(id)?.text??db.lyrics[id]}
function keepVerse(id,text,source={}){
 if(!id||typeof text!=='string'||!text.trim()||text.length>300000)return false;
 const patch={lyrics:{...db.lyrics,[id]:text},lyricSource:{...db.lyricSource,[id]:source}};
 if(!profileStore.save({...db,...patch},Object.keys(patch))){
  if(id===current()?.id){
   unsavedVerses.set(id,{text,source});
   if(dialog==='lyrics')refreshVerse()
  }
  return false
 }
 unsavedVerses.delete(id);
 Object.assign(db,patch);
 if(id===lyricBusy){lyricBusy='';lyricRequest++}
 if(id===current()?.id){
  requestedText=translatedText=null;calibrating='';
  if(dialog==='verseFind')lyrics();
  else if(dialog==='lyrics')refreshVerse();
  else shareWords();
  syncPreview();updateCalibration()
 }
 return true
}
function verseAnswer(v){
 if(lyricBusy!==v.id||v.token!==lyricRequest)return;
 lyricBusy='';
 const hit=typeof v.data==='string'?{text:v.data}:v.data||{};
 const {text,...source}=hit;
 if(typeof text==='string'&&text.trim()){
  if(db.lyrics[v.id]&&letterLines(db.lyrics[v.id]).length&&!letterLines(text).length)
    return toast(tr('Conservé la letra sincronizada.','Kept the timed lyrics.'));
  keepVerse(v.id,text,source);return
 }
 if(current()?.id!==v.id||dialog!=='lyrics')return;
 if(db.lyrics[v.id])return toast(tr('Conservé tu letra. No encontré otra versión.','Kept your lyrics. No new version found.'));
 const pane=$('#lyricPane');
 if(pane)pane.innerHTML='<p>'+tr('Sin letra disponible.','Lyrics unavailable.')+'</p>'+B('reloadLyrics',tr('Reintentar','Retry'),'choice')+B('pickLrc',tr('Importar LRC','Import LRC'),'choice')
}
function setVerseOffset(value){
 const id=current()?.id;
 if(!id||!Number.isFinite(value))return false;
 const seconds=Math.max(-300,Math.min(300,Math.round(value*10)/10));
 if(!commitField('offset',{...db.offset,[id]:seconds}))return false;
 const label=$('[data-do=offset][data-a=reset]');
 if(label)label.textContent=seconds.toFixed(1)+' s';
 offsetScroll=0;lastLine=-2;syncLyrics();shareWords();syncPreview();return true
}
function updateCalibration(){
 const hint=$('#matchHint');
 if(hint)hint.hidden=!(calibrating&&calibrating===current()?.id);
 const button=$('[data-do=matchLine]');if(button)button.hidden=!activeLyrics.length
}
function seekVerse(s){
 const id=current()?.id;
 if(!id||!Number.isFinite(+s))return;
 if(calibrating&&calibrating===id){
  const ms=externalClock??(state.ms+(state.playing?Math.min(550,performance.now()-clockStamp)*(state.speed||1):0));
  const value=+s-ms/1000;
  if(Math.abs(value)>300)return toast(tr('Elige una línea más cercana al audio.','Choose a line closer to playback.'));
  if(setVerseOffset(value)){
   calibrating='';updateCalibration();wakeLyrics();
   toast(tr('Letra ajustada','Lyrics synced')+' · '+db.offset[id].toFixed(1)+' s')
  }
  return
 }
 offsetScroll=0;lastLine=-2;
 send('seek',{ms:Math.max(0,Math.round((+s-(db.offset[id]||0))*1000))})
}
function findVerse(){
 const t=current(),text=db.lyrics[t?.id];if(!t||!text)return toast(tr('Primero necesitas una letra','Load lyrics first'));
 calibrating='';letterOptions=false;
 const timed=letterLines(text);
 const lines=timed.length?timed:text.split(/\r?\n/).filter(s=>s.trim()).map(text=>({text}));
 verseFinder={id:t.id,timed:!!timed.length,lines:lines.map((l,i)=>{
  const sub=translated(t)?translatedText.lines[i]||'':'';
  return {...l,sub,key:clean(l.text+' '+sub)}
 }),limit:50};
 show('verseFind',tr('Buscar en la letra','Find in lyrics'),
  '<label class="field">'+icon('search',false,18)+'<input type="search" id="verseQuery" maxlength="100" placeholder="'+tr('Escribe una frase','Enter a phrase')+'" aria-label="'+tr('Buscar una frase','Search for a phrase')+'"></label>'+
  '<div class="nbVerseStatus"><small role="status"></small>'+B('lyrics',tr('Volver a la letra','Back to lyrics'),'choice')+'</div><div id="verseHits"></div>');
 verseResults(true);$('#verseQuery').focus()
}
function verseResults(reset){
 const f=verseFinder;if(!f||dialog!=='verseFind')return;
 const q=clean($('#verseQuery').value),items=[];
 if(reset)f.limit=50;
 let count=0;
 for(let i=0;i<f.lines.length;i++){
  const l=f.lines[i];if(q&&!l.key.includes(q))continue;
  count++;if(count>f.limit)continue;
  const label='<span>'+esc(l.text)+(l.sub?'<small>'+esc(l.sub)+'</small>':'')+'</span>';
  items.push(f.timed?B('verseJump','<b>'+time(Math.max(0,l.s-(db.offset[f.id]||0)))+'</b>'+label,'nbVerseHit',i):'<p class="nbVerseHit">'+label+'</p>')
 }
 $('.nbVerseStatus small').textContent=count+' '+tr('líneas','lines');
 const box=$('#verseHits');
 box.innerHTML=items.join('')+(count>f.limit?B('verseMore',tr('Mostrar más','Show more'),'choice'):'')||empty('search',tr('No hay coincidencias.','No matches.'));
 if(reset)box.scrollTop=0
}
const verseActions={
 verseShare(){const t=current();if(t&&dialog==='lyrics')beginCard(t.title,[t],null,true)},
 findVerse,
 verseMore(){if(verseFinder){verseFinder.limit+=60;verseResults(false)}},
 verseJump(i){
  const f=verseFinder;if(dialog!=='verseFind'||!f?.timed||current()?.id!==f.id||!f.lines[+i])return;
  const s=f.lines[+i].s;lyrics();seekVerse(s)
 },
 matchLine(){
  if(!activeLyrics.length)return;
  calibrating=current().id;letterOptions=false;$('.lyricOptions').hidden=true;
  $('.typeBtn').classList.remove('active');wakeLyrics();updateCalibration()
 },
 cancelMatch(){calibrating='';updateCalibration();wakeLyrics()}
};
function lyricCredit(t){
 const c=db.lyricSource[t.id];
 if(!c||c.provider!=='Unison')return c?.provider?'<div class="credits">'+esc(c.provider)+'</div>':'';
 const link=(path,value,label)=>B('credit',esc(label),'credit','https://unison.betterlyrics.org/'+path+'/'+encodeURIComponent(value));
 return '<div class="credits">'+link('song',c.videoId,'Lyrics from Unison')+' · '+link('curator',c.keyId,c.displayName)+'</div>'
}
function lyricContent(t,lines,text){
 return (unsavedVerses.has(t.id)?B('retryVerseSave',tr('Letra sin guardar · Reintentar','Unsaved lyrics · Retry'),'choice'):'')+(lines.length?lines.map((l,i)=>B('line',verseMarkup(l)+subLine(t,i),'lyric',l.s)).join(''):
  '<p class="lyric plain">'+esc(text??(isPaused('lyrics')?pauseMessage('lyrics'):'Buscando la letra…'))+subLine(t)+'</p>')+lyricCredit(t)
}
function refreshVerse(){
 const t=current(),pane=$('#lyricPane');
 if(!t||!pane||dialog!=='lyrics')return;
 const text=verseText(t.id);
 activeLyrics=letterLines(text||'');lastLine=-2;offsetScroll=0;
 pane.innerHTML=lyricContent(t,activeLyrics,text);
 words=$$('#lyricPane button.lyric');updateCalibration();syncLyrics();shareWords()
}
function letterLines(raw){
 return parseLrc(raw).lines.filter(l=>l.text).map(l=>({...l,s:l.startTime/1000}))
}
function verseMarkup(l){
 if(db.wordMode==='line'||db.letterMotion!=='sweep')return '<span>'+esc(l.text)+'</span>';
 if(!l.words.length)return '<span class="lineSweep">'+esc(l.text)+'</span>';
 return l.words.map(w=>`<b class="segment" data-ink="${esc(w.text)}">${esc(w.text)}</b>`).join(' ')
}
function shareWords(){
 const id=current()?.id,text=db.lyrics[id];
 if(id&&text&&!text.startsWith('No hay letra'))send('verseData',{id,text,offset:Math.round((db.offset[id]||0)*1000)})
}
function paintWords(idx,ms){
 const line=activeLyrics[idx];if(!line)return;
 const nodes=words[idx].querySelectorAll('.segment');
 nodes.forEach((node,i)=>{
  const w=line.words[i],p=Math.max(0,Math.min(1,(ms-w.startTime)/Math.max(1,w.endTime-w.startTime)));
  const right=((1-p)*100).toFixed(1)+'%';
  if(node.style.getPropertyValue('--edge')!==right)node.style.setProperty('--edge',right);
  node.classList.toggle('lifting',p>0&&p<1)
 })
}
function tickWord(){
 cancelAnimationFrame(wordFrame);
 if(!foreground||document.hidden||dialog!=='lyrics'||!state.playing||!motion()||externalClock!=null||!words.length)return;
 wordFrame=requestAnimationFrame(now=>{
  if(now-(tickWord.last||0)>=(db.lightMode?85:db.letterMotion==='sweep'&&db.wordMode!=='line'?16:40)){tickWord.last=now;syncLyrics()}else tickWord()
 })
}
window.LyricsView={
 setTime(ms){externalClock=Number.isFinite(ms)?ms:null;syncLyrics()},
 setWordMode(mode){if(['line','word'].includes(mode)){db.wordMode=mode;save();if(dialog==='lyrics')lyrics()}},
 load(lrc){if(current()&&keepVerse(current().id,lrc)&&dialog!=='lyrics')lyrics()}
};









let words=[],followTimer,letterOptions=false;
function lyrics(){
 const t=current();if(!t)return;
 if(db.lyrics[t.id]?.startsWith('No hay letra disponible.'))delete db.lyrics[t.id];
 const text=verseText(t.id),offset=db.offset[t.id]||0;
 if(calibrating!==t.id)calibrating='';
 if(text==null&&lyricBusy!==t.id)requestVerse(t);
 const lines=letterLines(text||'');activeLyrics=lines;const preset=verseStyles[db.lyricPreset]||{hl:'#ffffff',glow:'#96b4ff',glowAmt:15};
 lastLine=-2;offsetScroll=0;
 const settings=`<div class="lyricOptions" ${letterOptions?'':'hidden'}>
  <div class="line">${I('size','minus','Reducir texto','-2')}<input id="fontSize" aria-label="Tamaño de letra" type="range" min="20" max="56" step="2" value="${db.letterSize}">${I('size','plus','Ampliar texto','2')}<b id="pts">${db.letterSize}</b></div>
  <div class="choices">${[['sweep','Karaoke'],['float','Elevar'],['bloom','Brillo'],['slide','Deslizar'],['steady','Fijo']].map(([k,l])=>choice('letterMotion',l,k,db.letterMotion===k)).join('')+I('lyricAlign','align','Alinear texto','',db.letterAlign==='center')+I('soft','blur','Difuminar otras líneas','',db.softLines)}</div>
 <div class="choices">${choice('wordMode','Palabra','word',db.wordMode!=='line')+choice('wordMode','Línea','line',db.wordMode==='line')}</div>
 <div class="choices">${PRESETS.map(p=>choice('lyricPreset',p.n,p.n,db.lyricPreset===p.n)).join('')}</div>
  <div class="choices">${['auto','Better Lyrics','LyricsPlus','LRCLIB','YouTube Music','Unison','lyrics.ovh'].map(k=>choice('verseEngine',k==='auto'?tr('Automático','Auto'):k,k,k===db.lyricSource[t.id]?.provider)).join('')}</div>
  ${action('matchLine','clock',tr('Sincronizar con un toque','Tap to sync'))+action('pickLrc','upload','Importar LRC')}<div class="meta">${choice('offset','− 0,1 s','-0.1',false)}${B('offset',offset.toFixed(1)+' s','choice','reset','Restablecer sincronización')}${choice('offset','+ 0,1 s','0.1',false)}</div></div>`;
 show('lyrics','Letra',`${artwork(t,true,'lyrBlur')}<div class="line songHead">${artwork(t,false,'square')+title(t.title,t.artist)}
 ${I('verseShare','share',tr('Compartir canción','Share track'))}</div>
 ${settings}<div id="matchHint" hidden><span>${tr('Toca la línea que estás escuchando.','Tap the line you hear.')}</span>${I('cancelMatch','close',tr('Cancelar','Cancel'))}</div>
 <div id="lyricPane" class="${db.letterMotion}${db.softLines?' soft':''}" style="--ink:${preset.hl};--shine:${preset.glow};--spread:${preset.glowAmt/2}px;text-align:${db.letterAlign}">
 ${lyricContent(t,lines,text)}</div>
 <div class="lyricFoot">
 ${B('letters','Aa','typeBtn'+(letterOptions?' active':''),'','Tamaño y animación')+I('findVerse','search',tr('Buscar en la letra','Find in lyrics'))+
 I('prev','rewind','Anterior')+I('toggle',state.play?'pause':'play','Reproducir o pausar')+I('next','skip','Siguiente')+
 B('translate',languageIcon,'icon'+(translated(t)?' active':''),'','Traducir letra')+I('reloadLyrics','sync','Volver a buscar')}</div>`);
 words=$$('#lyricPane button.lyric');
 updateCalibration();
 const pauseScroll=()=>{offsetScroll=Date.now()+3400;clearTimeout(followTimer);followTimer=setTimeout(()=>{lastLine=-2;if(dialog==='lyrics')syncLyrics()},3500)};
 $('#lyricPane').ontouchstart=pauseScroll;$('#lyricPane').onwheel=pauseScroll;
 setSize(db.letterSize,false);syncLyrics(); wakeLyrics(); shareWords();
}
function setSize(size,write=true){
 db.letterSize=Math.min(56,Math.max(20,Number(size)));if(write)save();
 document.documentElement.style.setProperty('--lyricSize',db.letterSize+'px');
 if($('#pts')){
  $('#pts').textContent=db.letterSize;$('#fontSize').value=db.letterSize;
  $('#fontSize').style.setProperty('--progress',(db.letterSize-20)/36*100+'%');
 }
 lastLine=-2;
}
function syncLyrics(){
 if(!foreground||!words.length||dialog!=='lyrics')return;
 tickWord();
 const id=current()?.id;
 let ms=externalClock??(state.ms+(state.playing&&motion()?Math.min(550,performance.now()-clockStamp)*(state.speed||1):0));
 if(externalClock==null&&state.playing&&verseSong===id&&verseClock>ms&&verseClock-ms<180)ms=verseClock;
 verseSong=id;verseClock=ms;
 const pos=ms/1000+(db.offset[id]||0);
 let idx=-1;
 let hi=words.length;while(hi-idx>1){const mid=(idx+hi)>>1;if(+words[mid].dataset.a<=pos)idx=mid;else hi=mid}
 const el=words[idx];
 if(el&&db.letterMotion==='sweep'&&db.wordMode!=='line'){
  if(activeLyrics[idx]?.words.length)paintWords(idx,pos*1000);
  const from=+el.dataset.a,to=+(words[idx+1]?.dataset.a||state.dur/1000||from+5);
  if(!activeLyrics[idx]?.words.length&&motion()){
   const progress=(100*Math.min(1,Math.max(0,(pos-from)/Math.max(.2,to-from)))).toFixed(1)+'%';
   if(el.style.getPropertyValue('--sung')!==progress)el.style.setProperty('--sung',progress)
  }
 }
 if(lastLine===idx)return;
 const updateLine=i=>{
  const node=words[i];if(!node)return;
  node.classList.toggle('active',idx===i);node.classList.toggle('distant',Math.abs(idx-i)>1);
  if(idx===i)node.setAttribute('aria-current','true');else node.removeAttribute('aria-current')
 };
 if(lastLine===-2)words.forEach((_,i)=>updateLine(i));
 else for(const center of [lastLine,idx])for(let i=center-1;i<=center+1;i++)updateLine(i);
 lastLine=idx;
 if(!el)return;
 if(db.letterMotion==='slide')animate(el,[{transform:'translate3d(-12px,5px,0)',opacity:.45},{transform:'none',opacity:1}],380);
 if(db.letterMotion==='bloom')animate(el,[{transform:'scale(.96)',opacity:.6},{transform:'scale(1.012)',opacity:1,offset:.64},{transform:'none',opacity:1}],520);
 if(db.letterMotion==='float')animate(el,[{transform:'translateY(12px) scale(.94)',opacity:.38},{transform:'none',opacity:1}],450);
 if(Date.now()>offsetScroll){
  const pane=$('#lyricPane');
  pane.scrollTo({top:pane.scrollTop+el.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.clientHeight*.15,
   behavior:motion()&&db.letterMotion!=='steady'?'smooth':'instant'});
 }
}
let dismiss;
let sleepTick,backupTicket=null;
function dropBackup(){
 if(backupTicket!==null)send('discardBackup',{ticket:backupTicket});
 backupTicket=null
}
function previewBackup(v){
 if(!Number.isSafeInteger(v.ticket))return;
 dropBackup();backupTicket=v.ticket;
 const stat=(n,label)=>'<div><strong>'+esc(n)+'</strong><small>'+esc(label)+'</small></div>';
 show('backupPreview',tr('Revisar copia','Review backup'),
  '<div class="nbBackup">'+stat(v.lists,tr('Playlists','Playlists'))+stat(v.songs,tr('Pistas en playlists','Playlist entries'))+
  stat(v.likes,tr('Favoritos','Favorites'))+stat(v.months,tr('Meses de Replay','Replay months'))+'</div>'+
  '<p class="sub">'+tr('La copia incluye referencias a las canciones. Los archivos de audio se quedan en el teléfono de origen.','The backup contains song references. Audio files stay on the original phone.')+'</p>'+
  (v.omittedPictures?'<p class="sub">'+tr('Faltan algunas fotos en esta copia.','Some pictures are missing from this backup.')+'</p>':'')+
  action('applyBackup','library',tr('Solo biblioteca','Library only'),'library',tr('Combina playlists y favoritos. Conserva tu perfil, tus ajustes y tu actividad.','Merge playlists and favorites. Keep this profile, activity and settings.'),true)+
  action('applyBackup','sync',tr('Combinar todo','Merge everything'),'all',tr('También importa actividad y letras. Los ajustes y datos de perfil incluidos sustituirán a los actuales.','Also import activity and lyrics. Included settings and profile details will replace current ones.'),true)+
  action('close','close',tr('Cancelar','Cancel')))
}
function show(key,name,html){
 if(dialog==='overlay'&&key!=='overlay')send('overlayPreview',{id:''});
 if(dialog==='sharing'&&key!=='sharing')cardDraft=null;
 if(dialog==='eq'&&key!=='eq')finishFx();
 if(dialog==='verseFind'&&key!=='verseFind')verseFinder=null;
 if(dialog==='lyrics'&&key!=='lyrics'){cancelAnimationFrame(wordFrame);clearTimeout(followTimer);words=[];calibrating=''}
 if(dialog==='arrange'&&key!=='arrange')arrangement=null;
 if(key!=='listInfo')metadata=null;
 sheet.classList.remove('plEditor','isSelecting');
 if(dialog==='backupPreview'&&key!=='backupPreview')dropBackup();
 clearInterval(sleepTick);
 if(key==='sleep')sleepTick=setInterval(refreshSleepLabel,1000);
 if(dialog==='importList'&&key!=='importList')cancelImport();
 if(dialog==='dj'&&key!=='dj'||stationVisible()&&$('.hibiMic.recording'))leaveHibi();
 dismiss?.cancel();dismiss=null;sheetMotion?.cancel();sheetMotion=null;
 shade.style.pointerEvents='';sheet.style.transform='';
 const entering=dialog!==key;
 if(entering)sheetMotion=animate(sheet,[{transform:dialog?'translate3d(0,12px,0)':'translate3d(0,36%,0)'},{transform:'translate3d(0,0,0)'}],dialog?155:255);
 const y=dialog===key?sheet.scrollTop:0;
 if(drag&&key!=='queue')endDrag(false);
 if(key!=='queue')queueWindow=null;
 dialog=key;sheet.dataset.view=key;shade.hidden=false; sheet.classList.remove('quiet');clearTimeout(quietTimer);
 const handle=()=>B('close','<span></span>','sheetHandle','',tr('Cerrar','Close'));
 const heading=key==='store'||key==='shopDetail'?'':key==='queue'?'<header>'+handle()+'<h2>'+esc(name)+'</h2></header>':
  key==='inbox'?handle()+'<header><h2 class="grow">'+esc(name)+'</h2>'+I('inboxTab','tune',tr('Preferencias','Preferences'),'prefs',inboxFilter==='prefs')+'</header>':
  key==='lyrics'?handle():(key==='arrange'?'':handle())+`<header><h2 class="grow cut">${esc(name)}</h2></header>`;
 sheet.innerHTML=heading+html;
 sheet.scrollTop=y;videoBox();
}
function close(){
 if(dialog==='connect'){send('pc',{action:'endDiscovery'});pcDiscovering=false}
 if(dialog==='overlay')send('overlayPreview',{id:''});
 if(!dialog||guardList())return;
 if(dialog==='sharing')cardDraft=null;
 metadata=null;
 if(dialog==='eq')finishFx();
 if(dialog==='arrange')arrangement=null;
 if(dialog==='backupPreview')dropBackup();
 clearInterval(sleepTick);
 if(dialog==='importList')cancelImport();
 if(dialog==='dj')leaveHibi();
 if(dialog==='lyrics'){cancelAnimationFrame(wordFrame);clearTimeout(followTimer);words=[];calibrating=''}
 if(dialog==='verseFind')verseFinder=null;
 if(dialog==='matching'){csvProgress--;clearTimeout(csvTimer)}
 if(drag)endDrag(false);
 dialog='';queueWindow=null;videoBox();
 const done=()=>{if(dialog)return;shade.hidden=true;sheetMotion?.cancel();sheetMotion=null;sheet.innerHTML='';sheet.style.transform='';shade.style.pointerEvents='';dismiss=null};
 if(!motion()){done();return}
 shade.style.pointerEvents='none';
 sheetMotion?.cancel();sheetMotion=animate(sheet,[{transform:sheet.style.transform||'none'},{transform:'translateY(32%)'}],200);
 dismiss=animate(shade,[{opacity:1},{opacity:0}],190);
 if(dismiss)dismiss.onfinish=done;else done();
}
let playlistRow=null;
function menu(t,index=-1,playing=false){
 if(!t)return;modalSong=t;
 const owner=db.lists[page()?.pl];
 playlistRow=owner&&owner.tracks[index]===t?{owner,index}:null;
 const online=t.id.startsWith('https://'),saved=library.some(s=>s.id===t.id);
 show('menu',t.title,`<div class="line">${artwork(t,false,'square')+title(t.artist,t.album||'')}</div>`+
 (online?action('pcSong','custom','Nextbox Connect','',tr('Reproducir en PC','Play on PC')):'')+action('like','heart',fav(t)?'Quitar de favoritos':'Añadir a favoritos')+action('toList','list','Añadir a una playlist')+
 (playing?action('sleep','moon','Temporizador','',sleepLabel()):action('enqueue','next','Reproducir después','next'))+action('enqueue','queue','Añadir al final')+
 action('prefer','spark','Más de este artista')+action('dislike','close','Ocultar de recomendaciones')+action('viewArtist','user','Ver artista')+(playing?'':action('startMix','spark',tr('Iniciar mix con esta canción','Start a mix from this track'),'',tr('Reemplaza la cola','Replaces the queue'))+action('radio','disc','Radio de la canción'))+
 (online&&!saved?action('download','download','Descargar para escuchar sin conexión'):'')+
 (playing?'':(online&&t.id===current()?.id&&t.source==='YouTube'?action('video','video',state.video?'Volver al audio':'Ver vídeo'):'')+
 (t.id===current()?.id&&!state.remote?action('relatedVideos','video','Vídeos relacionados')+action('localVideo','video','Elegir vídeo del teléfono'):'')+ action('findVideo','search','Buscar videoclip')+action('platforms','link','Otras plataformas'))+action('share','share','Compartir')+
 (playlistRow?action('detach','close','Quitar de esta playlist'):'')+
 (saved?action('forget','trash',online?'Borrar descarga':'Quitar de la biblioteca'):''));
}
function toggleLike(t,feedback=true){
 if(!t)return;
 const liked=fav(t);
 if(!commitField('likes',liked?db.likes.filter(s=>s.id!==t.id):[t,...db.likes]))return;
 if(greenUI()&&current()?.id===t.id)drawMini();
 if(liked)$('#loveCat').hidden=true;else if(feedback)celebrate();
 syncVoiceIndex();
 if(page()?.key==='likes'||(tab==='home'&&!page()&&player.hidden))draw();
 if(!player.hidden&&current()?.id===t.id){
  const btn=$('#player [data-do=likeNow]');
  btn.classList.toggle('active',fav(t));btn.innerHTML=icon('heart',fav(t),22);
  animate(btn,[{transform:'scale(.68)'},{transform:'scale(1.22)'},{transform:'none'}],390);
 }
}
let drag=null,queueOrder=[];
let lastWarm=0;
function refreshWarm(force=false){
 if((dialog!=='queue'&&dialog!=='cache')||!foreground||document.hidden||drag)return;
 const now=performance.now();
 if(!force&&(now-lastWarm<4500||(!state.playing&&!state.waiting)))return;
 lastWarm=now;send('warmReport',dialog==='queue'?{queue:true}:{})
}
function cachedLabel(item){
 if(item.kind==='download')return tr('Descargada','Downloaded');
 if(item.kind==='local')return tr('Archivo local','Local file');
 if(item.bytes<0)return tr('Completa en caché','Fully cached');
 if(item.bytes>0){
   const pct=item.total>0?Math.min(99,Math.floor(100*item.bytes/item.total)):null;
   return (pct!==null?pct+' % · ':'')+Math.ceil(item.bytes/1024)+' KB '+tr('desde el inicio','from start')
 }
 return tr('Sin precargar','Not preloaded')
}
function renderWarm(items){
 if(!Array.isArray(items))return;
 const box=$('#preloadStatus');
 if(dialog==='cache'&&box){
   const html=items.map(item=>{
     const song=queue.find(t=>t.id===item.id);
     const frac=item.bytes<0?1:item.total>0?Math.min(.99,item.bytes/item.total):0;
     return '<div class="nbBuffer">'+title(song?.title||tr('Pista','Track'),cachedLabel(item))+
      '<span aria-hidden="true"><i style="width:'+Math.floor(frac*100)+'%"></i></span></div>'
   }).join('')||'<p class="sub">'+(state.warmCount===0?tr('Precarga desactivada','Preloading off'):tr('Sin pistas siguientes para preparar.','No upcoming tracks.'))+'</p>';
   if(box.dataset.last!==html){box.innerHTML=html;box.dataset.last=html}
 }
 if(dialog!=='queue'||drag)return;
 const lookup=new Map(items.map(x=>[x.id,x]));
 const saved=new Map(library.map(t=>[t.id,t]));
 const rows=$$('.queueRows .row');
 if(queueWindow)queueWindow.warm=items;
 let available=-1;
 if(state.offlineWait){
  const order=queueWindow?.order||playOrder();
  for(let pos=order.indexOf(state.idx)+1;pos<order.length;pos++){
   const i=order[pos],id=queue[i]?.id;
   if(saved.has(id)||lookup.get(id)?.bytes<0){available=i;break}
  }
 }
 for(const el of rows){
   const current=el.classList.contains('current'),id=el.dataset.track;
   const sub=el.querySelector('small');if(!sub)continue;
   const file=saved.get(id);
   const item=file?{bytes:-1,kind:file.downloaded?'download':'local'}:lookup.get(id);
   const original=sub.dataset.artist??sub.textContent;
   sub.dataset.artist=original;
   const ready=!!item&&item.bytes<0;
   const label=current?(state.offlineWait?tr('Esperando conexión','Waiting for connection'):original):!item||!item.bytes?original:
     [original.replace(/ · (Descargada|Downloaded)$/,''),cachedLabel(item)].filter(Boolean).join(' · ');
   if(sub.textContent!==label)sub.textContent=label;
   el.classList.toggle('nbAvailable',ready&&!current);
 }
 const notice=$('#queueOffline');
 if(notice){
   notice.hidden=!state.offlineWait;
   const html=state.offlineWait?'<p>'+tr('La canción continuará al volver la conexión.','Playback will resume when you reconnect.')+'</p>'+
     (available>=0?primary('offlineNext','play',tr('Escuchar la siguiente disponible','Play next available'),available):''):'';
   if(notice.dataset.last!==html){notice.innerHTML=html;notice.dataset.last=html}
 }
}
function playOrder(){
 return state.shuffle&&queueOrder.length===queue.length?queueOrder:queue.map((_,i)=>i)
}
let proposals=[],suggestTicket=0,suggestSeed='';
function suggestNext(){
 const t=current();if(!t)return close();
 suggestSeed=t.id;suggestTicket=0;
 if(state.offlineWait||!canMixOnline(t)||db.src==='local')return renderSuggestions(t,[],false,true);
 suggestTicket=++token;
 renderSuggestions(t,[],true,false);
 requestMix(t,suggestTicket)
}
function renderSuggestions(t,data,loading,offline){
 const saved=new Set(library.map(s=>s.id));
 const remote=rankMix(t,data,true,queue,12);
 const related=offline?rankMix(t,library,false,queue,12):nearbyMix(t,[...queue,...remote],12-remote.length);
 proposals=[...remote,...related];
 // Offline manual additions are labelled and never enter automatic playback.
 const manual=offline&&!proposals.length&&!db.artistMix;
 if(manual){
  const ids=new Set(queue.map(x=>x.id)),keys=new Set(queue.map(mixKey));
  proposals=personalized(library.filter(x=>x.kind==='song'&&!ids.has(x.id)&&!keys.has(mixKey(x))&&(db.skips?.[x.id]||0)<3),t).slice(0,12)
 }
 const list=proposals.map((item,i)=>{
   const reason=manual?tr('En el dispositivo','On device'):mixBy(item)&&mixBy(item)===mixBy(t)?tr('Del mismo artista','Same artist'):
    i<remote.length?tr('Radio de la canción','Song radio'):tr('Mismo estilo','Same style');
   return '<div class="nbProposal">'+listArt(item)+title(item.title,[item.artist,reason,saved.has(item.id)&&!manual?'↓':''].filter(Boolean).join(' · '))+
     I('suggestPlay','next',tr('Reproducir después','Play next')+' · '+item.title,i)+I('suggestAdd','queue',tr('Añadir al final','Add to end')+' · '+item.title,i)+'</div>'
 }).join('');
 show('suggestions',tr('Sugerencias','Suggestions'),
   B('queue',icon('back',false,18)+esc(tr('Volver a la cola','Back to queue')),'choice')+
   '<div class="mixOrigin">'+listArt(t)+title(t.title,t.artist)+'</div>'+
   (loading?'<p role="status" class="sub">'+tr('Buscando canciones relacionadas…','Finding related tracks…')+'</p>':
   (manual?'<p class="sub">'+tr('Sin coincidencias. Puedes elegir otra canción guardada.','No matches. You can manually choose another saved track.')+'</p>':'')+
   (list?'<p class="sub">'+icon('next',false,16)+' '+tr('Reproducir después','Play next')+'　'+icon('queue',false,16)+' '+tr('Añadir al final','Add to end')+'</p>'+list:
   empty('music',tr('No hay más coincidencias para esta cola.','No more matches for this queue.')))+
   (!offline?B('suggestNext',icon('sync',false,16)+tr('Actualizar','Refresh'),'choice'):'')))
}
function addSuggestion(index,next){
 const t=proposals[+index];
 if(dialog!=='suggestions'||!t||suggestTicket)return;
 if(suggestSeed!==current()?.id)return suggestNext();
 if(queue.some(x=>x.id===t.id||tasteId(x)===tasteId(t))||db.hiddenTracks?.includes(t.id))return suggestNext();
 autoTail=null;
 send('enqueue',{song:t,next});
 queueView();toast(next?tr('Sonará después','Playing next'):tr('Añadida al final','Added to end'))
}
function endlessControl(){
 const on=!!state.endless;
 const label=tr('Música sin fin','Endless music');
 const note=on&&state.endlessPaused?tr('En pausa','Paused'):
  on&&state.endlessEmpty?tr('Sin coincidencias','No matches'):'';
 return `<button data-do="endless" class="nbEndless" role="switch" aria-label="${label}" aria-checked="${on}"><span aria-hidden="true">∞</span><span class="switch ${on?'on':''}"></span>${note?'<small class="endlessNote">'+note+'</small>':''}</button>`
}
let queueWindow=null;
const queueStep=70;
function paintQueueWindow(first){
 const view=queueWindow,box=$('.queueRows');
 if(!view||!box||dialog!=='queue'||drag)return;
 const {order}=view;
 first=Math.max(0,Math.min(order.length-view.size,first));
 if(view.first===first)return;
 view.first=first;
 box.style.paddingTop=first*queueStep+'px';
 box.style.paddingBottom=Math.max(0,order.length-first-view.size)*queueStep+'px';
 box.innerHTML=order.slice(first,first+view.size).map(i=>row(queue[i],i,'queue')).join('');
 box.querySelector('.current')?.setAttribute('aria-current','true');
 renderWarm(view.warm)
}
function scrollQueue(){
 const v=queueWindow,box=$('.queueRows');
 if(!v||dialog!=='queue'||drag||!box||v.order.length<=v.size)return;
 const at=Math.floor((sheet.scrollTop-box.offsetTop)/queueStep);
 if(at<v.first+7||at+Math.ceil(sheet.clientHeight/queueStep)>v.first+v.size-7)paintQueueWindow(at-14)
}
sheet.addEventListener('scroll',scrollQueue,{passive:true});
function queueView(){
 if(state.remote)return pcOnline()?pcActions.pcQueue():pcPanel();
 if(drag)return;
 const opening=dialog!=='queue';
 const order=playOrder();
 const oldY=sheet.scrollTop,at=Math.max(0,order.indexOf(state.idx));
 queueWindow={order,first:-1,size:Math.max(48,Math.ceil(innerHeight/queueStep)+28),warm:[]};
 show('queue',tr('A continuación','Up next'),`<div class="queueTools">${endlessControl()}
  ${B('suggestNext',icon('headphones',false,17)+tr('Sugerencias','Suggestions'),'choice')}</div>
  <div id="queueOffline" class="nbOfflineTip" hidden></div>
  <div class="queueRows"></div>`);
 paintQueueWindow((opening?at:Math.floor(oldY/queueStep))-14);
 if(!opening)sheet.scrollTop=oldY;
 refreshWarm(true);
 const live=$(".queueRows .current");if(live){live.setAttribute("aria-current","true");if(opening&&live.offsetTop>sheet.clientHeight-90)sheet.scrollTop=Math.max(0,live.offsetTop-108)}
}
function endDrag(commit){
 if(!drag)return;
 const {source,target,rows,frame,offset}=drag;
 cancelAnimationFrame(frame);drag=null;
 rows.forEach(el=>{el.classList.remove('lift');el.style.transform=''});
 sheet.classList.remove('reordering');
 if(commit&&target!==source)send('move',{i:source+offset,to:target+offset});
 scrollQueue();
}
function dragFrame(){
 if(!drag)return;
 const p=drag,box=sheet.getBoundingClientRect();
 if(p.y<box.top+64&&p.target>0)sheet.scrollTop-=9;
 if(p.y>box.bottom-58&&p.target<p.rows.length-1)sheet.scrollTop+=9;
 const dy=p.y-p.y0+sheet.scrollTop-p.start;
 p.target=Math.max(0,Math.min(p.rows.length-1,Math.round(p.source+dy/p.height)));
 p.rows.forEach((el,i)=>{
  const n=i===p.source?dy:i>p.source&&i<=p.target?-p.height:i<p.source&&i>=p.target?p.height:0;
  el.style.transform=`translate3d(0,${n}px,0)${i===p.source?' scale(1.015)':''}`;
 });
 p.frame=requestAnimationFrame(dragFrame);
}
sheet.addEventListener('pointerdown',e=>{
 const handle=e.target.closest('.grip');
 if(!handle||!e.isPrimary||e.button!==0||drag)return;
 const rows=$$('.queueRows .row'),source=rows.indexOf(handle.closest('.row'));
 if(source<0)return;
 drag={source,target:source,offset:+handle.dataset.a-source,rows,y:e.clientY,y0:e.clientY,start:sheet.scrollTop,height:rows[source].offsetHeight,id:e.pointerId};
 sheet.classList.add('reordering');rows[source].classList.add('lift');
 handle.setPointerCapture(e.pointerId);e.preventDefault();dragFrame();
});
sheet.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)drag.y=e.clientY});
sheet.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId){drag.y=e.clientY;cancelAnimationFrame(drag.frame);dragFrame();endDrag(true)}});
sheet.addEventListener('pointercancel',()=>endDrag(false));
sheet.addEventListener('lostpointercapture',()=>endDrag(false));
sheet.addEventListener('keydown',e=>{
 if(!e.target.matches('.grip')||!['ArrowUp','ArrowDown'].includes(e.key))return;
 e.preventDefault();const i=+e.target.dataset.a,to=i+(e.key==='ArrowUp'?-1:1);
 if(to>=0&&to<queue.length)send('move',{i,to});
});
function avatarView(){
 show('avatar','Foto de perfil',action('choosePicture','user','Elegir foto de la galería','avatar')+'<div class="photos">'+[0,1,2].map(i=>B('photo',`<span class="monogram tint${i}">${esc(trimmedName().charAt(0).toUpperCase())}</span>`,'avatar'+(db.avatar===i?' chosen':''),i,'Color '+(i+1))).join('')+'</div>');
}
const skins={ripple:'Ondas',turntable:'Vinilo',green:'Estilo Spotify',round:'Redondeada',immersive:'Inmersivo',poster:'Instantánea'};
function playerOptions(key){
 const list=Object.entries(key==='style'?skins:designChoices[key]);
 if(key==='style'||kitKeys.includes(key))for(const p of installedUI)
  if(key==='style'||p.layout==='duo')list.push(['pack:'+p.id,p.name]);
 return list
}
const designChoices={skipStyle:{double:'Doble',single:'Con barra',ring:'Circular'},backdrop:{art:'Difuminado',tint:'Color',black:'Negro'},shape:{plain:'Libres',circle:'Círculo',pill:'Cápsula',glass:'Cristal',squircle:'Cuadrado',halo:'Aro'},lineStyle:{solid:'Sólida',thin:'Fina',bars:'Barras',wave:'Aurora',light:'Luz',steps:'Aguja'},homeStyle:{flow:'Panel',quick:'Mosaico'}};
const designTitles={backdrop:'Fondo',shape:'Reproducir y pausar',skipStyle:'Anterior y siguiente',lineStyle:'Barra de progreso',homeStyle:'Inicio'};
function styleScene(t,id,name){
 const pack=kitPack(id),k=pack?.layout==='prisma'?'prismSample':isOrbit(pack)?'orbitSample':pack?.layout==='duo'?'duoSample':pack?.player||id,selected=id===playerChoice('style');
 const content=`<span class="scene ${k}">
   ${artwork(t,false,'wash')}<span class="sceneTop">${icon('down',false,13)}${icon('more',false,14)}</span>
   <span class="sceneArt">${artwork(t)+sleeve(k)}</span>
   <span class="sceneNames"><b class="cut">${esc(t?.title||'Título')}</b><small class="cut">${esc(t?.artist||'Artista')}</small></span>
   <span class="sceneLine"></span>
   <span class="sceneControls">${skipGlyph(false,17)}<i>${icon('play',true,21)}</i>${skipGlyph(true,17)}</span>
  </span><span class="skinLabel">${esc(name)}${selected?icon('check',false,16):''}</span>`;
 return B('style',content,'skin'+(selected?' selected':''),id,name);
}
let lookArea='app';
function looks(area){
 const tabs=[['app','grid',tr('Interfaz','Interface')],['player','disc',tr('Reproductor','Player')],['motion','tune',tr('Ajustes','Settings')]];
 const last=dialog==='looks'?lookArea:'';
 if(tabs.some(([id])=>id===area))lookArea=area;
 else if(!last)lookArea=player.hidden?'app':'player';
 const tabsHtml='<div class="lookTabs">'+tabs.map(([id,key,name])=>B('lookArea',icon(key,false,19)+name,'lookTab',id)
  .replace('<button ','<button aria-pressed="'+(id===lookArea)+'" ')).join('')+'</div>';
 const t=current()||db.history[0]||feedTracks()[0]||library[0];
 const chips=(cmd,values,chosen)=>'<div class="choices">'+(Array.isArray(values)?values:Object.entries(values)).map(([k,v])=>choice(cmd,v,k,String(chosen)===k)).join('')+'</div>';
 const setting=(key,label)=>B('pref',esc(label)+`<span class="switch ${db[key]?'on':''}"></span>`,'setting',key);
 const modes=(...keys)=>keys.map(key=>section(designTitles[key])+`<div class="modeGrid">${playerOptions(key).map(([k,v])=>B('design',`<span class="glyph ${key} ${kitPack(k)?'duoOption':k}">${kitPack(k)&&key==='shape'?'':key==='backdrop'&&k==='art'?artwork(t):key==='skipStyle'?icon(k==='double'||kitPack(k)?'skip':'next',true,18):key==='shape'?icon('play',true,16):key==='homeStyle'?icon(k==='flow'?'flow':'grid',false,23):''}</span><small>${esc(v)}</small>`,'mode'+(playerChoice(key)===k?' selected':''),key+'/'+k)).join('')}</div>`).join('');

 let content;
 if(lookArea==='app'){
  const packs=[['classic','Original'],['fine',tr('Fino','Light')],['bold',tr('Marcado','Bold')]];
  content=glassMax.option()+overlayOptions()+interfacePicker()+'<div class="editBody">'+section(tr('Iconos de la app','App icons'))+
   '<div class="iconPacks">'+packs.map(([id,name])=>B('iconPack','<span>'+['home','search','library'].map(key=>icon(key,false,20,id)).join('')+'</span>'+name,'palettePack'+(db.iconPack===id?' selected':''),id)).join('')+'</div>'+
   (greenUI()?'':modes('homeStyle'))+section(tr('Espaciado','Spacing'))+chips('density',{tight:'Compacto',normal:'Normal',roomy:'Amplio'},db.density||'normal')+
   section('Inicio')+setting('hideAlbums','Ocultar colecciones')+setting('hideClips','Ocultar vídeos')+'</div>'
 }else if(lookArea==='player'){
  content=`<div class="studio">${playerOptions("style").map(([key,name])=>styleScene(t,key,name)).join('')}</div>
 <div class="studioDots">${playerOptions("style").map(([k])=>`<i class="${playerChoice('style')===k?'on':''}"></i>`).join('')}</div>
<div class="editBody">${section(tr('Distribución del reproductor','Player layout'))+chips('deckMode',{panel:'Con cola',cover:'Solo portada'},db.deckMode||'panel')}
  ${modes('backdrop')} <div class="radiusBox"><div class="line"><strong class="grow">Esquinas</strong><b id="radiusNumber">${db.radius} px</b></div>
 <input type="range" min="0" max="44" aria-label="Radio de la portada" id="radius" value="${db.radius}" style="--progress:${100*db.radius/44}%">${artwork(t)}</div>
${modes('shape','skipStyle','lineStyle')}</div>`
 }else{
  content=`<div class="editBody">${section(tr('Fluidez y accesibilidad','Motion and accessibility'))+setting('amoled','Negro AMOLED')+setting('highContrast','Contraste alto')}
 ${section('Tipografía')+chips('face',{sans:'Natural',round:'Redonda',serif:'Editorial'},db.face)}
 ${section('Movimiento')+chips('tempo',[['0.7','Ágil'],['1','Fluido'],['1.4','Suave'],['0','Sin animación']],db.motion?db.tempo:0)}
 ${setting('disableSwipe',tr('Bloquear deslizamiento de canción','Lock track swiping'))+setting('lightMode',tr('Modo ligero','Lightweight mode'))+(glassMax.enabled()?'<p class="sub">'+tr('Liquid Glass máximo mantiene el desenfoque y la barra flotante activos.','Liquid Glass Max keeps blur and the floating bar on.')+'</p>':setting('blur',tr('Desenfoque de fondo','Background blur'))+setting('dock',tr('Navegación flotante','Floating navigation')))}
 <div style="--accent:${playerAccent()}"> ${section('Color de acento')}${chips('colorMode',{manual:'Personal',auto:'Portada',neutral:'Neutro'},db.colorMode)}${colorEditor()}<div class="buttons swatches">${['#c8adff','#ff91ad','#85bfff','#87edc2','#ffc35e','#ffffff'].map(c=>B('theme',db.theme===c?icon('check',false,20):'','dotColor',c,c).replace('class="dotColor"',`class="dotColor" style="background:${c}"`)).join('')}</div>
</div></div>`
 }
 show('looks',ui('Apariencia'),tabsHtml+content);
 if(lookArea==='app')glassMax.setupDemo();
 if(last!==lookArea)sheet.scrollTop=0;
 const rail=sheet.querySelector('.studio');if(!rail)return;
 const active=rail.querySelector('.selected')||rail.firstElementChild;
 rail.scrollLeft=active.offsetLeft-(rail.clientWidth-active.offsetWidth)/2;
 rail.onscroll=()=>{
  const box=rail.getBoundingClientRect(),focus=box.x+box.width/2;
  const cards=$$('.skin');
  const picked=cards.findIndex(el=>{const b=el.getBoundingClientRect();return b.left<=focus&&b.right>=focus});
  if(picked>=0)$$('.studioDots i').forEach((el,i)=>el.classList.toggle('on',i===picked));
 };
}
const presets={Plano:[0,0,0,0,0],Graves:[6,4,0,1,2],Voces:[-2,1,4,3,0],Rock:[5,2,-1,3,5],Suave:[2,1,0,-1,-3],Salsa:[2,0,1,3,2],Acústico:[1,0,2,2,1],Electrónica:[4,1,-1,1,3],Nocturno:[-3,-1,2,0,-3],Detalle:[-1,0,1,2,2],Directo:[1,-2,1,2,0]};
let outputEffects=null,eqFrame=0,fxOriginal=null,eqFlush=0;
function readFx(fx){
 if(!Array.isArray(fx?.bands)||![5,10].includes(fx.bands.length)||!fx.bands.every(x=>Number.isInteger(x)&&Math.abs(x)<=12)||
   ![fx.bass,fx.space].every(x=>Number.isInteger(x)&&x>=0&&x<=1000))return null;
 return {bands:fx.bands.slice(),on:fx.on===true,bass:fx.bass,space:fx.space}
}
function effectsLabel(){
 if(!outputEffects?.session)return tr('Las bandas disponibles dependen de la salida de audio.','Available bands depend on the output.');
 const parts=[];
 if(outputEffects.bands>0)parts.push(outputEffects.bands+tr(' bandas',' bands'));
 if(outputEffects.bass)parts.push(tr('Graves','Bass'));
 if(outputEffects.space)parts.push(tr('Espacio estéreo','Stereo width'));
 return parts.length?tr('Android detectó ','Android reports ')+parts.join(' · '):tr('Android no detectó efectos en esta salida.','No effects detected on this output.')
}
function fxSlots(){
 return '<div class="nbFxSlots">'+['A','B'].map((letter,i)=>{
  const data=db.fxMemory?.[i],name=tr('Mezcla ','Mix ')+letter;
  return '<div>'+B('recallFx',icon('eq',false,17)+esc(name),'nbRecall',i,name)+
   I('storeFx','download',tr('Guardar en ','Save to ')+name,i)+
   '<small>'+esc(data?data.bands.join(' / ')+' dB':tr('Sin guardar','Empty'))+'</small></div>'
 }).join('')+'</div>'
}
function paintFx(){
 const button=$('[data-do=fxOn] .grow');
 if(button)button.textContent=ui(db.fx.on?'Efectos activados':'Efectos desactivados');
 for(const el of $$('#sheet [data-do=preset]')){
  const on=db.fx.bands.length===5&&presets[el.dataset.a].every((v,i)=>db.fx.bands[i]===v);
  el.classList.toggle('active',on);el.setAttribute('aria-pressed',String(on))
 }
 paintPulse()
}
function finishFx(){
 cancelAnimationFrame(eqFrame);eqFrame=0;clearTimeout(eqFlush);
 if(!fxOriginal)return;
 const before=fxOriginal;fxOriginal=null;
 if(!profileStore.save(db,['fx'])){db.fx=before;if(dialog==='eq')sound()}
 send('eq',db.fx)
}
function previewFx(){
 clearTimeout(eqFlush);eqFlush=setTimeout(finishFx,350);
 if(!eqFrame)eqFrame=requestAnimationFrame(()=>{eqFrame=0;send('eqPreview',db.fx);paintFx()})
}
function applyFx(fx){
 finishFx();
 const value=readFx(fx);if(!value||!commitField('fx',value))return;
 send('eq',db.fx);sound()
}
const eqActions={
 fidelity(){send('quality',{mode:'high'});state.low=false;state.automatic=false;
 if(state.skipSilence){send('silence');state.skipSilence=false}
 send('speed',{value:1});applyFx({...db.fx,on:false});toast('Audio puro · Máxima calidad al abrir la pista')},
 tenBands(){const b=db.fx.bands;applyFx({...db.fx,bands:b.length===5?[b[0],b[0],Math.round((b[0]+b[1])/2),b[1],Math.round((b[1]+b[2])/2),b[2],Math.round((b[2]+b[3])/2),b[3],Math.round((b[3]+b[4])/2),b[4]]:[b[1],b[3],b[5],b[7],b[9]]})},
 storeFx(k){
  if(k!=='0'&&k!=='1')return;
  finishFx();
  const items=[...(db.fxMemory||[])];items[+k]=readFx(db.fx);
  if(commitField('fxMemory',items)){sound();toast(tr('Mezcla guardada','Mix saved')+' · '+(k==='0'?'A':'B'))}
 },
 recallFx(k){
  const fx=readFx(db.fxMemory?.[+k]);
  if(!fx)return toast(tr('Usa el botón de guardar junto a la mezcla.','Use the save button beside this mix.'));
  applyFx(fx)
 },
 flatFx(){applyFx({bands:[0,0,0,0,0],on:false,bass:0,space:0})}
};
function sound(){
 const fx=db.fx,opening=dialog!=='eq';
 const slider=(s,key,v,min,max,unit)=>`<label><div class="meta"><b>${s}</b><span id="v${key}">${v}${unit}</span></div><input type="range" data-eq="${key}" aria-label="${s}" min="${min}" max="${max}" value="${v}" style="--progress:${100*(v-min)/(max-min)}%"></label>`;
 const info=[state.format,state.rate>0?Math.round(state.rate/1000)+' kbps':'',state.hz>0?state.hz/1000+' kHz':''].filter(Boolean).join(' · ');
 show('eq','Hibi Audio',action('fidelity','disc','Audio puro · Máxima','',info||'Sin efectos · Velocidad normal')+
 '<p class="sub">Formato de la fuente. La salida depende del equipo. Máxima puede consumir más datos.</p>'+
 action('tenBands','eq',fx.bands.length===5?'Usar 10 bandas':'Usar 5 bandas','','Se adapta a las bandas físicas disponibles')+action('volumePanel','headphones','Volumen de Nextbox','',volumeLabel())+action('fxOn','eq',fx.on?'Efectos activados':'Efectos desactivados')+pulseGraph()+
 `<div class="choices">${Object.keys(presets).map(s=>choice('preset',s,s,fx.bands.length===5&&presets[s].every((v,i)=>v===fx.bands[i]))).join('')}</div>`+
 fx.bands.map((v,i)=>slider(fx.bands.length===10?['31 Hz','62 Hz','125 Hz','250 Hz','500 Hz','1 kHz','2 kHz','4 kHz','8 kHz','16 kHz'][i]:['60 Hz · Subgraves','230 Hz · Cuerpo','910 Hz · Voz','3,6 kHz · Presencia','14 kHz · Aire'][i],i,v,-12,12,' dB')).join('')+
 slider('Refuerzo de graves','bass',fx.bass,0,1000,'')+slider('Espacio estéreo','space',fx.space,0,1000,'')+
 section(tr('Mis mezclas','My mixes'))+fxSlots()+
 '<p class="sub" id="fxSupport">'+esc(effectsLabel())+'</p>'+
 action('flatFx','sync',tr('Restablecer sonido','Reset sound'))+action('output','routeSound','Salida de audio'));
 paintFx();if(opening)send('effects');
}
function replayTrend(year,month,total){
 const m=Number(month.slice(5)),y=Number(year)-(m>1?0:1);
 const prev=month?y+'-'+String(m>1?m-1:12).padStart(2,'0'):'';
 const baseline=replayData(String(y),prev).total;
 if(!baseline)return '';
 const diff=total-baseline;
 return '<p class="sub">'+esc(replayDate(String(y),prev))+' · '+replayTime(baseline)+' · '+(diff>0?'+':diff<0?'−':'')+replayTime(Math.abs(diff))+' '+tr('en el periodo elegido','in selected period')+'</p>'
}
function playback(){
 show('playback','Reproducción',fadePanel()+endlessControl()+
 B('skipUnavailable',tr('Saltar pistas no disponibles sin conexión','Skip unavailable tracks offline')+
  '<span class="switch '+(state.skipUnavailable===false?'':'on')+'"></span>','setting')+
 action('tasteSettings','spark',tr('Mixes y recomendaciones','Mixes and recommendations'),'',db.artistMix?tr('Solo el mismo artista','Same artist only'):discoveryNames()[db.discovery||'new'])+action('gaming','headphones',localStorage.getItem('nb-game')?'Restaurar ajustes previos':'Reducir consumo','','Modo ligero y precarga desactivada')+action('volumePanel','tune','Volumen de Nextbox','',volumeLabel())+section('Velocidad')+`<div class="buttons">${[.75,1,1.25,1.5,2].map(v=>choice('speed',v+'×',v,state.speed===v)).join('')}</div>`+
 action('cachePanel','library','Caché de reproducción','',cacheSummary())+section('Calidad de audio')+'<div class="choices">'+choice('quality','Automática','auto',!state.low&&state.automatic!==false)+choice('quality','Máxima','high',!state.low&&state.automatic===false)+choice('quality','Ahorro','low',!!state.low)+'</div><p class="sub">Se aplica al abrir una pista. Automática reduce la calidad si la conexión es lenta o se atasca.</p>'+action('mobileWarm','headphones','Precarga con datos móviles','',mobileWarmLabel())+action('silence','eq','Omitir silencios','',state.skipSilence?'Activado':'Desactivado')+
 section('Resolución de vídeo')+`<div class="choices">${[360,720,1080].map(h=>choice('height',h+'p',h,(state.height||720)===h)).join('')}</div><p class="sub">Se usa la resolución disponible más cercana. El ahorro de datos da prioridad a 360p.</p>`+action('output','tune','Ajustes de sonido de Android'));
}
function syncSleepIcons(){
 for(const el of [worldFrame?.contentDocument?.getElementById('radioSleep'),$('#radioDock [data-do=sleep]')]){
  if(el)el.classList.toggle('active',state.sleep>Date.now())
 }
}
function sleepLabel(){
 return state.sleep===-1?tr('Al terminar la canción','End of track'):state.sleep>Date.now()?time(Math.ceil((state.sleep-Date.now())/1000))+' '+tr('restantes','remaining'):tr('Desactivado','Off')
}
function refreshSleepLabel(){
 const label=$('#sleepTime');
 if(!label||dialog!=='sleep')return;
 const text=sleepLabel();if(label.textContent!==text)label.textContent=text;
 const extra=$('[data-do=extendSleep]');if(extra)extra.hidden=!(state.sleep>Date.now()&&state.sleep-Date.now()<=175*60000)
}
function clockDelay(raw,now=new Date()){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw))return 0;
 const target=new Date(now),[h,m]=raw.split(':').map(Number);
 target.setHours(h,m,0,0);if(target<=now)target.setDate(target.getDate()+1);
 return target-now
}
function timer(){
 const fade=state.softenSleep!==false,radio=!!(liveSnapshot||worldFrame);
 const when=new Date(Date.now()+30*60000),two=x=>('0'+x).slice(-2);
 const active=state.sleep===-1||state.sleep>Date.now();
 show('sleep','Temporizador','<div class="sleepCat">'+mascot('sleep')+'<strong id="sleepTime" role="timer">'+sleepLabel()+'</strong></div>'+
 '<div class="timerOptions">'+(radio?'':action('setSleep','music','Al finalizar la canción',-1))+
 [[10,'10 minutos'],[30,'30 minutos'],[60,'1 hora']].map(([v,label])=>action('setSleep','clock',label,v)).join('')+
 B('pickSleep',icon('tune',false,20)+'<b>Personalizado</b>'+icon('down',false,18),'customPick')+'</div>'+
 '<div id="sleepPicker" hidden><label for="sleepClock">Pausar a las</label><input id="sleepClock" type="time" value="'+two(when.getHours())+':'+two(when.getMinutes())+'"><small id="clockDay"></small>'+
 primary('clockSleep','moon','Programar pausa')+
 '<div class="nbDuration"><label for="sleepMinutes">Minutos</label><input id="sleepMinutes" type="number" inputmode="numeric" min="1" max="180" step="1" value="20">'+primary('customSleep','clock',tr('Iniciar','Start'))+'</div></div>'+
 '<button class="nbSoft" data-do="softSleep" role="switch" aria-checked="'+fade+'"><span>Bajar el volumen los últimos 20 s<small>En pausas programadas por hora o duración</small></span><i></i></button>'+
 (active?action('extendSleep','clock','Añadir 5 minutos')+action('setSleep','close','Cancelar temporizador',0):''));
 refreshSleepLabel()
}
function updateClockDay(){
 const el=$('#sleepClock');if(!el)return;
 const now=new Date(),delay=clockDelay(el.value,now);
 $('#clockDay').textContent=!delay?'Selecciona la hora':(new Date(+now+delay).getDate()===now.getDate()?'Hoy':'Mañana')+' · dentro de '+Math.ceil(delay/60000)+' min'
}
let replayYear='',replayMonth='';
function replayData(year,month=''){
 const buckets=Array(12).fill(0),tracks=new Map(),artists=new Map();
 const unknown=tr('Artista desconocido','Unknown artist');
 for(const [date,rows] of Object.entries(stats)){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(date)||date.slice(0,4)!==year||!rows)continue;
  const index=Number(date.slice(5))-1;
  for(const t of Object.values(rows)){
   const n=Math.floor(Number(t?.seconds));
   if(!t?.id||!Number.isSafeInteger(n)||n<=0)continue;
   buckets[index]+=n;
   if(month&&month!==date)continue;
   const name=String(t.artist||'').trim()||unknown;
   const key=name.normalize('NFC').toLowerCase();
   if(name!==unknown){
    const a=artists.get(key)||{name,seconds:0};a.seconds+=n;artists.set(key,a)
   }
   const song=tracks.get(t.id)||{title:String(t.title||tr('Sin título','Untitled')),artist:name,seconds:0};
   song.seconds+=n;tracks.set(t.id,song)
  }
 }
 const order=(a,b)=>b.seconds-a.seconds;
 const top=[...tracks.values()].sort(order);
 return {top,artists:[...artists.values()].sort(order),buckets,total:top.reduce((s,t)=>s+t.seconds,0)}
}
function replayTime(n){
 if(n<60)return n+' s';
 if(n<3600)return Math.floor(n/60)+' min';
 const m=Math.floor(n%3600/60);
 return Math.floor(n/3600)+' h'+(m?' '+m+' min':'')
}
function replayDate(year,month){
 return !month?year:new Date(+year,+month.slice(5)-1,1).toLocaleDateString(db.uiLang==='en'?'en-US':'es-EC',{month:'long',year:'numeric'})
}
function replay(year='',month=''){
 const years=[...new Set(Object.keys(stats).filter(k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k)).map(k=>k.slice(0,4)))].sort().reverse();
 replayYear=years.includes(year)?year:years[0]||'';
 replayMonth=month.startsWith(replayYear+'-')&&Object.prototype.hasOwnProperty.call(stats,month)?month:'';
 const {top,artists,buckets,total}=replayData(replayYear,replayMonth);
 const filters=years.length>1?'<div class="choices">'+years.map(y=>choice('replayYear',y,y,replayYear===y)).join('')+'</div>':'';
 if(!total)return show('replay','Nextbox Replay',filters+'<div class="noticeIntro"><h3>'+tr('Tu año empieza con una canción','Your year starts with a song')+'</h3><p>'+tr('Escucha música con la sesión privada desactivada. Aquí verás tu resumen cuando haya tiempo registrado.','Listen with private session off. Your recap will appear once there is recorded listening time.')+'</p></div>');
 const date=replayDate(replayYear,replayMonth);
 const max=Math.max(...buckets);
 const chart=buckets.map((n,i)=>{
   const key=replayYear+'-'+String(i+1).padStart(2,'0');
   const label=replayDate(replayYear,key);
   return '<button type="button" data-do="replayMonth" data-a="'+key+'" aria-label="'+esc(label+' · '+replayTime(n))+'" aria-pressed="'+(key===replayMonth)+'" '+(!n?'disabled':'')+'><i style="height:'+Math.max(2,Math.round(n/max*60))+'px"></i>'+esc(label[0].toUpperCase())+'</button>'
 }).join('');
 const rows=items=>items.slice(0,5).map((t,i)=>'<div class="nbRank"><b>0'+(i+1)+'</b>'+title(t.title||t.name,t.artist||'')+'<span>'+replayTime(t.seconds)+'</span></div>').join('');
 const best=buckets.indexOf(max)+1;
 const high=replayDate(replayYear,replayYear+'-'+String(best).padStart(2,'0'));
 const hero='<div class="nbRecap"><small>NEXTBOX REPLAY &nbsp; / &nbsp; '+esc(date)+'</small><strong>'+replayTime(total)+'</strong><p>'+top.length+' '+tr(top.length===1?'canción':'canciones',top.length===1?'track':'tracks')+' · '+artists.length+' '+tr(artists.length===1?'artista':'artistas',artists.length===1?'artist':'artists')+'</p><div>'+tr('Tu canción más escuchada','Your most played song')+'</div><h2>'+esc(top[0].title)+'</h2><p>'+esc(top[0].artist)+'</p></div>';
 show('replay','Nextbox Replay',filters+hero+replayTrend(replayYear,replayMonth,total)+
 '<div class="nbChart"><div class="line">'+B('replayYear',tr('Todo el año','Full year'),'choice'+(!replayMonth?' active':''),replayYear)+'<small>'+tr('Mes con más música','Busiest month')+' · '+esc(high)+'</small></div><div class="nbBars">'+chart+'</div></div>'+
 section(tr('Canciones principales','Top tracks'))+primary('listenReplay','play',tr('Escuchar mi top 5','Play my top 5'))+rows(top)+
 (artists.length?section(tr('Artistas principales','Top artists'))+rows(artists):'')+
 '<p class="sub">'+tr('Tiempo registrado en este teléfono. Excluye radio en directo y sesiones privadas. Toca un mes para ver su resumen.','Time recorded on this phone. Live radio and private sessions are excluded. Tap a month to see its recap.')+'</p>'+
 primary('shareReplay','share',tr('Compartir resumen','Share recap')))
}
function shareReplay(){
 const {artists,total}=replayData(replayYear,replayMonth);
 if(total)shareYear({year:replayDate(replayYear,replayMonth),tracks:popular(replayMonth||replayYear),total,artist:artists[0]},true)
}
function statistics(period=''){
 let top=popular(period),total=top.reduce((n,t)=>n+t.seconds,0),artists={};
 for(let t of top)artists[t.artist]=(Number(artists[t.artist])||0)+t.seconds;
 let best=Object.keys(artists).sort((a,b)=>artists[b]-artists[a])[0];
 show('stats','Tu actividad',`<div class="choices">${choice('period','Todo','',!period)+[...new Set(Object.keys(stats).map(k=>k.slice(0,4)))].map(k=>choice('period',k,k,k===period)).join('')+Object.keys(stats).sort().reverse().map(k=>choice('period',k,k,k===period)).join('')}</div>
 <div class="rec"><span class="eyebrow">Tiempo de escucha</span><h1>${Math.floor(total/60)} min</h1><p>${best?'Artista principal · '+esc(best):'Reproduce una canción para empezar.'}</p></div>`+
 top.slice(0,30).map(t=>`<div class="row">${artwork(t)+title(t.title,t.artist)}<small>${time(t.seconds)}</small></div>`).join(''));
}
function source(){show('source','Fuente de búsqueda',Object.entries(providers).map(([key,v])=>action('provider',db.src===key?'check':'music',v,key)).join('')+'<p class="sub">Los servicios en línea pueden variar según tu región y la disponibilidad de cada pista.</p>')}
let batch=[];
function askName(cmd,heading,value=''){
 show(cmd,heading,`<label class="field nameInput"><input id="name" maxlength="60" placeholder="Nombre" value="${esc(value)}"></label>`+primary('confirmName','check','Guardar'));$('#name').focus();
}
function addTo(i,tracks){
 const p=db.lists[i];if(!p)return false;
 const saved=new Set(p.tracks.map(t=>t.id));
 const extra=tracks.filter(t=>t&&!saved.has(t.id)&&saved.add(t.id));
 if(!extra.length){toast(tr('Ya está en esta playlist','Already in this playlist'));return false}
 const items=listPositions(p);let next=items.reduce((n,r)=>Math.max(n,r.added),-1);
 for(const track of extra)items.push({track,added:++next,reaction:''});
 if(!editPlaylist(i,positionPatch(items)))return false;
 close();draw();toast('Guardado en '+p.name);return true;
}
function pickList(tracks){
 batch=songs(tracks);if(!batch.length)return toast('No hay canciones para guardar');
 show('toList','Guardar en una playlist',action('fromBatch','plus','Crear playlist')+db.lists.map((p,i)=>B('attach',playlistArt15(p)+title(p.name,p.tracks.length+' canciones'),'action',i)).join(''));
}
const transfers=new Map();
let expandedDownloads=false,transferFrame=0;
function downloadPolicyButton(){
 const enabled=!!state.unmeteredDownloads;
 return '<button type="button" role="switch" aria-checked="'+enabled+'" class="nbTransferPolicy" data-do="downloadPolicy">'+
  icon('download',false,20)+title(tr('Solo redes sin límite','Unmetered networks only'),
  enabled?tr('Esperar si la red es de uso medido','Wait on metered networks'):tr('Las descargas pueden usar datos móviles','Downloads may use mobile data'))+
  '<i aria-hidden="true"></i></button>'
}
function transferLabel(f){
 const label=f.status==='paused'?tr('En pausa','Paused'):f.status==='queued'?tr('En cola','Queued'):
  f.status==='waiting'?(f.problem==='metered'?tr('Esperando una red sin límite','Waiting for unmetered network'):
   f.problem==='saver'?tr('Ahorro de datos de Android','Android Data Saver'):tr('Esperando conexión','Waiting for connection')):
  f.status==='retry'?tr('Reintentando…','Retrying…'):tr('Descargando','Downloading');
 return label+(f.bytes>0?' · '+byteSize(f.bytes)+(f.total>0?' / '+byteSize(f.total):''):'')
}
function transferPanel(){
 const active=[...transfers.values()].filter(t=>t.status!=='failed');
 const failed=[...transfers.values()].filter(t=>t.status==='failed');
 const t=active.find(t=>t.status==='active'||t.status==='retry')||active.find(t=>t.status==='queued');
 const paused=active.filter(f=>f.status==='paused').length;
 const running=active.length-paused;
 const controls=active.length>1?'<div class="nbTransferActions">'+
   (running?B('pauseDownloads',icon('pause',false,16)+tr('Pausar todas','Pause all'),'choice'):'')+
   (paused?B('resumeDownloads',icon('play',false,16)+tr('Reanudar todas','Resume all'),'choice'):'')+'</div>':'';
 const shown=active;
 const pct=t?.total>0?Math.min(100,Math.floor(t.bytes/t.total*100)):0;
 const progress=t?.status==='retry'?tr('Reintentando…','Retrying…'):t?.total>0?pct+' %':t?.bytes?byteSize(t.bytes):tr('Preparando…','Preparing…');
 if(!transfers.size)return '';
 const summary=t||active[0]||failed[0];
 const bar=`<button class="transferCard" data-do="expandDownloads" aria-expanded="${expandedDownloads}" style="width:100%;text-align:left;display:block"><div class="line"><b class="grow cut">${t?'Descargando · '+esc(t.song.title):active.length?esc(transferLabel(summary)):'Descargas incompletas'}</b><small>${t?progress:''} ${expandedDownloads?'⌃':'⌄'}</small></div>
 ${t?'<progress max="100" '+(t.total>0?'value="'+pct+'"':'')+'></progress>':''}
 <small>${active.length} ${active.length===1?tr('pendiente','pending'):tr('pendientes','pending')}${failed.length?' · '+failed.length+' con error':''}</small></button>`;
 if(!expandedDownloads)return bar;
 return bar+controls+
 shown.map(f=>'<div class="line nbTransfer">'+title(f.song.title,transferLabel(f))+
  (f.status==='paused'?I('resumeDownload','play',tr('Reanudar descarga','Resume download'),f.song.id):I('pauseDownload','pause',tr('Pausar descarga','Pause download'),f.song.id))+
  I('cancelDownload','close',tr('Cancelar descarga','Cancel download'),f.song.id)+'</div>').join('')+
 (failed.length>1?action('retryAll','sync',tr('Reintentar descargas','Retry downloads'),'',''+failed.length):'')+
 failed.map(f=>'<div class="line nbTransfer"><div class="grow">'+action('retryDownload','sync',f.song.title,f.song.id,f.problem==='space'?tr('Sin espacio · Libera espacio y reintenta','Storage full · Free space and retry'):tr('Descarga incompleta · Toca para reintentar','Incomplete · Tap to retry'))+'</div>'+I('cancelDownload','close',tr('Descartar descarga','Discard download'),f.song.id)+'</div>').join('');
}
function showTransfer(v){
 const {song,status}=v,previous=transfers.get(song.id)?.status;
 if(status==='cancelled'){transfers.delete(song.id);toast('Descarga cancelada')}
 else if(status==='done'){transfers.delete(song.id);toast('Descarga lista · '+song.title)}
 else{
  transfers.set(song.id,v);
  if(status==='failed'&&!v.restored)toast(v.problem==='space'?tr('Falta espacio libre. Revisa Perfil → Datos y almacenamiento.','Not enough space. Check Profile → Data and storage.'):'No se pudo guardar. Reintenta en Biblioteca.');
 }
 refreshOfflineMarks(song.id);
 if(dialog==='arrange'&&arrangement?.select)updateSelectionTransfer(song.id,previous!==status);
 if(!transfers.size)expandedDownloads=false;
 const panel=$('#transfers');
 if(panel&&status!=='active'&&transfers.size<=4){panel.innerHTML=transferPanel();panel.lastTransfer=null}
 else if(panel&&!transferFrame)transferFrame=requestAnimationFrame(()=>{
   transferFrame=0;
   const box=$('#transfers');if(box){const html=transferPanel();if(html!==box.lastTransfer){box.innerHTML=html;box.lastTransfer=html}}
 });
 if(dialog==='data'&&['done','failed','cancelled','paused','waiting'].includes(status)){
   clearTimeout(usageAfterTransfer);usageAfterTransfer=setTimeout(()=>{if(dialog==='data')readUsage()},250)
 }
}
let usageAfterTransfer;
function canDownload(t){
 const id=t?.id;
 if(!id?.startsWith('https://')||downloadedIds.has(id))return false;
 const job=transfers.get(id);
 return !job||job.status==='failed'
}
function download(tracks,keepOpen=false){
 if(isPaused('downloads'))return toast(pauseMessage('downloads'));
 const items=uniq(tracks.filter(canDownload));
 if(!items.length)return toast(tr('Ya está guardada o en la cola','Already saved or queued'));
 for(let i=0;i<items.length;i+=50)send('downloadBatch',{songs:items.slice(i,i+50)});
 if(dialog&&!keepOpen)close();
 toast(items.length===1?tr('Descarga en cola','Download queued'):tr('Descargas en cola · ','Downloads queued · ')+items.length);
 return true
}
function removeSaved(ids){
 const available=new Set(library.filter(t=>t.downloaded&&t.id.startsWith('https://')).map(t=>t.id));
 const selected=[...new Set(ids.filter(id=>available.has(id)))];
 if(!selected.length)return toast(tr('No hay descargas seleccionadas','No downloads selected'));
 send('forgetDownloads',{ids:selected});
 if(dialog==='menu'||dialog==='arrange'&&!arrangement?.owner)close();
 return true
}
function byteSize(value){
 let bytes=Math.max(0,Number(value)||0),unit=0;
 while(bytes>=1024&&unit<3){bytes/=1024;unit++}
 return bytes.toLocaleString(db.uiLang==='en'?'en-US':'es-EC',{maximumFractionDigits:unit?1:0})+' '+['B','KB','MB','GB'][unit]
}
function storageMarkup(info){
 if(!Number.isFinite(info?.free))return '<p class="sub">'+tr('No se pudo calcular el espacio.','Storage information unavailable.')+'</p>'+action('readUsage','sync',tr('Reintentar','Retry'));
 const rows=[
  [tr('Descargas','Downloads')+' · '+info.count,info.downloads,'#b69bff'],
  [tr('Caché de audio','Audio cache'),info.cache,'#5ad9c8'],
  [tr('Fotos y portadas','Photos and covers'),info.art,'#f3b376'],
  [tr('Biblioteca y estadísticas','Library and statistics'),info.database,'#75b5ff'],
  [tr('Archivos parciales','Partial files'),info.partial,'#f989a9']
 ];
 const total=rows.reduce((s,r)=>s+r[1],0);
 const bar=rows.filter(r=>r[1]>0).map(r=>'<i style="background:'+r[2]+';flex-grow:'+r[1]/Math.max(total,1)*100+'"></i>').join('');
 const items=rows.map(([name,n,color])=>'<div class="nbVolume"><i style="background:'+color+'"></i><span class="grow">'+esc(name)+'</span><b>'+byteSize(n)+'</b></div>').join('');
 const pending=info.queued>0;
 return '<div class="nbStorage"><div class="line"><div class="grow"><small>'+tr('Espacio libre en el teléfono','Free on device')+'</small><strong>'+byteSize(info.free)+'</strong></div>'+I('readUsage','sync',tr('Actualizar espacio','Refresh storage'))+'</div>'+
 (info.free<64*1048576?'<p role="status">'+tr('Poco espacio. La precarga se suspende para proteger tus archivos.','Low storage. Preloading is suspended to protect your files.')+'</p>':'')+
 '<div class="nbUsage" aria-hidden="true">'+bar+'</div>'+items+
 '<p class="sub">'+tr('Total de estas categorías','Total for these categories')+' · '+byteSize(total)+'. '+tr('Excluye la aplicación, los modelos de voz y tu música externa.','Excludes app, voice models and external music.')+'</p>'+
 (info.partial>0?(pending?'<p class="sub">'+tr('Hay descargas en curso o en pausa. Sus fragmentos se conservan.','Pending downloads keep their partial data.')+'</p>':action('checkPartials','trash',tr('Limpiar archivos incompletos','Clean incomplete files'),'',byteSize(info.partial))):'')+'</div>'
}
function readUsage(){send('storageInfo')}
let downloadFilter='all';
let managedFiles=[];
function largeDownloads(mode='all'){
 downloadFilter=mode;
 const tracks=library.filter(t=>t.downloaded&&t.id.startsWith('https://')).sort((a,b)=>(b.bytes||0)-(a.bytes||0));
 const protect=new Set([...db.likes,...db.history,...db.lists.flatMap(p=>p.tracks),...queue].map(t=>t.id));
 const selected=mode==='unused'?tracks.filter(t=>!protect.has(t.id)):tracks;
 managedFiles=selected;
 show('largeDownloads',tr('Gestionar descargas','Manage downloads'),(selected.length?choice('selectDownloads',tr('Seleccionar','Select'),'',false):'')+action('data','arrow',tr('Datos y almacenamiento','Data and storage'))+
 '<p class="sub">'+tr('De mayor a menor tamaño. Quitar una descarga conserva la canción en tus playlists.','Largest first. Removing downloads keeps songs in your playlists.')+'</p>'+
 '<div class="choices">'+choice('largeDownloads','Todo','all',mode!=='unused')+choice('largeDownloads','Fuera de tus listas','unused',mode==='unused')+'</div>'+
 '<p class="sub">'+selected.length+' · '+byteSize(selected.reduce((s,t)=>s+(Number(t.bytes)||0),0))+(mode==='unused'?' · Excluye favoritas, playlists, historial reciente y cola.':'')+'</p>'+
 (selected.map(t=>'<div class="line nbTransfer">'+artwork(t,false,'nbFileArt')+title(t.title,byteSize(t.bytes)+' · '+(t.artist||''))+
 '</div>').join('')||'<div class="noticeIntro">'+tr('Sin descargas en esta selección','No downloads in this selection')+'</div>'))
}
function checkPartials(){
 show('checkPartials',tr('¿Limpiar archivos incompletos?','Clear incomplete files?'),'<p class="noticeIntro">'+tr('Los intentos fallidos empezarán desde cero. Se conservan las descargas terminadas, las canciones locales y las playlists.','Failed transfers will start over. Finished downloads, local songs and playlists are kept.')+'</p>'+
 primary('erasePartials','trash',tr('Limpiar ahora','Clean now'))+action('data','arrow',tr('Cancelar','Cancel')))
}
function dataView(){
 let size=library.reduce((s,t)=>s+(t.downloaded?t.bytes||0:0),0);
 show('data',tr('Datos y almacenamiento','Data and storage'),'<div id="spaceBreakdown" aria-live="polite"><p class="sub">'+tr('Calculando espacio…','Checking storage…')+'</p></div>'+downloadPolicyButton()+action('cachePanel','music','Caché de reproducción','',cacheSummary())+action('largeDownloads','download',tr('Gestionar descargas','Manage downloads'),'',byteSize(size))+action('list','music',tr('Escuchar sin conexión','Listen offline'),'offline')+action('export','upload','Exportar copia JSON')+action('restore','download','Importar copia JSON')+action('repairArt','sync','Mejorar portadas descargadas','','En una red sin límite de datos')+action('diagnostics','tune','Diagnóstico de reproducción')+action('resetTaste','sync','Restablecer preferencias de recomendación')+action('clearHistory','trash','Borrar historial, búsquedas y estadísticas')+'<p class="sub">La copia incluye tu nombre, historial, Replay, posiciones de escucha, búsquedas, playlists, favoritos, radio, letras y preferencias. Al combinar Replay se conserva el mayor tiempo por canción y mes. Guárdala en privado. Se incluyen hasta 4 MB de fotos de perfil y portadas. El audio y los permisos permanecen en el dispositivo.</p>');
 readUsage();
}
function radioCopy(){
 const result={};for(const key of ['fav','history','skin']){
    const raw=window.radioStorage.getItem('nb-world-'+key);if(raw)result[key]=raw
 }return result
}
function restore(doc){
 const previous=db;
 // Only clone mutable branches, keeping large collections such as lyrics out of
 // the library-only path. Nothing is committed until the profile save succeeds.
 db={...db,lists:db.lists.map(p=>({...p}))};
 try{
  const r=JSON.parse(doc.text);
  if(r.format!=='nyxbox-1'||!Array.isArray(r.data.lists)||!Array.isArray(r.data.likes))throw Error();
  const valid=t=>typeof t?.id==='string'&&typeof t.title==='string'&&t.kind==='song'&&/^(https:\/\/|content:\/\/)/.test(t.id)&&
    ['originalTitle','artist','album','cover','source'].every(k=>t[k]==null||typeof t[k]==='string');
  if(r.data.likes.some(t=>!valid(t))||r.data.lists.some(p=>typeof p?.name!=='string'||!Array.isArray(p.tracks)||p.tracks.some(t=>!valid(t))))throw Error();
  const playlists=r.data.lists.filter(p=>typeof p.name==='string'&&Array.isArray(p.tracks)).map(p=>({uid:/^[a-f0-9]{32}$/.test(p.uid)?p.uid:null,name:p.name.slice(0,100),description:String(p.description||'').slice(0,320),
   style:['nova','tide','ember'].includes(p.style)?p.style:'',allowReactions:p.allowReactions!==false,
   ...positionPatch(listPositions(p)),order:Object.hasOwn(listOrders(),p.order)?p.order:'original',desc:p.desc===true,folder:typeof p.folder==='string'?p.folder.slice(0,60):'',pinned:p.pinned===true,image:profilePic(p.image)?p.image:'',tracks:p.tracks.filter(valid)}));
 // Legacy exports have no stable ID. Match each identical copy at most once.
 const signature=p=>JSON.stringify([p.name,p.folder||'',p.description||'',p.style||'',!!p.pinned,
   p.allowReactions!==false,p.order||'original',!!p.desc,listPositions(p).map(r=>[r.track.id,r.reaction,r.added])]);
 const known=new Map(),legacy=new Map(),matched=new Set();
 for(const p of db.lists){
  if(p.uid)known.set(p.uid,p);
  const key=signature(p);
  if(!legacy.has(key))legacy.set(key,[]);
  legacy.get(key).push(p)
 }
 const liked=new Set(db.likes.map(t=>t.id));
 db.likes=db.likes.concat(r.data.likes.filter(t=>!liked.has(t.id)&&liked.add(t.id)));
 for(const p of playlists){
  let prior=p.uid?known.get(p.uid):null;
  if(!p.uid){
   const candidates=legacy.get(signature(p))||[];
   prior=candidates.find(t=>!matched.has(t)&&(!p.image||!t.image||t.image===p.image))
  }
  if(prior){
   matched.add(prior);
   if(!prior.image&&p.image)prior.image=p.image;
   continue
  }
  p.uid=p.uid||newListId();known.set(p.uid,p);db.lists.push(p)
 }
 if(doc.libraryOnly){
   if(!profileStore.save(db,['lists','likes'])){db=previous;return}
   syncVoiceIndex();close();navigate('library');
   toast(r.omittedPictures?tr('Biblioteca combinada sin algunas fotos','Library merged without some pictures'):tr('Playlists y favoritos combinados','Playlists and favorites merged'));return
 }
 db.lyrics={...db.lyrics};db.lyricSource={...db.lyricSource};db.offset={...db.offset};
 for(const key of ['photo','hibiImage'])if(profilePic(r.data[key]))db[key]=r.data[key];
 const strings=(arr,n,max)=>Array.isArray(arr)?arr.filter(v=>typeof v==='string'&&v.trim()&&v.length<=max).slice(0,n):[];
 if(typeof r.data.name==='string'&&r.data.name.trim())db.name=r.data.name.trim().slice(0,50);
 for(const key of ['followed','preferred','hiddenTracks','searches']){
    const n=key==='searches'?12:key==='hiddenTracks'?300:100;
    db[key]=[...new Set([...(db[key]||[]),...strings(r.data[key],n,key==='hiddenTracks'?2048:120)])].slice(0,n)
 }
 db.hiddenNames=Object.fromEntries(db.hiddenTracks.flatMap(id=>{
   const value=typeof db.hiddenNames?.[id]==='string'?db.hiddenNames[id]:r.data.hiddenNames?.[id];
   return typeof value==='string'&&/^(https|content):\/\//.test(id)?[[id,value.slice(0,180)]]:[]
 }));
 for(const field of ['bookmarks','skips','finished']){
   const old=Object.entries(db[field]||{});
   const imported=Object.entries(r.data[field]||{}).filter(([id,n])=>/^(https|content):\/\//.test(id)&&id.length<=4096&&Number.isSafeInteger(n)&&n>=0&&n<=(field==='skips'?3:field==='finished'?5:86400000));
   db[field]=Object.fromEntries([...new Map([...imported,...old])].slice(-100))
 }
 if(Array.isArray(r.data.history))db.history=uniq([...db.history,...r.data.history.filter(valid)]).slice(0,100);
 if(Object.prototype.hasOwnProperty.call(markets,r.data.market))db.market=r.data.market;
 if(Object.prototype.hasOwnProperty.call(verseStyles,r.data.lyricPreset))db.lyricPreset=r.data.lyricPreset;
 const fx=readFx(r.data.fx);if(fx)db.fx=fx;
 if(Array.isArray(r.data.fxMemory))db.fxMemory=[0,1].map(i=>readFx(r.data.fxMemory[i])||db.fxMemory?.[i]||null);

 if(['classic','fine','bold'].includes(r.data.iconPack))db.iconPack=r.data.iconPack;
 if(['panel','cover'].includes(r.data.deckMode))db.deckMode=r.data.deckMode;
 if(['tight','normal','roomy'].includes(r.data.density))db.density=r.data.density;
 for(const k of ['hideAlbums','hideClips'])if(typeof r.data[k]==='boolean')db[k]=r.data[k];
 if(typeof r.data.artistMix==='boolean')db.artistMix=r.data.artistMix;
 if(['new','familiar','balanced'].includes(r.data.discovery))db.discovery=r.data.discovery;
 if(typeof r.data.hibiMusicOnly==='boolean')db.hibiMusicOnly=r.data.hibiMusicOnly;
 if(typeof r.data.hibiLess==='boolean')db.hibiLess=r.data.hibiLess;
 if(Object.prototype.hasOwnProperty.call(languageNames,r.data.translationTarget))db.translationTarget=r.data.translationTarget;
 if(['line','word'].includes(r.data.wordMode))db.wordMode=r.data.wordMode;
 const radio=r.data.radio||{},mergeRadio={};
 for(const k of ['fav','history'])if(typeof radio[k]==='string'){
    const key='nb-world-'+k,existing=JSON.parse(window.radioStorage.getItem(key)||'[]');
    mergeRadio[key]=JSON.stringify([...new Set([...existing,...strings(JSON.parse(radio[k]),10000,2048)])].slice(0,k==='fav'?10000:20))
 }
 if(['dots','earth','guide','solar','night'].includes(radio.skin))mergeRadio['nb-world-skin']=radio.skin;

  for(const [id,l] of Object.entries(r.data.lyrics||{}))if(typeof l==='string'&&id.includes(':')){db.lyrics[id]=l;db.lyricSource[id]=r.data.lyricSource?.[id]||{};db.offset[id]=Number(r.data.offset?.[id])||0;}
  if(/^#[a-f0-9]{6}$/i.test(r.data.theme))db.theme=r.data.theme;if(['manual','auto','neutral'].includes(r.data.colorMode))db.colorMode=r.data.colorMode;
  if(['sans','round','serif'].includes(r.data.face))db.face=r.data.face;
  if([0,1,2].includes(r.data.avatar))db.avatar=r.data.avatar;
  if([.7,1,1.4].includes(r.data.tempo))db.tempo=r.data.tempo;
  if(typeof r.data.dock==='boolean')db.dock=r.data.dock;
  if(Number.isInteger(r.data.radius)&&r.data.radius>=0&&r.data.radius<=44)db.radius=r.data.radius;
  for(const [k,values] of Object.entries(designChoices))if(Object.prototype.hasOwnProperty.call(values,r.data[k]))db[k]=r.data[k];
  for(const key of ['uiLang','djLang'])if(['es','en'].includes(r.data[key]))db[key]=r.data[key];
  if(['left','center'].includes(r.data.letterAlign))db.letterAlign=r.data.letterAlign;
  if(['float','sweep','steady','bloom','slide'].includes(r.data.letterMotion))db.letterMotion=r.data.letterMotion;
  if(['natural','soft','up'].includes(r.data.hibiMood))db.hibiMood=r.data.hibiMood;
  if(typeof r.data.hibiBreaks==='boolean')db.hibiBreaks=r.data.hibiBreaks;
  if(typeof r.data.softLines==='boolean')db.softLines=r.data.softLines;
  if(Number.isInteger(r.data.letterSize)&&r.data.letterSize>=20&&r.data.letterSize<=56)db.letterSize=r.data.letterSize;
  if(['glass','green'].includes(r.data.interfaceMode))db.interfaceMode=r.data.interfaceMode;
  if(Object.hasOwn(skins,migrateStyle(r.data.style))){db.style=migrateStyle(r.data.style);db.playerKit={}}
  for(let k of ['amoled','highContrast','dynamic','motion','blur','liquidMax','lightMode','disableSwipe','videoHalo'])if(typeof r.data[k]==='boolean')db[k]=r.data[k];
  if(Object.prototype.hasOwnProperty.call(providers,r.data.src))db.src=r.data.src;
  if(window.radioStorage!==localStorage)db.worldPrefs={...db.worldPrefs,...mergeRadio};
  if(!save()){db=previous;return}
  if(Number.isSafeInteger(doc.ticket))send('commitListening',{ticket:doc.ticket});
 let full=true;try{if(window.radioStorage===localStorage)for(const [key,value] of Object.entries(mergeRadio))localStorage.setItem(key,value)}catch{full=false}
 if(previous.market!==db.market){requests.clear();supplemental.clear();feed={};localStorage.removeItem('nyx-feed-v1');getFeed(true)}
 apply();send('eq',db.fx);if(air)send('hibiSettings',{...hibiContext(),hidden:db.hiddenTracks});syncVoiceIndex();close();navigate('library');toast(full?(r.omittedPictures?'Copia combinada sin algunas fotos':'Copia combinada con tu biblioteca'):'Biblioteca guardada. Falta espacio para la radio.');
 }catch{db=previous;toast('Selecciona una copia JSON de Nextbox')}
}


function parseTable(text){
 // Count separators outside quoted cells, including escaped double quotes.
 text=String(text).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 const counts={',':0,';':0,'\t':0};
 let quoted=false;
 for(const c of text.trimStart()){
  if(c==='"')quoted=!quoted;
  if(quoted)continue;
  if(c==='\n')break;
  if(Object.prototype.hasOwnProperty.call(counts,c))counts[c]++
 }
 const sep=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
 const out=[];let row=[],s='',quote=false;
 for(let i=0;i<=text.length;i++){
  const c=text[i]??'\n';
  if(c==='"'&&(quote||!s.trim())){
   if(quote&&text[i+1]==='"'){s+='"';i++}else quote=!quote;
  }else if(!quote&&(c===sep||c==='\n')){
   row.push(s.trim());s='';
   if(c==='\n'){if(row.some(Boolean))out.push(row);row=[]}
  }else s+=c;
 }
 return quote?[]:out;
}
const clean=s=>String(s||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
let csvFound=[],csvMissing=[],csvName='',csvRows=[],csvTodo=[],csvReviewIndex=-1;
let csvProgress=-300000000,csvTimer,csvLimit=40,csvKeep=false;
function csvCandidate(entry,tracks){
 const same=tracks.filter(t=>t.kind==='song'&&clean(t.title)===entry.key&&
  (!entry.by||entry.by===clean(tasteKey(t.artist))));
 const unique=uniq(same);
 return unique.length===1?unique[0]:null
}
function readCsv(text){
 const data=parseTable(text),headers=(data.shift()||[]).map(clean);
 const column=names=>headers.findIndex(h=>names.includes(h));
 const ti=column(['titulo','cancion','name','track name','track title','song name','title','track','nombre de la cancion']);
 const ai=column(['artist','artista','artistas','artist name s','artist name','artist names','artists','artist s','nombre del artista']);
 const pi=column(['playlist name','playlist','lista']);
 if(ti<0||!data.length){toast('Revisa las comillas y la columna Title, Track Name o Título.');return}
 csvProgress--;clearTimeout(csvTimer);csvLimit=40;csvKeep=false;
 csvName=data[0][pi]||'Mi importación';csvRows=[];csvTodo=[];
 const index=new Map();
 for(const t of all()){
  const key=clean(t.title);if(!key)continue;
  if(!index.has(key))index.set(key,[]);
  index.get(key).push(t)
 }
 for(const r of data){
  const name=r[ti],artist=r[ai]||'',key=clean(name);if(!key)continue;
  const entry={name,artist,key,by:clean(tasteKey(artist)),q:(name+' '+artist).trim()};
  const local=index.get(key)||[];
  entry.track=csvCandidate(entry,local);entry.choices=entry.track?[]:local.slice(0,8);
  csvRows.push(entry)
 }
 if(!csvRows.length)return toast('No se encontraron títulos en este archivo.');
 csvReport()
}
function csvReport(){
 clearTimeout(csvTimer);
 const kept=csvRows.filter(r=>!r.dropped);
 csvFound=kept.filter(r=>r.track).map(r=>r.track);
 csvMissing=kept.filter(r=>!r.track).map(r=>r.q);
 const repeat=csvFound.length-new Set(csvFound.map(t=>t.id)).size;
 const pending=kept.filter(r=>!r.track&&!r.checked);
 let shown=0;
 const rows=[];
 for(let i=0;i<csvRows.length&&shown<csvLimit;i++){
  const r=csvRows[i];if(r.dropped)continue;
  const t=r.track;shown++;
  rows.push('<div class="nbCsvRow">'+B('csvReview','<span class="nbCsvIndex">'+(i+1)+'</span>'+
    title(t?.title||r.name,t?(t.artist||r.artist):[r.artist,tr('Revisar','Review')].filter(Boolean).join(' · '))+
    icon(t?'check':'search',false,18),'line grow'+(t?'':' missing'),i)+I('csvDrop','close',tr('Quitar','Remove')+' · '+r.name,i)+'</div>')
 }
 show('csv','Importar CSV','<p class="sub">'+csvFound.length+' '+tr('encontradas','matched')+' · '+csvMissing.length+' '+tr('por identificar. Toca un título para revisarlo.','unmatched. Tap a title to review.')+'</p>'+
 (repeat?B('csvKeep',icon(csvKeep?'check':'plus',false,17)+tr('Conservar repetidas','Keep duplicates')+' · '+repeat,'choice'+(csvKeep?' active':'')):'')+
 (csvFound.length?'<div class="buttons nbCsvSave">'+primary('csvSave','check',tr('Guardar coincidencias','Save matches')+' · '+(csvKeep?csvFound.length:csvFound.length-repeat))+'</div>':'')+
 (pending.length?action('csvMatch','search',tr('Buscar coincidencias en línea','Find online matches'),'',
  tr('Se consultarán hasta 50 títulos y artistas pendientes.','Search up to 50 unmatched titles and artists.')):'')+
 rows.join('')+(kept.length>shown?B('csvMore',tr('Mostrar más','Show more'),'choice'):'')+
 (csvRows.length!==kept.length?action('csvReset','sync',tr('Restaurar filas quitadas','Restore removed rows')):''))
}
function csvStep(){
 if(dialog!=='matching')return;
 if(!csvTodo.length)return csvReport();
 const next=csvTodo[0];
 show('matching','Identificando canciones','<p class="sub">'+esc(next.q)+'</p><br><p role="status">'+csvTodo.length+' por consultar en este lote</p><br>'+primary('cancelCsv','close','Detener y revisar'));
 send('search',{src:db.src==='local'?'yt':db.src,q:next.q.slice(0,240),kind:'song',token:--csvProgress})
}
function csvQuery(items){
 clearTimeout(csvTimer);csvTodo=items;dialog='matching';csvStep()
}
function csvResponse(v){
 if(!csvTodo.length)return;
 const row=csvTodo.shift();csvProgress--;
 if(v.error){csvReport();toast('No se pudo consultar el catálogo. Conservé las coincidencias.');return}
 const results=songs(Array.isArray(v.data)?v.data:[]).filter(t=>real(t)&&t.title);
 row.checked=true;
 row.choices=uniq([...row.choices,...results.slice(0,8)]).slice(0,16);
 row.track=csvCandidate(row,row.choices);
 if(!csvTodo.length)return csvReport();
 csvTimer=setTimeout(csvStep,400)
}
const csvActions={
 csvSave(){batch=csvKeep?csvFound.slice():uniq(csvFound);askName('newList','Crear playlist',csvName)},
 csvDrop(i){csvRows[+i].dropped=true;csvReport()},
 csvReset(){csvRows.forEach(t=>t.dropped=false);csvReport()},
 csvKeep(){csvKeep=!csvKeep;csvReport()},
 csvMore(){csvLimit+=60;csvReport()},
 csvReport,
 csvReview(i){
  const r=csvRows[+i];if(!r)return;
  csvReviewIndex=+i;
  show('csvReview',tr('Revisar canción','Review track'),'<p class="sub">'+esc(r.q)+'</p>'+
   (r.track?action('csvUnset','close',tr('Quitar coincidencia','Clear match'),'',r.track.title):'')+
   r.choices.map((t,k)=>action('csvChoose','music',t.title,k,t.artist)).join('')+
   action('csvLookup','search',tr('Buscar este tema en línea','Search this title online'))+action('csvReport','back',tr('Volver a la lista','Back to list')))
 },
 csvChoose(k){const r=csvRows[csvReviewIndex];if(!r?.choices[+k])return;r.track=r.choices[+k];csvReport()},
 csvUnset(){csvRows[csvReviewIndex].track=null;csvReport()},
 csvLookup(){const r=csvRows[csvReviewIndex];if(r)csvQuery([r])},
 csvMatch(){csvQuery(csvRows.filter(r=>!r.dropped&&!r.track&&!r.checked).slice(0,50))},
 cancelCsv(){csvProgress--;csvReport()}
};

function polish(items){
 if(!Array.isArray(items))return;
 for(const t of items){
  if(!t||t.kind!=='song'||!t.id?.startsWith('https:')||!t.title)continue;
  const raw=t.originalTitle||t.title;
  let s=raw.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D]/gu,' ')
   .replace(/(^|\s)#[\p{L}\d_]+/gu,' ').replace(/\s+/g,' ').trim();
  const by=(t.artist||'').trim().replace(/\s+- Topic$/i,'').toLowerCase();
  const parts=s.split(/\s+[-–—|:]\s+/);
  if(by&&parts.length>1&&parts[0].toLowerCase()===by)parts.shift();
  if(by&&parts.length>1&&parts.at(-1).toLowerCase()===by)parts.pop();
  s=parts.join(' – ').replace(/[\[(【]\s*(?:(?:official|oficial|music|musical|lyrics?|letras?|audio|v[ií]deo|visualizer|hd|4k|720p|1080p|con letra|en español)\s*)+[\])】]/gi,' ')
   .replace(/\s+(?:[-–—|]\s*)?(?:(?:official|oficial|music video|lyrics?|letras?|audio|v[ií]deo|visualizer|hd|4k|720p|1080p)\s*)+$/i,'')
   .replace(/[|–— -]+$/,'').replace(/\s+/g,' ').trim();
  if(s&&s!==raw){t.originalTitle=raw;t.title=s}
 }
}
let clipTarget='',quietTimer,translatedText=null,requestedText=null;
const videoSearch=()=>['video','clips'].includes(kind);
const languageIcon='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5h12M8 2v3M12 5C11 11 7 14 3 16M5 8c1 3 3 5 6 6m1 7 5-12 5 12m-8-4h6"/></svg>';
function wakeLyrics(){
 clearTimeout(quietTimer);sheet.classList.remove('quiet');
 if(dialog==='lyrics'&&!letterOptions&&!calibrating)quietTimer=setTimeout(()=>{if(dialog==='lyrics'&&!letterOptions)sheet.classList.add('quiet')},3100)
}
let justRevealed=false;
sheet.addEventListener('pointerdown',e=>{
 justRevealed=sheet.classList.contains('quiet')&&!!e.target.closest('#lyricPane');
 if(dialog==='lyrics')wakeLyrics()
},{passive:true});
sheet.addEventListener('click',e=>{if(justRevealed&&dialog==='lyrics'&&e.detail){e.stopPropagation();justRevealed=false}},true);
function lyricPayload(t){
 const raw=db.lyrics[t.id]||'',lines=letterLines(raw);
 return lines.length?lines.map(l=>l.text).join('\n'):raw
}
function translated(t){return translatedText?.id===t.id&&translatedText.raw===db.lyrics[t.id]}
function subLine(t,i){
 if(!translated(t))return '';
 const value=i==null?translatedText.text:translatedText.lines[i];
 return value?'<small class="subLine">'+esc(value)+'</small>':''
}
let translationTicket=0;
const languageNames={es:'Español',en:'Inglés',ja:'Japonés',ko:'Coreano',pt:'Portugués',fr:'Francés',it:'Italiano',de:'Alemán',zh:'Chino'};
const targetLanguage=()=>db.translationTarget||db.uiLang||'es';
function translationDialog(failed=false){
 const t=current();if(!t)return;
 if(!db.lyrics[t.id]||db.lyrics[t.id].startsWith('No hay letra'))return toast('Primero necesitas una letra');
 const target=targetLanguage();
 show('language',tr('Traducir letra','Translate lyrics'),
 section(tr('Traducir a','Translate to'))+'<div class="choices">'+Object.entries(languageNames).map(([k,v])=>choice('translationTarget',v,k,k===target)).join('')+'</div>'+
 (translated(t)?action('original','lyrics','Solo original'):'')+
 (failed?'<p class="sub">El traductor del teléfono no pudo traducir estas líneas. Puedes abrir otra aplicación.</p>':
 '<p class="sub">Selecciona el idioma original. La traducción en pantalla requiere un servicio compatible en el teléfono.</p>'+
 '<div class="choices">'+Object.entries(languageNames).filter(([k])=>k!==target).map(([k,v])=>choice('language',v,k,false)).join('')+'</div>')+
 action('outside','link','Abrir en otra aplicación')+action('lyrics','lyrics','Volver a la letra'))
}
function translationResult(v){
 const t=current();
 if(!t||v.id!==t.id||!requestedText||requestedText.id!==t.id||v.ticket!=null&&requestedText.ticket!==v.ticket||requestedText.raw!==db.lyrics[t.id])return;
 const lines=v.text?.split(/\r?\n/)||[];
 if(!v.text?.trim()||letterLines(requestedText.raw).length&&lines.length!==letterLines(requestedText.raw).length){
  if(dialog==='lyrics'||dialog==='language')translationDialog(true);return
 }
 translatedText={...v,lines,raw:requestedText.raw};
 if(dialog==='lyrics'||dialog==='language')lyrics()
}
const accent=()=>greenUI()?'#1ed760':playerAccent();
const playerAccent=()=>activePack()?.accent||(db.colorMode==='neutral'?'#ebebef':db.colorMode==='auto'&&/^#[\da-f]{6}$/i.test(state.tint)?state.tint:db.theme);
function colorEditor(){
 return db.colorMode==='manual'?`<div class="colorEdit"><i></i><input aria-label="Tono" type="range" id="hue" min="0" max="359" value="${db.hue??263}"><input autocomplete="off" aria-label="Color hexadecimal" id="hex" maxlength="7" value="${esc(db.theme)}"></div>`:''
}
document.addEventListener('input',({target:el})=>{
 if(el.id!=='hue'&&el.id!=='hex')return;
 if(el.id==='hue'){
  db.hue=+el.value;
  $('#hex').value='#'+[0,8,4].map(n=>{const k=(n+db.hue/30)%12;return Math.round(255*(.7-.3*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')}).join('')
 }
 const val=$('#hex').value.replace(/^#/,'');
 if(/^[\da-f]{6}$/i.test(val)){db.theme='#'+val;apply();save()}
});
function videoTime(ms){return (ms>0?'+':'')+(ms/1000).toFixed(1)+' s'}
const pulseActions={
 localVideo(){close();full();send('pick',{type:6,id:current().id})},
 externalClip(v){send('open',{url:(v==='v'?'https://vimeo.com/search?q=':'https://www.dailymotion.com/search/')+encodeURIComponent(q)})},
 screenOptions(){
  show('screen','Videoclip','<div class="choices">'+choice('clipMode','Bucle de 8 s','loop',!!state.loopClip)+choice('clipMode','Vídeo completo','full',!state.loopClip)+'</div>'+
   (state.loopClip?'<p class="sub">El vídeo se repite mientras la canción y la letra siguen avanzando.</p>':
   section(tr('Sincronización','Sync'))+'<div class="nbVideoAdjust"><strong role="status" id="videoShift">'+videoTime(state.videoOffset||0)+'</strong>'+
   '<div>'+[-500,-100,100,500].map(v=>choice('shift',videoTime(v),v,false)).join('')+'</div>'+
   B('shift',icon('sync',false,16)+tr('Restablecer','Reset'),'choice','reset')+
   '<p class="sub">'+tr('El signo + adelanta la imagen. Se guarda para esta canción y este vídeo.','Plus advances the image. Saved for this song and video.')+'</p></div>')+
   action('relatedVideos','video','Vídeos relacionados')+action('otherVideo','search','Buscar por nombre')+action('localVideo','video','Elegir vídeo del teléfono')+action('nowMenu','more','Opciones de la canción'))
 },
 clipMode(mode){db.shortClip=mode==='loop';save();send('loopClip',{enabled:db.shortClip});close()},
 shift(i){if(current()&&state.video)send('offsetVideo',{track:current().id,...(i==='reset'?{reset:true}:{i:+i})})},
 otherVideo(){modalSong=current();commands.findVideo()},
 colorMode(v){db.colorMode=v;apply();save();looks()},
 translate(){translationDialog()},
 original(){requestedText=null;translatedText=null;lyrics()},
 translationTarget(code){db.translationTarget=code;translatedText=requestedText=null;save();translationDialog()},
 outside(){send('translator',{text:lyricPayload(current()).slice(0,18000)})},
 language(from){
  const t=current();requestedText={id:t.id,raw:db.lyrics[t.id],ticket:++translationTicket};
  send('translate',{id:t.id,text:lyricPayload(t),from,to:targetLanguage(),ticket:translationTicket});lyrics();toast('Traduciendo…')
 }
};

let bins=[],listening=false;
function syncMeter(){
 const on=foreground&&!document.hidden&&(dialog==='eq'||!player.hidden&&document.body.dataset.line==='bars'&&!dialog)&&motion();
 if(listening!==on){listening=on;send('meter',{on})}
 if(on||dialog==='eq')requestAnimationFrame(paintPulse)
}
function pulseGraph(){
 return '<div class="graph"><canvas id="curve" aria-label="Ecualizador de frecuencia. Arrastra los puntos o usa los controles inferiores"></canvas><div><span>60</span><span>230</span><span>910</span><span>3,6k</span><span>14k</span></div></div>'
}
function drawOn(el,fn){
 if(!el||!el.clientWidth)return;
 const w=el.clientWidth,h=el.clientHeight,d=Math.min(2,devicePixelRatio);
 if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){el.width=Math.round(w*d);el.height=Math.round(h*d)}
 const c=el.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);fn(c,w,h)
}
function paintPulse(){
 const hue=accent();
 if(dialog==='eq')drawOn($('#curve'),(c,w,h)=>{
  const step=(w-40)/(db.fx.bands.length-1);
  c.lineWidth=1;c.strokeStyle='#ffffff17';c.beginPath();
  for(let i=0;i<=4;i++){
   let x=20+i*(w-40)/4,y=16+(h-32)*i/4;c.moveTo(x,0);c.lineTo(x,h);c.moveTo(0,y);c.lineTo(w,y)
  }c.stroke();
  const grad=c.createLinearGradient(0,h,0,0);grad.addColorStop(0,hue+'0a');grad.addColorStop(.65,hue+'94');grad.addColorStop(1,'#ffffffbf');c.fillStyle=grad;
  bins.forEach((n,i)=>{const b=w/bins.length,amp=n*.009*h;c.fillRect(i*b+1,h-amp,b-2,amp)});
  const pts=db.fx.bands.map((v,i)=>[20+i*step,h/2-v*(h-32)/24]);
  c.beginPath();c.moveTo(0,pts[0][1]);c.lineTo(...pts[0]);
  for(let i=1;i<pts.length;i++){let [x,y]=pts[i];c.bezierCurveTo(x-step/2,pts[i-1][1],x-step/2,y,x,y)}
  c.lineTo(w,pts[pts.length-1][1]);c.lineWidth=2.7;c.strokeStyle=hue;c.stroke();
  c.lineTo(w,h);c.lineTo(0,h);c.closePath();c.globalAlpha=.4;c.fill();c.globalAlpha=1;
  for(const [x,y] of pts){
   c.beginPath();c.arc(x,y,10,0,Math.PI*2);c.fillStyle=hue+'44';c.fill();
   c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fillStyle='#fff';c.fill()
  }
 });
 if(document.body.dataset.line==='bars'&&!player.hidden&&!dialog)drawOn($('#barSeek'),(c,w,h)=>{
  const count=Math.floor(w/5),progress=+$('#seek').value/1000,buffered=bufferedFraction();c.lineCap='round';c.lineWidth=3;
  for(let i=0;i<count;i++){
   const p=(i+.5)/count,x=p*w,amp=1.5+(bins[Math.floor(p*bins.length)]||0)*.095;
   c.strokeStyle=player.classList.contains('paper')?(p<=progress?'#202126':p<=buffered?'#9596a1':'#c6c7cd'):(p<=progress?hue:p<=buffered?'#ffffffac':'#ffffff61');c.beginPath();c.moveTo(x,h/2-amp);c.lineTo(x,h/2+amp);c.stroke()
  }
 })
}
sheet.addEventListener('pointerdown',e=>{
 const el=e.target;if(el.id!=='curve')return;
 const r=el.getBoundingClientRect(),i=Math.max(0,Math.min(db.fx.bands.length-1,Math.round((e.clientX-r.left-20)*(db.fx.bands.length-1)/(r.width-40))));
 el.setPointerCapture(e.pointerId);
 const slide=ev=>{
  const slider=$('[data-eq="'+i+'"]');slider.value=Math.round(24*(.5-(ev.clientY-r.top-16)/(r.height-32)));slider.dispatchEvent(new Event('input',{bubbles:true}))
 };
 slide(e);el.onpointermove=slide;el.onlostpointercapture=()=>{el.onpointermove=null;finishFx();paintFx()}
});
const covers=new Map(),coverPending=new Map(),wanted=new Map();
function mosaic(tracks,big=false){
 const unique=[...new Map(tracks.filter(t=>t?.cover).map(t=>[t.cover,t])).values()];
 const items=unique.length>=4?unique.slice(0,4):unique.slice(0,1);
 return `<span class="mosaic ${items.length===4?'four':''}">${items.map(t=>artwork(t,big)).join('')||icon('list',false,23)}${items.length===4?whiteCat:''}</span>`
}
function listArt(t){
 if(t.kind!=='list'||t.source!=='YouTube')return artwork(t);
 const tracks=covers.get(t.id)||feed.extra?.find(g=>g.parent===t.id)?.items;
 if(tracks?.length)return mosaic(tracks);
 if(t.cover)return artwork(t);
 wanted.set(t.id,t);
 return `<span class="mosaic pending" data-mosaic="${esc(t.id)}">${icon('list',false,22)}</span>`
}
function onMosaic(v){
 const id=coverPending.get(v.token);coverPending.delete(v.token);
 const tracks=songs(Array.isArray(v.data)?v.data:v.data?.tracks||[]).filter(t=>t.cover).slice(0,4);
 covers.set(id,tracks);
 $$('[data-mosaic]').filter(el=>el.dataset.mosaic===id).forEach(el=>el.outerHTML=mosaic(tracks))
}
const lazyCover=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
 if(!isIntersecting)return;
 lazyCover.unobserve(target);
 const t=wanted.get(target.dataset.mosaic);
 if(!t||covers.has(t.id)||[...coverPending.values()].includes(t.id))return;
 const token=++feedSerial;coverPending.set(token,t.id);send('collection',{id:t.id,browse:t.browse,token})
}));
let nextSlide=0,decorating;
const visibleTicker=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  const animation=target.firstElementChild?.getAnimations()[0];
  if(!animation)continue;
  if(isIntersecting&&foreground&&motion())animation.play();else animation.pause()
 }
});
function decorate(){
 decorating=0;
 $$('[data-mosaic]:not([data-seen])').forEach(el=>{el.dataset.seen='1';lazyCover.observe(el)});
 for(const node of $$('.trackTitle,.miniContent strong,.row strong,.songHead strong,.pick strong,.card strong')){
  if(node.classList.contains('ticker')||!motion()||!node.clientWidth||node.scrollWidth<=node.clientWidth+3)continue;
  const label=document.createElement('span');label.textContent=node.textContent;node.replaceChildren(label);node.classList.add('ticker');
  const diff=label.offsetWidth-node.clientWidth;
  if(diff>1){visibleTicker.observe(node);label.animate([{transform:'none',offset:.1},{transform:'translateX(-'+diff+'px)',offset:.9},{transform:'translateX(-'+diff+'px)'}],{iterations:Infinity,direction:'alternate',duration:Math.max(4800,diff*38)})}
 }
}
new MutationObserver(events=>{
 if(!foreground||decorating||events.every(e=>['pos','duration','verse','miniBar','transfers','queueOffline'].includes(e.target.id)))return;
 decorating=requestAnimationFrame(decorate)
}).observe(document.body,{childList:true,subtree:true});
main.addEventListener('pointerdown',()=>nextSlide=Date.now()+8500,{passive:true});
function slideHome(){
 const rail=$('.heroes');
 if(exploration||worldFrame||!foreground||!rail||rail.children.length<2||document.hidden||dialog||!player.hidden||!motion()||main.scrollTop>80||Date.now()<nextSlide||touch)return;
 const i=(Math.round(rail.scrollLeft/rail.clientWidth)+1)%rail.children.length;
 nextSlide=Date.now()+6100;
 if(!i){rail.scrollLeft=0;animate(rail,[{opacity:.4},{opacity:1}],550)}
 else rail.scrollTo({left:i*rail.clientWidth,behavior:'smooth'});
 animate(rail.children[i].querySelector('.story'),[{opacity:.3,transform:'translateY(12px)'},{opacity:1,transform:'none'}],620)
 }
let slideTimer;
function scheduleSlides(){
 clearInterval(slideTimer);
 if(foreground&&!document.hidden&&motion())slideTimer=setInterval(slideHome,1200)
}
const bell='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18.5 10c0-9-13-9-13 0 0 5-3 5-2 7h17c1-2-2-2-2-7ZM10 20q2 3 4 0M12 2v1"/></svg>';
const whiteCat='<svg class="whiteCat" viewBox="0 0 84 84" aria-hidden="true"><path transform="translate(42 42)" fill="white" fill-rule="evenodd" d="M-31,-8L-27,-34L-11,-20Q0,-24 11,-20L27,-34L31,-8L33,8Q33,32 0,35Q-33,32 -33,8Z M-19,2Q-20,-5 -13,-4Q-10,-4 -9,1L-7,10Q-6,17 -13,16Q-16,16 -17,11Z M19,2Q20,-5 13,-4Q10,-4 9,1L7,10Q6,17 13,16Q16,16 17,11Z"/></svg>';
let shimmerId=0;
function loadingCat(){
 const k='waiting'+(++shimmerId);
 return '<span class="waitingCat">'+"<svg viewBox=\"0 0 200 200\" xmlns=\"http://www.w3.org/2000/svg\" aria-label=\"Cargando\">\n      <defs>\n        \n        <path id=\"catShape\" d=\"\n          M -31 -8 L -11 -20 Q 0 -24 11 -20 L 31 -8 L 33 8 Q 33 32 0 35 Q -33 32 -33 8 Z\n          M -27 -34 L -11 -20 L -31 -8 Z\n          M 27 -34 L 11 -20 L 31 -8 Z\" />\n\n        \n        <mask id=\"catMask\" maskUnits=\"userSpaceOnUse\" x=\"0\" y=\"0\" width=\"200\" height=\"200\">\n          <use href=\"#catShape\" transform=\"translate(100 100) scale(1.85)\"\n               fill=\"#ffffff\" stroke=\"#ffffff\" stroke-width=\"3\" stroke-linejoin=\"round\" />\n        </mask>\n\n        \n        <linearGradient id=\"catBase\" x1=\"100\" y1=\"30\" x2=\"100\" y2=\"168\" gradientUnits=\"userSpaceOnUse\">\n          <stop offset=\"0%\"   stop-color=\"#ffffff\" />\n          <stop offset=\"55%\"  stop-color=\"#f3f0fd\" />\n          <stop offset=\"100%\" stop-color=\"#dfd7f6\" />\n        </linearGradient>\n\n        \n        <linearGradient id=\"shimmerGrad\" x1=\"0%\" y1=\"0%\" x2=\"100%\" y2=\"28%\">\n          <stop offset=\"0%\"   stop-color=\"#ffffff\" stop-opacity=\"0\" />\n          <stop offset=\"25%\"  stop-color=\"#c6a6ff\" stop-opacity=\"0.30\" />\n          <stop offset=\"45%\"  stop-color=\"#ffffff\" stop-opacity=\"0.95\" />\n          <stop offset=\"55%\"  stop-color=\"#ffffff\" stop-opacity=\"0.95\" />\n          <stop offset=\"72%\"  stop-color=\"#a97cf2\" stop-opacity=\"0.28\" />\n          <stop offset=\"100%\" stop-color=\"#ffffff\" stop-opacity=\"0\" />\n        </linearGradient>\n      </defs>\n\n      \n      <g mask=\"url(#catMask)\">\n        <rect x=\"0\" y=\"0\" width=\"200\" height=\"200\" fill=\"url(#catBase)\" />\n\n        <g class=\"shimmer\">\n          <rect x=\"0\" y=\"0\" width=\"82\" height=\"200\" fill=\"url(#shimmerGrad)\" />\n        </g>\n      </g>\n\n      \n      <g transform=\"translate(76 111) rotate(-14)\">\n        <rect class=\"eye\" x=\"-9\" y=\"-18.5\" width=\"18\" height=\"37\" rx=\"9\" fill=\"#110f17\" />\n      </g>\n      <g transform=\"translate(124 111) rotate(14)\">\n        <rect class=\"eye\" x=\"-9\" y=\"-18.5\" width=\"18\" height=\"37\" rx=\"9\" fill=\"#110f17\" />\n      </g>\n    </svg>".replace(/catShape|catMask|catBase|shimmerGrad|catClip/g,x=>k+x)+'</span>'
}
const profilePic=t=>/^pic\/[a-f0-9-]{36}\.jpg$/.test(t||'');
function playlistArt15(p,big=false){
 if(p.style&&styledPoster(p))return styledPoster(p);
 return profilePic(p.image)?`<span class="mosaic">${artwork({cover:p.image},false)}</span>`:mosaic(p.tracks,big)
}
let draft='',importSerial=0;
function createPlaylist(items=[],name='',image=''){
 batch=songs(items);draft=image;
 show('newList','Crear playlist',`<div class="createScene">${artwork(draft?{cover:draft}:batch[0],false,'listBackdrop')}
 ${B('choosePicture',playlistArt15({tracks:batch,image:draft},true)+'<b>'+icon('edit',false,18)+'</b>','pickPoster','draft','Cambiar portada')}
 <input id="name" placeholder="Mi playlist" value="${esc(name)}" maxlength="100" autocomplete="off">
 <p class="sub">${batch.length?batch.length+' canciones':'Añade canciones cuando quieras'}</p>
 ${primary('confirmName','check','Crear playlist')}</div>`);
 if(!name)$('#name').focus()
}
const platforms=`<div class="providers15">
 <svg viewBox="0 0 40 40" aria-label="Spotify"><circle cx="20" cy="20" r="19" fill="#1ed760"/><g fill="none" stroke="#08130c" stroke-linecap="round"><path d="M8 14Q21 10 32 16.5" stroke-width="3.4"/><path d="M9.5 20Q20 16.7 30 22" stroke-width="2.9"/><path d="M11 25.8Q20 23 28.5 27.5" stroke-width="2.5"/></g></svg>
 <svg viewBox="0 0 40 40" aria-label="Apple Music"><defs><linearGradient id="appleRed" x2="0" y2="1"><stop stop-color="#ff5e77"/><stop offset="1" stop-color="#fa233b"/></linearGradient></defs><rect width="38" height="38" x="1" y="1" rx="9" fill="url(#appleRed)"/><path fill="#fff" d="M14 12q0-1.5 1.4-1.8l12.8-2.6q1.5-.3 1.5 1.3v17.2c0 6-9 6.7-9 1.9 0-3.1 3-3.6 5.7-4.1q1.4-.3 1.4-1.5v-9.1L16 15.7v13c0 6.2-9.1 6.5-9.1 1.9 0-3 2.9-3.6 5.7-4.1Q14 26.2 14 25Z"/></svg>
 <svg viewBox="0 0 40 40" aria-label="YouTube Music"><circle cx="20" cy="20" r="19" fill="#ff0033"/><circle cx="20" cy="20" r="12" stroke="white" fill="none"/><path d="M17 13v14l11-7Z" fill="white"/></svg>
 <svg viewBox="0 0 42 40" aria-label="SoundCloud" fill="#ff6615"><path d="M19 29V11a11 11 0 0 1 15 7c10-1 10 11 1 11Z"/>${[7,12,17,15,19].map((n,i)=>`<rect x="${i*3.5}" y="${28-n}" width="2.5" height="${n}" rx="1"/>`).join('')}</svg>
 <svg viewBox="0 0 40 40" aria-label="Bandcamp"><circle cx="20" cy="20" r="19" fill="#459eb5"/><path d="M6 27l8-14h20l-8 14Z" fill="white"/></svg></div>`;
let publicBatch=null;
function cancelImport(){
 if(importSerial){send('cancelImport');importSerial=0}
 publicBatch=null
}
function keepPublic(){
 const p=publicBatch;if(!p?.songs.length)return;
 cancelImport();polish(p.songs);createPlaylist(p.songs,p.name)
}
function importProgress(v){
 if(dialog!=='importList'||!importSerial||v.token!==importSerial)return;
 if(v.total){
  publicBatch={...v,songs:[]};
  show('importList','Importar playlist',platforms+'<h3 class="cut">'+esc(v.name)+'</h3><progress class="listMeter" value="0" max="'+v.total+'"></progress><p role="status" id="importCount" class="sub">Buscando coincidencias…</p><div id="keepPublic"></div>')
  return
 }
 const p=publicBatch;if(!p)return;
 if(v.song)p.songs.push(v.song);
 $('.listMeter').value=v.checked;
 $('#importCount').textContent=v.done?p.songs.length+' de '+p.available+' canciones encontradas.'+(p.limited?' La vista pública puede estar incompleta.':''):v.checked+' de '+p.total+' revisadas · '+p.songs.length+' encontradas';
 if(v.done&&!p.songs.length){cancelImport();return importView('No encontré coincidencias de título y artista. Prueba más tarde.')}
 if(p.songs.length&&(v.done||!$('#keepPublic button')))$('#keepPublic').innerHTML=primary('keepPublic','check',v.done?'Revisar playlist':'Usar las encontradas')
}
function importView(status=''){
 show('importList','Importar playlist',platforms+`<label class="field">${icon('link')}<input type="url" id="url" placeholder="https://…" autocomplete="off"></label><p class="sub">${esc(status)}</p>`+primary('openList','link','Importar'))
}
const newActions={
 inbox(){inboxFilter='all';readInbox();send('newsRefresh')},
 choosePicture(id){send('pick',{type:7,id})},
 resetImage(){if(!editPlaylist(page().pl,{image:''}))return;close();draw()},
 floatControl(){close();send('bubble',{on:!state.bubble})},
 videoHalo(){db.videoHalo=db.videoHalo===false;save();player.classList.toggle('hasHalo',db.videoHalo);if(!db.videoHalo)$('#halo')?.remove();close()},
 keepPublic,importList(){importView()},
 openList(){
  let url;try{url=new URL($('#url').value.trim())}catch{return toast('Revisa el enlace')}
  const external=url.hostname==='open.spotify.com'||url.hostname==='music.apple.com';
  if(external){
   const valid=url.hostname==='open.spotify.com'?/^\/(?:intl-[a-z]{2}\/)?(?:embed\/)?playlist\/[\da-zA-Z]{22}\/?$/:/^\/[a-zA-Z]{2}\/playlist\/(?:[^/]+\/)?pl\.[A-Za-z0-9_-]{5,100}\/?$/;
   if(!valid.test(url.pathname))return toast('Pega el enlace público de una playlist');
   url.search='';url.hash=''
  }
  if(url.protocol!=='https:'||url.username||url.password||url.port||!external&&!/(^|\.)(youtube\.com|youtu\.be|soundcloud\.com|bandcamp\.com)$/i.test(url.hostname))return toast('Usa un enlace público compatible');
  if(/(^|\.)(youtube\.com|youtu\.be)$/.test(url.hostname)){
   const id=url.searchParams.get('list');if(!id)return toast('Falta el identificador de la lista');
   url=new URL('https://www.youtube.com/playlist?list='+encodeURIComponent(id))
  }
  publicBatch=null;importSerial=++token;send('importUrl',{id:url.href,token:importSerial});
  show('importList','Buscando playlist',shimmer(3,true))
 },
 wordMode(v){db.wordMode=v;save();lyrics()},
 lyricPreset(v){db.lyricPreset=v;db.letterMotion='sweep';const p=verseStyles[v];db.letterSize=p.size||30;db.letterAlign=p.align;save();apply();lyrics()}
};
function replaceControls(){
 const host=$('.transport'),signature=[state.shuffle,state.repeat,!!state.play,!!state.waiting].join('/');
 if(!host||host.dataset.signature===signature)return;
 host.dataset.signature=signature;
 const template=document.createElement('template');template.innerHTML=stationVisible()?stationControls():transport();
 [...template.content.children].forEach((el,i)=>{
  const live=host.children[i];if(!live)return;
  live.className=el.className;
  if(el.dataset.do==='repeat')live.setAttribute('aria-label',state.repeat===1?tr('Repetir canción','Repeat track'):el.getAttribute('aria-label'));
  if(live.innerHTML!==el.innerHTML&&!(el.querySelector('.waitingCat')&&live.querySelector('.waitingCat')))live.innerHTML=el.innerHTML
 })
}
let posterTicket=0;
function switchPoster(t){
 const cover=$('#cover'),name=$('.trackTitle'),artist=$('.trackBar .artist');
 name.classList.remove('ticker');name.textContent=t.title;artist.textContent=t.artist||'';
 const like=$('#player [data-do=likeNow]');like.classList.toggle('active',fav(t));like.innerHTML=icon('heart',fav(t),22);
 if(stationVisible()){updateControls();progress();return}
 const selector=$('.top .avSwitch');if(selector)selector.style.visibility=!state.remote&&(videoCapable(t)||state.video||t.title)?'visible':'hidden';
 // Adopt the image into the live document before waiting for network events.
 // Images owned by a template can remain inert, including for cached URLs.
 const old=cover.querySelector('img:not(.previousArt)');
 if(old?.dataset.trackId===t.id&&old.dataset.raw===(offlineCovers.get(t.id)||t.cover)){
  updateControls();progress();return
 }
 const ticket=++posterTicket;
 cover.querySelectorAll('.previousArt').forEach(el=>el.remove());
 if(old){old.getAnimations().forEach(a=>a.cancel());old.className='previousArt';delete old.dataset.hd}
 cover.insertAdjacentHTML('afterbegin',artwork(t,true));
 const img=cover.querySelector('img');
 img.dataset.trackId=t.id;
 const active=()=>ticket===posterTicket&&cover.isConnected&&current()?.id===t.id&&img.isConnected;
 const ambient=player.querySelector('.ambient:not(.fadingArt)');
 const blend=()=>{
  if(!ambient||!ambient.isConnected||!active())return;
  const next=img.cloneNode();next.className='ambient';delete next.dataset.hd;
  ambient.after(next);ambient.className='ambient fadingArt';
  animate(next,[{opacity:0},{opacity:1}],260);setTimeout(()=>ambient.remove(),300)
 }
 let retired=false;
 const retire=()=>{
  if(retired||!old||!active())return;
  retired=true;
  const fade=foreground&&animate(old,[{opacity:1},{opacity:0}],170);
  if(fade)fade.onfinish=()=>old.remove();else old.remove();
 };
 const reveal=()=>{
  if(!active()||!img.naturalWidth)return;
  blend();retire();cover.classList.remove('pendingCover');
  if(img.dataset.hd&&!pendingArt.has(img.dataset.raw))resolveArt(img)
 };
 cover.classList.add('pendingCover');
 img.addEventListener('load',reveal,{once:true});
 if(img.complete&&img.naturalWidth)reveal();
 setTimeout(()=>{if(active()){retire();cover.classList.remove('pendingCover')}},3500);
 animate(name,[{opacity:.45,transform:'translateY(5px)'},{opacity:1,transform:'none'}],240);
 updateControls();progress();switchDir=1
}
let preload=[];
function warmCovers(){
 if(!foreground||document.hidden||db.lightMode||state.warmCount===0||!queue.length||state.low||navigator.onLine===false||navigator.connection?.saveData||state.metered===true||navigator.connection?.type==='cellular')return;
 const order=state.shuffle&&queueOrder.length===queue.length?queueOrder:null,at=order?order.indexOf(state.idx):state.idx;
 const covers=new Map(preload.map(im=>[im.getAttribute('src'),im]));
 preload=[1,2,3].slice(0,state.warmCount??2).map(n=>queue[order?order[at+n]:at+n]?.cover).filter(src=>src&&/^https:\/\/|^art\//.test(src)).map(src=>{if(covers.has(src))return covers.get(src);const im=new Image();im.fetchPriority='low';im.src=src;return im})
}
let foreground=true;
scheduleSlides();
function setActive(v){
 foreground=v;if(exploration)requestAnimationFrame(videoBox);scheduleSlides();syncMeter();if(v)rotateHome();document.body.classList.toggle('suspended',!v);
 if(!v){cancelAnimationFrame(wordFrame);preload=[];document.getAnimations().filter(a=>a.effect?.target?.closest('.ticker')).forEach(a=>a.pause())}
 else{$$('.ticker').forEach(n=>{visibleTicker.unobserve(n);visibleTicker.observe(n)});syncLyrics();warmCovers();decorate()}
}
document.addEventListener('visibilitychange',()=>setActive(!document.hidden));

const commands={
 duoMix,
 liquidMax:glassMax.toggle,
 selectUI,greenTab(key){greenFilter=key;draw(true)},
 flowAt(value){if(dialog==='flow'&&flowDraft?.tracks[+value])start(flowDraft.tracks,+value)},
 gaming(){
  let old;try{old=JSON.parse(localStorage.getItem('nb-game'))}catch{}
  if(!old||typeof old.light!=='boolean'||!Number.isInteger(old.warm)){
   try{localStorage.setItem('nb-game',JSON.stringify({light:!!db.lightMode,warm:state.warmCount??3}))}catch{return toast('No se pudieron guardar los ajustes')}
   old=null
  }
  if(!commitField('lightMode',old?old.light:true)){if(!old)localStorage.removeItem('nb-game');return}
  if(old)localStorage.removeItem('nb-game');
  state.warmCount=old?Math.max(0,Math.min(5,old.warm)):0;send('warmCount',{i:state.warmCount});
  if(!old){preload=[];mixCache.clear()}else warmCovers();
  apply();scheduleSlides();syncMeter();if(!player.hidden)full();playback()
 },
 settingsGroup(k){
  if(k==='music')return show('musicSetup',tr('Música y catálogo','Music and catalog'),
   action('chooseArtists','heart','Artistas que sigues','',String((db.followed||[]).length))+
   action('market','disc',tr('Región de Inicio','Home region'),'',markets[db.market||'EC'])+action('source','search','Búsqueda')+action('tasteSettings','spark','Recomendaciones'));
  show('appSetup',tr('Aplicación','App'),action('looks','custom','Apariencia')+action('themeHub','star','Temas')+action('openJson','upload','Abrir playlist o tema')+
   action('languages','translate','Idiomas','',db.uiLang==='en'?'English':'Español')+
   action('floatControl','expand','Control flotante','',state.bubble?tr('Activo','On'):tr('Desactivado','Off')))
 },
 surpriseSong(){
  const excluded=new Set([current(),...db.history.slice(0,16)].filter(Boolean).map(mixKey));
  const eligible=ranking(true).filter(t=>!excluded.has(mixKey(t))&&!db.skips?.[t.id]&&(!db.hideClips||!t.clip));
  if(!eligible.length)return toast(tr('Sin novedades disponibles. Prueba otro género.','No new tracks available. Try another genre.'));
  const pick=eligible[Math.floor(Math.random()*Math.min(eligible.length,20))];
  if(dialog)close();
  if(state.video)send('video');
  if(!stationVisible())starting=true;
  requestHibi('',false,[pick,...eligible.filter(t=>t!==pick)])
 },
 flowPanel,playFlow(){
  if(dialog!=='flow'||!flowDraft?.tracks.length)return;
  const {tracks,mode}=flowDraft;start(tracks,0,false,0,['personal','offline','daily'].includes(mode),true);
  if(['personal','offline','daily','discover'].includes(mode))flowSession={mode,ids:tracks.map(t=>t.id)}
 },
 keepFlow(){if(dialog==='flow'&&flowDraft?.tracks.length)createPlaylist(flowDraft.tracks,'Flow · '+flowModes()[flowDraft.mode])},
 saveFlow(){if(dialog==='flow'&&flowDraft?.tracks.length)download(flowDraft.tracks)},
 endFlow(){send('endFlow');flowSession=null;close();toast('Se conservará la cola actual')},
 ...discoveryActions,...arrangeActions,...verseActions,...eqActions,
 readUsage,largeDownloads,checkPartials,
 erasePartials(){if(dialog==='checkPartials'){send('discardPartials');dataView()}},
 legalCenter,policy,rightsReview,draftReview,services(){services();send('availability')},appSettings(){send('appSettings')},gpl(){legalFile('gpl')},
 readNotice(){db.noticeRead=legalRevision;db.noticeTime=Date.now();if(save())legalCenter()},
 ...socialActions,...shareActions,...pcActions,...releaseActions,...shopActions,...overlayActions,
 ...pulseActions,...relatedActions,
 market(){show('market',tr('Región de Inicio','Home region'),'<p class="sub">'+tr('Ajusta las tendencias y sugerencias de Inicio. La disponibilidad depende del catálogo.','Choose the region for Home recommendations. Availability varies.')+'</p><div class="choices">'+Object.entries(markets).map(([id,label])=>choice('selectMarket',label,id,(db.market||'EC')===id)).join('')+'</div>')},
 selectMarket(id){if(!Object.prototype.hasOwnProperty.call(markets,id))return;db.market=id;save();requests.clear();supplemental.clear();feed={};artistFeed=0;localStorage.removeItem('nyx-feed-v1');close();draw();getFeed(true);freshArtists()},
 tasteSettings(){
  const options=discoveryNames(),chosen=db.discovery||'new';
  show('tasteSettings',tr('Recomendaciones','Recommendations'),'<p class="sub">'+tr('Ajusta Inicio, A continuación y DJ Hibi. Se tienen en cuenta tus artistas, las canciones que terminas y las que saltas.','Tune Home, Up next and DJ Hibi using your artists, finished tracks and skips.')+'</p>'+
   action('artistMix',db.artistMix?'check':'disc',tr('Solo el mismo artista','Same artist only'),'',db.artistMix?tr('Activo en mixes y sugerencias','On for mixes and suggestions'):tr('También incluye artistas similares','Includes similar artists'))+
   section(tr('Variedad','Variety'))+
   Object.entries(options).map(([key,name])=>action('setDiscovery',key===chosen?'check':'disc',name,key,
    key==='new'?tr('Más artistas por conocer','More new artists'):key==='familiar'?tr('Priorizar artistas conocidos','Prioritize familiar artists'):tr('Mezclar conocidos y nuevos','Mix familiar and new artists'))).join('')+
   (db.hiddenTracks?.length?action('hiddenView','music',tr('Canciones ocultas','Hidden tracks'),'',String(db.hiddenTracks.length)):'')+
   action('resetTaste','sync',tr('Restablecer preferencias','Reset preferences')))
 },
 artistMix(){if(commitField('artistMix',!db.artistMix))commands.tasteSettings()},
 setDiscovery(mode){if(!Object.prototype.hasOwnProperty.call(discoveryNames(),mode)||!commitField('discovery',mode))return;close();draw()},
 privacy(){playObservation=null;if(!commitField('privateMode',!db.privateMode))return;
  clearSearchSession();syncDiscord(current());send('privateListening',{enabled:db.privateMode});draw();toast(db.privateMode?'Sesión privada activada':'Historial activado')},
 hiddenView,
 unhide(id){if(db.hiddenTracks?.includes(id)&&changeHidden({id},false)){draw();hiddenView()}},
 prefer(){
  const by=performer(modalSong),preferred=by?[by,...(db.preferred||[]).filter(x=>x!==by)].slice(0,50):db.preferred||[];
  if(changeHidden(modalSong,false,{preferred})){close();draw();toast('Preferencia guardada')}
 },
 dislike(){if(changeHidden(modalSong,true)){close();draw();toast('Se ocultará de futuras recomendaciones')}},
 resetTaste(){if(!updateTaste({preferred:[],hiddenTracks:[],hiddenNames:{},skips:{},artistMix:false,discovery:'new',finished:{}}))return;playObservation=null;close();draw();toast('Preferencias de recomendación restablecidas')},
 warmCount(n){state.warmCount=+n;send('warmCount',{i:+n});cachePanel()},
 repairArt(){send('repairArt')},
 diagnostics(){
  const reason=state.offlineWait?tr('Esperando conexión','Waiting for network'):state.low?tr('Ahorro','Data saver'):
   state.warmCount===0?tr('Desactivada','Off'):state.metered&&(state.dataRestricted||!state.mobileWarm)?tr('Red restringida','Restricted network'):
   state.repeat===1||state.sleep===-1?tr('En pausa','Paused'):String(state.warmCount??3)+' '+tr('pistas','tracks');
  const info=['Nextbox '+appVersion,
   tr('Red','Network')+' · '+(state.offlineWait||navigator.onLine===false?tr('Sin conexión','Offline'):state.metered===true?tr('Medida','Metered'):state.metered===false?tr('Sin límite','Unmetered'):'—'),
   tr('Precarga','Preload')+' · '+reason,
   bufferLabel(),tr('Bloqueos detectados','Stalls')+' · '+(state.stalls||0),
   tr('Faltas de audio en la salida','Audio output underruns')+' · '+(state.underruns||0),
   ...(state.lastUnderrunSec>=0?[tr('Última falta hace ','Last underrun ')+state.lastUnderrunSec+tr(' s',' s ago')]:[]),
   tr('Interrupciones por foco de audio','Audio focus interruptions')+' · '+(state.focusInterruptions||0),
   tr('Recargas del búfer','Rebuffer events')+' · '+(state.rebuffers||0),
   tr('Reintentos de audio','Playback retries')+' · '+(state.retries||0),
   tr('Descargas pendientes','Pending downloads')+' · '+(state.pending||0),
   tr('Caché','Cache')+' · '+byteSize(state.cacheBytes||0),
   tr('Calidad','Quality')+' · '+(state.low?tr('Ahorro','Data saver'):state.automatic!==false?tr('Automática','Auto'):tr('Alta','High'))].join('\n');
  show('diagnostics',tr('Diagnóstico local','Local diagnostics'),'<p style="white-space:pre-line;line-height:1.8">'+esc(info)+'</p>'+action('shareReport','share',tr('Compartir informe','Share report'),info))
 },
 shareReport(text){send('share',{text})},
 loadCsv(){send('pick',{type:5})},
 ...csvActions,
 begin(){db.name=$('#nick').value.trim();chooseArtists()},
 chooseArtists(){close();chooseArtists()},
 pickArtist(n){
  const idx=tasteDraft.findIndex(x=>tasteKey(x)===tasteKey(n));
  if(idx>=0)tasteDraft.splice(idx,1);else tasteDraft.push(n);
  markArtists()
 },
 finishTaste(){
  if(!tasteDraft||tasteDraft.length<3)return;
  const patch={started:true,followed:tasteDraft,turn:0};
  if(!profileStore.save({...db,...patch}))return;
  Object.assign(db,patch);tasteDraft=null;artistMatches=[];feed.taste=[];draw(true);getFeed();freshArtists()
 },
 openWorld,closeWorld,liveToggle(){send('toggle')},tab:navigate,back:goBack,close,player:full,minimize:hidePlayer,looks,lookArea:looks,
 iconPack(v){
  if(!['classic','fine','bold'].includes(v)||!commitField('iconPack',v))return;
  barNode.replaceChildren();draw();if(!player.hidden)full();looks()
 },eq:sound,playback,source,sleep:timer,lyrics,queue:queueView,data:dataView,
 heartFeature(id){toggleLike([...feedItems(),...db.history,...all()].find(t=>t.id===id))},
 refresh:refreshHome,
 feature(id){const t=feedItems().find(s=>s.id===id);if(!t)return;if(t.kind!=='song')return remote(t);
  playSuggestion(t)},
 recent(id){const a=uniq([...db.history,...library,...db.likes]);playSuggestion(a.find(t=>t.id===id),db.bookmarks?.[id]||0)},
 findVideo(id){
  const t=id?feedTracks().find(x=>x.id===id):modalSong;if(!t)return;
  const query=[t.artist,t.title].filter(Boolean).join(' ');
   clipTarget=t.id===current()?.id?t.id:'';  db.src='yt';kind='video';navigate('search');$('#query').value=query;$('#query').blur();searchNow(query);
 },
 watch(id){const tracks=personalized(feedTracks()),a=tracks.find(t=>t.id===id)?.clip?tracks.filter(t=>t.clip):tracks;start(a,a.findIndex(t=>t.id===id),true)},
 shelf(i){
  if(i==='quick'||i==='clips')return push({name:i==='quick'?'Selección rápida':'Vídeos musicales',tracks:personalized(feedTracks()).filter(t=>i==='quick'?!t.clip:t.clip),clips:i==='clips'});
  const g=feedGroups()[+i];if(g)push({name:g.title,tracks:g.items});
 },
 history:i=>start(db.history,+i),likes:i=>start(db.likes,+i),
 row(i){const t=visibleTracks[+i],clip=tab==='search'&&!page()&&videoSearch();
   if(clip&&clipTarget&&isPaused('video'))return toast(pauseMessage('video'));
   if(clip&&clipTarget){
    if(clipTarget!==current()?.id)return toast('La canción cambió. Busca el vídeo desde la canción actual.');
    if(!videoKey(t))return toast('Elige otro videoclip para esta canción.');
    send('clip',{track:clipTarget,url:t.id,loop:db.shortClip!==false});clipTarget='';full();return
   }
   const picked=visibleTracks[+i];
   if(tab==='search'&&!page()&&!clip&&db.src==='yt'&&picked?.kind==='song'&&videoKey(picked))return playSuggestion(picked);
   start(visibleTracks,+i,!!page()?.clips||clip)},menu:i=>menu(visibleTracks[+i],page()?.positions?.[+i]??+i),nowMenu:()=>menu(current(),-1,true),
 albumStart(){if(state.shuffle)send('shuffle');start(songs(visibleTracks))},
 playAll:()=>start(songs(visibleTracks)),random(){const a=uniq([...all(),...db.history]);start(a,Math.floor(Math.random()*a.length))},
 mix(){if(!state.shuffle)send('shuffle');let a=songs(visibleTracks);start(a,Math.floor(Math.random()*a.length))},
 more(){take+=80;draw()},filter(v){filter=v;take=60;draw()},
 group(name){const k=filter==='artists'?'artist':'album';push({name,album:k==='album',tracks:all().filter(t=>t[k]===name)})},
 list:key=>push({key,name:names[key]}),playlist:i=>push({pl:+i}),
 genre(value){clipTarget='';if(db.src==='local')db.src='yt';kind='song';q=value;navigate('search');$('#query').blur();searchNow(value)},
 localSearch(){clipTarget='';q='';db.src='local';navigate('search');$('#query').focus()},
 submit(){searchNow($('#query').value);$('#query').blur()},
 provider(v){clipTarget='';db.src=v;kind='song';save();syncVoiceIndex();close();draw();if(q)searchNow()},
 kind(v){kind=v;if(!videoSearch())clipTarget='';searchNow()},
 retryCollection(){let p=page();p.failed=false;p.busy=true;p.token=++token;draw();send(p.station?'station':'collection',{token,id:p.cover.id,name:p.name,browse:p.cover.browse,videoId:videoKey(p.cover),artist:p.cover.kind==='artist'})},
 like(){close();toggleLike(modalSong)},likeNow(){toggleLike(current())},
 toList:()=>pickList([modalSong]),saveAll:()=>createPlaylist(visibleTracks,page()?.name||q||''),
 suggestNext,suggestAdd:i=>addSuggestion(i,false),suggestPlay:i=>addSuggestion(i,true),
 add(){show('add','Añadir a Biblioteca',action('pickAudio','music','Archivos de audio del teléfono')+action('newList','plus','Crear playlist')+action('restore','download','Recuperar copia de seguridad'))},
 ...newActions,

 relink(){const id=current()?.id;if(id?.startsWith('content://'))send('pick',{type:9,id})},
 pickAudio(){close();filter='local';navigate('library');send('pick',{type:1})},
 pickLrc(){send('pick',{type:2,id:current().id})},
 credit:url=>send('open',{url}),
 verseEngine(k){if(!current()||isPaused('lyrics'))return;requestVerse(current(),k);toast(tr('Buscando letra…','Looking up lyrics…'))},
 retryVerseSave(){
  const id=current()?.id,entry=unsavedVerses.get(id);
  if(entry&&keepVerse(id,entry.text,entry.source))toast(tr('Letra guardada','Lyrics saved'))
 },
 reloadLyrics(){if(isPaused('lyrics'))return toast(pauseMessage('lyrics'));requestVerse(current());toast(tr('Buscando otra versión…','Looking for another version…'))},
 restore(){send('pick',{type:3})},
 applyBackup(mode){
  if(dialog!=='backupPreview'||backupTicket===null||!['library','all'].includes(mode))return;
  const ticket=backupTicket;backupTicket=null;close();
  send('applyBackup',{ticket,libraryOnly:mode==='library'})
 },
 export(){if(!assignListIds())return;const {likes,lists,lyrics,lyricSource,offset,theme,colorMode,style,dynamic,motion,blur,src,avatar,radius,dock,tempo,face,backdrop,shape,lineStyle,homeStyle,letterSize,letterAlign,letterMotion,softLines,uiLang,djLang,hibiBreaks}=db;send('export',{data:JSON.stringify({format:'nyxbox-1',data:{interfaceMode:db.interfaceMode,liquidMax:db.liquidMax===true,iconPack:db.iconPack,skipStyle:db.skipStyle,likes,lists,lyrics,lyricSource,offset,theme,colorMode,style,dynamic,motion,blur,src,avatar,radius,dock,tempo,face,backdrop,shape,lineStyle,homeStyle,letterSize,letterAlign,letterMotion,softLines,uiLang,djLang,hibiBreaks,hibiMood:db.hibiMood,amoled:!!db.amoled,highContrast:!!db.highContrast,name:db.name,history:db.history,bookmarks:db.bookmarks,skips:db.skips,searches:db.searches,followed:db.followed,preferred:db.preferred,hiddenTracks:db.hiddenTracks,hiddenNames:db.hiddenNames,wordMode:db.wordMode,translationTarget:db.translationTarget,hibiLess:db.hibiLess,hibiMusicOnly:db.hibiMusicOnly,deckMode:db.deckMode,density:db.density,hideAlbums:!!db.hideAlbums,hideClips:!!db.hideClips,artistMix:!!db.artistMix,discovery:db.discovery,finished:db.finished,photo:db.photo,hibiImage:db.hibiImage,fx:db.fx,fxMemory:db.fxMemory,market:db.market,lyricPreset:db.lyricPreset,videoHalo:db.videoHalo,lightMode:db.lightMode,disableSwipe:db.disableSwipe,radio:radioCopy()}})})},
 clearHistory(){show('confirmHistory','¿Borrar actividad?','<p>Se eliminarán búsquedas, estadísticas, posiciones de escucha e historial de música y radio.</p>'+action('eraseHistory','trash','Borrar actividad')+action('close','close','Cancelar'))},
 eraseHistory(){
  if(db.pendingErase){send('clearStats',{operation:db.pendingErase});return}
  const patch={history:[],searches:[],bookmarks:{},skips:{},finished:{},pendingErase:newListId()};
  if(db.worldPrefs){
   patch.worldPrefs={...db.worldPrefs};
   delete patch.worldPrefs['nb-world-history'];delete patch.worldPrefs['nb-world-last']
  }
  if(!profileStore.save({...db,...patch},Object.keys(patch)))return;
  Object.assign(db,patch);playObservation=null;stats={};clearSearchSession();
  if(window.radioStorage===localStorage){localStorage.removeItem('nb-world-history');localStorage.removeItem('nb-world-last')}
  send('clearStats',{operation:db.pendingErase});close();draw()
 },
 rename:()=>askName('rename','Nombre de perfil',db.name),newList(){createPlaylist()},fromBatch(){createPlaylist(batch)},
 attach:i=>addTo(+i,batch),
 confirmName(){
  const s=$('#name').value.trim();if(dialog==='folderList'){if(editPlaylist(page().pl,{folder:s})){folderFilter='';close();draw()}return}if(!s)return toast('Escribe un nombre');
  if(dialog==='newList'){if(!commitField('lists',[...db.lists,{uid:newListId(),name:s,image:draft,tracks:batch.slice()}]))return;batch=[];close();push({pl:db.lists.length-1});return}
  if(dialog==='rename'?!commitField('name',s):!editPlaylist(page().pl,{name:s}))return;
  close();draw();
 },
 chooseFolder(v){folderFilter=v;draw()},
 binPanel,restoreList(i){
  const trash=(db.trash||[]).slice();if(dialog!=='bin'||!trash[+i])return;
  const p=trash.splice(+i,1)[0];if(!changeTrash([...db.lists,p],trash))return;
  folderFilter='';navigate('library');toast('Playlist recuperada')
 },
 emptyBin(){show('clearBin','¿Vaciar la papelera?',primary('clearBin','trash','Eliminar definitivamente'))},
 clearBin(){if(dialog==='clearBin'&&commitField('trash',[])){close();draw()}},
 pinList(){const i=page().pl;if(editPlaylist(i,{pinned:!db.lists[i].pinned})){close();draw()}},
 folderList(){askName('folderList','Carpeta · deja vacío para quitar',db.lists[page().pl].folder||'')},
 deleteList(){show('delete','¿Eliminar esta playlist?',primary('confirmDelete','trash','Eliminar playlist'))},
 confirmDelete(){if(dialog!=='delete'||!db.lists[page()?.pl]||!changeTrash(db.lists.filter((_,i)=>i!==page().pl),[db.lists[page().pl],...(db.trash||[])].slice(0,10)))return;close();stack.pop();navigate('library')},
 pickTracks(){const p=db.lists[page().pl],saved=new Set(p.tracks.map(t=>t.id));batch=all().filter(t=>!saved.has(t.id));show('tracks','Añadir canciones',batch.map((t,i)=>action('pickOne','plus',t.title,i,t.artist)).join('')||empty('music','Puedes añadir más desde el buscador.'))},
 pickOne(i){if(addTo(page().pl,[batch[+i]]))commands.pickTracks()},
 detach(){
  const row=playlistRow;playlistRow=null;close();
  if(!row||row.owner!==db.lists[page()?.pl]||row.owner.tracks[row.index]!==modalSong)return;
  if(editPlaylist(page().pl,positionPatch(listPositions(row.owner).filter(r=>r.i!==row.index))))draw()
 },
 enqueue(v){autoTail=null;send('enqueue',{song:modalSong,next:v==='next'});close();toast('Añadida a la cola')},
 skipUnavailable(){state.skipUnavailable=state.skipUnavailable===false;send('skipUnavailable',{enabled:state.skipUnavailable});playback()},
 offlineNext(i){if(dialog==='queue'&&state.offlineWait&&queue[+i]){send('skip',{i:+i});close()}},
 endless(){autoTail=null;send('endless',{enabled:!state.endless})},
 undoRemove(ticket){$('#toast').hidden=true;send('undoRemove',{ticket:+ticket})},
 skip:i=>send('skip',{i:+i}),raise:i=>send('move',{i:+i,to:+i-1}),lower:i=>send('move',{i:+i,to:+i+1}),remove:i=>send('remove',{i:+i}),
 artistRelease(i){const t=page()?.profile?.albums?.[+i];if(t)remote(t)},
 artist(){modalSong=current();commands.viewArtist()},
 viewArtist(){const t=modalSong;close();hidePlayer();if(t.artistUrl||t.artistBrowse)remote({id:t.artistUrl||'https://music.youtube.com/channel/'+t.artistBrowse,browse:t.artistBrowse,kind:'artist',title:t.artist,cover:t.cover});else if(!t.id.startsWith('https:'))push({name:t.artist,tracks:all().filter(s=>s.artist===t.artist)});else commands.genre(t.artist)},
 startMix(){if(modalSong)playSuggestion(modalSong)},
 radio(){const t=modalSong;if(!videoCapable(t))return commands.genre(t.artist+' '+t.title+' mix');
  const p={name:'Radio de '+t.title,cover:t,tracks:[],busy:true,token:++token,station:true};push(p);send('station',{videoId:videoKey(t),token:p.token})},

 platforms(){show('platforms','Abrir en otra app',action('platform','link','YouTube Music','https://music.youtube.com/search?q=')+action('platform','link','Spotify','https://open.spotify.com/search/')+action('platform','link','Apple Music','https://music.apple.com/ec/search?term='))},
 platform(base){send('open',{url:base+encodeURIComponent(modalSong.title+' '+modalSong.artist)})},
 download:()=>download([modalSong]),downloadList:()=>download(visibleTracks),
 downloadPolicy(){
  const unmetered=!state.unmeteredDownloads;
  state.unmeteredDownloads=unmetered;
  send('downloadPolicy',{unmetered});
  const el=$('#sheet .nbTransferPolicy');
  if(el){el.outerHTML=downloadPolicyButton();$('#sheet .nbTransferPolicy').focus({preventScroll:true})}
 },
 pauseDownloads(){send('pauseDownloads')},
 resumeDownloads(){if(isPaused('downloads'))return toast(pauseMessage('downloads'));send('resumeDownloads')},
 expandDownloads(){expandedDownloads=!expandedDownloads;const box=$('#transfers');if(box){box.lastTransfer=null;box.innerHTML=transferPanel()}},
 pauseDownload(id){send('pauseDownload',{id})},
 resumeDownload(id){if(isPaused('downloads'))return toast(pauseMessage('downloads'));send('resumeDownload',{id})},
 cancelDownload(id){send('cancelDownload',{id})},
 retryAll(){for(const [id,f] of transfers)if(f.status==='failed')commands.retryDownload(id)},
 retryDownload(id){const f=transfers.get(id);if(f?.status==='failed')send('download',{song:f.song})},
 selectDownloads(){
  const files=dialog==='largeDownloads'?managedFiles:null;
  arrangeTracks(true,{key:'offline',files})
 },
 selectGroup(){if(page()?.key)arrangeTracks(true,page())},
 forget(){
  if(modalSong?.id?.startsWith('https://'))return removeSaved([modalSong.id]);
  show('forget','¿Quitar de este dispositivo?',primary('confirmForget','trash','Quitar de Nextbox'))
 },
 confirmForget(){if(modalSong?.id?.startsWith('content://'))send('forget',{id:modalSong.id});close()},
 audioOnly(){relatedRequest=null;if(state.video)send('video')},videoOnly(){if(state.remote)return pcPanel();if(!videoCapable(current())||state.video)return beginRelated(false);relatedRequest=null;if(isPaused('video'))return toast(pauseMessage('video'));if(!state.video)send('video',{loop:db.shortClip!==false})},
 video(){if(!state.video&&isPaused('video'))return toast(pauseMessage('video'));close();send('video',{loop:db.shortClip!==false});full()},
 line:seekVerse,
 offset(s){setVerseOffset(s==='reset'?0:(db.offset[current().id]||0)+Number(s))},
 letters(){calibrating='';updateCalibration();letterOptions=!letterOptions;$('.lyricOptions').hidden=!letterOptions;$('.typeBtn').classList.toggle('active',letterOptions);lastLine=-2;syncLyrics();wakeLyrics()},
 size(v){setSize(db.letterSize+Number(v));syncLyrics()},
 letterMotion(v){db.letterMotion=v;save();lyrics()},
 lyricAlign(){db.letterAlign=db.letterAlign==='left'?'center':'left';save();lyrics()},
 soft(){db.softLines=!db.softLines;save();lyrics()},
 avatar:avatarView,photo(v){delete db.photo;db.avatar=+v;save();draw();close()},
 face(v){db.face=v;save();apply();looks()},
 tempo(v){db.motion=+v!==0;db.tempo=+v||1;save();apply();looks();animate($('.editBody'),[{opacity:.25,transform:'translateX(22px)'},{opacity:1,transform:'none'}],460)},
 design(v){const [key,value]=v.split('/');if(!Object.hasOwn(designChoices,key)||!playerOptions(key).some(([k])=>k===value))return;
  const pack=kitPack(value);
  if(kitKeys.includes(key))db.playerKit={...db.playerKit,[key]:pack?value:'stock'};
  if(!pack)db[key]=value;
  db.dynamic=db.backdrop==='art';save();apply();if(key==='homeStyle'&&tab==='home'&&!page()){draw()}if(!player.hidden)full();looks()},
 theme(v){db.colorMode='manual';db.theme=v;save();apply();looks()},style(v){
  if(!playerOptions('style').some(([k])=>k===v))return;
  const pack=kitPack(v);
  if(!pack)db.style=v;
  db.playerKit={style:pack?v:'stock'};
  save();apply();if(!player.hidden){full();animate($('#cover'),[{opacity:.25,transform:'scale(.82)'},{opacity:1,transform:'none'}],400)}looks()},
 deckMode(v){if(['panel','cover'].includes(v)&&commitField('deckMode',v)){apply();drawPeek();looks()}},
 density(v){if(['tight','normal','roomy'].includes(v)&&commitField('density',v)){apply();looks()}},
 pref(k){db[k]=!db[k];save();apply();scheduleSlides();syncMeter();if(k==='hideAlbums'||k==='hideClips'){if(tab==='home'&&!page())draw()}else if(!player.hidden)full();looks()},
 fxOn(){applyFx({...db.fx,on:!db.fx.on})},
 preset(k){if(Array.isArray(presets[k]))applyFx({...db.fx,bands:presets[k],on:true})},
 speed(v){state.speed=+v;send('speed',{value:+v});playback()},
 silence(){state.skipSilence=!state.skipSilence;send('silence');playback()},
 height(v){state.height=+v;send('height',{i:+v});playback()},
 quality(mode){state.low=mode==='low';state.automatic=mode==='auto';send('quality',{mode});playback()},
 mobileWarm(){if(state.low)return toast('Cambia la calidad para permitir la precarga');state.mobileWarm=!state.mobileWarm;send('mobileWarm');playback()},
 pickSleep(){
  const p=$('#sleepPicker'),btn=$('[data-do=pickSleep]');
  p.hidden=!p.hidden;btn.setAttribute('aria-expanded',String(!p.hidden));
  if(!p.hidden){updateClockDay();btn.scrollIntoView({block:'start',behavior:motion()?'smooth':'instant'})}
 },
 clockSleep(){const ms=clockDelay($('#sleepClock').value);if(!ms)return toast('Elige una hora');send('sleep',{delayMs:ms});close();toast('Pausa programada')},
 customSleep(){
  const el=$('#sleepMinutes');
  if(!el||!Number.isInteger(el.valueAsNumber)||!el.checkValidity()){
    if(el){el.setAttribute('aria-invalid','true');el.focus()}
    return toast(tr('Elige de 1 a 180 minutos enteros','Choose 1 to 180 whole minutes'))
  }
  commands.setSleep(el.valueAsNumber)
 },
 softSleep(){
  const enabled=state.softenSleep===false;
  state.softenSleep=enabled;send('sleep',{soften:enabled});
  $('[data-do=softSleep]').setAttribute('aria-checked',String(enabled))
 },
 extendSleep(){if(state.sleep>Date.now()){send('sleep',{extend:true});close()}},
 setSleep(v){send('sleep',{i:+v});close();toast(+v?tr('Temporizador activado','Timer on'):tr('Temporizador desactivado','Timer off'))},
 stats(){send('stats');statistics()},period:statistics,
 listenReplay(){
  const tracks=popular(replayMonth||replayYear).filter(t=>t.seconds>0&&t.id).slice(0,5).map(t=>({...t,kind:'song'}));
  if(tracks.length)start(tracks)
 },
 yearStory:openYear, replay(){send('stats');replay()},replayYear:y=>replay(y),replayMonth:m=>replay(replayYear,m===replayMonth?'':m),shareReplay,
 about(){show('about','Nextbox '+appVersion,'<p class="sub">Reproductor independiente para Android. Las recomendaciones de Inicio provienen del catálogo público de YouTube Music según la región elegida. Usa AndroidX Media3, NewPipe Extractor, Kokoro, Vosk, LRCLIB, Unison y lyrics.ovh. La disponibilidad del catálogo depende de cada servicio.</p>'+action('licenses','library','Licencias y atribuciones')+action('repo','link','Código y créditos en GitHub'))},
 licenses:()=>legalFile('credits'),
 repo:()=>send('open',{url:'https://github.com/Box-Hibi/NyxBox'})
};
setupPlaylist();
document.addEventListener('click',e=>{
 if(e.target===shade||dialog==='queue'&&(e.target===sheet||e.target.matches('.queueRows,.queueTools,#sheet>header,#sheet>header h2')))return close();
 const btn=e.target.closest('button');if(!btn)return;
 const cmd=btn.dataset.do;
 if(btn.matches('.primary,.icon,.choice,.mode,.navitem,.lyricCard')&&motion()&&!(glassMax.enabled()&&btn.closest('footer'))){
  const face=btn.querySelector('svg');
  animate(btn,[{transform:'scale(.91,1.05)'},{transform:'scale(1.07,.93)'},{transform:'scale(.98,1.04)'},{transform:'none'}],410);
  if(face)animate(face,[{transform:'perspective(100px) rotateY(-80deg) scale(.68)'},{transform:'perspective(100px) rotateY(15deg) scale(1.12)'},{transform:'none'}],365);
 }
 if(cmd==='next'&&!state.nativeListening&&!db.privateMode&&current()&&state.ms>1000&&state.ms<30000&&state.ms<state.dur/2){
  const id=current().id;db.skips=Object.fromEntries([...Object.entries(db.skips||{}).filter(([k])=>k!==id),[id,Math.min(3,(db.skips?.[id]||0)+1)]].slice(-100));save()
 }
 if(cmd==='next'||cmd==='prev')switchDir=cmd==='next'?1:-1;
 if(['toggle','next','prev','shuffle','repeat','output'].includes(cmd))send(cmd);
 else if(commands[cmd])commands[cmd](btn.dataset.a);
});
document.addEventListener('keydown',e=>{
 if(e.target.id==='djPrompt'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();commands.djAsk()}
});
document.addEventListener('input',e=>{
 const el=e.target;
 if(el.id==='verseQuery'){verseResults(true);return}
 if(el.id==='arrangeQuery'&&arrangement){arrangement.limit=60;paintArrangement(true);return}
 if(el.id==='sleepClock')updateClockDay();
 if(el.id==='sleepMinutes')el.removeAttribute('aria-invalid');
 if(el.id==='artistQuery'){
   clearTimeout(artistDelay);artistTicket=0;artistMatches=[];artistChoices();
   const term=el.value.trim();
   if(term.length>=2&&navigator.onLine!==false)artistDelay=setTimeout(()=>{if(tasteDraft&&el.isConnected&&el.value.trim()===term)send('search',{kind:'artist',q:term,src:'yt',token:artistTicket=++token})},350);
   return
 }
 if(el.id==='fontSize'){setSize(+el.value);return}
 if(el.id==='radius'){
  db.radius=+el.value;$('#radiusNumber').textContent=el.value+' px';
  el.style.setProperty('--progress',100*db.radius/44+'%');apply();
 }
 if(el.id==='seek'){
  if(el.closest('.prismDial'))prismaPosition(el,state.dur||current()?.duration*1000||0);
  rangeHeld=true;el.style.setProperty('--progress',el.value/10+'%');if(document.body.classList.contains('duoWaveOn'))duoProgress(el);
  $('#pos').textContent=time((state.dur||current().duration*1000)*el.value/1000000);
 }
 if(el.id==='query'){
  clearTimeout(searchTimer);
  if(!el.value.trim()||db.src==='local')searchNow(el.value,false);
  else searchTimer=setTimeout(()=>searchNow(el.value,false),320);
 }
 if(el.dataset.eq!=null){
  if(!fxOriginal)fxOriginal=readFx(db.fx);
  const k=el.dataset.eq;if(isNaN(+k))db.fx[k]=+el.value;else db.fx.bands[k]=+el.value;
  $('#v'+k).textContent=el.value+(isNaN(+k)?'':' dB');
  el.style.setProperty('--progress',100*(el.value-el.min)/(el.max-el.min)+'%');
  db.fx.on=true;previewFx();
 }
});
document.addEventListener('change',e=>{
 if(e.target.id==='radius')save();
 if(e.target.id==='seek'){rangeHeld=false;send('seek',{ms:Math.round((state.dur||current().duration*1000)*e.target.value/1000)})}
 if(e.target.dataset.eq!=null){finishFx();paintFx()}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')goBack();
 if(e.key!=='Enter')return;
 const key={sleepMinutes:'customSleep',nick:'begin',name:'confirmName',query:'submit',url:'openList'}[e.target.id];
 if(key)commands[key]();
});
let touch,press;
function settle(el){
 if(!el?.style.transform)return;
 const transform=el.style.transform;el.style.transform='';
 animate(el,[{transform},{transform:'none'}],290);
}
document.addEventListener('touchstart',e=>{
 const el=e.target.closest('#cover,#mini,#player,#sheet');
 if(!el||e.target.closest('input,textarea,.prismDial,#arrangeRows,.plWarning,#curve,button.icon,#lyricPane,.previews,.queueRows,.studio,.waterDemo')||e.touches.length!==1||state.video&&el.id==='cover')return;
 const p=e.touches[0];touch={x:p.clientX,y:p.clientY,id:el.id,el,handle:!!e.target.closest('.sheetHandle')};
 if(el.id==='cover')press=setTimeout(()=>{touch=null;looks()},550);
},{passive:true});
document.addEventListener('touchmove',e=>{
 if(!touch)return;
 const dx=e.touches[0].clientX-touch.x,dy=e.touches[0].clientY-touch.y;
 if(Math.hypot(dx,dy)<8)return;
 clearTimeout(press);
 if(!motion())return;
 if(!touch.axis)touch.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';
 if(!db.disableSwipe&&touch.axis==='x'&&['mini','cover'].includes(touch.id))touch.el.style.transform=`translateX(${dx*.48}px) scale(${1-Math.min(.09,Math.abs(dx)/1800)})`;
 if(touch.axis==='y'&&dy>0&&['cover','player'].includes(touch.id)&&player.scrollTop<2)
  player.style.transform=`translateY(${dy*.76}px) scale(${1-Math.min(.14,dy/1900)})`;
 if(touch.axis==='y'&&dy<0&&touch.id==='mini')mini.style.transform=`translateY(${dy*.45}px)`;
 if(touch.axis==='y'&&dy>0&&touch.id==='sheet'&&(touch.handle||sheet.scrollTop===0))sheet.style.transform=`translateY(${dy*.65}px)`;
},{passive:true});
document.addEventListener('touchcancel',()=>{settle(touch?.el);settle(player);touch=null;clearTimeout(press);rangeHeld=false});
document.addEventListener('touchend',e=>{
 clearTimeout(press);if(!touch)return;
 const p=e.changedTouches[0],dx=p.clientX-touch.x,dy=p.clientY-touch.y,{id,el,handle}=touch;touch=null;
 if(dy>70&&Math.abs(dx)<dy&&(id==='player'||id==='cover')&&player.scrollTop<2){hidePlayer();return}
 if(!db.disableSwipe&&Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)&&['cover','mini'].includes(id)){switchDir=dx<0?1:-1;send(dx<0?'next':'prev')}
 else if(dy>70&&dy>Math.abs(dx)&&id==='sheet'&&(handle||sheet.scrollTop===0)){close();return}
 else if(dy<-50&&id==='mini')full();else if(dy<-70&&id==='cover')queueView();
 settle(el);if(el!==player)settle(player);
},{passive:true});
function receive(name,v){
 if(name==='videoMiss')return failedVisual(v);
 // The active CSV ticket also falls in the range used by related videos.
 if(name==='search'&&v.token===csvProgress&&dialog==='matching')return csvResponse(v);
 if(name==='search'&&v.token< -400000)return relatedResults(v);
 if(name==='overlays'){overlayEvent(v);return}
 if(name==='store'){storeEvent(v);return}
 if(name==='shortLinks'){shortLinks=v===true;return}
 if(name==='pc'){pcEvent(v);return}
 if(name==='replayTrack'){yearTrack(v);return}
 if(name==='removed'){
  const bar=$('#toast');clearTimeout(toastTimer);
  bar.innerHTML=esc(tr('Canción quitada','Song removed'))+B('undoRemove',tr('Deshacer','Undo'),'undoRemove',v.ticket);
  bar.hidden=false;toastTimer=setTimeout(()=>bar.hidden=true,6000);return
 }
 if(name==='favoriteChanges'){
  const updates=new Map(v.changes.map(c=>[c.track.id,c]));
  const added=[...updates.values()].filter(c=>c.liked).map(c=>c.track).reverse();
  const likes=added.concat(db.likes.filter(t=>!updates.has(t.id)));
  if(commitField('likes',likes)){
   syncVoiceIndex(v.ticket);
   if(player.hidden)draw();else if(current())full()
  }
  return
 }
 if(name==='effects'){outputEffects=v;const el=$('#fxSupport');if(el)el.textContent=effectsLabel();return}
 if(name==='storageInfo'){const box=$('#spaceBreakdown');if(dialog==='data'&&box)box.innerHTML=storageMarkup(v);return}
 if(name==='availability'){receiveAvailability(v);return}
 if(name==='queueReport'){if(dialog==='queue')renderWarm(v);return}
 if(name==='warmReport'){if(dialog==='cache')renderWarm(v);return}
 if(name==='directoryResult'){worldFrame?.contentWindow?.directoryResult?.(v);return}
 if(name==='gplText'||name==='creditsText'){
  if(name===dialog+'Text'&&$('#localLegal'))$('#localLegal').textContent=v;return
 }
 if(name==='version'){appVersion=String(v);return}
 if(name==='state'&&v.live){playObservation=null;if(closingWorld)return;liveSnapshot=v;state.sleep=v.sleep||0;state.softenSleep=v.softenSleep!==false;syncSleepIcons();refreshSleepLabel();if($('#radioDock')){refreshDock(v);return}if(!worldFrame)openWorld();worldFrame?.contentWindow?.syncLive?.(v);return}
 if(name==='state'){closingWorld=false;liveSnapshot=null;if($('#radioDock'))clearDock()}
 if(name==='search'&&supplemental.has(v.token)){
  const kind=supplemental.get(v.token);supplemental.delete(v.token);
  const data=Array.isArray(v.data)?v.data:[];
  const items=(kind==='album'?data.filter(t=>t?.kind==='album'&&t.cover):songs(data)).slice(0,30);
  if(items.length){
   feed.supplement=[{title:tr('Tendencias','Trending'),kind,items},...(feed.supplement||[]).filter(g=>g.kind&&g.kind!==kind)];
   try{localStorage.setItem('nyx-feed-v1',JSON.stringify({data:feed,time:Date.now()}))}catch{}
   if(tab==='home'&&!page()&&!tasteDraft&&player.hidden)draw()
  }
  return
 }
 if(name==='artistPortrait'){showPortrait(v);return}
 if(name==='search'&&artistTicket>0&&v.token===artistTicket){artistTicket=-1;artistMatches=(v.data||[]).filter(t=>t.kind==='artist'&&t.title);artistChoices();return}
 if(name==='search'&&artistFeed&&v.token===artistFeed){
   artistFeed=0;let items=songs(v.data||[]).slice(0,12);
   if(items.length){feed.taste=[{title:'De tus artistas',items}];if(tab==='home'&&!page()&&!tasteDraft)draw()}
   return
 }
 if(name==='station'&&exploreResponse(v))return;
 if(name==='station'&&autoTail&&v.token===autoTail.token){
   mixResponse(v);return
 }
 if(name==='station'&&suggestTicket&&v.token===suggestTicket){
   suggestTicket=0;
   if(dialog==='suggestions'&&current()?.id===suggestSeed){
    const data=Array.isArray(v.data)?v.data:[];polish(data);
    rememberMix(current(),data);
    renderSuggestions(current(),data,false,false)
   }
   return
 }
 if(socialEvent(name,v))return;
 if(name==='foreground'){setActive(v);if(v){offeredCode=0;offerRelease();syncSurface();if(!player.hidden)requestAnimationFrame(videoBox)}return}
 if(name==='picture'){
  if(!profilePic(v.url))return;
  if(v.id==='avatar'){if(!commitField('photo',v.url))return}
  else if(v.id==='playlistDraft'){if(dialog==='listInfo'&&metadata){metadata.image=v.url;metadata.style='';paintInfo()}return}
  else if(v.id==='draft'){if(dialog==='newList')createPlaylist(batch,$('#name').value,v.url);return}
  else if(!editPlaylist(+v.id,{image:v.url}))return;
  close();draw();return
 }
 if(name==='importProgress')return importProgress(v);
 if(name==='importUrl'){
  if(dialog!=='importList'||v.token!==importSerial)return;
  importSerial=0;
  if(!v.data?.tracks?.length)return importView('Sin canciones disponibles. Comprueba que la playlist sea pública y que tengas conexión.');
  polish(v.data.tracks);createPlaylist(v.data.tracks,v.data.name||'Mi playlist');
  if(v.data.more)toast('Se importó una parte de la playlist');return
 }
 if(name==='halo'){
  if(!state.video||db.videoHalo===false||player.hidden||dialog)return;
  let el=$('#halo');if(!el){el=document.createElement('img');el.id='halo';player.prepend(el)}
  el.src='data:image/jpeg;base64,'+v;return
 }
 if(name==='spectrum'){if(state.playing){bins=v;paintPulse()}return}
 if(name==='translation')return translationResult(v);
 if(name==='collection'&&coverPending.has(v.token))return onMosaic(v);
 if(name==='library')polish(v);
 if(v?.queue)polish(v.queue);
 if(name==='feed')v.data?.forEach(g=>polish(g.items));
 if(['search','collection','station'].includes(name))polish(v.data?.tracks||v.data);
 if(name==='inset'){document.documentElement.style.setProperty('--safe',v+'px');return}
 if(name==='ready'){
  connected=true;lastSurfaceColor='';surfaceTheme();
  if(!profileStore.readable())return toast(tr('No se pudo leer el perfil. Vuelve a abrir Nextbox.','Profile unavailable. Reopen Nextbox.'));
  if(db.pendingErase)send('clearStats',{operation:db.pendingErase});
  send('privateListening',{enabled:!!db.privateMode});syncVoiceIndex();getFeed();if(db.started)freshArtists();return}
 if((name==='feed'||name==='collection')&&requests.has(v.token))return feedAnswer(v);
 if(name==='listening')return acceptListening(v);
 if(name==='transfer')return showTransfer(v);
 if(name==='toast')return toast(v);
 if(name==='historyCleared'){
  if(!db.pendingErase||v.operation!==db.pendingErase)return;
  if(!v.ok)return toast(tr('Borrado pendiente. Vuelve a intentarlo.','Clear pending. Try again.'));
  if(!commitField('pendingErase',null))return;
  stats={};send('stats');draw();toast(tr('Historial borrado','History cleared'));return
 }
 if(name==='stats'&&db.pendingErase)return;
 if(name==='stats'){stats=v;
  if(!db.privateMode)send('replayTop',{ids:popular(String(new Date().getFullYear())).filter(t=>t.seconds>0).slice(0,5).map(t=>t.id)});
  if(yearStory)refreshYear();if(tab==='user'&&!page())draw();if(dialog==='stats')statistics();if(dialog==='replay')replay(replayYear,replayMonth);return}
 if(name==='library'){library=v;
  downloadedIds=new Set(library.filter(t=>t.downloaded).map(t=>t.id));
  if(dialog==='arrange'&&arrangement){
   if(arrangement.p.key==='offline'){
    const a=arrangement;a.rows=a.rows.filter(r=>downloadedIds.has(r.track.id));
    a.original=a.rows;
    const active=new Set(a.rows.map(r=>r.i));
    for(const key of a.selected)if(!active.has(key))a.selected.delete(key)
   }
   paintArrangement()
  }
  refreshOfflineMarks();
  if(dialog==='queue'&&!drag){renderWarm([]);refreshWarm(true)}
  offlineCovers.clear();for(const item of library)if(item.localCover)offlineCovers.set(item.id,item.localCover);
  if(dialog==='largeDownloads')largeDownloads(downloadFilter);else if(dialog==='data')readUsage();
  if(current()&&offlineCovers.has(current().id)){drawMini();if(!player.hidden&&!folding)switchPoster(current())}
  if((tab==='library'&&page()?.pl===undefined)||page()?.key||tab==='home'&&!page()&&player.hidden)draw();return}
 if(name==='state'){
  const priorTrack=current(),before=priorTrack?.id,old=state;
  state=v;
  if($('.nbEndless')&&['endless','endlessPaused','endlessEmpty'].some(k=>old[k]!==v[k]))$('.nbEndless').outerHTML=endlessControl();
  if('unmeteredDownloads' in v&&$('.nbTransferPolicy')&&$('.nbTransferPolicy').getAttribute('aria-checked')!==String(!!v.unmeteredDownloads))
   $('.nbTransferPolicy').outerHTML=downloadPolicyButton();
  refreshMixer();if(v.queue){if(drag)endDrag(false);queue=v.queue;queueOrder=v.order||[];}clockStamp=performance.now();if(old.bubble!==v.bubble&&tab==='user'&&!page())draw();
  const t=current(),changed=t?.id!==before||t?.cover!==priorTrack?.cover||t?.title!==priorTrack?.title||t?.artist!==priorTrack?.artist;if(changed||old.tint!==v.tint){
   document.documentElement.style.setProperty('--accent',accent());player.style.setProperty('--accent',playerAccent());
   document.body.style.setProperty('--albumColor',/^#[a-f0-9]{6}$/i.test(v.tint)?v.tint:'#414753')
  }
  if(v.flowRunning&&v.queue&&flowSession)flowSession.ids=queue.map(t=>t.id);
  if(flowSession&&v.queue&&v.flowRunning===false&&flowSession.mode!=='discover')flowSession=null;
  if(flowSession&&(v.queue||changed||!old.play&&v.play)){if(v.queue)flowSession.pending=false;if(!flowSession.pending)growFlow()}
  if(changed||v.queue)warmCovers();
  if(exploration)syncExplore(v);
  if(changed){bins=[];if(t?.id!==before)externalClock=null;shareWords()}
  if(v.video&&(old.videoReady!==v.videoReady||old.aspect!==v.aspect)){
   player.classList.toggle('ready',!!v.videoReady);player.style.setProperty('--ratio',Math.max(1.4,v.aspect||16/9));requestAnimationFrame(videoBox)
  }
  if(dialog==='suggestions'&&before!==t?.id)suggestNext();
  if(before!==t?.id||v.remote){relatedRequest=null;if(dialog==='related')close()}
  if(dialog==='screen'&&(!v.video||before!==t?.id))close();
  const shiftLabel=$('#videoShift');
  if(shiftLabel&&shiftLabel.textContent!==videoTime(v.videoOffset||0))shiftLabel.textContent=videoTime(v.videoOffset||0);
  if(opening&&opening===t?.id&&state.video){opening='';drawMini();full()}
  
  if(!v.nativeListening)observePlay(t,v);
  syncDiscord(t);
  if(!v.nativeListening&&t&&state.playing&&!db.privateMode&&v.dur>0){
    const book=db.bookmarks??={};
    if(v.dur-v.ms<12000&&book[t.id]){delete book[t.id];profileStore.save(db,['bookmarks'])}
    else if(v.ms>15000&&v.dur-v.ms>=12000&&Math.abs((book[t.id]||0)-v.ms)>15000){
      delete book[t.id];book[t.id]=v.ms;db.bookmarks=Object.fromEntries(Object.entries(book).slice(-100));profileStore.save(db,['bookmarks'])
    }
 }
 if(!v.nativeListening && t && state.playing && !db.privateMode && db.history[0]?.id!==t.id){db.history=uniq([t,...db.history]).slice(0,100);profileStore.save(db,['history'])}
  if(!t && dialog==='queue')close();
  document.body.classList.toggle('isPlaying',!!state.playing);
  if('onAir' in v&&(air!==v.onAir||airCaption!==(v.hibiCaption||'')||air&&old.playing!==v.playing))setAir({active:v.onAir,caption:v.hibiCaption});
  const radioChange=!player.hidden&&stationVisible()!==!!(air&&!v.video);
  if(starting&&v.onAir&&t){starting=false;clearTimeout(startLimit);full()}
  if(radioChange||changed||v.queue||old.remote!==v.remote||old.device!==v.device||old.idx!==v.idx||['play','playing','repeat','shuffle','waiting','offlineWait','video','format','error'].some(k=>old[k]!==state[k])){
   drawMini();
   if(!player.hidden&&!folding&&t){
    if(radioChange||changed||old.video!==state.video||old.remote!==v.remote||old.device!==v.device)full(changed&&old.remote===v.remote&&old.device===v.device);
    else updateControls();
   }
   if(!player.hidden&&!folding&&(changed||v.queue||old.shuffle!==v.shuffle||old.idx!==v.idx))drawPeek();
   if(dialog==='queue'&&(changed||v.queue||old.idx!==v.idx||old.offlineWait!==v.offlineWait))queueView();
   if(dialog==='lyrics'&&!changed&&state.play!==old.play&&$('.lyricFoot [data-do=toggle]'))$('.lyricFoot [data-do=toggle]').innerHTML=playIcon();
   if((dialog==='lyrics'||dialog==='verseFind')&&t?.id!==before){verseClock=-1;calibrating='';if(t)lyrics();else close()}
   if(changed&&!exploration&&tab==='home'&&!page()&&t&&player.hidden)draw();
   if(changed)$$('main [data-track]').forEach(el=>el.classList.toggle('current',el.dataset.track===t?.id));
  }
  if(dialog==='cache'||dialog==='queue')refreshWarm();
  if(v.metered&&!old.metered)preload=[];
  progress();return;
 }
 if(name==='search' && busy && v.token===searchTicket){
  busy=false;failed=!!v.error;
  if(!db.privateMode&&!failed&&v.data?.length){
   if(searchCache.size>=20)searchCache.delete(searchCache.keys().next().value);
   searchCache.set(pendingKey,{at:Date.now(),data:v.data});
  }
  results=uniq([...localMatches,...(v.data||[])]);if(tab==='search'&&!page())refreshResults();
 }
 if(name==='artistMeta'){
  const p=stack.find(p=>p.token===v.token);if(!p?.profile||!v.data)return;
  for(const key of ['subscribers','cover','description'])if(!p.profile[key]&&v.data[key])p.profile[key]=v.data[key];
  if(page()===p)draw();return;
 }
 if(name==='collection'||name==='station'){
  let p=stack.find(p=>p.token===v.token);if(!p)return;
  p.busy=false;p.profile=v.data?.profile;p.tracks=Array.isArray(v.data)?v.data:v.data?.tracks||[];p.failed=!!v.error;
  if(p.station){
    const matches=rankMix(p.cover,p.tracks,true,[],50);
    p.tracks=matches.length?matches:nearbyMix(p.cover);
    p.failed=!p.tracks.length
  }
  if(p.profile&&(!p.profile.subscriberLabel||!p.profile.cover)&&p.profile.subscribers==null){
   const id=p.cover.browse?'https://www.youtube.com/channel/'+p.cover.browse:p.cover.id;
   send('artistMeta',{id,token:p.token});
  }
  if(p===page())draw();
 }
 if(name==='lyrics')return verseAnswer(v);
 if(name==='lrc'){
  if(typeof v.text!=='string'||!v.text.trim())return toast(tr('El archivo de letra está vacío','The lyrics file is empty'));
  keepVerse(v.id,v.text);return
 }
 if(name==='backupPreview')return previewBackup(v);
 if(name==='backupExpired'&&backupTicket===v){
  backupTicket=null;close();toast(tr('La vista previa caducó. Vuelve a elegir la copia.','Preview expired. Choose the backup again.'));return
 }
 if(name==='import')restore(v);
 if(name==='csv')readCsv(v.text);
}
window.addEventListener('offline',()=>{
 requests.clear();feedError=true;
 if(busy){busy=false;failed=true;token++;refreshResults()}
 if(tab==='home'&&!page())draw();
});
window.addEventListener('online',()=>{if(feedError||!feedItems().length)getFeed(true);if(failed&&tab==='search'&&q)searchNow(q,false)});
window.receive=receive;
polish(db.history);polish(db.likes);db.lists.forEach(p=>polish(p.tracks));feedGroups().forEach(g=>polish(g.items));
draw();send('ready',{motion:motion()});
