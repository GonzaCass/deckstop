import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight,Disc3,Gamepad2,Heart,Pencil,Play,Search,Send} from 'lucide-react';
import {api,number,platformNames} from './api';
import type {DeckDevice,DeckEntry,DeckModal,DeckSide} from './DeckLink';

const pageSize=60;

export function DeckGames({side,device,Modal,onOpen,onPlay,onSend,onRefresh}:{side:DeckSide;device:DeckDevice;Modal:DeckModal;
  onOpen:(entry:DeckEntry)=>void;onPlay:(entry:DeckEntry)=>void;onSend:(entry:DeckEntry)=>void;onRefresh:()=>void}){
  const searchKey='deckstop.device.search.'+side;
  const [search,setSearch]=useState(()=>sessionStorage.getItem(searchKey)||'');
  const consoleKey='deckstop.device.console.'+side;
  const [consoleFilter,setConsoleFilter]=useState(()=>sessionStorage.getItem(consoleKey)||'');
  const [offset,setOffset]=useState(0);
  const [kind,setKind]=useState<'rom'|'port'>('rom');
  const [local,setLocal]=useState<{items:DeckEntry[];total:number;consoles?:string[]}|null>(null);
  const [rename,setRename]=useState<DeckEntry|null>(null);
  const [name,setName]=useState('');
  const [syncChoice,setSyncChoice]=useState<{folder:string;options:string[]} | null>(null);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  useEffect(()=>{
    if(side==='deck'&&!device.online)return;
    let active=true;
    const timer=window.setTimeout(()=>{
      const data={search,offset,kind,console:consoleFilter};
      if(side==='pc')void api<{items:DeckEntry[];total:number;consoles?:string[]}>('localDeckCatalog',data)
        .then(value=>{if(active)setLocal(value);}).catch(cause=>{if(active)setError((cause as Error).message);});
      else void api('searchDeck',data).catch(cause=>{if(active)setError((cause as Error).message);});
    },200);
    return()=>{active=false;window.clearTimeout(timer);};
  },[side,device.online,search,offset,kind,consoleFilter]);

  async function gameAction(entry:DeckEntry,action:'game-favorite'|'game-rename'|'game-play'){
    setBusy(action+entry.id);setError('');setNotice('');
    try{
      await api('deckWorkspace',{action,id:entry.id,name});
      if(action==='game-play')setNotice('Solicitud para abrir '+entry.name+' enviada a la Steam Deck.');
      if(action==='game-rename'){setRename(null);setNotice('Nombre actualizado en Deck Library.');}
      onRefresh();
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }

  async function manage(entry:DeckEntry){
    setName(entry.name);setError('');setSyncChoice(null);setRename(entry);
    try{setSyncChoice(await api('deckGameSync',{id:entry.id}));}
    catch(cause){setError((cause as Error).message);}
  }

  async function chooseFolder(folder:string){
    if(!rename||!syncChoice)return;
    setBusy('link');setError('');
    try{setSyncChoice({...syncChoice,folder:await api('setDeckGameSync',{id:rename.id,folder})});}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy('');}
  }

  const ready=side==='pc'?Boolean(local):device.query===search&&device.offset===offset&&device.console===consoleFilter;
  const total=side==='pc'?local?.total||0:device.total;
  const games=side==='pc'?local?.items||[]:device.catalog;
  const canManage=Boolean(device.workspace&&device.online&&!busy);
  const consoles=side==='pc'?local?.consoles||[]:device.consoles;

  return <section className="deck-panel panel" aria-labelledby="deck-games-heading">
    <div className="deck-panel-head">
      <div><h2 id="deck-games-heading">Juegos {side==='pc'?'de esta PC':'de Steam Deck'}</h2>
        <p>{side==='pc'?'Abrí la ficha para jugar, configurar o preparar un port.':'Abrí juegos en la consola, cambiá el nombre y marcá tus favoritos.'}</p></div>
      {ready&&(side==='pc'||device.online)&&<span className="deck-count">{number(total)} {kind==='port'&&side==='pc'?'ports':'juegos'}</span>}
    </div>
    {side==='deck'&&!device.online?<p>Conectá Deck Library para ver los juegos de tu Steam Deck.</p>:<>
      {side==='deck'&&!device.workspace&&<p>Actualizá Deck Library para administrar los juegos desde esta PC.</p>}
      <div className="deck-games-tools">
        {side==='pc'&&<div className="tabs" aria-label="Biblioteca de esta PC">
          <button type="button" aria-pressed={kind==='rom'} className={kind==='rom'?'active':''} onClick={()=>{setKind('rom');setOffset(0);}}>Juegos de consola</button>
          <button type="button" aria-pressed={kind==='port'} className={kind==='port'?'active':''} onClick={()=>{setKind('port');setOffset(0);}}>Ports</button>
        </div>}
        {(side==='deck'||kind==='rom')&&consoles.length>0&&<label className="deck-console-filter">Consola<select value={consoleFilter} onChange={event=>{sessionStorage.setItem(consoleKey,event.target.value);setConsoleFilter(event.target.value);setOffset(0);}}><option value="">Todas las consolas</option>{consoles.map(console=><option key={console} value={console}>{platformNames[console]||console}</option>)}</select></label>}
        <label className="deck-search"><Search size={19} aria-hidden="true"/><input aria-label={side==='pc'?'Buscar en esta PC':'Buscar en Steam Deck'} placeholder={side==='pc'?'Buscar en esta PC…':'Buscar en Steam Deck…'} value={search} maxLength={100} onChange={event=>{sessionStorage.setItem(searchKey,event.target.value);setSearch(event.target.value);setOffset(0);}}/></label>
      </div>
      {error&&!rename&&<p className="deck-message error" role="alert">{error}</p>}
      {notice&&<p className="deck-message" role="status">{notice}</p>}
      {!ready?<p className="helper" role="status">Buscando juegos…</p>:games.length===0?<p className="deck-empty">No hay juegos con esa búsqueda.</p>:
      <ul className="deck-games-list">
        {games.map((entry,index)=><li key={entry.id||entry.name+index}>
          <div className="deck-game-data">
            <span className="deck-game-icon" data-kind={entry.kind} aria-hidden="true">{entry.art?<img src={entry.art} alt="" loading="lazy" onError={e=>{e.currentTarget.hidden=true;}}/>:null}{entry.kind==='port'?<Gamepad2 size={20}/>:<Disc3 size={19}/>}</span>
            <div><strong>{entry.name}</strong>{entry.platform&&<small>{platformNames[entry.platform]||entry.platform}</small>}</div>
          </div>
          <div className="deck-actions">
            {side==='pc'?<>
              <button type="button" className="btn" aria-label={'Enviar '+entry.name+' a Steam Deck'} onClick={()=>onSend(entry)}><Send size={16} aria-hidden="true"/> Enviar</button>
              <button type="button" className="btn" aria-label={'Ver ficha de '+entry.name} onClick={()=>onOpen(entry)}>Ver ficha</button>
              {entry.playable&&<button type="button" className="btn deck-primary" aria-label={'Jugar '+entry.name+' en esta PC'} onClick={()=>onPlay(entry)}><Play size={16} aria-hidden="true"/> Jugar</button>}
            </>:entry.id&&<>
              <button type="button" className="btn deck-icon-button" aria-label={'Favorito en Steam Deck: '+entry.name} title="Favorito en Steam Deck" aria-pressed={Boolean(entry.favorite)} disabled={!canManage} onClick={()=>void gameAction(entry,'game-favorite')}><Heart size={17} aria-hidden="true" fill={entry.favorite?'currentColor':'none'}/></button>
              <button type="button" className="btn deck-icon-button" aria-label={'Administrar '+entry.name} title="Administrar juego" disabled={!canManage} onClick={()=>void manage(entry)}><Pencil size={17} aria-hidden="true"/></button>
              <button type="button" className="btn deck-primary" aria-label={'Jugar '+entry.name+' en Steam Deck'} disabled={!canManage} onClick={()=>void gameAction(entry,'game-play')}><Play size={16} aria-hidden="true"/> En la Deck</button>
            </>}
          </div>
        </li>)}
      </ul>}
      {total>0&&(offset>0||total>pageSize)&&<div className="deck-pagination">
        <span>{number(offset+1)}–{number(Math.min(offset+pageSize,total))} de {number(total)}</span>
        <div className="deck-actions">
          <button type="button" className="btn" disabled={!offset} onClick={()=>setOffset(offset-pageSize)}><ChevronLeft size={17} aria-hidden="true"/> Anterior</button>
          <button type="button" className="btn" disabled={offset+pageSize>=total} onClick={()=>setOffset(offset+pageSize)}>Siguiente <ChevronRight size={17} aria-hidden="true"/></button>
        </div>
      </div>}
    </>}
    {rename&&<Modal title="Administrar juego en Steam Deck" subtitle={rename.name} onClose={()=>setRename(null)}>
      <form onSubmit={event=>{event.preventDefault();if(name.trim()&&!busy)void gameAction(rename,'game-rename');}}>
        <label className="field">Nombre en Deck Library<input autoFocus maxLength={160} value={name} onChange={event=>setName(event.target.value)}/></label>
        {error&&<p className="deck-message error" role="alert">{error}</p>}
        <button className="btn primary" disabled={Boolean(busy)||!name.trim()}>Guardar nombre</button>
      </form>
      {syncChoice&&<div className="detail-section">
        <label className="field">Carpeta de partidas al jugar en Steam Deck
          <select value={syncChoice.folder} disabled={Boolean(busy)||(!syncChoice.options.length&&!syncChoice.folder)} onChange={event=>void chooseFolder(event.target.value)}>
            <option value="">Sin sincronización al jugar</option>
            {syncChoice.folder&&!syncChoice.options.includes(syncChoice.folder)&&<option value={syncChoice.folder}>{syncChoice.folder} · falta vincular</option>}
            {syncChoice.options.map(folder=><option key={folder} value={folder}>{folder}</option>)}
          </select>
        </label>
        <p className="helper">{syncChoice.options.length?'Al abrir este juego desde Deckstop, se sincroniza la carpeta elegida antes de que arranque.':'Vinculá una carpeta en ambos equipos desde Partidas.'}</p>
      </div>}
    </Modal>}
  </section>;
}
