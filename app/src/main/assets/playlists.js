'use strict';
// The stored track order is independent of the current view. Positions identify
// individual occurrences even when a playlist contains the same song twice.
const reactions=['❤️','👍','😂','🔥','🥹','🎧'];
function listPositions(pl){
 return pl.tracks.map((track,i)=>({track,i,added:Number.isSafeInteger(pl.added?.[i])?pl.added[i]:i,
  reaction:[...reactions,"⚡","🌙","💎"].includes(pl.reactions?.[i])?pl.reactions[i]:''}))
}
function positionPatch(rows){
 return {tracks:rows.map(r=>r.track),added:rows.map(r=>r.added),reactions:rows.map(r=>r.reaction)}
}
function listOrders(){
 return {original:tr('Orden personalizado','Custom order'),recent:tr('Agregados recientemente','Recently added'),
  title:tr('Título','Title'),artist:tr('Artista','Artist'),album:tr('Álbum','Album'),duration:tr('Duración','Duration')}
}
function sortPositions(rows,k,desc=false){
 const cmp=new Intl.Collator(db.uiLang==='en'?'en':'es',{sensitivity:'base',numeric:true});
 return rows.slice().sort((x,y)=>{
  if(k==='original')return x.i-y.i;
  const u=x.track,v=y.track;
  let d;
  if(k==='recent')d=x.added-y.added;
  else{
   if(!u[k]!==!v[k])return u[k]?-1:1;
   d=k==='duration'?(u.duration||0)-(v.duration||0):cmp.compare(u[k]||'',v[k]||'')||cmp.compare(u.title,v.title)
  }
  return (desc?-d:d)||x.i-y.i
 })
}
function listMatches(t,q){return !q||clean([t.title,t.artist,t.album].join(' ')).includes(q)}
function listResults(p,pl){
 const q=clean(p.find),order=pl.order||'original';
 const items=listPositions(pl).filter(r=>listMatches(r.track,q));
 const view=order==='original'?items:sortPositions(items,order,pl.desc);
 p.positions=view.map(r=>r.i);
 visibleTracks=view.map(r=>r.track);
 const count=q?'<p class="sub plCount" role="status">'+view.length+' '+tr('de','of')+' '+pl.tracks.length+'</p>':'';
 return count+(view.length?view.slice(0,take).map((r,i)=>{
  const react=pl.allowReactions===false?'':B('reactList',r.reaction?'<span>'+r.reaction+'</span>':icon('plSmile',false,21),'plReaction',r.i,tr('Reaccionar a ','React to ')+r.track.title);
  return row(r.track,i,'row',react)
 }).join('')+(view.length>take?B('more',tr('Mostrar más','Show more'),'choice'):''):
  empty('music',q?tr('Sin coincidencias','No matches'):tr('Añade tu primera canción','Add your first song')))
}
function listChip(cmd,key,label,arg='',on=false){
 return B(cmd,icon(key,false,17)+esc(label),'choice'+(on?' active':''),arg)
}
function playlistTool(cmd,key,label,description=label,sorted=false){
 return B(cmd,icon(key,false,20)+'<span>'+esc(label)+'</span>','plTool'+(sorted?' sorted':''),'',description)
}
function playlistDetail(p,pl){
 const tracks=pl.tracks,has=!!tracks.length;
 const mins=Math.round(tracks.reduce((sum,t)=>sum+(+t.duration||0),0)/60);
 const total=(mins>=60?Math.floor(mins/60)+' h ':'')+mins%60+' min';
 const sorted=pl.order&&pl.order!=='original';
 const order=sorted?listOrders()[pl.order]:tr('Ordenar','Sort');
 const play=()=>B('listPlay',icon('play',true,23),'icon plPlay','',tr('Reproducir','Play'));
 const find=tr('Buscar en la playlist','Search in playlist');
 return `<div class="plDetail ${clean(p.find)?'finding':''}">
 <header class="plTop">${I('back','back','Volver')}<strong class="grow cut">${esc(pl.name)}</strong>${has?play():''}${I('editList','more',tr('Opciones de playlist','Playlist options'))}</header>
 <label class="field plSearch">${icon('search',false,19)}<input type="search" id="plFind" maxlength="100" aria-label="${find}" placeholder="${find}" value="${esc(p.find)}"></label>
 <div class="plCover">${artwork(profilePic(pl.image)?{cover:pl.image}:tracks.find(t=>t.cover),true,'plBlur')}
 ${B('listInfo',playlistArt15(pl,true),'plPoster','',tr('Editar portada y datos','Edit cover and details'))}
 <h1>${esc(pl.name)}</h1>${pl.description?'<p>'+esc(pl.description)+'</p>':''}
 <div class="line plBy">${avatar()}<strong class="cut">${esc(trimmedName())}</strong></div>
 <div class="line plMain"><span class="sub grow">${tracks.length} ${tr('pistas','tracks')}${mins?' · '+total:''}</span>
 ${has?I('plDownload','download',tr('Descargar playlist','Download playlist'))+I('sharePlaylist','share','Compartir playlist')+I('mix','shuffle','Mezclar')+play():''}</div></div>
 <div class="plActions" role="group" aria-label="${tr('Acciones de playlist','Playlist actions')}">
 ${playlistTool('pickTracks','plus',tr('Agregar','Add'))+
 (has?playlistTool('arrangeTracks','grip',tr('Editar','Edit'))+playlistTool('plSelect','plSelect',tr('Seleccionar','Select'))+
 playlistTool('plOrder',sorted?(pl.desc?'down':'up'):'align',tr('Ordenar','Sort'),order,sorted):'')+
 playlistTool('listInfo','edit',tr('Datos','Details'),tr('Nombre y datos','Name and details'))}
 </div>
 <div id="plResults">${listResults(p,pl)}</div></div>`
}
function foldList(){
 const el=main.querySelector('.plDetail');if(!el)return;
 const edge=el.querySelector('.plTop').getBoundingClientRect().bottom;
 const compact=el.querySelector('.plBy').getBoundingClientRect().bottom<=edge+1;
 const folded=el.querySelector('.plMain').getBoundingClientRect().bottom<=edge+1;
 el.classList.toggle('compactTitle',compact);
 el.classList.toggle('folded',folded)
}
function searchList(value){
 const p=page(),pl=db.lists[p.pl];p.find=value;take=60;
 $('.plDetail').classList.toggle('finding',!!clean(value));
 $('#plResults').innerHTML=listResults(p,pl);
 main.scrollTop=0;foldList()
}
let metadata=null;
function listInfo(){
 const pl=db.lists[page().pl];
 metadata={pl,image:pl.image||'',style:pl.style||'',enabled:pl.allowReactions!==false};
 show('listInfo',tr('Nombre y datos','Name and details'),
 `<div class="plFields">${B('choosePicture',playlistArt15(pl,true),'plPicture','playlistDraft',tr('Cambiar portada','Change cover'))}
 <div><input aria-label="${tr('Nombre','Name')}" id="plName" maxlength="100" value="${esc(pl.name)}">
 <textarea id="plDescription" maxlength="320" aria-label="${tr('Descripción','Description')}" placeholder="${tr('Añade una descripción','Add a description')}">${esc(pl.description)}</textarea></div></div>
 <div class="choices plDesigns">${['', 'nova','tide','ember'].map((k,i)=>B('plStyle',i?'Aa':icon('grid',false,18),'plSwatch '+k,k,[tr('Portada automática','Auto cover'),'Nova','Tide','Ember'][i])).join('')+listChip('choosePicture','custom',tr('Galería','Gallery'),'playlistDraft')}</div>
 <div class="plAllow"></div>
 <div class="line plConfirm">${choice('close',tr('Cancelar','Cancel'),'',false)+primary('saveInfo','check',tr('Guardar','Save'))}</div>`);
 paintInfo()
}
function styledPoster(pl){
 if(!['nova','tide','ember'].includes(pl.style))return '';
 return '<span class="mosaic plDesign '+pl.style+'"><b>'+esc(Array.from(pl.name.trim()).slice(0,2).join('').toUpperCase())+'</b></span>'
}
function paintInfo(){
 const m=metadata;
 $('.plPicture').innerHTML=playlistArt15({...m.pl,name:$('#plName').value||m.pl.name,image:m.image,style:m.style},true);
 $('.plAllow').innerHTML=action('toggleReactions','heart',tr('Reacciones en este teléfono','Reactions on this phone'),'',m.enabled?tr('Activadas','On'):tr('Desactivadas','Off'));
 $('.plAllow button').setAttribute('aria-pressed',String(m.enabled));
 $$('[data-do=plStyle]').forEach(b=>b.setAttribute('aria-pressed',String(!m.image&&m.style===b.dataset.a)))
}
function infoPatch(){
 return {name:$('#plName').value.trim(),description:$('#plDescription').value.trim(),image:metadata.image,style:metadata.style,allowReactions:metadata.enabled}
}
function infoChanged(){
 const pl=metadata.pl,m=infoPatch();
 return m.name!==pl.name||m.description!==(pl.description||'')||m.image!==(pl.image||'')||m.style!==(pl.style||'')||m.allowReactions!==(pl.allowReactions!==false)
}
function listMenu(){
 const pl=db.lists[page().pl],has=!!pl.tracks.length;
 show('edit',tr('Opciones de playlist','Playlist options'),'<div class="line plPreview">'+playlistArt15(pl)+title(pl.name,pl.tracks.length+' '+tr('pistas','tracks'))+'</div>'+
 (has?action('sharePlaylist','share','Compartir playlist')+action('plDownload','download','Descargar todas'):'')+
 action('pickTracks','plus','Añadir canciones')+(has?action('arrangeTracks','grip',tr('Editar playlist','Edit playlist')):'')+
 action('listInfo','edit',tr('Nombre y datos','Name and details'))+action('listInfo','custom',tr('Crear o cambiar portada','Create or change cover'))+
 (has?action('plOrder','align',tr('Ordenar','Sort'))+action('plCopy','list',tr('Agregar a otra playlist','Add to another playlist')):'')+
 action('pinList','heart',pl.pinned?'Desfijar playlist':'Fijar playlist')+action('folderList','library','Organizar en carpeta','',pl.folder||'')+
 action('deleteList','trash','Eliminar playlist'))
}
const playlistActions={
 listInfo,editList:listMenu,
 plDownload:()=>download(db.lists[page().pl].tracks),
 plCopy:()=>pickList(db.lists[page().pl].tracks),
 listPlay(){if(!visibleTracks.length)return toast(tr('Sin coincidencias','No matches'));commands.albumStart()},
 plStyle(k){metadata.style=k;metadata.image='';paintInfo()},
 toggleReactions(){metadata.enabled=!metadata.enabled;paintInfo()},
 saveInfo(){
  const patch=infoPatch();if(!patch.name)return toast(tr('Escribe un nombre','Enter a name'));
  if(metadata.pl!==db.lists[page().pl])return toast(tr('La playlist cambió','Playlist changed'));
  if(editPlaylist(page().pl,patch)){metadata=null;close();draw()}
 },
 plOrder(){
  const pl=db.lists[page().pl];
  show('plOrder',tr('Clasificar por','Sort by'),Object.entries(listOrders()).map(([k,label])=>{
   const active=k===(pl.order||'original');
   return B('plSort','<span class="grow">'+label+'</span>'+(active?icon(k==='original'?'check':pl.desc?'down':'up'):''),
    'action'+(active?' active':''),k)
  }).join(''))
 },
 plSort(k){
  const p=page(),pl=db.lists[p.pl];
  if(editPlaylist(p.pl,{order:k,desc:k!=='original'&&(k===pl.order?!pl.desc:k==='recent')})){
   close();take=60;draw()
  }
 },
 plSelect(){arrangeTracks(true)},
 reactList(i){
  const pl=db.lists[page().pl];
  const t=pl.tracks[i];
  const label=tr('Elemento agregado por ','Added by ')+trimmedName();
  show('plReact',tr('Reaccionar','React'),'<div class="plSong"><div>'+artwork(t,true)+avatar()+'</div>'+
   title(t.title,t.artist||'')+'<small>'+esc(label)+'</small></div><div class="plEmoji">'+reactions.map((e,j)=>B('plReact',e,'choice'+(pl.reactions?.[i]===e?' active':''),i+'-'+j)).join('')+'</div>'+
   (pl.reactions?.[i]?action('plReact','minus',tr('Quitar reacción','Remove reaction'),i+'-clear'):''))
 },
 plReact(key){
  const [i,j]=key.split('-'),pl=db.lists[page().pl],items=listPositions(pl);
  items[i].reaction=reactions[j]||'';
  if(editPlaylist(page().pl,{reactions:items.map(r=>r.reaction)})){close();draw()}
 }
};

