'use strict';
// Android stores the two preferences independently. Only reflect permission grants after onResume.
const surfaceNames={floating:'Reproductor flotante',island:'Isla dinámica'};
const surfaceDefaults={on:false,glass:true,opacity:86,scale:100,auto:true,below:true,x:0,y:0,motion:true,hide:false};
let surfaces={floating:{...surfaceDefaults},island:{...surfaceDefaults}},surfaceId='floating',lastSurfaceColor='';
function surfaceTheme(){
 const color=playerAccent();
 if(color!==lastSurfaceColor){lastSurfaceColor=color;send('overlayTheme',{color})}
}
function surfaceToggle(id,key,label){
 const value=surfaces[id][key];
 return B('surfaceToggle','<span class="grow">'+esc(label)+'</span><span class="switch '+(value?'on':'')+'"></span>','surfaceToggle',id+'.'+key,label)
 .replace('<button ','<button role="switch" aria-checked="'+value+'" ')
}
function overlayOptions(){
 return '<div id="overlayOptions">'+section('Sobre otras aplicaciones')+Object.keys(surfaceNames).map(id=>
 '<div class="surfaceRow">'+surfaceToggle(id,'on',surfaceNames[id])+I('surfaceOpen','tune','Configurar '+surfaceNames[id],id)+'</div>').join('')+'</div>'
}
function surfaceView(id){
 if(!Object.prototype.hasOwnProperty.call(surfaceNames,id))return;
 surfaceId=id;
 send('overlayPreview',{id:surfaces[id].on?id:''});
 const cam=id==='island',o=surfaces[id];
 const range=(k,label,min,max,u='%')=>'<label class="surfaceRange"><span>'+label+'</span><output>'+o[k]+u+'</output><input type="range" data-surface="'+k+'" data-unit="'+u+'" aria-label="'+label+'" min="'+min+'" max="'+max+'" value="'+o[k]+'"></label>';
 const toggle=(k,label)=>surfaceToggle(id,k,label);
 show('overlay',surfaceNames[id],'<div class="surfaceDemo '+(cam?'lens':'')+'"><div>'+artwork(current()||db.history[0])+(cam?'<i></i>':title(current()?.title||'Nextbox',current()?.artist||'Reproductor'))+icon('pause',true,18)+'</div></div>'+
 '<p class="sub">'+(cam?'Toca la isla o mantén pulsada la barra bajo la cámara. Si se cruza con las notificaciones, coloca la isla debajo de la barra de estado.':'Arrastra la burbuja para moverla. Tócala para buscar canciones, abrir tu biblioteca o desplegar el volumen.')+'</p>'+
 (o.on?action('surfaceLive','tune','Probar en pantalla','','Vista real durante un minuto'):'')+toggle('on','Mostrar al salir de Nextbox')+toggle('glass','Liquid Glass')+(o.glass?range('opacity','Opacidad',52,98):'')+range('scale',cam?'Ancho de la isla':'Tamaño de la burbuja',80,135)+
 (cam?toggle('below','Debajo de la barra de estado')+toggle('auto','Detectar la cámara')+range('x','Desplazamiento horizontal',-180,180,' dp')+range('y','Desplazamiento vertical',-24,100,' dp'):'')+
 toggle('motion','Animaciones')+toggle('hide','Ocultar en pausa')+action('surfaceReset','sync','Restablecer diseño')+action('looks','back','Apariencia','app'));
 refreshSurfaceDemo()
}
function refreshSurfaceDemo(){
 const el=$('.surfaceDemo>div');if(!el)return;
 const c={...surfaces[surfaceId]};
 for(const e of document.querySelectorAll('[data-surface]'))c[e.dataset.surface]=+e.value;
 el.parentElement.classList.toggle('under',!!c.below);
 el.style.backgroundColor='rgba(9,13,20,'+(c.glass?c.opacity/100:1)+')';
 el.style.transform='translate('+Math.round(c.x*.35)+'px,'+Math.round(c.y*.26+(c.below?20:0))+'px) scale('+(c.scale/100)+')'
}
function overlayEvent(v){
 for(const id of Object.keys(surfaceNames))if(v[id])surfaces[id]={...surfaceDefaults,...v[id]};
 state.bubble=surfaces.floating.on;
 if(dialog==='overlay')surfaceView(surfaceId);
 else if(dialog==='looks'&&$('#overlayOptions'))$('#overlayOptions').outerHTML=overlayOptions()
}
const overlayActions={
 surfaceOpen:surfaceView,
 surfaceLive(){send('overlayPreview',{id:surfaceId})},
 surfaceToggle(arg){
  const [id,key]=arg.split('.');
  send('overlays',{id,key,value:!surfaces[id][key]})
 },
 surfaceReset(){send('overlays',{id:surfaceId,key:'reset'})}
};
document.addEventListener('input',({target:e})=>{
 if(!e.dataset.surface)return;
 e.previousElementSibling.textContent=e.value+e.dataset.unit;refreshSurfaceDemo()
 if(surfaces[surfaceId].on)send("overlayAdjust",{id:surfaceId,key:e.dataset.surface,value:+e.value});
});
document.addEventListener('change',({target:e})=>{
 if(e.dataset.surface&&dialog==='overlay')send('overlays',{id:surfaceId,key:e.dataset.surface,value:+e.value})
});
