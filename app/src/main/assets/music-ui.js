'use strict';
// The layout is independent of saved colors, player skins and imported themes.
const greenUI=()=>db.interfaceMode==='green';
let greenFilter='all';
function interfacePicker(){
 const card=(id,name,sub)=>B('selectUI','<span aria-hidden="true" class="layoutDemo '+id+'"><i></i><i></i><i></i><i></i></span><strong>'+name+'</strong><small>'+sub+'</small>'+
  (greenUI()===(id==='green')?icon('check',false,18):''),'layoutOption',id,name)
  .replace('<button ','<button aria-pressed="'+(greenUI()===(id==='green'))+'" ');
 return section(tr('Interfaz','Interface'))+'<div class="layoutPicker">'+card('glass','Nextbox',tr('Cristal líquido','Liquid glass'))+
  card('green',tr('Estilo Spotify','Spotify style'),tr('Oscuro y verde','Dark and green'))+'</div>'
}
function selectUI(mode){
 if(!['green','glass'].includes(mode)||greenUI()===(mode==='green')||!commitField('interfaceMode',mode))return;
 greenFilter='all';navPointer=null;sliding?.cancel();barNode.replaceChildren();
 draw(true);if(!player.hidden)full();looks();sheet.scrollTop=0
}
function greenAvatar(){return B('tab',avatar(),'avatar','user','Perfil')}
function greenHeader(label,tools){
 return '<header class="greenHead">'+greenAvatar()+'<h1 class="grow">'+esc(label)+'</h1>'+tools+'</header>'
}
function greenNav(){
 return ['home','search','library'].map((key,i)=>B('tab',icon(key,key==='home'&&tab===key,25)+'<span>'+esc([ui('Inicio'),ui('Buscar'),tr('Tu biblioteca','Your Library')][i])+'</span>','navitem',key)) .join('')+
 B('add',icon('plus',false,26)+'<span>'+tr('Crear','Create')+'</span>','navitem')
}
function shortcutIcon(world){
 const shape=world?'<circle cx="16" cy="16" r="10"/><path d="M6 16h20M16 6c-6 5-6 15 0 20 6-5 6-15 0-20ZM5 6a15 15 0 0 0-3 12M27 26a15 15 0 0 0 3-12"/>':
 '<path d="M9 5h14v22H9zM4 10v12M28 10v12"/><path d="m14 12 6 4-6 4Z" fill="currentColor"/>';
 return '<span class="shortcutArt '+(world?'worldArt':'clipArt')+'"><svg width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.9" aria-hidden="true">'+shape+'</svg></span>'
}
function greenHome({recent,allTracks,clips,discover,picks,shelves,warning,genresGrid,emptyHome}){
 const tags={all:ui('Todo'),music:tr('Música','Music'),...(!db.hideClips?{video:tr('Videos','Videos')}:{}),radio:'Radio'};
 if(!Object.hasOwn(tags,greenFilter))greenFilter='all';
 const top='<header class="greenHead">'+greenAvatar()+'<div class="choices grow">'+Object.entries(tags).map(([id,label])=>choice('greenTab',label,id,greenFilter===id)).join('')+'</div>'+
 B('inbox',bell,'icon'+(hasNews()?' unread':''),'','Notificaciones')+'</header>';
 const tile=(cmd,arg,image,name)=>B(cmd,image+'<strong>'+esc(name)+'</strong>','jumpTile',arg,name);
 const grid=items=>'<div class="jumpGrid">'+items.join('')+'</div>';
 const fm=tile('openWorld','',shortcutIcon(true),tr('Radio del mundo','World radio'));
 const dj=tile('dj','',hibiImage(),'DJ Hibi');
 const explore=tile('explore','',shortcutIcon(false),tr('Explora','Explore'));
 const likes=tile('list','likes','<span class="greenLikes">'+icon('heart',true,22)+'</span>',tr('Tus me gusta','Liked Songs'));
 const flow=tile('flowPanel','personal','<span class="greenFlow">'+icon('flow')+'</span>','Nextbox Flow');
 const again=recent.filter(t=>!db.hideClips||!t.clip);
 const pool=allTracks.filter(t=>!t.clip);
 const offline=!allTracks.length&&!requests.size?'<div class="greenRetry">'+primary('refresh','sync',tr('Actualizar música','Refresh music'))+'</div>':'';
 const collection=(name,items,cmd='feature')=>items.length?section(name)+'<div class="rail">'+items.map(t=>feedCard(t,cmd)).join('')+'</div>':'';
 const mixes=()=>section(tr('Hecho para ','Made for ')+trimmedName())+
 '<div class="rail greenMixes">'+['daily','discover','energy','focus','night'].map((mode,i)=>{
  const item=pool[i]||again[i],name=flowModes()[mode];
  return B('flowPanel','<span class="mixCover">'+(item?.cover?artwork(item):icon(['disc','headphones','bars','music','moon'][i],false,60))+'<b>'+esc(name)+'</b></span><small>'+
   esc([tr('Tu selección de hoy','Today’s picks'),tr('Música nueva para ti','New music for you'),tr('Dance, rock y más','Dance, rock and more'),tr('Piano, jazz y lo-fi','Piano, jazz and lo-fi'),tr('Acústicos y baladas','Acoustic and ballads')][i])+'</small>','card',mode,name)
 }).join('')+'</div>';
 if(greenFilter==='radio')return top+grid([fm,dj])+mixes()+discover+offline;
 if(greenFilter==='video')return top+grid([explore,tile('tab','search',icon('search'),ui('Buscar'))])+clips+emptyHome+(!clips?primary('genre','video',tr('Buscar videoclips','Find music videos'),'videoclips'):'');
 const personal=db.lists.slice(0,2).map((p,i)=>tile('playlist',i,playlistArt15(p),p.name));
 const gridItems=[likes,...personal,...again.filter(t=>!t.clip).map(t=>tile('recent',t.id,artwork(t),t.title))];
 const extras=pool.filter(t=>!again.some(x=>x.id===t.id)).slice(0,6).map(t=>tile('feature',t.id,artwork(t),t.title));
 const first=greenFilter==='music'?[...gridItems,...extras,flow,dj]:[...gridItems.slice(0,6),...extras].slice(0,6).concat([explore,fm]);
 const jump=grid(first.slice(0,8));
 const back=collection(tr('Escuchado recientemente','Recently played'),again.slice(0,10),'recent');
 return top+jump+warning+emptyHome+mixes()+back+discover+shelves+picks+(greenFilter==='all'?clips:'')+offline+genresGrid
}
function greenLibrary(){
 const names={likes:tr('Tus me gusta','Liked Songs'),offline:ui('Descargas'),history:ui('Historial'),top:ui('Más sonadas')};
 return '<div class="greenSaved">'+Object.entries(names).map(([key,label],i)=>{
  const art='<span class="savedArt '+['greenLikes','worldArt','greenFlow','clipArt'][i]+'">'+icon(['heart','download','clock','bars'][i],!i,24)+'</span>';
  return B('list',art+title(label,group(key).length+' '+tr('canciones','songs')),'line',key)
 }).join('')+'</div>'
}
function greenGenres(){
 const tracks=uniq([...feedTracks(),...db.history,...db.likes]).filter(t=>t.cover);
 return genres.map((g,i)=>{
  const match=tracks.find(t=>norm(t.genre||'').includes(norm(g)));
  const visual=match?artwork(match):icon(['headphones','music','disc','eq','heart','bars','play','lyrics','music','moon','disc','video'][i],false,37);
  return B('genre','<strong>'+esc(g)+'</strong><span class="genreArt">'+visual+'</span>','genre',g)
 }).join('')
}
function flowSelector(labels,mode){
 const keys=['headphones','explore','download','disc','music','bars','moon','clock','repeat'];
 return '<div class="flowSelect">'+Object.entries(labels).map(([k,n],i)=>B('flowPanel',icon(keys[i],false,19)+'<span>'+esc(n)+'</span>','flowPick'+(mode===k?' active':''),k)).join('')+'</div>'
}
