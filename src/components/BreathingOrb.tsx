import { useEffect, useRef, useState } from 'react';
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

type BreathState = {
  key: PhaseKey;
  label: PhaseMeta['label'];
  remainingSec: number;
  phaseProgress: number;
  expansion: number;
};

type ParticleHue = 'cyan' | 'mint' | 'gold' | 'ice';

type Particle = {
  angle: number;
  normDist: number;
  angularFactor: number;
  radialFactor: number;
  size: number;
  alpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
  hue: ParticleHue;
};

type RippleWave = {
  progress: number;
  speed: number;
  maxAlpha: number;
};

type PhaseWeights = {
  inhale: number;
  hold: number;
  exhale: number;
  rest: number;
  idle: number;
};

type Rgb = readonly [number, number, number];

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

const PARTICLE_COUNT = 36;
const TICK_COUNT = 60;
const OUTER_PETALS = 8;
const INNER_PETALS = 8;

const COLOR_TIP: Record<keyof PhaseWeights, Rgb> = {
  inhale: [194, 253, 246],
  hold: [254, 240, 186],
  exhale: [158, 246, 229],
  rest: [148, 194, 222],
  idle: [174, 246, 248],
};

const COLOR_MID: Record<keyof PhaseWeights, Rgb> = {
  inhale: [56, 217, 238],
  hold: [94, 234, 212],
  exhale: [28, 196, 180],
  rest: [82, 138, 178],
  idle: [48, 208, 214],
};

const COLOR_DEEP: Record<keyof PhaseWeights, Rgb> = {
  inhale: [52, 118, 214],
  hold: [24, 158, 168],
  exhale: [18, 116, 154],
  rest: [34, 64, 108],
  idle: [44, 104, 176],
};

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
  const hues: readonly ParticleHue[] = ['cyan', 'mint', 'ice', 'cyan', 'gold', 'mint'];
  const particles: Particle[] = [];

  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const t = (i + 0.5) / PARTICLE_COUNT;
    const angle = (i * goldenAngle) % (Math.PI * 2);
    const normDist = 0.28 + 0.62 * Math.sqrt(t);
    const dir = i % 2 === 0 ? 1 : -1;
    particles.push({
      angle,
      normDist,
      angularFactor: dir * (0.65 + ((i * 7) % 5) * 0.14),
      radialFactor: 0.72 + ((i * 11) % 7) * 0.08,
      size: i % 5 === 0 ? 3.2 : i % 3 === 0 ? 2.2 : 1.35,
      alpha: i % 4 === 0 ? 0.72 : 0.44 + ((i * 3) % 4) * 0.08,
      twinklePhase: (i * 1.7) % (Math.PI * 2),
      twinkleSpeed: 1.1 + ((i * 5) % 6) * 0.28,
      hue: hues[i % hues.length],
    });
  }

  return particles;
}

function getButtonAccent(key: PhaseKey, running: boolean): {
  border: string;
  glow: string;
  labelColor: string;
} {
  if (!running) {
    return {
      border: 'rgba(130, 232, 238, 0.52)',
      glow: 'rgba(45, 212, 191, 0.24)',
      labelColor: '#a5f3fc',
    };
  }
  switch (key) {
    case 'inhale':
      return {
        border: 'rgba(148, 244, 245, 0.64)',
        glow: 'rgba(34, 211, 238, 0.30)',
        labelColor: '#cffafe',
      };
    case 'hold':
      return {
        border: 'rgba(253, 230, 138, 0.66)',
        glow: 'rgba(245, 198, 72, 0.28)',
        labelColor: '#fef3c7',
      };
    case 'exhale':
      return {
        border: 'rgba(94, 234, 212, 0.58)',
        glow: 'rgba(20, 184, 166, 0.26)',
        labelColor: '#ccfbf1',
      };
    case 'rest':
      return {
        border: 'rgba(148, 186, 216, 0.40)',
        glow: 'rgba(71, 128, 168, 0.18)',
        labelColor: '#cbd5e1',
      };
  }
}

