'use strict';
// Only the small radio preferences and disposable feed cache stay in Web Storage.
function nextboxProfile(bridge,legacy,report){
 const native=typeof bridge?.readProfile==='function'&&typeof bridge?.writeProfile==='function';
 let version=0,previous=new Map(),locked=false,unconfirmed=false,retryAll=false;
 const key='nyx1';
 function snapshot(){
  const result=JSON.parse(bridge.readProfile());
  if(!Number.isSafeInteger(result.version)||result.version<0||!result.values||typeof result.values!=='object')throw Error();
  return result
 }
 function validate(data){
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error();
  for(const name of ['lists','likes','history','searches'])if(name in data&&!Array.isArray(data[name]))throw Error();
  if(data.lists?.some(p=>!p||!Array.isArray(p.tracks)))throw Error();
  if(data.lyrics!==undefined&&(!data.lyrics||typeof data.lyrics!=='object'||Array.isArray(data.lyrics)))throw Error();
  return data
 }
 function fail(message){report(message);return false}
 function save(db,fields){
  if(locked)return fail('No se pudo abrir tu biblioteca. Cierra y abre Nextbox para volver a intentarlo.');
  try{
   if(!native){legacy.setItem(key,JSON.stringify(db));return true}
   const patch=Object.create(null);
   const names=fields&&version&&!retryAll?fields:new Set([...previous.keys(),...Object.keys(db)]);
   for(const name of names){
    const encoded=JSON.stringify(db[name]);
    if(encoded!==previous.get(name))patch[name]=encoded??null
   }
   const changed=Object.keys(patch);
   if(changed.length){
    const next=bridge.writeProfile(version,JSON.stringify(patch));
    if(next===-1){locked=true;return fail('Otra ventana guardó cambios. Vuelve a abrir Nextbox.')}
    if(next!==version+1)throw Error();
    version=next;
    for(const k of changed)patch[k]===null?previous.delete(k):previous.set(k,patch[k])
   }
   retryAll=false;
   if(unconfirmed){
    const check=snapshot();
    if(check.version!==version||[...previous].some(([k,v])=>check.values[k]!==v))throw Error();
    legacy.removeItem(key);unconfirmed=false
   }
   return true
  }catch{retryAll=true;return fail('Fallo al guardar. Revisa el espacio disponible y vuelve a intentarlo.')}
 }
 function load(db){
  try{
   if(native){
    const state=snapshot();
    version=state.version;
    if(version){
     const data=Object.create(null);
     for(const [name,value] of Object.entries(state.values)){
      if(!/^[a-z][a-z0-9_]{0,79}$/i.test(name)||typeof value!=='string')throw Error();
      data[name]=JSON.parse(value);previous.set(name,value)
     }
     if(!previous.size)throw Error();
     Object.assign(db,validate(data));
     return
    }
   }
   const raw=legacy.getItem(key);
   if(!raw)return;
   const data=validate(JSON.parse(raw));
   for(const name of Object.keys(data))if(!/^[a-z][a-z0-9_]{0,79}$/i.test(name))throw Error();
   Object.assign(db,data);
   if(native){unconfirmed=true;save(db)}
  }catch{locked=true;fail('No se pudo leer la biblioteca. Se conservaron los datos originales.')}
 }
 return {load,save,ready:()=>native&&!locked&&version>0&&!unconfirmed}
}
