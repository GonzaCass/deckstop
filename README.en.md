# Deckstop

[Español](README.md) · [Download for Windows](https://github.com/GonzaCass/deckstop/releases/latest)

Deckstop brings your console games and PC ports together on Windows. It finds the ones you already have, opens them with their emulator, and helps with BIOS files and cover art.

**You do not need a Steam Deck.** If you have one, you can add it with [Deck Library](https://github.com/GonzaCass/deck-library) to send it games and saves over your home network. You can also add a [PS5 that runs homebrew](#ps5-optional).

The interface is in Spanish. This guide gives each name with its translation.

![Deckstop home with the games it found](docs/screenshots/home.png)

## Getting started

1. Download `Deckstop.exe` from [Releases](https://github.com/GonzaCass/deckstop/releases/latest) and open it on Windows x64. There is nothing to install, and it updates itself.
2. Choose the folder where you keep your games, however it is organized. Deckstop searches it and does not move or change any file.
3. Open **Mis juegos** (My games) and press **Jugar** (Play). If you see **Elegir emulador** (Choose emulator), press it to set the program that opens that console.

![Game library with console filters](docs/screenshots/library.png)

When Deckstop cannot tell which console a game belongs to, it asks you to choose.

The download includes no games, BIOS files or emulators. Use your own copies.

## Ports

**Conseguir ports** (Get ports) lists games adapted to run without an emulator, with filters for console and for Windows or Steam Deck. When you open a port you have, Deckstop reads its instructions and tells you if a file from the original game is missing.

![Ports with console and system filters](docs/screenshots/ports.png)

## Steam Deck (optional)

1. On the Steam Deck, open [Deck Library](https://github.com/GonzaCass/deck-library/releases/latest) 2.0 or later, go to **PC** (**Send from PC** before 2.6) and choose **Generate code**.
2. In Deckstop, open **Steam Deck**, press **Buscar** (Find) and enter the code.
3. Choose the games and send them.

Both devices must be on the same network with both apps open. **Más opciones** (More options) can keep the saves on both the same. If the same save changed on both, Deckstop keeps the two versions until you choose one. To play on the Deck you need a compatible emulator or port.

![Optional connection to a Steam Deck](docs/screenshots/devices.png)

## PS5 (optional)

For a PS5 that already runs homebrew and has an FTP server on port 2121. Open **PS5**, press **Buscar** (Find) and connect it.

- **Juegos** (Games): send your games, BIOS files, Switch keys and firmware from this PC or the Steam Deck to the emulator or port that uses them. Reading the ones on the Deck needs Deck Library 2.6 or later.
- **Catálogo** (Catalogue): install homebrew from [ProsperoStore](https://prosperostore.net) and `.elf` files from the list of Payload Manager. Every download is checked and nothing is replaced.
- **Homebrews**: see the version of each one, read what changed and update them with one button, one by one or all together. You can also go back to the earlier version, import a `.zip` and keep copies of their saves on this PC. **Ver copias** (See copies) can go back to one; the save on the PS5 is kept first.
- **Archivos `.elf`** (`.elf` files): update the ones of Payload Manager and go back to the earlier version. The ones that depend on the firmware are changed by hand.
- **Partidas por usuario** (Saves by user): keep copies of the saves of your PS5 and PS4 games on this PC, apart for each user of the console. The PS5 encrypts them, so they only work for the same console and the same user, and Deckstop cannot put them back yet.
- **Sitios de la PS5** (Pages of the PS5): open the pages that `.elf` files serve, such as the one of Payload Manager. They are remembered for the next time.
- **In the background:** you can keep using Deckstop while it copies or updates. The PS5 tasks run one at a time and stay minimized in a corner; click them to see their progress or cancel them. Updating a homebrew only sends the files that changed.

![PS5 section with its pages and emulators](docs/screenshots/ps5.png)

![Homebrew with its version and saves](docs/screenshots/ps5-homebrew.png)

![PS5 tasks in the background](docs/screenshots/ps5-background.png)

![What changed in a version, before updating](docs/screenshots/ps5-changes.png)

![Saves of each user of the PS5](docs/screenshots/ps5-saves.png)

![Homebrew catalogue for the PS5](docs/screenshots/ps5-catalog.png)

Deckstop does not unlock consoles. Files that depend on the firmware, such as kstuff or etaHEN, are not installed or updated from here.

The screenshots show a demo library and a demo PS5.

## Build from source

From this repository, run the following commands with Node.js 24 and npm on Windows.

```powershell
npm ci
npm test
npm run build
npm start
npm run package:portable
```

The portable executable is written to `release/Deckstop.exe`. See the [catalog sources](electron/catalog-data/LEEME.md), the [hardware photography credits](src/hardware-photos/credits.txt), and the [SoundVolumeCommandLine license](focus-native/audio/readme.txt). Focus Mode uses SoundVolumeCommandLine to switch audio output.
