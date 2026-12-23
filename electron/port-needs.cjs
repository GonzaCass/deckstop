// Reads a port's own instructions to learn which game file it needs and in which folder.
// They are plain text: nothing is executed and only a folder inside the port can come out.
// Same rules as deck_library/port_media.py in Deck Library.
const fs=require('node:fs'),path=require('node:path');

const EXTENSIONS='xiso iso cue bin chd cso img z64 n64 v64 sfc smc gba gbc gb nes nds 3ds cci nsp xci nup wbfs rvz gcm ciso wux wud wua rom wad pak pk3 mpq grp big dol elf xex xbe zip'.split(' ');
const AMBIGUOUS=new Set('zip bin elf dol big img pak xex xbe'.split(' '));
const FOLDERS=new Set('original_isos original_iso discimage discimages disc_image disc_images isos iso roms rom disc discs disk gamefiles game_files gamedata game_data game games original originals orig dump assets data input inputs baserom baseroms'.split(' '));
const NOT_FOLDERS=new Set([...'src source build docs doc tools cmake include lib libs bin out scripts test tests node_modules .git http https github linux windows macos win32 win64 x64 x86 x86_64 release releases debug or and usr home etc opt appdata users recompiledfuncs saves save savedata mods mod bios licenses third-party-licenses cache logs config exefs romfs sce_module sce_sys textures screenshots patches switch documents downloads backups'.split(' '),...EXTENSIONS]);
NOT_FOLDERS.delete('rom');NOT_FOLDERS.delete('iso');
const NOT_ORIGINALS=/^(?:eboot|eeprom|param|gamedata|gamecontrollerdb|scph.*|ps[-_]?bios.*|bios.*|openbios.*|rtc|sram|memcard.*|autoexec)\./i;
const VERB=/(?<![\p{L}\d])(?:put|placed? (?:at|in|inside)|place|copy|drop|supply|rename|colocar|coloc[aá]|copiar|copi[aá]|poner|pon[eé]|mover|coloque|placer|copier|kopier\w*|legen?)(?![\p{L}\d])/iu;
const all=EXTENSIONS.join('|');
const EXT=new RegExp(`(?<![\\w/])\\*?\\.(${all})\\b|\\b(${EXTENSIONS.filter(e=>!AMBIGUOUS.has(e)&&!['rom','big','pak'].includes(e)).join('|')})s?\\b(?=\\s+(?:file|image|rom|dump|disc|game|archivo|imagen))|\\b(ISO|XISO|CHD|NSP|XCI|NUP|ROM)s?\\b`,'g');
const TICKED=/`([^`\n]{1,80})`/g;
const PATHS=/(?<![\w:/.$~%\\-])(?:\.\/)?([A-Za-z0-9_][\w.-]*(?:\/[\w.-]+){0,3})\/(?![\w/])/g;
const WORD_FOLDER=/\b(?:the|a|your|la|el|carpeta|directorio)?\s*["“'*]*([A-Za-z0-9_-]{2,30})["”'*]*\s+(?:sub)?(?:folder|directory|dir|carpeta)\b|\b(?:folder|directory|carpeta)\s+(?:named|called|llamada)?\s*["“'*]*([A-Za-z0-9_-]{2,30})/gi;
const BESIDE=/(?:next to|beside|alongside|same (?:folder|directory) (?:as|with)|junto (?:a|al)|(?:folder|directory) (?:with|containing|where)|root (?:folder|directory)?\s*of (?:the|this)|(?:project|repo(?:sitory)?|port)(?:'s)? root)/i;
const FILENAME=new RegExp(`^(?:\\./)?((?:[\\w.-]+/){0,3})([\\w.\\- ()]{1,60}\\.(?:${EXTENSIONS.filter(e=>!['elf','dol','xex','xbe'].includes(e)).join('|')}))$`,'i');
const DOCS=/^(?:readme|start.?here|steam.?deck|install|setup|how.?to|instructions?|leeme|getting.?started|quick.?start|usage)[\w. -]*(?:\.(?:md|txt|rst))?$/i;
const SOURCE=/\b(?:git (?:clone|submodule)|cmake|--config|gitignore|git-?ignored|(?:repository|repo|project|source)(?:'s)? (?:root|tree|directory|folder)|root of (?:the|this) (?:repo\w*|project|source\w*)|from source|not committed|n64recomp|generate(?:d|s)? (?:the )?(?:code|sources?)|build\.sh|makefile)\b/i;
const RELEASE=/\b(?:download|descargar?|unzip|grab|get)\b[^.]{0,90}(?:\brelease|\.zip|\.7z|\.tar)/i;
const NAMED_FOLDER=/\b(?:in(?:to|side)?|en)\s+(?:the|a|la|una)?\s*(?:(?:folder|directory|carpeta)\s+(?:named|called|llamada)?\s*`([\w./-]{2,40})`|`([\w./-]{2,40})`\s+(?:sub)?(?:folder|directory|carpeta)\b)/i;
const ASKS=/\b(?:choose|select|pick|browse|point (?:it|the \w+) (?:at|to)|import|load|locate|asks? (?:you )?for|prompts? (?:you )?for|drag|elegir|eleg[ií]|seleccionar?)\b[^.;]{0,110}\b(?:rom|iso|xiso|disc|dump|cue|chd|nsp|xci|nup|image|cartridge|copia)\b|\b(?:choose|select|pick|locate|asks? (?:you )?for|elegir|eleg[ií]|seleccionar?)\b[^.;]{0,60}\b(?:game (?:folder|directory|files)\b|carpeta del juego\b)/i;
const KEPT=/\b(?:kept|keeps|stored|remembers?|portable\.txt|uninstall\w*|app-private|will be (?:kept|saved)|mount the)\b/i;
const REFUSED=/\b(?:do not|don't|never|no se debe|won't|not included|cannot|can't)\b[^.]{0,40}\b(?:put|place|copy|commit|upload|add|share|provide)\b/i;
const MAX=200000;
const last=folder=>folder.split('/').at(-1).toLowerCase();

function* sentences(text){
 text=text.slice(0,MAX).replace(/<!--[\s\S]*?-->/g,' ').replace(/!\[[^\]]*\]\([^)]*\)/g,' ').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/<[^>\n]{1,200}>/g,' ');
 for(const raw of text.split(/\n\s*\n|\n(?=\s*(?:[-*+]|\d+[.)])\s)|\n(?=#)|```[^\n]*/)){
  const block=raw.replace(/\s+/g,' ').trim();
  if(block)yield* block.split(/(?<=[a-z0-9`)*”"][.!?])\s+(?=[A-ZÁÉÍÓÚ*`])/).filter(Boolean);
 }
}
const ticks=sentence=>[...sentence.matchAll(TICKED)].map(m=>m[1].trim().replace(/\\/g,'/'));
function extensionsIn(sentence){
 const found=new Set();
 for(const m of sentence.matchAll(EXT))found.add((m[1]||m[2]||m[3]).toLowerCase());
 for(const value of ticks(sentence)){const m=FILENAME.exec(value);if(m)found.add(m[2].split('.').at(-1).toLowerCase());}
 return found.size>1?[...found].filter(e=>e!=='rom'):[...found];
}
function cleanFolder(value){
 const parts=value.trim().replace(/^["“”'*]+|["“”'*]+$/g,'').replace(/\\/g,'/').replace(/^\/+|\/+$/g,'').replace(/^\.\//,'').split('/').filter(Boolean);
 if(!parts.length||parts.length>4)return '';
 if(parts.some(p=>p.startsWith('.')||!/^[\w. -]+$/.test(p)||NOT_FOLDERS.has(p.toLowerCase())||/^build/i.test(p)||['path','to','your','folder','game-folder'].includes(p.toLowerCase())))return '';
 return parts.join('/');
}
function readSentence(sentence){
 if(sentence.length>600||!VERB.test(sentence)||SOURCE.test(sentence)||RELEASE.test(sentence)||KEPT.test(sentence)||REFUSED.test(sentence))return null;
 const extensions=extensionsIn(sentence);if(!extensions.length)return null;
 let folder='',filename='',score=0;const names=new Set();
 for(const value of ticks(sentence)){
  const m=FILENAME.exec(value);let candidate='';
  if(m){
   if(NOT_ORIGINALS.test(m[2]))return null;
   names.add(m[2].toLowerCase());
   if(!m[2].includes(' ')&&!filename&&!/^(?:your|my|game|yourgame|rom|name)?[-_.]?(?:rom|iso|game|file)?\./i.test(m[2]))filename=m[2];
   candidate=m[1]?cleanFolder(m[1]):'';
  }else if(value.endsWith('/')||FOLDERS.has(value.toLowerCase().replace(/^[./]+|[./]+$/g,''))||/^[\w.-]+(?:\/[\w.-]+)+$/.test(value)&&!value.split('/').at(-1).includes('.'))candidate=cleanFolder(value);
  if(candidate&&!folder){folder=candidate;score=5;}
 }
 if(!folder)for(const m of sentence.matchAll(PATHS))if(cleanFolder(m[1])&&FOLDERS.has(last(m[1]))){folder=cleanFolder(m[1]);score=4;break;}
 if(!folder)for(const m of sentence.matchAll(WORD_FOLDER)){const value=m[1]||m[2]||'';if(FOLDERS.has(value.toLowerCase())){folder=cleanFolder(value);score=3;break;}}
 if(!folder){
  const m=NAMED_FOLDER.exec(sentence),value=m&&cleanFolder(m[1]||m[2]);
  // Not where settings live, nor where the files of an already extracted game go.
  if(value&&!/config|setting|save|extracted|extra[ií]do/i.test(value+' '+sentence)){folder=value;score=4;}
 }
 if(names.size>1)filename='';
 if(!folder&&BESIDE.test(sentence)){folder='.';score=2;}
 if(!folder)return null;
 if(extensions.length===1&&extensions[0]==='zip'&&!(folder!=='.'&&FOLDERS.has(last(folder))||/^[a-z0-9_]{2,12}\.zip$/.test(filename)))return null;
 if(FOLDERS.has(last(folder)))score++;
 return {score,folder,filename,extensions};
}
function readDocument(text,here=''){
 let best=null;
 for(const sentence of sentences(text)){
  if(here&&VERB.test(sentence)&&/\b(?:here|in(?:to)? this (?:folder|directory)|aqu[ií]|esta carpeta)(?![\p{L}])/iu.test(sentence)){
   const extensions=extensionsIn(sentence);
   if(extensions.length)return {folder:here,filename:'',extensions,score:9,text:sentence.slice(0,300)};
  }
  const found=readSentence(sentence);if(!found)continue;
  if(!best||found.score>best.score)best={...found,text:sentence.slice(0,300)};
  else if(found.folder===best.folder){
   best.extensions=[...new Set([...best.extensions,...found.extensions])];
   if(found.filename&&best.filename&&found.filename.toLowerCase()!==best.filename.toLowerCase())best.filename='';
  }
 }
 return best;
}
const asksItself=text=>{for(const s of sentences(text))if(s.length<=500&&ASKS.test(s)&&!SOURCE.test(s)&&!RELEASE.test(s))return s.slice(0,300);return '';};

function documents(folder){
 const rows=[];let entries=[];
 try{entries=fs.readdirSync(folder,{withFileTypes:true}).slice(0,400);}catch{return rows;}
 const read=(file,here)=>{try{const s=fs.lstatSync(file);if(s.isFile()&&s.size<=2*MAX)rows.push([here,fs.readFileSync(file,'utf8')]);}catch{}};
 for(const e of entries){
  if(e.isFile()&&DOCS.test(e.name))read(path.join(folder,e.name),'');
  else if(e.isDirectory()&&FOLDERS.has(e.name.toLowerCase()))for(const name of ['README.md','README.txt','LEEME.txt','PUT_ISO_HERE.txt','PUT_ROM_HERE.txt'])read(path.join(folder,e.name,name),e.name);
 }
 return rows;
}
const isDir=p=>{try{return fs.lstatSync(p).isDirectory();}catch{return false;}};
/** Where this installed port takes its original: {folder,filename,extensions,text}, or null. `asks` is set when it asks by itself. */
function detect(folder,extra=''){
 const docs=documents(folder),found=docs.map(([here,text])=>readDocument(text,here)).filter(Boolean);
 if(extra){const hint=readDocument(extra);if(hint)found.push({...hint,score:hint.score-1});}
 for(const hint of found)if(hint.folder!=='.'){
  if(isDir(path.join(folder,hint.folder)))hint.score+=3;
  else if(hint.folder.includes('/')&&!isDir(path.dirname(path.join(folder,hint.folder))))hint.score-=2;
 }
 let best=found.sort((a,b)=>b.score-a.score)[0]||null;
 if(!best)for(const name of ['original_isos','isos','iso','roms','rom','baseroms'])if(isDir(path.join(folder,name))){best={folder:name,filename:'',extensions:[],score:1,text:''};break;}
 return {hint:best,asks:best?'':[...docs.map(([,text])=>text),extra].map(asksItself).find(Boolean)||''};
}

function accepts(hint,file){
 const suffix=path.extname(file).toLowerCase().slice(1),wanted=new Set(hint.extensions||[]);
 if(!wanted.size||wanted.has('rom'))return EXTENSIONS.includes(suffix)&&!['zip','elf','dol','xex','xbe'].includes(suffix);
 for(const group of [['cue','bin'],['iso','xiso'],...(hint.filename?[]:[['z64','n64','v64']])])if(group.some(e=>wanted.has(e)))group.forEach(e=>wanted.add(e));
 return wanted.has(suffix);
}
function targetFolder(root,hint){
 const base=fs.realpathSync(root),target=path.resolve(base,hint.folder),relative=path.relative(base,target);
 if(relative.startsWith('..')||path.isAbsolute(relative)||fs.existsSync(target)&&fs.realpathSync(target).toLowerCase()!==target.toLowerCase())throw Error('La carpeta indicada queda fuera del port.');
 return target;
}
function present(root,hint){
 try{
  const target=targetFolder(root,hint),filled=p=>{const s=fs.statSync(p);return s.isFile()&&s.size>0;};
  if(hint.filename)return filled(path.join(target,hint.filename))?[hint.filename]:[];
  if(hint.folder==='.'&&!hint.extensions?.length)return [];
  return fs.readdirSync(target).filter(name=>accepts(hint,name)&&filled(path.join(target,name)));
 }catch{return [];}
}
function tracks(file){
 if(path.extname(file).toLowerCase()!=='.cue')return [];
 return [...fs.readFileSync(file,'utf8').matchAll(/^\s*FILE\s+"([^"]+)"/gim)].map(m=>m[1]).filter(name=>path.basename(name)===name).map(name=>path.join(path.dirname(file),name)).filter(p=>fs.existsSync(p));
}
/** Puts the player's copy in place. A hard link when it is on the same drive: instant and takes no space. The original stays where it was. */
async function place(root,hint,source){
 const stat=fs.statSync(source);if(!stat.isFile())throw Error('Elegí un archivo, no una carpeta.');
 if(!accepts(hint,source))throw Error('Este port pide un archivo '+hint.extensions.map(e=>'.'+e).join(', ')+'.');
 const target=targetFolder(root,hint);fs.mkdirSync(target,{recursive:true});
 const ext=path.extname(source).toLowerCase(),rename=hint.filename&&ext!=='.cue'&&path.extname(hint.filename).toLowerCase()===ext?hint.filename:'';
 const placed=[];
 for(const file of [source,...tracks(source)]){
  const destination=path.join(target,file===source&&rename?rename:path.basename(file)),info=fs.statSync(file,{bigint:true});
  if(fs.existsSync(destination)){
   const other=fs.statSync(destination,{bigint:true});
   if(other.ino===info.ino&&other.dev===info.dev||other.size===info.size&&other.mtimeMs===info.mtimeMs){placed.push(destination);continue;}
   throw Error('Ya hay otro archivo llamado '+path.basename(destination)+' en la carpeta del port. No se reemplazó.');
  }
  try{fs.linkSync(file,destination);}
  catch{
   const disk=fs.statfsSync(target);
   if(disk.bavail*disk.bsize<Number(info.size)+512*1024**2)throw Error('No hay espacio para copiar el juego en la carpeta del port.');
   const part=destination+'.part';
   try{await fs.promises.copyFile(file,part,fs.constants.COPYFILE_EXCL);fs.renameSync(part,destination);}
   catch(error){fs.rmSync(part,{force:true});throw error;}
  }
  placed.push(destination);
 }
 return placed;
}
module.exports={detect,readDocument,accepts,present,place};