function drawLotusCrown(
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
  time: number,
  holdWeight: number,
  overallOpacity: number,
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
        ? 0.5 + 0.5 * Math.sin(time * 3.6 + i * 0.95 + rotation * 2)
        : 0;
    const warmMix = holdWeight * shimmer * 0.38;

    const petalTip: Rgb = [
      tipColor[0] + (255 - tipColor[0]) * warmMix,
      tipColor[1] + (232 - tipColor[1]) * warmMix,
      tipColor[2] + (165 - tipColor[2]) * warmMix,
    ];

    ctx.save();
    ctx.rotate(theta);

    ctx.beginPath();
    ctx.moveTo(0, -baseR);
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
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, -baseR, 0, -tipR);
    grad.addColorStop(0, rgbaStr(deepColor, 0.14 * overallOpacity));
    grad.addColorStop(0.54, rgbaStr(midColor, 0.28 * overallOpacity));
    grad.addColorStop(0.88, rgbaStr(petalTip, 0.44 * overallOpacity));
    grad.addColorStop(1, rgbaStr(petalTip, 0.58 * overallOpacity));

    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = rgbaStr(petalTip, (0.28 + warmMix * 0.35) * overallOpacity);
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.restore();
  }

  ctx.restore();
}

export function BreathingOrb({
  pattern,
  running,
  elapsedSec,
  onToggleRun,
}: BreathingOrbProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stageSize, setStageSize] = useState<number>(288);
  const [hovered, setHovered] = useState<boolean>(false);

  const sizeRef = useRef<number>(stageSize);
  sizeRef.current = stageSize;

  const propsRef = useRef<{
    pattern: BreathPattern;
    running: boolean;
    elapsedSec: number;
  }>({ pattern, running, elapsedSec });
  propsRef.current = { pattern, running, elapsedSec };

  const simRef = useRef<SimState | null>(null);
  if (!simRef.current) {
    simRef.current = {
      time: 0,
      smoothExpansion: 0.3,
      smoothProgress: 0,
      outerRot: 0,
      innerRot: Math.PI / OUTER_PETALS,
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

      const { pattern: curPattern, running: isRunning, elapsedSec: curElapsed } =
        propsRef.current;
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

      // Smooth expansion (active cycle vs ultra-slow inviting idle breath)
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

      // Petal crown rotations per phase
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

      // Concentric ripples during ESPIRA
      if (isRunning && breath.key === 'exhale') {
        if (sim.prevKey !== 'exhale') {
          sim.exhaleRippleClock = 0;
          sim.ripples.push({ progress: 0.02, speed: 0.44, maxAlpha: 0.9 });
        }
        sim.exhaleRippleClock += dt;
        const interval = Math.max(0.95, curPattern.exhaleSec / 3.2);
        if (sim.exhaleRippleClock >= interval) {
          sim.exhaleRippleClock -= interval;
          sim.ripples.push({ progress: 0, speed: 0.42, maxAlpha: 0.78 });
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

      // Particle kinematics per phase
      for (const p of sim.particles) {
        const radialShift =
          (-0.115 * sim.weights.inhale +
            0.0 * sim.weights.hold +
            0.125 * sim.weights.exhale +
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

      const tipColor = blendRgb(COLOR_TIP, sim.weights);
      const midColor = blendRgb(COLOR_MID, sim.weights);
      const deepColor = blendRgb(COLOR_DEEP, sim.weights);

      const calmDim = 1 - sim.weights.rest * 0.44 - sim.weights.idle * 0.16;
      const glowPulse = (0.58 + 0.42 * sim.smoothExpansion) * calmDim;

      // 1. Soft multi-stop radial aurora backdrop
      const auroraShiftX = Math.cos(sim.time * 0.32) * R * 0.06;
      const auroraShiftY = Math.sin(sim.time * 0.27) * R * 0.06;

      const indigoGlow = ctx.createRadialGradient(
        cx - R * 0.16 + auroraShiftX,
        cy - R * 0.2 + auroraShiftY,
        R * 0.05,
        cx,
        cy,
        R * 0.98,
      );
      indigoGlow.addColorStop(0, rgbaStr([56, 138, 224], 0.22 * glowPulse));
      indigoGlow.addColorStop(0.45, rgbaStr([30, 88, 166], 0.12 * glowPulse));
      indigoGlow.addColorStop(1, 'rgba(8, 14, 24, 0)');
      ctx.fillStyle = indigoGlow;
      ctx.fillRect(0, 0, size, size);

      const tealGlow = ctx.createRadialGradient(
        cx + R * 0.12 - auroraShiftX * 0.7,
        cy + R * 0.1 - auroraShiftY * 0.7,
        R * 0.04,
        cx,
        cy,
        R * 0.94,
      );
      tealGlow.addColorStop(0, rgbaStr(midColor, 0.28 * glowPulse));
      tealGlow.addColorStop(0.5, rgbaStr(deepColor, 0.12 * glowPulse));
      tealGlow.addColorStop(1, 'rgba(8, 14, 24, 0)');
      ctx.fillStyle = tealGlow;
      ctx.fillRect(0, 0, size, size);

      // Warm golden aura bloom during TRATTIENI
      if (sim.weights.hold > 0.02) {
        const holdGlow = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 0.85);
        holdGlow.addColorStop(0, rgbaStr([251, 210, 108], 0.18 * sim.weights.hold));
        holdGlow.addColorStop(0.55, rgbaStr([45, 212, 191], 0.08 * sim.weights.hold));
        holdGlow.addColorStop(1, 'rgba(8, 14, 24, 0)');
        ctx.fillStyle = holdGlow;
        ctx.fillRect(0, 0, size, size);
      }

      // 2. Thin geometric precision rings & dial ticks
      const outerRingR = R * 0.9;
      const innerTrackR = R * 0.82;
      const arcR = R * 0.86;

      ctx.save();
      ctx.strokeStyle = rgbaStr(tipColor, 0.16 * calmDim);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, outerRingR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = rgbaStr(midColor, 0.1 * calmDim);
      ctx.beginPath();
      ctx.arc(cx, cy, innerTrackR, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < TICK_COUNT; i += 1) {
        const a = (i * Math.PI * 2) / TICK_COUNT - Math.PI / 2;
        const isMajor = i % 5 === 0;
        const r1 = outerRingR - (isMajor ? 4.5 : 2.5);
        const r2 = outerRingR + (isMajor ? 1.5 : 0.5);
        ctx.strokeStyle = rgbaStr(tipColor, (isMajor ? 0.34 : 0.13) * calmDim);
        ctx.lineWidth = isMajor ? 1.15 : 0.75;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }

      // Subtle track & continuous phase progress arc
      ctx.strokeStyle = rgbaStr(midColor, 0.1);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
      ctx.stroke();

      if (sim.smoothProgress > 0.004) {
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * Math.min(1, sim.smoothProgress);
        ctx.save();
        ctx.strokeStyle = rgbaStr(tipColor, 0.72 * calmDim);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.shadowColor = rgbaStr(midColor, 0.65);
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, arcR, startA, endA);
        ctx.stroke();

        // Luminous head dot on progress arc
        const dotX = cx + Math.cos(endA) * arcR;
        const dotY = cy + Math.sin(endA) * arcR;
        ctx.fillStyle = rgbaStr([235, 252, 255], 0.92 * calmDim);
        ctx.beginPath();
        ctx.arc(dotX, dotY, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 3. Concentric exhale ripples
      if (sim.ripples.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (const ripple of sim.ripples) {
          const rp = ripple.progress;
          const radius = R * (0.34 + 0.62 * rp);
          const alpha = (1 - rp) * (1 - rp) * 0.44 * ripple.maxAlpha;
          ctx.strokeStyle = rgbaStr([124, 244, 224], alpha);
          ctx.lineWidth = 1.7 * (1 - rp * 0.55);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();

          if (rp > 0.08) {
            const echoRadius = R * (0.34 + 0.62 * Math.max(0, rp - 0.08));
            ctx.strokeStyle = rgbaStr([182, 250, 242], alpha * 0.45);
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.arc(cx, cy, echoRadius, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 4. Multi-layer luminous lotus (2 crowns x 8 translucent petals)
      const lotusOpacity = 0.94 * (1 - sim.weights.rest * 0.32 - sim.weights.idle * 0.08);
      const outerBaseR = R * (0.19 + 0.04 * sim.smoothExpansion);
      const outerTipR = R * (0.56 + 0.31 * sim.smoothExpansion);

      drawLotusCrown(
        ctx,
        cx,
        cy,
        OUTER_PETALS,
        sim.outerRot,
        outerBaseR,
        outerTipR,
        0.44 + 0.08 * sim.smoothExpansion,
        tipColor,
        midColor,
        deepColor,
        sim.time,
        sim.weights.hold,
        lotusOpacity,
      );

      const innerBaseR = R * (0.17 + 0.03 * sim.smoothExpansion);
      const innerTipR = R * (0.47 + 0.25 * sim.smoothExpansion);

      drawLotusCrown(
        ctx,
        cx,
        cy,
        INNER_PETALS,
        sim.innerRot,
        innerBaseR,
        innerTipR,
        0.48 + 0.07 * sim.smoothExpansion,
        tipColor,
        midColor,
        deepColor,
        sim.time + 0.8,
        sim.weights.hold,
        lotusOpacity * 0.95,
      );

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

      // 5. 36 soft light particles
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of sim.particles) {
        const edgeFade =
          smoothstep(0.24, 0.37, p.normDist) * smoothstep(0.95, 0.78, p.normDist);
        const twinkle =
          0.58 + 0.42 * Math.sin(sim.time * p.twinkleSpeed + p.twinklePhase);
        const holdBoost = 1 + sim.weights.hold * 0.28;
        const pAlpha = p.alpha * edgeFade * twinkle * calmDim * holdBoost;

        if (pAlpha <= 0.015) {
          continue;
        }

        const distPx = p.normDist * R;
        const px = cx + Math.cos(p.angle) * distPx;
        const py = cy + Math.sin(p.angle) * distPx;
        const pRadius = p.size * (0.85 + 0.3 * sim.smoothExpansion);

        let pRgb: Rgb;
        if (p.hue === 'gold') {
          pRgb =
            sim.weights.hold > 0.15
              ? [253, 224, 136]
              : [188, 246, 240];
        } else if (p.hue === 'mint') {
          pRgb = [138, 248, 228];
        } else if (p.hue === 'ice') {
          pRgb = [214, 248, 255];
        } else {
          pRgb = [78, 224, 242];
        }

        const pGrad = ctx.createRadialGradient(px, py, 0, px, py, pRadius * 2.4);
        pGrad.addColorStop(0, rgbaStr([245, 255, 255], pAlpha));
        pGrad.addColorStop(0.35, rgbaStr(pRgb, pAlpha * 0.75));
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

  const state = computeBreathState(pattern, elapsedSec);
  const isStarted = elapsedSec > 0.05;
  const accent = getButtonAccent(state.key, running);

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
              'radial-gradient(circle at 50% 24%, rgba(30, 50, 72, 0.56), rgba(9, 16, 26, 0.72))',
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
              ? `0 8px 30px rgba(3, 8, 16, 0.6), 0 0 28px ${accent.glow}, inset 0 1px 1px rgba(255, 255, 255, 0.24)`
              : `0 8px 26px rgba(3, 8, 16, 0.54), 0 0 20px ${accent.glow}, inset 0 1px 1px rgba(255, 255, 255, 0.18)`,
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
                  color: '#a5f3fc',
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
                  color: 'rgba(178, 212, 232, 0.72)',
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
