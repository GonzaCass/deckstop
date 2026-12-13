# Deckstop

[Español](README.md) · [Download for Windows](https://github.com/GonzaCass/deckstop/releases/latest)

Deckstop is a Windows library manager for console games and PC ports. Set up emulators, manage BIOS files and cover art, and send games to a Steam Deck over your local network.

![Console game library with platform filters](docs/screenshots/library.png)

## Getting started

1. Download `Deckstop.exe` from [Releases](https://github.com/GonzaCass/deckstop/releases/latest) and open it on Windows x64.
2. Choose a new folder or an existing game library. Deckstop indexes the collection in SQLite and keeps the game paths.
3. Under **Herramientas → Emuladores** (Tools → Emulators), assign an emulator to each console. **Ports** can be filtered by original console and operating system.

The download contains the library manager. Use your own game files and check the requirements for each port or emulator.

## Steam Deck

Open **Sync → Generate code** in the [Deck Library integration branch](https://github.com/GonzaCass/deck-library/tree/deckstop-lan-sync). In Deckstop, open **Steam Deck → Vincular Steam Deck** (Pair Steam Deck) and enter the address and code. Keep both apps open on the same local network to transfer files or sync saves.

Choose **Enviar a Steam Deck** (Send to Steam Deck) in a game or port. You can remember the destination and link the save folders on both devices. For a shared emulator folder, choose the mode that matches saves to the ROM filename. If a file changed on both devices, Deckstop keeps both versions until you choose which one to use. Game compatibility depends on the format and the emulator or port installed on the Deck.

![Device panel with separate sections for this PC and Steam Deck](docs/screenshots/devices.png)

## Ports

Browse installed ports in a grid or on a shelf. Explore Quiver and PortIntegration or browse projects from Awesome Decomp Games under **Decompilaciones** (Decompilations).

![Port grid with original console and operating system filters](docs/screenshots/ports.png)

The screenshots show a demo library in the Spanish interface.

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
