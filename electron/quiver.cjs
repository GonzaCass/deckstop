const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),yauzl=require('yauzl');
const {inside,safePath}=require('./shared.cjs');
const BASES=['https://api.quiverlauncher.com/api/v1','https://famous-wildebeest-660.convex.site/api/v1'];
async function api(route){let error;for(const base of BASES){try{const r=await fetch(base+route,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'TodoJuegos/1.0 (local library manager)','Accept':'application/json'}});if(!r.ok)throw Error(`Quiver respondió ${r.status}`);return await r.json();}catch(e){error=e;}}throw Error('No se pudo conectar con Quiver. '+error.message);}
async function catalog(query={}){const q=new URLSearchParams({limit:'48',sort:query.sort||'added'});for(const k of ['search','os','cursor','console'])if(query[k])q.set(k,String(query[k]).slice(0,2000));return api('/apps?'+q);}
function slug(s){if(!/^[a-z0-9][a-z0-9-]{0,200}$/.test(s))throw Error('Identificador de catálogo inválido.');return s;}
async function detail(s){return api('/apps/'+slug(s));}
async function releases(s){return api('/apps/'+slug(s)+'/release-history?limit=20');}
async function readme(s){return api('/apps/'+slug(s)+'/readme');}
function safeDownloadURL(url){const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw Error('Se requiere una descarga HTTPS.');const hosts=['github.com','objects.githubusercontent.com','release-assets.githubusercontent.com','github-releases.githubusercontent.com','gitlab.com','codeberg.org','quiverlauncher.com','api.quiverlauncher.com'];if(!hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h)))throw Error('El proveedor de descarga no está admitido. Abrí el proyecto para revisar el enlace.');return u;}
async function download(asset,destination,onProgress,signal){safeDownloadURL(asset.url);const r=await fetch(asset.url,{signal:signal?.controller?.signal,headers:{'User-Agent':'TodoJuegos/1.0'}});if(!r.ok)throw Error(`La descarga respondió ${r.status}`);safeDownloadURL(r.url);const total=Number(r.headers.get('content-length'))||asset.size||0;let bytes=0;const hash=crypto.createHash('sha256');const f=await fs.promises.open(destination,'wx');try{for await(const value of r.body){if(signal?.cancelled)throw Error('Cancelado');bytes+=value.length;if(bytes>20*1024**3)throw Error('La descarga supera el límite de 20 GiB.');let offset=0;while(offset<value.length){const written=await f.write(value,offset,value.length-offset);if(!written.bytesWritten)throw Error('No se pudo completar la escritura.');offset+=written.bytesWritten;}hash.update(value);onProgress?.(bytes,total);}const digest=hash.digest('hex');if(asset.size&&bytes!==asset.size)throw Error('La descarga está incompleta.');const expected=(asset.checksum||'').replace(/^sha256:/,'').toLowerCase();if(expected&&/^[0-9a-f]{64}$/.test(expected)&&expected!==digest)throw Error('El SHA256 no coincide; el archivo no se instalará.');return{bytes,sha256:digest,verified:!!expected};}finally{await f.close();}}
function unzip(archive,dest,onProgress){return new Promise((resolve,reject)=>{yauzl.open(archive,{lazyEntries:true},(err,zip)=>{if(err)return reject(err);let total=0,n=0,finished=false;const fail=e=>{if(finished)return;finished=true;zip.close();reject(e);};zip.on('error',fail);zip.on('end',()=>{if(!finished){finished=true;resolve(n);}});zip.on('entry',e=>{(async()=>{const name=e.fileName.replace(/\\/g,'/');if(name.startsWith('/')||name.includes(':')||name.split('/').includes('..'))throw Error('El ZIP contiene una ruta insegura.');const mode=e.externalFileAttributes>>>16;if((mode&0xf000)===0xa000)throw Error('Este ZIP contiene enlaces; extraelo manualmente en su plataforma.');total+=e.uncompressedSize;if(total>40*1024**3||n>150000)throw Error('El ZIP supera los límites de extracción.');const target=path.resolve(dest,name);if(!inside(dest,target))throw Error('Archivo fuera del destino.');if(name.endsWith('/')){await fs.promises.mkdir(target,{recursive:true});zip.readEntry();return;}await fs.promises.mkdir(path.dirname(target),{recursive:true});await new Promise((ok,no)=>zip.openReadStream(e,(err,stream)=>{if(err)return no(err);const w=fs.createWriteStream(target,{flags:'wx'});stream.on('error',no);w.on('error',no);w.on('finish',ok);stream.pipe(w);}));n++;onProgress?.(n,name);zip.readEntry();})().catch(fail);});zip.readEntry();});});}
function installLocation({root,slug:projectSlug,version,asset}){
 slug(projectSlug);
 const clean=String(version).replace(/[^a-z0-9._-]/gi,'_').slice(0,100);
 const filename=path.basename(asset.filename||'');
 if(!clean||clean==='.'||clean==='..')throw Error('Versión de descarga inválida.');
 if(!filename||filename!==asset.filename||/[<>:"|?*]/.test(filename))throw Error('Nombre de descarga inválido.');
 const platform=asset.os||'windows';
 if(!['windows','linux','macos'].includes(platform))throw Error('Plataforma no admitida para esta descarga.');
 const target=safePath(root,path.join(root,'ports','pc',projectSlug,'versiones',platform,clean),{write:true});
 return{target,filename,platform,extract:platform==='windows'&&filename.toLowerCase().endsWith('.zip')};
}

function inspectInstall(options){
 const location=installLocation(options);
 const {target,filename,extract}=location;
 const archive=path.join(target,filename);
 const program=extract?path.join(target,'programa'):target;
 const result={...location,archive,program};
 if(!fs.existsSync(target))return{...result,state:'available'};
 const conflict={...result,state:'conflict'};
 try{
  const saved=JSON.parse(fs.readFileSync(safePath(options.root,path.join(target,'instalacion.json')),'utf8'));
  if(saved.projectSlug!==options.slug||saved.version!==options.version||saved.asset?.filename!==filename||
    (saved.asset.os||'windows')!==location.platform||
    saved.asset.checksum!==options.asset.checksum||
    (options.asset.size&&saved.digest?.bytes!==options.asset.size))return conflict;
  if(extract){
   if(!fs.readdirSync(safePath(options.root,program)).length)return conflict;
  } else if(fs.statSync(safePath(options.root,archive)).size!==saved.digest?.bytes)return conflict;
  return{...result,state:'installed',digest:saved.digest};
 }catch{return conflict;}
}

async function install(options){
 const {root,slug:projectSlug,version,asset,onProgress,signal}=options;
 const existing=inspectInstall(options);
 if(existing.state==='installed')return{...existing,reused:true};
 if(existing.state==='conflict')throw Error('La carpeta de esa versión existe, pero no coincide con el archivo elegido o quedó incompleta.');
 const {target,filename,platform,extract}=existing;
 const parent=path.dirname(target);
 await fs.promises.mkdir(parent,{recursive:true});
 const temporary=await fs.promises.mkdtemp(target+'.descargando-');
 const archive=path.join(temporary,filename);
 try{
  const stat=fs.statfsSync(parent);
  if(Number(stat.bavail)*Number(stat.bsize)<Math.max((asset.size||0)*3,512*1024**2))throw Error('No hay espacio libre suficiente para preparar esta versión.');
  const digest=await download(asset,archive,(b,t)=>onProgress?.('Descargando '+filename,t?b/t*.75:0,{bytes:b,totalBytes:t}),signal);
  if(extract){
   const dir=path.join(temporary,'programa');
   await fs.promises.mkdir(dir);
   await unzip(archive,dir,(n,name)=>onProgress?.('Extrayendo · '+n+' archivos',.8,{filename:name}));
  }
  await fs.promises.writeFile(path.join(temporary,'instalacion.json'),JSON.stringify({projectSlug,version,asset,digest,date:new Date().toISOString()},null,2));
  await fs.promises.rename(temporary,target);
  return{...existing,platform,digest,state:'installed',reused:false};
 }catch(error){
  error.message+=' La carpeta parcial se conserva para revisión: '+temporary;
  throw error;
 }
}

module.exports={api,catalog,detail,releases,readme,download,unzip,install,inspectInstall,safeDownloadURL};
