import { Pause, Play } from 'lucide-react';
import type { BreathPattern } from '../types';

export interface BreathingOrbProps {
  pattern: BreathPattern;
  running: boolean;
  elapsedSec: number;
  onToggleRun: () => void;
}

type PhaseKey = 'inhale' | 'hold' | 'exhale' | 'rest';

type PhaseMeta = {
  key: PhaseKey;
  label: 'INSPIRA' | 'TRATTIENI' | 'ESPIRA' | 'PAUSA';
  duration: number;
};

const DIAL_TICKS = Array.from({ length: 60 }, (_, idx) => idx);

function easeSinusoidal(p: number): number {
  const clamped = Math.max(0, Math.min(1, p));
  return 0.5 - 0.5 * Math.cos(Math.PI * clamped);
}

function getPhaseVisuals(key: PhaseKey): {
  stroke: string;
  glowInner: string;
  glowOuter: string;
} {
  switch (key) {
    case 'inhale':
      return {
        stroke: '#22d3ee',
        glowInner: 'rgba(34, 211, 238, 0.36)',
        glowOuter: 'rgba(34, 211, 238, 0.02)',
      };
    case 'hold':
      return {
        stroke: '#f59e0b',
        glowInner: 'rgba(245, 158, 11, 0.34)',
        glowOuter: 'rgba(245, 158, 11, 0.02)',
      };
    case 'exhale':
      return {
        stroke: '#14b8a6',
        glowInner: 'rgba(20, 184, 166, 0.34)',
        glowOuter: 'rgba(34, 197, 94, 0.02)',
      };
    case 'rest':
      return {
        stroke: '#8ea4bc',
        glowInner: 'rgba(142, 164, 188, 0.24)',
        glowOuter: 'rgba(142, 164, 188, 0.02)',
      };
  }
}

function computeBreathState(
  pattern: BreathPattern,
  elapsedSec: number,
): {
  key: PhaseKey;
  label: PhaseMeta['label'];
  remainingSec: number;
  phaseProgress: number;
  expansion: number;
} {
  const rawPhases: PhaseMeta[] = [
    { key: 'inhale', label: 'INSPIRA', duration: Math.max(0, pattern.inhaleSec) },
    { key: 'hold', label: 'TRATTIENI', duration: Math.max(0, pattern.holdSec) },
    { key: 'exhale', label: 'ESPIRA', duration: Math.max(0, pattern.exhaleSec) },
    { key: 'rest', label: 'PAUSA', duration: Math.max(0, pattern.restSec) },
  ];

  const phases = rawPhases.filter((p) => p.duration > 0);
  if (phases.length === 0) {
    return {
      key: 'inhale',
      label: 'INSPIRA',
      remainingSec: 4,
      phaseProgress: 0,
      expansion: 0,
    };
  }

  const totalCycle = phases.reduce((acc, item) => acc + item.duration, 0);
  const safeElapsed = Math.max(0, elapsedSec);
  const posInCycle = safeElapsed % totalCycle;

  let cursor = 0;
  let current = phases[0];
  let elapsedInPhase = 0;

  for (const phase of phases) {
    if (posInCycle < cursor + phase.duration) {
      current = phase;
      elapsedInPhase = posInCycle - cursor;
      break;
    }
    cursor += phase.duration;
  }

  const phaseProgress = Math.max(0, Math.min(1, elapsedInPhase / current.duration));
  const remainingSec = Math.max(1, Math.ceil(current.duration - elapsedInPhase));

  let expansion = 0;
  if (current.key === 'inhale') {
    expansion = easeSinusoidal(phaseProgress);
  } else if (current.key === 'hold') {
    expansion = 1;
  } else if (current.key === 'exhale') {
    expansion = 1 - easeSinusoidal(phaseProgress);
  } else {
    expansion = 0;
  }

  return {
    key: current.key,
    label: current.label,
    remainingSec,
    phaseProgress,
    expansion,
  };
}