let arrangement=null;
function arrangeTracks(select=false,source=null){
 const p=source||page();if(!p)return;
 const owner=db.lists[p.pl],rows=listPositions(owner||{tracks:songs(p.files||tracksOf(p))});
 if(!rows.length)return;
 arrangement={p,owner,rows,original:rows,mode:'original',history:[],future:[],offline:false,limit:60,selected:new Set(),select:select===true,direct:select===true};
 const label=p.key==='offline'?tr('Descargas','Downloads'):owner?tr('Editar playlist','Edit playlist'):tr('Buscar canciones','Find songs');
 arrangement.label=label;
 show('arrange',label,
  '<label class="field">'+icon('search',false,19)+'<input id="arrangeQuery" type="search" autocomplete="off" maxlength="100" aria-label="'+tr('Buscar en esta lista','Search this list')+'" placeholder="'+tr('Canción, artista o álbum','Track, artist or album')+'"></label>'+
  '<div class="nbArrangeTools"></div><div class="nbArrangeCount" role="status"></div><div id="arrangeRows"></div><div class="nbArrangeFoot"></div>');
 if(owner){
  sheet.classList.add('plEditor');
  $('#arrangeQuery').value=p.find||''
 }
 paintArrangement(true)
}
function arrangementHeader(a){
 const header=sheet.querySelector('header');
 const mode=a.select?'select':a.owner?'edit':'find';
 if(header.dataset.mode===mode)return;
 header.dataset.mode=mode;
 sheet.classList.toggle('isSelecting',a.select);
 if(a.select){
  const back=a.direct&&a.rows===a.original?'close':'arrangeSelect';
  header.innerHTML=I(back,'back',tr('Volver','Back'))+'<h2 class="grow cut">'+tr('Seleccionar canciones','Select songs')+'</h2>'+
   B('arrangeAll',tr('Todas','All'),'selectAll');
 }else if(a.owner){
  header.innerHTML=I('close','back',tr('Volver','Back'))+'<h2 class="grow cut">'+a.label+'</h2><div class="line plHistory"></div>'+B('arrangeSave',tr('Guardar','Save'),'plSave')
 }else header.innerHTML='<h2 class="grow cut">'+a.label+'</h2>'+I('close','close',tr('Cerrar','Close'))
}
function arrangeRow({track:t,i},k,a,matches,filtered,edit){
  if(a.select){
   const pressed=a.selected.has(i);
   return '<button class="nbArrangeRow pickRow" data-do="arrangeMark" data-a="'+i+'" aria-pressed="'+pressed+'">'+
    '<span class="pickCheck">'+icon('check',false,15)+'</span>'+listArt(t)+
    '<span class="grow"><strong>'+esc(t.title)+'</strong><small><span class="pickStatus">'+offlineMark(t.id)+'</span>'+esc(t.artist)+'</small></span>'+
    (t.duration?'<span class="pickTime">'+time(t.duration)+'</span>':'')+'</button>'
  }
  const left=edit?I('arrangeRemove','plMinus',tr('Quitar','Remove')+' · '+t.title,i,false,20):'';
  const controls=edit&&!filtered?
   '<div class="plSteps">'+(k?I('arrangeUp','up',tr('Subir','Move up')+' · '+t.title,i,false,16):'')+
   (k+1<matches.length?I('arrangeDown','down',tr('Bajar','Move down')+' · '+t.title,i,false,16):'')+'</div>'+
   I('arrangeGrip','grip',tr('Arrastrar o mover con las flechas','Drag or use arrow keys')+' · '+t.title,i):'';
  return '<div class="nbArrangeRow" data-pos="'+i+'">'+left+
   B('arrangePlay',listArt(t)+title(t.title,[t.artist,t.duration?time(t.duration):''].filter(Boolean).join(' · ')),'line grow',k)+controls+'</div>'
}
// Selection uses playlist positions. File actions use unique library IDs.
function selectionFiles(a){
 const saved=new Set(),missing=new Map();
 for(const i of a.selected){
  const t=a.byIndex.get(i);
  if(!t?.id?.startsWith('https://'))continue;
  if(downloadedIds.has(t.id))saved.add(t.id);
  else if(canDownload(t))missing.set(t.id,t)
 }
 return {saved:[...saved],missing:[...missing.values()]}
}
function pickAction(cmd,key,label,n){
 return n?B(cmd,icon(key,false,19)+'<span>'+esc(label)+'</span><b>'+n+'</b>','pickAction','',label+' · '+n):''
}
function updateSelection(a){
 const count=a.selected.size,all=sheet.querySelector('.selectAll');
 all.disabled=!a.shown.length;
 all.textContent=a.shown.length&&a.shown.every(r=>a.selected.has(r.i))?tr('Ninguna','None'):tr('Todas','All');
 const shown=a.shown.length===a.rows.length?a.rows.length:a.shown.length+' '+tr('de','of')+' '+a.rows.length;
 $('.nbArrangeCount').textContent=(count?count+' '+(count===1?tr('seleccionada','selected'):tr('seleccionadas','selected'))+' · ':'')+shown+' '+(a.rows.length===1?tr('pista','track'):tr('pistas','tracks'));
 const {saved,missing}=selectionFiles(a);
 const files=pickAction('arrangeDownload','download',tr('Descargar','Download'),missing.length)+
  pickAction('arrangeDeleteFiles','trash',tr('Borrar descargas','Delete downloads'),saved.length);
 const foot=$('.nbArrangeFoot');
 const html=(files?'<div class="pickFiles">'+files+'</div>':'')+
   (a.owner?pickAction('arrangeRemoveMany','plMinus',tr('Quitar de lista','Remove from playlist'),count):'');
 if(foot.dataset.actions!==html){
  foot.innerHTML=html;foot.dataset.actions=html;
  if(html)animate(foot,[{opacity:.65,transform:'translateY(5px)'},{opacity:1,transform:'none'}],145)
 }
}
function updateSelectionTransfer(id,changed){
 const a=arrangement;
 if(!a?.select||!a.byIndex)return;
 const slots=a.statusSlots.get(id);
 if(slots){
  const mark=offlineMark(id);
  for(const slot of slots)if(slot.dataset.mark!==mark){slot.innerHTML=mark;slot.dataset.mark=mark}
 }
 if(changed&&a.selected.size){
  for(const i of a.selected)if(a.byIndex.get(i)?.id===id){updateSelection(a);break}
 }
}
function refreshPicks(a){
 for(const node of $$('#arrangeRows .pickRow'))node.setAttribute('aria-pressed',String(a.selected.has(+node.dataset.a)));
 updateSelection(a)
}
function applyFileSelection(remove){
 const a=arrangement;
 if(!a?.select||!a.selected.size)return;
 const files=selectionFiles(a);
 const done=remove?removeSaved(files.saved):download(files.missing,!!a.owner);
 if(done&&a===arrangement){a.selected.clear();refreshPicks(a)}
}
function paintArrangement(reset=false,focus){
 const a=arrangement;if(!a||dialog!=='arrange')return;
 const query=clean($('#arrangeQuery').value),ids=a.offline?new Set(library.map(t=>t.id)):null;
 arrangementHeader(a);
 const order=a.direct&&a.select&&a.rows===a.original?a.owner?.order:null;
 const view=order&&order!=='original'?sortPositions(a.rows,order,a.owner.desc):a.rows;
 const matches=view.filter(item=>(!ids||ids.has(item.track.id))&&listMatches(item.track,query));
 const filtered=!!(query||ids),edit=!!a.owner,changed=a.rows!==a.original;
 const list=$('#arrangeRows'),scroll=reset?0:list.scrollTop;
 const duplicate=a.rows.length-new Set(a.rows.map(r=>r.track.id)).size;
 a.shown=matches;
 const tools=$('.nbArrangeTools'),left=tools.firstChild?.scrollLeft||0;
 tools.hidden=a.select;
 if(!a.select){
 tools.innerHTML='<div class="choices">'+Object.entries(listOrders()).map(([k,v])=>choice('arrangeSort',v,k,a.mode===k)).join('')+
  choice('arrangeOffline',tr('Sin conexión','Offline'),'saved',a.offline)+'</div>';
 tools.firstChild.scrollLeft=left;
 $('[data-do=arrangeOffline]').setAttribute('aria-pressed',String(a.offline));
 $('.nbArrangeCount').textContent=matches.length+' '+tr('de','of')+' '+a.rows.length+' '+tr('pistas','tracks');
 }
 if(edit&&!a.select){
  const hist=$('.plHistory');
  hist.hidden=!a.history.length&&!a.future.length;
  sheet.querySelector('header h2').hidden=!hist.hidden;
  hist.innerHTML=I('arrangeUndo','plUndo',tr('Deshacer','Undo'))+I('arrangeRedo','plRedo',tr('Rehacer','Redo'));
  hist.firstChild.disabled=!a.history.length;hist.lastChild.disabled=!a.future.length;
  $('.plSave').disabled=!changed;
 }
 list.innerHTML=matches.slice(0,a.limit).map((r,k)=>arrangeRow(r,k,a,matches,filtered,edit)).join('')+(matches.length>a.limit?B('arrangeMore',tr('Mostrar más','Show more'),'choice'):'')||
 empty('search',tr('No hay coincidencias.','No matching tracks.'));
 if(a.select){
  a.byIndex=new Map(a.rows.map(r=>[r.i,r.track]));
  a.statusSlots=new Map();
  for(const node of list.querySelectorAll('.pickRow')){
   const id=a.byIndex.get(+node.dataset.a).id;
   if(!a.statusSlots.has(id))a.statusSlots.set(id,[]);
   a.statusSlots.get(id).push(node.querySelector('.pickStatus'))
  }
  updateSelection(a)
 }else{
  const foot=$('.nbArrangeFoot');
  a.statusSlots=null;
  delete foot.dataset.actions;
  const select=choice('arrangeSelect',tr('Seleccionar','Select'),'',false);
  foot.innerHTML=edit?
   select+(duplicate&&!filtered?B('arrangeDedupe',tr('Quitar duplicados','Remove duplicates')+' · '+duplicate,'choice'):'')+
   (!changed&&matches.length?I('arrangePlay','play',tr('Reproducir resultados','Play results'),'0'):''):
   (a.p.key?select:'')+(matches.length?primary('arrangePlay','play',tr('Reproducir resultados','Play results'),'0'):'')
 }
 list.scrollTop=scroll;
 if(focus!=null){
  const el=list.querySelector('[data-pos="'+focus+'"] [data-do=arrangeGrip]');
  if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}
 }
}
function arrangeChange(rows,mode,focus,reset=false){
 const a=arrangement;
 if(a.owner){
  a.history.push({rows:a.rows,mode:a.mode});
  if(a.history.length>40)a.history.shift();
  a.future=[];
 }
 a.rows=rows.length===a.original.length&&rows.every((r,i)=>r===a.original[i])?a.original:rows;
 a.mode=mode;a.selected.clear();paintArrangement(reset,focus)
}
function stepHistory(redo){
 const a=arrangement,old=(redo?a.future:a.history).pop();if(!old)return;
 (redo?a.history:a.future).push({rows:a.rows,mode:a.mode});
 a.rows=old.rows;a.mode=old.mode;a.selected.clear();paintArrangement()
}
function arrangeMove(value,delta){
 const a=arrangement;if(!a?.owner||a.offline||a.select||clean($('#arrangeQuery').value)||!delta)return;
 const at=a.rows.findIndex(r=>r.i===+value),to=at+delta;
 if(at<0||to<0||to>=a.rows.length)return;
 const rows=a.rows.slice();rows.splice(to,0,rows.splice(at,1)[0]);
 a.limit=Math.max(a.limit,to+1);
 arrangeChange(rows,'manual',+value)
}
const arrangeActions={
 ...playlistActions,arrangeTracks,
 arrangeOffline(){arrangement.offline=!arrangement.offline;arrangement.limit=60;paintArrangement(true)},
 arrangeMore(){arrangement.limit+=80;paintArrangement()},
 arrangeSort(k){
  const a=arrangement;if(!a||!Object.hasOwn(listOrders(),k)||a.mode===k)return;
  arrangeChange(sortPositions(a.rows,k,k==='recent'),k,null,true)
 },
 arrangeUp:i=>arrangeMove(i,-1),arrangeDown:i=>arrangeMove(i,1),
 arrangeRemove(i){arrangeChange(arrangement.rows.filter(r=>r.i!==+i),arrangement.mode)},
 arrangeSelect(){const a=arrangement;a.select=!a.select;a.selected.clear();paintArrangement()},
 arrangeMark(i){
  const a=arrangement;
  if(!a?.select||!a.byIndex.has(+i))return;
  if(!a.selected.delete(+i))a.selected.add(+i);
  const node=sheet.querySelector('.pickRow[data-a="'+(+i)+'"]');
  node?.setAttribute('aria-pressed',String(a.selected.has(+i)));
  updateSelection(a)
 },
 arrangeAll(){
  const a=arrangement;if(!a?.select)return;
  const {shown,selected}=a,remove=shown.every(r=>selected.has(r.i));
  shown.forEach(r=>remove?selected.delete(r.i):selected.add(r.i));refreshPicks(a)
 },
 arrangeDownload:()=>applyFileSelection(false),
 arrangeDeleteFiles:()=>applyFileSelection(true),
 arrangeRemoveMany(){
  const a=arrangement;if(!a.selected.size)return;
  a.select=false;arrangeChange(a.rows.filter(r=>!a.selected.has(r.i)),a.mode)
 },
 arrangeDedupe(){
  const a=arrangement;if(!a?.owner||a.offline||clean($('#arrangeQuery').value))return;
  const ids=new Set();
  arrangeChange(a.rows.filter(r=>!ids.has(r.track.id)&&ids.add(r.track.id)),a.mode)
 },
 arrangeUndo:()=>stepHistory(false),arrangeRedo:()=>stepHistory(true),
 arrangePlay(i){
  const a=arrangement;if(!a?.shown[+i])return;
  if(a.owner&&a.rows!==a.original)return toast(tr('Guarda los cambios antes de reproducir.','Save changes before playing.'));
  if(state.shuffle)send('shuffle');
  start(a.shown.map(r=>r.track),+i)
 },
 arrangeSave(){
  const a=arrangement;if(!a?.owner||a.p!==page()||db.lists[a.p.pl]!==a.owner)return toast(tr('La playlist cambió. Vuelve a abrirla.','Playlist changed. Reopen it.'));
  if(!editPlaylist(a.p.pl,{...positionPatch(a.rows),order:'original',desc:false}))return;
  a.p.find='';arrangement=null;close();draw();toast(tr('Playlist guardada','Playlist saved'))
 },
 plContinue(){sheet.querySelector('.plWarning')?.remove();for(const el of sheet.children)el.inert=false},
 plDiscard(){commands.plContinue();metadata=null;arrangement=null;close()}
};
function guardList(){
 if($('.plWarning')){commands.plContinue();return true}
 if(!(dialog==='arrange'&&arrangement?.owner&&arrangement.rows!==arrangement.original)&&
    !(dialog==='listInfo'&&metadata&&infoChanged()))return false;
 const el=document.createElement('div');el.className='plWarning';
 el.innerHTML='<div role="alertdialog" aria-modal="true" aria-labelledby="plQuestion"><h2 id="plQuestion">'+tr('¿Descartar los cambios?','Discard changes?')+'</h2><p class="sub">'+
 tr('Se perderán los cambios sin guardar.','Unsaved changes will be lost.')+'</p>'+
 primary('plContinue','edit',tr('Seguir editando','Keep editing'))+choice('plDiscard',tr('Descartar','Discard'),'',false)+'</div>';
 for(const child of sheet.children)child.inert=true;
 sheet.append(el);sheet.scrollTop=0;el.querySelector('button').focus({preventScroll:true});
 return true
}

