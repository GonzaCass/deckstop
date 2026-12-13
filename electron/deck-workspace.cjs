const path=require('node:path');
const crypto=require('node:crypto');
const Lan=require('./deck-lan.cjs');
const Sync=require('./deck-sync.cjs');
const Folders=require('./sync-folders.cjs');

const textConfig=new Set(['.ini','.cfg','.json','.toml','.yaml','.yml','.xml']);
const editorLimit=256*1024;
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
const remoteState=(target,data)=>Lan.exchange(target,'state',{kind:'folder',...data},AbortSignal.timeout(25000));

function localCatalog(core,query={}){
  const search=String(query.search||'').slice(0,100);
  const offset=Math.max(0,Math.min(Number.isSafeInteger(query.offset)?query.offset:0,1000000));
  if(query.kind==='port'){
    const matches=core.ports().filter(port=>port.title.toLowerCase().includes(search.toLowerCase()));
    return {total:matches.length,items:matches.slice(offset,offset+60).map(port=>({id:port.id,name:port.title,platform:port.platforms?.join(' / ')||'PC',kind:'port',art:port.art,playable:Boolean(port.launcherId)}))};
  }
  const platform=String(query.console||'').slice(0,100);
  const result=core.files({category:'roms',gamesOnly:true,groupGames:true,limit:60,offset,search,platform});
  const consoles=core.db.prepare("SELECT DISTINCT platform FROM files WHERE category='roms' AND game=1 AND quarantined=0 ORDER BY platform").all().map(row=>row.platform);
  return {total:result.total,consoles,items:result.items.map(game=>({id:game.id,name:game.title,platform:game.platform,kind:'rom',art:'todoart://art/'+(game.artId||game.id),playable:true}))};
}

async function read(core,target,side,folder){
  if(side==='pc'){
    const data=Folders.snapshot(core,folder);
    return {data,revision:Sync.revision(data)};
  }
  if(side==='deck'&&target)return remoteState(target,{folder,action:'read'});
  throw Error('Conectá Deck Library para consultar los datos de la Steam Deck.');
}

const isConfig=name=>textConfig.has(path.extname(name).toLowerCase());

async function inspect(core,target,{side,folder}){
  const state=await read(core,target,side,folder);
  return Object.entries(state.data).map(([name,value])=>({name,size:Buffer.from(value,'base64').length,kind:isConfig(name)?'config':'save'}))
    .sort((a,b)=>a.name.localeCompare(b.name,'es'));
}

async function fileCopy(core,target,{side,folder,file}){
  if(!Folders.valid(file))throw Error('Elegí un archivo de la carpeta.');
  const state=await read(core,target,side,folder);
  if(!Object.hasOwn(state.data,file))throw Error('El archivo ya no está en el equipo seleccionado.');
  return Buffer.from(state.data[file],'base64');
}

async function config(core,target,{side,folder,file,text,etag},edit=false){
  if(!Folders.valid(file)||!isConfig(file))throw Error('Elegí un archivo de configuración compatible.');
  const state=await read(core,target,side,folder);
  if(!Object.hasOwn(state.data,file))throw Error('El archivo ya no está en el equipo seleccionado.');
  const current=Buffer.from(state.data[file],'base64');
  if(current.length>editorLimit)throw Error('El archivo de configuración supera los 256 KiB.');
  const currentHash=digest(current);
  if(!edit){
    try{return {text:new TextDecoder('utf-8',{fatal:true}).decode(current),etag:currentHash};}
    catch{throw Error('El archivo debe estar en formato de texto UTF-8.');}
  }
  if(etag!==currentHash)throw Error('El archivo cambió después de que lo abriste. Volvé a cargarlo.');
  if(typeof text!=='string'||text.includes('\0')||Buffer.byteLength(text)>editorLimit)throw Error('Usá texto UTF-8 de hasta 256 KiB.');
  if(path.extname(file).toLowerCase()==='.json'){
    try{JSON.parse(text);}catch{throw Error('Corregí el JSON para guardar los cambios.');}
  }
  const bom=current.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]));
  const output=Buffer.from(bom?'\ufeff'+text:text,'utf8');
  const data={[file]:output.toString('base64')};
  Folders.validateSnapshot({...state.data,...data});
  if(side==='pc')Folders.apply(core,folder,data,state.revision,Sync.revision);
  else await remoteState(target,{folder,action:'write',revision:state.revision,identity:state.identity,data});
  return {text,etag:digest(output)};
}

module.exports={localCatalog,inspect,config,fileCopy};
