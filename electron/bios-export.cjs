const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {Transform, pipeline} = require('node:stream');
const {pipeline: pipe} = require('node:stream/promises');
const {ZipFile} = require('yazl');
const S = require('./shared.cjs');
const profiles = require('./catalog-data/bios-profiles.json');

function targets(catalog=profiles) {
  return Object.entries(catalog).map(([id,{label,version,extractTo,directory}])=>({id,label,version,extractTo,directory}));
}

function profileOf(id,catalog) {
  if (typeof id!=='string'||!Object.hasOwn(catalog,id)) throw Error('Elegí un destino de BIOS válido.');
  return catalog[id];
}

async function inventory(root,sizes) {
  const folder=path.join(root,'bios');
  const start=await fsp.lstat(folder).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
  if (!start) return new Map();
  if (!start.isDirectory()||start.isSymbolicLink()) throw Error('La carpeta de BIOS debe estar dentro de la biblioteca.');
  const work=[folder];
  const candidates=[];
  for (const dir of work) {
    for (const file of await fsp.readdir(dir,{withFileTypes:true})) {
      if (file.isSymbolicLink()) continue;
      const local=path.join(dir,file.name);
      if (file.isDirectory()) work.push(local);
      else if (file.isFile()) candidates.push(local);
    }
  }
  candidates.sort((a,b)=>Number(S.inside(path.join(folder,'coleccion'),b))-Number(S.inside(path.join(folder,'coleccion'),a)));
  const matches=new Map();
  let cursor=0;
  async function inspect() {
    while (cursor<candidates.length) {
      const location=candidates[cursor++];
      try {
        const info=await fsp.lstat(location);
        if (!info.isFile()||!sizes.has(info.size)) continue;
        const checksum=await S.hashFile(S.safePath(root,location));
        if (!matches.has(checksum)) matches.set(checksum,location);
      } catch(error) {
        if (error.code!=='ENOENT') throw error;
      }
    }
  }
  await Promise.allSettled(Array.from({length:4},inspect)).then(results=>{
    const failed=results.find(result=>result.status==='rejected');
    if (failed) throw failed.reason;
  });
  return matches;
}

async function plan(root,id,catalog=profiles) {
  const profile=profileOf(id,catalog);
  const sizes=new Set(profile.files.flatMap(([,choices])=>choices.map(([,size])=>size)));
  const available=await inventory(root,sizes);
  const entries=[];
  const missing=[];
  for (const [name,choices] of profile.files) {
    const selected=choices.find(([checksum])=>available.has(checksum));
    if (selected) {
      const [checksum,size]=selected;
      entries.push({name,checksum,size,source:available.get(checksum)});
    } else missing.push(name);
  }
  return {profile,entries,missing,bytes:entries.reduce((size,file)=>size+file.size,0)};
}

function summary({entries,missing,bytes}) {
  return {files:entries.length,missing:missing.length,bytes};
}

function checkedSource(root,file) {
  const source=S.safePath(root,file.source);
  const digest=createHash('sha256');
  const check=new Transform({
    transform(chunk,_encoding,next){digest.update(chunk);next(null,chunk);},
    flush(next){next(digest.digest('hex')===file.checksum?null:Error('Una BIOS cambió antes de exportarla. Volvé a revisar la colección.'));}
  });
  pipeline(fs.createReadStream(source),check,()=>{});
  return check;
}

async function write(root,target,selection) {
  const {profile,entries,missing}=selection;
  if (!entries.length) throw Error('No hay BIOS locales verificadas para ese destino.');
  if (!path.isAbsolute(target)||path.extname(target).toLowerCase()!=='.zip') throw Error('Elegí un archivo ZIP como destino.');
  const temp=await fsp.mkdtemp(path.join(path.dirname(target),'.deckstop-bios-'));
  const staging=path.join(temp,'exportacion.zip');
  try {
    const zip=new ZipFile();
    zip.on('error',error=>zip.outputStream.destroy(error));
    for (const file of entries) {
      zip.addReadStreamLazy(file.name,{size:file.size,mode:0o100644},callback=>{
        try {
          const source=checkedSource(root,file);
          source.once('error',error=>zip.outputStream.destroy(error));
          callback(null,source);
        } catch(error) { callback(error); }
      });
    }
    const note=[
      'Deckstop · Exportación de BIOS',
      profile.label+' · Perfil '+profile.version,
      '',
      'Extraé este ZIP en '+profile.extractTo+'.',
      'Carpeta incluida: '+profile.directory,
      'Archivos incluidos: '+entries.length,
      '',
      'Rutas del catálogo sin coincidencia local ('+missing.length+').',
      'La lista puede incluir sistemas que no usás y archivos opcionales.',
      ...missing
    ].join('\r\n');
    zip.addBuffer(Buffer.from(note),'LEEME-DECKSTOP.txt');
    const writing=pipe(zip.outputStream,fs.createWriteStream(staging,{flags:'wx'}));
    zip.end();
    await writing;
    await fsp.copyFile(staging,target,fs.constants.COPYFILE_EXCL);
    return {...summary(selection),path:target};
  } finally {
    await fsp.unlink(staging).catch(error=>{if(error.code!=='ENOENT')throw error;});
    await fsp.rmdir(temp);
  }
}

module.exports={targets,plan,summary,write};
