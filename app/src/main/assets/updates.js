'use strict';
// A release only becomes actionable after the native version and channel checks.
let releaseTimer,offeredCode=0;
const releaseAvailable=()=>!bulletins.privateChannel&&!!bulletins.official&&!!bulletins.update&&Number.isSafeInteger(bulletins.release?.code);
function offerRelease(){
 clearTimeout(releaseTimer);
 if(!releaseAvailable()||bulletins.installPending)return;
 const code=bulletins.release.code;
 if(code===offeredCode)return;
 releaseTimer=setTimeout(()=>{
  if(!releaseAvailable()||bulletins.installPending||bulletins.release.code!==code||!foreground||document.hidden||dialog||!db.started||tasteDraft||worldFrame||exploration||yearStory||!player.hidden)return;
  let later=0;
  try{later=Number(localStorage.getItem('nextbox.later.'+code))}catch{}
  if(later>Date.now()&&later<=Date.now()+86400000)return;
  releasePanel()
 },1200)
}
function releasePanel(preview=false){
 if(!preview&&!releaseAvailable())return readInbox();
 const r=preview?{}:bulletins.release;
 if(!preview)offeredCode=r.code;
 const beta=['Más canciones, vídeos y colecciones en Inicio.','Nextbox Store en Perfil y Apariencia.','Vincula Discord para ver las interfaces cuando se publiquen.'];
 const notes=preview?beta:Array.isArray(r.notes)&&r.notes.length?r.notes:[tr('Consulta los cambios en la bandeja de notificaciones.','See your inbox for release notes.')];
 const banner=!preview&&r.banner&&/^https:\/\/raw\.githubusercontent\.com\/Box-Hibi\/[\w.-]+\/main\/news\/[\w.-]+\.webp$/.test(r.banner)?'<img alt="" src="'+esc(r.banner)+'">':'';
 show(preview?'betaNotes':'release',preview?tr('Novedades de la beta','Beta highlights'):tr('Actualización disponible','Update available'),
  '<div class="releaseBanner">'+banner+'<strong>Nextbox<br>'+esc(preview?appVersion:r.version)+'</strong></div>'+
  '<h3>'+tr('Novedades','What’s new')+'</h3>'+notes.slice(0,8).map(x=>'<div class="releaseNote">'+icon('check',false,19)+'<span>'+esc(String(x).slice(0,280))+'</span></div>').join('')+
  '<div class="releaseActions">'+(preview?primary('inbox','back',tr('Volver a los avisos','Back to notifications')):
    updateButton()+B('laterRelease',tr('Más tarde','Later'),'inboxLink'))+'</div>');
 const img=sheet.querySelector('.releaseBanner img');
 if(img)img.onerror=()=>img.remove()
}
const releaseActions={
 releaseInfo(){releasePanel()},
 betaInfo(){releasePanel(true)},
 laterRelease(){
  if(releaseAvailable())try{localStorage.setItem('nextbox.later.'+bulletins.release.code,String(Date.now()+86400000))}catch{}
  close()
 }
};
