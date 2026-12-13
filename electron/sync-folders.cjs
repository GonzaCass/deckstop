const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {randomUUID}=require('node:crypto');
const {getSetting,setSetting}=require('./db.cjs');
const S=require('./shared.cjs');
const MAX_FILE=16*1024**2,MAX_TOTAL=32*1024**2,MAX_FILES=100;
const segment=/^[\p{L}\p{N} _().\[\]!,+&'@#-]{1,100}$/u;
const saves=new Set(['.sav','.sav2','.srm','.dsv','.mcr','.mcd','.ps2','.dat','.bin','.mem','.eep','.fla','.sra','.rtc','.gci','.gcp','.gme','.raw','.sps','.psv','.mcs']);
const types=new Set([...saves,'.state','.ini','.cfg','.json','.toml','.yaml','.yml','.xml']);

function label(value){
  if(typeof value!=='string'||!/^[a-z0-9][a-z0-9_-]{0,59}$/i.test(value.trim()))throw Error('Usá un identificador de carpeta con letras, números o guiones.');
  return value.trim().toLowerCase();
}
function valid(name){
  if(typeof name!=='string'||name.length>240)return false;
  const parts=name.split('/');
  return parts.length<=8&&parts.every(part=>segment.test(part)&&!part.startsWith('.')&&!part.endsWith('.')&&!part.endsWith(' ')&&!/token|password|secret|credential|prod[._ -]?keys|title[._ -]?keys|^keys$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:[.]|$)/i.test(part))&&types.has(path.extname(name).toLowerCase());
}
function folders(core){return getSetting(core.db,'syncFolders',{});}
function scopeFor(core,name){return getSetting(core.db,'syncScopes',{})[label(name)];}
function labels(core){
  return Object.fromEntries(Object.entries(getSetting(core.db,'syncScopes',{})).filter(([,scope])=>scope.title).map(([name,scope])=>[name,scope.title]));
}
function matches(name,scope){
  if(!valid(name))return false;
  if(!scope)return true;
  const extension=path.extname(name).toLowerCase();
  if(scope.mode==='port')return extension!=='.state';
  if(!saves.has(extension))return false;
  return scope.mode==='folder'||path.basename(name, path.extname(name)).toLowerCase()===scope.stem.toLowerCase();
}
function checkedDirectory(core,selected){
  const folder=path.resolve(core.root,selected);
  const reserved=[core.stateDir,path.join(core.root,'herramientas')];
  const broad=[os.homedir(),process.env.APPDATA,process.env.LOCALAPPDATA,core.root].filter(Boolean);
  if(folder===path.parse(folder).root||reserved.some(item=>S.inside(item,folder)||S.inside(folder,item))||broad.some(item=>S.inside(folder,item))||
    S.protectedPath(folder,core.settings().protectedPaths,core.root)||!fs.statSync(folder).isDirectory()||
    fs.realpathSync(folder).toLowerCase()!==folder.toLowerCase())throw Error('Elegí una carpeta específica de partidas o configuraciones.');
  return folder;
}
function register(core,name,selected,scope){
  const key=label(name);
  const folder=checkedDirectory(core,selected);
  const location=S.inside(core.root,folder)?path.relative(core.root,folder):folder;
  const entries=folders(core);
  const scopes=getSetting(core.db,'syncScopes',{});
  if(entries[key]!==location||scope&&JSON.stringify(scope)!==JSON.stringify(scopes[key]))clearBaselines(core,key);
  if(!Object.hasOwn(entries,key)&&Object.keys(entries).length>=100)throw Error('Podés configurar hasta 100 carpetas.');
  setSetting(core.db,'syncFolders',{...entries,[key]:location});
  if(scope)setSetting(core.db,'syncScopes',{...scopes,[key]:scope});
  return folders(core);
}
function clearBaselines(core,key){
  for(const row of core.db.prepare("SELECT key FROM settings WHERE key LIKE 'syncBaseline:%'").all()){
    if(row.key.endsWith(':'+key))core.db.prepare('DELETE FROM settings WHERE key=?').run(row.key);
  }
}
function forget(core,name){
  const key=label(name);
  clearBaselines(core,key);
  core.db.prepare("DELETE FROM settings WHERE (key LIKE 'gameSync:%' OR key LIKE 'deckGameSync:%') AND value=?").run(JSON.stringify(key));
  const entries=folders(core);
  const scopes=getSetting(core.db,'syncScopes',{});
  delete entries[key];
  delete scopes[key];
  setSetting(core.db,'syncFolders',entries);
  setSetting(core.db,'syncScopes',scopes);
  return entries;
}
function directory(core,name){
  const key=label(name),entries=folders(core);
  if(!Object.hasOwn(entries,key))throw Error('Configurá la misma carpeta de sincronización en ambos equipos.');
  return checkedDirectory(core,entries[key]);
}
function snapshot(core,name){
  const root=directory(core,name),values=Object.create(null),scope=scopeFor(core,name);
  let bytes=0,count=0;
  function visit(folder,parent='',depth=0){
    if(depth>=8)return;
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
      const relative=parent+entry.name;
      if(entry.isSymbolicLink()||entry.name.startsWith('.'))continue;
      const file=path.join(folder,entry.name);
      if(entry.isDirectory()){visit(file,relative+'/',depth+1);continue;}
      if(!entry.isFile()||!matches(relative,scope))continue;
      if(S.protectedPath(file,core.settings().protectedPaths,core.root))continue;
      const size=fs.statSync(file).size;
      if(++count>MAX_FILES||size>MAX_FILE||(bytes+=size)>MAX_TOTAL)throw Error('La carpeta supera el límite de sincronización. Elegí una carpeta más específica.');
      values[relative]=fs.readFileSync(file).toString('base64');
    }
  }
  visit(root);
  return values;
}
function validateSnapshot(data) {
  const values=Object.values(data);
  const bytes=values.reduce((sum,value)=>sum+Buffer.byteLength(value,'base64'),0);
  if(values.length>MAX_FILES||bytes>MAX_TOTAL)throw Error('Las dos carpetas juntas superan el límite de sincronización.');
}
function apply(core,name,incoming,expected,revision){
  if(revision(snapshot(core,name))!==expected)throw Error('El destino cambió durante la sincronización.');
  if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))throw Error('Los archivos de sincronización no son válidos.');
  const items=Object.entries(incoming);
  if(!items.length||items.length>MAX_FILES)throw Error('El origen no tiene archivos admitidos o supera el límite.');
  const root=directory(core,name),scope=scopeFor(core,name);
  const backup=path.join(core.stateDir,'sync-backups',randomUUID());
  let bytes=0;
  const seen=new Set();
  const files=items.map(([name,value])=>{
    if(!matches(name,scope)||seen.has(name.toLowerCase())||typeof value!=='string'||value.length>MAX_FILE*2||!/^(?:[A-Za-z0-9+/]+={0,2})?$/.test(value))throw Error('Los archivos de sincronización no son válidos.');
    seen.add(name.toLowerCase());
    const data=Buffer.from(value,'base64');
    if(data.length>MAX_FILE||(bytes+=data.length)>MAX_TOTAL)throw Error('La carpeta supera el límite de sincronización.');
    const target=S.safePath(root,path.join(root,...name.split('/')));
    if(S.protectedPath(target,core.settings().protectedPaths,core.root))throw Error('Archivo protegido por tus exclusiones.');
    if(!S.inside(root,target)||(fs.existsSync(target)&&!fs.statSync(target).isFile()))throw Error('El destino no es un archivo válido.');
    return {name,data,target};
  });
  fs.mkdirSync(backup,{recursive:true});
  const copied=[];
  try{
    for(const {name,data,target} of files){
      const previous=path.join(backup,...name.split('/'));
      const existed=fs.existsSync(target);
      if(existed){fs.mkdirSync(path.dirname(previous),{recursive:true});fs.copyFileSync(target,previous);}
      fs.mkdirSync(path.dirname(target),{recursive:true});
      const temporary=target+'.'+randomUUID()+'.part';
      try{fs.writeFileSync(temporary,data,{flag:'wx'});fs.renameSync(temporary,target);}
      finally{fs.rmSync(temporary,{force:true});}
      copied.push({target,previous,existed});
    }
  }catch(error){
    for(const file of copied.reverse()){
      if(file.existed)fs.copyFileSync(file.previous,file.target);
      else fs.rmSync(file.target);
    }
    throw error;
  }
  return {updated:items.length};
}
module.exports={folders,labels,register,forget,snapshot,apply,label,valid,directory,validateSnapshot,checkedDirectory,matches};
