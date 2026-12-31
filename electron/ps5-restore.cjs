// Puts a copy of saved games kept by this PC back on the PS5.
// The saved games of the console are copied to this PC first. The new files are sent to a separate folder, read back
// and only then swapped by renaming, so the console has the old saved games or the new ones, never half of each.
const fs=require('node:fs'),path=require('node:path');
const {pipeline}=require('node:stream/promises');
const {withFtp}=require('./ps5-ftp.cjs');
const {sha256}=require('./save-store.cjs');
const {HOMEBREW,SAVE_FOLDER,SKIP,PRIVATE,storeKey,running,backup,saveFolders,saveFiles,signature}=require('./ps5.cjs');
const {listed,removeTree,folderMaker,undo,parent}=require('./ps5-install.cjs');
const WORK='/data/deckstop';

/** Only what a copy of saved games can hold: files under a save folder that the copy itself would find. */
function isSave(name){
 const parts=name.split('/'),at=parts.findIndex(part=>SAVE_FOLDER.test(part));
 return at>=0&&at<parts.length-1&&at<=3&&!parts.slice(0,at).some(part=>SKIP.test(part)||part.startsWith('.'))&&!parts.slice(at+1).some(part=>PRIVATE.test(part));
}
/** The console ends up with exactly the files of that version. Files that identify the console or its user are left alone. */
async function restore(target,store,app,id,{progress=()=>{},home=HOMEBREW,work=WORK}={}){
 const key=storeKey(app.id),base=home+'/'+app.id,name='partidas-'+app.id,staged=work+'/nuevo/'+name,old=work+'/cambio/'+name,previous=work+'/anterior/'+name;
 store.verify(key,id);
 const {files}=store.manifest(key,id);
 if(!files.length||files.some(file=>!isSave(file.path)))throw Error('Esta copia tiene archivos que no son partidas.');
 const data=file=>{
  const value=fs.readFileSync(path.join(store.folder(key,id),'archivos',...file.path.split('/')));
  if(sha256(value)!==file.sha256)throw Error('Un archivo de la copia está dañado: '+file.path);
  return value;
 };
 const read=async ftp=>saveFiles(ftp,base,await saveFolders(ftp,base));
 const closed=async ftp=>{if(await running(ftp,[app.id.slice(0,9),app.title]))throw Error('Cerrá '+app.name+' en la PS5 y probá otra vez.');};
 const before=await withFtp(target,async ftp=>{
  await closed(ftp);
  if(!(await ftp.list(home)).some(entry=>entry.name===app.id&&entry.type==='dir'))throw Error('Ese homebrew ya no está en la PS5. Actualizá la lista.');
  if(await listed(ftp,old))await undo(ftp,base,old); // a swap that was cut short
  return read(ftp);
 });
 const start=signature(before.files);
 // The copy also says which files are already the same.
 const kept=before.files.length?await backup(target,store,app,()=>{},home):null;
 if(kept&&kept.signature!==start)throw Error('La partida cambió. Cerrá el juego en la PS5 y probá otra vez.');
 const now=new Map(kept?store.manifest(key,kept.id).files.map(file=>[file.path,file.sha256]):[]);
 const pending=files.filter(file=>now.get(file.path)!==file.sha256),wanted=new Set(files.map(file=>file.path)),extra=[...now.keys()].filter(item=>!wanted.has(item));
 const result={changed:pending.length+extra.length,backup:kept?.id||'',created:Boolean(kept?.created)};
 if(!result.changed)return result;
 let started=false;
 try{
  await withFtp({...target,timeout:60000},async ftp=>{
   const make=folderMaker(ftp);
   for(const folder of ['','nuevo','cambio','anterior'])await make(work,folder);
   started=true;await removeTree(ftp,staged);await make(staged);
   const total=2*pending.reduce((sum,file)=>sum+file.size,0)||1;let done=0;
   for(const file of pending){
    await make(staged,parent(file.path));
    await ftp.write(staged+'/'+file.path,socket=>pipeline([data(file)],socket));progress(done+=file.size,total);
    if(sha256(await ftp.read(staged+'/'+file.path,file.size))!==file.sha256)throw Error('Un archivo llegó dañado a la PS5. No se cambió nada: probá otra vez.');
    progress(done+=file.size,total);
   }
   for(const file of pending)await make(base,parent(file.path));
   for(const item of [...pending.map(file=>file.path).filter(item=>now.has(item)),...extra])await make(old,parent(item));
   await closed(ftp);
   if(signature((await read(ftp)).files)!==start)throw Error('La partida cambió. Cerrá el juego en la PS5 y probá otra vez.');
   const added=[];
   try{
    for(const item of extra)await ftp.rename(base+'/'+item,old+'/'+item);
    for(const {path:item} of pending){
     if(now.has(item))await ftp.rename(base+'/'+item,old+'/'+item);else added.push(item);
     await ftp.rename(staged+'/'+item,base+'/'+item);
    }
   }catch(error){
    try{
     await withFtp(target,async again=>{
      for(const item of added)await again.remove(base+'/'+item).catch(problem=>{if(problem.code!==550)throw problem;});
      await undo(again,base,old);
     });
    }catch{throw Error('La restauración se cortó a la mitad. No abras el juego: restaurá otra vez la misma copia para repararla.');}
    throw Error('No se pudo restaurar y quedó la partida que estaba. '+error.message);
   }
   // Done: a failure from here on is only about tidying up.
   try{await removeTree(ftp,previous);if(await listed(ftp,old))await ftp.rename(old,previous);}catch{}
  });
 }finally{
  if(started)await withFtp(target,ftp=>removeTree(ftp,staged)).catch(()=>{});
 }
 // What the console has now is a copy this PC already keeps.
 try{store.markSeen(key,signature((await withFtp(target,read)).files));}catch{}
 return result;
}
module.exports={restore,isSave};
