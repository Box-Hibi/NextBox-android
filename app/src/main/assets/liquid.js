'use strict';
// Reuse a single small optical texture. It contains no screen or album pixels.
const glassMax=(()=>{
 let filterReady=false;
 function optics(){
  if(filterReady||!window.SVGFEDisplacementMapElement||!window.CSS?.supports('backdrop-filter','url(#nbOptics)'))return;
  filterReady=true;
  try{
   const canvas=document.createElement('canvas'),w=canvas.width=144,h=canvas.height=108;
   const ctx=canvas.getContext('2d');if(!ctx)return;
   const map=ctx.createImageData(w,h),d=map.data;
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=(2*i+1)/w-1,y=(2*j+1)/h-1;
    const r=Math.min(1,Math.hypot(Math.max(0,Math.abs(x)*1.33-.33),y));
    const rim=Math.max(0,(r-.68)/.32),zoom=.095+.12*rim*rim;
    const p=(j*w+i)*4;
    d[p]=128-x*zoom*455;d[p+1]=128-y*zoom*334;d[p+2]=128;d[p+3]=255
   }
   ctx.putImageData(map,0,0);
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('width','0');svg.setAttribute('height','0');
   svg.style.position='absolute';svg.setAttribute('aria-hidden','true');
   svg.innerHTML='<defs><filter id="nbOptics" x="0%" y="0%" width="100%" height="100%" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB">'+
    '<feImage x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="curve"/>'+
    '<feDisplacementMap in="SourceGraphic" in2="curve" xChannelSelector="R" yChannelSelector="G" scale=".31"/></filter></defs>';
   const texture=svg.querySelector('feImage');
   const bitmap=new Image();
   bitmap.onload=()=>document.documentElement.classList.add('nbLensReady');
   bitmap.src=canvas.toDataURL();texture.setAttribute('href',bitmap.src);
   document.body.append(svg)
  }catch{/* Retain the CSS fallback on older WebViews. */}
 }
 const allowed=()=>!greenUI()&&!db.lightMode&&!db.highContrast;
 const selected=()=>NextUI.active()?db.lensPrefs?.[activePack().id]??(NextUI.active().glass??prismaOn()):prismaOn()?db.prismaLens!==false:db.liquidMax===true;
 const enabled=()=>selected()&&allowed();
 const lens='<span class="liquid" aria-hidden="true"><span class="waterLens"></span></span>';
 function reason(){
  if(greenUI())return tr('Disponible en la interfaz Nextbox.','Available with the Nextbox interface.');
  if(db.lightMode)return tr('En pausa con el modo ligero.','Paused in lightweight mode.');
  if(db.highContrast)return tr('En pausa con el contraste alto.','Paused with high contrast.');
  return ''
 }
 function option(){
  const why=reason(),on=selected();
  const title=tr('Liquid Glass máximo','Liquid Glass Max');
  const hint=why||tr('Desliza la gota para probar el efecto.','Slide the lens to try the effect.');
  const demo=why?'':'<div class="waterStage"><div class="waterDemo" role="group" aria-label="'+tr('Vista previa','Preview')+'">'+
   Object.entries(nav).map(([k,label],i)=>B('glassDemo',icon(k,false,23)+'<span>'+esc(ui(label))+'</span>','waterTab',i)).join('')+lens+'</div></div>';
  return '<section class="waterOption">'+demo+'<button type="button" data-do="liquidMax" role="switch" aria-label="'+title+'" aria-describedby="waterHint" aria-checked="'+on+'"'+(why&&!on?' disabled':'')+'>'+
   '<span><strong>'+title+'</strong><small id="waterHint">'+hint+'</small></span><span aria-hidden="true" class="switch'+(on?' on':'')+'"></span></button></section>'
 }
 function setupDemo(){
  const demo=sheet.querySelector('.waterDemo');if(!demo)return;
  optics();
  const setActive=index=>{
   demo.querySelectorAll('.waterTab').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)));
  };
  const ctrl=bind(demo,setActive,true);
  function select(i){ctrl.snap(i);setActive(i)}
  demo.addEventListener('click',e=>{
   const btn=e.target.closest('.waterTab');if(btn)select(+btn.dataset.a)
  });
  select(2)
 }
 function toggle(){
  const on=!selected();
  if(!allowed()&&on)return;
  if(NextUI.active()){
   if(!commitField('lensPrefs',{...db.lensPrefs,[activePack().id]:on}))return
  }else if(!commitField(prismaOn()?'prismaLens':'liquidMax',on))return;
  apply();
  const button=sheet.querySelector('[data-do=liquidMax]');
  if(!button)return;
  button.setAttribute('aria-checked',String(on));
  button.disabled=!on&&!allowed();
  button.querySelector('.switch').classList.toggle('on',on);
  const demo=sheet.querySelector('.waterDemo');
  if(demo)animate(demo,[{transform:'scale(1)'},{transform:'scale(1.035,.97)'},{transform:'none'}],390)
 }
 // The preview and the navigation bar have independent gesture state.
 function bind(bar,choose,sample=false){
  let drag,slide;
  const optical=()=>sample||enabled();
  const move=(x,w=1,h=1,y=0)=>`translate3d(${x}px,${y}px,0) scale(${w},${h})`;
  function reset(){
   if(drag)cancelAnimationFrame(drag.frame);
   drag=null;slide?.cancel();slide=null;
   bar.classList.remove('isDragging');
   delete bar.dataset.tab
  }
  function snap(index,release){
   if(!release&&bar.dataset.tab===String(index))return;
   const bubble=bar.querySelector('.liquid');if(!bubble)return;
   const water=optical(),canMove=bar.dataset.tab!==undefined&&motion()&&bubble.offsetWidth>0;
   let w,x,from;
   if(canMove){
    w=parseFloat(getComputedStyle(bubble).width);x=w*index;
    const box=bubble.getBoundingClientRect();
    from=release?.x??(box.left+box.width/2-bar.getBoundingClientRect().left-bar.clientLeft-bubble.offsetLeft-w/2)
   }
   slide?.cancel();
   bar.classList.remove('isDragging');bubble.style.removeProperty('--glint');
   bubble.style.transform=`translate3d(${index*100}%,0,0)`;
   bar.dataset.tab=index;
   if(!canMove||!release&&Math.abs(x-from)<.5)return;
   const dx=x-from,reach=Math.min(1,Math.abs(dx)/w);
   if(water){
    const stretch=1+reach*.21;
    slide=animate(bubble,[
     {transform:move(from,release?.sx,release?.sy,release?.y)},
     {transform:move(from+dx*.51,stretch,1-.12*reach,-1.5*reach),offset:.25},
     {transform:move(x+dx*.037,.966,1.038),offset:.66},
     {transform:move(x-dx*.009,1.009,.994),offset:.86},{transform:move(x)}
    ],release?385:465)
   }else{
    const stretch=1+Math.min(.48,Math.abs(dx)/w*.29);
    slide=animate(bubble,[{transform:move(from,release?.sx,release?.sy)},
     {transform:move(from+dx*.51,stretch,.88),offset:.23},
     {transform:move(x+dx*.03,.97,1.04),offset:.68},{transform:move(x)}],400)
   }
  }
  bar.addEventListener('pointerdown',e=>{
   if(!e.isPrimary||e.button!==0||!sample&&(greenUI()||matchMedia('(min-width:900px) and (min-height:580px)').matches))return;
   const bubble=bar.querySelector('.liquid');if(!bubble||!bubble.offsetWidth)return;
   const w=parseFloat(getComputedStyle(bubble).width);
   const origin=bar.getBoundingClientRect().left+bar.clientLeft+bubble.offsetLeft+w/2;
   drag={id:e.pointerId,start:e.clientX,top:e.clientY,w,origin,bubble,motion:motion(),water:optical(),frame:0,last:e.clientX}
  });
  bar.addEventListener('pointermove',e=>{
   const d=drag;if(!d||d.id!==e.pointerId)return;
   if(!d.active){
    if(Math.abs(e.clientX-d.start)<6)return;
    if(sample&&Math.abs(e.clientY-d.top)>Math.abs(e.clientX-d.start)){drag=null;return}
    bar.setPointerCapture(d.id);slide?.cancel();d.active=true;
    if(d.motion&&d.water)bar.classList.add('isDragging')
   }
   d.x=Math.max(0,Math.min(d.w*(Object.keys(nav).length-1),e.clientX-d.origin));
   d.pointer=e.clientX;d.y=d.motion&&d.water?Math.max(-5,Math.min(3,(e.clientY-d.top)*.13)):0;
   if(d.frame)return;
   d.frame=requestAnimationFrame(()=>{
    d.frame=0;if(d!==drag)return;
    const speed=Math.min(1,Math.abs(d.pointer-d.last)/18);
    d.sx=!d.motion?1:d.water?1.04+.09*speed:1.1;
    d.sy=!d.motion?1:d.water?1.045-.065*speed:.94;
    if(d.motion)d.bubble.style.setProperty('--glint',d.pointer<d.last?'20%':'80%');
    d.bubble.style.transform=move(d.x,d.sx,d.sy,d.y);d.last=d.pointer
   })
  });
  function finish(e){
   // A child icon loses its implicit capture as control transfers to the rail.
   if(e.type==='lostpointercapture'&&e.target!==bar)return;
   const d=drag;if(!d||d.id!==e.pointerId)return;drag=null;
   if(!d.active)return;
   cancelAnimationFrame(d.frame);
   const next=e.type==='pointerup'?Math.round(d.x/d.w):+bar.dataset.tab;
   snap(next,d);
   if(e.type==='pointerup')choose(next)
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])bar.addEventListener(event,finish);
  return {snap,reset}
 }
 return {optics,enabled,lens,option,setupDemo,toggle,bind}
})();
