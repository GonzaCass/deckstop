# Deckstop — Sistema de diseño (Rune + Modern Web Guidance)

Rediseño integral desde cero combinando el lenguaje visual y la física de resortes de **Rune** (`anomalyco/rune`) con las prácticas modernas de plataforma web de **Modern Web Guidance** (`GoogleChrome/modern-web-guidance`).

## Principios y tokens (Rune OKLCH)
- **Núcleo neutro en OKLCH (`hue: 265`)**:
  - **Oscuro**: fondo `oklch(0.182 0.004 265)`, rail `oklch(0.156 0.004 265)`, superficie `oklch(0.228 0.005 265)`, elevado `oklch(0.268 0.006 265)`.
  - **Negro (OLED)**: fondo `oklch(0.115 0.003 265)`, superficie `oklch(0.168 0.004 265)`.
  - **Claro**: fondo `oklch(0.958 0.004 265)`, superficie `oklch(1 0 0)`.
- **Contraste y semántica**: relación mínima 4,5:1 en texto y 3:1 en bordes interactivos (WCAG 1.4.3 / 1.4.11). Estados (`success`, `warn`, `danger`) en OKLCH siempre acompañados de icono y texto. Soporte nativo `@media (forced-colors: active)`.
- **Radios y elevación nativos**: escala compacta (`3 / 5 / 7 / 10 / 14 px`) con sombras de contacto multicapa y bordes finos.
- **Tipografía**: `Space Grotesk Variable` para encabezados, `Manrope Variable` para lectura e interfaz, `tabular-nums` en contadores y tablas.
- **Física de movimiento**: curvas `linear()` calibradas a los tokens de Rune (`SNAP`, `SETTLE`, `GLIDE`, `MORPH`, `POP`), siempre bajo `@media (prefers-reduced-motion: no-preference)`.

## Plataforma web moderna (Modern Web Guidance)
- Capas explícitas `@layer base, tokens, shell, components, views, adaptations`.
- Mezcla de colores segura con `color-mix(in oklab, ...)` y `light-dark()`.
- Diálogos `<dialog>` en top-layer animados con `@starting-style`, `transition-behavior: allow-discrete` y `overlay`.
- Indicadores de desplazamiento sin JavaScript: desvanecimientos horizontales con `@property` + `animation-timeline: scroll(self inline)` y sombras verticales con `container-type: scroll-state`.
- Animaciones en compositor (`translate`, `scale`, `rotate`, `transform`, `opacity`) y `document.startViewTransition()` entre vistas.

## Biblioteca animada 3D
- **Formatos físicos fieles por consola**: Jewel Case con bisagra acanalada (`psx`, `dreamcast`), DVD Keep Case (`ps2`, `xbox`, `wii`, `wiiu`, `gamecube`), Blu-ray con banda superior (`ps3`, `ps4`, `ps5`, `xboxone`, `xboxseries`), cajas delgadas altas (`switch`, `switch2`, `psp`, `vita`), cuadradas (`nds`, `3ds`), cajas de cartón mate horizontales/cuadradas/verticales (`snes`, `n64`, `gb`, `gbc`, `gba`, `nes`) y clamshell (`megadrive`).
- **Interior detallado**: manual de instrucciones impreso sujeto con clips plásticos moldeados (o bandeja de cartón corrugado en cajas retro), roseta central para discos y cuna moldeada para cartuchos con pines dorados.
- **Inserción animada**: extracción desde el estante, apertura 3D, vuelo del disco/cartucho/UMD al lector exacto de cada consola con apertura de tapa superior (`well`) y encendido del LED de actividad.
- **Dispositivos dedicados para juegos sin edición física**:
  - **Android / Mobile**: smartphone 3D interactivo con pantalla OLED, isla dinámica, ícono de app y animación de apertura en pantalla completa.
  - **Arcade / MAME**: gabinete recreativo 3D con marquesina retroiluminada, pantalla CRT con scanlines, joystick/botones y moneda dorada que cae en la ranura.
  - **PC / macOS**: monitor 3D con tarjeta digital holográfica que se acopla al iniciar.
