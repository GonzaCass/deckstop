import {useEffect,useState} from 'react';
import {ArrowDownToLine,ArrowLeft,ArrowLeftRight,ArrowRight,Folder,FolderOpen,Link2,RefreshCw,Settings2,Unlink2} from 'lucide-react';
import {api,bytes} from './api';
import type {DeckDevice,DeckModal,DeckSide} from './DeckLink';

type FolderMap=Record<string,string>;
type Row={name:string;kind:'save'|'config';size:number};
type Editor={file:string;text:string;etag:string};
type Browse={path:string;children:string[];total:number};
type Transfer={updated:number;sent?:number;received?:number};

const rootNames:FolderMap={
  home:'Carpeta personal',config:'Configuraciones de SteamOS',data:'Datos de aplicaciones',
  steam:'Steam · steamapps','steam-saves':'Steam · datos de usuario',media:'Tarjetas SD',mounts:'Unidades montadas',
};

export type DeckLocation={root:string;path:string;label:string};
export function RemoteFolderPicker({name,Modal,onClose,onPick,buttonLabel="Usar esta carpeta"}:{name:string;Modal:DeckModal;onClose:()=>void;onPick:(selection:DeckLocation)=>Promise<void>|void;buttonLabel?:string}){
  const [roots,setRoots]=useState<string[]>([]);
  const [root,setRoot]=useState('');
  const [segments,setSegments]=useState<string[]>([]);
  const [contents,setContents]=useState<Browse|null>(null);
  const [offset,setOffset]=useState(0);
  const [pending,setPending]=useState(true);
  const [error,setError]=useState('');

  async function browse(scope:string,parts:string[],nextOffset=0){
    setPending(true);setError('');
    try{
      const value=await api<Browse>('deckWorkspace',{action:'browse',root:scope,path:parts.join('/'),offset:nextOffset});
      setRoot(scope);setSegments(parts);setOffset(nextOffset);setContents(value);
    }catch(cause){setError((cause as Error).message);}
    finally{setPending(false);}
  }
  useEffect(()=>{
    void api<{roots:string[]}>('deckWorkspace',{action:'folders'}).then(value=>{
      setRoots(value.roots);
      if(value.roots.length)void browse(value.roots[0],[]);
      else setPending(false);
    }).catch(cause=>{setError((cause as Error).message);setPending(false);});
  },[]);
  async function register(){
    setPending(true);setError('');
    try{
      if(contents)await onPick({root,path:segments.join('/'),label:contents.path});
      onClose();
    }catch(cause){setError((cause as Error).message);}
    finally{setPending(false);}
  }
  return <Modal title="Elegir carpeta en Steam Deck" subtitle={name} onClose={onClose}>
    <label className="field">Ubicación
      <select value={root} disabled={pending} onChange={event=>void browse(event.target.value,[])}>
        {roots.map(key=><option key={key} value={key}>{rootNames[key]||key}</option>)}
      </select>
    </label>
    {contents&&<>
      <p className="deck-location"><FolderOpen size={17} aria-hidden="true"/><span>{contents.path}</span></p>
      <ul className="deck-directories">
        {segments.length>0&&<li><button type="button" disabled={pending} onClick={()=>void browse(root,segments.slice(0,-1))}><ArrowLeft size={17} aria-hidden="true"/> Subir un nivel</button></li>}
        {contents.children.map(child=><li key={child}><button type="button" disabled={pending} onClick={()=>void browse(root,[...segments,child])}><Folder size={17} aria-hidden="true"/> {child}</button></li>)}
      </ul>
      {contents.total>100&&<div className="deck-actions">
        <button type="button" className="btn" disabled={pending||offset===0} onClick={()=>void browse(root,segments,offset-100)}>Anterior</button>
        <button type="button" className="btn" disabled={pending||offset+100>=contents.total} onClick={()=>void browse(root,segments,offset+100)}>Siguiente</button>
      </div>}
    </>}
    {error&&<p role="alert" className="deck-message error">{error}</p>}
    {pending&&<p role="status" className="helper">Consultando Steam Deck…</p>}
    <button type="button" className="btn primary" disabled={pending||segments.length===0} onClick={()=>void register()}>{buttonLabel}</button>
  </Modal>;
}

