import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { BreathPattern } from '../types';

export interface BreathingOrbProps {
  pattern: BreathPattern;
  running: boolean;
  elapsedSec: number;
  onToggleRun: () => void;
  theme?: string;
}

type OrbThemeId =
  | 'morning-boot'
  | 'pre-meeting-buffer'
  | 'emergency-cooling'
  | 'incremental-peace'
  | 'smart-working-reset';

type PhaseKey = 'inhale' | 'hold' | 'exhale' | 'rest';

type PhaseMeta = {
  key: PhaseKey;
  label: 'INSPIRA' | 'TRATTIENI' | 'ESPIRA' | 'PAUSA';
  duration: number;
};

type BreathState = {
  key: PhaseKey;
  label: PhaseMeta['label'];
  remainingSec: number;
  phaseProgress: number;
  expansion: number;
};

type ParticleSlot = 0 | 1 | 2;

type Particle = {
  angle: number;
  normDist: number;
  ascX: number;
  ascY: number;
  ascSpeed: number;
  angularFactor: number;
  radialFactor: number;
  size: number;
  alpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
  slot: ParticleSlot;
};

type RippleWave = {
  progress: number;
  speed: number;
  maxAlpha: number;
  wide: boolean;
};

type PhaseWeights = {
  inhale: number;
  hold: number;
  exhale: number;
  rest: number;
  idle: number;
};

type Rgb = readonly [number, number, number];

type ThemeSpec = {
  id: OrbThemeId;
  backdropA: Rgb;
  backdropB: Rgb;
  goldHairline: Rgb;
  tip: Record<keyof PhaseWeights, Rgb>;
  mid: Record<keyof PhaseWeights, Rgb>;
  deep: Record<keyof PhaseWeights, Rgb>;
  ripplePrimary: Rgb;
  rippleSecondary: Rgb;
  particleColors: readonly [Rgb, Rgb, Rgb];
  buttonIdleBorder: string;
  buttonIdleGlow: string;
  buttonIdleLabel: string;
  buttonPlayColor: string;
};

type SimState = {
  time: number;
  smoothExpansion: number;
  smoothProgress: number;
  outerRot: number;
  innerRot: number;
  exhaleRippleClock: number;
  prevKey: PhaseKey | 'idle';
  weights: PhaseWeights;
  particles: Particle[];
  ripples: RippleWave[];
};

const PARTICLE_COUNT = 38;
const TICK_COUNT = 60;
const GOLD_RGB: Rgb = [212, 175, 55];
const CHAMPAGNE_RGB: Rgb = [246, 226, 156];

const THEME_SPECS: Record<OrbThemeId, ThemeSpec> = {
  'morning-boot': {
    id: 'morning-boot',
    backdropA: [212, 175, 55],
    backdropB: [0, 196, 232],
    goldHairline: [212, 175, 55],
    tip: {
      inhale: [248, 236, 184],
      hold: [255, 244, 200],
      exhale: [182, 248, 255],
      rest: [190, 184, 152],
      idle: [246, 226, 156],
    },
    mid: {
      inhale: [212, 175, 55],
      hold: [245, 198, 72],
      exhale: [0, 224, 250],
      rest: [118, 138, 168],
      idle: [204, 174, 88],
    },
    deep: {
      inhale: [28, 108, 156],
      hold: [148, 112, 34],
      exhale: [18, 96, 146],
      rest: [34, 58, 94],
      idle: [24, 92, 144],
    },
    ripplePrimary: [246, 226, 156],
    rippleSecondary: [0, 230, 255],
    particleColors: [
      [246, 226, 156],
      [0, 230, 255],
      [255, 246, 214],
    ],
    buttonIdleBorder: 'rgba(212, 175, 55, 0.58)',
    buttonIdleGlow: 'rgba(212, 175, 55, 0.25)',
    buttonIdleLabel: '#F6E29C',
    buttonPlayColor: '#F6E29C',
  },
  'pre-meeting-buffer': {
    id: 'pre-meeting-buffer',
    backdropA: [0, 214, 245],
    backdropB: [148, 163, 184],
    goldHairline: [212, 175, 55],
    tip: {
      inhale: [218, 248, 255],
      hold: [246, 226, 156],
      exhale: [196, 232, 248],
      rest: [158, 182, 206],
      idle: [210, 244, 255],
    },
    mid: {
      inhale: [0, 230, 255],
      hold: [203, 213, 225],
      exhale: [56, 189, 248],
      rest: [100, 128, 162],
      idle: [34, 211, 238],
    },
    deep: {
      inhale: [24, 82, 156],
      hold: [52, 86, 134],
      exhale: [20, 68, 128],
      rest: [30, 48, 82],
      idle: [28, 76, 138],
    },
    ripplePrimary: [0, 230, 255],
    rippleSecondary: [203, 213, 225],
    particleColors: [
      [0, 230, 255],
      [203, 213, 225],
      [212, 175, 55],
    ],
    buttonIdleBorder: 'rgba(0, 230, 255, 0.54)',
    buttonIdleGlow: 'rgba(0, 230, 255, 0.24)',
    buttonIdleLabel: '#BAE6FD',
    buttonPlayColor: '#7DD3FC',
  },
  'emergency-cooling': {
    id: 'emergency-cooling',
    backdropA: [0, 230, 255],
    backdropB: [20, 184, 166],
    goldHairline: [212, 175, 55],
    tip: {
      inhale: [214, 254, 255],
      hold: [244, 242, 198],
      exhale: [165, 250, 242],
      rest: [142, 204, 224],
      idle: [194, 252, 252],
    },
    mid: {
      inhale: [0, 230, 255],
      hold: [45, 212, 191],
      exhale: [24, 206, 206],
      rest: [64, 146, 176],
      idle: [14, 214, 224],
    },
    deep: {
      inhale: [16, 98, 164],
      hold: [14, 124, 132],
      exhale: [12, 84, 134],
      rest: [22, 56, 92],
      idle: [16, 92, 146],
    },
    ripplePrimary: [0, 230, 255],
    rippleSecondary: [94, 234, 212],
    particleColors: [
      [207, 250, 254],
      [0, 230, 255],
      [94, 234, 212],
    ],
    buttonIdleBorder: 'rgba(0, 230, 255, 0.58)',
    buttonIdleGlow: 'rgba(20, 184, 166, 0.28)',
    buttonIdleLabel: '#A5F3FC',
    buttonPlayColor: '#67E8F9',
  },
  'incremental-peace': {
    id: 'incremental-peace',
    backdropA: [16, 185, 129],
    backdropB: [212, 175, 55],
    goldHairline: [212, 175, 55],
    tip: {
      inhale: [167, 243, 208],
      hold: [246, 226, 156],
      exhale: [110, 231, 183],
      rest: [134, 192, 176],
      idle: [152, 240, 202],
    },
    mid: {
      inhale: [16, 185, 129],
      hold: [52, 211, 153],
      exhale: [14, 164, 118],
      rest: [58, 128, 116],
      idle: [16, 185, 129],
    },
    deep: {
      inhale: [12, 92, 76],
      hold: [78, 112, 46],
      exhale: [10, 74, 68],
      rest: [24, 56, 62],
      idle: [14, 82, 72],
    },
    ripplePrimary: [16, 185, 129],
    rippleSecondary: [246, 226, 156],
    particleColors: [
      [110, 231, 183],
      [246, 226, 156],
      [167, 243, 208],
    ],
    buttonIdleBorder: 'rgba(16, 185, 129, 0.56)',
    buttonIdleGlow: 'rgba(16, 185, 129, 0.26)',
    buttonIdleLabel: '#A7F3D0',
    buttonPlayColor: '#6EE7B7',
  },
  'smart-working-reset': {
    id: 'smart-working-reset',
    backdropA: [167, 139, 250],
    backdropB: [212, 175, 55],
    goldHairline: [212, 175, 55],
    tip: {
      inhale: [221, 214, 254],
      hold: [246, 226, 156],
      exhale: [196, 181, 253],
      rest: [148, 152, 206],
      idle: [216, 204, 254],
    },
    mid: {
      inhale: [167, 139, 250],
      hold: [212, 175, 55],
      exhale: [139, 112, 236],
      rest: [88, 92, 156],
      idle: [152, 128, 242],
    },
    deep: {
      inhale: [38, 42, 108],
      hold: [82, 58, 92],
      exhale: [28, 34, 88],
      rest: [22, 28, 64],
      idle: [34, 38, 98],
    },
    ripplePrimary: [167, 139, 250],
    rippleSecondary: [246, 226, 156],
    particleColors: [
      [221, 214, 254],
      [246, 226, 156],
      [167, 139, 250],
    ],
    buttonIdleBorder: 'rgba(167, 139, 250, 0.58)',
    buttonIdleGlow: 'rgba(167, 139, 250, 0.26)',
    buttonIdleLabel: '#DDD6FE',
    buttonPlayColor: '#C4B5FD',
  },
};

