const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const {ZipFile}=require('yazl');
const S=require('./shared.cjs');
const Lan=require('./deck-lan.cjs');
const Orbitals=require('./deck-transfer.cjs');
const {getSetting}=require('./db.cjs');

const limit=256*1024**3;
const idFor=(type,id)=>createHash('sha256').update(type+':'+id).digest('hex').slice(0,20);
const nativeNames=/^(launch|start|run|play)(?:[-_][a-z0-9]+)?\.sh$/i;
const ignored=/^(?:windows|win32|win64|datos|saves|save|partidas|profiles|backups|logs|cache|userdata|__macosx)$/i;
const secret=/password|token|credential|secret|prod[._ -]?keys|title[._ -]?keys|^keys$/i;

function filesOf(core,root,{linux=false}={}){
  const out=[];
  if(!root||!fs.existsSync(root))return out;
  const protect=core.settings().protectedPaths;
  function walk(folder,depth){
    if(depth>=12)return;
    for(const entity of fs.readdirSync(folder,{withFileTypes:true})){
      if(entity.name.startsWith('.')||ignored.test(entity.name)||secret.test(entity.name)||entity.isSymbolicLink())continue;
      const item=S.safePath(core.root,path.join(folder,entity.name));
      if(S.protectedPath(item,protect,core.root))continue;
      if(entity.isDirectory())walk(item,depth+1);
      else if(entity.isFile()&&(!linux||!/\.(?:exe|dll|bat|cmd|msi)$/i.test(entity.name)))out.push(item);
      if(out.length>10000)throw Error('El paquete contiene más de 10.000 archivos.');
    }
  }
  walk(S.safePath(core.root,root),0);
  return out;
}

function executable(filename){
  if(/\.(?:zip|gz|7z|rar|txt|json|nup|iso|nsp|bin|ini|cfg|xml|yaml|md|png|jpg|so)$/i.test(filename)||/install|setup|update|uninstall/i.test(path.basename(filename)))return false;
  const handle=fs.openSync(filename,'r');
  try{
    const header=Buffer.alloc(20);
    fs.readSync(handle,header);
    return header.subarray(0,4).equals(Buffer.from([0x7f,0x45,0x4c,0x46]))&&header[4]===2&&header[5]===1&&header.readUInt16LE(18)===62
      || nativeNames.test(path.basename(filename))&&header.subarray(0,2).toString()==='#!';
  }finally{fs.closeSync(handle);}
}

function romFiles(core,rom){
  const base=path.dirname(rom.path),paths=new Set(),overrides=new Map(),protect=core.settings().protectedPaths;
  function add(file,depth=0){
    if(depth>8)throw Error('La lista del juego tiene demasiados niveles.');
    const current=S.safePath(core.root,file,{write:true,protect});
    if(!S.inside(base,current)||!fs.existsSync(current)||!fs.statSync(current).isFile())throw Error('Falta un archivo del juego o su ruta sale de la carpeta original.');
    if(paths.has(current))return;
    paths.add(current);
    const ext=path.extname(current).toLowerCase();
    if(!['.cue','.gdi','.m3u'].includes(ext))return;
    if(fs.statSync(current).size>512*1024)throw Error('La lista de discos del juego supera el tamaño admitido.');
    const original=fs.readFileSync(current);
    let decoded;
    try{decoded=new TextDecoder('utf-8',{fatal:true}).decode(original);}
    catch{decoded=new TextDecoder('windows-1252').decode(original);}
    const text=decoded.replace(/\\/g,'/').replace(/\r\n/g,'\n');
    let references=[];
    if(ext==='.cue')references=[...text.matchAll(/^\s*FILE\s+(?:"([^"]+)"|([^\s]+))/gim)].map(match=>match[1]||match[2]);
    if(ext==='.gdi')references=text.split(/\r?\n/).slice(1).filter(line=>line.trim()).map(line=>/^\s*\d+\s+\d+\s+\d+\s+\d+\s+(?:"([^"]+)"|([^\s]+))\s+\d+/.exec(line)).map(match=>match?.[1]||match?.[2]);
    if(ext==='.m3u')references=text.split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!line.startsWith('#'));
    if(!references.length||references.some(value=>!value||/^(?:\/|[a-z]+:)/i.test(value)))throw Error('La lista debe usar rutas relativas para funcionar en SteamOS.');
    for(const reference of references)add(path.resolve(path.dirname(current),reference),depth+1);
    const translated=Buffer.from(text,'utf8');
    if(!translated.equals(original))overrides.set(current,translated);
  }
  add(rom.path);
  if(['mame','neogeo','naomi','atomiswave'].includes(rom.platform)&&rom.ext==='.zip'){
    const sidecar=path.join(base,path.parse(rom.path).name);
    for(const item of filesOf(core,sidecar))if(path.extname(item).toLowerCase()==='.chd')paths.add(item);
  }
  return {base,paths:[...paths],overrides};
}

