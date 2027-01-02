// New versions of the homebrew apps and payloads (.elf) a PS5 already has, and the way back to the version before.
// The folders and the note about each version are the ones Deck Library uses: each program can undo what the other did.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const {withFtp}=require('./ps5-ftp.cjs');
const {sha256}=require('./save-store.cjs');
const Ps5=require('./ps5.cjs'),{HOMEBREW,clean,compare,parseJson,running}=Ps5;
const Install=require('./ps5-install.cjs'),{RECORD,CHANGES,listed,removeTree,folderMaker,undo,swap,keep,planOf}=Install;
const {APPS,PAYLOADS,DELICATE,PICTURE,MAX_ELF,list,plain,reviewed,stamp}=require('./ps5-catalog.cjs');
const WORK='/data/deckstop',MANAGER='/data/pldmgr/payloads',HASH=/^[0-9a-f]{64}$/,ELF_NAME=/^[\w.() -]+\.elf$/i;
// Payloads added by hand whose project is known.
const PROJECTS={'recompstore-installer.elf':{repo:'elripalda/RecompStore',name:'RecompStore-Installer.elf'}};

const letters=text=>String(text||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function sameName(one,other){const a=letters(one),b=letters(other);return Math.min(a.length,b.length)>2&&(a.includes(b)||b.includes(a));}
/** What the version of an app is next to a published one. */
function stateOf(app,item){
 const state=compare(app.version,item.latest,app.exact);
 // Without a known version, what the console has can still be older than what the package says of itself.
 return state==='unknown'&&!app.exact&&item.content&&compare(app.version,item.content)==='update'?'update':state;
}

/** The reviewed version of each app the public catalogue knows. An app that is not there, or comes from another project, is left out. */
async function fromCatalog(apps,read,now=Date.now()){
 const items={},entries=new Map();
 let index;try{index=await read(APPS+'index.json');}catch{return items;}
 for(const entry of list(index?.apps)){
  if(entry.status!=='available'||!/^[A-Z]{4}\d{5}(?:-[\w.-]+)?$/.test(String(entry.id)))continue;
  entries.set(entry.titleid,[...entries.get(entry.titleid)||[],entry]);
 }
 const pending=apps.filter(app=>entries.has(app.title));
 await Promise.all(Array.from({length:4},async()=>{
  while(pending.length){
   const app=pending.shift();
   for(const entry of entries.get(app.title)){
    // Two projects can use the same identifier: without a known project, the name has to agree too.
    if(!app.repo&&!sameName(app.name,entry.name))continue;
    try{
     const found=reviewed(await read(APPS+'apps/'+entry.id+'.json'),app.title);
     if(app.repo&&app.repo.toLowerCase()!==found.repo.toLowerCase())continue;
     items[app.id]={latest:found.version,url:'https://github.com/'+found.repo+'/releases',checked:now,assets:[],repo:found.repo,content:found.content,notes:found.notes,package:found.package};
     break;
    }catch{/* this entry cannot be verified */}
   }
  }
 }));
 return items;
}
/** The newest version of every app: from the catalogue, or from its project when the catalogue does not settle it. */
async function published(apps,read,previous={},now=Date.now()){
 const items=await fromCatalog(apps,read,now);
 const rest=apps.map(app=>({...app,repo:app.repo||items[app.id]?.repo||''})).filter(app=>app.repo&&(!items[app.id]||stateOf(app,items[app.id])==='unknown'));
 const known={items:Object.fromEntries(Object.entries(previous?.items||{}).filter(([,item])=>!item.package))};
 const answer=await Ps5.updates(rest,read,known,now);
 for(const app of rest){
  const item=answer.items[app.id];
  if(item&&(!items[app.id]||item.latest&&stateOf(app,item)!=='unknown'))items[app.id]={...item,repo:app.repo};
 }
 return {...answer,items};
}

/** The files of one version. The page of the project answers when the hourly limit of the API is used up. */
async function assets(repo,tag,read){
 const quoted=encodeURIComponent(tag),url=name=>'https://github.com/'+repo+'/releases/download/'+quoted+'/'+encodeURIComponent(name);
 const digestOf=text=>/sha256:([0-9a-f]{64})/.exec(text||'')?.[1]||'';
 try{
  const release=await read('https://api.github.com/repos/'+repo+'/releases/tags/'+quoted);
  return list(release?.assets).map(item=>({name:clean(item.name,200),url:url(clean(item.name,200)),digest:digestOf(item.digest)}));
 }catch{
  const page=await read('https://github.com/'+repo+'/releases/expanded_assets/'+quoted,{json:false});
  return page.split(/<li\b/).slice(1).flatMap(block=>{
   const name=/\/releases\/download\/[^"]+\/([^"/]+)"/.exec(block)?.[1];
   if(!name)return [];
   const file=decodeURIComponent(name.replace(/&amp;/g,'&'));
   return [{name:file,url:url(file),digest:digestOf(block)}];
  });
 }
}
/** The .zip files of a version that may hold this app, the likeliest first. */
function packages(app,found){
 const zips=found.filter(item=>/\.zip$/i.test(item.name)&&!/windows|win64|linux|macos|android|switch|x86_64|x64|source|[-_.]src|dependenc|placeholder|builder|helper/i.test(item.name));
 const main=zips.filter(item=>!/install|setup/i.test(item.name));
 const order=item=>(item.name.includes(app.id.slice(0,9))||item.name.includes(app.title)?0:4)+(/app/i.test(item.name)?0:2)+(/ps5/i.test(item.name)?0:1);
 return (main.length?main:zips).map((item,index)=>({item,index})).sort((a,b)=>order(a.item)-order(b.item)||a.index-b.index).slice(0,3).map(({item})=>item);
}

