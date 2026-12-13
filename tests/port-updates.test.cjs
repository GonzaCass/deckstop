const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Updates = require('../electron/port-updates.cjs');

test('startup checks installed ports once per repository and compares each local version separately', async () => {
 const calls = [];
 const checker = Updates.createChecker(async endpoint => {
  calls.push(endpoint);
  return { tag_name: 'v1.2.0' };
 });
 const windows = { repo: 'https://github.com/Player/Port', version: 'v1.1.0', launcherId: 'windows' };
 const linux = { repo: 'https://github.com/player/port', version: 'v1.2.0', downloads: [{}] };
 const gitlab = { repo: 'https://gitlab.com/player/other', version: '1.0.0', ready: true };
 await checker.refreshAll([windows, linux, gitlab, { repo: 'https://github.com/player/announcement' }]);
 assert.deepEqual(calls.sort(), [
  'https://api.github.com/repos/player/port/releases/latest',
  'https://gitlab.com/api/v4/projects/player%2Fother/releases/permalink/latest'
 ]);
 assert.equal(checker.cached(windows, { version: windows.version }).status, 'available');
 assert.equal(checker.cached(linux, { version: linux.version }).status, 'current');
 assert.equal(checker.cached(gitlab, { version: gitlab.version }).stable, false);
});

test('Orbitals detects an in-place game update, a sibling kit, and the independent Linux package', async t => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'todojuegos-port-'));
 t.after(() => fs.rmSync(root, { recursive: true, force: true }));
 const folder = path.join(root, 'ports', 'pc', 'orbitals-liftoff');
 const port = { folder, repo: 'https://github.com/Dimi-Sama/OrbitalsPCRecomp', version: 'v0.1.7.1' };
 const put = (file, body = '') => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
 };
 const kits = path.join(folder, 'versiones', 'windows', 'v0.1.7.1', 'programa');
 for (const version of ['0.1.7.1', '0.1.7.2', '0.1.7.99']) {
  const kit = path.join(kits, `OrbitalsPCRecomp-${version}`);
  put(path.join(kit, 'VERSION'), version);
  put(path.join(kit, 'Orbitals-Launcher.bat'));
  if (version !== '0.1.7.99') put(path.join(kit, 'launcher', '__main__.py'));
 }
 const install = path.join(kits, 'OrbitalsPCRecomp-0.1.7.1', 'games', 'Orbitals');
 const executable = path.join(install, 'Orbitals.exe');
 const profile = path.join(folder, 'datos', 'windows', 'launcher', 'launcher.json');
 put(profile, JSON.stringify({ install }));
 put(executable, '\x000.1.7.1 abcdef0\x00');
 assert.equal(Updates.local(root, port).runtime, '0.1.7.1');
 put(executable, '\x000.1.7.2 abcdef1\x00');
 const time = new Date(Date.now() - 10000);
 fs.utimesSync(executable, time, time);
 put(path.join(folder, 'versiones', 'linux', 'v0.1.7.1', 'OrbitalsPCRecomp-0.1.7.1-x86_64.AppImage'));
 assert.deepEqual(Updates.local(root, port), { orbitals: true, runtime: '0.1.7.2', kit: '0.1.7.2', linux: '0.1.7.1' });

 const checker = Updates.createChecker(async () => ({
  tag_name: 'v0.1.7.2', assets: ['OrbitalsPCRecomp-0.1.7.2-windows-x64.zip',
   'OrbitalsPCRecomp-0.1.7.2-linux-x64.tar.gz', 'SHA256SUMS.txt'].map(name => ({ name }))
 }));
 const response = await checker.check(root, port);
 assert.equal(response.status, 'current');
 assert.equal(response.kitStatus, 'current');
 assert.equal(response.linuxStatus, 'available');

 const launcher = path.join(folder, 'Configurar_Windows.cmd');
 const original = ['@echo off', 'setlocal', 'for %%D in ("%~dp0datos\\windows\\launcher") do set "ORBITALS_PROFILE=%%~fD"',
  'call "%~dp0versiones\\windows\\v0.1.7.1\\programa\\OrbitalsPCRecomp-0.1.7.1\\Orbitals-Launcher.bat" --data-dir "%ORBITALS_PROFILE%"',
  'exit /b %errorlevel%', ''].join('\r\n');
 put(launcher, original);
 assert.equal(Updates.syncOrbitalsLauncher(root, port, launcher), true);
 assert.equal(fs.readFileSync(launcher, 'utf8'), original.replace('OrbitalsPCRecomp-0.1.7.1', 'OrbitalsPCRecomp-0.1.7.2'));
 assert.deepEqual(JSON.parse(fs.readFileSync(profile)), { install });
 put(launcher, 'echo personal');
 assert.equal(Updates.syncOrbitalsLauncher(root, port, launcher), false);
 assert.equal(fs.readFileSync(launcher, 'utf8'), 'echo personal');
});
