import {useCallback,useEffect,useState} from 'react';
import {Archive,Download,FileArchive,Undo2,FolderOpen,History,Link2,LoaderCircle,RefreshCw,Search,Unplug} from 'lucide-react';
import {api,bytes,number} from './api';
import type {DeckModal} from './DeckLink';
import {Ps5Games} from './Ps5Games';
import {Ps5Catalog} from './Ps5Catalog';
import {Ps5Saves} from './Ps5Saves';
import {ElfRow,Ps5Update,type Change,type Elf} from './Ps5Update';
import {TaskState} from './Ps5Tray';
import {addPs5Tasks,endedOf,isOpen,taskOf,usePs5Tasks,type Ps5Task} from './ps5Tasks';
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

function Versions({app,busy,Modal,onRestore,onClose}:{app:Ps5App;busy:boolean;Modal:DeckModal;onRestore:(version:Version)=>void;onClose:()=>void}){
  const [chosen,setChosen]=useState<Version|null>(null);
  const [versions,setVersions]=useState<Version[]>([]);
  const [error,setError]=useState('');
  const fail=(cause:unknown)=>setError((cause as Error).message);
  useEffect(()=>{
    let live=true;
    api<Version[]>('ps5SaveVersions',{id:app.id}).then(value=>{if(live)setVersions(value);}).catch(cause=>{if(live)fail(cause);});
    return()=>{live=false;};
  },[app.id]);
  return <Modal title="Copias guardadas" subtitle={app.name} onClose={onClose}>
    <p className="helper">Están en esta PC. Una copia nueva no reemplaza a las anteriores.</p>
    {chosen&&<div className="deck-message" role="group" aria-label="Confirmar restauración">
      <p><strong>¿Volver a la partida del {when(chosen.created)}?</strong></p>
      <p>Cerrá {app.name} en la PS5. Antes se guarda en esta PC la partida que tiene ahora, y después queda solo la de esta copia.</p>
      {chosen.app?.version&&chosen.app.version!==app.version&&<p>Es de la versión {chosen.app.version} del homebrew y la instalada es {app.version||'desconocida'}. Puede no abrirla.</p>}
      <div className="deck-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={()=>onRestore(chosen)}><Undo2 size={17} aria-hidden="true"/> Restaurar</button>
        <button type="button" className="btn" disabled={busy} onClick={()=>setChosen(null)}>Cancelar</button>
      </div>
    </div>}
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    <ul className="folder-list">{versions.map(version=><li key={version.id}>
      <span>{when(version.created)}<small>{count(version.files,'archivo','archivos')} · {bytes(version.size)}</small></span>
      <button type="button" className="btn" aria-label={'Restaurar la copia del '+when(version.created)} disabled={busy} onClick={()=>{setError('');setChosen(version);}}><Undo2 size={17} aria-hidden="true"/> Restaurar</button>
      <button type="button" className="btn" onClick={()=>void api('revealPs5Save',{id:app.id,version:version.id}).catch(fail)}><FolderOpen size={17} aria-hidden="true"/> Abrir carpeta</button>
    </li>)}</ul>
  </Modal>;
}

