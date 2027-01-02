const assert=require('node:assert/strict');
const test=require('node:test');
const net=require('node:net'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Ps5=require('../electron/ps5.cjs');
const Install=require('../electron/ps5-install.cjs'),yazl=require('yazl');
const {parseLine,withFtp}=require('../electron/ps5-ftp.cjs');
const {LocalSaveStore,validPath}=require('../electron/save-store.cjs');

/** A console made of a plain object: {path: contents}. Records every command it receives. */
async function fakeConsole(files,{onRead=()=>{},refuse=()=>false,free=null,decrypts=false}={}){
 const dirs=new Set(),commands=[],sockets=new Set();
 const server=net.createServer(control=>{
  sockets.add(control);control.on('error',()=>{});control.on('close',()=>sockets.delete(control));
  control.write('220 listo\r\n');
  let passive,ready,from,buffer='',decrypting=decrypts;control.on('close',()=>passive?.close());
  async function answer(line){
   commands.push(line);
   const [verb]=line.split(' ',1),target=line.slice(verb.length+1);
   if(verb==='USER')return control.write('230 ok\r\n');
   if(verb==='TYPE')return control.write('200 ok\r\n');
   if(verb==='SELF'){decrypting=!decrypting;return control.write(decrypts?'226 SELF transfer mode '+(decrypting?'enabled':'disabled')+'\r\n':'502 no se\r\n');}
   if(verb==='AVBL')return control.write(free===null?'500 no se\r\n':'213 '+free+'\r\n');
   if(refuse(line,files)){passive?.close();return control.write('451 no se pudo\r\n');}
   const inside=name=>name.startsWith(target+'/'),isFolder=dirs.has(target)||Object.keys(files).some(inside);
   if(verb==='MKD'){if(isFolder)return control.write('550 File exists\r\n');dirs.add(target);return control.write('226 ok\r\n');}
   if(verb==='DELE'){if(files[target]===undefined)return control.write('550 no existe\r\n');dirs.add(path.posix.dirname(target));delete files[target];return control.write('226 ok\r\n');}
   if(verb==='RMD'){if(!isFolder||[...Object.keys(files),...dirs].some(inside))return control.write('550 no vacia\r\n');dirs.delete(target);return control.write('226 ok\r\n');}
   if(verb==='RNFR'){from=target;return control.write('350 a donde\r\n');}
   if(verb==='RNTO'){
    dirs.add(path.posix.dirname(from));
    const move=name=>name===from||name.startsWith(from+'/')?target+name.slice(from.length):null;let moved=dirs.has(from);
    for(const name of Object.keys(files))if(move(name)){moved=true;files[move(name)]=files[name];delete files[name];}
    for(const name of [...dirs])if(move(name)){dirs.delete(name);dirs.add(move(name));}
    return control.write(moved?'226 ok\r\n':'550 no existe\r\n');
   }
   if(verb==='STOR'){
    control.write('150 va\r\n');const chunks=[];
    for await(const chunk of await ready)chunks.push(chunk);
    files[target]=Buffer.concat(chunks);passive.close();return control.write('226 ok\r\n');
   }
   if(verb==='PASV'){
    passive=net.createServer();ready=new Promise(resolve=>passive.once('connection',socket=>{socket.on('error',()=>{});resolve(socket);}));
    await new Promise(resolve=>passive.listen(0,'127.0.0.1',resolve));if(control.destroyed)passive.close();
    const {port}=passive.address();
    return control.write(`227 Entering Passive Mode (10,0,0,1,${port>>8},${port&255}).\r\n`);
   }
   let body;
   if(verb==='LIST'){
    const prefix=target+'/',names=new Map();
    for(const name of Object.keys(files))if(name.startsWith(prefix)){
     const [first,...rest]=name.slice(prefix.length).split('/');
     names.set(first,rest.length?null:files[name]);
    }
    for(const name of dirs)if(name.startsWith(prefix)){const [first]=name.slice(prefix.length).split('/');if(!names.has(first))names.set(first,null);}
    if(isFolder)body=Buffer.from(['drwxrwxrwx 2 1 0 65536 Dec 29 03:33 .',...[...names].map(([name,data])=>data===null
     ?`drwxrwxrwx 2 1 0 65536 Dec 29 03:33 ${name}`:`-rw-rw-rw- 1 1 0 ${data.length} Dec 28 20:06 ${name}`)].join('\r\n')+'\r\n');
   }else if(verb==='RETR'&&files[target]!==undefined){body=Buffer.from(files[target]);}
   if(!body){control.write('550 no existe\r\n');passive.close();return;}
   control.write('150 va\r\n');
   (await ready).end(body);passive.close();control.write('226 fin\r\n');
   if(verb==='RETR')onRead(target,files);
  }
  let queue=Promise.resolve();
  control.on('data',chunk=>{buffer+=chunk;const lines=buffer.split('\r\n');buffer=lines.pop();for(const line of lines)queue=queue.then(()=>answer(line));});
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {target:{host:'127.0.0.1',port:server.address().port,timeout:4000},commands,
  close:()=>{for(const socket of sockets)socket.destroy();return new Promise(resolve=>server.close(resolve));}};
}
const WW='/data/homebrew/PPSA99641';
const sample=()=>({
 [WW+'/recompstore-install.json']:JSON.stringify({name:'Wind Waker HD',source:'github:autor/ww-ps5',version:'ps5-v0.1.2'}),
 [WW+'/userdata/save/user/cking.sav']:'partida',
 [WW+'/userdata/save/user/cking pic.sav']:'foto',
 [WW+'/userdata/save/live_identity.bin']:'consola',
 [WW+'/game/content/save/no.sav']:'dato del juego',
 '/data/homebrew/PPSA11111/eboot.bin':'x',
  '/data/homebrew/PPSA22222-1.1.3.zip-app/eboot.bin':'x',
 [WW+'/sce_sys/icon0.png']:'imagen',
});
const temporary=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'deckstop-ps5-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;};

test('PS5 lista homebrews, versiones y solo las carpetas de partidas',async t=>{
 const ps5=await fakeConsole(sample());t.after(ps5.close);
 const apps=await Ps5.homebrew(ps5.target);
 assert.deepEqual(apps.map(app=>app.id).sort(),['PPSA11111','PPSA22222-1.1.3.zip-app','PPSA99641']);
 const other=apps.find(app=>app.title==='PPSA22222');assert.equal(other.version,'1.1.3');assert.equal(other.exact,true);
 const shown=[];await Ps5.icons(ps5.target,apps,(app,data)=>shown.push(app.id+':'+data));assert.deepEqual(shown,['PPSA99641:imagen']);
 assert.match(apps.find(app=>app.id==='PPSA99641').icon,/^[a-f0-9]{12}$/);
 const game=apps.find(app=>app.id==='PPSA99641');
 assert.equal(game.name,'Wind Waker HD');assert.equal(game.version,'ps5-v0.1.2');assert.equal(game.repo,'autor/ww-ps5');
 assert.equal(game.saves.files,2);
 assert.equal(apps.find(app=>app.id==='PPSA11111').saves,null);
});

test('PS5 copia partidas sin escribir en la consola y no repite una copia igual',async t=>{
 const files=sample(),ps5=await fakeConsole(files);t.after(ps5.close);
 const store=new LocalSaveStore(temporary(t));
 const read=async()=>(await Ps5.homebrew(ps5.target)).find(app=>app.id==='PPSA99641');
 let game=await read();
 assert.equal(Ps5.backupState(store,game).state,'none');
 const first=await Ps5.backup(ps5.target,store,game);
 assert.equal(first.created,true);assert.deepEqual(first.omitted,['userdata/save/live_identity.bin']);
 const saved=path.join(store.folder('ps5-ppsa99641',first.id),'archivos','userdata','save','user','cking.sav');
 assert.equal(fs.readFileSync(saved,'utf8'),'partida');
 assert.equal(Ps5.backupState(store,game).state,'current');
 assert.equal((await Ps5.backup(ps5.target,store,game)).created,false);
 assert.equal(Ps5.backupState(store,{...game,saves:{signature:'otra'}}).state,'changed');
 files[WW+'/userdata/save/user/cking.sav']='partida nueva';game=await read();
 assert.equal(Ps5.backupState(store,game).state,'changed');
 assert.equal((await Ps5.backup(ps5.target,store,game)).created,true);
 assert.equal(Ps5.backupState(store,game).copies,2);
 assert.equal(fs.readFileSync(saved,'utf8'),'partida');
 assert.deepEqual([...new Set(ps5.commands.map(line=>line.split(' ')[0]))].sort(),['LIST','PASV','RETR','SELF','TYPE','USER']);
});

test('PS5 descarta la copia si el juego guarda mientras se lee',async t=>{
 const ps5=await fakeConsole(sample(),{onRead:(name,files)=>{if(name.endsWith('.sav'))files[WW+'/userdata/save/user/otra.sav']='nueva';}});t.after(ps5.close);
 const store=new LocalSaveStore(temporary(t));
 await assert.rejects(Ps5.backup(ps5.target,store,{id:'PPSA99641',name:'x'}),/Cerrá el juego/);
 assert.deepEqual(store.list('ps5-ppsa99641'),[]);
});

test('El almacén detecta copias dañadas y rechaza rutas peligrosas',t=>{
 const store=new LocalSaveStore(temporary(t)),data=[{path:'a/b.sav',data:Buffer.from('uno')}];
 const {id}=store.put('juego',data);
 fs.writeFileSync(path.join(store.folder('juego',id),'archivos','a','b.sav'),'dos');
 assert.throws(()=>store.verify('juego',id),/dañado/);
 assert.equal(store.put('juego',data).created,true);
 for(const name of ['../a','a/../b','/a','a\\b','C:a','con.txt','a/','a.'])assert.equal(validPath(name),false,name);
 for(const name of ['SGTA412/SGTA412','ü (1).sav','__thumbnail.png'])assert.equal(validPath(name),true,name);
 assert.throws(()=>store.put('juego',[...data,{path:'A/B.sav',data:Buffer.from('')}]),/mayúsculas/);
 assert.throws(()=>store.folder('../x'),/identificador/);
 assert.throws(()=>store.folder('juego','../..'),/versión/);
});

test('PS5 compara versiones sin inventar actualizaciones',()=>{
 for(const [installed,latest,expected] of [['ps5-v0.1.2','ps5-v0.1.3','update'],['v1.5','1.5','current'],['01.000.000','v1.0','current'],
  ['v1.9','1.4','current'],['v2.0.1-port.18','v2.0.1-port.19','update'],['vk-285-355','vk-286-355','update'],['1.0.3-PS5_R3','1.0.3-PS5_R2','current'],['v1.0-beta','v1.0','unknown'],['','v1','unknown']])
  assert.equal(Ps5.compare(installed,latest),expected,installed+' / '+latest);
 assert.equal(Ps5.compare('01.000.000','v1.4',false),'unknown');assert.equal(Ps5.compare('01.000.000','v1.0',false),'current');
});

test('PS5 reutiliza consultas recientes y conserva lo que sabía si GitHub no responde',async()=>{
 const apps=[{id:'PPSA00001',repo:'a/b',version:'v1.0'},{id:'PPSA00002',repo:'c/d',version:'v1.0'},{id:'PPSA00003',repo:'',version:'1'}];
 let asked=[],answer=()=>[{draft:true,tag_name:'v9'},{tag_name:'v1.1'}];
 const read=async url=>{asked.push(url);return answer(url);},start=Date.parse('2026-01-01');
 const first=await Ps5.updates(apps,read,null,start);
 assert.deepEqual(first.items.PPSA00001,{latest:'v1.1',url:'https://github.com/a/b/releases',checked:start,assets:[]});
 assert.equal(asked.length,2);assert.equal(first.failed,0);
 asked=[];assert.deepEqual((await Ps5.updates(apps,read,first,start+60000)).items,first.items);assert.equal(asked.length,0);
 answer=()=>{throw Error('La fuente respondió 403');};
 const later=await Ps5.updates(apps,read,first,start+2*3600000);
 assert.equal(later.failed,2);assert.deepEqual(later.items,first.items);
 // Past the hourly limit the public feed answers.
 answer=url=>{if(url.startsWith('https://api.'))throw Error('La fuente respondió 403');
  return url.includes('a/b')?'<feed><title>x</title><entry><link rel="alternate" href="https://github.com/a/b/releases/tag/v1.2%2Bps5"/></entry><entry><link href="https://github.com/a/b/releases/tag/v1.1"/><content type="html">&lt;h2&gt;Cambios&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Uno &amp;amp; dos&lt;/li&gt;&lt;/ul&gt;</content></entry></feed>'
   :'<feed><entry><link href="https://github.com/c/d/releases/tag/nightly%2Bps5"/></entry></feed>';};
 const feed=await Ps5.updates(apps,read,first,start+2*3600000);
 assert.equal(feed.failed,0);// One that can be compared goes before a test build.
 assert.deepEqual([feed.items.PPSA00001.latest,feed.items.PPSA00001.notes,feed.items.PPSA00002.latest],['v1.1','Cambios\n\n• Uno & dos','nightly+ps5']);
 assert.equal(Ps5.notesText('## Uno\n- **dos** [tres](https://x)\n<script>4 < 5</script>'),'Uno\n• dos tres\n4 < 5');
});

test('PS5 solo acepta direcciones de la red local y rutas válidas',async t=>{
 assert.deepEqual(Ps5.address('192.168.1.30'),{host:'192.168.1.30',port:2121});
 for(const value of ['8.8.8.8','ps5.example.com','192.168.1.30:0','192.168.1.30:21:1',''])assert.throws(()=>Ps5.address(value),/dirección/);
 const line=parseLine('-rw-r--r-- 1 1 0 12 Dec 29 13:25 Dragon Ball Z - Budokai (USA).iso');
 assert.deepEqual([line.name,line.size,line.type],['Dragon Ball Z - Budokai (USA).iso',12,'file']);
 assert.equal(parseLine('drwxrwxrwx 2 1 0 65536 Dec 29 03:33 ..'),null);
 const ps5=await fakeConsole(sample());t.after(ps5.close);
 await withFtp(ps5.target,async ftp=>{
  await assert.rejects(async()=>ftp.read('/data/a\r\nDELE /data/b'),/ruta/);
  await assert.rejects(ftp.read(WW+'/no-existe'),/550/);
  assert.equal((await ftp.read(WW+'/userdata/save/user/cking.sav')).toString(),'partida');
 });
});

const param=(titleId,version)=>JSON.stringify({titleId,contentVersion:version,localizedParameters:{defaultLanguage:'es',es:{titleName:'Juego de prueba'}}});
async function makeZip(root,name,files){
 const zip=new yazl.ZipFile(),file=path.join(root,name);
 for(const [entry,data] of Object.entries(files))zip.addBuffer(Buffer.from(data),entry,{compress:entry.endsWith('.bin')});
 zip.end();
 await new Promise((resolve,reject)=>zip.outputStream.pipe(fs.createWriteStream(file)).on('close',resolve).on('error',reject));
 return file;
}
const APP='/data/homebrew/PPSA55555',LOG='/data/shadowmount/debug.log';
const release={'PPSA55555/eboot.bin':'programa 2','PPSA55555/sce_sys/param.json':param('PPSA55555','01.002.000'),'PPSA55555/sce_sys/icon0.png':'icono','PPSA55555/nuevo/dato.bin':'dato',
 'PPSA55555/config.ini':'de fabrica','PPSA55555/userdata/save/slot1.sav':'vacia','PPSA55555/game/content/save/no.sav':'recurso 2','LEEME.txt':'fuera de la app'};
const installed=()=>({[APP+'/eboot.bin']:'programa 1',[APP+'/sce_sys/param.json']:param('PPSA55555','01.001.000'),[APP+'/config.ini']:'mia',
 [APP+'/userdata/save/slot1.sav']:'mi partida',[APP+'/game/content/save/no.sav']:'recurso 1',[APP+'/game/juego.iso']:'mi juego',
 '/data/recompstore/installed/PPSA55555.txt':'v1.1.0'});
const text=(files,name)=>files[name]===undefined?undefined:files[name].toString();
const apart=files=>Object.keys(files).filter(name=>/^\/data\/deckstop\/(?:nuevo|cambio)\//.test(name));

test('PS5 instala un .zip descomprimido y lo muestra con su versión',async t=>{
 const root=temporary(t),files={'/data/homebrew/PPSA11111/eboot.bin':'x'},ps5=await fakeConsole(files);t.after(ps5.close);
 const pkg=await Install.inspect(await makeZip(root,'PPSA55555-v1.2.0.zip',release));
 assert.deepEqual([pkg.name,pkg.folder,pkg.version,pkg.files,pkg.icon.toString()],['Juego de prueba','PPSA55555','v1.2.0',7,'icono']);
 assert.deepEqual(Install.matches(pkg,await Ps5.homebrew(ps5.target)),[]);
 const seen=[];
 const result=await Install.install(ps5.target,pkg,{progress:(done,total)=>seen.push(done/total)});
 assert.equal(result.updated,false);assert.equal(seen.at(-1),1);
 assert.equal(text(files,APP+'/eboot.bin'),'programa 2');assert.equal(text(files,APP+'/nuevo/dato.bin'),'dato');
 assert.ok(!Object.keys(files).some(name=>name.endsWith('LEEME.txt')));assert.deepEqual(apart(files),[]);
 const app=(await Ps5.homebrew(ps5.target)).find(item=>item.id==='PPSA55555');
 assert.equal(app.version,'v1.2.0');assert.equal(app.exact,true);
 await assert.rejects(Install.install(ps5.target,pkg),/lista de la PS5 cambió/);
});

test('PS5 actualiza sin tocar partidas, configuración ni archivos agregados',async t=>{
 const root=temporary(t),files=installed(),ps5=await fakeConsole(files);t.after(ps5.close);
 const pkg=await Install.inspect(await makeZip(root,'juego.zip',release));
 const before=(await Ps5.homebrew(ps5.target))[0];
 assert.equal(before.version,'v1.1.0');assert.deepEqual(Install.matches(pkg,[before]),[before]);
 const result=await Install.install(ps5.target,pkg,{app:before,version:'v1.2.0'});
 assert.deepEqual([result.updated,result.kept],[true,2]);
 assert.equal(text(files,APP+'/eboot.bin'),'programa 2');assert.equal(text(files,APP+'/game/content/save/no.sav'),'recurso 2');
 assert.equal(text(files,APP+'/userdata/save/slot1.sav'),'mi partida');assert.equal(text(files,APP+'/config.ini'),'mia');assert.equal(text(files,APP+'/game/juego.iso'),'mi juego');
 assert.equal(text(files,'/data/deckstop/anterior/PPSA55555/eboot.bin'),'programa 1');assert.deepEqual(apart(files),[]);
 assert.equal((await Ps5.homebrew(ps5.target))[0].version,'v1.2.0');
 // A later update made by another program is the one that counts.
 files['/data/recompstore/installed/PPSA55555.txt']='v1.3.0';
 assert.equal((await Ps5.homebrew(ps5.target))[0].version,'v1.3.0');
});

test('PS5 no vuelve a enviar lo que ya tiene, y se puede cancelar antes del cambio',async t=>{
 const root=temporary(t),files=installed();files[APP+'/game/content/save/no.sav']='recurso 2';files[APP+'/sce_sys/icon0.png']='ICONO';
 const ps5=await fakeConsole(files);t.after(ps5.close);
 const original=Object.fromEntries(Object.entries(files).map(([name,data])=>[name,data.toString()]));
 const pkg=await Install.inspect(await makeZip(root,'juego.zip',release)),[app]=await Ps5.homebrew(ps5.target);
 const stop=new AbortController();
 await assert.rejects(Install.install(ps5.target,pkg,{app,signal:stop.signal,progress:(_done,_total,step)=>{if(step.phase==='install')stop.abort();},commit:()=>assert.fail('ya no se podía cancelar')}));
 assert.deepEqual(Object.fromEntries(Object.entries(files).map(([name,data])=>[name,data.toString()])),original);
 ps5.commands.length=0;const phases=new Set();
 const result=await Install.install(ps5.target,pkg,{app,version:'v1.2.0',progress:(done,total,step)=>{assert.ok(done<=total);phases.add(step.phase);}});
 const sent=ps5.commands.filter(line=>line.startsWith('STOR /data/deckstop/nuevo/')).map(line=>line.slice('STOR /data/deckstop/nuevo/PPSA55555/'.length)).sort();
 assert.deepEqual(sent,['deckstop-install.json','eboot.bin','nuevo/dato.bin','sce_sys/icon0.png','sce_sys/param.json']);
 assert.deepEqual([result.files,result.kept,[...phases]],[4,2,['compare','install']]);
 assert.equal(text(files,APP+'/game/content/save/no.sav'),'recurso 2');assert.equal(text(files,APP+'/sce_sys/icon0.png'),'icono');assert.deepEqual(apart(files),[]);
 // Going back leaves every file as it was, also the ones that were not sent.
 await require('../electron/ps5-updates.cjs').goBack(ps5.target,{app});
 assert.deepEqual(Object.fromEntries(Object.entries(files).map(([name,data])=>[name,data.toString()])),original);
});

test('PS5 vuelve a la versión anterior si el cambio falla, y repara un corte',async t=>{
 const root=temporary(t),original=installed();let block=true;
 const files=installed(),ps5=await fakeConsole(files,{refuse:line=>block&&line==='RNTO '+APP+'/nuevo/dato.bin'});t.after(ps5.close);
 const pkg=await Install.inspect(await makeZip(root,'juego.zip',release)),app=(await Ps5.homebrew(ps5.target))[0];
 await assert.rejects(Install.install(ps5.target,pkg,{app}),/quedó la que estaba/);
 assert.deepEqual(Object.fromEntries(Object.entries(files).map(([name,data])=>[name,data.toString()])),original);
 // The PC was turned off in the middle of a swap.
 block=false;files['/data/deckstop/cambio/PPSA55555/eboot.bin']=files[APP+'/eboot.bin'];files[APP+'/eboot.bin']='a medias';
 await Install.install(ps5.target,pkg,{app});
 assert.equal(text(files,APP+'/eboot.bin'),'programa 2');assert.equal(text(files,'/data/deckstop/anterior/PPSA55555/eboot.bin'),'programa 1');
});

test('PS5 no cambia nada con el juego abierto o si un archivo llega dañado',async t=>{
 const root=temporary(t),files=installed(),started='[10:00:00] ShadowMount+ v1.17\n[10:00:01]   [GAME] started: PPSA55555 pid=1 app_id=0x1\n';
 files[LOG]=started;
 let damage=false;
 const ps5=await fakeConsole(files,{refuse:line=>{if(damage&&line.startsWith('RETR /data/deckstop/nuevo/PPSA55555/eboot.bin'))files[line.slice(5)]='roto';return false;}});t.after(ps5.close);
 const pkg=await Install.inspect(await makeZip(root,'juego.zip',release)),app=(await Ps5.homebrew(ps5.target))[0];
 await assert.rejects(Install.install(ps5.target,pkg,{app}),/Cerrá Juego de prueba/);
 files[LOG]=started+'[10:05:00]   [GAME] finalizing stopped application: PPSA55555 pid=1\n';damage=true;
 await assert.rejects(Install.install(ps5.target,pkg,{app}),/llegó dañado/);
 assert.equal(text(files,APP+'/eboot.bin'),'programa 1');assert.deepEqual(apart(files),[]);
 damage=false;fs.appendFileSync(pkg.file,'x');
 await assert.rejects(Install.install(ps5.target,pkg,{app}),/El \.zip cambió/);
});

test('PS5 rechaza un .zip que no es un homebrew',async t=>{
 const root=temporary(t),{'LEEME.txt':_extra,...only}=release;
 await assert.rejects(Install.inspect(await makeZip(root,'a.zip',{'foto.png':'x'})),/no tiene un homebrew/);
 await assert.rejects(Install.inspect(await makeZip(root,'b.zip',{...only,'PPSA66666/eboot.bin':'x','PPSA66666/sce_sys/param.json':param('PPSA66666','1')})),/varios homebrews/);
 fs.writeFileSync(path.join(root,'c.zip'),'no es un zip');await assert.rejects(Install.inspect(path.join(root,'c.zip')),/dañado/);
 const evil=await makeZip(root,'d.zip',{...only,'PPSA55555/aaaaaa':'x'}),data=fs.readFileSync(evil);
 fs.writeFileSync(evil,Buffer.from(data.toString('latin1').replaceAll('PPSA55555/aaaaaa','PPSA55555/../../a'.slice(0,16)),'latin1'));
 await assert.rejects(Install.inspect(evil),/inseguras/);
 for(const [name,expected] of [['PPSA99641-ps5-v0.1.3.zip','ps5-v0.1.3'],['PPSA99436-0.2.0-beta.zip','0.2.0-beta'],['Juego v1.5 (2).zip','v1.5'],['PPSA99641.zip','']])
  assert.equal(Install.versionFrom(name),expected,name);
});

const Games=require('../electron/ps5-games.cjs');
const swap=data=>{const copy=Buffer.from(data);for(let i=0;i<copy.length;i+=2)[copy[i],copy[i+1]]=[copy[i+1],copy[i]];return copy;};
function cartridge(code){const data=Buffer.alloc(4096,7);data.writeUInt32BE(0x80371240,0);data.write(code,0x3b,'latin1');return data;}
function disc(code,revision=0){const data=Buffer.alloc(4096);data.write(code,0,'latin1');data[7]=revision;data.writeUInt32BE(0xc2339f3d,0x1c);return data;}
function xboxDisc(name,program){
 const data=Buffer.alloc(40*2048+program.length);
 data.write('MICROSOFT*XBOX*MEDIA',32*2048,'latin1');data.writeUInt32LE(33,32*2048+20);data.writeUInt32LE(2048,32*2048+24);
 const at=33*2048;data.writeUInt32LE(40,at+4);data.writeUInt32LE(program.length,at+8);data[at+13]=name.length;data.write(name,at+14,'latin1');
 program.copy(data,40*2048);return data;
}
const fileOf=(system,name,data,source='pc',folder='')=>({source,id:name,system,folder,name,size:data.length,head:data.subarray(0,128),
 read:async(offset,length)=>data.subarray(offset,offset+length),stream:()=>require('node:stream').Readable.from([data])});

test('PS5 reconoce un juego por su contenido, no por el nombre',async t=>{
 const port=Games.PORTS.PPSA99309,look=file=>Games.check(port,file);
 assert.equal((await look(fileOf('gamecube','cualquiera.iso',disc('GZLE01')))).state,'yes');
 assert.match((await look(fileOf('gamecube','Wind Waker (USA).iso',disc('GZLP01')))).reason,/europea/);
 assert.match((await look(fileOf('gamecube','x.iso',disc('GZLE01',1)))).reason,/revisión/);
 assert.match((await look(fileOf('wiiu','The Wind Waker HD.wux',Buffer.alloc(200)))).reason,/Wii U/);
 const rvz=Buffer.concat([Buffer.from('RVZ\x01','latin1'),Buffer.alloc(0x54),disc('GZLE01')]);
 assert.match((await look(fileOf('gamecube','x.rvz',rvz))).reason,/Convertilo/);
 assert.equal(await look(fileOf('gamecube','otro.iso',disc('GALE01'))),null);
 assert.equal((await Games.check(Games.PORTS.PPSA99305,fileOf('gamecube','tp.iso',disc('GZ2P01')))).state,'maybe');
 const xex=Buffer.alloc(4096);xex.write('XEX2',0,'latin1');xex.writeUInt32BE(1,0x14);xex.writeUInt32BE(0x40006,0x18);xex.writeUInt32BE(0x100,0x1c);xex.writeUInt32BE(0x5451080b,0x10c);
 assert.equal((await Games.check(Games.PORTS.PPSA92008,fileOf('xbox360','disco.iso',xboxDisc('default.xex',xex)))).state,'yes');
 const xbe=Buffer.alloc(4096);xbe.writeUInt32LE(0x10000,0x104);xbe.writeUInt32LE(0x10200,0x118);xbe.writeUInt32LE(0x4541003e,0x208);
 assert.equal((await Games.check(Games.PORTS.PPSA99063,fileOf('xbox','disco.iso',xboxDisc('default.xbe',xbe)))).state,'yes');
 const rom=cartridge('NFUE');assert.equal((await Games.check(Games.PORTS.PPSA64065,fileOf('n64','Conker.n64',swap(rom)))).state,'maybe');
 assert.ok(Games.bigEndian(swap(rom)).equals(rom));
});

test('PS5 ofrece lo que falta, lo envía completo y no reemplaza nada',async t=>{
 const rom=cartridge('NDOE'),port=Games.PORTS.PPSA64064,before=port.sha1;
 port.sha1=[require('node:crypto').createHash('sha1').update(rom).digest('hex')];t.after(()=>{port.sha1=before;});
 const app=id=>({['/data/homebrew/'+id+'/eboot.bin']:'x'});
 const files={...app('PPSA64064'),...app('PPSA99309'),...app('PPSA99312'),...app('PPSA98510'),'/data/homebrew/PPSA99312/mi disco.iso':'ya estaba'};
 let fail=false;const ps5=await fakeConsole(files,{refuse:line=>fail&&line.startsWith('RNTO')});t.after(ps5.close);
 const apps=await Ps5.homebrew(ps5.target);
 const cue=Buffer.from('FILE "Juego (Track 1).bin" BINARY\n  TRACK 01 MODE2/2352\nFILE "Juego (Track 2).bin" BINARY\n'),chd=Buffer.concat([Buffer.from('MComprHD'),Buffer.alloc(100)]);
 const have=[fileOf('n64','DK.n64',swap(rom),'deck'),fileOf('n64','DK.n64',swap(rom)),fileOf('psx','Juego.cue',cue,'deck'),fileOf('psx','Juego (Track 1).bin',Buffer.from('uno'),'deck'),
  fileOf('psx','Juego (Track 2).bin',Buffer.from('dos'),'deck'),fileOf('psx','Roto.cue',Buffer.from('FILE "falta.bin" BINARY'),'deck'),fileOf('psx','Falso.chd',Buffer.alloc(200)),fileOf('psx','Otro.chd',chd)];
 const {result,items}=await Games.search(ps5.target,apps,have);
 assert.deepEqual(result.ports.map(item=>[item.app,item.options.length]),[['PPSA64064',1],['PPSA99309',0]]);
 assert.deepEqual(result.emulators[0].games.map(game=>[game.name,game.there]),[['Juego',false],['Otro',false]]);
 const dk=items.get(result.ports[0].options[0].key),seen=[];
 fail=true;await assert.rejects(Games.send(ps5.target,dk),/451/);fail=false;
 assert.ok(!Object.keys(files).some(name=>name.includes('DK')));
 await Games.send(ps5.target,dk,{progress:(done,total)=>seen.push(done/total)});assert.equal(seen.at(-1),1);
 assert.ok(files['/data/homebrew/PPSA64064/DK.z64'].equals(rom));
 await assert.rejects(Games.send(ps5.target,dk),/ya está/);
 await Games.send(ps5.target,items.get(result.emulators[0].games[0].key));
 const base='/data/SwanStationPS5/games/Juego/';assert.equal(text(files,base+'Juego (Track 2).bin'),'dos');assert.equal(text(files,base+'Juego.cue'),cue.toString());
 const other=items.get(result.emulators[0].games[1].key),stop=new AbortController();stop.abort();
 await assert.rejects(Games.send(ps5.target,other,{signal:stop.signal}),/cancelado/);
 assert.ok(!Object.keys(files).some(name=>name.startsWith('/data/deckstop/juegos/')||name.includes('Otro')));
 const again=await Games.search(ps5.target,apps,have);
 assert.deepEqual(again.result.ports.map(item=>item.app),['PPSA99309']);assert.equal(again.result.emulators[0].games[0].there,true);
});

test('Deck Library: solo se aceptan archivos con una ficha válida',()=>{
 const row={id:'a'.repeat(20),system:'ps2',folder:'.',name:'Juego.iso',size:5,head:Buffer.from('hola').toString('base64')};
 const list=Games.deckFiles({files:[row,{...row,id:'../x'},{...row,name:'x.exe'},{...row,size:-1},{...row,system:'nada'},null]},()=>{},()=>{});
 assert.equal(list.length,1);assert.equal(list[0].head.toString(),'hola');assert.deepEqual(Games.deckFiles(null),[]);
});

test('PS5 recibe una BIOS por región, reconocida por su contenido',async t=>{
 const ps1=Buffer.alloc(512*1024);ps1.write('Sony Computer Entertainment',0x108,'latin1');
 const ps2=version=>{const data=Buffer.alloc(4*1024**2);[['RESET',0x2700],['ROMDIR',0x35],['ROMVER',16]].forEach(([name,size],index)=>{data.write(name,0x2700+index*16,'latin1');data.writeUInt32LE(size,0x270c+index*16);});data.write(version,0x2740,'latin1');return data;};
 assert.equal(Games.biosInfo(ps1).console,'psx');assert.deepEqual(Games.biosInfo(ps2('0200EC20040614')),{console:'ps2',version:'0200EC20040614'});
 assert.equal(Games.biosInfo(Buffer.alloc(512*1024)),null);assert.equal(Games.biosInfo(Buffer.alloc(4*1024**2)),null);
 const folder=temporary(t),rows=[['a.bin',ps1],['b.bin',ps2('0160EC20020319')],['c.bin',ps2('0200EC20040614')],['tv.bin',ps2('0250JC20100415')],['j.bin',ps2('0220JC20060905')],['dev.bin',ps2('0200AD20040614')],['nada.bin',Buffer.alloc(9)]]
  .map(([name,data],id)=>{const file=path.join(folder,name);fs.writeFileSync(file,data);return {id,name,path:file};});
 const have=Games.localBios(rows);assert.equal(have.length,6);
 assert.deepEqual(Games.chooseBios('ps2',have).map(choice=>[choice.name,choice.region]),[['c.bin','Europa'],['j.bin','Japón']]);
 assert.deepEqual(Games.chooseBios('psx',have),[]);
 have[0].bios.md5='32736f17079d0b2b7024407c39bd3050';
 const files={'/data/homebrew/PPSA99203/eboot.bin':'x','/data/homebrew/PPSA98510/eboot.bin':'x'},ps5=await fakeConsole(files);t.after(ps5.close);
 const apps=await Ps5.homebrew(ps5.target),{result,items}=await Games.search(ps5.target,apps,have);
 assert.deepEqual(result.emulators.map(emulator=>emulator.bios),['offer','offer']);
 for(const emulator of result.emulators)await Games.send(ps5.target,items.get(emulator.pack.key));
 assert.ok(files['/data/SwanStationPS5/bios/scph5502.bin'].equals(ps1));assert.ok(files['/data/PCSX2/bios/c.bin'].equals(ps2('0200EC20040614')));
 await assert.rejects(Games.send(ps5.target,items.get(result.emulators[0].pack.key)),/BIOS ya está/);
 assert.deepEqual((await Games.search(ps5.target,apps,have)).result.emulators.map(emulator=>[emulator.bios,emulator.pack]),[['ready',null],['ready',null]]);
 const row={id:'a'.repeat(20),system:'bios',folder:'.',name:'x.bin',size:512*1024,bios:{console:'psx',md5:'0'.repeat(32)}};
 assert.equal(Games.deckFiles({files:[row,{...row,size:5},{...row,bios:{console:'psx',md5:'x'}},{...row,bios:null}]}).length,1);
});

test('PS5 pasa a RetroArch varios juegos juntos, cada uno a la carpeta de su consola',async t=>{
 const RA='/data/homebrew/PPSA99169',cd=Buffer.alloc(128*1024);cd.write('SEGA',0x100,'latin1');cd.write('MEGA-CD BOOT ROM',0x120,'latin1');cd.write('U',0x1f0,'latin1');
 const files={[RA+'/eboot.bin']:'x',[RA+'/content/megadrive/Ya esta.zip']:'PK',[RA+'/content/gba/leeme.txt']:'x'};
 let refuse=()=>false;const ps5=await fakeConsole(files,{free:1e9,refuse:line=>refuse(line)});t.after(ps5.close);
 const zip=(system,name,source='pc')=>fileOf(system,name,Buffer.from('PK '+name),source),chd=Buffer.concat([Buffer.from('MComprHD'),Buffer.alloc(100)]);
 const have=[zip('megadrive','Sonic.zip'),zip('megadrive','Ya esta.zip'),zip('gba','Metroid.zip'),zip('gba','Metroid.zip','deck'),zip('gba','[BIOS] GBA.zip'),fileOf('snes','Roto.zip',Buffer.from('nada')),
  zip('neogeo','neogeo.zip'),zip('neogeo','kof98.zip'),fileOf('segacd','Snatcher.chd',chd),fileOf('segacd','Falso.chd',Buffer.alloc(200)),
  fileOf('dreamcast','Crazy Taxi.gdi',Buffer.from('2\n1 0 4 2352 "track 01.bin" 0\n2 600 0 2352 track02.raw 0\n')),fileOf('dreamcast','track 01.bin',Buffer.from('uno')),fileOf('dreamcast','track02.raw',Buffer.from('dos')),
  fileOf('gamecube','Mario.iso',disc('GMSE01')),fileOf('n64','Mario 64.n64',swap(cartridge('NSME'))),
  {...fileOf('bios','sega.bin',cd),bios:Games.biosInfo(cd)},{...fileOf('bios','neogeo.zip',Buffer.from('PK 000-lo.lo')),read:undefined,bios:Games.biosInfo(Buffer.from('PK 000-lo.lo'),'neogeo.zip')}];
 const apps=await Ps5.homebrew(ps5.target),{result,items}=await Games.search(ps5.target,apps,have);
 const of=system=>result.emulators.find(emulator=>emulator.system===system);
 assert.equal(result.free,1e9);assert.equal(of('psx'),undefined);
 assert.deepEqual(of('megadrive').games.map(game=>[game.name,game.there]),[['Sonic',false],['Ya esta',true]]);
 assert.deepEqual(['gba','neogeo','segacd','dreamcast','gamecube','n64'].map(system=>of(system).games.map(game=>game.name).join()),['Metroid','kof98','Snatcher','Crazy Taxi','Mario','Mario 64']);
 assert.deepEqual(['gba','segacd','neogeo','pcenginecd'].map(system=>of(system).bios),['ready','offer','offer','missing']);
 const all=result.emulators.flatMap(emulator=>[...emulator.games.map(game=>game.key),...(emulator.pack?[emulator.pack.key]:[])]).map(key=>items.get(key)),seen=[],before=ps5.commands.filter(line=>line.startsWith('USER')).length;
 const done=await Games.sendMany(ps5.target,all,{progress:(value,total,step)=>seen.push([value/total,step.index])});
 assert.deepEqual(done.failed.map(failure=>failure.item.files[0].name),['Roto.zip','Ya esta.zip']);assert.equal(done.sent.length,all.length-2);assert.equal(done.stopped,'');
 assert.deepEqual(seen.at(-1),[1,all.length-1]);
 assert.ok(seen.every(([value],index)=>!index||value>=seen[index-1][0]));
 for(const name of ['megadrive/Sonic.zip','gba/Metroid.zip','neogeo/kof98.zip','segacd/Snatcher.chd','dreamcast/Crazy Taxi/Crazy Taxi.gdi','dreamcast/Crazy Taxi/track02.raw','gc/Mario.iso','n64/Mario 64.n64'])assert.ok(files[RA+'/content/'+name],name);
 assert.ok(files[RA+'/system/bios_CD_U.bin'].equals(cd));assert.ok(files[RA+'/system/fbneo/neogeo.zip']);
 assert.equal(files[RA+'/content/megadrive/Ya esta.zip'],'PK');assert.ok(!Object.keys(files).some(name=>name.startsWith('/data/deckstop/juegos/')));
 assert.equal(ps5.commands.filter(line=>line.startsWith('USER')).length-before,2); // every game, and cleaning
});

function nsp(ticket){
 const names=Buffer.from((ticket?ticket+'0000000000000005.tik\0':'')+'contenido.nca\0','latin1'),head=Buffer.alloc(16+24);
 head.write('PFS0',0,'latin1');head.writeUInt32LE(1,4);head.writeUInt32LE(names.length,8);
 return Buffer.concat([head,names,Buffer.alloc(300,ticket?ticket.charCodeAt(14):1)]);
}
test('PS5 usa el emulador propio de cada consola y sugiere los que faltan',async t=>{
 const app=id=>({['/data/homebrew/'+id+'/eboot.bin']:'x'}),files={...app('PPSA99016'),...app('PPSA99021'),...app('PPSA99922'),...app('PPSA99169'),...app('PPSA99210')};
 const ps5=await fakeConsole(files);t.after(ps5.close);
 const update={...fileOf('switch','Juego [0100000000010000][v65536].nsp',nsp('0100000000010800'),'pc','a'),extra:true};
 const have=[fileOf('switch','Juego[0100000000010000][US][v0].nsp',nsp('0100000000010000')),update,
  {...fileOf('switch','Juego [0100000000010800][v131072].nsp',nsp('0100000000010800')),extra:true},{...fileOf('switch','Extra [0100000000011001][v0].nsp',nsp()),extra:true},
  {...fileOf('switch','De otro [0100000000031001][v0].nsp',nsp()),extra:true},fileOf('switch','Falso [0100000000050000].nsp',Buffer.alloc(400)),fileOf('switch','Casero.nsp',nsp()),
  fileOf('switch2','Nuevo.nup',Buffer.concat([Buffer.from('NUP\x01','latin1'),Buffer.alloc(200)])),fileOf('switch2','Falso.nup',Buffer.alloc(200)),
  fileOf('snes','Zelda.sfc',Buffer.from('zelda')),fileOf('gba','Metroid.gba',Buffer.from('metroid')),fileOf('gb','Tetris.7z',Buffer.from('7z')),fileOf('gb','Tetris.zip',Buffer.from('PK tetris')),fileOf('ps2','x.iso',Buffer.alloc(9))];
 const apps=await Ps5.homebrew(ps5.target),{result,items}=await Games.search(ps5.target,apps,have);
 const names=(id,system)=>result.emulators.find(item=>item.app===id&&item.system===system)?.games.map(game=>[game.name,game.detail].filter(Boolean).join(' · '));
 assert.deepEqual(names('PPSA99016','switch'),['Casero','Juego · con actualización y 1 DLC']);assert.deepEqual(names('PPSA99021','switch2'),['Nuevo']);
 assert.deepEqual(names('PPSA99922','snes'),['Zelda']);assert.deepEqual(names('PPSA99210','gb'),['Tetris']);
 assert.equal(names('PPSA99169','snes'),undefined);assert.equal(names('PPSA99169','gb'),undefined);assert.deepEqual(names('PPSA99169','gba'),['Metroid']); // RetroArch only for the rest
 assert.deepEqual(result.suggested,[]);
 assert.deepEqual(result.emulators.find(item=>item.system==='switch').own.map(own=>[own.system,own.key]),[['switchkeys',''],['switchfw','']]);
 const done=await Games.sendMany(ps5.target,result.emulators.flatMap(item=>item.games).map(game=>items.get(game.key)));assert.deepEqual(done.failed,[]);
 assert.deepEqual(Object.keys(files).filter(name=>!name.startsWith('/data/homebrew/PPSA')||name.includes('content')).sort(),['/data/PS5GBC/games/Tetris.zip','/data/homebrew/PPSA99169/content/gba/Metroid.gba','/data/mariachii/roms/Nuevo.nup',
  '/data/prosperoeden/roms/Casero/Casero.nsp','/data/prosperoeden/roms/Juego/Extra [0100000000011001][v0].nsp','/data/prosperoeden/roms/Juego/Juego [0100000000010800][v131072].nsp','/data/prosperoeden/roms/Juego/Juego[0100000000010000][US][v0].nsp','/data/snes9x/roms/Zelda.sfc'].sort());
 assert.ok((await Games.search(ps5.target,apps,have)).result.emulators.every(item=>item.games.every(game=>game.there)));
 // Without RetroArch each console gets a suggestion. Eden's own folder is respected, and another disk is not written.
 const rest={...app('PPSA99016'),...app('PPSA99021'),...app('PPSA99210')},plain=await fakeConsole(rest);t.after(plain.close);
 rest['/data/prosperoeden/config/prosperoeden.json']='{"game_files":"/data/eden/"}';rest['/data/eden/keys/prod.keys']='x';rest['/data/eden/firmware/a.nca']='x';
 const later=await Ps5.homebrew(plain.target),second=(await Games.search(plain.target,later,have));
 assert.deepEqual(second.result.suggested.map(item=>[item.name,item.consoles]),[['Snes9x PS5',[{label:'Super Nintendo',games:1}]],['PS5GBAX',[{label:'Game Boy Advance',games:1}]]]);
 const eden=second.result.emulators.find(item=>item.system==='switch');assert.deepEqual(eden.own,[]);assert.equal(second.items.get(eden.games[0].key).folder,'/data/eden/roms/Casero');
 rest['/data/prosperoeden/config/prosperoeden.json']='{"game_files":"/mnt/ext1/eden"}';
 const other=(await Games.search(plain.target,later,have)).result.emulators.find(item=>item.system==='switch');assert.match(other.note,/otro disco/);assert.deepEqual(other.games,[]);
});
test('PS5 recibe las claves y el firmware del usuario solo cuando los elige',async t=>{
 const Switch=require('../electron/ps5-switch.cjs'),{ZipFile}=require('yazl');
 const data=temporary(t),put=(name,text)=>{const file=path.join(data,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);return file;};
 const prod=n=>'header_key = '+'a'.repeat(64)+'\nmaster_key_'+n+' = '+'b'.repeat(32)+'\n',hex=c=>c.repeat(32);
 put('eden/keys/prod.keys',prod('05'));const title=put('eden/keys/title.keys',hex('c')+' = '+hex('d'));put('Ryujinx/system/prod.keys',prod('12'));
 put('Ryujinx/bis/system/Contents/registered/'+hex('1')+'.cnmt.nca/00','meta');put('Ryujinx/bis/system/Contents/registered/'+hex('2')+'.nca/00','datos');
 const local=Switch.localSwitch([],data);
 assert.deepEqual(local.map(file=>[file.system,file.name]),[['switchkeys','prod.keys'],['switchkeys','title.keys'],['switchfw',hex('1')+'.cnmt.nca'],['switchfw',hex('2')+'.nca']]);
 assert.match(local[0].id,/Ryujinx/); // the newest
 const files={'/data/homebrew/PPSA99016/eboot.bin':'x'},ps5=await fakeConsole(files);t.after(ps5.close);
 const apps=await Ps5.homebrew(ps5.target),{result,items}=await Games.search(ps5.target,apps,local),[keys,firmware]=result.emulators[0].own;
 assert.equal(Object.keys(files).length,1); // looking sends nothing
 assert.ok(!JSON.stringify(result).includes(hex('b')));
 assert.deepEqual([keys.files,firmware.files,keys.source],[2,2,'pc']);
 assert.deepEqual((await Games.sendMany(ps5.target,[items.get(keys.key),items.get(firmware.key)])).failed,[]);
 assert.equal(text(files,'/data/prosperoeden/keys/prod.keys'),prod('12'));assert.equal(text(files,'/data/prosperoeden/firmware/'+hex('2')+'.nca'),'datos');
 assert.deepEqual((await Games.search(ps5.target,apps,local)).result.emulators[0].own,[]);
 await assert.rejects(Games.send(ps5.target,items.get(keys.key)),/claves ya está/);
 // Chosen by hand: the content decides, not the name.
 assert.deepEqual((await Switch.picked('switchkeys',[put('mis claves.keys',prod('01')),title])).map(file=>file.name),['prod.keys','title.keys']);
 await assert.rejects(Switch.picked('switchkeys',[title]),/Falta prod\.keys/);await assert.rejects(Switch.picked('switchkeys',[put('x.keys','hola')]),/no es un archivo de claves/);
 const zip=new ZipFile(),zipped=path.join(data,'fw.zip');zip.addBuffer(Buffer.from('meta'),'Firmware/'+hex('3')+'.cnmt.nca');zip.addBuffer(Buffer.from('nca'),'Firmware/'+hex('4')+'.nca/00');zip.addBuffer(Buffer.from('x'),'leeme.txt');zip.end();
 await require('node:stream/promises').pipeline(zip.outputStream,fs.createWriteStream(zipped));
 const chosen=await Switch.picked('switchfw',[zipped]);assert.deepEqual(chosen.map(file=>file.name),[hex('3')+'.cnmt.nca',hex('4')+'.nca']);
 await Games.send(ps5.target,{app:apps[0],label:'Tu firmware',files:chosen,names:chosen.map(file=>file.name),folder:'/data/otro/firmware',own:false});
 assert.equal(text(files,'/data/otro/firmware/'+hex('4')+'.nca'),'nca');
 await assert.rejects(Switch.picked('switchfw',[put(hex('5')+'.nca','x')]),/completo/);
 const row={id:'a'.repeat(20),system:'switchkeys',folder:'.',name:'prod.keys',size:9};
 assert.equal(Games.deckFiles({files:[row,{...row,name:'otra.keys'},{...row,system:'switchfw',name:hex('6')+'.nca'},{...row,system:'switchfw',name:'x.nca'}]}).length,2);
});
test('PS5: cada emulador sugerido tiene sus reglas',()=>{
 for(const [id,[name,repo]] of Object.entries(Games.SUGGESTED)){assert.ok(name&&/^[\w.-]+\/[\w.-]+$/.test(repo));assert.ok(Games.EMULATORS[id].every(rule=>Games.SYSTEMS[rule.system]&&(rule.to.startsWith('/data/')||!rule.to.startsWith('/'))),id);}
 const suggested=new Set(Object.keys(Games.SUGGESTED).flatMap(id=>Games.EMULATORS[id].map(rule=>rule.system)));
 for(const rule of Games.EMULATORS.PPSA99169)assert.ok(suggested.has(rule.system),rule.system);
});

test('PS5 sigue con el lote si un juego falla, y se detiene si falta espacio o se cancela',async t=>{
 const RA='/data/homebrew/PPSA99169',files={[RA+'/eboot.bin']:'x'},have=['a','b','c'].map(name=>fileOf('gb',name+'.gb',Buffer.from('juego '+name)));
 const state={refuse:()=>false},ps5=await fakeConsole(files,{refuse:line=>state.refuse(line)}),small=await fakeConsole({...files},{free:10});t.after(ps5.close);t.after(small.close);
 const apps=await Ps5.homebrew(ps5.target),{result,items}=await Games.search(ps5.target,apps,have),all=result.emulators[0].games.map(game=>items.get(game.key));
 assert.equal(result.free,null);
 await assert.rejects(Games.sendMany(small.target,all),/espacio/);assert.ok(!small.commands.some(line=>/^(?:STOR|MKD)/.test(line)));
 const gone={...all[0],files:[{...all[0].files[0],stream:async function*(){yield Buffer.from('jue');throw Object.assign(Error('x'),{code:'ENOENT'});}}]};
 const done=await Games.sendMany(ps5.target,[gone,all[1]]);
 assert.deepEqual(done.failed.map(failure=>failure.reason),['El archivo ya no está en esta PC.']);
 assert.deepEqual(Object.keys(files),[RA+'/eboot.bin',RA+'/content/gb/b.gb']);
 const stop=new AbortController(),cancelled=await Games.sendMany(ps5.target,[all[0],all[2]],{signal:stop.signal,progress:(_done,_total,step)=>{if(step.index)stop.abort();}});
 assert.equal(cancelled.cancelled,true);assert.equal(cancelled.sent.length,1);
 assert.deepEqual(Object.keys(files).slice(1),[RA+'/content/gb/b.gb',RA+'/content/gb/a.gb']);
});

test('PS5 no corta un archivo grande aunque la conexión de control quede en silencio',async t=>{
 const files={},ps5=await fakeConsole(files);t.after(ps5.close);
 await withFtp({...ps5.target,timeout:400},ftp=>ftp.write('/data/grande.iso',async socket=>{
  for(let i=0;i<8;i++){socket.write('parte');await new Promise(resolve=>setTimeout(resolve,150));}
  await new Promise(resolve=>socket.end(resolve));
 }));
 assert.equal(files['/data/grande.iso'].length,40);
});

test('the pages of the console are found, named and remembered',async t=>{
 const http=require('node:http'),Sites=require('../electron/ps5-sites.cjs');
 const serve=(type,body)=>new Promise(resolve=>{const server=http.createServer((_request,response)=>{response.setHeader('Content-Type',type);response.end(body);});server.listen(0,'127.0.0.1',()=>{t.after(()=>server.close());resolve(server.address().port);});});
 const page=await serve('text/html','<html><title>Payload Manager v0.6.6 by X (f4f0)</title>'),service=await serve('application/json','{}');
 const found=await Sites.look('127.0.0.1',[page,service,page]);
 assert.deepEqual(found,[{port:page,name:'Payload Manager'}]);
 assert.deepEqual(Sites.remember([{port:8084,name:'Otro'},{port:9021},{port:'x'},null],[{port:80,name:'Uno'}]),[{port:80,name:'Uno'},{port:8084,name:'Otro'}]);
 assert(![...Sites.USUAL,...Sites.EVERY].some(port=>Sites.LOADERS.has(port)));
});

test('the catalogue only offers and installs what can be verified, and never replaces an app',async t=>{
 const Catalog=require('../electron/ps5-catalog.cjs'),{sha256}=require('../electron/save-store.cjs');
 const root=temporary(t),files={'/data/homebrew/PPSA11111/eboot.bin':'x','/data/pldmgr/payloads/local/ya/ya.elf':'x','/data/pldmgr/payloads/local/ya/meta.json':'{"filename":"ya.elf"}'},ps5=await fakeConsole(files);t.after(ps5.close);
 const zip=fs.readFileSync(await makeZip(root,'app.zip',release)),elf=Buffer.from('\x7fELF nuevo','latin1');
 const app={status:'available',format:'zip',category:'emulators',version:'1.2'};
 const entry={...app,titleid:'PPSA55555',tag:'v1.2',source_repo:'https://github.com/alguien/juego',artifact_url:'https://github.com/alguien/juego/releases/download/v1.2/a.zip',sha256:sha256(zip)};
 const payload=(id,name=id)=>({id,name,filename:id+'_v2.elf',version:'v2',url:'https://github.com/x/y/releases/download/z/'+id+'.elf',checksum:sha256(elf),icon_key:'a'});
 let current=entry;
 const fetchJson=async url=>url===Catalog.PAYLOADS?{payloads:[payload('util'),payload('ya'),payload('kstuff-lite')]}:url.endsWith('/icons.json')?{icons:{a:'data:image/png;base64,AAAA'}}:url.endsWith('index.json')
  ?{apps:[{...app,id:'PPSA55555',titleid:'PPSA55555',name:'Juego',downloads:1},{...app,titleid:'PPSA11111',name:'Ocupado',downloads:5},{...app,titleid:'PPSA22222',category:'store'},{...app,id:'PPSA33333/../x',titleid:'PPSA33333'},null]}:current;
 const found=await Catalog.load(ps5.target,await Ps5.homebrew(ps5.target),{fetchJson});
 assert.deepEqual(found.offers.map(offer=>[offer.name,offer.there]),[['Ocupado','PPSA11111'],['Juego',''],['util',''],['ya','ya']]);
 assert.deepEqual([found.manual,found.manager,found.offers[2].icon],[['kstuff-lite'],true,'data:image/png;base64,AAAA']);
 const download=async(asset,file)=>{const data=asset.url.endsWith('.elf')?elf:zip;fs.writeFileSync(file,data);return sha256(data);};
 const install=offer=>Catalog.install(ps5.target,offer,path.join(root,'bajadas'),{fetchJson,download}),before=Object.keys(files).sort();
 for(const change of [{sha256:'0'.repeat(64)},{sha256:null},{artifact_url:'https://github.com/otro/juego/releases/download/v1.2/a.zip'},{titleid:'PPSA00000'}]){current={...entry,...change};await assert.rejects(install(found.offers[1]));}
 assert.deepEqual(Object.keys(files).sort(),before);
 current=entry;await install(found.offers[1]);await install(found.offers[2]);
 const added=(await Ps5.homebrew(ps5.target)).find(item=>item.id==='PPSA55555');
 assert.deepEqual([added.version,added.repo],['v1.2','alguien/juego']);
 const base='/data/pldmgr/payloads/repo/util@'+Catalog.SOURCE;
 assert.ok(Buffer.from(files[base+'/util_v2.elf']).equals(elf));assert.equal(JSON.parse(text(files,base+'/meta.json')).id,'util');
 assert.deepEqual(apart(files),[]);assert.deepEqual(fs.readdirSync(path.join(root,'bajadas')),[]);
 for(const offer of found.offers.slice(1,3))await assert.rejects(install(offer));
});

test('PS5 vuelve a una copia exacta, guarda antes la partida actual y deshace un corte',async t=>{
 const {restore,isSave}=require('../electron/ps5-restore.cjs');
 const files=sample(),SAVE=WW+'/userdata/save/';let refuse=()=>false;
 const ps5=await fakeConsole(files,{refuse:line=>refuse(line)});t.after(ps5.close);
 const store=new LocalSaveStore(temporary(t)),key='ps5-ppsa99641',app={id:'PPSA99641',title:'PPSA99641',name:'Wind Waker HD',version:'1'};
 const state=()=>Object.fromEntries(Object.keys(files).filter(name=>name.startsWith('/data/homebrew/')).sort().map(name=>[name,text(files,name)]));
 const first=await Ps5.backup(ps5.target,store,app),original=state();
 assert.equal((await restore(ps5.target,store,app,first.id)).changed,0);
 const advance=()=>{files[SAVE+'user/cking.sav']='partida avanzada';files[SAVE+'user/slot2.sav']='otra ranura';delete files[SAVE+'user/cking pic.sav'];};
 advance();const advanced=state();

 // Any step of the swap can fail: the saved games of the console stay as they were.
 for(const cut of ['slot2.sav','cking.sav','cking pic.sav']){
  let once=true;refuse=line=>once&&line.startsWith('RNTO ')&&line.endsWith(cut)&&!(once=false);
  await assert.rejects(restore(ps5.target,store,app,first.id),/quedó la partida que estaba/,cut);
  assert.deepEqual(state(),advanced,cut);
 }
 // A file that does not arrive as it was sent changes nothing.
 refuse=line=>{if(line.startsWith('RETR /data/deckstop/nuevo/'))files[line.slice(5)]='roto';return false;};
 await assert.rejects(restore(ps5.target,store,app,first.id),/llegó dañado/);assert.deepEqual(state(),advanced);
 // The connection drops in the middle and cannot come back: the next try repairs it.
 let moves=0;refuse=line=>/^RN/.test(line)&&line.includes('partidas-')&&++moves>2||moves>2&&/^(?:DELE|RMD|LIST)/.test(line);
 await assert.rejects(restore(ps5.target,store,app,first.id),/a la mitad/);
 refuse=()=>false;
 const done=await restore(ps5.target,store,app,first.id);
 assert.equal(done.changed,3);assert.deepEqual(state(),original);assert.deepEqual(apart(files),[]);
 assert.equal(text(files,SAVE+'live_identity.bin'),'consola');
 assert.equal(Ps5.backupState(store,(await Ps5.homebrew(ps5.target)).find(item=>item.id===app.id)).state,'current');
 // The one it replaced can come back.
 await restore(ps5.target,store,app,done.backup);assert.deepEqual(state(),advanced);

 files['/data/shadowmount/debug.log']='[GAME] started: PPSA99641 pid=1';
 await assert.rejects(restore(ps5.target,store,app,first.id),/Cerrá Wind Waker HD/);assert.deepEqual(state(),advanced);
 delete files['/data/shadowmount/debug.log'];
 const other=store.put(key,[{path:'eboot.bin',data:Buffer.from('x')}]);
 await assert.rejects(restore(ps5.target,store,app,other.id),/no son partidas/);
 fs.writeFileSync(path.join(store.folder(key,first.id),'archivos','userdata','save','user','cking.sav'),'otra cosa');
 await assert.rejects(restore(ps5.target,store,app,first.id),/dañado/);assert.deepEqual(state(),advanced);
 for(const [name,expected] of [['save/a',true],['userdata/saves/x/b.sav',true],['save',false],['game/save/a',false],['save/prod.keys',false],['eboot.bin',false]])assert.equal(isSave(name),expected,name);
});

const Saves=require('../electron/ps5-saves.cjs');
/** A database with these rows, as the console keeps them. */
function database(t,sql,insert,rows){
 const {DatabaseSync}=require('node:sqlite'),file=path.join(temporary(t),'d.db'),db=new DatabaseSync(file);
 db.exec(sql);for(const row of rows)db.prepare(insert).run(...row);db.close();return fs.readFileSync(file);
}
const savedata=(t,rows)=>database(t,'CREATE TABLE savedata(title_id,dir_name,main_title,sub_title,detail,user_param,blocks,free_blocks,size_kib,system_blocks,mtime,account_id)',
 "INSERT INTO savedata VALUES(?,?,?,'','',0,96,1,3072,0,?,'cuenta-privada')",rows);
const ANA='1a2b3c4d',BRUNO='1a2b3c4e',of=(user,rest)=>'/user/home/'+user+'/'+rest;
const household=t=>({
 [of(ANA,'username.dat')]:'Ana\0\0\0\0',[of(BRUNO,'username.dat')]:'Bruno\0',[of('1a2b3c4f','username.dat')]:'Sin partidas\0',
 [of(ANA,'savedata_prospero/PPSA00001/sdimg_UNO')]:'ana uno',[of(ANA,'savedata_prospero/PPSA00001/sdimg_sce_bu_UNO')]:'repetida',
 [of(ANA,'savedata_prospero/PPSA00001/sdimg_DOS')]:'ana dos',[of(ANA,'savedata_prospero/PPSA00001/sdimg_sce_bu_SOLA')]:'sin original',
 [of(ANA,'savedata_prospero/sce_backup/sdimg_X')]:'no',[of(ANA,'savedata_prospero_meta/user/PPSA00001/UNO_icon0.png')]:'dibujo',[of(ANA,'savedata_prospero_meta/user/PPSA00001/VIEJA_icon0.png')]:'otro',
 [of(ANA,'savedata/CUSA00002/sdimg_P4')]:'ana ps4',[of(ANA,'savedata/CUSA00002/P4.bin')]:'clave',
 [of(BRUNO,'savedata_prospero/PPSA00001/sdimg_UNO')]:'bruno uno',
 ['/system_data/savedata_prospero/'+ANA+'/db/user/savedata.db']:savedata(t,[['PPSA00001','UNO','Capítulo 1','2026-01-02T10:00:00.00Z'],['PPSA00001','DOS','Capítulo 2','2026-01-03T10:00:00.00Z']]),
 '/system_data/priv/mms/app.db':database(t,'CREATE TABLE tbl_contentinfo(titleId,titleName);CREATE TABLE tbl_iconinfo_0123(titleId,titleName)',"INSERT INTO tbl_iconinfo_0123 VALUES(?,?)",[['PPSA00001','Aurora']]),
});
test('PS5 separa las partidas de cada usuario y las copia sin escribir en la consola',async t=>{
 const files=household(t),ps5=await fakeConsole(files);t.after(ps5.close);
 const users=await Saves.users(ps5.target),store=new LocalSaveStore(temporary(t));
 assert.deepEqual(users.map(user=>[user.name,user.games.map(game=>[game.platform,game.name,game.saves])]),[['Ana',[['PS5','Aurora',3],['PS4','CUSA00002',1]].sort((a,b)=>a[1].localeCompare(b[1],'es'))],['Bruno',[['PS5','Aurora',1]]]]);
 const [ana,bruno]=users,game=ana.games.find(item=>item.platform==='PS5');
 assert.equal(game.modified,'2026-01-03T10:00:00.00Z');assert.equal(Saves.backupState(store,game).state,'none');
 const copy=await Saves.backup(ps5.target,store,game,ana.name);await Saves.backup(ps5.target,store,bruno.games[0],bruno.name);
 const key=Saves.storeKey(ANA,'PPSA00001'),read=(where,id,name)=>fs.readFileSync(path.join(store.folder(where,id),'archivos',...name.split('/')),'utf8');
 assert.deepEqual(store.manifest(key,copy.id).files.map(file=>file.path).sort(),['iconos/UNO_icon0.png','partidas/sdimg_DOS','partidas/sdimg_UNO','partidas/sdimg_sce_bu_SOLA']);
 assert.equal(read(key,copy.id,'partidas/sdimg_UNO'),'ana uno');
 const other=Saves.storeKey(BRUNO,'PPSA00001');assert.equal(read(other,store.list(other)[0].id,'partidas/sdimg_UNO'),'bruno uno');
 assert.equal(store.list(key)[0].user.name,'Ana');assert.ok(!JSON.stringify(store.manifest(key,copy.id)).includes('cuenta-privada'));
 assert.equal(Saves.backupState(store,game).state,'current');assert.equal(Saves.backupState(store,{...game,signature:'x'}).state,'changed');
 assert.ok(!ps5.commands.some(line=>/^(?:STOR|MKD|DELE|RMD|RNFR|RNTO)/.test(line)));
 // Only what changed is downloaded again.
 files[of(ANA,'savedata_prospero/PPSA00001/sdimg_DOS')]='ana dos y medio';ps5.commands.length=0;
 const next=await Saves.backup(ps5.target,store,game,ana.name);
 assert.ok(next.created);assert.deepEqual(ps5.commands.filter(line=>/^RETR .*(?:sdimg_|icon0)/.test(line)).map(line=>line.split('/').at(-1)),['sdimg_DOS']);
 assert.equal(read(key,next.id,'partidas/sdimg_UNO'),'ana uno');assert.equal(read(key,copy.id,'partidas/sdimg_DOS'),'ana dos');
 assert.equal((await Saves.backup(ps5.target,store,game,ana.name)).created,false);assert.equal(store.list(key).length,2);
});
test('PS5 no deja copias a medias si la partida cambia, se cancela o falta espacio',async t=>{
 const files=household(t),target=of(ANA,'savedata_prospero/PPSA00001/sdimg_UNO');let act=()=>{};
 const ps5=await fakeConsole(files,{onRead:name=>{if(name===target)act();}});t.after(ps5.close);
 const root=temporary(t),store=new LocalSaveStore(root),[ana]=await Saves.users(ps5.target),game=ana.games.find(item=>item.platform==='PS5'),clean=()=>assert.deepEqual(fs.readdirSync(path.join(root,Saves.storeKey(ANA,'PPSA00001'))),[]);
 act=()=>{files[target]='otra partida';};await assert.rejects(Saves.backup(ps5.target,store,game,'Ana'),/cambió/);clean();
 const controller=new AbortController();act=()=>controller.abort();await assert.rejects(Saves.backup(ps5.target,store,game,'Ana',{signal:controller.signal}),/cancelada/);clean();
 await assert.rejects(store.keep(Saves.storeKey(ANA,'PPSA00001'),[{path:'a',size:1,stamp:'',read:async()=>{}}],{},{reserve:2**60}),/espacio/);clean();
 assert.throws(()=>Saves.storeKey('../x','PPSA00001'),/no es válida/);
});

test('PS5 actualiza homebrews y .elf desde su proyecto o el catálogo, muestra los cambios y vuelve atrás',async t=>{
 const Updates=require('../electron/ps5-updates.cjs'),Catalog=require('../electron/ps5-catalog.cjs'),{sha256}=require('../electron/save-store.cjs');
 const root=temporary(t),MANAGER='/data/pldmgr/payloads/',LIST='https://lista.example/p.json',elf=Buffer.from('\x7fELF dos','latin1');
 const files={...installed(),[MANAGER+'repo/ftp@1/ftp_v1.elf']:'\x7fELF uno',[MANAGER+'repo/ftp@1/meta.json']:JSON.stringify({kind:'repo',id:'ftp',name:'ftp',filename:'ftp_v1.elf',version:'v1.9',checksum:'x',source_url:LIST}),
  [MANAGER+'local/kstuff/kstuff.elf']:'x',[MANAGER+'local/kstuff/meta.json']:'{"kind":"local","filename":"kstuff.elf"}'};
 const ps5=await fakeConsole(files);t.after(ps5.close);
 const zip=fs.readFileSync(await makeZip(root,'app.zip',release)),snapshot=()=>Object.fromEntries(Object.entries(files).filter(([name])=>!name.startsWith('/data/deckstop/')).map(([name,data])=>[name,data.toString('latin1')])),original=snapshot();
 const entry={id:'PPSA55555',titleid:'PPSA55555',status:'available',format:'zip',name:'Juego de Prueba',tag:'v1.2.0',content_version:'01.002.000',release_notes:'- Arreglos',sha256:sha256(zip),source_repo:'https://github.com/alguien/juego',artifact_url:'https://github.com/alguien/juego/releases/download/v1.2.0/a.zip'};
 let current=entry,digest=sha256(elf);
 const feed=(tag,text)=>'<feed><entry><link href="https://github.com/x/y/releases/tag/'+tag+'"/><content type="html">&lt;p&gt;'+text+'&lt;/p&gt;</content></entry></feed>';
 const read=async url=>{
  if(url===Catalog.PAYLOADS)return {payloads:[]};if(url.endsWith('/icons.json'))return {};
  if(url===LIST)return {payloads:[{id:'ftp',name:'ftp',filename:'ftp_v1.10.elf',version:'v1.10',url:'https://github.com/a/b/x.elf',source:'https://github.com/autor/ftp/releases',checksum:digest}]};
  if(url.startsWith(Catalog.APPS)){if(!current)throw Error('sin catálogo');return url.endsWith('index.json')?{apps:[current]}:current;}
  if(url.endsWith('autor/ftp/releases.atom'))return feed('v1.10','Más rápido');
  if(url.includes('/releases/tags/'))return {assets:[{name:'juego-windows.zip'},{name:'juego.zip',digest:'sha256:'+sha256(zip)}]};
  if(url.includes('api.github.com'))return [{tag_name:'v1.3.0',body:'Del proyecto'}];
  throw Error('La fuente respondió 404: '+url);
 };
 const look=async()=>{const [app]=await Ps5.homebrew(ps5.target);return [app,(await Updates.published([app],read,null)).items[app.id]];};
 // Another program with the same identifier, and entries that cannot be verified, are not used.
 for(const change of [{name:'Otra cosa'},{sha256:null},{artifact_url:'https://github.com/otro/juego/releases/download/v1.2.0/a.zip'}]){current={...entry,...change};assert.equal((await look())[1],undefined);}
 current=entry;let [app,item]=await look();
 assert.deepEqual([app.repo,item.repo,item.latest,item.notes,Updates.stateOf(app,item)],['','alguien/juego','v1.2.0','• Arreglos','update']);
 const folder=path.join(root,'bajadas'),download=async(asset,file)=>{const data=/\.elf$/.test(asset.url)?elf:zip;fs.writeFileSync(file,data);return sha256(data);};
 await assert.rejects(Updates.updateApp(ps5.target,app,{...item,package:{...item.package,digest:'0'.repeat(64)}},folder,{read,download}),/no es el publicado/);
 assert.deepEqual(snapshot(),original);
 const result=await Updates.updateApp(ps5.target,app,item,folder,{read,download});
 assert.deepEqual([result.updated,result.kept,text(files,APP+'/eboot.bin'),text(files,APP+'/userdata/save/slot1.sav')],[true,2,'programa 2','mi partida']);
 [app,item]=await look();assert.deepEqual([app.version,app.repo,Updates.stateOf(app,item)],['v1.2.0','alguien/juego','current']);
 // The project answers when the app is not in the catalogue, or is there from another project.
 for(const other of [null,{...entry,source_repo:'https://github.com/espejo/juego',artifact_url:'https://github.com/espejo/juego/releases/download/v9/a.zip',tag:'v9'}]){current=other;[app,item]=await look();assert.deepEqual([item.latest,item.notes,item.repo,item.package],['v1.3.0','Del proyecto','alguien/juego',undefined]);}
 let more=await Updates.inspect(ps5.target,[app],read);
 const find=key=>more.elves.find(item=>item.key===key);
 assert.deepEqual([more.previous,find('repo-ftp@1').state,find('repo-ftp@1').notes,find('local-kstuff').origin],[['app/PPSA55555'],'update','Más rápido','manual']);
 await assert.rejects(Updates.updatePayload(ps5.target,find('local-kstuff'),folder,{download}),/no se puede actualizar/);
 digest='0'.repeat(64);more=await Updates.inspect(ps5.target,[app],read);await assert.rejects(Updates.updatePayload(ps5.target,find('repo-ftp@1'),folder,{download}),/no es el publicado/);
 digest=sha256(elf);more=await Updates.inspect(ps5.target,[app],read);await Updates.updatePayload(ps5.target,find('repo-ftp@1'),folder,{download});
 assert.deepEqual(Object.keys(files).filter(name=>name.startsWith(MANAGER+'repo/')).sort(),[MANAGER+'repo/ftp@1/ftp_v1.10.elf',MANAGER+'repo/ftp@1/meta.json']);
 more=await Updates.inspect(ps5.target,[app],read);assert.deepEqual([find('repo-ftp@1').state,more.previous],['current',['app/PPSA55555','elf/repo-ftp@1']]);
 // From the project itself, choosing the package of the console.
 current=null;[app,item]=await look();await Updates.updateApp(ps5.target,app,item,folder,{read,download});
 assert.equal((await Ps5.homebrew(ps5.target))[0].version,'v1.3.0');
 await Updates.goBack(ps5.target,{app});assert.equal((await Ps5.homebrew(ps5.target))[0].version,'v1.2.0');
 await assert.rejects(Updates.goBack(ps5.target,{app}),/Ya no está/);
 await Updates.goBack(ps5.target,{item:find('repo-ftp@1')});
 const managed=all=>Object.fromEntries(Object.entries(all).filter(([name])=>name.startsWith(MANAGER)));assert.deepEqual(managed(snapshot()),managed(original));
 assert.deepEqual(apart(files),[]);assert.deepEqual(fs.readdirSync(folder),[]);
});

test('PS5 deja la versión que estaba si volver atrás falla o el juego está abierto',async t=>{
 const Updates=require('../electron/ps5-updates.cjs');
 const root=temporary(t),files=installed();let block=false;
 const ps5=await fakeConsole(files,{refuse:line=>block&&line==='RNTO '+APP+'/eboot.bin'&&(block=false,true)});t.after(ps5.close);
 const original=Object.fromEntries(Object.entries(files).map(([name,data])=>[name,data.toString()]));
 await Install.install(ps5.target,await Install.inspect(await makeZip(root,'juego.zip',release)),{app:(await Ps5.homebrew(ps5.target))[0],version:'v1.2.0'});
 const [app]=await Ps5.homebrew(ps5.target),all=()=>Object.fromEntries(Object.entries(files).map(([name,data])=>[name,data.toString()])),updated=all();
 files[LOG]='[GAME] started: PPSA55555\n';await assert.rejects(Updates.goBack(ps5.target,{app}),/Cerrá/);delete files[LOG];
 block=true;await assert.rejects(Updates.goBack(ps5.target,{app}),/quedó la que estaba/);
 assert.deepEqual(all(),updated);
 await Updates.goBack(ps5.target,{app});assert.deepEqual(all(),original);
});
