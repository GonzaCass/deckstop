// Versions of saved games kept by this PC. Every version is a folder of its own and is never modified.
// Other places to keep them (a server at home) can offer the same functions: list, put, verify and folder.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const KEY=/^[a-z0-9][a-z0-9_-]{0,79}$/,VERSION=/^\d{8}T\d{6}Z-[a-f0-9]{8}$/;
const RESERVED=/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const sha256=data=>crypto.createHash('sha256').update(data).digest('hex');

/** A relative path that is safe to write on Windows and means the same file on every device. */
function validPath(name){
 return typeof name==='string'&&name.length>0&&name.length<=240&&name.split('/').every(part=>
  part&&part!=='.'&&part!=='..'&&!/[<>:"\\|?*\u0000-\u001f]/.test(part)&&!/[ .]$/.test(part)&&!RESERVED.test(part));
}
async function digest(file){
 const hash=crypto.createHash('sha256');
 for await(const block of fs.createReadStream(file))hash.update(block);
 return hash.digest('hex');
}
const contentHash=files=>sha256(JSON.stringify(files.map(({path:name,sha256:hash})=>[name,hash]).sort(([a],[b])=>a<b?-1:a>b?1:0)));

class LocalSaveStore{
 constructor(root){this.root=path.resolve(root);}
 key(key){if(!KEY.test(key||''))throw Error('El identificador de la partida no es válido.');return path.join(this.root,key);}
 folder(key,id){
  const base=this.key(key);
  if(id===undefined)return base;
  if(!VERSION.test(id))throw Error('La versión no es válida.');
  return path.join(base,id);
 }
 manifest(key,id){
  const value=JSON.parse(fs.readFileSync(path.join(this.folder(key,id),'version.json'),'utf8'));
  if(value.format!==1||!Array.isArray(value.files)||value.files.some(file=>!validPath(file.path)))throw Error('La copia guardada está dañada.');
  return value;
 }
 list(key){
  let names;
  try{names=fs.readdirSync(this.key(key));}catch(error){if(error.code==='ENOENT')return [];throw error;}
  return names.filter(name=>VERSION.test(name)).sort().reverse().flatMap(id=>{
   try{const {files,...value}=this.manifest(key,id);return [{...value,id,files:files.length,size:files.reduce((sum,file)=>sum+file.size,0)}];}
   catch{return [];}
  }).sort((a,b)=>a.created<b.created?1:a.created>b.created?-1:0); // two of the same second
 }
 /** Keep these files as a new version. If nothing changed since the last one, that one is returned instead. */
 put(key,files,details={}){
  if(!files.length)throw Error('No hay archivos para guardar.');
  const seen=new Set();
  const entries=files.map(({path:name,data})=>{
   if(!validPath(name))throw Error('No se puede guardar un archivo con este nombre en Windows: '+String(name).slice(0,120));
   if(seen.has(name.toLowerCase()))throw Error('Hay archivos que solo se distinguen por mayúsculas: '+name);
   seen.add(name.toLowerCase());
   return {path:name,size:data.length,sha256:sha256(data)};
  });
  const hash=contentHash(entries),last=this.list(key)[0];
  if(last?.hash===hash){
   try{this.verify(key,last.id);return {id:last.id,created:false};}catch{/* the last copy is damaged: keep a new one */}
  }
  const base=this.key(key),id=new Date().toISOString().replace(/[-:]|\.\d{3}/g,'')+'-'+crypto.randomBytes(4).toString('hex');
  const pending=path.join(base,'.'+id+'.pendiente');
  fs.mkdirSync(pending,{recursive:true});
  try{
   for(const {path:name,data} of files){
    const target=path.join(pending,'archivos',...name.split('/'));
    fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,data,{flag:'wx'});
   }
   fs.writeFileSync(path.join(pending,'version.json'),JSON.stringify({...details,format:1,created:new Date().toISOString(),hash,files:entries},null,1));
   fs.renameSync(pending,path.join(base,id)); // a version exists only once it is complete
  }catch(error){fs.rmSync(pending,{recursive:true,force:true});throw error;}
  this.verify(key,id);
  return {id,created:true};
 }
 /**
  * Like put, for files too big to hold in memory: each item writes itself with read(write). One whose stamp is the
  * same as in the last version is not read again, and both versions share its space on the disk.
  */
 async keep(key,items,details={},{check=async()=>{},reserve=0,changed='El archivo cambió mientras se copiaba.'}={}){
  if(!items.length)throw Error('No hay archivos para guardar.');
  const seen=new Set();
  for(const {path:name} of items){
   if(!validPath(name))throw Error('No se puede guardar un archivo con este nombre en Windows: '+String(name).slice(0,120));
   if(seen.has(name.toLowerCase()))throw Error('Hay archivos que solo se distinguen por mayúsculas: '+name);
   seen.add(name.toLowerCase());
  }
  const base=this.key(key),last=this.list(key)[0],old=new Map(last?this.manifest(key,last.id).files.map(file=>[file.path,file]):[]);
  const fileOf=(folder,name)=>path.join(folder,'archivos',...name.split('/'));
  const id=new Date().toISOString().replace(/[-:]|\.\d{3}/g,'')+'-'+crypto.randomBytes(4).toString('hex'),pending=path.join(base,'.'+id+'.pendiente');
  fs.mkdirSync(pending,{recursive:true});
  try{
   const entries=[],fresh=[];
   for(const item of items){
    const kept=old.get(item.path),source=kept&&fileOf(this.folder(key,last.id),item.path);
    if(kept?.stamp===item.stamp&&kept.size===item.size&&await digest(source).catch(()=>'')===kept.sha256)entries.push({item,kept,source});else fresh.push(item);
   }
   const space=fs.statfsSync(pending),need=fresh.reduce((sum,item)=>sum+item.size,0);
   if(space.bavail*space.bsize<need+reserve)throw Object.assign(Error('No hay espacio en esta PC para la copia: hacen falta '+Math.ceil((need+reserve)/1024**2)+' MB libres.'),{code:'ENOSPC'});
   const files=[];
   for(const {item,kept,source} of entries){
    const target=fileOf(pending,item.path);fs.mkdirSync(path.dirname(target),{recursive:true});
    try{fs.linkSync(source,target);}catch{fs.copyFileSync(source,target);} // some disks cannot share a file
    files.push({...kept});item.skip?.();
   }
   for(const item of fresh){
    const target=fileOf(pending,item.path);fs.mkdirSync(path.dirname(target),{recursive:true});
    const out=fs.openSync(target,'wx'),hash=crypto.createHash('sha256');let size=0,problem=null;
    try{await item.read(block=>{if(problem)return;try{fs.writeSync(out,block);hash.update(block);size+=block.length;}catch(error){problem=error;}});}finally{fs.closeSync(out);}
    if(problem)throw problem;
    if(size!==item.size)throw Error(changed);
    files.push({path:item.path,size,sha256:hash.digest('hex'),stamp:item.stamp});
   }
   await check();
   const hash=contentHash(files);
   if(last?.hash===hash){try{this.verify(key,last.id);fs.rmSync(pending,{recursive:true,force:true});return {id:last.id,created:false};}catch{/* the last copy is damaged: keep the new one */}}
   fs.writeFileSync(path.join(pending,'version.json'),JSON.stringify({...details,format:1,created:new Date().toISOString(),hash,files},null,1));
   this.verifyFolder(pending,files);
   fs.renameSync(pending,path.join(base,id)); // a version exists only once it is complete
   return {id,created:true};
  }catch(error){fs.rmSync(pending,{recursive:true,force:true});throw error;}
 }
 /** What the device looked like when the last version was confirmed, even if nothing new had to be saved. */
 seen(key){try{const value=JSON.parse(fs.readFileSync(path.join(this.key(key),'visto.json'),'utf8'));return typeof value.signature==='string'?value.signature:'';}catch{return '';}}
 markSeen(key,signature){
  const file=path.join(this.key(key),'visto.json');
  fs.writeFileSync(file+'.pendiente',JSON.stringify({signature}));fs.renameSync(file+'.pendiente',file);
 }
 verify(key,id){
  return this.verifyFolder(this.folder(key,id),this.manifest(key,id).files);
 }
 verifyFolder(version,files){
  const folder=path.join(version,'archivos');
  for(const file of files){
   let data;try{data=fs.readFileSync(path.join(folder,...file.path.split('/')));}catch{throw Error('Falta un archivo de la copia: '+file.path);}
   if(sha256(data)!==file.sha256)throw Error('Un archivo de la copia está dañado: '+file.path);
  }
  return true;
 }
}
module.exports={LocalSaveStore,validPath,sha256};
