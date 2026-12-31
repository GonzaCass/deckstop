import {useCallback,useEffect,useMemo,useState} from 'react';
import {Check,Download,LoaderCircle,Search,X} from 'lucide-react';
import {api,bytes,number} from './api';
import type {DeckModal} from './DeckLink';
import {Icon} from './Ps5Panel';

type Offer={kind:string;id:string;name:string;author:string;note:string;version:string;size:number;icon:string;there:string};
type Catalog={offers:Offer[];manual:string[];manager:boolean};
const KINDS=[['consoles','Ports de consolas'],['pc','Ports de PC'],['emulators','Emuladores'],['games','Juegos homebrew'],['media','Video y música'],['tools','Utilidades'],['elf','Archivos .elf']] as const;
const plain=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

/** Homebrew and .elf files that can be downloaded and installed on the PS5 in one step. */
export function Ps5Catalog({Modal,onInstalled,onClose}:{Modal:DeckModal;onInstalled:(name:string,elf:boolean)=>void;onClose:()=>void}){
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [kind,setKind]=useState('consoles');
  const [search,setSearch]=useState('');
  const [busy,setBusy]=useState<Offer|null>(null);
  const [progress,setProgress]=useState({phase:'',share:0});
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const load=useCallback(async()=>{
    setError('');
    try{setCatalog(await api<Catalog>('ps5Catalog'));}catch(cause){setError((cause as Error).message);}
  },[]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>window.todojuegos?.onDeckProgress(event=>{if(event.id==='ps5-catalog')setProgress({phase:event.phase||'',share:event.total?event.done/event.total:0});}),[]);
  const wanted=plain(search.trim());
  // A search looks in every group.
  const shown=useMemo(()=>(catalog?.offers||[]).filter(offer=>wanted?plain(offer.name+' '+offer.author+' '+offer.note).includes(wanted):offer.kind===kind).sort((a,b)=>Number(Boolean(a.there))-Number(Boolean(b.there))),[catalog,kind,wanted]);
  async function install(offer:Offer){
    setBusy(offer);setProgress({phase:'download',share:0});setError('');setNotice('');
    try{
      setCatalog(await api<Catalog>('installPs5Offer',{kind:offer.kind,id:offer.id}));
      setNotice(offer.name+(offer.kind==='elf'?' ya está en Payload Manager. Cargalo desde ahí.':' quedó instalado. Va a aparecer en el inicio de la PS5 en unos segundos.'));
      onInstalled(offer.name,offer.kind==='elf');
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(null);}
  }
  const downloading=progress.phase==='download';
  return <Modal title="Catálogo para la PS5" subtitle="Homebrews de prosperostore.net y .elf de Payload Manager" wide onClose={onClose}>
    {busy&&<div className="ps5-sending">
      <div><strong role="status">{downloading?'Descargando ':'Instalando '}{busy.name}</strong><small>{downloading?'De la página de su proyecto.':'Copiando y comprobando. No apagues la PS5.'}</small></div>
      {downloading&&<button type="button" className="btn" onClick={()=>void api('cancelPs5Offer').catch(()=>{})}><X size={17} aria-hidden="true"/> Cancelar</button>}
      <progress value={progress.share*100} max={100} aria-label="Instalación en la PS5"/>
    </div>}
    {error&&<p className="deck-message error" role="alert">{error}{!catalog&&<> <button type="button" className="link-button" onClick={()=>void load()}>Probar otra vez</button></>}</p>}
    {notice&&<p className="deck-message" role="status">{notice}</p>}
    {!catalog?!error&&<p className="helper" role="status"><LoaderCircle size={17} className="spin" aria-hidden="true"/> Cargando el catálogo…</p>:<>
      <div className="deck-games-tools"><label className="deck-search"><Search size={19} aria-hidden="true"/><input aria-label="Buscar en el catálogo" placeholder="Buscar en todo el catálogo…" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)}/></label></div>
      {!wanted&&<div className="tabs" role="group" aria-label="Tipo">{KINDS.map(([id,label])=><button key={id} type="button" aria-pressed={kind===id} onClick={()=>setKind(id)}>{label} · {number(catalog.offers.filter(offer=>offer.kind===id&&!offer.there).length)}</button>)}</div>}
      {!shown.length&&<p className="deck-empty">Nada coincide con la búsqueda.</p>}
      {kind==='elf'&&!wanted&&<p className="helper">{!catalog.manager?'La PS5 no tiene Payload Manager, que es el que carga estos archivos.':catalog.manual.length>0&&'Dependen del firmware y se instalan desde Payload Manager: '+catalog.manual.join(', ')+'.'}</p>}
      <ul className="folder-list ps5-catalog">{shown.map(offer=><li key={offer.kind+offer.id}>
        <Icon src={offer.icon} name={offer.name}/>
        <span><strong>{offer.name}</strong><small>{[offer.version,offer.size&&bytes(offer.size),offer.author].filter(Boolean).join(' · ')}</small><small>{offer.note}</small></span>
        {offer.there?<span className="badge green"><Check size={12} aria-hidden="true"/> En la PS5{plain(offer.there)!==plain(offer.name)&&': '+offer.there}</span>
          :<button type="button" className="btn" aria-label={'Instalar '+offer.name} disabled={Boolean(busy)||offer.kind==='elf'&&!catalog.manager} onClick={()=>void install(offer)}>{busy===offer?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Download size={17} aria-hidden="true"/>} Instalar</button>}
      </li>)}</ul>
    </>}
  </Modal>;
}
