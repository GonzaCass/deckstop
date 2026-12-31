// Which installed PS5 ports still lack their game, and which files of this PC or the Steam Deck they can use.
// A match is decided by what the file holds (console, game code, region, hash), never by its name alone.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises'),{Transform}=require('node:stream');
const {Ftp,withFtp}=require('./ps5-ftp.cjs');
const {HOMEBREW,parseJson}=require('./ps5.cjs');
const Switch=require('./ps5-switch.cjs');
const DISC=/\.(?:iso|gcm|ciso)$/i,N64_GAME=/\.(?:z64|n64|v64)$/i,WORK='/data/deckstop/juegos';
const SYSTEMS={n64:/\.(?:z64|n64|v64|zip|7z)$/i,gamecube:/\.(?:iso|gcm|ciso|rvz)$/i,wii:/\.(?:iso|rvz|wbfs)$/i,wiiu:/\.(?:wux|wud)$/i,ps2:/\.(?:iso|chd|cso|zso)$/i,
 psx:/\.(?:cue|bin|chd|pbp)$/i,xbox:/\.iso$/i,xbox360:/\.iso$/i,mame:/\.zip$/i,
 gb:/\.(?:gb|zip|7z)$/i,gbc:/\.(?:gbc|gb|zip|7z)$/i,gba:/\.(?:gba|zip|7z)$/i,nes:/\.(?:nes|unf|unif|zip|7z)$/i,snes:/\.(?:sfc|smc|swc|fig|zip|7z)$/i,
 megadrive:/\.(?:md|gen|smd|bin|zip|7z)$/i,mastersystem:/\.(?:sms|zip|7z)$/i,gamegear:/\.(?:gg|zip|7z)$/i,pcengine:/\.(?:pce|zip|7z)$/i,neogeo:/\.zip$/i,
 pcenginecd:/\.(?:cue|chd|bin|iso|wav|ogg)$/i,segacd:/\.(?:cue|chd|bin|iso|wav|ogg)$/i,switch:/\.(?:nsp|xci)$/i,switch2:/\.(?:nup|nro)$/i,dreamcast:/\.(?:gdi|cue|chd|cdi|bin|raw)$/i,psp:/\.(?:iso|cso|chd|pbp)$/i};
// A cartridge is one file and the emulator tells whether it works. Reading thousands of them would take minutes.
const CARTRIDGE=new Set(['n64','gb','gbc','gba','nes','snes','megadrive','mastersystem','gamegear','pcengine','neogeo']);
// Consoles whose discs may come as an index and its tracks.
const TRACKS=new Set(['psx','segacd','pcenginecd','dreamcast']);
const CONSOLE={n64:'Nintendo 64',gamecube:'GameCube',wii:'Wii',wiiu:'Wii U',ps2:'PlayStation 2',psx:'PlayStation',xbox:'Xbox',xbox360:'Xbox 360',mame:'arcade'};
const REGION={E:'de USA',P:'europea',J:'japonesa',D:'alemana',F:'francesa',S:'española',I:'italiana',K:'coreana'};