export function BreathingOrb({
  pattern,
  running,
  elapsedSec,
  onToggleRun,
}: BreathingOrbProps) {
  const state = computeBreathState(pattern, elapsedSec);
  const visuals = getPhaseVisuals(state.key);

  const size = 260;
  const center = size / 2;
  const ringRadius = 108;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - state.phaseProgress);

  const minOrbRadius = 58;
  const maxOrbRadius = 96;
  const currentRadius = minOrbRadius + (maxOrbRadius - minOrbRadius) * state.expansion;
  const haloRadius = currentRadius + 12;

  const isStarted = elapsedSec > 0.05;
  const cycleText = `${pattern.inhaleSec}s in · ${pattern.holdSec}s hold · ${pattern.exhaleSec}s out${
    pattern.restSec > 0 ? ` · ${pattern.restSec}s pausa` : ''
  }`;

  const buttonAriaLabel = running
    ? `Metti in pausa respirazione: fase ${state.label}, ${state.remainingSec} secondi`
    : isStarted
      ? `Riprendi respirazione: fase ${state.label}, ${state.remainingSec} secondi`
      : 'Avvia sessione di respirazione';

  return (
    <div className="zen-orb-wrap">
      <div className="zen-orb-stage">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="zen-orb-svg"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="zenOrbRadialHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={visuals.glowInner} />
              <stop offset="62%" stopColor={visuals.glowInner} stopOpacity="0.45" />
              <stop offset="100%" stopColor={visuals.glowOuter} />
            </radialGradient>
          </defs>

          {/* Outer precision instrument ticks */}
          {DIAL_TICKS.map((idx) => {
            const angleRad = ((idx * 6 - 90) * Math.PI) / 180;
            const isMajor = idx % 5 === 0;
            const innerR = isMajor ? 117 : 120;
            const outerR = isMajor ? 125 : 123.5;
            const x1 = center + Math.cos(angleRad) * innerR;
            const y1 = center + Math.sin(angleRad) * innerR;
            const x2 = center + Math.cos(angleRad) * outerR;
            const y2 = center + Math.sin(angleRad) * outerR;
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isMajor ? '#3c5572' : '#243447'}
                strokeWidth={isMajor ? 1.5 : 1}
                strokeLinecap="round"
              />
            );
          })}

          {/* Track ring & dashed max-expansion guide */}
          <circle
            cx={center}
            cy={center}
            r={ringRadius}
            fill="none"
            stroke="#172230"
            strokeWidth={5}
          />
          <circle
            cx={center}
            cy={center}
            r={maxOrbRadius}
            fill="none"
            stroke="#243447"
            strokeDasharray="3 6"
            strokeWidth={1}
          />

          {/* Continuous phase progress arc */}
          <circle
            cx={center}
            cy={center}
            r={ringRadius}
            fill="none"
            stroke={visuals.stroke}
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={ringDashOffset}
            transform={`rotate(-90 ${center} ${center})`}
            style={{ transition: 'stroke 0.25s ease' }}
          />

          {/* Expanding / contracting radial halo */}
          <circle
            cx={center}
            cy={center}
            r={haloRadius}
            fill="url(#zenOrbRadialHalo)"
            style={{ transition: running ? undefined : 'r 0.25s ease' }}
          />

          {/* Breathing wave ring */}
          <circle
            cx={center}
            cy={center}
            r={currentRadius}
            fill="rgba(17, 25, 35, 0.32)"
            stroke={visuals.stroke}
            strokeWidth={2}
            strokeOpacity={0.85}
            style={{ transition: running ? 'stroke 0.25s ease' : 'r 0.25s ease, stroke 0.25s ease' }}
          />
        </svg>

        <button
          type="button"
          className="zen-orb-btn"
          onClick={onToggleRun}
          aria-label={buttonAriaLabel}
          style={{
            borderColor: running || isStarted ? visuals.stroke : 'rgba(34, 211, 238, 0.65)',
          }}
        >
          {running ? (
            <>
              <span
                className="mono"
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  letterSpacing: '0.09em',
                  color: visuals.stroke,
                }}
              >
                {state.label}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: '1.85rem',
                  fontWeight: 800,
                  lineHeight: 1.05,
                  color: 'var(--text)',
                }}
              >
                {state.remainingSec}s
              </span>
              <span
                className="mono muted"
                style={{
                  fontSize: '0.66rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  marginTop: 2,
                }}
              >
                <Pause size={11} aria-hidden="true" />
                <span>PAUSA</span>
              </span>
            </>
          ) : isStarted ? (
            <>
              <span
                className="mono"
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: visuals.stroke,
                }}
              >
                {state.label}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: '1.7rem',
                  fontWeight: 800,
                  lineHeight: 1.05,
                  color: 'var(--text)',
                }}
              >
                {state.remainingSec}s
              </span>
              <span
                className="mono"
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: 'var(--accent)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  marginTop: 2,
                }}
              >
                <Play size={11} aria-hidden="true" />
                <span>START</span>
              </span>
            </>
          ) : (
            <>
              <Play size={22} color="#22d3ee" aria-hidden="true" />
              <span
                className="mono"
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  letterSpacing: '0.1em',
                  color: 'var(--text)',
                  marginTop: 2,
                }}
              >
                START
              </span>
              <span
                className="mono muted"
                style={{
                  fontSize: '0.72rem',
                }}
              >
                {pattern.inhaleSec}-{pattern.holdSec}-{pattern.exhaleSec}
                {pattern.restSec > 0 ? `-${pattern.restSec}` : ''}
              </span>
            </>
          )}
        </button>
      </div>

      <div className="mono muted" style={{ fontSize: '0.74rem', marginTop: 4, textAlign: 'center' }}>
        {cycleText}
      </div>
    </div>
  );
}