function ImportZip({pkg,Modal,onInstall,onClose}:{pkg:Package;Modal:DeckModal;onInstall:(target:string)=>void;onClose:()=>void}){
  const [target,setTarget]=useState(pkg.targets.length===1?pkg.targets[0].id:'');
  const chosen=pkg.targets.find(item=>item.id===target),update=pkg.targets.length>0;
  const label=!update?'Instalar':chosen?.order==='update'?'Instalar versión anterior':chosen?.order==='current'&&chosen.version===pkg.version?'Reinstalar':'Actualizar';
  return <Modal title={update?'Actualizar homebrew':'Instalar homebrew'} subtitle={pkg.filename} onClose={onClose} footer={<>
    <button type="button" className="btn" onClick={onClose}>Cancelar</button>
    <button type="button" className="btn primary" disabled={update&&!chosen} onClick={()=>onInstall(target)}><FileArchive size={17} aria-hidden="true"/> {label}</button>
  </>}>
    <div className="ps5-package"><Icon src={pkg.icon} name={pkg.name}/><div><strong>{pkg.name}</strong><small>{pkg.version||'versión desconocida'} · {count(pkg.files,'archivo','archivos')} · {bytes(pkg.size)}</small></div></div>
    {pkg.targets.length>1&&<fieldset className="ps5-targets"><legend>Hay más de una copia instalada. ¿Cuál querés actualizar?</legend>
      {pkg.targets.map(item=><label key={item.id}><input type="radio" name="ps5-target" checked={item.id===target} onChange={()=>setTarget(item.id)}/> {item.id} · {item.version||'versión desconocida'}</label>)}
    </fieldset>}
    {chosen&&<p>Instalada: <strong>{chosen.version||'desconocida'}</strong>. Nueva: <strong>{pkg.version||'desconocida'}</strong>.</p>}
    {chosen?.order==='update'&&<p className="deck-message error">La versión del .zip es más vieja que la instalada.</p>}
    <p className="helper">{update?'Cerrá el juego en la PS5. Tus partidas, tu configuración y los archivos que agregaste se conservan.'+(chosen?.saves?' Antes se guarda una copia de las partidas en esta PC.':''):'Se instala descomprimido en la PS5, en la carpeta '+pkg.folder+'.'}</p>
  </Modal>;
}

