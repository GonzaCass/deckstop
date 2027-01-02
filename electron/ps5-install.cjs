// Installs or updates a PS5 homebrew app from a .zip the person chose.
// Creating a file is slow on the console (about 20 ms each) and reading one is not, so an update first finds out
// which files the console already has and sends only the others, to a separate folder, where they are read back.
// Only then are files swapped, by renaming, so the swap is short and can be undone. Saved games, settings and
// files the .zip does not have are left alone.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {pipeline}=require('node:stream/promises'),{Transform}=require('node:stream');
const yauzl=require('yauzl');
const {withFtp,withCrew,share}=require('./ps5-ftp.cjs');
const {HOMEBREW,TITLE,SAVE_FOLDER,SKIP,PRIVATE,clean,parseJson,running}=require('./ps5.cjs');
const WORK='/data/deckstop',RECORD='deckstop-install.json',CHANGES='deckstop-cambios.json';
const READERS=6,WRITERS=3,CREATE=1024**2; // CREATE: what making a file costs, in bytes sent
const MAX_FILES=50000,MAX_TOTAL=120*1024**3;
const SETTINGS=/^(?:.*\.(?:ini|cfg|toml)|(?:config|settings)\.json)$/i,USER_FOLDER=/^user_?data$/i;

function safeName(name){
 return name.length<=400&&!/[\u0000-\u001f\\]/.test(name)&&name.split('/').every(part=>part&&part!=='.'&&part!=='..');
}
function openZip(file){
 return new Promise((resolve,reject)=>yauzl.open(file,{lazyEntries:true,autoClose:false},(error,zip)=>{
  if(error)return reject(Error('No se pudo abrir el .zip. Puede estar incompleto o dañado.'));
  const entries=[];
  const fail=message=>{zip.close();reject(Error(message));};
  zip.on('error',()=>fail('El .zip está dañado o tiene rutas inseguras.'));
  zip.on('entry',entry=>{
   entries.push(entry);
   if(entries.length>MAX_FILES)return fail('El .zip tiene demasiados archivos.');
   zip.readEntry();
  });
  zip.on('end',()=>resolve({entries,close:()=>zip.close(),stream:entry=>new Promise((ok,no)=>zip.openReadStream(entry,(problem,stream)=>problem?no(problem):ok(stream)))}));
  zip.readEntry();
 }));
}
/** Another reader of a .zip that is already open. yauzl fails if one of several streams of the same reader is cut. */
function anotherReader(file){
 return new Promise((resolve,reject)=>yauzl.open(file,{lazyEntries:true,autoClose:false},(error,zip)=>error?reject(Error('No se pudo abrir el .zip.')):resolve({
  close:()=>zip.close(),stream:entry=>new Promise((ok,no)=>zip.openReadStream(entry,(problem,stream)=>problem?no(problem):ok(stream)))})));
}
async function small(zip,entry,max){
 if(!entry||entry.uncompressedSize>max)return null;
 const chunks=[];for await(const chunk of await zip.stream(entry))chunks.push(chunk);
 return Buffer.concat(chunks);
}
/** "PPSA99641-ps5-v0.1.3.zip" -> "ps5-v0.1.3" */
function versionFrom(filename){
 const name=path.basename(filename).replace(/\.zip$/i,'').replace(/\s*\(\d+\)$/,'').replace(/[-_ ]ps5$/i,'');
 return /(?:^|[-_ .])((?:ps5[-_ ])?v?\d+(?:\.\d+)+(?:[-_.][a-z0-9]+)*)$/i.exec(name)?.[1]||'';
}
function collect(entries){
 const files=[],names=new Set();let total=0;
 for(const entry of entries){
  const name=entry.fileName;
  if(name.endsWith('/'))continue;
  if((entry.externalFileAttributes>>>16&0xf000)===0xa000)throw Error('El .zip contiene enlaces y no se puede instalar.');
  if(entry.generalPurposeBitFlag&1)throw Error('El .zip tiene contraseña. Descomprimilo y volvé a comprimirlo sin ella.');
  if(!safeName(name)||names.has(name))throw Error('El .zip tiene rutas inseguras o repetidas.');
  names.add(name);total+=entry.uncompressedSize;
  if(total>MAX_TOTAL)throw Error('El contenido del .zip es demasiado grande.');
  files.push({name,size:entry.uncompressedSize,crc:entry.crc32>>>0,entry});
 }
 return {files,names};
}
/** What the .zip contains, without sending anything. */
async function inspect(file){
 const stat=await fs.promises.stat(file),zip=await openZip(file);
 try{
  const {files,names}=collect(zip.entries);
  const roots=files.filter(item=>/(?:^|\/)sce_sys\/param\.json$/.test(item.name)).map(item=>item.name.slice(0,-'sce_sys/param.json'.length)).filter(base=>names.has(base+'eboot.bin'));
  const depth=Math.min(...roots.map(base=>base.split('/').length)),top=roots.filter(base=>base.split('/').length===depth);
  if(!top.length)throw Error('Este .zip no tiene un homebrew de PS5: faltan eboot.bin y sce_sys/param.json.');
  if(top.length>1)throw Error('Este .zip trae varios homebrews. Importalos por separado.');
  const base=top[0],own=files.filter(item=>item.name.startsWith(base)).map(item=>({...item,path:item.name.slice(base.length)}));
  const find=name=>own.find(item=>item.path===name)?.entry;
  let param=null;try{param=parseJson(await small(zip,find('sce_sys/param.json'),1024**2));}catch{}
  const titleId=param?.titleId;
  if(!TITLE.test(titleId||''))throw Error('El .zip no indica qué aplicación es.');
  const folder=base.split('/').at(-2)||'',texts=param.localizedParameters;
  return {file,stamp:stat.size+':'+stat.mtimeMs,zipSize:stat.size,titleId,folder:TITLE.test(folder)?folder:titleId,
   name:clean(texts?.[texts.defaultLanguage]?.titleName)||titleId,content:clean(param.contentVersion,60),version:clean(versionFrom(file),60),
   base,files:own.length,size:own.reduce((sum,item)=>sum+item.size,0),icon:await small(zip,find('sce_sys/icon0.png'),8*1024**2).catch(()=>null)};
 }finally{zip.close();}
}
/** Installed apps this package belongs to. There can be two copies of the same one. */
const matches=(pkg,apps)=>apps.filter(app=>app.id===pkg.folder||app.title===pkg.titleId);

