'use strict';
let yearStory=null;
function season(date=new Date()){return date.getMonth()===11?String(date.getFullYear()):''}
function seasonAvatar(){
 return '<span class="yrTrigger line">'+(season()?B('yearStory',avatar(),'avatar yrRing','','Ver mi Replay de diciembre')+
  (greenUI()?B('tab',icon('user'),'icon','user','Perfil'):''):B('tab',avatar(),'avatar','user','Perfil'))+'</span>'
}
function checkSeason(){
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
 refreshYear();yearTools();send('stats');
 const s=yearStory;
 s.poll=setInterval(()=>{if(!document.hidden)send('stats')},15000);
 function tick(now){
  if(s!==yearStory)return;
  if(!s.paused&&!document.hidden){
   s.elapsed+=Math.max(0,Math.min(150,now-s.last));
   const meter=root.querySelector('.yrSteps .active');
   if(meter)meter.style.setProperty('--done',Math.min(100,s.elapsed/6000*100)+'%');
   if(s.elapsed>=6000&&s.pos<s.pages.length-1)yearStep(s.pos+1)
  }
  s.last=now;s.frame=requestAnimationFrame(tick)
 }
 s.frame=requestAnimationFrame(tick)
}
function endYear(){
 const s=yearStory;if(!s)return;
 clearInterval(s.poll);cancelAnimationFrame(s.frame);clearInterval(s.beat);s.audio?.close();
 s.root.remove();yearStory=null;videoBox();$('.yrRing')?.focus()
}
function pauseYear(value){
 const s=yearStory;s.paused=value;s.root.classList.toggle('paused',value);yearTools()
}
// Original ambient loop. Leave the existing playback queue and position untouched.
function yearTools(){
 const s=yearStory,buttons=s.root.querySelectorAll('.yrTools button');
 buttons[0].textContent=state.play?'Tu música':s.muted?'Activar fondo':'Silenciar fondo';
 buttons[0].disabled=!!state.play;
 buttons[1].innerHTML=icon(s.paused?'play':'pause');
 buttons[1].setAttribute('aria-label',s.paused?'Continuar':'Pausar historias');
 if(state.play||s.muted||s.paused){s.audio?.suspend();return}
 if(!window.AudioContext){buttons[0].hidden=true;return}
 if(s.audio){s.audio.resume();return}
 const ctx=s.audio=new AudioContext();let i=0;
 function beat(){
  if(s!==yearStory||s.paused||s.muted||state.play||ctx.state==='suspended')return;
  const chord=[[45,52,59,60],[41,48,55,57],[48,55,59,64],[43,50,57,62]][Math.floor(i/8)%4];
  const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime;
  o.frequency.value=440*2**((chord[[0,2,1,3,0,1,3,2][i++%8]]-69)/12);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.055,t+.055);g.gain.exponentialRampToValueAtTime(.0001,t+1.5);
  o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+1.6)
 }
 ctx.resume();beat();s.beat=setInterval(beat,375)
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
 const pages=[page('ribbon','Tu año en música',s.year,total?'Toca para avanzar':'Escucha una canción para comenzar')];
 if(total&&song){
  pages.push(page('lila','Tiempo contigo',minutes(total),replayTime(total)+' · '+tracks.length+' canciones'),
   page('ember','Tu mes más musical',month(best),minutes(peak),chart),
   page('gold','Tu canción del año',song.title,song.artist+' · '+minutes(song.seconds),'<div class="yrDisc">'+artwork(song,true)+'</div>'),
   page('night','Tu selección','Más escuchadas','',rank(tracks)));
  if(artist)pages.push(page('ember','Tu artista del año',artist.name,minutes(artist.seconds),'<div class="yrDisc">'+artwork(tracks.find(t=>t.artist===artist.name)||song,true)+'</div>'),
   page('night','Tu escena','Artistas','',rank(artists)));
  const share=song.seconds/total;
  pages.push(page('lila','Tu personalidad musical',share>.4?'En bucle':tracks.length>artists.length*3?'Fan de álbumes':'Explorador',share>.4?'Tu favorita suma el '+Math.round(100*share)+' % de tu tiempo.':tracks.length+' canciones · '+artists.length+' artistas'),
   page('ember','Así sonó tu año',buckets.filter(Boolean).length+' meses con música','Tus minutos de enero a diciembre',chart),
   page('night','Mi '+s.year,minutes(total),artist?.name||song.artist,rank(tracks)+'<div class="yrButtons"><button data-yr="share">Compartir</button><button data-yr="list">Guardar playlist</button><button data-yr="again">Repetir</button></div>'))
 }
 Object.assign(s,{tracks,pages,total,artist});
 const pos=Math.min(s.pos,pages.length-1);
 if(s.pos!==pos||s.root.querySelectorAll('.yrSteps i').length!==pages.length)yearStep(pos);
 else if(s.html!==pages[pos][1])paintYear(s)
}
function paintYear(s){
 const [tone,html]=s.pages[s.pos];s.html=html;s.root.dataset.tone=tone;
 const box=s.root.querySelector('article');box.innerHTML=html;box.scrollTop=0;
 if(motion()&&!s.paused)box.animate([{opacity:0,transform:'translateY(22px) scale(.95)'},{opacity:1,transform:'none'}],{duration:480,easing:'cubic-bezier(.2,.8,.2,1)'})
}
function yearStep(pos){
 const s=yearStory;if(pos<0||pos>=s.pages.length)return;
 s.pos=pos;s.elapsed=0;
 s.root.querySelector('.yrSteps').innerHTML=s.pages.map((_,i)=>'<i class="'+(i<pos?'seen':i===pos?'active':'')+'"></i>').join('');
 paintYear(s)
}
function shareYear(s){
 if(!season())return endYear();
 const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1400;
 const c=canvas.getContext('2d'),g=c.createLinearGradient(0,0,700,1400);
 g.addColorStop(0,'#502197');g.addColorStop(1,'#100622');c.fillStyle=g;c.fillRect(0,0,900,1400);
 const line=(text,y,size,color='#fff')=>{c.font='bold '+size+'px sans-serif';c.fillStyle=color;c.fillText(text,65,y,770)};
 line('Nextbox Replay',112,44,'#91ffdf');line('Mi '+s.year,330,156);line(replayTime(s.total),451,82);
 line(s.artist?.name||'',550,60,'#91ffdf');line('MIS CANCIONES',705,29);
 s.tracks.slice(0,5).forEach((t,i)=>{line('0'+(i+1)+'   '+t.title,796+i*116,48);line(t.artist,840+i*116,30,'#dabfff')});
 send('sendCard',{target:'replay',link:'',image:canvas.toDataURL('image/jpeg',.92).split(',')[1]})
}
