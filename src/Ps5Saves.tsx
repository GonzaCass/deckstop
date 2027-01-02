import {useCallback,useEffect,useRef,useState} from 'react';
import {Archive,FolderOpen,History,LoaderCircle,Search,UserRound} from 'lucide-react';
import {api,bytes,number} from './api';
import type {DeckModal} from './DeckLink';
import {Icon} from './Ps5Panel';
import {TaskState} from './Ps5Tray';
import {addPs5Tasks,endedOf,taskOf,usePs5Tasks} from './ps5Tasks';

type Game={key:string;title:string;platform:string;name:string;icon:string;saves:number;size:number;modified:string;
  backup:{copies:number;last:{id:string;created:string}|null;state:'none'|'current'|'changed'}};
type User={id:string;name:string;games:Game[]};
type Reply={created?:boolean;cancelled?:boolean;full?:string;view:User[]};
type Version={id:string;created:string;size:number;saves:{name:string;detail:string;modified:string}[]};
const when=(value:string)=>value&&!Number.isNaN(Date.parse(value))?new Date(value).toLocaleString('es-AR',{dateStyle:'medium',timeStyle:'short'}):'';
const count=(value:number,singular:string,plural:string)=>number(value)+' '+(value===1?singular:plural);

function Copies({game,user,Modal,onClose}:{game:Game;user:string;Modal:DeckModal;onClose:()=>void}){
  const [versions,setVersions]=useState<Version[]>([]);
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    api<Version[]>('ps5UserSaveVersions',{key:game.key}).then(value=>{if(live)setVersions(value);}).catch(cause=>{if(live)setError((cause as Error).message);});
    return()=>{live=false;};
  },[game.key]);
  return <Modal title={'Copias de '+user} subtitle={game.name+' · '+game.platform} onClose={onClose}>
    <p className="helper">Están en esta PC. La PS5 las guarda cifradas, así que solo sirven para esta consola y este usuario. Deckstop todavía no las devuelve a la PS5.</p>
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    <ul className="folder-list">{versions.map(version=><li key={version.id}>
      <span>{when(version.created)}<small>{bytes(version.size)}</small>
        {version.saves.length>0&&<details><summary>{count(version.saves.length,'partida','partidas')}</summary>{version.saves.map((save,index)=><small key={index}>{[save.name,save.detail,when(save.modified)].filter(Boolean).join(' · ')}</small>)}</details>}
      </span>
      <button type="button" className="btn" onClick={()=>void api('revealPs5UserSave',{key:game.key,version:version.id}).catch(cause=>setError((cause as Error).message))}><FolderOpen size={17} aria-hidden="true"/> Abrir carpeta</button>
    </li>)}</ul>
  </Modal>;
}

