const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Core}=require('../electron/core.cjs');const S=require('../electron/shared.cjs');const Q=require('../electron/quiver.cjs');

test('LaunchBox distingue la edición de consola y descarta fan art al elegir la caja',()=>{
 const A=require('../electron/physical-covers.cjs');
 const entries=A.searchResults('<a class="list-item link-no-underline" href="/games/details/42-ejemplo"><h3 data-card>Juego &amp; amigos</h3><p>Sony Playstation 4</p></a>');
 assert.deepEqual(entries,[{slug:'42-ejemplo',title:'Juego & amigos',platform:'Sony Playstation 4'}]);
 const images=A.physicalImages(`
  <a href="https://images.launchbox-app.com/fan.jpg" data-title="Juego - Fanart - Box - Front Image (North America)">
  <a href="https://unknown.example/cover.jpg" data-title="Juego - Box - Front Image (North America)">
  <a href="https://images.launchbox-app.com/eu.jpg" data-title="Juego - Box - Front Image (Europe)">
  <a href="https://images.launchbox-app.com/us.jpg" data-title="Juego - Box - Front Image (North America)">
  <a href="https://gamesdb-images.launchbox.gg/disc.png" data-title="Juego - Disc Image (North America)">
  <a href="https://images.launchbox-app.com/spine.jpg" data-title="Juego - Box - Spine Image (Europe)">`);
 assert.deepEqual(images,{cover:'https://images.launchbox-app.com/us.jpg',disc:'https://gamesdb-images.launchbox.gg/disc.png',spine:'https://images.launchbox-app.com/spine.jpg'});
});
function fixture(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'TodoJuegos-test-'));for(const d of ['roms/psx','roms/n64','configuraciones','bios','emuladores'])fs.mkdirSync(path.join(root,d),{recursive:true});for(const [name,content]of [['roms/psx/Juego.zip','same game bytes'],['roms/psx/Juego copia.zip','same game bytes'],['roms/psx/Otro juego.zip','not same bytes!'],['configuraciones/juego.json','{"volume":80}'],['bios/scph5501.bin','bios example']])fs.writeFileSync(path.join(root,name),content);const core=new Core(root,{test:true});return{root,core};}
async function job(core,type){const id=core.start(type);const start=Date.now();for(;;){const j=core.jobs().find(j=>j.id===id);if(['completado','error','cancelado'].includes(j.status)){assert.equal(j.status,'completado',j.message);return j;}if(Date.now()-start>30000)throw Error('Trabajo no terminó');await new Promise(r=>setTimeout(r,30));}}
function finish(f){f.core.close();assert.ok(f.root.startsWith(path.join(os.tmpdir(),'TodoJuegos-test-')));fs.rmSync(f.root,{recursive:true,force:true});}

test('reutiliza un port Windows extraído aunque se haya limpiado su ZIP',async()=>{
 const f=fixture();
 try{
  const slug='un-port';
  const version='1.0.0';
  const asset={os:'windows',filename:'port.zip',checksum:'sha256:'+'a'.repeat(64),size:33};
  const options={root:f.root,slug,version,asset};
  const first=Q.inspectInstall(options);
  assert.equal(first.state,'available');
  fs.mkdirSync(first.program,{recursive:true});
  const exe=path.join(first.program,'juego.exe');
  fs.writeFileSync(exe,'MZ');
  fs.writeFileSync(path.join(first.target,'instalacion.json'),JSON.stringify({
   projectSlug:slug,version,asset,digest:{bytes:33,sha256:'a'.repeat(64),verified:true}
  }));
  assert.equal((await Q.install(options)).reused,true);
  assert.equal(Q.inspectInstall({...options,asset:{...asset,filename:'port-arm.zip'}}).state,'conflict');
  fs.unlinkSync(exe);
  assert.equal(Q.inspectInstall(options).state,'conflict');
 }finally{finish(f);}
});

