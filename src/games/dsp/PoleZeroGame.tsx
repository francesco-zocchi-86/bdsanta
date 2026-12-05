import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';

type PoleZeroChallengeId = 'lowpass' | 'calm' | 'notch';

interface ChallengeConfig {
  id: PoleZeroChallengeId;
  label: string;
  description: string;
  initR: number;
  initThetaDeg: number;
  initPhiDeg: number;
}

const CHALLENGES: ReadonlyArray<ChallengeConfig> = [
  {
    id: 'lowpass',
    label: 'Instabile → Passa-Basso',
    description: 'Porta i poli dentro |z|<1 a bassa frequenza e gli zeri verso π.',
    initR: 1.08,
    initThetaDeg: 42,
    initPhiDeg: 140,
  },
  {
    id: 'calm',
    label: 'Risonanza Estrema → Calma',
    description: 'Riduci il raggio dei poli per smorzare il picco dentro la maschera.',
    initR: 0.98,
    initThetaDeg: 68,
    initPhiDeg: 160,
  },
  {
    id: 'notch',
    label: 'Notch + Stabilizzazione',
    description: 'Stabilizza i poli e sposta gli zeri sul disturbo (~100°) nella maschera.',
    initR: 1.06,
    initThetaDeg: 85,
    initPhiDeg: 28,
  },
];

const FREQ_SAMPLES = 120;
const DB_MIN = -36;
const DB_MAX = 20;
const GAIN_SCALE = 0.2;
const MAX_STABLE_R = 0.92;

function getChallenge(id: PoleZeroChallengeId): ChallengeConfig {
  return CHALLENGES.find((c) => c.id === id) ?? CHALLENGES[0];
}

function evalMagDb(omegaRad: number, r: number, thetaRad: number, phiRad: number): number {
  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cos2W = Math.cos(2 * omegaRad);
  const sin2W = Math.sin(2 * omegaRad);

  const cosPhi = Math.cos(phiRad);
  const bRe = 1 - 2 * cosPhi * cosW + cos2W;
  const bIm = 2 * cosPhi * sinW - sin2W;

  const cosTheta = Math.cos(thetaRad);
  const r2 = r * r;
  const aRe = 1 - 2 * r * cosTheta * cosW + r2 * cos2W;
  const aIm = 2 * r * cosTheta * sinW - r2 * sin2W;

  const numSq = bRe * bRe + bIm * bIm;
  const denSq = aRe * aRe + aIm * aIm + 1e-10;
  const mag = GAIN_SCALE * Math.sqrt(numSq / denSq);
  return 20 * Math.log10(Math.max(1e-4, mag));
}

function getMaskBoundsDb(
  challengeId: PoleZeroChallengeId,
  deg: number,
): { upperDb: number; lowerDb: number } {
  if (challengeId === 'lowpass') {
    const upperDb = deg <= 55 ? 11.5 : deg >= 115 ? -3.0 : 11.5 - ((deg - 55) / 60) * 14.5;
    const lowerDb = deg <= 35 ? -6.0 : -36.0;
    return { upperDb, lowerDb };
  }
  if (challengeId === 'calm') {
    const upperDb = 7.5;
    const lowerDb = deg <= 110 ? -12.0 : -36.0;
    return { upperDb, lowerDb };
  }
  // notch
  const inNotch = deg >= 94 && deg <= 106;
  const upperDb = inNotch ? -12.0 : 8.0;
  const lowerDb = -36.0;
  return { upperDb, lowerDb };
}

