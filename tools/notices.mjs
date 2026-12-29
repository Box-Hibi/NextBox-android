import {existsSync,readFileSync,writeFileSync} from 'node:fs';
const path='news/feed.json';
const data=JSON.parse(readFileSync(path,'utf8'));
const env=process.env;
if(process.argv[2]==='release'){
  const {VERSION:version,CODE:code,DIGEST:sha256}=env;
  if(!/^\d+\.\d+\.\d+$/.test(version)||!/^\d+$/.test(code)||!/^\w{64}$/.test(sha256)||Number(code)<=(data.release?.code||0))throw Error('Versión no válida');
  data.release={version,code:Number(code),sha256,patch:env.PATCH==='true'};
  const source='news/'+version+'.json';
  if(existsSync(source)){
    const notes=JSON.parse(readFileSync(source,'utf8')).notes;
    if(!Array.isArray(notes)||!notes.length||notes.length>8||notes.some(n=>typeof n!=='string'||!n.trim()||n.length>280))throw Error('Revisa las novedades');
    data.release.notes=notes;
  }
  const repo=env.NEXTBOX_RELEASE_REPO||'Box-Hibi/NyxBox';
  if(existsSync('news/'+version+'.webp'))data.release.banner='https://raw.githubusercontent.com/'+repo+'/main/news/'+version+'.webp';
  env.HEADLINE='Nextbox '+version;
  env.DETAILS='Ya puedes descargar '+env.HEADLINE+' desde la bandeja de avisos. Android te pedirá confirmar la instalación.';
}
const n={id:Date.now().toString(),date:new Date().toISOString().slice(0,10),title:env.HEADLINE.trim(),body:env.DETAILS.trim()};
if(!n.title||!n.body||n.title.length>120||n.body.length>1800||Buffer.byteLength(JSON.stringify(n))>1870)throw Error('Ajusta el título o el mensaje. Máximo 1870 bytes en total.');
data.items=[n,...data.items].slice(0,80);
writeFileSync(path,JSON.stringify(data,null,2)+'\n');
