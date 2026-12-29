// Optional routes for the owner's existing Worker. Keep the legacy handler on misses.
// Bind LISTS (KV) and LIST_RATE (Cloudflare rate limiter) before enabling publication.
export async function playlistRoutes(request,env,legacy){
 const path=new URL(request.url).pathname;
 const reply=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method==='POST'&&path==='/v2/list'){
  const length=Number(request.headers.get('content-length'));
  if(!Number.isInteger(length)||length<=0||length>500000)return reply({},413);
  if(!env.LISTS||!env.LIST_RATE)return reply({},503);
  if(!(await env.LIST_RATE.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'})).success)return reply({},429);
  let selection;
  try{
   const {format,name,tracks}=await request.json();
   if(format!=='nyx-playlist-1'||typeof name!=='string'||name.length>140||!Array.isArray(tracks)||!tracks.length||tracks.length>1000)throw Error();
   selection={name,playlist:true,tracks:tracks.map(t=>{
    const u=new URL(t.id);
    if(t.kind!=='song'||u.protocol!=='https:'||u.port||u.username||u.password||u.href.length>1500||
       !/(^|\.)(youtube\.com|youtu\.be|soundcloud\.com|bandcamp\.com)$/.test(u.hostname))throw Error();
    const v=u.searchParams.get('v');u.search='';u.hash='';
    if(v&&/(^|\.)youtube\.com$/.test(u.hostname))u.searchParams.set('v',v);
    return {kind:'song',id:u.href,title:String(t.title||'').slice(0,180),artist:String(t.artist||'').slice(0,140),duration:Math.min(86400,Math.max(0,Number(t.duration)||0))};
   })};
  }catch{return reply({},400)}
  const id=crypto.randomUUID().replaceAll('-','');
  await env.LISTS.put('list:'+id,JSON.stringify(selection),{expirationTtl:604800});
  return reply({id},201);
 }
 const match=path.match(/^\/(v1\/item|s)\/([a-f0-9]{32})$/);
 if(match&&request.method==='GET'&&env.LISTS){
  const item=await env.LISTS.get('list:'+match[2],'json');
  if(item){
   if(match[1]==='s')return new Response('<meta charset="UTF-8"><meta name="viewport" content="width=device-width"><h1>Nextbox</h1><a href="nextbox://open/'+match[2]+'">Abrir playlist en Nextbox</a>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
   return reply(item,200);
  }
 }
 return legacy(request,env);
}
