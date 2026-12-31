import {useCallback,useEffect,useState} from 'react';
import {Archive,Download,FileArchive,Undo2,FolderOpen,History,Link2,LoaderCircle,RefreshCw,Search,Unplug} from 'lucide-react';
import {api,bytes,number} from './api';
import type {DeckModal} from './DeckLink';
import {Ps5Games} from './Ps5Games';
import {Ps5Catalog} from './Ps5Catalog';
import {Ps5Saves} from './Ps5Saves';
import {ElfRow,Ps5Update,type Change,type Changing,type Elf} from './Ps5Update';
import {Ps5Sites} from './Ps5Sites';

type Package={token:string;filename:string;name:string;folder:string;version:string;files:number;size:number;icon:string;
  targets:{id:string;name:string;version:string;saves:boolean;order:'current'|'update'|'unknown'}[]};
type Release={latest:string;state:'current'|'update'|'unknown';url:string;notes:string};
type Ps5App={id:string;icon:string;name:string;version:string;repo:string;error:string;saves:{files:number;size:number}|null;release:Release|null;previous:boolean;
  backup:{copies:number;last:{id:string;created:string}|null;state:'none'|'current'|'changed'}};
type Ps5View={address:string|null;checked:string|null;failed:number;apps:Ps5App[]|null;elves:Elf[]|null};
type Version={id:string;created:string;files:number;size:number;app?:{version?:string}};
type Restored={changed:number;created:boolean;problem:string;view:Ps5View};
type Filter='all'|'saves'|'updates'|'elf';
const changeOf=(app:Ps5App):Change=>({key:'app/'+app.id,name:app.name,icon:app.icon,from:app.version,to:app.release?.latest||'',notes:app.release?.notes||'',saves:Boolean(app.saves),sure:app.release?.state==='update'});
const changeOfElf=(elf:Elf):Change=>({key:'elf/'+elf.key,name:elf.name,icon:elf.icon,from:elf.version,to:elf.latest,notes:elf.notes,saves:false,sure:true});
const when=(value:string)=>new Date(value).toLocaleString('es-AR',{dateStyle:'medium',timeStyle:'short'});
const count=(value:number,singular:string,plural:string)=>number(value)+' '+(value===1?singular:plural);

export function Icon({src,name}:{src:string;name:string}){
  const [failed,setFailed]=useState('');
  return src&&src!==failed?<img className="ps5-icon" src={src} alt="" loading="lazy" onError={()=>setFailed(src)}/>:<span className="ps5-icon" aria-hidden="true">{name.slice(0,1).toUpperCase()}</span>;
}

function ConnectPs5({onConnected}:{onConnected:(view:Ps5View)=>void}){
  const [address,setAddress]=useState('');
  const [found,setFound]=useState<string[]|null>(null);
  const [busy,setBusy]=useState<''|'find'|'connect'>('');
  const [error,setError]=useState('');
  async function run(kind:'find'|'connect',work:()=>Promise<void>){
    setBusy(kind);setError('');
    try{await work();}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }
  const find=()=>run('find',async()=>{
    setFound(null);
    const list=await api<string[]>('findPs5');
    setFound(list);
    if(list.length)setAddress(list[0]);
  });
  const connect=()=>run('connect',async()=>onConnected(await api<Ps5View>('connectPs5',{address})));
  return <section className="panel deck-pair" aria-labelledby="ps5-connect-heading">
    <div>
      <h2 id="ps5-connect-heading">Conectá tu PS5</h2>
      <p><strong>Es opcional.</strong> Sirve para una PS5 que ya usa homebrew.</p>
      <ol className="deck-steps">
        <li>Prendé la PS5 y activá su servidor FTP.</li>
        <li>Fijate que esté en la misma red que esta PC.</li>
        <li>Tocá <strong>Buscar</strong> o escribí su dirección.</li>
      </ol>
      <p className="helper">El FTP de la PS5 no pide contraseña: usalo solo en la red de tu casa. Deckstop solo cambia algo en la consola cuando importás un .zip o pasás un juego.</p>
    </div>
    <form onSubmit={event=>{event.preventDefault();if(address&&!busy)void connect();}}>
      <label className="field">Dirección
        <span className="input-action"><input value={address} onChange={event=>setAddress(event.target.value.trim())} placeholder="192.168.1.30" autoComplete="off" spellCheck={false}/>
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>void find()}>{busy==='find'?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>} {busy==='find'?'Buscando…':'Buscar'}</button></span>
      </label>
      {found&&<p className="helper" role="status">{!found.length?'No la encontramos. Revisá que el FTP esté activo o escribí la dirección a mano.':found.length===1?'Encontramos un equipo con FTP. Tocá Conectar.':'Encontramos varios equipos. Elegí la PS5.'}</p>}
      {found&&found.length>1&&<div className="deck-actions">{found.map(item=><button key={item} type="button" className="btn" aria-pressed={item===address} onClick={()=>setAddress(item)}>{item}</button>)}</div>}
      {error&&<p className="deck-message error" role="alert">{error}</p>}
      <button className="btn primary" disabled={Boolean(busy)||!address}><Link2 size={17} aria-hidden="true"/> {busy==='connect'?'Conectando…':'Conectar'}</button>
    </form>
  </section>;
}

