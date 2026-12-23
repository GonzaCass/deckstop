// Finds out which console a file belongs to when the library has no fixed folder layout:
// first what the file itself says, then its extension, then the names of its folders.
const fs=require('node:fs'),path=require('node:path');

const ALIASES={
 psx:'ps1 psx psone playstation playstation1 sonyplaystation',ps2:'ps2 playstation2 sonyplaystation2',ps3:'ps3 playstation3 sonyplaystation3',
 ps4:'ps4 playstation4',psp:'psp playstationportable sonypsp',vita:'psvita vita playstationvita',
 switch:'switch nsw nintendoswitch',switch2:'switch2 nintendoswitch2',wii:'wii nintendowii',wiiu:'wiiu nintendowiiu',
 gamecube:'gamecube gc ngc nintendogamecube',n64:'n64 nintendo64',snes:'snes supernintendo superfamicom sfc supernes',nes:'nes famicom nintendoentertainmentsystem',
 gba:'gba gameboyadvance',gb:'gb gameboy',gbc:'gbc gameboycolor',nds:'nds ds nintendods','3ds':'3ds nintendo3ds n3ds',
 dreamcast:'dreamcast dc segadreamcast',megadrive:'megadrive genesis segagenesis segamegadrive md',mastersystem:'mastersystem segamastersystem sms',gamegear:'gamegear gg segagamegear',
 saturn:'saturn segasaturn',segacd:'segacd megacd',xbox:'xbox xboxoriginal ogxbox',xbox360:'xbox360 x360 360',
 mame:'mame arcade',neogeo:'neogeo',naomi:'naomi',atomiswave:'atomiswave',pcengine:'pcengine turbografx16 tg16 pce',ngp:'ngp ngpc neogeopocket',wonderswan:'wonderswan wswan'
};
const FOLDER_NAMES=new Map(Object.entries(ALIASES).flatMap(([id,names])=>names.split(' ').map(name=>[name,id])));
const BY_EXTENSION={'.gba':'gba','.gbc':'gbc','.gb':'gb','.nes':'nes','.sfc':'snes','.smc':'snes','.z64':'n64','.n64':'n64','.v64':'n64','.nds':'nds',
 '.3ds':'3ds','.cia':'3ds','.cci':'3ds','.gen':'megadrive','.smd':'megadrive','.sms':'mastersystem','.gg':'gamegear','.nsp':'switch','.nsz':'switch','.xci':'switch','.xcz':'switch',
 '.wbfs':'wii','.gcm':'gamecube','.wud':'wiiu','.wux':'wiiu','.wua':'wiiu','.gdi':'dreamcast','.cdi':'dreamcast','.pce':'pcengine','.ngp':'ngp','.ngc':'ngp','.ws':'wonderswan','.wsc':'wonderswan',
 '.cso':'psp','.xiso':'xbox'};
// Discs are worth showing even when their console is unknown; anything else needs a clue first.
const DISCS=new Set(['.iso','.chd','.cue','.rvz','.pbp','.cso','.gdi','.cdi','.wbfs','.gcm','.xiso']);
const LOOSE=new Set([...DISCS,...Object.keys(BY_EXTENSION),'.md','.bin','.img','.zip','.7z','.m3u']);
const NOISE=/\b(?:mis|juegos?|games?|roms?|isos?|de|del|la|para|my|the|coleccion|collection|sony|backup)\b/g;
const plain=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

function consoleOf(name){
 const text=plain(name);
 return FOLDER_NAMES.get(text.replace(/[^a-z0-9]/g,''))||FOLDER_NAMES.get(text.replace(/[^a-z0-9]+/g,' ').replace(NOISE,'').replace(/ /g,''))||null;
}
function fromFolders(root,file){
 const folders=path.relative(root,path.dirname(file)).split(path.sep).filter(Boolean).reverse();
 for(const name of [...folders,path.basename(root)]){const id=consoleOf(name);if(id)return id;}
 return null;
}

