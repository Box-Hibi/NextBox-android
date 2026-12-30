'use strict';
const shopSections=['old','discover','picks','clips','shelves','more','genresGrid'];
const shopButtons={explore:['explore','Explora'],openWorld:['disc','Radio mundo'],pcOpen:['custom','PC'],inbox:['grid','Avisos'],looks:['tune','Apariencia'],dj:['music','DJ Hibi']};
const shopId=id=>typeof id==='string'&&/^[a-z0-9_-]{1,40}$/.test(id);
const shopMeta=p=>shopId(p?.id)&&typeof p.name==='string'&&p.name.trim().length>0&&p.name.length<=55&&Number.isSafeInteger(p.version)&&p.version>0&&typeof p.accent==='string'&&/^#[a-f0-9]{6}$/i.test(p.accent);
function readPack(p){
 const order=(a,keys)=>Array.isArray(a)&&a.length<=keys.length&&new Set(a).size===a.length&&a.every(k=>keys.includes(k));
 if(!shopMeta(p)||p.format!=='nextui-1'||!order(p.sections,shopSections)||!order(p.shortcuts,Object.keys(shopButtons))||
    !order(p.navigation,['home','search','library','user'])||p.navigation.length!==4||
    !['classic','fine','bold'].includes(p.icons)||!['roomy','normal','tight'].includes(p.density)||
    !['ripple','turntable','green','round','frost','immersive','classic','vinyl','poster','disc','compact'].includes(p.player))return null;
 const {id,name,accent,version,sections,shortcuts,navigation,icons,density,player,format}=p;
 const layout=id==='menta-coral'&&p.layout==='duo'?'duo':undefined;
 return {id,name,accent,version,sections,shortcuts,navigation,icons,density,player,format,layout}
}
let installedUI=[],shop={linked:false},shopList=[],shopTab='new',shopSelected='',shopBusy=false,shopError='',shopFilter='',presenceKey='';
try{installedUI=JSON.parse(localStorage.getItem('nb-installed')||'[]').slice(0,60).map(readPack).filter(Boolean)}catch{}
const activePack=()=>installedUI.find(p=>db.interfaceMode==='pack:'+p.id);
function packNavigation(){return (activePack()?.navigation||Object.keys(nav)).map(k=>[k,nav[k]])}
function packHome(parts){
 if(duoOn())return duoHome(parts);
 const p=activePack(),sections=[...new Set([...p.sections,...shopSections])];
 const shortcuts=p.shortcuts.map(k=>B(k,icon(shopButtons[k][0],false,17)+esc(shopButtons[k][1]),'choice line')).join('');
 return parts.board+parts.warning+(shortcuts?'<div class="choices shopShort">'+shortcuts+'</div>':'')+parts.emptyHome+sections.map(k=>parts[k]).join('')
}
function packPreview(p,large=false){
 if(p.id==='menta-coral')return '<span class="packDemo duoDemo" style="--duo-djs:'+esc(duoArt())+'">'+(large?icon('disc',false,36):'')+'</span>';
 return '<span class="packDemo" style="--pack:'+p.accent+'">'+icon('grid',false,large?42:23)+'</span>'
}
function installedCards(){
 return installedUI.map(p=>B('applyPack',packPreview(p)+'<strong>'+esc(p.name)+'</strong><small>Descargada · v'+p.version+'</small>','layoutOption',p.id).replace('<button ','<button aria-pressed="'+(p===activePack())+'" ')).join('')
}
function presenceAction(){
 return shop.linked&&shop.rpc?action('storePresence','music','Mostrar música en Discord','',shop.presence?'Activado':'Desactivado'):''
}
function storeEntry(){
 return action('storeOpen','grid','Nextbox Store','',shop.linked?'@'+shop.username:'Vincular Discord')+
  presenceAction()
}
function saveInstalled(list){
 if(list.length>60)return toast('Elimina una interfaz antes de instalar otra.');
 try{localStorage.setItem('nb-installed',JSON.stringify(list));installedUI=list;return true}catch{toast('No hay espacio para guardar la interfaz.')}
}
function redrawPack(){
 dockLens.reset();barNode.replaceChildren();draw(true);if(!player.hidden)full();else syncSurface()
}
function shopRows(){
 const list=(shopTab==='installed'?installedUI:shopList).filter(p=>p.name.toLowerCase().includes(shopFilter.toLowerCase()));
 if(shopTab==='popular')list.sort((a,b)=>(+b.popularity||0)-(+a.popularity||0));
 return list.map(p=>{
  const local=installedUI.find(t=>t.id===p.id);
  return B('storeDetail',packPreview(p)+title(p.name,local?(local.version<p.version?'Actualizar':'Instalada'):'Versión '+p.version)+icon('arrow'),'action shopItem',p.id)
 }).join('')||'<p class="sub">'+(shopFilter?'Sin resultados':shopTab==='installed'?'Todavía no has instalado interfaces.':'Aún no hay interfaces publicadas.')+'</p>'
}
function storeView(){
 const error=shopError?'<p role="status">'+esc(shopError)+'</p>':'';
 if(!shop.linked)return show('store','Nextbox Store','<div class="shopLock">'+mascot('curious')+'<h2>Desbloquea la tienda</h2><p>Vincula Discord para ver y descargar interfaces.</p>'+B('storeLogin','Vincular Discord','primary shopDiscord')+error+'<small>Nextbox usa tu nombre e identificador de Discord. Vincular la cuenta no publica lo que escuchas.</small></div>');
 show('store','Nextbox Store','<div class="line">'+title('@'+shop.username,'Discord conectado')+I('storeOpen','sync','Actualizar catálogo')+'</div>'+
  '<div class="field">'+icon('search')+'<input id="shopQuery" placeholder="Buscar interfaces" value="'+esc(shopFilter)+'"></div>'+
  '<div class="choices">'+[['new','Nuevas'],['popular','Populares'],['installed','Instaladas']].map(([id,label])=>choice('storeTab',label,id,id===shopTab)).join('')+'</div>'+error+
  '<div id="shopRows">'+(shopBusy?'Consultando catálogo…':shopRows())+'</div>'+
  presenceAction()+
  action('storeUnlink','minus','Desvincular Discord'))
}
function storeEvent(v){
 if(v.type==='pack'){
  shopBusy=false;
  if(!shop.linked||dialog!=='shopDetail'||v.id!==shopSelected)return;
  const p=readPack(v.pack),entry=shopList.find(x=>x.id===v.id);
  if(!p||p.id!==v.id||p.version!==entry?.version||p.name!==entry.name||p.accent!==entry.accent)return toast('Paquete inválido. Actualiza el catálogo.');
  if(!saveInstalled([p,...installedUI.filter(x=>x.id!==p.id)]))return;
  if(activePack()?.id===p.id)redrawPack();
  looks('app');toast('Interfaz instalada. Puedes elegirla en Apariencia.');return
 }
 const prior=shop.linked;
 shop=v;shopBusy=false;shopError=v.error||'';
 if(!v.linked){shopList=[];shopFilter='';shopSelected='';shopTab='new'}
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
function syncDiscord(t){
 if(!shop.linked||!shop.rpc||!shop.presence){presenceKey='';return}
 const playing=!db.privateMode&&state.playing&&t&&!state.live;
 const start=Date.now()-Math.max(0,state.ms||0);
 const key=playing?t.id+'|'+Math.round(start/5000)+'|'+state.dur:'paused';
 if(key===presenceKey)return;
 presenceKey=key;
 send('store',playing?{op:'activity',title:t.title,artist:t.artist,start,duration:state.dur||0}:{op:'clear'})
}
const shopActions={
 storeOpen(){shopBusy=true;shopFilter='';shopError='';storeView();send('store',{op:'catalog'})},
 storeLogin(){send('store',{op:'login'})},
 storePresence(){if(!shop.rpc)return toast('Discord Rich Presence aún no está configurado.');send('store',{op:'presence',enabled:!shop.presence})},
 storeUnlink(){send('store',{op:'unlink'})},
 storeTab(tab){shopTab=tab;storeView()},
 storeDetail(id){
  if(!shop.linked)return;
  const p=shopList.find(x=>x.id===id),local=installedUI.find(x=>x.id===id);
  if(!p&&!local)return;
  shopSelected=id;
  show('shopDetail',(p||local).name,packPreview(p||local,true)+
   '<p>'+esc(String(p?.description||'').slice(0,320))+'</p>'+
   (p&&(!local||local.version<p.version)?primary('storeInstall','download',local?'Actualizar':'Instalar',id):'')+
   (local?action('applyPack','check','Aplicar',id)+action('removePack','trash','Desinstalar',id):''))
 },
 storeInstall(id){if(shop.linked&&shopSelected===id&&dialog==='shopDetail'&&!shopBusy){shopBusy=true;send('store',{op:'install',id})}},
 applyPack(id){if(installedUI.some(p=>p.id===id)&&commitField('interfaceMode','pack:'+id)){redrawPack();looks('app')}},
 removePack(id){
  if(activePack()?.id===id&&!commitField('interfaceMode','glass'))return;
  if(saveInstalled(installedUI.filter(p=>p.id!==id))){redrawPack();storeView()}
 }
};
document.addEventListener('input',e=>{if(shop.linked&&e.target.id==='shopQuery'){shopFilter=e.target.value;$('#shopRows').innerHTML=shopRows()}});

// Only refresh a visible, unlocked store. Keep search and scroll state intact.
setInterval(()=>{
 if(foreground&&!document.hidden&&dialog==='store'&&shop.linked&&!shopBusy&&!shopFilter&&document.activeElement?.id!=='shopQuery'){
  shopBusy=true;send('store',{op:'catalog'})
 }
},60000);
