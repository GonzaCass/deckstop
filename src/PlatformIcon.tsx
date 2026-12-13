import {Apple,Disc3,Gamepad,Gamepad2,Grid2X2,Joystick,Laptop,Microchip,Monitor,Smartphone,Tablet,Terminal,type LucideIcon} from 'lucide-react';
import {platformNames} from './api';

const systems: Record<string,string> = {
  windows:'Windows',linux:'Linux / Steam Deck',macos:'macOS',android:'Android',pc:'PC',
  fds:'Famicom Disk System',segacd:'Sega CD',sega32x:'Sega 32X',pcengine:'PC Engine',
  pcenginecd:'PC Engine CD',naomi:'Sega Naomi',virtualboy:'Virtual Boy',gamegear:'Game Gear',
  mastersystem:'Master System',atomiswave:'Sammy Atomiswave',atari2600:'Atari 2600',atari7800:'Atari 7800',
  ps5:'PlayStation 5',vita:'PlayStation Vita',xbox:'Xbox',xbox360:'Xbox 360',xboxone:'Xbox One',xboxseries:'Xbox Series',
};

const icons: Record<string,LucideIcon> = {
  windows:Grid2X2,linux:Terminal,macos:Apple,android:Smartphone,pc:Monitor,
  mame:Joystick,neogeo:Joystick,naomi:Joystick,atomiswave:Joystick,
  psx:Disc3,ps2:Gamepad2,ps3:Gamepad2,ps4:Gamepad2,ps5:Gamepad2,psp:Tablet,vita:Tablet,
  xbox:Gamepad2,xbox360:Gamepad2,xboxone:Gamepad2,xboxseries:Gamepad2,
  gb:Gamepad,gbc:Gamepad,gba:Gamepad,nds:Laptop,'3ds':Laptop,
  switch:Tablet,switch2:Tablet,wii:Smartphone,wiiu:Tablet,
  snes:Gamepad2,nes:Gamepad,fds:Disc3,n64:Gamepad2,gamecube:Disc3,
  megadrive:Gamepad,mastersystem:Gamepad,gamegear:Tablet,segacd:Disc3,sega32x:Microchip,
  dreamcast:Disc3,c64:Microchip,msx1:Microchip,atari2600:Joystick,atari7800:Joystick
};

export function PlatformIcon({platform}: {platform: string}) {
  const key = platform.toLowerCase();
  const name = systems[key] || platformNames[key] || platform;
  const Icon = icons[key] || Gamepad2;
  return <span className={'platform-icon '+(['windows','linux','macos','android'].includes(key)?key:'')} role="img" aria-label={name} title={name}>
    <Icon size={15} strokeWidth={1.9} aria-hidden="true"/>
  </span>;
}
