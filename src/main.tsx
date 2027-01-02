import {DeckLinkPanel,GameSyncChoice} from './DeckLink';
import {Ps5Panel} from './Ps5Panel';
import {Ps5Tray} from './Ps5Tray';
import {SendGameDialog,type GameToDeck} from './SendGameDialog';
import {PlatformIcon} from './PlatformIcon';
import {PortShelf} from './PortShelf';
import {caseOrigin,catalogCaseOrigin,localCaseOrigin,matchesPortConsole,portConsoles,splitGameAndPort} from './port-case-theme';
import {LoadingCards} from './LoadingCards';
import {LauncherHome,type PlayedGame} from './LauncherHome';
import {PortUpdates} from './PortUpdates';
import appIcon from '../assets/icon.png';
import {version as appVersion} from '../package.json';
import hardwareCredits from './hardware-photos/credits.txt?raw';
import {FocusDialog,type FocusTarget} from './FocusDialog';
import React,{useState,useEffect,useRef,useId,useCallback,createContext,useContext} from 'react';
import{CommunityCatalog,UtilitiesPage}from'./CommunityCatalog';
import{createRoot}from'react-dom/client';
import{Tv,Code2,Wrench,Image as ImageIcon,ImagePlus,Terminal,Gamepad2,LayoutDashboard,LibraryBig,Layers3,Monitor,ShieldCheck,Copy,HardDrive,Activity,Settings2,Search,ArrowUpRight,ArrowRight,FolderOpen,Play,Download,ExternalLink,ChevronRight,X,Minus,Square,Plus,RefreshCw,Check,TriangleAlert,Heart,List,Grid2X2,FileText,Pause,RotateCcw,LoaderCircle,Save,Database,Archive,Trash2,Undo2,Filter,FolderInput,CheckCheck,Disc3,Globe,Info,MoveRight,Sun,Moon,Keyboard,ChevronLeft,SlidersHorizontal,FileCog,Shield,Clock,Send}from'lucide-react';
import '@fontsource-variable/manrope';import '@fontsource-variable/space-grotesk';
import{api,bytes,number,platformNames}from'./api';import'./style.css';
type A=any;const Ctx=createContext<A>(null);const useApp=()=>useContext(Ctx);
function useStoredFilter(view:string,field:string,fallback:string):readonly [string,(next:string)=>void];
function useStoredFilter(view:string,field:string,fallback:boolean):readonly [boolean,(next:boolean)=>void];
function useStoredFilter(view:string,field:string,fallback:string|boolean){
  const {preferences,setFilter}=useApp();
  const saved=preferences?.[view]?.[field];
  const value=typeof saved===typeof fallback?saved:fallback;
  return [value,(next:string|boolean)=>setFilter(view,field,next)] as const;
}

function useDebounce<T>(value:T,ms=250){const[v,set]=useState(value);useEffect(()=>{const t=setTimeout(()=>set(value),ms);return()=>clearTimeout(t);},[value,ms]);return v;}
function useData(method:string,query:A={},extra=0,enabled=true){const{version}=useApp();const[data,setData]=useState<A>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);const key=JSON.stringify(query);const localVersion=method.startsWith('quiver')?0:version;useEffect(()=>{if(!enabled)return;let live=true;setLoading(true);setError('');api(method,JSON.parse(key)).then(v=>{if(live)setData(v);}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[method,key,localVersion,extra,retry,enabled]);return{data,loading,error,reload:()=>setRetry(v=>v+1)};}
function Btn({children,onClick,kind='',icon:Icon,disabled=false,className='',...props}:A){return <button type="button" onClick={onClick} disabled={disabled} className={`btn ${kind} ${className}`} {...props}>{Icon&&<Icon size={17} strokeWidth={1.8} aria-hidden="true"/>}{children}</button>;}
function IconBtn({icon:Icon,label,...p}:A){return <button type="button" className="icon-btn" aria-label={label} title={label} {...p}><Icon size={18} strokeWidth={1.8} aria-hidden="true"/></button>;}
function Badge({children,tone='muted',icon:Icon,title}:A){return <span className={'badge '+tone} title={title}>{Icon&&<Icon size={12} aria-hidden="true"/>}{children}</span>;}
function Loading({text='Cargando…'}:A){return <div className="loading" role="status"><LoaderCircle size={22} className="spin" aria-hidden="true"/><span>{text}</span></div>;}
function Empty({icon:Icon=LibraryBig,title,children,action}:A){return <div className="empty"><span className="empty-icon"><Icon size={32} aria-hidden="true"/></span><h3>{title}</h3><p>{children}</p>{action}</div>;}
function ErrorBox({text,retry}:A){return <div className="error-box" role="alert"><TriangleAlert size={20}/><div><b>No pudimos cargar esto</b><p>{text}</p></div>{retry&&<Btn onClick={retry}>Reintentar</Btn>}</div>;}
function Modal({title,subtitle,children,onClose,wide=false,footer}:A){
 const ref=useRef<HTMLDialogElement>(null);
 const heading=useId();
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();},[]);
 return <dialog ref={ref} className={'modal '+(wide?'wide':'')} aria-labelledby={heading} onClose={event=>{if(event.target===event.currentTarget)onClose();}} {...{closedby:'any'}}><header className="modal-head"><div><h1 id={heading}>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div><IconBtn icon={X} label="Cerrar diálogo" onClick={()=>ref.current?.close()}/></header><div className="modal-body">{children}</div>{footer&&<footer className="modal-foot">{footer}</footer>}</dialog>;
}

