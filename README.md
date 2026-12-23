# Deckstop

[English](README.en.md) · [Descargar para Windows](https://github.com/GonzaCass/deckstop/releases/latest)

Deckstop reúne tus juegos de consola y ports en Windows. Encuentra los que ya tenés, los abre con su emulador y te ayuda con las BIOS y las portadas.

**No hace falta una Steam Deck.** Si tenés una, podés sumarla con [Deck Library](https://github.com/GonzaCass/deck-library) para pasarle juegos y partidas por la red de tu casa.

![Inicio de Deckstop con los juegos encontrados](docs/screenshots/home.png)

## Primeros pasos

1. Descargá `Deckstop.exe` de [Releases](https://github.com/GonzaCass/deckstop/releases/latest) y abrilo en Windows x64. No se instala y se actualiza solo.
2. Elegí la carpeta donde guardás tus juegos, como esté. Deckstop los busca y no mueve ni cambia ningún archivo.
3. Entrá en **Mis juegos** y tocá **Jugar**. Si aparece **Elegir emulador**, tocalo para indicar con qué programa se abre esa consola.

![Biblioteca de juegos con filtros por consola](docs/screenshots/library.png)

Cuando no se sabe de qué consola es un juego, Deckstop te pide que la elijas.

La descarga no incluye juegos, BIOS ni emuladores. Usá tus propias copias.

## Ports

**Conseguir ports** muestra juegos adaptados para jugar sin emulador y permite filtrarlos por consola y por Windows o Steam Deck. Al abrir un port que tenés, Deckstop lee sus instrucciones y te dice si falta un archivo del juego original.

![Ports con filtros por consola y sistema](docs/screenshots/ports.png)

## Steam Deck (opcional)

1. En la Steam Deck, abrí [Deck Library](https://github.com/GonzaCass/deck-library/releases/latest) 2.0 o posterior, entrá en **Pasar desde la PC** y tocá **Generar código**.
2. En Deckstop, abrí **Steam Deck**, tocá **Buscar** y escribí el código.
3. Elegí los juegos y envialos.

Los dos equipos tienen que estar en la misma red, con las dos aplicaciones abiertas. En **Más opciones** podés mantener iguales las partidas de ambos. Si la misma partida cambió en los dos, Deckstop conserva las dos versiones hasta que elijas una. Para jugar en la Deck hace falta un emulador o un port compatible.

![Conexión opcional con una Steam Deck](docs/screenshots/devices.png)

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
