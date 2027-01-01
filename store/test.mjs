import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {handler,locked,verifyStorage,seedDuo,discordGate} from './server.mjs';
test('OAuth: bloqueado, estado, cookie, comprobante de dispositivo, sesión, catálogo, caducidad y revocación',async t=>{
 const records=new Map();
 const storage={get:k=>records.get(k),put:(k,v)=>records.set(k,v),remove:k=>records.delete(k)};
 const request=async url=>Response.json(url.endsWith('/token')?{access_token:'private'}:{id:'123456789123456789',username:'Test',global_name:'Nombre visible',avatar:'a_'+'b'.repeat(32)});
 const server=createServer(handler({origin:'https://example.invalid',client:'1234',secret:'neverreturned',storage,request}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const call=(path,headers={},method='GET')=>fetch('http://127.0.0.1:'+server.address().port+path,{headers,method,redirect:'manual'});
 const logo=await call('/nextbox.png');
 assert.equal(logo.headers.get('Content-Type'),'image/png');
 assert.equal(Buffer.from(await logo.arrayBuffer()).toString('hex',0,8),'89504e470d0a1a0a');
 assert.equal((await call('/catalog')).status,401);
 assert.equal((await call('/package/test')).status,401);
 const [link]=await (await call('/.well-known/assetlinks.json')).json();
 assert.equal(link.target.package_name,'io.github.boxhibi.nyxbox');
 assert.match(link.target.sha256_cert_fingerprints[0],/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
 for(const fallback of [false,true]){
  const key='e'.repeat(64),proof=createHash('sha256').update(key).digest('hex');
  const {state,client,callback}=await (await call('/auth/start',{'x-nextbox-proof':proof},'POST')).json();
  assert.equal(client,'1234');assert.equal(callback,'https://example.invalid/oauth/discord');
  const headers={'x-nextbox-state':state,'x-nextbox-verifier':key};
  if(fallback){
   const html=await (await call('/oauth/discord?state='+state+'&code=sensitive',{accept:'text/html'})).text();
   assert.doesNotMatch(html,/<script|sensitive|neverreturned|access_token/);
   headers['x-nextbox-relay']=html.match(/ticket=([0-9a-f]{64})/)[1];
   assert.equal((await call('/auth/finish',{...headers,'x-nextbox-relay':'f'.repeat(64)},'POST')).status,401);
  }else headers['x-nextbox-code']='fake';
  assert.equal((await call('/auth/finish',{...headers,'x-nextbox-verifier':'b'.repeat(64)},'POST')).status,401);
  const result=await (await call('/auth/finish',headers,'POST')).json();
  assert.ok(result.session&&!result.access_token&&!result.code);
  assert.equal(result.username,'Test');
  assert.equal((await call('/auth/finish',headers,'POST')).status,400);
  await call('/unlink',{authorization:'Bearer '+result.session},'POST');
 }
 const login=async(browser=false)=>{
  const key='a'.repeat(64),proof=createHash('sha256').update(key).digest('hex');
  const first=await call('/link?proof='+proof);
  const state=new URL(first.headers.get('location')).searchParams.get('state');
  const cookie=first.headers.get('set-cookie').split(';')[0];
  const callback='/oauth/discord?code=fake&state='+state;
  assert.equal((await call(callback)).status,400);
  const answer=await call(callback,browser?{cookie,accept:'text/html'}:{cookie});
  let ticket;
  if(browser){
   assert.equal(answer.status,200);
   const html=await answer.text();
   assert.match(html,/Abrir Nextbox/);
   assert.doesNotMatch(html,/neverreturned|fake|access_token/);
   assert.match(answer.headers.get('content-security-policy'),/frame-ancestors 'none'/);
   ticket=html.match(/href="nextbox:\/\/store\/complete\?ticket=([0-9a-f]{64})"/)[1];
   const repeat=await call(callback,{cookie,accept:'text/html'});
   assert.equal(repeat.status,400);
   assert.doesNotMatch(await repeat.text(),/ticket=/);
  }else ticket=new URL(answer.headers.get('location')).searchParams.get('ticket');
  const exchange=k=>call('/session',{authorization:'Bearer '+ticket,'x-nextbox-verifier':k},'POST');
  assert.equal((await exchange('b'.repeat(64))).status,401);
  const session=await (await exchange(key)).json();
  assert.equal((await exchange(key)).status,401);
  assert.ok(session.session&&!session.access_token);
  assert.equal(session.displayName,'Nombre visible');
  assert.equal(session.avatarUrl,'https://cdn.discordapp.com/avatars/123456789123456789/a_'+'b'.repeat(32)+'.png?size=256');
  return {authorization:'Bearer '+session.session}
 };
 const auth=await login();
 assert.deepEqual((await (await call('/catalog',auth)).json()).items,[]);
 records.set('catalog.json',{items:[{id:'test',version:1}]});
 records.set('packages/test/1.nextui',{id:'test',version:1});
 assert.equal((await (await call('/catalog',auth)).json()).items.length,1);
 assert.equal((await call('/package/test',auth)).status,200);
 assert.equal((await call('/unlink',auth,'POST')).status,200);
 assert.equal((await call('/catalog',auth)).status,401);
 const expired=await login(true);[...records.values()].find(x=>x.until).until=0;
 assert.equal((await call('/catalog',expired)).status,401)
});

test('Store sin configurar solo sirve el estado y bloquea acceso a paquetes',async t=>{
 const server=createServer(locked);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port;
 assert.deepEqual(await (await fetch(url+'/health')).json(),{ok:true,configured:false});
 for(const path of ['/catalog','/link','/oauth/discord','/package/test','/session']){
  const r=await fetch(url+path,{method:path==='/session'?'POST':'GET'});
  assert.equal(r.status,503);
  assert.deepEqual(await r.json(),{error:'store_locked'});
 }
});

test('La comprobación de R2 limpia solo su propio objeto incluso si falla la lectura',async()=>{
 const records=new Map([['catalog.json',{}]]);
 const storage={get:k=>records.get(k),put:(k,v)=>{assert.match(k,/^health[/]/);records.set(k,v)},remove:k=>records.delete(k)};
 await verifyStorage(storage);
 await assert.rejects(verifyStorage({...storage,get:()=>null}));
 assert.deepEqual([...records.keys()],['catalog.json']);
});

test('Menta y Coral: subir antes del catálogo, no pisar el contenido existente',async()=>{
 const map=new Map(),storage={get:key=>map.get(key),create(key,v){assert.ok(!map.has(key));map.set(key,v)}};
 assert.equal(await seedDuo(storage),true);
 const [item]=map.get('catalog.json').items;
 assert.equal(item.id,'menta-coral');
 assert.equal(map.get('packages/menta-coral/1.nextui').layout,'duo');
 assert.equal(await seedDuo(storage),true);
 map.set('catalog.json',{items:[{id:'another'}]});
 assert.equal(await seedDuo(storage),false);
 assert.deepEqual(map.get('catalog.json').items,[{id:'another'}])
});
test('Discord: dos intentos no se pisan, se identifica el rechazo sin filtrar secretos',async t=>{
 const server=createServer(handler({origin:'https://test.invalid',client:'app',secret:'sensitive',storage:{},request:async (url,options)=>{
   assert.equal(url,'https://discord.com/api/oauth2/token');
   assert.equal(options.body.has('client_secret'),false);
   assert.ok(options.headers.Authorization.startsWith('Basic '));
   return Response.json({error:'invalid_client'},{status:401})
 }}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const call=(path,cookie='')=>fetch('http://127.0.0.1:'+server.address().port+path,{headers:{accept:'text/html',cookie},redirect:'manual'});
 const begin=async()=>{const result=await call('/link?proof='+'f'.repeat(64));
 return {cookie:result.headers.get('set-cookie').split(';')[0],state:new URL(result.headers.get('location')).searchParams.get('state')}};
 const a=await begin(),b=await begin(),both=a.cookie+'; '+b.cookie;
 const path='/oauth/discord?code=private-value&state='+b.state;
 assert.match(await (await call(path,a.cookie)).text(),/callback · cookie/);
 const html=await (await call(path,both)).text();
 assert.match(html,/token · config/);assert.doesNotMatch(html,/private-value|sensitive|nextbox:\/\//);
 assert.match(await (await call('/oauth/discord?error=access_denied&state='+a.state,both)).text(),/Permiso cancelado/);
});

test('Discord: respeta la espera indicada y evita bucles en los reintentos',async()=>{
 let now=0,calls=0;
 const responses=[Response.json({retry_after:1.5},{status:429,headers:{'Retry-After':'2'}}),Response.json({ok:true}),Response.json({retry_after:130},{status:429}),Response.json({ok:true})];
 const gate=discordGate(async()=>responses[calls++],()=>now,async ms=>{now+=ms});
 assert.equal((await gate.ask('token',{})).status,200);
 assert.equal(calls,2);assert.ok(now>=2000);
 assert.equal(await gate.ask('token',{}),null);
 assert.equal(await gate.ask('token',{}),null);
 assert.equal(calls,3);assert.ok(gate.remaining()>=130);
 now+=131000;assert.equal((await gate.ask('token',{})).status,200)
});
