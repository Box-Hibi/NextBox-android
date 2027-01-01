const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const dir=__dirname+'/../app/src/main/assets/';
const engine=fs.readFileSync(dir+'engine.js','utf8');
const store=fs.readFileSync(dir+'store.js','utf8').split('let installedUI')[0];
const decode=vm.runInNewContext(engine+'\n'+store+'\njson=>readPack(JSON.parse(json))',{matchMedia:()=>({addEventListener(){}})});
const parse=p=>decode(JSON.stringify(p));
const base=require('../store/litoral.json');
const e=base.engine;
for(const p of [base,require('../store/prisma-glass.json'),{...base,format:'nextui-2',id:'another-theme'}]){
 const parsed=parse(p);
 assert.equal(parsed.layout,'dynamic');
 assert.deepEqual(JSON.parse(JSON.stringify(parse(parsed))),JSON.parse(JSON.stringify(parsed)))
}
for(const bad of [{version:3},{home:[]},{motion:'bad'},{background:'url(https://invalid.test)'},{radius:999},{url:'javascript:0'},{home:['board','board']},{transport:['toggle']},{playerOrder:['title','seek','seek']},{home:[{type:'collection',source:'local',view:'list',limit:300}]},{home:['old',{type:'buttons',items:['clearHistory']}]},{home:['old',{type:'script'}]},{home:['old',...Array(50).fill({type:'text',title:'foo',size:'heading'})]},{wide:[null]},{home:[{type:'grid',children:[{type:'grid',children:['board']}]}]}]){
 assert.equal(parse({...base,engine:{...e,...bad}}),null)
}
assert.equal(parse({...base,format:'nextui-2',engine:null}),null);
assert.equal(parse({...base,engine:undefined}).layout,undefined);
console.log('OK NextUI parser, persistence and rejection of malformed packages');
for(const file of process.argv.slice(2)){
 const raw=fs.readFileSync(file,'utf8');
 const result=decode(raw);
 assert.ok(result?.engine,'Paquete dinámico inválido: '+file);
 console.log(result.id,result.version,'OK')
}