function reader(filename){
 const fd=fs.openSync(filename,'r');
 return {at(offset,length){const data=Buffer.alloc(length);const read=fs.readSync(fd,data,0,length,offset);return data.subarray(0,read);},close(){fs.closeSync(fd);}};
}
const XBOX='MICROSOFT*XBOX*MEDIA';
function fromDisc(file,size){
 const start=file.at(0,0x400),text=(offset,length)=>file.at(offset,length).toString('latin1');
 if(start.length>=0x20){
  if(start.readUInt32BE(0x18)===0x5d1c9ea3)return 'wii';
  if(start.readUInt32BE(0x1c)===0xc2339f3d)return 'gamecube';
 }
 // RVZ and WIA keep the first bytes of the disc at 0x58.
 if(/^(?:RVZ|WIA)\x01/.test(start.toString('latin1',0,4))&&start.length>=0x78)return start.readUInt32BE(0x70)===0x5d1c9ea3?'wii':start.readUInt32BE(0x74)===0xc2339f3d?'gamecube':null;
 const head=start.toString('latin1',0,0x40);
 if(head.includes('SEGA SEGASATURN'))return 'saturn';
 if(head.includes('SEGA SEGAKATANA'))return 'dreamcast';
 if(head.includes('SEGADISCSYSTEM'))return 'segacd';
 if(text(0x10000,20)===XBOX)return 'xbox';
 for(const base of [0xfd90000,0x2080000])if(size>base+0x10000&&text(base+0x10000,20)===XBOX)return 'xbox360';
 if(size>0x18300000&&text(0x18310000,20)===XBOX)return 'xbox';
 if(text(0x800,12)==='PlayStation3')return 'ps3';
 // ISO 9660, as plain 2048-byte sectors or as the raw ones of a .bin.
 for(const [sector,skip] of [[2048,0],[2352,24],[2352,16]]){
  const volume=file.at(16*sector+skip,2048);
  if(volume.toString('latin1',1,6)!=='CD001')continue;
  const system=volume.toString('latin1',8,40).trim();
  if(system.startsWith('PSP'))return 'psp';
  const lba=volume.readUInt32LE(158),length=Math.min(volume.readUInt32LE(166),65536);
  let config=null;
  for(let done=0;done<length;done+=2048){
   const block=file.at((lba+done/2048)*sector+skip,2048);
   for(let at=0;at<block.length&&block[at];at+=block[at]){
    const name=block.toString('latin1',at+33,at+33+block[at+32]).toUpperCase();
    if(name.startsWith('SYSTEM.CNF'))config=file.at(block.readUInt32LE(at+2)*sector+skip,Math.min(block.readUInt32LE(at+10),2048)).toString('latin1');
    else if(name==='PSP_GAME')return 'psp';
    else if(name==='PS3_GAME')return 'ps3';
   }
  }
  if(config)return /BOOT2\s*=/i.test(config)?'ps2':/BOOT\s*=/i.test(config)?'psx':null;
  return system.startsWith('PLAYSTATION')?(size>800*1024**2?'ps2':'psx'):null;
 }
 return null;
}
function fromZip(file,size){
 const length=Math.min(size,66000),tail=file.at(size-length,length),end=tail.lastIndexOf(Buffer.from('PK\x05\x06','latin1'));
 if(end<0||end+20>tail.length)return null;
 const directory=file.at(tail.readUInt32LE(end+16),Math.min(tail.readUInt32LE(end+12),256*1024));
 for(let at=0;at+46<=directory.length&&directory.readUInt32LE(at)===0x02014b50;){
  const name=directory.readUInt16LE(at+28),id=BY_EXTENSION[path.extname(directory.toString('utf8',at+46,at+46+name)).toLowerCase()];
  if(id)return id;
  at+=46+name+directory.readUInt16LE(at+30)+directory.readUInt16LE(at+32);
 }
 return null;
}
function fromContent(filename,ext,size){
 let file;
 try{
  file=reader(filename);
  if(ext==='.zip')return fromZip(file,size);
  if(ext==='.md')return file.at(0x100,16).toString('latin1').includes('SEGA')?'megadrive':null;
  if(ext==='.pbp'){const id=file.at(0,65536).toString('latin1');return /(?:SLUS|SCUS|SLES|SCES|SLPS|SLPM|SCPS)\d{5}/.test(id)?'psx':'psp';}
  if(ext==='.cue'){
   const name=/^\s*FILE\s+"?([^"\r\n]+?)"?\s+BINARY/im.exec(file.at(0,8192).toString('utf8'))?.[1];
   if(!name||/[\\/]/.test(name))return null;
   file.close();file=null;const track=path.join(path.dirname(filename),name);
   file=reader(track);return fromDisc(file,fs.fstatSync?fs.statSync(track).size:0);
  }
  if(['.iso','.bin','.img','.rvz','.gcm','.xiso'].includes(ext))return fromDisc(file,size);
  return null;
 }catch{return null;}
 finally{file?.close();}
}

