import {useSyncExternalStore} from 'react';
import {api,bytes} from './api';

/** What copies or changes something on the PS5, one at a time, whatever page is open. */
export type Ps5Task={
  id:number;key:string;name:string;icon:string;
  /** What it is doing, as "Actualizando". */
  verb:string;
  status:'waiting'|'running'|'done'|'failed'|'cancelled';
  phase:string;share:number;detail:string;message:string;
  cancellable:boolean;
};
export type Step={detail?:string;share?:number};
type Work={
  key:string;name:string;icon?:string;verb:string;
  /** Returns what to say when it ends. `stopped` is true once the person cancels. */
  run:(show:(step:Step)=>void,stopped:()=>boolean)=>Promise<string>;
  /** Asks the program to stop what is running. */
  cancel?:string;
  /** The versions of the console changed: they are asked again once, after the last one. */
  versions?:boolean;
};
type Entry={task:Ps5Task;work:Work;stopped:boolean};

let entries:Entry[]=[],tasks:Ps5Task[]=[],ids=0,working=false,reread=false,rounds=0;
const listeners=new Set<()=>void>();
function publish(){tasks=entries.map(entry=>entry.task);for(const listener of listeners)listener();}
function change(entry:Entry,values:Partial<Ps5Task>){entry.task={...entry.task,...values};publish();}
const open=(task:Ps5Task)=>task.status==='waiting'||task.status==='running';

async function work(){
  if(working)return;
  working=true;
  try{
    for(let entry;(entry=entries.find(item=>item.task.status==='waiting'));){
      const current=entry;
      change(current,{status:'running',detail:'Preparando…'});
      try{
        const message=await current.work.run(step=>change(current,{...step.detail!==undefined&&{detail:step.detail},...step.share!==undefined&&{share:step.share}}),()=>current.stopped);
        change(current,{status:current.stopped&&!message?'cancelled':'done',message:message||'Cancelado.',share:1,detail:''});
        if(current.work.versions)reread=true;
      }catch(cause){
        const message=(cause as Error).message;
        change(current,current.stopped&&/cancelad/i.test(message)?{status:'cancelled',message:'Cancelado. No se cambió nada.',detail:''}:{status:'failed',message,detail:''});
      }
      if(reread&&!entries.some(item=>item.task.status==='waiting'&&item.work.versions)){
        reread=false;
        try{await api('rereadPs5');}catch{/* the button to read the list remains */}
        rounds++;publish();
      }
    }
  }finally{working=false;}
}

/** Add to the queue. Something that is already there is not added twice. */
export function addPs5Tasks(list:Work[]){
  const busy=new Set(entries.filter(entry=>open(entry.task)).map(entry=>entry.task.key));
  const fresh=list.filter(item=>!busy.has(item.key)),again=new Set(fresh.map(item=>item.key));
  const icons=new Map(entries.map(entry=>[entry.task.key,entry.task.icon]));
  entries=[...entries.filter(entry=>open(entry.task)||!again.has(entry.task.key)),
    ...fresh.map(item=>({work:item,stopped:false,task:{id:++ids,key:item.key,name:item.name,icon:item.icon||icons.get(item.key)||'',verb:item.verb,status:'waiting' as const,phase:'',share:0,detail:'',message:'',cancellable:Boolean(item.cancel)}}))];
  publish();void work();
}
export function cancelPs5Task(id:number){
  const entry=entries.find(item=>item.task.id===id);
  if(!entry||!open(entry.task))return;
  entry.stopped=true;
  if(entry.task.status==='waiting')change(entry,{status:'cancelled',message:'Cancelado.'});
  else if(entry.work.cancel)void api(entry.work.cancel).catch(()=>{});
}
export function clearPs5Tasks(){entries=entries.filter(entry=>open(entry.task));publish();}

const PHASES:Record<string,string>={download:'Descargando',compare:'Viendo qué cambió'};
window.todojuegos?.onDeckProgress(event=>{
  if(!event.id.startsWith('ps5-')||event.id==='ps5-sites')return;
  const entry=entries.find(item=>item.task.status==='running');
  if(!entry||entry.work.key.startsWith('batch/')&&!['ps5-game','ps5-saves'].includes(event.id))return;
  const share=event.total?event.done/event.total:0,phase=event.phase||'';
  const detail=event.id==='ps5-game'&&event.total?(event.count||1)>1?'Juego '+((event.index||0)+1)+' de '+event.count+' · '+bytes(event.done)+' de '+bytes(event.total):bytes(event.done)+' de '+bytes(event.total):PHASES[phase]||(phase==='install'?event.count?'Copiando '+Math.min((event.index||0)+1,event.count)+' de '+event.count+' archivos':'Instalando':'');
  change(entry,{share,phase,...detail&&{detail}});
});

const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
export const usePs5Tasks=()=>useSyncExternalStore(subscribe,()=>tasks);
/** The task of something that is waiting or running, if there is one. */
export const taskOf=(list:Ps5Task[],key:string)=>list.find(task=>task.key===key&&open(task));
/** Changes each time a task ends or the versions are read again. Empty while nothing has ended. */
export const endedOf=(list:Ps5Task[])=>{const ids=list.filter(task=>!open(task)).map(task=>task.id).join();return ids||rounds?ids+'|'+rounds:'';};
export const isOpen=open;
