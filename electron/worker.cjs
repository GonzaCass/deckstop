const {parentPort,workerData}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path');
const {openDB}=require('./db.cjs');const S=require('./shared.cjs');const Identify=require('./identify.cjs');
const db=openDB(workerData.db);const control={paused:false,cancelled:false};
parentPort.on('message',m=>{if(m==='pause')control.paused=true;if(m==='resume')control.paused=false;if(m==='cancel')control.cancelled=true;});
let last=0;function progress(message,p=0,detail={}){if(Date.now()-last<250)return;last=Date.now();parentPort.postMessage({type:'progress',message,progress:p,detail});}
async function gate(){if(control.cancelled)throw Error('Cancelado');while(control.paused){await new Promise(r=>setTimeout(r,150));if(control.cancelled)throw Error('Cancelado');}}
async function scan(){const token=Date.now().toString();let n=0,bytes=0,errors=0;const root=workerData.root;const up=db.prepare(`INSERT INTO files(id,path,name,title,category,platform,ext,size,mtime,game,seen) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET name=excluded.name,title=excluded.title,category=excluded.category,platform=excluded.platform,ext=excluded.ext,size=excluded.size,mtime=excluded.mtime,game=excluded.game,seen=excluded.seen,sha256=CASE WHEN files.size=excluded.size AND files.mtime=excluded.mtime THEN files.sha256 ELSE NULL END`);
let batch=[];function flush(){db.exec('BEGIN');try{for(const v of batch)up.run(...v);db.exec('COMMIT');batch=[];}catch(e){db.exec('ROLLBACK');throw e;}}
async function visit(dir){await gate();let entries;try{entries=await fs.promises.readdir(dir,{withFileTypes:true});}catch{errors++;return;}const files=[],dirs=[];for(const e of entries){const p=path.join(dir,e.name);if(e.isSymbolicLink()||['node_modules','.git','.gamebuild','__pycache__','.cache','cache','zig-cache'].includes(e.name)||S.inside(path.join(root,'herramientas','TodoJuegos'),p)||S.inside(path.dirname(workerData.db),p))continue;if(e.isDirectory())dirs.push(p);else if(e.isFile())files.push({name:e.name,path:p});}for(let offset=0;offset<files.length;offset+=64){await gate();const results=await Promise.allSettled(files.slice(offset,offset+64).map(async e=>{const st=await fs.promises.stat(e.path);const c=S.category(root,e.path);return{size:st.size,value:[S.stableId(e.path),e.path,e.name,S.title(e.name),c.category,c.platform,path.extname(e.path).toLowerCase(),st.size,st.mtimeMs,S.isGame(root,e.path)?1:0,token]};}));for(const result of results){if(result.status==='rejected'){errors++;continue;}batch.push(result.value.value);bytes+=result.value.size;n++;if(batch.length>=500)flush();}progress(`${n.toLocaleString('es-AR')} archivos · ${path.relative(root,dir)}`,0,{files:n,bytes});}for(const p of dirs)await visit(p);}
for(const cat of S.CATEGORIES){const dir=path.join(root,cat);if(fs.existsSync(dir))await visit(dir);}
// Everything outside our own folders: people keep their games wherever they want.
const programs=[],emulators=[],known=new Map(db.prepare("SELECT path,platform,size,mtime FROM files WHERE category='roms' AND quarantined=0").all().map(f=>[f.path,f]));
const chosen=new Map(db.prepare('SELECT path,platform FROM platform_overrides').all().map(row=>[row.path.toLowerCase(),row.platform]));
function chosenFor(file,base){for(let at=file;S.inside(base,at);at=path.dirname(at)){const id=chosen.get(at.toLowerCase());if(id)return id;if(at===base)break;}return null;}
async function loose(base,dir,depth){
 await gate();if(depth>10)return;
 let entries;try{entries=await fs.promises.readdir(dir,{withFileTypes:true});}catch{errors++;return;}
 const files=[],dirs=[];
 for(const e of entries){
  if(e.isSymbolicLink()||/^(?:[.$]|system volume information$|node_modules$|__pycache__$)/i.test(e.name))continue;
  const full=path.join(dir,e.name);
  if(e.isDirectory()){if(!(dir===root&&S.CATEGORIES.includes(e.name.toLowerCase()))&&!S.protectedPath(full,[],base))dirs.push(full);}
  else if(e.isFile())files.push(full);
 }
 const games=files.filter(f=>Identify.LOOSE.has(path.extname(f).toLowerCase()));
 if(dir!==base){
  const exes=files.filter(f=>path.extname(f).toLowerCase()==='.exe'&&!Identify.HELPER.test(path.basename(f)));
  const emulator=exes.find(f=>Identify.emulatorFor(f));
  if(emulator){emulators.push(emulator);return;}
  // A disc beside the program is that program's own copy of the game; a pile of them is a collection.
  if(exes.length&&games.filter(f=>path.extname(f).toLowerCase()!=='.zip').length<3){programs.push({folder:dir,exe:exes.sort((a,b)=>fs.statSync(b).size-fs.statSync(a).size)[0]});return;}
 }
 const sheets=files.some(f=>/\.(?:cue|gdi|ccd)$/i.test(f));
 for(const full of games){
  const ext=path.extname(full).toLowerCase(),name=path.basename(full);
  if(sheets&&['.bin','.img'].includes(ext))continue;
  let st;try{st=await fs.promises.stat(full);}catch{errors++;continue;}
  const before=known.get(full),extra=Identify.extraContent(name);
  let platform=chosenFor(full,base)||(before&&before.platform!=='otros'&&before.size===st.size&&before.mtime===st.mtimeMs?before.platform:Identify.identify(base,full,st.size));
  if(!platform&&!Identify.DISCS.has(ext))continue;
  platform=platform||'otros';
  batch.push([S.stableId(full),full,name,S.title(name),extra||'roms',extra==='bios'?'bios':platform,ext,st.size,st.mtimeMs,extra?0:1,token]);
  bytes+=st.size;n++;if(batch.length>=500)flush();
 }
 progress(`${n.toLocaleString('es-AR')} archivos · ${path.relative(base,dir)||path.basename(base)}`,0,{files:n,bytes});
 for(const p of dirs)await loose(base,p,depth+1);
}
for(const base of [root,...(workerData.folders||[])])await loose(base,base,0);
if(batch.length)flush();if(errors===0)db.prepare('DELETE FROM files WHERE seen<>? AND quarantined=0').run(token);const metadata=require('./metadata.cjs').importMetadata(db,root);return{files:n,bytes,errors,metadata,programs,emulators};}
async function hashes(){const scope=workerData.scope||'roms';const files=db.prepare(`SELECT id,path,size,mtime FROM files WHERE category=? AND quarantined=0 AND size>0 AND size IN (SELECT size FROM files WHERE category=? AND quarantined=0 AND size>0 GROUP BY size HAVING COUNT(*)>1) AND sha256 IS NULL ORDER BY size ASC`).all(scope,scope);const total=files.reduce((a,f)=>a+f.size,0);let done=0,n=0,errors=0;const update=db.prepare('UPDATE files SET sha256=? WHERE id=?');for(const f of files){await gate();try{const before=await fs.promises.stat(f.path);if(before.size!==f.size||before.mtimeMs!==f.mtime)continue;const h=await S.hashFile(f.path,b=>{done+=b;progress(`SHA256 · ${path.basename(f.path)}`,total?done/total:1,{files:n,totalFiles:files.length,bytes:done,totalBytes:total});},control);const after=await fs.promises.stat(f.path);if(after.size===before.size&&after.mtimeMs===before.mtimeMs)update.run(h,f.id);n++;}catch(e){if(control.cancelled)throw e;errors++;}}return{files:n,bytes:done,errors};}
(async()=>{try{const result=workerData.type==='scan'?await scan():workerData.type==='covers'?await require('./covers.cjs').run(db,workerData.root,workerData.scope,control,progress):await hashes();parentPort.postMessage({type:'done',result});}catch(e){parentPort.postMessage({type:control.cancelled?'cancelled':'error',message:e.message});}finally{db.close();parentPort.close();}})();
