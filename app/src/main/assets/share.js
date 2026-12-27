'use strict';
const shareBase='https://nextbox.boxhibi-bankai.workers.dev/s/';
let cardDraft=null,incomingShare=null,shareSerial=0;
function shareKey(value){
 for(const prefix of [shareBase,'nextbox://open/']){
  if(value.startsWith(prefix)){
   const id=value.slice(prefix.length).split(/[?#]/)[0];
   if(/^[a-f0-9]{32}$/.test(id))return id
  }
 }
 return ''
}
function openShared(id){
 if(!/^[a-f0-9]{32}$/.test(id))return;
 incomingShare={token:++shareSerial,id};
 show('received','Nextbox','<p class="sub">Abriendo enlace…</p>');
 send('readLink',{id,token:incomingShare.token})
}
function readShared(v){
 const item=incomingShare;
 if(dialog!=='received'||!item||v.token!==item.token)return;
 try{
  const {name,tracks,playlist}=v.selection;
  if(!tracks.length||tracks.length>1000)throw Error();
  const songs=tracks.map(t=>{
   const s=exportTrack(t);
   if(!s)throw Error();
   if(/^https:\/\/([\w.-]+\.)?(ytimg\.com|googleusercontent\.com|ggpht\.com|sndcdn\.com|bcbits\.com)\//i.test(t.cover))s.cover=t.cover;
   return s
  });
  item.songs=songs;item.name=String(name).slice(0,100);
  show('received',item.name,'<div class="buttons">'+primary('listenShared','play','Reproducir')+
   primary('keepShared','plus',playlist?'Guardar playlist':'Añadir a playlist')+'</div>'+
   songs.slice(0,60).map((t,i)=>B('listenShared',artwork(t,false,'square')+title(t.title,t.artist),'line shareLine',i)).join('')+
   (songs.length>60?'<p>Vista previa de 60 de '+songs.length+' canciones</p>':''))
 }catch{show('received','Nextbox','<p>El enlace aún no está disponible o no tienes conexión.</p>'+primary('retryShare','sync','Reintentar'))}
}
function loadCardArt(d,t,i){
 const src=t?.cover||'', img=new Image();
 const cached=offlineCovers.get(t?.id);
 const urls=[cached,src].filter(Boolean).map(s=>/^https:\/\//.test(s)?'card/'+encodeURIComponent(s):/^(art|pic)\/[\da-f-]+\.jpg(\?v=\d+)?$/.test(s)?s:'').filter(Boolean);
 if(!urls.length)return;
 d.loading++;
 function done(ok){
  if(d!==cardDraft)return;
  if(ok)d.images[i]=img;
  d.loading--;paintCard()
 }
 img.onload=()=>done(true);
 img.onerror=()=>{if(urls.length)img.src=urls.shift();else done(false)};
 img.src=urls.shift()
}
function beginCard(name,tracks,playlist,lyric=false){
 const list=tracks.flatMap(t=>{const song=exportTrack(t);return song?[{song,original:t}]:[]});
 if(!list.length)return toast('Solo se comparten canciones con enlace público.');
 const songs=list.map(x=>x.song);
 sharedSelection={format:'nyx-playlist-1',name,tracks:songs};
 const t=list[0].original;
 const raw=db.lyrics[t.id]||'';
 const lines=letterLines(raw);
 const now=current()?.id===t.id?state.ms/1000:0;
 const index=lines.reduce((n,l,i)=>l.s<=now?i:n,0);
 const text=(lines.length?lines.slice(index,index+3).map(l=>l.text).join('\n'):raw.startsWith('No hay letra')?'':raw.split('\n').slice(0,3).join('\n')).slice(0,140);
 // Only public track metadata is published. Selected lyrics and personal photos stay out of the link.
 const selection={name,playlist:!!playlist,tracks:list.map(({song,original})=>({...song,
  cover:song.source!=='YouTube'&&/^https:\/\/[\w.-]+\.(sndcdn\.com|bcbits\.com)\//i.test(original.cover)?original.cover:''}))};
 const d=cardDraft={selection,images:[],loading:0,layout:playlist?'list':lyric?'words':'cover',tone:'iris',text,
  omitted:tracks.length-songs.length,link:'',busy:false,token:++shareSerial};
 list.slice(0,4).forEach(({original},i)=>loadCardArt(d,original,i));
 if(profilePic(playlist?.image))loadCardArt(d,{cover:playlist.image},4);
 cardPanel()
}
function cardPanel(){
 const d=cardDraft,p=d.selection.playlist;
 const layouts=p?{list:'Canciones',cover:'Portada',paper:'Foto'}:{cover:'Canción',words:'Letra',paper:'Foto'};
 const tones={iris:'Violeta',mint:'Bosque',sky:'Océano',night:'Negro'};
 const actionBtn=(target,key,label)=>B('cardSend',icon(key,false,22)+'<span>'+label+'</span>','cardTarget',target,label);
 show('sharing','Compartir','<div class="shareStudio"><canvas id="shareArt" role="img" aria-label="Vista previa de la tarjeta de Nextbox"></canvas>'+
 '<div class="cardLayouts">'+Object.entries(layouts).map(([k,v])=>choice('cardLayout',v,k,d.layout===k)).join('')+'</div>'+
 (d.layout==='words'?'<textarea id="shareQuote" maxlength="140" rows="2" placeholder="Escribe o edita el fragmento" aria-label="Editar letra">'+esc(d.text)+'</textarea>':'')+
 '<div class="cardTones">'+Object.entries(tones).map(([k,v])=>B('cardTone',k===d.tone?icon('check',false,17):'','tone '+k,k,v)).join('')+'</div>'+
 '<div class="cardTargets">'+actionBtn('copy','link','Copiar enlace')+actionBtn('whatsapp','share','WhatsApp')+
 actionBtn('instagram','grid','Instagram')+actionBtn('more','more','Más')+'</div>'+
 '<div class="cardOptions">'+primary('cardSend','link','Solo enlace','link')+B('jsonOut','Archivo JSON','choice')+'</div>'+
 '<small id="cardStatus"></small></div>');
 paintCard()
}
function paintCard(){
 const d=cardDraft,c=$('#shareArt');if(!d||!c||dialog!=='sharing')return;
 const info=d.selection,t=info.tracks[0],paper=d.layout==='paper',words=d.layout==='words',list=d.layout==='list';
 const h=list||words?900:1320;
 c.width=900;c.height=h;
 const ctx=c.getContext('2d');
 const colors={iris:['#8061d9','#241f46'],mint:['#2f9069','#092c2a'],sky:['#3f94d3','#12244a'],night:['#383a44','#0c0c10']}[d.tone];
 function rect(x,y,w,h,r,fill){
  ctx.fillStyle=fill;ctx.beginPath();
  if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
  ctx.fill()
 }
 function label(text,x,y,size,max,color='#fff',weight=650){
  ctx.fillStyle=color;ctx.font=weight+' '+size+'px sans-serif';
  let s=String(text||'');
  if(ctx.measureText(s).width>max){while(s&&ctx.measureText(s+'…').width>max)s=s.slice(0,-1);s+='…'}
  ctx.fillText(s,x,y)
 }
 function art(i,x,y,w){
  const im=d.images[i];
  ctx.save();rect(x,y,w,w,w*.055,'#292738');ctx.clip();
  if(im){const a=Math.min(im.width,im.height);ctx.drawImage(im,(im.width-a)/2,(im.height-a)/2,a,a,x,y,w,w)}
  else label('♫',x+w*.23,y+w*.69,w*.52,w*.65,'#c1afff');
  ctx.restore()
 }
 function cover(x,y,w){
  if(d.images[4])art(4,x,y,w);
  else if(info.playlist&&info.tracks.length>=4)for(let i=0;i<4;i++)art(i,x+(i%2)*w/2,y+Math.floor(i/2)*w/2,w/2);
  else art(0,x,y,w)
 }
 function brand(x,y,color='#fff'){
  ctx.fillStyle=color;
  for(let i=0;i<5;i++){const n=[19,33,44,27,17][i];rect(x+i*10,y-13-n/2,6,n,3,color)}
  label('Nextbox',x+58,y,36,245,color,800)
 }
 const wash=ctx.createLinearGradient(0,0,740,h);wash.addColorStop(0,colors[0]);wash.addColorStop(1,colors[1]);
 rect(0,0,900,h,0,wash);
 const sub=info.playlist?'Playlist · '+info.tracks.length+' canciones':t.artist;
 if(list){
  rect(36,36,828,828,34,'#0005');
  cover(78,80,194);label(info.name,305,162,46,510);label(sub,305,214,30,500,'#ffffffce',450);
  info.tracks.slice(0,4).forEach((s,i)=>{const y=320+115*i;art(i,84,y,92);label(s.title,200,y+37,33,596);label(s.artist,200,y+78,28,596,'#ffffffbd',400)});
  brand(615,824)
 }else if(words){
  art(0,65,68,115);label(t.title,205,112,36,613);label(t.artist,205,158,30,613,'#ffffffdd',450);
  const rows=[];
  let size=74;
  do{
   rows.length=0;ctx.font='750 '+size+'px sans-serif';
   for(const part of d.text.trim().split(/\n+/)){
    let line='';
    for(const ch of Array.from(part)){if(ctx.measureText(line+ch).width>765){const cut=line.lastIndexOf(' ');rows.push(cut>0?line.slice(0,cut):line);line=cut>0?line.slice(cut+1):''}line+=ch}
    rows.push(line)
   }
   if(rows.length*size*1.17<=490||size<=36)break;size-=2
  }while(true);
  rows.slice(0,11).forEach((s,i)=>label(s,65,284+i*size*1.17,size,770,'#fff',750));
  brand(65,838)
 }else{
  ctx.save();
  if(paper){
   for(let y=30;y<h;y+=56)rect(0,y,900,2,0,'#ffffff38');
   ctx.translate(450,660);ctx.rotate(-.065);ctx.translate(-450,-660)
  }
  ctx.shadowColor='#0004';ctx.shadowBlur=46;ctx.shadowOffsetY=20;
  rect(85,137,730,1046,paper?10:35,paper?'#fffbef':'#101019d9');
  ctx.shadowColor='transparent';cover(127,180,646);
  label(info.name,130,917,52,638,paper?'#191722':'#fff',750);
  label(sub,130,982,38,638,paper?'#514f57':'#ffffffcf',450);
  brand(132,1118,paper?'#252339':'#fff');ctx.restore()
 }
 const missing=!d.loading&&!d.images[0]&&!d.images[4];
 $('#cardStatus').textContent=d.busy?'Creando enlace…':d.loading?'Preparando portadas…':
 (missing?'Portada no disponible. ':'')+(d.omitted?'Se omiten archivos locales. ':'')+'Cualquiera con el enlace podrá ver los títulos, artistas y portadas públicas.';
 for(const b of $$('.shareStudio [data-do=cardSend]'))b.disabled=d.busy
}
function sendCard(target){
 const d=cardDraft;if(!d||d.busy)return;
 const withImage=!['copy','link'].includes(target);
 if(withImage&&d.loading)return toast('Espera a que se carguen las portadas.');
 if(withImage&&d.layout==='words'&&(!d.text.trim()||d.text.trim().split(/\n+/).length>10))return toast('Usa entre 1 y 10 líneas.');
 if(d.selection.tracks.length>1000||new TextEncoder().encode(JSON.stringify(d.selection)).length>240000)return toast('Selección muy grande. Comparte el archivo JSON.');
 d.pending={target,image:withImage?$('#shareArt').toDataURL('image/jpeg',.93).split(',')[1]:''};
 if(d.link)return finishCard({token:d.token,link:d.link});
 d.busy=true;paintCard();
 send('createLink',{token:d.token,selection:d.selection})
}
function finishCard(v){
 const d=cardDraft;
 if(dialog!=='sharing'||!d||!d.pending||v.token!==d.token)return;
 const pending=d.pending;d.pending=null;d.busy=false;paintCard();
 if(!shareKey(v.link||''))return toast('No se pudo crear el enlace. Inténtalo de nuevo.');
 d.link=v.link;send('sendCard',{...pending,link:d.link})
}
document.addEventListener('input',e=>{if(e.target.id==='shareQuote'&&cardDraft){cardDraft.text=e.target.value;paintCard()}});
const shareActions={
 cardLayout(v){cardDraft.layout=v;cardPanel()},cardTone(v){cardDraft.tone=v;paintCard();for(const el of $$('.cardTones button'))el.innerHTML=el.dataset.a===v?icon('check',false,17):''},
 cardSend:sendCard,retryShare:()=>openShared(incomingShare.id),
 listenShared:i=>start(incomingShare.songs,+i||0),
 keepShared:()=>createPlaylist(incomingShare.songs,incomingShare.name)
};
