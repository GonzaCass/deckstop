// Saved games of the PS5 and PS4 games on a console, kept apart by user. Nothing here changes the console.
// Each save is an encrypted image that only its console can open. The copy keeps it as it is.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {withFtp}=require('./ps5-ftp.cjs');
const {sha256}=require('./save-store.cjs');
const {clean}=require('./ps5.cjs');
const USERS='/user/home',NAMES='/system_data/priv/mms/app.db',USER=/^[0-9a-f]{8}$/,GAME=/^[A-Z]{4}\d{5}$/;
const KINDS=[{platform:'PS5',folder:'savedata_prospero'},{platform:'PS4',folder:'savedata'}];
const TWIN=/^(?:sdimg_)?sce_bu_/; // the second copy the console keeps of the same save
const MAX_FILE=4*1024**3,MAX_ICON=8*1024**2,RESERVE=512*1024**2;
const CHANGED='La partida cambió mientras se copiaba. Cerrá el juego en la PS5 y probá otra vez.';

/** Rows of a database of the console. A copy is opened, never the original. */
async function rows(ftp,file,work){
 let data;
 try{data=await ftp.read(file,64*1024**2);}catch(error){if(ftp.failure)throw error;return [];}
 const {DatabaseSync}=require('node:sqlite'),folder=fs.mkdtempSync(path.join(os.tmpdir(),'deckstop-ps5-'));let db;
 try{fs.writeFileSync(path.join(folder,'datos.db'),data);db=new DatabaseSync(path.join(folder,'datos.db'),{readOnly:true});return work(db);}
 catch{return [];} // without it a save is still copied, only with less to show
 finally{db?.close();fs.rmSync(folder,{recursive:true,force:true});}
}
const details=(ftp,user,kind)=>rows(ftp,`/system_data/${kind.folder}/${user}/db/user/savedata.db`,db=>db.prepare('SELECT title_id,dir_name,main_title,sub_title,detail,user_param,blocks,free_blocks,size_kib,system_blocks,mtime FROM savedata').all());
const missing=(ftp,error)=>{if(ftp.failure||error.code!==550)throw error;return [];};

/** Files of one game of one user. The second copy of a save only counts when the first is not there. */
async function files(ftp,user,kind,title,known){
 const base=`${USERS}/${user}/${kind.folder}/${title}`,all=(await ftp.list(base)).filter(entry=>entry.type==='file'),there=new Set(all.map(entry=>entry.name));
 const dates=new Map(known.filter(row=>row.title_id===title).map(row=>[row.dir_name,row.mtime]));
 const nameOf=name=>name.replace(/^sdimg_/,'').replace(/\.bin$/,'');
 return all.filter(entry=>!TWIN.test(entry.name)||!there.has(entry.name.replace('sce_bu_','')))
  .map(entry=>({path:'partidas/'+entry.name,remote:base+'/'+entry.name,size:entry.size,save:nameOf(entry.name),stamp:[entry.size,entry.modified,dates.get(nameOf(entry.name))||''].join('|')}));
}
const signature=list=>sha256(JSON.stringify(list.map(file=>[file.path,file.stamp]).sort(([a],[b])=>a<b?-1:a>b?1:0)));
const storeKey=(user,title)=>{if(!USER.test(user||'')||!GAME.test(title||''))throw Error('La partida no es válida.');return 'ps5-usuario-'+user+'-'+title.toLowerCase();};

