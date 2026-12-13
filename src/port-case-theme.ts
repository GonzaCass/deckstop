export type CaseFormat =
  | 'jewel'
  | 'dvd'
  | 'bluray'
  | 'tall-slim'
  | 'square-handheld'
  | 'cardboard-wide'
  | 'cardboard-square'
  | 'cardboard-tall'
  | 'clamshell'
  | 'phone'
  | 'arcade'
  | 'desktop';

type ThemeSpec = {
  label: string;
  shortLabel: string;
  color: string;
  ink: string;
  glow: string;
  format: CaseFormat;
  headerBg?: string;
  headerInk?: string;
};

const themes = {
  unknown: {label:'',shortLabel:'PC',color:'#35445d',ink:'#f4f8ff',glow:'#35445d',format:'desktop'},
  switch: {label:'Nintendo Switch',shortLabel:'SWITCH',color:'#dde3ec',ink:'#181e28',glow:'#c91e30',format:'tall-slim',headerBg:'#e60012',headerInk:'#ffffff'},
  switch2: {label:'Nintendo Switch 2',shortLabel:'SWITCH 2',color:'#d91624',ink:'#fff8f8',glow:'#c71c36',format:'tall-slim',headerBg:'#d91624',headerInk:'#ffffff'},
  ps5: {label:'PlayStation 5',shortLabel:'PS5',color:'#0d47b8',ink:'#ffffff',glow:'#2f6be0',format:'bluray',headerBg:'#ffffff',headerInk:'#111827'},
  ps4: {label:'PlayStation 4',shortLabel:'PS4',color:'#0e48b8',ink:'#ffffff',glow:'#1f64cc',format:'bluray',headerBg:'#0b3da3',headerInk:'#ffffff'},
  ps3: {label:'PlayStation 3',shortLabel:'PS3',color:'#dce2ea',ink:'#141820',glow:'#6b7688',format:'bluray',headerBg:'#121418',headerInk:'#ffffff'},
  ps2: {label:'PlayStation 2',shortLabel:'PS2',color:'#16181e',ink:'#f4f6ff',glow:'#2b3b66',format:'dvd',headerBg:'#101218',headerInk:'#f5f7ff'},
  psx: {label:'PlayStation',shortLabel:'PSX',color:'#1d2028',ink:'#f4f6ff',glow:'#46526e',format:'jewel',headerBg:'#101218',headerInk:'#ffffff'},
  psp: {label:'PSP',shortLabel:'PSP',color:'#cfd6df',ink:'#172233',glow:'#5c718c',format:'tall-slim',headerBg:'#ffffff',headerInk:'#111827'},
  vita: {label:'PlayStation Vita',shortLabel:'PS VITA',color:'#1e54b0',ink:'#ffffff',glow:'#2e62bd',format:'tall-slim',headerBg:'#18479c',headerInk:'#ffffff'},
  xboxseries: {label:'Xbox Series',shortLabel:'XBOX',color:'#1d6b28',ink:'#f5fff4',glow:'#248234',format:'bluray',headerBg:'#145c1e',headerInk:'#ffffff'},
  xboxone: {label:'Xbox One',shortLabel:'XBOX ONE',color:'#1d6e2a',ink:'#f5fff4',glow:'#268036',format:'bluray',headerBg:'#135c1e',headerInk:'#ffffff'},
  xbox360: {label:'Xbox 360',shortLabel:'XBOX 360',color:'#6cb838',ink:'#102508',glow:'#4a9628',format:'dvd',headerBg:'#e8f4d4',headerInk:'#1b3b0f'},
  xbox: {label:'Xbox',shortLabel:'XBOX',color:'#215c26',ink:'#f5fff4',glow:'#2b7334',format:'dvd',headerBg:'#142616',headerInk:'#b8f56a'},
  wiiu: {label:'Wii U',shortLabel:'Wii U',color:'#1082b8',ink:'#ffffff',glow:'#1890c7',format:'dvd',headerBg:'#0e84bd',headerInk:'#ffffff'},
  wii: {label:'Wii',shortLabel:'Wii',color:'#eceff2',ink:'#1d2c39',glow:'#6b8291',format:'dvd',headerBg:'#f5f7f8',headerInk:'#3b4852'},
  gamecube: {label:'GameCube',shortLabel:'GAMECUBE',color:'#463882',ink:'#f8f6ff',glow:'#5845a3',format:'dvd',headerBg:'#1e1836',headerInk:'#f2eeff'},
  n64: {label:'Nintendo 64',shortLabel:'N64',color:'#323f4d',ink:'#f5f8ff',glow:'#466681',format:'cardboard-wide',headerBg:'#c82333',headerInk:'#ffffff'},
  '3ds': {label:'Nintendo 3DS',shortLabel:'3DS',color:'#eceef0',ink:'#202830',glow:'#647386',format:'square-handheld',headerBg:'#ffffff',headerInk:'#c81d25'},
  nds: {label:'Nintendo DS',shortLabel:'DS',color:'#2c323b',ink:'#f5f8ff',glow:'#43556c',format:'square-handheld',headerBg:'#f2f4f7',headerInk:'#1a2029'},
  gba: {label:'Game Boy Advance',shortLabel:'GBA',color:'#4c3882',ink:'#faf5ff',glow:'#5a4299',format:'cardboard-square',headerBg:'#3b2b6b',headerInk:'#ffffff'},
  gb: {label:'Game Boy',shortLabel:'GAME BOY',color:'#b6c4c7',ink:'#162530',glow:'#5e7880',format:'cardboard-square',headerBg:'#2b3342',headerInk:'#f0f4f8'},
  gbc: {label:'Game Boy Color',shortLabel:'GBC',color:'#54327a',ink:'#fcf3ff',glow:'#6c4499',format:'cardboard-square',headerBg:'#422563',headerInk:'#ffffff'},
  snes: {label:'Super Nintendo',shortLabel:'SNES',color:'#5a5d7a',ink:'#faf8ff',glow:'#646894',format:'cardboard-wide',headerBg:'#262836',headerInk:'#f5f5ff'},
  nes: {label:'Nintendo Entertainment System',shortLabel:'NES',color:'#3f444d',ink:'#ffffff',glow:'#526878',format:'cardboard-tall',headerBg:'#1c1e24',headerInk:'#e63946'},
  dreamcast: {label:'Dreamcast',shortLabel:'Dreamcast',color:'#d6e2ea',ink:'#173147',glow:'#4b7692',format:'jewel',headerBg:'#ffffff',headerInk:'#e05a2b'},
  megadrive: {label:'Mega Drive / Genesis',shortLabel:'GENESIS',color:'#1c222e',ink:'#f4f8ff',glow:'#465677',format:'clamshell',headerBg:'#11141c',headerInk:'#e02438'},
  mame: {label:'Arcade',shortLabel:'ARCADE',color:'#5c2f66',ink:'#fff4ff',glow:'#913da3',format:'arcade',headerBg:'#2a1333',headerInk:'#ffd166'},
  pc: {label:'PC',shortLabel:'PC',color:'#2e3d52',ink:'#f4f8ff',glow:'#3b5a82',format:'desktop',headerBg:'#192230',headerInk:'#9ad7ff'},
  android: {label:'Android',shortLabel:'MOBILE',color:'#1f6b50',ink:'#f6fffb',glow:'#26946c',format:'phone',headerBg:'#12382b',headerInk:'#8ef2c5'},
  macos: {label:'macOS',shortLabel:'macOS',color:'#c4cdd8',ink:'#162333',glow:'#5a7390',format:'desktop',headerBg:'#dfe5ec',headerInk:'#141c26'},
} as const satisfies Record<string, ThemeSpec>;

