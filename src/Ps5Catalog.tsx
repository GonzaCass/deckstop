import {useCallback,useEffect,useMemo,useState} from 'react';
import {Check,Download,LoaderCircle,Search} from 'lucide-react';
import {api,bytes,number} from './api';
import type {DeckModal} from './DeckLink';
import {Icon} from './Ps5Panel';
import {TaskState} from './Ps5Tray';
import {addPs5Tasks,endedOf,taskOf,usePs5Tasks} from './ps5Tasks';

type Offer={kind:string;id:string;name:string;author:string;note:string;version:string;size:number;icon:string;there:string};
type Catalog={offers:Offer[];manual:string[];manager:boolean};
const KINDS=[['consoles','Ports de consolas'],['pc','Ports de PC'],['emulators','Emuladores'],['games','Juegos homebrew'],['media','Video y música'],['tools','Utilidades'],['elf','Archivos .elf']] as const;
const plain=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

/** Homebrew and .elf files that can be downloaded and installed on the PS5 in one step. */
export function Ps5Catalog({Modal,onClose}:{Modal:DeckModal;onClose:()=>void}){
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [kind,setKind]=useState('consoles');
  const [search,setSearch]=useState('');
  const tasks=usePs5Tasks(),ended=endedOf(tasks);
  const [error,setError]=useState('');
  const load=useCallback(async()=>{
    setError('');
    try{setCatalog(await api<Catalog>('ps5Catalog'));}catch(cause){setError((cause as Error).message);}
  },[]);
  useEffect(()=>{void load();},[load,ended]);
  const wanted=plain(search.trim());
  // A search looks in every group.
  const shown=useMemo(()=>(catalog?.offers||[]).filter(offer=>wanted?plain(offer.name+' '+offer.author+' '+offer.note).includes(wanted):offer.kind===kind).sort((a,b)=>Number(Boolean(a.there))-Number(Boolean(b.there))),[catalog,kind,wanted]);
  const keyOf=(offer:Offer)=>'offer/'+offer.kind+'/'+offer.id;
  const install=(offer:Offer)=>addPs5Tasks([{key:keyOf(offer),name:offer.name,icon:offer.icon,verb:'Instalando',cancel:'cancelPs5Offer',run:async()=>{
    await api('installPs5Offer',{kind:offer.kind,id:offer.id});
    return offer.kind==='elf'?'Ya está en Payload Manager. Cargalo desde ahí.':'Instalado. Va a aparecer en el inicio de la PS5 en unos segundos.';
  }}]);
  return <Modal title="Catálogo para la PS5" subtitle="Homebrews de prosperostore.net y .elf de Payload Manager" wide onClose={onClose}>
    {error&&<p className="deck-message error" role="alert">{error}{!catalog&&<> <button type="button" className="link-button" onClick={()=>void load()}>Probar otra vez</button></>}</p>}
    {!catalog?!error&&<p className="helper" role="status"><LoaderCircle size={17} className="spin" aria-hidden="true"/> Cargando el catálogo…</p>:<>
      <div className="deck-games-tools"><label className="deck-search"><Search size={19} aria-hidden="true"/><input aria-label="Buscar en el catálogo" placeholder="Buscar en todo el catálogo…" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)}/></label></div>
      {!wanted&&<div className="tabs" role="group" aria-label="Tipo">{KINDS.map(([id,label])=><button key={id} type="button" aria-pressed={kind===id} onClick={()=>setKind(id)}>{label} · {number(catalog.offers.filter(offer=>offer.kind===id&&!offer.there).length)}</button>)}</div>}
      {!shown.length&&<p className="deck-empty">Nada coincide con la búsqueda.</p>}
      {kind==='elf'&&!wanted&&<p className="helper">{!catalog.manager?'La PS5 no tiene Payload Manager, que es el que carga estos archivos.':catalog.manual.length>0&&'Dependen del firmware y se instalan desde Payload Manager: '+catalog.manual.join(', ')+'.'}</p>}
      <ul className="folder-list ps5-catalog">{shown.map(offer=><li key={offer.kind+offer.id}>
        <Icon src={offer.icon} name={offer.name}/>
        <span><strong>{offer.name}</strong><small>{[offer.version,offer.size&&bytes(offer.size),offer.author].filter(Boolean).join(' · ')}</small><small>{offer.note}</small></span>
        {offer.there?<span className="badge green"><Check size={12} aria-hidden="true"/> En la PS5{plain(offer.there)!==plain(offer.name)&&': '+offer.there}</span>
          :taskOf(tasks,keyOf(offer))?<TaskState task={taskOf(tasks,keyOf(offer))!}/>
          :<button type="button" className="btn" aria-label={'Instalar '+offer.name} disabled={offer.kind==='elf'&&!catalog.manager} onClick={()=>install(offer)}><Download size={17} aria-hidden="true"/> Instalar</button>}
      </li>)}</ul>
    </>}
  </Modal>;
}
