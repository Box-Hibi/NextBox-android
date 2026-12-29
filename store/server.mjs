import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const random=()=>randomBytes(32).toString('hex');
const hash=x=>createHash('sha256').update(x).digest('hex');
const valid=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const discord='https://discord.com/api/v10';
// Serve only fixed copy and locally generated values. Never reflect the OAuth query.
function returnPage(res,status,ticket){
 const nonce=random();
 const url=ticket?'nextbox://store/complete?ticket='+ticket:'';
 const heading=ticket?'Vuelve a Nextbox':'Vinculación pendiente';
 const caption=ticket?'Si la tienda no se abre automáticamente, pulsa el botón para terminar de vincular Discord.':'Vuelve a Nextbox y pulsa «Vincular Discord» para intentarlo de nuevo.';
 const action=ticket?'<a href="'+url+'">Abrir Nextbox</a><script nonce="'+nonce+'">location.replace("'+url+'")</script>':'';
 res.writeHead(status,{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'",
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
 const sweep=()=>{for(const map of [pending,tickets])for(const [k,v] of map)if(v.until<Date.now())map.delete(k)};
 const callback=origin+'/oauth/discord';
 return async(req,res)=>{
  const browser=req.method==='GET'&&req.url.split('?')[0]==='/oauth/discord'&&req.headers.accept?.includes('text/html');
  const reply=(status,body,headers={})=>{
   if(browser&&status>=400)return returnPage(res,status);
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers});
   res.end(JSON.stringify(body));
  };
  try{
   const {pathname:p,searchParams:q}=new URL(req.url,origin);
   const get=req.method==='GET',post=req.method==='POST';
   if(get&&p==='/health')return reply(200,{ok:true});
   if(get&&p==='/link'){
    sweep();
    const proof=q.get('proof');
    if(!valid(proof)||pending.size>=2000)return reply(400,{});
    const state=random(),cookie=random();
    pending.set(state,{proof,cookie,until:Date.now()+300000});
    const params=new URLSearchParams({client_id:client,scope:'identify',response_type:'code',redirect_uri:callback,state,prompt:'consent'});
    return reply(302,{}, {Location:'https://discord.com/oauth2/authorize?'+params,'Set-Cookie':'__Host-nb='+cookie+'; Max-Age=300; Path=/; Secure; HttpOnly; SameSite=Lax'});
   }
   if(get&&p==='/oauth/discord'){
    sweep();
    const state=q.get('state'),entry=pending.get(state);
    if(!entry||!req.headers.cookie?.split(/; */).includes('__Host-nb='+entry.cookie)||!q.get('code'))return reply(400,{});
    pending.delete(state);
    const auth=await request(discord+'/oauth2/token',{method:'POST',signal:AbortSignal.timeout(9000),body:new URLSearchParams({client_id:client,client_secret:secret,grant_type:'authorization_code',code:q.get('code'),redirect_uri:callback})});
    if(!auth.ok)return reply(403,{});
    const user=await request(discord+'/users/@me',{signal:AbortSignal.timeout(9000),headers:{Authorization:'Bearer '+(await auth.json()).access_token}});
    if(!user.ok)return reply(403,{});
    const {id,username}=await user.json();
    if(!/^\d{15,22}$/.test(id)||!username)return reply(403,{});
    const ticket=random();tickets.set(ticket,{proof:entry.proof,user:{id,username},until:Date.now()+90000});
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
    return reply(200,{username:account.username,items:list?.items??[]})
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
async function start(){
 if(!process.env.DISCORD_CLIENT_ID&&!process.env.DISCORD_CLIENT_SECRET&&!process.env.R2_KEY&&!process.env.R2_SECRET){
  createServer(locked).listen(Number(process.env.PORT||10000));return
 }
 const {STORE_ORIGIN:origin,DISCORD_CLIENT_ID:client,DISCORD_CLIENT_SECRET:secret,R2_ACCOUNT,R2_BUCKET:Bucket,R2_KEY,R2_SECRET}=process.env;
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
  put:(Key,value)=>r2.send(new PutObjectCommand({Bucket,Key,Body:JSON.stringify(value),ContentType:'application/json'})),
  remove:Key=>r2.send(new DeleteObjectCommand({Bucket,Key}))
 };
 try{await verifyStorage(storage)}catch{throw Error('Store private storage unavailable')}
 createServer(handler({origin,client,secret,storage})).listen(Number(process.env.PORT||10000));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await start();
