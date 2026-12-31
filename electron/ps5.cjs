// PS5 on the local network: homebrew apps, their versions, icons and copies of their saved games. Nothing here changes the console.
const {isIPv4}=require('node:net');
const {withFtp}=require('./ps5-ftp.cjs');
const {sha256}=require('./save-store.cjs');
const HOMEBREW='/data/homebrew',STORE='/data/recompstore';
const TITLE=/^[A-Z]{4}\d{5}$/,FOLDER=/^[A-Z]{4}\d{5}(?:[-_. ][\w.() -]{0,60}[\w)])?$/; // some tools add a version: PPSA13099-1.1.3.zip-app
const SAVE_FOLDER=/^saves?$/i;
// Game data and caches: big, and never where a port keeps progress.
const SKIP=/^(?:game|content|code|res|resources|assets|shaders?|licenses|lib|cache|captures|screenshots|sce_\w+|.*shader-?cache.*|.*-build)$/i;
// Identifies the console or its user. It has no progress and must not travel.
const PRIVATE=/token|password|secret|credential|identity|prod[._ -]?keys|title[._ -]?keys/i;
const MAX_FILES=2000,MAX_FILE=64*1024**2,MAX_TOTAL=512*1024**2;

function address(value){
 const [host,port='2121',extra]=String(value||'').trim().split(':');
 const [a,b]=host.split('.').map(Number);
 const local=a===10||a===127||a===192&&b===168||a===172&&b>=16&&b<=31;
 if(!isIPv4(host)||!local||extra!==undefined||!/^\d{1,5}$/.test(port)||+port<1||+port>65535)throw Error('Escribí la dirección de la PS5 en tu red, por ejemplo 192.168.1.30.');
 return {host,port:Number(port)};
}
const parseJson=data=>JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));
async function json(ftp,file,max=8*1024**2){try{return parseJson(await ftp.read(file,max));}catch(error){if(ftp.failure)throw error;return null;}}
async function text(ftp,file){try{return (await ftp.read(file,4096)).toString('utf8').trim();}catch(error){if(ftp.failure)throw error;return '';}}
const clean=(value,max=160)=>typeof value==='string'?value.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max):'';

async function saveFolders(ftp,base){
 const found=[];
 async function visit(folder,depth){
  for(const entry of await ftp.list(folder)){
   if(entry.type!=='dir'||entry.name.startsWith('.'))continue;
   const target=folder+'/'+entry.name;
   if(SAVE_FOLDER.test(entry.name))found.push(target);
   else if(depth<3&&!SKIP.test(entry.name))await visit(target,depth+1);
  }
 }
 await visit(base,0);
 return found;
}
async function saveFiles(ftp,base,folders){
 const files=[],omitted=[];let total=0;
 async function visit(folder,depth){
  for(const entry of await ftp.list(folder)){
   const target=folder+'/'+entry.name;
   if(PRIVATE.test(entry.name)){omitted.push(target.slice(base.length+1));continue;}
   if(entry.type==='dir'){if(depth<10)await visit(target,depth+1);else throw Error('La carpeta de partidas tiene demasiados niveles.');continue;}
   if(entry.type!=='file')continue;
   total+=entry.size;
   if(entry.size>MAX_FILE||total>MAX_TOTAL||files.length>=MAX_FILES)throw Error('Las partidas de este juego superan el límite para copiarlas.');
   files.push({path:target.slice(base.length+1),remote:target,size:entry.size,modified:entry.modified});
  }
 }
 for(const folder of folders)await visit(folder,0);
 return {files,omitted,size:total};
}
/** Changes when a file appears, disappears, or has another size or date. */
const signature=files=>sha256(JSON.stringify(files.map(file=>[file.path,file.size,file.modified]).sort(([a],[b])=>a<b?-1:a>b?1:0)));

