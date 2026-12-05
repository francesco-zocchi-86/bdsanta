import { useMemo, useState } from 'react';
import { Mic, Radio, RotateCcw } from 'lucide-react';

type BeamScenarioId = 'meeting' | 'car' | 'dual';

interface BeamScenarioConfig {
  id: BeamScenarioId;
  label: string;
  description: string;
  voiceDeg: number;
  noiseDegs: ReadonlyArray<number>;
  minSirDb: number;
}

const SCENARIOS: ReadonlyArray<BeamScenarioConfig> = [
  {
    id: 'meeting',
    label: 'Sala Riunioni',
    description: 'Punta la voce a +28° e attenua il proiettore a -35°.',
    voiceDeg: 28,
    noiseDegs: [-35],
    minSirDb: 15,
  },
  {
    id: 'car',
    label: 'Abitacolo Auto',
    description: 'Isola il guidatore (-14°) dal fruscio finestrino (+48°).',
    voiceDeg: -14,
    noiseDegs: [48],
    minSirDb: 15,
  },
  {
    id: 'dual',
    label: 'Doppio Disturbo',
    description: 'Usa il Taper per abbattere i lobi laterali su entrambi i disturbi.',
    voiceDeg: 10,
    noiseDegs: [-38, 62],
    minSirDb: 14,
  },
];

const MIC_COUNT = 4;
const POLAR_MIN_DB = -36;

function getScenario(id: BeamScenarioId): BeamScenarioConfig {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}

function evalArrayFactorMag(
  thetaDeg: number,
  steerDeg: number,
  taper: number,
  nullTrimDeg: number,
): number {
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const steerRad = (steerDeg * Math.PI) / 180;
  const deltaRad = (nullTrimDeg * Math.PI) / 180;

  // Interpolate between Uniform [1, 1, 1, 1] and Chebyshev/Hann-like [0.35, 1, 1, 0.35]
  const edgeAmp = 1 - taper * 0.65;
  const amps = [edgeAmp, 1, 1, edgeAmp];
  const edgePhaseOffsets = [-deltaRad, 0, 0, deltaRad];
  const wNorm = amps[0] + amps[1] + amps[2] + amps[3];

  const u = Math.PI * (Math.sin(thetaRad) - Math.sin(steerRad));

  let sumRe = 0;
  let sumIm = 0;
  for (let k = 0; k < MIC_COUNT; k += 1) {
    const phase = k * u + edgePhaseOffsets[k];
    sumRe += amps[k] * Math.cos(phase);
    sumIm += amps[k] * Math.sin(phase);
  }

  return Math.sqrt(sumRe * sumRe + sumIm * sumIm) / wNorm;
}

function magToDb(mag: number): number {
  return 20 * Math.log10(Math.max(1e-4, mag));
}

function polarToSvg(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): { x: number; y: number } {
  // 0 deg = straight up (broadside), -90 deg = left, +90 deg = right
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.sin(rad),
    y: cy - radius * Math.cos(rad),
  };
}

