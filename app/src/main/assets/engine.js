'use strict';
// NextUI 2. Only the bundled renderer owns executable code, CSS and actions.
// Parsed packages remain plain serializable data. No dynamic code or remote URLs.
const NextUI=(()=>{
 const colors=/^#[0-9a-f]{6}$/i;
 const slots=['board','old','discover','picks','shelves','clips','more','genresGrid'];
 const sources=['featured','recent','likes','local','discovery','quick','albums','videos','history'];
 const actions=['explore','openWorld','pcOpen','inbox','looks','dj','library','search','likes','offline','history','eq','storeOpen','playback'];
 const presets={
  material:['glass','solid','line','soft'],font:['system','serif','mono','hand'],
  motion:['slide','fade','zoom','rise','none'],nav:['labels','icons','pill'],
  mini:['compact','disc','bar'],library:['shelves','list','tiles'],search:['grid','chips','tiles'],
  profile:['classic','cards','compact'],lyrics:['system','hand','serif','mono'],
  skip:['single','double','ring'],shape:['plain','circle','pill','glass','squircle','halo'],
  progress:['solid','thin','bars','wave','light','steps'],backdrop:['art','black','tint'],
  cover:['classic','ripple','turntable','round','immersive','poster','green','dial'],
  playerLayout:['standard','reverse','center'],alignment:['start','center','end']
 };
 const bounds={radius:[0,40],blur:[0,24],gap:[4,28],angle:[0,360],speed:[60,150],columns:[1,4]};
 const fields=['version','home','wide','libraryOrder','playerOrder','transport','background','surface','ink','secondary','end','glass','labels',...Object.keys(presets),...Object.keys(bounds)];
 const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
 const safeText=(s,max)=>typeof s==='string'&&s.trim().length&&s.length<=max&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s);
 const keys=(o,list)=>record(o)&&Object.keys(o).every(k=>list.includes(k));
 const range=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
 const subset=(v,options)=>Array.isArray(v)&&v.length>0&&v.length<=options.length&&new Set(v).size===v.length&&v.every(k=>options.includes(k));
 const orders={libraryOrder:['quick','lists','tracks'],playerOrder:['title','seek','controls'],transport:['shuffle','prev','toggle','next','repeat']};
 function valid(e){
  try{
   if(!keys(e,fields)||e.version!==2||JSON.stringify(e).length>24000)return false;
   for(const k of ['background','surface','ink','secondary','end'])if(k in e&&(typeof e[k]!=='string'||!colors.test(e[k])))return false;
   for(const [k,v] of Object.entries(presets))if(k in e&&!v.includes(e[k]))return false;
   for(const [k,v] of Object.entries(bounds))if(k in e&&!range(e[k],...v))return false;
   for(const [k,v] of Object.entries(orders))if(k in e&&(!subset(e[k],v)||e[k].length!==v.length))return false;
   if('glass' in e&&typeof e.glass!=='boolean')return false;
   if('labels' in e&&(!keys(e.labels,['home','library','search','user'])||!Object.values(e.labels).every(v=>safeText(v,16))))return false;
   function tree(list){
    const used=new Set();
    let count=0,total=0,hasContent=false;
    function node(n,depth){
     if(++count>48||depth>4)return false;
     if(typeof n==='string'){
      if(!slots.includes(n)||used.has(n)||depth>0)return false;
      used.add(n);hasContent=true;return true
     }
     if(!record(n))return false;
     if('when' in n&&!['online','offline','playing','history','likes','always'].includes(n.when))return false;
     if('columns' in n&&!range(n.columns,1,4))return false;
     if('title' in n&&!safeText(n.title,72))return false;
     switch(n.type){
      case 'stack':case 'grid':case 'panel':
       return keys(n,['type','when','columns','children','title'])&&Array.isArray(n.children)&&n.children.length>0&&n.children.length<=16&&n.children.every(c=>node(c,depth+1));
      case 'text':
       return keys(n,['type','when','title','size'])&&!!n.title&&['small','heading','display'].includes(n.size);
      case 'buttons':
       return keys(n,['type','when','items','columns'])&&subset(n.items,actions);
      case 'collection':
       total+=n.limit??6;hasContent=true;
       return keys(n,['type','when','source','title','caption','view','limit','columns','shape'])&&sources.includes(n.source)&&
        ['rail','tiles','list','hero','glass'].includes(n.view)&&(!('caption' in n)||safeText(n.caption,48))&&
        (!('shape' in n)||['square','circle','portrait','wide'].includes(n.shape))&&
        range(n.limit??6,1,24)&&total<=96;
      default:return false
     }
    }
    return Array.isArray(list)&&list.length>0&&list.length<=32&&list.every(n=>node(n,0))&&hasContent
   }
   return tree(e.home)&&(!('wide' in e)||tree(e.wide))
  }catch{return false}
 }
 const active=()=>activePack()?.engine;
 const playing=()=>kitPack(playerChoice('style'))?.engine;
 function enabled(n){
  switch(n.when){
   case 'online':return navigator.onLine;
   case 'offline':return !navigator.onLine;
   case 'playing':return !!current();
   case 'history':return !!db.history.length;
   case 'likes':return !!db.likes.length;
   default:return true
  }
 }
 function shortcut(k){
  const named={library:['library','Biblioteca','tab'],search:['search','Buscar','tab'],likes:['heart','Favoritos','list'],offline:['download','Descargas','list'],history:['clock','Historial','list'],eq:['eq','Sonido'],storeOpen:['storeBag','Nextbox Store'],playback:['tune','Reproducción']};
  const [glyph,s,cmd]=named[k]||shopButtons[k];
  return B(cmd||k,icon(glyph,false,19)+'<span>'+esc(ui(s))+'</span>','nxQuick',cmd?k:'',s)
 }
 function home(p,e){
  const data={featured:p.featured,recent:p.recent,likes:db.likes,local:library,history:db.history,discovery:p.discoveries,quick:p.quickTracks,albums:p.covers,videos:db.hideClips?[]:p.videos};
  const nodes=e.wide&&wide.matches?e.wide:e.home;
  let shown=0;
  function render(n){
   if(typeof n==='string'){
    if(p[n])shown++;
    return p[n]||''
   }
   if(!enabled(n))return '';
   const cols=' style="--nxCols:'+(n.columns||e.columns||2)+'"';
   const heading=n.title?'<h2>'+esc(n.title)+'</h2>':'';
   if(n.type==='text')return '<div class="nxText nx-'+n.size+'">'+esc(n.title)+'</div>';
   if(n.type==='buttons')return '<div class="nxButtons"'+cols+'>'+n.items.map(shortcut).join('')+'</div>';
   if(n.type==='collection'){
    if(db.hideAlbums&&n.source==='albums')return '';
    const a=(data[n.source]||[]).slice(0,n.limit||6);
    if(!a.length)return '';
    shown++;
    const cmd=['local','history','likes','recent'].includes(n.source)?'recent':n.source==='videos'?'watch':'feature';
    if(n.view==='glass')return prismRail(a,cmd,n.caption||'',n.title||'');
    const cards=a.map(t=>B(cmd,artwork(t,'onview')+title(t.title,t.artist||'')+(n.view==='hero'?icon('play',true,24):''),'nxCard',t.id,t.title)).join('');
    return '<section class="nxCollection"'+cols+'>'+(n.caption?'<small>'+esc(n.caption)+'</small>':'')+heading+
      '<div class="nxItems nx-'+n.view+' nx-'+(n.shape||'square')+(n.view==='rail'||n.view==='hero'?' rail':'')+'">'+cards+'</div></section>'
   }
   const body=n.children.map(render).join('');
   return body?'<section class="nxGroup nx-'+n.type+'"'+cols+'>'+heading+body+'</section>':''
  }
  const content=nodes.map(render).join('');
  const fallback=shown?'':p.board+p.old+p.emptyHome;
  return (nodes.includes('board')||!shown?'':topBar())+p.warning+'<div class="nxRoot">'+content+'</div>'+fallback
 }
 const wide=matchMedia('(min-width: 700px)');
 const redraw=()=>{if(active()&&db.started&&tab==='home'&&!page()&&player.hidden)draw()};
 if(wide.addEventListener)wide.addEventListener('change',redraw);else wide.addListener(redraw);
 function libraryPage(blocks){
  return (active()?.libraryOrder||orders.libraryOrder).map(k=>blocks[k]).join('')
 }
 function paint(){
  const e=active(),p=playing(),b=document.body;
  b.classList.toggle('nx',!!e);b.classList.toggle('nxPlayer',!!p);
  for(const k of ['font','material','alignment','mini','library','search','profile','nav','motion','lyrics','playerLayout']){
   const v=(k==='playerLayout'?p:k==='lyrics'?p||e:e)?.[k],attr='data-nx-'+k.toLowerCase();
   if(v)b.setAttribute(attr,v);else b.removeAttribute(attr)
  }
  const root=document.documentElement.style;
  if(e){
   const plain=db.highContrast||db.lightMode;
   for(const [k,v] of Object.entries({
    bg:e.background||'#0d1017',end:e.end||e.background||'#0d1017',surface:e.surface||'#202530',
    ink:e.ink||'#ffffff',muted:e.secondary||'#c2c8d3',angle:(e.angle??165)+'deg',gap:(e.gap??14)+'px',
    round:(e.radius??20)+'px',blur:plain?'none':'blur('+(e.blur??14)+'px) saturate(145%)'
   }))b.style.setProperty('--nx-'+k,v);
   if(e.radius!=null)root.setProperty('--radius',e.radius+'px');
   if(e.speed)root.setProperty('--motion',motion()?220*db.tempo*e.speed/100+'ms':'0ms')
  }
  if(p){
   const kit=kitPack(playerChoice('style'));
   player.style.setProperty('--accent',kit.accent);
   if(p.radius!=null)player.style.setProperty('--radius',p.radius+'px');
   if(p.cover!=='dial'){
    if(p.skip&&!db.playerKit?.skipStyle)player.dataset.skip=p.skip;
    if(p.shape&&!db.playerKit?.shape)b.dataset.shape=p.shape;
    if(p.progress&&!db.playerKit?.lineStyle)b.dataset.line=p.progress;
    if(p.backdrop)b.dataset.backdrop=p.backdrop
   }
  }
 }
 function arrange(){
  const e=playing();if(!e||e.cover==='dial'||state.video||stationVisible())return;
  if(e.playerOrder)e.playerOrder.forEach((k,i)=>{
   const el=player.querySelector(({title:'.trackBar',seek:'.timeline',controls:'.transport'})[k]);
   if(el)el.style.order=i
  });
  if(e.transport)e.transport.forEach((cmd,i)=>{
   const btn=player.querySelector('.transport [data-do="'+cmd+'"]');if(btn)btn.style.order=i
  })
 }
 function transition(){
  switch(active()?.motion){
   case 'zoom':return [{transform:'scale(.96)',opacity:.2},{transform:'none',opacity:1}];
   case 'rise':return [{transform:'translateY(24px)',opacity:.2},{transform:'none',opacity:1}];
   case 'fade':return [{opacity:0},{opacity:1}];
   default:return null
  }
 }
 return {valid,active,playing,paint,home,libraryPage,arrange,transition}
})();
