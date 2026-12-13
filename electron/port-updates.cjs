const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const S = require('./shared.cjs');
const Community = require('./community.cjs');

const orbitalsRepo = 'dimi-sama/orbitalspcrecomp';
const numeric = /^v?(\d+(?:\.\d+){1,3})$/i;
const orbitalsVersion = /^\d+\.\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.]+)?$/;
const runtimeMarker = /(?<![\w.])(\d+\.\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.]+)?) ([0-9a-f]{7,40}(?:-modified)?|unknown)\x00/;
const runtimeCache = new Map();

function compareVersions(a, b) {
 if (!a || !b) return null;
 const normalize = v => v.toLowerCase().replace(/^v(?=\d)/, '');
 if (normalize(a) === normalize(b)) return 0;
 const left = normalize(a).match(numeric), right = normalize(b).match(numeric);
 if (!left || !right) return null;
 const x = left[1].split('.').map(Number), y = right[1].split('.').map(Number);
 for (let i = 0; i < Math.max(x.length, y.length); i++) {
  const difference = (x[i] || 0) - (y[i] || 0);
  if (difference) return Math.sign(difference);
 }
 return 0;
}

function isOrbitals(port) {
 return Community.githubRepo(port.repo)?.toLowerCase() === orbitalsRepo &&
  path.basename(port.folder).toLowerCase() === 'orbitals-liftoff';
}

function list(root, folder) {
 try { return fs.readdirSync(S.safePath(root, folder), { withFileTypes: true }); }
 catch { return []; }
}

function file(root, filename) {
 try { return fs.statSync(S.safePath(root, filename), { throwIfNoEntry: false }); }
 catch { return null; }
}

function readSmall(root, filename) {
 const stat = file(root, filename);
 if (!stat?.isFile() || stat.size > 1024 ** 2) return '';
 try { return fs.readFileSync(filename, 'utf8'); } catch { return ''; }
}

function runtimeVersion(root, executable) {
 const stat = file(root, executable);
 if (!stat?.isFile() || stat.size > 64 * 1024 ** 2) return null;
 const key = `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.ino}`;
 const cached = runtimeCache.get(executable);
 if (cached?.key === key) return cached.version;
 try {
  const version = fs.readFileSync(executable).toString('latin1').match(runtimeMarker)?.[1] || null;
  if (runtimeCache.size >= 32) runtimeCache.clear();
  runtimeCache.set(executable, { key, version });
  return version;
 } catch { return null; }
}

function newest(best, candidate) {
 return !best || compareVersions(candidate.version, best.version) === 1 ? candidate : best;
}

function orbitalsLocal(root, port) {
 const folder = port.folder;
 let kit = null, linux = null, runtime = null;
 const base = path.join(folder, 'versiones');
 for (const versionDir of list(root, path.join(base, 'windows'))) {
  if (!versionDir.isDirectory() || !orbitalsVersion.test(versionDir.name.replace(/^v/, ''))) continue;
  const programs = path.join(base, 'windows', versionDir.name, 'programa');
  for (const child of list(root, programs)) {
   if (!child.isDirectory() || !child.name.startsWith('OrbitalsPCRecomp-')) continue;
   const version = child.name.slice('OrbitalsPCRecomp-'.length);
   if (!orbitalsVersion.test(version)) continue;
   const directory = path.join(programs, child.name);
   if (readSmall(root, path.join(directory, 'VERSION')).trim() !== version) continue;
   const launcher = path.join(directory, 'Orbitals-Launcher.bat');
   if (file(root, launcher)?.isFile() && file(root, path.join(directory, 'launcher', '__main__.py'))?.isFile()) {
    kit = newest(kit, { version, launcher });
   }
  }
 }
 for (const versionDir of list(root, path.join(base, 'linux'))) {
  const version = versionDir.name.replace(/^v/, '');
  if (!versionDir.isDirectory() || !orbitalsVersion.test(version)) continue;
  const directory = path.join(base, 'linux', versionDir.name);
  const packages = [`OrbitalsPCRecomp-${version}-x86_64.AppImage`, `OrbitalsPCRecomp-${version}-linux-x64.tar.gz`];
  if (packages.some(name => file(root, path.join(directory, name))?.isFile())) linux = newest(linux, { version });
 }
 try {
  const profile = JSON.parse(readSmall(root, path.join(folder, 'datos', 'windows', 'launcher', 'launcher.json')));
  if (typeof profile.install === 'string' && path.isAbsolute(profile.install) && S.inside(folder, profile.install)) {
   runtime = runtimeVersion(root, path.join(profile.install, 'Orbitals.exe'));
  }
 } catch { /* The launcher has not prepared a readable profile. */ }
 return { kit, linux: linux?.version || null, runtime };
}

function local(root, port) {
 if (!isOrbitals(port)) {
  const windows = !port.platforms?.length || port.platforms.includes('windows');
  const version = port.installations
   ? port.installations.windows?.version
   : port.downloads?.find(asset=>asset.os==='windows')?.version || port.version;
  return { orbitals: false, windows, version: windows ? version || null : null };
 }
 const { kit, linux, runtime } = orbitalsLocal(root, port);
 return { orbitals: true, runtime, kit: kit?.version || null, linux };
}

function wrapper(launcher) {
 return ['@echo off', 'setlocal', 'for %%D in ("%~dp0datos\\windows\\launcher") do set "ORBITALS_PROFILE=%%~fD"',
  `call "%~dp0${launcher}" --data-dir "%ORBITALS_PROFILE%"`, 'exit /b %errorlevel%', ''].join('\r\n');
}

