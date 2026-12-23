const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');

const {Worker}=require('node:worker_threads');const {spawn}=require('node:child_process');

const {openDB,getSetting,setSetting,log}=require('./db.cjs');const S=require('./shared.cjs');const Identify=require('./identify.cjs');const Needs=require('./port-needs.cjs');const Q=require('./quiver.cjs');const Community=require('./community.cjs');const PortUpdates=require('./port-updates.cjs');

const GAME_IDENTITY="CASE WHEN lower(trim(title)) IN ('eboot','boot','main') THEN coalesce('hash:'||sha256,'path:'||path) ELSE 'title:'||lower(trim(title)) END";
const HAS_ART="(EXISTS(SELECT 1 FROM art_overrides o WHERE o.target=files.id) OR EXISTS(SELECT 1 FROM artwork a WHERE a.id=files.id))";

class Core{

 constructor(root,{test=false,onChange=()=>{},onGameStart=()=>{},onGameExit=()=>{}}={}){this.root=path.resolve(root);this.test=test;this.onChange=onChange;this.onGameStart=onGameStart;this.onGameExit=onGameExit;const legacy=path.join(this.root,'configuraciones','TodoJuegos');this.stateDir=fs.existsSync(path.join(legacy,'biblioteca.sqlite'))?legacy:path.join(this.root,'configuraciones','Deckstop');this.dbPath=path.join(this.stateDir,'biblioteca.sqlite');this.db=openDB(this.dbPath);this.rebase();this.workers=new Map();this.portDownloads=new Map();this.artCache=new Map();this.lastNotify=0;this.db.prepare("UPDATE jobs SET status='interrumpido',message='La aplicación se cerró. Podés volver a iniciar este trabajo.' WHERE status IN ('activo','pausado')").run();}

 rebase(){const previous=getSetting(this.db,'libraryRoot',this.root);if(previous!==this.root){const convert=p=>typeof p==='string'&&S.inside(previous,p)?path.join(this.root,path.relative(previous,p)):p;this.db.exec('BEGIN');try{for(const f of this.db.prepare('SELECT id,path FROM files').all())this.db.prepare('UPDATE files SET path=? WHERE id=?').run(convert(f.path),f.id);for(const a of this.db.prepare('SELECT target,path FROM art_overrides').all())this.db.prepare('UPDATE art_overrides SET path=? WHERE target=?').run(convert(a.path),a.target);for(const a of this.db.prepare('SELECT id,path FROM artwork').all())this.db.prepare('UPDATE artwork SET path=? WHERE id=?').run(convert(a.path),a.id);for(const l of this.db.prepare('SELECT * FROM launchers').all())this.db.prepare('UPDATE launchers SET path=?,cwd=?,args=? WHERE id=?').run(convert(l.path),convert(l.cwd),l.args.replaceAll(previous,this.root),l.id);for(const r of this.db.prepare('SELECT id,value FROM portmeta').all()){const p=JSON.parse(r.value);p.folder=convert(p.folder);if(p.custom?.romPath)p.custom.romPath=convert(p.custom.romPath);this.db.prepare('UPDATE portmeta SET value=? WHERE id=?').run(JSON.stringify(p),r.id);}this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}}setSetting(this.db,'libraryRoot',this.root);}

 notify(force=false){if(force||Date.now()-this.lastNotify>350){this.lastNotify=Date.now();this.onChange();}}

 audit(type,title,details,undo){const id=log(this.db,type,title,details,undo);this.notify();return id;}

 settings(){return{theme:getSetting(this.db,'theme','black'),accent:getSetting(this.db,'accent','cyan'),density:getSetting(this.db,'density','comfortable'),protectedPaths:getSetting(this.db,'protectedPaths',[]),autoScan:getSetting(this.db,'autoScan',true),autoUpdate:getSetting(this.db,'autoUpdate',true),fontSize:getSetting(this.db,'fontSize',16),root:this.root,scanDate:getSetting(this.db,'scanDate',null),folders:getSetting(this.db,'gameFolders',[])};}