test('Juegos agrupa archivos del mismo título y conserva las variantes y las portadas',async()=>{
 const f=fixture();
 try{
  fs.writeFileSync(path.join(f.root,'roms/psx/Juego.cue'),'cue');
  fs.writeFileSync(path.join(f.root,'roms/n64/Juego.zip'),'other platform');
  await job(f.core,'scan');
  const roms=f.core.files({category:'roms',gamesOnly:true});
  const cover=roms.items.find(row=>row.name==='Juego.zip'&&row.platform==='psx');
  f.core.db.prepare('INSERT INTO artwork VALUES(?,?)').run(cover.id,path.join(f.root,'cover.png'));
  const grouped=f.core.files({category:'roms',gamesOnly:true,groupGames:true});
  assert.equal(grouped.total,roms.total-1);
  const psx=grouped.items.find(row=>row.title==='Juego'&&row.platform==='psx');
  assert.equal(psx.ext,'.cue');
  assert.equal(psx.artId,cover.id);
  assert.equal(f.core.gameVariants(psx.id).length,2);
  assert.ok(grouped.items.some(row=>row.title==='Juego'&&row.platform==='n64'));
 }finally{finish(f);}
});

test('los filtros quedan en la biblioteca al cerrar y reabrir',()=>{
 const f=fixture();
 try{
  f.core.saveViewPreference({view:'ports',field:'os',value:'linux'});
  f.core.saveViewPreference({view:'library',field:'favorite',value:true});
  f.core.close();
  f.core=new Core(f.root,{test:true});
  assert.deepEqual(f.core.viewPreferences(),{ports:{os:'linux'},library:{favorite:true}});
 }finally{finish(f);}
});

test('el inicio recupera el historial anterior y recuerda cada ROM o port abierto desde Jugar',async()=>{
 const f=fixture();
 try{
  await job(f.core,'scan');
  const exe=path.join(f.root,'emuladores','prueba.exe');
  fs.writeFileSync(exe,'MZ');
  const emulator=f.core.registerLauncher({name:'Emulador',path:exe,platform:'psx'});
  const launcher=f.core.registerLauncher({name:'Port',path:exe,kind:'port'});
  f.core.assignEmulator('psx',emulator);
  const port={id:'pc-test',title:'Juego portado',folder:f.root,launcherId:launcher,configuratorId:launcher};
  f.core.db.prepare('INSERT INTO portmeta VALUES(?,?)').run(port.id,JSON.stringify(port));
  f.core.audit('ejecucion','Programa abierto',{name:'Port'});
  assert.deepEqual(f.core.recentGames().map(game=>game.id),[port.id]);
  const rom=f.core.files({category:'roms',platform:'psx'}).items[0];
  await f.core.launch({fileId:rom.id});
  await f.core.configurePort(port.id);
  assert.deepEqual(f.core.recentGames().map(game=>game.id),[rom.id,port.id]);
  await f.core.launch({portId:port.id});
  assert.deepEqual(f.core.recentGames().map(game=>game.id),[port.id,rom.id]);
 }finally{finish(f);}
});
test('índice real, hash completo, preservación de una copia y restauración',async()=>{const f=fixture();try{await job(f.core,'scan');assert.equal(f.core.summary().games,3);await job(f.core,'hash');const groups=f.core.duplicates();assert.equal(groups.length,1);assert.equal(groups[0].copies,2);await assert.rejects(f.core.quarantine(groups[0].files.map(a=>a.id)),/conservar/i);const selected=groups[0].files[1];await f.core.quarantine([selected.id]);assert.equal(fs.existsSync(selected.path),false);const op=f.core.activity().find(a=>a.type==='cuarentena');await f.core.undo(op.id);assert.equal(fs.existsSync(selected.path),true);assert.equal(f.core.duplicates().length,1);}finally{finish(f);}});
test('eliminación sólo tras confirmación, hash vigente y conservar copia',async()=>{const f=fixture();try{await job(f.core,'scan');await job(f.core,'hash');const g=f.core.duplicates()[0];await assert.rejects(f.core.deleteDuplicates([g.files[1].id],''),/ELIMINAR/);fs.writeFileSync(g.files[0].path,'changed');await assert.rejects(f.core.deleteDuplicates([g.files[1].id],'ELIMINAR'),/cambiaron/);assert.equal(fs.existsSync(g.files[1].path),true);}finally{finish(f);}});
test('editor valida JSON, rechaza cambios externos y respalda para deshacer',async()=>{const f=fixture();try{await job(f.core,'scan');const file=f.core.files({category:'configuraciones',search:'juego.json'}).items[0];const old=f.core.readConfig(file.id);assert.throws(()=>f.core.saveConfig(file.id,'broken',old.hash),/JSON/);const saved=f.core.saveConfig(file.id,'{"volume":42}',old.hash);assert.equal(JSON.parse(saved.text).volume,42);assert.throws(()=>f.core.saveConfig(file.id,'{}',old.hash),/cambió/);const op=f.core.activity().find(a=>a.type==='configuracion');await f.core.undo(op.id);assert.equal(JSON.parse(fs.readFileSync(file.path,'utf8')).volume,80);}finally{finish(f);}});
test('rutas escapadas, archivos protegidos y URL de descarga no admitida',()=>{const f=fixture();try{assert.throws(()=>S.safePath(f.root,path.join(f.root,'../secret'),{write:true}),/dentro/);const item=path.join(f.root,'roms/psx/Juego.zip');assert.deepEqual(f.core.settings().protectedPaths,[]);assert.doesNotThrow(()=>S.safePath(f.root,item,{write:true}));f.core.saveSettings({protectedPaths:['ROMs/PSX/Juego.zip']});assert.throws(()=>S.safePath(f.root,item,{write:true,protect:f.core.settings().protectedPaths}),/protegido/);assert.throws(()=>Q.safeDownloadURL('http://github.com/file'),/HTTPS/);assert.throws(()=>Q.safeDownloadURL('https://127.0.0.1/file'),/proveedor/);assert.deepEqual(S.parseArgs('-f "{rom}"'),['-f','{rom}']);assert.throws(()=>S.parseArgs('"no termina'),/comillas/);}finally{finish(f);}});
test('importación conserva contenido, no copia ni sobrescribe y permite volver al origen',async()=>{const f=fixture();const outside=path.join(path.dirname(f.root),path.basename(f.root)+'-juego.n64');try{fs.writeFileSync(outside,'rom de prueba');const plan=f.core.importPlan([outside],'roms','n64');const id=f.core.startImport(plan);while(!['completado','error'].includes(f.core.jobs().find(a=>a.id===id).status))await new Promise(r=>setTimeout(r,20));while(f.core.workers.size)await new Promise(r=>setTimeout(r,20));assert.equal(fs.existsSync(outside),false);assert.equal(fs.readFileSync(plan[0].destination,'utf8'),'rom de prueba');const op=f.core.activity().find(a=>a.type==='importacion');await f.core.undoImport(op.id);assert.equal(fs.existsSync(outside),true);assert.equal(fs.existsSync(plan[0].destination),false);}finally{finish(f);if(fs.existsSync(outside))fs.unlinkSync(outside);}});
test('los lanzadores reciben argumentos separados sin ejecutar una shell',async()=>{const f=fixture();try{await job(f.core,'scan');const exe=path.join(f.root,'emuladores','emulador.exe');fs.writeFileSync(exe,'MZ');const id=f.core.registerLauncher({name:'Prueba',path:exe,platform:'psx',args:'-f "{rom}"'});f.core.assignEmulator('psx',id);const rom=f.core.files({category:'roms',platform:'psx'}).items[0];const result=await f.core.launch({fileId:rom.id});assert.deepEqual(result.args,['-f',rom.path]);}finally{finish(f);}});

