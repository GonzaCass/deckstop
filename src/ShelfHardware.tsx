import {useState,type CSSProperties,type Ref} from 'react';
import {Coins,Gamepad2,Monitor,Smartphone,Wifi} from 'lucide-react';
import {caseTheme,type caseOrigin} from './port-case-theme';
import './shelf-hardware.css';

type Origin = ReturnType<typeof caseOrigin>;
export type Media = 'disc' | 'mini-disc' | 'umd' | 'card' | 'cart' | 'digital';
export type Drive = 'slot' | 'top' | 'well' | 'screen';
export type Hardware = {shape?:'arcade'|'phone'|'desktop'; media:Media; drive:Drive};
type Photo = {size:number[]; bay:number[]; led:number[]; ledColor?:string; angle?:number; lid?:number[]};

// Pixel-verified slot (bay) and power indicator (led) coordinates on each hardware-photos/*.webp
const photographs:Partial<Record<NonNullable<Origin>,Photo>> = {
  switch:     {size:[624,337], bay:[72,12], led:[27,15], ledColor:'#58f09c', angle:4},
  switch2:    {size:[624,278], bay:[77,4],  led:[24,5],  ledColor:'#58f09c', angle:0},
  '3ds':      {size:[465,421], bay:[52,10], led:[72,90], ledColor:'#4dc3ff'},
  nds:        {size:[469,426], bay:[54,8],  led:[76,48], ledColor:'#58f09c'},
  vita:       {size:[480,277], bay:[36,6],  led:[16,70], ledColor:'#45a6ff', angle:0},
  psp:        {size:[585,195], bay:[50,52], led:[92,64], ledColor:'#58f09c', lid:[22,36]},
  gb:         {size:[370,450], bay:[55,6],  led:[27,29], ledColor:'#ff4d4d'},
  gbc:        {size:[326,450], bay:[56,7],  led:[27,34], ledColor:'#ff4d4d'},
  gba:        {size:[441,288], bay:[56,12], led:[77,36], ledColor:'#58f09c', angle:20},
  n64:        {size:[624,270], bay:[72,26], led:[66,61], ledColor:'#ff4d4d', angle:10},
  snes:       {size:[488,233], bay:[66,42], led:[45,65], ledColor:'#ff4d4d', angle:15},
  nes:        {size:[471,243], bay:[52,64], led:[40,74], ledColor:'#ff4d4d', angle:14},
  megadrive:  {size:[487,232], bay:[67,31], led:[82,46], ledColor:'#ff4d4d', angle:14},
  gamecube:   {size:[480,264], bay:[68,28], led:[54,46], ledColor:'#ff9f38', lid:[20,18]},
  dreamcast:  {size:[482,224], bay:[66,36], led:[52,62], ledColor:'#ff7b29', lid:[21,22]},
  psx:        {size:[624,262], bay:[66,40], led:[47,57], ledColor:'#58f09c', lid:[19,23]},
  ps2:        {size:[257,450], bay:[79,34], led:[85,36], ledColor:'#58f09c', angle:90},
  ps3:        {size:[624,342], bay:[56,67], led:[74,77], ledColor:'#58f09c', angle:14},
  ps4:        {size:[624,424], bay:[22,62], led:[45,58], ledColor:'#45a6ff', angle:14},
  ps5:        {size:[244,450], bay:[28,60], led:[25,22], ledColor:'#58b8ff', angle:90},
  wii:        {size:[409,450], bay:[17,42], led:[20,13], ledColor:'#58f09c', angle:90},
  wiiu:       {size:[476,211], bay:[82,66], led:[67,75], ledColor:'#45a6ff', angle:-10},
  xbox:       {size:[624,382], bay:[19,55], led:[36,70], ledColor:'#62f562', angle:13},
  xbox360:    {size:[238,361], bay:[15,42], led:[14,75], ledColor:'#62f562', angle:90},
  xboxone:    {size:[624,393], bay:[18,63], led:[44,67], ledColor:'#f2f7ff', angle:14},
  xboxseries: {size:[166,322], bay:[16,70], led:[16,13], ledColor:'#f2f7ff', angle:90},
};

const images=import.meta.glob<string>('./hardware-photos/*.webp',{eager:true,query:'?url',import:'default'});