/** The console of a file, or null when nothing says it. */
function identify(root,filename,size){
 const ext=path.extname(filename).toLowerCase();
 return fromContent(filename,ext,size)||(ext==='.cso'?fromFolders(root,filename):null)||BY_EXTENSION[ext]||fromFolders(root,filename);
}

// Extra content that uses the same formats as a game.
function extraContent(name){
 if(/(?:^|[^a-z])(?:bios|scph\d{3,5}|firmware)(?:[^a-z]|$)/i.test(name))return 'bios';
 const id=/\[(0100[0-9a-f]{12}|0400[0-9a-f]{12})\]/i.exec(name)?.[1];
 if(id&&/800$/.test(id)||/\[(?:upd|update)\]/i.test(name))return 'actualizaciones';
 if(id&&!/000$/.test(id)||/\[dlc\b/i.test(name))return 'dlc';
 return null;
}

const EMULATORS=[[/pcsx2/i,['ps2']],[/duckstation|epsxe|pcsxr/i,['psx']],[/eden|ryujinx|yuzu|suyu|citron/i,['switch']],[/dolphin/i,['gamecube','wii']],[/^mame/i,['mame']],
 [/citra|azahar|lime3ds/i,['3ds']],[/ppsspp/i,['psp']],[/mgba|visualboyadvance|vbam/i,['gba','gbc','gb']],[/melonds|desmume/i,['nds']],[/snes9x|bsnes/i,['snes']],[/mesen|fceux|nestopia/i,['nes']],
 [/project64|simple64|rmg|mupen/i,['n64']],[/cemu/i,['wiiu']],[/rpcs3/i,['ps3']],[/xenia/i,['xbox360']],[/xemu/i,['xbox']],[/flycast|redream/i,['dreamcast']],[/retroarch/i,[]]];
const emulatorFor=exe=>EMULATORS.find(([pattern])=>pattern.test(path.basename(exe,path.extname(exe))))?.[1]||null;
const HELPER=/unins|updat|redist|crash|helper|setup|install|ffmpeg|python|7z|unrar|vcredist|dxsetup|config|qtwebengine/i;
const GENERIC=/^(?:bin|build|dist|release|win|win32|win64|windows|x64|x86_64|program|app|game)$/i;
/** The name to show for a folder with a program: "Port/bin" is "Port". */
function programTitle(root,folder){
 let current=folder;
 while(GENERIC.test(path.basename(current))&&path.dirname(current)!==root)current=path.dirname(current);
 return path.basename(current).replace(/[_]+/g,' ').replace(/[-. ](?:win(?:dows)?|x64|x86_64|win64|portable)(?:[-. ].*)?$/i,'').trim()||path.basename(folder);
}
module.exports={identify,extraContent,consoleOf,emulatorFor,programTitle,DISCS,LOOSE,HELPER,CONSOLES:Object.keys(ALIASES)};
