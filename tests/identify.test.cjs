const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Identify=require('../electron/identify.cjs');

function iso(config,{system='PLAYSTATION',sector=2048,skip=0}={}){
 const image=Buffer.alloc(sector*24);
 const volume=16*sector+skip;
 image[volume]=1;image.write('CD001',volume+1,'latin1');image.write(system.padEnd(32),volume+8,'latin1');
 image.writeUInt32LE(20,volume+158);image.writeUInt32LE(2048,volume+166);
 const name=config?'SYSTEM.CNF;1':'PSP_GAME',entry=20*sector+skip,length=33+name.length+1;
 image[entry]=length;image.writeUInt32LE(21,entry+2);image.writeUInt32LE(config?.length||0,entry+10);image[entry+32]=name.length;image.write(name,entry+33,'latin1');
 if(config)image.write(config,21*sector+skip,'latin1');
 return image;
}
function zip(name){
 const file=Buffer.from(name),local=Buffer.alloc(30+file.length),central=Buffer.alloc(46+file.length),end=Buffer.alloc(22);
 local.writeUInt32LE(0x04034b50);local.writeUInt16LE(file.length,26);file.copy(local,30);
 central.writeUInt32LE(0x02014b50);central.writeUInt16LE(file.length,28);file.copy(central,46);
 end.writeUInt32LE(0x06054b50);end.writeUInt32LE(central.length,12);end.writeUInt32LE(local.length,16);
 return Buffer.concat([local,central,end]);
}
const magic=(offset,value)=>{const b=Buffer.alloc(0x400);b.writeUInt32BE(value,offset);return b;};
const at=(offset,text)=>{const b=Buffer.alloc(offset+64);b.write(text,offset,'latin1');return b;};

test('la consola se reconoce por el contenido, la extensión o la carpeta',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'deckstop-identify-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const check=(name,content,expected)=>{
  const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);
  assert.equal(Identify.identify(root,file,content.length),expected,name);
 };
 check('Guitar Hero II.iso',iso('BOOT2 = cdrom0:\\SLUS_214.47;1'),'ps2');
 check('Crash.iso',iso('BOOT = cdrom:\\SCUS_949.00;1'),'psx');
 check('Crash.bin',iso('BOOT = cdrom:\\SCUS_949.00;1',{sector:2352,skip:24}),'psx');
 check('Crash.cue',Buffer.from('FILE "Crash.bin" BINARY\n  TRACK 01 MODE2/2352\n'),'psx');
 check('Patapon.iso',iso(null,{system:'PSP GAME'}),'psp');
 check('Mario Galaxy.iso',magic(0x18,0x5d1c9ea3),'wii');
 check('Wind Waker.iso',magic(0x1c,0xc2339f3d),'gamecube');
 check('Halo.iso',at(0x10000,'MICROSOFT*XBOX*MEDIA'),'xbox');
 check('Heavenly Sword.iso',at(0x800,'PlayStation3'),'ps3');
 // A folder never overrides what the disc says.
 check('GameCube/Otro.iso',iso('BOOT2 = cdrom0:\\SLUS_200.02;1'),'ps2');
 check('suelto.gba',Buffer.from('x'),'gba');
 check('Super Metroid.zip',zip('Super Metroid (USA).sfc'),'snes');
 check('Notas.zip',zip('notas.txt'),null);
 check('LEEME.md',Buffer.from('# Hola'),null);
 check('Sonic.md',at(0x100,'SEGA MEGA DRIVE '),'megadrive');
 check('Juegos de PlayStation 2/Ico.chd',Buffer.from('x'),'ps2');
 check('PS1/Spyro.chd',Buffer.from('x'),'psx');
 check('Varios/Spyro.chd',Buffer.from('x'),null);
 check('roto.iso',Buffer.from('x'),null);
});

test('actualizaciones, DLC y BIOS no aparecen como juegos',()=>{
 assert.equal(Identify.extraContent('Juego [0100ABCD00010000][v0].nsp'),null);
 assert.equal(Identify.extraContent('Juego [0100ABCD00010800][v65536].nsp'),'actualizaciones');
 assert.equal(Identify.extraContent('Juego [0100ABCD00011001][v0].nsp'),'dlc');
 assert.equal(Identify.extraContent('scph5501.bin'),'bios');
 assert.equal(Identify.extraContent('Bioshock.iso'),null);
});

test('una carpeta sin orden previo se escanea completa y no se modifica',async t=>{
 const {Core}=require('../electron/core.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'deckstop-loose-')),lib=path.join(root,'Mis juegos'),other=path.join(root,'Disco D');
 const put=(base,name,content='x')=>{const file=path.join(base,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);return file;};
 put(lib,'Guitar Hero II.iso',iso('BOOT2 = cdrom0:\\SLUS_214.47;1'));
 const unknown=put(lib,'Varios/Misterio.chd');put(lib,'Varios/Otro.chd');
 put(lib,'GBA/Metroid Fusion.gba');
 put(lib,'Unleashed Recompiled-Windows/UnleashedRecomp.exe');put(lib,'Unleashed Recompiled-Windows/game/default.iso');
 put(lib,'pcsx2/pcsx2-qt.exe');
 put(other,'N64/Super Mario 64.z64');
 const core=new Core(lib,()=>{});
 t.after(async()=>{core.close?.();await new Promise(r=>setTimeout(r,100));fs.rmSync(root,{recursive:true,force:true});});
 const settle=async()=>{for(let i=0;i<200&&core.workers.size;i++)await new Promise(r=>setTimeout(r,25));};
 core.start('scan');await settle();
 const list=()=>Object.fromEntries(core.files({category:'roms',gamesOnly:true,limit:100}).items.map(f=>[f.name,f.platform]));
 assert.deepEqual(list(),{'Guitar Hero II.iso':'ps2','Misterio.chd':'otros','Otro.chd':'otros','Metroid Fusion.gba':'gba'});
 const port=core.ports().find(p=>p.found);
 assert.equal(port.title,'Unleashed Recompiled');assert.ok(port.launcherId);
 assert.equal(core.launchers().filter(l=>l.kind==='emulator').length,1);
 core.setPlatform({id:core.files({category:'roms',search:'Misterio'}).items[0].id,platform:'dreamcast',folder:true});
 assert.equal(list()['Otro.chd'],'dreamcast');
 core.start('scan');await settle();
 assert.equal(list()['Misterio.chd'],'dreamcast','la elección se conserva al volver a buscar');
 assert.equal(core.ports().filter(p=>p.found).length,1);
 core.addFolder(other);await settle();
 assert.equal(list()['Super Mario 64.z64'],'n64');
 core.file(core.files({category:'roms',search:'Mario'}).items[0].id);
 assert.throws(()=>core.addFolder(path.join(other,'N64')),/ya está incluida/);
 core.removeFolder(other);
 assert.equal(list()['Super Mario 64.z64'],undefined);
 assert.ok(fs.existsSync(unknown));
});

test('buscar la Steam Deck encuentra un puerto abierto y descarta los demás',async t=>{
 const {probe,find}=require('../electron/deck-find.cjs'),server=require('node:net').createServer(s=>s.destroy());
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const {port}=server.address();
 assert.equal(await probe('127.0.0.1',port,500),'127.0.0.1:'+port);
 assert.deepEqual(await find({interfaces:{pública:[{family:'IPv4',internal:false,address:'8.8.8.8'}]}}),[]);
});
