# Deckstop

[English](README.en.md) · [Descargar para Windows](https://github.com/GonzaCass/deckstop/releases/latest)

Deckstop reúne tus juegos de consola y ports en Windows. Encuentra los que ya tenés, los abre con su emulador y te ayuda con las BIOS y las portadas.

**No hace falta una Steam Deck.** Si tenés una, podés sumarla con [Deck Library](https://github.com/GonzaCass/deck-library) para pasarle juegos y partidas por la red de tu casa. También podés sumar una [PS5 que abra homebrews](#ps5-opcional).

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

1. En la Steam Deck, abrí [Deck Library](https://github.com/GonzaCass/deck-library/releases/latest) 2.0 o posterior, entrá en **PC** (**Pasar desde la PC** en las versiones anteriores a la 2.6) y tocá **Generar código**.
2. En Deckstop, abrí **Steam Deck**, tocá **Buscar** y escribí el código.
3. Elegí los juegos y envialos.

Los dos equipos tienen que estar en la misma red, con las dos aplicaciones abiertas. En **Más opciones** podés mantener iguales las partidas de ambos. Si la misma partida cambió en los dos, Deckstop conserva las dos versiones hasta que elijas una. Para jugar en la Deck hace falta un emulador o un port compatible.

![Conexión opcional con una Steam Deck](docs/screenshots/devices.png)

## PS5 (opcional)

Para una PS5 que ya abre homebrews y tiene un servidor FTP en el puerto 2121. Abrí **PS5**, tocá **Buscar** y conectala.

- **Juegos:** pasá tus juegos, BIOS, claves y firmware de Switch desde esta PC o desde la Steam Deck al emulador o port que los usa. Para leer los de la Deck hace falta Deck Library 2.6 o posterior.
- **Catálogo:** instalá homebrews de [ProsperoStore](https://prosperostore.net) y archivos `.elf` de la lista de Payload Manager. Cada descarga se comprueba y no se reemplaza nada.
- **Homebrews:** mirá qué versión tiene cada uno, leé los cambios y actualizalos con un botón, de a uno o todos juntos. También podés volver a la versión anterior, importar un `.zip` y guardar copias de sus partidas en esta PC. Desde **Ver copias** podés volver a una; antes se guarda la que tiene la PS5.
- **Archivos `.elf`:** actualizá los de Payload Manager y volvé a la versión anterior. Los que dependen del firmware se cambian a mano.
- **Partidas por usuario:** guardá en esta PC copias de las partidas de tus juegos de PS5 y PS4, separadas por usuario de la consola. La PS5 las cifra, así que solo sirven para la misma consola y el mismo usuario, y Deckstop todavía no las devuelve.
- **Sitios de la PS5:** abrí las páginas que levantan los `.elf`, como la de Payload Manager. Quedan guardadas para la próxima vez.
- **En segundo plano:** podés seguir usando Deckstop mientras copia o actualiza. Las tareas de la PS5 van de a una y quedan minimizadas en una esquina; tocalas para ver el avance o cancelarlas. Al actualizar un homebrew solo se envían los archivos que cambiaron.

![Sección PS5 con sus sitios y emuladores](docs/screenshots/ps5.png)

![Homebrews con su versión y sus partidas](docs/screenshots/ps5-homebrew.png)

![Tareas de la PS5 en segundo plano](docs/screenshots/ps5-background.png)

![Los cambios de una versión antes de actualizar](docs/screenshots/ps5-changes.png)

![Partidas de cada usuario de la PS5](docs/screenshots/ps5-saves.png)

![Catálogo de homebrews para la PS5](docs/screenshots/ps5-catalog.png)

Deckstop no desbloquea consolas. Los archivos que dependen del firmware, como kstuff o etaHEN, no se instalan ni se actualizan desde acá.

Las capturas usan una biblioteca y una PS5 de demostración.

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
