/**
 * Unified mirror sync engine between Deckstop (Windows) and Deck Library (SteamOS).
 * Enforces OS compatibility (never sends .exe/.dll Windows emulator binaries to Linux)
 * and strict target disk-space pre-flight validation before transferring data.
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pipeline } = require('node:stream/promises');
const { ZipFile } = require('yazl');
const S = require('./shared.cjs');
const Deck = require('./deck-lan.cjs');

const MAX_BUNDLE_BYTES = 16 * 1024 ** 3;
const MAX_BUNDLE_ENTRIES = 25000;

const WINDOWS_ONLY_EXTS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.msi', '.msp', '.ps1', '.psm1',
  '.lnk', '.vbs', '.vbe', '.wsf', '.com', '.sys', '.scr', '.ocx',
  '.cab', '.reg', '.pdb', '.lib', '.exp', '.cpl', '.drv',
]);

const EMULATOR_CONFIG_EXTS = new Set([
  '.ini', '.cfg', '.conf', '.json', '.toml', '.yaml', '.yml', '.xml',
  '.txt', '.md', '.cht', '.pnach', '.glsl', '.slang', '.glslp', '.slangp',
  '.pal', '.opt', '.rmp', '.lpl', '.srm', '.sav', '.mcr', '.mcd', '.gci',
  '.ps2', '.mem', '.dsv', '.png', '.jpg', '.webp', '.svg',
]);

const MIRROR_CATEGORIES = [
  {
    id: 'sync',
    label: 'Carpeta Sync',
    folder: 'sync',
    description: 'Carpeta espejo dedicada (sync/) con subcarpetas idénticas en PC y Steam Deck.',
    defaultEnabled: true,
    osPolicy: 'filter_win_bins',
  },
  {
    id: 'partidas',
    label: 'Partidas guardadas (Saves)',
    folder: 'partidas',
    description: 'Guardados de juegos y emuladores. Va directo a EmuDeck/saves si está instalado.',
    defaultEnabled: true,
    osPolicy: 'filter_win_bins',
  },
  {
    id: 'bios',
    label: 'BIOS locales',
    folder: 'bios',
    description: 'Tus volcados locales de BIOS verificados hacia EmuDeck/bios o DeckLibrary/bios.',
    defaultEnabled: true,
    osPolicy: 'filter_win_bins',
  },
  {
    id: 'roms',
    label: 'Juegos / ROMs',
    folder: 'roms',
    description: 'ROMs e ISOs por consola. Va directo a EmuDeck/roms cuando está detectado.',
    defaultEnabled: false,
    osPolicy: 'filter_win_bins',
  },
  {
    id: 'ports',
    label: 'Ports compatibles (Linux)',
    folder: 'ports',
    description: 'Solo archivos portables y builds Linux; excluye automáticamente .exe/.dll de Windows.',
    defaultEnabled: false,
    osPolicy: 'linux_ports_only',
  },
  {
    id: 'configuraciones',
    label: 'Configuraciones y perfiles',
    folder: 'configuraciones',
    description: 'Ajustes y perfiles portables (excluye la base SQLite interna de Deckstop).',
    defaultEnabled: true,
    osPolicy: 'filter_win_bins',
  },
  {
    id: 'emuladores',
    label: 'Emuladores (solo configs · respeta SO)',
    folder: 'emuladores',
    description: 'Respeta SteamOS: bloquea todos los .exe/.dll de Windows y envía solo configs/shaders portables.',
    defaultEnabled: false,
    osPolicy: 'emulator_configs_only',
  },
  {
    id: 'texturas',
    label: 'Texturas HD y Mods',
    folder: 'texturas',
    description: 'Packs de texturas HD hacia EmuDeck/texturepacks o DeckLibrary/texturas.',
    defaultEnabled: false,
    osPolicy: 'filter_win_bins',
  },
  {
    id: 'themes',
    label: 'Temas y ES-DE',
    folder: 'themes',
    description: 'Temas y recursos para EmulationStation Desktop Edition (ES-DE).',
    defaultEnabled: false,
    osPolicy: 'filter_win_bins',
  },
];

const CATEGORY_MAP = Object.fromEntries(MIRROR_CATEGORIES.map((c) => [c.id, c]));

function isOsIncompatibleForLinux(relPosix, policy = 'filter_win_bins') {
  const low = relPosix.toLowerCase();
  const ext = path.posix.extname(low);
  const parts = low.split('/').filter(Boolean);
  if (WINDOWS_ONLY_EXTS.has(ext)) return true;
  if (policy === 'linux_ports_only') {
    if (parts.some((p) => ['windows', 'win64', 'win32', 'x64-windows'].includes(p))) return true;
  }
  if (policy === 'emulator_configs_only') {
    if (ext && !EMULATOR_CONFIG_EXTS.has(ext)) return true;
  }
  return false;
}

function localDiskSpace(root) {
  try {
    const stats = fs.statfsSync(root);
    const total = Number(stats.blocks) * Number(stats.bsize);
    const free = Number(stats.bavail) * Number(stats.bsize);
    return { total, free, used: Math.max(0, total - free) };
  } catch {
    return { total: 0, free: 0, used: 0 };
  }
}

async function scanDirectory(core, rootDir, osPolicy, { collectFiles = false, maxFiles = MAX_BUNDLE_ENTRIES } = {}) {
  const protect = core.settings().protectedPaths || [];
  const stateDir = path.resolve(core.stateDir);
  const resolvedRoot = path.resolve(rootDir);
  const exists = await fsp.stat(resolvedRoot).then((s) => s.isDirectory()).catch(() => false);
  if (!exists) {
    return { exists: false, files: 0, bytes: 0, skippedOs: 0, skippedProtected: 0, entries: [], truncated: false };
  }

  let files = 0;
  let bytes = 0;
  let skippedOs = 0;
  let skippedProtected = 0;
  let truncated = false;
  const entries = [];

  async function walk(dir, parent = '', depth = 0) {
    if (depth > 16 || truncated) return;
    let list;
    try {
      list = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of list) {
      if (item.name.startsWith('.') || item.isSymbolicLink()) continue;
      const full = path.join(dir, item.name);
      const rel = parent ? `${parent}/${item.name}` : item.name;
      // Never sync Deckstop's internal SQLite state directory
      if (full === stateDir || S.inside(stateDir, full)) {
        skippedProtected++;
        continue;
      }
      if (S.protectedPath(full, protect, core.root)) {
        skippedProtected++;
        continue;
      }
      if (item.isDirectory()) {
        // Also skip legacy TodoJuegos sqlite folder inside configuraciones
        if (depth === 0 && ['deckstop', 'todojuegos'].includes(item.name.toLowerCase()) && path.basename(resolvedRoot).toLowerCase() === 'configuraciones') {
          skippedProtected++;
          continue;
        }
        await walk(full, rel, depth + 1);
      } else if (item.isFile()) {
        if (rel.length > 240 || /[\u0000-\u001f\\:]/.test(rel)) {
          skippedOs++;
          continue;
        }
        if (isOsIncompatibleForLinux(rel, osPolicy)) {
          skippedOs++;
          continue;
        }
        let st;
        try {
          st = await fsp.lstat(full);
        } catch {
          continue;
        }
        if (!st.isFile()) continue;
        files++;
        bytes += st.size;
        if (collectFiles) {
          entries.push({ rel, full, size: st.size, mtime: st.mtime });
        }
        if (files >= maxFiles) {
          truncated = true;
          return;
        }
      }
    }
  }

  await walk(resolvedRoot);
  return { exists: true, files, bytes, skippedOs, skippedProtected, entries, truncated };
}

async function localMirrorOverview(core) {
  const categories = [];
  for (const cat of MIRROR_CATEGORIES) {
    const dir = path.join(core.root, cat.folder);
    const stats = await scanDirectory(core, dir, cat.osPolicy, { collectFiles: false, maxFiles: 12000 });
    categories.push({
      ...cat,
      path: dir,
      exists: stats.exists,
      files: stats.files,
      bytes: stats.bytes,
      skippedOs: stats.skippedOs,
      truncated: stats.truncated,
    });
  }
  return {
    root: core.root,
    syncRoot: path.join(core.root, 'sync'),
    disk: localDiskSpace(core.root),
    categories,
  };
}

async function planMirrorSync(core, target, options = {}, signal) {
  const mode = options.mode === 'advanced' ? 'advanced' : 'easy';
  const conflictPolicy = ['newer', 'skip', 'overwrite'].includes(options.conflictPolicy) ? options.conflictPolicy : 'newer';
  const planItems = [];

  if (mode === 'advanced') {
    const srcFolder = path.resolve(String(options.sourcePath || ''));
    if (!srcFolder || srcFolder === path.parse(srcFolder).root || srcFolder === path.resolve(os.homedir())) {
      throw Error('Elegí una carpeta local específica para enviar.');
    }
    const osPolicy = ['filter_win_bins', 'linux_ports_only', 'emulator_configs_only'].includes(options.osPolicy)
      ? options.osPolicy
      : 'filter_win_bins';
    const scan = await scanDirectory(core, srcFolder, osPolicy, { collectFiles: false });
    if (!scan.exists) throw Error('La carpeta de origen no existe.');
    if (!scan.files) throw Error('No hay archivos compatibles con Linux/SteamOS en la carpeta elegida.');
    planItems.push({
      category: 'custom',
      label: path.basename(srcFolder),
      mode: 'advanced',
      sourcePath: srcFolder,
      destRoot: String(options.destRoot || 'sync'),
      destPath: String(options.destPath || ''),
      osPolicy,
      files: scan.files,
      bytes: scan.bytes,
      skippedOs: scan.skippedOs,
    });
  } else {
    const selected = Array.isArray(options.categories) ? options.categories : [];
    const unique = [...new Set(selected)].filter((id) => Object.hasOwn(CATEGORY_MAP, id));
    if (!unique.length) throw Error('Marcá al menos una categoría para sincronizar.');
    for (const id of unique) {
      const cat = CATEGORY_MAP[id];
      const srcDir = path.join(core.root, cat.folder);
      const scan = await scanDirectory(core, srcDir, cat.osPolicy, { collectFiles: false });
      planItems.push({
        category: id,
        label: cat.label,
        mode: 'easy',
        sourcePath: srcDir,
        osPolicy: cat.osPolicy,
        files: scan.files,
        bytes: scan.bytes,
        skippedOs: scan.skippedOs,
      });
    }
  }

  const nonEmpty = planItems.filter((item) => item.files > 0);
  const totalBytes = planItems.reduce((sum, item) => sum + item.bytes, 0);
  const totalFiles = planItems.reduce((sum, item) => sum + item.files, 0);
  const totalSkippedOs = planItems.reduce((sum, item) => sum + item.skippedOs, 0);

  let remote = { ok: true, canProceed: true, reason: '', items: [], volumes: [] };
  if (target) {
    remote = await Deck.exchange(
      target,
      'sync-plan',
      {
        conflictPolicy,
        items: planItems.map((it) => ({
          category: it.category,
          mode: it.mode,
          destRoot: it.destRoot,
          destPath: it.destPath,
          osPolicy: it.osPolicy,
          bytes: it.bytes,
          files: it.files,
        })),
      },
      signal || AbortSignal.timeout(20000)
    );
  }

  const mergedItems = planItems.map((localItem, idx) => ({
    ...localItem,
    destination: remote.items?.[idx]?.destination || '',
    origin: remote.items?.[idx]?.origin || '',
    volumeId: remote.items?.[idx]?.volume_id || '',
  }));

  return {
    mode,
    conflictPolicy,
    canProceed: Boolean(remote.canProceed) && nonEmpty.length > 0,
    reason: nonEmpty.length === 0 ? 'Las categorías seleccionadas no tienen archivos compatibles para enviar.' : remote.reason || '',
    items: mergedItems,
    volumes: remote.volumes || [],
    totalBytes,
    totalFiles,
    totalSkippedOs,
  };
}

async function bundleAndUploadItem(core, target, item, conflictPolicy, signal, onBytes) {
  const scan = await scanDirectory(core, item.sourcePath, item.osPolicy, { collectFiles: true });
  if (!scan.files) {
    return { category: item.category, copied: 0, skippedExisting: 0, skippedOs: scan.skippedOs, bytes: 0, destination: item.destination };
  }
  if (scan.bytes > MAX_BUNDLE_BYTES) {
    throw Error(`${item.label} supera el límite de 16 GiB por envío. Usá Modo Avanzado para enviar subcarpetas por consola.`);
  }

  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'deckstop-sync-'));
  const archive = path.join(tempDir, 'bundle.zip');
  try {
    const zip = new ZipFile();
    zip.on('error', (err) => zip.outputStream.destroy(err));
    const writing = pipeline(zip.outputStream, fs.createWriteStream(archive, { flags: 'wx' }), { signal });
    try {
      for (const entry of scan.entries) {
        zip.addReadStreamLazy(
          entry.rel,
          { size: entry.size, mtime: entry.mtime, compress: false },
          (cb) => {
            try {
              cb(null, fs.createReadStream(entry.full, { signal }));
            } catch (err) {
              cb(err);
            }
          }
        );
      }
      zip.end();
      await writing;
    } catch (err) {
      zip.outputStream.destroy(err);
      await writing.catch(() => {});
      throw err;
    }

    const zipSize = (await fsp.stat(archive)).size;
    const meta = {
      category: item.category,
      mode: item.mode,
      destRoot: item.destRoot || '',
      destPath: item.destPath || '',
      osPolicy: item.osPolicy,
      conflictPolicy,
      totalBytes: scan.bytes,
    };
    const res = await Deck.uploadSyncBundle(target, meta, archive, zipSize, signal, onBytes);
    return {
      ...res,
      skippedOs: (res.skippedOs || 0) + scan.skippedOs,
    };
  } finally {
    await fsp.unlink(archive).catch(() => {});
    await fsp.rmdir(tempDir).catch(() => {});
  }
}

async function executeMirrorSync(core, target, options, report, signal) {
  const plan = await planMirrorSync(core, target, options, signal);
  if (!plan.canProceed) {
    throw Error(plan.reason || 'No se puede iniciar la sincronización por espacio insuficiente o selección vacía.');
  }

  const results = [];
  let doneBefore = 0;
  const grandTotal = Math.max(1, plan.totalBytes);

  for (const item of plan.items) {
    signal?.throwIfAborted();
    if (!item.files) continue;
    report?.({ phase: 'sync', category: item.category, label: item.label, done: doneBefore, total: grandTotal });
    const res = await bundleAndUploadItem(
      core,
      target,
      item,
      plan.conflictPolicy,
      signal,
      (bytesSent) => report?.({ phase: 'sync', category: item.category, label: item.label, done: Math.min(grandTotal, doneBefore + bytesSent), total: grandTotal })
    );
    doneBefore += item.bytes;
    results.push({ label: item.label, ...res });
  }

  report?.({ phase: 'done', done: grandTotal, total: grandTotal });
  return {
    ok: true,
    results,
    copied: results.reduce((s, r) => s + (r.copied || 0), 0),
    skippedExisting: results.reduce((s, r) => s + (r.skippedExisting || 0), 0),
    skippedOs: results.reduce((s, r) => s + (r.skippedOs || 0), 0),
    bytes: results.reduce((s, r) => s + (r.bytes || 0), 0),
  };
}

module.exports = {
  MIRROR_CATEGORIES,
  localMirrorOverview,
  planMirrorSync,
  executeMirrorSync,
  isOsIncompatibleForLinux,
};
