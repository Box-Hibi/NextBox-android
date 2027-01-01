'use strict';
const shopSections=['old','discover','picks','clips','shelves','more','genresGrid'];
const shopButtons={explore:['explore','Explora'],openWorld:['disc','Radio mundo'],pcOpen:['monitorMusic','PC'],inbox:['grid','Avisos'],looks:['tune','Apariencia'],dj:['music','DJ Hibi']};
const shopId=id=>typeof id==='string'&&/^[a-z0-9_-]{1,40}$/.test(id);
const shopMeta=p=>shopId(p?.id)&&typeof p.name==='string'&&p.name.trim().length>0&&p.name.length<=55&&Number.isSafeInteger(p.version)&&p.version>0&&typeof p.accent==='string'&&/^#[a-f0-9]{6}$/i.test(p.accent);
function migrateStyle(key){
 if(key==='vinyl'||key==='disc')return 'turntable';
 if(key==='classic'||key==='compact'||key==='frost')return 'immersive';
 return key
}
function readPack(p){
 try{return decodePack(p)}catch{return null}
}
function decodePack(p){
 if(!shopMeta(p)||!['nextui-1','nextui-2'].includes(p.format))return null;
 if(p.format==='nextui-2'||p.engine!==undefined){
  if(!NextUI.valid(p.engine))return null;
  p={sections:[],shortcuts:[],navigation:['home','search','library','user'],icons:'fine',density:'normal',player:'immersive',...p}
 }
 const order=(a,keys)=>Array.isArray(a)&&a.length<=keys.length&&new Set(a).size===a.length&&a.every(k=>keys.includes(k));
 if(!order(p.sections,shopSections)||!order(p.shortcuts,Object.keys(shopButtons))||
    !order(p.navigation,['home','search','library','user'])||p.navigation.length!==4||
    !['classic','fine','bold'].includes(p.icons)||!['roomy','normal','tight'].includes(p.density)||
    !['ripple','turntable','green','round','frost','immersive','classic','vinyl','poster','disc','compact'].includes(p.player))return null;
 const {id,name,accent,version,sections,shortcuts,navigation,icons,density,player,format}=p;
 if(p.engine){
  const cover=p.engine.cover||migrateStyle(player);
  return {id,name,accent,version,sections,shortcuts,navigation,icons,density,player:cover==='dial'?'classic':cover,format,layout:'dynamic',engine:p.engine}
 }
 const layout=id==='prisma-glass'?'prisma':id==='orbita-chrome'?'orbit':id==='menta-coral'&&p.layout==='duo'?'duo':undefined;
 return {id,name,accent,version,sections,shortcuts,navigation,icons,density,player:layout?'classic':migrateStyle(player),format,layout}
}
let installedUI=[],shop={linked:false},shopList=[],shopTab='new',shopSelected='',shopBusy=false,shopError='',shopFilter='';
function restorePacks(){
 try{
  const raw=JSON.parse(localStorage.getItem('nb-installed')||'[]');
  if(!Array.isArray(raw))return [];
  const seen=new Set(),items=[];
  for(const record of raw.slice(0,60)){
   const current=readPack(record),old=readPack(record?.previous);
   const good=old&&old.id===record.id&&old.version<record.version?old:null;
   const pack=current||good;
   if(!pack||seen.has(pack.id))continue;
   if(current&&good)pack.previous=good;
   items.push(pack);seen.add(pack.id)
  }
  return items
 }catch{return []}
}
installedUI=restorePacks();
const isOrbit=p=>p?.id==='orbita-chrome';
const activePack=()=>installedUI.find(p=>db.interfaceMode==='pack:'+p.id);
function packNavigation(){
 const p=activePack();
 return (p?.navigation||Object.keys(nav)).map(k=>[k,p?.engine?.labels?.[k]||nav[k]])
}
function packHome(parts){
 if(NextUI.active())return NextUI.home(parts,NextUI.active());
 if(prismaOn())return prismaHome(parts);
 if(duoOn())return duoHome(parts);
 const p=activePack(),sections=[...new Set([...p.sections,...shopSections])];
 const shortcuts=p.shortcuts.map(k=>B(k,icon(shopButtons[k][0],false,17)+esc(shopButtons[k][1]),'choice line')).join('');
 return parts.board+parts.warning+(shortcuts?'<div class="choices shopShort">'+shortcuts+'</div>':'')+parts.emptyHome+sections.map(k=>parts[k]).join('')
}
function enginePoster(p,small){
 const e=p.engine||p.preview;
 if(!e||!['background','surface'].every(k=>typeof e[k]==='string'&&/^#[a-f0-9]{6}$/i.test(e[k])))return '';
 return '<span aria-hidden="true" class="nxPoster '+(small?'packDemo':'')+'" style="--a:'+p.accent+';--b:'+e.background+';--c:'+e.surface+'"><i></i><b>'+icon('prev',true,14)+icon('play',true,22)+icon('next',true,14)+'</b></span>'
}
function packPreview(p,large=false){
 if(p.engine&&p.id!=='prisma-glass'&&enginePoster(p,true))return enginePoster(p,true);
 if(p.id==='prisma-glass')return prismaPreview(true);
 if(isOrbit(p))return '<span class="packDemo orbitDemo"></span>';
 if(p.id==='menta-coral')return '<span class="packDemo duoDemo" style="--duo-djs:'+esc(duoArt())+'">'+(large?icon('disc',false,36):'')+'</span>';
 return '<span class="packDemo" style="--pack:'+p.accent+'">'+icon('grid',false,large?42:23)+'</span>'
}
function installedCards(){
 return installedUI.map(p=>B('applyPack',packPreview(p)+'<strong>'+esc(p.name)+'</strong><small>'+('Descargada · v'+p.version)+'</small>','layoutOption',p.id).replace('<button ','<button aria-pressed="'+(p===activePack())+'" ')).join('')
}
function presenceAction(){
 return shop.linked&&shop.rpc?action('storePresence','music','Mostrar música en Discord','',shop.presence?'Activado':'Desactivado'):''
}
function storeEntry(){
 return action('storeOpen','storeBag','Nextbox Store','',shop.linked?'@'+shop.username:'Vincular Discord')+
  presenceAction()
}
// Keep one previous version per updated pack. Persist the whole transaction in one write.
function saveInstalled(list){
 if(list.length>60)return toast('Elimina una interfaz antes de instalar otra.');
 try{localStorage.setItem('nb-installed',JSON.stringify(list));installedUI=list;return true}catch{toast('No hay espacio para guardar la interfaz.')}
}
function redrawPack(){
 dockLens.reset();barNode.replaceChildren();draw(true);if(!player.hidden)full();else syncSurface()
}
const discordMark='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M5 5l4-1 1 2h4l1-2 4 1q4 6 3 12l-5 3-2-2 2-1q-5 1.7-10 0l2 1-2 2-5-3Q1 11 5 5M7 12a1.7 2 0 1 0 3.4 0 1.7 2 0 1 0-3.4 0m6.6 0a1.7 2 0 1 0 3.4 0 1.7 2 0 1 0-3.4 0"/></svg>';
function discordButton(){return B('profileLogin',discordMark+'Continuar con Discord','primary shopDiscord')}
function profileIdentity(){
 if(!shop.linked)return '<div class="profile"><button class="avatar" data-do="avatar" aria-label="Cambiar foto">'+avatar()+'</button>'+title(trimmedName(),tr('Perfil local','Local profile'))+I('rename','edit','Editar nombre')+'</div>';
 return '<div class="discordHero">'+B('manageProfile',avatar()+'<i>'+discordMark+'</i>','accountPic','','Administrar cuenta')+
 '<strong>'+esc(trimmedName())+'</strong><small>'+icon('check',false,16)+' Discord vinculado</small></div>'
}
function presenceView(){
 const t=current();
 if(!shop.linked||!shop.presence||db.privateMode||!state.playing||state.live||!t)return '<small>'+(db.privateMode?'Sesión privada · actividad oculta':!shop.rpc?'La actividad de Discord no está disponible en este dispositivo.':!shop.presence?'Usa la cuenta abierta en la app de Discord del teléfono.':'Sin reproducción para compartir.')+'</small>';
 const ms=state.ms||0,d=state.dur||0;
 return '<small>Vista previa · Escuchando Nextbox</small><div class="line">'+artwork(t)+title(t.title,t.artist)+'</div><progress value="'+Math.max(0,Math.min(ms,d))+'" max="'+Math.max(1,d)+'"></progress><small>'+time(ms/1000)+' / '+time(d/1000)+'</small>'
}
function profileSocial(){
 const status=shop.rpc?B('storePresence','Mostrar lo que escucho<span class="switch '+(shop.presence?'on':'')+'"></span>','setting').replace('<button ','<button role="switch" aria-checked="'+!!shop.presence+'" '):'<strong>Actividad en Discord</strong>';
 return '<div class="accountArea">'+(shop.linked?'<div class="presencePane">'+status+'<div id="presenceView">'+presenceView()+'</div></div>':
 discordButton()+'<small>Conserva tu música local y usa el nombre y la foto de Discord para abrir la tienda.</small>')+
 B('storeOpen','<span class="shopLogo">'+icon('storeBag')+'</span>'+title('Nextbox Store',shop.linked?'Explora interfaces':'Requiere Discord')+icon('arrow',false,18),'line storeLink')+
 (shop.linked?action('manageProfile','accountEdit','Administrar cuenta'):'')+'</div>'
}
let savedThemes=[];
try{savedThemes=JSON.parse(localStorage.getItem('nb-wishes')||'[]').filter(shopId).slice(-100)}catch{}
const packHere=id=>installedUI.find(p=>p.id===id);
const needsNewApp=p=>p&&((p.minCode!=null&&(!Number.isSafeInteger(p.minCode)||p.minCode>(shop.appCode||54)))||
 (p.minEngine!=null&&(!Number.isSafeInteger(p.minEngine)||p.minEngine>2)));
const localStatus=p=>needsNewApp(p)?'Requiere actualizar Nextbox':!packHere(p.id)?'Instalar':packHere(p.id).version<p.version?'Actualizar':activePack()?.id===p.id?'En uso':'Aplicar';
function wishlist(p){
 const saved=savedThemes.includes(p.id);
 return B('wish','<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="'+(saved?'currentColor':'none')+'"><path d="M6 3h12v18l-6-4-6 4Z"/></svg>','wish'+(saved?' saved':''),p.id,saved?'Quitar de guardadas':'Guardar interfaz')
}
function storeVisual(p){
 if(p.id!=='prisma-glass'&&enginePoster(p,false))return enginePoster(p,false);
 if(p.id==='prisma-glass')return prismaPreview(false);
 if(isOrbit(p))return '<span class="orbitDemo orbitPoster"></span>';
 if(p.id==='menta-coral')return '<span class="duoPoster"></span>';
 return '<span class="packArt" style="--shopColor:'+p.accent+'">'+artwork(current()||db.history[0])+'<i></i><b>'+icon('prev',true,14)+icon('play',true,18)+icon('next',true,14)+'</b></span>'
}
function packFeatures(p){
 if(p.id!=='menta-coral')return '';
 return '<div class="shopTraits">'+[['disc','Vinilo','Carátulas'],['bars','Ondas','Progreso'],['heart','Menta y Coral','Controles']].map(([i,v,k])=>'<div>'+icon(i,false,23)+'<small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>'
}
function shopRows(){
 const list=(shopTab==='installed'?installedUI.map(x=>shopList.find(t=>t.id===x.id)||x):shopList)
 .filter(p=>shopTab!=='saved'||savedThemes.includes(p.id)).filter(p=>p.name.toLowerCase().includes(shopFilter.toLowerCase().trim()));
 if(!list.length)return '<p class="sub">'+(shopFilter?'Sin resultados':shopTab==='installed'?'Todavía no has instalado interfaces.':shopTab==='saved'?'Guarda una interfaz con el marcador para volver a verla aquí.':'Aún no hay interfaces publicadas.')+'</p>';
 let top='';
 if(shopTab==='new'&&!shopFilter){
  const p=list.shift();
  top='<article class="featurePack">'+B('storeDetail','<span><small>DESTACADA</small><strong>'+esc(p.name)+'</strong><b>Ver interfaz '+icon('arrow',false,16)+'</b></span>'+storeVisual(p),'shopItem shopPoster',p.id)+wishlist(p)+'</article>';
  if(!list.length)top+='<div class="soloPack"><div class="line"><h3 class="grow">En esta interfaz</h3><small>v'+p.version+'</small></div><p>'+esc(p.description||'')+'</p>'+packFeatures(p)+'</div>';
  else top+=section('Novedades')
 }
 return top+'<div class="shopGrid">'+list.map(p=>'<article>'+B('storeDetail',storeVisual(p)+'<strong>'+esc(p.name)+'</strong><small>'+localStatus(p)+' · v'+p.version+'</small>','shopItem',p.id)+wishlist(p)+'</article>').join('')+'</div>'
}
function shopTop(back){
 return '<div class="shopTop line">'+I(back,'back','Volver')+'<h2 class="grow">Nextbox Store</h2>'+(shop.linked?I('storeOpen','sync','Actualizar catálogo')+B('manageProfile',avatar(),'shopAvatar','','Administrar cuenta'):'')+'</div>'
}
function shopPlayer(){
 const t=current();
 return !t||!shop.linked?'':'<div class="line shopPlaying">'+B('shopNow',artwork(t)+title(t.title,t.artist),'line grow')+I('toggle',state.play?'pause':'play',state.play?'Pausar':'Reproducir')+I('next','next','Siguiente')+'</div>'
}
let lastPreview='';
function updateStorePreview(t){
 const key=[t?.id,state.play,state.playing,shop.presence,db.privateMode].join('|');
 if(dialog==='store'&&$('#shopMusic')&&lastPreview!==key)$('#shopMusic').innerHTML=shopPlayer();
 if($('#presenceView')){
  const h=$('#presenceView');
  if(lastPreview!==key)h.innerHTML=presenceView();
  else if(h.querySelector('progress')){
   const p=h.querySelector('progress');p.max=Math.max(1,state.dur||0);p.value=state.ms||0;
   h.lastElementChild.textContent=time((state.ms||0)/1000)+' / '+time((state.dur||0)/1000)
  }
 }
 lastPreview=key
}
function storeView(){
 const error=shopError?'<p class="shopError" role="status">'+esc(shopError)+'</p>':'';
 if(!shop.linked)return show('store','Nextbox Store',shopTop('close')+'<div class="shopLock">'+mascot('curious')+'<h2>Desbloquea la tienda</h2><p>Vincula Discord para ver y descargar interfaces.</p>'+B('storeLogin',discordMark+'Vincular Discord','primary shopDiscord')+error+'<small>Usamos tu nombre, foto e identificador de Discord. Compartir tu música es opcional.</small></div>');
 show('store','Nextbox Store',shopTop('close')+
  '<div class="field">'+icon('search')+'<input id="shopQuery" placeholder="Buscar interfaces" aria-label="Buscar interfaces" value="'+esc(shopFilter)+'"></div>'+
  '<div class="shopTabs">'+[['new','Descubrir'],['installed','Instaladas'],['saved','Guardadas']].map(([id,label])=>B('storeTab',label,shopTab===id?'selected':'',id)).join('')+'</div>'+error+
  '<div id="shopRows">'+(shopBusy&&!shopList.length?'Consultando catálogo…':shopRows())+'</div><div id="shopMusic">'+shopPlayer()+'</div>')
}
function storeEvent(v){
 if(v.type==='pack'){
  shopBusy=false;
  if(!shop.linked||dialog!=='shopDetail'||v.id!==shopSelected)return;
  const p=readPack(v.pack),entry=shopList.find(x=>x.id===v.id);
  if(needsNewApp(v.pack)||needsNewApp(entry)){
   shopActions.storeDetail(v.id);return toast('Actualiza Nextbox para usar esta interfaz.')
  }
  if(!p||!entry||p.version<=(packHere(v.id)?.version||0)||p.id!==v.id||p.version!==entry?.version||p.name!==entry.name||p.accent!==entry.accent){shopActions.storeDetail(v.id);return toast('Paquete inválido. Actualiza el catálogo.')}
  const previous=packHere(p.id);
  if(previous){const {previous:discard,...snapshot}=previous;p.previous=snapshot}
  if(!saveInstalled([p,...installedUI.filter(x=>x.id!==p.id)]))return shopActions.storeDetail(v.id);
  if(activePack()?.id===p.id||Object.values(db.playerKit||{}).includes('pack:'+p.id))redrawPack();
  looks('app');toast('Interfaz instalada. Puedes elegirla en Apariencia.');return
 }
 const prior=shop.linked,identity=[prior,shop.username,shop.displayName,shop.avatarUrl,shop.rpc,shop.presence].join('|');
 shop=v;shopBusy=false;shopError=v.error||'';
 if(!v.linked){shopList=[];shopFilter='';shopSelected='';shopTab='new'}
 if(identity!==[shop.linked,shop.username,shop.displayName,shop.avatarUrl,shop.rpc,shop.presence].join('|')){
  if(!shop.linked&&dialog==='account')close();
  if(v.linked&&!db.started&&!tasteDraft){close();chooseArtists()}
  else if(db.started&&!tasteDraft&&!page()&&(tab==='user'||tab==='home'))draw()
 }
 if(shopError&&dialog!=='store'&&dialog!=='shopDetail')toast(shopError);
 if(v.profileLogin){syncDiscord(current());return}
 if(v.linked&&Array.isArray(v.items)){
  const updated=v.items.filter(shopMeta).slice(0,100);
  const same=JSON.stringify(updated)===JSON.stringify(shopList);
  shopList=updated;
  if(prior&&dialog==='store'&&document.getElementById('shopRows')?.querySelector('.shopItem')&&!shopError){
   if(!same)$('#shopRows').innerHTML=shopRows();
   return
  }
 }
 if(v.openStore||v.linked&&!prior&&dialog==='store'&&!v.items&&!v.error)return shopActions.storeOpen();
 if(dialog==='store'||dialog==='shopDetail'&&(!shop.linked||shopError))storeView();
 if(dialog==='looks'&&lookArea==='app')looks('app');
 syncDiscord(current())
}
// The native player owns publication, even when Android pauses the WebView.
function syncDiscord(t){updateStorePreview(t)}
const shopActions={
 useDiscord(){if(shop.linked)chooseArtists()},
 profileLogin(){send('store',{op:'login',profile:true})},
 manageProfile(){
  if(!shop.linked)return;
  show('account','Administrar cuenta',profileIdentity()+'<p class="sub">Al desvincular volverás a tu perfil local. Tus canciones y listas seguirán en el teléfono.</p>'+action('storeUnlink','unlink','Desvincular Discord')+action('close','back','Volver'))
 },
 shopBack:storeView,
 shopNow(){close();full()},
 wish(id){
  if(!shop.linked||!shopId(id))return;
  const next=savedThemes.includes(id)?savedThemes.filter(k=>k!==id):[...savedThemes,id].slice(-100);
  try{localStorage.setItem('nb-wishes',JSON.stringify(next));savedThemes=next}catch{return toast('No se pudo guardar la interfaz.')}
  if(dialog==='shopDetail')shopActions.storeDetail(id);
  else if($('#shopRows'))$('#shopRows').innerHTML=shopRows()
 },

 storeOpen(){shopTab='new';shopBusy=true;shopFilter='';shopError='';storeView();send('store',{op:'catalog'})},
 storeLogin(){send('store',{op:'login'})},
 storePresence(){if(!shop.rpc)return toast('Actividad no disponible en este dispositivo.');send('store',{op:'presence',enabled:!shop.presence})},
 storeUnlink(){send('store',{op:'unlink'})},
 storeTab(tab){shopTab=tab;storeView();sheet.scrollTop=0},
 storeDetail(id){
  if(!shop.linked)return;
  const p=shopList.find(x=>x.id===id),local=installedUI.find(x=>x.id===id);
  if(!p&&!local)return;
  shopSelected=id;
  const item=p||local;
  show('shopDetail',item.name,shopTop('shopBack')+'<div class="packSheet">'+storeVisual(item)+wishlist(item)+'</div><h2>'+esc(item.name)+'</h2><small>Versión '+item.version+'</small>'+
   '<p>'+esc(String(p?.description||'').slice(0,320))+'</p>'+packFeatures(item)+
   (needsNewApp(p)?'<p>Actualiza Nextbox para instalar esta versión del diseño.</p>':p&&(!local||local.version<p.version)?primary('storeInstall','download',local?'Actualizar':'Instalar',id):'')+
   (local?.previous?action('undoPack','back','Volver a la versión '+local.previous.version,id):'')+
   (local?action('applyPack','check','Aplicar',id)+action('removePack','trash','Desinstalar',id):''))
 },
 storeInstall(id){if(needsNewApp(shopList.find(x=>x.id===id)))return;if(shop.linked&&shopSelected===id&&dialog==='shopDetail'&&!shopBusy){shopBusy=true;const btn=sheet.querySelector('[data-do=storeInstall]');if(btn){btn.disabled=true;btn.textContent='Instalando…'}send('store',{op:'install',id})}},
 applyPack(id){if(installedUI.some(p=>p.id===id)&&changeInterface('pack:'+id)){redrawPack();looks('app')}},
 undoPack(id){
  const old=packHere(id)?.previous;
  if(!old||!saveInstalled(installedUI.map(x=>x.id===id?old:x)))return;
  redrawPack();shopActions.storeDetail(id);toast('Versión anterior restaurada')
 },
 removePack(id){
  if(activePack()?.id===id&&!changeInterface('glass'))return;
  if(saveInstalled(installedUI.filter(p=>p.id!==id))){
   for(const key of Object.keys(db.playerKit||{}))if(db.playerKit[key]==='pack:'+id)delete db.playerKit[key];
   save();redrawPack();storeView()
  }
 }
};
document.addEventListener('input',e=>{if(shop.linked&&e.target.id==='shopQuery'){shopFilter=e.target.value;$('#shopRows').innerHTML=shopRows()}});

// Only refresh a visible, unlocked store. Keep search and scroll state intact.
setInterval(()=>{
 if(foreground&&!document.hidden&&dialog==='store'&&shop.linked&&!shopBusy&&!shopFilter&&document.activeElement?.id!=='shopQuery'){
  shopBusy=true;send('store',{op:'catalog'})
 }
},60000);
