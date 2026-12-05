import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

type NotchScenarioId = 'fsharp' | 'dual' | 'sweep';

interface FeedbackPeak {
  baseFreqHz: number;
  amplitudeDb: number;
  resonanceQ: number;
  sweepSpanHz?: number;
  sweepRateRad?: number;
}

interface NotchScenarioConfig {
  id: NotchScenarioId;
  label: string;
  description: string;
  dualNotch: boolean;
  peaks: ReadonlyArray<FeedbackPeak>;
}

const SCENARIOS: ReadonlyArray<NotchScenarioConfig> = [
  {
    id: 'fsharp',
    label: '1 F sharp',
    description: ' Singolo fischio risonante su Fa#6 (~1480 Hz). Centra il Notch.',
    dualNotch: false,
    peaks: [{ baseFreqHz: 1480, amplitudeDb: 1.5, resonanceQ: 14 }],
  },
  {
    id: 'dual',
    label: 'Dual Feedback',
    description: 'Due risonanze simultanee: abbatti entrambe sotto -18 dB.',
    dualNotch: true,
    peaks: [
      { baseFreqHz: 840, amplitudeDb: 0.5, resonanceQ: 12 },
      { baseFreqHz: 3650, amplitudeDb: -0.5, resonanceQ: 14 },
    ],
  },
  {
    id: 'sweep',
    label: 'Resonance Sweep',
    description: 'Picco in lenta deriva di frequenza: segui la risonanza con calma.',
    dualNotch: false,
    peaks: [
      {
        baseFreqHz: 1850,
        amplitudeDb: 1.0,
        resonanceQ: 11,
        sweepSpanHz: 520,
        sweepRateRad: 0.24,
      },
    ],
  },
];

const FS_HZ = 48000;
const F_MIN_HZ = 200;
const F_MAX_HZ = 8000;
const DB_MIN = -54;
const DB_MAX = 6;
const THRESHOLD_DB = -18;
const BIN_COUNT = 220;
const FREQ_TICKS = [200, 500, 1000, 2000, 4000, 8000];

function getScenarioConfig(id: NotchScenarioId): NotchScenarioConfig {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}

function normToFreqHz(u: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  return F_MIN_HZ * Math.pow(F_MAX_HZ / F_MIN_HZ, clamped);
}

function freqHzToNorm(freqHz: number): number {
  const clamped = Math.max(F_MIN_HZ, Math.min(F_MAX_HZ, freqHz));
  return Math.log(clamped / F_MIN_HZ) / Math.log(F_MAX_HZ / F_MIN_HZ);
}

function formatHz(freqHz: number): string {
  if (freqHz >= 1000) {
    return `${(freqHz / 1000).toFixed(2)} kHz`;
  }
  return `${Math.round(freqHz)} Hz`;
}

function computeNotchMagSq(freqHz: number, centerHz: number, q: number): number {
  const w0 = (2 * Math.PI * centerHz) / FS_HZ;
  const alpha = Math.sin(w0) / (2 * Math.max(0.5, q));
  const b0 = 1;
  const b1 = -2 * Math.cos(w0);
  const b2 = 1;
  const a0 = 1 + alpha;
  const a1 = b1;
  const a2 = 1 - alpha;

  const w = (2 * Math.PI * freqHz) / FS_HZ;
  const cosw = Math.cos(w);
  const sinw = Math.sin(w);
  const cos2w = Math.cos(2 * w);
  const sin2w = Math.sin(2 * w);

  const numRe = b0 + b1 * cosw + b2 * cos2w;
  const numIm = -b1 * sinw - b2 * sin2w;
  const denRe = a0 + a1 * cosw + a2 * cos2w;
  const denIm = -a1 * sinw - a2 * sin2w;

  return (numRe * numRe + numIm * numIm) / (denRe * denRe + denIm * denIm + 1e-18);
}

