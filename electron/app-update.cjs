// Deckstop is one portable .exe. Windows keeps it locked while it runs, so the new version, already downloaded and
// checked, takes its place once the old one closes: it is started with --replace-app and copies itself over.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const {Readable}=require('node:stream');
const REPO='https://github.com/GonzaCass/deckstop/releases/';
const NAME='Deckstop.exe',LIMIT=500*1024*1024;
const HOSTS=['github.com','objects.githubusercontent.com','release-assets.githubusercontent.com'];
const numbers=value=>String(value||'').replace(/^v/,'').split('.').map(Number);
function isNewer(next,current){
 const a=numbers(next),b=numbers(current);
 for(let i=0;i<3;i++)if((a[i]||0)!==(b[i]||0))return(a[i]||0)>(b[i]||0);
 return false;
}
async function get(url,signal,fetcher=fetch){
 for(let step=0;step<6;step++){
  const target=new URL(url);
  if(target.protocol!=='https:'||!HOSTS.includes(target.hostname))throw Error('La descarga apunta a un servidor no permitido.');
  const response=await fetcher(url,{redirect:'manual',signal,headers:{'User-Agent':'Deckstop'}});
  if(response.status<300||response.status>=400){if(!response.ok)throw Error('GitHub respondió con el error '+response.status+'.');return response;}
  url=new URL(response.headers.get('location'),url).href;
 }
 throw Error('La descarga tiene demasiadas redirecciones.');
}
/** The latest published version. The public page redirects to it, so no API quota is used. */
async function latest(fetcher=fetch){
 const response=await fetcher(REPO+'latest',{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'Deckstop'}});
 const match=/^https:\/\/github\.com\/GonzaCass\/deckstop\/releases\/tag\/v(\d+\.\d+\.\d+)$/i.exec(response.headers.get('location')||'');
 if(!match)throw Error('No se pudo consultar la última versión.');
 return match[1];
}
async function digest(file){
 const hash=crypto.createHash('sha256');
 for await(const block of fs.createReadStream(file))hash.update(block);
 return hash.digest('hex');
}
/** Download one version into a folder, or reuse it if it is already there. Only a file with the published SHA-256 is kept. */
async function download(version,folder,{fetcher=fetch,progress=()=>{},signal=AbortSignal.timeout(60*60*1000)}={}){
 const base=REPO+'download/v'+version+'/';
 const sums=await(await get(base+'SHA256SUMS.txt',signal,fetcher)).text();
 const wanted=/^([0-9a-f]{64})\s+\*?Deckstop\.exe\s*$/im.exec(sums)?.[1].toLowerCase();
 if(!wanted)throw Error('La versión publicada no trae su suma de verificación.');
 const file=path.join(folder,'Deckstop-'+version+'.exe'),part=file+'.part';
 fs.mkdirSync(folder,{recursive:true});
 if(fs.existsSync(file)){if(await digest(file)===wanted)return{file,sha256:wanted};fs.rmSync(file);}
 const response=await get(base+NAME,signal,fetcher),total=Number(response.headers.get('content-length'))||0;
 const hash=crypto.createHash('sha256'),out=await fs.promises.open(part,'w');
 let done=0,shown=-1;
 try{
  for await(const block of Readable.fromWeb(response.body)){
   done+=block.length;if(done>LIMIT)throw Error('La descarga es más grande de lo esperado.');
   hash.update(block);await out.write(block);
   const percent=total?Math.floor(done*100/total):0;if(percent!==shown)progress(shown=percent);
  }
 }catch(error){await out.close();fs.rmSync(part,{force:true});throw error;}
 await out.close();
 if(hash.digest('hex')!==wanted){fs.rmSync(part,{force:true});throw Error('La descarga no coincide con la publicada. No se instaló.');}
 fs.renameSync(part,file);
 return{file,sha256:wanted};
}
/** Whether the folder of the .exe lets us change it. */
function canReplace(target){
 const probe=path.join(path.dirname(target),'.deckstop-'+process.pid+'.tmp');
 try{fs.writeFileSync(probe,'');fs.rmSync(probe);return true;}catch{return false;}
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Put `source` in the place of `target`, waiting for the old version to close. The old file comes back if anything fails. */
async function replace(source,target,{seconds=90}={}){
 if(path.extname(target).toLowerCase()!=='.exe'||!fs.statSync(target).isFile())throw Error('No se encuentra el programa a reemplazar.');
 const fresh=target+'.nuevo',old=target+'.anterior';
 await fs.promises.copyFile(source,fresh);
 if(await digest(fresh)!==await digest(source)){fs.rmSync(fresh,{force:true});throw Error('No se pudo copiar la versión nueva.');}
 const limit=Date.now()+seconds*1000;
 for(;;){
  try{fs.rmSync(old,{force:true});fs.renameSync(target,old);break;}
  catch(error){if(Date.now()>limit){fs.rmSync(fresh,{force:true});throw error;}await wait(400);}
 }
 try{fs.renameSync(fresh,target);}
 catch(error){fs.renameSync(old,target);fs.rmSync(fresh,{force:true});throw error;}
 try{fs.rmSync(old,{force:true});}catch{}
}
/** Remove what an earlier update left: downloads that are no longer newer and copies beside the .exe. */
function clean(folder,target,current){
 let names=[];try{names=fs.readdirSync(folder);}catch{}
 for(const name of names){
  const version=/^Deckstop-(\d+\.\d+\.\d+)\.exe(\.part)?$/.exec(name);
  if(version&&(version[2]||!isNewer(version[1],current)))try{fs.rmSync(path.join(folder,name),{force:true});}catch{}
 }
 for(const suffix of['.nuevo','.anterior'])try{fs.rmSync(target+suffix,{force:true});}catch{}
}
function start(file,args){
 const env={...process.env};for(const key of Object.keys(env))if(key.startsWith('PORTABLE_EXECUTABLE'))delete env[key];
 const child=spawn(file,args,{detached:true,stdio:'ignore',env,cwd:path.dirname(file)});child.on('error',()=>{});child.unref();
}
const encode=args=>Buffer.from(JSON.stringify(args)).toString('base64url');
const decode=text=>{const args=JSON.parse(Buffer.from(text,'base64url').toString());if(!Array.isArray(args)||args.some(a=>typeof a!=='string'))throw Error('Argumentos inválidos.');return args;};
module.exports={isNewer,latest,download,canReplace,replace,clean,start,digest,encode,decode};