// What each port asks for in its own instructions.
// has: files that mean it already has the game. to: where the game goes, inside the app unless it starts with "/".
const inApp=(pattern,min=1)=>[{in:'',file:pattern,min}];
const PORTS={
 PPSA99310:{needs:'Super Mario 64 de Nintendo 64 (USA o Japón)',system:'n64',codes:['NSME','NSMJ'],title:/^super mario 64/i,has:inApp(/^sm64\.o2r$|\.z64$/i),
  sha1:['9bef1128717f958171a4afac3ed78ee2bb4e86ce','8a20a5c83d6ceb0f0506cfc9fa20d8f438cafe51']},
 PPSA64064:{needs:'Donkey Kong 64 de Nintendo 64 (USA)',system:'n64',codes:['NDOE'],title:/donkey kong 64/i,has:inApp(N64_GAME),sha1:['cf806ff2603640a748fca5026ded28802f1f4a50']},
 PPSA64065:{needs:"Conker's Bad Fur Day de Nintendo 64 (USA)",system:'n64',codes:['NFUE'],title:/conker/i,has:inApp(N64_GAME),sha1:['4cbadd3c4e0729dec46af64ad018050eada4f47a'],
  modified:'Está modificada. El port acepta cambios de textos o imágenes, pero no de código.'},
 PPSA99264:{needs:'Smash Remix 2.0.1, hecho a partir de Super Smash Bros. de Nintendo 64 (USA)',system:'n64',codes:['NALE'],title:/smash (?:bros|remix)/i,has:inApp(/\.z64$|^battleship.*\.o2r$/i),sha1:['13716381ed5e29be2606e0f4724b18fd00789d04'],
  other:'Es el juego original o una modificación distinta. Hay que aplicarle el parche de Smash Remix 2.0.1.'},
 PPSA99309:{needs:'The Wind Waker de GameCube (USA)',system:'gamecube',codes:['GZLE01'],revision:0,title:/wind waker/i,has:inApp(DISC)},
 PPSA99312:{needs:'Super Mario Sunshine de GameCube (USA)',system:'gamecube',codes:['GMSE01'],revision:0,title:/mario sunshine/i,has:inApp(DISC)},
 PPSA99305:{needs:'Twilight Princess de GameCube (USA)',system:'gamecube',codes:['GZ2E01'],untested:['GZ2P01','GZ2J01'],formats:/\.(?:iso|ciso)$/i,title:/twilight princess/i,has:inApp(/\.(?:iso|ciso)$/i)},
 PPSA42069:{needs:'Metal Gear Solid: The Twin Snakes de GameCube (USA), los dos discos',system:'gamecube',codes:['GGSEA4'],formats:/\.(?:iso|gcm)$/i,title:/twin snakes/i,to:'twin-snakes',has:[{in:'twin-snakes',file:/\.(?:iso|gcm)$/i,min:2}]},
 PPSA96402:{needs:'Super Mario Galaxy 2 de Wii (USA), en .rvz',system:'wii',codes:['SB4E01'],formats:/\.rvz$/i,title:/mario galaxy 2/i,to:'/data/faceship',has:[{in:'/data/faceship',file:/\.rvz$/i,min:1},{in:'/data/faceship/nand',file:/./,min:1}]},
 PPSA99063:{needs:'The Return of the King de Xbox (USA)',system:'xbox',codes:['4541003E'],title:/return of the king/i,to:'/data/rotk',has:[{in:'/data/rotk',file:/\.iso$|^game$/i,min:1}]},
 PPSA92008:{needs:'SmackDown vs. Raw 2008 de Xbox 360',system:'xbox360',codes:['5451080B'],title:/smackdown.*2008/i,has:[{in:'',file:/\.iso$/i,min:1},{in:'Assets',file:/^default\.xex$/i,min:1}]},
 PPSA95290:{needs:'Mortal Kombat Komplete Edition de Xbox 360',system:'xbox360',codes:['575207FD'],title:/mortal kombat.*(?:komplete|\b9\b)/i,has:[{in:'',file:/\.iso$/i,min:1},{in:'assets',file:/^default\.xex$/i,min:1}]},
 PPSA48080:{needs:'Metal Gear Rising de Xbox 360, más su Title Update 4',system:'xbox360',codes:['4B4E080A'],title:/metal gear rising/i,to:'install',has:[{in:'install',file:/\.iso$/i,min:1},{in:'',file:/^(?:UserData|game)$/i,min:1}],
  note:'También necesita el Title Update 4, que se copia aparte.'},
 PPSA98638:{needs:'Daytona USA de arcade: daytona.zip y daytona93.zip',system:'mame',names:['daytona.zip','daytona93.zip'],title:/^daytona/i,to:'roms',has:[{in:'roms',file:/^daytona93\.zip$/i,min:1}]},
};
// Emulators by title id, each with the folders and formats of its own instructions. formats: when it takes fewer than SYSTEMS lists.
const PCECD={bios:'/data/pce/bios',biosFile:/^syscard3\.pce$/i},SEGACD=/^bios_cd_[uej]\.bin$/i,NO_7Z=/\.(?!7z$)\w+$/i,FBNEO_SETS='Los juegos tienen que ser de una colección para FinalBurn Neo.';
const EDEN=[{system:'switch',label:'Switch',to:'roms',own:true,eden:true}]; // one folder per game, with its update and DLC
const EMULATORS={
 PPSA99203:[{system:'ps2',label:'PlayStation 2',to:'/data/PCSX2/games',own:false,bios:'/data/PCSX2/bios'}],
 PPSA98510:[{system:'psx',label:'PlayStation',to:'/data/SwanStationPS5/games',own:true,bios:'/data/SwanStationPS5/bios'}], // one folder per game
 PPSA99016:EDEN,PPSA99008:EDEN,
 PPSA99021:[{system:'switch2',label:'Switch 2',to:'/data/mariachii/roms',own:false}],
 PPSA99764:[{system:'gamecube',label:'GameCube',to:'/data/porpoise/games',own:false},{system:'wii',label:'Wii',to:'/data/porpoise/games',own:false}],
 PPSA99403:[{system:'psp',label:'PSP',to:'/data/PS5SXP/games',own:false}],
 PPSA99131:[{system:'psp',label:'PSP',to:'memstick/PSP/GAME',own:false,formats:/\.(?:iso|cso|chd)$/i}],
 PPSA99064:[{system:'n64',label:'Nintendo 64',to:'/data/mupen64plus/roms',own:false,formats:NO_7Z}],
 PPSA99922:[{system:'snes',label:'Super Nintendo',to:'/data/snes9x/roms',own:false}],
 PPSA99013:[{system:'nes',label:'NES',to:'/data/fceumm/roms/NES',own:false}],
 PPSA99209:[{system:'gba',label:'Game Boy Advance',to:'/data/PS5GBA/games',own:false,formats:NO_7Z}],
 PPSA99210:[{system:'gb',label:'Game Boy',to:'/data/PS5GBC/games',own:false,formats:NO_7Z},{system:'gbc',label:'Game Boy Color',to:'/data/PS5GBC/games',own:false,formats:NO_7Z}],
 PPSA99921:[{system:'megadrive',label:'Mega Drive',to:'/data/genplus/roms/MegaDrive',own:false},{system:'mastersystem',label:'Master System',to:'/data/genplus/roms/MasterSystem',own:false},
  {system:'gamegear',label:'Game Gear',to:'/data/genplus/roms/GameGear',own:false},{system:'segacd',label:'Mega-CD',to:'/data/genplus/roms/SegaCD',own:'tracks',bios:'/data/genplus/bios',biosFile:SEGACD}],
 PPSA99247:[{system:'dreamcast',label:'Dreamcast',to:'games',own:'tracks'}],
 PPSA99925:[{system:'pcengine',label:'PC Engine',to:'/data/pce/roms/PCEngine',own:false},{system:'pcenginecd',label:'PC Engine CD',to:'/data/pce/roms/PCEngineCD',own:'tracks',formats:/\.(?:cue|chd)$/i,...PCECD}],
 PPSA99924:[{system:'neogeo',label:'Neo Geo',to:'/data/fbneo/roms',own:false,bios:'/data/fbneo/roms',biosFile:/^neogeo\.zip$/i,note:FBNEO_SETS}],
};
// RetroArch plays what no emulator above does, and only if the console has it. folders: the names it knows for a console, first the one it creates.
const RETROARCH='PPSA99169';
EMULATORS[RETROARCH]=[
  {system:'gb',label:'Game Boy',folders:['gb']},{system:'gbc',label:'Game Boy Color',folders:['gbc']},{system:'gba',label:'Game Boy Advance',folders:['gba']},
  {system:'nes',label:'NES',folders:['nes','famicom']},{system:'snes',label:'Super Nintendo',folders:['snes','sfc']},{system:'n64',label:'Nintendo 64',folders:['n64']},
  {system:'gamecube',label:'GameCube',folders:['gc','ngc','gamecube']},{system:'wii',label:'Wii',folders:['wii']},
  {system:'megadrive',label:'Mega Drive',folders:['genesis','megadrive','md']},{system:'mastersystem',label:'Master System',folders:['mastersystem','sms']},{system:'gamegear',label:'Game Gear',folders:['gamegear','gg']},
  {system:'segacd',label:'Mega-CD',folders:['segacd','megacd'],bios:'system',biosFile:SEGACD},{system:'dreamcast',label:'Dreamcast',folders:['dreamcast','dc']},
  {system:'pcengine',label:'PC Engine',folders:['pcengine','pce','tg16','turbografx16']},{system:'pcenginecd',label:'PC Engine CD',folders:['pcengine','pce','tg16','turbografx16'],bios:'system',biosFile:PCECD.biosFile},
  {system:'neogeo',label:'Neo Geo',folders:['neogeo','neo'],bios:'system/fbneo',biosFile:/^neogeo\.zip$/i,note:FBNEO_SETS},
  {system:'psp',label:'PSP',folders:['psp']},
].map(rule=>({...rule,to:'content',own:'tracks'}));
// Which one to suggest for games whose console has no emulator on the PS5.
const SUGGESTED={PPSA98510:['SwanStationPS5','darkxex/SwanStationPS5'],PPSA99203:['PS5SX2','Swordpdf/PS5SX2'],PPSA99016:['ProsperoEden','heydemoura/ProsperoEden'],PPSA99021:['Mariachii','mihawk-99/PS5_Mariachii'],
 PPSA99764:['Porpoise','elripalda/Porpoise'],PPSA99403:['PS5SXP','Swordpdf/PS5SXP'],PPSA99064:['Mupen64Plus PS5','TheRealRetro/mupen64plus-ps5'],PPSA99922:['Snes9x PS5','MisterTemaki/snes9xPS5'],
 PPSA99013:['FCEUmm PS5','MisterTemaki/fceummPS5'],PPSA99209:['PS5GBAX','Yahballon/PS5GBAX'],PPSA99210:['GBCXY','Yahballon/PS5GBCX'],PPSA99921:['Genesis Plus GX PS5','MisterTemaki/genplusgxPS5'],
 PPSA99247:['PSFlyCast','Press5elect/PSFlycast'],PPSA99925:['Beetle PCE PS5','MisterTemaki/beetlepcePS5'],PPSA99924:['FBNeo PS5','MisterTemaki/FBNeo-PS5']};
