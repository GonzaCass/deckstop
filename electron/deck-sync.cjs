const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const S=require('./shared.cjs');
const Deck=require('./deck-lan.cjs');
const folders=require('./sync-folders.cjs');
const {getSetting,setSetting}=require('./db.cjs');

const SAVE=['AutoSave','ProfileSave','OrbInputUserSettings','SharedGameSettings'];
const CONFIG=['fps','fps_counter','button_layout'];
const MAX=1024**2;
const setting=(key,value)=>CONFIG.includes(key)&&(['boolean','number'].includes(typeof value)||typeof value==='string'&&value.length<=80);
const revision=data=>crypto.createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(data).sort()))).digest('hex');
const normal=(root,file)=>S.safePath(root,file,{write:true});

function orbitals(core){
  const port=core.ports().find(port=>require('./port-updates.cjs').isOrbitals(port));
  if(!port)throw Error('No se encontró Orbitals en Deckstop.');
  return port;
}

function profile(core){
  const base=path.join(orbitals(core).folder,'datos','windows','launcher');
  const file=normal(core.root,path.join(base,'launcher.json'));
  if(!fs.existsSync(file))throw Error('Abrí primero Orbitals en Windows.');
  const config=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!/^[a-f0-9]{32}$/.test(config.active||'')||!config.profiles?.[config.active])throw Error('Abrí primero Orbitals en Windows.');
  const active=config.profiles[config.active];
  const folder=normal(core.root,path.join(base,'profiles',config.active));
  return {file,config,active,folder};
}

function snapshot(core,kind){
  const {active,folder}=profile(core);
  if(kind==='configs')return Object.fromEntries(Object.entries(active.settings||{}).filter(([key,value])=>setting(key,value)));
  if(kind!=='saves')throw Error('Tipo de sincronización no admitido.');
  const saves={};
  for(const name of SAVE){
    const file=normal(core.root,path.join(folder,'save',name));
    const stat=fs.statSync(file,{throwIfNoEntry:false});
    if(stat?.isFile()&&stat.size<=MAX)saves[name]=fs.readFileSync(file).toString('base64');
  }
  return saves;
}

function apply(core,kind,incoming,expected){
  if(revision(snapshot(core,kind))!==expected)throw Error('El destino cambió durante la sincronización.');
  if(!incoming||typeof incoming!=='object'||Array.isArray(incoming)||!Object.keys(incoming).length)throw Error('El origen no tiene datos para sincronizar.');
  const {file,config,active,folder}=profile(core);
  const backup=normal(core.root,path.join(folder,'sync-backups',crypto.randomUUID()));
  if(kind==='configs'){
    if(Object.entries(incoming).some(([key,value])=>!setting(key,value)))throw Error('Los ajustes de sincronización no son válidos.');
    fs.mkdirSync(backup,{recursive:true});
    fs.copyFileSync(file,path.join(backup,'launcher.json'));
    active.settings={...active.settings,...incoming};
    const staged=path.join(backup,'launcher.pending.json');
    fs.writeFileSync(staged,JSON.stringify(config,null,2));
    fs.renameSync(staged,file);
  }else{
    const entries=Object.entries(incoming);
    if(entries.some(([key,value])=>!SAVE.includes(key)||typeof value!=='string'||value.length>MAX*2||!/^[A-Za-z0-9+/]+={0,2}$/.test(value)))throw Error('Los datos de guardado no son válidos.');
    const checked=entries.map(([name,value])=>[name,Buffer.from(value,'base64'),normal(core.root,path.join(folder,'save',name))]);
    if(checked.some(([,value])=>value.length>MAX))throw Error('Los datos de guardado no son válidos.');
    fs.mkdirSync(backup,{recursive:true});
    fs.mkdirSync(normal(core.root,path.join(folder,'save')),{recursive:true});
    for(const [name,value,dest] of checked){
      if(fs.existsSync(dest))fs.copyFileSync(dest,path.join(backup,name));
      const stage=path.join(backup,name+'.pending');
      fs.writeFileSync(stage,value);
      fs.renameSync(stage,dest);
    }
  }
  return {updated:Object.keys(incoming).length};
}

function fingerprint(value) {
  return value===undefined?undefined:crypto.createHash('sha256').update(value).digest('hex');
}

