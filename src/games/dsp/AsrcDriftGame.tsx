import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, RefreshCw, RotateCcw } from 'lucide-react';

type DriftLevelId = 1 | 2 | 3;

interface DriftLevelConfig {
  id: DriftLevelId;
  label: string;
  subtitle: string;
  basePpm: number;
  variable: boolean;
}

const LEVELS: ReadonlyArray<DriftLevelConfig> = [
  {
    id: 1,
    label: 'Lv.1 +42 ppm fisso',
    subtitle: 'Sorgente leggermente più veloce del DAC (+42 ppm).',
    basePpm: 42,
    variable: false,
  },
  {
    id: 2,
    label: 'Lv.2 -65 ppm',
    subtitle: 'Quarzo remoto più lento: rischio underrun (-65 ppm).',
    basePpm: -65,
    variable: false,
  },
  {
    id: 3,
    label: 'Lv.3 Drift termico',
    subtitle: 'Deriva termica lenta variabile nel tempo.',
    basePpm: 32,
    variable: true,
  },
];

const FS_NOMINAL_HZ = 48000;
const FIFO_CAPACITY_SAMPLES = 120; // 2.5 ms low-latency DSP buffer @ 48 kHz
const HISTORY_LEN = 180; // ~18 seconds @ 10 Hz sample history
const LOCK_TARGET_SECONDS = 4.0;

interface HistoryPoint {
  fifoPct: number;
  errorPpm: number;
}

interface SimState {
  elapsedSec: number;
  fifoPct: number;
  estimatedDriftPpm: number;
  trueDriftPpm: number;
  appliedAsrcPpm: number;
  residualErrorPpm: number;
  lockStreakSec: number;
  locked: boolean;
  bufferAlert: 'none' | 'underrun' | 'overrun';
  history: HistoryPoint[];
  lastHistoryPushSec: number;
}

interface TelemetryView {
  fifoPct: number;
  estimatedDriftPpm: number;
  residualErrorPpm: number;
  asrcRatio: number;
  lockStreakSec: number;
  locked: boolean;
  bufferAlert: 'none' | 'underrun' | 'overrun';
}

function getLevelConfig(id: DriftLevelId): DriftLevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}

function evalTrueDriftPpm(cfg: DriftLevelConfig, elapsedSec: number, scenarioSeed: number): number {
  const seedShift = scenarioSeed === 0 ? 0 : ((scenarioSeed % 5) - 2) * 4;
  if (!cfg.variable) {
    return cfg.basePpm + seedShift;
  }
  return (
    cfg.basePpm +
    seedShift * 0.5 +
    14 * Math.sin(elapsedSec * 0.14 + scenarioSeed * 0.7) +
    5 * Math.cos(elapsedSec * 0.07 + 0.5)
  );
}

function createInitialSimState(): SimState {
  const history: HistoryPoint[] = [];
  for (let i = 0; i < HISTORY_LEN; i += 1) {
    history.push({ fifoPct: 50, errorPpm: 0 });
  }
  return {
    elapsedSec: 0,
    fifoPct: 50,
    estimatedDriftPpm: 0,
    trueDriftPpm: 42,
    appliedAsrcPpm: 0,
    residualErrorPpm: 42,
    lockStreakSec: 0,
    locked: false,
    bufferAlert: 'none',
    history,
    lastHistoryPushSec: 0,
  };
}

