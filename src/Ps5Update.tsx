import {ArrowRight,Download,Undo2} from 'lucide-react';
import type {DeckModal} from './DeckLink';
import {Icon} from './Ps5Panel';
import {TaskState} from './Ps5Tray';
import type {Ps5Task} from './ps5Tasks';

export type Elf={key:string;name:string;file:string;version:string;latest:string;state:'none'|'unknown'|'current'|'update'|'failed';origin:''|'list'|'project'|'app'|'manual';notes:string;icon:string;previous:boolean};
/** Something of the PS5 that changes to another version. */
export type Change={key:string;name:string;icon:string;from:string;to:string;notes:string;saves:boolean;sure:boolean};

/** What changes, with its notes, before doing it: an update of one or several, or going back to the version before. */
export function Ps5Update({items,back,task,Modal,onConfirm,onClose}:{items:Change[];back:boolean;task?:Ps5Task;Modal:DeckModal;onConfirm:()=>void;onClose:()=>void}){
  const one=items.length===1?items[0]:null,apps=items.some(item=>item.key.startsWith('app/')),elves=items.some(item=>item.key.startsWith('elf/'));
  return <Modal title={back?'Volver a la versión anterior':one?'Actualizar '+one.name:'Actualizar todo'} subtitle={one?one.key.slice(4):items.length+' para actualizar'} wide={!back} onClose={onClose} footer={<>
    <button type="button" className="btn" onClick={onClose}>{task?'Cerrar':'Cancelar'}</button>
    <button type="button" className="btn primary" disabled={Boolean(task)} onClick={onConfirm}>{back?<Undo2 size={17} aria-hidden="true"/>:<Download size={17} aria-hidden="true"/>} {task?task.status==='waiting'?'En espera':task.verb+' · '+Math.floor(task.share*100)+' %':back?'Volver':one?'Actualizar':'Actualizar todo'}</button>
  </>}>
    {back?<p>Vuelven los archivos que tenía {one?.name} antes de la última actualización.{one?.saves&&' Antes se guarda una copia de las partidas en esta PC.'} Tus partidas y tu configuración no se tocan.</p>
      :<p className="helper">{apps&&'Cerrá los juegos en la PS5. Tus partidas y tu configuración se conservan. '}{elves&&'Un .elf nuevo se usa la próxima vez que lo cargás. '}La versión actual queda guardada en la PS5 para poder volver. Podés seguir usando Deckstop mientras tanto.</p>}
    {one&&!one.sure&&!back&&<p className="deck-message">No pudimos comparar los números. Fijate si la publicada es más nueva que la tuya.</p>}
    <ul className="ps5-changes">{items.map(item=><li key={item.key}>
      <div className="ps5-package"><Icon src={item.icon} name={item.name}/><div><strong>{item.name}</strong>{!back&&<small>{item.from||'Sin versión'} <ArrowRight size={13} aria-label="pasa a"/> <b>{item.to||'la que trae su homebrew'}</b></small>}</div></div>
      {!back&&(!item.notes?<p className="helper">El proyecto no publicó los cambios de esta versión.</p>
        :one?<section aria-label="Cambios de esta versión"><h3>Cambios de esta versión</h3><div className="ps5-notes" tabIndex={0}>{item.notes}</div></section>
        :<details><summary>Ver cambios</summary><div className="ps5-notes" tabIndex={0}>{item.notes}</div></details>)}
    </li>)}</ul>
  </Modal>;
}

/** The payloads (.elf) of the console, as Payload Manager keeps them. */
export function ElfRow({elf,task,onUpdate,onBack}:{elf:Elf;task?:Ps5Task;onUpdate:()=>void;onBack:()=>void}){
  const states={current:'Al día',failed:'No se pudo consultar',none:elf.origin==='manual'?'Depende del firmware: se actualiza a mano':'Sin origen conocido'};
  return <li>
    <Icon src={elf.icon} name={elf.name}/>
    <span><strong>{elf.name}</strong><small>{elf.file}</small></span>
    <span className="ps5-version"><span>{elf.version||'Sin versión'}</span>
      {elf.state==='update'?<button type="button" className="link-button" title="Ver los cambios" onClick={onUpdate}>Actualización: {elf.latest||'la que trae su homebrew'}</button>
        :<small>{elf.state==='unknown'?'Última publicada: '+elf.latest:states[elf.state]}</small>}
    </span>
    <span className="ps5-buttons">
      {task?<TaskState task={task}/>:<>
        {elf.previous&&<button type="button" className="btn" aria-label={'Volver a la versión anterior de '+elf.name} title="Volver a la versión anterior" onClick={onBack}><Undo2 size={17} aria-hidden="true"/></button>}
        {elf.state==='update'&&<button type="button" className="btn primary" aria-label={'Actualizar '+elf.name} onClick={onUpdate}><Download size={17} aria-hidden="true"/> Actualizar</button>}
      </>}
    </span>
  </li>;
}
