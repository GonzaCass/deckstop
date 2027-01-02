import {useState} from 'react';
import {Check,ChevronDown,ChevronUp,LoaderCircle,TriangleAlert,X} from 'lucide-react';
import {Icon} from './Ps5Panel';
import {cancelPs5Task,clearPs5Tasks,isOpen,usePs5Tasks,type Ps5Task} from './ps5Tasks';

const percent=(task:Ps5Task)=>Math.floor(task.share*100)+' %';
/** In the place of a button, while its task waits or runs. */
export function TaskState({task}:{task:Ps5Task}){
  return <span className="ps5-task-state">{task.status==='waiting'?'En espera':<><LoaderCircle size={16} className="spin" aria-hidden="true"/> {percent(task)}</>}</span>;
}
function Row({task}:{task:Ps5Task}){
  return <li data-status={task.status}>
    <Icon src={task.icon} name={task.name}/>
    <span><strong>{task.name}</strong><small>{task.status==='waiting'?'En espera':task.status==='running'?task.verb+(task.detail&&' · '+task.detail):task.message}</small>
      {task.status==='running'&&<progress value={task.share*100} max={100} aria-label={task.verb+' '+task.name}/>}</span>
    {task.status==='running'&&<b>{percent(task)}</b>}
    {task.status==='done'&&<Check size={18} aria-label="Listo"/>}
    {task.status==='failed'&&<TriangleAlert size={18} aria-label="No se pudo"/>}
    {(task.status==='waiting'||task.status==='running'&&task.cancellable&&task.share<1)&&<button type="button" className="icon-btn" aria-label={'Cancelar '+task.name} title="Cancelar" onClick={()=>cancelPs5Task(task.id)}><X size={17} aria-hidden="true"/></button>}
  </li>;
}
/** What the PS5 is doing, minimized in a corner of every page. */
export function Ps5Tray(){
  const tasks=usePs5Tasks();
  const [open,setOpen]=useState(false);
  if(!tasks.length)return null;
  const now=tasks.find(task=>task.status==='running'),left=tasks.filter(isOpen).length,failed=tasks.filter(task=>task.status==='failed').length;
  const title=now?now.verb+' '+now.name:left?'En espera':failed?failed===1?'Una tarea de la PS5 no se pudo completar':failed+' tareas de la PS5 no se pudieron completar':'PS5: todo listo';
  return <section className="ps5-tray" aria-label="Tareas de la PS5" data-failed={!left&&failed>0}>
    {open&&<div className="ps5-tray-list">
      {left>0&&<p className="helper">Podés seguir usando Deckstop o minimizarlo. No apagues la PS5.</p>}
      <ul>{tasks.map(task=><Row key={task.id} task={task}/>)}</ul>
    </div>}
    <div className="ps5-tray-bar">
      <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>
        {now?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:failed?<TriangleAlert size={17} aria-hidden="true"/>:<Check size={17} aria-hidden="true"/>}
        <span role="status">{title}</span>{now&&<b>{percent(now)}</b>}{left>1&&<small>{left-1} más</small>}
        {open?<ChevronDown size={17} aria-hidden="true"/>:<ChevronUp size={17} aria-hidden="true"/>}
      </button>
      {!left&&<button type="button" aria-label="Quitar las tareas terminadas" title="Quitar" onClick={()=>{setOpen(false);clearPs5Tasks();}}><X size={17} aria-hidden="true"/></button>}
    </div>
  </section>;
}
