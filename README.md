# Deckstop

[English](README.en.md) · [Descargar para Windows](https://github.com/GonzaCass/deckstop/releases/latest)

Deckstop reúne tus juegos de consola y ports para PC. Podés abrirlos con sus emuladores, gestionar BIOS y portadas, y enviar juegos a una Steam Deck en tu red local.

![Biblioteca de juegos de consola con filtros por plataforma](docs/screenshots/library.png)

## Primeros pasos

1. Descargá `Deckstop.exe` de [Releases](https://github.com/GonzaCass/deckstop/releases/latest) y abrilo en Windows x64.
2. Elegí una carpeta nueva o una biblioteca existente. Deckstop guarda su índice en SQLite y conserva las rutas de tu colección.
3. En **Herramientas → Emuladores**, asociá cada consola con el emulador que usás. En **Ports**, podés filtrar por consola original y sistema operativo.

La descarga incluye el gestor. Usá tus propios materiales de juego y consultá los requisitos de cada port o emulador.

## Steam Deck

Abrí **Sincronización → Generar código** en la [rama de integración de Deck Library](https://github.com/GonzaCass/deck-library/tree/deckstop-lan-sync). En Windows, seleccioná **Steam Deck → Vincular Steam Deck** e ingresá la dirección y el código. Las dos aplicaciones deben estar abiertas en la misma red local para transferir o sincronizar.

Desde la ficha de un juego o port, elegí **Enviar a Steam Deck**. Podés recordar la carpeta de destino y vincular las carpetas de partidas de ambos equipos. Si la carpeta del emulador es compartida, elegí el modo que filtra los guardados por nombre de ROM. Si el mismo archivo cambió de los dos lados, Deckstop conserva ambas versiones hasta que elijas cuál usar. La ejecución en la Deck depende del formato y de los emuladores o ports instalados.

![Panel que distingue Esta PC de Steam Deck](docs/screenshots/devices.png)

## Ports

En **Mis ports** podés ver las instalaciones en cuadrícula o como cajas en un estante. **Explorar ports** permite consultar Quiver y PortIntegration, y **Decompilaciones** muestra proyectos de Awesome Decomp Games.

![Cuadrícula de ports con filtros por consola y sistema operativo](docs/screenshots/ports.png)

Las capturas usan una biblioteca de demostración.

## Compilar desde el código fuente

Con Node.js 24 y npm en Windows, ejecutá estos comandos desde el repositorio.

```powershell
npm ci
npm test
npm run build
npm start
npm run package:portable
```

El ejecutable portable queda en `release/Deckstop.exe`. Consultá las [fuentes de catálogo](electron/catalog-data/LEEME.md), los [créditos de las fotos de hardware](src/hardware-photos/credits.txt) y la [licencia de SoundVolumeCommandLine](focus-native/audio/readme.txt), que se usa para cambiar la salida de audio en Modo Focus.