const PORT_SYSTEMS=new Set(Object.values(PORTS).map(port=>port.system));

const BIOS_SIZE={psx:512*1024,ps2:4*1024**2,segacd:128*1024,pcenginecd:256*1024},NEOGEO_MAX=32*1024**2;
// SwanStation finds a BIOS by these names. The hashes tell which file deserves each one, whatever it is called here.
const PS1_BIOS=[
 {name:'SCPH1001.BIN',region:'USA',md5:['924e392ed05558ffdb115408c263dccf','da27e8b6dab242d8f91a9b25d80c63b8','dc2b9bf8da62ec93e868cfd29f0d067d']},
 {name:'scph5501.bin',region:'USA',md5:['490f666e1afb15b7362b406ed1cea246']},
 {name:'scph5502.bin',region:'Europa',md5:['32736f17079d0b2b7024407c39bd3050']},
 {name:'scph5500.bin',region:'Japón',md5:['8dd7d5296a650fac7319bce665a6a53c']},
];
const PS2_REGION={A:'USA',E:'Europa',J:'Japón'};
const SEGA_REGION={U:'USA',E:'Europa',J:'Japón'};
/** What a BIOS says about itself, such as its hash (PlayStation), version (PlayStation 2) or region (Mega-CD). Null for any other file. */
function biosInfo(data,name=''){
 if(/^neogeo\.zip$/i.test(name))return data.toString('latin1',0,2)==='PK'&&data.includes('000-lo.lo')?{console:'neogeo'}:null;
 if(data.length===BIOS_SIZE.segacd){
  const region=String.fromCharCode(data[0x1f0]);
  return data.toString('latin1',0x100,0x104)==='SEGA'&&data.subarray(0x120,0x160).includes('BOOT ROM')&&SEGA_REGION[region]?{console:'segacd',region}:null;
 }
 if(data.length===BIOS_SIZE.pcenginecd)return crypto.createHash('md5').update(data).digest('hex')==='38179df8f4ac870017db21ebcbf53114'?{console:'pcenginecd'}:null;
 if(data.length===BIOS_SIZE.psx)return data.subarray(0,512).includes('Sony Computer Entertainment')?{console:'psx',md5:crypto.createHash('md5').update(data).digest('hex')}:null;
 // The first files of a PlayStation 2 BIOS are listed one after another, 16 bytes each.
 const start=data.subarray(0,256*1024),first=start.indexOf('RESET\0\0\0\0\0','latin1');
 if(first<0)return null;
 for(let entry=first,offset=0;entry+16<=start.length&&start[entry];entry+=16){
  if(start.toString('latin1',entry,entry+7)==='ROMVER\0'){
   const version=start.toString('latin1',offset,offset+14);
   return /^\d{4}[A-Z]{2}\d{8}$/.test(version)?{console:'ps2',version}:null;
  }
  offset+=start.readUInt32LE(entry+12)+15&~15;
 }
 return null;
}
/** One BIOS per region out of all the ones at hand: [{file,name,region}]. */
function chooseBios(system,files){
 const own=files.filter(file=>file.bios?.console===system);
 if(system==='psx')return PS1_BIOS.flatMap(wanted=>{
  const file=wanted.md5.map(md5=>own.find(other=>other.bios.md5===md5)).find(Boolean);
  return file?[{file,name:wanted.name,region:wanted.region}]:[];
 });
 if(system==='segacd')return Object.entries(SEGA_REGION).flatMap(([letter,region])=>{
  const name='bios_CD_'+letter+'.bin',same=own.filter(other=>other.bios.region===letter),file=same.find(other=>other.name.toLowerCase()===name.toLowerCase())||same[0];
  return file?[{file,name,region}]:[];
 });
 if(system!=='ps2')return own.slice(0,1).map(file=>({file,name:system==='neogeo'?'neogeo.zip':'syscard3.pce',region:''}));
 return Object.entries(PS2_REGION).flatMap(([letter,region])=>{
  // Only retail consoles. 2.00 first; the 2.50 of the television comes last.
  const rank=file=>{const version=Number(file.bios.version.slice(0,4));return version===200?1e6:version>230?0:version*100+Number(file.bios.version.slice(6,8));};
  const file=own.filter(other=>other.bios.version.slice(4,6)===letter+'C').sort((a,b)=>rank(b)-rank(a))[0];
  return file?[{file,name:safeName(file.name),region}]:[];
 }).filter((choice,index,all)=>all.findIndex(other=>other.name.toLowerCase()===choice.name.toLowerCase())===index);
}

