import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type KeyboardEvent,type MouseEvent} from 'react';
import {ArrowUpRight,BookOpen,ExternalLink,Gamepad2,Monitor,Play,RefreshCw,Send,TriangleAlert} from 'lucide-react';
import {PlatformIcon} from './PlatformIcon';
import {ConsoleSpineLogo} from './ConsoleSpineLogo';
import {caseTheme,splitGameAndPort,type caseOrigin} from './port-case-theme';
import {Cartridge,DigitalDevice,ShelfConsole,shelfBayAngle,shelfHardware} from './ShelfHardware';
import './port-shelf.css';

export type ShelfItem = {
  id: string;
  title: string;
  portName?: string;
  art?: string;
  discArt?: string;
  spineArt?: string;
  platforms?: string[];
  platform?: string;
  origin?: ReturnType<typeof caseOrigin>;
  subtitle?: string;
  status?: string;
  missingLabel?: string;
  missingReason?: string;
  guideNote?: string;
  repoUrl?: string;
  updateAvailable?: boolean;
  onOpen: () => void;
  onSend?: () => void;
  onPlay?: () => Promise<boolean | null>;
  onFocus?: () => void;
  onOpenExternal?: (url: string) => void;
};

const CONSOLE_ORDER: string[] = [
  'ps5','ps4','ps3','ps2','psx','vita','psp',
  'switch2','switch','wiiu','wii','gamecube','n64','snes','nes','3ds','nds','gba','gbc','gb',
  'xboxseries','xboxone','xbox360','xbox',
  'dreamcast','megadrive','mame','android','pc','macos'
];

function consoleRank(origin?: string) {
  if (!origin) return 999;
  const idx = CONSOLE_ORDER.indexOf(origin);
  return idx >= 0 ? idx : 998;
}

function approxSpinePx(origin?: string) {
  const scale = 1.56;
  if (!origin) return Math.ceil(24 * scale);
  if (origin === 'android' || origin === 'switch' || origin === 'switch2') return Math.ceil(18 * scale);
  if (['psx','dreamcast','psp','vita','nds','3ds'].includes(origin)) return Math.ceil(21 * scale);
  if (['ps3','ps4','ps5','xboxone','xboxseries'].includes(origin)) return Math.ceil(22 * scale);
  if (['ps2','xbox','xbox360','wii','wiiu','gamecube'].includes(origin)) return Math.ceil(24 * scale);
  if (['nes','snes','n64','megadrive','gb','gbc','gba'].includes(origin)) return Math.ceil(28 * scale);
  return Math.ceil(24 * scale);
}

function caseStyle(item: ShelfItem): CSSProperties {
  const theme=caseTheme(item.origin);
  return {
    '--case-color':theme.color,
    '--case-ink':theme.ink,
    '--case-glow':theme.glow,
    '--case-header-bg':theme.headerBg||theme.color,
    '--case-header-ink':theme.headerInk||theme.ink,
  } as CSSProperties;
}

const spineAssets=import.meta.glob<string>('./spine-headers/*.webp',{eager:true,query:'?url',import:'default'});

const spineFooters: Partial<Record<NonNullable<ShelfItem['origin']>,string>> = {
  psx:'SONY',ps2:'SONY',ps3:'SONY',ps4:'SONY',ps5:'SONY',psp:'SONY',vita:'SONY',
  switch:'Nintendo',switch2:'Nintendo',wii:'Nintendo',wiiu:'Nintendo',gamecube:'Nintendo',
  n64:'Nintendo',snes:'Nintendo',nes:'Nintendo',nds:'Nintendo','3ds':'Nintendo',
  gb:'Nintendo',gbc:'Nintendo',gba:'Nintendo',
  xbox:'XBOX',xbox360:'XBOX',xboxone:'XBOX',xboxseries:'XBOX',
  dreamcast:'SEGA',megadrive:'SEGA',mame:'MAME',android:'ANDROID',pc:'PC',macos:'APPLE'
};

