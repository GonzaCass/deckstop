import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Check,ExternalLink,LoaderCircle,Search,Send} from 'lucide-react';
import {api,bytes,number} from './api';
import type {DeckModal} from './DeckLink';
import {Icon} from './Ps5Panel';
import {TaskState} from './Ps5Tray';
import {addPs5Tasks,taskOf,usePs5Tasks} from './ps5Tasks';

type Source='pc'|'deck';
type Option={key:string;name:string;source:Source;size:number;state:'yes'|'maybe';reason:string};
type Port={app:string;needs:string;note:string;options:Option[];rejected:{name:string;source:Source;reason:string}[]};
type Game={key:string;name:string;detail:string;source:Source;art:string;size:number;there:boolean};
type Pack={key:string;regions:string[];sources:Source[];size:number};
type Own={system:'switchkeys'|'switchfw';pick:string;key:string;source:Source|'';files:number;size:number};
type Emulator={own:Own[];app:string;system:string;label:string;note:string;bios:'ready'|'offer'|'missing';pack:Pack|null;games:Game[]};
type Suggestion={id:string;name:string;url:string;consoles:{label:string;games:number}[]};
type Found={ports:Port[];emulators:Emulator[];suggested:Suggestion[];free:number|null;deck:'ok'|'unlinked'|'offline'|'busy'|'old'};
type Result={sent:number;failed:{name:string;reason:string}[];cancelled:boolean;stopped:string};
type Item={key:string;name:string};
type App={id:string;name:string;icon:string};
const place=(source:Source)=>source==='pc'?'En esta PC':'En la Steam Deck';
const DECK={ok:'Buscamos en esta PC y en la Steam Deck.',unlinked:'Buscamos en esta PC. Vinculá la Steam Deck para buscar también ahí.',
  offline:'Buscamos en esta PC. Para buscar también en la Steam Deck, abrí Deck Library en ella.',busy:'Buscamos en esta PC. La Steam Deck está ocupada con otra transferencia.',
  old:'Buscamos en esta PC. Actualizá Deck Library en la Steam Deck para buscar también ahí.'};

const count=(value:number,one:string,many:string)=>number(value)+' '+(value===1?one:many);
const plain=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const PAGE=100;