function plan(core,{fileId,portId}){
  if(fileId){
    const rom=core.file(fileId);
    if(!rom.game||rom.category!=='roms'||rom.quarantined)throw Error('Elegí un juego de consola de la biblioteca.');
    const {base,paths,overrides}=romFiles(core,rom);
    const key=idFor('rom',rom.id);
    const assigned=getSetting(core.db,'emulator:'+rom.platform,'');
    const launcher=assigned&&core.db.prepare('SELECT path,args FROM launchers WHERE id=?').get(assigned);
    const saveHint=['gb','gbc','gba'].includes(rom.platform)&&/mgba/i.test(path.basename(launcher?.path||''))&&!/\s(?:-C|--config)/.test(' '+(launcher?.args||''))?base:null;
    return {id:key,type:'rom',localId:rom.id,title:rom.title||rom.name,system:rom.platform,base,paths,overrides,entry:rom.path,saveHint,stem:path.parse(rom.path).name};
  }
  const port=core.port(portId);
  const key=idFor('port',port.id);
  const ready=Orbitals.status(core.root,port);
  if(ready?.version&&ready.originalBytes){
    const {appImage}=Orbitals.orbitals(core.root,port);
    const app=appImage.path,linux=path.dirname(app);
    return {id:key,type:'orbitals',localId:port.id,title:port.title,system:'pc',base:linux,paths:[app,port.custom.romPath],entry:app,
      portable:true,version:ready.version};
  }
  const dirs=[path.join(port.folder,'linux'),path.join(port.folder,'versiones','linux'),path.join(port.folder,'Linux')];
  for(const directory of dirs){
    const candidates=filesOf(core,directory,{linux:true});
    const launchers=candidates.filter(executable).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
    if(launchers.length){
      const entry=launchers.find(item=>path.extname(item).toLowerCase()==='.appimage')||launchers.find(item=>nativeNames.test(path.basename(item)))||launchers[0];
      const base=path.dirname(entry);
      const paths=candidates.filter(item=>S.inside(base,item));
      return {id:key,type:'port',localId:port.id,title:port.title,system:'pc',base,paths,entry,portable:true};
    }
  }
  const launcher=port.launcherId&&core.db.prepare('SELECT path FROM launchers WHERE id=?').get(port.launcherId);
  if(launcher&&fs.existsSync(launcher.path)){
    const entry=S.safePath(core.root,launcher.path);
    const base=path.dirname(entry);
    if(executable(entry))return {id:key,type:'port',localId:port.id,title:port.title,system:'pc',base,paths:filesOf(core,base,{linux:true}),entry,portable:true};
    if(port.folder&&S.inside(port.folder,entry))return {id:key,type:'files',localId:port.id,title:port.title,system:'pc',base,paths:filesOf(core,base),warning:'La instalación disponible es de Windows. Buscá una versión Linux / Steam Deck. Si continuás, se copiarán los archivos sin agregar un lanzador.'};
  }
  const windows=path.join(port.folder,'windows');
  const paths=filesOf(core,windows);
  return {id:key,type:'files',localId:port.id,title:port.title,system:'pc',base:windows,paths,
    warning:paths.length?'Solo hay archivos para Windows. Buscá una versión Linux / Steam Deck. Si continuás, se copiarán únicamente los archivos.':'Todavía no hay una instalación lista para enviar. Buscá la versión Linux del port.'};
}

function entries(core,game){
  const protect=core.settings().protectedPaths;
  const used=new Set();
  return game.paths.map(filename=>{
    const file=S.safePath(core.root,filename,{write:true,protect});
    const name=game.type==='orbitals'?path.basename(file):path.relative(game.base,file).split(path.sep).join('/');
    if(!name||name.startsWith('../')||name.length>240||name.split('/').length>24||used.has(name.toLowerCase()))throw Error('El juego contiene rutas incompatibles.');
    used.add(name.toLowerCase());
    const content=game.overrides?.get(file);
    const size=content?.length??fs.statSync(file).size;
    return {file,name,size,content};
  });
}

async function send(core,target,game,{destination,save,allowFiles},signal,report){
  const sources=entries(core,game);
  if(!sources.length)throw Error('No hay archivos instalados para enviar.');
  if(game.type==='files'&&!allowFiles)throw Error('Confirmá que querés copiar archivos sin lanzador.');
  const total=sources.reduce((sum,item)=>sum+item.size,0);
  if(total>limit)throw Error('El juego supera el límite de transferencia.');
  const main=sources.find(item=>item.file===game.entry)?.name||'';
  if(game.entry&&!main)throw Error('El archivo de arranque ya no está disponible.');
  const storage=S.safePath(core.root,path.join(core.stateDir,'transferencias'),{write:true});
  await fsp.mkdir(storage,{recursive:true});
  const disk=await fsp.statfs(storage);
  if(disk.bavail*disk.bsize<total+32*1024**2)throw Error('Falta espacio temporal en la unidad de Deckstop.');
  const dir=await fsp.mkdtemp(path.join(storage,'juego-'));
  const archive=path.join(dir,'juego.zip');
  try{
    const zip=new ZipFile();
    zip.on('error',error=>zip.outputStream.destroy(error));
    const writing=pipeline(zip.outputStream,fs.createWriteStream(archive,{flags:'wx'}),{signal});
    try{
      for(const item of sources){
       if(item.content){zip.addBuffer(item.content,item.name,{compress:false});continue;}
       zip.addReadStreamLazy(item.name,{size:item.size,compress:false},callback=>{
        fsp.realpath(item.file).then(real=>{
          if(real.toLowerCase()!==item.file.toLowerCase())throw Error('El origen cambió durante la preparación.');
          callback(null,fs.createReadStream(item.file,{signal}));
        }).catch(callback);
       });
      }
      zip.end();
      await writing;
    }catch(error){zip.outputStream.destroy(error);await writing.catch(()=>{});throw error;}
    const size=(await fsp.stat(archive)).size;
    const manifest={id:game.id,title:game.title.slice(0,160),type:game.type,system:game.system,main,version:game.version,destination,save,
      original:game.type==='orbitals'?sources.find(item=>item.name.toLowerCase().endsWith('.nup'))?.name:undefined};
    return await Lan.uploadGame(target,manifest,archive,size,signal,done=>report?.({phase:'copy',done,total:size}));
  }finally{
    await fsp.unlink(archive).catch(error=>{if(error.code!=='ENOENT')throw error;});
    await fsp.rmdir(dir);
  }
}

module.exports={plan,send};