function SpinePrint({item,displayTitle}: {item: ShelfItem; displayTitle: string}) {
  const origin=item.origin||'pc';
  const topImg=spineAssets[`./spine-headers/${origin}-top.webp`];
  const botImg=spineAssets[`./spine-headers/${origin}-bot.webp`];
  const footer=spineFooters[origin]||'';
  return <span className="spine-print" data-has-top={Boolean(topImg)} data-has-bot={Boolean(botImg)} aria-hidden="true">
    <span className="spine-brand">
      {topImg
        ? <img className="spine-brand-img" src={topImg} alt="" decoding="async"/>
        : <ConsoleSpineLogo origin={origin}/>}
    </span>
    <span className="spine-title"><span>{displayTitle}</span></span>
    <span className="spine-foot">
      {botImg
        ? <img className="spine-foot-img" src={botImg} alt="" decoding="async"/>
        : <span>{footer}</span>}
    </span>
  </span>;
}

const OPEN_MS = 400;
const INSERT_MS = 860;
const EJECT_MS = 720;
const DIGITAL_LAUNCH_MS = 640;
const PULL_MS = 480;
type PlayPhase = 'idle' | 'opening' | 'inserting' | 'launching' | 'loaded' | 'ejecting';
type ShelfPull = {id:string; from:DOMRect};

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve=>{
    const finish=()=>{window.clearTimeout(timer);signal.removeEventListener('abort',finish);resolve();};
    const timer=window.setTimeout(finish,ms);
    signal.addEventListener('abort',finish,{once:true});
  });
}

function Sleeve({item,displayTitle,onMissing}: {item: ShelfItem; displayTitle: string; onMissing?:()=>void}) {
  const [missing,setMissing] = useState(false);
  if (item.art&&!missing) return <span className="case-sleeve">
    <img className="case-cover-art" src={item.art} alt="" decoding="async" onError={()=>{setMissing(true);onMissing?.();}}/>
  </span>;
  return <span className="case-cover-fallback"><Gamepad2 size={36} strokeWidth={1.4}/><strong>{displayTitle}</strong></span>;
}

function Booklet({item,displayTitle,portName,open}: {item: ShelfItem; displayTitle: string; portName?: string; open: boolean}) {
  const [missing,setMissing]=useState(false);
  const theme=caseTheme(item.origin);
  const isGithub=Boolean(item.repoUrl && /github\.com/i.test(item.repoUrl));
  const note=item.guideNote||(portName?`Port: ${portName}`:item.subtitle)||'Manual y detalles de la edición';
  return <div className="case-manual" onClick={e=>e.stopPropagation()}>
    <div className="manual-header">
      <span>{theme.shortLabel||'MANUAL'}</span>
      <small>GUÍA</small>
    </div>
    <div className="manual-art">
      {item.art&&!missing
        ? <img src={item.art} alt="" decoding="async" onError={()=>setMissing(true)}/>
        : <Gamepad2 size={20} strokeWidth={1.5}/>}
    </div>
    <div className="manual-body">
      <strong>{displayTitle}</strong>
      <p>{note}</p>
    </div>
    <div className="manual-links">
      {item.repoUrl&&item.onOpenExternal&&<button type="button" className="manual-link primary" tabIndex={open?0:-1}
        onClick={()=>item.onOpenExternal?.(item.repoUrl!)}>
        <ExternalLink size={11} aria-hidden="true"/> {isGithub?'GitHub':'Sitio web'}
      </button>}
      <button type="button" className="manual-link" tabIndex={open?0:-1} onClick={item.onOpen}>
        <BookOpen size={11} aria-hidden="true"/> Guía / Ficha
      </button>
    </div>
    <span className="manual-pages" aria-hidden="true"/>
  </div>;
}

function Disc({art,original=false}: {art?: string; original?:boolean}) {
  const [missing,setMissing] = useState(false);
  return <span className="optical-disc" data-original={original&&!missing}>
    {art&&!missing&&<span className="disc-label"><img src={art} alt="" decoding="async" onError={()=>setMissing(true)}/></span>}
    <span className="disc-hub"/>
  </span>;
}

