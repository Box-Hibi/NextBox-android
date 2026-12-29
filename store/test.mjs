import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {handler,locked} from './server.mjs';
test('OAuth: bloqueado, estado, cookie, comprobante de dispositivo, sesión, catálogo, caducidad y revocación',async t=>{
 const records=new Map();
 const storage={get:k=>records.get(k),put:(k,v)=>records.set(k,v),remove:k=>records.delete(k)};
 const request=async url=>Response.json(url.endsWith('/token')?{access_token:'private'}:{id:'123456789123456789',username:'Test'});
 const server=createServer(handler({origin:'https://example.invalid',client:'1234',secret:'neverreturned',storage,request}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const call=(path,headers={},method='GET')=>fetch('http://127.0.0.1:'+server.address().port+path,{headers,method,redirect:'manual'});
 assert.equal((await call('/catalog')).status,401);
 assert.equal((await call('/package/test')).status,401);
 const login=async()=>{
  const key='a'.repeat(64),proof=createHash('sha256').update(key).digest('hex');
  const first=await call('/link?proof='+proof);
  const state=new URL(first.headers.get('location')).searchParams.get('state');
  const cookie=first.headers.get('set-cookie').split(';')[0];
  const callback='/oauth/discord?code=fake&state='+state;
  assert.equal((await call(callback)).status,400);
  const answer=await call(callback,{cookie});
  const ticket=new URL(answer.headers.get('location')).searchParams.get('ticket');
  const exchange=k=>call('/session',{authorization:'Bearer '+ticket,'x-nextbox-verifier':k},'POST');
  assert.equal((await exchange('b'.repeat(64))).status,401);
  const session=await (await exchange(key)).json();
  assert.equal((await exchange(key)).status,401);
  assert.ok(session.session&&!session.access_token);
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
 const expired=await login();[...records.values()].find(x=>x.until).until=0;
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
