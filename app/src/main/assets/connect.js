'use strict';
// Credentials stay in the Android client. No PC state enters the mobile library.
let pcLink={status:'idle'},pcNow={},pcResults=[],pcRequest=0,pcQuery=0,pcWaiting=0,pcTimer,pcSearchTimer,pcList=null;
const pcOnline=()=>pcLink.status==='online';
const pcSend=(type,args={})=>{
 if(!pcOnline()){toast('Conecta tu PC primero.');return}
 const id=++pcRequest;
 send('pc',{action:'send',message:{type,id,...args}});
 return id
};
function pcName(){return pcLink.name||'PC'}
let nearbyPCs=[],pcDiscovering=false;
function nearbyRows(){
 const el=$('#nearbyPCs');if(!el)return;
 el.innerHTML=nearbyPCs.map((p,i)=>action('pcNearby','monitorMusic',p.name,String(i),p.ip+':'+p.port+(pcLink.paired?' · Reconectar':' · Introducir código'))).join('')+
 '<p class="sub">'+(pcDiscovering?'Buscando equipos en tu red…':nearbyPCs.length?'Comprueba el nombre en Windows.':'Sin anuncios de Nextbox. También puedes usar el QR.')+'</p>'
}
function discoverPCs(){
 nearbyPCs=[];pcDiscovering=true;nearbyRows();send('pc',{action:'discover'})
}
function pcPanel(){
 const messages={
 badcode:'El código no coincide. Verifica los seis dígitos en Windows.',
 expired:'El código ha caducado. Pulsa Renovar QR en la PC e inténtalo de nuevo.',
 limit:'Se alcanzó el límite de intentos. Genera un código nuevo en la PC.',
 scanning:'Lee el QR que acabas de generar en tu PC.',
 reading:'Leyendo el QR en el teléfono…',
 approval:'Comprueba la dirección y la huella en la PC. Si coinciden, pulsa Permitir en la PC antes de 35 segundos.',
 interrupted:'Se interrumpió la vinculación. Genera un QR nuevo y deja abierta esta pantalla.',
 image:'No se pudo leer la imagen. Elige una captura nítida con el QR completo de tu propia PC.',
 scanner:'No se pudo abrir el lector. Prueba con una imagen local del QR.',
 idle:'Abre Nextbox Connect en la PC. Conecta ambos dispositivos a la misma red y escanea el QR o introduce el código de seis dígitos.',connecting:'Conectando con la PC…',offline:'No se encontró la PC. Usa la misma red local y revisa la dirección elegida en Nextbox Connect.',denied:pcLink.pairing?'La PC rechazó la solicitud o venció el QR. Genera uno nuevo y aprueba el acceso en la PC.':'La PC rechazó la sesión guardada. Cierra otras sesiones y vuelve a vincular.',certificate:'La identidad no coincide. No se envió la clave. Comprueba la dirección y la huella en tu PC antes de volver a vincular.',clock:'Certificado fuera de vigencia. Revisa la fecha y hora de ambos equipos.',address:'El certificado no corresponde a esta dirección. Revisa la red elegida en la PC.',tls:'No se pudo establecer la conexión segura. Revisa la red privada elegida en Windows y el puerto de Nextbox. Si usas VPN, prueba sin ella.',invalid:'El código o la respuesta de la PC no es compatible.',timeout:'La PC no respondió a tiempo. Verifica la red y que Nextbox Connect esté abierto.'};
 const control=(cmd,key,label)=>B('pcControl',icon(key,false,26),'icon',cmd,label);
 const detail=pcLink.endpoint&&pcLink.fingerprint?'<div class="pcEndpoint"><b>'+esc(pcLink.endpoint)+'</b><span>Huella esperada · '+esc(pcLink.fingerprint)+'</span></div>':'';
 const busy=['scanning','reading','approval','connecting'].includes(pcLink.status);
 const live='<div class="pcStatus">'+icon('monitorMusic')+esc('Conectado a '+pcName())+'</div>'+
 '<div id="pcArt"></div><h3 id="pcTitle"></h3><p id="pcArtist"></p>'+
 '<input type="range" id="pcSeek" min="0" max="1000" aria-label="Posición en PC"><div class="meta"><span id="pcPos"></span><span id="pcDuration"></span></div>'+
 '<div class="pcControls">'+control('shuffle','shuffle','Aleatorio')+control('previous','prev','Anterior')+control('toggle','play','Reproducir')+control('next','next','Siguiente')+control('repeat','repeat','Repetición')+'</div>'+
 '<label class="line pcVolume">Volumen<input type="range" id="pcVolume" min="0" max="100"><span></span></label>'+
 action('pcSearch','search','Buscar en PC')+action('pcQueue','queue','Cola de la PC');
 show('connect','Nextbox Connect',(pcOnline()?live:'<p class="sub" role="status">'+esc(messages[pcLink.status]||messages.offline)+'</p>'+detail)+
 (!pcOnline()&&pcLink.paired&&!busy?action('pcRetry','sync','Volver a conectar','',pcName()):'')+
 (!pcOnline()&&!busy?action('pcCode','monitorMusic','Vincular con código','','Usa la IP de la PC y los seis dígitos')+action('pcDiscover','search','Buscar equipos cercanos')+'<div id="nearbyPCs" aria-live="polite"></div>'+
 (pcLink.paired?'<div class="field"><input id="pcAddress" maxlength="15" placeholder="IP de tu PC vinculada" aria-label="IP local">'+I('pcAddressGo','arrow','Reconectar por IP')+'</div>':''):'')+
 (busy?'':action('pcScan','qrScan',pcLink.paired?'Vincular otra PC por QR':'Vincular por QR')+
 action('pcScanFile','custom','Leer QR desde una imagen','','Solo de tu PC · No compartas el QR'))+
 (pcLink.paired?action('pcForget','unlink','Desvincular PC'):''));
 if(pcOnline())paintPc();else if(pcDiscovering||nearbyPCs.length)nearbyRows()
}
function paintPc(){
 const s=pcNow;
 if(dialog!=='connect'||!$('#pcTitle'))return;
 $('#pcTitle').textContent=s.title||'Sin reproducción';
 $('#pcArtist').textContent=s.artist||'';
 const art=$('#pcArt'),cover=typeof s.cover==='string'&&/^https:\/\/([a-z0-9-]+\.)+(ytimg\.com|googleusercontent\.com|ggpht\.com|sndcdn\.com|bcbits\.com)\//i.test(s.cover)&&s.cover.length<1500?s.cover:'';
 if(art.dataset.cover!==cover){art.dataset.cover=cover;art.innerHTML=cover?artwork({cover},false):icon('music',false,60)}
 const play=sheet.querySelector('[data-a=toggle]');
 if(play.dataset.state!==String(!!s.playing)){
  play.dataset.state=String(!!s.playing);play.innerHTML=icon(s.playing?'pause':'play',true,24);
  play.setAttribute('aria-label',s.playing?'Pausar':'Reproducir')
 }
 for(const cmd of ['repeat','shuffle'])sheet.querySelector('[data-a='+cmd+']').setAttribute('aria-pressed',String(!!s[cmd]));
 const seek=$('#pcSeek'),vol=$('#pcVolume');
 seek.disabled=!(s.durationMs>0);
 if(!seek.matches(':active'))seek.value=seek.disabled?0:1000*s.positionMs/s.durationMs;
 if(!vol.matches(':active'))vol.value=s.volume??0;
 for(const el of [seek,vol])pcRange(el);
 $('#pcDuration').textContent=time(s.durationMs/1000)
}
function pcRange(el){
 el.style.setProperty('--progress',100*el.value/el.max+'%');
 if(el.id==='pcSeek')$('#pcPos').textContent=time(el.value*(+pcNow.durationMs||0)/1000000);
 else el.nextElementSibling.textContent=el.value+'%'
}
function pcSearch(){
 show('pcSearch','Buscar en PC','<div class="field"><input type="search" id="pcQuery" placeholder="Canción o artista" maxlength="180" enterkeyhint="search" aria-label="Buscar en PC">'+I('pcSubmit','search','Buscar')+'</div><div id="pcResults" aria-live="polite"></div>');
 $('#pcQuery').focus()
}
function pcEvent(m){
 if(m.type==='scanDone'){pcDiscovering=false;nearbyRows();return}
 if(m.type==='nearby'){
  if(pcDiscovering&&nearbyPCs.length<16&&!nearbyPCs.some(p=>p.ip===m.ip&&p.port===m.port)){
   nearbyPCs.push({...m,name:String(m.name).slice(0,60)});nearbyRows()
  }
  return
 }
 if(m.type==='connection'){
  pcLink=m;
  if(!pcOnline()){
   pcNow={};pcResults=[];pcQuery=0;pcWaiting=0;clearTimeout(pcTimer);clearTimeout(pcSearchTimer)
  }
  if(dialog==='connect'||(!pcOnline()&&['pcSearch','pcQueue'].includes(dialog)))pcPanel();
  if(dialog==='shareList')pcListPanel();
  return
 }
 if(!pcOnline())return;
 if(m.type==='state'){
  pcNow=m;paintPc();
  if(dialog==='pcQueue')paintPcQueue();
 }
 if(m.type==='results'&&dialog==='pcSearch'&&m.id===pcQuery){
  clearTimeout(pcSearchTimer);
  pcResults=(Array.isArray(m.items)?m.items:[]).filter(t=>typeof t?.key==='string'&&t.key.length<=512).slice(0,40);
  $('#pcResults').innerHTML=pcResults.map((t,i)=>action('pcResult','play',String(t.title||'Canción'),i,String(t.artist||''))).join('')||empty('search','Sin resultados')
 }
 if(m.type==='error'){
  if(m.id===pcQuery&&dialog==='pcSearch'){clearTimeout(pcSearchTimer);$('#pcResults').textContent='No se pudo buscar. Intenta otra vez.'}
  toast('La PC no pudo completar la acción.')
 }
 if(pcWaiting&&m.id===pcWaiting&&['ack','error'].includes(m.type)){
  clearTimeout(pcTimer);pcWaiting=0;
  if(m.type==='ack')toast('La PC confirmó la operación.');
  if(dialog==='shareList')pcListPanel()
 }
}
function paintPcQueue(){
 const items=Array.isArray(pcNow.queue)?pcNow.queue:[];
 const html=items.slice(0,100).map((t,i)=>'<div class="line pcRow">'+(i+1)+title(t?.title||'Canción',t?.artist||'')+'</div>').join('')||empty('queue','Cola vacía');
 if($('#pcRows').dataset.value!==html){$('#pcRows').innerHTML=html;$('#pcRows').dataset.value=html}
}
function pcListPanel(){
 const pl=pcList;if(!pl)return;
 const count=pl.tracks.length,publicCount=pl.tracks.filter(t=>exportTrack(t)).length;
 const remote=pcOnline()?'<h3>'+esc(pcName())+'</h3>'+(pcWaiting?'<p role="status">Esperando confirmación…</p>':
  action('pcListSend','play','Reproducir en PC','playList','Sin guardar la lista')+
  action('pcListSend','download','Enviar a PC','saveList','Guardar en su biblioteca')+
  action('pcListSend','queue','Añadir a la cola','enqueue','Al final de la cola de la PC')):
  action('pcOpen','monitorMusic','Nextbox Connect','','Vincular una PC');
 show('shareList','Compartir playlist','<div class="line pcListHead">'+mosaic(pl.tracks)+title(pl.name,count+' canciones')+'</div>'+
  (count>publicCount?'<p class="sub">Se omiten '+(count-publicCount)+' pistas locales o sin enlace público.</p>':'')+
  remote+'<h3>Otras opciones</h3>'+action('pcListCard','share','Compartir tarjeta o enlace')+(shortLinks?action('pcShort','link','Crear enlace corto'):'')+
  action('pcListFile','upload','Exportar archivo .nextbox')+action('openJson','download','Importar playlist'))
}
function pcTransfer(type,pl){
 if(pcWaiting||!pcOnline()||!pl||!['playList','saveList','enqueue'].includes(type))return;
 const data={format:'nyx-playlist-1',name:String(pl.name).slice(0,100),tracks:pl.tracks.map(exportTrack).filter(Boolean)};
 if(!data.tracks.length)return toast('Solo puedes enviar canciones con enlace público.');
 if(!fitsShare(data))return toast('La lista supera el límite. Expórtala por partes.');
 pcWaiting=pcSend(type,{data});
 pcTimer=setTimeout(()=>{if(pcWaiting){pcWaiting=0;toast('Sin confirmación. Revisa la PC antes de repetir.');if(dialog==='shareList')pcListPanel()}},15000);
 if(dialog==='shareList')pcListPanel();else pcPanel()
}
const pcActions={
 pcOpen(){pcPanel();if($('#nearbyPCs'))discoverPCs()},
 pcCode:()=>send('pc',{action:'pairCode'}),
 pcDiscover:discoverPCs,
 pcNearby(i){
  const p=nearbyPCs[+i];if(!p)return;
  if(!pcLink.paired)return send('pc',{action:'pairCode',ip:p.ip});
  send('pc',{action:'atAddress',ip:p.ip,port:p.port})
 },
 pcAddressGo(){
  const ip=$('#pcAddress')?.value.trim();
  if(!ip||!/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip)||ip.split('.').some(n=>+n>255))return toast('Revisa la dirección IPv4.');
  send('pc',{action:'atAddress',ip})
 },
 pcScanFile:()=>send('pc',{action:'scanFile'}),pcScan:()=>send('pc',{action:'scan'}),pcRetry:()=>send('pc',{action:'retry'}),
 pcForget:()=>send('pc',{action:'forget'}),pcSearch,
 pcControl(cmd){
  if(cmd==='toggle')return pcSend(pcNow.playing?'pause':'play');
  if(['shuffle','repeat'].includes(cmd))return pcSend(cmd,{enabled:!pcNow[cmd]});
  if(['previous','next'].includes(cmd))pcSend(cmd)
 },
 pcQueue(){show('pcQueue','Cola de la PC','<div id="pcRows"></div>');paintPcQueue();pcSend('state')},
 pcSubmit(){
  const query=$('#pcQuery').value.trim();if(!query)return;
  $('#pcQuery').blur();pcQuery=pcSend('search',{query});$('#pcResults').textContent='Buscando…';
  clearTimeout(pcSearchTimer);pcSearchTimer=setTimeout(()=>{if(dialog==='pcSearch')$('#pcResults').textContent='La búsqueda tardó demasiado. Vuelve a intentarlo.'},15000)
 },
 pcResult(i){const item=pcResults[+i];if(item){pcSend('playResult',{key:item.key});pcPanel()}},
 pcSong(){if(!pcOnline())return pcPanel();pcTransfer('playList',{name:modalSong.title,tracks:[modalSong]})},
 pcListSend(type){pcTransfer(type,pcList)},
 pcShort(){
  sharedSelection={format:'nyx-playlist-1',name:pcList.name,tracks:pcList.tracks.map(exportTrack).filter(Boolean)};
  if(!fitsShare(sharedSelection))return toast('Usa un archivo .nextbox para esta selección.');
  commands.shortConfirm()
 },
 pcListCard(){packPlaylist(pcList.name,pcList.tracks,pcList)},
 pcListFile(){sharedSelection={format:'nyx-playlist-1',name:pcList.name,tracks:pcList.tracks.map(exportTrack).filter(Boolean)};shareJson(true)},
 nextboxFile(){shareJson(true)}
};
document.addEventListener('keydown',e=>{if(e.target.id==='pcQuery'&&e.key==='Enter'&&!e.isComposing)pcActions.pcSubmit()});
document.addEventListener('input',e=>{if(['pcSeek','pcVolume'].includes(e.target.id))pcRange(e.target)});
document.addEventListener('change',e=>{
 if(e.target.id==='pcVolume')pcSend('volume',{value:+e.target.value});
 if(e.target.id==='pcSeek')pcSend('seek',{positionMs:Math.round(e.target.value*pcNow.durationMs/1000)})
});