/** Every user with saved games, and the games of each one. */
async function users(target){
 const [found,names]=await withFtp(target,async ftp=>{
  const list=[];
  for(const entry of await ftp.list(USERS).catch(error=>missing(ftp,error))){
   if(entry.type!=='dir'||!USER.test(entry.name))continue;
   const raw=await ftp.read(`${USERS}/${entry.name}/username.dat`,4096).catch(error=>{if(ftp.failure)throw error;return Buffer.alloc(0);});
   list.push({id:entry.name,name:clean(raw.toString('utf8').split('\0')[0],40)||'Usuario '+entry.name});
  }
  const titles=new Map();
  for(const row of await rows(ftp,NAMES,db=>{
   const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name='tbl_contentinfo' OR name GLOB 'tbl_iconinfo_[0-9]*') ORDER BY name").all();
   return tables.flatMap(({name})=>db.prepare(`SELECT titleId,titleName FROM ${name}`).all());
  }))if(!titles.has(row.titleId)&&clean(row.titleName))titles.set(row.titleId,clean(row.titleName));
  return [list,titles];
 });
 const pending=found.flatMap(user=>KINDS.map(kind=>({user,kind}))),games=new Map(found.map(user=>[user.id,[]]));
 await Promise.all(Array.from({length:Math.min(3,pending.length)},()=>withFtp(target,async ftp=>{
  while(pending.length){
   const {user,kind}=pending.shift(),known=await details(ftp,user.id,kind);
   for(const entry of await ftp.list(`${USERS}/${user.id}/${kind.folder}`).catch(error=>missing(ftp,error))){
    if(entry.type!=='dir'||!GAME.test(entry.name))continue;
    const list=await files(ftp,user.id,kind,entry.name,known);
    if(!list.length)continue;
    const own=known.filter(row=>row.title_id===entry.name).sort((a,b)=>a.mtime<b.mtime?1:-1),kept=new Set(list.map(file=>file.save));
    games.get(user.id).push({user:user.id,title:entry.name,platform:kind.platform,name:names.get(entry.name)||[entry.name,clean(own.find(row=>clean(row.main_title))?.main_title)].filter(Boolean).join(' · '), // a save is called "Options" too often to stand for its game
    
     saves:kept.size,size:list.reduce((sum,file)=>sum+file.size,0),modified:own[0]?.mtime||'',signature:signature(list)});
   }
  }
 })));
 return found.map(user=>({...user,games:games.get(user.id).sort((a,b)=>a.name.localeCompare(b.name,'es'))})).filter(user=>user.games.length);
}
const kindOf=game=>KINDS.find(kind=>kind.platform===game.platform);
async function pictures(ftp,game){
 const base=`${USERS}/${game.user}/${kindOf(game).folder}_meta/user/${game.title}`;
 return (await ftp.list(base).catch(error=>missing(ftp,error))).filter(entry=>entry.type==='file'&&/_icon0\.png$/.test(entry.name)&&entry.size>0&&entry.size<=MAX_ICON).map(entry=>({...entry,remote:base+'/'+entry.name}));
}
/** One picture for each game, the lightest one. One that cannot be read does not stop the rest. */
async function icons(target,games,receive){
 const pending=[...games];
 await Promise.all(Array.from({length:Math.min(3,pending.length)},()=>withFtp(target,async ftp=>{
  while(pending.length){
   const game=pending.shift();
   try{const [best]=(await pictures(ftp,game)).sort((a,b)=>a.size-b.size);if(best)receive(game,await ftp.read(best.remote,MAX_ICON));}
   catch(error){if(ftp.failure)throw error;}
  }
 })));
}
/** Keep the saved games of one user in one game as a new version. What did not change is not downloaded again. */
async function backup(target,store,game,userName,{signal,progress=()=>{}}={}){
 const key=storeKey(game.user,game.title),kind=kindOf(game);
 return withFtp({...target,timeout:30000},async ftp=>{
  const stop=()=>ftp.fail(Error('Copia cancelada.'));
  if(signal?.aborted)throw Error('Copia cancelada.');
  signal?.addEventListener('abort',stop,{once:true});
  try{
   const known=await details(ftp,game.user,kind),before=await files(ftp,game.user,kind,game.title,known);
   if(!before.length)throw Error('Este usuario ya no tiene partidas de ese juego en la PS5.');
   if(before.some(file=>file.size>MAX_FILE))throw Error('Una partida supera el límite de 4 GB para copiarla.');
   const saves=new Set(before.map(file=>file.save)),total=before.reduce((sum,file)=>sum+file.size,0);let done=0;
   const items=before.map(file=>({path:file.path,size:file.size,stamp:file.stamp,skip:()=>progress(done+=file.size,total),
    read:write=>ftp.each(file.remote,chunk=>{write(chunk);progress(done+=chunk.length,total);})}));
   for(const icon of await pictures(ftp,game))if(saves.has(icon.name.replace(/_icon0\.png$/,'')))
    items.push({path:'iconos/'+icon.name,size:icon.size,stamp:icon.size+'|'+icon.modified,read:write=>ftp.each(icon.remote,write)});
   const check=async()=>{if(signature(await files(ftp,game.user,kind,game.title,await details(ftp,game.user,kind)))!==signature(before))throw Error(CHANGED);};
   const result=await store.keep(key,items,{device:'ps5',user:{id:game.user,name:userName},app:{id:game.title,name:game.name,platform:game.platform},
    saves:known.filter(row=>row.title_id===game.title&&saves.has(row.dir_name)).map(row=>({...row}))},{check,reserve:RESERVE,changed:CHANGED});
   store.markSeen(key,signature(before));
   return {...result,saves:saves.size,size:total,signature:signature(before)};
  }finally{signal?.removeEventListener('abort',stop);}
 });
}
function backupState(store,game){
 const key=storeKey(game.user,game.title),versions=store.list(key),last=versions[0]||null;
 return {copies:versions.length,last:last&&{id:last.id,created:last.created},state:!last?'none':store.seen(key)===game.signature?'current':'changed'};
}
module.exports={users,icons,backup,backupState,storeKey};
