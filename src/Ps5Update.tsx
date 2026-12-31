import {ArrowRight,Download,LoaderCircle,Undo2,X} from 'lucide-react';
import {api} from './api';
import type {DeckModal} from './DeckLink';
import {Icon} from './Ps5Panel';

export type Elf={key:string;name:string;file:string;version:string;latest:string;state:'none'|'unknown'|'current'|'update'|'failed';origin:''|'list'|'project'|'app'|'manual';notes:string;icon:string;previous:boolean};
/** Something of the PS5 that changes to another version. */
export type Change={key:string;name:string;icon:string;from:string;to:string;notes:string;saves:boolean;sure:boolean};
export type Changing={name:string;phase:string;share:number;done:number;total:number};

/** What changes, with its notes, before doing it: an update of one or several, or going back to the version before. */
export function Ps5Update({items,back,running,error,Modal,onConfirm,onClose}:{items:Change[];back:boolean;running:Changing|null;error:string;Modal:DeckModal;onConfirm:()=>void;onClose:()=>void}){
  const one=items.length===1?items[0]:null,apps=items.some(item=>item.key.startsWith('app/')),elves=items.some(item=>item.key.startsWith('elf/'));
  const downloading=running?.phase==='download';
  return <Modal title={back?'Volver a la versión anterior':one?'Actualizar '+one.name:'Actualizar todo'} subtitle={one?one.key.slice(4):items.length+' para actualizar'} wide={!back} onClose={()=>{if(!running)onClose();}} footer={<>
    {downloading?<button type="button" className="btn" onClick={()=>void api('cancelPs5Offer').catch(()=>{})}><X size={17} aria-hidden="true"/> Cancelar</button>
      :<button type="button" className="btn" disabled={Boolean(running)} onClick={onClose}>Cancelar</button>}
    <button type="button" className="btn primary" disabled={Boolean(running)} onClick={onConfirm}>{running?<LoaderCircle size={17} className="spin" aria-hidden="true"/>:back?<Undo2 size={17} aria-hidden="true"/>:<Download size={17} aria-hidden="true"/>} {running?back?'Volviendo…':'Actualizando…':back?'Volver':one?'Actualizar':'Actualizar todo'}</button>
  </>}>
    {running&&!back&&<div className="ps5-sending">
      <div><strong role="status">{downloading?'Descargando ':'Instalando '}{running.name}{running.total>1&&' ('+running.done+' de '+running.total+')'}</strong><small>{downloading?'De la página de su proyecto.':'Copiando y comprobando. No apagues la PS5.'}</small></div>
      <progress value={running.share*100} max={100} aria-label="Actualización en la PS5"/>
    </div>}
    {error&&<p className="deck-message error" role="alert">{error}</p>}
    {back?<p>Vuelven los archivos que tenía {one?.name} antes de la última actualización.{one?.saves&&' Antes se guarda una copia de las partidas en esta PC.'} Tus partidas y tu configuración no se tocan.</p>
      :<p className="helper">{apps&&'Cerrá los juegos en la PS5. Tus partidas y tu configuración se conservan. '}{elves&&'Un .elf nuevo se usa la próxima vez que lo cargás. '}La versión actual queda guardada en la PS5 para poder volver.</p>}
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
export function ElfRow({elf,busy,onUpdate,onBack}:{elf:Elf;busy:boolean;onUpdate:()=>void;onBack:()=>void}){
  const states={current:'Al día',failed:'No se pudo consultar',none:elf.origin==='manual'?'Depende del firmware: se actualiza a mano':'Sin origen conocido'};
  return <li>
    <Icon src={elf.icon} name={elf.name}/>
    <span><strong>{elf.name}</strong><small>{elf.file}</small></span>
    <span className="ps5-version"><span>{elf.version||'Sin versión'}</span>
      {elf.state==='update'?<button type="button" className="link-button" title="Ver los cambios" disabled={busy} onClick={onUpdate}>Actualización: {elf.latest||'la que trae su homebrew'}</button>
        :<small>{elf.state==='unknown'?'Última publicada: '+elf.latest:states[elf.state]}</small>}
    </span>
    <span className="ps5-buttons">
      {elf.previous&&<button type="button" className="btn" aria-label={'Volver a la versión anterior de '+elf.name} title="Volver a la versión anterior" disabled={busy} onClick={onBack}><Undo2 size={17} aria-hidden="true"/></button>}
      {elf.state==='update'&&<button type="button" className="btn primary" aria-label={'Actualizar '+elf.name} disabled={busy} onClick={onUpdate}><Download size={17} aria-hidden="true"/> Actualizar</button>}
    </span>
  </li>;
}
