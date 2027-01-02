const {app,BrowserWindow,ipcMain,dialog,shell,protocol,net,safeStorage,nativeImage}=require('electron');
let appUpdateState={status:'idle',version:app.getVersion(),nextVersion:null,progress:0,error:''};
function sendAppUpdate(patch){appUpdateState={...appUpdateState,...patch};if(win&&!win.isDestroyed())win.webContents.send('app-update',appUpdateState);}
const AppUpdate=require('./app-update.cjs');
// Set by the portable .exe: the file the person opens. Without it there is nothing to replace.
const portableExe=process.env.PORTABLE_EXECUTABLE_FILE||'';
let updateReady=null,updateRestart=false,updateBusy=null;
const updateFolder=()=>path.join(app.getPath('userData'),'actualizacion');
const canUpdate=()=>app.isPackaged&&!test&&Boolean(portableExe);
/** Look for a newer version. `wanted` is a person asking: then it is downloaded even with automatic updates off. */
function checkAppUpdate(wanted){
 if(!canUpdate())return Promise.resolve({...appUpdateState,status:'dev'});
 return updateBusy??=(async()=>{
  try{
   if(!updateReady)sendAppUpdate({status:'checking',error:''});
   const version=await AppUpdate.latest();
   if(!AppUpdate.isNewer(version,updateReady?.version||app.getVersion())){if(!updateReady)sendAppUpdate({status:'up-to-date'});return appUpdateState;}
   if(!wanted&&core&&core.settings().autoUpdate===false){sendAppUpdate({status:'available',nextVersion:version});return appUpdateState;}
   if(!AppUpdate.canReplace(portableExe))throw Error('Windows no deja cambiar archivos en la carpeta de Deckstop. Mové Deckstop.exe a otra carpeta, por ejemplo Documentos.');
   sendAppUpdate({status:'downloading',nextVersion:version,progress:0});
   const {file}=await AppUpdate.download(version,updateFolder(),{progress:progress=>sendAppUpdate({status:'downloading',progress})});
   updateReady={version,file};sendAppUpdate({status:'downloaded',nextVersion:version,progress:100});
  }catch(error){if(!updateReady)sendAppUpdate({status:'error',error:error.name==='TimeoutError'||error.message==='fetch failed'?'No se pudo conectar con GitHub.':error.message});}
  return appUpdateState;
 })().finally(()=>{updateBusy=null;});
}
function setupAutoUpdater(){
 if(!canUpdate())return;
 AppUpdate.clean(updateFolder(),portableExe,app.getVersion());
 setTimeout(()=>void checkAppUpdate(false),6000).unref();
 setInterval(()=>void checkAppUpdate(false),6*60*60*1000).unref();
}
// The new version replaces this one as soon as it has closed.
app.on('will-quit',()=>{if(updateReady&&canUpdate())AppUpdate.start(updateReady.file,['--replace-app='+AppUpdate.encode([portableExe,updateRestart?'open':'',...process.argv.slice(1)])]);});
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {Core}=require('./core.cjs');const Community=require('./community.cjs');const Focus=require('./focus.cjs');const S=require('./shared.cjs');
const PortUpdates=require('./port-updates.cjs');
const DeckTransfer=require('./deck-transfer.cjs');
const DeckLan=require('./deck-lan.cjs');
const DeckSync=require('./deck-sync.cjs');
const Workspace=require('./deck-workspace.cjs');
const GameTransfer=require('./deck-game-transfer.cjs');
const SyncFolders=require('./sync-folders.cjs');
const FolderSend=require('./deck-folder-send.cjs');
const MirrorSync=require('./deck-mirror-sync.cjs');
const {getSetting,setSetting}=require('./db.cjs');
const BiosExport=require('./bios-export.cjs');
const Ps5=require('./ps5.cjs'),Ps5Install=require('./ps5-install.cjs'),Ps5Games=require('./ps5-games.cjs'),Ps5Switch=require('./ps5-switch.cjs'),Ps5Sites=require('./ps5-sites.cjs'),Ps5Catalog=require('./ps5-catalog.cjs'),Ps5Updates=require('./ps5-updates.cjs'),Ps5Restore=require('./ps5-restore.cjs'),Ps5Saves=require('./ps5-saves.cjs'),Quiver=require('./quiver.cjs');
const {LocalSaveStore}=require('./save-store.cjs');
const biosExportPlans=new WeakMap();
const replaceApp=process.argv.find(value=>value.startsWith('--replace-app='));
app.setPath('userData',replaceApp?path.join(app.getPath('temp'),'deckstop-actualizacion'):app.commandLine.getSwitchValue('user-data-dir')||path.join(app.getPath('appData'),'todojuegos-manager'));
app.setName('Deckstop');
protocol.registerSchemesAsPrivileged([{scheme:'todoart',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
let win,core,portChecker,deckWork,deckSend,deckFolderWork;let picked=new Set(),plans=new Map();
let deckTick=false,deckCatalog=[],deckOnline=false,deckResult='',deckSearch='',desktopSearch='';
let deckOffset=0,deckScopeOffset=0,deckScope='',deckTotal=0,deckReceived=[],deckFolders=[];
let deckConsole='',deckScopeConsole='',deckConsoles=[];
let deckCycle,deckLibraryTotal=0,deckWorkspaceReady=false,deckFolderPaths={};
let deckGameCapable=false,deckActiveGames=[],deckFolderLabels={};
let deckMirrorSyncCapable=false,deckStorage=[],deckEcosystem=null;
const activeWindowsGames=new Map(),lastSaveSync=new Map();
const test=process.argv.includes('--test-mode');
function arg(name){const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]:null;}
function findRoot(){
 const explicit=arg('--root')||process.env.DECKSTOP_ROOT||process.env.TODOJUEGOS_ROOT;
 if(explicit)return path.resolve(explicit);
 const pointer=path.join(app.getPath('userData'),'biblioteca.json');
 try{const p=JSON.parse(fs.readFileSync(pointer,'utf8')).root;if(fs.existsSync(p))return p;}catch{}
 const base=process.env.PORTABLE_EXECUTABLE_DIR||path.dirname(app.getPath('exe'));
 const saved=['Deckstop','TodoJuegos'].some(name=>fs.existsSync(path.join(base,'configuraciones',name,'biblioteca.sqlite')));
 return saved?base:null;
}
function ensureRoot(root){
 if(root===path.parse(root).root||S.protectedPath(root)||fs.lstatSync(root).isSymbolicLink()||!fs.statSync(root).isDirectory())throw Error('Elegí una carpeta de biblioteca distinta de la raíz del disco y de las carpetas de Windows.');
 // Libraries that already use our folders keep them; someone's own games folder is left as it is.
 if(!fs.existsSync(path.join(root,'roms')))return;
 for(const category of S.CATEGORIES){
  const folder=S.safePath(root,path.join(root,category),{write:true});
  fs.mkdirSync(folder,{recursive:true});
 }
 for(const sub of S.SYNC_SUBFOLDERS||[]){
  const subFolder=S.safePath(root,path.join(root,'sync',sub),{write:true});
  fs.mkdirSync(subFolder,{recursive:true});
 }
}
async function chooseLibrary(){
 if(deckWork||deckTick||core?.workers.size||core?.portDownloads.size||core?.communityDownloads?.size)throw Error('Esperá a que terminen los trabajos antes de cambiar de biblioteca.');
 const selection=await dialog.showOpenDialog(win,{title:'Elegir la carpeta de tu biblioteca',properties:['openDirectory','createDirectory']});
 if(selection.canceled)return null;
 const root=selection.filePaths[0];
 ensureRoot(root);
 core?.close();
 initCore(root);
 const pointer=path.join(app.getPath('userData'),'biblioteca.json');
 fs.mkdirSync(path.dirname(pointer),{recursive:true});
 fs.writeFileSync(pointer,JSON.stringify({root:core.root}));
 if(!test)core.start('scan');
 return core.settings();
}
function notifyLibrary(){if(win&&!win.isDestroyed())win.webContents.send('library-change');}
function playbackKey(play){return 'gameSync:'+play.kind+':'+play.id;}
function notifyGameStart(play){
 const key=playbackKey(play);
 activeWindowsGames.set(key,(activeWindowsGames.get(key)||0)+1);
}
function notifyGameExit(play){
 const key=playbackKey(play),count=activeWindowsGames.get(key)||1;
 if(count===1)activeWindowsGames.delete(key);else activeWindowsGames.set(key,count-1);
 const alias=core&&getSetting(core.db,key,'');
 if(alias){lastSaveSync.delete(alias);void pollDeck();}
 if(win&&!win.isDestroyed())win.webContents.send('game-exit',play);
}
function initCore(root){
 ensureRoot(root);
 const library=core=new Core(root,{test,onChange:notifyLibrary,onGameStart:notifyGameStart,onGameExit:notifyGameExit});
 const checker=portChecker=PortUpdates.createChecker();
 if(test)library.seed();
 const discover=()=>{
  if(core!==library)return;
  if(!test)library.seed();
  else library.importPorts();
  library.notify();
  if(test)return;
  const active=()=>core===library&&win&&!win.isDestroyed();
  void checker.refreshAll(library.ports(),active).then(()=>{if(active())notifyLibrary();}).catch(console.error);
  if(library.settings().autoScan)library.start('scan');
 };
 if(test)discover();
 else if(win)setTimeout(discover,3500);
 else app.once('browser-window-created',(_event,window)=>window.webContents.once('did-finish-load',()=>setTimeout(discover,3500)));
}
async function pickProgram(){const r=await dialog.showOpenDialog(win,{title:'Elegir un programa dentro de TodoJuegos',defaultPath:core.root,properties:['openFile'],filters:[{name:'Programas',extensions:['exe','cmd','bat','AppImage','sh']}]});if(r.canceled)return null;S.safePath(core.root,r.filePaths[0]);return r.filePaths[0];}
async function deckTask(port,method,data){
 if(deckWork)throw Error('Esperá a que termine la preparación o transferencia en curso.');
 const library=core;
 const report=event=>{if(win&&!win.isDestroyed())win.webContents.send('deck-progress',{id:port.id,...event});};
 const task=Promise.resolve().then(async()=>{
  if(method==='prepare')return DeckTransfer.prepare(library.root,port,report);
  if(method==='send'){
   const controller=new AbortController();
   deckSend=controller;
   const target=linkedDeck();
   if(!target)throw Error('Vinculá Deck Library en la sección Steam Deck.');
   return DeckLan.sendTo(library.root,port,target,report,controller.signal);
  }
  const destination=await dialog.showOpenDialog(win,{title:'Elegir unidad o carpeta de transferencia para Steam Deck',properties:['openDirectory','createDirectory']});
  if(destination.canceled)return null;
  const result=await DeckTransfer.exportOrbitals(library.root,port,destination.filePaths[0],report);
  await shell.openPath(result.folder);
  return result;
 });
 deckWork=task;
 try{return await task;}finally{deckSend=null;deckWork=null;library.lastNotify=0;library.notify();}
}
const linkFile=()=>path.join(app.getPath('userData'),'deck-link.dat');
function linkedDeck(){
 try{return JSON.parse(safeStorage.decryptString(fs.readFileSync(linkFile())));}catch{return null;}
}
function saveDeck(target){
 if(!safeStorage.isEncryptionAvailable())throw Error('Windows no pudo proteger el vínculo con la Deck.');
 const file=linkFile(),stage=file+'.'+crypto.randomUUID()+'.tmp';
 fs.writeFileSync(stage,safeStorage.encryptString(JSON.stringify(target)),{flag:'wx'});
 try{fs.renameSync(stage,file);}finally{fs.rmSync(stage,{force:true});}
}
function deckLinkStatus(){
 const target=linkedDeck();
 return {address:target?target.host+':'+target.port:null,online:deckOnline,catalog:deckCatalog,result:deckResult,
  offset:deckScopeOffset,query:deckScope,console:deckScopeConsole,consoles:deckConsoles,total:deckTotal,libraryTotal:deckLibraryTotal,workspace:deckWorkspaceReady,
  received:deckReceived,folders:deckFolders,folderPaths:deckFolderPaths,folderLabels:deckFolderLabels,gameTransfer:deckGameCapable,
  mirrorSync:deckMirrorSyncCapable,storage:deckStorage,ecosystem:deckEcosystem};
}
async function pollDeck(){
 if(deckTick||deckWork||!core)return;
 const target=linkedDeck();
 if(!target)return;
 deckTick=true;
 const library=core;
 try{
  const search=deckSearch,offset=deckOffset,console=deckConsole;
  deckCycle=DeckLan.exchange(target,'cycle',{catalog:DeckSync.catalog(library,desktopSearch),search,offset,console,result:deckResult||undefined},AbortSignal.timeout(12000));
  const reply=await deckCycle;
  deckCycle=null;
  const current=linkedDeck();
  if(target.host!==current?.host||target.port!==current.port||target.pin!==current.pin)return;
  if(!deckOnline)lastSaveSync.clear();
  deckOnline=true;
  if(search===deckSearch&&offset===deckOffset&&console===deckConsole){
   deckCatalog=reply.catalog||[];
   deckScope=search;
   deckScopeOffset=offset;
   deckScopeConsole=console;
   deckTotal=Number.isSafeInteger(reply.total)?reply.total:deckCatalog.length;
  }
  deckReceived=Array.isArray(reply.received)?reply.received:[];
  deckFolders=Array.isArray(reply.folders)?reply.folders:[];
  deckFolderPaths=reply.folderPaths||{};
  deckFolderLabels=reply.folderLabels||{};
  deckLibraryTotal=Number.isSafeInteger(reply.libraryTotal)?reply.libraryTotal:deckTotal;
  deckWorkspaceReady=reply.workspace===true;
  deckConsoles=Array.isArray(reply.consoles)?reply.consoles:[];
  deckGameCapable=reply.gameTransfer===true;
  deckMirrorSyncCapable=reply.mirrorSync===true;
  deckStorage=Array.isArray(reply.storage)?reply.storage:[];
  deckEcosystem=reply.ecosystem&&typeof reply.ecosystem==='object'?reply.ecosystem:null;
  const active=Array.isArray(reply.activeGames)?reply.activeGames:[];
  for(const alias of deckActiveGames)if(!active.includes(alias))lastSaveSync.delete(alias);
  deckActiveGames=active;
  desktopSearch=typeof reply.search==='string'?reply.search.slice(0,100):'';
  deckResult='';
  for(const task of reply.jobs||[]){
   try{
    if(deckWork)await deckWork.catch(()=>{});
    if(task.action==='game')await deckTask(library.port(task.id),'send');
    else await syncDeck(task.kind,task.action,task.folder);
    deckResult='Sincronización completada.';
   }catch(error){deckResult=error.message;}
  }
  if(deckGameCapable)await syncLinkedGames(library,target,reply.saveRequests);
 }catch{deckOnline=false;}
 finally{deckCycle=null;deckTick=false;}
}
function automaticLinks(library,target){return getSetting(library.db,'deckAutoLinks:'+target.pin,{});}
function localGameIsOpen(library,alias){
 return [...activeWindowsGames.keys()].some(key=>getSetting(library.db,key,'')===alias);
}
async function syncLinkedGames(library,target,requests){
 if(deckWork)return;
 const links=automaticLinks(library,target),windows=SyncFolders.folders(library);
 const valid=alias=>typeof alias==='string'&&Object.hasOwn(links,alias)&&Object.hasOwn(windows,alias)&&deckFolders.includes(alias)
  &&!deckActiveGames.includes(alias)&&!localGameIsOpen(library,alias);
 for(const request of Array.isArray(requests)?requests.slice(0,12):[]){
  if(!/^[a-f0-9]{32}$/.test(request?.request||''))continue;
  await withDeckWork(async peer=>{
   let ok=false;
   if(valid(request.folder)){
    try{await DeckSync.sync(library,peer,'folder','merge',request.folder);ok=true;}
    catch(error){deckResult=error.message;}
    lastSaveSync.set(request.folder,Date.now());
   }
   await DeckLan.exchange(peer,'workspace',{action:'game-save-result',request:request.request,ok},AbortSignal.timeout(8000));
  }).catch(()=>{});
 }
 const alias=Object.keys(links).find(key=>valid(key)&&Date.now()-(lastSaveSync.get(key)||0)>45000);
 if(!alias||deckWork)return;
 lastSaveSync.set(alias,Date.now());
 try{await syncDeck('folder','merge',alias);}
 catch(error){deckResult=error.message;}
}
async function withDeckWork(work){
 const target=linkedDeck();
 if(!target)throw Error('Vinculá primero Deck Library.');
 if(deckWork)throw Error('Hay una transferencia en curso.');
 const task=(async()=>{await deckCycle?.catch(()=>{});return work(target);})();
 deckWork=task;
 try{return await task;}finally{deckWork=null;}
}
function syncDeck(kind,direction,folder,file){
 return withDeckWork(target=>DeckSync.sync(core,target,kind,direction,folder,file));
}
async function deckWorkspace(data){
 if(data.action==='game-play'){
  const folder=getSetting(core.db,deckGameSyncKey(data.id),'');
  if(folder)await syncBeforeLaunch(folder,'Abrir en Steam Deck sin sincronizar');
 }
 const result=await withDeckWork(target=>DeckLan.exchange(target,'workspace',data,AbortSignal.timeout(20000)));
 if(result.folders){deckFolderPaths=result.folders;deckFolders=Object.keys(result.folders).sort();}
 if(data.action==='game-rename'||data.action==='game-favorite'){
  deckCatalog=deckCatalog.map(game=>game.id===result.id?{...game,name:result.name,favorite:result.favorite}:game);
  void pollDeck();
 }
 return result;
}
function gameSyncKey({portId,fileId}={}){
 if(portId)return 'gameSync:port:'+core.port(portId).id;
 if(fileId){
  const file=core.file(fileId);
  if(file.game&&file.category==='roms')return 'gameSync:rom:'+file.id;
 }
 return null;
}
function deckGameSyncKey(id){
 const linked=linkedDeck();
 if(!linked||typeof id!=='string'||!/^[a-f0-9]{20}$/.test(id))throw Error('Elegí un juego de la Steam Deck vinculada.');
 return 'deckGameSync:'+linked.pin+':'+id;
}
function sentKey(target,id){return 'deckSent:'+target.pin+':'+id;}
function gameIdentity(game){return game.type==='rom'?{fileId:game.localId}:{portId:game.localId};}
function transferDestination(data){
 if(data===null||data===undefined)return null;
 if(typeof data.root!=='string'||typeof data.path!=='string'||data.root.length>40||data.path.length>1600)throw Error('Elegí una carpeta de Steam Deck.');
 return {root:data.root,path:data.path,label:String(data.label||'').slice(0,1600)};
}
async function inspectGameTransfer(data){
 const game=GameTransfer.plan(core,data);
 const target=linkedDeck();
 if(!target||!deckOnline||!deckGameCapable)throw Error('Conectá una versión actualizada de Deck Library para enviar juegos.');
 const ext=path.extname(game.entry||'');
 const remote=await deckWorkspace({action:'game-inspect',type:game.type,system:game.system,ext});
 const saved=getSetting(core.db,'deckGameDestination:'+target.pin+':'+(game.type==='rom'?'rom':'port'),null);
 const sent=getSetting(core.db,sentKey(target,game.id),null);
 const warning=game.warning||(!remote.supported?'La Deck no reconoce esta consola o este formato. Podés copiar los archivos o buscar una versión compatible.':!remote.ready?'La consola o el formato son compatibles, pero falta detectar un emulador o núcleo en la Deck. El juego quedará en su biblioteca.':'');
 return {id:game.id,title:game.title,type:game.type,files:game.paths.length,warning,requiresOverride:game.type==='files'||!remote.supported,saveHint:game.saveHint||'',
  remoteSaveHint:remote.emulator==='mgba'&&remote.ready,defaultPath:remote.defaults[game.type],destination:saved,sent};
}
async function sendGame(data){
 const library=core,game=GameTransfer.plan(library,data),destination=transferDestination(data.destination);
 const report=event=>{if(win&&!win.isDestroyed())win.webContents.send('deck-progress',{id:game.id,...event});};
 let controller;
 try{
  return await withDeckWork(async target=>{
   if(!deckGameCapable)throw Error('Actualizá Deck Library en la Steam Deck.');
   const ext=path.extname(game.entry||'');
   const support=await DeckLan.exchange(target,'workspace',{action:'game-inspect',type:game.type,system:game.system,ext},AbortSignal.timeout(12000));
   if((game.type==='files'||!support.supported)&&data.allowFiles!==true)throw Error('Confirmá el envío de archivos sin compatibilidad.');
   controller=new AbortController();
   deckSend=controller;
   const result=await GameTransfer.send(library,target,game,{destination,save:null,allowFiles:data.allowFiles===true},controller.signal,report);
   if(result.registered){
    const previous=getSetting(library.db,sentKey(target,game.id),{});
    setSetting(library.db,sentKey(target,game.id),{...previous,...result});
   }
   if(data.remember===true)setSetting(library.db,'deckGameDestination:'+target.pin+':'+(game.type==='rom'?'rom':'port'),destination);
   return result;
  });
 }finally{if(deckSend===controller)deckSend=null;void pollDeck();}
}
async function bindGameSaves(data){
 const library=core,game=GameTransfer.plan(library,data);
 const place=transferDestination(data.place);
 const mode=game.type==='rom'?(data.mode==='folder'?'folder':'game'):'port';
 const selected=SyncFolders.checkedDirectory(library,data.local);
 const result=await withDeckWork(async target=>{
  const key=sentKey(target,game.id),sent=getSetting(library.db,key,null);
  if(!sent?.registered)throw Error('Enviá el juego a Steam Deck antes de vincular sus partidas.');
  const saved=await DeckLan.exchange(target,'workspace',{action:'game-saves',id:sent.id,selection:{place,mode}},AbortSignal.timeout(15000));
  const alias='ds-'+game.id;
  if(saved.alias!==alias)throw Error('Deck Library no confirmó el vínculo de partidas.');
  const scope=mode==='game'?{mode,stem:game.stem}:{mode};
  scope.title=game.title;
  SyncFolders.register(library,alias,selected,scope);
  setSetting(library.db,gameSyncKey(gameIdentity(game)),alias);
  setSetting(library.db,deckGameSyncKey(sent.id),alias);
  setSetting(library.db,'deckAutoLinks:'+target.pin,{...automaticLinks(library,target),[alias]:sent.id});
  setSetting(library.db,key,{...sent,save:{alias,local:selected,path:saved.path}});
  deckFolderPaths=saved.folders;
  deckFolders=Object.keys(saved.folders).sort();
  lastSaveSync.delete(alias);
  return {alias,local:selected,path:saved.path};
 });
 void pollDeck();
 return result;
}
async function beforeDeckLaunch(data){
 const key=gameSyncKey(data),folder=key&&getSetting(core.db,key,'');
 if(folder)await syncBeforeLaunch(folder,'Jugar sin sincronizar');
}
async function syncBeforeLaunch(folder,alternate){
 try{await syncDeck('folder','merge',folder);}
 catch(error){
  const {response}=await dialog.showMessageBox(win,{type:'warning',title:'Steam Deck',message:'No se pudieron sincronizar las partidas y los ajustes.',
   detail:error.message,buttons:['Cancelar',alternate],defaultId:0,cancelId:0});
  if(response!==1)throw Error('Inicio cancelado.');
 }
}
async function sendDeckFolder(){
 const target=linkedDeck();
 if(!target||!deckOnline)throw Error('Conectá Deck Library para enviar la carpeta.');
 if(deckWork)throw Error('Hay una transferencia en curso.');
 const library=core;
 const choice=await dialog.showOpenDialog(win,{title:'Elegir carpeta para enviar a Steam Deck',defaultPath:library.root,properties:['openDirectory']});
 if(choice.canceled)return null;
 if(deckWork||core!==library||linkedDeck()?.pin!==target.pin)throw Error('La conexión cambió. Volvé a elegir la carpeta.');
 const controller=new AbortController();
 const task=(async()=>{await deckCycle?.catch(()=>{});return FolderSend.send(library,target,choice.filePaths[0],controller.signal);})();
 deckSend=controller;
 deckWork=deckFolderWork=task;
 try{return await task;}finally{deckSend=null;deckWork=deckFolderWork=null;void pollDeck();}
}
function external(url){const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw Error('Sólo se abren sitios HTTPS.');return shell.openExternal(u.href);}
async function previewBiosExport(library,id){
 const selection=await BiosExport.plan(library.root,id);
 biosExportPlans.set(library,{id,selection,at:Date.now()});
 return BiosExport.summary(selection);
}
async function exportBios(id){
 const library=core;
 const recent=biosExportPlans.get(library);
 const selection=recent?.id===id&&Date.now()-recent.at<120000?recent.selection:await BiosExport.plan(library.root,id);
 if(!selection.entries.length)throw Error('No hay BIOS locales verificadas para ese destino.');
 if(core!==library)throw Error('La biblioteca cambió. Volvé a abrir Exportar BIOS.');
 const result=await dialog.showSaveDialog(win,{
  title:'Exportar BIOS para '+selection.profile.label,
  defaultPath:'deckstop-bios-'+id+'.zip',
  filters:[{name:'Archivo ZIP',extensions:['zip']}]
 });
 if(result.canceled)return null;
 if(core!==library)throw Error('La biblioteca cambió. Volvé a abrir Exportar BIOS.');
 if(fs.existsSync(result.filePath))throw Error('Ya existe un archivo con ese nombre. Elegí otro nombre para guardar el ZIP.');
 const saved=await BiosExport.write(library.root,result.filePath,selection);
 if(core===library)library.audit('exportacion','BIOS exportadas para '+selection.profile.label,{files:saved.files,path:saved.path});
 return saved;
}
// PS5: optional. What copies or changes something waits its turn in one lane. What only reads the console has another,
// so the window can be used meanwhile.
const ps5Lanes={work:null,look:null},ps5Packages=new Map();
let ps5Apps=null,ps5Library=null,ps5Found=null,ps5Sending=null;
const ps5Target=()=>getSetting(core.db,'ps5',null);
const saveStore=()=>new LocalSaveStore(path.join(core.stateDir,'saves'));
const ps5List=()=>ps5Library===core?ps5Apps:null; // the list belongs to the library that was open when it was read
function ps5Task(work,lane='work'){
 const task=(ps5Lanes[lane]||Promise.resolve()).catch(()=>{}).then(work);ps5Lanes[lane]=task;
 const done=()=>{if(ps5Lanes[lane]===task)ps5Lanes[lane]=null;};task.then(done,done);
 return task;
}
/** Closing in the middle of a copy leaves it undone, so it is asked first. */
function ps5Leaving(event){
 if(!ps5Lanes.work||test)return;
 if(dialog.showMessageBoxSync(win,{type:'question',buttons:['Seguir copiando','Cerrar igual'],defaultId:0,cancelId:0,noLink:true,title:'Deckstop',message:'Hay una tarea de la PS5 en curso.',detail:'Si cerrás ahora, se corta y vas a tener que repetirla. Podés minimizar la ventana mientras termina.'})===0)event.preventDefault();
}
function withPs5(work,lane='work'){
 const run=()=>{const target=ps5Target();if(!target)throw Error('Conectá primero la PS5.');return work(target);};
 return ps5Task(run,lane);
}
const lookPs5=work=>withPs5(work,'look');
const ps5Progress=id=>(done,total,step)=>{if(win&&!win.isDestroyed())win.webContents.send('deck-progress',{...step,id,done,total});};
const ps5IconName=/^ps5-[a-z0-9-]{9,90}-[a-f0-9]{12}\.png$/;
const ps5IconFile=name=>path.join(core.stateDir,'ps5-iconos',name);
const ps5IconOf=app=>app.icon?Ps5.storeKey(app.id)+'-'+app.icon+'.png':'';
function ps5IconReady(app){const name=ps5IconOf(app);try{return name&&fs.statSync(ps5IconFile(name)).size?'todoart://ps5/'+name:'';}catch{return '';}}
const smallIcon=data=>{const image=nativeImage.createFromBuffer(data);return image.isEmpty()?Buffer.alloc(0):image.resize({width:160,quality:'best'}).toPNG();};
function ps5View(){
 const target=ps5Target(),checked=target?getSetting(core.db,'ps5Updates',null):null,store=saveStore(),extra=ps5Extra();
 return {address:target?target.host+':'+target.port:null,checked:checked?.checked||null,failed:checked?.failed||0,
  apps:ps5List()?.map(app=>{
   const release=checked?.items?.[app.id];
   // The saved check may be older than the installed version.
   return {...app,release:release?.latest?{latest:release.latest,url:release.url,notes:release.notes||'',state:Ps5Updates.stateOf(app,release)}:null,previous:Boolean(extra?.previous.includes('app/'+app.id)),icon:ps5IconReady(app),backup:Ps5.backupState(store,app)};
  })||null,
  elves:extra?.elves.map(({key,name,version,latest,state,origin,notes,icon,file})=>({key,name,version,latest,state,origin,notes,icon,file,previous:extra.previous.includes('elf/'+key)}))||null};
}
// The payloads of the console and the versions it can go back to, as they were read last.
let ps5More=null;
const ps5Extra=()=>ps5More?.library===core&&ps5More.host===ps5Target()?.host?ps5More:null;
const ps5Read=(url,options)=>{const {hostname}=new URL(url);return hostname==='github.com'||hostname==='api.github.com'?Community.readRemote(url,options):Ps5Catalog.read(url);};
async function readPs5More(target){
 const library=core,found=await Ps5Updates.inspect(target,ps5List()||[],ps5Read);
 if(core===library)ps5More={...found,library,host:target.host};
}
/** Reports a download that can be cancelled, and what comes after it. */
function ps5Fetcher(id){
 const report=ps5Progress(id),token=ps5Download={cancelled:false,controller:new AbortController()};let last=0;
 const step=phase=>(done,total,more)=>{if(done<total&&Date.now()-last<150)return;last=Date.now();report(done,total,{phase,...more});};
 // It can be cancelled until the files of the console start to change.
 return {step,signal:token.controller.signal,commit:()=>{ps5Download=null;token.late=true;},run:async work=>{try{return await work();}catch(error){throw token.cancelled&&!token.late?Error('Descarga cancelada.'):error;}finally{ps5Download=null;}},
  download:async(asset,file)=>{ps5Download=token;const {sha256:digest}=await Quiver.download(asset,file,step('download'),token);if(token.cancelled)throw Error('Descarga cancelada.');report(0,1,{phase:'install'});return digest;}};
}
/** What a key of the window names: a homebrew app or a payload. */
function ps5Item(key){
 const text=String(key||'');
 if(text.startsWith('app/'))return {app:ps5App(text.slice(4))};
 const item=ps5Extra()?.elves.find(item=>'elf/'+item.key===text);
 if(!item)throw Error('Buscá actualizaciones otra vez.');
 return {item};
}
/** Read again what a change on the console may have altered. The change is done even if this fails. */
async function ps5Changed(target,key){
 let problem='';
 try{await readPs5(target);}catch(error){problem=error.message;}
 // Asking again for every version takes a while: the window does it once, after the last change.
 const extra=ps5Extra(),item=extra?.elves.find(item=>'elf/'+item.key===key);
 if(extra)extra.previous=[...new Set([...extra.previous,key])];
 if(item)Object.assign(item,{state:'current',version:item.latest||item.version});
 return {problem,view:ps5View()};
}
function ps5App(id){const app=ps5List()?.find(item=>item.id===id);if(!app)throw Error('Actualizá la lista de la PS5.');return app;}
async function readPs5(target){
 const library=core,apps=await Ps5.homebrew(target);
 if(core!==library)throw Error('La biblioteca cambió. Volvé a abrir PS5.');
 ps5Apps=apps;ps5Library=library;
}
// Pages open on the PS5. They do not need the FTP server, so they do not wait for the other tasks.
let ps5Open={host:'',ports:[]};
const ps5SiteList=()=>{const host=ps5Target()?.host;return Ps5Sites.remember(getSetting(core.db,'ps5Sites',null)).map(site=>({...site,open:Boolean(host)&&ps5Open.host===host&&ps5Open.ports.includes(site.port)}));};
// What can be installed on the PS5. The window only names an offer; its addresses stay here.
let ps5Offers=null,ps5Download=null;
async function ps5CatalogView(target){
 const library=core,apps=ps5List();
 if(!apps)throw Error('Actualizá la lista de la PS5.');
 const found=await Ps5Catalog.load(target,apps);
 if(core!==library)throw Error('La biblioteca cambió. Volvé a abrir PS5.');
 ps5Offers={library,host:target.host,offers:found.offers};
 return {...found,offers:found.offers.map(({source:_source,title:_title,...offer})=>offer)};
}
// Saved games of the console, by user. The window names a game with its key.
let ps5SavesFound=null,ps5Saving=null;
const ps5SaveIcon=game=>'ps5-usuario-'+game.title.toLowerCase()+'-000000000000.png';
function ps5SavesView(){
 const store=saveStore(),found=ps5SavesFound?.library===core&&ps5SavesFound.host===ps5Target()?.host?ps5SavesFound.users:[];
 return found.map(user=>({id:user.id,name:user.name,games:user.games.map(({signature:_signature,...game})=>{
  const file=ps5SaveIcon(game);let icon='';try{icon=fs.statSync(ps5IconFile(file)).size?'todoart://ps5/'+file:'';}catch{/* the initial is shown instead */}
  return {...game,key:Ps5Saves.storeKey(game.user,game.title),icon,backup:Ps5Saves.backupState(store,{...game,signature:_signature})};
 })}));
}
function ps5SavedGame(key){
 const users=ps5SavesFound?.library===core&&ps5SavesFound.host===ps5Target()?.host?ps5SavesFound.users:[];
 for(const user of users)for(const game of user.games)if(Ps5Saves.storeKey(game.user,game.title)===key)return {user,game};
 throw Error('Buscá las partidas otra vez.');
}
const handlers={
 findPs5Saves:()=>lookPs5(async target=>{
  const library=core,users=await Ps5Saves.users(target);
  if(core!==library)throw Error('La biblioteca cambió. Volvé a abrir PS5.');
  ps5SavesFound={library,host:target.host,users};return ps5SavesView();
 }),
 ps5UserSaves:()=>ps5SavesFound?.library===core&&ps5SavesFound.host===ps5Target()?.host?ps5SavesView():null,
 loadPs5SaveIcons:data=>lookPs5(async target=>{
  const user=ps5SavesFound?.library===core?ps5SavesFound.users.find(item=>item.id===data?.user):null,library=core;
  const missing=(user?.games||[]).filter(game=>!fs.existsSync(ps5IconFile(ps5SaveIcon(game))));
  if(missing.length)fs.mkdirSync(ps5IconFile(''),{recursive:true});
  const folder=ps5IconFile('');
  await Ps5Saves.icons(target,missing,(game,data)=>{if(core===library)fs.writeFileSync(path.join(folder,ps5SaveIcon(game)),smallIcon(data));});
  return ps5SavesView();
 }),
 backupPs5UserSaves:data=>withPs5(async target=>{
  const {user,game}=ps5SavedGame(data?.key),library=core,controller=new AbortController(),report=ps5Progress('ps5-saves');let last=0;
  ps5Saving=controller;
  try{
   const result=await Ps5Saves.backup(target,saveStore(),game,user.name,{signal:controller.signal,progress:(done,total)=>{if(done<total&&Date.now()-last<150)return;last=Date.now();report(done,total);}});
   if(result.created)library.audit('ps5','Partidas de '+game.name+' ('+user.name+') copiadas desde la PS5',{user:user.id,title:game.title,version:result.id});
   Object.assign(game,{signature:result.signature,saves:result.saves,size:result.size});
   return {created:result.created,view:ps5SavesView()};
  }catch(error){
   if(controller.signal.aborted)return {cancelled:true,view:ps5SavesView()};
   if(error.code==='ENOSPC')return {full:error.message,view:ps5SavesView()};
   throw error;
  }finally{ps5Saving=null;}
 }),
 cancelPs5UserSaves:()=>{ps5Saving?.abort();return {};},
 ps5UserSaveVersions:data=>{const {game}=ps5SavedGame(data?.key);return saveStore().list(Ps5Saves.storeKey(game.user,game.title)).map(({id,created,saves,size})=>({id,created,size,saves:(saves||[]).map(row=>({name:Ps5.clean(row.main_title)||row.dir_name,detail:Ps5.clean(row.sub_title),modified:row.mtime}))}));},
 revealPs5UserSave:async data=>{
  const {game}=ps5SavedGame(data?.key),folder=saveStore().folder(Ps5Saves.storeKey(game.user,game.title),data?.version||'');
  if(!fs.existsSync(folder))throw Error('No se encontró esa copia.');
  const problem=await shell.openPath(folder);if(problem)throw Error(problem);
 },
 ps5Catalog:()=>lookPs5(ps5CatalogView),
 cancelPs5Offer:()=>{if(ps5Download){ps5Download.cancelled=true;ps5Download.controller.abort();}return {};},
 installPs5Offer:data=>withPs5(async target=>{
  const library=core,offer=ps5Offers?.library===library&&ps5Offers.host===target.host?ps5Offers.offers.find(item=>item.kind===data?.kind&&item.id===data?.id):null;
  if(!offer||offer.there)throw Error('Actualizá el catálogo.');
  const {step,run,download,signal,commit}=ps5Fetcher('ps5-catalog');
  await run(()=>Ps5Catalog.install(target,offer,path.join(library.stateDir,'ps5-descargas'),{progress:step('install'),download,signal,commit}));
  library.audit('ps5','Instalado en la PS5: '+offer.name,{id:offer.id,version:offer.version});
  await readPs5(target).catch(()=>{}); // it is installed anyway
  return {};
 }),
 lookPs5Sites:async data=>{
  const library=core,target=ps5Target();if(!target)return [];
  const known=Ps5Sites.remember(getSetting(library.db,'ps5Sites',null)),found=await Ps5Sites.look(target.host,[...known.map(site=>site.port),...Ps5Sites.USUAL,...data?.every===true?Ps5Sites.EVERY:[]],ps5Progress('ps5-sites'));
  if(core!==library||ps5Target()?.host!==target.host)return [];
  ps5Open={host:target.host,ports:found.map(site=>site.port)};
  const all=Ps5Sites.remember(getSetting(library.db,'ps5Sites',null),found);
  if(JSON.stringify(all)!==JSON.stringify(known))setSetting(library.db,'ps5Sites',all);
  return ps5SiteList();
 },
 openPs5Site:async data=>{
  const target=ps5Target(),site=ps5SiteList().find(item=>item.port===data?.port&&item.open);
  if(!target||!site)throw Error('Ese sitio ya no está abierto en la PS5.');
  await shell.openExternal('http://'+target.host+':'+site.port+'/');return null; // only the console of this library, never an address from outside
 },
 forgetPs5Site:data=>{setSetting(core.db,'ps5Sites',Ps5Sites.remember(getSetting(core.db,'ps5Sites',null)).filter(site=>site.port!==data?.port));return ps5SiteList();},
 ps5Status:()=>ps5View(),
 findPs5:()=>require('./deck-find.cjs').find({port:2121}),
 connectPs5:data=>{
  const target=Ps5.address(data?.address);
  return ps5Task(async()=>{
   try{await readPs5(target);}catch(error){if(error.code===550)throw Error('Ese equipo no parece una PS5 con homebrew.');throw error;}
   setSetting(core.db,'ps5',target);return ps5View();
  });
 },
 forgetPs5:()=>{if(ps5Lanes.work||ps5Lanes.look)throw Error('Esperá a que termine la tarea de la PS5.');setSetting(core.db,'ps5',null);setSetting(core.db,'ps5Updates',null);setSetting(core.db,'ps5Sites',null);ps5Apps=null;ps5SavesFound=null;ps5More=null;return ps5View();},
 refreshPs5:()=>lookPs5(async target=>{await readPs5(target);return ps5View();}),
 rereadPs5:()=>lookPs5(async target=>{await readPs5(target);await readPs5More(target);return ps5View();}),
 checkPs5Updates:()=>lookPs5(async target=>{
  const library=core,apps=ps5List();
  if(!apps)throw Error('Actualizá la lista de la PS5.');
  const result=await Ps5Updates.published(apps,ps5Read,getSetting(library.db,'ps5Updates',null));
  setSetting(library.db,'ps5Updates',result);await readPs5More(target);return ps5View();
 }),
 updatePs5:data=>withPs5(async target=>{
  const library=core,{app,item}=ps5Item(data?.key),folder=path.join(library.stateDir,'ps5-descargas'),{step,run,download,signal,commit}=ps5Fetcher('ps5-update');
  if(app){
   const release=getSetting(library.db,'ps5Updates',null)?.items?.[app.id];
   if(!release?.latest||!release.repo||Ps5Updates.stateOf(app,release)==='current')throw Error('Buscá actualizaciones otra vez.');
   await run(async()=>{
    if(app.saves)await Ps5.backup(target,saveStore(),app);
    await Ps5Updates.updateApp(target,app,release,folder,{read:ps5Read,download,progress:step('install'),signal,commit});
   });
   library.audit('ps5','Homebrew actualizado: '+app.name,{id:app.id,version:release.latest});
  }else{
   await run(()=>Ps5Updates.updatePayload(target,item,folder,{download:async(asset,file)=>{const digest=await download(asset,file);commit();return digest;}}));
   library.audit('ps5','Archivo .elf actualizado: '+item.name,{id:item.key,version:item.latest});
  }
  return ps5Changed(target,data.key);
 }),
 goBackPs5:data=>withPs5(async target=>{
  const library=core,found=ps5Item(data?.key),{app,item}=found;
  if(app?.saves)await Ps5.backup(target,saveStore(),app);
  await Ps5Updates.goBack(target,found);
  library.audit('ps5','Versión anterior restaurada: '+(app||item).name,{id:app?app.id:item.key});
  return ps5Changed(target,data.key);
 }),
 loadPs5Icons:()=>lookPs5(async target=>{
  const missing=(ps5List()||[]).filter(app=>app.icon&&!fs.existsSync(ps5IconFile(ps5IconOf(app))));
  if(missing.length)fs.mkdirSync(ps5IconFile(''),{recursive:true});
  await Ps5.icons(target,missing,(app,data)=>fs.writeFileSync(ps5IconFile(ps5IconOf(app)),smallIcon(data)));
  return ps5View();
 }),
 findPs5Games:()=>lookPs5(async target=>{
  const apps=ps5List(),library=core;
  if(!apps)throw Error('Actualizá la lista de la PS5.');
  const systems=Object.keys(Ps5Games.SYSTEMS);
  const rows=library.db.prepare("SELECT id,path,name,platform,category,size FROM files WHERE quarantined=0 AND (category='roms' OR category IN ('dlc','actualizaciones') AND platform='switch') AND platform IN ("+systems.map(()=>'?').join(',')+')').all(...systems);
  const files=Ps5Games.localFiles(rows);
  files.push(...Ps5Games.localBios(library.db.prepare("SELECT id,path,name FROM files WHERE quarantined=0 AND (category='bios' AND size IN (131072,262144,524288,4194304) OR (category='bios' OR category='roms' AND platform='neogeo') AND lower(name)='neogeo.zip') ORDER BY category DESC").all()));
  const own=library.db.prepare("SELECT path FROM files WHERE quarantined=0 AND platform='switch' AND category IN ('bios','emuladores','sistemas') AND ext IN ('.keys','.nca')").all();
  files.push(...Ps5Switch.localSwitch([...new Set(own.map(row=>path.dirname(row.path)))].slice(0,50)));
  // What waits to be sent keeps its place.
  const look=async()=>{const {result,items}=await Ps5Games.search(target,apps,files);ps5Found={items:new Map([...ps5Found?.library===library?ps5Found.items:[],...items]),library};return result;};
  // The Deck adds its games when it is linked and its app can share them.
  let deck='unlinked';
  if(linkedDeck()){
   deck='offline';
   if(deckWork)deck='busy';
   else try{
    return await withDeckWork(async peer=>{
     const reply=await DeckLan.exchange(peer,'game-files',{},AbortSignal.timeout(30000));
     files.push(...Ps5Games.deckFiles(reply,(id,offset,length)=>DeckLan.readGame(peer,id,offset,length,AbortSignal.timeout(60000)),(id,size,signal)=>DeckLan.streamGame(peer,id,size,signal)));
     deck='ok';
     return {...await look(),deck};
    });
   }catch(error){
    if(deck==='ok')throw error;
    if(/solicitud de transferencia/.test(error.message))deck='old'; // an earlier Deck Library does not know the question
   }
  }
  return {...await look(),deck};
 }),
 sendPs5Games:data=>withPs5(async target=>{
  const library=core,keys=Array.isArray(data?.keys)?[...new Set(data.keys)].slice(0,5000):[];
  const items=ps5Found?.library===library?keys.map(key=>ps5Found.items.get(key)):[];
  if(!items.length||items.some(item=>!item?.files))throw Error('Buscá los juegos otra vez.');
  const controller=new AbortController(),report=ps5Progress('ps5-game');let last=0;
  const progress=(done,total,step)=>{if(done<total&&Date.now()-last<150)return;last=Date.now();report(done,total,step);};
  const run=()=>Ps5Games.sendMany(target,items,{signal:controller.signal,progress});
  ps5Sending=controller;
  try{
   const result=await (items.some(item=>item.files.some(file=>file.source==='deck'))?withDeckWork(run):run()),name=item=>item.label?item.label:item.names?'BIOS '+item.names.join(', '):path.basename(item.files.at(-1).name,path.extname(item.files.at(-1).name));
   if(result.sent.length)library.audit('ps5','Enviado a la PS5: '+(result.sent.length===1?name(result.sent[0].item):result.sent.length+' juegos'),{games:result.sent.slice(0,200).map(sent=>sent.folder+'/'+sent.files.at(-1)),failed:result.failed.length});
   return {sent:result.sent.length,failed:result.failed.map(failure=>({name:name(failure.item),reason:failure.reason})),cancelled:result.cancelled,stopped:result.stopped};
  }finally{ps5Sending=null;}
 }),
 // The person's own keys or firmware. Choosing them is what allows the copy.
 pickPs5Switch:async data=>{
  const found=ps5Found,item=found?.library===core?found.items.get(data?.key):null;
  if(!item?.system)throw Error('Buscá los juegos otra vez.');
  const keys=item.system==='switchkeys';
  const choice=await dialog.showOpenDialog(win,{title:keys?'Elegir tus claves de Switch':'Elegir tu firmware de Switch (.zip o todos los .nca)',properties:['openFile','multiSelections'],
   filters:[keys?{name:'Claves de Switch',extensions:['keys']}:{name:'Firmware de Switch',extensions:['zip','nca']}]});
  if(choice.canceled)return null;
  const files=await Ps5Switch.picked(item.system,choice.filePaths),key=crypto.randomUUID();
  found.items.set(key,{...item,files,names:files.map(file=>file.name)});
  return {key,name:item.label};
 },
 cancelPs5Game:()=>{ps5Sending?.abort();return {};},
 pickPs5Zip:async()=>{
  if(!ps5List())throw Error('Actualizá la lista de la PS5.');
  const choice=await dialog.showOpenDialog(win,{title:'Elegir el .zip de un homebrew de PS5',properties:['openFile'],filters:[{name:'Homebrew en .zip',extensions:['zip']}]});
  if(choice.canceled)return null;
  const pkg=await Ps5Install.inspect(choice.filePaths[0]),apps=ps5View().apps||[],found=Ps5Install.matches(pkg,apps);
  // A file published by the project tells the exact version.
  const items=getSetting(core.db,'ps5Updates',null)?.items||{},filename=path.basename(pkg.file);
  const release=found.map(app=>items[app.id]).find(item=>item?.assets?.some(asset=>asset.name===filename&&asset.size===pkg.zipSize));
  const version=release?.latest||pkg.version;
  const token=crypto.randomUUID();ps5Packages.set(token,{pkg,version,targets:found.map(app=>app.id)});
  const icon=pkg.icon?smallIcon(pkg.icon):null;
  return {token,filename,name:pkg.name,folder:pkg.folder,version:version||pkg.content,files:pkg.files,size:pkg.size,
   icon:icon?.length?'data:image/png;base64,'+icon.toString('base64'):'',
   targets:found.map(app=>({id:app.id,name:app.name,version:app.version,saves:Boolean(app.saves),order:Ps5.compare(version||pkg.content,app.version,Boolean(version)&&app.exact)}))};
 },
 installPs5Zip:data=>withPs5(async target=>{
  const chosen=ps5Packages.get(data?.token);
  if(!chosen)throw Error('Elegí el .zip otra vez.');
  if(chosen.targets.length?!chosen.targets.includes(data?.target):data?.target)throw Error('Elegí qué copia actualizar.');
  const app=data.target?ps5App(data.target):null,library=core;
  if(app?.saves)await Ps5.backup(target,saveStore(),app);
  const {step,run,signal,commit}=ps5Fetcher('ps5-import');
  const result=await run(()=>Ps5Install.install(target,chosen.pkg,{app,version:chosen.version,progress:step('install'),signal,commit}));
  ps5Packages.delete(data.token);
  library.audit('ps5',(result.updated?'Homebrew actualizado: ':'Homebrew instalado: ')+chosen.pkg.name,{id:result.id,version:chosen.version||chosen.pkg.content,files:result.files,kept:result.kept});
  let problem='';try{await readPs5(target);}catch(error){problem=error.message;}
  return {...result,name:chosen.pkg.name,problem,view:ps5View()};
 }),
 backupPs5Saves:data=>withPs5(async target=>{
  const app=ps5App(data?.id),library=core,store=saveStore();
  const result=await Ps5.backup(target,store,app,ps5Progress('ps5-'+app.id));
  if(result.created)library.audit('ps5','Partidas de '+app.name+' copiadas desde la PS5',{id:app.id,version:result.id,files:result.files});
  if(app.saves)app.saves={files:result.files,size:result.size,signature:result.signature}; // what the console has now
  return {created:result.created,view:ps5View()};
 }),
 restorePs5Save:data=>withPs5(async target=>{
  const app=ps5App(data?.id),library=core,store=saveStore();
  const chosen=store.list(Ps5.storeKey(app.id)).find(item=>item.id===data?.version);
  if(!chosen)throw Error('No se encontró esa copia.');
  const result=await Ps5Restore.restore(target,store,app,chosen.id,{progress:ps5Progress('ps5-'+app.id)});
  if(result.changed)library.audit('ps5','Partida de '+app.name+' restaurada en la PS5',{id:app.id,version:chosen.id,before:result.backup});
  let problem='';try{await readPs5(target);}catch(error){problem=error.message;}
  return {...result,problem,view:ps5View()};
 }),
 ps5SaveVersions:data=>saveStore().list(Ps5.storeKey(data?.id)),
 revealPs5Save:async data=>{
  const folder=saveStore().folder(Ps5.storeKey(data?.id),data?.version||'');
  if(!fs.existsSync(folder))throw Error('No se encontró esa copia.');
  const problem=await shell.openPath(folder);if(problem)throw Error(problem);
 },
 biosTargets:()=>BiosExport.targets(),biosExportPreview:d=>previewBiosExport(core,d?.target),exportBios:d=>exportBios(d?.target),
 libraryInfo:()=>({root:core?.root||null}),
 recentGames:()=>core.recentGames(),
 viewPreferences:()=>core.viewPreferences(),saveViewPreference:d=>core.saveViewPreference(d),gameVariants:d=>core.gameVariants(d.id),
 focusDevices:()=>Focus.devices(core),focusStart:async d=>{await beforeDeckLaunch(d);return Focus.start(core,d);},focusStatus:()=>Focus.status(),focusStop:()=>Focus.stop(),
 communityCatalog:d=>Community.browse(core,d),refreshCommunity:d=>Community.refresh(core,d),communityDetails:d=>Community.details(core,d),installCatalogAsset:d=>Community.installAsset(core,d),useful:()=>Community.utilities(core),
 summary:()=>core.summary({includeDuplicates:false}),duplicateStats:()=>core.duplicateStats(),coverStats:()=>core.coverStats(),coverInfo:d=>core.coverInfo(d.target),coverScan:d=>core.start('covers',d||{}),resetCover:d=>core.resetCover(d.target),setCover:async d=>{core.coverInfo(d.target);const r=await dialog.showOpenDialog(win,{title:'Elegir portada',properties:['openFile'],filters:[{name:'Portadas',extensions:['png','jpg','jpeg','webp']}]});if(r.canceled)return null;return core.setCover(d.target,r.filePaths[0]);},settings:()=>core.settings(),saveSettings:d=>core.saveSettings(d),files:d=>core.files(d),favorite:d=>core.favorite(d.id,d.value),
 scan:()=>core.start('scan'),hash:d=>core.start('hash',d?.scope||'roms'),jobs:()=>core.jobs(),controlJob:d=>core.controlJob(d.id,d.action),
 duplicates:()=>core.duplicates(),quarantine:d=>core.quarantine(d.ids),deleteDuplicates:d=>core.deleteDuplicates(d.ids,d.confirmation),activity:d=>core.activity(d?.limit),undo:d=>core.undoImport(d.id),
 launchers:()=>core.launchers(),discoverEmulators:()=>core.discoverEmulators(),pickProgram,registerLauncher:d=>core.registerLauncher(d),launch:async d=>{await beforeDeckLaunch(d);return core.launch(d);},assignEmulator:d=>core.assignEmulator(d.platform,d.id),
 ports:()=>core.ports().map(p=>{
  const installed=PortUpdates.local(core.root,p);
  const release=portChecker.cached(p,installed);
  const updateAvailable=installed.windows!==false&&PortUpdates.windowsUpdateAvailable(release);
  return {...p,version:installed.orbitals?installed.runtime:p.version,updateAvailable};
 }),
 portLocalVersion:d=>{
  const port=core.port(d.id);
  const installed=PortUpdates.local(core.root,port);
  return {...installed,release:portChecker.cached(port,installed)};
 },
 checkPortUpdate:d=>portChecker.check(core.root,core.port(d.id)),
 deckTransferStatus:d=>DeckTransfer.status(core.root,core.port(d.id)),
 prepareDeckTransfer:d=>deckTask(core.port(d.id),'prepare'),
 exportDeckTransfer:d=>deckTask(core.port(d.id),'export'),
 sendDeckTransfer:d=>deckTask(core.port(d.id),'send',d),
 cancelDeckSend:()=>{if(deckWork!==deckFolderWork)deckSend?.abort(Error('Envío cancelado. Podés retomarlo desde el archivo parcial.'));return true;},
 cancelDeckGameSend:()=>{if(deckWork!==deckFolderWork)deckSend?.abort(Error('Envío de juego cancelado.'));return true;},
 sendDeckFolder,
 cancelDeckFolder:()=>{if(deckWork===deckFolderWork)deckSend?.abort(Error('Envío de carpeta cancelado.'));return true;},
 mirrorOverview:()=>MirrorSync.localMirrorOverview(core),
 mirrorSyncPlan:data=>{
  const target=linkedDeck();
  if(!target||!deckOnline)return MirrorSync.planMirrorSync(core,null,data||{});
  return MirrorSync.planMirrorSync(core,target,data||{});
 },
 mirrorSyncRun:async data=>{
  let controller;
  try{
   return await withDeckWork(async target=>{
    if(!deckOnline)throw Error('Conectá la Steam Deck para iniciar la sincronización.');
    controller=new AbortController();
    deckSend=controller;
    const report=event=>{if(win&&!win.isDestroyed())win.webContents.send('deck-progress',{id:'mirror-sync',...event});};
    return await MirrorSync.executeMirrorSync(core,target,data||{},report,controller.signal);
   });
  }finally{if(deckSend===controller)deckSend=null;void pollDeck();}
 },
 cancelMirrorSync:()=>{deckSend?.abort(Error('Sincronización cancelada.'));return true;},
 pickMirrorSourceFolder:async()=>{
  const r=await dialog.showOpenDialog(win,{title:'Elegir carpeta local para enviar a Steam Deck',defaultPath:core.root,properties:['openDirectory']});
  return r.canceled?null:r.filePaths[0];
 },
 deckLinkStatus,
 searchDeck:data=>{deckSearch=String(data.search||'').slice(0,100);deckConsole=String(data.console||'').slice(0,100);deckOffset=Math.max(0,Math.min(Number.isSafeInteger(data.offset)?data.offset:0,1000000));void pollDeck();},
 deckWorkspace,
 deckGameTransferInfo:inspectGameTransfer,
 sendGameToDeck:sendGame,
 bindDeckGameSaves:bindGameSaves,
 pickDeckGameSaves:async()=>{
  const choice=await dialog.showOpenDialog(win,{title:'Elegir la carpeta de guardados en Windows',properties:['openDirectory']});
  return choice.canceled?null:SyncFolders.checkedDirectory(core,choice.filePaths[0]);
 },
 localDeckCatalog:data=>Workspace.localCatalog(core,data),
 localDeckGame:data=>data.kind==='port'?core.port(data.id):core.file(data.id),
 deckGameSync:data=>{
  const key=deckGameSyncKey(data.id);
  const pc=SyncFolders.folders(core);
  return {folder:getSetting(core.db,key,''),options:deckFolders.filter(folder=>Object.hasOwn(pc,folder))};
 },
 setDeckGameSync:data=>{
  const key=deckGameSyncKey(data.id),folder=data.folder===''?'':SyncFolders.label(data.folder);
  if(folder&&(!deckFolders.includes(folder)||!Object.hasOwn(SyncFolders.folders(core),folder)))throw Error('Elegí una carpeta vinculada en ambos equipos.');
  setSetting(core.db,key,folder);return folder;
 },
 inspectDeckFolder:data=>data.side==='pc'?Workspace.inspect(core,null,data):withDeckWork(target=>Workspace.inspect(core,target,data)),
 deckConfigRead:data=>data.side==='pc'?Workspace.config(core,null,data):withDeckWork(target=>Workspace.config(core,target,data)),
 deckConfigSave:data=>{
  if(data.side==='deck')return withDeckWork(target=>Workspace.config(core,target,data,true));
  if(deckWork)throw Error('Esperá a que termine la transferencia.');
  return Workspace.config(core,null,data,true);
 },
 deckFileCopy:async data=>{
  if(!SyncFolders.valid(data.file))throw Error('Elegí un archivo de la carpeta.');
  const choice=await dialog.showSaveDialog(win,{title:'Guardar una copia en esta PC',defaultPath:path.basename(data.file)});
  if(choice.canceled)return null;
  const dest=choice.filePath,protect=core.settings().protectedPaths;
  if(S.protectedPath(dest,protect,core.root)||S.inside(core.stateDir,dest)||fs.existsSync(dest))throw Error('Elegí un archivo nuevo en una carpeta accesible.');
  const parent=path.dirname(dest);
  if(fs.realpathSync(parent).toLowerCase()!==parent.toLowerCase())throw Error('Elegí una carpeta de destino sin enlaces.');
  const dataCopy=data.side==='pc'?await Workspace.fileCopy(core,null,data):await withDeckWork(target=>Workspace.fileCopy(core,target,data));
  await fs.promises.writeFile(dest,dataCopy,{flag:'wx'});
  return path.basename(dest);
 },
 revealSyncFolder:data=>shell.openPath(SyncFolders.directory(core,data.folder)),
 pairDeck:async data=>{if(!safeStorage.isEncryptionAvailable())throw Error('Windows no pudo proteger el vínculo.');saveDeck(await DeckLan.pair(data.address,data.code));await pollDeck();return deckLinkStatus();},
 changeDeckAddress:data=>{if(deckWork)throw Error('Hay una transferencia en curso.');const target=linkedDeck();if(!target)throw Error('No hay una Deck vinculada.');const parsed=DeckLan.pairing(data.address,target.pin+'-000000000000');saveDeck({...target,host:parsed.host,port:parsed.port});deckOnline=false;void pollDeck();return deckLinkStatus();},
 forgetDeck:async()=>{if(deckWork||deckTick)throw Error('Esperá a que termine la conexión.');const target=linkedDeck();if(target&&deckOnline)await DeckLan.exchange(target,'unlink',{},AbortSignal.timeout(8000));fs.rmSync(linkFile(),{force:true});deckOnline=false;deckCatalog=[];deckReceived=[];deckFolders=[];deckFolderPaths={};deckTotal=deckLibraryTotal=0;deckWorkspaceReady=deckGameCapable=deckMirrorSyncCapable=false;deckStorage=[];deckEcosystem=null;return deckLinkStatus();},
 syncDeck:data=>syncDeck(data.kind,data.direction,data.folder,data.file),
 syncFolders:()=>SyncFolders.folders(core),
 syncFolderLabels:()=>SyncFolders.labels(core),
 addSyncFolder:async data=>{const selection=await dialog.showOpenDialog(win,{title:'Elegir carpeta de partidas o configuraciones',defaultPath:core.root,properties:['openDirectory','createDirectory']});if(deckWork)throw Error('Hay una transferencia en curso.');return selection.canceled?null:SyncFolders.register(core,data.name,selection.filePaths[0]);},
 removeSyncFolder:data=>{if(deckWork)throw Error('Hay una transferencia en curso.');return SyncFolders.forget(core,data.name);},
 gameSyncFolder:data=>{const key=gameSyncKey(data);return key?getSetting(core.db,key,''):'';},
 setGameSyncFolder:data=>{
  const key=gameSyncKey(data),folder=data.folder===''?'':SyncFolders.label(data.folder);
  if(!key||(folder&&!Object.hasOwn(SyncFolders.folders(core),folder)))throw Error('Elegí una carpeta registrada en Steam Deck.');
  setSetting(core.db,key,folder);return folder;
 },
 openPortUpdater:d=>{
  const port=core.port(d.id);
  const launcher=core.db.prepare('SELECT path FROM launchers WHERE id=?').get(port.configuratorId||port.launcherId||'');
  if(!PortUpdates.syncOrbitalsLauncher(core.root,port,launcher?.path))throw Error('El actualizador de Liftoff requiere el lanzador asociado por TodoJuegos.');
  return core.launch({launcherId:port.configuratorId||port.launcherId},{trackGame:false});
 },
 portInstructions:d=>core.portInstructions(d.id),configurePort:d=>core.configurePort(d.id),linkRom:d=>core.linkRom(d.id,d.fileId),setPortLauncher:d=>core.setPortLauncher(d.id,d.path),
 readConfig:d=>core.readConfig(d.id),saveConfig:d=>core.saveConfig(d.id,d.text,d.hash),verifyFile:d=>core.verifyFile(d.id),
 quiver:d=>core.quiver(d),quiverDetail:d=>core.quiverDetail(d.slug),installPort:d=>core.installPort(d),
 external:d=>external(d.url),reveal:d=>{const p=d.id?core.file(d.id).path:core.locate(d.path);if(!d.id&&!fs.existsSync(p)&&path.dirname(p)===core.root&&S.CATEGORIES.includes(path.basename(p)))fs.mkdirSync(p);if(fs.statSync(p).isDirectory())return shell.openPath(p);shell.showItemInFolder(p);return true;},

 pickImport:async()=>{const r=await dialog.showOpenDialog(win,{title:'Elegir archivos para mover a TodoJuegos',properties:['openFile','multiSelections']});if(r.canceled)return[];picked=new Set(r.filePaths);return r.filePaths;},
 importPlan:d=>{if(!Array.isArray(d.sources)||d.sources.some(p=>!picked.has(p)))throw Error('Volvé a elegir los archivos con el selector.');const plan=core.importPlan(d.sources,d.category,d.platform);const id=crypto.randomUUID();plans.set(id,plan);return{id,files:plan};},
 importExecute:d=>{const plan=plans.get(d.id);if(!plan)throw Error('La previsualización venció.');plans.delete(d.id);return core.startImport(plan);},
 exportIndex:async()=>{const r=await dialog.showSaveDialog(win,{title:'Exportar inventario',defaultPath:path.join(core.root,'informes','inventario_todojuegos.json'),filters:[{name:'Inventario JSON',extensions:['json']}]});if(r.canceled)return null;const data=core.db.prepare('SELECT path,size,mtime,category,platform,sha256 FROM files WHERE quarantined=0 ORDER BY path').all();fs.writeFileSync(r.filePath,JSON.stringify({root:core.root,date:new Date().toISOString(),files:data},null,2));core.audit('exportacion','Inventario exportado',{path:r.filePath,files:data.length});return r.filePath;},
 backupSettings:()=>{const p=path.join(core.stateDir,'respaldos','ajustes-'+Date.now()+'.json');fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify({settings:core.settings(),launchers:core.launchers(),ports:core.ports()},null,2));core.audit('respaldo','Ajustes respaldados',{path:p});return p;},
 library:d=>{
  const result=core.library(d||{}),target=linkedDeck();
  if(target)for(const item of result.items)item.sent=Boolean(getSetting(core.db,sentKey(target,GameTransfer.idFor(item.kind,item.id)),null));
  return result;
 },
 favoritePort:d=>core.favoritePort(d.id,d.value),portNeeds:d=>core.portNeeds(d.id),
 placeOriginal:async d=>{
  if(d.fileId)return core.placeOriginal({id:d.id,fileId:d.fileId});
  const r=await dialog.showOpenDialog(win,{title:'Elegir tu copia del juego',defaultPath:core.root,properties:['openFile']});
  return r.canceled?null:core.placeOriginal({id:d.id,file:r.filePaths[0]});
 },
 findDeck:()=>require('./deck-find.cjs').find(),
 chooseRoot:chooseLibrary,setPlatform:d=>core.setPlatform(d),removeGameFolder:d=>core.removeFolder(d.folder),
 addGameFolder:async()=>{const r=await dialog.showOpenDialog(win,{title:'Agregar otra carpeta con juegos',properties:['openDirectory']});return r.canceled?null:core.addFolder(r.filePaths[0]);},
 appUpdateStatus:()=>appUpdateState,checkAppUpdate:()=>checkAppUpdate(true),installAppUpdate:()=>{if(!updateReady)return false;updateRestart=true;setTimeout(()=>app.quit(),150);return true;},
 minimize:()=>win.minimize(),maximize:()=>win.isMaximized()?win.unmaximize():win.maximize(),close:()=>win.close()
};
const crypto=require('node:crypto');
ipcMain.handle('todojuegos',async(event,method,data)=>{if(!win||event.sender.id!==win.webContents.id||event.senderFrame!==win.webContents.mainFrame)return{ok:false,error:'Origen inválido.'};try{if(!Object.hasOwn(handlers,method))throw Error('Operación desconocida.');if(!core&&!['libraryInfo','chooseRoot','close','minimize','maximize'].includes(method))throw Error('Elegí una carpeta de biblioteca.');const result=await handlers[method](data);return{ok:true,data:result};}catch(e){return{ok:false,error:S.formatError(e)};}});
/** Started by the version that is closing: take its place, open it again if asked, and end without a window. */
async function replaceAndQuit(){
 let target='';
 try{
  const [file,reopen,...args]=AppUpdate.decode(replaceApp.slice('--replace-app='.length));target=file;
  if(!portableExe)throw Error('Falta el archivo de la versión nueva.');
  let failure=null;
  try{await AppUpdate.replace(portableExe,target);}catch(error){failure=error;}
  if(failure&&reopen)dialog.showErrorBox('Deckstop','No se pudo instalar la versión nueva. Se abre la que tenías.\n\n'+failure.message);
  if(reopen)AppUpdate.start(target,args);
 }catch(error){console.error('No se pudo actualizar Deckstop:',error);}
 app.exit(0);
}
if(replaceApp)app.whenReady().then(replaceAndQuit);
else app.whenReady().then(()=>{if(!test&&!app.requestSingleInstanceLock()){app.quit();return;}const root=findRoot();if(root)initCore(root);if(!test){setInterval(()=>void pollDeck(),5000).unref();setupAutoUpdater();}protocol.handle('todoart',async request=>{try{const id=new URL(request.url).pathname.slice(1);if(new URL(request.url).hostname==='ps5')return core&&ps5IconName.test(id)?await net.fetch(pathToFileURL(ps5IconFile(id)).href):new Response('',{status:404});if(!/^[a-f0-9]{20}$/.test(id))return new Response('',{status:404});const p=core.artwork(id);if(!p)return new Response('',{status:404});S.safePath(core.root,p);return await net.fetch(pathToFileURL(p).href);}catch{return new Response('',{status:404});}});win=new BrowserWindow({width:1480,height:980,minWidth:1050,minHeight:700,show:false,backgroundColor:'#08090b',title:'Deckstop',frame:false,icon:path.join(__dirname,'../assets/icon.ico'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});win.setMenu(null);win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(e,url)=>{if(url!==win.webContents.getURL())e.preventDefault();});win.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));win.on('close',ps5Leaving);win.once('ready-to-show',()=>{if(!process.argv.includes('--hidden'))win.show();});if(process.env.VITE_DEV_SERVER_URL)win.loadURL(process.env.VITE_DEV_SERVER_URL);else win.loadFile(path.join(__dirname,'../dist/index.html'));app.on('second-instance',()=>{if(win.isMinimized())win.restore();win.focus();});}).catch(e=>{console.error('No se pudo abrir TodoJuegos:',e);if(!test)dialog.showErrorBox('Deckstop',e.message);app.exit(1);});
app.on('window-all-closed',()=>app.quit());app.on('before-quit',()=>{if(core){for(const w of core.workers.values())w.postMessage('cancel');for(const token of core.communityDownloads?.values()||[]){token.cancelled=true;token.controller.abort();}}});

app.on('before-quit',event=>{if(Focus.status().active){event.preventDefault();void Focus.stop().finally(()=>app.quit());}});
