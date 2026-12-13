const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const S = require('./shared.cjs');
const Community = require('./community.cjs');
const Q = require('./quiver.cjs');
const Updates = require('./port-updates.cjs');

const REPO = 'Dimi-Sama/OrbitalsPCRecomp';
const FOLDER = 'Orbitals-Deck';
const MANIFEST = 'deck-library-transfer.json';
const RELEASES = `https://github.com/${REPO}/releases`;
const versionPattern = /^v?(\d+\.\d+\.\d+(?:\.\d+)?)$/;

function file(root, candidate, extension) {
  if (!candidate || path.extname(candidate).toLowerCase() !== extension) return null;
  try {
    const target = S.safePath(root, candidate);
    const info = fs.statSync(target);
    return info.isFile() && info.size > 0 ? {path:target, size:info.size} : null;
  } catch { return null; }
}

function orbitals(root, port) {
  if (!Updates.isOrbitals(port)) throw Error('Este port todavía no tiene preparación para Deck Library.');
  const linux = path.join(port.folder, 'versiones', 'linux');
  let appImage = null;
  for (const name of fs.existsSync(linux) ? fs.readdirSync(S.safePath(root, linux)) : []) {
    const version = versionPattern.exec(name)?.[1];
    if (!version) continue;
    const asset = file(root, path.join(linux, name, `OrbitalsPCRecomp-${version}-x86_64.AppImage`), '.appimage');
    if (asset && (!appImage || Updates.compareVersions(version, appImage.version) === 1)) {
      appImage = {...asset, version};
    }
  }
  return {appImage, original:file(root, port.custom?.romPath, '.nup')};
}

function status(root, port) {
  if (!Updates.isOrbitals(port)) return null;
  const {appImage, original} = orbitals(root, port);
  return {version:appImage?.version || null, originalBytes:original?.size || 0, releases:RELEASES};
}

async function hash(filename, progress) {
  const digest = createHash('sha256');
  let seen=0, last=0;
  for await (const chunk of fs.createReadStream(filename)) {
    digest.update(chunk);
    seen+=chunk.length;
    if(progress&&Date.now()-last>=250){last=Date.now();progress(seen);}
  }
  progress?.(seen);
  return digest.digest('hex');
}

async function bundle(root,port,report,signal) {
  const {appImage, original} = orbitals(root, port);
  if (!appImage || !original) throw Error('Prepará el AppImage y asociá tu archivo NUP antes de enviar.');
  const total=appImage.size+original.size;
  const identify=async (input,offset,label)=>{
    const sha256=await hash(input.path,done=>{
      signal?.throwIfAborted();
      report?.({phase:'verify',done:offset+done,total});
    });
    return {file:label+sha256.slice(0,16)+(offset?'.nup':'.AppImage'),bytes:input.size,sha256};
  };
  const app=await identify(appImage,0,'liftoff-'+appImage.version+'-');
  const nup=await identify(original,appImage.size,'orbitals-');
  return {manifest:{schema:1,game:'orbitals',version:appImage.version,app,nup},
    source:{app:appImage.path,nup:original.path},total};
}