function CaseDisplay({item,openLabel,pull,onReturn}: {item: ShelfItem; openLabel: string; pull?: ShelfPull; onReturn:()=>void}) {
  const heading=useId();
  const [open,setOpen]=useState(false);
  const [phase,setPhase]=useState<PlayPhase>('idle');
  const [pulling,setPulling]=useState(false);
  const [artMissing,setArtMissing]=useState(false);
  const stage=useRef<HTMLDivElement>(null);
  const position=useRef<HTMLDivElement>(null);
  const disc=useRef<HTMLSpanElement>(null);
  const slot=useRef<HTMLSpanElement>(null);
  const flying=useRef<HTMLDivElement>(null);
  const openedAt=useRef(0);
  const playback=useRef<AbortController|null>(null);
  const phaseRef=useRef<PlayPhase>('idle');
  phaseRef.current=phase;

  const {gameTitle,portName}=splitGameAndPort(item.title,item.portName);
  const hardware=shelfHardware(item.origin);
  const theme=caseTheme(item.origin);
  const {media,drive}=hardware;
  const cartridge=media==='card'||media==='cart';
  const physical=media!=='digital';
  const busy=pulling||phase==='opening'||phase==='inserting'||phase==='launching'||phase==='ejecting';
  useEffect(()=>()=>playback.current?.abort(),[]);

  function buildMediaKeyframes(reverse=false): Keyframe[] | null {
    const scene=stage.current?.getBoundingClientRect();
    const start=disc.current?.getBoundingClientRect();
    const end=slot.current?.getBoundingClientRect();
    const moving=flying.current;
    if (!scene||!start?.width||!end?.width||!moving) return null;

    const x=start.left+start.width/2-scene.left;
    const y=start.top+start.height/2-scene.top;
    const targetX=end.left+end.width/2-scene.left;
    const targetY=end.top+end.height/2-scene.top;
    const bayAngle=shelfBayAngle(item.origin);
    const verticalSlot=drive==='slot'&&Math.abs(bayAngle)>=70;

    moving.style.inlineSize=`${start.width}px`;
    const spinPeak=cartridge||media==='umd'?0:105;
    const spinEnd=cartridge||media==='umd'?0:190;

    let frames: Keyframe[];
    if (drive==='top') {
      const pose=(left:number,top:number,pitch:number,scale=1,rotation=0)=>
        `translate(${left}px,${top}px) translate(-50%,-50%) perspective(480px) rotateZ(${rotation}deg) rotateX(${pitch}deg) scale(${scale})`;
      frames=[
        {offset:0,transform:pose(x,y,6,1,0),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.26,transform:pose(x+(targetX-x)*.32,y-46,12,1.05,bayAngle*.4),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.62,transform:pose(targetX,targetY-42,10,.82,bayAngle),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.86,transform:pose(targetX,targetY-8,8,.76,bayAngle),clipPath:'inset(0% 0% 44% 0%)',opacity:1},
        {offset:1,transform:pose(targetX,targetY+4,8,.74,bayAngle),clipPath:'inset(0% 0% 100% 0%)',opacity:0},
      ];
    } else if (drive==='well') {
      const pose=(left:number,top:number,pitch:number,scale=1,rotation=0)=>
        `translate(${left}px,${top}px) translate(-50%,-50%) perspective(480px) rotateX(${pitch}deg) rotateZ(${rotation}deg) scale(${scale})`;
      frames=[
        {offset:0,transform:pose(x,y,8,1,0),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.3,transform:pose(x+(targetX-x)*.34,y-44,34,1.04,spinPeak*.5),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.68,transform:pose(targetX,targetY-26,48,.82,spinPeak),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.9,transform:pose(targetX,targetY-2,54,.70,spinEnd),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:1,transform:pose(targetX,targetY,56,.66,spinEnd),clipPath:'inset(0% 0% 0% 0%)',opacity:0},
      ];
    } else if (verticalSlot) {
      // Vertical disc slot (Xbox 360, PS2, PS5, Wii, Xbox Series): stand disc edge-on with rotateY and slide horizontally into the slot
      const vPose=(left:number,top:number,yaw:number,scale=1,spin=0)=>
        `translate(${left}px,${top}px) translate(-50%,-50%) perspective(520px) rotateY(${yaw}deg) rotateZ(${spin}deg) scale(${scale})`;
      const approachX=targetX - 34;
      frames=[
        {offset:0,transform:vPose(x,y,0,1,0),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.28,transform:vPose(x+(approachX-x)*.42,y-24,38,1.02,spinPeak*.4),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.62,transform:vPose(approachX,targetY,74,.74,spinPeak),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.86,transform:vPose(targetX-6,targetY,78,.68,spinEnd),clipPath:'inset(0% 48% 0% 0%)',opacity:1},
        {offset:1,transform:vPose(targetX+6,targetY,80,.64,spinEnd),clipPath:'inset(0% 100% 0% 0%)',opacity:0},
      ];
    } else {
      // Horizontal disc slot (PS3, PS4, Wii U, Xbox, Xbox One): lie disc flat with rotateX and slide straight in
      const hPose=(left:number,top:number,pitch:number,scale=1,tilt=0,spin=0)=>
        `translate(${left}px,${top}px) translate(-50%,-50%) perspective(500px) rotateZ(${tilt}deg) rotateX(${pitch}deg) rotateZ(${spin}deg) scale(${scale})`;
      const preY=targetY + 28;
      frames=[
        {offset:0,transform:hPose(x,y,8,1,0,0),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.28,transform:hPose(x+(targetX-x)*.4,y-28,42,1.02,bayAngle*.4,spinPeak*.4),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.62,transform:hPose(targetX,preY,76,.76,bayAngle,spinPeak),clipPath:'inset(0% 0% 0% 0%)',opacity:1},
        {offset:.86,transform:hPose(targetX,targetY+4,80,.68,bayAngle,spinEnd),clipPath:'inset(48% 0% 0% 0%)',opacity:1},
        {offset:1,transform:hPose(targetX,targetY-6,82,.64,bayAngle,spinEnd),clipPath:'inset(100% 0% 0% 0%)',opacity:0},
      ];
    }

    if (reverse) {
      return [...frames].reverse().map(f=>({...f,offset:1-(f.offset as number)}));
    }
    return frames;
  }

  async function animateMedia(direction: 'in' | 'out', signal: AbortSignal) {
    const moving=flying.current;
    const frames=buildMediaKeyframes(direction==='out');
    if (!moving||!frames) return;
    setPhase(direction==='in'?'inserting':'ejecting');
    const animation=moving.animate(frames,{
      duration:direction==='in'?INSERT_MS:EJECT_MS,
      easing:'cubic-bezier(.22,.78,.24,1)',
      fill:'forwards',
    });
    const cancel=()=>animation.cancel();
    signal.addEventListener('abort',cancel,{once:true});
    try { await animation.finished; }
    catch (error) { if (!signal.aborted) throw error; }
    finally { signal.removeEventListener('abort',cancel);animation.cancel(); }
  }

  async function ejectMedia() {
    if (playback.current||phaseRef.current!=='loaded') return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!physical||reduced) { setPhase('idle'); return; }
    const controller=new AbortController();
    playback.current=controller;
    try {
      if (!open) { openCase(); await wait(OPEN_MS,controller.signal); }
      await animateMedia('out',controller.signal);
      if (!controller.signal.aborted) setPhase('idle');
    } finally {
      playback.current=null;
      if (!controller.signal.aborted) setPhase('idle');
    }
  }

  useEffect(()=>{
    const unsub=window.todojuegos?.onGameExit?.(event=>{
      if (event.id===item.id && phaseRef.current==='loaded') {
        void ejectMedia();
      }
    });
    return ()=>unsub?.();
  },[item.id,open,physical]);

  useLayoutEffect(()=>{
    const box=position.current;
    if (!physical||!pull||!box||open||playback.current) return;
    const bothOpened=()=>{openedAt.current=performance.now();setOpen(true);setPulling(false);};
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {bothOpened();return;}

    const destination=box.getBoundingClientRect();
    const x=Math.max(-360,Math.min(360,pull.from.left+pull.from.width/2-destination.left-destination.width/2));
    const y=Math.max(-160,Math.min(200,pull.from.top+pull.from.height/2-destination.top-destination.height/2));
    const scale=Math.min(1.06,pull.from.height/Math.max(1,destination.height));
    const pose=(left:number,top:number,yaw:number,size:number)=>
      `translate(calc(-50% + ${left}px),calc(-50% + ${top}px)) perspective(820px) rotateY(${yaw}deg) scale(${size})`;
    setOpen(false);
    setPulling(true);
    const animation=box.animate([
      {offset:0,transform:pose(x,y,74,scale),opacity:1},
      {offset:.38,transform:pose(x*.68,y*.48-24,38,scale+(1-scale)*.52),opacity:1},
      {offset:.78,transform:pose(0,-10,-7,1.03),opacity:1},
      {offset:1,transform:pose(0,0,0,1),opacity:1},
    ],{duration:PULL_MS,easing:'cubic-bezier(.18,.84,.24,1)',fill:'both'});
    let live=true;
    void animation.finished.then(()=>{if(live){animation.cancel();bothOpened();}},()=>{});
    return()=>{live=false;animation.cancel();};
  },[pull,physical]);

  function openCase() {
    openedAt.current=performance.now();
    setOpen(true);
  }

  async function toggle() {
    if (pulling||playback.current) return;
    if (open) {
      if (phase==='loaded'&&physical) await ejectMedia();
      setOpen(false);
      setPhase('idle');
      onReturn();
    } else openCase();
  }

  async function play() {
    if (!item.onPlay||pulling||playback.current) return;
    const controller=new AbortController();
    const {signal}=controller;
    playback.current=controller;
    try {
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (physical&&phase!=='loaded'&&!reduced) {
        if (!open) openCase();
        setPhase('opening');
        const remaining=OPEN_MS-(performance.now()-openedAt.current);
        if (remaining>0) await wait(remaining,signal);
        if (signal.aborted) return;
        try { await animateMedia('in',signal); } catch { /* Launch continues even if interrupted. */ }
      } else if (!physical&&!reduced) {
        if (!open) openCase();
        setPhase('inserting');
        await wait(DIGITAL_LAUNCH_MS,signal);
      } else if (!open) {
        openCase();
      }
      if (signal.aborted) return;
      setPhase('launching');
      const launched=await item.onPlay();
      if (!signal.aborted) setPhase(launched?'loaded':'idle');
    } finally {
      playback.current=null;
      if (!signal.aborted) setPhase(current=>current==='loaded'?'loaded':'idle');
    }
  }

  const playing=phase==='inserting'||phase==='launching'||phase==='loaded'||phase==='ejecting';
  const discArt=item.discArt||item.art;
  const copy=cartridge?'Cartucho':media==='umd'?'UMD':'Disco';
  const artwork=cartridge?<Cartridge key={item.art} title={gameTitle} art={item.art} origin={item.origin}/>
    :media==='umd'?<span className="umd-shell"><Disc key={discArt} art={discArt} original={!!item.discArt}/></span>
    :<Disc key={discArt} art={discArt} original={!!item.discArt}/>;

  const digitalVerb=theme.format==='phone'?'Abriendo app…'
    :theme.format==='arcade'?'Insertando ficha…'
    :'Activando licencia…';
  const playLabel=phase==='opening'?'Abriendo caja…'
    :phase==='inserting'?(physical?`Insertando ${copy.toLowerCase()}…`:digitalVerb)
    :phase==='ejecting'?`Guardando ${copy.toLowerCase()}…`
    :phase==='launching'?'Abriendo juego…'
    :'Jugar';

  const isCardboard=theme.format.startsWith('cardboard');
  const showFallbackHeader=(!item.art||artMissing)&&(theme.format==='bluray'||theme.format==='dvd'||theme.format==='tall-slim'||theme.format==='square-handheld');

  return <article className="case-display" aria-labelledby={heading} style={caseStyle(item)}
    data-origin={item.origin||'pc'} data-media={media} data-format={theme.format}>
    <div className="case-stage" ref={stage} data-open={open} data-phase={phase} data-pulling={pulling}
      style={{'--case-open-time':`${OPEN_MS}ms`} as CSSProperties}>
      {physical ? <>
        <div className="case-position" ref={position}>
          <div className="case-object">
            <div className="case-tray" onClick={()=>void toggle()}>
              <span className="tray-ridge" aria-hidden="true"/>
              <span className="disc-recess" aria-hidden="true">
                {!cartridge&&media!=='umd'&&<span className="recess-rosette"/>}
              </span>
              <span className="tray-disc" ref={disc} data-removed={playing} aria-hidden="true">{artwork}</span>
            </div>
            <span className="case-edge" aria-hidden="true"><SpinePrint key={item.spineArt} item={item} displayTitle={gameTitle}/></span>
            <div className="case-lid">
              <button type="button" className="case-cover" aria-label={open?'Cerrar caja':'Abrir caja'} aria-expanded={open} onClick={()=>void toggle()}>
                {theme.format==='jewel'&&<span className="jewel-hinge" aria-hidden="true"/>}
                {showFallbackHeader&&<span className="case-header-bar" aria-hidden="true"><span>{theme.shortLabel}</span></span>}
                <Sleeve key={item.art} item={item} displayTitle={gameTitle} onMissing={()=>setArtMissing(true)}/>
              </button>
              <div className="case-inside">
                {!isCardboard&&<>
                  <span className="manual-clip manual-clip-top" aria-hidden="true"/>
                  <span className="manual-clip manual-clip-bottom" aria-hidden="true"/>
                </>}
                <Booklet key={item.art} item={item} displayTitle={gameTitle} portName={portName} open={open}/>
              </div>
            </div>
          </div>
          <button type="button" className="case-action" disabled={busy} onClick={()=>void toggle()}>
            {open?(phase==='loaded'?`Guardar ${copy.toLowerCase()} y cerrar`:'Cerrar caja'):'Abrir caja'}
          </button>
        </div>
        <ShelfConsole origin={item.origin} hardware={hardware} slot={slot}/>
        {item.onPlay&&<div className="flying-disc" ref={flying} aria-hidden="true">{artwork}</div>}
      </> : <DigitalDevice origin={item.origin} title={gameTitle} art={item.art} phase={phase} engaged={open} busy={busy} onEngage={()=>void toggle()}/>}
    </div>

    <div className="case-info">
      <div className="case-labels">
        {item.platforms?.map(os=><PlatformIcon key={os} platform={os}/>)}
        {theme.label?<span className="case-origin" title={'Plataforma de origen: '+theme.label}><i aria-hidden="true"/>{theme.label}</span>
          :item.platform&&<span className="badge">{item.platform}</span>}
        {portName&&<span className="badge">Port: {portName}</span>}
        {item.updateAvailable&&<span className="badge amber"><RefreshCw size={12} aria-hidden="true"/> Actualización disponible</span>}
        {item.missingLabel&&<span className="badge amber" title={item.missingReason||item.missingLabel}><TriangleAlert size={12} aria-hidden="true"/> {item.missingLabel}</span>}
        {item.status&&<span className="badge">{item.status}</span>}
      </div>
      <h2 id={heading}>{gameTitle}</h2>
      {item.subtitle&&<p>{item.subtitle}</p>}
      <div className="inline-actions">
        {item.onPlay&&<button type="button" className="btn primary" disabled={busy} onClick={()=>void play()}><Play size={16} aria-hidden="true"/> {playLabel}</button>}
        {item.onSend&&<button type="button" className="btn" disabled={busy} onClick={item.onSend}><Send size={15} aria-hidden="true"/> Enviar a Steam Deck</button>}
        {item.onFocus&&<button type="button" className="btn" disabled={busy} onClick={item.onFocus}><Monitor size={15} aria-hidden="true"/> Modo Focus</button>}
        <button type="button" className={item.onPlay?'btn':'btn primary'} disabled={busy} onClick={item.onOpen}>{openLabel} <ArrowUpRight size={15} aria-hidden="true"/></button>
      </div>
      <span className="sr-only" role="status">
        {pulling?'Sacando caja del estante…':busy?playLabel:phase==='loaded'?(physical?`${copy} en ${theme.label}.`:'Juego abierto.'):''}
      </span>
    </div>
  </article>;
}