type Origin = Exclude<keyof typeof themes,'unknown'>;
const platformNames: [Origin,RegExp][] = [
  ['switch2',/\b(?:nintendo\s*)?switch\s*2\b|\bns2\b/],
  ['switch',/\bswitch\b|\bnsw\b/],
  ['ps5',/\b(?:play\s*station\s*5|ps\s*5)\b|\bppsa\d+\b/],
  ['ps4',/\b(?:play\s*station\s*4|ps\s*4)\b|\bcusa\d+\b/],
  ['ps3',/\b(?:play\s*station\s*3|ps\s*3)\b/],
  ['ps2',/\b(?:play\s*station\s*2|ps\s*2)\b/],
  ['vita',/\b(?:play\s*station\s*vita|ps\s*vita|vita)\b/],
  ['psp',/\b(?:psp|play\s*station\s*portable)\b/],
  ['psx',/\b(?:play\s*station\s*1|ps\s*1|psx)\b/],
  ['xboxseries',/\bxbox\s*series(?:\b|xs\b)|\bxbsx\b/],
  ['xboxone',/\bxbox\s*(?:one|1)\b|\bxbone\b/],
  ['xbox360',/\bxbox\s*360\b|\b(?:xb360|x360)\b/],
  ['xbox',/\bxbox\b/],
  ['wiiu',/\bwii\s*u\b/],
  ['wii',/\bwii\b/],
  ['gamecube',/\bgame\s*cube\b|\b(?:gc|ngc|gcn)\b/],
  ['n64',/\b(?:nintendo\s*64|n64)\b/],
  ['3ds',/\b3ds\b/],
  ['nds',/\b(?:nintendo\s*ds|nds)\b/],
  ['gba',/\b(?:game\s*boy\s*advance|gba)\b/],
  ['gbc',/\b(?:game\s*boy\s*colou?r|gbc)\b/],
  ['gb',/\b(?:game\s*boy|gb)\b/],
  ['snes',/\b(?:super\s*(?:nintendo|famicom)|snes|sfc)\b/],
  ['nes',/\b(?:nintendo\s*entertainment\s*system|famicom|nes)\b/],
  ['dreamcast',/\bdreamcast\b/],
  ['megadrive',/\b(?:mega\s*drive|sega\s*genesis|genesis)\b/],
  ['mame',/\b(?:arcade|mame|neo\s*geo|neogeo|fba|fbneo)\b/],
  ['android',/\b(?:android|mobile|ios|apk)\b/],
  ['macos',/\b(?:mac\s*os|apple\s*arcade)\b/],
  ['pc',/\b(?:pc|ms\s*dos|dos|windows|linux)\b/],
];