function syncOrbitalsLauncher(root, port, launcher) {
 if (!isOrbitals(port) || !launcher) return false;
 const managed = path.join(port.folder, 'Configurar_Windows.cmd');
 if (managed.toLowerCase() !== path.resolve(launcher).toLowerCase()) return false;
 const original = readSmall(root, managed).replace(/\r?\n/g, '\r\n');
 const previous = original.match(/%~dp0(versiones\\windows\\v?[\w.-]+\\programa\\OrbitalsPCRecomp-[\w.-]+\\Orbitals-Launcher\.bat)/)?.[1];
 if (!previous || original.trimEnd() !== wrapper(previous).trimEnd()) return false;
 const { kit } = orbitalsLocal(root, port);
 if (!kit) return false;
 const previousVersion = /OrbitalsPCRecomp-([\w.-]+)\\/.exec(previous)?.[1];
 const currentLauncher = path.join(port.folder, previous);
 if (file(root, currentLauncher)?.isFile() && compareVersions(kit.version, previousVersion) !== 1) return true;
 const updated = wrapper(path.relative(port.folder, kit.launcher).split(path.sep).join('\\'));
 const temporary = S.safePath(root, `${managed}.${randomUUID()}.tmp`, { write: true });
 fs.writeFileSync(temporary, updated, { flag: 'wx' });
 try { fs.renameSync(temporary, S.safePath(root, managed, { write: true })); }
 finally { fs.rmSync(temporary, { force: true }); }
 return true;
}

function releaseState(latest, installed) {
 const order = compareVersions(latest, installed);
 return order === null ? 'unknown' : order > 0 ? 'available' : 'current';
}

function releaseSource(repo) {
 const github = Community.githubRepo(repo);
 if (github) return {
  endpoint: `https://api.github.com/repos/${github.toLowerCase()}/releases/latest`,
  url: `https://github.com/${github}/releases`, stable: true
 };
 const gitlab = /^https:\/\/gitlab\.com\/([a-z0-9_.-]+(?:\/[a-z0-9_.-]+)+)\/?$/i.exec(repo || '')?.[1]?.replace(/\.git$/i, '');
 if (!gitlab || gitlab.split('/').some(segment => segment === '.' || segment === '..' || segment === '-')) return null;
 return {
  endpoint: `https://gitlab.com/api/v4/projects/${encodeURIComponent(gitlab)}/releases/permalink/latest`,
  url: `https://gitlab.com/${gitlab}/-/releases`, stable: false
 };
}

async function loadRelease(source, readRemote) {
 try {
  const release = await readRemote(source.endpoint, { max: 2 * 1024 ** 2, timeout: 8000 });
  const latest = release.tag_name;
  if (typeof latest !== 'string' || !latest || latest.length > 100) throw Error('La publicación no tiene una etiqueta válida.');
  const assets = Array.isArray(release.assets) ? release.assets.map(asset => asset?.name) : [];
  return { latest, assets, stable: source.stable };
 } catch (error) {
  return { status: 'unavailable', error: error.message };
 }
}

function assessRelease({ latest, assets, stable, ...failure }, url, installed) {
 if (!latest) return { ...failure, url };
 if (!installed.orbitals) return { latest, url, stable, status: releaseState(latest, installed.version) };
 const tag = latest.replace(/^v/i, '');
 const windows = assets.includes(`OrbitalsPCRecomp-${tag}-windows-x64.zip`) && assets.includes('SHA256SUMS.txt');
 const linux = assets.includes(`OrbitalsPCRecomp-${tag}-x86_64.AppImage`) || assets.includes(`OrbitalsPCRecomp-${tag}-linux-x64.tar.gz`);
 return { latest, url, stable, status: releaseState(latest, installed.runtime),
  kitStatus: windows ? releaseState(latest, installed.kit) : 'unknown',
  linuxStatus: linux ? releaseState(latest, installed.linux) : 'unknown' };
}

function createChecker(readRemote = Community.readRemote) {
 const releases = new Map();
 const pending = new Map();

 function load(source) {
  if (!pending.has(source.endpoint)) {
   pending.set(source.endpoint, loadRelease(source, readRemote).then(release => {
    releases.set(source.endpoint, release);
    return release;
   }).finally(() => pending.delete(source.endpoint)));
  }
  return pending.get(source.endpoint);
 }

 return {
  cached(port, installed) {
   const source = releaseSource(port.repo);
   const release = source && releases.get(source.endpoint);
   return release ? assessRelease(release, source.url, installed) : null;
  },
  async check(root, port) {
   const source = releaseSource(port.repo);
   if (!source) return { status: 'unsupported' };
   return assessRelease(await load(source), source.url, local(root, port));
  },
  async refreshAll(ports, active = () => true) {
   const sources = new Map();
   for (const port of ports) {
    if (!(port.ready || port.launcherId || port.downloads?.length)) continue;
    const source = releaseSource(port.repo);
    if (source) sources.set(source.endpoint, source);
   }
   const queue = sources.values();
   await Promise.all(Array.from({ length: 4 }, async () => {
    while (active()) {
     const { done, value: source } = queue.next();
     if (done) break;
     if (!releases.has(source.endpoint)) await load(source);
    }
   }));
  }
 };
}

function windowsUpdateAvailable(release) {
 return release?.status==='available' || release?.kitStatus==='available';
}

module.exports = { isOrbitals, local, createChecker, syncOrbitalsLauncher, compareVersions, windowsUpdateAvailable };
