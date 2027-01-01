'use strict';
let yearStory=null;
function season(date=new Date()){return date.getMonth()===11?String(date.getFullYear()):''}
function seasonAvatar(){
 return '<span class="yrTrigger line">'+(season()?B('yearStory',avatar(),'avatar yrRing','','Ver mi Replay de diciembre')+
  (greenUI()?B('tab',icon('user'),'icon','user','Perfil'):''):B('tab',avatar(),'avatar','user','Perfil'))+'</span>'
}
function checkSeason(){
 if(document.readyState==='loading')return;
 if(yearStory&&season()!==yearStory.year)endYear();
 const el=$('header .yrTrigger');
 if(el&&!!season()!==!!el.querySelector('.yrRing'))el.outerHTML=seasonAvatar()
}
setInterval(checkSeason,1000);
document.addEventListener('visibilitychange',()=>{
 checkSeason();
 if(yearStory){
  if(document.hidden)pauseYear(true);
  else send('stats')
 }
});
function openYear(){
 if(!season()||yearStory)return;
 const root=document.createElement('div');
 root.id='yr';root.role='dialog';root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Nextbox Replay');
 yearStory={root,year:season(),pos:0,elapsed:0,last:performance.now(),paused:false,muted:false};
 root.innerHTML='<div class="yrSteps"></div><div class="yrHead">'+logo+' Nextbox Replay<button aria-label="Cerrar" data-yr="close">×</button></div><article></article><div class="yrTools"><button data-yr="sound"></button><button data-yr="pause"></button></div>';
 document.body.append(root);videoBox();
 root.onclick=e=>{
  const s=yearStory;if(!s)return;
  const a=e.target.closest('button')?.dataset.yr;
  if(a==='close')return endYear();
  if(a==='pause')return pauseYear(!s.paused);
  if(a==='sound'){s.muted=!s.muted;return yearTools()}
  if(a==='share')return shareYear(s);
  if(a==='list'){
   const list=s.tracks.slice(0,50).map(({seconds,last,...t})=>({...t,kind:'song'}));
   endYear();createPlaylist(list,'Tu '+s.year+' en Nextbox');return
  }
  if(a==='again')return yearStep(0);
  yearStep(s.pos+(e.clientX<innerWidth*.32?-1:1))
 };
 root.querySelector('button').focus();
 refreshYear();send('stats');
 const s=yearStory;
 s.poll=setInterval(()=>{if(!document.hidden)send('stats')},15000);
 function tick(now){
  if(s!==yearStory)return;
  if(!s.paused&&!document.hidden){
   s.elapsed+=Math.max(0,Math.min(150,now-s.last));
   const meter=root.querySelector('.yrSteps .active');
   if(meter)meter.style.setProperty('--done',Math.min(100,s.elapsed/s.span*100)+'%');
   if(s.pos===4){
    const rank=Math.min(4,s.tracks.length-1,Math.floor(s.elapsed/6000));
    if(s.rankIndex!==rank){s.rankIndex=rank;yearTools();s.root.querySelectorAll('.yrRow').forEach((el,i)=>el.classList.toggle('spot',i===rank))}
   }
   if(s.elapsed>=s.span){if(s.pos<s.pages.length-1)yearStep(s.pos+1);else pauseYear(true)}
  }
  s.last=now;s.frame=requestAnimationFrame(tick)
 }
 s.frame=requestAnimationFrame(tick)
}
function endYear(){
 const s=yearStory;if(!s)return;
 clearInterval(s.poll);cancelAnimationFrame(s.frame);send('replaySound',{mode:'end'});
 s.root.remove();yearStory=null;videoBox();$('.yrRing')?.focus()
}
function pauseYear(value){
 const s=yearStory;s.paused=value;s.root.classList.toggle('paused',value);yearTools()
}
function yearTrack(id){
 const s=yearStory;if(!s)return;
 const t=s.tracks.find(t=>t.id===id);
 if(t)s.lastTrack=t.id;
 const b=s.root.querySelector('[data-yr=sound]');
 b.setAttribute('aria-label',s.muted?'Activar música':'Silenciar música del resumen');
 b.innerHTML=t?artwork(t)+'<span class="cut">'+esc(t.title)+' · '+esc(t.artist)+'</span>'+icon(s.muted?'close':'bars',false,18):
 '<span>'+(s.muted?'Activar música':id===null?'Cargando tu top…':navigator.onLine===false?'Sin audio guardado para este top':'Audio no disponible')+'</span>'
}
function yearTools(){
 const s=yearStory,button=s.root.querySelector('[data-yr=pause]');
 button.innerHTML=icon(s.paused?'play':'pause');
 button.setAttribute('aria-label',s.paused?'Continuar':'Pausar historias');
 if(s.paused||s.muted||!s.tracks.length){
  send('replaySound',{mode:'pause'});yearTrack(s.lastTrack||'');return
 }
 const tracks=s.tracks.slice(0,5),artist=tracks.find(t=>t.artist===s.artist?.name&&t.id!==tracks[0].id);
 const preferred=[tracks[0],tracks[1],s.monthTrack,tracks[0],tracks[s.rankIndex||0],artist,tracks[3],tracks[4],tracks[1],tracks[0]][s.pos];
 const order=[preferred,...tracks.slice(s.pos%tracks.length),...tracks.slice(0,s.pos%tracks.length)].filter(Boolean);
 const ids=[...new Set(order.map(t=>t.id))].slice(0,32);
 // Prefer the exact featured song, and avoid repeats on the surrounding slides.
 if(![0,3,4,5].includes(s.pos)&&ids[0]===s.lastTrack&&ids.length>1)ids.push(ids.shift());
 yearTrack(null);
 const offsets=Object.fromEntries(order.slice(0,34).map(t=>[t.id,Math.min(45000,Math.floor((+t.duration||0)*250))]));
 send('replaySound',{ids,offsets,exact:true,mode:'play'})
}
function refreshYear(){
 const s=yearStory;if(!s||s.year!==season())return endYear();
 const {artists,buckets,total}=replayData(s.year),tracks=popular(s.year).filter(t=>t.seconds>0&&t.id);
 const peak=Math.max(...buckets),best=buckets.indexOf(peak),song=tracks[0],artist=artists[0];
 const month=i=>new Date(+s.year,i,1).toLocaleString('es-EC',{month:'long'});
 const minutes=n=>n<60?replayTime(n):Math.floor(n/60).toLocaleString('es-EC')+' minutos';
 const chart='<div class="yrChart">'+buckets.map((v,i)=>'<span><i style="height:'+Math.max(2,peak?94*v/peak:0)+'%;background:'+(i===best?'#ff864e':'#fff7')+'"></i>'+month(i)[0].toUpperCase()+'</span>').join('')+'</div>';
 const rank=items=>items.slice(0,5).map((t,i)=>'<div class="yrRow"><b>0'+(i+1)+'</b>'+(t.id?artwork(t):'')+'<strong class="cut">'+esc(t.title||t.name)+'</strong><small>'+replayTime(t.seconds)+'</small></div>').join('');
 const page=(tone,label,headline,detail='',extra='')=>[tone,'<small>'+esc(label)+'</small><h1>'+esc(headline)+'</h1><p>'+esc(detail)+'</p>'+extra];
 const pages=[page('ribbon','Así sonó tu año',s.year,total?'Toca para avanzar':'Escucha una canción para comenzar')];
 if(total&&song){
  pages.push(page('lila','Tiempo contigo',minutes(total),replayTime(total)+' · '+tracks.length+' canciones'),
   page('ember','Tu mes más musical',month(best),minutes(peak),chart),
   page('gold','Tu número 1',song.title,song.artist+' · '+minutes(song.seconds),'<div class="yrDisc">'+artwork(song,true)+'</div>'),
   page('night','Tu selección','Más escuchadas','',rank(tracks)));
  if(artist)pages.push(page('stage','Tu artista del año',artist.name,minutes(artist.seconds),'<div class="yrDisc">'+artwork(tracks.find(t=>t.artist===artist.name)||song,true)+'</div>'),
   page('night','Tu escena','Artistas','',rank(artists)));
  const share=song.seconds/total;
  pages.push(page('pink','Tu personalidad musical',share>.4?'En bucle':tracks.length>artists.length*3?'Fan de álbumes':'Explorador',share>.4?'Tu favorita suma el '+Math.round(100*share)+' % de tu tiempo.':tracks.length+' canciones · '+artists.length+' artistas'),
   page('blue','Así sonó tu año',buckets.filter(Boolean).length+' meses con música','Tus minutos de enero a diciembre',chart),
   page('poster','Mi '+s.year,minutes(total),artist?.name||song.artist,rank(tracks)+'<div class="yrButtons"><button data-yr="share">Compartir</button><button data-yr="list">Guardar playlist</button><button data-yr="again">Repetir</button></div>'))
 }
 const monthTrack=popular(s.year+'-'+String(best+1).padStart(2,'0'))[0];
 Object.assign(s,{tracks,pages,total,artist,monthTrack});
 const pos=Math.min(s.pos,pages.length-1);
 if(s.pos!==pos||s.root.querySelectorAll('.yrSteps i').length!==pages.length)yearStep(pos);
 else if(s.html!==pages[pos][1])paintYear(s)
}
function paintYear(s){
 const [tone,html]=s.pages[s.pos];s.html=html;s.root.dataset.tone=tone;
 const box=s.root.querySelector('article');box.innerHTML=html;box.scrollTop=0;
 if(s.pos===4)box.querySelectorAll('.yrRow')[s.rankIndex]?.classList.add('spot');
 const heading=box.querySelector('h1');
 if(heading.textContent.length>18)heading.style.fontSize='clamp(30px,10vw,64px)';
 if(heading.textContent.length>48)heading.style.fontSize='clamp(24px,7vw,46px)';
 if(!motion())s.root.classList.add('still');
 if(motion()&&!s.paused)box.animate([{opacity:0,transform:'translateY(22px) scale(.95)'},{opacity:1,transform:'none'}],{duration:480,easing:'cubic-bezier(.2,.8,.2,1)'})
}
function yearStep(pos){
 const s=yearStory;if(pos<0||pos>=s.pages.length)return;
 s.pos=pos;s.rankIndex=0;s.elapsed=0;s.span=pos===4?Math.min(s.tracks.length,5)*6000:8000;
 s.root.querySelector('.yrSteps').innerHTML=s.pages.map((_,i)=>'<i class="'+(i<pos?'seen':i===pos?'active':'')+'"></i>').join('');
 paintYear(s);yearTools()
}
function replayCover(t){
 const key=videoKey(t),known=library.find(x=>x.id===t.id);
 const urls=[offlineCovers.get(t.id),known?.localCover,t.cover,known?.cover,key?'https://i.ytimg.com/vi/'+key+'/hqdefault.jpg':''];
 const sources=[...new Set(urls.filter(Boolean).map(u=>/^https:\/\//.test(u)?'card/'+encodeURIComponent(u):/^(art|pic)\/[a-f0-9-]+\.jpg(\?v=\d+)?$/.test(u)?u:'').filter(Boolean))];
 return new Promise(resolve=>{
  const im=new Image(),timer=setTimeout(()=>finish(null),5200);
  function finish(value){clearTimeout(timer);im.onload=im.onerror=null;resolve(value)}
  function next(){if(sources.length)im.src=sources.shift();else finish(null)}
  im.onload=()=>finish(im);im.onerror=next;next()
 })
}
let drawingReplay=false;
async function shareYear(s,profile=false){
 if(drawingReplay||!s.tracks.length)return;
 if(!profile&&s.year!==season())return endYear();
 drawingReplay=true;
 if(!profile)pauseYear(true);
 const button=profile?$('[data-do=shareReplay]'):s.root.querySelector('[data-yr=share]');
 if(button)button.disabled=true;
 const tracks=s.tracks.slice(0,5);
 try{
  const images=await Promise.all(tracks.map(replayCover));
  if(!profile&&(yearStory!==s||season()!==s.year)||profile&&dialog!=='replay')return;
  const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1400;
  const c=canvas.getContext('2d'),g=c.createLinearGradient(0,0,750,1400);
  g.addColorStop(0,'#640738');g.addColorStop(.36,'#1f0b27');g.addColorStop(1,'#08060c');c.fillStyle=g;c.fillRect(0,0,900,1400);
  c.strokeStyle='#ff2387';c.lineWidth=6;
  for(let j=0;j<8;j++){c.globalAlpha=.58-j*.07;c.beginPath();c.ellipse(460,175,670,122+j*11,-.41,0,7);c.stroke()}
  c.globalAlpha=1;
  function label(t,x,y,size,max,color='#fff',font='sans-serif'){
   c.font='bold '+size+'px '+font;c.fillStyle=color;
   let text=String(t||'');
   while(text.length>2&&c.measureText(text).width>max)text=text.slice(0,-2)+'…';
   c.fillText(text,x,y,max)
  }
  label('Nextbox Replay',54,78,38,790);
  c.save();c.translate(50,295);c.transform(1,-.08,-.17,1,0,0);
  label('Mi '+s.year,0,0,String(s.year).length>4?82:160,790,'#fff','Bebas, sans-serif');c.restore();
  label(replayTime(s.total),55,403,81,785,'#edff36');
  label(s.artist?.name||'',55,468,44,790);
  label('MIS CANCIONES',55,572,28,780,'#ff9ccd');
  tracks.forEach((t,i)=>{
   const im=images[i],y=612+i*146;
   label('0'+(i+1),50,y+72,37,60,'#edff36');
   c.save();c.beginPath();
   if(c.roundRect)c.roundRect(132,y,118,118,14);else c.rect(132,y,118,118);
   c.clip();c.fillStyle='#523056';c.fillRect(132,y,118,118);
   if(im){const n=Math.min(im.naturalWidth,im.naturalHeight);c.drawImage(im,(im.naturalWidth-n)/2,(im.naturalHeight-n)/2,n,n,132,y,118,118)}
   else label('♫',166,y+80,56,90);
   c.restore();label(t.title,278,y+50,41,572);label(t.artist,278,y+95,30,572,'#d7c9de')
  });
  send('sendCard',{target:'replay',link:'',image:canvas.toDataURL('image/jpeg',.92).split(',')[1]})
 }catch{toast('No se pudo preparar la tarjeta. Inténtalo otra vez.')}
 finally{drawingReplay=false;if(button)button.disabled=false}
}