export function caseOrigin(value: unknown): Origin | undefined {
  if (typeof value !== 'string') return undefined;
  const text=value.toLowerCase().replace(/[_–-]+/g,' ').replace(/\s+/g,' ').trim();
  if (text==='playstation'||text==='sony playstation') return 'psx';
  let origin:Origin|undefined;
  let earliest=Infinity;
  for (const [id,pattern] of platformNames) {
    const index=text.search(pattern);
    if (index>=0&&index<earliest) { origin=id;earliest=index; }
  }
  return origin;
}

export function caseTheme(origin?: Origin): ThemeSpec {
  return origin ? themes[origin] : themes.unknown;
}

export const portConsoles=Object.entries(themes).filter(([id])=>id!=='unknown')
  .map(([id,theme])=>({id,label:theme.label})).sort((a,b)=>a.label.localeCompare(b.label,'es'));

export function matchesPortConsole(values:unknown,console:string){
  return !console||(Array.isArray(values)?values:[values]).some(value=>caseOrigin(value)===console);
}

const knownPorts: Record<string,Origin> = {
  'Zelda Tears of the Kingdom':'switch',
  'LittleBigPlanet 3':'ps3',
  'quiver:rayman-2-revolution-rayman-re-revolution':'ps2',
};

export function localCaseOrigin(port: {id:string; title?:string; originalPlatform?:unknown; console?:unknown; consoles?:unknown; platforms?:unknown; requirement?:unknown; custom?:{romPath?:string}}) {
  const title=String(port.title||'');
  if (/\b(?:ship of harkinian|2ship2harkinian|starship)\b/i.test(title)) return 'n64';
  if (/\bthe simpsons hit and run\b/i.test(title)) return 'ps2';
  const declarations=Array.isArray(port.consoles)?port.consoles:[];
  const romSystem=port.custom?.romPath?.match(/(?:^|[\\/])roms[\\/]([^\\/]+)/i)?.[1];
  return [port.originalPlatform,port.console,...declarations].map(caseOrigin).find(Boolean)
    || (Object.hasOwn(knownPorts,port.id)?knownPorts[port.id]:undefined)
    || caseOrigin(port.requirement) || caseOrigin(romSystem) || catalogCaseOrigin(port.platforms);
}

export function catalogCaseOrigin(consoles: unknown) {
  return Array.isArray(consoles) ? consoles.map(caseOrigin).find(Boolean) : caseOrigin(consoles);
}

const PORT_TITLE_ALIASES: [RegExp, string, string][] = [
  [/^ship of harkinian$/i, 'The Legend of Zelda: Ocarina of Time', 'Ship of Harkinian'],
  [/^2ship2harkinian$/i, "The Legend of Zelda: Majora's Mask", '2Ship2Harkinian'],
  [/^rayman re-revolution$/i, 'Rayman 2: Revolution', 'Re-Revolution'],
];

export function splitGameAndPort(rawTitle: string, explicitPort?: string): { gameTitle: string; portName?: string } {
  const clean = (rawTitle || '').trim();
  for (const [pattern, gameTitle, defaultPort] of PORT_TITLE_ALIASES) {
    if (pattern.test(clean)) {
      return { gameTitle, portName: explicitPort && explicitPort !== gameTitle ? explicitPort : defaultPort };
    }
  }
  const dotIdx = clean.indexOf(' · ');
  if (dotIdx > 0) {
    const gameTitle = clean.slice(0, dotIdx).trim();
    const rest = clean.slice(dotIdx + 3).trim();
    return { gameTitle, portName: explicitPort && explicitPort !== gameTitle ? explicitPort : rest || undefined };
  }
  const dashIdx = clean.lastIndexOf(' - ');
  if (dashIdx > 0) {
    const gameTitle = clean.slice(0, dashIdx).trim();
    const rest = clean.slice(dashIdx + 3).trim();
    if (rest && !/^(usa|eur|jpn|pal|rev|disc|cd)/i.test(rest)) {
      return { gameTitle, portName: explicitPort && explicitPort !== gameTitle ? explicitPort : rest };
    }
  }
  const suffixMatch = clean.match(/^(.+?)\s+(Recompiled|PC Port|Decomp(?:ilation)?|Port)$/i);
  if (suffixMatch) {
    const gameTitle = suffixMatch[1].trim();
    const portTag = suffixMatch[2].trim();
    return { gameTitle, portName: explicitPort && explicitPort !== gameTitle ? explicitPort : portTag };
  }
  return { gameTitle: clean, portName: explicitPort && explicitPort !== clean ? explicitPort : undefined };
}
