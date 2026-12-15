import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Upload,
} from 'lucide-react';
import { api } from './api';
import type { DeckDevice } from './DeckLink';

interface LocalMirrorCategory {
  id: string;
  label: string;
  folder: string;
  description: string;
  defaultEnabled: boolean;
  osPolicy: string;
  path: string;
  exists: boolean;
  files: number;
  bytes: number;
  skippedOs: number;
  truncated: boolean;
}

interface LocalMirrorOverview {
  root: string;
  syncRoot: string;
  disk: { total: number; free: number; used: number };
  categories: LocalMirrorCategory[];
}

interface SyncPlanVolume {
  id: string;
  mount: string;
  free_bytes: number;
  total_bytes: number;
  reserve_bytes: number;
  usable_bytes: number;
  required_bytes: number;
  remaining_after_bytes: number;
  shortfall_bytes: number;
  fits: boolean;
  categories: string[];
}

interface SyncPlanItem {
  category: string;
  label: string;
  mode: string;
  sourcePath: string;
  destination: string;
  origin: string;
  files: number;
  bytes: number;
  skippedOs: number;
}

interface SyncPlanResult {
  mode: 'easy' | 'advanced';
  conflictPolicy: 'newer' | 'skip' | 'overwrite';
  canProceed: boolean;
  reason: string;
  items: SyncPlanItem[];
  volumes: SyncPlanVolume[];
  totalBytes: number;
  totalFiles: number;
  totalSkippedOs: number;
}