async function describe(ftp,id,catalog){
 const base=HOMEBREW+'/'+id,code=id.slice(0,9);
 const installed=await json(ftp,base+'/recompstore-install.json',65536);
 const param=await json(ftp,base+'/sce_sys/param.json',1024**2);
 const names=param?.localizedParameters,entry=catalog.get(code);
 const content=clean(param?.contentVersion,60),recorded=clean(installed?.version,60)||(id===code?clean(await text(ftp,STORE+'/installed/'+id+'.txt'),60):'');
 // Our note is valid until something else updates the app.
 const note=await json(ftp,base+'/deckstop-install.json',4096),own=note&&note.content===content&&note.replaces===recorded?note:null;
 const source=/^github:([\w.-]+\/[\w.-]+)$/.exec(installed?.source||'')?.[1]||clean(note?.repo)||(entry?.source?.type==='github'?entry.source.repo:'');
 const known=(own?.exact?clean(own.version,60):own?'':recorded)||(own?'':id.slice(10).replace(/[-_. ]?(?:zip)?-?app$/i,''));
 const app={id,title:TITLE.test(param?.titleId||'')?param.titleId:code,name:clean(names?.[names.defaultLanguage]?.titleName)||clean(installed?.name)||clean(entry?.name)||id,
  version:known||content,exact:Boolean(known),recorded,icon:'',
  repo:/^[\w.-]+\/[\w.-]+$/.test(source||'')?source:'',saves:null,error:''};
 try{
  const icon=(await ftp.list(base+'/sce_sys')).find(item=>item.name==='icon0.png'&&item.type==='file');
  if(icon)app.icon=sha256(icon.size+' '+icon.modified).slice(0,12);
 }catch(error){if(ftp.failure)throw error;}
 try{
  const folders=await saveFolders(ftp,base),{files,size}=await saveFiles(ftp,base,folders);
  if(files.length)app.saves={files:files.length,size,signature:signature(files)};
 }catch(error){if(ftp.failure)throw error;app.error=error.message;}
 return app;
}
/** Every homebrew app on the console, with its version and whether it has saved games. */
async function homebrew(target){
 const [ids,catalog]=await withFtp(target,async ftp=>{
  const entries=await ftp.list(HOMEBREW),data=await json(ftp,STORE+'/catalog.json');
  const apps=[...(Array.isArray(data?.v2Apps)?data.v2Apps:[]),...(Array.isArray(data?.apps)?data.apps:[])];
  return [entries.filter(entry=>entry.type==='dir'&&FOLDER.test(entry.name)).map(entry=>entry.name),new Map(apps.filter(app=>app&&typeof app.id==='string').map(app=>[app.id,app]))];
 });
 const pending=[...ids],apps=[];
 await Promise.all(Array.from({length:Math.min(3,pending.length)},()=>withFtp(target,async ftp=>{
  while(pending.length)apps.push(await describe(ftp,pending.shift(),catalog));
 })));
 return apps.sort((a,b)=>a.name.localeCompare(b.name,'es'));
}
const storeKey=id=>{if(!FOLDER.test(id||''))throw Error('La aplicación no es válida.');return 'ps5-'+id.toLowerCase().replace(/[^a-z0-9]+/g,'-');};
/** Download the icon of each app and hand it over. One that cannot be read does not stop the rest. */
async function icons(target,apps,receive){
 const pending=[...apps];
 await Promise.all(Array.from({length:Math.min(3,pending.length)},()=>withFtp(target,async ftp=>{
  while(pending.length){
   const app=pending.shift();let data;
   try{data=await ftp.read(HOMEBREW+'/'+app.id+'/sce_sys/icon0.png',8*1024**2);}catch(error){if(ftp.failure)throw error;continue;}
   receive(app,data);
  }
 })));
}
/** Whether one of these titles is open, according to the ShadowMount log. False too when there is no log. */
async function running(ftp,titles){
 const log=await ftp.read('/data/shadowmount/debug.log',64*1024**2).catch(error=>{if(ftp.failure)throw error;return '';});
 const open=new Set();
 for(const line of log.toString('utf8').split('\n')){
  let match;
  if(/\] ShadowMount\+ v/.test(line))open.clear();
  else if((match=/\[GAME\] started: (\w+)/.exec(line)))open.add(match[1]);
  else if((match=/\[GAME\] finalizing stopped application: (\w+)|game stopped: pid=\d+ title=(\w+)/.exec(line)))open.delete(match[1]||match[2]);
 }
 return titles.some(title=>open.has(title));
}

/** Copy the saved games of one app into the store. Stops if the game writes while they are being read. */
async function backup(target,store,app,progress=()=>{},home=HOMEBREW){
 const key=storeKey(app.id),base=home+'/'+app.id;
 return withFtp(target,async ftp=>{
  const folders=await saveFolders(ftp,base),before=await saveFiles(ftp,base,folders);
  if(!before.files.length)throw Error('Este juego todavía no tiene partidas en la PS5.');
  const files=[];let done=0;
  for(const file of before.files){
   const data=await ftp.read(file.remote,MAX_FILE);
   if(data.length!==file.size)throw Error('La partida cambió mientras se copiaba. Cerrá el juego en la PS5 y probá otra vez.');
   files.push({path:file.path,data});progress(done+=data.length,before.size);
  }
  const after=await saveFiles(ftp,base,await saveFolders(ftp,base));
  if(signature(after.files)!==signature(before.files))throw Error('La partida cambió mientras se copiaba. Cerrá el juego en la PS5 y probá otra vez.');
  const result=store.put(key,files,{device:'ps5',app:{id:app.id,name:clean(app.name)||app.id,version:clean(app.version,60)},omitted:before.omitted});
  store.markSeen(key,signature(before.files));
  return {...result,files:files.length,size:before.size,signature:signature(before.files),omitted:before.omitted};
 });
}
/** 'none', 'current' or 'changed', without downloading the saved games again. */
function backupState(store,app){
 const versions=store.list(storeKey(app.id)),last=versions[0]||null;
 return {copies:versions.length,last:last&&{id:last.id,created:last.created},state:!last?'none':store.seen(storeKey(app.id))===app.saves?.signature?'current':'changed'};
}

