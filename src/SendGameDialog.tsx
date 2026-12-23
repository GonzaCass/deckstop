import {useEffect,useState} from 'react';
import {AlertTriangle,ArrowRight,FolderOpen,Gamepad2,Link2,Send,WifiOff} from 'lucide-react';
import {api,bytes} from './api';
import type {DeckProgress} from './api';
import type {DeckModal} from './DeckLink';
import {RemoteFolderPicker} from './DeckFiles';
import type {DeckLocation} from './DeckFiles';

export type GameToDeck={fileId:string;portId?:never}|{portId:string;fileId?:never};
type SaveLink={alias:string;local:string;path:string};
type Sent={id?:string;name?:string;registered:boolean;ready:boolean;folder:string;save?:SaveLink};
type Info={id:string;title:string;type:string;files:number;warning:string;requiresOverride:boolean;
  defaultPath:string;destination:DeckLocation|null;saveHint:string;remoteSaveHint:boolean;sent:Sent|null};

export function SendGameDialog({game,Modal,onClose,onFindCompatible}:{game:GameToDeck;Modal:DeckModal;onClose:()=>void;onFindCompatible:(title:string)=>void}){
  const [info,setInfo]=useState<Info|null>(null);
  const [destination,setDestination]=useState<DeckLocation|null>(null);
  const [place,setPlace]=useState<DeckLocation|null>(null);
  const [picker,setPicker]=useState<'destination'|'saves'|null>(null);
  const [local,setLocal]=useState('');
  const [options,setOptions]=useState(false);
  const [mode,setMode]=useState<'game'|'folder'>('game');
  const [allowFiles,setAllowFiles]=useState(false);
  const [remember,setRemember]=useState(true);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [sent,setSent]=useState<Sent|null>(null);
  const [progress,setProgress]=useState<DeckProgress|null>(null);

  useEffect(()=>{
    let active=true;
    void api<Info>('deckGameTransferInfo',game).then(value=>{
      if(!active)return;
      setInfo(value);setDestination(value.destination);setSent(value.sent);
      setLocal(value.sent?.save?.local||(value.remoteSaveHint?value.saveHint:''));
    }).catch(cause=>{if(active)setError((cause as Error).message);});
    return()=>{active=false;};
  },[game]);

  useEffect(()=>window.todojuegos?.onDeckProgress(value=>{if(info?.id===value.id)setProgress(value);}),[info?.id]);
  const canLink=Boolean(info&&local&&(place||info.remoteSaveHint)&&(!info.requiresOverride));
  const percent=progress?.total?Math.floor(100*progress.done/progress.total):0;

  async function chooseLocal(){
    setBusy('pick');setError('');
    try{const folder=await api<string|null>('pickDeckGameSaves');if(folder)setLocal(folder);}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }
  async function bind(result:Sent){
    const save=await api<SaveLink>('bindDeckGameSaves',{...game,place,local,mode});
    setSent({...result,save});
    setNotice('Partidas vinculadas. Los cambios se sincronizan al jugar y al volver a conectar los equipos.');
  }
  async function send(){
    setBusy('send');setError('');setNotice('');setProgress(null);
    try{
      const result=await api<Sent>('sendGameToDeck',{...game,destination,remember,allowFiles});
      setSent(result);
      setNotice(result.registered?'Juego agregado a Deck Library.':'Archivos copiados en Steam Deck.');
      if(result.registered&&canLink)await bind(result);
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }
  async function saveLink(){
    if(!sent?.registered||!canLink)return;
    setBusy('bind');setError('');setNotice('');
    try{await bind(sent);}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }

  return <>
    <Modal title="Enviar a Steam Deck" subtitle={info?.title} onClose={()=>{if(busy==='send')void api('cancelDeckGameSend');onClose();}} wide
      footer={info&&<>
        {busy==='send'?<button type="button" className="btn" onClick={()=>void api('cancelDeckGameSend')}>Cancelar envío</button>:<>
          {sent?.registered&&canLink&&<button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>void saveLink()}><Link2 size={17} aria-hidden="true"/> Vincular partidas</button>}
          <button type="button" className="btn primary" disabled={Boolean(busy)||!info.files||Boolean(info.requiresOverride&&!allowFiles)} onClick={()=>void send()}>
            <Send size={17} aria-hidden="true"/> {sent?'Volver a enviar':'Enviar a Steam Deck'}
          </button>
        </>}
      </>}>
      {!info&&!error&&<p role="status">Consultando la biblioteca de Steam Deck…</p>}
      {!info&&error&&<p className="deck-message error" role="alert"><WifiOff size={17} aria-hidden="true"/> {error}</p>}
      {info&&<>
        <div className="deck-transfer-route" aria-label="Envío desde esta PC hacia Steam Deck">
          <div data-device="pc"><Gamepad2 size={21} aria-hidden="true"/><span><strong>Esta PC</strong><small>{info.files} {info.files===1?'archivo':'archivos'}</small></span></div>
          <ArrowRight size={21} aria-hidden="true"/>
          <div data-device="deck"><Send size={21} aria-hidden="true"/><span><strong>Steam Deck</strong><small>{destination?'Carpeta elegida':'Carpeta de Deck Library'}</small></span></div>
        </div>
        {info.warning&&<div className="deck-message error">
          <p><AlertTriangle size={17} aria-hidden="true"/> {info.warning}</p>
          <div className="deck-actions">
            <button type="button" className="btn" onClick={()=>onFindCompatible(info.title)}>Buscar ports para Linux / Steam Deck</button>
            {info.requiresOverride&&info.files>0&&<label className="deck-check"><input type="checkbox" checked={allowFiles} onChange={e=>setAllowFiles(e.target.checked)}/> Copiar los archivos de todas formas</label>}
          </div>
        </div>}
        {sent?.save&&<p className="deck-message">Las partidas se sincronizan solas al jugar.</p>}
        <details className="deck-more" open={options||undefined} onToggle={event=>setOptions(event.currentTarget.open)}><summary>Carpeta y partidas</summary>
        <div className="detail-section">
          <h3>Carpeta de destino en Steam Deck</h3>
          <p className="deck-location">{destination?.label||info.defaultPath}</p>
          <div className="deck-actions">
            <button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>setPicker('destination')}><FolderOpen size={17} aria-hidden="true"/> Elegir otra carpeta</button>
            {destination&&<button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>setDestination(null)}>Usar carpeta de Deck Library</button>}
            <label className="deck-check"><input type="checkbox" checked={remember} disabled={Boolean(busy)} onChange={e=>setRemember(e.target.checked)}/> Recordar este destino</label>
          </div>
        </div>
        {!info.requiresOverride&&<div className="detail-section">
          <h3>Partidas del juego</h3>
          <p className="helper">Elegí las carpetas donde guardan el juego o sus emuladores. El vínculo también se puede configurar después de enviar.</p>
          {sent?.save&&<p className="deck-message">Partidas vinculadas entre {sent.save.local} y {sent.save.path}.</p>}
          <div className="deck-save-destinations">
            <div><strong>Esta PC</strong><p className="deck-location">{local||'Elegí la carpeta que usa el juego o emulador.'}</p>
              <div className="deck-actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>void chooseLocal()}>Elegir guardados en Windows</button>
                {!local&&info.saveHint&&<button type="button" className="btn" onClick={()=>setLocal(info.saveHint)}>Usar carpeta de la ROM</button>}</div>
            </div>
            <div><strong>Steam Deck</strong><p className="deck-location">{place?.label||(info.remoteSaveHint?'Junto a la ROM con mGBA, si usás la ubicación estándar.':'Elegí la carpeta que usa el juego o emulador.')}</p>
              <div className="deck-actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={()=>setPicker('saves')}>Elegir guardados en Steam Deck</button>
                {place&&info.remoteSaveHint&&<button type="button" className="btn" onClick={()=>setPlace(null)}>Usar carpeta de la ROM</button>}</div>
            </div>
          </div>
          {info.type==='rom'&&<label className="field">Archivos a sincronizar
            <select value={mode} onChange={e=>setMode(e.target.value as 'game'|'folder')}>
              <option value="game">Solo partidas con el nombre de esta ROM</option>
              <option value="folder">Partidas de una carpeta exclusiva de este juego</option>
            </select>
          </label>}
        </div>}
        </details>
        {sent&&<p className="deck-location">{sent.registered?'Instalación en Steam Deck':'Archivos en Steam Deck'} · {sent.folder}</p>}
        {busy==='send'&&<div className="deck-game-progress" role="status">
          <p>{progress?'Enviando '+bytes(progress.done)+' de '+bytes(progress.total):'Preparando los archivos…'}</p>
          {progress&&<progress value={percent} max={100} aria-label="Envío a Steam Deck"/>}
        </div>}
        {error&&<p className="deck-message error" role="alert">{error}</p>}
        {notice&&<p className="deck-message" role="status">{notice}</p>}
      </>}
    </Modal>
    {picker&&<RemoteFolderPicker name={picker==='destination'?'Destino del juego':'Carpeta de guardados del emulador'} Modal={Modal} onClose={()=>setPicker(null)}
      onPick={location=>{if(picker==='destination')setDestination(location);else setPlace(location);}}/>}
  </>;
}