/** Saved games of the games of the console, apart for each user. */
export function Ps5Saves({Modal,ready,disabled,onBusy}:{Modal:DeckModal;ready:boolean;disabled:boolean;onBusy:(value:boolean)=>void}){
  const [users,setUsers]=useState<User[]|null>(null);
  const [chosen,setChosen]=useState('');
  const [searching,setSearching]=useState(false);
  const tasks=usePs5Tasks(),ended=endedOf(tasks);
  const [error,setError]=useState('');
  const [versions,setVersions]=useState<Game|null>(null);
  const first=useRef(true),asked=useRef(new Set<string>());
  const busy=useRef(onBusy);busy.current=onBusy;
  const pictures=useCallback(async(id:string)=>{
    if(!id||asked.current.has(id))return;
    asked.current.add(id);
    try{setUsers(await api<User[]>('loadPs5SaveIcons',{user:id}));}catch{/* the initial is shown instead */}
  },[]);
  const search=useCallback(async()=>{
    setSearching(true);setError('');busy.current(true);asked.current.clear();
    try{
      const found=await api<User[]>('findPs5Saves');
      setUsers(found);
      const id=found[0]?.id||'';
      setChosen(last=>found.some(user=>user.id===last)?last:id);
      await pictures(id);
    }catch(cause){setError((cause as Error).message);}
    finally{setSearching(false);busy.current(false);}
  },[pictures]);
  useEffect(()=>{if(first.current&&ready&&!disabled){first.current=false;void search();}},[ready,disabled,search]);
  useEffect(()=>{if(ended)api<User[]|null>('ps5UserSaves').then(value=>{if(value)setUsers(value);}).catch(()=>{});},[ended]);
  const user=users?.find(item=>item.id===chosen)||users?.[0],pending=user?.games.filter(game=>game.backup.state!=='current')||[];
  const locked=disabled||searching;
  const keyOf=(list:Game[])=>'batch/saves/'+(list.length===1?list[0].key:chosen),all=taskOf(tasks,'batch/saves/'+chosen);
  function choose(id:string){
    setChosen(id);
    if(asked.current.has(id)||locked)return;
    onBusy(true);void pictures(id).finally(()=>onBusy(false));
  }
  function copy(list:Game[]){
    if(!user)return;
    const one=list.length===1?list[0]:null;
    addPs5Tasks([{key:keyOf(list),name:one?one.name:'Partidas de '+user.name,icon:one?.icon,verb:'Copiando partidas',cancel:'cancelPs5UserSaves',run:async(show,stopped)=>{
      const failed:string[]=[];let created=0,same=0;
      for(const [index,game] of list.entries()){
        if(stopped())break;
        show({detail:list.length>1?number(index+1)+' de '+number(list.length)+' · '+game.name:'No abras el juego en la PS5',share:0});
        try{
          const reply=await api<Reply>('backupPs5UserSaves',{key:game.key});
          if(reply.cancelled)break;
          if(reply.full){failed.push(reply.full);break;}
          if(reply.created)created++;else same++;
        }catch(cause){failed.push(game.name+': '+(cause as Error).message);if(failed.length>4)break;}
      }
      const text=created?count(created,'copia nueva guardada','copias nuevas guardadas')+' en esta PC.':same?'Las partidas son iguales a la última copia.':'';
      if(failed.length)throw Error([text,...failed].filter(Boolean).join(' '));
      return [stopped()&&text?'Cancelado.':'',text].filter(Boolean).join(' ');
    }}]);
  }
  return <section className="deck-panel panel ps5-saves" aria-labelledby="ps5-saves-heading">
    <div className="deck-panel-head">
      <div><h2 id="ps5-saves-heading">Partidas por usuario</h2><p>{searching?'Leyendo las partidas de cada usuario…':'Partidas de tus juegos de PS5 y PS4. Las copias se guardan en esta PC.'}</p></div>
      <div className="deck-actions">
        <button type="button" className="btn" disabled={locked} onClick={()=>void search()}>{searching?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>} Buscar partidas</button>
        {all?<TaskState task={all}/>:user&&<button type="button" className="btn primary" disabled={!pending.length} onClick={()=>copy(pending)}><Archive size={17} aria-hidden="true"/> {pending.length?'Copiar todas ('+number(pending.length)+' · '+bytes(pending.reduce((sum,game)=>sum+game.size,0))+')':'Partidas al día'}</button>}
      </div>
    </div>
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    {users&&!users.length&&<p className="deck-empty">No encontramos partidas de juegos en la PS5.</p>}
    {user&&<><div className="tabs" role="group" aria-label="Usuario de la PS5">
      {users?.map(item=><button key={item.id} type="button" aria-pressed={item.id===user.id} onClick={()=>choose(item.id)}><UserRound size={15} aria-hidden="true"/> {item.name} · {number(item.games.length)}</button>)}
    </div>
    <ul className="folder-list ps5-list">{user.games.map(game=>{const current=game.backup.state==='current';return <li key={game.key}>
      <Icon src={game.icon} name={game.name}/>
      <span><strong>{game.name}</strong><small>{game.platform} · {game.title}</small></span>
      <span className="ps5-state">
        <small>{count(game.saves,'partida','partidas')} · {bytes(game.size)}{when(game.modified)&&' · '+when(game.modified)}</small>
        <small>{game.backup.state==='none'?'Sin copia en esta PC':current?'Copia al día':'Cambió desde la última copia'}</small>
      </span>
      <span className="ps5-buttons">
        {game.backup.copies>0&&<button type="button" className="btn" aria-label={'Ver copias de '+game.name} title="Ver copias" onClick={()=>setVersions(game)}><History size={17} aria-hidden="true"/> {number(game.backup.copies)}</button>}
        {taskOf(tasks,keyOf([game]))?<TaskState task={taskOf(tasks,keyOf([game]))!}/>
          :<button type="button" className="btn" aria-label={'Copiar partidas de '+game.name} disabled={current||Boolean(all)} onClick={()=>copy([game])}><Archive size={17} aria-hidden="true"/> {current?'Al día':'Copiar'}</button>}
      </span>
    </li>;})}</ul></>}
    {versions&&user&&<Copies game={versions} user={user.name} Modal={Modal} onClose={()=>setVersions(null)}/>}
  </section>;
}
