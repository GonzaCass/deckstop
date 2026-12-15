const test = require('node:test');
const assert = require('node:assert/strict');
const MirrorSync = require('../electron/deck-mirror-sync.cjs');

test('OS guard blocks Windows executables and DLLs for Linux/SteamOS targets', () => {
  assert.equal(MirrorSync.isOsIncompatibleForLinux('pcsx2/pcsx2-qt.exe', 'filter_win_bins'), true);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('pcsx2/SDL2.dll', 'filter_win_bins'), true);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('launch.bat', 'filter_win_bins'), true);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('pcsx2/PCSX2.ini', 'filter_win_bins'), false);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('ps2/GranTurismo4.chd', 'filter_win_bins'), false);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('port/windows/game.bin', 'linux_ports_only'), true);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('port/linux/game.AppImage', 'linux_ports_only'), false);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('emu/retroarch.cfg', 'emulator_configs_only'), true === false);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('emu/retroarch.exe', 'emulator_configs_only'), true);
  assert.equal(MirrorSync.isOsIncompatibleForLinux('emu/core.so', 'emulator_configs_only'), true);
});
