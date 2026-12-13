import {Smartphone} from 'lucide-react';
import type {caseOrigin} from './port-case-theme';

type Origin = ReturnType<typeof caseOrigin>;

export function ConsoleSpineLogo({origin}: {origin?: Origin}) {
  switch (origin) {
    case 'ps5':
      return <svg className="spine-svg-logo" viewBox="0 0 28 46" aria-hidden="true">
        <path d="M12 7v11m0-11 6 2.2c2 .7 2 3.6 0 4.3L12 15.5m-5 2.5c-2.5.9-2.5 2.6.5 3.1l4.5.7m5-4.3 5 1.8c2 .7 2 2.4-.5 2.9l-4.5.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
        <text x="14" y="36" textAnchor="middle" fontSize="9.5" fontWeight="800" fontFamily="var(--font-title)" fill="currentColor" letterSpacing="-0.5">PS5</text>
      </svg>;
    case 'xboxone':
    case 'xboxseries':
      return <svg className="spine-svg-logo" viewBox="0 0 28 44" aria-hidden="true">
        <circle cx="14" cy="14" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.6"/>
        <path d="M8.5 8.8c3.6 2.4 7.4 6.2 11 10.6M19.5 8.8c-3.6 2.4-7.4 6.2-11 10.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>
        <text x="14" y="35" textAnchor="middle" fontSize="7.2" fontWeight="800" fontFamily="var(--font-title)" fill="currentColor">{origin==='xboxseries'?'X|S':'ONE'}</text>
      </svg>;
    case 'gamecube':
      return <svg className="spine-svg-logo" viewBox="0 0 28 42" aria-hidden="true">
        <polygon points="14,5 23,10 23,20 14,25 5,20 5,10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>
        <path d="M14 5v10m0 0 9-5m-9 5-9-5" fill="none" stroke="currentColor" strokeWidth="1.3"/>
        <text x="14" y="36" textAnchor="middle" fontSize="7.5" fontWeight="800" fontFamily="var(--font-title)" fill="currentColor">GCN</text>
      </svg>;
    case 'dreamcast':
      return <svg className="spine-svg-logo" viewBox="0 0 28 38" aria-hidden="true">
        <path d="M14 17c-1.5 0-2.5-1-2.5-2.5 0-2.5 2-4 4.5-4 3.5 0 6 2.8 6 6.2 0 4.5-3.8 7.8-8.2 7.8-5.2 0-9-4-9-9.2 0-4.2 2.6-7.6 6.5-8.8" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"/>
      </svg>;
    case 'snes':
      return <svg className="spine-svg-logo" viewBox="0 0 32 42" aria-hidden="true">
        <circle cx="11" cy="12" r="3" fill="#e53935"/>
        <circle cx="21" cy="12" r="3" fill="#fdd835"/>
        <circle cx="11" cy="20" r="3" fill="#1e88e5"/>
        <circle cx="21" cy="20" r="3" fill="#43a047"/>
        <text x="16" y="35" textAnchor="middle" fontSize="7.5" fontWeight="800" fontFamily="var(--font-title)" fill="currentColor">SNES</text>
      </svg>;
    case 'nes':
      return <svg className="spine-svg-logo" viewBox="0 0 32 42" aria-hidden="true">
        <rect x="4" y="8" width="24" height="14" rx="2" fill="none" stroke="#e63946" strokeWidth="1.8"/>
        <text x="16" y="18.2" textAnchor="middle" fontSize="8" fontWeight="900" fontFamily="var(--font-title)" fill="#e63946">NES</text>
        <line x1="5" y1="28" x2="27" y2="28" stroke="#e63946" strokeWidth="2"/>
      </svg>;
    case 'megadrive':
      return <svg className="spine-svg-logo" viewBox="0 0 32 42" aria-hidden="true">
        <text x="16" y="18" textAnchor="middle" fontSize="9.5" fontWeight="900" fontStyle="italic" fontFamily="var(--font-title)" fill="#e63946">SEGA</text>
        <text x="16" y="31" textAnchor="middle" fontSize="6.5" fontWeight="700" fontFamily="var(--font-title)" fill="currentColor">16-BIT</text>
      </svg>;
    case 'gb':
    case 'gbc':
    case 'gba':
      return <svg className="spine-svg-logo" viewBox="0 0 32 42" aria-hidden="true">
        <rect x="7" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6"/>
        <rect x="10" y="8" width="12" height="8" rx="1" fill="currentColor" opacity="0.28"/>
        <text x="16" y="33" textAnchor="middle" fontSize="8.5" fontWeight="850" fontStyle="italic" fontFamily="var(--font-title)" fill="currentColor">{origin.toUpperCase()}</text>
      </svg>;
    case 'nds':
      return <svg className="spine-svg-logo" viewBox="0 0 28 38" aria-hidden="true">
        <rect x="6" y="6" width="8" height="7" rx="1" fill="none" stroke="currentColor" strokeWidth="1.6"/>
        <rect x="14" y="14" width="8" height="7" rx="1" fill="currentColor"/>
        <text x="14" y="33" textAnchor="middle" fontSize="8" fontWeight="800" fontFamily="var(--font-title)" fill="currentColor">DS</text>
      </svg>;
    case 'psp':
    case 'vita':
      return <svg className="spine-svg-logo" viewBox="0 0 28 38" aria-hidden="true">
        <rect x="4" y="9" width="20" height="11" rx="5.5" fill="none" stroke="currentColor" strokeWidth="1.6"/>
        <text x="14" y="32" textAnchor="middle" fontSize="7.5" fontWeight="800" fontFamily="var(--font-title)" fill="currentColor">{origin==='psp'?'PSP':'VITA'}</text>
      </svg>;
    case 'n64':
      return <svg className="spine-svg-logo" viewBox="0 0 36 28" aria-hidden="true">
        <text x="18" y="19" textAnchor="middle" fontSize="13.5" fontWeight="900" fontFamily="var(--font-title)" fill="currentColor" letterSpacing="-0.4">N64</text>
      </svg>;
    case 'android':
      return <span className="spine-icon-logo"><Smartphone size={11} strokeWidth={2.1} aria-hidden="true"/></span>;
    case 'mame':
      return <svg className="spine-svg-logo" viewBox="0 0 28 38" aria-hidden="true">
        <circle cx="14" cy="13" r="5" fill="#ffd166"/>
        <line x1="14" y1="18" x2="14" y2="26" stroke="#ffd166" strokeWidth="2.2" strokeLinecap="round"/>
        <line x1="8" y1="26" x2="20" y2="26" stroke="#ffd166" strokeWidth="2.2" strokeLinecap="round"/>
      </svg>;
    case 'macos':
      return <svg className="spine-svg-logo" viewBox="0 0 28 38" aria-hidden="true">
        <path d="M17.5 19.5c0-2.1 1.7-3.2 1.8-3.3-1-1.5-2.5-1.7-3.1-1.7-1.3-.1-2.6.8-3.2.8-.7 0-1.7-.8-2.8-.8-1.4 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.6 2.2 2.7 2.2 1.1 0 1.5-.7 2.8-.7 1.3 0 1.7.7 2.8.7 1.2 0 1.9-1.1 2.6-2.1.8-1.2 1.2-2.4 1.2-2.5 0 0-2.4-.9-2.4-3.3zM15.4 12.6c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.5-1.2z" fill="currentColor"/>
      </svg>;
    default:
      return <span className="spine-fallback-text">{(origin||'PC').toUpperCase()}</span>;
  }
}