export function BeamformerGame() {
  const [scenarioId, setScenarioId] = useState<BeamScenarioId>('meeting');
  const [steerDeg, setSteerDeg] = useState<number>(0);
  const [taper, setTaper] = useState<number>(0.15);
  const [nullTrimDeg, setNullTrimDeg] = useState<number>(0);

  const scenario = useMemo(() => getScenario(scenarioId), [scenarioId]);

  const metrics = useMemo(() => {
    const voiceMag = evalArrayFactorMag(scenario.voiceDeg, steerDeg, taper, nullTrimDeg);
    const voiceGainDb = magToDb(voiceMag);

    let noisePowerSum = 0;
    for (const nd of scenario.noiseDegs) {
      const m = evalArrayFactorMag(nd, steerDeg, taper, nullTrimDeg);
      noisePowerSum += m * m;
    }
    const meanNoisePower = noisePowerSum / Math.max(1, scenario.noiseDegs.length);
    const noiseAttenDb = -10 * Math.log10(Math.max(1e-6, meanNoisePower));
    const sirGainDb = voiceGainDb + noiseAttenDb;

    const beamLocked = voiceGainDb >= -2.2 && sirGainDb >= scenario.minSirDb;

    return {
      voiceGainDb,
      noiseAttenDb,
      sirGainDb,
      beamLocked,
    };
  }, [scenario, steerDeg, taper, nullTrimDeg]);

  // Build SVG polar radiation pattern (-90° .. +90°)
  const svgW = 340;
  const svgH = 216;
  const cx = svgW / 2;
  const cy = 180;
  const maxR = 148;

  const patternPath = useMemo(() => {
    const pts: string[] = [];
    const steps = 180;
    for (let i = 0; i <= steps; i += 1) {
      const deg = -90 + (i / steps) * 180;
      const db = magToDb(evalArrayFactorMag(deg, steerDeg, taper, nullTrimDeg));
      const clampedDb = Math.max(POLAR_MIN_DB, Math.min(0, db));
      const normR = (clampedDb - POLAR_MIN_DB) / -POLAR_MIN_DB;
      const r = Math.max(4, normR * maxR);
      const pt = polarToSvg(cx, cy, r, deg);
      pts.push(`${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }
    pts.push(`L${cx},${cy} Z`);
    return pts.join(' ');
  }, [steerDeg, taper, nullTrimDeg]);

  const steerLineEnd = polarToSvg(cx, cy, maxR + 6, steerDeg);
  const voicePos = polarToSvg(cx, cy, maxR + 4, scenario.voiceDeg);
  const voiceLabelPos = polarToSvg(cx, cy, maxR + 20, scenario.voiceDeg);

  const handleSelectScenario = (id: BeamScenarioId) => {
    setScenarioId(id);
    setSteerDeg(0);
    setTaper(0.15);
    setNullTrimDeg(0);
  };

  return (
    <div className="panel stack">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">4-Mic ULA Beamformer</h3>
          <p className="panel-subtitle">{scenario.description}</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => handleSelectScenario(scenarioId)}
          aria-label="Reset beamformer"
        >
          <RotateCcw size={17} />
        </button>
      </div>

      <div className="row" role="tablist" aria-label="Scenari Beamformer">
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

      {/* Polar Diagram SVG */}
      <div
        style={{
          background: '#090e14',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--radius-md)',
          padding: 10,
        }}
      >
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          role="img"
          aria-label="Diagramma polare array di 4 microfoni"
        >
          {/* Radial dB rings (-30, -20, -10, 0 dB) */}
          {[-10, -20, -30].map((ringDb) => {
            const r = ((ringDb - POLAR_MIN_DB) / -POLAR_MIN_DB) * maxR;
            return (
              <path
                key={ringDb}
                d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                fill="none"
                stroke="rgba(51, 73, 99, 0.45)"
                strokeWidth="1"
              />
            );
          })}
          <path
            d={`M ${cx - maxR} ${cy} A ${maxR} ${maxR} 0 0 1 ${cx + maxR} ${cy}`}
            fill="none"
            stroke="#334963"
            strokeWidth="1.2"
          />

          {/* Angle spokes */}
          {[-60, -30, 0, 30, 60].map((ang) => {
            const p = polarToSvg(cx, cy, maxR, ang);
            const lp = polarToSvg(cx, cy, maxR + 12, ang);
            return (
              <g key={ang}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={p.x}
                  y2={p.y}
                  stroke="rgba(51, 73, 99, 0.45)"
                  strokeWidth="1"
                />
                <text
                  x={lp.x}
                  y={lp.y + 3}
                  textAnchor="middle"
                  fill="#8ea3ba"
                  fontSize="9"
                  fontFamily="monospace"
                >
                  {ang > 0 ? `+${ang}°` : `${ang}°`}
                </text>
              </g>
            );
          })}

          {/* Baseline */}
          <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} stroke="#334963" strokeWidth="1" />

          {/* Polar radiation pattern */}
          <path
            d={patternPath}
            fill={metrics.beamLocked ? 'rgba(34, 197, 94, 0.22)' : 'rgba(34, 211, 238, 0.2)'}
            stroke={metrics.beamLocked ? '#22c55e' : '#22d3ee'}
            strokeWidth="2.2"
          />

          {/* Steering axis */}
          <line
            x1={cx}
            y1={cy}
            x2={steerLineEnd.x}
            y2={steerLineEnd.y}
            stroke="#fbbf24"
            strokeWidth="1.4"
            strokeDasharray="4 4"
          />

          {/* Target Voice Marker (cyan) */}
          <g>
            <circle
              cx={voicePos.x}
              cy={voicePos.y}
              r={7}
              fill="rgba(34, 211, 238, 0.25)"
              stroke="#22d3ee"
              strokeWidth="2"
            />
            <circle cx={voicePos.x} cy={voicePos.y} r={2.5} fill="#22d3ee" />
            <text
              x={voiceLabelPos.x}
              y={voiceLabelPos.y + 3}
              textAnchor="middle"
              fill="#22d3ee"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              Voce {scenario.voiceDeg > 0 ? `+${scenario.voiceDeg}°` : `${scenario.voiceDeg}°`}
            </text>
          </g>

          {/* Noise Source Marker(s) (red) */}
          {scenario.noiseDegs.map((nd) => {
            const np = polarToSvg(cx, cy, maxR + 4, nd);
            const nlp = polarToSvg(cx, cy, maxR + 20, nd);
            return (
              <g key={nd}>
                <circle
                  cx={np.x}
                  cy={np.y}
                  r={6.5}
                  fill="rgba(239, 68, 68, 0.26)"
                  stroke="#ef4444"
                  strokeWidth="2"
                />
                <line
                  x1={np.x - 3}
                  y1={np.y - 3}
                  x2={np.x + 3}
                  y2={np.y + 3}
                  stroke="#ef4444"
                  strokeWidth="1.6"
                />
                <line
                  x1={np.x - 3}
                  y1={np.y + 3}
                  x2={np.x + 3}
                  y2={np.y - 3}
                  stroke="#ef4444"
                  strokeWidth="1.6"
                />
                <text
                  x={nlp.x}
                  y={nlp.y + 3}
                  textAnchor="middle"
                  fill="#fca5a5"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  Rumore {nd > 0 ? `+${nd}°` : `${nd}°`}
                </text>
              </g>
            );
          })}

          {/* 4-Mic Linear Array (d = lambda/2) */}
          {[-1.5, -0.5, 0.5, 1.5].map((offset, idx) => {
            const mx = cx + offset * 18;
            return (
              <g key={idx}>
                <rect
                  x={mx - 4}
                  y={cy - 4}
                  width={8}
                  height={8}
                  rx={2}
                  fill="#182330"
                  stroke="#22d3ee"
                  strokeWidth="1.4"
                />
              </g>
            );
          })}
          <text
            x={cx}
            y={cy + 20}
            textAnchor="middle"
            fill="#8ea3ba"
            fontSize="9.5"
            fontFamily="monospace"
          >
            ULA N=4 • d = λ/2
          </text>
        </svg>
      </div>

      {/* Telemetry badges */}
      <div className="row-between">
        <div className="row">
          <span className="badge badge-cyan">
            <Mic size={13} /> Voce {metrics.voiceGainDb.toFixed(1)} dB
          </span>
          <span className="badge badge-danger">
            <Radio size={13} /> Atten. Rumore {metrics.noiseAttenDb.toFixed(1)} dB
          </span>
        </div>
        <span className={`badge mono ${metrics.beamLocked ? 'badge-success' : 'badge-amber'}`}>
          SIR Gain {metrics.sirGainDb >= 0 ? '+' : ''}
          {metrics.sirGainDb.toFixed(1)} dB
        </span>
      </div>

      <div
        className={`status-banner ${
          metrics.beamLocked ? 'status-ok badge-success' : 'status-warn badge-amber'
        }`}
        style={{
          padding: '10px 14px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${
            metrics.beamLocked ? 'rgba(34, 197, 94, 0.45)' : 'rgba(245, 158, 11, 0.45)'
          }`,
          background: metrics.beamLocked ? 'var(--success-soft)' : 'var(--amber-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.86rem',
          fontWeight: 600,
        }}
      >
        <span>
          {metrics.beamLocked
            ? 'BEAM LOCKED ✓ — Voce isolata, rumore soppresso'
            : `Punta la voce e ottieni SIR Gain ≥ ${scenario.minSirDb} dB`}
        </span>
        <span className="mono">SIR +{metrics.sirGainDb.toFixed(1)} dB</span>
      </div>

      <div className="stack">
        <label className="slider-row">
          <div className="slider-row-head">
            <span>Steering Angle θ</span>
            <span className="mono">{steerDeg > 0 ? `+${steerDeg}°` : `${steerDeg}°`}</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={-75}
            max={75}
            step={1}
            value={steerDeg}
            onChange={(e) => setSteerDeg(Number(e.target.value))}
          />
        </label>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Window / Taper (Lobi Laterali)</span>
            <span className="mono">{taper.toFixed(2)}</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={0}
            max={1}
            step={0.05}
            value={taper}
            onChange={(e) => setTaper(Number(e.target.value))}
          />
        </label>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Null Trim</span>
            <span className="mono">
              {nullTrimDeg > 0 ? `+${nullTrimDeg}°` : `${nullTrimDeg}°`}
            </span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={-20}
            max={20}
            step={1}
            value={nullTrimDeg}
            onChange={(e) => setNullTrimDeg(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