/** Progress and settings that are already on the console win over the ones in the .zip. */
function belongsToPerson(name){
 const parts=name.split('/'),file=parts.pop();
 for(const part of parts){if(SAVE_FOLDER.test(part)||USER_FOLDER.test(part))return true;if(SKIP.test(part))return false;}
 return SETTINGS.test(file)||PRIVATE.test(file);
}
const parent=name=>name.includes('/')?name.slice(0,name.lastIndexOf('/')):'';
async function listed(ftp,folder){try{return await ftp.list(folder);}catch(error){if(error.code===550)return null;throw error;}}
async function removeTree(ftp,folder,crew=[ftp]){
 const files=[],folders=[];
 async function visit(where){
  const entries=await listed(ftp,where);if(!entries)return;
  folders.unshift(where);
  for(const entry of entries){if(entry.type==='dir')await visit(where+'/'+entry.name);else files.push(where+'/'+entry.name);}
 }
 await visit(folder);
 await share(crew,files,(client,file)=>client.remove(file));
 for(const empty of folders)await ftp.removeFolder(empty);
}
function folderMaker(ftp){
 const made=new Set();
 return async function make(root,relative=''){
  let current=root;
  for(const part of ['',...relative.split('/').filter(Boolean)]){
   if(part)current+='/'+part;
   if(!made.has(current)){await ftp.makeFolder(current);made.add(current);}
  }
  return current;
 };
}
function crcCounter(){
 let crc=0;
 return {update:chunk=>{crc=zlib.crc32(chunk,crc);},value:()=>crc>>>0};
}
/** Put back what an interrupted swap had moved away. */
async function undo(ftp,base,old){
 async function visit(relative){
  for(const entry of await listed(ftp,old+relative)||[]){
   const name=relative+'/'+entry.name;
   if(entry.type==='dir'){await visit(name);continue;}
   if((await listed(ftp,base+relative))?.some(item=>item.name===entry.name))await ftp.remove(base+name);
   await ftp.rename(old+name,base+name);
  }
 }
 await visit('');await removeTree(ftp,old);
}