function Versions({app,busy,progress,Modal,onRestore,onClose}:{app:Ps5App;busy:boolean;progress:number;Modal:DeckModal;onRestore:(version:string)=>Promise<Restored>;onClose:()=>void}){
  const [chosen,setChosen]=useState<Version|null>(null);
  const [notice,setNotice]=useState('');
  const [versions,setVersions]=useState<Version[]>([]);
  const [error,setError]=useState('');
  const fail=(cause:unknown)=>setError((cause as Error).message);
  useEffect(()=>{
    let live=true;
    api<Version[]>('ps5SaveVersions',{id:app.id}).then(value=>{if(live)setVersions(value);}).catch(cause=>{if(live)fail(cause);});
    return()=>{live=false;};
  },[app.id]);
  const read=()=>api<Version[]>('ps5SaveVersions',{id:app.id}).then(setVersions);
  async function restore(version:Version){
    setError('');setNotice('');
    try{
      const reply=await onRestore(version.id);
      setNotice(reply.changed?'La partida del '+when(version.created)+' ya está en la PS5.'+(reply.created?' La que estaba quedó guardada acá.':''):'La PS5 ya tenía esa partida.');
      if(reply.problem)setError('No se pudo volver a leer la lista. '+reply.problem);
      setChosen(null);
    }catch(cause){fail(cause);}
    await read().catch(()=>{});
  }
  return <Modal title="Copias guardadas" subtitle={app.name} onClose={()=>{if(!busy)onClose();}}>
    <p className="helper">Están en esta PC. Una copia nueva no reemplaza a las anteriores.</p>
    {notice&&<p className="deck-message" role="status">{notice}</p>}
    {chosen&&<div className="deck-message" role="group" aria-label="Confirmar restauración">
      <p><strong>¿Volver a la partida del {when(chosen.created)}?</strong></p>
      <p>Cerrá {app.name} en la PS5. Antes se guarda en esta PC la partida que tiene ahora, y después queda solo la de esta copia.</p>
      {chosen.app?.version&&chosen.app.version!==app.version&&<p>Es de la versión {chosen.app.version} del homebrew y la instalada es {app.version||'desconocida'}. Puede no abrirla.</p>}
      <div className="deck-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={()=>void restore(chosen)}>{busy?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Undo2 size={17} aria-hidden="true"/>} {busy?'Restaurando · '+Math.round(progress*100)+' %':'Restaurar'}</button>
        <button type="button" className="btn" disabled={busy} onClick={()=>setChosen(null)}>Cancelar</button>
      </div>
      {busy&&<p role="status">No apagues la PS5 ni abras el juego.</p>}
    </div>}
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    <ul className="folder-list">{versions.map(version=><li key={version.id}>
      <span>{when(version.created)}<small>{count(version.files,'archivo','archivos')} · {bytes(version.size)}</small></span>
      <button type="button" className="btn" aria-label={'Restaurar la copia del '+when(version.created)} disabled={busy} onClick={()=>{setError('');setNotice('');setChosen(version);}}><Undo2 size={17} aria-hidden="true"/> Restaurar</button>
      <button type="button" className="btn" onClick={()=>void api('revealPs5Save',{id:app.id,version:version.id}).catch(fail)}><FolderOpen size={17} aria-hidden="true"/> Abrir carpeta</button>
    </li>)}</ul>
  </Modal>;
}