function changes(local,remote,baseline={}) {
  const toPC=Object.create(null),toDeck=Object.create(null),matched=Object.create(null),conflicts=[];
  const names=new Set([...Object.keys(local),...Object.keys(remote)]);
  const folded=new Map();
  for(const name of names){
    const key=name.toLowerCase();
    if(folded.has(key)&&folded.get(key)!==name)throw Error('Hay archivos que solo se distinguen por mayúsculas. Renombrá uno antes de sincronizar.');
    folded.set(key,name);
    const pc=Object.hasOwn(local,name)?local[name]:undefined;
    const deck=Object.hasOwn(remote,name)?remote[name]:undefined;
    const pcHash=fingerprint(pc),deckHash=fingerprint(deck);
    const previous=Object.hasOwn(baseline,name)?baseline[name]:undefined;
    if(pcHash===deckHash)matched[name]=pcHash;
    else if(pc===undefined){toPC[name]=deck;matched[name]=deckHash;}
    else if(deck===undefined){toDeck[name]=pc;matched[name]=pcHash;}
    else if(pcHash===previous){toPC[name]=deck;matched[name]=deckHash;}
    else if(deckHash===previous){toDeck[name]=pc;matched[name]=pcHash;}
    else conflicts.push(name);
  }
  return {toPC,toDeck,matched,conflicts};
}

async function sync(core,target,kind,direction,folder,file) {
  if(!['configs','saves','folder'].includes(kind)||!['send','receive','merge'].includes(direction)||direction==='merge'&&kind!=='folder')
    throw Error('Operación de sincronización inválida.');
  const isFolder=kind==='folder';
  if(file!==undefined&&(!isFolder||direction==='merge'||!folders.valid(file)))throw Error('Elegí un archivo de la carpeta.');
  const name=isFolder?folders.label(folder):undefined;
  const local=isFolder?folders.snapshot(core,name):snapshot(core,kind);
  const state={kind,folder:name};
  const remote=await Deck.exchange(target,'state',{...state,action:'read'},AbortSignal.timeout(25000));
  const baselineKey=isFolder?'syncBaseline:'+target.pin+':'+name:null;
  const saved=isFolder?getSetting(core.db,baselineKey,{}):{};
  const previous=saved.identity===remote.identity?saved.files||{}:{};
  const remember=files=>setSetting(core.db,baselineKey,{identity:remote.identity,files});
  if(direction==='merge'){
    const plan=changes(local,remote.data,previous);
    if(plan.conflicts.length){
      const titles=plan.conflicts.slice(0,3).join(', ');
      throw Error('Hay versiones distintas en ambos equipos ('+titles+'). Elegí Enviar o Traer para decidir qué versión conservar.');
    }
    const sent=Object.keys(plan.toDeck).length,received=Object.keys(plan.toPC).length;
    folders.validateSnapshot({...local,...remote.data,...plan.toPC,...plan.toDeck});
    if(revision(folders.snapshot(core,name))!==revision(local))throw Error('La carpeta de Windows cambió durante la sincronización. Volvé a intentar.');
    if(sent)await Deck.exchange(target,'state',{...state,action:'write',data:plan.toDeck,revision:remote.revision,identity:remote.identity},AbortSignal.timeout(55000));
    if(received)folders.apply(core,name,plan.toPC,revision(local),revision);
    remember(plan.matched);
    return {updated:sent+received,sent,received};
  }
  const inbound=direction==='receive';
  const source=inbound?remote.data:local;
  if(file!==undefined&&!Object.hasOwn(source,file))throw Error('El archivo ya no está en el equipo de origen.');
  const data=file===undefined?source:{[file]:source[file]};
  if(!Object.keys(data).length)throw Error('El origen no tiene datos para sincronizar.');
  if(isFolder)folders.validateSnapshot({...(inbound?local:remote.data),...data});
  const result=inbound?(isFolder?folders.apply(core,name,data,revision(local),revision):apply(core,kind,data,revision(local))):
    await Deck.exchange(target,'state',{...state,action:'write',data,revision:remote.revision,identity:remote.identity},AbortSignal.timeout(55000));
  if(isFolder){
    for(const [file,value] of Object.entries(data))previous[file]=fingerprint(value);
    remember(previous);
  }
  return result;
}

function catalog(core,search=''){
  const ports=core.ports().filter(item=>item.title.toLowerCase().includes(search.toLowerCase())).slice(0,70).map(item=>{const available=require('./deck-transfer.cjs').status(core.root,item);return {name:item.title,platform:(item.platforms||[]).join(' / '),kind:'port',id:item.id,transfer:Boolean(available?.version&&available.originalBytes)};});
  const games=core.files({category:'roms',gamesOnly:true,groupGames:true,limit:120-ports.length,search}).items;
  return [...ports,...games.map(game=>({name:game.title,platform:game.platform,kind:'rom'}))];
}

module.exports={orbitals,sync,catalog,snapshot,apply,revision,changes};