async function prepare(root, port, onProgress) {
  const {appImage} = orbitals(root, port);
  const release = await Community.readRemote(`https://api.github.com/repos/${REPO.toLowerCase()}/releases/latest`, {max:2*1024**2,timeout:12000});
  const version = versionPattern.exec(release.tag_name)?.[1];
  if (!version) throw Error('La publicación de Liftoff no tiene una versión reconocida.');
  if (appImage && Updates.compareVersions(appImage.version, version) === 1) return status(root, port);
  const filename = `OrbitalsPCRecomp-${version}-x86_64.AppImage`;
  const url = `${RELEASES}/download/${release.tag_name}/${filename}`;
  const asset = release.assets?.find(item => item.name === filename && item.browser_download_url === url);
  if (!asset || !/^sha256:[0-9a-f]{64}$/.test(asset.digest || '') || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
    throw Error('El proyecto todavía no publicó un AppImage con SHA-256 para esta versión.');
  }
  const folder = S.safePath(root, path.join(port.folder, 'versiones', 'linux', release.tag_name), {write:true});
  await fs.promises.mkdir(folder, {recursive:true});
  const final = S.safePath(root, path.join(folder, filename), {write:true});
  if (fs.existsSync(final)) {
    if (fs.statSync(final).size === asset.size && await hash(final) === asset.digest.slice(7)) return status(root, port);
    throw Error('Ya existe un AppImage con el mismo nombre y un SHA-256 distinto. Revisá esa carpeta.');
  }
  const temporary = final + '.' + randomUUID() + '.part';
  try {
    await Q.download({url, size:asset.size, checksum:asset.digest},temporary,(done,total)=>onProgress?.({done,total}));
    await fs.promises.link(temporary,final).catch(async error=>{
      if(error.code==='EPERM'||error.code==='ENOTSUP'||error.code==='EXDEV'){
        if(fs.existsSync(final))throw Error('El AppImage ya se descargó en otra tarea.');
        await fs.promises.rename(temporary,final);
      }else if(error.code!=='EEXIST'||await hash(final)!==asset.digest.slice(7))throw error;
    });
  } finally {
    await fs.promises.rm(temporary,{force:true});
  }
  return status(root,port);
}

async function exportOrbitals(root, port, destination, onProgress) {
  const {appImage, original} = orbitals(root, port);
  if (!appImage || !original) throw Error('Prepará el AppImage y asociá tu archivo NUP antes de exportar.');
  const selected = await fs.promises.realpath(destination);
  const folder = path.join(selected, FOLDER);
  if (S.inside(port.folder,folder) || S.inside(path.join(root,'roms'),folder)) {
    throw Error('Elegí una carpeta de transferencia fuera de ports de Orbitals y de roms.');
  }
  await fs.promises.mkdir(folder,{recursive:true});
  const allocate = name => S.safePath(selected,path.join(folder,name),{write:true});
  const manifest = allocate(MANIFEST);
  const progress = (phase,done,total) => onProgress?.({phase,done,total});
  const total = appImage.size + original.size;

  async function transfer(input, key, done) {
    progress('verify',done,total);
    const sha256 = await hash(input.path);
    const name = key === 'appimage' ? `liftoff-${appImage.version}-${sha256.slice(0,16)}.AppImage` : `orbitals-${sha256.slice(0,16)}.nup`;
    const result = {file:name,bytes:input.size,sha256};
    const output = allocate(name);
    if (fs.existsSync(output)) {
      if (fs.statSync(output).size !== input.size || await hash(output) !== sha256) {
        throw Error('La copia existente no coincide. Elegí otra carpeta para conservar ambas.');
      }
      progress('copy',done+input.size,total);
      return result;
    }
    const staging = allocate(name+'.'+randomUUID()+'.part');
    const digest = createHash('sha256');
    let written = 0, lastReport = 0;
    const counter = new Transform({transform(chunk,_encoding,callback){
      written += chunk.length;
      digest.update(chunk);
      if (Date.now()-lastReport>=250) { lastReport=Date.now(); progress('copy',done+written,total); }
      callback(null,chunk);
    }});
    try {
      await pipeline(fs.createReadStream(input.path),counter,fs.createWriteStream(staging,{flags:'wx'}));
      if (written!==input.size || digest.digest('hex')!==sha256) throw Error('El archivo de origen cambió mientras se copiaba.');
      if (fs.existsSync(output)) throw Error('Ya hay una exportación en curso a esa carpeta.');
      await fs.promises.rename(staging,output);
      progress('copy',done+written,total);
      return result;
    } finally { await fs.promises.rm(staging,{force:true}); }
  }

  const app = await transfer(appImage,'appimage',0);
  const nup = await transfer(original,'original',appImage.size);
  const staging = allocate(MANIFEST+'.'+randomUUID()+'.part');
  try {
    await fs.promises.writeFile(staging,JSON.stringify({schema:1,game:'orbitals',version:appImage.version,app,nup},null,2)+'\n',{flag:'wx'});
    await fs.promises.rename(staging,manifest);
  } finally { await fs.promises.rm(staging,{force:true}); }
  return {folder,manifest,version:appImage.version};
}

module.exports = {status,prepare,exportOrbitals,bundle,orbitals};