function keepScrollOnFocus(event: MouseEvent<HTMLButtonElement>) {
  if(event.button===0) event.preventDefault();
}

export function PortShelf({items,openLabel='Ver ficha'}: {items: ShelfItem[]; openLabel?: string}) {
  const sortedItems = useMemo(()=>[...items].sort((a,b)=>{
    const rankDiff = consoleRank(a.origin) - consoleRank(b.origin);
    if (rankDiff !== 0) return rankDiff;
    const ga = splitGameAndPort(a.title, a.portName).gameTitle;
    const gb = splitGameAndPort(b.title, b.portName).gameTitle;
    return ga.localeCompare(gb,'es',{sensitivity:'base'});
  }),[items]);

  const [chosen,setChosen] = useState('');
  const [pull,setPull] = useState<ShelfPull>();
  const [shelfWidth,setShelfWidth] = useState(960);
  const bookcase = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rowId = useId();

  useEffect(()=>{
    const el=bookcase.current;
    if (!el||typeof ResizeObserver==='undefined') return;
    const update=()=>setShelfWidth(Math.max(300,el.clientWidth - 36));
    update();
    const ro=new ResizeObserver(update);
    ro.observe(el);
    return ()=>ro.disconnect();
  },[]);

  // Pack items tightly into real multi-floor bookcase tiers (zero horizontal scroll!)
  const rows = useMemo(()=>{
    const result: {item: ShelfItem; index: number}[] [] = [];
    let current: {item: ShelfItem; index: number}[] = [];
    let used = 0;
    const limit = Math.max(240, shelfWidth - 28);
    sortedItems.forEach((entry, i)=>{
      const w = approxSpinePx(entry.origin) + 3;
      if (current.length > 0 && used + w > limit) {
        result.push(current);
        current = [];
        used = 0;
      }
      current.push({item: entry, index: i});
      used += w;
    });
    if (current.length) result.push(current);
    return result;
  },[sortedItems, shelfWidth]);

  if (!sortedItems.length) return null;

  const index = Math.max(0,sortedItems.findIndex(item=>item.id===chosen));
  const item = sortedItems[index];

  function select(next: number, extract = true) {
    const target = sortedItems[next];
    const container = bookcase.current;
    if (!target || !container) return;
    const button = container.querySelector<HTMLButtonElement>(`#${CSS.escape(rowId+'-'+next)}`);
    setChosen(target.id);
    if (extract && button) {
      setPull({id:target.id,from:button.getBoundingClientRect()});
      stageRef.current?.scrollIntoView({behavior:'smooth',block:'nearest'});
    } else {
      setPull(undefined);
    }
  }

  function onShelfKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key==='Enter'||event.key===' ') { event.preventDefault();select(index);return; }
    const next = event.key==='ArrowRight'||event.key==='ArrowDown'?(index+1)%sortedItems.length:
      event.key==='ArrowLeft'||event.key==='ArrowUp'?(index+sortedItems.length-1)%sortedItems.length:
      event.key==='Home'?0:event.key==='End'?sortedItems.length-1:null;
    if (next===null) return;
    event.preventDefault();
    select(next,false);
  }

  return <section className="port-shelf" aria-label="Estante de cajas">
    <div ref={stageRef}>
      <CaseDisplay key={item.id} item={item} openLabel={openLabel} pull={pull?.id===item.id?pull:undefined} onReturn={()=>setPull(undefined)}/>
    </div>
    <div className="bookcase" ref={bookcase} role="radiogroup" aria-label="Elegir una caja del estante" tabIndex={0}
      aria-activedescendant={rowId+'-'+index} onKeyDown={onShelfKey}>
      {rows.map((tier, tierIdx)=><div className="bookcase-tier" key={tierIdx}>
        <div className="bookcase-row">
          {tier.map(({item: entry, index: i})=>{
            const fmt=caseTheme(entry.origin).format;
            const {gameTitle}=splitGameAndPort(entry.title, entry.portName);
            return <button key={entry.id} id={rowId+'-'+i} type="button" role="radio"
              className="game-spine" style={caseStyle(entry)} data-origin={entry.origin||'pc'} data-format={fmt} data-out={pull?.id===entry.id}
              aria-label={gameTitle} title={gameTitle} aria-checked={index===i} tabIndex={-1}
              onMouseDown={keepScrollOnFocus} onClick={()=>select(i)}>
              <SpinePrint key={entry.spineArt} item={entry} displayTitle={gameTitle}/>
            </button>;
          })}
        </div>
        <div className="bookcase-plank" aria-hidden="true"/>
      </div>)}
    </div>
  </section>;
}