/** Every game an emulator can take. The choice covers all its consoles and is sent together. */
function GamePicker({emulators,free,disabled,onSend}:{emulators:Emulator[];free:number|null;disabled:boolean;onSend:(items:Item[])=>void}){
  const [system,setSystem]=useState(emulators[0].system);
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(PAGE);
  const [chosen,setChosen]=useState<Map<string,Game>>(new Map());
  const emulator=emulators.find(item=>item.system===system)||emulators[0];
  // A new search of the PS5 brings new games.
  useEffect(()=>setChosen(new Map()),[emulators]);
  const wanted=plain(search.trim()),games=useMemo(()=>emulator.games.filter(game=>plain(game.name).includes(wanted)),[emulator,wanted]);
  const pending=games.filter(game=>!game.there),all=pending.length>0&&pending.every(game=>chosen.has(game.key));
  const size=[...chosen.values()].reduce((sum,game)=>sum+game.size,0),full=free!==null&&size>free,locked=disabled;
  const change=(items:Game[],add:boolean)=>setChosen(old=>{const next=new Map(old);for(const game of items){if(add)next.set(game.key,game);else next.delete(game.key);}return next;});
  return <>
    <div className="deck-games-tools">
      {emulators.length>1&&<select aria-label="Consola" value={emulator.system} onChange={event=>{setSystem(event.target.value);setLimit(PAGE);}}>{emulators.map(item=><option key={item.system} value={item.system}>{item.label} ({number(item.games.length)})</option>)}</select>}
      <label className="deck-search"><Search size={19} aria-hidden="true"/><input aria-label="Buscar un juego para pasar" placeholder="Buscar un juego…" value={search} maxLength={100} onChange={event=>{setSearch(event.target.value);setLimit(PAGE);}}/></label>
      {pending.length>0&&<button type="button" className="btn text" disabled={locked} onClick={()=>change(pending,!all)}>{all?'Quitar estos':'Elegir '+(pending.length===1?'el que falta':'los '+number(pending.length)+' que faltan')}</button>}
    </div>
    {emulator.note&&<p className="helper">{emulator.note}</p>}
    {!games.length&&<p className="deck-empty">Ningún juego coincide con la búsqueda.</p>}
    <ul className="deck-games-list deck-pick-list">{games.slice(0,limit).map(game=><li key={game.key}><label className="deck-pick">
      <input type="checkbox" checked={game.there||chosen.has(game.key)} disabled={game.there||locked} onChange={event=>change([game],event.target.checked)}/>
      <Icon src={game.art&&'todoart://art/'+game.art} name={game.name}/>
      <span className="deck-pick-text"><strong>{game.name}</strong><small>{place(game.source)} · {bytes(game.size)}{game.detail&&' · '+game.detail}</small></span>
      {game.there&&<span className="badge green"><Check size={12} aria-hidden="true"/> Ya está en la PS5</span>}
    </label></li>)}</ul>
    {games.length>limit&&<button type="button" className="btn" onClick={()=>setLimit(limit+PAGE)}>Mostrar más · quedan {number(games.length-limit)}</button>}
    <div className="deck-send-bar">
      <span role="status">{chosen.size?count(chosen.size,'juego elegido','juegos elegidos')+' · '+bytes(size):'Elegí al menos un juego.'}<small>{free===null?'La PS5 no informa el espacio libre. Fijate que alcance antes de pasar juegos grandes.':full?'No entran: la PS5 tiene '+bytes(free)+' libres.':bytes(free)+' libres en la PS5'}</small></span>
      {chosen.size>0&&<button type="button" className="btn text" disabled={locked} onClick={()=>setChosen(new Map())}>Quitar selección</button>}
      <button type="button" className="btn primary" disabled={!chosen.size||full||locked} onClick={()=>onSend([...chosen.values()])}><Send size={17} aria-hidden="true"/> Pasar</button>
    </div>
  </>;
}

