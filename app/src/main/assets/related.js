'use strict';
// Search only metadata. The visual player remains muted and never replaces the song queue.
let relatedRequest=null,relatedToken=-400000;
const clipWords=s=>tasteKey(s).replace(/\b(official|oficial|video|music|audio|lyrics?|letra|hd|4k|visualizer|topic|vevo|ft|feat)\b/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function clipRank(song,item){
 const track=clipWords(song.title),artist=clipWords((song.artist||'').split(/,| & | feat\.? /i)[0]);
 const label=clipWords(item.title),credit=clipWords(item.artist),combined=' '+label+' '+credit+' ';
 if(!track||!label||!videoKey(item)||item.kind!=='song'||videoKey(song)===videoKey(item))return 0;
 const whole=(s,w)=>w&&(' '+s+' ').includes(' '+w+' ');
 const terms=track.split(' '),matches=terms.filter(w=>whole(label,w)).length/terms.length;
 const byArtist=artist&&(whole(combined,artist)||whole(artist,credit)&&credit.length>3);
 if(matches<.65||!byArtist&&(!whole(label,track)||track.length<7))return 0;
 const text=tasteKey(item.title);
 if(/\b(reaction|reaccion|tutorial|podcast|interview|entrevista|full album|playlist|explicado)\b/.test(text)||item.duration>Math.max(900,(+song.duration||0)*2))return 0;
 const gap=Math.abs((item.duration||0)-(song.duration||0));
 return Math.round(matches*45)+(byArtist?38:0)+(/\b(official|oficial)\b/.test(text)?9:0)+(gap<24?7:0)-
  (/\b(karaoke|cover|remix|sped up|slowed)\b/.test(text)?22:0)
}
function relatedSheet(r){
 const rows=r.options.map(({item},i)=>B('chooseRelated',artwork(item)+title(item.title,item.artist||'Vídeo')+icon('play',true,18),'line relatedRow',String(i))).join('');
 show('related','Vídeos relacionados','<p class="sub">'+esc(r.song.title)+' · '+esc(r.song.artist||'')+'</p>'+
 (rows||'<p role="status">'+(r.pending.size?'Buscando versiones y actuaciones…':'No encontramos otra versión para esta canción.')+'</p>')+
 action('otherVideo','search','Buscar por nombre')+action('localVideo','video','Elegir vídeo del teléfono'))
}
function beginRelated(auto=false){
 const song=current();if(!song||state.remote||isPaused('video'))return;
 const r=relatedRequest={song,auto,pending:new Set(),options:[],attempts:0};
 const query=[song.artist,song.title].filter(Boolean).join(' ').replace(/\s+- Topic\b/gi,'').slice(0,165);
 for(const kind of ['video','clips']){
  const id=--relatedToken;r.pending.add(id);
  send('search',{kind,q:query+(kind==='clips'?' video':''),src:'yt',token:id})
 }
 if(auto)toast('Buscando otro vídeo de esta canción…');else relatedSheet(r)
}
function tryRelated(r){
 if(!r||current()?.id!==r.song.id||state.remote||player.hidden||dialog||yearStory||exploration||isPaused('video'))return;
 if(state.video)return;
 const next=r.options.find(x=>x.score>=76&&!x.tried);
 if(!next||r.attempts>=2){
  if(!r.pending.size){r.auto=false;relatedSheet(r)}
  return
 }
 r.attempts++;r.busy=true;next.tried=true;
 toast('Vídeo relacionado · '+next.item.title);
 send('clip',{track:r.song.id,url:next.item.id,loop:db.shortClip!==false})
}
function relatedResults(v){
 const r=relatedRequest;
 if(!r||!r.pending.delete(v.token)||r.song.id!==current()?.id||state.remote)return;
 for(const item of Array.isArray(v.data)?v.data:[]){
  if(!item?.id||!/^https:\/\/(?:www\.|music\.)?youtube\.com\/watch\?/.test(item.id))continue;
  const score=clipRank(r.song,item);
  if(score>0&&!r.options.some(x=>videoKey(x.item)===videoKey(item)))r.options.push({score,item})
 }
 r.options.sort((x,y)=>y.score-x.score);r.options=r.options.slice(0,12);
 if(r.auto){
  if(!r.busy&&(!r.pending.size||r.options[0]?.score>=85))tryRelated(r)
 }else if(dialog==='related')relatedSheet(r)
}
function failedVisual(v){
 if(v.track!==current()?.id||state.remote||player.hidden||dialog||yearStory||exploration)return;
 const r=relatedRequest;
 if(r?.auto&&r.song.id===v.track&&r.options.some(x=>x.tried&&x.item.id===v.url)){
  r.busy=false;
  return tryRelated(r)
 }
 beginRelated(true)
}
const relatedActions={
 relatedVideos(){beginRelated(false)},
 chooseRelated(i){
  const r=relatedRequest,t=r?.options[+i]?.item;
  if(!t||r.song.id!==current()?.id||state.remote)return close();
  r.auto=false;close();full();
  send('clip',{track:r.song.id,url:t.id,loop:db.shortClip!==false})
 }
};
