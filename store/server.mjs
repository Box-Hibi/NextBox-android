import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const random=()=>randomBytes(32).toString('hex');
const hash=x=>createHash('sha256').update(x).digest('hex');
const valid=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const discord='https://discord.com/api/v10';
// Serve only fixed copy and locally generated values. Never reflect the OAuth query.
const issues={
 cancel:['Permiso cancelado','Si quieres conectar tu cuenta, vuelve a la tienda y autoriza a Nextbox.'],
 expired:['Enlace vencido','Inicia la vinculación de nuevo desde la tienda. Usa la última pestaña que se abra.'],
 cookie:['No se pudo verificar el navegador','Abre el enlace en el mismo navegador con las cookies habilitadas y vuelve a iniciar desde la tienda.'],
 config:['Discord no reconoció a Nextbox','Hay que revisar la configuración de la tienda. Tu cuenta no necesita cambios.'],
 code:['Autorización vencida','Cierra esta pestaña y vuelve a iniciar la vinculación en Nextbox.'],
 limited:['Discord está ocupado','Espera un par de minutos antes de volver a vincular.'],
 provider:['No se completó la conexión con Discord','Vuelve a Nextbox más tarde. Si se repite, indica el código de abajo.']
};
const tokenURL='https://discord.com/api/oauth2/token';
function clientHeaders(client,secret){
 return {Authorization:'Basic '+Buffer.from(client+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded','User-Agent':'NextboxStore/2.1 (+https://github.com/Box-Hibi/NextBox-android)'};
}
// A returned 429 is safe to defer. Never repeat an ambiguous timeout.
export function discordGate(request,clock=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 let until=0;
 const remaining=()=>Math.max(0,Math.ceil((until-clock())/1000));
 async function ask(url,options){
  for(let attempt=0;attempt<2;attempt++){
   if(remaining())return null;
   const result=await request(url,{...options,signal:AbortSignal.timeout(15000)});
   if(result.status!==429)return result;
   const h=result.headers.get('retry-after')?.trim();
   const body=await result.json().catch(()=>null);
   const header=h&&!Number.isFinite(Number(h))?(Date.parse(h)-clock())/1000:Number(h);
   const seconds=[header,Number(body?.retry_after)].filter(n=>Number.isFinite(n)&&n>0);
   const ms=seconds.length?Math.max(1000,Math.ceil(Math.max(...seconds)*1000)+250):60000;
   const wait=Number.isSafeInteger(ms)?ms:60000;
   until=Math.max(until,clock()+wait);
   console.warn('nextbox.discord backoff',remaining());
   if(attempt||wait>12000)return null;
   await sleep(wait)
  }
  return null
 }
 return {ask,remaining}
}
function returnPage(res,status,ticket,reason='provider',stage='callback',seconds=0){
 const nonce=random();
 const url=ticket?'nextbox://store/complete?ticket='+ticket:'';
 const [heading,copy]=ticket?['Vuelve a Nextbox','Si tú iniciaste esta solicitud en Nextbox para Android, pulsa el botón para terminar de vincular Discord en el mismo teléfono. Nunca te pediremos tu contraseña aquí.']:issues[reason]||issues.provider;
 const caption=reason==='limited'&&seconds>0?'Discord limitó las solicitudes. Espera '+(seconds>=120?Math.ceil(seconds/60)+' minutos':seconds+' segundos')+' antes de volver a vincular desde Nextbox.':copy;
 const action=ticket?'<a href="'+url+'">Abrir Nextbox</a>':'<small>NB · '+stage+' · '+reason+'</small>';
 res.writeHead(status,{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'nonce-"+nonce+"'; script-src 'none'; form-action 'none'",
  'X-Content-Type-Options':'nosniff'
 });
 res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Nextbox Store</title><style nonce="${nonce}">
 body{margin:0;background:radial-gradient(ellipse at top,#153433,#090a0e 65%);color:#f6f8fb;font:17px/1.5 system-ui;min-height:100vh;display:grid;place-items:center}
 main{max-width:25rem;padding:28px}strong{color:#4be5cd}h1{letter-spacing:-.04em;line-height:1.1;margin:28px 0 12px}
 p{color:#c9cdd4;margin:0 0 28px}a{display:block;text-align:center;background:#64efd3;color:#091c1f;text-decoration:none;padding:14px;border-radius:32px;font-weight:700}
 </style><main><strong>Nextbox Store</strong><h1>${heading}</h1><p>${caption}</p>${action}</main></html>`);
}
export function handler({origin,client,secret,storage,request=fetch}){
 const pending=new Map(),tickets=new Map();
 const gate=discordGate(request);
 const sweep=()=>{for(const map of [pending,tickets])for(const [k,v] of map)if(v.until<Date.now())map.delete(k)};
 const callback=origin+'/oauth/discord';
 return async(req,res)=>{
  const browser=req.method==='GET'&&req.url.split('?')[0]==='/oauth/discord'&&req.headers.accept?.includes('text/html');
  let stage='callback';
  const reply=(status,body,headers={})=>{
   if(browser&&status>=400){
    const reason=Object.hasOwn(issues,body.error)?body.error:'provider';
    console.warn('nextbox.oauth',stage,reason,status);
    return returnPage(res,status,null,reason,stage,gate.remaining())
   }
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers});
   res.end(JSON.stringify(body));
  };
  try{
   const {pathname:p,searchParams:q}=new URL(req.url,origin);
   const get=req.method==='GET',post=req.method==='POST';
   if(get&&p==='/nextbox.png'){
    const logo=await readFile(new URL('./nextbox.png',import.meta.url));
    res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public,max-age=86400','X-Content-Type-Options':'nosniff'});
    return res.end(logo)
   }
   if(get&&p==='/health')return reply(200,{ok:true});
   if(get&&p==='/.well-known/assetlinks.json')return reply(200,[{
    relation:['delegate_permission/common.handle_all_urls'],
    target:{namespace:'android_app',package_name:'io.github.boxhibi.nyxbox',
     sha256_cert_fingerprints:['89:6E:E7:EF:23:FB:3E:AD:A6:70:5C:6D:23:AC:1C:67:A9:5F:09:81:BC:BE:96:3A:A8:D2:28:36:67:53:62:18']}
   }],{'Cache-Control':'public, max-age=3600'});
   if(post&&p==='/auth/start'){
    sweep();
    const proof=req.headers['x-nextbox-proof'];
    if(!valid(proof)||pending.size>=2000)return reply(400,{});
    if(gate.remaining())return reply(429,{error:'limited'});
    const state=random();
    pending.set(state,{native:true,proof,until:Date.now()+300000});
    return reply(200,{state,client,callback});
   }
   if(get&&p==='/link'){
    sweep();
    const proof=q.get('proof');
    if(!valid(proof)||pending.size>=2000)return reply(400,{});
    if(gate.remaining()){
     res.setHeader('Retry-After',String(gate.remaining()));
     return returnPage(res,429,null,'limited','wait',gate.remaining())
    }
    const state=random(),cookie=random();
    pending.set(state,{proof,cookie,until:Date.now()+300000});
    const params=new URLSearchParams({client_id:client,scope:'identify',response_type:'code',redirect_uri:callback,state,prompt:'consent'});
    return reply(302,{}, {Location:'https://discord.com/oauth2/authorize?'+params,'Set-Cookie':'__Host-nb-'+state+'='+cookie+'; Max-Age=300; Path=/; Secure; HttpOnly; SameSite=Lax'});
   }
   const finish=post&&p==='/auth/finish';
   if(finish||(get&&p==='/oauth/discord')){
    sweep();
    const state=finish?req.headers['x-nextbox-state']:q.get('state'),entry=pending.get(state);
    if(!entry)return reply(400,{error:'expired'});
    let code=q.get('code');
    if(finish){
     const key=req.headers['x-nextbox-verifier'],relay=req.headers['x-nextbox-relay'];
     if(!entry.native||!valid(key)||hash(key)!==entry.proof)return reply(401,{});
     if(relay&&(!valid(relay)||relay!==entry.relay))return reply(401,{});
     code=relay?entry.code:req.headers['x-nextbox-code'];
    }else if(entry.native){
     // Browser fallback. Neither possession of the URL nor a state alone can redeem the code.
     if(q.get('error')==='access_denied')return reply(400,{error:'cancel'});
     if(!/^[A-Za-z0-9._~-]{1,512}$/.test(code||'')||entry.relay)return reply(400,{error:'code'});
     entry.relay=random();entry.code=code;entry.until=Math.min(entry.until,Date.now()+90000);
     return returnPage(res,200,entry.relay);
    }else{
     const binding='__Host-nb-'+state;
     if(!req.headers.cookie?.split(/; */).includes(binding+'='+entry.cookie))return reply(400,{error:'cookie'});
     res.setHeader('Set-Cookie',binding+'=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax');
    }
    pending.delete(state);
    if(q.get('error')==='access_denied')return reply(400,{error:'cancel'});
    if(!/^[A-Za-z0-9._~-]{1,512}$/.test(code||''))return reply(400,{error:'code'});
    stage='token';
    const auth=await gate.ask(tokenURL,{method:'POST',redirect:'error',
     headers:clientHeaders(client,secret),body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:callback})});
    if(!auth)return reply(429,{error:'limited'});
    if(!auth.ok){
     const reason=(await auth.json().catch(()=>({})))?.error;
     console.warn('nextbox.exchange',auth.status);
     return reply(403,{error:reason==='invalid_client'||auth.status===401?'config':reason==='invalid_grant'?'code':'provider'})
    }
    const access=(await auth.json())?.access_token;
    if(!access||typeof access!=='string')return reply(403,{error:'provider'});
    stage='profile';
    const user=await gate.ask(discord+'/users/@me',{redirect:'error',headers:{Authorization:'Bearer '+access,'User-Agent':'NextboxStore/2.1 (+https://github.com/Box-Hibi/NextBox-android)'}});
    if(!user)return reply(429,{error:'limited'});
    if(!user.ok)return reply(403,{error:'provider'});
    const {id,username,global_name,avatar}=await user.json();
    if(!/^\d{15,22}$/.test(id)||!username)return reply(403,{error:'provider'});
    const displayName=typeof global_name==='string'&&global_name.trim()?global_name.trim().slice(0,64):username;
    const avatarUrl=typeof avatar==='string'&&/^(a_)?[a-f0-9]{32}$/.test(avatar)
     ?'https://cdn.discordapp.com/avatars/'+id+'/'+avatar+'.png?size=256':'';
    if(finish){
     const session=random();
     await storage.put('sessions/'+hash(session),{id,username,displayName,avatarUrl,until:Date.now()+30*86400000});
     return reply(200,{session,id,username,displayName,avatarUrl});
    }
    const ticket=random();tickets.set(ticket,{proof:entry.proof,user:{id,username,displayName,avatarUrl},until:Date.now()+90000});
    if(browser)return returnPage(res,200,ticket);
    return reply(302,{}, {Location:'nextbox://store/complete?ticket='+ticket});
   }
   const token=(req.headers.authorization||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
   if(!token)return reply(401,{});
   if(post&&p==='/session'){
    sweep();
    const entry=tickets.get(token),key=req.headers['x-nextbox-verifier'];
    if(!entry||!valid(key)||hash(key)!==entry.proof)return reply(401,{});
    tickets.delete(token);
    const session=random();
    await storage.put('sessions/'+hash(session),{...entry.user,until:Date.now()+30*86400000});
    return reply(200,{session,...entry.user})
   }
   const key='sessions/'+hash(token),account=await storage.get(key);
   if(!account||!Number.isSafeInteger(account.until)||account.until<=Date.now())return reply(401,{});
   if(post&&p==='/unlink'){await storage.remove(key);return reply(200,{})}
   if(get&&p==='/catalog'){
    const list=await storage.get('catalog.json');
    return reply(200,{username:account.username,displayName:account.displayName||account.username,avatarUrl:account.avatarUrl||"",items:list?.items??[]})
   }
   const match=p.match(/^\/package\/([a-z0-9_-]{1,40})$/);
   if(get&&match){
    const item=(await storage.get('catalog.json'))?.items?.find(x=>x.id===match[1]);
    if(item&&Number.isSafeInteger(item.version)){
     const pack=await storage.get('packages/'+item.id+'/'+item.version+'.nextui');
     if(pack&&pack.id===item.id&&pack.version===item.version)return reply(200,pack)
    }
   }
   return reply(404,{})
  }catch{return reply(503,{error:'unavailable'})}
 }
}
// A new private beta deployment can reserve a callback URL before OAuth is set up.
// Never offer logins or catalog data while provisioning.
export function locked(req,res){
 const health=req.method==='GET'&&req.url==='/health';
 res.writeHead(health?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});
 res.end(JSON.stringify(health?{ok:true,configured:false}:{error:'store_locked'}));
}
export async function verifyStorage(storage){
 const key='health/'+random(),check=random();
 await storage.put(key,{check});
 try{
  if((await storage.get(key))?.check!==check)throw Error('Store read failed');
 }finally{await storage.remove(key)}
}
// Publish immutable objects once. An existing catalog is never overwritten.
export async function seedDuo(storage){
 const pack=JSON.parse(await readFile(new URL('./menta-coral.json',import.meta.url),'utf8'));
 const {id,name,version,description,accent,minCode}=pack;
 const key='packages/'+id+'/'+version+'.nextui';
 const existing=await storage.get(key);
 if(!existing)await storage.create(key,pack);
 const stored=await storage.get(key);
 if(stored?.id!==id||stored?.version!==version||stored.layout!=='duo')throw Error('Unexpected package');
 const catalog=await storage.get('catalog.json');
 if(!catalog)await storage.create('catalog.json',{items:[{id,name,version,description,accent,minCode}]});
 const listed=(await storage.get('catalog.json'))?.items?.some(t=>t.id===id&&t.version>=version);
 console.info('nextbox.catalog',listed?'listed':'existing-index',id,version);
 return listed
}
async function start(){
 if(!process.env.DISCORD_CLIENT_ID&&!process.env.DISCORD_CLIENT_SECRET&&!process.env.R2_KEY&&!process.env.R2_SECRET){
  createServer(locked).listen(Number(process.env.PORT||10000));return
 }
 const client=process.env.DISCORD_CLIENT_ID?.trim(),secret=process.env.DISCORD_CLIENT_SECRET?.trim();
 const {STORE_ORIGIN:origin,R2_ACCOUNT,R2_BUCKET:Bucket,R2_KEY,R2_SECRET}=process.env;
 if(!/^https:\/\/[a-z0-9.-]+$/.test(origin)||!/^\d{15,22}$/.test(client)||!secret||!Bucket||!R2_KEY||!R2_SECRET||!/^[0-9a-f]{32}$/.test(R2_ACCOUNT))throw Error('Missing Store configuration');
 const {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand}=await import('@aws-sdk/client-s3');
 const r2=new S3Client({region:'auto',endpoint:'https://'+R2_ACCOUNT+'.r2.cloudflarestorage.com',credentials:{accessKeyId:R2_KEY,secretAccessKey:R2_SECRET}});
 const storage={
  async get(Key){
   try{
    const r=await r2.send(new GetObjectCommand({Bucket,Key}));
    if(r.ContentLength>500000){r.Body.destroy();throw Error()}
    return JSON.parse(await r.Body.transformToString())
   }catch(e){if(e.name==='NoSuchKey')return null;throw e}
  },
  async create(Key,value){
   try{await r2.send(new PutObjectCommand({Bucket,Key,IfNoneMatch:'*',Body:JSON.stringify(value),ContentType:'application/json'}))}
   catch(e){if(e.$metadata?.httpStatusCode!==412)throw e}
  },
  put:(Key,value)=>r2.send(new PutObjectCommand({Bucket,Key,Body:JSON.stringify(value),ContentType:'application/json'})),
  remove:Key=>r2.send(new DeleteObjectCommand({Bucket,Key}))
 };
 try{await verifyStorage(storage)}catch{throw Error('Store private storage unavailable')}
 await seedDuo(storage);
 createServer(handler({origin,client,secret,storage})).listen(Number(process.env.PORT||10000));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await start();
