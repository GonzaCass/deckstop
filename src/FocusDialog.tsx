import {useEffect, useId, useState} from 'react';
import {Monitor, Play, Volume2} from 'lucide-react';
import {api} from './api';

export type FocusTarget = {title:string; launcherId?:string; fileId?:string; portId?:string};
type Status = {active:boolean; message:string};
type MonitorInfo = {id:string; width:number; height:number; x:number; y:number; primary:boolean};
type Devices = {monitors:MonitorInfo[]; audio:{id:string; name:string}[]; audioAvailable:boolean; preferences:{monitor?:string; audio?:string}; status:Status};

export function FocusDialog({target,Modal,close}:{target:FocusTarget;Modal:React.ComponentType<any>;close:()=>void}) {
  const [devices,setDevices]=useState<Devices>();
  const [monitor,setMonitor]=useState('');
  const [audio,setAudio]=useState('');
  const [state,setState]=useState<Status>();
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const hintId=useId();

  useEffect(()=>{
    let live=true;
    api<Devices>('focusDevices').then(data=>{
      if(!live)return;
      setDevices(data);
      setState(data.status);
      setMonitor(data.monitors.find(item=>item.id===data.preferences.monitor)?.id||'');
      setAudio(data.audio.find(item=>item.id===data.preferences.audio)?.id||'');
    }).catch(error=>{if(live)setError(error.message);});
    return()=>{live=false;};
  },[]);

  useEffect(()=>{
    if(!state?.active)return;
    const timer=window.setInterval(()=>{void api<Status>('focusStatus').then(setState).catch(()=>{});},1000);
    return()=>window.clearInterval(timer);
  },[state?.active]);

  async function action(method:'focusStart'|'focusStop'){
    setPending(true);
    setError('');
    try{setState(await api<Status>(method,{...target,monitor,audio}));}
    catch(error){setError((error as Error).message);}
    finally{setPending(false);}
  }

  return <Modal title="Modo Focus" subtitle={target.title} onClose={close} footer={<>
    <button className="btn" type="button" onClick={close}>Cerrar</button>
    {state?.active?<button className="btn" type="button" disabled={pending} onClick={()=>void action('focusStop')}>Terminar Focus</button>:
      <button className="btn primary" type="button" disabled={pending||!devices||(!monitor&&!audio)} onClick={()=>void action('focusStart')}><Play size={17}/>Jugar con Focus</button>}
  </>}>
    {!devices&&!error&&<p role="status">Detectando las pantallas y el audio de Windows…</p>}
    {devices&&<fieldset className="focus-options" disabled={pending||state?.active} aria-describedby={hintId}>
      <label className="focus-option"><Monitor size={21}/><span>Pantalla<select value={monitor} onChange={event=>setMonitor(event.target.value)}>
        <option value="">Usar la pantalla habitual</option>
        {devices.monitors.map(item=><option key={item.id} value={item.id}>{item.id.replace(/^.*DISPLAY/,'Pantalla ')} · {item.width} × {item.height}{item.primary?' · Principal':''}</option>)}
      </select></span></label>
      <label className="focus-option"><Volume2 size={21}/><span>Salida de audio<select disabled={!devices.audioAvailable} value={audio} onChange={event=>setAudio(event.target.value)}>
        <option value="">Usar el audio habitual</option>
        {devices.audio.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></span></label>
      <p id={hintId} className="helper">{devices.audioAvailable?'La salida de Windows cambia durante la sesión y se restablece al cerrar el juego.':'Windows no devolvió la lista de salidas de audio. Podés usar Focus solo para la pantalla.'}</p>
    </fieldset>}
    {state?.message&&<p className="focus-status" role="status">{state.message}</p>}
    {error&&<p className="error-box" role="alert">{error}</p>}
  </Modal>;
}