test('metadatos de gamelist y arcade sin chips sueltos',async()=>{const f=fixture();try{const d=path.join(f.root,'roms/mame');fs.mkdirSync(d);fs.writeFileSync(path.join(d,'005.zip'),'arcade');fs.writeFileSync(path.join(d,'005-p1.bin'),'chip');fs.writeFileSync(path.join(d,'cover.png'),'image');fs.writeFileSync(path.join(d,'gamelist.xml'),'<gameList><game><path>./005.zip</path><name>005 &amp; Arcade</name><image>./cover.png</image></game></gameList>');await job(f.core,'scan');const games=f.core.files({category:'roms',platform:'mame',gamesOnly:true});assert.equal(games.total,1);assert.equal(games.items[0].title,'005 & Arcade');assert.equal(f.core.artwork(games.items[0].id),path.join(d,'cover.png'));}finally{finish(f);}});
test('la biblioteca conserva favoritos al cambiar de ubicación',async()=>{const f=fixture();const moved=f.root+'-moved';try{await job(f.core,'scan');const game=f.core.files({gamesOnly:true}).items[0];f.core.favorite(game.id,true);f.core.close();fs.renameSync(f.root,moved);const core=new Core(moved,{test:true});f.core=core;f.root=moved;assert.equal(core.file(game.id).path,path.join(moved,path.relative(game.path.slice(0,game.path.indexOf('roms')),game.path)));await job(core,'scan');assert.equal(core.files({favorite:true}).total,1);}finally{finish(f);}});

