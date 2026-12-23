import {useCallback,useEffect,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {ArrowLeftRight,ArrowRight,FolderDown,FolderUp,Gamepad2,Layers,Link2,LoaderCircle,Save,Search,Send,Settings2,SlidersHorizontal,Unplug} from 'lucide-react';
import {api,number} from './api';
import {DeckGames} from './DeckGames';
import {DeckFiles} from './DeckFiles';
import {DeckMirrorSync} from './DeckMirrorSync';
import {DeckSend} from './DeckSend';
import type {GameToDeck} from './SendGameDialog';

export type DeckSide='pc'|'deck';
export type DeckEntry={id:string;name:string;platform:string;kind:string;favorite?:boolean;art?:string;playable?:boolean};
export type DeckStorageVolume={id:string;label:string;kind:string;mount:string;total_bytes:number;used_bytes:number;free_bytes:number;reserve_bytes:number;usable_bytes:number;used_percent:number;low_space:boolean};
export type DeckEcosystem={os:string;sync_root:string;emudeck:{installed:boolean;root:string;roms:string;bios:string;saves:string};esde:{installed:boolean;root:string;theme:string};storage:DeckStorageVolume[];categories:Array<{id:string;label:string;path:string;origin:string;files:number;bytes:number}>;advanced_roots:Array<{id:string;label:string;path:string}>};
export type DeckDevice={address:string|null;online:boolean;catalog:DeckEntry[];result:string;offset:number;query:string;total:number;libraryTotal:number;console:string;consoles:string[];
  received:string[];folders:string[];folderPaths:Record<string,string>;folderLabels:Record<string,string>;workspace:boolean;gameTransfer?:boolean;mirrorSync?:boolean;storage?:DeckStorageVolume[];ecosystem?:DeckEcosystem|null};
export type DeckModal=ComponentType<{title:string;subtitle?:string;onClose:()=>void;children:ReactNode;footer?:ReactNode;wide?:boolean}>;
type Transfer={folder:string;files:number;skipped:number};
const empty:DeckDevice={address:null,online:false,catalog:[],result:'',offset:0,query:'',total:0,libraryTotal:0,console:'',consoles:[],received:[],folders:[],folderPaths:{},folderLabels:{},workspace:false,mirrorSync:false,storage:[],ecosystem:null};
const views=[
  ['send','Enviar juegos',Send],
  ['games','Juegos en la Deck',Gamepad2],
  ['more','Más opciones',SlidersHorizontal],
] as const;
const extras=[
  ['saves','Partidas',Save,'Mantené iguales las partidas guardadas en los dos equipos.'],
  ['settings','Configuraciones',Settings2,'Editá los ajustes de tus emuladores.'],
  ['transfers','Copiar una carpeta',ArrowLeftRight,'Mandá cualquier carpeta de la PC.'],
  ['mirror','Copiar toda la colección',Layers,'Repetí en la Deck las carpetas de tu biblioteca.'],
] as const;
type Extra=typeof extras[number][0];
type View=typeof views[number][0];
const count=(value:number,singular:string,plural:string)=>number(value)+' '+(value===1?singular:plural);

export function useDeckLink(){
  const [device,setDevice]=useState<DeckDevice>(empty);
  const refresh=useCallback(async()=>setDevice(await api<DeckDevice>('deckLinkStatus')),[]);
  useEffect(()=>{
    const update=()=>void refresh().catch(()=>{});
    update();
    const timer=window.setInterval(update,2000);
    return()=>window.clearInterval(timer);
  },[refresh]);
  return [device,setDevice,refresh] as const;
}

export function GameSyncChoice({portId,fileId}:{portId?:string;fileId?:string}){
  const [folders,setFolders]=useState<Record<string,string>>({});
  const [labels,setLabels]=useState<Record<string,string>>({});
  const [folder,setFolder]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  useEffect(()=>{
    let live=true;
    Promise.all([api<Record<string,string>>('syncFolders'),api<string>('gameSyncFolder',{portId,fileId}),api<Record<string,string>>('syncFolderLabels')])
      .then(([entries,current,names])=>{if(live){setFolders(entries);setFolder(current);setLabels(names);}})
      .catch(cause=>{if(live)setError((cause as Error).message);})
      .finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  },[portId,fileId]);
  async function choose(next:string){
    setBusy(true);setError('');
    try{setFolder(await api<string>('setGameSyncFolder',{portId,fileId,folder:next}));}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="detail-section">
    <label className="field">Partidas con Steam Deck
      <select value={folder} disabled={busy||Object.keys(folders).length===0} onChange={e=>void choose(e.target.value)}>
        <option value="">Sin sincronización al jugar</option>
        {Object.keys(folders).sort().map(name=><option key={name} value={name}>{labels[name]||name}</option>)}
      </select>
    </label>
    <p className="helper">{Object.keys(folders).length?'Deckstop sincroniza esta carpeta antes de iniciar el juego.':'Primero vinculá una carpeta en Steam Deck → Más opciones → Partidas.'}</p>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

function PairDeck({onPaired}:{onPaired:(device:DeckDevice)=>void}){
  const [address,setAddress]=useState('');
  const [code,setCode]=useState('');
  const [found,setFound]=useState<string[]|null>(null);
  const [busy,setBusy]=useState<''|'find'|'pair'>('');
  const [error,setError]=useState('');
  async function find(){
    setBusy('find');setError('');setFound(null);
    try{const list=await api<string[]>('findDeck');setFound(list);if(list.length)setAddress(list[0]);}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }
  async function pair(){
    setBusy('pair');setError('');
    try{onPaired(await api<DeckDevice>('pairDeck',{address,code}));}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }
  return <section className="panel deck-pair" aria-labelledby="deck-pair-heading">
    <div>
      <h2 id="deck-pair-heading">Conectá tu Steam Deck</h2>
      <p><strong>Es opcional.</strong> Podés usar Deckstop en esta PC sin tener una Steam Deck.</p>
      <p>Se hace una sola vez. Los dos equipos tienen que estar en la misma red Wi‑Fi o por cable.</p>
      <ol className="deck-steps">
        <li>En la Steam Deck, abrí <strong>Deck Library</strong>. <button type="button" className="link-button" onClick={()=>void api('external',{url:'https://github.com/GonzaCass/deck-library/releases/latest'})}>¿No la tenés? Descargala</button></li>
        <li>Entrá en <strong>Pasar desde la PC</strong> y tocá <strong>Generar código</strong>.</li>
        <li>Copiá acá la dirección y el código que aparecen en su pantalla.</li>
      </ol>
    </div>
    <form onSubmit={event=>{event.preventDefault();if(address&&code&&!busy)void pair();}}>
      <label className="field">Dirección
        <span className="input-action"><input value={address} onChange={event=>setAddress(event.target.value.trim())} placeholder="192.168.1.20:38241" autoComplete="off" spellCheck={false}/>
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>void find()}>{busy==='find'?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>} {busy==='find'?'Buscando…':'Buscar'}</button></span>
      </label>
      {found&&<p className="helper" role="status">{!found.length?'No la encontramos. Revisá que Deck Library esté mostrando el código y escribí la dirección a mano.':found.length===1?'Encontramos una Steam Deck. Ahora escribí el código.':'Encontramos varias. Elegí la dirección que muestra tu Deck.'}</p>}
      {found&&found.length>1&&<div className="deck-actions">{found.map(item=><button key={item} type="button" className="btn" aria-pressed={item===address} onClick={()=>setAddress(item)}>{item}</button>)}</div>}
      <label className="field">Código<input className="mono" value={code} onChange={event=>setCode(event.target.value.trim())} placeholder="0123456789abcdef-0123456789ab" autoComplete="off" spellCheck={false}/></label>
      {error&&<p className="deck-message error" role="alert">{error}</p>}
      <button className="btn primary" disabled={Boolean(busy)||!address||!code}><Link2 size={17} aria-hidden="true"/> {busy==='pair'?'Conectando…':'Conectar'}</button>
    </form>
  </section>;
}

export function DeckLinkPanel({Modal,onOptions,onAddFolder}:{Modal:DeckModal;onOptions:(game:GameToDeck)=>void;onAddFolder:()=>void}){
  const [device,setDevice,refreshDevice]=useDeckLink();
  const [side,setSide]=useState<DeckSide>('deck');
  const [extra,setExtra]=useState<Extra|null>(null);
  const [ready,setReady]=useState(false);
  const [view,setView]=useState<View>('send');
  const [folders,setFolders]=useState<Record<string,string>>({});
  const [folderLabels,setFolderLabels]=useState<Record<string,string>>({});
  const [connection,setConnection]=useState(false);
  const [address,setAddress]=useState('');
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const refresh=useCallback(async()=>{
    setFolders(await api<Record<string,string>>('syncFolders'));
    setFolderLabels(await api<Record<string,string>>('syncFolderLabels'));
    await refreshDevice();
  },[refreshDevice]);
  useEffect(()=>{void refresh().catch(cause=>setError((cause as Error).message)).finally(()=>setReady(true));},[refresh]);

  async function connect(method:string){
    setBusy(method);setError('');
    try{
      setDevice(await api<DeckDevice>(method,{address}));
      setAddress('');setConnection(false);setNotice('');
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }
  async function sendFolder(){
    setBusy('sendDeckFolder');setError('');setNotice('');
    try{
      const result=await api<Transfer|null>('sendDeckFolder');
      if(result)setNotice(count(result.files,'archivo recibido','archivos recibidos')+' en '+result.folder+'.'+(result.skipped?' Entradas omitidas: '+result.skipped+'.':''));
      await refreshDevice();
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }

  const update=()=>void refreshDevice().catch(()=>{});
  const current=extras.find(([id])=>id===extra);
  return <div className="deck-page" data-device="deck">
    <header className="page-head deck-title">
      <div><h1>Steam Deck</h1>{device.address&&<p className="deck-state" data-online={device.online}><span className="deck-status-dot"/> {device.online?'Conectada · '+count(device.libraryTotal,'juego','juegos'):'Sin conexión. Prendela y abrí Deck Library.'}</p>}</div>
    </header>
    {!ready?<p className="helper" role="status">Buscando tu Steam Deck…</p>:!device.address?<PairDeck onPaired={value=>{setDevice(value);setView('send');}}/>:<>
    <nav aria-label="Secciones de Steam Deck" className="deck-tabs">
      {views.map(([item,label,Icon])=><button key={item} type="button" data-section={item} aria-current={item===view?'page':undefined} onClick={()=>{setView(item);setExtra(null);}}><Icon size={19} aria-hidden="true"/> {label}</button>)}
    </nav>
    {view==='send'&&<DeckSend online={device.online} capable={device.gameTransfer!==false} onOptions={onOptions} onSent={update} onAddFolder={onAddFolder}/>}
    {view==='games'&&<DeckGames device={device} Modal={Modal} onRefresh={update}/>}
    {view==='more'&&!extra&&<div className="tools-grid">
      {extras.map(([id,label,Icon,description])=><button key={id} type="button" onClick={()=>{setSide('deck');setExtra(id);}}><span className="shelf-icon"><Icon size={21} aria-hidden="true"/></span><span><strong>{label}</strong><small>{description}</small></span><ArrowRight size={17} aria-hidden="true"/></button>)}
      <button type="button" onClick={()=>{setError('');setConnection(true);}}><span className="shelf-icon"><Link2 size={21} aria-hidden="true"/></span><span><strong>Conexión</strong><small>Cambiá la dirección o desvinculá la Steam Deck.</small></span><ArrowRight size={17} aria-hidden="true"/></button>
    </div>}
    {view==='more'&&current&&<div className="deck-extra-head"><button type="button" className="breadcrumb" onClick={()=>setExtra(null)}>← Más opciones</button>
      {(extra==='saves'||extra==='settings')&&<div className="tabs" aria-label="Equipo">{([['deck','Steam Deck'],['pc','Esta PC']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={side===id} onClick={()=>setSide(id)}>{label}</button>)}</div>}</div>}
    {view==='more'&&extra==='mirror'&&<DeckMirrorSync device={device} onRefresh={update}/>}
    {view==='more'&&(extra==='saves'||extra==='settings')&&<DeckFiles key={side+extra} side={side} kind={extra==='saves'?'save':'config'} localFolders={folders} labels={{...device.folderLabels,...folderLabels}} device={device} Modal={Modal} refresh={refresh}/>}
    {view==='more'&&extra==='transfers'&&<section className="deck-panel panel" aria-labelledby="deck-transfer-heading">
      <div className="deck-panel-head">
        <div><h2 id="deck-transfer-heading">Copiar una carpeta</h2><p>Se copia con todas sus subcarpetas, por la red local.</p></div>
      </div>
      <div className="deck-transfer-route" aria-label="Desde esta PC hacia Steam Deck">
        <div data-device="pc"><FolderUp size={23} aria-hidden="true"/><span><strong>Esta PC</strong><small>Origen</small></span></div>
        <ArrowRight size={21} aria-hidden="true"/>
        <div data-device="deck"><FolderDown size={23} aria-hidden="true"/><span><strong>Steam Deck</strong><small>Carpetas recibidas</small></span></div>
      </div>
      <div className="deck-actions">
        <button type="button" className="btn deck-primary" disabled={!device.online||Boolean(busy)} onClick={()=>void sendFolder()}><FolderUp size={18} aria-hidden="true"/> Elegir carpeta en esta PC</button>
        {busy==='sendDeckFolder'&&<button type="button" className="btn" onClick={()=>void api('cancelDeckFolder').catch(()=>{})}>Cancelar envío</button>}
      </div>
      {error&&!connection&&<p role="alert" className="deck-message error">{error}</p>}
      {notice&&<p className="deck-message" role="status">{notice}</p>}
      {busy==='sendDeckFolder'&&<p className="helper" role="status">Preparando o enviando la carpeta…</p>}
      <h3>Carpetas recibidas en Steam Deck</h3>
      {device.received.length?<ul className="deck-uploads">{device.received.map(item=><li key={item}><FolderDown size={17} aria-hidden="true"/> {item}</li>)}</ul>:<p className="helper">{device.online?'Todavía no hay carpetas recibidas.':'Conectá la Steam Deck para ver las carpetas recibidas.'}</p>}
    </section>}
    </>}
    {connection&&<Modal title="Conexión con Steam Deck" subtitle={device.address||'Conexión en la red local'} onClose={()=>{setConnection(false);setError('');}}>
      <form onSubmit={event=>{event.preventDefault();if(address&&!busy)void connect('changeDeckAddress');}}>
        <label className="field">Dirección de Steam Deck<input autoFocus value={address} onChange={event=>setAddress(event.target.value.trim())} placeholder={device.address||'192.168.1.20:38241'} autoComplete="off"/></label>
        {error&&<p className="deck-message error" role="alert">{error}</p>}
        <div className="deck-actions">
          <button className="btn primary" disabled={Boolean(busy)||!address}>Guardar dirección</button>
          {device.address&&<button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>{if(window.confirm('¿Quitar el vínculo con Steam Deck?'))void connect('forgetDeck');}}><Unplug size={17} aria-hidden="true"/> Quitar vínculo</button>}
        </div>
      </form>
    </Modal>}
  </div>;
}