export function Ps5Games({apps,Modal,disabled,onBusy}:{apps:App[];Modal:DeckModal;disabled:boolean;onBusy:(value:boolean)=>void}){
  const [found,setFound]=useState<Found|null>(null);
  const [searching,setSearching]=useState(false);
  const tasks=usePs5Tasks(),sent=tasks.filter(task=>task.key.startsWith('batch/games/')&&(task.status==='done'||task.status==='failed')).map(task=>task.id).join(),seen=useRef(sent);
  const [error,setError]=useState('');
  const [open,setOpen]=useState('');
  const first=useRef(true);
  const busy=useRef(onBusy);busy.current=onBusy;
  const search=useCallback(async()=>{
    setSearching(true);setError('');busy.current(true);
    try{setFound(await api<Found>('findPs5Games'));}
    catch(cause){setError((cause as Error).message);}
    finally{setSearching(false);busy.current(false);}
  },[]);
  useEffect(()=>{if(first.current&&!disabled){first.current=false;void search();}},[disabled,search]);
  // What was sent is no longer missing.
  useEffect(()=>{if(sent===seen.current)return;seen.current=sent;if(sent)void search();},[sent,search]);
  function send(items:Item[],app:string){
    const title=apps.find(item=>item.id===app)?.name||app,one=items.length===1;
    addPs5Tasks([{key:'batch/games/'+items.map(item=>item.key).join(),name:one?items[0].name:count(items.length,'juego','juegos')+' a '+title,icon:apps.find(item=>item.id===app)?.icon,verb:'Pasando',cancel:'cancelPs5Game',run:async(show,stopped)=>{
      if(!one)show({detail:'Para '+title});
      const result=await api<Result>('sendPs5Games',{keys:items.map(item=>item.key)});
      const text=result.sent?(one?'Ya está en la PS5. ':count(result.sent,'juego ya está','juegos ya están')+' en la PS5. ')+(items.every(item=>/^Tu (?:archivo de claves|firmware)$/.test(item.name))?'Si '+title+' está abierto, cerralo y volvé a abrirlo.':'Abrí '+title+' para jugar.'):'';
      if(result.failed.length||result.stopped)throw Error([text,result.stopped&&'El envío se interrumpió. '+result.stopped,...result.failed.slice(0,8).map(item=>one?item.reason:item.name+': '+item.reason),result.failed.length>8&&'Y '+number(result.failed.length-8)+' más.'].filter(Boolean).join(' '));
      return [stopped()&&text?'Cancelado.':'',text].filter(Boolean).join(' ');
    }}]);
  }
  async function choose(own:Own,app:string){
    setError('');
    try{const picked=await api<Item|null>('pickPs5Switch',{key:own.pick});if(picked)send([picked],app);}
    catch(cause){setError((cause as Error).message);}
  }
  const appOf=(id:string)=>apps.find(item=>item.id===id)||{id,name:id,icon:''};
  const ready=found?.ports.filter(port=>port.options.length)||[],missing=found?.ports.filter(port=>!port.options.length)||[];
  const groups=useMemo(()=>{
    const result=new Map<string,Emulator[]>();
    for(const emulator of found?.emulators||[])if(emulator.games.length||emulator.pack||emulator.app.startsWith('PPSA99016')||emulator.app.startsWith('PPSA99008'))result.set(emulator.app,[...result.get(emulator.app)||[],emulator]);
    return [...result];
  },[found]);
  const shown=useMemo(()=>groups.find(([app])=>app===open)?.[1].filter(emulator=>emulator.games.length),[groups,open]);
  const button=(key:string,name:string,app:string)=>{
    const task=taskOf(tasks,'batch/games/'+key);
    return task?<TaskState task={task}/>:<button type="button" className="btn" aria-label={'Pasar '+name+' a la PS5'} disabled={disabled||searching} onClick={()=>send([{key,name}],app)}><Send size={17} aria-hidden="true"/> Pasar</button>;
  };
  const messages=error&&<p className="deck-message error" role="alert">{error}</p>;
  return <section className="deck-panel panel ps5-games" aria-labelledby="ps5-games-heading">
    <div className="deck-panel-head">
      <div><h2 id="ps5-games-heading">Juegos para la PS5</h2><p>{searching?'Buscando juegos compatibles…':found?DECK[found.deck]:'Buscamos los juegos que les faltan a tus ports.'}</p></div>
      <div className="deck-actions"><button type="button" className="btn" disabled={disabled||searching} onClick={()=>void search()}>{searching?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>} Buscar juegos</button></div>
    </div>
    {!shown&&messages}
    {found&&!ready.length&&<p className="helper">{missing.length?'No encontramos juegos compatibles para los ports que todavía no tienen el suyo.':'A ningún port instalado le falta su juego.'}</p>}
    {ready.length>0&&<ul className="folder-list">{ready.map(port=>{const app=appOf(port.app);return <li key={port.app}>
      <Icon src={app.icon} name={app.name}/>
      <span><strong>{app.name}</strong><small>Necesita {port.needs}.</small>{port.note&&<small>{port.note}</small>}</span>
      <div className="ps5-options">{port.options.map(option=><div key={option.key} className="ps5-option">
        <span>{option.name}<small>{place(option.source)} · {bytes(option.size)}{option.state==='maybe'?' · Puede no funcionar':''}</small>{option.reason&&<small>{option.reason}</small>}</span>
        {button(option.key,option.name,port.app)}
      </div>)}</div>
    </li>;})}</ul>}
    {groups.length>0&&<><h3>Emuladores</h3><ul className="folder-list">{groups.map(([id,list])=>{const app=appOf(id),games=list.flatMap(item=>item.games),pending=games.filter(game=>!game.there).length,without=list.filter(item=>item.bios==='missing');return <li key={id}>
      <Icon src={app.icon} name={app.name}/>
      <span><strong>{app.name}</strong><small>{pending?count(pending,'juego','juegos')+(list.length>1?' de '+number(list.filter(item=>item.games.length).length)+' consolas':' de '+list[0].label)+' para pasar':games.length?'Ya tiene todos tus juegos':'No encontramos juegos de '+list[0].label}</small>{[...new Set(list.map(item=>item.note).filter(Boolean))].map(note=><small key={note}>{note}</small>)}{without.length>0&&<small>Falta la BIOS de {without.map(item=>item.label).join(', ')} y no encontramos una para pasarle.</small>}</span>
      {list.some(item=>item.pack)&&<div className="ps5-options">{list.map(({label,pack})=>pack&&<div key={label} className="ps5-option">
        <span>BIOS de {label}<small>{[...(pack.regions.length?[pack.regions.join(', ')]:[]),pack.sources.map(place).join(' y ').replace(' y En',' y en'),bytes(pack.size)].join(' · ')}</small></span>
        {button(pack.key,'BIOS de '+label,id)}
      </div>)}</div>}
      {list.some(item=>item.own.length)&&<div className="ps5-options">{list.flatMap(item=>item.own).map(own=>{const keys=own.system==='switchkeys',name=keys?'Tu archivo de claves':'Tu firmware';return <div key={own.system} className="ps5-option">
        <span>{keys?'Tus claves de Switch':'Tu firmware de Switch'}<small>{own.source?[place(own.source),count(own.files,'archivo','archivos'),bytes(own.size)].join(' · '):'Hace falta para jugar. Elegí '+(keys?'tu prod.keys y, si lo tenés, title.keys.':'el .zip o todos los archivos .nca.')}</small></span>
        <div className="ps5-own">{own.key&&button(own.key,name,id)}<button type="button" className={own.key?'btn text':'btn'} aria-label={'Elegir '+name.toLowerCase()} disabled={disabled||searching} onClick={()=>void choose(own,id)}>{own.key?'Elegir otro':'Elegir'}</button></div>
      </div>;})}</div>}
      {games.length>0&&<button type="button" className="btn" onClick={()=>setOpen(id)}>Elegir juegos</button>}
    </li>;})}</ul></>}
    {found&&found.suggested.length>0&&<details className="ps5-missing"><summary>Consolas sin emulador en la PS5 · {number(found.suggested.reduce((sum,item)=>sum+item.consoles.length,0))}</summary>
      <p className="helper">Tenés juegos de estas consolas. Instalá un emulador desde Catálogo, o bajá su .zip y agregalo con Importar .zip.</p>
      <ul className="folder-list">{found.suggested.map(item=><li key={item.id}>
        <span><strong>{item.name}</strong><small>{item.consoles.map(entry=>entry.label+': '+count(entry.games,'juego','juegos')).join(' · ')}</small></span>
        <button type="button" className="btn" aria-label={'Ver descargas de '+item.name} onClick={()=>void api('external',{url:item.url}).catch(cause=>setError((cause as Error).message))}><ExternalLink size={17} aria-hidden="true"/> Ver descargas</button>
      </li>)}</ul></details>}
    {missing.length>0&&<details className="ps5-missing"><summary>Sin juego compatible · {number(missing.length)}</summary><ul className="folder-list">{missing.map(port=>{const app=appOf(port.app);return <li key={port.app}>
      <Icon src={app.icon} name={app.name}/>
      <span><strong>{app.name}</strong><small>Necesita {port.needs}.</small>{port.rejected.map(item=><small key={item.source+item.name}>Encontramos {item.name}, pero no sirve. {item.reason}</small>)}</span>
    </li>;})}</ul></details>}
    {shown&&shown.length>0&&<Modal title="Elegir juegos" subtitle={appOf(open).name} wide onClose={()=>setOpen('')}>
      {messages}
      <GamePicker emulators={shown} free={found?.free??null} disabled={disabled||searching} onSend={items=>{send(items,open);setOpen('');}}/>
    </Modal>}
  </section>;
}