function PageHead({eyebrow,title,description,actions}:A){return <header className="page-head"><div>{eyebrow&&<div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>{actions&&<div className="head-actions">{actions}</div>}</header>;}
function Poster({src,title,platform='',landscape=false}:A){const[bad,setBad]=useState(false);useEffect(()=>setBad(false),[src]);const chars=(title||'TJ').split(/\s+/).filter((v:string)=>!['the','of','de','y','and'].includes(v.toLowerCase())).slice(0,2).map((s:string)=>s[0]).join('');const color=['jade','clay','ink','gold','sage'][([...title].reduce((a,c)=>a+c.charCodeAt(0),0))%5];return <div className={`poster ${landscape?'landscape':''} ${color}`}>{src&&!bad?<img src={src} alt="" decoding="async" onError={()=>setBad(true)}/>:<><div className="poster-pattern"/><Gamepad2 className="poster-pad" size={62} strokeWidth={.8} aria-hidden="true"/><strong>{chars}</strong><span>{platformNames[platform]||platform||'PC PORT'}</span></>}</div>;}
function OSBadges({platforms=[],sourceOnly=false}:A){
  if(sourceOnly)return <Badge>Solo código fuente</Badge>;
  if(!platforms.length)return <Badge>Sistema por confirmar</Badge>;
  return <span className="os-badges" aria-label="Sistemas disponibles">
    {platforms.map((os:string)=><PlatformIcon key={os} platform={os}/>)}
  </span>;
}
function PortCard({p}:A){
  const {setPort,act,setDeckSend}=useApp();
  const playable=Boolean(p.launcherId);
  const {gameTitle,portName}=splitGameAndPort(p.title);
  return <article className="port-card">
    <button className="cover-button" onClick={()=>setPort(p)} aria-label={'Ver '+gameTitle}>
      <Poster src={p.art} title={gameTitle} landscape/>
    </button>
    <div className="port-content">
      <div className="port-meta">
        <OSBadges platforms={p.platforms} sourceOnly={p.sourceOnly}/>
        {portName&&<Badge>Port: {portName}</Badge>}
        {p.missingLabel&&<Badge tone="amber" icon={TriangleAlert} title={p.missingReason||p.missingLabel}>{p.missingLabel}</Badge>}
        {p.updateAvailable&&<Badge tone="amber" icon={RefreshCw}>Actualización disponible</Badge>}
      </div>
      <h3 title={gameTitle}>{gameTitle}</h3>
      <p>{p.version|| (p.announced?'Anunciado':p.ready?'Preparado':p.sourceOnly?'Código fuente':'Requiere preparación')}</p>
      <div className="port-actions">
        <Btn icon={SlidersHorizontal} onClick={()=>setPort(p)}>Gestionar</Btn><IconBtn icon={Send} label="Enviar a Steam Deck" onClick={()=>setDeckSend({portId:p.id})}/>
        {playable&&<IconBtn icon={Play} label={'Jugar '+gameTitle} onClick={()=>act('launch',{portId:p.id},'Juego abierto')}/>}
      </div>
    </div>
  </article>;
}

const NAV=[
  ['home','Inicio',LayoutDashboard],
  ['library','Mis juegos',LibraryBig],
  ['ports','Conseguir ports',Download],
  ['deck','Steam Deck',Gamepad2],
  ['ps5','PS5',Tv],
  ['settings','Ajustes',Settings2],
] as const;
const TOOLS=[
  ['emulators','Emuladores',Monitor,'Elegí con qué programa se abre cada consola.'],
  ['bios','BIOS y sistemas',ShieldCheck,'BIOS, firmware, imágenes y archivos de configuración.'],
  ['bios-export','Exportar BIOS',Download,'Armá un ZIP con las rutas del sistema que usás.'],
  ['files','Complementos',Layers3,'DLC, actualizaciones, texturas, temas y partidas.'],
  ['covers','Portadas',ImageIcon,'Buscá y ajustá las carátulas de tu colección.'],
  ['duplicates','Duplicados',Copy,'Revisá copias idénticas y conservá una de cada archivo.'],
  ['space','Espacio',HardDrive,'Consultá el almacenamiento y los archivos para revisar.'],
  ['activity','Actividad',Activity,'Descargas, tareas e historial de operaciones.'],
  ['utilities','Recursos',ExternalLink,'Utilidades y enlaces de la comunidad.']
] as const;

function App(){
  const [focus,setFocus]=useState<FocusTarget|null>(null);
  const [nav,setNav]=useState('home');
  const [settingsTab,setSettingsTab]=useState('general');
  const [platformFor,setPlatformFor]=useState<A>(null);
  const [preferences,setPreferences]=useState<Record<string,Record<string,string|boolean>>|null>(null);
  const [version,setVersion]=useState(0);
  const [toast,setToast]=useState<A>(null);
  const [cover,setCover]=useState<A>(null);
  const [port,setPort]=useState<A>(null);
  const [file,setFile]=useState<A>(null);
  const [deckSend,setDeckSend]=useState<GameToDeck|null>(null);
  const [importing,setImporting]=useState(false);
  const [document,setDocument]=useState<A>(null);
  const [settings,setSettings]=useState<A>(null);
  const [summary,setSummary]=useState<A>(null);
  const [busy,setBusy]=useState<string[]>([]);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const refresh=useCallback(()=>setVersion(v=>v+1),[]);
  const navigate=useCallback((next:string)=>setNav(next),[]);
  const tell=useCallback((text:string,error=false)=>{
    setToast({text,error});
    if(timer.current)clearTimeout(timer.current);
    timer.current=setTimeout(()=>setToast(null),6500);
  },[]);
  const addFolder=useCallback(async()=>{
    try{const next=await api('addGameFolder');if(next){setSettings(next);tell('Carpeta agregada. Buscando juegos…');refresh();}}
    catch(error:A){tell(error.message,true);}
  },[tell,refresh]);
  const setFilter=useCallback((view:string,field:string,value:string|boolean)=>{
    setPreferences(previous=>({...previous,[view]:{...previous?.[view],[field]:value}}));
    void api('saveViewPreference',{view,field,value}).catch(error=>tell(error.message,true));
  },[tell]);
  const search=String(preferences?.[nav]?.search||'');
  const setSearch=(value:string)=>setFilter(nav,'search',value.slice(0,200));
  const act=useCallback(async(method:string,data?:A,message?:string)=>{
    setBusy(v=>[...v,method]);
    try{
      const result=await api(method,data);
      if(message)tell(message);
      refresh();
      return result;
    }catch(error:A){tell(error.message,true);return null;}
    finally{setBusy(v=>v.filter(item=>item!==method));}
  },[refresh,tell]);

  useEffect(()=>{
    api('settings').then(setSettings).catch(e=>tell(e.message,true));
    api('viewPreferences').then(setPreferences).catch(e=>{setPreferences({});tell(e.message,true);});
    return window.todojuegos?.onChange(refresh);
  },[refresh,tell]);
  useEffect(()=>{api('summary').then(setSummary).catch(e=>tell(e.message,true));},[version,tell]);
  useEffect(()=>{
    const interval=setInterval(()=>api('jobs').then((jobs:A[])=>{
      if(jobs.some(j=>['activo','pausado'].includes(j.status)))refresh();
    }).catch(()=>{}),1800);
    return ()=>clearInterval(interval);
  },[refresh]);
  useEffect(()=>{
    if(!settings)return;
    const system=matchMedia('(prefers-color-scheme: dark)');
    const apply=()=>{
      const theme=settings.theme==='system'?(system.matches?'dark':'light'):settings.theme;
      window.document.documentElement.dataset.theme=theme;
      window.document.documentElement.dataset.accent=settings.accent;
      window.document.documentElement.dataset.density=settings.density;
      window.document.documentElement.style.fontSize=settings.fontSize+'px';
    };
    apply();
    system.addEventListener('change',apply);
    return()=>system.removeEventListener('change',apply);
  },[settings]);
  useEffect(()=>{
    const handler=(event:KeyboardEvent)=>{
      if(!event.ctrlKey)return;
      if(event.key.toLowerCase()==='k'){
        event.preventDefault();
        if(!['library','ports','files','covers','bios'].includes(nav))navigate('library');
        window.requestAnimationFrame(()=>window.document.getElementById('global-search')?.focus());
      }
      if(event.key.toLowerCase()==='r'){
        event.preventDefault();
        void act('scan',{},'Buscando juegos…');
      }
    };
    window.addEventListener('keydown',handler);
    return()=>window.removeEventListener('keydown',handler);
  },[act,nav,navigate]);
  useEffect(()=>{window.document.getElementById('main-content')?.scrollTo({top:0});},[nav]);

  const tool=TOOLS.find(([id])=>id===nav);
  const active=summary?.jobs?.find((j:A)=>['activo','pausado'].includes(j.status));
  const searchable=['library','ports','files','covers','bios'].includes(nav);
  const context={addFolder,settingsTab,setSettingsTab,setPlatformFor,setImporting,setFocus,setDeckSend,nav,setNav:navigate,search,setSearch,preferences,setFilter,version,refresh,tell,act,busy,summary,setPort,setFile,setCover,setDocument,settings,setSettings};
  const views:Record<string,React.ReactNode>={
    home:<Home/>,library:<LibraryPage/>,ports:<PortsPage/>,
    deck:<DeckLinkPanel Modal={Modal} onOptions={setDeckSend} onAddFolder={()=>void addFolder()}/>,
    ps5:<Ps5Panel Modal={Modal}/>,
    files:<FilesPage initialCategory="dlc" resources/>,covers:<CoversPage/>,
    emulators:<EmulatorsPage/>,bios:<BiosPage/>,
    'bios-export':<BiosExportPage/>,duplicates:<DuplicatesPage/>,
    space:<SpacePage/>,activity:<ActivityPage/>,settings:<SettingsPage/>,
    utilities:<UtilitiesPage act={act} version={version} Modal={Modal} onDocument={setDocument}/>
  };
  return <Ctx.Provider value={context}>
    <div className="app">
      <aside className="sidebar">
        <button className="brand" onClick={()=>navigate('home')} aria-label="Deckstop, inicio">
          <span className="brand-mark"><img src={appIcon} alt=""/></span><span>Deckstop</span>
        </button>
        <nav aria-label="Navegación principal" className="sidebar-scroll-nav">
          {NAV.map(([id,label,Icon])=>{
            const current=nav===id||id==='settings'&&Boolean(tool);
            const badge=id==='library'&&summary?number((summary.games||0)+(summary.ports||0)):'';
            return <button key={id} type="button" className="nav-item" data-nav={id} aria-label={label} aria-current={current?'page':undefined} onClick={()=>navigate(id)}>
              <Icon size={19} strokeWidth={1.7} aria-hidden="true"/><span className="nav-item-label">{label}</span>
              {badge&&badge!=='0'&&<span className="nav-item-count">{badge}</span>}
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <UpdateReady/>
          <div className="library-path">
            <HardDrive size={16} aria-hidden="true"/>
            <div><b>Tus juegos están en</b><small title={settings?.root}>{settings?.root||'Buscando biblioteca…'}</small></div>
          </div>
          <button type="button" className="about-button" onClick={()=>setDocument({
            title:'Acerca de Deckstop',
            text:`Deckstop ${appVersion}\n\nGestor local de juegos y ports.\n\nFuentes del catálogo: Quiver Launcher (API pública), PortIntegration y awesome-decomp-games.\n\nDiseño: Modern Web Guidance y patrones de componentes de Rune. Tipografía: Manrope y Space Grotesk. Iconos: Lucide.\n\n${hardwareCredits}`
          })}>v{appVersion} <Info size={13} aria-hidden="true"/></button>
        </div>
      </aside>
      <section className="workspace">
        <header className="app-toolbar">
          <div className="toolbar-content">
            {tool&&<button className="breadcrumb" type="button" onClick={()=>{setSettingsTab('tools');navigate('settings');}}><ChevronLeft size={17} aria-hidden="true"/> Ajustes</button>}
            {searchable&&<label className="global-search">
              <Search size={18} aria-hidden="true"/>
              <input id="global-search" placeholder={nav==='ports'?'Buscar un port…':nav==='library'?'Buscar un juego…':'Buscar en la colección…'} value={search} onChange={e=>setSearch(e.target.value)} aria-label={nav==='ports'?'Buscar ports':'Buscar en la colección'}/>
              {search?<IconBtn icon={X} label="Borrar búsqueda" onClick={()=>setSearch('')}/>:<kbd>Ctrl K</kbd>}
            </label>}
            <div className="toolbar-actions">
              <IconBtn icon={RefreshCw} label="Volver a buscar juegos" disabled={active?.type==='scan'} onClick={()=>act('scan',{},'Buscando juegos…')}/>
              <Btn icon={Plus} onClick={()=>void addFolder()}>Agregar carpeta</Btn>
            </div>
          </div>
          <div className="window-controls">
            <IconBtn icon={Minus} label="Minimizar ventana" onClick={()=>api('minimize')}/>
            <IconBtn icon={Square} label="Maximizar o restaurar ventana" onClick={()=>api('maximize')}/>
            <button type="button" className="icon-btn window-close" aria-label="Cerrar programa" onClick={()=>api('close')}><X size={17} aria-hidden="true"/></button>
          </div>
        </header>
        <main id="main-content">
          <div className="view-enter" key={nav}>{(!summary||!preferences)&&nav!=='home'?<Loading text="Leyendo el índice local…"/>:views[nav]}</div>
        </main>
        {active&&<button className="job-pill" onClick={()=>navigate('activity')}>
          <LoaderCircle className={active.status==='activo'?'spin':''} size={16} aria-hidden="true"/>
          <span>{active.status==='pausado'?'Trabajo pausado':active.message}</span>
          {active.progress>0&&<b>{Math.round(active.progress*100)}%</b>}
          <ChevronRight size={15} aria-hidden="true"/>
        </button>}
      </section>
    </div>
    <Ps5Tray/>
    {toast&&<div className={'toast '+(toast.error?'error':'')} role={toast.error?'alert':'status'}>{toast.error?<TriangleAlert size={19}/>:<Check size={19}/>}<span>{toast.text}</span><IconBtn icon={X} label="Cerrar mensaje" onClick={()=>setToast(null)}/></div>}
    {cover&&<CoverModal target={cover} onClose={()=>setCover(null)}/>}
    {port&&<PortModal p={port} onClose={()=>setPort(null)}/>}
    {file&&<FileModal key={file.id} f={file} onClose={()=>setFile(null)}/>}
    {platformFor&&<PlatformModal f={platformFor} onClose={()=>setPlatformFor(null)}/>}
    {importing&&<ImportModal onClose={()=>setImporting(false)}/>}
    {focus&&<FocusDialog target={focus} Modal={Modal} close={()=>setFocus(null)}/>}
    {deckSend&&<SendGameDialog game={deckSend} Modal={Modal} onClose={()=>setDeckSend(null)} onFindCompatible={title=>{setDeckSend(null);setPort(null);setFile(null);setFilter("ports","tab","explore");setFilter("ports","provider","main");setFilter("ports","os","linux");setFilter("ports","platform","");setFilter("ports","search",splitGameAndPort(title).gameTitle);navigate("ports");}}/>}
    {document&&<Modal title={document.title} wide onClose={()=>setDocument(null)}><pre className="document">{document.text}</pre></Modal>}
  </Ctx.Provider>;
}

function Home(){
  const {setNav,act,setFocus,busy,summary,settings,setFilter,addFolder}=useApp();
  const {data,error,reload}=useData('recentGames');
  const library=useData('library',{limit:12});
  const target=(game:PlayedGame)=>game.kind==='port'?{portId:game.id}:{fileId:game.id};
  const open=(section:string,kind?:string)=>{if(kind)setFilter('library','kind',kind);setNav(section);};
  if(error)return <ErrorBox text={error} retry={reload}/>;
  const counts=library.data?.counts;
  const scan=summary?.jobs?.find((job:A)=>job.type==='scan'&&['activo','pausado'].includes(job.status));
  if(data?.length)return <LauncherHome recent={data} launching={busy.includes('launch')} onBrowse={section=>setNav(section)}
    onPlay={game=>act('launch',target(game),'Juego abierto')}
    onFocus={game=>setFocus({title:game.title,...target(game)})}>
    {counts?.unknown>0&&<UnknownNotice count={counts.unknown} onOpen={()=>open('library','unknown')}/>}
  </LauncherHome>;
  if(!counts||!data)return <Loading text="Leyendo tu biblioteca…"/>;
  return <div className="launcher-home">
    <PageHead title={scan&&!counts.all?'Buscando tus juegos…':counts.all?'Tus juegos están listos':'Todavía no encontramos juegos'}
      description={scan&&!counts.all?'Puede tardar unos minutos si la carpeta es grande. No se mueve ni se cambia ningún archivo.'
        :counts.all?`Encontramos ${number(counts.roms)} ${counts.roms===1?'juego':'juegos'} para emulador y ${number(counts.ports)} ${counts.ports===1?'port':'ports'}.`
        :`Miramos en ${settings?.root||'tu carpeta'} y no había juegos que reconozcamos.`}/>
    {scan&&<div className="notice" role="status"><LoaderCircle size={18} className="spin" aria-hidden="true"/><span className="path-ellipsis">{scan.message}</span></div>}
    {counts.unknown>0&&<UnknownNotice count={counts.unknown} onOpen={()=>open('library','unknown')}/>}
    <div className="browse-shelves start-steps">
      {counts.all>0?<>
        <button type="button" onClick={()=>open('library','all')}><span className="shelf-icon"><Play size={21} aria-hidden="true"/></span><span><strong>Jugar en esta PC</strong><small>Elegí un juego y tocá Jugar.</small></span><ArrowRight size={18} aria-hidden="true"/></button>
        <button type="button" onClick={()=>open('deck')}><span className="shelf-icon"><Send size={21} aria-hidden="true"/></span><span><strong>Pasarlos a la Steam Deck</strong><small>Opcional. Por tu red, sin cables ni pendrives.</small></span><ArrowRight size={18} aria-hidden="true"/></button>
      </>:!scan&&<button type="button" onClick={()=>void addFolder()}><span className="shelf-icon"><FolderOpen size={21} aria-hidden="true"/></span><span><strong>Elegir otra carpeta</strong><small>Mostranos dónde están tus juegos.</small></span><ArrowRight size={18} aria-hidden="true"/></button>}
      <button type="button" onClick={()=>open('ports')}><span className="shelf-icon"><Download size={21} aria-hidden="true"/></span><span><strong>Conseguir ports</strong><small>Juegos adaptados para PC, sin emulador.</small></span><ArrowRight size={18} aria-hidden="true"/></button>
    </div>
    {library.data.items.length>0&&<section><h2 className="subheading">Tu colección</h2><LibraryGrid items={library.data.items}/></section>}
  </div>;
}
function UnknownNotice({count,onOpen}:A){
  return <div className="notice unknown-notice"><Disc3 size={19} aria-hidden="true"/><span>{count===1?'Hay un juego y no sabemos de qué consola es.':`Hay ${number(count)} juegos y no sabemos de qué consola son.`}</span><Btn onClick={onOpen}>Elegir consola</Btn></div>;
}

function LibraryCard({item}:A){
  const {setPort,setFile,setPlatformFor,act,setDeckSend,setNav,version}=useApp();
  const port=item.kind==='port';
  const unknown=item.platform==='otros';
  const {gameTitle,portName}=port?splitGameAndPort(item.title):{gameTitle:item.title,portName:''};
  const playable=port?Boolean(item.launcherId):!unknown;
  const noEmulator=item.missingLabel==='Falta emulador';
  const badge=port&&item.updateAvailable?'Actualización disponible':item.missingLabel;
  const favorite=()=>port?act('favoritePort',{id:item.id,value:!item.favorite}):act('favorite',{id:item.id,value:!item.favorite});
  return <article className="game-card library-card">
    <button className="game-cover" aria-label={'Ver '+gameTitle} onClick={()=>port?setPort(item):setFile(item)}>
      <Poster src={port?item.art:'todoart://art/'+(item.artId||item.id)+'?v='+version} title={gameTitle} platform={unknown?'¿Qué consola?':item.platform}/>
    </button>
    <div className="game-info">
      <span className="library-kind">{port?'Port'+(portName?' · '+portName:''):unknown?'Consola sin elegir':platformNames[item.platform]||item.platform}</span>
      <h3 title={gameTitle}>{gameTitle}</h3>
      {badge&&!unknown&&!noEmulator&&<Badge tone="amber" icon={port&&item.updateAvailable?RefreshCw:TriangleAlert} title={item.missingReason}>{badge}</Badge>}
      <div className="library-actions">
        {unknown?<Btn kind="primary" onClick={()=>setPlatformFor(item)}>Elegir consola</Btn>
          :noEmulator?<Btn title={item.missingReason} onClick={()=>setNav('emulators')}>Elegir emulador</Btn>
          :playable?<Btn kind="primary" icon={Play} aria-label={'Jugar '+gameTitle} onClick={()=>act('launch',port?{portId:item.id}:{fileId:item.id},'Juego abierto')}>Jugar</Btn>
          :<Btn onClick={()=>setPort(item)}>Preparar</Btn>}
        {!unknown&&!noEmulator&&<IconBtn icon={Send} label={'Enviar '+gameTitle+' a Steam Deck'} onClick={()=>setDeckSend(port?{portId:item.id}:{fileId:item.id})}/>}
        <button type="button" className="icon-btn" aria-label={(item.favorite?'Quitar de favoritos: ':'Agregar a favoritos: ')+gameTitle} title={item.favorite?'Quitar de favoritos':'Agregar a favoritos'} aria-pressed={!!item.favorite} onClick={favorite}><Heart size={17} fill={item.favorite?'currentColor':'none'} aria-hidden="true"/></button>
      </div>
    </div>
  </article>;
}
const LibraryGrid=({items}:A)=><div className="games-grid library-grid">{items.map((item:A)=><LibraryCard key={item.kind+item.id} item={item}/>)}</div>;

function LibraryPage(){
  const {search,setSearch,setPort,setFile,setPlatformFor,setDeckSend,setFocus,act,version,summary,addFolder,setNav,settings}=useApp();
  const [kind,setKind]=useStoredFilter('library','kind','all');
  const [platform,setPlatform]=useStoredFilter('library','platform','');
  const [view,setView]=useStoredFilter('library','view','grid');
  const [offset,setOffset]=useState(0);
  const query=useDebounce(search.trim());
  useEffect(()=>setOffset(0),[query,kind,platform]);
  const {data,loading,error,reload}=useData('library',{kind,platform:['ports','updates','unknown'].includes(kind)?'':platform,search:query,offset,limit:36});
  const counts=data?.counts;
  const chips=[['all','Todos',counts?.all],['roms','Con emulador',counts?.roms],['ports','Ports',counts?.ports],['favorites','Favoritos',counts?.favorites],
    ...(counts?.updates||kind==='updates'?[['updates','Con actualización',counts?.updates]]:[]),...(counts?.unknown||kind==='unknown'?[['unknown','Sin consola',counts?.unknown]]:[])];
  const clear=()=>{setSearch('');setKind('all');setPlatform('');};
  const scanning=summary?.jobs?.some((job:A)=>job.type==='scan'&&job.status==='activo');
  const shelf=(item:A)=>{
    const port=item.kind==='port',game=port?{portId:item.id}:{fileId:item.id},unknown=item.platform==='otros';
    return {id:item.kind+item.id,title:item.title,art:port?item.art:'todoart://art/'+(item.artId||item.id)+'?v='+version,discArt:item.discArt,spineArt:item.spineArt,platforms:port?item.platforms:undefined,
      platform:port?undefined:platformNames[item.platform]||item.platform,origin:port?localCaseOrigin(item):caseOrigin(item.platform),subtitle:port?item.version:bytes(item.size),updateAvailable:item.updateAvailable,
      guideNote:port?item.requirement||item.support:`${platformNames[item.platform]||''} · ${bytes(item.size)}`,repoUrl:item.repo,missingLabel:item.missingLabel,missingReason:item.missingReason,
      onOpen:()=>port?setPort(item):unknown?setPlatformFor(item):setFile(item),onSend:()=>setDeckSend(game),
      onPlay:(port?item.launcherId:!unknown)?()=>act('launch',game,'Juego abierto'):undefined,onFocus:(port?item.launcherId:!unknown)?()=>setFocus({title:item.title,...game}):undefined,
      onOpenExternal:(url:string)=>act('external',{url})};
  };
  return <>
    <PageHead title="Mis juegos" description="Todo lo que tenés, en un solo lugar."/>
    <div className="library-bar">
      <div className="tabs" aria-label="Qué mostrar">{chips.map(([id,label,count]:A)=><button key={id} type="button" aria-pressed={kind===id} onClick={()=>setKind(id)}>{label}{count!==undefined&&<small>{number(count)}</small>}</button>)}</div>
      {!['ports','updates','unknown'].includes(kind)&&(data?.consoles.length||0)>1&&<select aria-label="Consola" value={platform} onChange={event=>setPlatform(event.target.value)}>
        <option value="">Todas las consolas</option>{data.consoles.map((entry:A)=><option key={entry.platform} value={entry.platform}>{entry.platform==='otros'?'Sin consola':platformNames[entry.platform]||entry.platform} ({number(entry.games)})</option>)}</select>}
      <div className="view-switch"><IconBtn icon={Grid2X2} label="Ver carátulas" aria-pressed={view!=='shelf'} onClick={()=>setView('grid')}/><IconBtn icon={LibraryBig} label="Ver estante" aria-pressed={view==='shelf'} onClick={()=>setView('shelf')}/></div>
    </div>
    {error?<ErrorBox text={error} retry={reload}/>:!data?<LoadingCards label="Leyendo tus juegos…"/>:
    data.items.length?<div className={'file-results '+(loading?'refreshing':'')}>{view==='shelf'?<PortShelf openLabel="Ver ficha" items={data.items.map(shelf)}/>:<LibraryGrid items={data.items}/>}</div>:
    counts.all===0?<Empty title={scanning?'Buscando tus juegos…':'Todavía no hay juegos'} action={!scanning&&<div className="inline-actions"><Btn kind="primary" icon={FolderOpen} onClick={()=>void addFolder()}>Agregar una carpeta</Btn><Btn icon={Download} onClick={()=>setNav('ports')}>Conseguir ports</Btn></div>}>{scanning?'Van a aparecer acá a medida que termine la búsqueda.':`No encontramos juegos en ${settings?.root||'tu carpeta'}.`}</Empty>:
    query?<Empty icon={Search} title={`No hay resultados para “${query}”`} action={<Btn onClick={clear}>Ver todos los juegos</Btn>}>Probá con otra parte del nombre.</Empty>:
    kind==='favorites'?<Empty icon={Heart} title="Todavía no tenés favoritos">Tocá el corazón de un juego para encontrarlo rápido acá.</Empty>:
    kind==='ports'?<Empty icon={Gamepad2} title="Todavía no tenés ports" action={<Btn kind="primary" icon={Download} onClick={()=>setNav('ports')}>Conseguir ports</Btn>}>Son juegos adaptados para PC que no necesitan emulador.</Empty>:
    <Empty title="No hay juegos acá" action={<Btn onClick={clear}>Ver todos los juegos</Btn>}/>}
    {data&&data.total>data.limit&&<div className="pagination"><span>{number(offset+1)}–{number(Math.min(offset+36,data.total))} de {number(data.total)}</span><div>
      <Btn icon={ChevronLeft} disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-36))}>Anterior</Btn><Btn disabled={offset+36>=data.total} onClick={()=>setOffset(offset+36)}>Siguiente <ChevronRight size={16}/></Btn></div></div>}
  </>;
}

function PlatformModal({f,onClose}:A){
  const {act}=useApp();
  const [platform,setPlatform]=useState(f.platform==='otros'?'':f.platform);
  const [folder,setFolder]=useState(false);
  const parent=f.path.split(/[\\/]/).at(-2);
  return <Modal title="¿De qué consola es?" subtitle={f.title||f.name} onClose={onClose} footer={<Btn kind="primary" disabled={!platform} onClick={async()=>{const changed=await act('setPlatform',{id:f.id,platform,folder},'Consola guardada');if(changed!==null)onClose();}}>Guardar</Btn>}>
    <label className="field">Consola<select autoFocus value={platform} onChange={event=>setPlatform(event.target.value)}><option value="">Elegí una…</option>
      {Object.entries(platformNames).filter(([id])=>!['pc','android'].includes(id)).sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    {f.platform==='otros'&&<label className="deck-check"><input type="checkbox" checked={folder} onChange={event=>setFolder(event.target.checked)}/> También para los demás juegos sin consola de la carpeta “{parent}”</label>}
    <p className="helper">El archivo no se mueve ni se modifica.</p>
  </Modal>;
}

/** Tells what an installed port still needs and puts it in place. */
function PortNeeds({port}:A){
  const {act,busy}=useApp();
  const {data}=useData('portNeeds',{id:port.id});
  const working=busy.includes('placeOriginal');
  if(!data||data.state==='unknown')return null;
  if(data.state==='asks')return <div className="notice subtle"><Info size={18} aria-hidden="true"/><span><b>El port te va a pedir tu copia del juego al abrirlo.</b></span></div>;
  const formats=data.extensions?.length?data.extensions.map((ext:string)=>ext.toUpperCase()).join(' o '):'';
  if(data.state==='ready')return <div className="notice subtle"><CheckCheck size={18} aria-hidden="true"/><span><b>Tu copia del juego ya está en su lugar.</b> {data.files.join(', ')}</span></div>;
  const place=(value:A)=>act('placeOriginal',{id:port.id,...value},undefined);
  return <section className="needs-card" aria-labelledby="needs-title">
    <h3 id="needs-title"><Disc3 size={19} aria-hidden="true"/> Falta tu copia del juego</h3>
    <p>Este port usa los archivos del juego original{formats&&<> en formato <b>{formats}</b></>}. Deckstop lo pone en la carpeta correcta y tu archivo queda donde está.</p>
    {data.matches.length>0&&<div className="pick-list">{data.matches.map((game:A)=><button key={game.id} type="button" disabled={working} onClick={()=>void place({fileId:game.id})}><Disc3 size={20} aria-hidden="true"/><span><b>{game.title}</b><small>{platformNames[game.platform]||'Sin consola'} · {bytes(game.size)}</small></span><em>Usar este</em></button>)}</div>}
    <Btn icon={working?LoaderCircle:FolderOpen} disabled={working} onClick={()=>void place({})}>{working?'Poniendo el juego en su lugar…':data.matches.length?'Elegir otro archivo':'Elegir archivo'}</Btn>
  </section>;
}

function FilesPage({resources=false,initialCategory='roms',config=false}:A){const{search,summary,act,setFile,setFocus,setDeckSend,version}=useApp();const scope=config?'bios-config':resources?'files':'library';const[category,setCategory]=useStoredFilter(scope,'category',initialCategory);const[platform,setPlatform]=useStoredFilter(scope,'platform','');const[sort,setSort]=useStoredFilter(scope,'sort','name');const[view,setView]=useStoredFilter(scope,'view',config?'list':'grid');const[favorites,setFavorites]=useStoredFilter(scope,'favorite',false);const[offset,setOffset]=useState(0);const debounced=useDebounce(search);useEffect(()=>setOffset(0),[debounced,category,platform,sort,favorites]);const{data,loading,error,reload}=useData('files',{category,platform,search:debounced,gamesOnly:category==='roms'&&!config,favorite:favorites,sort,offset,limit:36,configOnly:config,groupGames:!config&&!resources});return <><PageHead eyebrow={config?'Configuraciones':''} title={config?'Archivos de configuración':resources?'Complementos':'Juegos'} description={config?'Editá archivos de texto con respaldo y registro de cada cambio.':resources?'DLC, texturas, temas y archivos de tus juegos.':'Elegí un juego y abrilo con su emulador.'} actions={<Badge icon={Database}>{number(data?.total||0)} archivos</Badge>}/><div className="filterbar">{(resources||config)&&<label><Filter size={16}/><select aria-label="Categoría" value={category} onChange={e=>{setCategory(e.target.value);setPlatform('');}}>{(config?['configuraciones','emuladores','ports','roms','bios']:['dlc','actualizaciones','texturas','themes','multimedia','instaladores','partidas','mods','herramientas']).map(v=><option key={v} value={v}>{({roms:'ROMs',dlc:'DLC',actualizaciones:'Actualizaciones',texturas:'Texturas',themes:'Temas',multimedia:'Multimedia',sistemas:'Imágenes de sistema',bios:'BIOS',instaladores:'Instaladores',partidas:'Partidas',mods:'Mods',herramientas:'Herramientas',emuladores:'Emuladores',ports:'Ports',configuraciones:'Configuraciones'} as A)[v]}</option>)}</select></label>}{category==='roms'&&<label><select aria-label="Consola" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">Todas las consolas</option>{summary.platforms.map((p:A)=><option key={p.platform} value={p.platform}>{platformNames[p.platform]||p.platform} ({number(p.games)})</option>)}</select></label>}<button className={'filter-favorite '+(favorites?'chosen':'')} aria-pressed={favorites} onClick={()=>setFavorites(!favorites)}><Heart size={16} fill={favorites?'currentColor':'none'}/> Favoritos</button><div className="filter-spacer"/><label><select aria-label="Ordenar archivos" value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Nombre A–Z</option><option value="size">Mayor tamaño</option><option value="recent">Más recientes</option></select></label><div className="view-switch"><IconBtn icon={Grid2X2} label="Vista de tarjetas" aria-pressed={view==='grid'} onClick={()=>setView('grid')}/>{category==='roms'&&!config&&!resources&&<IconBtn icon={LibraryBig} label="Vista de estante" aria-pressed={view==='shelf'} onClick={()=>setView('shelf')}/>}<IconBtn icon={List} label="Vista de lista" aria-pressed={view==='list'} onClick={()=>setView('list')}/></div></div>{error?<ErrorBox text={error} retry={reload}/>:loading&&!data?(view==='grid'?<LoadingCards label="Leyendo tus juegos…"/>:<Loading/>):data?.items.length===0?<Empty title="No hay archivos de este tipo">Si agregaste archivos recién, tocá el botón de volver a buscar.</Empty>:<><div className={'file-results '+(loading?'refreshing':'')}>{view==='shelf'&&category==='roms'&&!config&&!resources?<PortShelf openLabel="Ver ficha" items={data?.items.map((f:A)=>({id:f.id,title:f.title,art:f.game?'todoart://art/'+(f.artId||f.id)+'?v='+version:undefined,platform:platformNames[f.platform]||f.platform,origin:caseOrigin(f.platform),subtitle:bytes(f.size)+(f.variantCount>1?` · ${f.variantCount} versiones`:''),guideNote:`${platformNames[f.platform]||f.platform} · ${f.ext.replace('.','').toUpperCase()} (${bytes(f.size)})`,status:f.ext.replace('.','').toUpperCase(),missingLabel:f.missingLabel,missingReason:f.missingReason,onOpen:()=>setFile(f),onSend:f.game?()=>setDeckSend({fileId:f.id}):undefined,onPlay:f.game?()=>act('launch',{fileId:f.id},'Juego abierto con su emulador'):undefined,onFocus:f.game?()=>setFocus({title:f.title||f.name,fileId:f.id}):undefined}))}/>:view==='grid'?<div className="games-grid">{data?.items.map((f:A)=><article className="game-card" key={f.id}><button className="game-cover" onClick={()=>setFile(f)} aria-label={'Ver '+f.title}><Poster src={f.game?'todoart://art/'+(f.artId||f.id)+'?v='+version:undefined} title={f.title} platform={f.platform}/><span className="game-format">{f.ext.replace('.','').toUpperCase()}</span></button><div className="game-info"><div className="game-platform"><PlatformIcon platform={f.platform}/>{f.missingLabel&&<Badge tone="amber" icon={TriangleAlert} title={f.missingReason||f.missingLabel}>{f.missingLabel}</Badge>}{f.variantCount>1&&<span className="badge">{f.variantCount} versiones</span>}</div><h3 title={f.title}>{f.title}</h3><div><small>{bytes(f.size)}</small><div className="game-actions">{f.game&&<IconBtn icon={Send} label={"Enviar "+f.title+" a Steam Deck"} onClick={()=>setDeckSend({fileId:f.id})}/>} {f.game&&<IconBtn icon={Play} label={'Jugar '+f.title} onClick={()=>act('launch',{fileId:f.id},'Juego abierto con su emulador')}/>}<IconBtn icon={Heart} label={f.favorite?'Quitar de favoritos':'Agregar a favoritos'} aria-pressed={!!f.favorite} onClick={()=>act('favorite',{id:f.id,value:!f.favorite})}/></div></div></div></article>)}</div>:<div className="file-table"><div className="table-head"><span>Archivo</span><span>Plataforma</span><span>Tamaño</span><span/></div>{data?.items.map((f:A)=><div className="file-row" key={f.id}><button className="file-name" onClick={()=>setFile(f)}><span className="file-icon">{config?<FileCog size={20}/>:<Disc3 size={20}/>}</span><span><b>{f.name}</b><small>{f.path}</small></span></button><span><PlatformIcon platform={f.platform}/>{f.variantCount>1&&<span className="badge">{f.variantCount} versiones</span>}</span><span className="mono">{bytes(f.size)}</span><div className="inline-actions">{f.game&&<IconBtn icon={Send} label={"Enviar "+f.title+" a Steam Deck"} onClick={()=>setDeckSend({fileId:f.id})}/>}<IconBtn icon={FolderOpen} label="Abrir ubicación" onClick={()=>act('reveal',{id:f.id})}/></div></div>)}</div>}</div><div className="pagination"><span>{number(offset+1)}–{number(Math.min(offset+36,data?.total||0))} de {number(data?.total||0)}</span><div><Btn icon={ChevronLeft} disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-36))}>Anterior</Btn><Btn disabled={offset+36>=(data?.total||0)} onClick={()=>setOffset(offset+36)}>Siguiente <ChevronRight size={16}/></Btn></div></div></>}</>;}
function CoversPage(){const{search,summary,act,setCover,version}=useApp();const[kind,setKind]=useStoredFilter('covers','kind','roms'),[platform,setPlatform]=useStoredFilter('covers','platform',''),[missing,setMissing]=useStoredFilter('covers','missing',false),[offset,setOffset]=useState(0);const debounced=useDebounce(search);const stats=useData('coverStats');const files=useData('files',{category:'roms',gamesOnly:true,platform,search:debounced,missingArt:missing,limit:36,offset});const ports=useData('ports');useEffect(()=>setOffset(0),[debounced,platform,missing,kind]);const running=summary?.jobs?.some((j:A)=>j.type==='covers'&&['activo','pausado'].includes(j.status));return <><PageHead eyebrow="" title="Portadas" description="Usá las imágenes locales, completá las faltantes y elegí la portada de cada juego." actions={<Btn kind="primary" icon={running?LoaderCircle:Download} disabled={running} onClick={()=>act('coverScan',{kind:kind==='ports'?'ports':platform?'roms':'all',platform:kind==='roms'?platform:''},'Gestión de portadas iniciada. Podés pausarla en Actividad.')}>Completar faltantes</Btn>}/><div className="stats-grid three cover-stats"><div className="stat"><span>ROMs con portada vinculada</span><strong>{number(stats.data?.linked||0)}</strong></div><div className="stat"><span>ROMs por completar</span><strong>{number(stats.data?.missing||0)}</strong></div><div className="stat"><span>Ports con portada local</span><strong>{stats.data?.portsLinked||0} / {stats.data?.ports||0}</strong></div></div><div className="tabs-row"><div className="tabs"><button className={kind==='roms'?'active':''} onClick={()=>setKind('roms')}>Juegos de consola</button><button className={kind==='ports'?'active':''} onClick={()=>setKind('ports')}>Ports Windows / Linux</button></div>{kind==='roms'&&<><select aria-label="Plataforma de portadas" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">Todas las consolas</option>{summary.platforms.map((p:A)=><option key={p.platform} value={p.platform}>{platformNames[p.platform]||p.platform}</option>)}</select><label className="cover-checkbox"><input type="checkbox" checked={missing} onChange={e=>setMissing(e.target.checked)}/> Solo sin portada</label></>}</div><div className="notice subtle"><ImageIcon size={19}/><span>Primero se aprovechan las imágenes de tu colección. Para las faltantes se buscan coincidencias por título y consola en Libretro; las de ports se obtienen de Quiver y Wikipedia. Tus portadas personalizadas se conservan y quedan disponibles sin conexión.</span></div>{kind==='ports'?<div className="ports-grid">{ports.data?.filter((p:A)=>!search||p.title.toLowerCase().includes(search.toLowerCase())).map((p:A)=><PortCard key={p.id} p={p}/>)}</div>:files.error?<ErrorBox text={files.error}/>:files.loading&&!files.data?<Loading/>:<><div className="games-grid">{files.data?.items.map((f:A)=><article className="game-card" key={f.id}><button className="game-cover" aria-label={'Gestionar portada de '+f.title} onClick={()=>setCover(f.id)}><Poster src={'todoart://art/'+(f.artId||f.id)+'?v='+version} title={f.title} platform={f.platform}/><span className="game-format"><ImagePlus size={15}/></span></button><div className="game-info"><span>{platformNames[f.platform]||f.platform}</span><h3>{f.title}</h3><Btn kind="text" icon={ImagePlus} onClick={()=>setCover(f.id)}>Cambiar portada</Btn></div></article>)}</div>{!files.data?.total&&<Empty icon={ImageIcon} title="No hay juegos con esos filtros"/>}<div className="pagination"><span>{number(files.data?.total||0)} juegos</span><div><Btn disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-36))}>Anterior</Btn><Btn disabled={offset+36>=(files.data?.total||0)} onClick={()=>setOffset(offset+36)}>Siguiente</Btn></div></div></>}</>;}
function CoverModal({target,onClose}:A){const{act,version}=useApp();const{data,loading,error}=useData('coverInfo',{target});const[busy,setBusy]=useState(false);return <Modal title="Gestionar portada" subtitle={data?.title} onClose={onClose} footer={<Btn onClick={onClose}>Listo</Btn>}>{loading&&!data?<Loading/>:error?<ErrorBox text={error}/>:<div className="cover-editor"><div className="cover-preview"><Poster src={'todoart://art/'+target+'?v='+version} title={data?.title||'Portada'}/></div><div><Badge icon={ImageIcon}>{data?.source}</Badge><h3>{data?.title}</h3><p className="helper">Elegí una imagen PNG, JPEG o WebP de hasta 10 MiB. Se guarda en multimedia/portadas; la imagen de origen se conserva.</p><div className="cover-editor-actions"><Btn kind="primary" icon={ImagePlus} disabled={busy} onClick={async()=>{setBusy(true);await act('setCover',{target},'Portada guardada');setBusy(false);}}>Elegir imagen</Btn><Btn icon={Download} onClick={()=>act('coverScan',{target,kind:data?.platform==='ports'?'ports':'roms'},'Búsqueda iniciada. Se conserva cualquier portada existente.')}>Buscar faltante</Btn><Btn icon={RotateCcw} disabled={!data?.custom} onClick={()=>act('resetCover',{target},'Portada predeterminada restaurada')}>Usar predeterminada</Btn></div>{data?.path&&<p className="path-box">{data.path}</p>}</div></div>}</Modal>;}
const normalizeSearch=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const availableOn=(platforms:string[]|undefined,os:string)=>!os || Boolean(platforms?.some(platform=>platform.toLowerCase()===os));

function PortsPage(){
  const {search,setDocument,act,version,preferences,setFilter}=useApp();
  const [saved,setTab]=useStoredFilter('ports','tab','explore');
  const tab=['explore','integration','decomps'].includes(saved)?saved:'explore';
  const [os,setOs]=useStoredFilter('ports','os','');
  const [consoleFilter,setConsoleFilter]=useStoredFilter('ports','platform','');
  const [layout,setLayout]=useStoredFilter('ports','exploreView','grid');
  const [catalogSelected,setCatalogSelected]=useState<A>(null);
  const debounced=useDebounce(search.trim(),300);
  const source=tab==='decomps'?'awesome':'portintegration';
  const shelf=layout==='shelf';
  return <>
    <PageHead title="Conseguir ports" description="Juegos adaptados para PC y Steam Deck, sin emulador. Vos ponés tu copia del juego original."/>
    <div className="library-bar">
      <div className="tabs" aria-label="Catálogos">{[['explore','Catálogo'],['integration','Más ports'],['decomps','En desarrollo']].map(([id,label])=><button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>
      {tab==='explore'&&<>
        <select aria-label="Consola original" value={consoleFilter} onChange={event=>setConsoleFilter(event.target.value)}><option value="">Todas las consolas</option>{portConsoles.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select>
        <select aria-label="Dónde se juega" value={os} onChange={event=>setOs(event.target.value)}><option value="">PC y Steam Deck</option><option value="windows">Windows</option><option value="linux">Steam Deck / Linux</option></select>
        {(os||consoleFilter)&&<Btn kind="text" icon={X} onClick={()=>{setOs('');setConsoleFilter('');}}>Limpiar</Btn>}
      </>}
      <div className="view-switch"><IconBtn icon={Grid2X2} label="Ver tarjetas" aria-pressed={!shelf} onClick={()=>setLayout('grid')}/><IconBtn icon={LibraryBig} label="Ver estante" aria-pressed={shelf} onClick={()=>setLayout('shelf')}/></div>
    </div>
    {tab==='explore'?<PortCatalog key={JSON.stringify([debounced,os,consoleFilter])} search={debounced} os={os} consoleFilter={consoleFilter} onSelect={setCatalogSelected} shelf={shelf}/>:
      <CommunityCatalog key={source} source={source} prefs={preferences?.['community-'+source]} onPreference={(field:string,value:string)=>setFilter('community-'+source,field,value)} search={search} act={act} version={version} Modal={Modal} onDocument={setDocument} embedded shelf={shelf}/>}
    {catalogSelected&&<CatalogModal p={catalogSelected} initialOS={os} onClose={()=>setCatalogSelected(null)}/>}
  </>;
}

function PortCatalog({search,os,consoleFilter,onSelect,shelf}:A){
  const [pages,setPages]=useState<string[]>(['']);
  const cursor=pages.at(-1)||'';
  return <PortCatalogPage key={cursor} search={search} os={os} consoleFilter={consoleFilter} cursor={cursor} onSelect={onSelect} shelf={shelf}
    page={pages.length} onNext={(next:string)=>setPages(old=>old.includes(next)?old:[...old,next])}
    onPrevious={()=>setPages(old=>old.slice(0,-1))}/>;
}

function PortCatalogPage({search,os,consoleFilter,cursor,page,onSelect,onNext,onPrevious,shelf}:A){
  const {act}=useApp();
  const {data,loading,error,reload}=useData('quiver',{search,os,cursor,console:consoleFilter==='mame'?'arcade':consoleFilter});
  const items=(data?.items||[]).filter((project:A)=>availableOn(project.supportedOS,os));
  if(error)return <ErrorBox text={error} retry={reload}/>;
  if(loading)return <LoadingCards label="Buscando ports…" landscape/>;
  return <>
    {data?.offline&&<p className="notice">Mostrando la última consulta guardada.</p>}
    {!items.length?<Empty icon={Gamepad2} title="No hay resultados para esta búsqueda"/>:
    shelf?<PortShelf openLabel="Ver versiones" items={items.map((p:A)=>({
      id:p.id,title:p.name||p.projectName,portName:p.projectName&&p.projectName!==p.name?p.projectName:undefined,
      art:p.libraryArt?.header||p.artwork,platforms:p.supportedOS,origin:catalogCaseOrigin(p.consoles),
      subtitle:p.projectName&&p.projectName!==p.name?`Port: ${p.projectName}`:undefined,
      guideNote:p.description||p.projectName,
      repoUrl:p.repoUrl||p.sourceUrl||p.url,
      onOpen:()=>onSelect(p),
      onOpenExternal:(url:string)=>act('external',{url})
    }))}/>:<div className="ports-grid">{items.map((p:A)=>{
      const {gameTitle,portName}=splitGameAndPort(p.name||p.projectName,p.projectName);
      return <article className="port-card" key={p.id}>
      <button className="cover-button" onClick={()=>onSelect(p)} aria-label={'Ver '+gameTitle}>
        <Poster src={p.libraryArt?.header||p.artwork} title={gameTitle} landscape/>
      </button>
      <div className="port-content">
        <div className="port-meta">
          <OSBadges platforms={p.supportedOS||[]}/>
          {portName&&<Badge>Port: {portName}</Badge>}
        </div>
        <h3>{gameTitle}</h3>
        <div className="port-actions"><Btn icon={ArrowUpRight} onClick={()=>onSelect(p)}>Ver versiones</Btn></div>
      </div>
    </article>;})}</div>}
    {(page>1||data?.nextCursor&&!data?.isDone)&&<div className="pagination">
      <span>Página {page}</span>
      <div>
        <Btn icon={ChevronLeft} disabled={page===1} onClick={onPrevious}>Anterior</Btn>
        <Btn disabled={!data?.nextCursor||data?.isDone} onClick={()=>onNext(data.nextCursor)}>Siguiente <ChevronRight size={16}/></Btn>
      </div>
    </div>}
  </>;
}

function CatalogModal({p,onClose,initialOS}:A){
  const {act,setDocument}=useApp();
  const {data,loading,error,reload}=useData('quiverDetail',{slug:p.slug});
  const [os,setOs]=useState(initialOS||(!p.supportedOS?.includes('windows')&&p.supportedOS?.includes('linux')?'linux':'windows'));
  const [version,setVersion]=useState('');
  const [asset,setAsset]=useState('');
  const [pending,setPending]=useState(false);
  const [attempts,setAttempts]=useState<Record<string,{id?:string;path?:string}>>({});
  const releases=(data?.releases?.items||[]).filter((release:A)=>release.state==='verified'&&release.assets?.some((item:A)=>item.os===os));
  const release=releases.find((item:A)=>item.version===version)||releases[0];
  const assets=(release?.assets||[]).filter((item:A)=>item.os===os);
  const chosen=assets.find((item:A)=>item.id===asset)||assets[0];
  const selection=chosen?release.version+':'+chosen.id:'';
  const attempt=attempts[selection];
  const {data:jobs}=useData('jobs',{},0,!!attempt?.id);
  const job=jobs?.find((item:A)=>item.id===attempt?.id);
  const running=!!attempt?.id&&(!job||job.status==='activo');
  const conflict=chosen?.local?.state==='conflict';
  const complete=job?.status==='completado';
  const location=attempt?.path||(complete||chosen?.local?.state==='installed'?chosen?.local?.path:undefined);
  const failed=job?.status==='error'||job?.status==='interrumpido';

  async function install(){
    if(!chosen)return;
    setPending(true);
    try{
      const result=await act('installPort',{slug:p.slug,version:release.version,assetId:chosen.id});
      if(result)setAttempts(old=>({...old,[selection]:result}));
    }finally{setPending(false);}
  }

  return <Modal title={p.projectName||p.name} subtitle="Descarga desde el proyecto" onClose={onClose} wide footer={<>
    <Btn onClick={()=>act('external',{url:'https://quiverlauncher.com/apps/'+p.slug})} icon={ExternalLink}>Sitio del proyecto</Btn>
    {location?<Btn kind="primary" icon={FolderOpen} onClick={()=>act('reveal',{path:location})}>Abrir carpeta</Btn>
      :<Btn kind="primary" icon={pending||running?LoaderCircle:Download} disabled={!chosen||pending||running||loading||conflict}
        onClick={()=>void install()}>{pending||running?'Descargando…':failed?'Reintentar descarga':'Descargar y preparar'}</Btn>}
  </>}>{loading?<Loading/>:error?<ErrorBox text={error} retry={reload}/>:<>
    <div className="catalog-detail-art"><Poster src={p.libraryArt?.hero||p.libraryArt?.header} title={p.name} landscape/></div>
    <p className="description">{p.description}</p>
    {data?.readme&&<Btn icon={FileText} onClick={()=>setDocument({title:(p.projectName||p.name)+' · documentación original',text:data.readme})}>ROMs, instalación e instrucciones del autor</Btn>}
    <div className="form-grid">
      <label>Plataforma<select value={os} onChange={event=>{setOs(event.target.value);setVersion('');setAsset('');}}>
        <option value="windows">Windows</option><option value="linux">Linux / Steam Deck</option>
        {data?.releases?.items?.some((item:A)=>item.state==='verified'&&item.assets?.some((a:A)=>a.os==='macos'))&&<option value="macos">macOS</option>}
      </select></label>
      <label>Versión verificada<select value={release?.version||''} onChange={event=>{setVersion(event.target.value);setAsset('');}}>
        {releases.map((item:A)=><option key={item.version} value={item.version}>{item.version}{item.prerelease?' · experimental':''}</option>)}
      </select></label>
    </div>
    {!releases.length&&<div className="notice"><TriangleAlert size={18}/>No hay una versión verificada para esta plataforma.</div>}
    <label className="field">Archivo<select value={chosen?.id||''} onChange={event=>setAsset(event.target.value)}>
      {assets.length?assets.map((item:A)=><option value={item.id} key={item.id}>{item.filename} · {bytes(item.size)}</option>):<option value="">Sin archivos para esta plataforma</option>}
    </select></label>
    {location?<div className="notice subtle" role="status"><CheckCheck size={18}/><span><strong>Ya descargado.</strong> Lo encontrás en Mis juegos. Abrí su ficha para ver si le falta tu copia del juego.</span></div>
      :running?<div className="notice subtle" role="status"><LoaderCircle size={18} className="spin"/><span>{job?.message||'Preparando descarga…'}{job?.progress>0?' · '+Math.round(job.progress*100)+'%':''}</span></div>
      :failed||conflict?<div className="error-box" role="alert"><TriangleAlert size={18}/><p>{failed?job.message:'La carpeta existente está incompleta o pertenece a otro archivo de esta versión.'}</p>
        {chosen?.local?.path&&(conflict||complete)&&<Btn icon={FolderOpen} onClick={()=>act('reveal',{path:chosen.local.path})}>Ver carpeta</Btn>}</div>
      :chosen&&<div className="download-facts"><span><ShieldCheck size={17}/> {chosen.checksum?'Se comprobará SHA256':'El autor no publica checksum'}</span><code>{chosen.filename}</code></div>}
  </>}</Modal>;
}
function PortModal({p,onClose}:A){const{act,setCover,setDocument,refresh,setFocus,setDeckSend,version}=useApp();const[romPicker,setRomPicker]=useState(false),[rom,setRom]=useState(p.custom?.romPath||''),[busy,setBusy]=useState(false);const choose=async()=>{const f=await act('pickProgram');if(f){const r=await act('setPortLauncher',{id:p.id,path:f},'Ejecutable vinculado');if(r)refresh();}};return <Modal title={p.title} onClose={onClose} wide footer={<><Btn icon={FolderOpen} onClick={()=>act('reveal',{path:p.folder})}>Abrir carpeta</Btn><Btn icon={Send} onClick={()=>setDeckSend({portId:p.id})}>Enviar a Steam Deck</Btn>{p.configuratorId&&p.configuratorId!==p.launcherId&&<Btn icon={SlidersHorizontal} onClick={()=>act('configurePort',{id:p.id},'Configurador abierto')}>Abrir configurador</Btn>}{p.launcherId&&<Btn icon={Monitor} onClick={()=>setFocus({title:p.title,portId:p.id})}>Modo Focus</Btn>}<Btn kind="primary" icon={Play} disabled={!p.launcherId} onClick={()=>act('launch',{portId:p.id},'Juego abierto')}>Jugar</Btn></>}><div className="port-modal-cover"><Poster src={p.art} title={p.title} landscape/><div><OSBadges platforms={p.platforms} sourceOnly={p.sourceOnly}/><Btn icon={ImagePlus} onClick={()=>setCover(p.artId)}>Gestionar portada</Btn></div></div>{!p.ready&&(p.missingReason||p.status)&&<p className="description">{p.missingReason||p.status}</p>}<PortNeeds port={p}/><PortUpdates key={p.id} port={p} Btn={Btn} revision={version} onChange={refresh}/><details className="deck-more"><summary>Más detalles</summary><GameSyncChoice portId={p.id}/><div className="detail-section"><h3>ROM y versión necesarias</h3><p>{p.requirement||'El autor no indicó una versión en particular.'}</p></div><div className="detail-section"><div className="inline-between"><h3>Datos de tu colección</h3><Btn icon={Disc3} onClick={()=>setRomPicker(true)}>Asociar ROM</Btn></div>{rom?<div className="path-box">{rom}</div>:<p className="muted">Podés asociar el archivo de origen para tener su ubicación a mano.</p>}<p className="helper">Asociar la ROM registra su ruta; el importador del proyecto prepara sus datos. No se copia ni se parchea automáticamente.</p></div><div className="detail-section"><h3>Programas y documentación</h3><div className="inline-actions"><Btn icon={FileText} onClick={async()=>{setBusy(true);const text=await act('portInstructions',{id:p.id});setBusy(false);if(text)setDocument({title:p.title+' · instrucciones',text});}} disabled={busy}>Leer instrucciones</Btn><Btn icon={Monitor} onClick={choose}>Elegir ejecutable</Btn>{p.repo&&<Btn icon={ExternalLink} onClick={()=>act('external',{url:p.repo})}>Fuente original</Btn>}</div>{p.support&&<p className="helper">{p.support}</p>}<div className="path-box">{p.folder}</div></div></details>{romPicker&&<RomPicker onClose={()=>setRomPicker(false)} onSelect={async(f:A)=>{const r=await act('linkRom',{id:p.id,fileId:f.id},'Ruta de ROM asociada');if(r){setRom(f.path);setRomPicker(false);}}}/>}</Modal>;}
function RomPicker({onClose,onSelect}:A){const[query,setQuery]=useState('');const q=useDebounce(query);const{data,loading,error}=useData('files',{category:'roms',gamesOnly:true,search:q,limit:30});return <Modal title="Elegir una ROM de tu biblioteca" onClose={onClose}><label className="search-field"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Título, nombre o ruta" aria-label="Buscar ROM para el port" autoFocus/></label>{loading?<Loading/>:error?<ErrorBox text={error}/>:<div className="pick-list">{data?.items.map((f:A)=><button key={f.id} onClick={()=>onSelect(f)}><Disc3 size={20}/><span><b>{f.name}</b><small>{platformNames[f.platform]||f.platform} · {bytes(f.size)}</small></span><ChevronRight size={17}/></button>)}</div>}</Modal>;}
function FileModal({f,onClose}:A){const{act,setCover,version,setFocus,setFile,setDeckSend,setPlatformFor}=useApp();const variants=useData('gameVariants',{id:f.id},0,f.variantCount>1);const[editing,setEditing]=useState<A>(null),[text,setText]=useState(''),[hash,setHash]=useState(f.sha256||''),[busy,setBusy]=useState(false);return <Modal title={f.title||f.name} subtitle={platformNames[f.platform]||f.category} onClose={onClose} wide footer={<><Btn icon={FolderOpen} onClick={()=>act('reveal',{id:f.id})}>Abrir ubicación</Btn>{editing?<Btn icon={Save} kind="primary" disabled={busy} onClick={async()=>{setBusy(true);const r=await act('saveConfig',{id:f.id,text,hash:editing.hash},'Configuración guardada con respaldo');if(r)setEditing(r);setBusy(false);}}>Guardar con respaldo</Btn>:f.game?<><Btn icon={Send} onClick={()=>setDeckSend({fileId:f.id})}>Enviar a Steam Deck</Btn><Btn icon={Monitor} onClick={()=>setFocus({title:f.title||f.name,fileId:f.id})}>Modo Focus</Btn><Btn icon={Play} kind="primary" onClick={()=>act('launch',{fileId:f.id},'Juego abierto con su emulador')}>Jugar</Btn></>:null}</>}><div className="file-facts"><div><span>Tamaño</span><b>{bytes(f.size)}</b></div><div><span>Formato</span><b>{f.ext.toUpperCase()}</b></div><div><span>Categoría</span><b>{f.category}</b></div></div><div className="path-box">{f.path}</div>{Boolean(f.game)&&<GameSyncChoice key={f.id} fileId={f.id}/>}{f.variantCount>1&&<label className="field">Versión del juego<select value={f.id} onChange={event=>{const chosen=variants.data?.find((entry:A)=>entry.id===event.target.value);if(chosen)setFile({...chosen,variantCount:f.variantCount,artId:f.artId});}}>
{variants.data?.length?variants.data.map((entry:A)=><option key={entry.id} value={entry.id}>{entry.name} · {entry.path.split(/[\\\\/]/).slice(-2,-1)[0]}</option>):<option value={f.id}>{f.name}</option>}
</select></label>}{f.game&&<div className="file-cover-section"><Poster src={'todoart://art/'+(f.artId||f.id)+'?v='+version} title={f.title}/><div><h3>{platformNames[f.platform]||f.platform}</h3><p className="helper">{f.platform==='pc'?'Juego de PC: el sistema depende de su ejecutable.':'ROM de consola. En Windows o Linux se utiliza un emulador compatible.'}</p><div className="inline-actions"><Btn icon={ImagePlus} onClick={()=>setCover(f.id)}>Gestionar portada</Btn><Btn icon={Disc3} onClick={()=>{setFile(null);setPlatformFor(f);}}>{f.platform==='otros'?'Elegir consola':'Cambiar consola'}</Btn></div></div></div>}{editing?<><label className="field">Contenido<textarea className="config-editor" value={text} onChange={e=>setText(e.target.value)} spellCheck={false}/></label><p className="helper">Si el archivo cambió fuera del gestor, no se sobrescribe. Podés restaurar la copia anterior desde Actividad.</p></>:<div className="inline-actions detail-section"><Btn icon={FileCog} onClick={async()=>{const r=await act('readConfig',{id:f.id});if(r){setEditing(r);setText(r.text);}}}>Editar como configuración</Btn><Btn icon={ShieldCheck} disabled={busy} onClick={async()=>{setBusy(true);const h=await act('verifyFile',{id:f.id},'Huella SHA256 calculada');if(h)setHash(h);setBusy(false);}}>Calcular SHA256</Btn></div>}{hash&&<div className="detail-section"><h3>SHA256</h3><code className="hash-block">{hash}</code><p className="helper">Identifica el contenido del archivo. No certifica su origen ni sustituye el checksum del autor.</p></div>}</Modal>;}
function EmulatorsPage(){const{act,summary}=useApp();const{data,loading,error}=useData('launchers');const[adding,setAdding]=useState(false),[link,setLink]=useState<A>(null),[platform,setPlatform]=useState('');const emulators=(data||[]).filter((p:A)=>p.kind==='emulator');return <><PageHead eyebrow="" title="Emuladores" description="Elegí con qué programa se abren los juegos de cada consola." actions={<><Btn icon={Search} onClick={()=>act('scan',{},'Buscando emuladores en tus carpetas…')}>Detectar en carpetas</Btn><Btn kind="primary" icon={Plus} onClick={()=>setAdding(true)}>Agregar emulador</Btn></>}/>{error?<ErrorBox text={error}/>:loading&&!data?<Loading/>:emulators.length?<div className="emulators-grid">{emulators.map((e:A)=><article className="panel emulator-card" key={e.id}><div className="emulator-heading"><span className="emulator-symbol"><Monitor size={30}/></span><Badge tone={e.exists?'green':'amber'}>{e.exists?'Disponible':'Ruta no encontrada'}</Badge></div><h3>{e.name}</h3><OSBadges platforms={[e.path.toLowerCase().endsWith('.appimage')||e.path.toLowerCase().endsWith('.sh')?'linux':'windows']}/><p>{platformNames[e.platform]||e.platform||'Sin plataforma asignada'}</p><small className="path-ellipsis" title={e.path}>{e.path}</small><div className="inline-actions"><Btn icon={Play} disabled={!e.exists} onClick={()=>act('launch',{launcherId:e.id},'Emulador abierto')}>Abrir</Btn><Btn icon={Layers3} onClick={()=>{setLink(e);setPlatform(e.platform||summary.platforms[0]?.platform||'');}}>Asignar plataforma</Btn></div></article>)}</div>:<Empty icon={Monitor} title="No hay emuladores registrados" action={<Btn icon={Search} onClick={()=>act('scan',{},'Buscando emuladores en tus carpetas…')}>Buscar en mis carpetas</Btn>}>Los programas permanecen en sus carpetas. Después elegís qué plataforma abrir con cada uno.</Empty>}{adding&&<LauncherModal onClose={()=>setAdding(false)}/>} {link&&<Modal title={'Asignar '+link.name} onClose={()=>setLink(null)} footer={<Btn kind="primary" onClick={async()=>{const ok=await act('assignEmulator',{platform,id:link.id},'Emulador asignado');if(ok)setLink(null);}}>Guardar asignación</Btn>}><label className="field">Plataforma<select value={platform} onChange={e=>setPlatform(e.target.value)}>{summary.platforms.map((p:A)=><option value={p.platform} key={p.platform}>{platformNames[p.platform]||p.platform}</option>)}</select></label><p className="helper">El botón Jugar de esa plataforma usará este programa y le pasará la ruta de la ROM.</p></Modal>}</>;}
function LauncherModal({onClose}:A){const{act,summary}=useApp();const[name,setName]=useState(''),[path,setPath]=useState(''),[args,setArgs]=useState('{rom}'),[platform,setPlatform]=useState('');return <Modal title="Agregar un emulador" onClose={onClose} footer={<Btn kind="primary" disabled={!name||!path} onClick={async()=>{const id=await act('registerLauncher',{name,path,args,platform,kind:'emulator'},'Emulador registrado');if(id){if(platform)await act('assignEmulator',{platform,id});onClose();}}}>Guardar emulador</Btn>}><label className="field">Nombre<input value={name} onChange={e=>setName(e.target.value)} placeholder="Por ejemplo, DuckStation"/></label><div className="field"><label>Programa</label><div className="input-action"><input readOnly value={path} placeholder="Elegí el .exe del emulador"/><Btn icon={FolderOpen} onClick={async()=>{const p=await act('pickProgram');if(p){setPath(p);if(!name)setName(p.split(/[\\/]/).at(-1).replace(/\.exe$/i,''));}}}>Elegir</Btn></div></div><label className="field">Plataforma<select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">Asignar más tarde</option>{summary.platforms.map((p:A)=><option key={p.platform} value={p.platform}>{platformNames[p.platform]||p.platform}</option>)}</select></label><label className="field">Argumentos<input value={args} onChange={e=>setArgs(e.target.value)} className="mono"/><small>Usá {'{rom}'} para la ruta del juego y {'{root}'} para la biblioteca. Los argumentos con espacios van entre comillas.</small></label></Modal>;}
function BiosExportPage(){
  const {act,busy}=useApp();
  const destinations=useData('biosTargets');
  const [target,setTarget]=useState('batocera');
  const [saved,setSaved]=useState<A>(null);
  const destination=destinations.data?.find((item:A)=>item.id===target);
  const preview=useData('biosExportPreview',{target},0,!!destination);
  const exporting=busy.includes('exportBios');
  const exportZip=async()=>{
    const result=await act('exportBios',{target});
    if(result)setSaved(result);
  };
  return <>
    <PageHead title="Exportar BIOS" description="Prepará tus BIOS locales para el sistema que vas a usar."/>
    {destinations.error?<ErrorBox text={destinations.error} retry={destinations.reload}/>:!destinations.data?<Loading/>:
      <section className="panel settings-panel">
        <label className="field">Sistema de destino
          <select value={target} disabled={exporting} onChange={event=>{setTarget(event.target.value);setSaved(null);}}>
            {destinations.data.map((item:A)=><option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        {destination&&<p>Perfil {destination.version} · Carpeta del ZIP: <code>{destination.directory}</code></p>}
        {preview.error?<ErrorBox text={preview.error} retry={preview.reload}/>:preview.loading||!preview.data?<Loading text="Verificando la colección local…"/>:
          <p role="status">{number(preview.data.files)} archivos compatibles · {bytes(preview.data.bytes)} · {number(preview.data.missing)} rutas del catálogo sin coincidencia local.</p>}
        <div className="inline-actions">
          <Btn kind="primary" icon={Download} disabled={exporting||preview.loading||!!preview.error||!preview.data?.files} onClick={()=>void exportZip()}>
            {exporting?'Preparando ZIP…':'Guardar ZIP'}
          </Btn>
        </div>
        {saved&&<div className="notice" role="status"><Check size={18} aria-hidden="true"/><span>{saved.files} archivos exportados. <code>{saved.path}</code></span></div>}
      </section>}
  </>;
}

function BiosPage(){const[tab,setTab]=useStoredFilter('bios','tab','bios');return <><div className="tabs section-tabs"><button className={tab==='bios'?'active':''} onClick={()=>setTab('bios')}>BIOS y firmware</button><button className={tab==='sistemas'?'active':''} onClick={()=>setTab('sistemas')}>Imágenes de sistema</button><button className={tab==='configs'?'active':''} onClick={()=>setTab('configs')}>Configuraciones</button></div>{tab==='configs'?<FilesPage key="configs" initialCategory="configuraciones" config/>:<BiosFiles key={tab} category={tab}/>}</>;}
function BiosFiles({category}:A){const{search,act,setFile}=useApp();const rootPath=useRoot(category);const q=useDebounce(search);const[offset,setOffset]=useState(0);useEffect(()=>setOffset(0),[q]);const{data,error,loading}=useData('files',{category,search:q,limit:50,offset});return <><PageHead eyebrow="" title={category==='bios'?'BIOS y firmware':'Imágenes de sistema'} description={category==='bios'?'Consultá archivos, ubicaciones y huellas de integridad. Cada emulador define qué BIOS y revisión necesita.':'Imágenes de Batocera, Recalbox y otros sistemas para instalar o revisar por separado.'} actions={<Btn icon={FolderOpen} onClick={()=>act('reveal',{path:rootPath})}>Abrir carpeta</Btn>}/>{category==='sistemas'&&<div className="notice"><Archive size={18}/>Estas imágenes son instalaciones o respaldos de sistema; no se abren como una ROM.</div>}{error?<ErrorBox text={error}/>:loading&&!data?<Loading/>:<><div className="file-table"><div className="table-head"><span>Archivo</span><span>Formato</span><span>Tamaño</span><span/></div>{data?.items.map((f:A)=><div className="file-row" key={f.id}><button className="file-name" onClick={()=>setFile(f)}><span className="file-icon"><ShieldCheck size={20}/></span><span><b>{f.name}</b><small>{f.path}</small></span></button><span className="mono">{f.ext}</span><span>{bytes(f.size)}</span><IconBtn icon={FolderOpen} label="Abrir ubicación" onClick={()=>act('reveal',{id:f.id})}/></div>)}</div><div className="pagination"><span>{number(data?.total)} archivos</span><div><Btn disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-50))}>Anterior</Btn><Btn disabled={offset+50>=(data?.total||0)} onClick={()=>setOffset(offset+50)}>Siguiente</Btn></div></div></>}</>;}
function useRoot(category:string){const{settings}=useApp();return settings?.root+'\\'+category;}
function DuplicatesPage(){const{act}=useApp();const stats=useData('duplicateStats');const{data,loading,error}=useData('duplicates');const[selected,setSelected]=useState<string[]>([]),[deleting,setDeleting]=useState(false),[pending,setPending]=useState(false);const ds=stats.data;const scope='roms';return <><PageHead eyebrow="" title="Duplicados" description="Sólo agrupamos archivos con el mismo SHA256 completo y tamaño. El nombre no alcanza." actions={<Btn kind="primary" icon={ShieldCheck} onClick={()=>act('hash',{scope},'Análisis SHA256 iniciado')}>Analizar duplicados</Btn>}/>{stats.error?<ErrorBox text={stats.error} retry={stats.reload}/>:ds?<div className="stats-grid three"><div className="stat"><span>Grupos confirmados</span><strong>{number(ds.groups)}</strong><small>Contenido idéntico, verificado</small></div><div className="stat"><span>Espacio recuperable</span><strong>{bytes(ds.bytes)}</strong><small>Conservando una copia por grupo</small></div><div className="stat"><span>Candidatos por tamaño</span><strong>{number(ds.candidates.files)}</strong><small>Todavía necesitan calcular su SHA256</small></div></div>:<Loading text="Consultando duplicados en el índice…"/>}<div className="notice subtle"><Info size={18}/><span>El análisis puede tardar con discos e imágenes grandes. Podés pausarlo o cancelarlo desde Actividad. Apartar mueve a por_revisar y se puede deshacer; no libera espacio hasta eliminar archivos.</span></div>{selected.length>0&&<div className="selection-bar"><b>{selected.length} copias seleccionadas</b><span>Conservá al menos una de cada grupo.</span><Btn icon={Archive} disabled={pending} onClick={async()=>{setPending(true);const ok=await act('quarantine',{ids:selected},'Duplicados apartados. Podés deshacerlo desde Actividad.');if(ok)setSelected([]);setPending(false);}}>Apartar</Btn><Btn kind="danger" icon={Trash2} onClick={()=>setDeleting(true)}>Eliminar copias</Btn></div>}{error?<ErrorBox text={error}/>:loading&&!data?<Loading/>:!data?.length?<Empty icon={Copy} title="Todavía no hay duplicados confirmados" action={<Btn icon={ShieldCheck} onClick={()=>act('hash',{scope},'Análisis iniciado')}>Calcular SHA256 de candidatos</Btn>}>Los archivos del mismo tamaño pueden ser juegos distintos. Primero comprobamos su contenido.</Empty>:data.map((g:A)=><section className="duplicate-group panel" key={g.sha256}><header><span><Badge tone="green" icon={CheckCheck}>SHA256 idéntico</Badge><b>{g.copies} copias · {bytes(g.size)} cada una</b></span><small>{bytes(g.size*(g.copies-1))} recuperables</small></header><code>{g.sha256}</code>{g.files.map((f:A)=><label className="duplicate-file" key={f.id}><input type="checkbox" checked={selected.includes(f.id)} onChange={e=>setSelected(e.target.checked?[...selected,f.id]:selected.filter(a=>a!==f.id))}/><span><b>{f.name}</b><small>{f.path}</small></span><span>{bytes(f.size)}</span></label>)}</section>)}{deleting&&<DeleteModal title="Eliminar copias idénticas" description={'Se eliminarán '+selected.length+' archivos. Se volverá a comprobar el contenido y se conservará una copia de cada grupo. Esta acción no se puede deshacer.'} onClose={()=>setDeleting(false)} onConfirm={async(word:string)=>{const n=await act('deleteDuplicates',{ids:selected,confirmation:word},'Copias eliminadas');if(n!==null){setSelected([]);setDeleting(false);}}}/>}</>;}
function DeleteModal({title,description,onClose,onConfirm}:A){const[word,setWord]=useState(''),[pending,setPending]=useState(false);return <Modal title={title} onClose={onClose} footer={<><Btn onClick={onClose}>Conservar</Btn><Btn kind="danger" icon={pending?LoaderCircle:Trash2} disabled={word!=='ELIMINAR'||pending} onClick={async()=>{setPending(true);await onConfirm(word);setPending(false);}}>Eliminar definitivamente</Btn></>}><div className="notice danger-notice"><TriangleAlert size={21}/><p>{description}</p></div><label className="field">Escribí ELIMINAR para confirmar<input value={word} onChange={e=>setWord(e.target.value)} autoComplete="off" spellCheck={false}/></label></Modal>;}
function SpacePage(){
  const{summary, setFile, setNav}=useApp();
  const {data,error,loading,reload}=useData('files',{sort:'size',limit:10});
  const {total,free}=summary.drive;
  const used=total-free;
  const percent=total>0?Math.round(used/total*100):0;
  return <>
    <PageHead title="Espacio" description="Uso de la unidad y archivos más grandes de tu biblioteca." actions={<Btn icon={Copy} onClick={()=>setNav('duplicates')}>Revisar duplicados</Btn>}/>
    <div className="space-overview panel">
      <div><h2>{bytes(free)} <span>disponibles</span></h2><p>{summary.root} · {bytes(total)} en total</p></div>
      <div className="space-meter"><div className="storage-track"><span style={{width:percent+'%'}}/></div><div className="storage-legend"><span>{bytes(used)} utilizados</span><span>{percent}% ocupado</span></div></div>
    </div>
    <h2 className="subheading">Archivos más grandes</h2>
    {error?<ErrorBox text={error} retry={reload}/>:loading&&!data?<Loading/>:!data?.items?.length?<Empty icon={HardDrive} title="La biblioteca todavía no tiene archivos indexados"/>:
      <div className="file-table">{data.items.map((file:A)=><div key={file.id} className="file-row"><button className="file-name" onClick={()=>setFile(file)}><span><b>{file.name}</b><small>{file.path}</small></span></button><span>{file.ext}</span><strong>{bytes(file.size)}</strong></div>)}</div>}
  </>;
}

function ActivityPage(){const{act}=useApp();const{data:jobs}=useData('jobs');const{data:history}=useData('activity');const active=(jobs||[]).filter((j:A)=>['activo','pausado'].includes(j.status));return <><PageHead eyebrow="" title="Actividad" description="Estado de trabajos e historial de operaciones."/>{active.map((j:A)=><section className="panel job-card" key={j.id}><div className="inline-between"><div className="inline-actions"><span className="job-icon"><LoaderCircle size={22} className={j.status==='activo'?'spin':''}/></span><div><h3>{j.type==='scan'?'Actualizando la biblioteca':j.type==='hash'?'Analizando contenido':j.type==='download'?'Preparando port':j.type==='covers'?'Gestionando portadas':'Importando archivos'}</h3><p>{j.message}</p></div></div><div className="inline-actions">{['scan','hash','covers'].includes(j.type)&&<><IconBtn icon={j.status==='pausado'?Play:Pause} label={j.status==='pausado'?'Continuar trabajo':'Pausar trabajo'} onClick={()=>act('controlJob',{id:j.id,action:j.status==='pausado'?'resume':'pause'})}/><IconBtn icon={X} label="Cancelar trabajo" onClick={()=>act('controlJob',{id:j.id,action:'cancel'})}/></>}</div></div><div className="job-progress"><span style={{width:(j.progress>0?j.progress*100:12)+'%'}} className={j.progress===0?'indeterminate':''}/></div><small>{j.progress>0?Math.round(j.progress*100)+'%':'Leyendo archivos · progreso por cantidad'}</small></section>)}{!active.length&&<div className="notice subtle"><CheckCheck size={18}/>No hay trabajos en curso.</div>}<h2 className="subheading">Historial</h2><div className="timeline">{history?.length?history.map((a:A)=><article className="timeline-item" key={a.id}><span className={'timeline-icon '+(a.type==='error'?'amber':'')} >{a.type==='ejecucion'?<Play size={17}/>:a.type==='configuracion'?<FileCog size={17}/>:a.type==='eliminacion'?<Trash2 size={17}/>:<Check size={17}/>}</span><div><h3>{a.title}</h3><p>{new Date(a.date).toLocaleString('es-AR')} · {a.type}{a.status==='deshecho'?' · deshecho':''}</p>{a.details?.error&&<small>{a.details.error}</small>}</div>{a.undo&&<Btn icon={Undo2} onClick={()=>act('undo',{id:a.id},'Operación restaurada')}>Deshacer</Btn>}</article>):<Empty icon={Activity} title="Sin operaciones registradas">Los análisis, descargas, importaciones y cambios aparecerán en esta vista.</Empty>}</div>{jobs?.some((j:A)=>j.status==='error')&&<section className="detail-section"><h2>Trabajos que requieren atención</h2>{jobs.filter((j:A)=>j.status==='error').map((j:A)=><div className="error-box" key={j.id}><TriangleAlert size={20}/><p>{j.message}</p></div>)}</section>}</>;}
function useAppUpdate(){
  const [state,setState]=useState<A>({status:'idle',version:appVersion});
  useEffect(()=>{
    void api('appUpdateStatus').then(v=>v&&setState(v)).catch(()=>{});
    return window.todojuegos?.onAppUpdate?.(next=>setState(next));
  },[]);
  return state;
}
/** Always in sight once the new version is downloaded; it is also installed on its own when Deckstop closes. */
function UpdateReady(){
  const state=useAppUpdate();
  if(state.status!=='downloaded')return null;
  return <button type="button" className="update-ready" onClick={()=>void api('installAppUpdate')}><RefreshCw size={16} aria-hidden="true"/><span><strong>Deckstop {state.nextVersion} está lista</strong><small>Reiniciar para usarla</small></span></button>;
}
function AppUpdatesSection({automatic,onChange}:A){
  const state=useAppUpdate();
  const busy=state.status==='checking'||state.status==='downloading';
  return <>
    <div className="setting-row"><div><b>Actualizar Deckstop automáticamente</b><p>Descarga la versión nueva y la instala al cerrar el programa.</p></div><Toggle checked={automatic!==false} label="Actualizar Deckstop automáticamente" onChange={onChange}/></div>
    <div className="setting-row">
      <div>
        <b>Versión {appVersion}</b>
        <p role="status">{state.status==='downloaded'?`La versión ${state.nextVersion} está lista. Se instala al cerrar Deckstop.`
          :state.status==='downloading'?`Descargando la versión ${state.nextVersion||''}: ${state.progress||0} %`
          :state.status==='available'?`Hay una versión nueva: ${state.nextVersion}.`
          :state.status==='up-to-date'?'Es la última versión.'
          :state.status==='error'?state.error
          :state.status==='dev'?'Esta copia no se puede actualizar automáticamente.'
          :'Todavía no se buscó una versión nueva.'}</p>
      </div>
      {state.status==='downloaded'
        ?<Btn kind="primary" icon={RefreshCw} onClick={()=>void api('installAppUpdate')}>Reiniciar ahora</Btn>
        :<Btn icon={RefreshCw} disabled={busy} onClick={()=>void api('checkAppUpdate').catch(()=>{})}>{state.status==='checking'?'Buscando…':state.status==='downloading'?'Descargando…':state.status==='available'?'Descargar':'Buscar ahora'}</Btn>}
    </div>
  </>;
}
function SettingsPage(){const{settings,setSettings,act,settingsTab:tab,setSettingsTab:setTab,setNav,setImporting,addFolder}=useApp();const save=async(v:A)=>{const r=await act('saveSettings',v,tab==='appearance'?undefined:'Preferencias guardadas');if(r)setSettings(r);};return <><PageHead eyebrow="" title="Ajustes" description="Tus carpetas, la apariencia y las herramientas para cuidar tu colección."/><div className="settings-layout"><div className="settings-nav">{[['general','Carpetas',FolderOpen],['appearance','Apariencia',Sun],['tools','Herramientas',Wrench],['protection','Protección',Shield]].map(([id,name,Icon]:A)=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}><Icon size={18}/>{name}</button>)}</div><div>{tab==='general'?<section className="panel settings-panel"><h2>Tus carpetas con juegos</h2><p>Deckstop busca juegos acá, con cualquier orden. No mueve ni cambia tus archivos.</p><ul className="folder-list"><li><FolderOpen size={18} aria-hidden="true"/><span><b>{settings?.root}</b><small>Carpeta principal. Acá se guardan los ports que bajes.</small></span><Btn onClick={async()=>{const r=await act('chooseRoot');if(r){setSettings(r);location.reload();}}}>Cambiar</Btn></li>{(settings?.folders||[]).map((folder:string)=><li key={folder}><FolderOpen size={18} aria-hidden="true"/><span><b>{folder}</b></span><Btn icon={X} onClick={async()=>{const r=await act('removeGameFolder',{folder},'Carpeta quitada. Tus archivos siguen en su lugar.');if(r)setSettings(r);}}>Quitar</Btn></li>)}</ul><Btn icon={Plus} onClick={()=>void addFolder()}>Agregar otra carpeta</Btn><div className="setting-row"><div><b>Buscar juegos nuevos al abrir</b><p>Trabaja en segundo plano mientras usás el programa.</p></div><Toggle checked={settings?.autoScan} label="Actualizar inventario al abrir" onChange={(v:boolean)=>save({autoScan:v})}/></div><AppUpdatesSection automatic={settings?.autoUpdate} onChange={(v:boolean)=>save({autoUpdate:v})}/><div className="inline-actions"><Btn icon={Database} onClick={()=>act('exportIndex',{},'Inventario exportado')}>Exportar inventario</Btn><Btn icon={Save} onClick={()=>act('backupSettings',{},'Ajustes respaldados')}>Respaldar ajustes</Btn></div><div className="notice subtle"><Keyboard size={18}/><span><b>Ctrl K</b> para buscar · <b>Ctrl R</b> para volver a buscar juegos.</span></div></section>:tab==='appearance'?<section className="panel settings-panel"><h2>Apariencia</h2><p>Tema, color de acento, densidad y tamaño del texto.</p><label className="field">Tema<div className="theme-choices">{[['black','Negro',Moon],['light','Claro',Sun],['dark','Oscuro',Moon],['system','Del sistema',Monitor]].map(([v,l,Icon]:A)=><button key={v} aria-label={l} className={settings?.theme===v?'active':''} onClick={()=>save({theme:v})}><Icon size={25}/><b>{l}</b></button>)}</div></label><div className="field"><span id="accent-label">Color de acento</span><div className="accent-choices" role="group" aria-labelledby="accent-label">{[['cyan','Celeste'],['green','Verde lima'],['violet','Violeta'],['amber','Ámbar'],['coral','Coral'],['pink','Rosa'],['blue','Azul'],['teal','Turquesa'],['silver','Plata']].map(([value,label])=><button key={value} type="button" data-swatch={value} aria-pressed={settings?.accent===value} onClick={()=>save({accent:value})}><span aria-hidden="true"/>{label}</button>)}</div></div><div className="form-grid"><label>Densidad<select value={settings?.density} onChange={e=>save({density:e.target.value})}><option value="comfortable">Cómoda</option><option value="compact">Compacta</option></select></label><label>Tamaño del texto<select value={settings?.fontSize} onChange={e=>save({fontSize:Number(e.target.value)})}><option value="14">Pequeño · 14 px</option><option value="16">Normal · 16 px</option><option value="18">Grande · 18 px</option></select></label></div><p className="helper">Las animaciones respetan la preferencia de movimiento reducido de Windows.</p></section>:tab==='tools'?<div className="tools-grid">{TOOLS.map(([id,name,Icon,description])=><button key={id} type="button" onClick={()=>setNav(id)}><span className="shelf-icon"><Icon size={21} aria-hidden="true"/></span><span><strong>{name}</strong><small>{description}</small></span><ArrowRight size={17} aria-hidden="true"/></button>)}<button type="button" onClick={()=>setImporting(true)}><span className="shelf-icon"><FolderInput size={21} aria-hidden="true"/></span><span><strong>Mover archivos a la biblioteca</strong><small>Ordená descargas sueltas dentro de tu carpeta principal.</small></span><ArrowRight size={17} aria-hidden="true"/></button></div>:tab==='protection'?<FileProtection paths={settings?.protectedPaths||[]} save={save}/> :null}</div></div></>;}
function Toggle({checked,label,onChange}:A){return <button className={'toggle '+(checked?'on':'')} role="switch" aria-checked={!!checked} aria-label={label} onClick={()=>onChange(!checked)}><span/></button>;}
function ImportModal({onClose}:A){const{act,summary}=useApp();const[sources,setSources]=useState<string[]>([]),[category,setCategory]=useState('roms'),[platform,setPlatform]=useState('psx'),[plan,setPlan]=useState<A>(null),[pending,setPending]=useState(false);const choose=async()=>{const files=await act('pickImport');if(files){setSources(files);setPlan(null);}};return <Modal title="Importar archivos" subtitle="Se mueven los archivos reales. No se crean accesos directos." onClose={onClose} wide footer={<><Btn onClick={onClose}>Cancelar</Btn>{plan?<Btn kind="primary" icon={MoveRight} disabled={plan.files.some((f:A)=>f.exists)||pending} onClick={async()=>{setPending(true);const id=await act('importExecute',{id:plan.id},'Importación iniciada. Seguí el progreso en Actividad.');setPending(false);if(id)onClose();}}>Mover {plan.files.length} archivos</Btn>:<Btn kind="primary" icon={ArrowRight} disabled={!sources.length||pending} onClick={async()=>{setPending(true);const p=await act('importPlan',{sources,category,platform});setPending(false);if(p)setPlan(p);}}>Revisar movimientos</Btn>}</>}>{!plan?<><button className="import-drop" onClick={choose}><FolderInput size={40} strokeWidth={1.2}/><b>{sources.length?number(sources.length)+' archivos elegidos':'Elegí los archivos que querés organizar'}</b><span>ROMs, BIOS, actualizaciones, DLC, temas o imágenes de sistema.</span><span className="btn">Seleccionar archivos</span></button><div className="form-grid"><label>Tipo de contenido<select value={category} onChange={e=>setCategory(e.target.value)}>{['roms','bios','dlc','actualizaciones','texturas','themes','instaladores','sistemas','ports','emuladores'].map(c=><option value={c} key={c}>{c}</option>)}</select></label><label>Plataforma / subcarpeta<input list="platform-options" value={platform} onChange={e=>setPlatform(e.target.value)} placeholder="psx, switch, mame…"/><datalist id="platform-options">{summary.platforms.map((p:A)=><option value={p.platform} key={p.platform}/>)}</datalist></label></div><div className="notice subtle"><Shield size={18}/><span>Se respetan las exclusiones de la biblioteca. Los archivos existentes se conservan.</span></div></>:<><div className="inline-between"><Badge tone="green">{plan.files.length} movimientos para revisar</Badge><Btn kind="text" onClick={()=>setPlan(null)}>Cambiar selección</Btn></div><p className="description">En otra unidad se comprueba el contenido antes de retirar el origen. Las operaciones completadas quedan en el historial.</p><div className="import-plan">{plan.files.map((f:A)=><div key={f.source}><div><b>{f.source.split(/[\\/]/).at(-1)}</b><Badge tone={f.exists?'red':'muted'}>{f.exists?'Ya existe':bytes(f.size)}</Badge></div><small>{f.source}</small><p><ArrowRight size={14}/>{f.destination}</p></div>)}</div></>}</Modal>;}
function FileProtection({paths,save}:{paths:string[];save:(value:{protectedPaths:string[]})=>Promise<void>}){
  const [draft,setDraft]=useState(paths.join('\n'));
  const [busy,setBusy]=useState(false);
  async function submit(){
    setBusy(true);
    try{await save({protectedPaths:draft.split(/\r?\n/).map(rule=>rule.trim()).filter(Boolean)});}
    finally{setBusy(false);}
  }
  return <section className="panel settings-panel">
    <h2>Protección de archivos</h2>
    <label className="field">Exclusiones de esta biblioteca<textarea rows={6} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
    <p>Agregá un nombre exacto o una ruta relativa por línea. Las operaciones de importación, duplicados y edición respetan estas exclusiones.</p>
    <Btn kind="primary" icon={Save} disabled={busy||draft===paths.join('\n')} onClick={()=>void submit()}>Guardar exclusiones</Btn>
    <p className="helper">Para eliminar duplicados se verifica su contenido y se conserva una copia. Las ediciones de configuración generan un respaldo.</p>
  </section>;
}

function FirstRun(){
  const [root,setRoot]=useState<string|null>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{void api<{root:string|null}>('libraryInfo').then(value=>setRoot(value.root)).catch(cause=>{setRoot(null);setError(cause.message);});},[]);
  async function choose(){
    setBusy(true);setError('');
    try{const selected=await api<{root:string}|null>('chooseRoot');if(selected)setRoot(selected.root);}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  }
  if(root)return <App/>;
  return <main className="first-run">
    <div className="first-run-window"><IconBtn icon={X} label="Cerrar Deckstop" onClick={()=>void api('close')}/></div>
    <section className="panel first-run-panel">
      <img src={appIcon} alt="" width={56} height={56}/>
      <h1>Deckstop</h1>
      <h2>¿Dónde están tus juegos?</h2>
      <p>Elegí la carpeta donde los guardás, como esté. Deckstop los encuentra solo y no mueve ni cambia ningún archivo.</p>
      {root!==undefined&&<Btn kind="primary" icon={FolderOpen} disabled={busy} onClick={()=>void choose()}>Elegir mi carpeta</Btn>}
      {root===undefined&&<Loading text="Buscando la biblioteca…"/>}
      {error&&<p role="alert">{error}</p>}
    </section>
  </main>;
}
createRoot(document.getElementById('root')!).render(<FirstRun/>);
