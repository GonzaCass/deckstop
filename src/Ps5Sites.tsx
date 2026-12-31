import {useCallback,useEffect,useState} from 'react';
import {ExternalLink,LoaderCircle,Search,X} from 'lucide-react';
import {api} from './api';

type Site={port:number;name:string;open:boolean};

/** The pages the PS5 serves. They are looked for on opening PS5 and on coming back to the window, and remembered for the next time. */
export function Ps5Sites(){
  const [sites,setSites]=useState<Site[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(0);
  const [error,setError]=useState('');
  const look=useCallback(async(every=false)=>{
    if(every){setBusy(true);setProgress(0);}
    try{setSites(await api<Site[]>('lookPs5Sites',{every}));setError('');}
    catch(cause){if(every)setError((cause as Error).message);}
    finally{if(every)setBusy(false);}
  },[]);
  useEffect(()=>{
    void look();
    const back=()=>void look();
    window.addEventListener('focus',back);
    return()=>window.removeEventListener('focus',back);
  },[look]);
  useEffect(()=>window.todojuegos?.onDeckProgress(event=>{if(event.id==='ps5-sites'&&event.total)setProgress(event.done/event.total);}),[]);
  const act=(method:string,port:number)=>void api<Site[]|null>(method,{port}).then(next=>{setError('');if(next)setSites(next);}).catch(cause=>setError((cause as Error).message));
  if(!sites)return null;
  return <section className="deck-panel panel ps5-sites" aria-labelledby="ps5-sites-heading">
    <div className="deck-panel-head">
      <div><h2 id="ps5-sites-heading">Sitios de la PS5</h2><p>{sites.some(site=>site.open)?'Páginas que levantan los .elf y los homebrews. Se guardan solas.':'Ahora no hay ningún sitio abierto.'}</p></div>
      <div className="deck-actions"><button type="button" className="btn" disabled={busy} onClick={()=>void look(true)}>{busy?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>} {busy?'Buscando '+Math.round(progress*100)+' %':'Buscar en todos los puertos'}</button></div>
    </div>
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    {sites.length>0&&<ul>{sites.map(site=><li key={site.port} data-open={site.open}>
      <button type="button" className="btn" disabled={!site.open} onClick={()=>act('openPs5Site',site.port)}><ExternalLink size={17} aria-hidden="true"/> {site.name} <small>{site.open?site.port:'cerrado'}</small></button>
      {!site.open&&<button type="button" className="btn" title="Olvidar" aria-label={'Olvidar '+site.name} onClick={()=>act('forgetPs5Site',site.port)}><X size={17} aria-hidden="true"/></button>}
    </li>)}</ul>}
  </section>;
}