const N64_ORDER={'80371240':[0,1,2,3],'37804012':[1,0,3,2],'40123780':[3,2,1,0]};
/** The three ways to store a Nintendo 64 game hold the same bytes in another order. Ports expect the first. */
function bigEndian(data){
 const order=N64_ORDER[data.subarray(0,4).toString('hex')];
 if(!order||data.length%4)return null;
 if(order[0]===0)return data;
 const result=Buffer.allocUnsafe(data.length);
 for(let i=0;i<data.length;i+=4)for(let j=0;j<4;j++)result[i+j]=data[i+order[j]];
 return result;
}
const ascii=(data,from,to)=>data.subarray(from,to).toString('latin1').replace(/[^\x20-\x7e]/g,'');
function nintendoDisc(header){
 if(header.length<0x20)return null;
 const wii=header.readUInt32BE(0x18)===0x5d1c9ea3;
 if(!wii&&header.readUInt32BE(0x1c)!==0xc2339f3d)return null;
 return {system:wii?'wii':'gamecube',code:ascii(header,0,6),disc:header[6],revision:header[7]};
}
/** Title id of an Xbox or Xbox 360 disc, from the program it starts. */
async function xboxDisc(file){
 const SECTOR=2048,magic='MICROSOFT*XBOX*MEDIA';
 for(const base of [0,0x18300000,0xfd90000,0x2080000]){
  if(base+33*SECTOR>file.size)continue;
  const volume=await file.read(base+32*SECTOR,28);
  if(volume.toString('latin1',0,20)!==magic)continue;
  const root=volume.readUInt32LE(20),size=Math.min(volume.readUInt32LE(24),1024**2);
  const table=await file.read(base+root*SECTOR,size),pending=[0],seen=new Set();
  while(pending.length){
   const at=pending.pop();
   if(seen.has(at)||at+14>table.length)continue;
   seen.add(at);
   const left=table.readUInt16LE(at),right=table.readUInt16LE(at+2),name=table.toString('latin1',at+14,at+14+table[at+13]).toLowerCase();
   for(const next of [left,right])if(next&&next!==0xffff)pending.push(next*4);
   if(name!=='default.xex'&&name!=='default.xbe')continue;
   const start=base+table.readUInt32LE(at+4)*SECTOR,length=table.readUInt32LE(at+8),program=await file.read(start,Math.min(length,16384));
   if(name==='default.xbe'){
    const certificate=program.readUInt32LE(0x118)-program.readUInt32LE(0x104);
    return {system:'xbox',code:program.readUInt32LE(certificate+8).toString(16).toUpperCase().padStart(8,'0')};
   }
   for(let i=0,count=program.readUInt32BE(0x14);i<count&&0x20+i*8<program.length;i++)if(program.readUInt32BE(0x18+i*8)===0x40006)
    return {system:'xbox360',code:program.readUInt32BE(program.readUInt32BE(0x1c+i*8)+12).toString(16).toUpperCase().padStart(8,'0')};
  }
 }
 return null;
}
/** Console and game code written inside a file. Null when it cannot be told. */
async function identify(file){
 const head=file.head,ext=path.extname(file.name).toLowerCase();
 if(file.system==='n64'){
  const data=bigEndian(head.subarray(0,head.length&~3));
  return data&&{system:'n64',code:ascii(data,0x3b,0x3f)};
 }
 if(file.system==='gamecube'||file.system==='wii'){
  if(/^(?:RVZ|WIA)\x01$/.test(head.toString('latin1',0,4)))return nintendoDisc(head.subarray(0x58));
  if(ext==='.ciso')return head.toString('latin1',0,4)==='CISO'&&head[8]===1?nintendoDisc(await file.read(0x8000,32)):null;
  if(ext==='.wbfs')return head.toString('latin1',0,4)==='WBFS'?nintendoDisc(await file.read(0x200,32)):null;
  return nintendoDisc(head);
 }
 if(file.system==='xbox'||file.system==='xbox360')return xboxDisc(file);
 return null;
}
/** Whether a file is what its extension says, for the consoles an emulator plays. */
async function playable(file){
 if(file.system==='gamecube'||file.system==='wii')return Boolean(await identify(file));
 const start=file.head.toString('latin1',0,8);
 switch(path.extname(file.name).toLowerCase()){
  case '.chd':return start==='MComprHD';
  case '.cdi':return file.size>1024**2; // its only mark is at the end
  case '.pbp':return start.startsWith('\0PBP');
  case '.cso':return start.startsWith('CISO');
  case '.zso':return start.startsWith('ZISO');
  case '.nup':return start.startsWith('NUP\x01');
  case '.nro':return file.head.toString('latin1',0x10,0x14)==='NRO0';
  case '.iso':return file.size>0x8006&&(await file.read(0x8001,5)).toString('latin1')==='CD001';
  default:return false;
 }
}
const region=code=>REGION[code[3]]||'de otra región';
/** {state:'yes'|'maybe'|'no', reason}, or null when the file has nothing to do with this port. */
async function check(port,file){
 if(port.names)return file.system===port.system&&port.names.includes(file.name.toLowerCase())?{state:'yes',reason:''}:null;
 const named=port.title.test(file.name);
 if(file.system!==port.system)return named?{state:'no',reason:'Es de '+CONSOLE[file.system]+'.'}:null;
 // Reading every disc of the other consoles would be slow over the network.
 if(port.system.startsWith('xbox')&&!named&&!file.identity&&file.source==='deck')return null;
 if(file.identity===undefined)file.identity=await identify(file).catch(()=>null);
 const info=file.identity;
 if(!info)return named?{state:'no',reason:'No se pudo reconocer el archivo.'}:null;
 const known=port.codes.includes(info.code),untested=port.untested?.includes(info.code);
 if(!known&&!untested){
  const same=!port.system.startsWith('xbox')&&port.codes.some(code=>code.slice(0,3)===info.code.slice(0,3));
  return same?{state:'no',reason:'Es la versión '+region(info.code)+'.'}:named?{state:'no',reason:'Es otro juego u otra edición.'}:null;
 }
 const format=port.formats||(port.system==='gamecube'?DISC:null);
 if(format&&!format.test(file.name))return {state:'no',reason:'Está en '+path.extname(file.name).toLowerCase()+'. Convertilo con Dolphin.'};
 if(port.revision!==undefined&&info.revision!==port.revision)return {state:'no',reason:'Es otra revisión del disco.'};
 if(port.sha1){
  if(file.size>64*1024**2)return {state:'no',reason:'Es otro juego u otra edición.'};
  const hash=crypto.createHash('sha1').update(bigEndian(await file.read(0,file.size))||'').digest('hex');
  if(!port.sha1.includes(hash))return port.modified?{state:'maybe',reason:port.modified}:{state:'no',reason:port.other||'Está modificada o es otra revisión.'};
 }
 return untested?{state:'maybe',reason:'Es la versión '+region(info.code)+'. El port se probó con la de USA.'}:{state:'yes',reason:info.disc!==undefined&&port.codes[0]==='GGSEA4'?'Disco '+(info.disc+1)+'.':''};
}

