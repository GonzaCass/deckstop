const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const CATEGORIES=['sync','roms','ports','emuladores','bios','configuraciones','actualizaciones','dlc','texturas','themes','multimedia','sistemas','herramientas','instaladores','mods','partidas','por_revisar'];
const SYNC_SUBFOLDERS=['roms','partidas','bios','ports','configuraciones','mods','texturas','themes'];
const ROM_EXT=new Set('.zip .7z .rar .iso .chd .cso .rvz .wbfs .wud .wux .wua .nup .apk .nsp .nsz .xci .xcz .3ds .cia .nds .z64 .v64 .n64 .gb .gbc .gba .nes .sfc .smc .md .gen .sms .gg .cue .pbp .m3u .gcm .cdi .gdi .d64 .adf .rom .pce .ngp .ngc .ws .wsc .bin .img .pkg .nro .tic'.split(' '));
const CONFIG_EXT=new Set('.ini .cfg .toml .json .xml .yaml .yml .conf .txt .md .properties'.split(' '));
const PLATFORM_NAMES={psx:'PlayStation',ps2:'PlayStation 2',ps3:'PlayStation 3',ps4:'PlayStation 4',android:'Android',switch2:'Nintendo Switch 2',switch:'Nintendo Switch',wii:'Nintendo Wii',wiiu:'Nintendo Wii U',gamecube:'Nintendo GameCube',n64:'Nintendo 64',snes:'Super Nintendo',nes:'NES',gba:'Game Boy Advance',gb:'Game Boy',gbc:'Game Boy Color',nds:'Nintendo DS','3ds':'Nintendo 3DS',mame:'Arcade · MAME',neogeo:'Neo Geo',naomi:'Sega Naomi',atomiswave:'Atomiswave',dreamcast:'Dreamcast',megadrive:'Mega Drive',mastersystem:'Master System',psp:'PSP',pc:'PC'};
function inside(root,target){const r=path.relative(path.resolve(root),path.resolve(target));return !r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r);}
function protectedPath(p,rules=[],root){
 const absolute=path.resolve(p);
 if(/^[a-z]:[\\/](?:Program Files(?: \(x86\))?|Windows|\$RECYCLE\.BIN|System Volume Information)(?:[\\/]|$)/i.test(absolute.replace(/\//g,'\\')))return true;
 const relative=(root&&inside(root,absolute)?path.relative(root,absolute):'').replace(/\\/g,'/').toLowerCase();
 const segments=absolute.toLowerCase().split(/[\\/]/);
 return Array.isArray(rules)&&rules.some(rule=>rule.includes('/')?relative===rule||relative.startsWith(rule+'/'):segments.includes(rule));
}
function safePath(root,target,{write=false,protect=[]}={}){const p=path.resolve(target);if(!inside(root,p)||p===path.resolve(root))throw Error('La ruta debe estar dentro de la biblioteca.');if(write&&protectedPath(p,protect,root))throw Error('Archivo protegido por tus exclusiones.');let q=p;while(inside(root,q)&&q!==path.resolve(root)){if(fs.existsSync(q)){const s=fs.lstatSync(q);if(s.isSymbolicLink())throw Error('No se operan enlaces ni junctions.');}q=path.dirname(q);}return p;}
function category(root,p){const parts=path.relative(root,p).split(path.sep);return {category:parts[0],platform:parts[0]==='roms'?parts[1]||'otros':parts[0]==='ports'?(parts[1]||'pc'):parts[0]==='bios'?'bios':parts[1]||'otros'};}
function title(name){return name.replace(/\.[^.]+$/,'').replace(/^[0-9a-f]{16}\s+/i,'').replace(/\s*\[[^\]]*\]/g,'').replace(/\s*\((?:USA|Europe|Japan|World|En[^)]*)\)/gi,'').replace(/_/g,' ').trim();}
function isGame(root,p){const c=category(root,p);const ext=path.extname(p).toLowerCase();if(c.category!=='roms'||!ROM_EXT.has(ext))return false;if(['mame','neogeo','naomi','atomiswave'].includes(c.platform)&&!['.zip','.7z','.chd','.lst'].includes(ext))return false;if(/\((?:Track|Pista)\s*\d+\)/i.test(path.basename(p)))return false;if(c.platform==='psx'&&ext==='.bin'&&fs.existsSync(p.slice(0,-4)+'.cue'))return false;return !/bios|^neogeo\.zip$/i.test(path.basename(p));}
function stableId(p){return crypto.createHash('sha1').update(p.toLowerCase()).digest('hex').slice(0,20);}
function formatError(e){return e instanceof Error?e.message:String(e);}
async function hashFile(p,onChunk,signal){const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(p,{highWaterMark:4*1024*1024})){if(signal?.cancelled)throw Error('Cancelado');while(signal?.paused)await new Promise(r=>setTimeout(r,150));h.update(b);onChunk?.(b.length);}return h.digest('hex');}
function parseArgs(s){const out=[];let v='',quote='',started=false;for(const c of String(s||'')){if((c==='"'||c==="'")&&(!quote||quote===c)){quote=quote?'':c;started=true;}else if(/\s/.test(c)&&!quote){if(started){out.push(v);v='';started=false;}}else{v+=c;started=true;}}if(quote)throw Error('Hay comillas sin cerrar en los argumentos.');if(started)out.push(v);return out;}
module.exports={CATEGORIES,SYNC_SUBFOLDERS,ROM_EXT,CONFIG_EXT,PLATFORM_NAMES,inside,protectedPath,safePath,category,title,isGame,stableId,formatError,hashFile,parseArgs};
