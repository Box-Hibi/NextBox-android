const host='nextbox.boxhibi-bankai.workers.dev';
const app='io.github.boxhibi.nyxbox';
const fingerprint='89:6E:E7:EF:23:FB:3E:AD:A6:70:5C:6D:23:AC:1C:67:A9:5F:09:81:BC:BE:96:3A:A8:D2:28:36:67:53:62:18';
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; img-src https:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const clean=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,n):'';
const plain=(msg,status)=>new Response(msg,{headers,status});
function image(src){
 try{
  const url=new URL(src);
  if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
    /(^|\.)(ytimg\.com|googleusercontent\.com|ggpht\.com|sndcdn\.com|bcbits\.com)$/.test(url.hostname)){
   url.hash='';url.search='';return url.href.slice(0,900)
  }
 }catch{}
 return ''
}
function track(t){
 const url=new URL(t.id);
 if(url.protocol!=='https:'||url.port||url.username||url.password||url.href.length>1500||
   !/(^|\.)(youtube\.com|youtu\.be|soundcloud\.com|bandcamp\.com)$/.test(url.hostname))throw Error();
 const yt=/(^|\.)(youtube\.com|youtu\.be)$/.test(url.hostname);
 const k=url.searchParams.get('v')||url.pathname.split('/').pop();
 if(yt&&!/^[\w-]{11}$/.test(k))throw Error();
 url.search='';url.hash='';
 return {kind:'song',title:clean(t.title,180)||'Canción',artist:clean(t.artist,140),id:yt?'https://www.youtube.com/watch?v='+k:url.href,
  cover:yt?'https://i.ytimg.com/vi/'+k+'/hqdefault.jpg':image(t.cover)}
}
function landing(data,id){
 const first=data.tracks[0],title=esc(data.name),cover=esc(first.cover);
 const info=esc(data.playlist?'Playlist · '+data.tracks.length+' canciones':first.artist);
 const list=data.playlist?data.tracks.slice(0,4).map(t=>'<li>'+esc(t.title)+' <small>'+esc(t.artist)+'</small></li>').join(''):'';
 const url='https://'+host+'/s/'+id;
 return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>'+title+' · Nextbox</title><meta property="og:type" content="website"><meta property="og:site_name" content="Nextbox">'+
  '<meta property="og:title" content="'+title+'"><meta property="og:description" content="'+info+' · Abrir en Nextbox">'+
  '<meta property="og:url" content="'+url+'">'+(cover?'<meta property="og:image" content="'+cover+'"><meta name="twitter:card" content="summary_large_image">':'')+
  '<style>*{box-sizing:border-box}body{background:radial-gradient(ellipse at top,#43346a,#100e17 72%);color:white;font:16px system-ui;margin:0;min-height:100vh;display:grid;place-items:center}main{width:min(91vw,400px);padding:24px;background:#ffffff0e;border:1px solid #ffffff21;border-radius:28px;margin:5vh auto;overflow-wrap:anywhere}header{font-size:21px;font-weight:bold;letter-spacing:-1px;color:#acffe6}img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:16px;margin-top:20px}h1{font-size:28px;line-height:1.1;letter-spacing:-1px;margin-bottom:6px}small,p{color:#d4ccde;line-height:1.45}p{margin-top:0}li{margin-bottom:8px}ol{padding-left:20px}a{display:block;text-align:center;color:#201332;background:#cab3ff;padding:15px;border-radius:40px;text-decoration:none;font-weight:700;margin:20px 0 14px}</style>'+
  '<main><header>◉ Nextbox</header>'+(cover?'<img alt="" src="'+cover+'">':'')+'<h1>'+title+'</h1><p>'+info+'</p>'+(list?'<ol>'+list+'</ol>':'')+
  '<a href="intent://open/'+id+'#Intent;scheme=nextbox;package='+app+';end">Abrir en Nextbox</a><small>Necesitas Nextbox para Android. Si el botón no abre la app, pega este enlace en Buscar dentro de Nextbox.</small></main></html>'
}
export default {
 async fetch(request,env){
  const u=new URL(request.url),path=u.pathname;
  if(u.host!==host)return plain('Nextbox',404);
  if(path==='/.well-known/assetlinks.json')return Response.json([{relation:['delegate_permission/common.handle_all_urls'],target:{namespace:'android_app',package_name:app,sha256_cert_fingerprints:[fingerprint]}}],{headers});
  if(path==='/v1/share'&&request.method==='POST'){
   if(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('origin'))return plain('Solicitud inválida',403);
   if(!request.headers.has('content-length')||Number(request.headers.get('content-length'))>240000)return plain('Playlist demasiado grande',413);
   if(env.LIMIT&&!(await env.LIMIT.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'})).success)return plain('Espera un minuto',429);
   let data;
   try{
    const input=await request.json();
    if(!Array.isArray(input.tracks)||!input.tracks.length||input.tracks.length>1000)throw Error();
    const tracks=input.tracks.map(track);
    data={name:clean(input.name,100)||tracks[0].title,playlist:!!input.playlist||tracks.length>1,tracks}
   }catch{return plain('Selección inválida',400)}
   const id=crypto.randomUUID().replaceAll('-','');
   try{await env.SHARES.put(id,JSON.stringify(data))}catch{return plain('Inténtalo más tarde',503)}
   return Response.json({id},{headers})
  }
  const m=path.match(/^\/(s|v1\/item)\/([a-f0-9]{32})$/);
  if(!m||!['GET','HEAD'].includes(request.method))return plain('Nextbox · Abre un enlace a una canción o playlist.',404);
  const data=await env.SHARES.get(m[2],'json');
  if(!data)return plain('Enlace no disponible. Si es nuevo, vuelve a intentarlo en unos segundos.',404);
  if(m[1]==='v1/item')return Response.json(data,{headers});
  return new Response(landing(data,m[2]),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
 }
};
