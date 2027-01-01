'use strict';
// Only local assets. The downloaded manifest can select a layout, never inject markup.
const duoArt=()=>'url("duo-dj.webp")';
const duoOn=()=>activePack()?.layout==='duo'&&activePack().id==='menta-coral';
// A player can use a downloaded skin even if Home still uses a stock interface.
const kitKeys=['shape','skipStyle','lineStyle'];
const kitPack=id=>installedUI.find(p=>'pack:'+p.id===id);
function playerChoice(key){
 const custom=db.playerKit?.[key];
 if(key==='style'){
  if(custom==='stock')return db.style;
  if(kitPack(custom))return custom;
  return activePack()?db.interfaceMode:db.style
 }
 if(!kitKeys.includes(key)||custom==='stock')return db[key];
 if(kitPack(custom)?.layout==='duo')return custom;
 const look=playerChoice('style');
 return kitPack(look)?.layout==='duo'?look:db[key]
}
function playerLook(){
 const choice=playerChoice('style');
 return kitPack(choice)?.player||db.style
}
const useDuo=key=>playerChoice(key)==='pack:menta-coral';
function duoInit(){
 document.body.classList.toggle("prisma",prismaOn());
 document.body.classList.toggle("prismaPlayer",prismaPlayer());
 document.body.classList.toggle('orbit',isOrbit(activePack()));
 document.body.classList.toggle('orbitPlayer',isOrbit(kitPack(playerChoice('style'))));
 for(const [name,on] of Object.entries({duo:duoOn(),duoPlayer:useDuo('style'),duoPlay:useDuo('shape'),duoSkip:useDuo('skipStyle'),duoWaveOn:useDuo('lineStyle')}))
  document.body.classList.toggle(name,on)
}
function changeInterface(mode){
 const old=db.interfaceMode,kit=db.playerKit;
 db.interfaceMode=mode;db.playerKit={};
 if(profileStore.save(db,['interfaceMode','playerKit']))return true;
 db.interfaceMode=old;db.playerKit=kit;return false
}
function duoFeatures({featured,recent}){
 // The standard carousel reserves its first six songs. Keep them reachable below the illustrated header.
 const seen=new Set(recent.slice(0,6).map(mixKey));
 const tracks=featured.filter(t=>t.kind==='song'&&!t.clip&&!seen.has(mixKey(t)));
 if(!tracks.length)return '';
 return section(tr('Para ti','For you'))+tracks.map(t=>
  '<div class="row duoPick" data-track="'+esc(t.id)+'">'+
  B('feature',artwork(t)+title(t.title,t.artist),'line grow',t.id)+
  I('heartFeature','heart','Favorito',t.id,fav(t),18)+I('feature','play','Reproducir',t.id,false,18)+'</div>'
 ).join('')
}
function duoHome(parts){
 const hasMusic=parts.recent.length||feedTracks().some(t=>!db.hideClips||!t.clip);
 const featured=duoFeatures(parts);
 const group=db.lists.find(p=>p.tracks.length&&/city[ -]?pop/i.test(p.name));
 const caption=group?'City<br>Pop':tr('Mix del<br>día','Daily<br>mix');
 const btn=hasMusic||group?B('duoMix',icon('play',true,15)+tr('Escuchar','Listen'),'duoGo'):B('tab',icon('search',false,16)+ui('Buscar'),'duoGo','search');
 return topBar()+'<div class="duoHero"><div><b>✦ '+tr('PARA TI','FOR YOU')+'</b><h1>'+caption+'</h1>'+btn+'</div></div>'+
 '<div class="duoQuick">'+B('explore',icon('explore')+tr('Explora','Explore')+icon('arrow',false,16))+B('openWorld',icon('disc')+tr('Radio mundo','World radio')+icon('arrow',false,16))+'</div>'+
 parts.warning+parts.old+featured+parts.picks+parts.discover+parts.clips+parts.shelves+parts.more+
 (!parts.old&&!featured&&!parts.picks&&!parts.discover&&!parts.clips&&!parts.shelves?parts.emptyHome:'')+parts.genresGrid
}
function duoMix(){
 if(!duoOn())return;
 const pl=db.lists.find(p=>p.tracks.length&&/city[ -]?pop/i.test(p.name));
 const tracks=pl?pl.tracks:uniq([...db.history,...db.likes,...library,...feedTracks()]).filter(t=>t.kind==='song'&&(!db.hideClips||!t.clip)).slice(0,40);
 if(tracks.length)start(tracks,0,false,0)
}
function duoWave(){
 return '<div class="duoWave" aria-hidden="true">'+Array.from({length:76},(_,i)=>'<i style="height:'+Math.round(7+31*Math.sqrt(Math.sin(Math.PI*i/76))*(.28+.72*Math.abs(Math.sin(i*.15)*Math.cos(i*.32))))+'px"></i>').join('')+'</div>'
}

function duoProgress(el){
 const bars=el.parentNode.querySelector('.duoWave');
 if(!bars)return;
 const n=Math.round(bars.childElementCount*Number(el.value)/1000);
 if(bars.dataset.count===String(n))return;
 bars.dataset.count=n;
 for(let i=0;i<bars.children.length;i++)bars.children[i].classList.toggle('heard',i<n)
}
