// Homebrew apps and payloads (.elf) a PS5 does not have yet, from two public lists.
// Apps: the open catalogue of ProsperoStore, native homebrew only, which points to each developer's release with its SHA-256.
// Payloads: the list Payload Manager uses. Nothing is replaced: an app whose title is on the console is only shown as installed.
const fs=require('node:fs'),path=require('node:path');
const {pipeline}=require('node:stream/promises');
const {withFtp}=require('./ps5-ftp.cjs');
const {sha256}=require('./save-store.cjs');
const {TITLE,clean,notesText,parseJson}=require('./ps5.cjs');
const Install=require('./ps5-install.cjs'),{listed,removeTree}=Install;
const APPS='https://prosperostore.net/api/v1/',PAYLOADS='https://itsplk.github.io/ps5-payloads-mirror/payloads_v2.json';
const SOURCE=sha256(PAYLOADS).slice(0,8); // how Payload Manager calls that list
const MANAGER='/data/pldmgr/payloads',WORK='/data/deckstop';
const KINDS={'console-ports':'consoles','pc-ports':'pc',emulators:'emulators','homebrew-games':'games',video:'media',music:'media',streaming:'media'};
const HIDDEN=new Set(['store']); // other stores bring their own lists, which nobody checks here
// These patch the system or start everything else. The right build depends on the firmware, so the person changes them.
const DELICATE=/kstuff|hen(?![a-z])|shadow_?mount|elfldr|loader|pldmgr|payload.?manager|jailbreak|(?:^|[-_])jb(?:[-_.]|$)|system & jailbreak/i;
const PICTURE=/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/,HASH=/^[0-9a-f]{64}$/;
const MAX_LIST=16*1024**2,MAX_ELF=256*1024**2;

async function read(url){
 const response=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{'User-Agent':'Deckstop/2',Accept:'application/json'}}).catch(()=>{throw Error('No se pudo consultar el catálogo. Revisá tu conexión y probá otra vez.');});
 if(!response.ok||new URL(response.url).protocol!=='https:')throw Error('El catálogo respondió '+response.status+'.');
 const chunks=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;if(size>MAX_LIST)throw Error('La respuesta del catálogo es demasiado grande.');chunks.push(chunk);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
const list=value=>Array.isArray(value)?value.filter(item=>item&&typeof item==='object'):[];
const plain=name=>name.toLowerCase().replace(/(?:[-_ ]v?\d[\w.]*)?\.elf$/,'').replace(/[^a-z0-9]/g,'');
async function installedPayloads(ftp){
 const found=[];
 for(const kind of ['repo','local'])for(const entry of await listed(ftp,MANAGER+'/'+kind)||[]){
  if(entry.type!=='dir')continue;
  let meta={};try{meta=parseJson(await ftp.read(MANAGER+'/'+kind+'/'+entry.name+'/meta.json',65536));}catch(error){if(ftp.failure)throw error;}
  found.push({id:String(meta?.id||''),file:plain(String(meta?.filename||'')),name:clean(meta?.name)||entry.name});
 }
 return found;
}

