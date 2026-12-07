import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  ChevronRight,
  Crosshair,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';
import { isGlobalAudioMuted, subscribeGlobalAudioMuted } from '../../utils/audioSettings';

interface LevelDef {
  level: number;
  title: string;
  subtitle: string;
  totalToClear: number;
  maxSimultaneous: number;
  sweepMode: boolean;
  harmonicCascade: boolean;
  roomStorm: boolean;
}

interface DynamicPeak {
  id: number;
  baseFreqHz: number;
  currentDb: number;
  targetDb: number;
  growthRateDbPerSec: number;
  resonanceQ: number;
  sweepSpanHz: number;
  sweepRateRad: number;
  phaseOffset: number;
  isHarmonicChild: boolean;
  cascadeTimerSec: number;
  cascadeSpawned: boolean;
}

interface LaserBeamFx {
  x: number;
  life: number;
  maxLife: number;
  hit: boolean;
  isBomb?: boolean;
}

interface ZapRingFx {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
  maxRadius?: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface QPreset {
  id: 'narrow' | 'medium' | 'wide';
  label: string;
  q: number;
}

const LEVELS: readonly LevelDef[] = [
  {
    level: 1,
    title: 'Fischi Fissi',
    subtitle: '1 picco alla volta: centra il fischio e premi ZAP.',
    totalToClear: 3,
    maxSimultaneous: 1,
    sweepMode: false,
    harmonicCascade: false,
    roomStorm: false,
  },
  {
    level: 2,
    title: 'Doppio Feedback',
    subtitle: '2 picchi contemporanei in risonanza: gestisci l’headroom!',
    totalToClear: 4,
    maxSimultaneous: 2,
    sweepMode: false,
    harmonicCascade: false,
    roomStorm: false,
  },
  {
    level: 3,
    title: 'Sweep Mobili',
    subtitle: 'I fischi scivolano in frequenza: insegui i picchi mobili!',
    totalToClear: 5,
    maxSimultaneous: 2,
    sweepMode: true,
    harmonicCascade: false,
    roomStorm: false,
  },
  {
    level: 4,
    title: 'Cascata Armonica',
    subtitle: 'Abbatti la fondamentale in tempo prima che generi la 2ª armonica!',
    totalToClear: 5,
    maxSimultaneous: 2,
    sweepMode: true,
    harmonicCascade: true,
    roomStorm: false,
  },
  {
    level: 5,
    title: 'Room Storm',
    subtitle: 'Ondate veloci! Carica e attiva [B: Q-BOMB] per azzerare la banda.',
    totalToClear: 7,
    maxSimultaneous: 3,
    sweepMode: true,
    harmonicCascade: true,
    roomStorm: true,
  },
];

const Q_PRESETS: readonly QPreset[] = [
  { id: 'narrow', label: 'Q14', q: 14 },
  { id: 'medium', label: 'Q7.5', q: 7.5 },
  { id: 'wide', label: 'Q3.5', q: 3.5 },
];

const FS_HZ = 48000;
const F_MIN_HZ = 200;
const F_MAX_HZ = 8000;
const DB_MIN = -54;
const DB_MAX = 6;
const CLIP_LIMIT_DB = 0;
const SUPPRESS_THRESHOLD_DB = -18;
const BIN_COUNT = 160;
const BAR_COUNT = 48;
const FREQ_TICKS = [200, 500, 1000, 2000, 4000, 8000] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normToFreqHz(u: number): number {
  const clamped = clamp(u, 0, 1);
  return F_MIN_HZ * Math.pow(F_MAX_HZ / F_MIN_HZ, clamped);
}

function freqHzToNorm(freqHz: number): number {
  const clamped = clamp(freqHz, F_MIN_HZ, F_MAX_HZ);
  return Math.log(clamped / F_MIN_HZ) / Math.log(F_MAX_HZ / F_MIN_HZ);
}

function formatHz(freqHz: number): string {
  if (freqHz >= 1000) {
    return `${(freqHz / 1000).toFixed(2)} kHz`;
  }
  return `${Math.round(freqHz)} Hz`;
}

function peakCenterAt(peak: DynamicPeak, elapsedSec: number): number {
  if (peak.sweepSpanHz <= 0 || peak.sweepRateRad <= 0) {
    return peak.baseFreqHz;
  }
  return clamp(
    peak.baseFreqHz + peak.sweepSpanHz * Math.sin(elapsedSec * peak.sweepRateRad + peak.phaseOffset),
    F_MIN_HZ + 45,
    F_MAX_HZ - 320,
  );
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

function createRandomPeak(
  id: number,
  lvl: LevelDef,
  existingPeaks: readonly DynamicPeak[],
  forcedFreqHz?: number,
  isHarmonicChild = false,
): DynamicPeak {
  let baseFreqHz = forcedFreqHz ?? 1000;
  if (forcedFreqHz === undefined) {
    // Pick a log-uniform frequency separated from existing peaks
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const u = 0.1 + Math.random() * 0.8;
      const candidate = Math.round(normToFreqHz(u));
      const tooClose = existingPeaks.some(
        (p) => Math.abs(freqHzToNorm(p.baseFreqHz) - u) < 0.13,
      );
      baseFreqHz = candidate;
      if (!tooClose) break;
    }
  }

  const canSweep = lvl.sweepMode && !isHarmonicChild;
  const sweepSpanHz = canSweep
    ? Math.round(baseFreqHz * (lvl.roomStorm ? 0.22 : 0.17))
    : 0;
  const sweepRateRad = canSweep ? (lvl.roomStorm ? 0.72 : 0.54) + Math.random() * 0.25 : 0;

  return {
    id,
    baseFreqHz,
    currentDb: isHarmonicChild ? -14 : -22 - Math.random() * 6,
    targetDb: 2.2 + lvl.level * 0.35,
    growthRateDbPerSec: (lvl.roomStorm ? 2.5 : 1.5 + lvl.level * 0.22) * (isHarmonicChild ? 1.15 : 1),
    resonanceQ: 10 + (id % 3) * 2.5,
    sweepSpanHz,
    sweepRateRad,
    phaseOffset: Math.random() * Math.PI * 2,
    isHarmonicChild,
    cascadeTimerSec: lvl.harmonicCascade && !isHarmonicChild ? (lvl.roomStorm ? 4.4 : 5.2) : 0,
    cascadeSpawned: !lvl.harmonicCascade || isHarmonicChild,
  };
}

function evalSpectrumPower(
  freqHz: number,
  peaks: readonly DynamicPeak[],
  elapsedSec: number,
): number {
  const pinkDb = -36 - 3.0 * Math.log2(freqHz / F_MIN_HZ);
  let totalPower = Math.pow(10, pinkDb / 10);

  for (const peak of peaks) {
    const center = peakCenterAt(peak, elapsedSec);
    const peakPower = Math.pow(10, peak.currentDb / 10);
    const halfBw = center / (2 * peak.resonanceQ);
    const detune = (freqHz - center) / Math.max(14, halfBw);
    totalPower += peakPower / (1 + detune * detune);
  }

  return totalPower;
}

function waterfallColorForDb(db: number): [number, number, number] {
  const t = clamp((db - DB_MIN) / (DB_MAX - DB_MIN), 0, 1);
  if (t < 0.28) {
    const k = t / 0.28;
    return [Math.round(6 + k * 8), Math.round(14 + k * 42), Math.round(32 + k * 78)];
  }
  if (t < 0.56) {
    const k = (t - 0.28) / 0.28;
    return [Math.round(14 + k * 18), Math.round(56 + k * 145), Math.round(110 + k * 100)];
  }
  if (t < 0.8) {
    const k = (t - 0.56) / 0.24;
    return [Math.round(32 + k * 213), Math.round(201 - k * 40), Math.round(210 - k * 180)];
  }
  const k = (t - 0.8) / 0.2;
  return [245, Math.round(161 - k * 105), Math.round(30 + k * 68)];
}

export function NotchHunterGame() {
  const [score, setScore] = useState<number>(0);
  const [levelNum, setLevelNum] = useState<number>(1);
  const [clearedInLevel, setClearedInLevel] = useState<number>(0);
  const [headroomPct, setHeadroomPct] = useState<number>(100);
  const [notchNorm, setNotchNorm] = useState<number>(0.44);
  const [qPresetIdx, setQPresetIdx] = useState<number>(1);
  const [localAudioOn, setLocalAudioOn] = useState<boolean>(true);
  const [globalMuted, setGlobalMuted] = useState<boolean>(() => isGlobalAudioMuted());
  const [activePeakCount, setActivePeakCount] = useState<number>(1);
  const [bombChargePct, setBombChargePct] = useState<number>(100);
  const [statusMsg, setStatusMsg] = useState<string>(
    'Centra il fischio rosso sullo spettro e premi ZAP!',
  );
  const [levelBanner, setLevelBanner] = useState<{
    completedLevel: number;
    isVictory: boolean;
  } | null>(null);

  const qPreset = Q_PRESETS[qPresetIdx];
  const levelDef = LEVELS[levelNum - 1];
  const notchHz = useMemo(() => normToFreqHz(notchNorm), [notchNorm]);
  const audioActive = localAudioOn && !globalMuted;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 340, height: 224 });

  const synthRef = useRef<ChiptuneSynth | null>(null);
  const joypadRef = useRef<JoypadState>({
    up: false,
    down: false,
    left: false,
    right: false,
    x: 0,
    y: 0,
    actionA: false,
    actionB: false,
  });

  const nextPeakIdRef = useRef<number>(2);
  const peaksRef = useRef<DynamicPeak[]>([createRandomPeak(1, LEVELS[0], [])]);
  const lasersRef = useRef<LaserBeamFx[]>([]);
  const ringsRef = useRef<ZapRingFx[]>([]);
  const particlesRef = useRef<SparkParticle[]>([]);
  const dragPointerRef = useRef<number | null>(null);

  const simRef = useRef({
    score: 0,
    levelNum: 1,
    clearedInLevel: 0,
    spawnedInLevel: 1,
    headroomPct: 100,
    notchNorm: 0.44,
    qFactor: qPreset.q,
    elapsedSec: 0,
    softResetFlash: 0,
    bombCharge: 100,
    bombFlash: 0,
    pausedForLevelModal: false,
    spawnCooldown: 0.4,
  });

  simRef.current.qFactor = qPreset.q;

  // ChiptuneSynth music ('dsp-chill') + SFX active by default, respecting global mute
  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    synth.startMusic('dsp-chill');
    const unsub = subscribeGlobalAudioMuted((muted) => {
      setGlobalMuted(muted);
    });
    return () => {
      unsub();
      synth.dispose();
      synthRef.current = null;
    };
  }, []);

  useEffect(() => {
    synthRef.current?.setLocalMuted(!localAudioOn);
  }, [localAudioOn]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(250, Math.floor(rect.width - 16));
      sizeRef.current = { width, height: 224 };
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

  const spawnZapParticles = useCallback((x: number, y: number, color: string, count = 16) => {
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 45 + Math.random() * 130;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.28,
        color,
        size: 1.8 + Math.random() * 2.2,
      });
    }
  }, []);

  const initLevelState = useCallback((lvlNum: number, resetScore: boolean) => {
    const sim = simRef.current;
    const lvl = LEVELS[lvlNum - 1];
    if (resetScore) {
      sim.score = 0;
      setScore(0);
    }
    sim.levelNum = lvlNum;
    sim.clearedInLevel = 0;
    sim.headroomPct = 100;
    sim.pausedForLevelModal = false;
    sim.bombCharge = 100;
    sim.spawnCooldown = 0.25;

    const initialCount = Math.min(lvl.maxSimultaneous, lvl.totalToClear);
    const fresh: DynamicPeak[] = [];
    for (let i = 0; i < initialCount; i += 1) {
      fresh.push(createRandomPeak(nextPeakIdRef.current, lvl, fresh));
      nextPeakIdRef.current += 1;
    }
    sim.spawnedInLevel = initialCount;
    peaksRef.current = fresh;
    lasersRef.current = [];
    ringsRef.current = [];
    particlesRef.current = [];

    setLevelNum(lvlNum);
    setClearedInLevel(0);
    setHeadroomPct(100);
    setBombChargePct(100);
    setActivePeakCount(fresh.length);
    setLevelBanner(null);
    setStatusMsg(`LV ${lvl.level} · ${lvl.title}: ${lvl.subtitle}`);
  }, []);

  const completeCurrentLevel = useCallback(() => {
    const sim = simRef.current;
    sim.pausedForLevelModal = true;
    const bonus = 150 + sim.levelNum * 80;
    sim.score += bonus;
    setScore(sim.score);
    synthRef.current?.playLevelUp();
    setLevelBanner({
      completedLevel: sim.levelNum,
      isVictory: sim.levelNum >= LEVELS.length,
    });
  }, []);

  const setNotchFromClientX = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 8;
    const padR = 8;
    const plotW = Math.max(100, rect.width - padL - padR);
    const u = clamp((clientX - rect.left - padL) / plotW, 0, 1);
    simRef.current.notchNorm = u;
    setNotchNorm(u);
  }, []);

  const handleZap = useCallback(() => {
    const sim = simRef.current;
    if (sim.pausedForLevelModal) return;

    const { width, height } = sizeRef.current;
    const padL = 8;
    const padR = 8;
    const padT = 14;
    const padB = 22;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const crosshairX = padL + sim.notchNorm * plotW;
    const currentNotchHz = normToFreqHz(sim.notchNorm);
    const captureHalfWidthNorm = sim.qFactor <= 4 ? 0.115 : sim.qFactor <= 8 ? 0.08 : 0.058;

    let hitCount = 0;
    const remaining: DynamicPeak[] = [];

    for (const peak of peaksRef.current) {
      const centerHz = peakCenterAt(peak, sim.elapsedSec);
      const peakNorm = freqHzToNorm(centerHz);
      const distNorm = Math.abs(peakNorm - sim.notchNorm);
      const notchGain = computeNotchMagSq(centerHz, currentNotchHz, sim.qFactor);

      if (distNorm <= captureHalfWidthNorm || notchGain < 0.26) {
        hitCount += 1;
        const dbNorm = (clamp(peak.currentDb, DB_MIN, DB_MAX) - DB_MIN) / (DB_MAX - DB_MIN);
        const px = padL + peakNorm * plotW;
        const py = padT + plotH * (1 - dbNorm);
        ringsRef.current.push({
          x: px,
          y: py,
          life: 0,
          maxLife: 0.45,
          color: '#22d3ee',
        });
        spawnZapParticles(px, py, peak.isHarmonicChild ? '#f472b6' : '#fbbf24', 18);
      } else {
        remaining.push(peak);
      }
    }

    lasersRef.current.push({
      x: crosshairX,
      life: 0,
      maxLife: 0.25,
      hit: hitCount > 0,
    });

    synthRef.current?.playShoot();

    if (hitCount > 0) {
      peaksRef.current = remaining;
      const lvl = LEVELS[sim.levelNum - 1];
      const points = hitCount * (120 + sim.levelNum * 25) + (hitCount > 1 ? 90 : 0);
      sim.score += points;
      sim.clearedInLevel += hitCount;
      sim.headroomPct = Math.min(100, sim.headroomPct + hitCount * 7);
      if (lvl.roomStorm) {
        sim.bombCharge = Math.min(100, sim.bombCharge + hitCount * 35);
      }

      setScore(sim.score);
      setClearedInLevel(Math.min(lvl.totalToClear, sim.clearedInLevel));
      setHeadroomPct(Math.round(sim.headroomPct));
      setBombChargePct(Math.round(sim.bombCharge));
      setActivePeakCount(remaining.length);
      synthRef.current?.playPoint();

      if (sim.clearedInLevel >= lvl.totalToClear) {
        peaksRef.current = [];
        completeCurrentLevel();
      } else {
        setStatusMsg(`ZAP! +${points} pt · ${Math.max(0, lvl.totalToClear - sim.clearedInLevel)} rimasti`);
      }
    } else {
      setStatusMsg('Fuori bersaglio: centra il picco rosso col mirino cyan!');
    }
  }, [completeCurrentLevel, spawnZapParticles]);

  const handleTriggerQBomb = useCallback(() => {
    const sim = simRef.current;
    if (sim.pausedForLevelModal) return;
    if (sim.bombCharge < 100) {
      setStatusMsg(`Q-BOMB in carica (${Math.round(sim.bombCharge)}%) — zappa picchi per ricaricare!`);
      synthRef.current?.playBlip(false);
      return;
    }

    const { width, height } = sizeRef.current;
    const padL = 8;
    const padR = 8;
    const padT = 14;
    const padB = 22;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const hitCount = peaksRef.current.length;
    for (const peak of peaksRef.current) {
      const centerHz = peakCenterAt(peak, sim.elapsedSec);
      const peakNorm = freqHzToNorm(centerHz);
      const dbNorm = (clamp(peak.currentDb, DB_MIN, DB_MAX) - DB_MIN) / (DB_MAX - DB_MIN);
      const px = padL + peakNorm * plotW;
      const py = padT + plotH * (1 - dbNorm);
      ringsRef.current.push({
        x: px,
        y: py,
        life: 0,
        maxLife: 0.65,
        color: '#a855f7',
        maxRadius: 54,
      });
      spawnZapParticles(px, py, '#22d3ee', 22);
    }

    lasersRef.current.push({
      x: width * 0.5,
      life: 0,
      maxLife: 0.36,
      hit: true,
      isBomb: true,
    });

    sim.bombCharge = 0;
    sim.bombFlash = 1;
    peaksRef.current = [];
    const lvl = LEVELS[sim.levelNum - 1];
    const pts = Math.max(150, hitCount * 160);
    sim.score += pts;
    sim.clearedInLevel += hitCount;
    sim.headroomPct = 100;

    setScore(sim.score);
    setBombChargePct(0);
    setHeadroomPct(100);
    setClearedInLevel(Math.min(lvl.totalToClear, sim.clearedInLevel));
    setActivePeakCount(0);

    synthRef.current?.playPowerup();

    if (sim.clearedInLevel >= lvl.totalToClear) {
      completeCurrentLevel();
    } else {
      setStatusMsg(`Q-BOMB DETONATA! Banda azzerata (+${pts} pt)`);
    }
  }, [completeCurrentLevel, spawnZapParticles]);

  const handleCycleQ = useCallback(() => {
    setQPresetIdx((prev) => {
      const next = (prev + 1) % Q_PRESETS.length;
      synthRef.current?.playBlip(false);
      return next;
    });
  }, []);

  const handlePressB = useCallback(() => {
    const lvl = LEVELS[simRef.current.levelNum - 1];
    if (lvl.roomStorm) {
      handleTriggerQBomb();
    } else {
      handleCycleQ();
    }
  }, [handleCycleQ, handleTriggerQBomb]);

  const handleNextLevel = useCallback(() => {
    if (!levelBanner) return;
    if (levelBanner.isVictory) {
      initLevelState(1, true);
    } else {
      initLevelState(levelBanner.completedLevel + 1, false);
    }
    synthRef.current?.playBlip(true);
  }, [initLevelState, levelBanner]);

  const handleReset = useCallback(() => {
    initLevelState(1, true);
    synthRef.current?.playBlip(false);
  }, [initLevelState]);

  const handleJoypadChange = useCallback((next: JoypadState) => {
    joypadRef.current = next;
  }, []);

  // Main 60fps simulation + Waterfall + Neon Bars FFT render loop
  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    let lastHudSyncMs = 0;
    let lastWaterfallMs = 0;

    const renderFrame = (nowMs: number) => {
      const dtSec = Math.min(0.035, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;

      const sim = simRef.current;
      sim.elapsedSec = (nowMs - startMs) / 1000;
      if (sim.softResetFlash > 0) sim.softResetFlash = Math.max(0, sim.softResetFlash - dtSec);
      if (sim.bombFlash > 0) sim.bombFlash = Math.max(0, sim.bombFlash - dtSec * 1.9);

      const lvl = LEVELS[sim.levelNum - 1];

      // 2-way Joypad movement
      const joy = joypadRef.current;
      if (joy.x !== 0 && !sim.pausedForLevelModal) {
        sim.notchNorm = clamp(sim.notchNorm + joy.x * 0.58 * dtSec, 0, 1);
      }

      const currentNotchHz = normToFreqHz(sim.notchNorm);
      let clippingOverflowDb = 0;

      if (!sim.pausedForLevelModal) {
        // Passive Q-BOMB recharge in Room Storm
        if (lvl.roomStorm && sim.bombCharge < 100) {
          sim.bombCharge = Math.min(100, sim.bombCharge + 9.5 * dtSec);
        }

        // Spawn needed peaks up to maxSimultaneous while clearedInLevel < totalToClear
        const remainingNeeded = lvl.totalToClear - sim.clearedInLevel;
        if (peaksRef.current.length < Math.min(lvl.maxSimultaneous, remainingNeeded)) {
          sim.spawnCooldown -= dtSec;
          if (sim.spawnCooldown <= 0) {
            const np = createRandomPeak(nextPeakIdRef.current, lvl, peaksRef.current);
            nextPeakIdRef.current += 1;
            peaksRef.current = [...peaksRef.current, np];
            sim.spawnedInLevel += 1;
            sim.spawnCooldown = lvl.roomStorm ? 0.35 : 0.65;
          }
        }

        // Update peaks, harmonic cascades, and notch suppression
        const nextPeaks: DynamicPeak[] = [];
        const newlySpawnedChildren: DynamicPeak[] = [];
        let suppressedAny = false;

        for (const peak of peaksRef.current) {
          const centerHz = peakCenterAt(peak, sim.elapsedSec);
          const notchGain = computeNotchMagSq(centerHz, currentNotchHz, sim.qFactor);
          const notchAttenDb = -10 * Math.log10(Math.max(1e-4, notchGain));

          if (notchAttenDb > 10) {
            peak.currentDb -= (3.0 + notchAttenDb * 0.2) * dtSec;
          } else {
            peak.currentDb = Math.min(
              peak.targetDb,
              peak.currentDb + peak.growthRateDbPerSec * dtSec,
            );
          }

          // Lv.4 & Lv.5 Harmonic Cascade: spawn 2nd harmonic if fundamental lingers too long
          if (lvl.harmonicCascade && !peak.cascadeSpawned && peak.cascadeTimerSec > 0) {
            peak.cascadeTimerSec -= dtSec;
            if (peak.cascadeTimerSec <= 0) {
              peak.cascadeSpawned = true;
              const harmHz = clamp(centerHz * 2, F_MIN_HZ + 120, F_MAX_HZ - 240);
              const child = createRandomPeak(
                nextPeakIdRef.current,
                lvl,
                peaksRef.current,
                harmHz,
                true,
              );
              nextPeakIdRef.current += 1;
              newlySpawnedChildren.push(child);
              synthRef.current?.playHit();
              setStatusMsg(`CASCATA ARMONICA! 2ª armonica generata a ${formatHz(harmHz)}`);
            }
          }

          const effectiveDb = peak.currentDb - notchAttenDb * 0.85;
          if (effectiveDb > CLIP_LIMIT_DB) {
            clippingOverflowDb += effectiveDb - CLIP_LIMIT_DB + 0.8;
          }

          if (peak.currentDb < -34) {
            suppressedAny = true;
            sim.score += 100 + sim.levelNum * 20;
            sim.clearedInLevel += 1;
            const peakNorm = freqHzToNorm(centerHz);
            const { width, height } = sizeRef.current;
            const px = 8 + peakNorm * (width - 16);
            const py = height * 0.55;
            ringsRef.current.push({
              x: px,
              y: py,
              life: 0,
              maxLife: 0.42,
              color: '#22c55e',
            });
            spawnZapParticles(px, py, '#4ade80', 14);
          } else {
            nextPeaks.push(peak);
          }
        }

        if (newlySpawnedChildren.length > 0) {
          peaksRef.current = [...nextPeaks, ...newlySpawnedChildren];
        } else {
          peaksRef.current = nextPeaks;
        }

        if (suppressedAny) {
          synthRef.current?.playPoint();
          if (sim.clearedInLevel >= lvl.totalToClear) {
            peaksRef.current = [];
            completeCurrentLevel();
          }
        }

        // Headroom drain on clip & gentle recovery
        if (clippingOverflowDb > 0) {
          sim.headroomPct = Math.max(0, sim.headroomPct - (5.4 + clippingOverflowDb * 2.2) * dtSec);
        } else {
          sim.headroomPct = Math.min(100, sim.headroomPct + 3.4 * dtSec);
        }

        if (sim.headroomPct <= 0) {
          sim.headroomPct = 100;
          sim.softResetFlash = 1.0;
          const resetPeak = createRandomPeak(nextPeakIdRef.current, lvl, []);
          nextPeakIdRef.current += 1;
          peaksRef.current = [resetPeak];
          setStatusMsg('PROTEZIONE CLIP — Ripartenza morbida anti-stress!');
          synthRef.current?.playHit();
        }
      }

      // Advance FX
      lasersRef.current = lasersRef.current.filter((l) => {
        l.life += dtSec;
        return l.life < l.maxLife;
      });
      ringsRef.current = ringsRef.current.filter((r) => {
        r.life += dtSec;
        return r.life < r.maxLife;
      });
      const aliveParticles: SparkParticle[] = [];
      for (const p of particlesRef.current) {
        p.life += dtSec;
        if (p.life < p.maxLife) {
          p.x += p.vx * dtSec;
          p.y += p.vy * dtSec;
          p.vx *= 0.94;
          p.vy *= 0.94;
          aliveParticles.push(p);
        }
      }
      particlesRef.current = aliveParticles;

      if (nowMs - lastHudSyncMs >= 55) {
        lastHudSyncMs = nowMs;
        setNotchNorm(sim.notchNorm);
        setScore(sim.score);
        setClearedInLevel(Math.min(lvl.totalToClear, sim.clearedInLevel));
        setHeadroomPct(Math.round(sim.headroomPct));
        setActivePeakCount(peaksRef.current.length);
        setBombChargePct(Math.round(sim.bombCharge));
      }

      // Compute FFT Spectrum bins (post-notch)
      const binDbs: number[] = new Array(BIN_COUNT);
      let hottestDb = -90;
      for (let i = 0; i < BIN_COUNT; i += 1) {
        const u = i / (BIN_COUNT - 1);
        const f = normToFreqHz(u);
        const shimmer =
          0.65 * Math.sin(sim.elapsedSec * 7.8 + i * 0.45) +
          0.38 * Math.cos(sim.elapsedSec * 11.4 + i * 0.85);
        const basePwr = evalSpectrumPower(f, peaksRef.current, sim.elapsedSec);
        const g = computeNotchMagSq(f, currentNotchHz, sim.qFactor);
        const outDb = 10 * Math.log10(Math.max(1e-9, basePwr * g)) + shimmer;
        binDbs[i] = outDb;
        if (outDb > hottestDb) hottestDb = outDb;
      }

      // Update scrolling Waterfall Spectrogram offscreen buffer
      if (!waterfallCanvasRef.current) {
        const wf = document.createElement('canvas');
        wf.width = BIN_COUNT;
        wf.height = 84;
        const wfCtx = wf.getContext('2d');
        if (wfCtx) {
          wfCtx.fillStyle = '#050b14';
          wfCtx.fillRect(0, 0, wf.width, wf.height);
        }
        waterfallCanvasRef.current = wf;
      }

      const wf = waterfallCanvasRef.current;
      if (wf && nowMs - lastWaterfallMs >= 42) {
        lastWaterfallMs = nowMs;
        const wfCtx = wf.getContext('2d');
        if (wfCtx) {
          // Scroll existing spectrogram down by 2px
          wfCtx.drawImage(wf, 0, 0, wf.width, wf.height - 2, 0, 2, wf.width, wf.height - 2);
          const rowImg = wfCtx.createImageData(BIN_COUNT, 2);
          for (let i = 0; i < BIN_COUNT; i += 1) {
            const [r, g, b] = waterfallColorForDb(binDbs[i]);
            for (let row = 0; row < 2; row += 1) {
              const idx = (row * BIN_COUNT + i) * 4;
              rowImg.data[idx] = r;
              rowImg.data[idx + 1] = g;
              rowImg.data[idx + 2] = b;
              rowImg.data[idx + 3] = 255;
            }
          }
          wfCtx.putImageData(rowImg, 0, 0);
        }
      }

      // Draw HiDPI FFT Canvas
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
            const norm = (clamp(db, DB_MIN, DB_MAX) - DB_MIN) / (DB_MAX - DB_MIN);
            return padT + plotH * (1 - norm);
          };

          // Smoked optical glass FFT backdrop
          const bgGrad = ctx.createRadialGradient(
            width * 0.5,
            height * 0.45,
            16,
            width * 0.5,
            height * 0.5,
            width * 0.75,
          );
          bgGrad.addColorStop(0, '#172434');
          bgGrad.addColorStop(0.65, '#0B1220');
          bgGrad.addColorStop(1, '#060A13');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, width, height);

          // Draw scrolling colorful waterfall spectrogram behind optical bars
          if (wf) {
            ctx.save();
            ctx.globalAlpha = 0.52;
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(wf, padL, padT, plotW, plotH);
            ctx.restore();
          }

          if (sim.softResetFlash > 0) {
            ctx.fillStyle = `rgba(245, 158, 11, ${sim.softResetFlash * 0.18})`;
            ctx.fillRect(0, 0, width, height);
          }
          if (sim.bombFlash > 0) {
            ctx.fillStyle = `rgba(168, 85, 247, ${sim.bombFlash * 0.28})`;
            ctx.fillRect(0, 0, width, height);
          }

          // Grid lines
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
          ctx.lineWidth = 1;
          ctx.font = '600 10px JetBrains Mono, monospace';
          for (const dbTick of [0, -18, -36, -48]) {
            const y = dbToY(dbTick);
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(padL + plotW, y);
            ctx.stroke();
            ctx.fillStyle = dbTick === 0 ? 'rgba(248, 113, 113, 0.9)' : 'rgba(203, 213, 225, 0.65)';
            ctx.fillText(`${dbTick}`, padL + 2, y - 3);
          }

          for (const tickHz of FREQ_TICKS) {
            const u = freqHzToNorm(tickHz);
            const x = padL + u * plotW;
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
            ctx.beginPath();
            ctx.moveTo(x, padT);
            ctx.lineTo(x, padT + plotH);
            ctx.stroke();
            ctx.fillStyle = '#94a3b8';
            const label = tickHz >= 1000 ? `${tickHz / 1000}k` : `${tickHz}`;
            const offset = tickHz === 8000 ? -18 : tickHz === 200 ? 0 : -10;
            ctx.fillText(label, x + offset, height - 6);
          }

          // 0 dB Clip Warning Line
          const zeroY = dbToY(0);
          ctx.save();
          ctx.strokeStyle =
            clippingOverflowDb > 0 ? 'rgba(239, 68, 68, 0.95)' : 'rgba(245, 158, 11, 0.5)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(padL, zeroY);
          ctx.lineTo(padL + plotW, zeroY);
          ctx.stroke();
          ctx.restore();

          // Neon Vertical FFT Bars
          const barSlotW = plotW / BAR_COUNT;
          const barW = Math.max(2, barSlotW - 1.5);
          for (let b = 0; b < BAR_COUNT; b += 1) {
            const binIdx = Math.min(BIN_COUNT - 1, Math.round((b / (BAR_COUNT - 1)) * (BIN_COUNT - 1)));
            const db = binDbs[binIdx];
            const barTopY = dbToY(db);
            const barH = Math.max(2, padT + plotH - barTopY);
            const bx = padL + b * barSlotW + 0.75;
            const barColor =
              db > 0 ? '#F43F5E' : db > SUPPRESS_THRESHOLD_DB ? '#D4AF37' : '#00E6FF';
            ctx.save();
            ctx.fillStyle = barColor;
            ctx.globalAlpha = 0.65;
            ctx.fillRect(bx, barTopY, barW, barH);
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = db > SUPPRESS_THRESHOLD_DB ? '#FFF2B8' : '#E2E8F0';
            ctx.fillRect(bx, barTopY, barW, 2);
            ctx.restore();
          }

          // Glowing FFT Envelope Curve
          ctx.save();
          ctx.strokeStyle =
            hottestDb > 0 ? '#FB7185' : hottestDb > SUPPRESS_THRESHOLD_DB ? '#D4AF37' : '#10B981';
          ctx.shadowColor = hottestDb > 0 ? '#EF4444' : '#00E6FF';
          ctx.shadowBlur = 10;
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < BIN_COUNT; i += 1) {
            const x = padL + (i / (BIN_COUNT - 1)) * plotW;
            const y = dbToY(binDbs[i]);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();

          // Resonant Peak Target Reticles (with harmonic cascade countdown ring!)
          for (const peak of peaksRef.current) {
            const centerHz = peakCenterAt(peak, sim.elapsedSec);
            const px = padL + freqHzToNorm(centerHz) * plotW;
            const py = dbToY(peak.currentDb);
            const isDanger = peak.currentDb >= -2;
            const pulse = 6 + Math.sin(sim.elapsedSec * 9 + peak.id) * 1.8;

            ctx.save();
            ctx.strokeStyle = peak.isHarmonicChild
              ? '#e879f9'
              : isDanger
                ? '#ef4444'
                : '#fbbf24';
            ctx.fillStyle = peak.isHarmonicChild
              ? 'rgba(232, 121, 249, 0.9)'
              : isDanger
                ? 'rgba(239, 68, 68, 0.9)'
                : 'rgba(245, 158, 11, 0.9)';
            ctx.shadowColor = ctx.strokeStyle;
            ctx.shadowBlur = 10;
            ctx.lineWidth = 1.8;

            ctx.beginPath();
            ctx.arc(px, py, pulse, 0, Math.PI * 2);
            ctx.stroke();

            // Cascade countdown warning arc for Lv 4 & 5 fundamentals
            if (!peak.cascadeSpawned && peak.cascadeTimerSec > 0) {
              const frac = clamp(peak.cascadeTimerSec / 5.2, 0, 1);
              ctx.strokeStyle = '#f43f5e';
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.arc(px, py, pulse + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
              ctx.stroke();
            }

            ctx.beginPath();
            ctx.arc(px, py, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Glowing Notch Filter Curve
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 12;
          ctx.lineWidth = 5;
          ctx.beginPath();
          for (let i = 0; i < BIN_COUNT; i += 1) {
            const u = i / (BIN_COUNT - 1);
            const f = normToFreqHz(u);
            const g = computeNotchMagSq(f, currentNotchHz, sim.qFactor);
            const filterDb = 10 * Math.log10(Math.max(1e-5, g));
            const x = padL + u * plotW;
            const y = dbToY(filterDb);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();

          // Precision Optical Cyan #00E6FF Crosshair Reticle
          const crosshairX = padL + sim.notchNorm * plotW;
          ctx.save();
          ctx.strokeStyle = 'rgba(0, 230, 255, 0.95)';
          ctx.shadowColor = '#00E6FF';
          ctx.shadowBlur = 10;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(crosshairX, padT);
          ctx.lineTo(crosshairX, padT + plotH);
          ctx.stroke();

          // Precision reticle horizontal vernier ticks & center ring
          const reticleY = padT + plotH * 0.42;
          ctx.beginPath();
          ctx.arc(crosshairX, reticleY, 10, 0, Math.PI * 2);
          ctx.moveTo(crosshairX - 15, reticleY);
          ctx.lineTo(crosshairX - 6, reticleY);
          ctx.moveTo(crosshairX + 6, reticleY);
          ctx.lineTo(crosshairX + 15, reticleY);
          ctx.stroke();

          ctx.fillStyle = '#00E6FF';
          ctx.beginPath();
          ctx.moveTo(crosshairX - 6, padT);
          ctx.lineTo(crosshairX + 6, padT);
          ctx.lineTo(crosshairX, padT + 8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          // Laser Zap Beams
          for (const laser of lasersRef.current) {
            const alpha = Math.max(0, 1 - laser.life / laser.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha;
            if (laser.isBomb) {
              ctx.fillStyle = 'rgba(168, 85, 247, 0.45)';
              ctx.fillRect(padL, padT, plotW, plotH);
            } else {
              ctx.strokeStyle = laser.hit ? '#fbbf24' : '#38bdf8';
              ctx.lineWidth = laser.hit ? 7 : 4;
              ctx.shadowColor = laser.hit ? '#f59e0b' : '#22d3ee';
              ctx.shadowBlur = 14;
              ctx.beginPath();
              ctx.moveTo(laser.x, padT);
              ctx.lineTo(laser.x, padT + plotH);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Shockwave Zap Rings
          for (const ring of ringsRef.current) {
            const progress = ring.life / ring.maxLife;
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - progress);
            ctx.strokeStyle = ring.color;
            ctx.shadowColor = ring.color;
            ctx.shadowBlur = 10;
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(ring.x, ring.y, 6 + progress * (ring.maxRadius ?? 36), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // Flash Spark Particles
          for (const p of particlesRef.current) {
            const alpha = Math.max(0, 1 - p.life / p.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Smoked optical glass specular reflection + champagne gold inner rim
          const sheen = ctx.createLinearGradient(0, 0, width * 0.85, height);
          sheen.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
          sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
          sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
          sheen.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
          ctx.fillStyle = sheen;
          ctx.fillRect(0, 0, width, height);

          ctx.strokeStyle = 'rgba(212, 175, 55, 0.52)';
          ctx.lineWidth = 2;
          ctx.strokeRect(1, 1, width - 2, height - 2);

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [completeCurrentLevel, spawnZapParticles]);

  const headroomTone =
    headroomPct > 55 ? 'var(--level-1)' : headroomPct > 25 ? 'var(--amber-bright)' : 'var(--danger)';
  const levelProgressPct = clamp((clearedInLevel / levelDef.totalToClear) * 100, 0, 100);

  return (
    <div className="panel stack" style={{ gap: 10 }}>
      <div className="panel-header" style={{ marginBottom: 0 }}>
        <div>
          <h3 className="panel-title">Notch Hunter Arcade</h3>
          <p className="panel-subtitle">{levelDef.subtitle}</p>
        </div>
        <div className="row">
          <button
            type="button"
            className={`btn ${audioActive ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setLocalAudioOn((prev) => !prev)}
            aria-pressed={audioActive}
            aria-label="Attiva o disattiva musica e SFX"
            style={{ minHeight: 40, padding: '4px 10px' }}
          >
            {audioActive ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <span style={{ fontSize: '0.76rem' }}>{globalMuted ? 'MUTO' : 'AUDIO'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleReset}
            aria-label="Reset"
            style={{ minHeight: 40 }}
          >
            <RotateCcw size={17} />
          </button>
        </div>
      </div>

      {/* Level Badge + Progress Bar */}
      <div className="stack" style={{ gap: 5 }}>
        <div className="row-between">
          <span className="badge badge-cyan mono" style={{ fontSize: '0.74rem' }}>
            LV {levelNum}/{LEVELS.length} · {levelDef.title}
          </span>
          <span className="mono muted" style={{ fontSize: '0.72rem' }}>
            {clearedInLevel}/{levelDef.totalToClear} FISCHI
          </span>
        </div>
        <div className="progress-bar" style={{ height: 6 }}>
          <div
            className="progress-bar-fill"
            style={{
              width: `${levelProgressPct}%`,
              background: 'linear-gradient(90deg, #22d3ee, #f59e0b)',
            }}
          />
        </div>
      </div>

      {/* Telemetry: SCORE, LV, HEADROOM %, NOTCH */}
      <div className="telemetry-grid">
        <div className="telemetry-cell">
          <span className="telemetry-label">SCORE</span>
          <span className="telemetry-value" style={{ color: 'var(--amber-bright)' }}>
            {score}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">ATTIVI</span>
          <span className="telemetry-value" style={{ color: '#f472b6' }}>
            {activePeakCount}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">HEADROOM</span>
          <span className="telemetry-value" style={{ color: headroomTone }}>
            {headroomPct}%
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">NOTCH</span>
          <span className="telemetry-value" style={{ fontSize: '0.9rem', color: 'var(--accent)' }}>
            {formatHz(notchHz)}
          </span>
        </div>
      </div>

      {/* Q Preset Selector + Room Storm Q-BOMB Gauge */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
        <div className="row" role="group" aria-label="Larghezza Notch Q" style={{ gap: 6 }}>
          {Q_PRESETS.map((preset, idx) => (
            <button
              key={preset.id}
              type="button"
              className={`chip mono ${qPresetIdx === idx ? 'chip-active' : ''}`}
              onClick={() => {
                setQPresetIdx(idx);
                synthRef.current?.playBlip(false);
              }}
              style={{ minHeight: 36, padding: '4px 10px', fontSize: '0.72rem' }}
            >
              <Crosshair size={12} />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        {levelDef.roomStorm ? (
          <span
            className={`badge mono ${bombChargePct >= 100 ? 'badge-amber' : 'badge-cyan'}`}
            style={{ fontSize: '0.72rem' }}
          >
            <Bomb size={13} />
            <span>Q-BOMB {bombChargePct}%</span>
          </span>
        ) : (
          <span className="badge badge-amber mono" style={{ fontSize: '0.72rem' }}>
            <Zap size={13} />
            <span>{activePeakCount} picchi</span>
          </span>
        )}
      </div>

      {/* HiDPI Optical Smoked-Glass FFT Display in Champagne Gold Bezel */}
      <div
        ref={containerRef}
        className="vu-canvas-wrap"
        style={{
          position: 'relative',
          padding: 8,
          borderRadius: 14,
          background: 'linear-gradient(145deg, #2C3E50 0%, #172434 55%, #0B1220 100%)',
          border: '2px solid rgba(212, 175, 55, 0.72)',
          boxShadow:
            'inset 0 1px 0 rgba(246, 226, 156, 0.32), 0 10px 26px rgba(0, 0, 0, 0.55)',
        }}
      >
        <canvas
          ref={canvasRef}
          className="vu-canvas"
          style={{ height: 224, touchAction: 'none', cursor: 'crosshair' }}
          onPointerDown={(e) => {
            if (simRef.current.pausedForLevelModal) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            dragPointerRef.current = e.pointerId;
            setNotchFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (dragPointerRef.current !== e.pointerId) return;
            e.preventDefault();
            setNotchFromClientX(e.clientX);
          }}
          onPointerUp={(e) => {
            if (dragPointerRef.current !== e.pointerId) return;
            dragPointerRef.current = null;
          }}
          onPointerCancel={(e) => {
            if (dragPointerRef.current !== e.pointerId) return;
            dragPointerRef.current = null;
          }}
        />

        {levelBanner && (
          <div
            style={{
              position: 'absolute',
              inset: 8,
              borderRadius: 10,
              background: 'rgba(5, 10, 18, 0.9)',
              border: '1.5px solid rgba(34, 211, 238, 0.72)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: 14,
              textAlign: 'center',
              backdropFilter: 'blur(4px)',
            }}
          >
            <div className="row" style={{ color: '#22d3ee', fontWeight: 800, fontSize: '1.05rem' }}>
              {levelBanner.isVictory ? <Trophy size={20} /> : <Sparkles size={20} />}
              <span>
                {levelBanner.isVictory
                  ? 'ROOM STORM DOMINATA!'
                  : `LIVELLO ${levelBanner.completedLevel}/5 COMPLETATO!`}
              </span>
            </div>
            <div className="mono" style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
              SCORE TOTALE {score} PT · HEADROOM {headroomPct}%
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleNextLevel}
              style={{ minHeight: 44, padding: '8px 18px', fontWeight: 700 }}
            >
              <span>
                {levelBanner.isVictory ? 'NUOVA PARTITA' : `LIVELLO ${levelBanner.completedLevel + 1}`}
              </span>
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </div>

      {/* Status Bar */}
      <div
        className={`status-banner ${headroomPct > 35 ? 'status-ok badge-success' : 'status-warn badge-amber'}`}
        style={{
          padding: '8px 12px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${headroomPct > 35 ? 'rgba(34, 197, 94, 0.42)' : 'rgba(245, 158, 11, 0.5)'}`,
          background: headroomPct > 35 ? 'var(--success-soft)' : 'var(--amber-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.8rem',
          fontWeight: 600,
        }}
      >
        <span className="row" style={{ gap: 6 }}>
          <ShieldCheck size={15} />
          <span>{statusMsg}</span>
        </span>
      </div>

      {/* Virtual Joypad (2-way + ZAP + Q-WIDE / Q-BOMB) */}
      <VirtualJoypad
        mode="2way"
        labelA="ZAP"
        toneA="amber"
        labelB={levelDef.roomStorm ? 'Q-BOMB' : 'Q-WIDE'}
        toneB={levelDef.roomStorm && bombChargePct >= 100 ? 'danger' : 'cyan'}
        onChange={handleJoypadChange}
        onPressA={handleZap}
        onPressB={handlePressB}
      />
    </div>
  );
}
