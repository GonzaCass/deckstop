const SITE = 'https://gamesdb.launchbox-app.com';
const IMAGE_HOSTS = ['images.launchbox-app.com','gamesdb-images.launchbox.gg'];
const DAY = 86400000;

const localProjects = {
 'Zelda Tears of the Kingdom':['The Legend of Zelda: Tears of the Kingdom','Nintendo Switch'],
 'quiver:rayman-2-revolution-rayman-re-revolution':['Rayman 2: Revolution','Sony Playstation 2'],
 'community:lucas-blip-png/dkb-pc-recomp':['Donkey Kong Bananza','Nintendo Switch 2'],
 'community:vnnc1/mk8-online':['Mario Kart 8 Deluxe','Nintendo Switch'],
 'community:galarianpikachu2021-hue/racing-8-dx-recomp':['Mario Kart 8 Deluxe','Nintendo Switch'],
 'community:spacestate1/albw-native':['The Legend of Zelda: A Link Between Worlds','Nintendo 3DS'],
 'community:j0braun/overbright':['Need for Speed: Underground 2','Windows'],
 'community:dimi-sama/orbitalspcrecomp':['Orbitals','Nintendo Switch 2'],
 'community:gminustwo/bros35':['Super Mario Bros. 35','Nintendo Switch'],
 ctr_windows:['Crash Team Racing Nitro-Fueled','Sony Playstation 4'],
 ctr_online:['Crash Team Racing Nitro-Fueled','Sony Playstation 4'],
 time_crisis_2:['Time Crisis II','Arcade'],
 galaxy:['Super Mario Galaxy','Nintendo Wii'],
 links_awakening:["The Legend of Zelda: Link's Awakening",'Nintendo Switch'],
 cod3:['Call of Duty 3','Microsoft Xbox 360'],
 spartan:['God of War III Remastered','Sony Playstation 4'],
 bt3:['Dragon Ball Z: Budokai Tenkaichi 3','Sony Playstation 2'],
 hercules:["Disney's Hercules Action Game",'Sony Playstation','10245-disneys-hercules-action-game'],
 sotc:['Shadow of the Colossus','Sony Playstation 4'],
 ratchet:['Ratchet & Clank','Sony Playstation 2'],
 black:['Black','Microsoft Xbox'],
 savagewind:['The Legend of Zelda: Breath of the Wild','Nintendo Switch'],
 drakengard3:['Drakengard 3','Sony Playstation 3'],
 nsmbu:['New Super Mario Bros. U','Nintendo Wii U'],
 dread:['Metroid Dread','Nintendo Switch'],
 brawl:['Super Smash Bros. Brawl','Nintendo Wii','3349-super-smash-bros-brawl'],
 darkwatch:['Darkwatch','Microsoft Xbox','5762-darkwatch'],
 crashott:['Crash of the Titans','Microsoft Xbox 360','6873-crash-of-the-titans'],
 smash_ultimate:['Super Smash Bros. Ultimate','Nintendo Switch','108007-super-smash-bros-ultimate'],
};

function identity(port) {
 if (Object.hasOwn(localProjects,port.id)) return localProjects[port.id];
 if (/^ship of harkinian$/i.test(port.title)) return ['The Legend of Zelda: Ocarina of Time','Nintendo 64'];
 return null;
}

function plain(value) {
 return value.replace(/<[^>]*>/g,'').replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(_,entity)=>{
  if (entity.startsWith('#')) {
   const code=entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):Number(entity.slice(1));
   return code<=0x10ffff&&code>=0?String.fromCodePoint(code):'';
  }
  return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}[entity.toLowerCase()]||'';
 }).trim();
}

function searchResults(text) {
 const pieces=text.split(/<a\s+class="list-item[^\"]*"\s+href="\/games\/details\//i).slice(1);
 return pieces.flatMap(part=>{
  const slug=/^(\d+(?:-[a-z0-9-]+)?)"/i.exec(part)?.[1];
  const heading=/<h3\b[^>]*>([\s\S]{1,400}?)<\/h3>\s*<p\b[^>]*>([\s\S]{1,200}?)<\/p>/i.exec(part);
  return slug&&heading?[{slug,title:plain(heading[1]),platform:plain(heading[2])}]:[];
 });
}

function physicalImages(text) {
 const results={cover:[],disc:[],spine:[]};
 for (const match of text.matchAll(/<a\b[^>]*\bhref="(https:\/\/[a-z.-]+\/[a-z0-9_/-]+\.(?:jpe?g|png|webp))"[^>]*\bdata-title="([^"\r\n]+)"/gi)) {
  if (!IMAGE_HOSTS.includes(new URL(match[1]).hostname)) continue;
  const label=plain(match[2]);
  const info=/^(.+?) - (Box - Front|Box - Spine|Disc) Image(?: \(([^)]+)\))?$/i.exec(label);
  if (!info||/ - (?:fanart|reconstructed)$/i.test(info[1])) continue;
  const kind={'disc':'disc','box - front':'cover','box - spine':'spine'}[info[2].toLowerCase()];
  const region=(info[3]||'').toLowerCase();
  const rank=['north america','europe','world','spain','united states','united kingdom'].indexOf(region);
  results[kind].push({url:match[1],rank:rank<0?99:rank});
 }
 return Object.fromEntries(Object.entries(results).map(([kind,images])=>[kind,images.sort((a,b)=>a.rank-b.rank)[0]?.url||null]));
}

async function readPage(url) {
 const r=await fetch(url,{signal:AbortSignal.timeout(9000),headers:{'User-Agent':'Deckstop (game library)'}});
 if (!r.ok||new URL(r.url).origin!==SITE) throw Error(`LaunchBox: HTTP ${r.status}`);
 let size=0;
 const chunks=[];
 for await (const chunk of r.body) {
  size+=chunk.length;
  if (size>2*1024**2) throw Error('La página de LaunchBox supera el límite.');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks).toString('utf8');
}

async function find(db,title,platform,key,verifiedSlug) {
 const cacheKey='physical-cover:launchbox:4:'+key(title)+':'+key(platform);
 const cached=db.prepare('SELECT value,updated FROM catalog WHERE key=?').get(cacheKey);
 const old=cached&&JSON.parse(cached.value);
 if (cached&&Date.now()-Date.parse(cached.updated)<(old?180:10)*DAY) return old;
 try {
  let slug=verifiedSlug;
  if (!slug) {
   const search=await readPage(SITE+'/games/results/'+encodeURIComponent(title.toLowerCase()));
   const matches=searchResults(search).filter(row=>key(row.title)===key(title)&&key(row.platform)===key(platform));
   if (matches.length===1) slug=matches[0].slug;
  }
  let result=null;
  if (slug) {
   const page=SITE+'/games/images/'+slug;
   const images=physicalImages(await readPage(page));
   if (images.cover||images.disc||images.spine) result={...images,page};
  }
  db.prepare('INSERT OR REPLACE INTO catalog VALUES(?,?,?)').run(cacheKey,JSON.stringify(result),new Date().toISOString());
  return result;
 } catch(error) { if (old) return old; throw error; }
}

module.exports={IMAGE_HOSTS,identity,find,physicalImages,searchResults};