/** Files of this PC's library, with the same shape as the ones of the Deck. */
function localFiles(rows){
 return rows.flatMap(row=>{
  if(!SYSTEMS[row.platform]?.test(row.name))return [];
  let head,size=row.size;
  if(!Number.isSafeInteger(size))try{size=fs.statSync(row.path).size;}catch{return [];}
  return [{source:'pc',id:row.id,system:row.platform,extra:Boolean(row.category&&row.category!=='roms'),folder:path.dirname(row.path),name:row.name,size,
   // Read when a rule asks for it.
   get head(){
    if(!head){
     const data=Buffer.alloc(128),handle=fs.openSync(row.path,'r');
     try{head=data.subarray(0,fs.readSync(handle,data,0,128,0));}finally{fs.closeSync(handle);}
    }
    return head;
   },
   read:async(offset,length)=>{
    const handle=await fs.promises.open(row.path),data=Buffer.alloc(length);
    try{return data.subarray(0,(await handle.read(data,0,length,offset)).bytesRead);}finally{await handle.close();}
   },
   stream:()=>fs.createReadStream(row.path,{highWaterMark:1024**2})}];
 });
}
/** BIOS files of this PC's library. */
function localBios(rows){
 return rows.flatMap(row=>{
  try{
   const size=fs.statSync(row.path).size;
   if(!Object.values(BIOS_SIZE).includes(size)&&!(/^neogeo\.zip$/i.test(row.name)&&size<=NEOGEO_MAX))return [];
   const bios=biosInfo(fs.readFileSync(row.path),row.name);
   return bios?[{source:'pc',id:row.id,system:'bios',folder:path.dirname(row.path),name:row.name,size,head:Buffer.alloc(0),bios,stream:()=>fs.createReadStream(row.path)}]:[];
  }catch{return [];}
 });
}
function deckFiles(reply,read,stream){
 return (Array.isArray(reply?.files)?reply.files:[]).slice(0,20000).flatMap(row=>{
  if(!/^[a-f0-9]{20}$/.test(row?.id||'')||typeof row.name!=='string'||row.name.length>240||!Number.isSafeInteger(row.size)||row.size<0)return [];
  let bios;
  if(row.system==='bios'){
   const info=row.bios;
   if(info?.console==='psx'&&/^[a-f0-9]{32}$/.test(info.md5))bios={console:'psx',md5:info.md5};
   else if(info?.console==='ps2'&&/^\d{4}[A-Z]{2}\d{8}$/.test(info.version))bios={console:'ps2',version:info.version};
   else if(info?.console==='segacd'&&SEGA_REGION[info.region])bios={console:'segacd',region:info.region};
   else if(info?.console==='pcenginecd'||info?.console==='neogeo')bios={console:info.console};
   if(!bios||(bios.console==='neogeo'?row.size>NEOGEO_MAX:row.size!==BIOS_SIZE[bios.console]))return [];
  }else if(!SYSTEMS[row.system]?.test(row.name)&&!Switch.accepts(row.system,row.name,row.size))return [];
  return [{source:'deck',...(bios&&{bios}),id:row.id,system:row.system,folder:String(row.folder||''),name:row.name,size:row.size,head:Buffer.from(String(row.head||''),'base64').subarray(0,128),
   read:(offset,length)=>read(row.id,offset,length),stream:signal=>stream(row.id,row.size,signal)}];
 });
}
/** Files named by the index of a disc. */
function tracksOf(text,ext){
 const found=ext==='.gdi'?[...text.matchAll(/^\s*\d+\s+\d+\s+\d+\s+\d+\s+(?:"([^"\r\n]+)"|(\S+))\s+\d+\s*$/gm)]:[...text.matchAll(/^\s*FILE\s+(?:"([^"\r\n]+)"|(\S+))/gim)];
 return [...new Set(found.map(match=>match[1]||match[2]))];
}
/** Title id of a Switch file. The ticket inside names it; what cannot be read there comes from the file's name. */
async function switchTitle(file){
 const named=/\[(0[0-9a-f]{15})\]/i.exec(file.name)?.[1];
 if(/\.nsp$/i.test(file.name)){
  const head=file.head;
  if(head.toString('latin1',0,4)!=='PFS0')return null;
  const count=head.readUInt32LE(4),length=head.readUInt32LE(8);
  if(count>4096||length>1024**2)return null;
  const inside=(await file.read(16+count*24,length)).toString('latin1'),ticket=/([0-9a-f]{16})[0-9a-f]{16}\.tik/i.exec(inside)?.[1];
  return (ticket||named||'').toUpperCase();
 }
 return file.size>0x200&&(await file.read(0x100,4)).toString('latin1')==='HEAD'?(named||'').toUpperCase():null;
}
const switchVersion=file=>Number(/\[v(\d+)\]/i.exec(file.name)?.[1]||0);
/** Switch games, each with its newest update and its DLC. Ids of one game differ only in the last 13 bits: 0 is the game and 0x800 its update. */
async function switchGames(own){
 const bases=[],extras=new Map(),result=[],used=new Set();
 for(const file of own){
  const id=await switchTitle(file).catch(()=>null);
  if(id===null)continue;
  const part=id?parseInt(id.slice(-4),16)&0x1fff:0;
  if(!part){if(id||!file.extra)bases.push({file,id});continue;}
  const known=extras.get(file.source+id);
  if(!known||switchVersion(file)>switchVersion(known.file))extras.set(file.source+id,{file,game:file.source+(BigInt('0x'+id)&~0x1fffn),update:part===0x800});
 }
 for(const {file,id} of bases){
  const ext=path.extname(file.name),plain=path.basename(file.name,ext).replace(/\[[^\]]*\]|\((?:nsw2u|www\.)[^)]*\)/gi,' ').replace(/\s+/g,' ').trim()||path.basename(file.name,ext);
  let name=plain;
  if(used.has(file.source+name.toLowerCase()))name=plain+' ('+ext.slice(1).toUpperCase()+')';
  for(let n=2;used.has(file.source+name.toLowerCase());n++)name=plain+' ('+n+')';
  used.add(file.source+name.toLowerCase());
  const more=id?[...extras.values()].filter(extra=>extra.game===file.source+BigInt('0x'+id)):[],names=new Set([file.name.toLowerCase()]);
  const files=more.map(extra=>{
   if(!names.has(extra.file.name.toLowerCase())){names.add(extra.file.name.toLowerCase());return extra.file;}
   const other=Object.create(extra.file,{name:{value:extra.file.name.replace(/(\.\w+)$/,' ('+(names.size+1)+')$1')}});names.add(other.name.toLowerCase());return other;
  });
  const updates=more.filter(extra=>extra.update).length,dlc=more.length-updates;
  result.push({name,files:[...files,file],detail:[updates&&'con actualización',dlc&&dlc+' DLC'].filter(Boolean).join(' y ')});
 }
 return result;
}
/** Games an emulator can play. An index counts only with every track it names. */
async function games(system,files){
 const own=files.filter(file=>file.system===system),result=[];
 if(system==='switch')return switchGames(own);
 for(const file of own){
  const ext=path.extname(file.name).toLowerCase(),name=path.basename(file.name,path.extname(file.name));
  // A BIOS among the games is not a game, and RetroArch hides it.
  if(CARTRIDGE.has(system)){if(!/bios|^\._/i.test(file.name)&&!(system==='neogeo'&&/^neogeo\.zip$/i.test(file.name)))result.push({name,files:[file]});continue;}
  if(TRACKS.has(system)&&/\.(?:bin|iso|raw|wav|ogg)$/i.test(ext))continue;
  if(ext==='.cue'||ext==='.gdi'){
   if(!file.size||file.size>65536)continue;
   const data=await file.read(0,file.size).catch(()=>null);
   if(!data)continue;
   const tracks=tracksOf(data.toString('utf8'),ext).map(track=>own.find(other=>other.source===file.source&&other.folder===file.folder&&other.name.toLowerCase()===track.toLowerCase()));
   if(tracks.length&&tracks.every(Boolean))result.push({name,files:[...tracks,file]});
  }else if(await playable(file).catch(()=>false))result.push({name,files:[file]});
 }
 return result;
}
const safeName=name=>name.replace(/[\u0000-\u001f\\/:*?"<>|]/g,'_').replace(/^\.+/,'_').slice(0,200);
const inside=(app,folder)=>folder?.startsWith('/')?folder:HOMEBREW+'/'+app.id+(folder?'/'+folder:'');
const total=files=>files.reduce((sum,file)=>sum+file.size,0);
/** Free bytes, or null if this FTP server cannot tell. */
async function available(ftp){
 try{const free=Number((await ftp.command('AVBL /data',213)).text.trim());return Number.isSafeInteger(free)&&free>=0?free:null;}
 catch(error){if(error.code)return null;throw error;}
}
async function listed(ftp,folder){try{return await ftp.list(folder);}catch(error){if(error.code===550)return [];throw error;}}

/** The folder ProsperoEden was told to use, and which of its owner's files it already has. */
async function edenFolder(ftp){
 let base='/data/prosperoeden';
 try{const chosen=parseJson(await ftp.read(base+'/config/prosperoeden.json',1024**2))?.game_files;if(typeof chosen==='string'&&/^\/[^\0\r\n]+$/.test(chosen)&&!chosen.split('/').includes('..'))base=chosen.replace(/\/+$/,'');}
 catch(error){if(ftp.failure)throw error;}
 if(!base.startsWith('/data/'))return {blocked:'ProsperoEden usa la carpeta '+base+', que está en otro disco. Deckstop solo copia al almacenamiento interno de la PS5.'};
 const keys=(await listed(ftp,base+'/keys')).some(entry=>entry.name.toLowerCase()==='prod.keys'),firmware=(await listed(ftp,base+'/firmware')).some(entry=>/\.nca$/i.test(entry.name));
 return {base,own:[{system:'switchkeys',folder:base+'/keys',ready:keys},{system:'switchfw',folder:base+'/firmware',ready:firmware}]};
}
/** Compare what the console lacks with the files at hand. Items keep the files, so they can be sent afterwards. */
async function search(target,apps,files){
 const items=new Map(),ports=[],emulators=[];
 const add=item=>{const key=crypto.randomUUID();items.set(key,item);return key;};
 const known=apps.map(app=>({app,port:PORTS[app.title]||PORTS[app.id.slice(0,9)],rules:EMULATORS[app.title]||EMULATORS[app.id.slice(0,9)]||[]}));
 const alone=new Set(known.flatMap(({app,rules})=>rules===EMULATORS[RETROARCH]?[]:rules.map(rule=>rule.system)));
 let free=null;
 await withFtp(target,async ftp=>{
  for(const {app,port} of known){
   if(!port)continue;
   let ready=false;
   for(const rule of port.has)if((await listed(ftp,inside(app,rule.in))).filter(entry=>rule.file.test(entry.name)).length>=rule.min){ready=true;break;}
   if(!ready)ports.push({app,port});
  }
  free=await available(ftp);
  for(const {app,rules} of known){
   const seen=new Map(),look=async folder=>{if(!seen.has(folder))seen.set(folder,await listed(ftp,folder));return seen.get(folder);};
   for(const emulator of rules){
    if(rules===EMULATORS[RETROARCH]&&alone.has(emulator.system))continue; // its own emulator goes first
    let to=inside(app,emulator.to),note=emulator.note||'',own=[];
    if(emulator.eden){
     const eden=await edenFolder(ftp);
     if(eden.blocked){emulators.push({app,emulator,blocked:eden.blocked});continue;}
     to=eden.base+'/'+emulator.to;own=eden.own;
    }
    if(emulator.folders){
     const names=(await look(to)).filter(entry=>entry.type==='dir').map(entry=>entry.name);
     to+='/'+(emulator.folders.map(name=>names.find(other=>other.toLowerCase()===name)).find(Boolean)||emulator.folders[0]);
    }
    const bios=!emulator.bios||(await look(inside(app,emulator.bios))).some(entry=>emulator.biosFile?emulator.biosFile.test(entry.name):entry.size===BIOS_SIZE[emulator.system]);
    emulators.push({app,emulator,bios,note,own,to,there:new Set((await look(to)).map(entry=>entry.name.toLowerCase()))});
   }
  }
 });
 const result={ports:[],emulators:[],suggested:[],free},originals=files.filter(file=>PORT_SYSTEMS.has(file.system));
 for(const {app,port} of ports){
  const options=[],rejected=[];
  for(const file of originals){
   const answer=await check(port,file).catch(()=>null);
   if(!answer)continue;
   if(answer.state==='no'){rejected.push({name:file.name,source:file.source,reason:answer.reason});continue;}
   if(options.some(option=>option.name===file.name&&option.size===file.size))continue; // the same game on both devices
   options.push({key:add({app,files:[file],folder:inside(app,port.to),own:false,n64:port.system==='n64'}),name:file.name,source:file.source,size:file.size,state:answer.state,reason:answer.reason});
  }
  options.sort((a,b)=>(a.state==='maybe')-(b.state==='maybe'));
  result.ports.push({app:app.id,needs:port.needs,note:port.note||'',options,rejected:rejected.slice(0,4)});
 }
 const found=new Map(),playableBy=async rule=>{
  if(!found.has(rule.system))found.set(rule.system,await games(rule.system,files));
  return found.get(rule.system).filter(game=>!rule.formats||rule.formats.test(game.files.at(-1).name));
 };
 for(const {app,emulator,bios,note,own:needs,to,there,blocked} of emulators){
  if(blocked){result.emulators.push({app:app.id,system:emulator.system,label:emulator.label,note:blocked,bios:'ready',pack:null,own:[],games:[]});continue;}
  const list=[],twice=new Set();
  for(const game of await playableBy(emulator)){
   const own=emulator.own==='tracks'?game.files.length>1:emulator.own,name=own?safeName(game.name):safeName(game.files[0].name),same=game.name+'|'+total(game.files);
   if(twice.has(same))continue; // the same game on both devices
   twice.add(same);
   list.push({key:add({app,files:game.files,folder:own?to+'/'+name:to,own}),name:game.name,detail:game.detail||'',source:game.files[0].source,art:game.files[0].source==='pc'?String(game.files[0].id):'',size:total(game.files),there:there.has(name.toLowerCase())});
  }
  const chosen=bios?[]:chooseBios(emulator.system,files),sources=[...new Set(chosen.map(choice=>choice.file.source))];
  const pack=chosen.length?{key:add({app,files:chosen.map(choice=>choice.file),names:chosen.map(choice=>choice.name),folder:inside(app,emulator.bios),own:false}),
   regions:[...new Set(chosen.map(choice=>choice.region))].filter(Boolean),sources,size:total(chosen.map(choice=>choice.file))}:null;
  // Keys and firmware wait for a click: "key" sends the ones found and "pick" takes the ones the person chooses.
  const own=needs.filter(need=>!need.ready).map(need=>{
   const item={app,folder:need.folder,own:false,system:need.system,label:Switch.LABEL[need.system]},list=Switch.choose(need.system,files);
   return {system:need.system,pick:add(item),key:list.length?add({...item,files:list,names:list.map(file=>file.name)}):'',source:list[0]?.source||'',files:list.length,size:total(list)};
  });
  result.emulators.push({app:app.id,system:emulator.system,label:emulator.label,note,own,bios:bios?'ready':pack?'offer':'missing',pack,games:list.sort((a,b)=>a.name.localeCompare(b.name,'es'))});
 }
 const covered=new Set(emulators.map(({emulator})=>emulator.system));
 for(const [id,[name,repo]] of Object.entries(SUGGESTED)){
  const consoles=[];
  for(const rule of EMULATORS[id])if(!covered.has(rule.system)){const count=(await playableBy(rule)).length;if(count)consoles.push({label:rule.label,games:count});}
  if(consoles.length)result.suggested.push({id,name,url:'https://github.com/'+repo+'/releases',consoles});
 }
 return {result,items};
}

async function clear(ftp,folder){
 const entries=await listed(ftp,folder);
 for(const entry of entries)if(entry.type==='file')await ftp.remove(folder+'/'+entry.name);
 await ftp.removeFolder(folder).catch(()=>{});
}
/** An answer about one game that leaves the connection as it was. */
const refused=message=>Object.assign(Error(message),{refused:true});
/** Send one game. It appears under its final name only when it is complete, and never replaces a file. */
async function put(ftp,item,{stage,seen,onBytes,signal}){
 const makeAll=async folder=>{let current='/data';for(const part of folder.split('/').slice(2)){current+='/'+part;await ftp.makeFolder(current);}};
 if(item.folder.startsWith(HOMEBREW+'/')){
  if(!seen.apps)seen.apps=new Set((await ftp.list(HOMEBREW)).map(entry=>entry.name));
  if(!seen.apps.has(item.app.id))throw refused('Ese port ya no está en la PS5. Actualizá la lista.');
 }
 const names=item.names||item.files.map(file=>item.n64?safeName(file.name).replace(/\.[^.]+$/,'.z64'):item.own||item.files.length>1?file.name:safeName(file.name));
 if(names.some(name=>/[\\/\u0000-\u001f]/.test(name)))throw refused('El nombre del archivo no es válido.');
 let there=seen.folders.get(item.folder);
 if(!there){there=new Set((await listed(ftp,item.folder)).map(entry=>entry.name.toLowerCase()));seen.folders.set(item.folder,there);}
 if(names.some(name=>there.has(name.toLowerCase())))throw refused(item.label?item.label+' ya está en la PS5.':item.names?'Esa BIOS ya está en la PS5.':'Ese juego ya está en la PS5.');
 if(!item.names)for(const file of item.files)if(/\.zip$/i.test(file.name)&&(await file.read(0,2)).toString('latin1')!=='PK')throw refused('El archivo está dañado.');
 if(!seen.stage){await makeAll(stage);seen.stage=true;}
 for(const [index,file] of item.files.entries()){
  signal?.throwIfAborted();
  const count=new Transform({transform(chunk,_encoding,next){onBytes(chunk.length);next(null,chunk);}});
  let source;
  if(item.n64){
   const data=bigEndian(await file.read(0,file.size));
   if(data?.length!==file.size)throw refused('No se pudo leer el juego completo.');
   source=[data];
  }else source=file.stream(signal);
  await ftp.write(stage+'/'+names[index],socket=>pipeline(source,count,socket,{signal}));
 }
 const sent=await ftp.list(stage);
 for(const [index,file] of item.files.entries())if(sent.find(entry=>entry.name===names[index])?.size!==file.size)throw Error('El juego llegó incompleto a la PS5. Probá otra vez.');
 signal?.throwIfAborted();
 if(!seen.made.has(item.folder)){await makeAll(item.folder);seen.made.add(item.folder);}
 for(const name of names){await ftp.rename(stage+'/'+name,item.folder+'/'+name);there.add(name.toLowerCase());}
 return {folder:item.folder,files:names};
}
/** Send several games one after another. A game that fails does not stop the others: {sent,failed,cancelled,stopped}. */
async function sendMany(target,items,{progress=()=>{},signal,work=WORK}={}){
 const stage=work+'/'+crypto.randomUUID().slice(0,8),size=items.reduce((sum,item)=>sum+total(item.files),0);
 const result={sent:[],failed:[],cancelled:false,stopped:''},seen={folders:new Map(),made:new Set()},slow={...target,timeout:60000};
 let ftp=null,before=0,row=0,started=false;
 const open=async()=>{const client=new Ftp(slow);try{return await client.connect();}catch(error){client.close();throw error;}};
 try{
  ftp=await open();
  const free=await available(ftp);
  if(free!==null&&free<size)throw Error('No hay espacio suficiente en la PS5.');
  for(const [index,item] of items.entries()){
   if(signal?.aborted){result.cancelled=true;break;}
   let done=before;const tell=()=>progress(done,size,{index,count:items.length});
   try{
    ftp||=await open();
    started=true;tell();
    result.sent.push({item,...await put(ftp,item,{stage,seen,signal,onBytes:length=>{done+=length;tell();}})});row=0;
   }catch(error){
    if(signal?.aborted)result.cancelled=true;
    else result.failed.push({item,reason:error.code==='ENOENT'?'El archivo ya no está en esta PC.':error.message});
    if(!error.refused||result.cancelled){
     // A cut transfer leaves replies pending. Start again with a new connection and nothing half sent.
     ftp?.close();ftp=null;
     try{await withFtp(slow,client=>clear(client,stage));seen.stage=false;}catch(problem){if(!result.cancelled)result.stopped=problem.message;}
     if(/no space/i.test(error.message)&&!result.stopped)result.stopped='La PS5 se quedó sin espacio.';
     if(++row>=5&&!result.stopped)result.stopped='Fallaron varios envíos seguidos.';
    }
    if(result.cancelled||result.stopped)break;
   }
   before+=total(item.files);progress(before,size,{index,count:items.length});
  }
 }finally{
  ftp?.close();
  if(started)await withFtp(slow,client=>clear(client,stage)).catch(()=>{});
 }
 return result;
}
async function send(target,item,options={}){
 const {sent,failed,cancelled}=await sendMany(target,[item],options);
 if(cancelled)throw Error('Envío cancelado.');
 if(failed.length)throw Error(failed[0].reason);
 return {folder:sent[0].folder,files:sent[0].files};
}
module.exports={sendMany,PORTS,EMULATORS,SYSTEMS,bigEndian,identify,check,games,SUGGESTED,localFiles,localBios,biosInfo,chooseBios,deckFiles,search,send};
