import assert from 'node:assert/strict';
import worker from './worker.mjs';
const base='https://nextbox.boxhibi-bankai.workers.dev';
const data=new Map(), env={SHARES:{put:(k,s)=>data.set(k,s),get:k=>JSON.parse(data.get(k)||'null')}};
const get=path=>worker.fetch(new Request(base+path),env);
const post=selection=>{
 const body=JSON.stringify(selection);
 return worker.fetch(new Request(base+'/v1/share',{method:'POST',body,headers:{'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))}}),env)
};
const target=(await (await get('/.well-known/assetlinks.json')).json())[0].target;
assert.equal(target.package_name,'io.github.boxhibi.nyxbox');
assert.match(target.sha256_cert_fingerprints[0],/^([A-F0-9]{2}:){31}[A-F0-9]{2}$/);
const song={id:'https://www.youtube.com/watch?v=NyxTest0001&list=private',title:'<Title>',artist:'A & B',cover:'https://example.org/private',photo:'private'};
for(const id of ['file:///secret','content://local','https://example.org/','https://youtube.com.example.org/','https://user@soundcloud.com/test']){
 assert.equal((await post({tracks:[{...song,id}]})).status,400)
}
for(const tracks of [[song],[song,song]]){
 const {id}=await (await post({name:'<Test>',tracks})).json();
 const res=await get('/s/'+id),page=await res.text();
 assert.equal(res.status,200);
 assert.ok(page.includes('og:image')&&page.includes('intent://open/'+id)&&page.includes('&lt;Test&gt;'));
 assert.ok(!page.includes('private')&&!page.includes('<Test>'));
 const selection=await (await get('/v1/item/'+id)).json();
 assert.equal(selection.tracks.length,tracks.length);
 assert.equal(selection.playlist,tracks.length>1);
 assert.ok(!JSON.stringify(selection).includes('private'))
}
console.log('OK Nextbox App Links, playlist and song round-trips, cover metadata, rejected private media');