/** The project, version and file of a catalogue entry. The file has to be in a release of the project the catalogue names. */
function reviewed(entry,title){
 const repo=String(entry?.source_repo).replace(/^https:\/\/github\.com\//,''),url=String(entry?.artifact_url),digest=String(entry?.sha256).toLowerCase();
 if(entry?.status!=='available'||entry.format!=='zip'||entry.titleid!==title||!/^[\w.-]+\/[\w.-]+$/.test(repo)||!HASH.test(digest)
  ||!url.toLowerCase().startsWith(('https://github.com/'+repo+'/releases/download/').toLowerCase()))throw Error('El catálogo no trae una descarga que se pueda comprobar.');
 return {repo,version:clean(entry.tag,60)||clean(entry.version,60),content:clean(entry.content_version,60),notes:notesText(entry.release_notes),package:{name:clean(entry.name)||title,url,digest}};
}
/** The time as Payload Manager writes it. */
function stamp(now=new Date()){
 const zone=-now.getTimezoneOffset(),two=value=>String(Math.abs(Math.trunc(value))).padStart(2,'0');
 return new Date(now.getTime()+zone*60000).toISOString().slice(0,19)+(zone<0?'-':'+')+two(zone/60)+two(zone%60);
}

/** What can be installed. `there` is how the console calls what already has its place. */
async function load(target,apps,{fetchJson=read}={}){
 const [index,published]=await Promise.all([fetchJson(APPS+'index.json'),fetchJson(PAYLOADS)]);
 const pictures=await fetchJson(new URL(String(published?.icons_url||'icons.json'),PAYLOADS).href).then(value=>value?.icons||{},()=>({}));
 const have=await withFtp(target,async ftp=>await listed(ftp,MANAGER)?installedPayloads(ftp):null);
 const installed=new Map(apps.flatMap(app=>[[app.id.slice(0,9),app.name],[app.title,app.name]]));
 const offers=[],manual=[];
 for(const entry of list(index?.apps).sort((a,b)=>(Number(b.downloads)||0)-(Number(a.downloads)||0))){
  const title=String(entry.titleid),id=String(entry.id||title);
  if(entry.status!=='available'||entry.format!=='zip'||HIDDEN.has(entry.category)||!TITLE.test(title)||!id.startsWith(title)||!/^(?:-[\w.-]+)?$/.test(id.slice(title.length)))continue;
  const icon=String(entry.icon_small||'');
  offers.push({kind:Object.hasOwn(KINDS,entry.category)?KINDS[entry.category]:'tools',id,title,name:clean(entry.name)||title,author:clean(entry.author),note:clean(entry.description,400),version:clean(entry.version,60),
   size:Number.isSafeInteger(entry.size)?entry.size:0,icon:icon.startsWith(APPS)?icon:'',there:installed.get(title)||''});
 }
 for(const entry of list(published?.payloads)){
  const id=String(entry.id),file=String(entry.filename),name=clean(entry.name);
  if(!/^[\w.-]{1,60}$/.test(id)||!name)continue;
  if(DELICATE.test([file,name,id,clean(entry.category)].join(' '))){manual.push(name);continue;}
  if(!/^[\w.() -]+\.elf$/i.test(file)||!HASH.test(entry.checksum)||!String(entry.url).startsWith('https://github.com/'))continue;
  const picture=pictures[entry.icon_key];
  offers.push({kind:'elf',id,title:'',name,author:'',note:clean(entry.description,400),version:clean(entry.version,60),size:0,icon:PICTURE.test(picture)?picture:'',
   there:have?.find(item=>item.id===id||item.file===plain(id))?.name||'',source:entry});
 }
 return {offers,manual,manager:Boolean(have)};
}

/** Download, check and install one offer. `download(asset,file)` returns the SHA-256 of what it saved. */
async function install(target,offer,folder,{download,fetchJson=read,progress=()=>{},signal,commit,home,work=WORK,manager=MANAGER}={}){
 await fs.promises.mkdir(folder,{recursive:true});
 const temporary=await fs.promises.mkdtemp(path.join(folder,'ps5-'));
 const get=async(url,digest,name)=>{
  const file=path.join(temporary,name);
  if(await download({url},file)!==digest)throw Error('El archivo descargado no es el publicado. No se instaló nada.');
  return file;
 };
 try{
  if(offer.kind==='elf')return await payload(target,offer,await get(offer.source.url,offer.source.checksum,'archivo.elf'),{work,manager});
  const found=reviewed(await fetchJson(APPS+'apps/'+offer.id+'.json'),offer.title);
  const pkg=await Install.inspect(await get(found.package.url,found.package.digest,'paquete.zip'));
  if(pkg.titleId!==offer.title)throw Error('El paquete es de otra aplicación.');
  return await Install.install(target,{...pkg,folder:offer.title},{version:found.version||offer.version,repo:found.repo,progress,signal,commit,...home&&{home},work});
 }finally{await fs.promises.rm(temporary,{recursive:true,force:true}).catch(()=>{});}
}
async function payload(target,offer,file,{work,manager}){
 const data=await fs.promises.readFile(file),{source}=offer;
 if(data.length>MAX_ELF||!data.subarray(0,4).equals(Buffer.from('\x7fELF','latin1')))throw Error('El archivo descargado no es un .elf.');
 const meta={schema:2,kind:'repo',filename:source.filename,installed_at:stamp(),id:offer.id,source_url:PAYLOADS,source_name:'Official Repository'};
 for(const key of ['name','version','checksum','last_update','url','source','source_direct','category','description','author','details_url'])meta[key]=String(source[key]||'');
 const base=manager+'/repo/'+offer.id+'@'+SOURCE,staged=work+'/nuevo/elf-'+offer.id;
 return withFtp({...target,timeout:60000},async ftp=>{
  if(await listed(ftp,base))throw Error('Ya está en la PS5. Actualizá el catálogo.');
  for(const folder of [work,work+'/nuevo',manager+'/repo'])await ftp.makeFolder(folder);
  await removeTree(ftp,staged);await ftp.makeFolder(staged);
  try{
   await ftp.write(staged+'/'+source.filename,socket=>pipeline([data],socket));
   await ftp.write(staged+'/meta.json',socket=>pipeline([Buffer.from(JSON.stringify(meta,null,2))],socket));
   if(sha256(await ftp.read(staged+'/'+source.filename,MAX_ELF))!==source.checksum)throw Error('El archivo llegó dañado a la PS5. No se instaló: probá otra vez.');
   await ftp.rename(staged,base);
  }catch(error){await removeTree(ftp,staged).catch(()=>{});throw error;}
  return {id:offer.id,updated:false,files:1,kept:0};
 });
}
module.exports={load,install,read,reviewed,stamp,list,plain,APPS,PAYLOADS,SOURCE,DELICATE,PICTURE,MAX_ELF};