const consoles = {
  switch: {media:'card',drive:'top'},
  switch2: {media:'card',drive:'top'},
  '3ds': {media:'card',drive:'top'},
  nds: {media:'card',drive:'top'},
  vita: {media:'card',drive:'top'},
  psp: {media:'umd',drive:'well'},
  gb: {media:'cart',drive:'top'},
  gbc: {media:'cart',drive:'top'},
  gba: {media:'cart',drive:'top'},
  n64: {media:'cart',drive:'top'},
  snes: {media:'cart',drive:'top'},
  nes: {media:'cart',drive:'slot'},
  megadrive: {media:'cart',drive:'top'},
  gamecube: {media:'mini-disc',drive:'well'},
  dreamcast: {media:'disc',drive:'well'},
  psx: {media:'disc',drive:'well'},
  ps2: {media:'disc',drive:'slot'},
  ps3: {media:'disc',drive:'slot'},
  ps4: {media:'disc',drive:'slot'},
  ps5: {media:'disc',drive:'slot'},
  wii: {media:'disc',drive:'slot'},
  wiiu: {media:'disc',drive:'slot'},
  xbox: {media:'disc',drive:'slot'},
  xbox360: {media:'disc',drive:'slot'},
  xboxone: {media:'disc',drive:'slot'},
  xboxseries: {media:'disc',drive:'slot'},
  mame: {shape:'arcade',media:'digital',drive:'screen'},
  android: {shape:'phone',media:'digital',drive:'screen'},
  macos: {shape:'desktop',media:'digital',drive:'screen'},
  pc: {shape:'desktop',media:'digital',drive:'screen'},
} satisfies Record<NonNullable<Origin>,Hardware>;

const fallback:Hardware={shape:'desktop',media:'digital',drive:'screen'};
export function shelfHardware(origin:Origin):Hardware {
  return origin ? consoles[origin] : fallback;
}

export function shelfBayAngle(origin:Origin) {
  return origin ? photographs[origin]?.angle||0 : 0;
}

export function ShelfConsole({origin,hardware,slot}: {origin:Origin; hardware:Hardware; slot:Ref<HTMLSpanElement>}) {
  const photo=origin&&photographs[origin];
  const image=photo&&images['./hardware-photos/'+origin+'.webp'];
  const label=caseTheme(origin).label||'PC';
  if(photo&&image){
    const [width,height]=photo.size;
    const [x,y]=photo.bay;
    const [lx,ly]=photo.led;
    const style={
      '--photo-width':Math.min(266,148*width/height)+'px',
      '--slot-x':x+'%','--slot-y':y+'%','--slot-angle':(photo.angle||0)+'deg',
      '--led-x':lx+'%','--led-y':ly+'%','--led-color':photo.ledColor||'#58f09c',
      '--lid-x':(photo.lid?.[0]||0)+'%','--lid-y':(photo.lid?.[1]||0)+'%',
    } as CSSProperties;
    return <div className="shelf-console console-photo" data-hardware={origin} data-drive={hardware.drive} style={style} aria-hidden="true">
      <div className="console-photo-body">
        <img src={image} width={width} height={height} alt="" decoding="async"/>
        <span className="console-photo-bay" ref={slot}/>
        {photo.lid&&<img className="console-photo-lid" src={image} width={width} height={height} alt="" decoding="async"/>}
        <span className="console-photo-led"/>
      </div>
      <span className="console-caption">{label}</span>
    </div>;
  }
  return <div className="shelf-console" data-hardware={origin||'unknown'} data-shape={hardware.shape} data-drive={hardware.drive} aria-hidden="true">
    <div className="console-model">
      <span className="console-bay" ref={slot}/>
      <span className="console-shell"/>
      <span className="console-screen"><span/></span>
      <span className="console-left"/><span className="console-right"/>
      <span className="console-lid"/>
      <span className="console-ports"/>
      <span className="console-power"/>
    </div>
    <span className="console-caption">{label}</span>
  </div>;
}

export function Cartridge({title,art,origin}: {title:string; art?:string; origin?:Origin}) {
  const [missing,setMissing]=useState(false);
  const short=caseTheme(origin).shortLabel;
  return <span className="shelf-cartridge" data-origin={origin}>
    <span className="shelf-cartridge-grip" aria-hidden="true"/>
    <span className="shelf-cartridge-print">
      {art&&!missing&&<img src={art} alt="" decoding="async" onError={()=>setMissing(true)}/>}
      <span className="shelf-cartridge-caption">
        {short&&<small>{short}</small>}
        <strong>{title}</strong>
      </span>
    </span>
    <span className="shelf-cartridge-mark" aria-hidden="true"/>
    <span className="shelf-cartridge-edge" aria-hidden="true"/>
  </span>;
}

