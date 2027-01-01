'use strict';
// The package selects bundled UI only. No remote HTML or JavaScript.
const prismaOn=()=>NextUI.active()?NextUI.active().material==='glass':activePack()?.id==='prisma-glass';
const prismaPlayer=()=>NextUI.playing()?NextUI.playing().cover==='dial':playerChoice('style')==='pack:prisma-glass';
function prismaPreview(small){
 return '<span aria-hidden="true" class="prismPoster '+(small?'packDemo':'')+'"><i></i><b>'+icon('prev',true,13)+icon('play',true,18)+icon('next',true,13)+'</b></span>'
}
function prismRail(items,action,caption,heading){
  if(!items.length)return '';
  const cards=items.map(t=>B(action,artwork(t,'onview')+title(t.title,t.artist||ui('Álbumes')),'prismTile',t.id)).join('');
  const dots=Array.from({length:Math.ceil(items.length/2)},(_,i)=>'<i class="'+(i?'':'lit')+'"></i>').join('');
  return '<section class="prismCollection"><small>'+esc(caption)+'</small><h2>'+esc(heading)+'</h2><div class="prismRail rail">'+cards+'</div><div class="prismDots" aria-hidden="true">'+dots+'</div></section>'
 }
function prismaHome(p){
 const rail=prismRail;
 const top=p.featured.length?topBar()+rail(p.featured,'feature',tr('SELECCIÓN DE HOY','DAILY PICKS'),tr('Para ti','For you'))+
 '<div class="prismShort">'+B('explore',icon('explore',false,18)+tr('Explora','Explore'))+B('openWorld',icon('disc',false,18)+tr('Radio mundo','World radio'))+'</div>':p.board;
 return top+p.warning+rail(p.recent,'recent',tr('DE TU BIBLIOTECA','FROM YOUR LIBRARY'),db.history.length?tr('Seguir escuchando','Keep listening'):ui('Tu música'))+
 p.emptyHome+p.discover+p.picks+p.shelves+p.clips+p.more+p.genresGrid
}
document.addEventListener('scroll',e=>{
 const el=e.target;if(!el.classList?.contains('prismRail'))return;
 const dots=el.nextElementSibling,span=el.scrollWidth-el.clientWidth;
 if(!dots||span<=0)return;
 const n=Math.round(el.scrollLeft/span*(dots.childElementCount-1));
 if(dots.dataset.page===String(n))return;
 dots.dataset.page=n;
 [...dots.children].forEach((dot,i)=>dot.classList.toggle('lit',i===n))
},true);

function prismPoint(a,r){
 const radians=a*Math.PI/180;
 return [200+Math.sin(radians)*r,250-Math.cos(radians)*r].map(v=>+v.toFixed(2))
}
function prismFace(){
 const arc=(a,b,r)=>'M'+prismPoint(a,r)+' A'+r+' '+r+' 0 0 1 '+prismPoint(b,r);
 const paths=[192,249].map(r=>'<path d="'+arc(-57,57,r)+'"/>');
 for(let i=0;i<=7;i++){
  const a=(i/7-.5)*114;
  paths.push('<path d="M'+prismPoint(a,192)+' L'+prismPoint(a,249)+'"/>')
 }
 for(let i=0;i<=80;i++){
  const a=(i/80-.5)*160;
  paths.push('<path stroke-opacity="'+(i%5?.32:.84)+'" d="M'+prismPoint(a,174)+' L'+prismPoint(a,i%5?167:158)+'"/>')
 }
 return '<svg viewBox="0 0 400 250" aria-hidden="true" class="prismFace" fill="none" stroke="#ffffff35">'+paths.slice(0,10).join('')+
 '<g stroke="white">'+paths.slice(10).join('')+'</g><g class="prismNeedle" stroke="#ff5c68" stroke-width="2.8" stroke-linecap="round"><path d="M200 62V126"/><circle cx="200" cy="126" r="2" fill="#ff5c68"/></g>'+
 '<path class="prismScrub" d="'+arc(-80,80,165)+'" stroke="transparent" stroke-width="52"/></svg>'
}
function mountPrisma(){
 const host=player.querySelector('.transport'),info=host.parentElement;
 const dial=document.createElement('div');
 dial.className='prismDial';dial.innerHTML=prismFace();
 info.append(dial);
 const timeline=info.querySelector('.timeline'),seek=timeline.querySelector('#seek');
 dial.append(host,timeline,player.querySelector('[data-do=likeNow]'));
 dial.insertAdjacentHTML('beforeend',I('lyrics','lyrics','Letra','',false,20)+I('queue','queue','A continuación','',false,20)+I('nowMenu','more','Opciones','',false,20));
 ['shuffle','likeNow','lyrics','toggle','queue','repeat','nowMenu'].forEach((cmd,i)=>{
  const btn=dial.querySelector('[data-do="'+cmd+'"]');
  const [x,y]=prismPoint((i-3)*114/7,220);
  btn.style.left=x/4+'%';btn.style.top=y/2.5+'%'
 });
 const scrub=dial.querySelector('.prismScrub');
 let pointer=null;
 const move=e=>{
  if(pointer!==e.pointerId)return;
  const b=dial.getBoundingClientRect(),angle=Math.atan2(e.clientX-b.left-b.width/2,Math.max(0,b.bottom-e.clientY))*180/Math.PI;
  seek.value=Math.round((angle+80)*1000/160);
  seek.dispatchEvent(new Event('input',{bubbles:true}))
 };
 scrub.onpointerdown=e=>{
  if(pointer!==null||e.button!==0)return;
  pointer=e.pointerId;scrub.setPointerCapture(pointer);move(e)
 };
 scrub.onpointermove=move;
 scrub.onpointerup=e=>{
  if(pointer!==e.pointerId)return;
  move(e);pointer=null;
  seek.dispatchEvent(new Event('change',{bubbles:true}))
 };
 scrub.onpointercancel=scrub.onlostpointercapture=e=>{
  if(pointer===e.pointerId){pointer=null;rangeHeld=false;progress()}
 };
}
function prismaPosition(el,duration){
 const dial=el.closest('.prismDial'),ratio=Number(el.value)/1000;
 dial.querySelector('.prismNeedle').style.transform='rotate('+(ratio*160-80)+'deg)';
 const end=dial.querySelector('#duration'),remaining='−'+time(Math.max(0,duration*(1-ratio))/1000);
 if(end.textContent!==remaining)end.textContent=remaining
}