 saveSettings(v){for(const [k,allowed]of Object.entries({theme:['light','dark','black','system'],accent:['cyan','green','violet','amber','coral','pink','blue','teal','silver'],density:['comfortable','compact'],autoScan:[true,false],autoUpdate:[true,false],fontSize:[14,16,18]}))if(k in v){if(!allowed.includes(v[k]))throw Error('Ajuste inválido: '+k);setSetting(this.db,k,v[k]);}if('protectedPaths' in v){if(!Array.isArray(v.protectedPaths)||v.protectedPaths.length>100)throw Error('Elegí hasta 100 exclusiones.');const rules=v.protectedPaths.map(rule=>{if(typeof rule!=='string'||rule.length>240)throw Error('Exclusión inválida.');const value=rule.trim().toLowerCase().replaceAll('\\','/');if(!value||value.startsWith('/')||value.split('/').some(part=>!part||part==='..'||part==='.')||/[<>:"|?*]/.test(value))throw Error('Usá nombres exactos o rutas relativas a la biblioteca.');return value;});setSetting(this.db,'protectedPaths',[...new Set(rules)]);}this.notify();return this.settings();}

 seed(){require('./metadata.cjs').importMetadata(this.db,this.root);this.importPorts();}

 summary({includeDuplicates=true}={}){
  const rows=this.db.prepare(`SELECT category,platform,COUNT(*) files,
   COALESCE(SUM(size),0) bytes,COALESCE(SUM(game),0) games,COALESCE(SUM(favorite),0) favorites
   FROM files INDEXED BY files_summary WHERE quarantined=0 GROUP BY category,platform`).all();
  const totals={files:0,bytes:0,games:0,favorites:0};
  const groups=new Map(),platforms=[];
  for(const row of rows){
   for(const key of Object.keys(totals))totals[key]+=row[key];
   const category=groups.get(row.category)||{category:row.category,files:0,bytes:0,games:0};
   for(const key of ['files','bytes','games'])category[key]+=row[key];
   groups.set(row.category,category);
   if(row.category==='roms')platforms.push({platform:row.platform,files:row.files,bytes:row.bytes,games:row.games});
  }
  const categories=[...groups.values()].sort((a,b)=>b.bytes-a.bytes);
  platforms.sort((a,b)=>b.games-a.games||b.files-a.files||a.platform?.localeCompare(b.platform));
  let drive={free:0,total:0};
  try{const stats=fs.statfsSync(this.root);drive={free:Number(stats.bavail)*Number(stats.bsize),total:Number(stats.blocks)*Number(stats.bsize)};}catch{}
  const counts=this.db.prepare("SELECT COUNT(*) ports, COALESCE(SUM(json_extract(value,'$.ready')=1),0) ready FROM portmeta WHERE json_valid(value)").get();
  const summary={...totals,categories,platforms,drive,...counts,scanDate:getSetting(this.db,'scanDate',null),root:this.root,jobs:this.jobs(),recent:this.activity(6)};
  if(includeDuplicates)summary.duplicates=this.duplicateStats();
  return summary;
 }

 files(q={}){const where=['quarantined=0'];if(q.missingArt)where.push("NOT EXISTS (SELECT 1 FROM art_overrides o WHERE o.target=files.id) AND NOT EXISTS (SELECT 1 FROM artwork a WHERE a.id=files.id)");const args=[];if(q.category){where.push('category=?');args.push(q.category);}if(q.platform){where.push('platform=?');args.push(q.platform);}if(q.gamesOnly){where.push('game=1');}if(q.favorite){where.push('favorite=1');}if(q.search){where.push('(title LIKE ? OR name LIKE ? OR path LIKE ?)');const s='%'+String(q.search).slice(0,200)+'%';args.push(s,s,s);}if(q.configOnly){where.push("ext IN ('.ini','.cfg','.toml','.json','.xml','.yaml','.yml','.conf','.txt','.md','.properties')");where.push("path NOT LIKE '%keys%' AND path NOT LIKE '%token%' AND size<2097152");}const order={name:'title COLLATE NOCASE ASC',size:'size DESC',recent:'mtime DESC'}[q.sort]||'title COLLATE NOCASE ASC';const limit=Math.max(1,Math.min(100,Number(q.limit)||36)),offset=Math.max(0,Number(q.offset)||0);const filter=where.join(' AND ');
  const enrichMissing = items => {
   if (q.category !== 'roms' || !q.gamesOnly) return items;
   const launcherMap = new Map(this.db.prepare('SELECT id, path FROM launchers').all().map(l => [l.id, l.path]));
   const emuCache = new Map();
   const hasEmulator = plat => {
    if (emuCache.has(plat)) return emuCache.get(plat);
    const id = getSetting(this.db, 'emulator:' + plat, null);
    const exe = id ? launcherMap.get(id) : null;
    const ok = Boolean(exe && fs.existsSync(exe));
    emuCache.set(plat, ok);
    return ok;
   };
   return items.map(f => {
    if (!fs.existsSync(f.path)) {
     return {...f, missingLabel: 'Falta archivo', missingReason: 'El archivo del juego ya no está en esa ruta.'};
    }
    if (f.platform === 'otros') return {...f, missingLabel: '¿De qué consola es?', missingReason: 'Abrí la ficha y elegí la consola.'};
    if (f.platform && f.platform !== 'pc' && !hasEmulator(f.platform)) {
     return {...f, missingLabel: 'Falta emulador', missingReason: 'Asigná un emulador para esta consola en Ajustes → Emuladores.'};
    }
    return f;
   });
  };
  if(q.groupGames&&q.category==='roms'&&q.gamesOnly){
   const filtered='SELECT *, '+GAME_IDENTITY+' identity, '+HAS_ART+' hasArt FROM files WHERE '+filter;
   const groups='PARTITION BY platform,identity';
   const total=this.db.prepare('SELECT COUNT(*) n FROM (SELECT 1 FROM ('+filtered+') GROUP BY platform,identity)').get(...args).n;
   const rank="favorite DESC, CASE ext WHEN '.m3u' THEN 0 WHEN '.chd' THEN 1 WHEN '.cue' THEN 2 WHEN '.bin' THEN 4 ELSE 3 END, hasArt DESC, path COLLATE NOCASE";
   const sql='WITH candidates AS ('+filtered+'), ranked AS (SELECT *, row_number() OVER ('+groups+' ORDER BY '+rank+') choice, count(*) OVER ('+groups+') variantCount, first_value(id) OVER ('+groups+' ORDER BY hasArt DESC, '+rank+') artId FROM candidates) SELECT * FROM ranked WHERE choice=1 ORDER BY '+order+', id LIMIT ? OFFSET ?';
   return{items:enrichMissing(this.db.prepare(sql).all(...args,limit,offset)),total,limit,offset};
  }
  const total=this.db.prepare('SELECT COUNT(*) n FROM files WHERE '+filter).get(...args).n;
  const items=enrichMissing(this.db.prepare('SELECT * FROM files WHERE '+filter+' ORDER BY '+order+' LIMIT ? OFFSET ?').all(...args,limit,offset));
  return{items,total,limit,offset};
 }

 gameVariants(id){
  const current=this.db.prepare("SELECT platform, "+GAME_IDENTITY+" identity FROM files WHERE id=? AND game=1 AND category='roms' AND quarantined=0").get(id);
  if(!current)return [];
  return this.db.prepare("SELECT * FROM files WHERE platform=? AND ("+GAME_IDENTITY+")=? AND game=1 AND category='roms' AND quarantined=0 ORDER BY name COLLATE NOCASE,path LIMIT 100").all(current.platform,current.identity);
 }

 viewPreferences(){
  return Object.fromEntries(this.db.prepare("SELECT key,value FROM settings WHERE key GLOB 'view:*'").all().map(row=>[row.key.slice(5),JSON.parse(row.value)]));
 }

 saveViewPreference({view,field,value}){
  const views=['send','library','ports','covers','files','bios','bios-config','community-awesome','community-portintegration'];
  const fields=['search','category','platform','sort','view','localView','exploreView','favorite','tab','provider','os','state','kind','missing','type','status'];
  if(!views.includes(view)||!fields.includes(field)||!(typeof value==='boolean'||typeof value==='string'&&value.length<=200))throw Error('Filtro inválido.');
  const name='view:'+view;
  const previous=getSetting(this.db,name,{});
  if(previous[field]!==value)setSetting(this.db,name,{...previous,[field]:value});
  return true;
 }

 /** Everything playable in one list: games for an emulator and ports, by name. */
 library({kind='all',platform='',search='',offset=0,limit=36}={}){
  const words=String(search).toLowerCase().trim();
  const every=this.ports().filter(p=>!p.announced),favorites=new Set(getSetting(this.db,'portFavorites',[]));
  const count=sql=>this.db.prepare("SELECT COUNT(*) n FROM (SELECT 1 FROM files WHERE category='roms' AND game=1 AND quarantined=0"+sql+" GROUP BY platform,"+GAME_IDENTITY+')').get().n;
  const counts={roms:count(''),ports:every.length,favorites:count(' AND favorite=1')+every.filter(p=>favorites.has(p.id)).length,unknown:count(" AND platform='otros'"),updates:every.filter(p=>p.updateAvailable).length};
  counts.all=counts.roms+counts.ports;
  const wantsPorts=!platform&&['all','ports','favorites','updates'].includes(kind),wantsRoms=!['ports','updates'].includes(kind);
  const ports=(wantsPorts?every:[]).filter(p=>(!words||p.title.toLowerCase().includes(words))&&(kind!=='favorites'||favorites.has(p.id))&&(kind!=='updates'||p.updateAvailable))
   .map(p=>({...p,kind:'port',favorite:favorites.has(p.id)})).sort((a,b)=>a.title.localeCompare(b.title,'es'));
  const query={category:'roms',gamesOnly:true,groupGames:true,search,platform:kind==='unknown'?'otros':platform,favorite:kind==='favorites'};
  const romTotal=wantsRoms?this.files({...query,limit:1}).total:0,total=romTotal+ports.length;
  const start=Math.max(0,Math.min(Number(offset)||0,total)),size=Math.max(1,Math.min(60,Number(limit)||36));
  // Ports first: there are few of them, and a page never mixes a partial count of games.
  const items=ports.slice(start,start+size);
  if(wantsRoms&&items.length<size)items.push(...this.files({...query,limit:size-items.length,offset:Math.max(0,start-ports.length)}).items.map(f=>({...f,kind:'rom'})));
  return {items,total,offset:start,limit:size,counts,consoles:this.db.prepare("SELECT platform,COUNT(*) games FROM files WHERE category='roms' AND game=1 AND quarantined=0 GROUP BY platform ORDER BY games DESC").all()};
 }
 favoritePort(id,value){this.port(id);const all=new Set(getSetting(this.db,'portFavorites',[]));if(value)all.add(id);else all.delete(id);setSetting(this.db,'portFavorites',[...all]);this.notify();return true;}

 /** What an installed port still needs from the player, and which games of the library fit. */
 portPlace(port){
  const launcher=port.launcherId&&this.db.prepare('SELECT path FROM launchers WHERE id=?').get(port.launcherId);
  const root=launcher&&fs.existsSync(launcher.path)?path.dirname(launcher.path):port.folder;
  if(!root||!fs.existsSync(root))return null;
  let extra=port.requirement||'';
  for(const name of ['README_original.md','LEEME_ES.md'])try{extra+='\n\n'+fs.readFileSync(path.join(port.folder,name),'utf8').slice(0,200000);}catch{}
  return {root:this.locate(root),...Needs.detect(root,extra)};
 }
 portNeeds(id){
  const port=this.port(id),place=this.portPlace(port);
  if(!place)return {state:'unknown'};
  const {root,hint,asks}=place;
  if(!hint)return asks?{state:'asks',text:asks}:{state:'unknown'};
  const files=Needs.present(root,hint),base={folder:hint.folder==='.'?'':hint.folder,filename:hint.filename,extensions:hint.extensions,text:hint.text};
  if(files.length)return {state:'ready',files,...base};
  const words=text=>new Set(text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>1&&!['the','of','de','and','port','recompiled','recomp','edition','pc'].includes(w)));
  const wanted=words(port.title);
  const matches=this.db.prepare("SELECT id,title,name,platform,path,size FROM files WHERE category='roms' AND game=1 AND quarantined=0").all().filter(f=>Needs.accepts(hint,f.path)&&!S.inside(root,f.path))
   .map(f=>({...f,score:[...words(f.title)].filter(w=>wanted.has(w)).length})).filter(f=>f.score).sort((a,b)=>b.score-a.score||a.title.length-b.title.length).slice(0,6);
  return {state:'missing',matches,...base};
 }
 async placeOriginal({id,fileId,file}){
  const port=this.port(id),place=this.portPlace(port);
  if(!place?.hint)throw Error('No sabemos en qué carpeta pide el juego este port.');
  const source=fileId?this.file(fileId).path:file,placed=await Needs.place(place.root,place.hint,source);
  const found=port.found?{}:{ready:port.ready};
  this.db.prepare('UPDATE portmeta SET value=? WHERE id=?').run(JSON.stringify({...port,...found,custom:{...port.custom,romPath:source}}),id);
  this.audit('port','Juego original colocado',{port:port.title,files:placed.map(p=>path.basename(p))});this.notify(true);
  return this.portNeeds(id);
 }

 /** Other folders with games, besides the main one. */
 folders(){return getSetting(this.db,'gameFolders',[]).filter(folder=>fs.existsSync(folder));}
 addFolder(folder){
  const value=path.resolve(folder),all=[this.root,...getSetting(this.db,'gameFolders',[])];
  if(value===path.parse(value).root||S.protectedPath(value)||fs.lstatSync(value).isSymbolicLink()||!fs.statSync(value).isDirectory())throw Error('Elegí una carpeta con juegos, no un disco entero ni una carpeta de Windows.');
  if(all.some(item=>S.inside(item,value)))throw Error('Esa carpeta ya está incluida.');
  if(all.some(item=>S.inside(value,item)))throw Error('Esa carpeta contiene a otra que ya está en la biblioteca.');
  setSetting(this.db,'gameFolders',[...all.slice(1),value]);this.start('scan');return this.settings();
 }
 removeFolder(folder){
  const all=getSetting(this.db,'gameFolders',[]);if(!all.includes(folder))throw Error('Esa carpeta no está en la biblioteca.');
  setSetting(this.db,'gameFolders',all.filter(item=>item!==folder));
  for(const row of this.db.prepare('SELECT id,path FROM files').all())if(S.inside(folder,row.path))this.db.prepare('DELETE FROM files WHERE id=?').run(row.id);
  for(const port of this.ports())if(port.found&&S.inside(folder,port.folder))this.db.prepare('DELETE FROM portmeta WHERE id=?').run(port.id);
  this.notify(true);return this.settings();
 }
 /** Checks that a path is inside one of the library's folders. */
 locate(file,options){return S.safePath([this.root,...this.folders()].find(root=>S.inside(root,file)&&path.resolve(root)!==path.resolve(file))||this.root,file,options);}

 setPlatform({id,platform,folder}){
  const f=this.file(id);
  if(!Identify.CONSOLES.includes(platform)&&!S.PLATFORM_NAMES[platform])throw Error('Elegí una consola de la lista.');
  const target=folder?path.dirname(f.path):f.path;
  this.db.prepare('INSERT OR REPLACE INTO platform_overrides VALUES(?,?)').run(target,platform);
  let changed=0;
  for(const row of this.db.prepare("SELECT id,path FROM files WHERE category='roms' AND game=1"+(folder?" AND platform='otros'":' AND id=?')).all(...(folder?[]:[id])))
   if(!folder||S.inside(target,row.path)){this.db.prepare('UPDATE files SET platform=? WHERE id=?').run(platform,row.id);changed++;}
  this.notify(true);return changed;
 }

 /** Programs seen while looking for games: ports to list and emulators to use. */
 registerFound({programs=[],emulators=[]}={}){
  const known=this.ports(),launchers=new Map(this.launchers().map(item=>[item.path.toLowerCase(),item.id]));
  for(const {folder,exe} of programs){
   if(known.some(p=>p.folder&&(S.inside(p.folder,folder)||S.inside(folder,p.folder))))continue;
   const id='local:'+S.stableId(folder),title=Identify.programTitle([this.root,...this.folders()].find(root=>S.inside(root,folder))||this.root,folder);
   const launcherId=this.registerLauncher({id:'port:'+id,name:title,path:exe,kind:'port'});
   this.db.prepare('INSERT OR IGNORE INTO portmeta VALUES(?,?)').run(id,JSON.stringify({id,title,folder,launcherId,found:true,ready:true,platforms:['windows'],status:'Encontrado en tu carpeta de juegos.',custom:{}}));
  }
  for(const exe of emulators){
   const platforms=Identify.emulatorFor(exe)||[];
   const id=launchers.get(exe.toLowerCase())||this.registerLauncher({name:path.basename(exe,path.extname(exe)),path:exe,platform:platforms[0]||'',kind:'emulator'});
   for(const platform of platforms)if(!getSetting(this.db,'emulator:'+platform,null))setSetting(this.db,'emulator:'+platform,id);
  }
 }

 file(id){const f=this.db.prepare('SELECT * FROM files WHERE id=?').get(id);if(!f)throw Error('Archivo no encontrado en el índice.');this.locate(f.path);return f;}

 favorite(id,v){this.file(id);this.db.prepare('UPDATE files SET favorite=? WHERE id=?').run(v?1:0,id);this.notify();return true;}

 activity(limit=100){return this.db.prepare('SELECT * FROM operations ORDER BY id DESC LIMIT ?').all(Math.min(500,Number(limit)||100)).map(a=>({...a,details:JSON.parse(a.details||'{}'),undo:!!a.undo}));}

 recentGames(){
  const rows=this.db.prepare("SELECT date,details FROM operations WHERE type='ejecucion' AND title='Programa abierto' ORDER BY id DESC LIMIT 120").all();
  const recent=[];
  const seen=new Set();
  const ports=this.db.prepare('SELECT value FROM portmeta').all().map(row=>JSON.parse(row.value));
  const launchers=new Map(this.db.prepare('SELECT id,name,path,platform FROM launchers').all().map(launcher=>[launcher.id,launcher]));
  for(const row of rows){
   const details=JSON.parse(row.details);
   let target=details.play;
   if(!Object.hasOwn(details,'play')){
    // Older versions recorded a launcher name and, for emulation, the ROM filename.
    if(details.file){
     const candidates=[...launchers.values()].filter(l=>l.name===details.name);
     const matches=this.db.prepare("SELECT id,platform FROM files WHERE name=? AND category='roms' AND game=1 AND quarantined=0").all(details.file);
     const narrowed=matches.filter(f=>candidates.some(l=>l.platform===f.platform||getSetting(this.db,'emulator:'+f.platform,null)===l.id));
     const unique=narrowed.length===1?narrowed:matches;
     if(unique.length===1)target={kind:'rom',id:unique[0].id};
    }else{
     const matches=ports.filter(p=>launchers.get(p.launcherId)?.name===details.name);
     if(matches.length===1)target={kind:'port',id:matches[0].id};
    }
   }
   if(!target)continue;
   const port=target.kind==='port'?ports.find(p=>p.id===target.id):null;
   const file=target.kind==='rom'?this.db.prepare("SELECT id,title,path,platform, "+GAME_IDENTITY+" identity FROM files WHERE id=? AND category='roms' AND game=1 AND quarantined=0").get(target.id):null;
   const item=port||file;
   if(!item||!fs.existsSync(port?launchers.get(port.launcherId)?.path||'':file.path))continue;
   const identity=port?'port:'+port.id:file.platform+':'+file.identity;
   if(seen.has(identity))continue;
   const artId=port?S.stableId('port:'+port.id):file.id;
   const art=this.artwork(artId);
   seen.add(identity);
   recent.push({...target,title:item.title,platform:port?'pc':file.platform,date:row.date,art:art?`todoart://art/${artId}`:null});
   if(recent.length===16)break;
  }
  return recent;
 }

 jobs(){return this.db.prepare('SELECT * FROM jobs ORDER BY updated DESC LIMIT 20').all();}

 start(type,scope){if(!['scan','hash','covers'].includes(type))throw Error('Trabajo desconocido.');const existing=this.db.prepare("SELECT id FROM jobs WHERE type=? AND status IN ('activo','pausado')").get(type);if(existing)return existing.id;const id=crypto.randomUUID();this.db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?,?)').run(id,type,'activo',0,type==='scan'?'Leyendo carpetas…':type==='covers'?'Buscando portadas…':'Buscando archivos del mismo tamaño…','{}',new Date().toISOString());const worker=new Worker(path.join(__dirname,'worker.cjs'),{workerData:{type,root:this.root,folders:this.folders(),db:this.dbPath,scope}});this.workers.set(id,worker);worker.on('message',m=>{if(m.type==='progress'){this.db.prepare('UPDATE jobs SET progress=?,message=?,detail=?,updated=? WHERE id=?').run(m.progress,m.message,JSON.stringify(m.detail),new Date().toISOString(),id);}else{const status=m.type==='done'?'completado':m.type==='cancelled'?'cancelado':'error';this.db.prepare('UPDATE jobs SET status=?,progress=?,message=?,detail=?,updated=? WHERE id=?').run(status,m.type==='done'?1:0,m.message||(type==='scan'?'Biblioteca actualizada':type==='covers'?'Portadas actualizadas':'Análisis completado'),JSON.stringify(m.result||{}),new Date().toISOString(),id);if(m.type==='done'&&type==='scan'){setSetting(this.db,'scanDate',new Date().toISOString());this.importPorts();this.registerFound(m.result);}this.audit(type,m.type==='done'?(type==='scan'?'Carpetas analizadas':type==='covers'?'Gestión de portadas terminada':'Análisis SHA256 terminado'):(m.message||status),m.result||{});this.workers.delete(id);if(type==='covers'||type==='scan')this.artCache.clear();}this.notify(m.type!=='progress');});worker.on('error',e=>{this.db.prepare("UPDATE jobs SET status='error',message=? WHERE id=?").run(e.message,id);this.workers.delete(id);this.notify(true);});this.notify();return id;}

 controlJob(id,action){if(Community.control(this,id,action))return true;const w=this.workers.get(id);if(!w)throw Error('El trabajo ya terminó.');if(!['pause','resume','cancel'].includes(action))throw Error('Acción inválida');w.postMessage(action);this.db.prepare('UPDATE jobs SET status=?,message=? WHERE id=?').run(action==='pause'?'pausado':'activo',action==='pause'?'Pausado':action==='cancel'?'Cancelando…':'Continuando…',id);this.notify();return true;}

 duplicateStats(){const r=this.db.prepare('SELECT COUNT(*) groups,COALESCE(SUM(bytes),0) bytes FROM (SELECT (COUNT(*)-1)*size bytes FROM files NOT INDEXED WHERE sha256 IS NOT NULL AND size>0 AND quarantined=0 GROUP BY sha256,size HAVING COUNT(*)>1)').get();const candidates=this.db.prepare("SELECT COALESCE(SUM(n),0) files,COALESCE(SUM(bytes),0) bytes FROM (SELECT COUNT(*) n,SUM(size) bytes FROM files NOT INDEXED WHERE category='roms' AND quarantined=0 AND size>0 AND sha256 IS NULL GROUP BY size HAVING COUNT(*)>1)").get();return{...r,candidates};}

 duplicates(){return this.db.prepare('SELECT sha256,size,COUNT(*) copies FROM files WHERE sha256 IS NOT NULL AND quarantined=0 AND size>0 GROUP BY sha256,size HAVING COUNT(*)>1 ORDER BY size*(COUNT(*)-1) DESC LIMIT 100').all().map(g=>({...g,files:this.db.prepare('SELECT * FROM files WHERE sha256=? AND size=? AND quarantined=0 ORDER BY path').all(g.sha256,g.size)}));}

 async deleteDuplicates(ids,confirmation){if(confirmation!=='ELIMINAR'||!Array.isArray(ids)||!ids.length||ids.length>100)throw Error('Revisá la selección y escribí ELIMINAR.');const files=ids.map(id=>this.file(id));for(const f of files){S.safePath(this.root,f.path,{write:true,protect:this.settings().protectedPaths});if(!f.sha256)throw Error('Hace falta SHA256 completo.');const keep=this.db.prepare('SELECT * FROM files WHERE sha256=? AND size=? AND quarantined=0').all(f.sha256,f.size).find(x=>!ids.includes(x.id)&&fs.existsSync(x.path));if(!keep)throw Error('Hay que conservar una copia de cada grupo.');if(await S.hashFile(keep.path)!==f.sha256||await S.hashFile(f.path)!==f.sha256)throw Error('Los archivos cambiaron; volvé a analizarlos.');}let bytes=0;for(const f of files){await fs.promises.unlink(f.path);this.db.prepare('DELETE FROM files WHERE id=?').run(f.id);bytes+=f.size;}this.audit('eliminacion',`${files.length} copias idénticas eliminadas`,{bytes,files:files.map(f=>f.path)});return bytes;}

 async undoImport(id){const a=this.db.prepare('SELECT undo FROM operations WHERE id=?').get(id);if(!a?.undo)throw Error('No hay una importación para restaurar.');const u=JSON.parse(a.undo);if(u.type!=='imports')return this.undo(id);for(const f of u.files){S.safePath(this.root,f.to,{write:true,protect:this.settings().protectedPaths});if(S.protectedPath(f.from,this.settings().protectedPaths,this.root)||fs.existsSync(f.from)||!fs.existsSync(f.to)||fs.statSync(f.to).size!==f.size)throw Error('Los archivos o sus destinos cambiaron; no se sobrescribe.');}for(const f of u.files){await fs.promises.mkdir(path.dirname(f.from),{recursive:true});await this.moveFile(f.to,f.from);this.db.prepare('DELETE FROM files WHERE path=?').run(f.to);}this.db.prepare("UPDATE operations SET undo=NULL,status='deshecho' WHERE id=?").run(id);this.audit('restauracion','Importación deshecha',{operation:id,files:u.files.length});return true;}

 async quarantine(ids){if(!Array.isArray(ids)||!ids.length||ids.length>100)throw Error('Seleccioná entre 1 y 100 archivos.');const destRoot=path.join(this.root,'por_revisar','duplicados',new Date().toISOString().replace(/[:.]/g,'-'));const files=ids.map(id=>this.file(id));for(const f of files){S.safePath(this.root,f.path,{write:true,protect:this.settings().protectedPaths});if(!f.sha256)throw Error('Primero hay que confirmar los duplicados por SHA256.');const keep=this.db.prepare('SELECT * FROM files WHERE sha256=? AND size=? AND quarantined=0').all(f.sha256,f.size).find(x=>!ids.includes(x.id)&&fs.existsSync(x.path));if(!keep)throw Error('Tenés que conservar una copia de cada grupo.');if(await S.hashFile(f.path)!==f.sha256||await S.hashFile(keep.path)!==f.sha256)throw Error('Un archivo cambió; volvé a analizar el grupo.');}const moved=[];for(const f of files){const dest=S.safePath(this.root,path.join(destRoot,path.relative(this.root,f.path)),{write:true});await fs.promises.mkdir(path.dirname(dest),{recursive:true});if(fs.existsSync(dest))throw Error('Ya existe el destino.');await fs.promises.rename(f.path,dest);this.db.prepare('UPDATE files SET path=?,quarantined=1 WHERE id=?').run(dest,f.id);moved.push({id:f.id,from:f.path,to:dest});}this.audit('cuarentena',`${moved.length} duplicados apartados`,{files:moved},{type:'moves',files:moved});return moved.length;}

 async undo(id){const a=this.db.prepare('SELECT * FROM operations WHERE id=?').get(id);if(!a||!a.undo)throw Error('Esta operación no se puede deshacer.');const undo=JSON.parse(a.undo);if(undo.type==='moves'){for(const f of undo.files){S.safePath(this.root,f.from,{write:true,protect:this.settings().protectedPaths});S.safePath(this.root,f.to,{write:true,protect:this.settings().protectedPaths});if(fs.existsSync(f.from)||!fs.existsSync(f.to))throw Error('El origen o destino cambió; no se sobrescribe nada.');}for(const f of undo.files){await fs.promises.mkdir(path.dirname(f.from),{recursive:true});await fs.promises.rename(f.to,f.from);this.db.prepare('UPDATE files SET path=?,quarantined=0 WHERE id=?').run(f.from,f.id);}}else if(undo.type==='config'){const p=S.safePath(this.root,undo.path,{write:true,protect:this.settings().protectedPaths});const backup=S.safePath(this.root,undo.backup);if(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')!==undo.afterHash)throw Error('El archivo cambió después de guardarlo. No se sobrescribe.');fs.copyFileSync(backup,p);}else throw Error('Acción de restauración desconocida.');this.db.prepare('UPDATE operations SET undo=NULL,status=? WHERE id=?').run('deshecho',id);this.audit('restauracion','Cambio deshecho',{operation:id});return true;}

 readConfig(id){const f=this.file(id);if(!S.CONFIG_EXT.has(f.ext)||f.size>2*1024**2||/keys|token|password|secret|\.env/i.test(f.name))throw Error('Ese archivo no se admite en el editor.');return{file:f,text:fs.readFileSync(f.path,'utf8'),hash:crypto.createHash('sha256').update(fs.readFileSync(f.path)).digest('hex')};}

 saveConfig(id,text,expectedHash){if(typeof text!=='string'||Buffer.byteLength(text)>2*1024**2)throw Error('La configuración supera el límite del editor.');const old=this.readConfig(id);S.safePath(this.root,old.file.path,{write:true,protect:this.settings().protectedPaths});if(old.hash!==expectedHash)throw Error('La configuración cambió fuera de la aplicación. Volvé a abrirla.');if(old.file.ext==='.json')try{JSON.parse(text);}catch{throw Error('El JSON tiene errores; no se guardó.');}const backup=path.join(this.stateDir,'backups',crypto.randomUUID()+old.file.ext);fs.mkdirSync(path.dirname(backup),{recursive:true});fs.copyFileSync(old.file.path,backup);const tmp=old.file.path+'.todojuegos.tmp';fs.writeFileSync(tmp,text,{flag:'wx'});fs.renameSync(tmp,old.file.path);const hash=crypto.createHash('sha256').update(text).digest('hex');this.audit('configuracion','Configuración guardada',{path:old.file.path},{type:'config',path:old.file.path,backup,afterHash:hash});return this.readConfig(id);}

 launchers(){return this.db.prepare('SELECT * FROM launchers ORDER BY name COLLATE NOCASE').all().map(a=>({...a,metadata:JSON.parse(a.metadata||'{}'),exists:fs.existsSync(a.path)}));}

 registerLauncher({name,path:exe,args='',platform='',kind='emulator',id}){this.locate(exe);if(!fs.existsSync(exe)||!['.exe','.cmd','.bat','.appimage','.sh'].includes(path.extname(exe).toLowerCase()))throw Error('Elegí un programa dentro de TodoJuegos.');if(!name?.trim())throw Error('Falta el nombre.');const key=id||crypto.randomUUID();this.db.prepare('INSERT INTO launchers(id,name,path,args,platform,kind,cwd) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,path=excluded.path,args=excluded.args,platform=excluded.platform,kind=excluded.kind,cwd=excluded.cwd').run(key,String(name).slice(0,200),exe,args,String(platform).slice(0,50),kind,path.dirname(exe));this.audit('lanzador','Programa registrado',{name,path:exe});return key;}

 async launch({launcherId,fileId,portId},{returnProcess=false,trackGame=true}={}){
  if(portId){launcherId=this.port(portId).launcherId;if(!launcherId)throw Error('Este port no tiene un ejecutable vinculado.');}
  let l;if(launcherId)l=this.db.prepare('SELECT * FROM launchers WHERE id=?').get(launcherId);else if(fileId){const f=this.file(fileId);const id=getSetting(this.db,'emulator:'+f.platform,null);l=this.db.prepare('SELECT * FROM launchers WHERE id=?').get(id||'');if(!l)throw Error('Asigná un emulador a esta plataforma en Emuladores.');}if(!l)throw Error('No se encontró el lanzador.');this.locate(l.path);if(path.basename(l.path).toLowerCase()==='configurar_windows.cmd'){const row=this.db.prepare("SELECT value FROM portmeta WHERE json_extract(value,'$.launcherId')=? OR json_extract(value,'$.configuratorId')=?").get(l.id,l.id);if(row)PortUpdates.syncOrbitalsLauncher(this.root,JSON.parse(row.value),l.path);}if(!fs.existsSync(l.path))throw Error('El ejecutable ya no está en esa ruta.');const f=fileId?this.file(fileId):null;const args=S.parseArgs(l.args).map(a=>a.replaceAll('{rom}',f?.path||'').replaceAll('{root}',this.root));if(f&&!l.args.includes('{rom}'))args.push(f.path);const play=trackGame?(f?.category==='roms'&&f.game?{kind:'rom',id:f.id}:portId?{kind:'port',id:portId}:null):null;if(this.test){this.audit('ejecucion','Ejecución de prueba',{path:l.path,args});if(play)this.audit('ejecucion','Programa abierto',{name:l.name,file:f?.name,play});return{path:l.path,args};}let child;const ext=path.extname(l.path).toLowerCase();if(['.cmd','.bat'].includes(ext)){if(args.length||/[%!\r\n"]/g.test(l.path))throw Error('Para pasar argumentos elegí un .exe directo.');child=spawn(process.env.ComSpec||'cmd.exe',['/d','/s','/c',`""${l.path}""`],{cwd:l.cwd||path.dirname(l.path),detached:true,stdio:'ignore',windowsHide:true,windowsVerbatimArguments:true});}else{child=spawn(l.path,args,{cwd:l.cwd||path.dirname(l.path),detached:true,stdio:'ignore',shell:false});}await new Promise((ok,no)=>{child.once('spawn',ok);child.once('error',no);});if(play){this.onGameStart(play);child.once('exit',()=>this.onGameExit(play));}child.unref();this.audit('ejecucion','Programa abierto',{name:l.name,file:f?.name,play});return returnProcess?{pid:child.pid}:true;}

 portFocusExecutable(launcherId){
  const row=this.db.prepare('SELECT metadata FROM launchers WHERE id=?').get(launcherId);
  const relative=JSON.parse(row?.metadata||'{}').focusExecutable;
  if(!relative)return null;
  return S.safePath(this.root,path.join(this.root,relative));
 }

 assignEmulator(platform,id){if(!this.db.prepare('SELECT id FROM launchers WHERE id=?').get(id))throw Error('Emulador no encontrado.');setSetting(this.db,'emulator:'+platform,id);this.notify();return true;}

 setPortLauncher(id,exe){const p=this.port(id);const launcherId=this.registerLauncher({name:p.title,path:exe,kind:'port',id:p.launcherId||'port:'+id});p.launcherId=launcherId;this.db.prepare('UPDATE portmeta SET value=? WHERE id=?').run(JSON.stringify(p),id);return p;}

 async configurePort(id){const p=this.port(id);if(p.configuratorId)return this.launch({launcherId:p.configuratorId},{trackGame:false});const known={links_awakening:['windows/LAS Recomp/lasrecomp.exe',[],{LARECOMP_DATA_ROOT:path.join(p.folder,'datos')}],savagewind:['windows/Savage Wind/savagewind.exe',['--config'],{SAVAGEWIND_DATA_ROOT:path.join(p.folder,'datos')}],bt3:['windows/Tenkaichi3Decomp/Tenkaichi3Decomp-setup.exe',[],{}],hercules:['windows/Hercules_Recompiled.exe',[],{}],spartan:['windows/spartanport-windows/SpartanPort.exe',[],{}],ctr_windows:['Configurar_Windows.cmd',[],{}],ctr_online:['Configurar_Windows.cmd',[],{}]};if(!known[id])return this.launch({launcherId:p.launcherId});const [rel,args,env]=known[id];const exe=S.safePath(this.root,path.join(p.folder,rel));if(!fs.existsSync(exe))throw Error('No se encuentra el configurador. Elegí el ejecutable del port.');if(this.test)return{path:exe,args,env};if(exe.endsWith('.cmd')){const lid=this.registerLauncher({name:p.title+' · configuración',path:exe,kind:'config',id:'config:'+id});return this.launch({launcherId:lid});}const child=spawn(exe,args,{cwd:path.dirname(exe),env:{...process.env,...env},detached:true,stdio:'ignore',shell:false});await new Promise((ok,no)=>{child.once('spawn',ok);child.once('error',no);});if(play&&this.onGameExit)child.once('exit',()=>this.onGameExit(play));child.unref();this.audit('configuracion','Configurador del port abierto',{port:p.title});return true;}

 async moveFile(source,destination){try{await fs.promises.rename(source,destination);}catch(e){if(e.code!=='EXDEV')throw e;await fs.promises.copyFile(source,destination,fs.constants.COPYFILE_EXCL);const [a,b]=await Promise.all([S.hashFile(source),S.hashFile(destination)]);if(a!==b)throw Error('La copia entre unidades no coincide; el original se conserva.');await fs.promises.unlink(source);}}

 importPlan(sources,cat,platform){if(!S.CATEGORIES.includes(cat)||!['roms','bios','dlc','actualizaciones','texturas','themes','instaladores','sistemas','ports','emuladores'].includes(cat))throw Error('Categoría inválida.');if(!/^[a-z0-9_-]{1,50}$/i.test(platform))throw Error('Usá un identificador de plataforma, por ejemplo psx o switch.');if(!Array.isArray(sources)||!sources.length||sources.length>500)throw Error('Elegí de 1 a 500 archivos.');const destDir=S.safePath(this.root,path.join(this.root,cat,platform),{write:true});const plan=sources.map(source=>{const src=path.resolve(source);if(S.protectedPath(src,this.settings().protectedPaths,this.root))throw Error('El origen está protegido o pertenece al sistema.');const stat=fs.lstatSync(src);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Sólo se importan archivos reales.');const destination=S.safePath(this.root,path.join(destDir,path.basename(src)),{write:true,protect:this.settings().protectedPaths});if(src.toLowerCase()===destination.toLowerCase())throw Error('Un archivo ya está en ese destino.');return{source:src,destination,size:stat.size,exists:fs.existsSync(destination)};});if(new Set(plan.map(a=>a.destination.toLowerCase())).size!==plan.length)throw Error('Hay nombres repetidos en la selección.');return plan;}

 startImport(plan){if(plan.some(p=>p.exists))throw Error('Hay nombres existentes. Elegí otra plataforma/subcarpeta o revisá duplicados.');const id=crypto.randomUUID();this.db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?,?)').run(id,'import','activo',0,'Moviendo archivos','{}',new Date().toISOString());(async()=>{const moved=[];try{for(const f of plan){S.safePath(this.root,f.destination,{write:true,protect:this.settings().protectedPaths});if(S.protectedPath(f.source,this.settings().protectedPaths,this.root)||fs.existsSync(f.destination)||fs.statSync(f.source).size!==f.size)throw Error('El origen o destino cambió; no se sobrescribe.');await fs.promises.mkdir(path.dirname(f.destination),{recursive:true});await this.moveFile(f.source,f.destination);moved.push({from:f.source,to:f.destination,size:f.size});this.db.prepare('UPDATE jobs SET progress=?,message=?,updated=? WHERE id=?').run(moved.length/plan.length,`${moved.length}/${plan.length} · ${path.basename(f.destination)}`,new Date().toISOString(),id);this.notify();}this.db.prepare("UPDATE jobs SET status='completado',message='Importación terminada' WHERE id=?").run(id);this.audit('importacion',`${moved.length} archivos movidos`,{files:moved},{type:'imports',files:moved});this.start('scan');}catch(e){this.db.prepare("UPDATE jobs SET status='error',message=? WHERE id=?").run(e.message,id);this.audit('error','Importación incompleta',{error:e.message,files:moved},moved.length?{type:'imports',files:moved}:null);}this.notify();})();return id;}

 importPorts(){this.discoverPorts();}

 discoverPorts(){const known=this.ports();for(const system of ['pc','switch']){const base=path.join(this.root,'ports',system);if(!fs.existsSync(base))continue;for(const d of fs.readdirSync(base,{withFileTypes:true})){if(!d.isDirectory()||d.isSymbolicLink())continue;const folder=path.join(base,d.name);if(known.some(p=>p.folder.toLowerCase()===folder.toLowerCase()||S.inside(folder,p.folder)))continue;const id='local:'+S.stableId(folder);let launcherId=null;const exe=this.findExecutables(folder,2).find(p=>!/setup|install|update|crashpad|redist/i.test(path.basename(p)));if(system==='pc'&&exe)launcherId=this.registerLauncher({id:'port:'+id,name:d.name,path:exe,kind:'port'});this.db.prepare('INSERT OR IGNORE INTO portmeta VALUES(?,?)').run(id,JSON.stringify({id,title:d.name,folder,launcherId,ready:false,platforms:system==='pc'?['windows']:['switch'],status:'Detectado en disco; revisar requisitos y configuración.',custom:{}}));}}}

 ports(){
  const launcherPaths=new Map(this.db.prepare('SELECT id, path FROM launchers').all().map(l=>[l.id,l.path]));
  const missingForPort=p=>{
   if(p.folder&&!fs.existsSync(p.folder))return{missingLabel:'Falta carpeta',missingReason:'La carpeta del port ya no existe en disco.'};
   if(p.sourceOnly)return{missingLabel:'Falta compilar',missingReason:p.requirement||'Este proyecto solo incluye código fuente.'};
   if(p.announced)return{missingLabel:'Aún no publicado',missingReason:p.status||'Pendiente de publicación estable.'};
   const exePath=p.launcherId?launcherPaths.get(p.launcherId):null;
   if(p.launcherId&&(!exePath||!fs.existsSync(exePath)))return{missingLabel:'Falta ejecutable',missingReason:'El ejecutable vinculado ya no existe en esa ruta.'};
   if(!p.ready){
    const text=[p.requirement,p.status,p.notes].filter(Boolean).join(' ').toLowerCase();
    if(/\bbios\b/.test(text))return{missingLabel:'Falta BIOS',missingReason:p.requirement||p.status||'Este port requiere una BIOS original.'};
    if(/\b(claves?|keys\.txt|prod\.keys|title\.keys)\b/.test(text))return{missingLabel:'Faltan claves',missingReason:p.requirement||p.status||'Faltan claves del juego.'};
    if(/\b(juego|rom|iso|disco|nup|dump|apk|datos|volcado|copia|original|exefs|xex)\b/.test(text))return{missingLabel:'Falta el juego',missingReason:p.requirement||p.status||'Este port necesita los archivos de tu copia del juego.'};
    if(!p.launcherId)return{missingLabel:'Falta ejecutable',missingReason:p.requirement||p.status||'Elegí o instalá el ejecutable del port.'};
    return{missingLabel:'Falta preparar',missingReason:p.requirement||p.status||'Revisá la preparación inicial del port.'};
   }
   return{missingLabel:'',missingReason:''};
  };
  return this.db.prepare('SELECT value FROM portmeta').all().map(a=>{const p=JSON.parse(a.value);p.artId=S.stableId('port:'+p.id);const cover=this.db.prepare('SELECT path FROM art_overrides WHERE target=?').get(p.artId);if(cover&&fs.existsSync(cover.path))p.art='todoart://art/'+p.artId+'?v='+fs.statSync(cover.path).mtimeMs;const image=this.db.prepare('SELECT path FROM art_overrides WHERE target=?');for(const [field,part] of [['discArt','disc'],['spineArt','spine']]){const id=S.stableId('port-'+part+':'+p.id);const file=image.get(id);if(file&&fs.existsSync(file.path))p[field]='todoart://art/'+id+'?v='+fs.statSync(file.path).mtimeMs;}p.platforms=p.sourceOnly?[]:[...new Set([...(p.platforms||[]),...['windows','linux'].filter(os=>fs.existsSync(path.join(p.folder,os)))])];Object.assign(p,missingForPort(p));return p;}).sort((a,b)=>Number(b.ready)-Number(a.ready)||a.title.localeCompare(b.title));
 }

 port(id){const r=this.db.prepare('SELECT value FROM portmeta WHERE id=?').get(id);if(!r)throw Error('Port no encontrado.');return JSON.parse(r.value);}

 linkRom(id,fileId){const p=this.port(id),f=this.file(fileId);p.custom={...p.custom,romId:fileId,romPath:f.path};this.db.prepare('UPDATE portmeta SET value=? WHERE id=?').run(JSON.stringify(p),id);this.audit('port','ROM asociada al port',{port:p.title,rom:f.name});return p;}

 portInstructions(id){const p=this.port(id);for(const name of ['LEEME_ES.md','PENDIENTE.md','README_original.md']){const f=path.join(p.folder,name);if(fs.existsSync(f))return fs.readFileSync(S.safePath(this.root,f),'utf8').slice(0,250000);}return p.requirement||p.status||'Consultá la documentación del proyecto.';}

 async quiver(q){const key='catalog:'+JSON.stringify(q||{});try{const result=await Q.catalog(q);this.db.prepare('INSERT OR REPLACE INTO catalog VALUES(?,?,?)').run(key,JSON.stringify(result),new Date().toISOString());return{...result,offline:false};}catch(e){const cached=this.db.prepare('SELECT value,updated FROM catalog WHERE key=?').get(key);if(cached)return{...JSON.parse(cached.value),offline:true,updated:cached.updated,error:e.message};throw e;}}

 async quiverDetail(slug){
  const [detail,releases,readme]=await Promise.allSettled([Q.detail(slug),Q.releases(slug),Q.readme(slug)]);
  if(detail.status==='rejected')throw detail.reason;
  if(releases.status==='rejected')throw releases.reason;
  const items=releases.value.items.map(release=>({...release,assets:(release.assets||[]).map(asset=>{
   if(release.state!=='verified'||!['windows','linux','macos'].includes(asset.os))return asset;
   try{
    const local=Q.inspectInstall({root:this.root,slug,version:release.version,asset});
    return {...asset,local:{state:local.state,path:local.target}};
   }catch{return asset;}
  })}));
  return{...detail.value,releases:{...releases.value,items},readme:readme.status==='fulfilled'?readme.value.markdown:''};
 }

 recordPortInstallation(full,slug,version,result){
  const entry=full.entry;
  const title=entry.projectName||entry.name;
  const folder=S.safePath(this.root,path.join(this.root,'ports','pc',slug));
  const readme=S.safePath(this.root,path.join(folder,'LEEME_ES.md'),{write:true});
  if(!fs.existsSync(readme)){
   fs.writeFileSync(readme,'# '+title+'\n\nFuente: https://quiverlauncher.com/apps/'+slug+'\n\nDatos del juego: usá el importador del port.\n\n## Documentación original\n\n'+(full.readme||'Consultá el sitio del proyecto.'),{flag:'wx'});
  }
  const portId='quiver:'+slug;
  const saved=this.db.prepare('SELECT value FROM portmeta WHERE id=?').get(portId);
  const prior=saved?JSON.parse(saved.value):{};
  let launcherId=prior.launcherId||null;
  if(result.platform==='windows'){
   const preferred=entry.launcher?.preferredExecutables?.windows||[];
   const score=p=>preferred.some(x=>path.basename(p).toLowerCase()===x.toLowerCase())?0:/unins|crashpad|update|redist|python|install/i.test(path.basename(p))?2:1;
   const candidate=this.findExecutables(result.program,3).sort((a,b)=>score(a)-score(b))[0];
   if(candidate)launcherId=this.registerLauncher({name:title,path:candidate,kind:'port',id:portId});
  }
  const installations={...prior.installations,[result.platform]:{version,path:result.target}};
  const ready=!!prior.ready&&(result.platform!=='windows'||prior.installations?.windows?.path===result.target);
  const port={...prior,id:portId,title,folder,ready,launcherId,platforms:[...new Set([...(prior.platforms||[]),result.platform])],installations,
   status:ready?prior.status:'Port descargado. Prepará los datos del juego al abrirlo.',
   requirement:prior.requirement||'Este port requiere los archivos de tu juego. Consultá las instrucciones del autor.',
   consoles:entry.consoles||prior.consoles,repo:'https://quiverlauncher.com/apps/'+slug,
   version:installations.windows?.version||version,art:entry.libraryArt?.header||entry.artwork||prior.art,quiverSlug:slug,custom:prior.custom||{}};
  this.db.prepare('INSERT OR REPLACE INTO portmeta VALUES(?,?)').run(portId,JSON.stringify(port));
 }

 async installPort({slug,version,assetId}){
  const full=await this.quiverDetail(slug);
  const release=full.releases.items.find(item=>item.version===version);
  if(!release||release.state!=='verified')throw Error('Sólo se instalan versiones verificadas por el catálogo.');
  const listed=release.assets.find(item=>item.id===assetId);
  if(!listed)throw Error('El archivo ya no figura en esta versión.');
  const {local,...asset}=listed;
  const options={root:this.root,slug,version,asset};
  const existing=Q.inspectInstall(options);
  const {target}=existing;
  if(existing.state==='installed'){
   const saved=this.db.prepare('SELECT value FROM portmeta WHERE id=?').get('quiver:'+slug);
   if(!saved||JSON.parse(saved.value).installations?.[existing.platform]?.path!==target)this.recordPortInstallation(full,slug,version,existing);
   return{state:'installed',path:target};
  }
  if(existing.state==='conflict')throw Error('La carpeta de esa versión existe, pero no coincide con el archivo elegido o quedó incompleta.');
  const running=this.portDownloads.get(target);
  if(running)return{state:'active',id:running};
  const id=crypto.randomUUID(),title=full.entry.projectName||full.entry.name;
  const progress=this.db.prepare('UPDATE jobs SET progress=?,message=?,detail=?,updated=? WHERE id=?');
  this.portDownloads.set(target,id);
  this.db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?,?)').run(id,'download','activo',0,'Preparando '+title,JSON.stringify({title,slug,version,os:existing.platform,assetId}),new Date().toISOString());
  this.notify();
  void (async()=>{
   try{
    const result=await Q.install({...options,onProgress:(message,fraction,detail)=>{
     progress.run(fraction,message,JSON.stringify({title,slug,version,os:existing.platform,assetId,...detail}),new Date().toISOString(),id);
     this.notify();
    }});
    this.recordPortInstallation(full,slug,version,result);
    this.db.prepare("UPDATE jobs SET status='completado',progress=1,message=?,detail=?,updated=? WHERE id=?").run(title+' · descarga completada',JSON.stringify({title,slug,version,os:result.platform,assetId,path:result.target}),new Date().toISOString(),id);
    this.audit('instalacion','Port preparado',{name:title,version,platform:result.platform,path:result.target});
   }catch(error){
    this.db.prepare("UPDATE jobs SET status='error',message=?,updated=? WHERE id=?").run(error.message,new Date().toISOString(),id);
    this.audit('error','No se pudo preparar '+title,{version,os:existing.platform,error:error.message});
   }finally{
    this.portDownloads.delete(target);
    this.lastNotify=0;
    this.notify();
   }
  })();
  return{state:'active',id};
 }

 findExecutables(dir,depth=3){const result=[];const visit=(p,n)=>{if(n<0)return;try{for(const a of fs.readdirSync(p,{withFileTypes:true})){if(a.isSymbolicLink()||['node_modules','.git','data','gamedata','extracted','bin','tools','python','_internal','recompiler','zig'].includes(a.name))continue;const f=path.join(p,a.name);if(a.isDirectory())visit(f,n-1);else if(a.isFile()&&path.extname(a.name).toLowerCase()==='.exe')result.push(f);}}catch{}};visit(dir,depth);return result.slice(0,200);}

 discoverEmulators(){const found=this.findExecutables(path.join(this.root,'emuladores'),5);const existing=new Set(this.launchers().map(a=>a.path.toLowerCase()));let n=0;for(const p of found){if(existing.has(p.toLowerCase())||/unins|updat|redist|crash|helper|setup|installer|ffmpeg|python|7z|unrar/i.test(path.basename(p)))continue;const name=path.basename(p,'.exe');this.registerLauncher({name,path:p,platform:this.guessPlatform(name),kind:'emulator'});n++;}return n;}

 guessPlatform(name){if(/pcsx2/i.test(name))return'ps2';if(/duckstation|epsxe|pcsxr/i.test(name))return'psx';if(/eden|ryujinx|yuzu|suyu/i.test(name))return'switch';if(/dolphin/i.test(name))return'gamecube';if(/mame/i.test(name))return'mame';if(/citra|azahar/i.test(name))return'3ds';if(/ppsspp/i.test(name))return'psp';return'';}

 coverInfo(target){const port=this.ports().find(p=>p.artId===target);const f=port||this.file(target);const custom=this.db.prepare('SELECT * FROM art_overrides WHERE target=?').get(target);return{target,title:f.title,platform:port?'ports':f.platform,path:this.artwork(target),source:custom?.source||'Metadatos locales',url:custom?.url||'',custom:!!custom};}
 setCover(target,image){const info=this.coverInfo(target);const file=require('./covers.cjs').saveImage(this.db,this.root,target,info.platform,fs.readFileSync(image),'Personalizada');this.artCache.delete(target);this.audit('portada','Portada personalizada guardada',{title:info.title,path:file});return this.coverInfo(target);}
 resetCover(target){this.coverInfo(target);this.db.prepare('DELETE FROM art_overrides WHERE target=?').run(target);this.artCache.delete(target);this.audit('portada','Portada predeterminada restaurada',{target});return true;}
 coverStats(){const total=this.db.prepare('SELECT COUNT(*) n FROM files WHERE game=1 AND quarantined=0').get().n;const linked=this.db.prepare('SELECT COUNT(*) n FROM files f WHERE f.game=1 AND f.quarantined=0 AND (EXISTS(SELECT 1 FROM art_overrides o WHERE o.target=f.id) OR EXISTS(SELECT 1 FROM artwork a WHERE a.id=f.id))').get().n;return{total,linked,missing:total-linked,ports:this.ports().length,portsLinked:this.ports().filter(p=>this.db.prepare('SELECT 1 FROM art_overrides WHERE target=?').get(p.artId)).length};}
 artwork(id){const custom=this.db.prepare('SELECT path FROM art_overrides WHERE target=?').get(id);if(custom&&S.inside(this.root,custom.path)&&fs.existsSync(custom.path))return custom.path;if(this.artCache.has(id))return this.artCache.get(id);const saved=this.db.prepare('SELECT path FROM artwork WHERE id=?').get(id);if(saved&&S.inside(this.root,saved.path)&&fs.existsSync(saved.path)){this.artCache.set(id,saved.path);return saved.path;}if(!this.db.prepare('SELECT 1 FROM files WHERE id=?').get(id))return null;const f=this.file(id);const stem=path.basename(f.name,path.extname(f.name));const roots=[path.join(this.root,'multimedia',f.platform,'media','images'),path.join(this.root,'multimedia',f.platform,'images'),path.join(this.root,'multimedia',f.platform,'media','thumbnails')];let found=null;for(const dir of roots){for(const ext of ['.png','.jpg','.webp','.jpeg']){const p=path.join(dir,stem+ext);if(fs.existsSync(p)){found=p;break;}}if(found)break;}this.artCache.set(id,found);return found;}


 async verifyFile(id){const f=this.file(id);const sha256=await S.hashFile(f.path);const st=await fs.promises.stat(f.path);this.db.prepare('UPDATE files SET sha256=?,mtime=?,size=? WHERE id=?').run(sha256,st.mtimeMs,st.size,id);this.audit('integridad','SHA256 calculado',{name:f.name,sha256});return sha256;}

 close(){for(const token of this.communityDownloads?.values()||[]){token.cancelled=true;token.controller.abort();}for(const w of this.workers.values())w.postMessage('cancel');this.db.close();}

}

module.exports={Core};