export function AsrcDriftGame() {
  const [levelId, setLevelId] = useState<DriftLevelId>(1);
  const [scenarioSeed, setScenarioSeed] = useState<number>(0);
  const [loopBandwidth, setLoopBandwidth] = useState<number>(0.45);
  const [feedEstimateToAsrc, setFeedEstimateToAsrc] = useState<boolean>(false);
  const [fineTrimPpm, setFineTrimPpm] = useState<number>(0);

  const [telemetry, setTelemetry] = useState<TelemetryView>({
    fifoPct: 50,
    estimatedDriftPpm: 0,
    residualErrorPpm: 42,
    asrcRatio: 1,
    lockStreakSec: 0,
    locked: false,
    bufferAlert: 'none',
  });

  const controlsRef = useRef({
    levelId,
    scenarioSeed,
    loopBandwidth,
    feedEstimateToAsrc,
    fineTrimPpm,
  });

  useEffect(() => {
    controlsRef.current = {
      levelId,
      scenarioSeed,
      loopBandwidth,
      feedEstimateToAsrc,
      fineTrimPpm,
    };
  }, [levelId, scenarioSeed, loopBandwidth, feedEstimateToAsrc, fineTrimPpm]);

  const simRef = useRef<SimState>(createInitialSimState());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 360, height: 184 });

  const levelCfg = useMemo(() => getLevelConfig(levelId), [levelId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(260, Math.floor(rect.width - 20));
      sizeRef.current = { width, height: 184 };
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const resetSimulation = (nextLevelId: DriftLevelId, nextSeed: number) => {
    const fresh = createInitialSimState();
    const cfg = getLevelConfig(nextLevelId);
    const initialDrift = evalTrueDriftPpm(cfg, 0, nextSeed);
    fresh.trueDriftPpm = initialDrift;
    fresh.residualErrorPpm = initialDrift;
    simRef.current = fresh;
    setTelemetry({
      fifoPct: 50,
      estimatedDriftPpm: 0,
      residualErrorPpm: initialDrift,
      asrcRatio: 1,
      lockStreakSec: 0,
      locked: false,
      bufferAlert: 'none',
    });
  };

  useEffect(() => {
    let rafId = 0;
    let prevMs = performance.now();
    let lastUiSyncMs = 0;

    const tick = (nowMs: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;

      const ctrl = controlsRef.current;
      const cfg = getLevelConfig(ctrl.levelId);
      const sim = simRef.current;

      sim.elapsedSec += dt;
      const trueDrift = evalTrueDriftPpm(cfg, sim.elapsedSec, ctrl.scenarioSeed);
      sim.trueDriftPpm = trueDrift;

      const appliedAsrcPpm = ctrl.feedEstimateToAsrc
        ? sim.estimatedDriftPpm + ctrl.fineTrimPpm
        : ctrl.fineTrimPpm;
      sim.appliedAsrcPpm = appliedAsrcPpm;

      const netDriftPpm = trueDrift - appliedAsrcPpm;
      const deltaSamples = FS_NOMINAL_HZ * (netDriftPpm * 1e-6) * dt;
      const deltaPct = (deltaSamples / FIFO_CAPACITY_SAMPLES) * 100;

      const prevFifo = sim.fifoPct;
      let nextFifo = prevFifo + deltaPct;

      if (nextFifo <= 0.5) {
        nextFifo = 0.5;
        sim.bufferAlert = 'underrun';
      } else if (nextFifo >= 99.5) {
        nextFifo = 99.5;
        sim.bufferAlert = 'overrun';
      } else if (nextFifo > 4 && nextFifo < 96) {
        sim.bufferAlert = 'none';
      }
      sim.fifoPct = nextFifo;

      // Real-time FIFO slope estimator (anti-windup: freeze slope observation if saturated)
      const isSaturated = (prevFifo <= 0.6 && deltaPct < 0) || (prevFifo >= 99.4 && deltaPct > 0);
      if (!isSaturated) {
        const bw = ctrl.loopBandwidth;
        const slopeNoisePpm =
          (Math.sin(sim.elapsedSec * 19.7) * 0.55 + Math.cos(sim.elapsedSec * 31.3) * 0.45) *
          (0.6 + 4.8 * bw);
        const observedNetPpm = ((nextFifo - prevFifo) / 100) * (FIFO_CAPACITY_SAMPLES / (FS_NOMINAL_HZ * dt)) * 1e6;
        const measuredInputDriftPpm = observedNetPpm + appliedAsrcPpm + slopeNoisePpm;
        const alpha = Math.min(0.9, (0.45 + 2.6 * bw) * dt);
        sim.estimatedDriftPpm += alpha * (measuredInputDriftPpm - sim.estimatedDriftPpm);
      }

      const residualError = trueDrift - appliedAsrcPpm;
      sim.residualErrorPpm = residualError;

      const inTargetZone =
        sim.fifoPct >= 43 && sim.fifoPct <= 57 && Math.abs(residualError) <= 2.5;
      if (inTargetZone) {
        sim.lockStreakSec = Math.min(LOCK_TARGET_SECONDS, sim.lockStreakSec + dt);
      } else {
        sim.lockStreakSec = Math.max(0, sim.lockStreakSec - dt * 1.5);
      }
      sim.locked = sim.lockStreakSec >= LOCK_TARGET_SECONDS;

      if (sim.elapsedSec - sim.lastHistoryPushSec >= 0.1) {
        sim.lastHistoryPushSec = sim.elapsedSec;
        sim.history.push({ fifoPct: sim.fifoPct, errorPpm: residualError });
        if (sim.history.length > HISTORY_LEN) {
          sim.history.shift();
        }
      }

      if (nowMs - lastUiSyncMs >= 60) {
        lastUiSyncMs = nowMs;
        setTelemetry({
          fifoPct: sim.fifoPct,
          estimatedDriftPpm: sim.estimatedDriftPpm,
          residualErrorPpm: residualError,
          asrcRatio: 1 + appliedAsrcPpm * 1e-6,
          lockStreakSec: sim.lockStreakSec,
          locked: sim.locked,
          bufferAlert: sim.bufferAlert,
        });
      }

      // Render Canvas graph (FIFO % + Drift Error ppm)
      const canvas = canvasRef.current;
      if (canvas) {
        const { width, height } = sizeRef.current;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(width * dpr);
        const targetH = Math.round(height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          canvas.style.width = `${width}px`;
          canvas.style.height = `${height}px`;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          ctx.fillStyle = '#090e14';
          ctx.fillRect(0, 0, width, height);

          const topH = Math.floor(height * 0.48);
          const gap = 10;
          const botY = topH + gap;
          const botH = height - botY;

          // Top subplot: FIFO %
          ctx.fillStyle = 'rgba(34, 197, 94, 0.12)';
          const y55 = topH * (1 - 55 / 100);
          const y45 = topH * (1 - 45 / 100);
          ctx.fillRect(0, y55, width, y45 - y55);

          // Warning lines at 20% & 80%
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          for (const warnPct of [20, 80]) {
            const wy = topH * (1 - warnPct / 100);
            ctx.beginPath();
            ctx.moveTo(0, wy);
            ctx.lineTo(width, wy);
            ctx.stroke();
          }
          ctx.setLineDash([]);

          // FIFO curve
          const hist = sim.history;
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < hist.length; i += 1) {
            const x = (i / Math.max(1, hist.length - 1)) * width;
            const y = topH * (1 - Math.max(0, Math.min(100, hist[i].fifoPct)) / 100);
            if (i === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();

          ctx.fillStyle = '#8ea3ba';
          ctx.font = '600 10px JetBrains Mono, monospace';
          ctx.fillText('FIFO % (45-55% target)', 6, 12);

          // Divider
          ctx.strokeStyle = 'rgba(51, 73, 99, 0.65)';
          ctx.beginPath();
          ctx.moveTo(0, topH + gap / 2);
          ctx.lineTo(width, topH + gap / 2);
          ctx.stroke();

          // Bottom subplot: Residual Drift Error (ppm) [-80..+80]
          const errCenterY = botY + botH / 2;
          const ppmRange = 80;
          const ppmBandH = (2.5 / ppmRange) * (botH / 2);
          ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
          ctx.fillRect(0, errCenterY - ppmBandH, width, ppmBandH * 2);

          ctx.strokeStyle = 'rgba(142, 163, 186, 0.35)';
          ctx.beginPath();
          ctx.moveTo(0, errCenterY);
          ctx.lineTo(width, errCenterY);
          ctx.stroke();

          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < hist.length; i += 1) {
            const x = (i / Math.max(1, hist.length - 1)) * width;
            const clampedErr = Math.max(-ppmRange, Math.min(ppmRange, hist[i].errorPpm));
            const y = errCenterY - (clampedErr / ppmRange) * (botH * 0.44);
            if (i === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();

          ctx.fillStyle = '#8ea3ba';
          ctx.fillText('Errore Drift Residuo (ppm, ±2.5 target)', 6, botY + 12);

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleSelectLevel = (id: DriftLevelId) => {
    setLevelId(id);
    setFeedEstimateToAsrc(false);
    setFineTrimPpm(0);
    resetSimulation(id, scenarioSeed);
  };

  const handleNewScenario = () => {
    const nextLevel: DriftLevelId = levelId === 1 ? 2 : levelId === 2 ? 3 : 1;
    const nextSeed = scenarioSeed + 1;
    setLevelId(nextLevel);
    setScenarioSeed(nextSeed);
    setFeedEstimateToAsrc(false);
    setFineTrimPpm(0);
    resetSimulation(nextLevel, nextSeed);
  };

  const handleRecenterFifo = () => {
    simRef.current.fifoPct = 50;
    simRef.current.bufferAlert = 'none';
    setTelemetry((prev) => ({ ...prev, fifoPct: 50, bufferAlert: 'none' }));
  };

  const isWarning = telemetry.fifoPct < 20 || telemetry.fifoPct > 80;
  const isTargetBand = telemetry.fifoPct >= 45 && telemetry.fifoPct <= 55;
  const gaugeColor =
    telemetry.bufferAlert !== 'none'
      ? '#ef4444'
      : isWarning
        ? '#f59e0b'
        : isTargetBand
          ? '#22c55e'
          : '#22d3ee';

  const lockProgressPct = Math.min(100, (telemetry.lockStreakSec / LOCK_TARGET_SECONDS) * 100);

  return (
    <div className="panel stack">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">ASRC & Clock Drift</h3>
          <p className="panel-subtitle">{levelCfg.subtitle}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={handleNewScenario}>
          <RefreshCw size={16} />
          Nuovo Scenario Drift
        </button>
      </div>

      <div className="row" role="tablist" aria-label="Scenari Drift">
        {LEVELS.map((lvl) => (
          <button
            key={lvl.id}
            type="button"
            role="tab"
            aria-selected={levelId === lvl.id}
            className={`chip ${levelId === lvl.id ? 'chip-active' : ''}`}
            onClick={() => handleSelectLevel(lvl.id)}
          >
            {lvl.label}
          </button>
        ))}
      </div>

      {/* FIFO Buffer Gauge */}
      <div
        style={{
          padding: '12px',
          borderRadius: 'var(--radius-md)',
          background: 'var(--surface)',
          border: '1px solid var(--border)',
        }}
        className="stack"
      >
        <div className="row-between">
          <span style={{ fontSize: '0.86rem', fontWeight: 700 }}>FIFO Buffer Gauge</span>
          <div className="row">
            {telemetry.bufferAlert === 'underrun' && (
              <span className="badge badge-danger mono">UNDERRUN</span>
            )}
            {telemetry.bufferAlert === 'overrun' && (
              <span className="badge badge-danger mono">OVERRUN</span>
            )}
            {telemetry.bufferAlert === 'none' && isWarning && (
              <span className="badge badge-amber mono">WARNING</span>
            )}
            <span className="badge mono">{telemetry.fifoPct.toFixed(1)}%</span>
          </div>
        </div>

        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 22,
            borderRadius: 999,
            background: '#090e14',
            border: '1px solid var(--border-strong)',
            overflow: 'hidden',
          }}
        >
          {/* Orange warning zones <20% and >80% */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              width: '20%',
              top: 0,
              bottom: 0,
              background: 'rgba(245, 158, 11, 0.16)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              right: 0,
              width: '20%',
              top: 0,
              bottom: 0,
              background: 'rgba(245, 158, 11, 0.16)',
            }}
          />
          {/* Target green zone 45%..55% */}
          <div
            style={{
              position: 'absolute',
              left: '45%',
              width: '10%',
              top: 0,
              bottom: 0,
              background: 'rgba(34, 197, 94, 0.25)',
              borderLeft: '1px dashed rgba(34, 197, 94, 0.7)',
              borderRight: '1px dashed rgba(34, 197, 94, 0.7)',
            }}
          />
          {/* Live fill needle */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 3,
              bottom: 3,
              width: `${telemetry.fifoPct.toFixed(1)}%`,
              background: gaugeColor,
              opacity: 0.75,
              borderRadius: 999,
              transition: 'background-color 0.15s ease',
            }}
          />
        </div>

        <div className="row-between">
          <span className="muted mono" style={{ fontSize: '0.75rem' }}>
            Target: 45%..55% | Err: {telemetry.residualErrorPpm >= 0 ? '+' : ''}
            {telemetry.residualErrorPpm.toFixed(1)} ppm
          </span>
          <button type="button" className="btn btn-secondary" onClick={handleRecenterFifo}>
            <RotateCcw size={15} />
            Recenter FIFO
          </button>
        </div>
      </div>

      {/* Live FIFO Slope & Drift Error Graph */}
      <div ref={containerRef} className="vu-canvas-wrap">
        <canvas ref={canvasRef} className="vu-canvas" style={{ height: 184 }} />
      </div>

      {/* Section 1: Drift Estimator */}
      <div
        className="stack"
        style={{
          padding: '12px',
          borderRadius: 'var(--radius-md)',
          background: 'rgba(24, 35, 48, 0.6)',
          border: '1px solid var(--border)',
        }}
      >
        <div className="row-between">
          <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>
            1. Drift Estimator (PI / Slope)
          </span>
          <span className="badge badge-cyan mono">
            Drift Stimato: {telemetry.estimatedDriftPpm >= 0 ? '+' : ''}
            {telemetry.estimatedDriftPpm.toFixed(1)} ppm
          </span>
        </div>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Loop Bandwidth / Finestra Stima</span>
            <span className="mono">{loopBandwidth.toFixed(2)}</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={0.1}
            max={1.0}
            step={0.05}
            value={loopBandwidth}
            onChange={(e) => setLoopBandwidth(Number(e.target.value))}
          />
        </label>
      </div>

      {/* Section 2: ASRC */}
      <div
        className="stack"
        style={{
          padding: '12px',
          borderRadius: 'var(--radius-md)',
          background: 'rgba(24, 35, 48, 0.6)',
          border: '1px solid var(--border)',
        }}
      >
        <div className="row-between">
          <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>
            2. ASRC (Sample Rate Converter)
          </span>
          <span className="badge mono">ratio {telemetry.asrcRatio.toFixed(6)}</span>
        </div>

        <button
          type="button"
          className={`btn btn-wrap ${feedEstimateToAsrc ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setFeedEstimateToAsrc((prev) => !prev)}
          aria-pressed={feedEstimateToAsrc}
        >
          <Activity size={17} style={{ flexShrink: 0 }} />
          Feed Stima → ASRC: {feedEstimateToAsrc ? 'ATTIVO' : 'DISATTIVO'}
        </button>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Trim Fine ASRC (±30 ppm)</span>
            <span className="mono">
              {fineTrimPpm > 0 ? `+${fineTrimPpm.toFixed(1)}` : fineTrimPpm.toFixed(1)} ppm
            </span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={-30}
            max={30}
            step={0.5}
            value={fineTrimPpm}
            onChange={(e) => setFineTrimPpm(Number(e.target.value))}
          />
        </label>
      </div>

      {/* Lock Goal & Status Banner */}
      <div
        className={`status-banner ${
          telemetry.locked ? 'status-ok badge-success' : 'status-warn badge-amber'
        }`}
        style={{
          padding: '12px 14px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${
            telemetry.locked ? 'rgba(34, 197, 94, 0.5)' : 'rgba(245, 158, 11, 0.4)'
          }`,
          background: telemetry.locked ? 'var(--success-soft)' : 'var(--amber-soft)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div className="row-between">
          <span style={{ fontSize: '0.86rem', fontWeight: 700 }}>
            {telemetry.locked
              ? 'ASRC LOCKED ✓ — Zero Slip, Zero Underrun'
              : 'Mantieni FIFO 43%..57% e |errore| ≤ 2.5 ppm per 4s'}
          </span>
          <span className="mono" style={{ fontSize: '0.82rem' }}>
            {telemetry.lockStreakSec.toFixed(1)}s / {LOCK_TARGET_SECONDS.toFixed(1)}s
          </span>
        </div>
        <div className="progress-bar">
          <div
            className="progress-bar-fill"
            style={{
              width: `${lockProgressPct.toFixed(0)}%`,
              background: telemetry.locked
                ? 'linear-gradient(90deg, #16a34a, #22c55e)'
                : undefined,
            }}
          />
        </div>
      </div>
    </div>
  );
}
