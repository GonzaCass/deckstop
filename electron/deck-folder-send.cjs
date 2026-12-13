
const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pipeline}=require('node:stream/promises');
const {ZipFile}=require('yazl');
const S=require('./shared.cjs');
const Deck=require('./deck-lan.cjs');

const MAX_BYTES=4*1024**3;
const MAX_ENTRIES=10000;

async function send(core,target,selected,signal){
  const root=path.resolve(selected);
  const protect=core.settings().protectedPaths;
  if(root===path.parse(root).root||root===path.resolve(os.homedir())||S.protectedPath(root,protect,core.root)
    ||S.inside(root,core.stateDir)||S.inside(core.stateDir,root)||
    (await fsp.realpath(root)).toLowerCase()!==root.toLowerCase())
    throw Error('Elegí una carpeta específica y sin enlaces.');
  const files=[];
  let bytes=0,skipped=0;
  const names=new Set();
  async function walk(directory,parent=''){
    signal?.throwIfAborted();
    for(const file of await fsp.readdir(directory,{withFileTypes:true})){
      const local=path.join(directory,file.name),name=parent+file.name;
      if(file.isSymbolicLink()||S.protectedPath(local,protect,core.root)){skipped++;continue;}
      if(!file.isDirectory()&&!file.isFile()){skipped++;continue;}
      const lower=name.toLowerCase();
      if(name.length>240||name.split('/').length>24||names.has(lower)||/[\u0000-\u001f\\:]/.test(name))throw Error('La carpeta contiene una ruta incompatible con Steam Deck.');
      names.add(lower);
      if(names.size>MAX_ENTRIES)throw Error('La carpeta supera el límite de 10.000 entradas.');
      if(file.isDirectory()){
        files.push({name,directory:true});
        await walk(local,name+'/');
      }else{
        const stats=await fsp.lstat(local);
        if(!stats.isFile())throw Error('La carpeta cambió mientras se preparaba.');
        bytes+=stats.size;
        if(bytes>MAX_BYTES)throw Error('La carpeta supera los 4 GiB.');
        files.push({name,local,size:stats.size});
      }
    }
  }
  await walk(root);
  const count=files.filter(f=>!f.directory).length;
  if(!count)throw Error('La carpeta no contiene archivos para enviar.');
  const label=Array.from(path.basename(root).normalize('NFC').replace(/[^ \p{L}\p{N}_.()-]/gu,'_')).slice(0,80).join('').replace(/^[. ]+|[. ]+$/g,'')||'carpeta';
  const temp=await fsp.mkdtemp(path.join(os.tmpdir(),'deckstop-carpeta-'));
  const archive=path.join(temp,'carpeta.zip');
  try{
    const zip=new ZipFile();
    zip.on('error',error=>zip.outputStream.destroy(error));
    const writing=pipeline(zip.outputStream,fs.createWriteStream(archive,{flags:'wx'}),{signal});
    try{
      for(const file of files){
        if(file.directory)zip.addEmptyDirectory(file.name);
        else zip.addReadStreamLazy(file.name,{size:file.size,compress:false},callback=>{
          fsp.realpath(file.local).then(real=>{
            if(real.toLowerCase()!==file.local.toLowerCase())throw Error('La carpeta cambió mientras se preparaba.');
            callback(null,fs.createReadStream(file.local,{signal}));
          }).catch(error=>callback(error));
        });
      }
      zip.end();
      await writing;
    }catch(error){zip.outputStream.destroy(error);await writing.catch(()=>{});throw error;}
    const size=(await fsp.stat(archive)).size;
    const result=await Deck.uploadFolder(target,label,archive,size,signal);
    if(result.files!==count||typeof result.folder!=='string')throw Error('Deck Library no confirmó la carpeta recibida.');
    return {...result,skipped};
  }finally{
    await fsp.unlink(archive).catch(error=>{if(error.code!=='ENOENT')throw error;});
    await fsp.rmdir(temp);
  }
}
module.exports={send};