function evalBasePower(
  freqHz: number,
  peaks: ReadonlyArray<FeedbackPeak>,
  elapsedSec: number,
): number {
  // Soft pink noise baseline (-34 dB at 200 Hz, -3 dB/oct slope)
  const pinkDb = -34 - 3.0 * Math.log2(freqHz / F_MIN_HZ);
  let totalPower = Math.pow(10, pinkDb / 10);

  for (const peak of peaks) {
    const center =
      peak.sweepSpanHz && peak.sweepRateRad
        ? peak.baseFreqHz + peak.sweepSpanHz * Math.sin(elapsedSec * peak.sweepRateRad)
        : peak.baseFreqHz;
    const peakPower = Math.pow(10, peak.amplitudeDb / 10);
    const halfBw = center / (2 * peak.resonanceQ);
    const detune = (freqHz - center) / Math.max(10, halfBw);
    totalPower += peakPower / (1 + detune * detune);
  }

  return totalPower;
}

function computeMetrics(
  cfg: NotchScenarioConfig,
  notch1Hz: number,
  notch2Hz: number,
  qFactor: number,
  elapsedSec: number,
): { maxPeakDb: number; headroomDb: number; snrDb: number } {
  let maxDb = -90;
  let notchEnergyLoss = 0;

  for (let i = 0; i < BIN_COUNT; i += 1) {
    const u = i / (BIN_COUNT - 1);
    const f = normToFreqHz(u);
    const basePwr = evalBasePower(f, cfg.peaks, elapsedSec);
    const g1 = computeNotchMagSq(f, notch1Hz, qFactor);
    const g2 = cfg.dualNotch ? computeNotchMagSq(f, notch2Hz, qFactor) : 1;
    const outPwr = basePwr * g1 * g2;
    const outDb = 10 * Math.log10(Math.max(1e-9, outPwr));
    if (outDb > maxDb) {
      maxDb = outDb;
    }
    notchEnergyLoss += 1 - g1 * g2;
  }

  const headroomDb = -maxDb;
  const avgLossPct = notchEnergyLoss / BIN_COUNT;
  const snrDb = Math.max(0, headroomDb - avgLossPct * 14);
  return {
    maxPeakDb: maxDb,
    headroomDb,
    snrDb,
  };
}