function resolveOrbTheme(theme?: string): OrbThemeId {
  switch (theme) {
    case 'morning-boot':
    case 'pre-meeting-buffer':
    case 'emergency-cooling':
    case 'incremental-peace':
    case 'smart-working-reset':
      return theme;
    default:
      return 'incremental-peace';
  }
}

function easeSinusoidal(p: number): number {
  const clamped = Math.max(0, Math.min(1, p));
  return 0.5 - 0.5 * Math.cos(Math.PI * clamped);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function rgbaStr(rgb: Rgb, alpha: number): string {
  const r = Math.round(rgb[0]);
  const g = Math.round(rgb[1]);
  const b = Math.round(rgb[2]);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function blendRgb(table: Record<keyof PhaseWeights, Rgb>, w: PhaseWeights): Rgb {
  const r =
    table.inhale[0] * w.inhale +
    table.hold[0] * w.hold +
    table.exhale[0] * w.exhale +
    table.rest[0] * w.rest +
    table.idle[0] * w.idle;
  const g =
    table.inhale[1] * w.inhale +
    table.hold[1] * w.hold +
    table.exhale[1] * w.exhale +
    table.rest[1] * w.rest +
    table.idle[1] * w.idle;
  const b =
    table.inhale[2] * w.inhale +
    table.hold[2] * w.hold +
    table.exhale[2] * w.exhale +
    table.rest[2] * w.rest +
    table.idle[2] * w.idle;
  return [r, g, b];
}

function computeBreathState(pattern: BreathPattern, elapsedSec: number): BreathState {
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
  const safeElapsed = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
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

function createInitialParticles(): Particle[] {
  const goldenAngle = 2.399963229728653;
  const particles: Particle[] = [];

  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const t = (i + 0.5) / PARTICLE_COUNT;
    const angle = (i * goldenAngle) % (Math.PI * 2);
    const normDist = 0.28 + 0.62 * Math.sqrt(t);
    const dir = i % 2 === 0 ? 1 : -1;
    const slot = (i % 3) as ParticleSlot;

    particles.push({
      angle,
      normDist,
      ascX: Math.cos(angle) * (0.22 + 0.62 * ((i * 13) % 17) / 16),
      ascY: -0.78 + (1.56 * ((i * 7) % PARTICLE_COUNT)) / (PARTICLE_COUNT - 1),
      ascSpeed: 0.085 + ((i * 5) % 7) * 0.014,
      angularFactor: dir * (0.65 + ((i * 7) % 5) * 0.14),
      radialFactor: 0.72 + ((i * 11) % 7) * 0.08,
      size: i % 5 === 0 ? 3.2 : i % 3 === 0 ? 2.2 : 1.4,
      alpha: i % 4 === 0 ? 0.74 : 0.44 + ((i * 3) % 4) * 0.08,
      twinklePhase: (i * 1.7) % (Math.PI * 2),
      twinkleSpeed: 1.1 + ((i * 5) % 6) * 0.28,
      slot,
    });
  }

  return particles;
}

function getButtonAccent(
  key: PhaseKey,
  running: boolean,
  spec: ThemeSpec,
): {
  border: string;
  glow: string;
  labelColor: string;
  playColor: string;
} {
  if (!running) {
    return {
      border: spec.buttonIdleBorder,
      glow: spec.buttonIdleGlow,
      labelColor: spec.buttonIdleLabel,
      playColor: spec.buttonPlayColor,
    };
  }
  switch (key) {
    case 'inhale':
      return {
        border: rgbaStr(spec.tip.inhale, 0.7),
        glow: rgbaStr(spec.mid.inhale, 0.34),
        labelColor: rgbaStr(spec.tip.inhale, 0.96),
        playColor: spec.buttonPlayColor,
      };
    case 'hold':
      return {
        border: 'rgba(246, 226, 156, 0.74)',
        glow: 'rgba(212, 175, 55, 0.32)',
        labelColor: '#FEF3C7',
        playColor: '#F6E29C',
      };
    case 'exhale':
      return {
        border: rgbaStr(spec.tip.exhale, 0.64),
        glow: rgbaStr(spec.mid.exhale, 0.28),
        labelColor: rgbaStr(spec.tip.exhale, 0.94),
        playColor: spec.buttonPlayColor,
      };
    case 'rest':
      return {
        border: 'rgba(148, 186, 216, 0.44)',
        glow: 'rgba(71, 128, 168, 0.2)',
        labelColor: '#CBD5E1',
        playColor: spec.buttonPlayColor,
      };
  }
}

/**
 * Classic organic lotus petal crown (used for Loto Smeraldo, Alba Solare, and Mandala Crepuscolo).
 */
function drawOrganicCrown(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  count: number,
  rotation: number,
  baseR: number,
  tipR: number,
  widthRatio: number,
  tipColor: Rgb,
  midColor: Rgb,
  deepColor: Rgb,
  goldAccent: Rgb,
  time: number,
  holdWeight: number,
  overallOpacity: number,
  goldEdgeWeight: number,
  roundedMandala = false,
): void {
  const len = Math.max(8, tipR - baseR);
  const halfW = len * widthRatio;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'screen';

  for (let i = 0; i < count; i += 1) {
    const theta = rotation + (i * Math.PI * 2) / count;
    const shimmer =
      holdWeight > 0.02
        ? 0.5 + 0.5 * Math.sin(time * 3.4 + i * 0.95 + rotation * 2)
        : 0;
    const warmMix = holdWeight * shimmer * 0.36;
    const petalTip = mixRgb(tipColor, CHAMPAGNE_RGB, warmMix);
    const strokeRgb = mixRgb(petalTip, goldAccent, goldEdgeWeight);

    ctx.save();
    ctx.rotate(theta);

    ctx.beginPath();
    ctx.moveTo(0, -baseR);
    if (roundedMandala) {
      ctx.bezierCurveTo(
        halfW * 1.05,
        -baseR - len * 0.34,
        halfW * 0.98,
        -baseR - len * 0.88,
        0,
        -tipR,
      );
      ctx.bezierCurveTo(
        -halfW * 0.98,
        -baseR - len * 0.88,
        -halfW * 1.05,
        -baseR - len * 0.34,
        0,
        -baseR,
      );
    } else {
      ctx.bezierCurveTo(
        halfW * 0.94,
        -baseR - len * 0.28,
        halfW * 0.8,
        -baseR - len * 0.72,
        0,
        -tipR,
      );
      ctx.bezierCurveTo(
        -halfW * 0.8,
        -baseR - len * 0.72,
        -halfW * 0.94,
        -baseR - len * 0.28,
        0,
        -baseR,
      );
    }
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, -baseR, 0, -tipR);
    grad.addColorStop(0, rgbaStr(deepColor, 0.14 * overallOpacity));
    grad.addColorStop(0.52, rgbaStr(midColor, 0.28 * overallOpacity));
    grad.addColorStop(0.86, rgbaStr(petalTip, 0.45 * overallOpacity));
    grad.addColorStop(1, rgbaStr(petalTip, 0.6 * overallOpacity));

    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = rgbaStr(strokeRgb, (0.3 + warmMix * 0.32) * overallOpacity);
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Theme 1: Alba Solare — soft rotating sunrise rays behind champagne-cyan petals.
 */
function drawSolarDawnRays(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  time: number,
  expansion: number,
  calmDim: number,
): void {
  const rayCount = 12;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'screen';

  for (let i = 0; i < rayCount; i += 1) {
    const a = time * 0.065 + (i * Math.PI * 2) / rayCount;
    const pulse = 0.75 + 0.25 * Math.sin(time * 1.4 + i * 1.1);
    const innerR = R * 0.22;
    const outerR = R * (0.72 + 0.16 * expansion) * (i % 2 === 0 ? 1 : 0.88);
    const halfSpread = 0.11;

    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -innerR);
    ctx.lineTo(Math.sin(halfSpread) * outerR, -Math.cos(halfSpread) * outerR);
    ctx.lineTo(-Math.sin(halfSpread) * outerR, -Math.cos(halfSpread) * outerR);
    ctx.closePath();

    const rayGrad = ctx.createLinearGradient(0, -innerR, 0, -outerR);
    const rayRgb: Rgb = i % 2 === 0 ? CHAMPAGNE_RGB : [0, 230, 255];
    rayGrad.addColorStop(0, rgbaStr(rayRgb, 0.16 * pulse * calmDim));
    rayGrad.addColorStop(0.55, rgbaStr(GOLD_RGB, 0.08 * pulse * calmDim));
    rayGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rayGrad;
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Theme 2: Trasduttore Armonico — concentric silver/cyan acoustic rings + 8 calibrated geometric petals.
 */
function drawAcousticTransducer(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  expansion: number,
  outerRot: number,
  innerRot: number,
  tipColor: Rgb,
  midColor: Rgb,
  deepColor: Rgb,
  time: number,
  holdWeight: number,
  calmDim: number,
): void {
  const silver: Rgb = [203, 213, 225];
  const ringRatios = [0.32, 0.44, 0.56, 0.68, 0.77] as const;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Concentric precision acoustic rings breathing subtly with expansion
  ringRatios.forEach((ratio, idx) => {
    const r = R * (ratio + expansion * (0.04 + idx * 0.012));
    const isGold = idx === 2;
    const isDashed = idx === 1 || idx === 3;
    ctx.save();
    ctx.strokeStyle = isGold
      ? rgbaStr(GOLD_RGB, 0.34 * calmDim)
      : rgbaStr(idx % 2 === 0 ? tipColor : silver, (0.24 - idx * 0.02) * calmDim);
    ctx.lineWidth = isGold ? 1.15 : 0.85;
    if (isDashed) {
      ctx.setLineDash([3, 5]);
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  // 8 calibrated geometric petals (outer + inner beveled diamond curves)
  const drawCalibratedCrown = (
    count: number,
    rot: number,
    baseR: number,
    tipR: number,
    halfAngleWidth: number,
    opacity: number,
  ) => {
    const midR = baseR + (tipR - baseR) * 0.56;
    const hw = (tipR - baseR) * halfAngleWidth;

    for (let i = 0; i < count; i += 1) {
      const theta = rot + (i * Math.PI * 2) / count;
      const shimmer =
        holdWeight > 0.02 ? 0.5 + 0.5 * Math.sin(time * 3.4 + i) : 0;
      const tip = mixRgb(tipColor, CHAMPAGNE_RGB, holdWeight * shimmer * 0.3);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(theta);

      ctx.beginPath();
      ctx.moveTo(0, -baseR);
      ctx.lineTo(hw, -midR);
      ctx.lineTo(0, -tipR);
      ctx.lineTo(-hw, -midR);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, -baseR, 0, -tipR);
      grad.addColorStop(0, rgbaStr(deepColor, 0.14 * opacity));
      grad.addColorStop(0.55, rgbaStr(midColor, 0.28 * opacity));
      grad.addColorStop(1, rgbaStr(tip, 0.55 * opacity));
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = rgbaStr(mixRgb(silver, tip, 0.65), 0.42 * opacity);
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Precision central spine
      ctx.strokeStyle = rgbaStr(GOLD_RGB, 0.34 * opacity);
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(0, -baseR - 2);
      ctx.lineTo(0, -tipR + 2);
      ctx.stroke();

      ctx.restore();
    }
  };

  drawCalibratedCrown(
    8,
    outerRot,
    R * (0.21 + 0.03 * expansion),
    R * (0.58 + 0.25 * expansion),
    0.27 + 0.04 * expansion,
    calmDim * 0.94,
  );
  drawCalibratedCrown(
    8,
    innerRot,
    R * (0.18 + 0.025 * expansion),
    R * (0.48 + 0.2 * expansion),
    0.31 + 0.04 * expansion,
    calmDim * 0.86,
  );

  ctx.restore();
}

/**
 * Theme 3: Cristallo Ghiaccio — hexagonal crystalline lattice + faceted ice petals.
 */
function drawIceCrystal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  expansion: number,
  outerRot: number,
  innerRot: number,
  tipColor: Rgb,
  midColor: Rgb,
  deepColor: Rgb,
  calmDim: number,
): void {
  const drawHexPolygon = (radius: number, rot: number, stroke: Rgb, alpha: number, lw: number) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = rot + (i * Math.PI) / 3;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.closePath();
    ctx.strokeStyle = rgbaStr(stroke, alpha);
    ctx.lineWidth = lw;
    ctx.stroke();
  };

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Counter-rotating hexagonal crystal lattice
  const hexOuterR = R * (0.56 + 0.24 * expansion);
  const hexInnerR = R * (0.43 + 0.19 * expansion);
  drawHexPolygon(hexOuterR, outerRot, tipColor, 0.34 * calmDim, 1.0);
  drawHexPolygon(hexInnerR, innerRot + Math.PI / 6, GOLD_RGB, 0.32 * calmDim, 0.9);
  drawHexPolygon(hexOuterR * 0.62, -outerRot * 0.6, midColor, 0.25 * calmDim, 0.8);

  // 6 faceted crystalline ice petals + 6 secondary frost shards
  const drawFacetCrown = (
    count: number,
    rot: number,
    baseR: number,
    tipR: number,
    facetSpread: number,
    opacity: number,
  ) => {
    const shoulderR = baseR + (tipR - baseR) * 0.42;
    const bevelR = baseR + (tipR - baseR) * 0.74;
    const hw = (tipR - baseR) * facetSpread;

    for (let i = 0; i < count; i += 1) {
      const theta = rot + (i * Math.PI * 2) / count;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(theta);

      ctx.beginPath();
      ctx.moveTo(0, -baseR);
      ctx.lineTo(hw * 0.85, -shoulderR);
      ctx.lineTo(hw * 0.56, -bevelR);
      ctx.lineTo(0, -tipR);
      ctx.lineTo(-hw * 0.56, -bevelR);
      ctx.lineTo(-hw * 0.85, -shoulderR);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, -baseR, 0, -tipR);
      grad.addColorStop(0, rgbaStr(deepColor, 0.16 * opacity));
      grad.addColorStop(0.5, rgbaStr(midColor, 0.32 * opacity));
      grad.addColorStop(1, rgbaStr(tipColor, 0.58 * opacity));
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = rgbaStr(tipColor, 0.48 * opacity);
      ctx.lineWidth = 0.95;
      ctx.stroke();

      // Crystal rib & subtle gold vertex dot
      ctx.strokeStyle = rgbaStr(GOLD_RGB, 0.26 * opacity);
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(0, -baseR);
      ctx.lineTo(0, -tipR);
      ctx.stroke();

      ctx.fillStyle = rgbaStr(CHAMPAGNE_RGB, 0.75 * opacity);
      ctx.beginPath();
      ctx.arc(0, -tipR, 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  };

  drawFacetCrown(
    6,
    outerRot,
    R * (0.2 + 0.03 * expansion),
    R * (0.58 + 0.28 * expansion),
    0.34,
    calmDim * 0.94,
  );
  drawFacetCrown(
    6,
    outerRot + Math.PI / 6,
    R * (0.18 + 0.025 * expansion),
    R * (0.48 + 0.22 * expansion),
    0.28,
    calmDim * 0.82,
  );

  ctx.restore();
}

/**
 * Theme 5: Mandala Crepuscolo — twilight sacred-geometry scalloped filigree ring.
 */
function drawTwilightFiligree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  expansion: number,
  rotation: number,
  calmDim: number,
): void {
  const count = 12;
  const ringR = R * (0.49 + 0.22 * expansion);
  const archR = ringR * 0.26;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.globalCompositeOperation = 'screen';

  for (let i = 0; i < count; i += 1) {
    const a = (i * Math.PI * 2) / count;
    const ax = Math.cos(a) * ringR;
    const ay = Math.sin(a) * ringR;

    ctx.strokeStyle = rgbaStr(i % 2 === 0 ? GOLD_RGB : [196, 181, 253], 0.28 * calmDim);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(ax, ay, archR, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

export function BreathingOrb({
  pattern,
  running,
  elapsedSec,
  onToggleRun,
  theme,
}: BreathingOrbProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stageSize, setStageSize] = useState<number>(288);
  const [hovered, setHovered] = useState<boolean>(false);

  const sizeRef = useRef<number>(stageSize);
  sizeRef.current = stageSize;

  const activeThemeId = resolveOrbTheme(theme);

  const propsRef = useRef<{
    pattern: BreathPattern;
    running: boolean;
    elapsedSec: number;
    themeId: OrbThemeId;
  }>({ pattern, running, elapsedSec, themeId: activeThemeId });
  propsRef.current = { pattern, running, elapsedSec, themeId: activeThemeId };

  const simRef = useRef<SimState | null>(null);
  if (!simRef.current) {
    simRef.current = {
      time: 0,
      smoothExpansion: 0.3,
      smoothProgress: 0,
      outerRot: 0,
      innerRot: Math.PI / 8,
      exhaleRippleClock: 0,
      prevKey: 'idle',
      weights: { inhale: 0, hold: 0, exhale: 0, rest: 0, idle: 1 },
      particles: createInitialParticles(),
      ripples: [],
    };
  }

  // Responsive square container observer (capped around 300x300)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) {
      return undefined;
    }

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const clamped = Math.max(200, Math.min(300, Math.floor(rect.width)));
        setStageSize((prev) => (prev === clamped ? prev : clamped));
      }
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => {
        window.removeEventListener('resize', measure);
      };
    }

    const observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  // Configure HiDPI canvas backing store
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const dpr =
      typeof window !== 'undefined'
        ? Math.max(1, Math.min(3, window.devicePixelRatio || 1))
        : 1;
    canvas.width = Math.round(stageSize * dpr);
    canvas.height = Math.round(stageSize * dpr);
    canvas.style.width = `${stageSize}px`;
    canvas.style.height = `${stageSize}px`;
  }, [stageSize]);

  // 60fps fluid organic canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return undefined;
    }

    let rafId = 0;
    let lastNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (now: number) => {
      const sim = simRef.current;
      if (!sim) {
        return;
      }

      const dt = Math.max(0.001, Math.min(0.05, (now - lastNow) / 1000));
      lastNow = now;
      sim.time += dt;

      const {
        pattern: curPattern,
        running: isRunning,
        elapsedSec: curElapsed,
        themeId,
      } = propsRef.current;
      const spec = THEME_SPECS[themeId];
      const breath = computeBreathState(curPattern, curElapsed);
      const isStartedNow = curElapsed > 0.05;
      const activeMode: keyof PhaseWeights = isRunning ? breath.key : 'idle';

      // Smooth phase weight blending
      const blendRate = 1 - Math.exp(-dt * 4.8);
      const targetWeights: PhaseWeights = {
        inhale: activeMode === 'inhale' ? 1 : 0,
        hold: activeMode === 'hold' ? 1 : 0,
        exhale: activeMode === 'exhale' ? 1 : 0,
        rest: activeMode === 'rest' ? 1 : 0,
        idle: activeMode === 'idle' ? 1 : 0,
      };
      sim.weights.inhale += (targetWeights.inhale - sim.weights.inhale) * blendRate;
      sim.weights.hold += (targetWeights.hold - sim.weights.hold) * blendRate;
      sim.weights.exhale += (targetWeights.exhale - sim.weights.exhale) * blendRate;
      sim.weights.rest += (targetWeights.rest - sim.weights.rest) * blendRate;
      sim.weights.idle += (targetWeights.idle - sim.weights.idle) * blendRate;

      // Smooth expansion
      const idleWave = 0.5 + 0.5 * Math.sin(sim.time * 0.85 - Math.PI / 2);
      const idleExpansion = 0.24 + 0.28 * idleWave;
      const targetExpansion = isRunning ? breath.expansion : idleExpansion;
      const expLerp = 1 - Math.exp(-dt * (isRunning ? 12 : 3.2));
      sim.smoothExpansion += (targetExpansion - sim.smoothExpansion) * expLerp;

      const targetProgress = isRunning || isStartedNow ? breath.phaseProgress : 0;
      const progLerp = 1 - Math.exp(-dt * 16);
      if (Math.abs(targetProgress - sim.smoothProgress) > 0.55) {
        sim.smoothProgress = targetProgress;
      } else {
        sim.smoothProgress += (targetProgress - sim.smoothProgress) * progLerp;
      }

      // Rotations per phase
      const motionScale = reducedMotion ? 0.25 : 1;
      const outerAngularVel =
        (sim.weights.inhale * 0.11 +
          sim.weights.hold * 0.014 +
          sim.weights.exhale * -0.075 +
          sim.weights.rest * 0.008 +
          sim.weights.idle * 0.028) *
        motionScale;
      const innerAngularVel =
        (sim.weights.inhale * -0.08 +
          sim.weights.hold * -0.011 +
          sim.weights.exhale * 0.056 +
          sim.weights.rest * -0.006 +
          sim.weights.idle * -0.021) *
        motionScale;

      sim.outerRot += outerAngularVel * dt;
      sim.innerRot += innerAngularVel * dt;

      // Concentric ripples during ESPIRA (expanded thermal waves for emergency-cooling)
      const isCooling = themeId === 'emergency-cooling';
      if (isRunning && breath.key === 'exhale') {
        if (sim.prevKey !== 'exhale') {
          sim.exhaleRippleClock = 0;
          sim.ripples.push({
            progress: 0.02,
            speed: isCooling ? 0.34 : 0.44,
            maxAlpha: isCooling ? 1.0 : 0.9,
            wide: isCooling,
          });
        }
        sim.exhaleRippleClock += dt;
        const interval = isCooling
          ? Math.max(0.78, curPattern.exhaleSec / 4.2)
          : Math.max(0.95, curPattern.exhaleSec / 3.2);
        if (sim.exhaleRippleClock >= interval) {
          sim.exhaleRippleClock -= interval;
          sim.ripples.push({
            progress: 0,
            speed: isCooling ? 0.32 : 0.42,
            maxAlpha: isCooling ? 0.92 : 0.78,
            wide: isCooling,
          });
        }
      } else {
        sim.exhaleRippleClock = 0;
      }
      sim.prevKey = isRunning ? breath.key : 'idle';

      for (let i = sim.ripples.length - 1; i >= 0; i -= 1) {
        sim.ripples[i].progress += sim.ripples[i].speed * dt;
        if (sim.ripples[i].progress >= 1) {
          sim.ripples.splice(i, 1);
        }
      }

      // Particle kinematics (ascending drift for morning-boot, polar breathing for others)
      const isDawn = themeId === 'morning-boot';
      for (const p of sim.particles) {
        if (isDawn) {
          const liftBoost =
            1 + sim.weights.inhale * 0.45 - sim.weights.rest * 0.45;
          p.ascY -= p.ascSpeed * liftBoost * motionScale * dt;
          if (p.ascY < -0.92) {
            p.ascY = 0.88;
          }
        }

        const radialShift =
          (-0.115 * sim.weights.inhale +
            0.0 * sim.weights.hold +
            (isCooling ? 0.155 : 0.125) * sim.weights.exhale +
            0.005 * sim.weights.rest) *
          p.radialFactor *
          motionScale;

        const idleDrift =
          sim.weights.idle *
          Math.sin(sim.time * 0.75 + p.twinklePhase) *
          0.02 *
          motionScale;

        const angularShift =
          (0.18 * sim.weights.inhale +
            0.13 * sim.weights.hold +
            0.07 * sim.weights.exhale +
            0.025 * sim.weights.rest +
            0.045 * sim.weights.idle) *
          p.angularFactor *
          motionScale;

        p.normDist += (radialShift + idleDrift) * dt;
        p.angle += angularShift * dt;

        if (p.normDist < 0.24) {
          p.normDist = 0.88 + (0.24 - p.normDist);
        } else if (p.normDist > 0.94) {
          p.normDist = 0.26 + (p.normDist - 0.94);
        }
      }

      // Drawing setup
      const size = sizeRef.current;
      const dpr =
        typeof window !== 'undefined'
          ? Math.max(1, Math.min(3, window.devicePixelRatio || 1))
          : 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const R = size * 0.5;

      const tipColor = blendRgb(spec.tip, sim.weights);
      const midColor = blendRgb(spec.mid, sim.weights);
      const deepColor = blendRgb(spec.deep, sim.weights);

      const calmDim = 1 - sim.weights.rest * 0.42 - sim.weights.idle * 0.14;
      const glowPulse = (0.58 + 0.42 * sim.smoothExpansion) * calmDim;

      // 1. Soft multi-stop radial aurora backdrop tuned to theme
      const auroraShiftX = Math.cos(sim.time * 0.32) * R * 0.06;
      const auroraShiftY = Math.sin(sim.time * 0.27) * R * 0.06;

      const bgGlowA = ctx.createRadialGradient(
        cx - R * 0.14 + auroraShiftX,
        cy - R * 0.18 + auroraShiftY,
        R * 0.05,
        cx,
        cy,
        R * 0.98,
      );
      bgGlowA.addColorStop(0, rgbaStr(spec.backdropA, 0.24 * glowPulse));
      bgGlowA.addColorStop(0.46, rgbaStr(deepColor, 0.16 * glowPulse));
      bgGlowA.addColorStop(1, 'rgba(8, 14, 24, 0)');
      ctx.fillStyle = bgGlowA;
      ctx.fillRect(0, 0, size, size);

      const bgGlowB = ctx.createRadialGradient(
        cx + R * 0.14 - auroraShiftX * 0.7,
        cy + R * 0.16 - auroraShiftY * 0.7,
        R * 0.04,
        cx,
        cy,
        R * 0.94,
      );
      bgGlowB.addColorStop(0, rgbaStr(spec.backdropB, 0.22 * glowPulse));
      bgGlowB.addColorStop(0.5, rgbaStr(midColor, 0.11 * glowPulse));
      bgGlowB.addColorStop(1, 'rgba(8, 14, 24, 0)');
      ctx.fillStyle = bgGlowB;
      ctx.fillRect(0, 0, size, size);

      // Warm champagne gold aura during TRATTIENI
      if (sim.weights.hold > 0.02) {
        const holdGlow = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 0.85);
        holdGlow.addColorStop(0, rgbaStr(CHAMPAGNE_RGB, 0.18 * sim.weights.hold));
        holdGlow.addColorStop(0.55, rgbaStr(GOLD_RGB, 0.09 * sim.weights.hold));
        holdGlow.addColorStop(1, 'rgba(8, 14, 24, 0)');
        ctx.fillStyle = holdGlow;
        ctx.fillRect(0, 0, size, size);
      }

      // 2. ANDREA DSP™ Precision Instrument Rings & Champagne Gold Filigree Ticks
      const outerRingR = R * 0.9;
      const innerTrackR = R * 0.82;
      const arcR = R * 0.86;

      ctx.save();
      ctx.strokeStyle = rgbaStr(tipColor, 0.18 * calmDim);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, outerRingR, 0, Math.PI * 2);
      ctx.stroke();

      // Champagne gold inner instrument hairline
      ctx.strokeStyle = rgbaStr(spec.goldHairline, 0.24 * calmDim);
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(cx, cy, innerTrackR, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < TICK_COUNT; i += 1) {
        const a = (i * Math.PI * 2) / TICK_COUNT - Math.PI / 2;
        const isMajor = i % 5 === 0;
        const r1 = outerRingR - (isMajor ? 4.8 : 2.4);
        const r2 = outerRingR + (isMajor ? 1.8 : 0.5);
        ctx.strokeStyle = isMajor
          ? rgbaStr(spec.goldHairline, 0.48 * calmDim)
          : rgbaStr(tipColor, 0.14 * calmDim);
        ctx.lineWidth = isMajor ? 1.2 : 0.75;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }

      // Subtle track & continuous phase progress arc
      ctx.strokeStyle = rgbaStr(midColor, 0.12);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
      ctx.stroke();

      if (sim.smoothProgress > 0.004) {
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * Math.min(1, sim.smoothProgress);
        ctx.save();
        ctx.strokeStyle = rgbaStr(tipColor, 0.76 * calmDim);
        ctx.lineWidth = 2.1;
        ctx.lineCap = 'round';
        ctx.shadowColor = rgbaStr(midColor, 0.65);
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, arcR, startA, endA);
        ctx.stroke();

        const dotX = cx + Math.cos(endA) * arcR;
        const dotY = cy + Math.sin(endA) * arcR;
        ctx.fillStyle = rgbaStr([245, 252, 255], 0.94 * calmDim);
        ctx.beginPath();
        ctx.arc(dotX, dotY, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 3. Concentric exhale ripples (wider thermal dissipation for emergency-cooling)
      if (sim.ripples.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (const ripple of sim.ripples) {
          const rp = ripple.progress;
          const radius = ripple.wide
            ? R * (0.28 + 0.69 * rp)
            : R * (0.34 + 0.62 * rp);
          const alpha = (1 - rp) * (1 - rp) * (ripple.wide ? 0.52 : 0.44) * ripple.maxAlpha;
          ctx.strokeStyle = rgbaStr(spec.ripplePrimary, alpha);
          ctx.lineWidth = (ripple.wide ? 2.2 : 1.7) * (1 - rp * 0.5);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();

          if (rp > 0.07) {
            const echoRadius = ripple.wide
              ? R * (0.28 + 0.69 * Math.max(0, rp - 0.07))
              : R * (0.34 + 0.62 * Math.max(0, rp - 0.08));
            ctx.strokeStyle = rgbaStr(spec.rippleSecondary, alpha * 0.52);
            ctx.lineWidth = ripple.wide ? 1.1 : 0.85;
            ctx.beginPath();
            ctx.arc(cx, cy, echoRadius, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 4. Theme-Specific Organic Geometry
      const lotusOpacity = 0.95 * (1 - sim.weights.rest * 0.3 - sim.weights.idle * 0.07);

      if (themeId === 'morning-boot') {
        drawSolarDawnRays(ctx, cx, cy, R, sim.time, sim.smoothExpansion, calmDim);
        drawOrganicCrown(
          ctx,
          cx,
          cy,
          10,
          sim.outerRot,
          R * (0.19 + 0.04 * sim.smoothExpansion),
          R * (0.56 + 0.3 * sim.smoothExpansion),
          0.38 + 0.07 * sim.smoothExpansion,
          tipColor,
          midColor,
          deepColor,
          GOLD_RGB,
          sim.time,
          sim.weights.hold,
          lotusOpacity,
          0.55,
        );
        drawOrganicCrown(
          ctx,
          cx,
          cy,
          10,
          sim.innerRot,
          R * (0.17 + 0.03 * sim.smoothExpansion),
          R * (0.46 + 0.24 * sim.smoothExpansion),
          0.42 + 0.06 * sim.smoothExpansion,
          [164, 248, 255],
          [0, 224, 250],
          deepColor,
          CHAMPAGNE_RGB,
          sim.time + 0.7,
          sim.weights.hold,
          lotusOpacity * 0.92,
          0.38,
        );
      } else if (themeId === 'pre-meeting-buffer') {
        drawAcousticTransducer(
          ctx,
          cx,
          cy,
          R,
          sim.smoothExpansion,
          sim.outerRot,
          sim.innerRot,
          tipColor,
          midColor,
          deepColor,
          sim.time,
          sim.weights.hold,
          calmDim,
        );
      } else if (themeId === 'emergency-cooling') {
        drawIceCrystal(
          ctx,
          cx,
          cy,
          R,
          sim.smoothExpansion,
          sim.outerRot,
          sim.innerRot,
          tipColor,
          midColor,
          deepColor,
          calmDim,
        );
      } else if (themeId === 'smart-working-reset') {
        drawTwilightFiligree(
          ctx,
          cx,
          cy,
          R,
          sim.smoothExpansion,
          sim.outerRot * 0.7,
          calmDim,
        );
        drawOrganicCrown(
          ctx,
          cx,
          cy,
          12,
          sim.outerRot,
          R * (0.2 + 0.04 * sim.smoothExpansion),
          R * (0.56 + 0.29 * sim.smoothExpansion),
          0.4 + 0.07 * sim.smoothExpansion,
          tipColor,
          midColor,
          deepColor,
          GOLD_RGB,
          sim.time,
          sim.weights.hold,
          lotusOpacity,
          0.42,
          true,
        );
        drawOrganicCrown(
          ctx,
          cx,
          cy,
          12,
          sim.innerRot,
          R * (0.17 + 0.03 * sim.smoothExpansion),
          R * (0.44 + 0.22 * sim.smoothExpansion),
          0.44 + 0.06 * sim.smoothExpansion,
          CHAMPAGNE_RGB,
          [212, 175, 55],
          deepColor,
          GOLD_RGB,
          sim.time + 0.9,
          sim.weights.hold,
          lotusOpacity * 0.76,
          0.65,
          true,
        );
      } else {
        // 'incremental-peace' — Classic 3-layer Emerald & Champagne Gold Lotus
        drawOrganicCrown(
          ctx,
          cx,
          cy,
          8,
          sim.outerRot,
          R * (0.19 + 0.04 * sim.smoothExpansion),
          R * (0.57 + 0.3 * sim.smoothExpansion),
          0.44 + 0.08 * sim.smoothExpansion,
          tipColor,
          midColor,
          deepColor,
          GOLD_RGB,
          sim.time,
          sim.weights.hold,
          lotusOpacity,
          0.35,
        );
        drawOrganicCrown(
          ctx,
          cx,
          cy,
          8,
          sim.innerRot,
          R * (0.17 + 0.03 * sim.smoothExpansion),
          R * (0.48 + 0.25 * sim.smoothExpansion),
          0.48 + 0.07 * sim.smoothExpansion,
          tipColor,
          midColor,
          deepColor,
          CHAMPAGNE_RGB,
          sim.time + 0.8,
          sim.weights.hold,
          lotusOpacity * 0.94,
          0.52,
        );
        drawOrganicCrown(
          ctx,
          cx,
          cy,
          8,
          sim.outerRot + Math.PI / 16,
          R * (0.16 + 0.025 * sim.smoothExpansion),
          R * (0.37 + 0.18 * sim.smoothExpansion),
          0.45 + 0.05 * sim.smoothExpansion,
          CHAMPAGNE_RGB,
          [212, 175, 55],
          deepColor,
          GOLD_RGB,
          sim.time + 1.4,
          sim.weights.hold,
          lotusOpacity * 0.68,
          0.8,
        );
      }

      // Soft inner core bloom right behind glass button
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const coreHaloR = R * (0.38 + 0.1 * sim.smoothExpansion);
      const coreHalo = ctx.createRadialGradient(cx, cy, R * 0.08, cx, cy, coreHaloR);
      coreHalo.addColorStop(0, rgbaStr(tipColor, 0.24 * calmDim));
      coreHalo.addColorStop(0.55, rgbaStr(midColor, 0.14 * calmDim));
      coreHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coreHalo;
      ctx.beginPath();
      ctx.arc(cx, cy, coreHaloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 5. Soft light particles
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of sim.particles) {
        let px: number;
        let py: number;
        let radialNorm: number;

        if (isDawn) {
          const swayX = Math.sin(sim.time * 0.8 + p.twinklePhase) * 0.05;
          const nx = p.ascX + swayX;
          const ny = p.ascY;
          radialNorm = Math.hypot(nx, ny);
          px = cx + nx * R;
          py = cy + ny * R;
        } else {
          radialNorm = p.normDist;
          const distPx = radialNorm * R;
          px = cx + Math.cos(p.angle) * distPx;
          py = cy + Math.sin(p.angle) * distPx;
        }

        const edgeFade =
          smoothstep(0.24, 0.37, radialNorm) * smoothstep(0.95, 0.76, radialNorm);
        const twinkle =
          0.58 + 0.42 * Math.sin(sim.time * p.twinkleSpeed + p.twinklePhase);
        const holdBoost = 1 + sim.weights.hold * 0.28;
        const pAlpha = p.alpha * edgeFade * twinkle * calmDim * holdBoost;

        if (pAlpha <= 0.015) {
          continue;
        }

        const pRadius = p.size * (0.85 + 0.3 * sim.smoothExpansion);
        const baseRgb = spec.particleColors[p.slot];
        const pRgb =
          sim.weights.hold > 0.18
            ? mixRgb(baseRgb, CHAMPAGNE_RGB, sim.weights.hold * 0.55)
            : baseRgb;

        const pGrad = ctx.createRadialGradient(px, py, 0, px, py, pRadius * 2.4);
        pGrad.addColorStop(0, rgbaStr([248, 254, 255], pAlpha));
        pGrad.addColorStop(0.35, rgbaStr(pRgb, pAlpha * 0.76));
        pGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(px, py, pRadius * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, []);

  const spec = THEME_SPECS[activeThemeId];
  const state = computeBreathState(pattern, elapsedSec);
  const isStarted = elapsedSec > 0.05;
  const accent = getButtonAccent(state.key, running, spec);

  const schemaText =
    pattern.restSec > 0
      ? `${pattern.inhaleSec} · ${pattern.holdSec} · ${pattern.exhaleSec} · ${pattern.restSec}`
      : `${pattern.inhaleSec} · ${pattern.holdSec} · ${pattern.exhaleSec}`;

  const buttonAriaLabel = running
    ? `Metti in pausa respirazione: fase ${state.label}, ${state.remainingSec} secondi`
    : isStarted
      ? `Riprendi respirazione: fase ${state.label}, ${state.remainingSec} secondi`
      : 'Avvia sessione di respirazione';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
      }}
    >
      <div
        ref={stageRef}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 300,
          aspectRatio: '1 / 1',
          display: 'grid',
          placeItems: 'center',
          margin: '0 auto',
        }}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          style={{
            display: 'block',
            width: `${stageSize}px`,
            height: `${stageSize}px`,
            pointerEvents: 'none',
          }}
        />

        <button
          type="button"
          onClick={onToggleRun}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onBlur={() => setHovered(false)}
          aria-label={buttonAriaLabel}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: hovered
              ? 'translate(-50%, -50%) scale(1.025)'
              : 'translate(-50%, -50%) scale(1)',
            width: '38.5%',
            height: '38.5%',
            minWidth: 96,
            minHeight: 96,
            borderRadius: '9999px',
            border: `1.5px solid ${accent.border}`,
            background:
              'radial-gradient(circle at 50% 24%, rgba(30, 50, 72, 0.58), rgba(9, 16, 26, 0.74))',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            color: '#f0f8ff',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            padding: 8,
            boxShadow: hovered
              ? `0 8px 30px rgba(3, 8, 16, 0.62), 0 0 28px ${accent.glow}, inset 0 1px 1px rgba(246, 226, 156, 0.28)`
              : `0 8px 26px rgba(3, 8, 16, 0.56), 0 0 20px ${accent.glow}, inset 0 1px 1px rgba(246, 226, 156, 0.2)`,
            transition:
              'transform 0.2s ease, border-color 0.35s ease, box-shadow 0.35s ease',
          }}
        >
          {running ? (
            <>
              <span
                style={{
                  fontSize: '0.67rem',
                  fontWeight: 600,
                  letterSpacing: '0.2em',
                  textTransform: 'uppercase',
                  color: accent.labelColor,
                  lineHeight: 1.2,
                  paddingLeft: '0.2em',
                }}
              >
                {state.label}
              </span>
              <span
                style={{
                  fontSize: '2.25rem',
                  fontWeight: 300,
                  lineHeight: 1.04,
                  fontVariantNumeric: 'tabular-nums',
                  color: '#ffffff',
                  marginTop: 1,
                }}
              >
                {state.remainingSec}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'rgba(220, 238, 248, 0.78)',
                  marginTop: 2,
                }}
              >
                <Pause size={14} strokeWidth={2.2} aria-hidden="true" />
              </span>
            </>
          ) : (
            <>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: accent.playColor,
                  transform: 'translateX(1px)',
                  marginBottom: 2,
                }}
              >
                <Play size={22} strokeWidth={2} aria-hidden="true" />
              </span>
              <span
                style={{
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  letterSpacing: '0.2em',
                  color: '#f4fbff',
                  lineHeight: 1.2,
                  paddingLeft: '0.2em',
                }}
              >
                START
              </span>
              <span
                className="mono"
                style={{
                  fontSize: '0.65rem',
                  color: 'rgba(196, 218, 236, 0.76)',
                  marginTop: 2,
                  letterSpacing: '0.04em',
                }}
              >
                {isStarted ? `${state.label} · ${state.remainingSec}s` : schemaText}
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