export function PoleZeroGame() {
  const [challengeId, setChallengeId] = useState<PoleZeroChallengeId>('lowpass');
  const [poleR, setPoleR] = useState<number>(1.08);
  const [poleThetaDeg, setPoleThetaDeg] = useState<number>(42);
  const [zeroPhiDeg, setZeroPhiDeg] = useState<number>(140);

  const challenge = useMemo(() => getChallenge(challengeId), [challengeId]);

  const analysis = useMemo(() => {
    const thetaRad = (poleThetaDeg * Math.PI) / 180;
    const phiRad = (zeroPhiDeg * Math.PI) / 180;

    const points: Array<{ deg: number; db: number; upperDb: number; lowerDb: number }> = [];
    let peakDb = -60;
    let maskViolations = 0;

    for (let i = 0; i <= FREQ_SAMPLES; i += 1) {
      const deg = (i / FREQ_SAMPLES) * 180;
      const omega = (deg * Math.PI) / 180;
      const db = evalMagDb(omega, poleR, thetaRad, phiRad);
      const { upperDb, lowerDb } = getMaskBoundsDb(challengeId, deg);
      points.push({ deg, db, upperDb, lowerDb });
      if (db > peakDb) {
        peakDb = db;
      }
      if (db > upperDb || db < lowerDb) {
        maskViolations += 1;
      }
    }

    const isRadiusStable = poleR <= MAX_STABLE_R;
    const hasPassbandEnergy = challengeId !== 'notch' || peakDb >= -4.0;
    const inTargetMask = maskViolations === 0 && hasPassbandEnergy;
    const isBiboStableAndSolved = isRadiusStable && inTargetMask;

    return {
      points,
      peakDb,
      isRadiusStable,
      inTargetMask,
      isBiboStableAndSolved,
    };
  }, [challengeId, poleR, poleThetaDeg, zeroPhiDeg]);

  const handleSelectChallenge = (id: PoleZeroChallengeId) => {
    const cfg = getChallenge(id);
    setChallengeId(id);
    setPoleR(cfg.initR);
    setPoleThetaDeg(cfg.initThetaDeg);
    setZeroPhiDeg(cfg.initPhiDeg);
  };

  // Z-Plane SVG geometry
  const zSize = 220;
  const zCx = zSize / 2;
  const zCy = zSize / 2;
  const zUnitR = 76;

  const poleThetaRad = (poleThetaDeg * Math.PI) / 180;
  const zeroPhiRad = (zeroPhiDeg * Math.PI) / 180;

  const poleX = zCx + poleR * Math.cos(poleThetaRad) * zUnitR;
  const poleYTop = zCy - poleR * Math.sin(poleThetaRad) * zUnitR;
  const poleYBot = zCy + poleR * Math.sin(poleThetaRad) * zUnitR;

  const zeroX = zCx + Math.cos(zeroPhiRad) * zUnitR;
  const zeroYTop = zCy - Math.sin(zeroPhiRad) * zUnitR;
  const zeroYBot = zCy + Math.sin(zeroPhiRad) * zUnitR;

  const poleColor = poleR >= 1 ? '#ef4444' : '#22c55e';

  // Frequency Response SVG geometry
  const fW = 300;
  const fH = 220;
  const fPadL = 30;
  const fPadR = 10;
  const fPadT = 14;
  const fPadB = 24;
  const fPlotW = fW - fPadL - fPadR;
  const fPlotH = fH - fPadT - fPadB;

  const degToX = (deg: number) => fPadL + (deg / 180) * fPlotW;
  const dbToY = (db: number) => {
    const clamped = Math.max(DB_MIN, Math.min(DB_MAX, db));
    const norm = (clamped - DB_MIN) / (DB_MAX - DB_MIN);
    return fPadT + fPlotH * (1 - norm);
  };

  const responsePath = analysis.points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${degToX(pt.deg).toFixed(1)},${dbToY(pt.db).toFixed(1)}`)
    .join(' ');

  const maskPolygonPoints = [
    ...analysis.points.map((pt) => `${degToX(pt.deg).toFixed(1)},${dbToY(pt.upperDb).toFixed(1)}`),
    ...[...analysis.points]
      .reverse()
      .map((pt) => `${degToX(pt.deg).toFixed(1)},${dbToY(pt.lowerDb).toFixed(1)}`),
  ].join(' ');

  return (
    <div className="panel stack">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Pole-Zero Explorer</h3>
          <p className="panel-subtitle">{challenge.description}</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => handleSelectChallenge(challengeId)}
          aria-label="Reset sfida"
        >
          <RotateCcw size={17} />
        </button>
      </div>

      <div className="row" role="tablist" aria-label="Sfide Pole-Zero">
        {CHALLENGES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={challengeId === c.id}
            className={`chip ${challengeId === c.id ? 'chip-active' : ''}`}
            onClick={() => handleSelectChallenge(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid-2">
        {/* Left: Z-Plane SVG */}
        <div
          style={{
            background: '#090e14',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md)',
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div className="row-between" style={{ width: '100%', fontSize: '0.78rem' }}>
            <span className="mono muted">Piano Z</span>
            <span className="mono" style={{ color: poleColor }}>
              |p| = {poleR.toFixed(2)}
            </span>
          </div>
          <svg
            viewBox={`0 0 ${zSize} ${zSize}`}
            style={{ width: '100%', maxWidth: 220, height: 'auto', display: 'block' }}
            role="img"
            aria-label="Diagramma Poli e Zeri nel Piano Z"
          >
            {/* Axes */}
            <line x1={12} y1={zCy} x2={zSize - 12} y2={zCy} stroke="#334963" strokeWidth="1" />
            <line x1={zCx} y1={12} x2={zCx} y2={zSize - 12} stroke="#334963" strokeWidth="1" />
            <text x={zSize - 24} y={zCy - 5} fill="#8ea3ba" fontSize="9" fontFamily="monospace">
              Re
            </text>
            <text x={zCx + 5} y={20} fill="#8ea3ba" fontSize="9" fontFamily="monospace">
              Im
            </text>

            {/* Inner 0.5 circle */}
            <circle
              cx={zCx}
              cy={zCy}
              r={zUnitR * 0.5}
              fill="none"
              stroke="rgba(51, 73, 99, 0.45)"
              strokeWidth="1"
            />
            {/* Unit Circle |z| = 1 */}
            <circle
              cx={zCx}
              cy={zCy}
              r={zUnitR}
              fill="rgba(34, 197, 94, 0.04)"
              stroke="#8ea3ba"
              strokeWidth="1.4"
              strokeDasharray="4 4"
            />

            {/* Conjugate Zeros (cyan circles) */}
            <circle
              cx={zeroX}
              cy={zeroYTop}
              r={5.5}
              fill="#090e14"
              stroke="#22d3ee"
              strokeWidth="2.2"
            />
            <circle
              cx={zeroX}
              cy={zeroYBot}
              r={5.5}
              fill="#090e14"
              stroke="#22d3ee"
              strokeWidth="2.2"
            />

            {/* Conjugate Poles (X markers: red if r>=1, green if r<1) */}
            {[poleYTop, poleYBot].map((py, idx) => (
              <g key={idx} stroke={poleColor} strokeWidth="2.5" strokeLinecap="round">
                <line x1={poleX - 5} y1={py - 5} x2={poleX + 5} y2={py + 5} />
                <line x1={poleX - 5} y1={py + 5} x2={poleX + 5} y2={py - 5} />
              </g>
            ))}
          </svg>
        </div>

        {/* Right: Frequency Response |H(e^jω)| SVG */}
        <div
          style={{
            background: '#090e14',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md)',
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div className="row-between" style={{ width: '100%', fontSize: '0.78rem' }}>
            <span className="mono muted">|H(e^jω)| = |B(z)/A(z)|</span>
            <span className="mono">Picco {analysis.peakDb.toFixed(1)} dB</span>
          </div>
          <svg
            viewBox={`0 0 ${fW} ${fH}`}
            style={{ width: '100%', height: 'auto', display: 'block' }}
            role="img"
            aria-label="Risposta in Frequenza del Filtro"
          >
            {/* Grid dB lines */}
            {[12, 0, -12, -24].map((dbTick) => {
              const y = dbToY(dbTick);
              return (
                <g key={dbTick}>
                  <line
                    x1={fPadL}
                    y1={y}
                    x2={fW - fPadR}
                    y2={y}
                    stroke={dbTick === 0 ? 'rgba(142, 163, 186, 0.45)' : 'rgba(51, 73, 99, 0.35)'}
                    strokeWidth="1"
                  />
                  <text
                    x={2}
                    y={y + 3}
                    fill="#8ea3ba"
                    fontSize="9"
                    fontFamily="monospace"
                  >
                    {dbTick}
                  </text>
                </g>
              );
            })}

            {/* Omega axis ticks */}
            {[0, 45, 90, 135, 180].map((degTick) => {
              const x = degToX(degTick);
              return (
                <g key={degTick}>
                  <line
                    x1={x}
                    y1={fPadT}
                    x2={x}
                    y2={fH - fPadB}
                    stroke="rgba(51, 73, 99, 0.35)"
                    strokeWidth="1"
                  />
                  <text
                    x={degTick === 180 ? x - 18 : degTick === 0 ? x : x - 8}
                    y={fH - 6}
                    fill="#8ea3ba"
                    fontSize="9"
                    fontFamily="monospace"
                  >
                    {degTick}°
                  </text>
                </g>
              );
            })}

            {/* Target response mask corridor */}
            <polygon
              points={maskPolygonPoints}
              fill="rgba(34, 197, 94, 0.14)"
              stroke="rgba(34, 197, 94, 0.45)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />

            {/* Magnitude curve */}
            <path
              d={responsePath}
              fill="none"
              stroke={poleR >= 1 ? '#ef4444' : analysis.inTargetMask ? '#22c55e' : '#22d3ee'}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      <div
        className={`status-banner ${
          analysis.isBiboStableAndSolved ? 'status-ok badge-success' : 'status-warn badge-amber'
        }`}
        style={{
          padding: '10px 14px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${
            analysis.isBiboStableAndSolved
              ? 'rgba(34, 197, 94, 0.45)'
              : poleR >= 1
                ? 'rgba(239, 68, 68, 0.5)'
                : 'rgba(245, 158, 11, 0.45)'
          }`,
          background: analysis.isBiboStableAndSolved
            ? 'var(--success-soft)'
            : poleR >= 1
              ? 'var(--danger-soft)'
              : 'var(--amber-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.86rem',
          fontWeight: 600,
        }}
      >
        <span>
          {analysis.isBiboStableAndSolved
            ? 'BIBO STABLE ✓ — Poli stabili e risposta nella maschera'
            : poleR >= 1
              ? 'INSTABILE (r ≥ 1) — Porta i poli dentro il cerchio unitario'
              : !analysis.isRadiusStable
                ? `Quasi stabile: riduci r ≤ ${MAX_STABLE_R}`
                : 'Stabile! Centra la curva nella maschera verde'}
        </span>
        <span className="mono">r={poleR.toFixed(2)}</span>
      </div>

      <div className="stack">
        <label className="slider-row">
          <div className="slider-row-head">
            <span>Raggio Poli r</span>
            <span className="mono" style={{ color: poleColor }}>
              r = {poleR.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={0.2}
            max={1.25}
            step={0.01}
            value={poleR}
            onChange={(e) => setPoleR(Number(e.target.value))}
          />
        </label>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Angolo Poli θ</span>
            <span className="mono">±{poleThetaDeg}°</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={10}
            max={165}
            step={1}
            value={poleThetaDeg}
            onChange={(e) => setPoleThetaDeg(Number(e.target.value))}
          />
        </label>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Angolo Zeri φ</span>
            <span className="mono">±{zeroPhiDeg}°</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={15}
            max={175}
            step={1}
            value={zeroPhiDeg}
            onChange={(e) => setZeroPhiDeg(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