// Keep the captured handle attached until pointerup. Translate its neighbors to
// preview the destination without rewriting the model for every pointer move.
function setupPlaylist(){
 setupQueueSwipe();
 let foldFrame;
 main.addEventListener('scroll',()=>{
  if(!foldFrame&&main.classList.contains('listPage'))foldFrame=requestAnimationFrame(()=>{foldFrame=0;foldList()})
 },{passive:true});
 main.addEventListener('input',e=>{if(e.target.id==='plFind')searchList(e.target.value)});
 sheet.addEventListener('input',e=>{if(e.target.id==='plName'&&metadata?.style)paintInfo()});
 sheet.addEventListener('keydown',e=>{
  if(e.target.dataset.do!=='arrangeGrip'||!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();arrangeMove(e.target.dataset.a,e.key==='ArrowUp'?-1:1)
 });
 sheet.addEventListener('pointerdown',e=>{
  const grip=e.target.closest('[data-do=arrangeGrip]');
  if(!grip||!e.isPrimary||e.button!==0)return;
  e.preventDefault();
  const list=$('#arrangeRows'),el=grip.closest('.nbArrangeRow'),a=arrangement;
  const from=Array.prototype.indexOf.call(list.children,el);
  const h=el.getBoundingClientRect().height,scroll=list.scrollTop;
  const bounds=list.getBoundingClientRect();
  let y=e.clientY,frame=0,to=from,done=false;
  function update(){
   if(done||!grip.isConnected||a!==arrangement)return;
   const speed=y<bounds.top+42?-Math.min(14,(bounds.top+42-y)/3):y>bounds.bottom-42?Math.min(14,(y-bounds.bottom+42)/3):0;
   if(speed)list.scrollTop+=speed;
   if(speed>0&&a.limit<a.rows.length&&list.scrollTop+list.clientHeight>=list.scrollHeight-80){
    const more=list.querySelector('[data-do=arrangeMore]');
    if(more){
     const n=a.limit;a.limit+=60;
     for(let i=n;i<Math.min(a.limit,a.rows.length);i++)more.insertAdjacentHTML('beforebegin',arrangeRow(a.rows[i],i,a,a.rows,false,true));
     if(a.limit>=a.rows.length)more.remove()
    }
   }
   const dy=y-e.clientY+list.scrollTop-scroll;
   const next=Math.max(0,Math.min(Math.min(a.limit,a.rows.length)-1,from+Math.round(dy/h)));
   if(next!==to){
    for(let i=Math.min(from,to,next);i<=Math.max(from,to,next);i++){
     if(i!==from)list.children[i].style.transform=i>from&&i<=next?'translateY(-100%)':i<from&&i>=next?'translateY(100%)':''
    }
    to=next
   }
   el.style.transform='translateY('+dy+'px)';
   if(speed)frame=requestAnimationFrame(update)
  }
  function move(event){
   if(event.pointerId!==e.pointerId)return;
   y=event.clientY;cancelAnimationFrame(frame);update()
  }
  function finish(event){
   if(event.pointerId!==e.pointerId||done)return;
   done=true;cancelAnimationFrame(frame);
   grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=grip.onpointermove=null;
   if(!grip.isConnected||arrangement!==a)return;
   if(event.type==='pointerup'&&from!==to)arrangeMove(grip.dataset.a,to-from);
   else paintArrangement()
  }
  grip.setPointerCapture(e.pointerId);
  grip.onpointermove=move;grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=finish;
  el.classList.add('plLift')
 })
}

// Commit on release only, so scrolling and reversing a drag are harmless.
function swipeRow(html){
 return '<div class="plSwipe"><div class="plReveal" aria-hidden="true">'+icon('plQueue')+'</div><div class="plReveal saveSide" aria-hidden="true">'+icon('download')+'</div>'+html+'</div>'
}
function setupQueueSwipe(){
 let drag=null,suppress=null;
 main.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  suppress=null;
  const line=e.target.closest('.plSwipe [data-do=row]');
  if(!line||db.disableSwipe)return;
  const row=line.closest('.row'),box=row.parentElement;
  drag={line,row,box,id:e.pointerId,x:e.clientX,y:e.clientY,track:visibleTracks[+line.dataset.a],
   threshold:Math.min(84,Math.max(48,box.clientWidth*.20)),active:false}
 });
 main.addEventListener('pointermove',e=>{
  const d=drag;if(!d||d.id!==e.pointerId)return;
  const x=e.clientX-d.x,y=e.clientY-d.y;
  if(!d.active){
   if(Math.hypot(x,y)<9)return;
   if(Math.abs(x)<=Math.abs(y)||!d.line.isConnected){drag=null;return}
   d.active=true;d.line.setPointerCapture(d.id);d.box.classList.add('pulling')
  }
  const distance=Math.abs(x),pull=Math.min(distance,d.threshold)+Math.min(30,Math.max(0,distance-d.threshold)*.22);
  d.box.style.setProperty('--pull',Math.sign(x)*pull+'px');
  d.box.classList.toggle('armed',distance>=d.threshold)
 });
 function finish(e){
  const d=drag;if(!d||d.id!==e.pointerId)return;
  if(e.type==='lostpointercapture'&&e.target!==d.line)return;
  drag=null;if(!d.active)return;
  d.box.classList.remove('pulling','armed');d.box.style.removeProperty('--pull');
  if(e.type!=='pointerup'||!d.box.isConnected)return;
  suppress=d.box;
  const dx=e.clientX-d.x;
  if(Math.abs(dx)<d.threshold||!d.track||d.track.kind!=='song')return;
  if(dx<0)return download([d.track]);
  autoTail=null;send('enqueue',{song:d.track,next:true});
  toast(tr('Siguiente en la cola','Playing next'))
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])main.addEventListener(event,finish);
 main.addEventListener('click',e=>{
  if(e.detail&&suppress?.contains(e.target)){e.stopPropagation();e.preventDefault()}
  suppress=null
 },true)
}