export function NotchHunterGame() {
  const [scenarioId, setScenarioId] = useState<NotchScenarioId>('fsharp');
  const [notch1Slider, setNotch1Slider] = useState<number>(360);
  const [notch2Slider, setNotch2Slider] = useState<number>(640);
  const [qFactor, setQFactor] = useState<number>(8.0);
  const [metrics, setMetrics] = useState<{ maxPeakDb: number; headroomDb: number; snrDb: number }>({
    maxPeakDb: 1.5,
    headroomDb: -1.5,
    snrDb: 0,
  });

  const notch1Hz = useMemo(() => normToFreqHz(notch1Slider / 1000), [notch1Slider]);
  const notch2Hz = useMemo(() => normToFreqHz(notch2Slider / 1000), [notch2Slider]);
  const scenarioCfg = useMemo(() => getScenarioConfig(scenarioId), [scenarioId]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 360, height: 210 });

  const stateRef = useRef({
    scenarioId,
    notch1Hz,
    notch2Hz,
    qFactor,
  });

  useEffect(() => {
    stateRef.current = {
      scenarioId,
      notch1Hz,
      notch2Hz,
      qFactor,
    };
  }, [scenarioId, notch1Hz, notch2Hz, qFactor]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(260, Math.floor(rect.width - 20));
      sizeRef.current = { width, height: 210 };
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

  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();
    let lastMetricSyncMs = 0;

    const renderFrame = (nowMs: number) => {
      const elapsedSec = (nowMs - startMs) / 1000;
      const cur = stateRef.current;
      const cfg = getScenarioConfig(cur.scenarioId);

      if (nowMs - lastMetricSyncMs >= 55) {
        lastMetricSyncMs = nowMs;
        setMetrics(computeMetrics(cfg, cur.notch1Hz, cur.notch2Hz, cur.qFactor, elapsedSec));
      }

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

          const padL = 8;
          const padR = 8;
          const padT = 14;
          const padB = 22;
          const plotW = width - padL - padR;
          const plotH = height - padT - padB;

          const dbToY = (db: number) => {
            const norm = (Math.max(DB_MIN, Math.min(DB_MAX, db)) - DB_MIN) / (DB_MAX - DB_MIN);
            return padT + plotH * (1 - norm);
          };

          ctx.fillStyle = '#090e14';
          ctx.fillRect(0, 0, width, height);

          // dB horizontal grid lines
          ctx.strokeStyle = 'rgba(51, 73, 99, 0.35)';
          ctx.lineWidth = 1;
          ctx.font = '600 10px JetBrains Mono, monospace';
          for (const dbTick of [0, -18, -36, -48]) {
            const y = dbToY(dbTick);
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(padL + plotW, y);
            ctx.stroke();
            ctx.fillStyle = 'rgba(142, 163, 186, 0.7)';
            ctx.fillText(`${dbTick}`, padL + 2, y - 3);
          }

          // Frequency vertical grid lines
          for (const tickHz of FREQ_TICKS) {
            const u = freqHzToNorm(tickHz);
            const x = padL + u * plotW;
            ctx.strokeStyle = 'rgba(51, 73, 99, 0.35)';
            ctx.beginPath();
            ctx.moveTo(x, padT);
            ctx.lineTo(x, padT + plotH);
            ctx.stroke();

            ctx.fillStyle = '#8ea3ba';
            const label = tickHz >= 1000 ? `${tickHz / 1000}k` : `${tickHz}`;
            const offset = tickHz === 8000 ? -18 : tickHz === 200 ? 0 : -10;
            ctx.fillText(label, x + offset, height - 6);
          }

          // -18 dB safety threshold line
          const threshY = dbToY(THRESHOLD_DB);
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 197, 94, 0.65)';
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(padL, threshY);
          ctx.lineTo(padL + plotW, threshY);
          ctx.stroke();
          ctx.restore();

          // Raw un-notched feedback outline (subtle red ghost)
          ctx.save();
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let i = 0; i < BIN_COUNT; i += 1) {
            const u = i / (BIN_COUNT - 1);
            const f = normToFreqHz(u);
            const rawDb = 10 * Math.log10(Math.max(1e-9, evalBasePower(f, cfg.peaks, elapsedSec)));
            const x = padL + u * plotW;
            const y = dbToY(rawDb);
            if (i === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();

          // Live FFT post-notch spectrum fill + stroke
          ctx.save();
          const specPts: Array<{ x: number; y: number; db: number }> = [];
          let peakX = 0;
          let peakY = padT + plotH;
          let peakDb = -90;

          for (let i = 0; i < BIN_COUNT; i += 1) {
            const u = i / (BIN_COUNT - 1);
            const f = normToFreqHz(u);
            const shimmerDb =
              0.7 * Math.sin(elapsedSec * 7.5 + i * 0.45) +
              0.45 * Math.cos(elapsedSec * 12.1 + i * 0.9);
            const basePwr = evalBasePower(f, cfg.peaks, elapsedSec);
            const g1 = computeNotchMagSq(f, cur.notch1Hz, cur.qFactor);
            const g2 = cfg.dualNotch ? computeNotchMagSq(f, cur.notch2Hz, cur.qFactor) : 1;
            const outDb = 10 * Math.log10(Math.max(1e-9, basePwr * g1 * g2)) + shimmerDb;
            const x = padL + u * plotW;
            const y = dbToY(outDb);
            specPts.push({ x, y, db: outDb });
            if (outDb > peakDb) {
              peakDb = outDb;
              peakX = x;
              peakY = y;
            }
          }

          const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
          grad.addColorStop(0, peakDb > THRESHOLD_DB ? 'rgba(239, 68, 68, 0.42)' : 'rgba(34, 197, 94, 0.34)');
          grad.addColorStop(0.55, 'rgba(245, 158, 11, 0.22)');
          grad.addColorStop(1, 'rgba(34, 211, 238, 0.08)');

          ctx.beginPath();
          ctx.moveTo(padL, padT + plotH);
          for (const pt of specPts) {
            ctx.lineTo(pt.x, pt.y);
          }
          ctx.lineTo(padL + plotW, padT + plotH);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.strokeStyle = peakDb > THRESHOLD_DB ? '#f97316' : '#22c55e';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          specPts.forEach((pt, idx) => {
            if (idx === 0) {
              ctx.moveTo(pt.x, pt.y);
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          });
          ctx.stroke();

          // Highlight hottest peak marker
          if (peakDb > THRESHOLD_DB) {
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(peakX, peakY, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // Notch filter transfer curve overlay (cyan dashed)
          ctx.save();
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          for (let i = 0; i < BIN_COUNT; i += 1) {
            const u = i / (BIN_COUNT - 1);
            const f = normToFreqHz(u);
            const g1 = computeNotchMagSq(f, cur.notch1Hz, cur.qFactor);
            const g2 = cfg.dualNotch ? computeNotchMagSq(f, cur.notch2Hz, cur.qFactor) : 1;
            const filterDb = 10 * Math.log10(Math.max(1e-5, g1 * g2));
            const x = padL + u * plotW;
            const y = dbToY(filterDb);
            if (i === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleSelectScenario = (id: NotchScenarioId) => {
    setScenarioId(id);
    if (id === 'fsharp') {
      setNotch1Slider(280);
      setQFactor(8.0);
    } else if (id === 'dual') {
      setNotch1Slider(180);
      setNotch2Slider(880);
      setQFactor(9.0);
    } else {
      setNotch1Slider(320);
      setQFactor(6.5);
    }
  };

  const eliminated = metrics.maxPeakDb < THRESHOLD_DB;

  return (
    <div className="panel stack">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Notch Hunter FFT</h3>
          <p className="panel-subtitle">{scenarioCfg.description}</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => handleSelectScenario(scenarioId)}
          aria-label="Reset scenario"
        >
          <RotateCcw size={17} />
        </button>
      </div>

      <div className="row" role="tablist" aria-label="Scenari Notch Hunter">
        {SCENARIOS.map((sc) => (
          <button
            key={sc.id}
            type="button"
            role="tab"
            aria-selected={scenarioId === sc.id}
            className={`chip ${scenarioId === sc.id ? 'chip-active' : ''}`}
            onClick={() => handleSelectScenario(sc.id)}
          >
            {sc.label}
          </button>
        ))}
      </div>

      <div ref={containerRef} className="vu-canvas-wrap">
        <canvas ref={canvasRef} className="vu-canvas" style={{ height: 210 }} />
      </div>

      <div className="row-between">
        <div className="row">
          <span className="badge badge-cyan">--- Curva Notch</span>
          <span className={`badge ${eliminated ? 'badge-success' : 'badge-amber'}`}>
            Soglia -18 dB
          </span>
        </div>
        <span className="badge mono">
          Headroom {metrics.headroomDb >= 0 ? '+' : ''}
          {metrics.headroomDb.toFixed(1)} dB | SNR {metrics.snrDb.toFixed(1)} dB
        </span>
      </div>

      <div
        className={`status-banner ${
          eliminated ? 'status-ok badge-success' : 'status-warn badge-amber'
        }`}
        style={{
          padding: '10px 14px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${eliminated ? 'rgba(34, 197, 94, 0.45)' : 'rgba(245, 158, 11, 0.45)'}`,
          background: eliminated ? 'var(--success-soft)' : 'var(--amber-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.86rem',
          fontWeight: 600,
        }}
      >
        <span>
          {eliminated
            ? 'FEEDBACK ELIMINATED ✓ — Spettro pulito'
            : `Abbatti tutti i picchi sotto ${THRESHOLD_DB} dB`}
        </span>
        <span className="mono">Picco {metrics.maxPeakDb.toFixed(1)} dB</span>
      </div>

      <div className="stack">
        <label className="slider-row">
          <div className="slider-row-head">
            <span>Freq Notch 1 (Hz)</span>
            <span className="mono">{formatHz(notch1Hz)}</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={0}
            max={1000}
            step={1}
            value={notch1Slider}
            onChange={(e) => setNotch1Slider(Number(e.target.value))}
          />
        </label>

        {scenarioCfg.dualNotch && (
          <label className="slider-row">
            <div className="slider-row-head">
              <span>Freq Notch 2 (Hz)</span>
              <span className="mono">{formatHz(notch2Hz)}</span>
            </div>
            <input
              type="range"
              className="slider-input"
              min={0}
              max={1000}
              step={1}
              value={notch2Slider}
              onChange={(e) => setNotch2Slider(Number(e.target.value))}
            />
          </label>
        )}

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Q Factor (selettività)</span>
            <span className="mono">Q = {qFactor.toFixed(1)}</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={1.0}
            max={24.0}
            step={0.5}
            value={qFactor}
            onChange={(e) => setQFactor(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
