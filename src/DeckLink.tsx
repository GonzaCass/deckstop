import {useCallback,useEffect,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {ArrowLeftRight,ArrowRight,FolderDown,FolderUp,Gamepad2,HardDrive,Layers,Link2,Monitor,Save,Settings2,Unplug} from 'lucide-react';
import {api,number} from './api';
import {DeckGames} from './DeckGames';
import {DeckFiles} from './DeckFiles';
import {DeckMirrorSync} from './DeckMirrorSync';

export type DeckSide='pc'|'deck';
export type DeckEntry={id:string;name:string;platform:string;kind:string;favorite?:boolean;art?:string;playable?:boolean};
export type DeckStorageVolume={id:string;label:string;kind:string;mount:string;total_bytes:number;used_bytes:number;free_bytes:number;reserve_bytes:number;usable_bytes:number;used_percent:number;low_space:boolean};
export type DeckEcosystem={os:string;sync_root:string;emudeck:{installed:boolean;root:string;roms:string;bios:string;saves:string};esde:{installed:boolean;root:string;theme:string};storage:DeckStorageVolume[];categories:Array<{id:string;label:string;path:string;origin:string;files:number;bytes:number}>;advanced_roots:Array<{id:string;label:string;path:string}>};
export type DeckDevice={address:string|null;online:boolean;catalog:DeckEntry[];result:string;offset:number;query:string;total:number;libraryTotal:number;console:string;consoles:string[];
  received:string[];folders:string[];folderPaths:Record<string,string>;folderLabels:Record<string,string>;workspace:boolean;mirrorSync?:boolean;storage?:DeckStorageVolume[];ecosystem?:DeckEcosystem|null};
export type DeckModal=ComponentType<{title:string;subtitle?:string;onClose:()=>void;children:ReactNode;footer?:ReactNode;wide?:boolean}>;
type Transfer={folder:string;files:number;skipped:number};
const empty:DeckDevice={address:null,online:false,catalog:[],result:'',offset:0,query:'',total:0,libraryTotal:0,console:'',consoles:[],received:[],folders:[],folderPaths:{},folderLabels:{},workspace:false,mirrorSync:false,storage:[],ecosystem:null};
const views=[
  ['sync','Sincronizar',Layers],
  ['games','Juegos',Gamepad2],
  ['saves','Partidas',Save],
  ['settings','Ajustes',Settings2],
  ['transfers','Carpetas rápidas',ArrowLeftRight],
] as const;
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
    <p className="helper">{Object.keys(folders).length?'Deckstop sincroniza esta carpeta antes de iniciar el juego.':'Registrá primero una carpeta en la sección Steam Deck.'}</p>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

export function DeckLinkPanel({Modal,localRoot='',localGames,onOpen,onPlay,onSend}:{
  Modal:DeckModal;localRoot?:string;localGames?:number;onOpen:(entry:DeckEntry)=>void;onPlay:(entry:DeckEntry)=>void;onSend:(entry:DeckEntry)=>void;
}){
  const [device,setDevice,refreshDevice]=useDeckLink();
  const [side,setSide]=useState<DeckSide>('deck');
  const [view,setView]=useState<View>('sync');
  const [folders,setFolders]=useState<Record<string,string>>({});
  const [folderLabels,setFolderLabels]=useState<Record<string,string>>({});
  const [connection,setConnection]=useState(false);
  const [address,setAddress]=useState('');
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const refresh=useCallback(async()=>{
    setFolders(await api<Record<string,string>>('syncFolders'));
    setFolderLabels(await api<Record<string,string>>('syncFolderLabels'));
    await refreshDevice();
  },[refreshDevice]);
  useEffect(()=>{void refresh().catch(cause=>setError((cause as Error).message));},[refresh]);

  async function connect(method:string){
    setBusy(method);setError('');
    try{
      setDevice(await api<DeckDevice>(method,{address,code}));
      setAddress('');setCode('');setConnection(false);setNotice('');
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

  return <div className="deck-page" data-device={side}>
    <header className="page-head deck-title">
      <div><h1>Dispositivos</h1><p>Elegí dónde querés jugar o administrar archivos.</p></div>
      <button type="button" className="btn" onClick={()=>{setError('');setConnection(true);}}><Link2 size={18} aria-hidden="true"/> {device.address?'Administrar vínculo':'Vincular Steam Deck'}</button>
    </header>
    <div className="deck-devices" aria-label="Equipo que estás gestionando">
      <button type="button" className="deck-device-card" data-device="pc" aria-pressed={side==='pc'} onClick={()=>setSide('pc')}>
        <span className="deck-device-icon"><Monitor size={29} aria-hidden="true"/></span>
        <span className="deck-device-name"><strong>Esta PC</strong><small>Deckstop · Windows</small></span>
        <span className="deck-device-status"><HardDrive size={14} aria-hidden="true"/> Local</span>
        <span className="deck-device-data" title={localRoot}>{localRoot||'Biblioteca de Deckstop'}</span>
        <span className="deck-device-count">{typeof localGames==='number'?count(localGames,'ROM','ROMs'):'Biblioteca'} <span>·</span> {count(Object.keys(folders).length,'carpeta','carpetas')}</span>
        <ArrowRight className="deck-device-arrow" size={21} aria-hidden="true"/>
      </button>
      <button type="button" className="deck-device-card" data-device="deck" aria-pressed={side==='deck'} onClick={()=>setSide('deck')}>
        <span className="deck-device-icon"><Gamepad2 size={30} aria-hidden="true"/></span>
        <span className="deck-device-name"><strong>Steam Deck</strong><small>Deck Library · SteamOS</small></span>
        <span className="deck-device-status" data-online={device.online}><span className="deck-status-dot"/> {device.online?'Conectada':device.address?'Fuera de línea':'Sin vincular'}</span>
        <span className="deck-device-data">{device.online?'Biblioteca en la red local':device.address?'Vínculo guardado':'Vinculá Deck Library para acceder'}</span>
        <span className="deck-device-count">{device.online?count(device.libraryTotal,'juego','juegos')+' · '+count(device.folders.length,'carpeta','carpetas'):device.address?'Conexión de red local':'Deck Library'}</span>
        <ArrowRight className="deck-device-arrow" size={21} aria-hidden="true"/>
      </button>
    </div>
    <nav aria-label={'Secciones de '+(side==='pc'?'esta PC':'Steam Deck')} className="deck-tabs">
      {views.map(([item,label,Icon])=><button key={item} type="button" data-section={item} aria-current={item===view?'page':undefined} onClick={()=>setView(item)}><Icon size={19} aria-hidden="true"/> {label}</button>)}
    </nav>
    {view==='sync'&&<DeckMirrorSync device={device} onRefresh={()=>void refreshDevice().catch(()=>{})}/>}
    {view==='games'&&<DeckGames key={side} side={side} device={device} Modal={Modal} onOpen={onOpen} onPlay={onPlay} onSend={onSend} onRefresh={()=>void refreshDevice().catch(()=>{})}/>}
    {(view==='saves'||view==='settings')&&<DeckFiles key={side} side={side} kind={view==='saves'?'save':'config'} localFolders={folders} labels={{...device.folderLabels,...folderLabels}} device={device} Modal={Modal} refresh={refresh}/>}
    {view==='transfers'&&<section className="deck-panel panel" aria-labelledby="deck-transfer-heading">
      <div className="deck-panel-head">
        <div><h2 id="deck-transfer-heading">Transferencias</h2><p>Copiá una carpeta y sus subcarpetas por la red local.</p></div>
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
    {connection&&<Modal title="Vínculo con Steam Deck" subtitle={device.address||'Conexión en la red local'} onClose={()=>{setConnection(false);setError('');}}>
      <form onSubmit={event=>{event.preventDefault();if(address&&!busy&&(device.address||code))void connect(device.address?'changeDeckAddress':'pairDeck');}}>
        {!device.address&&<p>En Deck Library abrí Ajustes → Sincronización con Deckstop y generá un código.</p>}
        <label className="field">Dirección de Steam Deck<input autoFocus value={address} onChange={event=>setAddress(event.target.value.trim())} placeholder={device.address||'192.168.1.20:38241'} autoComplete="off"/></label>
        {!device.address&&<label className="field">Código de vinculación<input value={code} onChange={event=>setCode(event.target.value.trim())} autoComplete="off" spellCheck={false}/></label>}
        {error&&<p className="deck-message error" role="alert">{error}</p>}
        <div className="deck-actions">
          <button className="btn primary" disabled={Boolean(busy)||!address||(!device.address&&!code)}>{device.address?'Actualizar dirección':'Vincular Steam Deck'}</button>
          {device.address&&<button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>{if(window.confirm('¿Quitar el vínculo con Steam Deck?'))void connect('forgetDeck');}}><Unplug size={17} aria-hidden="true"/> Quitar vínculo</button>}
        </div>
      </form>
    </Modal>}
  </div>;
}