interface SyncRunResult {
  ok: boolean;
  copied: number;
  skippedExisting: number;
  skippedOs: number;
  bytes: number;
}

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(i >= 3 ? 2 : 1)} ${units[i]}`;
}

export function DeckMirrorSync({ device, onRefresh }: { device: DeckDevice; onRefresh: () => void }) {
  const [mode, setMode] = useState<'easy' | 'advanced'>('easy');
  const [overview, setOverview] = useState<LocalMirrorOverview | null>(null);
  const [selected, setSelected] = useState<string[]>(['sync', 'partidas', 'bios', 'configuraciones']);
  const [conflictPolicy, setConflictPolicy] = useState<'newer' | 'skip' | 'overwrite'>('newer');
  const [advSource, setAdvSource] = useState('');
  const [advRoot, setAdvRoot] = useState('sync');
  const [advPath, setAdvPath] = useState('');
  const [advOsPolicy, setAdvOsPolicy] = useState<'filter_win_bins' | 'linux_ports_only' | 'emulator_configs_only'>('filter_win_bins');
  const [plan, setPlan] = useState<SyncPlanResult | null>(null);
  const [planning, setPlanning] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ label?: string; done: number; total: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    try {
      const ov = await api<LocalMirrorOverview>('mirrorOverview');
      setOverview(ov);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Listen to live transfer progress from main process
  useEffect(() => {
    if (!window.todojuegos?.onDeckProgress) return;
    return window.todojuegos.onDeckProgress((ev: { id?: string; label?: string; done?: number; total?: number; phase?: string }) => {
      if (ev?.id !== 'mirror-sync') return;
      if (ev.phase === 'done') setProgress(null);
      else setProgress({ label: ev.label, done: ev.done || 0, total: ev.total || 1 });
    });
  }, []);

  const refreshPlan = useCallback(async () => {
    setPlanning(true);
    setError('');
    try {
      if (mode === 'easy') {
        if (!selected.length) {
          setPlan(null);
          return;
        }
        const res = await api<SyncPlanResult>('mirrorSyncPlan', {
          mode: 'easy',
          categories: selected,
          conflictPolicy,
        });
        setPlan(res);
      } else {
        if (!advSource.trim()) {
          setPlan(null);
          return;
        }
        const res = await api<SyncPlanResult>('mirrorSyncPlan', {
          mode: 'advanced',
          sourcePath: advSource.trim(),
          destRoot: advRoot,
          destPath: advPath.trim(),
          osPolicy: advOsPolicy,
          conflictPolicy,
        });
        setPlan(res);
      }
    } catch (err) {
      setPlan(null);
      setError((err as Error).message);
    } finally {
      setPlanning(false);
    }
  }, [mode, selected, conflictPolicy, advSource, advRoot, advPath, advOsPolicy]);

  useEffect(() => {
    const t = window.setTimeout(() => void refreshPlan(), 220);
    return () => window.clearTimeout(t);
  }, [refreshPlan, device.online]);

  const toggleCat = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleRun = async () => {
    setRunning(true);
    setError('');
    setNotice('');
    try {
      const payload =
        mode === 'easy'
          ? { mode: 'easy', categories: selected, conflictPolicy }
          : {
              mode: 'advanced',
              sourcePath: advSource.trim(),
              destRoot: advRoot,
              destPath: advPath.trim(),
              osPolicy: advOsPolicy,
              conflictPolicy,
            };
      const res = await api<SyncRunResult>('mirrorSyncRun', payload);
      setNotice(
        `Sincronización completada: ${res.copied} archivos copiados (${fmtBytes(res.bytes)})` +
          (res.skippedExisting ? ` · ${res.skippedExisting} ya actualizados` : '') +
          (res.skippedOs ? ` · ${res.skippedOs} binarios incompatibles omitidos por protección de SO` : '') +
          '.'
      );
      onRefresh();
      await loadOverview();
      await refreshPlan();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const eco = device.ecosystem;
  const deckStorage = device.storage || eco?.storage || [];
  const advRoots = eco?.advanced_roots || [
    { id: 'sync', label: 'DeckLibrary / sync', path: '~/DeckLibrary/sync' },
    { id: 'emudeck', label: 'EmuDeck (Emulation)', path: '~/Emulation' },
    { id: 'esde', label: 'EmulationStation (ES-DE)', path: '~/ES-DE' },
    { id: 'decklibrary', label: 'DeckLibrary (raíz)', path: '~/DeckLibrary' },
    { id: 'home', label: 'Carpeta personal (Home)', path: '~' },
  ];

  const remoteCatMap = Object.fromEntries((eco?.categories || []).map((c) => [c.id, c]));

  return (
    <section className="deck-panel panel mirror-sync-panel" aria-labelledby="mirror-sync-heading">
      <div className="deck-panel-head">
        <div>
          <h2 id="mirror-sync-heading">Sincronización espejo (PC ↔ Steam Deck)</h2>
          <p>
            Estructura unificada con carpeta <code>sync/</code>, reutilización automática de EmuDeck / ES-DE, protección de SO y bloqueo por falta de espacio.
          </p>
        </div>
        <div className="mirror-mode-switch" role="tablist" aria-label="Modo de sincronización">
          <button
            type="button"
            className={`btn ${mode === 'easy' ? 'primary' : ''}`}
            onClick={() => setMode('easy')}
          >
            <CheckCircle2 size={15} /> Modo Fácil
          </button>
          <button
            type="button"
            className={`btn ${mode === 'advanced' ? 'primary' : ''}`}
            onClick={() => setMode('advanced')}
          >
            <Sliders size={15} /> Modo Avanzado
          </button>
        </div>
      </div>

      {/* Ecosystem & Storage Guard strip */}
      <div className="mirror-top-strip">
        <div className="mirror-info-card">
          <div className="mirror-info-head">
            <strong><Layers size={15} /> Ecosistema en Steam Deck</strong>
            <span className={`mirror-badge ${eco?.emudeck?.installed ? 'ok' : 'muted'}`}>
              {!device.online
                ? 'Conectá la Deck'
                : eco?.emudeck?.installed
                  ? `EmuDeck${eco?.esde?.installed ? ' + ES-DE' : ''} detectado`
                  : 'Modo DeckLibrary estándar'}
            </span>
          </div>
          {eco?.emudeck?.installed ? (
            <p className="helper">
              Reutilizando <code>{eco.emudeck.roms}</code>, <code>{eco.emudeck.saves}</code> y <code>{eco.emudeck.bios}</code> sin duplicar archivos.
            </p>
          ) : (
            <p className="helper">
              Carpeta espejo local: <code>{overview?.syncRoot || 'TodoJuegos\\sync'}</code> ↔ <code>~/DeckLibrary/sync</code>.
            </p>
          )}
          <div className="mirror-os-pill">
            <ShieldCheck size={14} /> Protección de SO activa: los ejecutables <code>.exe</code> / <code>.dll</code> de Windows nunca se copian a SteamOS.
          </div>
        </div>

        <div className="mirror-info-card">
          <div className="mirror-info-head">
            <strong><HardDrive size={15} /> Espacio disponible en Steam Deck</strong>
            <button type="button" className="btn small" onClick={() => { onRefresh(); void loadOverview(); void refreshPlan(); }}>
              <RefreshCw size={13} /> Actualizar
            </button>
          </div>
          {deckStorage.length > 0 ? (
            <div className="mirror-vol-list">
              {deckStorage.map((vol) => {
                const warn = vol.used_percent >= 94 ? 'danger' : vol.low_space ? 'warn' : 'ok';
                return (
                  <div key={vol.id} className="mirror-vol-row">
                    <div className="mirror-vol-meta">
                      <span>{vol.label}</span>
                      <strong className={`vol-${warn}`}>{fmtBytes(vol.free_bytes)} libres ({vol.used_percent}%)</strong>
                    </div>
                    <div className="mirror-vol-bar">
                      <div className={`vol-fill-${warn}`} style={{ width: `${Math.min(100, vol.used_percent)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="helper">
              {device.online
                ? 'Actualizá Deck Library en tu Steam Deck para ver telemetría de discos en vivo.'
                : 'Conectá la Steam Deck para comprobar el espacio libre antes de sincronizar.'}
            </p>
          )}
        </div>
      </div>

      {mode === 'easy' ? (
        <>
          <div className="mirror-cat-grid">
            {(overview?.categories || []).map((cat) => {
              const checked = selected.includes(cat.id);
              const remoteCat = remoteCatMap[cat.id];
              return (
                <div key={cat.id} className={`mirror-cat-card ${checked ? 'checked' : ''}`}>
                  <label className="mirror-cat-top">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={running}
                      onChange={() => toggleCat(cat.id)}
                    />
                    <strong>{cat.label}</strong>
                    <span className="mirror-size-chip">{fmtBytes(cat.bytes)}</span>
                  </label>
                  <p className="mirror-cat-desc">{cat.description}</p>
                  <div className="mirror-cat-paths">
                    <span>PC: {cat.files} archivos</span>
                    {remoteCat && <span>→ {remoteCat.origin}: <code>{remoteCat.path}</code></span>}
                  </div>
                  <div className="mirror-cat-foot">
                    {cat.skippedOs > 0 ? (
                      <span className="mirror-os-skip">
                        <ShieldCheck size={12} /> {cat.skippedOs} archivos Windows excluidos
                      </span>
                    ) : (
                      <span className="mirror-os-ok">
                        <ShieldCheck size={12} /> Compatible con SteamOS
                      </span>
                    )}
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => void api('reveal', { path: cat.path }).catch(() => {})}
                    >
                      <FolderOpen size={12} /> Abrir
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="mirror-adv-box">
          <h3>Envío avanzado a ruta personalizada</h3>
          <p className="helper">
            Elegí cualquier carpeta de esta PC (por ejemplo una consola puntual en <code>roms\ps2</code> o una carpeta propia) y enviala directo a la microSD, EmuDeck, ES-DE o cualquier ruta de la Steam Deck.
          </p>
          <div className="mirror-adv-grid">
            <div className="field">
              <span>Carpeta origen en esta PC</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={advSource}
                  onChange={(e) => setAdvSource(e.target.value)}
                  placeholder="E:\TodoJuegos\roms\ps2 o elegí con el botón…"
                />
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    const picked = await api<string | null>('pickMirrorSourceFolder');
                    if (picked) setAdvSource(picked);
                  }}
                >
                  <FolderOpen size={15} /> Elegir
                </button>
              </div>
            </div>

            <label className="field">
              Ubicación base en Steam Deck
              <select value={advRoot} onChange={(e) => setAdvRoot(e.target.value)}>
                {advRoots.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.path})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              Subcarpeta destino (opcional)
              <input
                value={advPath}
                onChange={(e) => setAdvPath(e.target.value)}
                placeholder="Ej: roms/ps2 o themes/mi-tema"
              />
            </label>

            <label className="field">
              Filtro de sistema operativo (SteamOS)
              <select value={advOsPolicy} onChange={(e) => setAdvOsPolicy(e.target.value as typeof advOsPolicy)}>
                <option value="filter_win_bins">Bloquear binarios Windows (.exe, .dll, .bat, .msi)</option>
                <option value="linux_ports_only">Solo ports Linux (excluye carpetas Windows y .exe)</option>
                <option value="emulator_configs_only">Solo configs / shaders / saves de emuladores</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {/* Space Guard Pre-Flight Verdict + Conflict Policy + Execute */}
      <div className="mirror-footer-bar">
        <div className="mirror-preflight">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <label className="field inline-field">
              <span>Conflictos:</span>
              <select
                value={conflictPolicy}
                disabled={running}
                onChange={(e) => setConflictPolicy(e.target.value as typeof conflictPolicy)}
              >
                <option value="newer">Conservar más reciente</option>
                <option value="skip">Omitir existentes</option>
                <option value="overwrite">Sobrescribir siempre</option>
              </select>
            </label>
            {plan && (
              <span className="helper">
                Seleccionado: <strong>{plan.totalFiles} archivos</strong> ({fmtBytes(plan.totalBytes)})
                {plan.totalSkippedOs > 0 ? ` · ${plan.totalSkippedOs} omitidos por SO` : ''}
              </span>
            )}
          </div>

          {plan && plan.volumes.length > 0 && (
            <div className="mirror-verdict-list">
              {plan.volumes.map((v) => (
                <div key={v.id} className={`mirror-verdict ${v.fits ? 'ok' : 'blocked'}`}>
                  {v.fits ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  <span>
                    <strong>{v.mount}</strong>: a enviar {fmtBytes(v.required_bytes)} · libres {fmtBytes(v.free_bytes)}
                    {v.fits
                      ? ` · quedarían ${fmtBytes(v.remaining_after_bytes)} libres (margen seguro ${fmtBytes(v.reserve_bytes)})`
                      : ` · BLOQUEADO: faltan ${fmtBytes(v.shortfall_bytes)} (incluye margen seguro de ${fmtBytes(v.reserve_bytes)})`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {plan && !plan.canProceed && plan.reason && (
            <p className="deck-message error" role="alert">
              <AlertTriangle size={15} /> {plan.reason}
            </p>
          )}
        </div>

        <div className="deck-actions">
          <button
            type="button"
            className="btn deck-primary"
            disabled={!device.online || !device.mirrorSync || running || planning || !plan?.canProceed}
            onClick={() => void handleRun()}
          >
            <Upload size={16} />
            {running
              ? 'Sincronizando…'
              : mode === 'easy'
                ? 'Sincronizar selección'
                : 'Enviar a ruta elegida'}
            <ArrowRight size={15} />
          </button>
          {running && (
            <button type="button" className="btn" onClick={() => void api('cancelMirrorSync').catch(() => {})}>
              Cancelar
            </button>
          )}
        </div>
      </div>

      {progress && (
        <div className="mirror-progress">
          <div className="mirror-vol-meta">
            <span>Sincronizando {progress.label || 'paquete'}…</span>
            <strong>{Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%</strong>
          </div>
          <div className="mirror-vol-bar">
            <div
              className="vol-fill-ok"
              style={{ width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {error && <p role="alert" className="deck-message error">{error}</p>}
      {notice && <p role="status" className="deck-message">{notice}</p>}
    </section>
  );
}
