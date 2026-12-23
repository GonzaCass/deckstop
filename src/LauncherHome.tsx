import {useState,type KeyboardEvent,type ReactNode} from 'react';
import {ArrowRight,Clock3,Download,Gamepad2,LibraryBig,Monitor,Play,Send} from 'lucide-react';
import {PlatformIcon} from './PlatformIcon';
import {splitGameAndPort} from './port-case-theme';

export type PlayedGame = {kind: 'rom' | 'port'; id: string; title: string; platform: string; date: string; art?: string};

type Props = {
  recent: PlayedGame[] | null;
  launching: boolean;
  onPlay: (game: PlayedGame) => void;
  onFocus: (game: PlayedGame) => void;
  onBrowse: (section: 'library' | 'ports' | 'deck') => void;
  children?: ReactNode;
};

function GameArt({game}: {game?: PlayedGame; lazy?: boolean}) {
  const [failed,setFailed] = useState(false);
  return game?.art && !failed
    ? <img src={game.art} alt="" decoding="async" onError={()=>setFailed(true)}/>
    : <Gamepad2 strokeWidth={1} aria-hidden="true"/>;
}

const gameKey = (game: PlayedGame) => `${game.kind}:${game.id}`;

export function LauncherHome({recent,launching,onPlay,onFocus,onBrowse,children}: Props) {
  const [selection,setSelection] = useState('');
  const last = recent?.find(game=>gameKey(game)===selection)||recent?.[0];
  const parsed = last ? (last.kind==='port' ? splitGameAndPort(last.title) : {gameTitle:last.title, portName:undefined}) : null;
  const gameTitle = parsed?.gameTitle;
  const edition = parsed?.portName ? `Port: ${parsed.portName}` : undefined;

  function moveSelection(event: KeyboardEvent<HTMLButtonElement>,index:number) {
    if (!recent?.length) return;
    const next = event.key==='ArrowRight'?(index+1)%recent.length:
      event.key==='ArrowLeft'?(index+recent.length-1)%recent.length:
      event.key==='Home'?0:event.key==='End'?recent.length-1:null;
    if (next===null) return;
    event.preventDefault();
    setSelection(gameKey(recent[next]));
    const button = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[next];
    button?.focus();
  }
  return <div className="launcher-home">
    <header className="page-head"><h1>Inicio</h1></header>
    <section className="continue-card" aria-labelledby="continue-title" aria-busy={recent===null}>
      <div className="continue-copy">
        <p className="continue-label"><Clock3 size={16} aria-hidden="true"/> Continuar jugando</p>
        {recent===null?<div className="hero-loading" role="status">
          <span id="continue-title" className="sr-only">Cargando tu historial…</span>
          <span className="skeleton" aria-hidden="true"/><span className="skeleton" aria-hidden="true"/><span className="skeleton" aria-hidden="true"/>
        </div>:<h2 id="continue-title" aria-label={last?.title}>{gameTitle ?? 'Todo listo para jugar'}</h2>}
        {last ? <>
          <p className="continue-platform"><PlatformIcon platform={last.platform}/>{edition}</p>
          <div className="inline-actions">
            <button type="button" className="btn primary" disabled={launching} onClick={()=>onPlay(last)}><Play size={17} aria-hidden="true"/> {launching?'Abriendo…':'Jugar'}</button>
            <button type="button" className="btn resume-focus" disabled={launching} onClick={()=>onFocus(last)}><Monitor size={17} aria-hidden="true"/> Modo Focus</button>
          </div>
        </> : recent && <p className="continue-platform">El primer juego que abras desde Deckstop aparecerá acá.</p>}
      </div>
      <div className="continue-art" aria-hidden="true">{recent===null?<div className="skeleton hero-art-placeholder"/>:<GameArt key={last?.id} game={last}/>}</div>
    </section>
    {!!recent?.length && <section className="recent-shelf" aria-labelledby="recent-heading">
      <h2 id="recent-heading">Jugados recientemente</h2>
      <div className="recent-selector" role="radiogroup" aria-labelledby="recent-heading">
        {recent.map((game,index)=>{
          const selected = last && gameKey(last)===gameKey(game);
          const captionTitle = game.kind==='port' ? splitGameAndPort(game.title).gameTitle : game.title;
          return <button type="button" className="recent-game" key={gameKey(game)} role="radio"
            aria-label={captionTitle} aria-checked={selected} tabIndex={selected?0:-1}
            onClick={()=>setSelection(gameKey(game))} onKeyDown={event=>moveSelection(event,index)}>
            <span className="recent-art" aria-hidden="true"><GameArt game={game} lazy/></span>
            <span className="recent-caption"><PlatformIcon platform={game.platform}/><strong title={captionTitle}>{captionTitle}</strong></span>
          </button>;
        })}
      </div>
    </section>}
    {children}
    <div className="browse-shelves start-steps">
      <button type="button" onClick={()=>onBrowse('library')}><span className="shelf-icon"><LibraryBig size={21} aria-hidden="true"/></span><span><strong>Mis juegos</strong><small>Toda tu colección</small></span><ArrowRight size={18} aria-hidden="true"/></button>
      <button type="button" onClick={()=>onBrowse('deck')}><span className="shelf-icon"><Send size={21} aria-hidden="true"/></span><span><strong>Steam Deck</strong><small>Opcional: enviá juegos por tu red</small></span><ArrowRight size={18} aria-hidden="true"/></button>
      <button type="button" onClick={()=>onBrowse('ports')}><span className="shelf-icon"><Download size={21} aria-hidden="true"/></span><span><strong>Conseguir ports</strong><small>Juegos adaptados, sin emulador</small></span><ArrowRight size={18} aria-hidden="true"/></button>
    </div>
  </div>;
}
