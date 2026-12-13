const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const C=require('../electron/community.cjs'),{Core}=require('../electron/core.cjs');
test('PortIntegration se interpreta como JSON y nunca ejecuta JavaScript',()=>{
 assert.deepEqual(C.staticPortData('const PORTS_DATABASE = [{"nome":"Juego ] y \\\"ok\\\""}]; evil();'),[{nome:'Juego ] y "ok"'}]);
 assert.throws(()=>C.staticPortData('const PORTS_DATABASE = [process.exit()];'));
 assert.throws(()=>C.staticPortData('const DIFFERENT = [];'));
});
test('catálogos incluidos, paginación, búsqueda y proyectos distintos del mismo motor',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'TodoJuegos-community-'));fs.mkdirSync(path.join(root,'roms'));const core=new Core(root,{test:true});
 try{
 const first=C.catalog(core,{source:'awesome',limit:24}),next=C.catalog(core,{source:'awesome',limit:24,offset:24});assert.ok(first.totalProjects>=2807);assert.equal(first.items.length,24);assert.ok(!next.items.some(p=>first.items.some(q=>q.id===p.id)));
 assert.ok(C.catalog(core,{source:'awesome',search:'Bananza'}).items.some(p=>p.repo==='Lucas-blip-png/dkb-pc-recomp'));
 const n=C.normalize('awesome',{games:[{id:'a',title:'A',repo:'test/engine'},{id:'b',title:'B',repo:'test/engine'}]});assert.equal(n.items.length,2);assert.notEqual(n.items[0].id,n.items[1].id);
 assert.ok(C.utilities(core).links.some(l=>l.url==='https://gamingonsteam.com/plugins/'));
 }finally{core.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('PortIntegration se puede cargar en línea y reutilizar desde la caché',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'Deckstop-catalog-'));
 const core=new Core(root,{test:true});
 const fetch=global.fetch;
 try{
  global.fetch=async()=>new Response('const PORTS_DATABASE = [{"nome":"Port de prueba"}];',{status:200});
  await C.refresh(core,{source:'portintegration'});
  const data=await C.browse(core,{source:'portintegration'});
  assert.equal(data.origin,'cache');
  assert.equal(data.items[0].title,'Port de prueba');
 }finally{global.fetch=fetch;core.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('la descarga valida repositorio, nombre del archivo y plataforma',()=>{
 const a={id:1,name:'game-windows-x64.zip',browser_download_url:'https://github.com/owner/game/releases/download/v1/game-windows-x64.zip',size:20,digest:'sha256:'+'a'.repeat(64)};
 assert.equal(C.releaseAsset('owner/game',a).os,'windows');assert.equal(C.releaseAsset('owner/game',{...a,browser_download_url:'https://github.com/other/game/releases/download/v1/a.exe'}),null);
 assert.equal(C.releaseAsset('owner/game',{...a,name:'../escape.exe'}),null);assert.equal(C.assetOS('game.AppImage'),'linux');assert.equal(C.assetOS('generic.zip'),'unknown');assert.equal(C.webURL('javascript:alert(1)'),null);
});
test('una actualización remota inválida conserva el catálogo anterior',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'TodoJuegos-community-'));fs.mkdirSync(path.join(root,'roms'));const core=new Core(root,{test:true}),fetch=global.fetch;
 try{const before=C.catalog(core,{source:'awesome'}).total;global.fetch=async()=>new Response(JSON.stringify({games:[]}),{status:200});await assert.rejects(C.refresh(core,{source:'awesome'}),/vacío/);assert.equal(C.catalog(core,{source:'awesome'}).total,before);
 const p=C.snapshot(core,'tools').items[0];global.fetch=async()=>new Response('[]',{status:200});await assert.rejects(C.installAsset(core,{source:'tools',id:p.id,releaseId:1,assetId:1}),/Elegí un paquete/);assert.equal(core.jobs().length,0);
 }finally{global.fetch=fetch;core.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('el configurador de un port no se registra como juego preparado',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'TodoJuegos-community-'));fs.mkdirSync(path.join(root,'roms'));const core=new Core(root,{test:true});
 try{const exe=path.join(root,'Configurar.exe');fs.writeFileSync(exe,'fixture');const id=core.registerLauncher({id:'setup',name:'Configurador',path:exe,kind:'config',args:'--data-dir "'+path.join(root,'datos')+'"'});core.db.prepare('INSERT INTO portmeta VALUES(?,?)').run('test',JSON.stringify({id:'test',title:'Port',folder:root,configuratorId:id,launcherId:null,ready:false}));const r=await core.configurePort('test');assert.equal(r.path,exe);assert.deepEqual(r.args,['--data-dir',path.join(root,'datos')]);assert.equal(core.port('test').launcherId,null);assert.equal(core.port('test').ready,false);
 }finally{core.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('los APK en roms se indexan como juegos Android y las herramientas quedan fuera',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'TodoJuegos-community-'));fs.mkdirSync(path.join(root,'roms','android'),{recursive:true});fs.mkdirSync(path.join(root,'herramientas'),{recursive:true});fs.writeFileSync(path.join(root,'roms','android','Dead Space Mobile.apk'),'fixture');fs.writeFileSync(path.join(root,'herramientas','aplicacion.apk'),'fixture');const core=new Core(root,{test:true});
 try{const id=core.start('scan'),start=Date.now();while(core.workers.size){if(Date.now()-start>30000)throw Error('El índice no terminó');await new Promise(r=>setTimeout(r,25));}assert.equal(core.jobs().find(j=>j.id===id).status,'completado');const games=core.files({gamesOnly:true}).items;assert.equal(games.length,1);assert.equal(games[0].platform,'android');assert.equal(games[0].title,'Dead Space Mobile');
 }finally{core.close();fs.rmSync(root,{recursive:true,force:true});}
});