/** Which of these names replace a file of `base`. */
async function planOf(ftp,base,names){
 const folders=new Map(),plan=[];
 for(const name of names){
  const where=parent(name);
  if(!folders.has(where))folders.set(where,await listed(ftp,base+(where&&'/'+where)));
  const current=folders.get(where)?.find(entry=>entry.name===name.slice(where?where.length+1:0));
  if(current&&current.type!=='file')throw Error('La versión instalada tiene una estructura distinta: '+name);
  plan.push({name,replaces:Boolean(current),size:current?.size});
 }
 return plan;
}
/** Move `plan` from `from` to `base`, and what it replaces, plus `outgoing`, to `old`. All or nothing. Returns the names that were not there. */
async function swap(target,ftp,{base,from,old,plan,outgoing=[],before=async()=>{}}){
 const make=folderMaker(ftp),added=[];
 for(const {name,replaces} of [...plan,...outgoing.map(name=>({name,replaces:true}))]){await make(base,parent(name));if(replaces)await make(old,parent(name));}
 await before();
 try{
  for(const name of outgoing)await ftp.rename(base+'/'+name,old+'/'+name);
  for(const {name,replaces} of plan){
   if(replaces)await ftp.rename(base+'/'+name,old+'/'+name);else added.push(name);
   await ftp.rename(from+'/'+name,base+'/'+name);
  }
 }catch(error){
  try{
   await withFtp(target,async again=>{
    for(const name of added)await again.remove(base+'/'+name).catch(problem=>{if(problem.code!==550)throw problem;});
    await undo(again,base,old);
   });
  }catch{throw Error('El cambio se cortó a la mitad. Repetilo para repararlo. Tus partidas no se tocaron.');}
  throw Error('No se pudo cambiar la versión y quedó la que estaba. '+error.message);
 }
 return added;
}
/** The change is done: keep the replaced files to go back, and do not report a failure if tidying up fails. */
async function keep(ftp,old,previous,added,crew=[ftp]){
 try{
  await removeTree(ftp,previous,crew);
  if(!await listed(ftp,old))return;
  await ftp.write(old+'/'+CHANGES,socket=>pipeline([Buffer.from(JSON.stringify({added}))],socket));
  await ftp.rename(old,previous);
 }catch{}
}

/** Whether the console has exactly this file. */
async function intact(ftp,file,item,each=()=>{}){
 const crc=crcCounter();let size=0;
 await ftp.each(file,chunk=>{crc.update(chunk);size+=chunk.length;each(chunk.length);});
 return size===item.size&&crc.value()===item.crc;
}

