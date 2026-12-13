const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const S=require('./shared.cjs');
const Sources=require('./cover-sources.cjs');
const Physical=require('./physical-covers.cjs');
const REPOS={n64:'Nintendo_-_Nintendo_64',nes:'Nintendo_-_Nintendo_Entertainment_System',snes:'Nintendo_-_Super_Nintendo_Entertainment_System',gb:'Nintendo_-_Game_Boy',gbc:'Nintendo_-_Game_Boy_Color',gba:'Nintendo_-_Game_Boy_Advance',nds:'Nintendo_-_Nintendo_DS','3ds':'Nintendo_-_Nintendo_3DS',gamecube:'Nintendo_-_GameCube',wii:'Nintendo_-_Wii',wiiu:'Nintendo_-_Wii_U',switch:'Nintendo_-_Nintendo_Switch',psx:'Sony_-_PlayStation',ps2:'Sony_-_PlayStation_2',ps3:'Sony_-_PlayStation_3',ps4:'Sony_-_PlayStation_4',psp:'Sony_-_PlayStation_Portable',vita:'Sony_-_PlayStation_Vita',xbox:'Microsoft_-_Xbox',xbox360:'Microsoft_-_Xbox_360',megadrive:'Sega_-_Mega_Drive_-_Genesis',mastersystem:'Sega_-_Master_System_-_Mark_III',gamegear:'Sega_-_Game_Gear',dreamcast:'Sega_-_Dreamcast',segacd:'Sega_-_Mega-CD_-_Sega_CD',sega32x:'Sega_-_32X',pcengine:'NEC_-_PC_Engine_-_TurboGrafx_16',pcenginecd:'NEC_-_PC_Engine_CD_-_TurboGrafx-CD',pcfx:'NEC_-_PC-FX',supergrafx:'NEC_-_PC_Engine_SuperGrafx',virtualboy:'Nintendo_-_Virtual_Boy',fds:'Nintendo_-_Family_Computer_Disk_System',mame:'MAME',neogeo:'SNK_-_Neo_Geo',atari2600:'Atari_-_2600',atari5200:'Atari_-_5200',atari7800:'Atari_-_7800',naomi:'Sega_-_Naomi',atomiswave:'Atomiswave',c64:'Commodore_-_64',amiga600:'Commodore_-_Amiga',msx1:'Microsoft_-_MSX',msx2:'Microsoft_-_MSX2',zxspectrum:'Sinclair_-_ZX_Spectrum',colecovision:'Coleco_-_ColecoVision',intellivision:'Mattel_-_Intellivision',vectrex:'GCE_-_Vectrex',sg1000:'Sega_-_SG-1000',pc:'DOS'};
const LIBRETRO_CDN_SYSTEMS=Object.fromEntries(Object.entries(REPOS).map(([k,v])=>[k,v.replaceAll('_',' ')]));
function key(s){return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\.(png|jpe?g|webp|zip|7z|iso|chd|cue|bin|nes|sfc|smc|gba|gbc?|n64|z64|v64|md|gen|sms|gg)$/i,'').replace(/\[[^\]]*\]|\([^)]*\)/g,'').replace(/^(?:the|a|an)\s+/i,'').replace(/,\s*(?:the|a|an)$/i,'').replace(/&/g,'and').replace(/[^a-z0-9]/gi,'').toLowerCase();}
function imageType(b){if(b.length>12&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return'.png';if(b.length>4&&b[0]===255&&b[1]===216&&b[2]===255)return'.jpg';if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return'.webp';throw Error('Elegí una imagen PNG, JPEG o WebP válida.');}
function saveImage(db,root,target,platform,buffer,source,url=''){if(buffer.length>10*1024**2)throw Error('La imagen supera 10 MiB.');const ext=imageType(buffer),hash=crypto.createHash('sha256').update(buffer).digest('hex');const folder=S.safePath(root,path.join(root,'multimedia','portadas',String(platform).replace(/[^a-z0-9_-]/gi,'_')),{write:true});fs.mkdirSync(folder,{recursive:true});const file=path.join(folder,hash+ext);if(!fs.existsSync(file))fs.writeFileSync(file,buffer,{flag:'wx'});db.prepare('INSERT OR REPLACE INTO art_overrides(target,path,source,url,updated) VALUES(?,?,?,?,?)').run(target,file,source,url,new Date().toISOString());return file;}
function localPath(db,root,target){for(const sql of ['SELECT path FROM art_overrides WHERE target=?','SELECT path FROM artwork WHERE id=?']){const a=db.prepare(sql).get(target);if(a&&S.inside(root,a.path)&&fs.existsSync(a.path))return a.path;}return null;}
async function libretroCdnIndex(platform){const sys=LIBRETRO_CDN_SYSTEMS[platform];if(!sys)return null;const base=`https://thumbnails.libretro.com/${encodeURIComponent(sys)}/Named_Boxarts/`;const r=await fetch(base,{headers:{'User-Agent':'Deckstop/1.16'},signal:AbortSignal.timeout(20000)});if(!r.ok)return null;const html=await r.text();const items=[];for(const m of html.matchAll(/<a\s+href="([^"]+\.(?:png|jpe?g|webp))"/gi)){const href=m[1];if(href.includes('/')||href.startsWith('..'))continue;let name;try{name=decodeURIComponent(href);}catch{name=href;}items.push({name,url:base+href});}return items.length?items:null;}
async function index(db,platform){const repo=REPOS[platform];if(!repo)return[];const cached=db.prepare('SELECT value,updated FROM catalog WHERE key=?').get('art-index:'+repo);if(cached&&Date.now()-Date.parse(cached.updated)<7*86400000)return JSON.parse(cached.value);const cdnItems=await libretroCdnIndex(platform).catch(()=>null);if(cdnItems&&cdnItems.length){db.prepare('INSERT OR REPLACE INTO catalog VALUES(?,?,?)').run('art-index:'+repo,JSON.stringify(cdnItems),new Date().toISOString());return cdnItems;}const r=await fetch('https://api.github.com/repos/libretro-thumbnails/'+repo+'/git/trees/master?recursive=1',{headers:{'User-Agent':'TodoJuegos/1.1'},signal:AbortSignal.timeout(20000)});if(!r.ok){if(cached)return JSON.parse(cached.value);throw Error('Índice de portadas: HTTP '+r.status);}let data=await r.json();if(data.truncated){const base='https://api.github.com/repos/libretro-thumbnails/'+repo+'/git/trees/';const headers={'User-Agent':'TodoJuegos/1.1'};const rootResponse=await fetch(base+'master',{headers,signal:AbortSignal.timeout(20000)});if(!rootResponse.ok)throw Error('No se pudo leer el índice de imágenes.');const tree=await rootResponse.json();const folder=tree.tree.find(a=>a.path==='Named_Boxarts'&&a.type==='tree');if(!folder)throw Error('No hay carpeta de portadas.');const imageResponse=await fetch(base+folder.sha+'?recursive=1',{headers,signal:AbortSignal.timeout(20000)});if(!imageResponse.ok)throw Error('No se pudo completar el índice de imágenes.');data=await imageResponse.json();if(data.truncated)throw Error('Índice de portadas incompleto.');data.tree=data.tree.map(a=>({...a,path:'Named_Boxarts/'+a.path}));}const items=(data.tree||[]).filter(a=>a.type==='blob'&&/^Named_Boxarts\/[^/]+\.(png|jpg|webp)$/i.test(a.path)).map(a=>({name:path.basename(a.path),url:'https://raw.githubusercontent.com/libretro-thumbnails/'+repo+'/master/'+a.path.split('/').map(encodeURIComponent).join('/')}));db.prepare('INSERT OR REPLACE INTO catalog VALUES(?,?,?)').run('art-index:'+repo,JSON.stringify(items),new Date().toISOString());return items;}
const matchCache=new WeakMap();
function match(file,items){let lookup=matchCache.get(items);if(!lookup){lookup={exact:new Map(),normal:new Map()};for(const item of items){lookup.exact.set(path.basename(item.name,path.extname(item.name)).toLowerCase(),item);const k=key(item.name);if(!lookup.normal.has(k))lookup.normal.set(k,[]);lookup.normal.get(k).push(item);}matchCache.set(items,lookup);}const stem=path.basename(file.name,path.extname(file.name));const exact=lookup.exact.get(stem.toLowerCase());if(exact)return exact;const keys=new Set([key(stem),key(file.title)].filter(Boolean));const candidates=[...new Set([...keys].flatMap(k=>lookup.normal.get(k)||[]))];if(!candidates.length)return null;return candidates.sort((a,b)=>Number(/beta|demo|proto|bootleg/i.test(a.name))-Number(/beta|demo|proto|bootleg/i.test(b.name))||Number(!/USA|World/i.test(a.name))-Number(!/USA|World/i.test(b.name))||a.name.localeCompare(b.name))[0];}
function parseArcadeNames(xml){const map={};for(const m of xml.matchAll(/<game\b([^>]+)>([\s\S]*?)<\/game>/g)){const name=m[1].match(/\bname="([^"]+)"/),parent=m[1].match(/\bcloneof="([^"]+)"/),desc=m[2].match(/<description>([\s\S]*?)<\/description>/);if(name&&desc)map[name[1]]={title:desc[1].replace(/&amp;/g,'&').replace(/&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>'),parent:parent?.[1]};}return map;}
async function arcadeNames(db){const k='art-names:MAME2003-plus';const cached=db.prepare('SELECT value FROM catalog WHERE key=?').get(k);if(cached)return JSON.parse(cached.value);const r=await fetch('https://raw.githubusercontent.com/libretro/mame2003-plus-libretro/master/metadata/mame2003-plus.xml',{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('No se pudo consultar el catálogo arcade.');const xml=await r.text();if(xml.length>40*1024**2)throw Error('El catálogo arcade supera el límite.');const map=parseArcadeNames(xml);db.prepare('INSERT OR REPLACE INTO catalog VALUES(?,?,?)').run(k,JSON.stringify(map),new Date().toISOString());return map;}

async function downloadImage(url,aliasDepth=0){const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||!['thumbnails.libretro.com','raw.githubusercontent.com','cdn2.steamgriddb.com','cdn.steamgriddb.com','upload.wikimedia.org',Sources.NINTENDO_IMAGE_HOST,...Physical.IMAGE_HOSTS].includes(u.hostname))throw Error('Proveedor de imágenes no admitido.');const r=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Object.assign(Error('Portada: HTTP '+r.status),{status:r.status});const final=new URL(r.url);if(final.protocol!=='https:'||!['thumbnails.libretro.com','raw.githubusercontent.com','cdn2.steamgriddb.com','cdn.steamgriddb.com','upload.wikimedia.org',Sources.NINTENDO_IMAGE_HOST,...Physical.IMAGE_HOSTS].includes(final.hostname))throw Error('Redirección de imágenes no admitida.');let size=0;const chunks=[];for await(const chunk of r.body){size+=chunk.length;if(size>10*1024**2)throw Error('Imagen demasiado grande.');chunks.push(chunk);}const buffer=Buffer.concat(chunks);
 if(aliasDepth<4&&buffer.length<512&&final.hostname==='raw.githubusercontent.com'&&final.pathname.startsWith('/libretro-thumbnails/')){
  const alias=buffer.toString('utf8').trim();
  if(alias===path.win32.basename(alias)&&['.png','.jpg','.jpeg','.webp'].includes(path.extname(alias).toLowerCase()))return downloadImage(new URL(encodeURIComponent(alias),final).href,aliasDepth+1);
 }
 imageType(buffer);return buffer;}
async function run(db,root,{platform='',target=''}={},control={},progress=()=>{}){
 const filters=[...platform?['platform=?']:[],...target?['id=?']:[]];
 const rows=db.prepare("SELECT * FROM files WHERE game=1 AND quarantined=0"+(filters.length?' AND '+filters.join(' AND '):'')+' ORDER BY platform,title').all(...[platform,target].filter(Boolean));
 const media=db.prepare("SELECT path,name,platform FROM files WHERE category='multimedia' AND ext IN ('.png','.jpg','.jpeg','.webp') AND path NOT LIKE '%portadas%'").all();
 const local=new Map();
 for(const m of media){
  const k=m.platform+':'+key(m.name);
  if(!local.has(k)||/boxart|covers/i.test(m.path))local.set(k,m.path);
 }
 const pendingImages=new Map(), indices=new Map(), failedPlatforms=new Set();
 const existingImage=db.prepare('SELECT path FROM art_overrides WHERE url=? LIMIT 1');
 const link=db.prepare('INSERT OR REPLACE INTO artwork VALUES(?,?)');
 const add=db.prepare('INSERT OR REPLACE INTO art_overrides VALUES(?,?,?,?,?)');
 let arcade,nintendo,offset=0,done=0,linked=0,downloaded=0,missing=0,errors=0;
 async function gate(){
  if(control.cancelled)throw Error('Cancelado');
  while(control.paused){await new Promise(resolve=>setTimeout(resolve,150));if(control.cancelled)throw Error('Cancelado');}
 }
 async function save(f,{url,source}){
  const saved=existingImage.get(url);
  if(saved&&S.inside(root,saved.path)&&fs.existsSync(saved.path)){
   add.run(f.id,saved.path,source,url,new Date().toISOString());
   return;
  }
  if(!pendingImages.has(url))pendingImages.set(url,downloadImage(url));
  try{
   const buffer=await pendingImages.get(url);
   await gate();
   if(!localPath(db,root,f.id))saveImage(db,root,f.id,f.platform,buffer,source,url);
  }finally{pendingImages.delete(url);}
 }
 async function candidates(f){
  if(['switch','switch2'].includes(f.platform)){
   if(!nintendo)nintendo=Sources.switchIndex(db,key).catch(()=>{failedPlatforms.add('switch');return null;});
   const catalog=await nintendo;
   const candidate=catalog&&Sources.switchArt(f,catalog,key);
   return candidate?[candidate]:[];
  }
  const system=f.platform==='ps4'&&/PS2 Classics/i.test(f.path)?'ps2':f.platform;
  if(!indices.has(system))indices.set(system,index(db,system).catch(()=>{failedPlatforms.add(system);return[];}));
  const images=await indices.get(system);
  const aliases={
   'Chash Twinsanity.chd':'Crash Twinsanity',
   'DBZ BT2 Lat Chuchoman.iso':'Dragon Ball Z - Budokai Tenkaichi 2',
   'DBZ BT3 VL Final.iso':'Dragon Ball Z - Budokai Tenkaichi 3',
   'SLUS_208.74.DBZ Sagas ESP.iso':'Dragon Ball Z - Sagas',
   'Crash Bandicoot 1 [Doblaje-Español].chd':'Crash Bandicoot',
   'Spider-Man 1 -[Doblaje-Español].chd':'Spider-Man',
   'Legend of Zelda The - Majoras Mask 3D (USA) (EnFrEs) (Rev 1).cia':'Legend of Zelda, The - Majora’s Mask 3D',
   '00040000001D7100 Persona Q2 - New Cinema Labyrinth (CTR-P-AQ2E) (v0.1.0) (U).piratelegit.cia':'Persona Q2 - New Cinema Labyrinth',
   'Persona Q - Shadow of the Labyrinth (USA) RF.cia':'Persona Q - Shadow of the Labyrinth'
  };
  const title=aliases[f.name]||String(f.title).replace(/^([0-9a-f]{16})\s+/i,'');
  const parentTitle=system!==f.platform?S.title(path.basename(path.dirname(f.path))).replace(/Version Latino/i,''):null;
  let result=match({...f,title},images)||(parentTitle&&match({...f,title:parentTitle},images));
  let parent;
  if(!result&&['mame','neogeo'].includes(f.platform)){
   if(!arcade)arcade=arcadeNames(db).catch(()=>({}));
   const names=await arcade;
   const entry=names[path.basename(f.name,path.extname(f.name))];
   parent=entry?.parent;
   if(entry)result=match({...f,title:entry.title},images)||(parent&&names[parent]?match({...f,title:names[parent].title},images):null);
  }
  if(result)return [{...result,source:'Libretro'}];
  return ['mame','neogeo'].includes(f.platform)?Sources.arcadeArt(f,parent):[];
 }
 async function consume(){
  while(true){
   if(control.cancelled||control.paused)await gate();
   const f=rows[offset++];
   if(!f)return;
   try{
    if(localPath(db,root,f.id)){linked++;continue;}
    db.prepare('DELETE FROM artwork WHERE id=?').run(f.id);
    const p=Sources.installedArt(root,f)||local.get(f.platform+':'+key(f.name))||local.get(f.platform+':'+key(f.title));
    if(p&&S.inside(root,p)&&fs.existsSync(p)){link.run(f.id,p);linked++;continue;}
    let found=false;
    for(const image of await candidates(f)){
     await gate();
     try{await save(f,image);downloaded++;found=true;break;}
     catch(error){if(error.status!==404)throw error;}
    }
    if(!found)missing++;
   }catch(error){if(control.cancelled)throw error;errors++;}
   finally{
    done++;
    if(done%20===0||done===rows.length)progress('Portadas · '+done+'/'+rows.length+' · '+downloaded+' descargadas',rows.length?done/rows.length:1,{files:done,totalFiles:rows.length,linked,downloaded,missing,errors});
   }
  }
 }
 const results=await Promise.allSettled([consume(),consume(),consume(),consume()]);
 const rejected=results.find(r=>r.status==='rejected');
 if(rejected)throw rejected.reason;
 return{files:done,linked,downloaded,missing,errors,unavailablePlatforms:[...failedPlatforms]};
}
const PORT_GAMES={ctr_windows:'Crash Team Racing Nitro-Fueled',ctr_online:'Crash Team Racing Nitro-Fueled',time_crisis_2:'Time Crisis II',galaxy:'Super Mario Galaxy',links_awakening:"The Legend of Zelda: Link's Awakening",cod3:'Call of Duty 3',spartan:'God of War III',bt3:'Dragon Ball Z: Budokai Tenkaichi 3',hercules:"Disney's Hercules",sotc:'Shadow of the Colossus',ratchet:'Ratchet & Clank',black:'BLACK',lotr:'The Lord of the Rings: The Two Towers',savagewind:'The Legend of Zelda: Breath of the Wild',drakengard3:'Drakengard 3',nsmbu:'New Super Mario Bros. U',dread:'Metroid Dread',brawl:'Super Smash Bros. Brawl',darkwatch:'Darkwatch',crashott:'Crash of the Titans',smash_ultimate:'Super Smash Bros. Ultimate','Zelda Tears of the Kingdom':'The Legend of Zelda: Tears of the Kingdom','LittleBigPlanet 3':'LittleBigPlanet 3'};
const WIKI_PORTS={spartan:'God of War III',time_crisis_2:'Time Crisis II',dread:'Metroid Dread',brawl:'Super Smash Bros. Brawl',crashott:'Crash of the Titans',smash_ultimate:'Super Smash Bros. Ultimate','Zelda Tears of the Kingdom':'The Legend of Zelda: Tears of the Kingdom','LittleBigPlanet 3':'LittleBigPlanet 3'};
async function wikiCover(title){const r=await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(title.replaceAll(' ','_')),{headers:{'User-Agent':'TodoJuegos/1.1 (personal game library)'},signal:AbortSignal.timeout(15000)});if(!r.ok)return null;const data=await r.json();if(data.type==='disambiguation'||key(data.title)!==key(title))return null;return data.thumbnail?.source||data.originalimage?.source||null;}
async function runAll(db,root,options={},control={},progress=()=>{}){
 const kind=options.kind||'all';
 const spinesOnly=kind==='ports'&&options.spinesOnly===true;
 const portResult={files:0,downloaded:0,missing:0,errors:0,physical:0,discs:0,spines:0};
 if(kind!=='roms'&&!options.platform){
  const ports=db.prepare('SELECT value FROM portmeta').all().map(row=>JSON.parse(row.value))
   .filter(p=>!options.target||S.stableId('port:'+p.id)===options.target);
  const sourceOf=db.prepare('SELECT source FROM art_overrides WHERE target=?');
  const requests=new Map();
  let offset=0;
  async function storePhysical(port,target,discTarget,spineTarget){
   const identity=Physical.identity(port);
   if(!identity||spinesOnly&&localPath(db,root,spineTarget))return;
   const personalized=sourceOf.get(target)?.source==='Personalizada';
   const physical=sourceOf.get(target)?.source==='LaunchBox Games Database · carátula'&&localPath(db,root,target);
   if((personalized||physical)&&localPath(db,root,discTarget)&&localPath(db,root,spineTarget))return;
   const request=identity.join(':');
   if(!requests.has(request))requests.set(request,Physical.find(db,identity[0],identity[1],key,identity[2]));
   const images=await requests.get(request);
   if(!images)return;
   for(const [id,url,source,enabled,count] of [
    [target,images.cover,'LaunchBox Games Database · carátula',!personalized&&!physical,'physical'],
    [discTarget,images.disc,'LaunchBox Games Database · disco',!localPath(db,root,discTarget),'discs'],
    [spineTarget,images.spine,'LaunchBox Games Database · lomo',!localPath(db,root,spineTarget),'spines']
   ]){
    if(!url||!enabled||spinesOnly&&id!==spineTarget)continue;
    try{
     const buffer=await downloadImage(url);
     if(control.cancelled||sourceOf.get(id)?.source==='Personalizada')continue;
     saveImage(db,root,id,'ports',buffer,source,url);
     portResult[count]++;portResult.downloaded++;
    }catch{portResult.errors++;}
   }
  }
  async function consume(){
   while(true){
    if(control.cancelled)throw Error('Cancelado');
    while(control.paused){
     await new Promise(resolve=>setTimeout(resolve,150));
     if(control.cancelled)throw Error('Cancelado');
    }
    const p=ports[offset++];
    if(!p)return;
    const target=S.stableId('port:'+p.id);
    try{
     try{await storePhysical(p,target,S.stableId('port-disc:'+p.id),S.stableId('port-spine:'+p.id));}catch{portResult.errors++;}
     if(control.cancelled)throw Error('Cancelado');
     if(spinesOnly||localPath(db,root,target))continue;
     let source='Quiver',url=p.art;
     if(!url){
      const title=PORT_GAMES[p.id]||(/ship of harkinian/i.test(p.title)?'The Legend of Zelda: Ocarina of Time':p.title);
      const Q=require('./quiver.cjs');
      const catalog=await Q.catalog({search:title});
      const candidates=catalog.items.filter(a=>[a.name,...(a.games||[]).map(g=>g.title)].some(n=>key(n)===key(title))||key(a.projectName)===key(p.title));
      const chosen=candidates.find(a=>a.libraryArt?.header)||candidates[0];
      url=chosen?.libraryArt?.header||chosen?.libraryArt?.capsule||chosen?.artwork;
     }
     if(!url){
      const wikiTitle=WIKI_PORTS[p.id]||(/simpsons hit and run/i.test(p.title)?'The Simpsons: Hit & Run':null);
      if(wikiTitle){url=await wikiCover(wikiTitle);source='Wikipedia';}
     }
     if(url){
      const buffer=await downloadImage(url);
      if(!control.cancelled&&!localPath(db,root,target)){saveImage(db,root,target,'ports',buffer,source,url);portResult.downloaded++;}
     }else portResult.missing++;
    }catch(error){if(control.cancelled)throw error;portResult.errors++;}
    finally{
     portResult.files++;
     progress((spinesOnly?'Lomos de ports · ':'Portadas de ports · ')+portResult.files+'/'+ports.length,ports.length?portResult.files/ports.length*(kind==='ports'?1:.15):0,{ports:{...portResult}});
    }
   }
  }
  const result=await Promise.allSettled([consume(),consume(),consume()]);
  const failed=result.find(r=>r.status==='rejected');
  if(failed)throw failed.reason;
 }
 if(kind==='ports')return{ports:portResult};
 const roms=await run(db,root,options,control,(m,p,d)=>progress(m,kind==='all'?.15+p*.85:p,d));
 return{...roms,ports:portResult};
}
module.exports={REPOS,key,imageType,wikiCover,parseArcadeNames,saveImage,localPath,index,match,downloadImage,run:runAll};