function ImportZip({pkg,busy,progress,error,Modal,onInstall,onClose}:{pkg:Package;busy:boolean;progress:number;error:string;Modal:DeckModal;onInstall:(target:string)=>void;onClose:()=>void}){
  const [target,setTarget]=useState(pkg.targets.length===1?pkg.targets[0].id:'');
  const chosen=pkg.targets.find(item=>item.id===target),update=pkg.targets.length>0;
  const label=!update?'Instalar':chosen?.order==='update'?'Instalar versión anterior':chosen?.order==='current'&&chosen.version===pkg.version?'Reinstalar':'Actualizar';
  return <Modal title={update?'Actualizar homebrew':'Instalar homebrew'} subtitle={pkg.filename} onClose={onClose} footer={<>
    <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancelar</button>
    <button type="button" className="btn primary" disabled={busy||update&&!chosen} onClick={()=>onInstall(target)}>{busy?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<FileArchive size={17} aria-hidden="true"/>} {busy?Math.round(progress*100)+' %':label}</button>
  </>}>
    <div className="ps5-package"><Icon src={pkg.icon} name={pkg.name}/><div><strong>{pkg.name}</strong><small>{pkg.version||'versión desconocida'} · {count(pkg.files,'archivo','archivos')} · {bytes(pkg.size)}</small></div></div>
    {pkg.targets.length>1&&<fieldset className="ps5-targets"><legend>Hay más de una copia instalada. ¿Cuál querés actualizar?</legend>
      {pkg.targets.map(item=><label key={item.id}><input type="radio" name="ps5-target" checked={item.id===target} disabled={busy} onChange={()=>setTarget(item.id)}/> {item.id} · {item.version||'versión desconocida'}</label>)}
    </fieldset>}
    {chosen&&<p>Instalada: <strong>{chosen.version||'desconocida'}</strong>. Nueva: <strong>{pkg.version||'desconocida'}</strong>.</p>}
    {chosen?.order==='update'&&<p className="deck-message error">La versión del .zip es más vieja que la instalada.</p>}
    <p className="helper">{update?'Cerrá el juego en la PS5. Tus partidas, tu configuración y los archivos que agregaste se conservan.'+(chosen?.saves?' Antes se guarda una copia de las partidas en esta PC.':''):'Se instala descomprimido en la PS5, en la carpeta '+pkg.folder+'.'}</p>
    {busy&&<p className="helper" role="status">Enviando y comprobando los archivos. No apagues la PS5.</p>}
    {error&&<p className="deck-message error" role="alert">{error}</p>}
  </Modal>;
}

function AppRow({app,busy,progress,onCopy,onVersions,onUpdate,onBack}:{app:Ps5App;busy:string;progress:number;onCopy:()=>void;onVersions:()=>void;onUpdate:()=>void;onBack:()=>void}){
  const copying=busy==='copy:'+app.id,current=app.backup.state==='current';
  const {release}=app;
  return <li>
    <Icon src={app.icon} name={app.name}/>
    <span><strong>{app.name}</strong><small>{app.id}</small></span>
    <span className="ps5-version"><span>{app.version||'Sin versión'}</span>
      {release?.state==='current'?<small>Al día</small>
        :release?<button type="button" className="link-button" title="Ver los cambios" disabled={Boolean(busy)} onClick={onUpdate}>{release.state==='update'?'Actualización: ':'Última publicada: '}{release.latest}</button>
        :<small>{app.repo?'Sin comprobar':'Sin proyecto conocido'}</small>}
    </span>
    <span className="ps5-state">
      {app.saves?<>
        <small>{count(app.saves.files,'archivo','archivos')} · {bytes(app.saves.size)}</small>
        <small>{app.backup.state==='none'?'Sin copia en esta PC':current?'Copia al día':'Cambió desde la última copia'}</small>
      </>:<small>{app.error||'Sin partidas detectadas'}</small>}
    </span>
    <span className="ps5-buttons">
      {app.previous&&<button type="button" className="btn" aria-label={'Volver a la versión anterior de '+app.name} title="Volver a la versión anterior" disabled={Boolean(busy)} onClick={onBack}><Undo2 size={17} aria-hidden="true"/></button>}
      {app.backup.copies>0&&<button type="button" className="btn" aria-label={'Ver copias de '+app.name} title="Ver copias" onClick={onVersions}><History size={17} aria-hidden="true"/> {number(app.backup.copies)}</button>}
      {app.saves&&<button type="button" className="btn" aria-label={'Copiar partidas de '+app.name} disabled={Boolean(busy)||current} onClick={onCopy}>
        {copying?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Archive size={17} aria-hidden="true"/>} {copying?Math.round(progress*100)+' %':current?'Al día':'Copiar'}
      </button>}
      {release?.state==='update'&&<button type="button" className="btn primary" aria-label={'Actualizar '+app.name} disabled={Boolean(busy)} onClick={onUpdate}><Download size={17} aria-hidden="true"/> Actualizar</button>}
    </span>
  </li>;
}