function AppRow({app,task,onCopy,onVersions,onUpdate,onBack}:{app:Ps5App;task?:Ps5Task;onCopy:()=>void;onVersions:()=>void;onUpdate:()=>void;onBack:()=>void}){
  const current=app.backup.state==='current';
  const {release}=app;
  return <li>
    <Icon src={app.icon} name={app.name}/>
    <span><strong>{app.name}</strong><small>{app.id}</small></span>
    <span className="ps5-version"><span>{app.version||'Sin versión'}</span>
      {release?.state==='current'?<small>Al día</small>
        :release?<button type="button" className="link-button" title="Ver los cambios" onClick={onUpdate}>{release.state==='update'?'Actualización: ':'Última publicada: '}{release.latest}</button>
        :<small>{app.repo?'Sin comprobar':'Sin proyecto conocido'}</small>}
    </span>
    <span className="ps5-state">
      {app.saves?<>
        <small>{count(app.saves.files,'archivo','archivos')} · {bytes(app.saves.size)}</small>
        <small>{app.backup.state==='none'?'Sin copia en esta PC':current?'Copia al día':'Cambió desde la última copia'}</small>
      </>:<small>{app.error||'Sin partidas detectadas'}</small>}
    </span>
    <span className="ps5-buttons">
      {app.backup.copies>0&&<button type="button" className="btn" aria-label={'Ver copias de '+app.name} title="Ver copias" onClick={onVersions}><History size={17} aria-hidden="true"/> {number(app.backup.copies)}</button>}
      {task?<TaskState task={task}/>:<>
        {app.previous&&<button type="button" className="btn" aria-label={'Volver a la versión anterior de '+app.name} title="Volver a la versión anterior" onClick={onBack}><Undo2 size={17} aria-hidden="true"/></button>}
        {app.saves&&<button type="button" className="btn" aria-label={'Copiar partidas de '+app.name} disabled={current} onClick={onCopy}><Archive size={17} aria-hidden="true"/> {current?'Al día':'Copiar'}</button>}
        {release?.state==='update'&&<button type="button" className="btn primary" aria-label={'Actualizar '+app.name} onClick={onUpdate}><Download size={17} aria-hidden="true"/> Actualizar</button>}
      </>}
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
  const tasks=usePs5Tasks(),ended=endedOf(tasks);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [versions,setVersions]=useState<Ps5App|null>(null);
  const [pkg,setPkg]=useState<Package|null>(null);
  const [catalog,setCatalog]=useState(false);
  const [change,setChange]=useState<{items:Change[];back:boolean}|null>(null);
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
  // A task ended: what it changed is already known to the program.
  useEffect(()=>{
    if(!ended)return;
    let live=true;
    void (async()=>{
      try{const next=await api<Ps5View>('ps5Status');if(live)setView(next);}catch{return;}
      try{const next=await api<Ps5View>('loadPs5Icons');if(live)setView(next);}catch{/* the initial is shown instead */}
    })();
    return()=>{live=false;};
  },[ended]);

  const refresh=()=>run('refresh',()=>load(setView));
  const connected=(value:Ps5View)=>{setView(value);void refresh();};
  const pick=()=>run('pick',async()=>setPkg(await api<Package|null>('pickPs5Zip')));
  const install=(chosen:Package,target:string)=>{
    setPkg(null);
    addPs5Tasks([{key:'app/'+(target||chosen.folder),name:chosen.name,icon:chosen.icon,verb:target?'Actualizando':'Instalando',cancel:'cancelPs5Offer',versions:true,run:async()=>{
      const reply=await api<{updated:boolean;kept:number}>('installPs5Zip',{token:chosen.token,target});
      return reply.updated?'Actualizado.'+(reply.kept?' Conservamos '+count(reply.kept,'archivo tuyo','archivos tuyos')+'.':''):'Instalado. Va a aparecer en el inicio de la PS5 en unos segundos.';
    }}]);
  };
  const forget=()=>run('forget',async()=>setView(await api<Ps5View>('forgetPs5')));
  const copy=(list:Ps5App[])=>{
    const one=list.length===1?list[0]:null;
    addPs5Tasks([{key:one?'app/'+one.id:'copies',name:one?one.name:'Partidas de '+count(list.length,'homebrew','homebrews'),icon:one?.icon,verb:'Copiando partidas',run:async(show,stopped)=>{
      const failed:string[]=[];let created=0;
      for(const [index,app] of list.entries()){
        if(stopped())break;
        show({detail:one?'No abras el juego en la PS5':number(index+1)+' de '+number(list.length)+' · '+app.name,share:0});
        try{if((await api<{created:boolean}>('backupPs5Saves',{id:app.id})).created)created++;}
        catch(cause){failed.push(app.name+': '+(cause as Error).message);}
      }
      const text=created?count(created,'copia nueva guardada','copias nuevas guardadas')+' en esta PC.':'';
      if(failed.length)throw Error([text,...failed].filter(Boolean).join(' '));
      return text||'Las partidas son iguales a la última copia.';
    }}]);
  };
  const restore=(app:Ps5App,version:Version)=>{
    setVersions(null);
    addPs5Tasks([{key:'app/'+app.id,name:app.name,icon:app.icon,verb:'Restaurando la partida de',run:async()=>{
      const reply=await api<Restored>('restorePs5Save',{id:app.id,version:version.id});
      return reply.changed?'La partida del '+when(version.created)+' ya está en la PS5.'+(reply.created?' La que estaba quedó guardada acá.':''):'La PS5 ya tenía esa partida.';
    }}]);
  };
  const checkUpdates=()=>run('updates',async()=>{
    const next=await api<Ps5View>('checkPs5Updates');
    setView(next);
    const found=(next.apps?.filter(app=>app.release?.state==='update').length||0)+(next.elves?.filter(elf=>elf.state==='update').length||0);
    if(next.failed)setError('No se pudieron consultar '+count(next.failed,'proyecto','proyectos')+'. '+'Revisá tu conexión y probá otra vez.');
    if(found||!next.failed)setNotice(found?count(found,'actualización disponible.','actualizaciones disponibles.'):'No encontramos versiones más nuevas.');
  });

  const apply=()=>{
    if(!change)return;
    const {items,back}=change;
    setChange(null);
    addPs5Tasks(items.map(item=>({key:item.key,name:item.name,icon:item.icon,verb:back?'Volviendo a la versión anterior de':'Actualizando',versions:true,...!back&&{cancel:'cancelPs5Offer'},run:async()=>{
      await api(back?'goBackPs5':'updatePs5',{key:item.key});
      return back?'Volvió a la versión anterior.':'Actualizado'+(item.to?' a '+item.to:'')+'.'+(item.key.startsWith('elf/')?' Se usa la próxima vez que lo cargues.':'');
    }})));
  };

  const apps=view?.apps||[],elves=view?.elves||[];
  const withSaves=apps.filter(app=>app.saves);
  const updates=apps.filter(app=>app.release?.state==='update');
  const newElves=elves.filter(elf=>elf.state==='update');
  const news=[...updates.map(changeOf),...newElves.map(changeOfElf)];
  const waiting=news.filter(item=>!taskOf(tasks,item.key));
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
        <button type="button" className="btn" disabled={Boolean(busy)||tasks.some(isOpen)} onClick={()=>{if(window.confirm('¿Quitar la PS5 de Deckstop? Las copias guardadas no se borran.'))void forget();}}><Unplug size={17} aria-hidden="true"/> Quitar</button>
      </div>}
    </header>
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    {notice&&<p className="deck-message" role="status">{notice}</p>}
    {view?.address&&<Ps5Sites key={view.address}/>}
    {view?.apps&&<Ps5Games apps={view.apps} Modal={Modal} disabled={Boolean(busy)} onBusy={value=>{setBusy(value?'games':'');if(!value)setSearched(true);}}/>}
    {!view?!error&&<p className="helper" role="status">Cargando…</p>:!view.address?<ConnectPs5 onConnected={connected}/>:view.apps&&
    <section className="deck-panel panel" aria-labelledby="ps5-apps-heading">
      <div className="deck-panel-head">
        <div><h2 id="ps5-apps-heading">Homebrews</h2><p>{view.checked?'Última consulta de actualizaciones: '+when(view.checked):'Sus partidas son las mismas para todos los usuarios de la PS5.'}</p></div>
        <div className="deck-actions">
          <button type="button" className="btn" onClick={()=>setCatalog(true)}><Download size={17} aria-hidden="true"/> Catálogo</button>
          <button type="button" className="btn" disabled={busy==='pick'} onClick={()=>void pick()}><FileArchive size={17} aria-hidden="true"/> Importar .zip</button>
          <button type="button" className="btn" disabled={Boolean(busy)||!apps.length&&!elves.length} onClick={()=>void checkUpdates()}>{busy==='updates'?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>} Buscar actualizaciones</button>
          <button type="button" className="btn primary" disabled={!pending.length||Boolean(taskOf(tasks,'copies'))} onClick={()=>copy(pending)}><Archive size={17} aria-hidden="true"/> {pending.length?'Copiar partidas ('+number(pending.length)+')':withSaves.length?'Partidas al día':'Copiar partidas'}</button>
        </div>
      </div>
      <div className="tabs" role="group" aria-label="Filtrar homebrews">
        {tabs.map(([id,label,total])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label} · {number(total)}</button>)}
      </div>
      {filter==='updates'&&waiting.length>1&&<div className="deck-actions"><button type="button" className="btn primary" onClick={()=>setChange({items:waiting,back:false})}><Download size={17} aria-hidden="true"/> Actualizar todo ({number(waiting.length)})</button></div>}
      {!shown.length&&!shownElves.length?<p className="deck-empty">{nothing}</p>:
      <ul className="folder-list ps5-list">{shown.map(app=><AppRow key={app.id} app={app} task={taskOf(tasks,'app/'+app.id)} onCopy={()=>copy([app])} onVersions={()=>setVersions(app)}
        onUpdate={()=>setChange({items:[changeOf(app)],back:false})} onBack={()=>setChange({items:[changeOf(app)],back:true})}/>)}
        {shownElves.map(elf=><ElfRow key={elf.key} elf={elf} task={taskOf(tasks,'elf/'+elf.key)} onUpdate={()=>setChange({items:[changeOfElf(elf)],back:false})} onBack={()=>setChange({items:[changeOfElf(elf)],back:true})}/>)}</ul>}
    </section>}
    {view?.apps&&<Ps5Saves Modal={Modal} ready={searched} disabled={Boolean(busy)} onBusy={value=>setBusy(value?'user-saves':'')}/>}
    {pkg&&<ImportZip key={pkg.token} pkg={pkg} Modal={Modal} onInstall={target=>install(pkg,target)} onClose={()=>setPkg(null)}/>}
    {change&&<Ps5Update items={change.items} back={change.back} task={change.items.length===1?taskOf(tasks,change.items[0].key):undefined} Modal={Modal} onConfirm={apply} onClose={()=>setChange(null)}/>}
    {catalog&&<Ps5Catalog Modal={Modal} onClose={()=>setCatalog(false)}/>}
    {versions&&<Versions app={versions} busy={Boolean(taskOf(tasks,'app/'+versions.id))} Modal={Modal} onRestore={version=>restore(versions,version)} onClose={()=>setVersions(null)}/>}
  </div>;
}
