const path = require('node:path');
const fs = require('node:fs');
const S = require('./shared.cjs');

const NINTENDO_IMAGE_HOST = 'img-eshop.cdn.nintendo.net';
const arcadeOrigin = 'https://raw.githubusercontent.com/libretro-thumbnails/mame2003-thumbnail-sources/master';

function shopImage(url) {
 try {
  const parsed = new URL(url);
  return parsed.origin === `https://${NINTENDO_IMAGE_HOST}` && !parsed.username && !parsed.password && /^\/i\/[a-z0-9]+\.jpe?g$/i.test(parsed.pathname) ? parsed.href : null;
 } catch { return null; }
}

async function switchIndex(db, key) {
 const cacheKey = 'art-index:nintendo-eshop-us-1';
 const cached = db.prepare('SELECT value,updated FROM catalog WHERE key=?').get(cacheKey);
 let rows = cached && JSON.parse(cached.value);
 if (!cached || Date.now() - Date.parse(cached.updated) > 7 * 86400000) {
  try {
   const r = await fetch('https://raw.githubusercontent.com/blawar/titledb/master/US.en.json', {signal:AbortSignal.timeout(25000),redirect:'error'});
   if (!r.ok) throw Error(`Nintendo eShop: HTTP ${r.status}`);
   let length = 0;
   const chunks = [];
   for await (const chunk of r.body) {
    length += chunk.length;
    if (length > 160 * 1024 ** 2) throw Error('Índice de Nintendo eShop demasiado grande.');
    chunks.push(chunk);
   }
   rows = Object.values(JSON.parse(Buffer.concat(chunks).toString('utf8'))).flatMap(row => {
    const image = shopImage(row.iconUrl);
    return /^[a-f0-9]{16}$/i.test(row.id || '') && row.name && image ? [[row.id.toUpperCase(),row.name,image]] : [];
   });
   db.prepare('INSERT OR REPLACE INTO catalog VALUES(?,?,?)').run(cacheKey,JSON.stringify(rows),new Date().toISOString());
  } catch(error) { if (!rows) throw error; }
 }
 const ids = new Map(), titles = new Map();
 for (const [id,name,url] of rows) {
  const normalized = key(name);
  ids.set(id,url);
  if (normalized) titles.set(normalized,titles.has(normalized) && titles.get(normalized)!==url ? null : url);
 }
 return {ids,titles};
}

function switchArt(file, catalog, key) {
 const id = file.name.match(/(?<![a-f0-9])(?:01|04)[0-9a-f]{14}(?![a-f0-9])/i)?.[0]?.toUpperCase();
 const title = file.title.replace(/\b(?:BASE|NSP|XCI)\b.*/i,'').replace(/^([0-9a-f]{16})\s+/i,'');
 const url = catalog.ids.get(id) || catalog.titles.get(key(title));
 return url ? {url,source:'Nintendo eShop'} : null;
}

function arcadeArt(file,parent) {
 const stem = path.basename(file.name,path.extname(file.name)).toLowerCase();
 const candidates = [];
 for (const id of new Set([stem,parent])) {
  if (!id || !/^[a-z0-9_]{1,32}$/.test(id)) continue;
  candidates.push({url:`${arcadeOrigin}/flyers/${id}.png`,source:'Libretro · afiche'});
  candidates.push({url:`${arcadeOrigin}/snap/${id}.png`,source:'Libretro · captura arcade'});
 }
 return candidates;
}

function installedArt(root,file) {
 if (!['ps3','ps4'].includes(file.platform) || !/^eboot\.bin$/i.test(file.name)) return null;
 const directory = path.dirname(file.path);
 const p = file.platform === 'ps3' ? path.join(path.dirname(directory),'ICON0.PNG') : path.join(directory,'sce_sys','icon0.png');
 try { return fs.statSync(S.safePath(root,p)).isFile() ? p : null; } catch { return null; }
}

module.exports = {NINTENDO_IMAGE_HOST,switchIndex,switchArt,arcadeArt,installedArt};