const HALF_DAY=12*60*60*1000;
/** Read the list, then the icons it lacks, and ask for updates if the last answer is old. */
async function load(show:(view:Ps5View)=>void){
  let view=await api<Ps5View>('refreshPs5');
  show(view);
  // Neither is essential: the list is still useful without them.
  try{view=await api<Ps5View>('loadPs5Icons');show(view);}catch{/* the initial is shown instead */}
  if(!view.checked||!view.elves||view.failed||Date.now()-Date.parse(view.checked)>HALF_DAY)try{show(await api<Ps5View>('checkPs5Updates'));}catch{/* the button remains */}
}

export function Ps5Panel({Modal}:{Modal:DeckModal}){
  const [view,setView]=useState<Ps5View|null>(null);
  const [filter,setFilter]=useState<Filter>('all');
  const [busy,setBusy]=useState('');
  const [progress,setProgress]=useState(0);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [versions,setVersions]=useState<Ps5App|null>(null);
  const [pkg,setPkg]=useState<Package|null>(null);
  const [catalog,setCatalog]=useState(false);
  const [change,setChange]=useState<{items:Change[];back:boolean}|null>(null);
  const [changing,setChanging]=useState<Changing|null>(null);
  const [searched,setSearched]=useState(false); // the two lists of the console are read one after the other
  const run=useCallback(async(name:string,work:()=>Promise<void>)=>{
    setBusy(name);setError('');setNotice('');
    try{await work();}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  },[]);
  useEffect(()=>{
    let live=true;
    void run('refresh',async()=>{
      const current=await api<Ps5View>('ps5Status');
      if(live)setView(current);
      if(!live||!current.address||current.apps)return;
      await load(value=>{if(live)setView(value);});
    });
    return()=>{live=false;};
  },[run]);
  useEffect(()=>window.todojuegos?.onDeckProgress(event=>{
    if(event.id==='ps5-update')setChanging(now=>now&&{...now,phase:event.phase||'',share:event.total?event.done/event.total:0});
    if(event.id.startsWith('ps5-')&&event.total)setProgress(event.done/event.total);
  }),[]);

  const refresh=()=>run('refresh',()=>load(setView));
  const connected=(value:Ps5View)=>{setView(value);void refresh();};
  const pick=()=>run('pick',async()=>setPkg(await api<Package|null>('pickPs5Zip')));
  const install=(target:string)=>run('import',async()=>{
    setProgress(0);
    const reply=await api<{updated:boolean;name:string;kept:number;problem:string;view:Ps5View}>('installPs5Zip',{token:pkg?.token,target});
    setPkg(null);setView(reply.view);
    setNotice(reply.updated?reply.name+' quedó actualizado.'+(reply.kept?' Conservamos '+count(reply.kept,'archivo tuyo','archivos tuyos')+'.':''):reply.name+' quedó instalado. Va a aparecer en el inicio de la PS5 en unos segundos.');
    if(reply.problem)setError('No se pudo volver a leer la lista. '+reply.problem);
    else try{setView(await api<Ps5View>('loadPs5Icons'));}catch{/* the initial is shown instead */}
  });
  const forget=()=>run('forget',async()=>setView(await api<Ps5View>('forgetPs5')));
  const copy=(list:Ps5App[])=>run('copy',async()=>{
    const failed:string[]=[];
    let created=0;
    for(const app of list){
      setBusy('copy:'+app.id);setProgress(0);
      try{
        const reply=await api<{created:boolean;view:Ps5View}>('backupPs5Saves',{id:app.id});
        setView(reply.view);
        if(reply.created)created++;
      }catch(cause){failed.push(app.name+': '+(cause as Error).message);}
    }
    if(failed.length)setError(failed.join(' '));
    if(created)setNotice(count(created,'copia nueva guardada','copias nuevas guardadas')+' en esta PC.');
    else if(!failed.length)setNotice('Las partidas son iguales a la última copia.');
  });
  const restore=async(app:Ps5App,version:string)=>{
    setBusy('restore');setProgress(0);setError('');setNotice('');
    try{
      const reply=await api<Restored>('restorePs5Save',{id:app.id,version});
      setView(reply.view);return reply;
    }finally{setBusy('');}
  };
  const checkUpdates=()=>run('updates',async()=>{
    const next=await api<Ps5View>('checkPs5Updates');
    setView(next);
    const found=(next.apps?.filter(app=>app.release?.state==='update').length||0)+(next.elves?.filter(elf=>elf.state==='update').length||0);
    if(next.failed)setError('No se pudieron consultar '+count(next.failed,'proyecto','proyectos')+'. '+'Revisá tu conexión y probá otra vez.');
    if(found||!next.failed)setNotice(found?count(found,'actualización disponible.','actualizaciones disponibles.'):'No encontramos versiones más nuevas.');
  });

  const apply=()=>run('change',async()=>{
    if(!change)return;
    const {items,back}=change,failed:Change[]=[],problems:string[]=[];let ready=0;
    try{
      for(const [index,item] of items.entries()){
        setChanging({name:item.name,phase:'',share:0,done:index+1,total:items.length});
        try{
          const reply=await api<{problem:string;view:Ps5View}>(back?'goBackPs5':'updatePs5',{key:item.key});
          setView(reply.view);ready++;
          if(reply.problem)problems.push('No se pudo volver a leer la lista. '+reply.problem);
        }catch(cause){
          const message=(cause as Error).message;
          failed.push(...message==='Descarga cancelada.'?items.slice(index):[item]);problems.push(items.length>1?item.name+': '+message:message);
          if(message==='Descarga cancelada.')break;
        }
      }
    }finally{setChanging(null);}
    if(ready)setNotice(back?items[0].name+' volvió a la versión anterior.':items.length===1?items[0].name+' quedó actualizado.':'Quedaron actualizados '+number(ready)+' de '+number(items.length)+'.');
    setChange(failed.length?{items:failed,back}:null);
    if(problems.length)setError(problems.join(' '));
  });

  const apps=view?.apps||[],elves=view?.elves||[];
  const withSaves=apps.filter(app=>app.saves);
  const updates=apps.filter(app=>app.release?.state==='update');
  const newElves=elves.filter(elf=>elf.state==='update');
  const news=[...updates.map(changeOf),...newElves.map(changeOfElf)];
  const pending=withSaves.filter(app=>app.backup.state!=='current');
  const shown=filter==='saves'?withSaves:filter==='updates'?updates:filter==='elf'?[]:apps;
  const shownElves=filter==='elf'?elves:filter==='updates'?newElves:[];
  const tabs=[['all','Todos',apps.length],['saves','Con partidas',withSaves.length],['updates','Con actualización',news.length],...elves.length?[['elf','Archivos .elf',elves.length] as const]:[]] as const;
  const nothing=filter==='updates'?(view?.checked?view.failed?'La última consulta quedó incompleta.':'No hay versiones más nuevas.':'Tocá Buscar actualizaciones para consultar.')
    :filter==='saves'?'Todavía no hay partidas en la PS5.':'No hay homebrews en la PS5.';
  return <div className="deck-page ps5-page">
    <header className="page-head deck-title">
      <div><h1>PS5</h1>{view?.address&&<p className="deck-state" data-online={Boolean(view.apps)}><span className="deck-status-dot"/> {view.apps?'Conectada · '+count(apps.length,'homebrew','homebrews'):busy==='refresh'?'Leyendo la consola…':'Sin conexión. Prendela y activá el FTP.'}</p>}</div>
      {view?.address&&<div className="deck-actions">
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>void refresh()}><RefreshCw size={17} className={busy==='refresh'?'spin':''} aria-hidden="true"/> Actualizar lista</button>
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>{if(window.confirm('¿Quitar la PS5 de Deckstop? Las copias guardadas no se borran.'))void forget();}}><Unplug size={17} aria-hidden="true"/> Quitar</button>
      </div>}
    </header>
    {error&&!pkg&&!change&&<p className="deck-message error" role="alert">{error}</p>}
    {notice&&<p className="deck-message" role="status">{notice}</p>}
    {view?.address&&<Ps5Sites key={view.address}/>}
    {view?.apps&&<Ps5Games apps={view.apps} Modal={Modal} disabled={Boolean(busy)} onBusy={value=>{setBusy(value?'games':'');if(!value)setSearched(true);}}/>}
    {!view?!error&&<p className="helper" role="status">Cargando…</p>:!view.address?<ConnectPs5 onConnected={connected}/>:view.apps&&
    <section className="deck-panel panel" aria-labelledby="ps5-apps-heading">
      <div className="deck-panel-head">
        <div><h2 id="ps5-apps-heading">Homebrews</h2><p>{view.checked?'Última consulta de actualizaciones: '+when(view.checked):'Sus partidas son las mismas para todos los usuarios de la PS5.'}</p></div>
        <div className="deck-actions">
          <button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>setCatalog(true)}><Download size={17} aria-hidden="true"/> Catálogo</button>
          <button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>void pick()}><FileArchive size={17} aria-hidden="true"/> Importar .zip</button>
          <button type="button" className="btn" disabled={Boolean(busy)||!apps.length&&!elves.length} onClick={()=>void checkUpdates()}>{busy==='updates'?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>} Buscar actualizaciones</button>
          <button type="button" className="btn primary" disabled={Boolean(busy)||!pending.length} onClick={()=>void copy(pending)}><Archive size={17} aria-hidden="true"/> {pending.length?'Copiar partidas ('+number(pending.length)+')':withSaves.length?'Partidas al día':'Copiar partidas'}</button>
        </div>
      </div>
      <div className="tabs" role="group" aria-label="Filtrar homebrews">
        {tabs.map(([id,label,total])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label} · {number(total)}</button>)}
      </div>
      {filter==='updates'&&news.length>1&&<div className="deck-actions"><button type="button" className="btn primary" disabled={Boolean(busy)} onClick={()=>{setError('');setChange({items:news,back:false});}}><Download size={17} aria-hidden="true"/> Actualizar todo ({number(news.length)})</button></div>}
      {busy==='import'&&!pkg&&<p className="helper" role="status">Importando el homebrew: {Math.round(progress*100)} %. No apagues la PS5.</p>}
      {busy.startsWith('copy')&&<p className="helper" role="status">Copiando partidas. No abras esos juegos en la PS5 hasta que termine.</p>}
      {!shown.length&&!shownElves.length?<p className="deck-empty">{nothing}</p>:
      <ul className="folder-list ps5-list">{shown.map(app=><AppRow key={app.id} app={app} busy={busy} progress={progress} onCopy={()=>void copy([app])} onVersions={()=>setVersions(app)}
        onUpdate={()=>{setError('');setChange({items:[changeOf(app)],back:false});}} onBack={()=>{setError('');setChange({items:[changeOf(app)],back:true});}}/>)}
        {shownElves.map(elf=><ElfRow key={elf.key} elf={elf} busy={Boolean(busy)} onUpdate={()=>{setError('');setChange({items:[changeOfElf(elf)],back:false});}} onBack={()=>{setError('');setChange({items:[changeOfElf(elf)],back:true});}}/>)}</ul>}
    </section>}
    {view?.apps&&<Ps5Saves Modal={Modal} ready={searched} disabled={Boolean(busy)} onBusy={value=>setBusy(value?'user-saves':'')}/>}
    {pkg&&<ImportZip key={pkg.token} pkg={pkg} busy={busy==='import'} progress={progress} error={error} Modal={Modal} onInstall={target=>void install(target)} onClose={()=>setPkg(null)}/>}
    {change&&<Ps5Update items={change.items} back={change.back} running={busy==='change'?changing:null} error={error} Modal={Modal} onConfirm={()=>void apply()} onClose={()=>{setChange(null);setError('');}}/>}
    {catalog&&<Ps5Catalog Modal={Modal} onInstalled={(_name,elf)=>{if(!elf)void api<Ps5View>('loadPs5Icons').then(setView).catch(()=>{});}} onClose={()=>setCatalog(false)}/>}
    {versions&&<Versions app={versions} busy={Boolean(busy)} progress={progress} Modal={Modal} onRestore={version=>restore(versions,version)} onClose={()=>setVersions(null)}/>}
  </div>;
}