test('los paquetes windows de ports no son carpetas del sistema operativo',()=>{assert.equal(S.protectedPath('E:/GameLibrary/ports/pc/juego/windows/version'),false);assert.equal(S.protectedPath('C:/Windows/System32/cmd.exe'),true);});

test('escaneo no excluye una biblioteca por palabras en carpetas superiores',async()=>{const parent=fs.mkdtempSync(path.join(os.tmpdir(),'TodoJuegos-test-'));const root=path.join(parent,'herramientas/TodoJuegos/biblioteca');fs.mkdirSync(path.join(root,'roms/nes'),{recursive:true});fs.writeFileSync(path.join(root,'roms/nes/Uno.nes'),'fixture');const core=new Core(root,{test:true});try{await job(core,'scan');assert.equal(core.summary().games,1);}finally{core.close();fs.rmSync(parent,{recursive:true,force:true});}});

const C=require('../electron/covers.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2eWQAAAAASUVORK5CYII=','base64');
test('portadas personalizadas persisten ante metadatos y se pueden restaurar',async()=>{const f=fixture();try{await job(f.core,'scan');const game=f.core.files({gamesOnly:true}).items[0];const image=path.join(f.root,'cover.png');fs.writeFileSync(image,png);f.core.setCover(game.id,image);assert.equal(f.core.coverInfo(game.id).source,'Personalizada');assert.notEqual(f.core.artwork(game.id),image);f.core.db.prepare('INSERT OR REPLACE INTO artwork VALUES(?,?)').run(game.id,image);assert.notEqual(f.core.artwork(game.id),image);f.core.resetCover(game.id);assert.equal(f.core.artwork(game.id),image);assert.throws(()=>C.imageType(Buffer.from('<svg>malformed</svg>')),/válida/);}finally{finish(f);}});
test('la búsqueda de portadas compara títulos completos y conserva la imagen elegida',async()=>{const f=fixture();const original=global.fetch;try{await job(f.core,'scan');const games=f.core.files({gamesOnly:true}).items;const selected=games[0];C.saveImage(f.core.db,f.root,selected.id,selected.platform,png,'Personalizada');const items=games.map(g=>({name:path.basename(g.name,'.zip')+'.png',url:'https://raw.githubusercontent.com/libretro-thumbnails/mock/'+g.id+'.png'}));f.core.db.prepare('INSERT OR REPLACE INTO catalog VALUES(?,?,?)').run('art-index:Sony_-_PlayStation',JSON.stringify(items),new Date().toISOString());global.fetch=async url=>({ok:true,url,body:(async function*(){yield png;})()});const result=await C.run(f.core.db,f.root,{kind:'roms'},{},()=>{});assert.equal(result.downloaded,2);assert.equal(f.core.coverInfo(selected.id).source,'Personalizada');assert.equal(f.core.coverStats().missing,0);assert.equal(C.match({name:'Crash Bash.zip',title:'Crash Bash'},[{name:'Crash Team Racing.png'}]),null);}finally{global.fetch=original;finish(f);}});
test('los ports de código fuente no anuncian ejecutables Windows o Linux',()=>{const f=fixture();try{const folder=path.join(f.root,'ports/pc/source');fs.mkdirSync(path.join(folder,'windows'),{recursive:true});f.core.db.prepare('INSERT INTO portmeta VALUES(?,?)').run('source',JSON.stringify({id:'source',title:'Source',folder,sourceOnly:true,platforms:['windows']}));const p=f.core.ports()[0];assert.deepEqual(p.platforms,[]);assert.equal(f.core.coverInfo(p.artId).path,null);}finally{finish(f);}});

test('los nombres cortos de arcade se resuelven con su descripción y clon oficial',()=>{const names=C.parseArcadeNames('<mame><game name="1941"><description>1941 - Counter Attack (World)</description></game><game name="1941j" cloneof="1941"><description>1941 - Counter Attack (Japan)</description></game></mame>');assert.equal(names['1941j'].parent,'1941');assert.equal(C.match({name:'1941j.zip',title:names['1941j'].title},[{name:'1941 - Counter Attack (World).png'}]).name,'1941 - Counter Attack (World).png');});
