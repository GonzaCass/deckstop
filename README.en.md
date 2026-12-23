# Deckstop

[Español](README.md) · [Download for Windows](https://github.com/GonzaCass/deckstop/releases/latest)

Deckstop brings your console games and PC ports together on Windows. It finds the ones you already have, opens them with their emulator, and helps with BIOS files and cover art.

**You do not need a Steam Deck.** If you have one, you can add it with [Deck Library](https://github.com/GonzaCass/deck-library) to send it games and saves over your home network.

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

1. On the Steam Deck, open [Deck Library](https://github.com/GonzaCass/deck-library/releases/latest) 2.0 or later, go to **Send from PC** and choose **Generate code**.
2. In Deckstop, open **Steam Deck**, press **Buscar** (Find) and enter the code.
3. Choose the games and send them.

Both devices must be on the same network with both apps open. **Más opciones** (More options) can keep the saves on both the same. If the same save changed on both, Deckstop keeps the two versions until you choose one. To play on the Deck you need a compatible emulator or port.

![Optional connection to a Steam Deck](docs/screenshots/devices.png)

The screenshots show a demo library.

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
