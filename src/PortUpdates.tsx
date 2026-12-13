import {useDeckLink} from './DeckLink';
import {useEffect,useState,type ComponentType,type ReactNode} from 'react';
import {Download,ExternalLink,FolderOutput,RefreshCw,Send,X} from 'lucide-react';
import {api,bytes,type DeckProgress} from './api';

type LocalVersion = {orbitals: false; windows: boolean; version: string | null} |
  {orbitals: true; runtime: string | null; kit: string | null; linux: string | null};
type Status = 'available' | 'current' | 'unknown' | 'unavailable' | 'unsupported';
type Release = {status: Status; url?: string; latest?: string; stable?: boolean; kitStatus?: Status; linuxStatus?: Status};
type Props = {
  port: {id: string; title?:string; repo?: string; platforms?:string[]; installations?:{linux?:{version:string}}};
  Btn: ComponentType<{icon: typeof RefreshCw; disabled?: boolean; onClick: () => void; children: ReactNode}>;
  revision: number;
  onChange: () => void;
};
type DeckState = {version:string|null;originalBytes:number;releases:string};

export function PortUpdates({port,Btn,revision,onChange}: Props) {
  const [local,setLocal] = useState<LocalVersion>();
  const [release,setRelease] = useState<Release>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const readLocal = async () => setLocal(await api('portLocalVersion',{id:port.id}));
  useEffect(() => {
    let active = true;
    const read = async () => {
      try {
        const value = await api('portLocalVersion',{id:port.id});
        if (active) {
          setLocal(value);
          setRelease(value.release ?? undefined);
        }
      } catch { /* A manual check can still show a connection or installation error. */ }
    };
    void read();
    const resume = () => { void read(); if (local?.orbitals) onChange(); };
    window.addEventListener('focus',resume);
    return () => { active = false; window.removeEventListener('focus',resume); };
  },[port.id,revision,onChange,local?.orbitals]);

  if (!port.repo && !local?.orbitals) return null;
  const check = async () => {
    setBusy(true);
    setMessage('');
    setRelease(undefined);
    try {
      await readLocal();
      setRelease(await api('checkPortUpdate',{id:port.id}));
      onChange();
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  };
  const openUpdater = async () => {
    setBusy(true);
    try {
      await api('openPortUpdater',{id:port.id});
      setMessage('Liftoff abierto. Si hay una versión nueva, elegí Update. Si el kit ya está actualizado, elegí Check update para actualizar el juego.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  };
  const openRelease = async (url: string) => {
    try { await api('external',{url}); }
    catch (error) { setMessage((error as Error).message); }
  };

  return <>
  {(local?.orbitals||local?.windows!==false)&&<section className="detail-section">
    <div className="inline-between">
      <h3>Actualizaciones para Windows</h3>
      <Btn icon={RefreshCw} disabled={busy} onClick={check}>{busy?'Un momento…':'Buscar actualización'}</Btn>
    </div>
    {local?.orbitals ? <ul className="port-local-versions">
      <li>Juego en Windows <b>{local.runtime || 'Sin detectar'}</b></li>
      <li>Launcher Liftoff <b>{local.kit || 'Sin detectar'}</b></li>
    </ul> : local?.version && <p>Versión registrada <b>{local.version}</b></p>}
    <div aria-live="polite">
      {release?.latest && <p>{release.stable ? 'Última publicación estable' : 'Última publicación'} <b>{release.latest}</b></p>}
      {release?.status==='current' && <p>{local?.orbitals?'El juego en Windows está al día.':'La versión registrada está al día.'}</p>}
      {release?.status==='available' && <p>{local?.orbitals?'Hay una actualización para el juego en Windows.':'Hay una publicación más reciente que la versión registrada.'}</p>}
      {release?.kitStatus==='available' && <p>Hay una actualización para Liftoff en Windows.</p>}
      {release?.status==='unknown' && <p>No se pudo comparar la versión publicada con la versión local.</p>}
      {release?.status==='unavailable' && <p>No se pudo consultar la última publicación. Podés probar de nuevo o abrir las publicaciones.</p>}
      {release?.status==='unsupported' && <p>Este port necesita un repositorio de GitHub o GitLab asociado para comparar versiones.</p>}
      {message && <p>{message}</p>}
    </div>
    <div className="inline-actions">
      {local?.orbitals && local.kit && <Btn icon={ExternalLink} disabled={busy} onClick={openUpdater}>Actualizar con Liftoff</Btn>}
      {release?.url && <Btn icon={ExternalLink} onClick={() => openRelease(release.url!)}>Ver publicaciones</Btn>}
    </div>
  </section>}
  {(local?.orbitals||port.platforms?.includes('linux'))&&<DeckPreparation key={port.id} port={port} orbitals={!!local?.orbitals} Btn={Btn} revision={revision}/>}
  </>;
}

function DeckPreparation({port,orbitals,Btn,revision}: Pick<Props,'port'|'Btn'|'revision'> & {orbitals:boolean}) {
  const [open,setOpen]=useState(false);
  const [deck,setDeck]=useState<DeckState|null>(null);
  const [work,setWork]=useState<'prepare'|'export'|'send'|null>(null);
  const [device]=useDeckLink();
  const [progress,setProgress]=useState<DeckProgress>();
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!open||!orbitals)return;
    let active=true;
    void api<DeckState>('deckTransferStatus',{id:port.id}).then(state=>{if(active)setDeck(state);})
      .catch(cause=>{if(active)setError(cause.message);});
    return()=>{active=false;};
  },[open,orbitals,port.id,revision]);
  useEffect(()=>window.todojuegos.onDeckProgress(event=>{if(event.id===port.id)setProgress(event);}),[port.id]);
  async function run(action:'prepare'|'export'|'send'){
    setWork(action);
    setProgress(undefined);
    setNotice('');
    setError('');
    try{
      if(action==='prepare'){
        const result=await api<DeckState>('prepareDeckTransfer',{id:port.id});
        setDeck(result);
        setNotice('AppImage listo para transferir.');
      }else if(action==='send'){
        await api('sendDeckTransfer',{id:port.id});
        setNotice('El port ya está en Deck Library. Abrilo ahí para preparar el juego.');
      }else{
        const result=await api<{folder:string}|null>('exportDeckTransfer',{id:port.id});
        if(result)setNotice('Carpeta lista. En Deck Library abrí Ajustes → Importar desde PC.');
      }
    }catch(cause){setError((cause as Error).message);}
    finally{setWork(null);}
  }
  const version=orbitals?deck?.version:port.installations?.linux?.version;
  const readyToSend=!work&&!!deck?.version&&!!deck.originalBytes&&device.online;
  return <details className="detail-section deck-preparation" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Steam Deck / Linux</summary>
    <div>
      <p>Paquete para Linux {version?<b>{version}</b>:'sin preparar'}</p>
      {orbitals&&<>
        <p>{device.address?(device.online?"Steam Deck vinculada y conectada.":"Steam Deck vinculada, fuera de línea."):"Vinculá Deck Library en la sección Steam Deck."}</p>
        {deck&&(deck.originalBytes?<p className="helper">NUP asociado · {bytes(deck.originalBytes)}</p>:<p className="helper">Asociá tu archivo NUP en Datos de tu colección.</p>)}
        <div className="inline-actions">
            <Btn icon={Send} disabled={!readyToSend} onClick={()=>void run('send')}>{work==='send'?'Enviando por red…':'Enviar a la Steam Deck'}</Btn>
            {work==='send'&&<Btn icon={X} onClick={()=>void api('cancelDeckSend')}>Cancelar envío</Btn>}
            <Btn icon={Download} disabled={!!work} onClick={()=>void run('prepare')}>{work==='prepare'?'Preparando AppImage…':'Preparar versión Linux'}</Btn>
        </div>
        <div className="inline-actions">
          <Btn icon={FolderOutput} disabled={!!work||!deck?.version||!deck.originalBytes} onClick={()=>void run('export')}>{work==='export'?'Exportando…':'Exportar a una carpeta'}</Btn>
        </div>
        {work&&progress&&<div className="deck-progress">
          <label htmlFor="deck-transfer-progress">{progress.phase==='verify'?'Verificando archivos':progress.phase==='commit'?'Confirmando importación':work==='prepare'?'Descargando AppImage':work==='send'?'Enviando por red':'Copiando archivos'} · {bytes(progress.done)} / {bytes(progress.total)}</label>
          <progress id="deck-transfer-progress" value={progress.done} max={progress.total}/>
        </div>}
        {notice&&<p role="status">{notice}</p>}
        {error&&<p role="alert">{error}</p>}
      </>}
    </div>
  </details>;
}