export function DigitalDevice({
  origin,title,art,phase,engaged,busy,onEngage
}: {
  origin?: Origin;
  title: string;
  art?: string;
  phase: 'idle' | 'opening' | 'inserting' | 'launching' | 'loaded' | 'ejecting';
  engaged: boolean;
  busy: boolean;
  onEngage: () => void;
}) {
  const [missing,setMissing]=useState(false);
  const theme=caseTheme(origin);
  const launching=phase==='inserting'||phase==='launching'||phase==='loaded';
  const hasArt=Boolean(art&&!missing);

  if (theme.format==='phone') {
    return <div className="digital-stage digital-phone-stage" data-engaged={engaged} data-phase={phase}>
      <button type="button" className="device-phone" disabled={busy} onClick={onEngage}
        aria-label={engaged?'Bloquear teléfono':'Desbloquear teléfono'} aria-pressed={engaged}>
        <span className="phone-side-btn phone-vol-up" aria-hidden="true"/>
        <span className="phone-side-btn phone-vol-down" aria-hidden="true"/>
        <span className="phone-side-btn phone-power" aria-hidden="true"/>
        <span className="phone-frame" aria-hidden="true">
          <span className="phone-screen">
            {hasArt&&<img className="phone-wallpaper" src={art} alt="" decoding="async" onError={()=>setMissing(true)}/>}
            <span className="phone-statusbar">
              <span>9:41</span>
              <span className="phone-island"><span className="phone-lens"/></span>
              <span className="phone-status-icons"><Wifi size={10}/> <i className="phone-battery"/></span>
            </span>
            <span className="phone-home-grid">
              <span className="phone-app-tile">
                <span className="phone-app-icon">
                  {hasArt?<img src={art} alt="" decoding="async"/>:<Smartphone size={26} strokeWidth={1.6}/>}
                </span>
                <span className="phone-app-name">{title}</span>
              </span>
              <span className="phone-hint-chip">{launching?'Iniciando app…':engaged?'Lista para jugar':'Tocar pantalla'}</span>
            </span>
            <span className="phone-splash">
              {hasArt?<img src={art} alt="" decoding="async"/>:<Gamepad2 size={34} strokeWidth={1.5}/>}
              <span className="phone-splash-ring"/>
            </span>
            <span className="phone-home-bar"/>
          </span>
        </span>
      </button>
      <span className="device-caption">Edición móvil · {theme.label||'Android'}</span>
    </div>;
  }

  if (theme.format==='arcade') {
    return <div className="digital-stage digital-arcade-stage" data-engaged={engaged} data-phase={phase}>
      <button type="button" className="device-arcade" disabled={busy} onClick={onEngage}
        aria-label={engaged?'Apagar recreativa':'Encender recreativa'} aria-pressed={engaged}>
        <span className="arcade-cabinet" aria-hidden="true">
          <span className="arcade-marquee">
            <span className="arcade-marquee-text">{title}</span>
          </span>
          <span className="arcade-bezel">
            <span className="arcade-crt">
              {hasArt?<img src={art} alt="" decoding="async" onError={()=>setMissing(true)}/>:<Gamepad2 size={32} strokeWidth={1.4}/>}
              <span className="arcade-scanlines"/>
              <span className="arcade-credit-banner">{launching?'1UP · CREDIT 01':'INSERT COIN'}</span>
            </span>
          </span>
          <span className="arcade-deck">
            <span className="arcade-stick"><i/></span>
            <span className="arcade-buttons"><i/><i/><i/><i/><i/><i/></span>
          </span>
          <span className="arcade-front">
            <span className="arcade-coin-door">
              <span className="arcade-coin-slot">25¢</span>
              <span className="arcade-coin-token"><Coins size={14}/></span>
            </span>
          </span>
        </span>
      </button>
      <span className="device-caption">Gabinete Arcade · {theme.label||'MAME'}</span>
    </div>;
  }

  const isMac=origin==='macos';
  return <div className="digital-stage digital-desktop-stage" data-engaged={engaged} data-phase={phase} data-mac={isMac}>
    <button type="button" className="device-desktop" disabled={busy} onClick={onEngage}
      aria-label={engaged?'Ocultar licencia digital':'Mostrar licencia digital'} aria-pressed={engaged}>
      <span className="desktop-monitor" aria-hidden="true">
        <span className="desktop-bezel">
          <span className="desktop-camera"/>
          <span className="desktop-screen">
            {hasArt?<img className="desktop-wallpaper" src={art} alt="" decoding="async" onError={()=>setMissing(true)}/>:<Monitor size={36} strokeWidth={1.3}/>}
            <span className="desktop-boot-overlay">
              <span className="desktop-boot-badge">{theme.shortLabel||'PC'}</span>
              <strong>{title}</strong>
            </span>
          </span>
        </span>
        <span className="desktop-stand-neck"/>
        <span className="desktop-stand-base"/>
      </span>
      <span className="desktop-keycard" aria-hidden="true">
        <span className="keycard-chip"/>
        <span className="keycard-label">
          <small>{isMac?'APPLE DIGITAL':'DIGITAL PASS'}</small>
          <strong>{title}</strong>
        </span>
        <span className="keycard-art">
          {hasArt?<img src={art} alt="" decoding="async"/>:<Gamepad2 size={18}/>}
        </span>
      </span>
    </button>
    <span className="device-caption">Edición digital · {theme.label||'PC'}</span>
  </div>;
}
