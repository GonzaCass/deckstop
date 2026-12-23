import {useEffect,useRef,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Disc3,Gamepad2,LoaderCircle,Search,Send,SlidersHorizontal,TriangleAlert,X} from 'lucide-react';
import {api,bytes,number,platformNames} from './api';
import type {DeckProgress} from './api';
import type {GameToDeck} from './SendGameDialog';

type Item={kind:'rom'|'port';id:string;title:string;platform?:string;platforms?:string[];size?:number;art?:string;artId?:string;sent?:boolean};
type Page={items:Item[];total:number;counts:{all:number;roms:number;ports:number};consoles:{platform:string;games:number}[]};
type Row={item:Item;state:'waiting'|'sending'|'done'|'error';message?:string};
const pageSize=40;
const target=(item:Item):GameToDeck=>item.kind==='port'?{portId:item.id}:{fileId:item.id};
const keyOf=(item:Item)=>item.kind+':'+item.id;
const artOf=(item:Item)=>item.kind==='port'?item.art:'todoart://art/'+(item.artId||item.id);

/** Pick games and send them. Folders and saves use the usual places; "Opciones" opens the detailed dialog for one game. */
export function DeckSend({online,capable,onOptions,onSent,onAddFolder}:{online:boolean;capable:boolean;onOptions:(game:GameToDeck)=>void;onSent:()=>void;onAddFolder:()=>void}){
  const [kind,setKind]=useState<'all'|'roms'|'ports'>('all');
  const [platform,setPlatform]=useState('');
  const [search,setSearch]=useState('');
  const [offset,setOffset]=useState(0);
  const [page,setPage]=useState<Page|null>(null);
  const [error,setError]=useState('');
  const [chosen,setChosen]=useState<Map<string,Item>>(new Map());
  const [queue,setQueue]=useState<Row[]|null>(null);
  const [progress,setProgress]=useState<DeckProgress|null>(null);
  const [revision,setRevision]=useState(0);
  const stopped=useRef(false);
  const running=Boolean(queue?.some(row=>row.state==='sending'||row.state==='waiting'));

  useEffect(()=>{
    let live=true;
    const timer=window.setTimeout(()=>void api<Page>('library',{kind,platform,search,offset,limit:pageSize})
      .then(value=>{if(live){setPage(value);setError('');}}).catch(cause=>{if(live)setError((cause as Error).message);}),page?180:0);
    return()=>{live=false;window.clearTimeout(timer);};
  },[kind,platform,search,offset,revision]);
  useEffect(()=>window.todojuegos?.onChange(()=>setRevision(value=>value+1)),[]);
  useEffect(()=>window.todojuegos?.onDeckProgress(setProgress),[]);

  function toggle(item:Item){
    setChosen(old=>{const next=new Map(old);if(!next.delete(keyOf(item)))next.set(keyOf(item),item);return next;});
  }
  async function sendAll(){
    const rows:Row[]=[...chosen.values()].map(item=>({item,state:'waiting'}));
    stopped.current=false;
    const update=(index:number,change:Partial<Row>)=>{rows[index]={...rows[index],...change};setQueue([...rows]);};
    setQueue([...rows]);
    for(let index=0;index<rows.length;index++){
      if(stopped.current){update(index,{state:'error',message:'Cancelado.'});continue;}
      const game=target(rows[index].item);
      setProgress(null);update(index,{state:'sending'});
      try{
        const info=await api<{requiresOverride:boolean;warning:string;destination:unknown;remoteSaveHint:boolean;saveHint:string;sent:{save?:unknown}|null}>('deckGameTransferInfo',game);
        if(info.requiresOverride)throw Error(info.warning);
        const result=await api<{registered:boolean}>('sendGameToDeck',{...game,destination:info.destination,remember:false,allowFiles:false});
        let message=info.warning||'Listo en tu Steam Deck.';
        if(result.registered&&!info.sent?.save&&info.remoteSaveHint&&info.saveHint){
          try{await api('bindDeckGameSaves',{...game,place:null,local:info.saveHint,mode:'game'});message='Listo. Las partidas se sincronizan solas.';}
          catch{message='Listo. Las partidas no se pudieron vincular: podés hacerlo en Opciones.';}
        }
        update(index,{state:'done',message});
        setChosen(old=>{const next=new Map(old);next.delete(keyOf(rows[index].item));return next;});
      }catch(cause){update(index,{state:'error',message:stopped.current?'Cancelado.':(cause as Error).message});}
    }
    setProgress(null);setRevision(value=>value+1);onSent();
  }

  const percent=progress?.total?Math.floor(100*progress.done/progress.total):0;
  const done=queue?.filter(row=>row.state==='done').length||0;
  if(queue)return <section className="deck-panel panel" aria-labelledby="deck-queue-heading">
    <div className="deck-panel-head"><div>
      <h2 id="deck-queue-heading">{running?'Enviando a tu Steam Deck':done===queue.length?(done===1?'Juego enviado':'Juegos enviados'):'Envío terminado'}</h2>
      <p>{done} de {queue.length} {queue.length===1?'juego':'juegos'}</p></div>
      {running?<button type="button" className="btn" onClick={()=>{stopped.current=true;void api('cancelDeckGameSend').catch(()=>{});}}><X size={17} aria-hidden="true"/> Cancelar</button>
        :<button type="button" className="btn primary" onClick={()=>setQueue(null)}>Enviar más juegos</button>}
    </div>
    <ul className="deck-games-list">{queue.map(row=><li key={keyOf(row.item)} data-state={row.state}>
      <div className="deck-game-data"><GameIcon item={row.item}/><div><strong>{row.item.title}</strong>
        <small role={row.state==='error'?'alert':'status'}>{row.state==='waiting'?'En espera':row.state==='sending'?(progress?bytes(progress.done)+' de '+bytes(progress.total):'Preparando los archivos…'):row.message}</small>
        {row.state==='sending'&&<progress className="deck-row-progress" value={percent} max={100} aria-label={'Envío de '+row.item.title}/>}</div></div>
      {row.state==='done'?<Check size={20} className="deck-ok" aria-label="Enviado"/>:row.state==='sending'?<LoaderCircle size={20} className="spin" aria-hidden="true"/>:
        row.state==='error'?<button type="button" className="btn" disabled={running} onClick={()=>{setQueue(null);onOptions(target(row.item));}}><TriangleAlert size={16} aria-hidden="true"/> Ver opciones</button>:null}
    </li>)}</ul>
  </section>;

  const empty=page&&!page.counts.all;
  return <section className="deck-panel panel" aria-labelledby="deck-send-heading">
    <div className="deck-panel-head"><div><h2 id="deck-send-heading">Enviar juegos</h2><p>Marcá los que quieras y tocá Enviar. Se copian por tu red y aparecen en Deck Library.</p></div></div>
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    {empty?<div className="deck-empty"><p>Todavía no hay juegos en tu biblioteca.</p><button type="button" className="btn primary" onClick={onAddFolder}>Agregar una carpeta con juegos</button></div>:<>
      <div className="deck-games-tools">
        <div className="tabs" aria-label="Qué mostrar">{([['all','Todos'],['roms','Con emulador'],['ports','Ports']] as const).map(([id,label])=>
          <button key={id} type="button" aria-pressed={kind===id} onClick={()=>{setKind(id);setPlatform('');setOffset(0);}}>{label}</button>)}</div>
        {kind!=='ports'&&(page?.consoles.length||0)>1&&<select aria-label="Consola" value={platform} onChange={event=>{setPlatform(event.target.value);setOffset(0);}}>
          <option value="">Todas las consolas</option>{page!.consoles.map(entry=><option key={entry.platform} value={entry.platform}>{platformNames[entry.platform]||entry.platform} ({number(entry.games)})</option>)}</select>}
        <label className="deck-search"><Search size={19} aria-hidden="true"/><input aria-label="Buscar un juego para enviar" placeholder="Buscar un juego…" value={search} maxLength={100} onChange={event=>{setSearch(event.target.value);setOffset(0);}}/></label>
      </div>
      {!page?<p className="helper" role="status">Leyendo tus juegos…</p>:!page.items.length?<p className="deck-empty">Ningún juego coincide con la búsqueda.</p>:
      <ul className="deck-games-list deck-pick-list">{page.items.map(item=><li key={keyOf(item)}>
        <label className="deck-pick">
          <input type="checkbox" checked={chosen.has(keyOf(item))} onChange={()=>toggle(item)}/>
          <GameIcon item={item}/>
          <span className="deck-pick-text"><strong>{item.title}</strong><small>{item.kind==='port'?'Port':platformNames[item.platform||'']||item.platform}{item.size?' · '+bytes(item.size):''}</small></span>
          {item.sent&&<span className="badge green"><Check size={12} aria-hidden="true"/> Ya enviado</span>}
        </label>
        <button type="button" className="icon-btn" title="Opciones de envío" aria-label={'Opciones de envío de '+item.title} disabled={!online} onClick={()=>onOptions(target(item))}><SlidersHorizontal size={17} aria-hidden="true"/></button>
      </li>)}</ul>}
      {page&&page.total>pageSize&&<div className="deck-pagination"><span>{number(offset+1)}–{number(Math.min(offset+pageSize,page.total))} de {number(page.total)}</span>
        <div className="deck-actions"><button type="button" className="btn" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-pageSize))}><ChevronLeft size={17} aria-hidden="true"/> Anterior</button>
          <button type="button" className="btn" disabled={offset+pageSize>=page.total} onClick={()=>setOffset(offset+pageSize)}>Siguiente <ChevronRight size={17} aria-hidden="true"/></button></div></div>}
      <div className="deck-send-bar">
        <span role="status">{!online?'Prendé la Steam Deck y abrí Deck Library para enviar.':!capable?'Actualizá Deck Library en la Steam Deck para recibir juegos.':chosen.size?number(chosen.size)+(chosen.size===1?' juego elegido':' juegos elegidos'):'Elegí al menos un juego.'}</span>
        {chosen.size>0&&<button type="button" className="btn text" onClick={()=>setChosen(new Map())}>Quitar selección</button>}
        <button type="button" className="btn primary" disabled={!chosen.size||!online||!capable} onClick={()=>void sendAll()}><Send size={17} aria-hidden="true"/> Enviar</button>
      </div>
    </>}
  </section>;
}
function GameIcon({item}:{item:Item}){
  const art=artOf(item);
  return <span className="deck-game-icon" data-kind={item.kind} aria-hidden="true">{art&&<img src={art} alt="" loading="lazy" onError={event=>{event.currentTarget.hidden=true;}}/>}{item.kind==='port'?<Gamepad2 size={20}/>:<Disc3 size={19}/>}</span>;
}