async function temporary(folder,work){
 await fs.promises.mkdir(folder,{recursive:true});
 const place=await fs.promises.mkdtemp(path.join(folder,'ps5-'));
 try{return await work(place);}finally{await fs.promises.rm(place,{recursive:true,force:true}).catch(()=>{});}
}
/** Download the version found for an app and put it on the console. `download(asset,file)` returns the SHA-256 of what it saved. */
async function updateApp(target,app,item,folder,{read,download,progress=()=>{},signal,commit,home=HOMEBREW,work=WORK}){
 const candidates=item.package?[item.package]:packages(app,await assets(item.repo,item.latest,read));
 if(!candidates.length)throw Error('Esa versión no publica un .zip para PS5.');
 let problem=null;
 for(const asset of candidates){
  const result=await temporary(folder,async place=>{
   const file=path.join(place,'paquete.zip'),digest=await download(asset,file);
   if(asset.digest&&digest!==asset.digest)throw Error('El archivo descargado no es el publicado. No se cambió nada.');
   let pkg;
   try{pkg=await Install.inspect(file);if(!Install.matches(pkg,[app]).length)throw Error('El paquete es de otra aplicación.');}
   catch(error){problem??=error;return null;}
   return Install.install(target,pkg,{app,version:item.latest,repo:item.repo,progress,signal,commit,home,work});
  });
  if(result)return result;
 }
 throw problem;
}