export function DeckFiles({side,kind,localFolders,labels,device,Modal,refresh}:{
  side:DeckSide;kind:'save'|'config';localFolders:FolderMap;labels:FolderMap;device:DeckDevice;Modal:DeckModal;refresh:()=>Promise<void>;
}){
  const [active,setActive]=useState('');
  const [rows,setRows]=useState<Row[]|null>(null);
  const [name,setName]=useState('');
  const [remotePicker,setRemotePicker]=useState('');
  const [editor,setEditor]=useState<Editor|null>(null);
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const here=side==='pc'?'Esta PC':'Steam Deck';
  const remoteFolders=Object.fromEntries(device.folders.map(key=>[key,device.folderPaths[key]||'']));
  const own=side==='pc'?localFolders:remoteFolders;
  const other=side==='pc'?remoteFolders:localFolders;
  const target=side==='pc'?'Steam Deck':'esta PC';
  const available=side==='pc'||device.online;
  const canRegister=side==='pc'||(device.online&&device.workspace);
  const validName=/^[a-z0-9][a-z0-9_-]{0,59}$/i.test(name.trim());
  const linked=Object.hasOwn(other,active);
  const files=rows?.filter(entry=>entry.kind===kind)||[];
  const ordered=Object.keys(own).sort((a,b)=>a.localeCompare(b,'es'));
  const pending=Object.keys(other).filter(key=>!Object.hasOwn(own,key)).sort((a,b)=>a.localeCompare(b,'es'));

  async function run(task:string,work:()=>Promise<void>){
    setBusy(task);setError('');setNotice('');
    try{await work();}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }
  async function readFolder(folder:string){
    setRows(await api<Row[]>('inspectDeckFolder',{side,folder}));
  }
  function openFolder(folder:string){
    setActive(folder);setRows(null);
    void run('read',()=>readFolder(folder));
  }
  function addFolder(alias:string){
    if(side==='deck'){setError('');setRemotePicker(alias);return;}
    void run('add',async()=>{
      const value=await api<FolderMap|null>('addSyncFolder',{name:alias});
      if(value){await refresh();setName('');setNotice('Carpeta vinculada en esta PC.');}
    });
  }
  function forget(folder:string){
    if(!window.confirm('¿Desvincular '+(labels[folder]||folder)+' de '+here+'? Se conservan sus archivos.'))return;
    void run('forget',async()=>{
      if(side==='pc')await api('removeSyncFolder',{name:folder});
      else await api('deckWorkspace',{action:'forget',folder});
      if(active===folder){setActive('');setRows(null);}
      await refresh();setNotice('Carpeta desvinculada de '+here+'.');
    });
  }
  function sync(file?:string){
    const direction=file?(side==='pc'?'send':'receive'):'merge';
    if(file&&!window.confirm('¿Copiar '+file+' a '+target+'? Si ya existe, se guarda un respaldo.'))return;
    void run('sync',async()=>{
      const result=await api<Transfer>('syncDeck',{kind:'folder',direction,folder:active,file});
      await readFolder(active);
      setNotice(file?'Archivo copiado a '+target+'.':result.updated?'Cambios sincronizados. A esta PC: '+result.received+' · A Steam Deck: '+result.sent+'.':'La carpeta está al día en ambos equipos.');
    });
  }
  function edit(file:string){
    void run('edit',async()=>setEditor({file,...await api<Omit<Editor,'file'>>('deckConfigRead',{side,folder:active,file})}));
  }
  function save(){
    if(!editor)return;
    void run('save',async()=>{
      await api('deckConfigSave',{...editor,side,folder:active});
      setEditor(null);
      await readFolder(active);
      setNotice('Ajustes guardados en '+here+'. Se creó un respaldo.');
    });
  }
  function copy(file:string){
    void run('copy',async()=>{
      const result=await api<string|null>('deckFileCopy',{side,folder:active,file});
      if(result)setNotice('Copia guardada en esta PC · '+result);
    });
  }

  return <section className="deck-panel panel" aria-labelledby="deck-data-heading">
    <div className="deck-panel-head">
      <div><h2 id="deck-data-heading">{kind==='save'?'Partidas guardadas':'Ajustes de juegos y emuladores'}</h2>
      <p>{kind==='save'?'Buscá partidas en las carpetas vinculadas a '+here+'.':'Editá archivos de texto en '+here+' con respaldo de la versión anterior.'}</p></div>
      <span className="deck-count">{here}</span>
    </div>
    {(!available||side==='deck'&&!device.workspace)&&<p className="deck-message">{device.online?'Actualizá Deck Library para elegir carpetas en la consola.':'Conectá Deck Library para consultar las carpetas de Steam Deck.'}</p>}
    <form className="deck-register" onSubmit={event=>{event.preventDefault();if(validName&&canRegister&&!busy)addFolder(name.trim());}}>
      <label className="field">Nombre de la carpeta vinculada<input value={name} onChange={event=>setName(event.target.value)} placeholder="ej. zelda" maxLength={60}/></label>
      <button className="btn deck-primary" disabled={!canRegister||!validName||Boolean(busy)}><Link2 size={17} aria-hidden="true"/> Elegir carpeta</button>
      <p className="helper">Usá el mismo nombre en ambos equipos para sincronizar.</p>
    </form>
    {ordered.length>0?<div className="deck-folder-list" aria-label={'Carpetas de '+here}>
      {ordered.map(folder=><button type="button" key={folder} className="deck-folder-tile" aria-pressed={active===folder} disabled={!available||Boolean(busy)} onClick={()=>openFolder(folder)}>
        <Folder size={20} aria-hidden="true"/><span><strong>{labels[folder]||folder}</strong><small>{Object.hasOwn(other,folder)?'En ambos equipos':'Solo en '+here}</small></span>
      </button>)}
    </div>:<p className="deck-empty">Todavía no hay carpetas vinculadas en {here}.</p>}
    {pending.length>0&&<details className="deck-pending">
      <summary>Carpetas disponibles en {target} para vincular ({pending.length})</summary>
      <div className="deck-actions">{pending.map(folder=><button type="button" key={folder} className="btn" disabled={!canRegister||Boolean(busy)} onClick={()=>addFolder(folder)}><Link2 size={16} aria-hidden="true"/> Vincular {labels[folder]||folder}</button>)}</div>
    </details>}
    {busy&&<p className="helper" role="status">{busy==='sync'?'Sincronizando archivos…':'Procesando…'}</p>}
    {error&&!editor&&<p className="deck-message error" role="alert">{error}</p>}
    {notice&&<p className="deck-message" role="status">{notice}</p>}
    {active&&Object.hasOwn(own,active)&&<div className="deck-active-folder">
      <div className="deck-panel-head">
        <div><h3>{labels[active]||active}</h3><p className="deck-location">{own[active]}</p></div>
        <div className="deck-actions">
          <button type="button" className="btn deck-primary" disabled={!linked||!device.online||Boolean(busy)} onClick={()=>sync()}><ArrowLeftRight size={17} aria-hidden="true"/> Sincronizar cambios</button>
          <button type="button" className="btn" disabled={Boolean(busy)||!available} onClick={()=>openFolder(active)}><RefreshCw size={17} aria-hidden="true"/> Actualizar</button>
          {side==='pc'&&<button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>void run('open',async()=>{const message=await api<string>('revealSyncFolder',{folder:active});if(message)throw Error(message);})}><FolderOpen size={16} aria-hidden="true"/> Abrir carpeta</button>}
          <button type="button" className="btn" disabled={!canRegister||Boolean(busy)} onClick={()=>forget(active)}><Unlink2 size={16} aria-hidden="true"/> Desvincular</button>
        </div>
      </div>
      {rows&&files.length===0&&<p className="deck-empty">{kind==='save'?'No hay partidas admitidas en esta carpeta.':'No hay archivos de configuración compatibles en esta carpeta.'}</p>}
      {files.length>0&&<ul className="deck-games-list deck-file-list">
        {files.map(entry=><li key={entry.name}>
          <div className="deck-game-data"><span className="deck-game-icon" data-kind={kind} aria-hidden="true">{kind==='config'?<Settings2 size={18}/>:<Folder size={18}/>}</span><div><strong>{entry.name}</strong><small>{bytes(entry.size)}</small></div></div>
          <div className="deck-actions">
            {kind==='config'&&<button type="button" className="btn" disabled={Boolean(busy)||!available} aria-label={'Editar '+entry.name} onClick={()=>edit(entry.name)}>Editar</button>}
            {side==='deck'&&<button type="button" className="btn" disabled={Boolean(busy)||!available} aria-label={'Guardar copia de '+entry.name+' en esta PC'} onClick={()=>copy(entry.name)}><ArrowDownToLine size={16} aria-hidden="true"/> Guardar copia</button>}
            {linked&&device.online&&<button type="button" className="btn deck-primary" disabled={Boolean(busy)} aria-label={'Copiar '+entry.name+' a '+target} onClick={()=>sync(entry.name)}><ArrowRight size={16} aria-hidden="true"/> A {target}</button>}
          </div>
        </li>)}
      </ul>}
    </div>}
    {remotePicker&&<RemoteFolderPicker name={remotePicker} Modal={Modal} onClose={()=>setRemotePicker('')} buttonLabel="Vincular esta carpeta" onPick={async location=>{await api("deckWorkspace",{action:"register",...location,folder:remotePicker});await refresh();setName('');setNotice('Carpeta vinculada en Steam Deck.');}}/>}
    {editor&&<Modal title={'Editar ajustes · '+here} subtitle={editor.file} onClose={()=>{setEditor(null);setError('');}} wide>
      <form onSubmit={event=>{event.preventDefault();if(!busy)save();}}>
        <label className="field">Contenido del archivo<textarea className="deck-config-text" spellCheck={false} value={editor.text} onChange={event=>setEditor({...editor,text:event.target.value})}/></label>
        {error&&<p className="deck-message error" role="alert">{error}</p>}
        <button className="btn primary" disabled={Boolean(busy)}>Guardar con respaldo</button>
      </form>
    </Modal>}
  </section>;
}
