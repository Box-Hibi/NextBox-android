'use strict';
// Local vector controls. A store manifest can select the layout, never supply executable markup.
function duoFace(mint,sleep){
 const hair=mint?'#87d2c5':'#ff9179',dark=mint?'#529f9b':'#ef6657';
 const eyes=sleep?'<path d="M26 57q7 8 15 0m18 0q7 8 15 0" fill="none"/><path d="M47 69q3 3 6 0" fill="none"/>':
 (mint?[34,66].map(x=>'<ellipse cx="'+x+'" cy="57" rx="5.4" ry="8.5" fill="#306259"/><circle cx="'+(x-1)+'" cy="54" r="2.4" fill="white" stroke="none"/>').join(''):'<path d="M25 59q8-13 16 0m18 0q8-13 16 0" fill="none" stroke-width="3.4"/>')+'<path d="M43 67Q50 65 57 67Q57 78 50 78Q43 78 43 67Z" fill="#ff937c"/>';
 return '<g stroke="#352331" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.1">'+
 '<path d="M9 61Q4 17 49 16Q94 12 92 59Q98 74 85 82Q69 93 50 86Q21 94 11 79Q4 73 9 61Z" fill="'+dark+'"/>'+
 '<path d="M16 55Q16 29 50 28Q86 29 84 58Q85 86 50 85Q16 85 16 55Z" fill="#ffefdf"/>'+
 '<g fill="#ffa595" stroke="none" opacity=".68"><ellipse cx="29" cy="67" rx="7" ry="3"/><ellipse cx="71" cy="67" rx="7" ry="3"/></g>'+eyes+
 '<path d="M17 78Q1 64 11 38Q20 12 47 16Q86 11 92 49L89 70Q77 76 76 52Q68 46 66 34Q64 45 68 50Q49 48 45 34L48 46Q35 44 33 35Q22 53 22 62L24 76Z" fill="'+hair+'"/>'+
 '<path d="M28 30q-6 4-8 13m37-16q6 4 6 7" stroke="#ffe9d2" stroke-width="3.6" fill="none"/>'+
 (mint?'<path d="M11 41Q0 10 36 8L65 6Q93 4 89 40" fill="#85bcb8"/><path d="M14 31Q8 22 13 17M21 25Q22 14 34 11" stroke="#345665" fill="none" stroke-width="1.25"/><path d="M6 44Q2 33 10 28Q40 10 89 27Q97 30 94 43Q45 25 6 44Z" fill="#fff4df"/><path d="M15 27l2 12m11-16 1 13m45-12-1 12m12-10-1 13" stroke="#d8bdae" stroke-width="1.5"/>':
 '<path d="M9 57Q2 14 48 14Q95 9 92 58" fill="none" stroke-width="7"/><path d="M9 57Q2 14 48 14Q95 9 92 58" fill="none" stroke="#fff1d9" stroke-width="4"/><path d="M50 20Q45 2 64 4Q80 7 64 18Q71 8 58 13L55 20" fill="#ff9179"/>'+
 [0,1].map(i=>'<g transform="'+(i?'translate(100) scale(-1 1)':'')+'"><rect x="3" y="48" rx="8" width="16" height="26" fill="#fff4dd"/><ellipse cx="9" cy="61" rx="6" ry="10" fill="#83d6c5"/></g>').join(''))+'</g>'
}
function duoSvg(v,w=100,h=100){
 return 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'">'+v+'</svg>')+'")'
}
function duoArt(){
 const body='<path d="M14 163l9-44q6-23 41-23h19q22 1 29 24l12 43z" fill="#fff4dd"/><path d="M49 101l25 38 11-36M39 119l-6 25M97 118l7 29" fill="none" stroke="#36877f" stroke-width="6"/><path d="M112 162l8-50q4-31 46-25 35-6 43 28l12 50" fill="#ff9179"/><path d="M140 97l18 23 32-25m-33 25 1 20m20-20 8 21" fill="none" stroke="#fff1dc" stroke-width="5"/>'+
 '<g transform="translate(1 7) rotate(-9 65 65) scale(1.26)">'+duoFace(true,false)+'</g><g transform="translate(97 -1) rotate(8 62 60) scale(1.25)">'+duoFace(false,false)+'</g>'+
 '<path d="M12 143H220L230 177H2Z" fill="#253c53"/><rect x="2" y="172" width="228" height="12" rx="4" fill="#16354a"/>'+
 [56,175].map(x=>'<ellipse cx="'+x+'" cy="158" rx="33" ry="10" fill="#141e34" stroke="#fff6e3"/><ellipse cx="'+x+'" cy="158" rx="10" ry="4" fill="#ff8d77"/>').join('')+
 '<path d="M98 152h35m-35 7h35m-35 7h35" stroke="#97e1d6"/><path d="M37 130q18 2 21 22l-11-2q-6 6-16-2l-3-6zM159 127q-11-4-16 0l-20 13q-9 10 4 12l26-7z" fill="#ffebd6"/>';
 return duoSvg('<g stroke="#17233a" stroke-width="2" stroke-linejoin="round">'+body+'</g>',232,186)
}
const duoOn=()=>activePack()?.layout==='duo'&&activePack().id==='menta-coral';
let duoReady=false;
function duoInit(){
 const enabled=duoOn();
 document.body.classList.toggle('duo',enabled);
 if(duoReady||!enabled)return;
 const s=document.body.style;
 s.setProperty('--duo-djs',duoArt());
 for(const asleep of [true,false])for(const mint of [true,false]){
  s.setProperty('--duo-'+(mint?'mint':'coral')+(asleep?'-zzz':''),duoSvg(duoFace(mint,asleep)))
 }
 duoReady=true
}
function duoHome(parts){
 const ids=uniq([...db.history,...db.likes,...library,...feedTracks()]).filter(t=>t.kind==='song');
 const group=db.lists.find(p=>p.tracks.length&&/city[ -]?pop/i.test(p.name));
 const caption=group?'City<br>Pop':tr('Mix del<br>día','Daily<br>mix');
 const btn=ids.length||group?B('duoMix',icon('play',true,15)+tr('Escuchar','Listen'),'duoGo'):B('tab',icon('search',false,16)+ui('Buscar'),'duoGo','search');
 return topBar()+'<div class="duoHero"><div><b>✦ '+tr('PARA TI','FOR YOU')+'</b><h1>'+caption+'</h1>'+btn+'</div></div>'+
 '<div class="duoQuick">'+B('explore',icon('explore')+tr('Explora','Explore')+icon('arrow',false,16))+B('openWorld',icon('disc')+tr('Radio mundo','World radio')+icon('arrow',false,16))+'</div>'+
 parts.warning+parts.emptyHome+parts.old+parts.picks+parts.discover+parts.clips+parts.shelves+parts.more+parts.genresGrid
}
function duoMix(){
 if(!duoOn())return;
 const pl=db.lists.find(p=>p.tracks.length&&/city[ -]?pop/i.test(p.name));
 const tracks=pl?pl.tracks:uniq([...db.history,...db.likes,...library,...feedTracks()]).filter(t=>t.kind==='song').slice(0,40);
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