// --- payloads ---
async function small(ftp,file){try{return parseJson(await ftp.read(file,65536))||{};}catch(error){if(ftp.failure)throw error;return {};}}
async function digest(ftp,file){
 const hash=createHash('sha256');let size=0;
 await ftp.each(file,chunk=>{size+=chunk.length;if(size>MAX_ELF)throw Error('El archivo de la PS5 es más grande de lo esperado.');hash.update(chunk);});
 return hash.digest('hex');
}
async function tree(ftp,folder,inside=''){
 const files=[];
 for(const entry of await listed(ftp,folder+inside)||[]){
  const name=inside+'/'+entry.name;
  if(entry.type==='dir')files.push(...await tree(ftp,folder,name));else files.push({name,size:entry.size});
 }
 return files;
}
async function installedPayloads(ftp,manager){
 const found=[];
 for(const kind of ['repo','local'])for(const entry of await listed(ftp,manager+'/'+kind)||[]){
  if(entry.type!=='dir')continue;
  const folder=manager+'/'+kind+'/'+entry.name,meta=await small(ftp,folder+'/meta.json');
  const file=(await listed(ftp,folder)||[]).find(item=>item.type==='file'&&item.name===meta.filename);
  if(file&&/\.elf$/i.test(file.name))found.push({key:kind+'-'+entry.name,folder,file:file.name,size:file.size,meta,name:clean(meta.name)||file.name.replace(/\.elf$/i,''),version:clean(meta.version,80),latest:'',origin:'',state:'none',source:null,icon:'',notes:''});
 }
 return found;
}
/** Where the next version of a payload comes from. Nothing is guessed from its name alone. */
async function look(ftp,item,lists,read,{home,work}){
 if(DELICATE.test([item.file,item.name,item.folder.split('/').at(-1),clean(item.meta.category)].join(' '))){item.origin='manual';return;}
 if(item.meta.kind==='repo'){
  const url=String(item.meta.source_url||'');
  if(!url.startsWith('https://'))return;
  if(!lists.has(url))lists.set(url,list((await read(url))?.payloads));
  const next=lists.get(url).find(entry=>entry.id===item.meta.id);
  if(!next)return;
  Object.assign(item,{origin:'list',latest:clean(next.version,80),source:next});
  item.state=String(next.checksum||'').toLowerCase()===String(item.meta.checksum||'').toLowerCase()?'current':compare(item.version,item.latest);
  return;
 }
 const project=Object.hasOwn(PROJECTS,item.file.toLowerCase())?PROJECTS[item.file.toLowerCase()]:null;
 if(project){
  const {latest,notes=''}=(await Ps5.updates([{id:'elf',repo:project.repo,version:'',exact:false}],read)).items.elf||{};
  if(!latest)throw Error('El proyecto no respondió.');
  const next=(await assets(project.repo,latest,read)).find(asset=>asset.name===project.name&&asset.digest);
  if(next)Object.assign(item,{origin:'project',latest,notes,source:next,state:await digest(ftp,item.folder+'/'+item.file)===next.digest?'current':'update'});
  return;
 }
 // It is the same file a homebrew had before its last update: the app now brings a newer one.
 for(const app of await listed(ftp,work+'/anterior')||[]){
  if(app.type!=='dir')continue;
  for(const {name,size} of await tree(ftp,work+'/anterior/'+app.name)){
   if(name.split('/').at(-1)!==item.file||size!==item.size||await digest(ftp,work+'/anterior/'+app.name+name)!==await digest(ftp,item.folder+'/'+item.file))continue;
   const now=home+'/'+app.name+name;
   if((await listed(ftp,now.slice(0,now.lastIndexOf('/'))))?.some(entry=>entry.name===item.file))Object.assign(item,{origin:'app',source:now,state:'update'});
   return;
  }
 }
}
/** What changed in a payload, from the project its list names. An update does not depend on it. */
async function notesOf(item,read){
 const repo=item.origin==='list'?/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)/.exec(String(item.source.source||''))?.[1]:'';
 if(!repo)return '';
 const found=Ps5.fromFeed(await read('https://github.com/'+repo+'/releases.atom',{json:false}),repo);
 return Ps5.notesText(found.find(release=>compare(item.latest,release.tag_name)==='current')?.body);
}
/** The payloads of the console, with what is new for each, and what can go back to its version before. */
async function inspect(target,apps,read,{home=HOMEBREW,work=WORK,manager=MANAGER}={}){
 const lists=new Map();let pictures={};
 try{
  const main=await read(PAYLOADS);lists.set(PAYLOADS,list(main?.payloads));
  pictures=(await read(new URL(String(main?.icons_url||'icons.json'),PAYLOADS).href))?.icons||{};
 }catch{/* each one that needs the list asks for it again */}
 return withFtp({...target,timeout:30000},async ftp=>{
  const elves=await installedPayloads(ftp,manager);
  for(const item of elves){
   try{await look(ftp,item,lists,read,{home,work});}catch(error){if(ftp.failure)throw error;item.state='failed';}
   if(item.state==='update'&&!item.notes)item.notes=await notesOf(item,read).catch(()=>'');
   const entry=(lists.get(PAYLOADS)||[]).find(entry=>entry.id===item.meta.id||plain(String(entry.id))===plain(item.file)),picture=pictures[entry?.icon_key];
   if(PICTURE.test(picture))item.icon=picture;
  }
  const folders=async name=>(await listed(ftp,work+'/'+name)||[]).filter(entry=>entry.type==='dir').map(entry=>entry.name);
  const before=await folders('anterior'),beforeElf=await folders('anterior-elf');
  return {elves,previous:[...apps.filter(app=>before.includes(app.id)).map(app=>'app/'+app.id),...elves.filter(item=>beforeElf.includes(item.key)).map(item=>'elf/'+item.key)]};
 });
}
async function updatePayload(target,item,folder,{download,work=WORK}){
 if(item.state!=='update'||!['list','project','app'].includes(item.origin))throw Error('Ese archivo no se puede actualizar desde acá.');
 const meta={...item.meta};let name=item.file,data;
 if(item.origin==='app')data=await withFtp({...target,timeout:60000},ftp=>ftp.read(item.source,MAX_ELF));
 else{
  let asset=item.source;
  if(item.origin==='list'){
   name=String(asset.filename);
   if(!ELF_NAME.test(name))throw Error('La lista publica un archivo que no es un .elf.');
   for(const key of ['name','version','checksum','last_update','url','source','source_direct','category','description'])if(typeof asset[key]==='string')meta[key]=asset[key];
   asset={name:item.name,url:String(asset.url),digest:String(asset.checksum||'').toLowerCase()};
  }
  if(!HASH.test(asset.digest))throw Error('El archivo publicado no trae una suma para comprobarlo.');
  data=await temporary(folder,async place=>{
   const file=path.join(place,'archivo.elf');
   if(await download(asset,file)!==asset.digest)throw Error('El archivo descargado no es el publicado. No se cambió nada.');
   if((await fs.promises.stat(file)).size>MAX_ELF)throw Error('El archivo descargado es demasiado grande.');
   return fs.promises.readFile(file);
  });
 }
 if(!data.subarray(0,4).equals(Buffer.from('\x7fELF','latin1')))throw Error('El archivo descargado no es un .elf.');
 Object.assign(meta,{filename:name,installed_at:stamp()});
 const staged=work+'/nuevo/elf-'+item.key,old=work+'/cambio-elf/'+item.key,previous=work+'/anterior-elf/'+item.key;
 try{
  await withFtp({...target,timeout:60000},async ftp=>{
   if(await listed(ftp,old))await undo(ftp,item.folder,old);
   if(!(await listed(ftp,item.folder))?.some(entry=>entry.name===item.file))throw Error('La lista cambió. Buscá actualizaciones otra vez.');
   const make=folderMaker(ftp);
   for(const part of ['','nuevo','cambio-elf','anterior-elf'])await make(work,part);
   await removeTree(ftp,staged);await make(staged);
   await ftp.write(staged+'/'+name,socket=>pipeline([data],socket));
   await ftp.write(staged+'/meta.json',socket=>pipeline([Buffer.from(JSON.stringify(meta,null,2))],socket));
   if(await digest(ftp,staged+'/'+name)!==sha256(data))throw Error('El archivo llegó dañado a la PS5. No se cambió nada: probá otra vez.');
   const added=await swap(target,ftp,{base:item.folder,from:staged,old,plan:await planOf(ftp,item.folder,[name,'meta.json']),outgoing:name===item.file?[]:[item.file]});
   await keep(ftp,old,previous,added);
  });
 }finally{await withFtp(target,ftp=>removeTree(ftp,staged)).catch(()=>{});}
}