/** `signal` cancels while nothing has changed yet; `commit` is called when it is too late for that. */
async function install(target,pkg,{app=null,version='',repo='',progress=()=>{},signal,commit=()=>{},home=HOMEBREW,work=WORK}={}){
 const folder=app?app.id:pkg.folder,base=home+'/'+folder,staged=work+'/nuevo/'+folder,old=work+'/cambio/'+folder,previous=work+'/anterior/'+folder;
 const stat=await fs.promises.stat(pkg.file).catch(()=>null);
 if(!stat||stat.size+':'+stat.mtimeMs!==pkg.stamp)throw Error('El .zip cambió. Elegilo otra vez.');
 const closed=async ftp=>{if(app&&await running(ftp,[app.id.slice(0,9),app.title]))throw Error('Cerrá '+app.name+' en la PS5 y probá otra vez.');};
 const zip=await openZip(pkg.file);
 let started=false;const readers=[zip];
 try{
  const files=collect(zip.entries).files.filter(item=>item.name.startsWith(pkg.base)).map(item=>({...item,path:item.name.slice(pkg.base.length)})).filter(item=>item.path!==RECORD);
  const slow={...target,timeout:60000};
  return await withFtp(slow,ftp=>withCrew(slow,ftp,READERS,async crew=>{
   const stop=()=>{for(const client of crew)client.fail(Error('Instalación cancelada.'));};
   signal?.throwIfAborted();signal?.addEventListener('abort',stop,{once:true});
   try{
    await closed(ftp);
    const make=folderMaker(ftp);
    for(const name of ['','nuevo','cambio','anterior'])await make(work,name);
    if(app&&await listed(ftp,old))await undo(ftp,base,old);
    // A new app must not share its identifier with one that is already there, whatever its folder is called.
    const there=(await ftp.list(home)).some(entry=>entry.name===folder||repo&&!app&&entry.name.startsWith(pkg.titleId));
    if(there!==Boolean(app))throw Error('La lista de la PS5 cambió. Actualizala y elegí el .zip otra vez.');
    started=true;await removeTree(ftp,staged,crew);await make(staged);

    // What the person changed stays, and what is already the same does not travel again.
    const skip=new Set();let kept=0;
    if(app){
     const now=new Map((await planOf(ftp,base,files.map(item=>item.path))).map(entry=>[entry.name,entry]));
     for(const item of files)if(now.get(item.path).replaces&&belongsToPerson(item.path)){skip.add(item.path);kept++;}
     const alike=files.filter(item=>!skip.has(item.path)&&now.get(item.path).size===item.size),all=alike.reduce((sum,item)=>sum+item.size+1,0)||1;let seen=0;
     await share(crew,alike,async(client,item)=>{
      if(await intact(client,base+'/'+item.path,item,length=>progress(seen+=length,all,{phase:'compare'})))skip.add(item.path);
      progress(++seen,all,{phase:'compare'});
     });
    }
    const sending=files.filter(item=>!skip.has(item.path)),total=sending.reduce((sum,item)=>sum+2*item.size+CREATE,0)||1;let done=0,index=0;
    const tell=length=>progress(done+=length,total,{phase:'install',index,count:sending.length});
    for(const item of sending)if(parent(item.path))await make(staged,parent(item.path));
    const writers=crew.slice(0,WRITERS),from=new Map([[ftp,zip]]);
    for(const client of writers.slice(1)){const reader=await anotherReader(pkg.file);readers.push(reader);from.set(client,reader);}
    await share(writers,sending,async(client,item)=>{
     const crc=crcCounter(),file=staged+'/'+item.path;
     const check=new Transform({transform(chunk,_encoding,next){crc.update(chunk);tell(chunk.length);next(null,chunk);}});
     await client.write(file,async socket=>pipeline(await from.get(client).stream(item.entry),check,socket));
     if(crc.value()!==item.crc)throw Error('El .zip está dañado: '+item.path);
     if(!await intact(client,file,item,tell))throw Error('Un archivo llegó dañado a la PS5. No se cambió nada: probá otra vez.');
     index++;tell(CREATE);
    });
    const record={format:1,version:version||pkg.version||pkg.content,exact:Boolean(version||pkg.version),content:pkg.content,replaces:app?.recorded||'',...(repo||app?.repo)&&{repo:repo||app.repo}};
    const data=Buffer.from(JSON.stringify(record));
    await ftp.write(staged+'/'+RECORD,socket=>pipeline([data],socket));
    const ready=()=>{signal?.throwIfAborted();signal?.removeEventListener('abort',stop);commit();};

    if(!app){ready();await ftp.rename(staged,base);progress(total,total,{phase:'install',index,count:index});return {id:folder,updated:false,files:files.length,kept:0};}

    // Decide everything before moving the first file, with what the console has now: sending can take a while.
    const all=await planOf(ftp,base,[...files.map(item=>item.path),RECORD]);
    if(all.some(({name,replaces})=>skip.has(name)&&!replaces))throw Error('La versión instalada cambió mientras se copiaba. Probá otra vez.');
    const plan=all.filter(({name,replaces})=>{if(skip.has(name))return false;if(replaces&&belongsToPerson(name)){kept++;return false;}return true;});
    const added=await swap(target,ftp,{base,from:staged,old,plan,before:async()=>{await closed(ftp);ready();}});
    await keep(ftp,old,previous,added,crew);
    progress(total,total,{phase:'install',index,count:index});
    return {id:folder,updated:true,files:plan.length-1,kept};
   }finally{signal?.removeEventListener('abort',stop);}
  }));
 }finally{
  for(const reader of readers)reader.close();
  if(started)await withFtp({...target,timeout:30000},ftp=>withCrew(target,ftp,WRITERS,crew=>removeTree(ftp,staged,crew))).catch(()=>{});
 }
}
module.exports={RECORD,CHANGES,planOf,swap,keep,openZip,inspect,install,matches,versionFrom,belongsToPerson,listed,removeTree,folderMaker,undo,parent};
