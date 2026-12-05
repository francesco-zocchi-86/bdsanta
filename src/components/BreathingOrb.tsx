import type { BreathPattern } from '../types';

export interface BreathingOrbProps {
  pattern: BreathPattern;
  running: boolean;
  elapsedSec: number;
}

type PhaseKey = 'inhale' | 'hold' | 'exhale' | 'rest';

type PhaseItem = {
  key: PhaseKey;
  label: 'Inspira' | 'Trattieni' | 'Espira' | 'Pausa';
  duration: number;
};

function easeInOutSine(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * clamped) - 1) / 2;
}

function computeBreathState(pattern: BreathPattern, elapsedSec: number): {
  label: string;
  key: PhaseKey;
  remainingSec: number;
  phaseProgress: number;
  scale: number;
} {
  const rawPhases: PhaseItem[] = [
    { key: 'inhale', label: 'Inspira', duration: Math.max(0, pattern.inhaleSec) },
    { key: 'hold', label: 'Trattieni', duration: Math.max(0, pattern.holdSec) },
    { key: 'exhale', label: 'Espira', duration: Math.max(0, pattern.exhaleSec) },
    { key: 'rest', label: 'Pausa', duration: Math.max(0, pattern.restSec) },
  ];

  const phases = rawPhases.filter((p) => p.duration > 0);
  if (phases.length === 0) {
    return {
      label: 'Inspira',
      key: 'inhale',
      remainingSec: 4,
      phaseProgress: 0,
      scale: 0.65,
    };
  }

  const totalCycle = phases.reduce((acc, p) => acc + p.duration, 0);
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

  const minScale = 0.48;
  const maxScale = 1.0;
  let scale = minScale;

  if (current.key === 'inhale') {
    scale = minScale + (maxScale - minScale) * easeInOutSine(phaseProgress);
  } else if (current.key === 'hold') {
    scale = maxScale;
  } else if (current.key === 'exhale') {
    scale = maxScale - (maxScale - minScale) * easeInOutSine(phaseProgress);
  } else {
    scale = minScale;
  }

  return {
    label: current.label,
    key: current.key,
    remainingSec,
    phaseProgress,
    scale,
  };
}

export function BreathingOrb({ pattern, running, elapsedSec }: BreathingOrbProps) {
  const state = computeBreathState(pattern, elapsedSec);
  const size = 220;
  const center = size / 2;
  const maxOrbRadius = 74;
  const currentRadius = maxOrbRadius * state.scale;

  const ringRadius = 96;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - state.phaseProgress);

  const ringStroke =
    state.key === 'hold'
      ? '#fbbf24'
      : state.key === 'exhale'
        ? '#06b6d4'
        : state.key === 'rest'
          ? '#8ea3ba'
          : '#22d3ee';

  return (
    <div className="breathing-orb-wrap">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`Guida respiro: ${state.label}, ${state.remainingSec} secondi`}
      >
        <defs>
          <radialGradient id="andreacalmOrbGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(34, 211, 238, 0.45)" />
            <stop offset="68%" stopColor="rgba(6, 182, 212, 0.22)" />
            <stop offset="100%" stopColor="rgba(6, 182, 212, 0.03)" />
          </radialGradient>
        </defs>

        {/* Outer reference tracks */}
        <circle
          cx={center}
          cy={center}
          r={ringRadius}
          fill="none"
          stroke="#1e2c3c"
          strokeWidth={4}
        />
        <circle
          cx={center}
          cy={center}
          r={maxOrbRadius}
          fill="none"
          stroke="#243447"
          strokeDasharray="4 5"
          strokeWidth={1}
        />

        {/* Phase progress arc */}
        <circle
          cx={center}
          cy={center}
          r={ringRadius}
          fill="none"
          stroke={ringStroke}
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeDasharray={ringCircumference}
          strokeDashoffset={ringDashOffset}
          transform={`rotate(-90 ${center} ${center})`}
          style={{ transition: running ? 'stroke-dashoffset 0.12s linear, stroke 0.2s ease' : undefined }}
        />

        {/* Expanding / contracting breathing orb */}
        <circle
          cx={center}
          cy={center}
          r={currentRadius}
          fill="url(#andreacalmOrbGlow)"
          stroke={ringStroke}
          strokeWidth={2.5}
          style={{
            transition: running ? 'r 0.12s linear, stroke 0.2s ease' : 'r 0.25s ease',
          }}
        />

        {/* Inner core */}
        <circle
          cx={center}
          cy={center}
          r={Math.max(26, currentRadius * 0.56)}
          fill="rgba(11, 16, 22, 0.72)"
          stroke="rgba(34, 211, 238, 0.35)"
          strokeWidth={1}
        />

        <text
          x={center}
          y={center - 8}
          textAnchor="middle"
          fill="#e6eef7"
          fontSize="16"
          fontWeight="700"
        >
          {state.label}
        </text>
        <text
          x={center}
          y={center + 18}
          textAnchor="middle"
          fill={ringStroke}
          fontSize="22"
          fontWeight="700"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {state.remainingSec}s
        </text>
      </svg>

      <div className="row muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
        <span className="mono">
          Ciclo: {pattern.inhaleSec}s in · {pattern.holdSec}s hold · {pattern.exhaleSec}s out ·{' '}
          {pattern.restSec}s pausa
        </span>
        <span>{running ? '• Attivo' : '• In pausa'}</span>
      </div>
    </div>
  );
}