/** Put back the version that was there before the last update. `app` for a homebrew, or `item` for a payload. */
async function goBack(target,{app=null,item=null},{home=HOMEBREW,work=WORK}={}){
 const [base,previous,old]=app?[home+'/'+app.id,work+'/anterior/'+app.id,work+'/cambio/'+app.id]:[item.folder,work+'/anterior-elf/'+item.key,work+'/cambio-elf/'+item.key];
 return withFtp({...target,timeout:60000},async ftp=>{
  if(app&&await running(ftp,[app.id.slice(0,9),app.title]))throw Error('Cerrá '+app.name+' en la PS5 y probá otra vez.');
  if(await listed(ftp,old))await undo(ftp,base,old);
  const files=(await tree(ftp,previous)).map(file=>file.name.slice(1));
  if(!files.length)throw Error('Ya no está la versión anterior.');
  const changes=files.includes(CHANGES)?await small(ftp,previous+'/'+CHANGES):{added:[RECORD]};
  const there=new Set((await tree(ftp,base)).map(file=>file.name.slice(1)));
  const outgoing=(Array.isArray(changes.added)?changes.added:[]).filter(name=>typeof name==='string'&&there.has(name)&&!files.includes(name));
  const make=folderMaker(ftp);await make(work,app?'cambio':'cambio-elf');
  await swap(target,ftp,{base,from:previous,old,plan:await planOf(ftp,base,files.filter(name=>name!==CHANGES)),outgoing});
  try{await removeTree(ftp,old);await removeTree(ftp,previous);}catch{/* the version is already back */}
 });
}
module.exports={published,stateOf,assets,packages,updateApp,inspect,updatePayload,goBack};
