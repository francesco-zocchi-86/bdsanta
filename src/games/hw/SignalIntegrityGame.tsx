import { useMemo, useState } from 'react';
import { Activity, CheckCircle2, RotateCcw } from 'lucide-react';

interface PcbTrace {
  id: string;
  name: string;
  subtitle: string;
  inductanceNh: number;
  driverOhm: number;
  defaultCapPf: number;
  maxRiseTimeNs: number;
}

const PCB_TRACES: readonly PcbTrace[] = [
  {
    id: 'i2s-bclk',
    name: 'I2S BCLK 12cm',
    subtitle: 'Linea clock audio bit-clock tra MCU e Codec DAC',
    inductanceNh: 48,
    driverOhm: 22,
    defaultCapPf: 22,
    maxRiseTimeNs: 4.5,
  },
  {
    id: 'spi-flash',
    name: 'SPI Flash 8cm',
    subtitle: 'Bus SPI quad-IO ad alta pendenza dV/dt',
    inductanceNh: 32,
    driverOhm: 20,
    defaultCapPf: 18,
    maxRiseTimeNs: 3.5,
  },
  {
    id: 'mclk-24m',
    name: 'Clock MCLK 24MHz',
    subtitle: 'Master clock oscillatore verso sezione DSP',
    inductanceNh: 56,
    driverOhm: 21,
    defaultCapPf: 25,
    maxRiseTimeNs: 4.2,
  },
];

const VDD = 3.3;
const TIME_WINDOW_NS = 18;
const STEP_PRE_NS = 1.5;

function evalRlcStepNormalized(tSec: number, omegaN: number, zeta: number): number {
  if (tSec <= 0) {
    return 0;
  }
  if (Math.abs(zeta - 1) < 1e-4) {
    return 1 - Math.exp(-omegaN * tSec) * (1 + omegaN * tSec);
  }
  if (zeta < 1) {
    const sq = Math.sqrt(1 - zeta * zeta);
    const omegaD = omegaN * sq;
    const env = Math.exp(-zeta * omegaN * tSec);
    return 1 - env * (Math.cos(omegaD * tSec) + (zeta / sq) * Math.sin(omegaD * tSec));
  }
  const sq = Math.sqrt(zeta * zeta - 1);
  const s1 = -omegaN * (zeta - sq);
  const s2 = -omegaN * (zeta + sq);
  return 1 + (s2 * Math.exp(s1 * tSec) - s1 * Math.exp(s2 * tSec)) / (s1 - s2);
}