const strip=tag=>String(tag||'').trim().replace(/^(?:ps5[-_ ]?)?v?\.?(?=\d)/i,'');
/** 'current', 'update', or 'unknown' when the two names cannot be put in order. */
function compare(installed,latest,exact=true){
 const a=strip(installed),b=strip(latest);
 if(!a||!b)return 'unknown';
 if(a.toLowerCase()===b.toLowerCase())return 'current';
 const plain=[a,b].every(value=>/^\d+(?:\.\d+){0,3}$/.test(value)),shape=value=>value.toLowerCase().replace(/\d+/g,'#');
 if(!plain&&(shape(a)!==shape(b)||!/\d/.test(a)))return 'unknown'; // "vk-285-355" and "vk-286-355" can be ordered
 const x=a.match(/\d+/g).map(Number),y=b.match(/\d+/g).map(Number);
 for(let i=0;i<Math.max(x.length,y.length);i++){
  const difference=(y[i]||0)-(x[i]||0);
  if(difference)return !exact?'unknown':difference>0?'update':'current'; // the internal number of an app often differs from the published one
 }
 return 'current';
}
const ENTITIES={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
const decode=text=>text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi,(all,hex,number,name)=>{
 const code=hex?parseInt(hex,16):number?Number(number):0;
 return code?code<=0x10ffff?String.fromCodePoint(code):'':ENTITIES[name?.toLowerCase()]??all;
});
/** The notes of a version as plain text, from Markdown or HTML. */
function notesText(body){
 return decode(String(body||'').slice(0,60000).replace(/\r/g,'').replace(/<!--[\s\S]*?-->/g,'').replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
  .replace(/^\s*#{1,6}\s*/gm,'').replace(/^\s*[-*]\s+/gm,'• ').replace(/\*\*|`/g,'').replace(/<li\b[^>]*>/gi,'\n• ').replace(/<\/?(?:br|p|div|summary|details|li|ul|ol|pre|tr|h[1-6])\b[^>]*>/gi,'\n').replace(/<\/?[a-z][^>]*>/gi,''))
  .replace(/[\0-\x08\x0b-\x1f]/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,8000);
}
const RECENT=60*60*1000;
/** Newest versions in the public feed of a project. It has no hourly limit, but does not name the files. */
function fromFeed(feed,repo){
 const found=feed.split('<entry>').flatMap(entry=>{
  const tag=/<link\b[^>]*href="https:\/\/github\.com\/[^"/]+\/[^"/]+\/releases\/tag\/([^"]+)"/.exec(entry)?.[1];
  return tag?[{tag_name:decodeURIComponent(tag.replace(/&amp;/g,'&')),body:decode(/<content\b[^>]*>([\s\S]*?)<\/content>/.exec(entry)?.[1]||'')}]:[];
 });
 if(!found.length&&!/<feed\b/.test(feed))throw Error('Respuesta inválida de '+repo+'.');
 return found;
}
/** Ask each project for its latest release. GitHub allows 60 questions an hour: recent answers are reused, and past that the feed is read. */
async function updates(apps,read,previous={},now=Date.now()){
 const items={},pending=[];let failed=0,limited=false;
 for(const app of apps.filter(app=>app.repo)){
  const known=previous?.items?.[app.id],url='https://github.com/'+app.repo+'/releases';
  if(known?.url===url){items[app.id]=known;if(now-known.checked<RECENT)continue;}
  pending.push({app,url});
 }
 await Promise.all(Array.from({length:4},async()=>{
  while(pending.length){
   const {app,url}=pending.shift();
   try{
    let releases=null;
    if(!limited)try{releases=await read('https://api.github.com/repos/'+app.repo+'/releases?per_page=5');}
    catch(error){if(!/\b(?:403|429)\b/.test(error.message))throw error;limited=true;}
    releases??=fromFeed(await read(url+'.atom',{json:false}),app.repo);
    const valid=Array.isArray(releases)?releases.filter(release=>release&&!release.draft&&typeof release.tag_name==='string'):[];
    // A nightly or a beta that cannot be compared with the installed version does not hide the stable ones.
    const latest=valid.find(release=>compare(app.version,release.tag_name,app.exact)!=='unknown')||valid[0];
    const notes=notesText(latest?.body);
    items[app.id]={latest:latest?clean(latest.tag_name,60):'',...notes&&{notes},url,checked:now,assets:(Array.isArray(latest?.assets)?latest.assets:[]).slice(0,30).map(asset=>({name:clean(asset?.name),size:Number(asset?.size)||0}))};
   }catch{failed++;}
  }
 }));
 return {items,failed,checked:new Date(now).toISOString()};
}
module.exports={address,homebrew,icons,running,backup,backupState,saveFolders,saveFiles,signature,updates,compare,fromFeed,notesText,storeKey,parseJson,clean,HOMEBREW,TITLE,SAVE_FOLDER,SKIP,PRIVATE};