export function SignalIntegrityGame() {
  const [traceIdx, setTraceIdx] = useState<number>(0);
  const trace = PCB_TRACES[traceIdx];

  const [rsOhm, setRsOhm] = useState<number>(0);
  const [capPf, setCapPf] = useState<number>(trace.defaultCapPf);

  const analysis = useMemo(() => {
    const L = trace.inductanceNh * 1e-9;
    const C = capPf * 1e-12;
    const rTotal = trace.driverOhm + rsOhm;
    const omegaN = 1 / Math.sqrt(L * C);
    const zeta = (rTotal / 2) * Math.sqrt(C / L);

    const samples = 240;
    const points: { tNs: number; v: number }[] = [];
    let maxNorm = 0;
    let t10Ns: number | null = null;
    let t90Ns: number | null = null;

    for (let i = 0; i <= samples; i += 1) {
      const tNs = (i / samples) * TIME_WINDOW_NS;
      const tActiveNs = Math.max(0, tNs - STEP_PRE_NS);
      const y = evalRlcStepNormalized(tActiveNs * 1e-9, omegaN, zeta);
      const v = VDD * y;
      points.push({ tNs, v });

      if (y > maxNorm) {
        maxNorm = y;
      }
      if (t10Ns === null && y >= 0.1) {
        t10Ns = tActiveNs;
      }
      if (t90Ns === null && y >= 0.9) {
        t90Ns = tActiveNs;
      }
    }

    const analyticalOvershootPct =
      zeta < 1 ? 100 * Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)) : 0;
    const overshootPct = Math.max(0, Math.max(analyticalOvershootPct, (maxNorm - 1) * 100));
    const riseTimeNs =
      t10Ns !== null && t90Ns !== null
        ? Math.max(0.1, t90Ns - t10Ns)
        : (2.2 * (1 + zeta)) / (omegaN * 1e-9);

    return {
      zeta,
      overshootPct,
      riseTimeNs,
      omegaNMhz: omegaN / (2 * Math.PI * 1e6),
      points,
    };
  }, [capPf, rsOhm, trace.driverOhm, trace.inductanceNh]);

  const overshootOk = analysis.overshootPct <= 6.0;
  const riseOk = analysis.riseTimeNs <= trace.maxRiseTimeNs;
  const dampingOk = analysis.zeta >= 0.68 && analysis.zeta <= 1.15;
  const isCleanEdge = overshootOk && riseOk && dampingOk;

  const selectTrace = (idx: number) => {
    const next = PCB_TRACES[idx];
    setTraceIdx(idx);
    setRsOhm(0);
    setCapPf(next.defaultCapPf);
  };

  const handleReset = () => {
    setRsOhm(0);
    setCapPf(trace.defaultCapPf);
  };

  // SVG oscilloscope geometry
  const svgW = 420;
  const svgH = 186;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const vMax = 5.4; // shows up to +63% overshoot cleanly

  const xForT = (tNs: number) => padL + (tNs / TIME_WINDOW_NS) * plotW;
  const yForV = (v: number) => padT + plotH - (Math.min(vMax, Math.max(-0.3, v)) / vMax) * plotH;

  const wavePath = useMemo(() => {
    return analysis.points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${xForT(pt.tNs).toFixed(1)},${yForV(pt.v).toFixed(1)}`)
      .join(' ');
  }, [analysis.points]);

  const traceColor = isCleanEdge ? '#22c55e' : !overshootOk ? '#ef4444' : '#f59e0b';

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">Signal Integrity · RLC PCB</h3>
            <p className="panel-subtitle">{trace.subtitle}</p>
          </div>
          <span className={isCleanEdge ? 'badge badge-success' : 'badge badge-danger'}>
            <Activity size={14} />
            <span>
              {isCleanEdge
                ? 'CLEAN EDGE ✓'
                : !overshootOk
                  ? `Ringing +${analysis.overshootPct.toFixed(0)}%`
                  : 'Tuning'}
            </span>
          </span>
        </div>

        <div className="row" role="tablist" aria-label="Piste PCB">
          {PCB_TRACES.map((tr, idx) => (
            <button
              key={tr.id}
              type="button"
              role="tab"
              aria-selected={idx === traceIdx}
              className={idx === traceIdx ? 'chip chip-active' : 'chip'}
              onClick={() => selectTrace(idx)}
            >
              {tr.name}
            </button>
          ))}
        </div>

        <div className="telemetry-grid">
          <div className="telemetry-cell">
            <span className="telemetry-label">Smorzamento ζ</span>
            <span
              className="telemetry-value"
              style={{ color: dampingOk ? 'var(--level-1)' : 'var(--amber-bright)' }}
            >
              {analysis.zeta.toFixed(2)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Overshoot (≤6%)</span>
            <span
              className="telemetry-value"
              style={{ color: overshootOk ? 'var(--level-1)' : 'var(--danger)' }}
            >
              +{analysis.overshootPct.toFixed(1)}%
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Rise (≤{trace.maxRiseTimeNs}ns)</span>
            <span
              className="telemetry-value"
              style={{ color: riseOk ? 'var(--level-1)' : 'var(--danger)' }}
            >
              {analysis.riseTimeNs.toFixed(2)} ns
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">L / R_drv</span>
            <span className="telemetry-value" style={{ fontSize: '0.86rem' }}>
              {trace.inductanceNh}nH / {trace.driverOhm}Ω
            </span>
          </div>
        </div>

        <div
          style={{
            background: '#070c12',
            border: `1px solid ${isCleanEdge ? 'var(--level-1)' : 'var(--border-strong)'}`,
            borderRadius: 12,
            padding: 10,
          }}
        >
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            width="100%"
            role="img"
            aria-label="Oscilloscopio risposta al gradino 0-3.3V circuito RLC"
          >
            {/* Grid */}
            {[0, 1.65, 3.3, 4.95].map((volt) => {
              const y = yForV(volt);
              return (
                <g key={volt}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke={volt === 3.3 ? 'rgba(34, 211, 238, 0.45)' : '#172230'}
                    strokeWidth="1"
                    strokeDasharray={volt === 3.3 ? '4 4' : undefined}
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    fill="#8ea3ba"
                    fontSize="8.5"
                    fontFamily="var(--font-mono)"
                  >
                    {volt.toFixed(1)}V
                  </text>
                </g>
              );
            })}

            {/* +6% overshoot ceiling */}
            <line
              x1={padL}
              y1={yForV(VDD * 1.06)}
              x2={svgW - padR}
              y2={yForV(VDD * 1.06)}
              stroke="rgba(245, 158, 11, 0.45)"
              strokeWidth="1"
              strokeDasharray="2 3"
            />
            <text
              x={svgW - padR - 2}
              y={yForV(VDD * 1.06) - 4}
              textAnchor="end"
              fill="#fbbf24"
              fontSize="8"
              fontFamily="var(--font-mono)"
            >
              +6% limit (3.50V)
            </text>

            {/* Time ticks */}
            {[0, 3, 6, 9, 12, 15, 18].map((t) => {
              const x = xForT(t);
              return (
                <g key={t}>
                  <line x1={x} y1={padT} x2={x} y2={svgH - padB} stroke="#131d29" strokeWidth="1" />
                  <text
                    x={x}
                    y={svgH - 7}
                    textAnchor="middle"
                    fill="#8ea3ba"
                    fontSize="8.5"
                    fontFamily="var(--font-mono)"
                  >
                    {t}ns
                  </text>
                </g>
              );
            })}

            {/* Step Response Trace */}
            <path d={wavePath} fill="none" stroke={traceColor} strokeWidth="2.6" />
          </svg>
        </div>

        {isCleanEdge ? (
          <div
            className="badge-success row"
            style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}
          >
            <CheckCircle2 size={18} />
            <span>CLEAN EDGE ✓ — Eye Diagram Open (ζ = {analysis.zeta.toFixed(2)})</span>
          </div>
        ) : (
          <div className="alert-toast mono" style={{ fontSize: '0.82rem' }}>
            {!overshootOk
              ? `Ringing attivo (+${analysis.overshootPct.toFixed(1)}%): aggiungi Terminazione Serie R_s per smorzare la riflessione.`
              : !riseOk
                ? `Fronte troppo lento (${analysis.riseTimeNs.toFixed(2)} ns > ${trace.maxRiseTimeNs} ns): riduci R_s o C di carico.`
                : `Porta lo smorzamento ζ tra 0.68 e 1.15 (attuale: ${analysis.zeta.toFixed(2)}).`}
          </div>
        )}

        <div className="stack">
          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="si-rs">Terminazione Serie R_s</label>
              <span className="mono">{rsOhm} Ω</span>
            </div>
            <input
              id="si-rs"
              className="slider-input"
              type="range"
              min={0}
              max={120}
              step={1}
              value={rsOhm}
              onChange={(e) => setRsOhm(Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="si-cap">Capacità Decoupling / Load C</label>
              <span className="mono">{capPf} pF</span>
            </div>
            <input
              id="si-cap"
              className="slider-input"
              type="range"
              min={5}
              max={60}
              step={1}
              value={capPf}
              onChange={(e) => setCapPf(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="row-between">
          <button type="button" className="btn btn-secondary btn-wrap" onClick={handleReset}>
            <RotateCcw size={16} style={{ flexShrink: 0 }} />
            <span>Rimuovi terminazione (R_s = 0 Ω)</span>
          </button>
          <span className="muted mono" style={{ fontSize: '0.78rem' }}>
            f_n = {analysis.omegaNMhz.toFixed(1)} MHz
          </span>
        </div>
      </section>
    </div>
  );
}
