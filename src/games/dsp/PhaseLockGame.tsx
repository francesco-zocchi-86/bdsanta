import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';
import { isGlobalAudioMuted, subscribeGlobalAudioMuted } from '../../utils/audioSettings';

type AxisId = 'amp' | 'freq' | 'phase' | 'harm';

interface AxisCommand {
  axis: AxisId;
  sign: 1 | -1;
  strength: number;
}

interface ActiveAxisUi {
  axis: AxisId;
  sign: 1 | -1;
}

interface LevelDef {
  level: number;
  title: string;
  subtitle: string;
  varyFreq: boolean;
  hasHarmonic2: boolean;
  hasHarmonic3: boolean;
  drifting: boolean;
}

interface TargetConfig {
  level: number;
  baseFreq: number;
  basePhaseDeg: number;
  baseAmp: number;
  harmonic: number;
  harmonic3Scale: number;
  drifting: boolean;
}

interface UserWaveParams {
  freq: number;
  phaseDeg: number;
  amp: number;
  harmonic: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
}

interface HarmonicAudioNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  targetFund: OscillatorNode;
  targetH2: OscillatorNode;
  targetH3: OscillatorNode;
  targetH2Gain: GainNode;
  targetH3Gain: GainNode;
  userFund: OscillatorNode;
  userH2: OscillatorNode;
  userH3: OscillatorNode;
  userH2Gain: GainNode;
  userH3Gain: GainNode;
}

const LEVELS: readonly LevelDef[] = [
  {
    level: 1,
    title: 'Sinusoide Pura',
    subtitle: '8-Way: ↑↓ AMP · ↗↙ FASE, poi premi LOCK.',
    varyFreq: false,
    hasHarmonic2: false,
    hasHarmonic3: false,
    drifting: false,
  },
  {
    level: 2,
    title: 'Cambio Frequenza',
    subtitle: '8-Way: ←→ FREQ insieme ad AMP e FASE.',
    varyFreq: true,
    hasHarmonic2: false,
    hasHarmonic3: false,
    drifting: false,
  },
  {
    level: 3,
    title: 'Doppia Armonica',
    subtitle: 'Diagonale ↖↘ HARM per domare la 2ª armonica.',
    varyFreq: true,
    hasHarmonic2: true,
    hasHarmonic3: false,
    drifting: false,
  },
  {
    level: 4,
    title: 'Deriva Termica',
    subtitle: 'Target in deriva: tieni [FINE] per trim 0.28× e blocca ≥ 94%!',
    varyFreq: true,
    hasHarmonic2: true,
    hasHarmonic3: false,
    drifting: true,
  },
  {
    level: 5,
    title: 'Master Harmonic Lock',
    subtitle: 'Precisione multi-armonica (H1+H2+H3) · 8 settori + FINE 0.28×.',
    varyFreq: true,
    hasHarmonic2: true,
    hasHarmonic3: true,
    drifting: true,
  },
];

const SAMPLE_COUNT = 220;
const LOCK_THRESHOLD_PCT = 94;
const TARGET_AUDIO_HZ = 220;

function wrapDeg(deg: number): number {
  let d = (((deg + 180) % 360) + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Maps joypad vector (x, y) onto 8 x 45-degree sectors. */
function resolveJoypadAxis8Way(x: number, y: number): AxisCommand | null {
  const mag = Math.hypot(x, y);
  if (mag < 0.2) return null;
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  const strength = Math.min(1, mag);

  if (deg > -22.5 && deg <= 22.5) return { axis: 'freq', sign: 1, strength };
  if (deg > 22.5 && deg <= 67.5) return { axis: 'harm', sign: -1, strength };
  if (deg > 67.5 && deg <= 112.5) return { axis: 'amp', sign: -1, strength };
  if (deg > 112.5 && deg <= 157.5) return { axis: 'phase', sign: -1, strength };
  if (deg > 157.5 || deg <= -157.5) return { axis: 'freq', sign: -1, strength };
  if (deg > -157.5 && deg <= -112.5) return { axis: 'harm', sign: 1, strength };
  if (deg > -112.5 && deg <= -67.5) return { axis: 'amp', sign: 1, strength };
  return { axis: 'phase', sign: 1, strength };
}

function generateRandomStage(levelNum: number): {
  target: TargetConfig;
  initialUser: UserWaveParams;
} {
  const def = LEVELS[clamp(levelNum - 1, 0, LEVELS.length - 1)];

  const baseFreq = Number(randRange(1.15, 2.75).toFixed(2));
  const basePhaseDeg = Math.round(randRange(-165, 165));
  const baseAmp = Number(randRange(0.48, 0.92).toFixed(2));
  const harmonic = def.hasHarmonic2
    ? Number(randRange(def.hasHarmonic3 ? 0.2 : 0.14, 0.44).toFixed(2))
    : 0;
  const harmonic3Scale = def.hasHarmonic3 ? 0.55 : 0;

  const phaseSign = Math.random() < 0.5 ? -1 : 1;
  const startPhaseDeg = Math.round(wrapDeg(basePhaseDeg + phaseSign * randRange(80, 145)));

  const ampSign = baseAmp > 0.7 ? -1 : 1;
  const startAmp = Number(clamp(baseAmp + ampSign * randRange(0.2, 0.3), 0.28, 1.0).toFixed(2));

  let startFreq = baseFreq;
  if (def.varyFreq) {
    const fSign = baseFreq > 2.0 ? -1 : 1;
    startFreq = Number(clamp(baseFreq + fSign * randRange(0.35, 0.72), 0.85, 3.1).toFixed(2));
  }

  let startHarmonic = 0;
  if (def.hasHarmonic2) {
    const hSign = harmonic > 0.28 ? -1 : 1;
    startHarmonic = Number(clamp(harmonic + hSign * randRange(0.14, 0.26), 0, 0.5).toFixed(2));
  }

  return {
    target: {
      level: def.level,
      baseFreq,
      basePhaseDeg,
      baseAmp,
      harmonic,
      harmonic3Scale,
      drifting: def.drifting,
    },
    initialUser: {
      freq: startFreq,
      phaseDeg: startPhaseDeg,
      amp: startAmp,
      harmonic: startHarmonic,
    },
  };
}

function evalWave(
  normX: number,
  freq: number,
  phaseRad: number,
  amp: number,
  harmonic: number,
  harmonic3Scale: number,
  scrollRad: number,
): number {
  const arg = normX * Math.PI * 2 * freq + phaseRad + scrollRad;
  const h1 = Math.sin(arg);
  const h2 = harmonic > 0 ? harmonic * Math.sin(2 * arg) : 0;
  const h3 = harmonic > 0 && harmonic3Scale > 0 ? harmonic * harmonic3Scale * Math.sin(3 * arg) : 0;
  const normFactor = 1 / (1 + harmonic + harmonic * harmonic3Scale);
  return amp * normFactor * (h1 + h2 + h3);
}

function computeTargetAtTime(
  cfg: TargetConfig,
  elapsedSec: number,
): { freq: number; phaseDeg: number; amp: number } {
  if (!cfg.drifting) {
    return {
      freq: cfg.baseFreq,
      phaseDeg: cfg.basePhaseDeg,
      amp: cfg.baseAmp,
    };
  }
  const driftScale = cfg.level >= 5 ? 1.05 : 0.82;
  const freqDrift = 0.065 * driftScale * Math.sin(elapsedSec * 0.34);
  const phaseDrift = 14 * driftScale * Math.sin(elapsedSec * 0.26 + 0.7);
  const ampDrift = 0.04 * driftScale * Math.cos(elapsedSec * 0.29);
  return {
    freq: cfg.baseFreq + freqDrift,
    phaseDeg: wrapDeg(cfg.basePhaseDeg + phaseDrift),
    amp: clamp(cfg.baseAmp + ampDrift, 0.35, 0.98),
  };
}

function computeCorrelationPct(
  target: {
    freq: number;
    phaseDeg: number;
    amp: number;
    harmonic: number;
    harmonic3Scale: number;
  },
  user: UserWaveParams,
): number {
  const tPhase = (target.phaseDeg * Math.PI) / 180;
  const uPhase = (user.phaseDeg * Math.PI) / 180;

  let sumSqDiff = 0;
  let sumSqT = 0;
  let sumSqU = 0;

  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const x = i / (SAMPLE_COUNT - 1);
    const tv = evalWave(
      x,
      target.freq,
      tPhase,
      target.amp,
      target.harmonic,
      target.harmonic3Scale,
      0,
    );
    const uv = evalWave(
      x,
      user.freq,
      uPhase,
      user.amp,
      user.harmonic,
      target.harmonic3Scale,
      0,
    );
    const diff = tv - uv;
    sumSqDiff += diff * diff;
    sumSqT += tv * tv;
    sumSqU += uv * uv;
  }

  const denom = sumSqT + sumSqU + 1e-9;
  const similarity = Math.max(0, 1 - sumSqDiff / denom);
  return Math.round(similarity * 1000) / 10;
}

export function PhaseLockGame() {
  const [stage, setStage] = useState(() => generateRandomStage(1));
  const [userFreq, setUserFreq] = useState<number>(stage.initialUser.freq);
  const [userPhaseDeg, setUserPhaseDeg] = useState<number>(stage.initialUser.phaseDeg);
  const [userAmp, setUserAmp] = useState<number>(stage.initialUser.amp);
  const [userHarmonic, setUserHarmonic] = useState<number>(stage.initialUser.harmonic);

  const [activeAxis, setActiveAxis] = useState<ActiveAxisUi | null>(null);
  const [fineHeld, setFineHeld] = useState<boolean>(false);
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(1);
  const [localAudioOn, setLocalAudioOn] = useState<boolean>(true);
  const [globalMuted, setGlobalMuted] = useState<boolean>(() => isGlobalAudioMuted());
  const [correlationPct, setCorrelationPct] = useState<number>(0);
  const [bannerState, setBannerState] = useState<'idle' | 'locked' | 'miss'>('idle');
  const [levelModal, setLevelModal] = useState<{
    completedLevel: number;
    gained: number;
    accuracy: number;
    isCampaignWin: boolean;
  } | null>(null);

  const levelDef = LEVELS[stage.target.level - 1];
  const audioActive = localAudioOn && !globalMuted;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 340, height: 214 });

  const sfxRef = useRef<ChiptuneSynth | null>(null);
  const harmonicAudioRef = useRef<HarmonicAudioNodes | null>(null);
  const elapsedSecRef = useRef<number>(0);
  const bannerTimerRef = useRef<number | null>(null);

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

  const particlesRef = useRef<BurstParticle[]>([]);
  const trailHistoryRef = useRef<number[][]>([]);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    phase: number;
    amp: number;
  } | null>(null);
  const lockFrozenRef = useRef<boolean>(false);

  const liveRef = useRef({
    target: stage.target,
    userFreq,
    userPhaseDeg,
    userAmp,
    userHarmonic,
    audioActive,
    correlationPct,
  });

  liveRef.current = {
    target: stage.target,
    userFreq,
    userPhaseDeg,
    userAmp,
    userHarmonic,
    audioActive,
    correlationPct,
  };

  useEffect(() => {
    const synth = new ChiptuneSynth();
    sfxRef.current = synth;
    const unsub = subscribeGlobalAudioMuted((muted) => {
      setGlobalMuted(muted);
    });
    return () => {
      unsub();
      synth.dispose();
      sfxRef.current = null;
    };
  }, []);

  useEffect(() => {
    sfxRef.current?.setLocalMuted(!localAudioOn);
  }, [localAudioOn]);

  useEffect(() => {
    if (!audioActive) {
      const nodes = harmonicAudioRef.current;
      if (nodes) {
        try {
          nodes.masterGain.gain.setTargetAtTime(0.0001, nodes.ctx.currentTime, 0.025);
        } catch {
          // Ignore gain update errors
        }
      }
      return;
    }

    const win = window as Window & { webkitAudioContext?: typeof AudioContext };
    const AudioCtx = window.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtx) return;

    let disposed = false;

    const ensureNodes = () => {
      if (disposed) return;
      if (!harmonicAudioRef.current) {
        try {
          const ctx = new AudioCtx();
          const masterGain = ctx.createGain();
          masterGain.gain.value = 0.0001;
          masterGain.connect(ctx.destination);

          const targetFund = ctx.createOscillator();
          const targetH2 = ctx.createOscillator();
          const targetH3 = ctx.createOscillator();
          const targetFundGain = ctx.createGain();
          const targetH2Gain = ctx.createGain();
          const targetH3Gain = ctx.createGain();

          targetFund.type = 'sine';
          targetH2.type = 'sine';
          targetH3.type = 'sine';
          targetFund.frequency.value = TARGET_AUDIO_HZ;
          targetH2.frequency.value = TARGET_AUDIO_HZ * 2;
          targetH3.frequency.value = TARGET_AUDIO_HZ * 3;
          targetFundGain.gain.value = 0.52;
          targetH2Gain.gain.value = 0;
          targetH3Gain.gain.value = 0;

          targetFund.connect(targetFundGain).connect(masterGain);
          targetH2.connect(targetH2Gain).connect(masterGain);
          targetH3.connect(targetH3Gain).connect(masterGain);

          const userFund = ctx.createOscillator();
          const userH2 = ctx.createOscillator();
          const userH3 = ctx.createOscillator();
          const userFundGain = ctx.createGain();
          const userH2Gain = ctx.createGain();
          const userH3Gain = ctx.createGain();

          userFund.type = 'triangle';
          userH2.type = 'sine';
          userH3.type = 'sine';
          userFund.frequency.value = TARGET_AUDIO_HZ;
          userH2.frequency.value = TARGET_AUDIO_HZ * 2;
          userH3.frequency.value = TARGET_AUDIO_HZ * 3;
          userFundGain.gain.value = 0.48;
          userH2Gain.gain.value = 0;
          userH3Gain.gain.value = 0;

          userFund.connect(userFundGain).connect(masterGain);
          userH2.connect(userH2Gain).connect(masterGain);
          userH3.connect(userH3Gain).connect(masterGain);

          targetFund.start();
          targetH2.start();
          targetH3.start();
          userFund.start();
          userH2.start();
          userH3.start();

          harmonicAudioRef.current = {
            ctx,
            masterGain,
            targetFund,
            targetH2,
            targetH3,
            targetH2Gain,
            targetH3Gain,
            userFund,
            userH2,
            userH3,
            userH2Gain,
            userH3Gain,
          };
        } catch {
          return;
        }
      }

      const nodes = harmonicAudioRef.current;
      if (!nodes) return;
      if (nodes.ctx.state === 'suspended') {
        void nodes.ctx.resume().catch(() => {});
      }
      if (nodes.ctx.state === 'running') {
        nodes.masterGain.gain.setTargetAtTime(0.042, nodes.ctx.currentTime, 0.04);
      }
    };

    ensureNodes();

    const unlockHandler = () => {
      ensureNodes();
      const nodes = harmonicAudioRef.current;
      if (nodes && nodes.ctx.state === 'running') {
        nodes.masterGain.gain.setTargetAtTime(0.042, nodes.ctx.currentTime, 0.04);
        window.removeEventListener('pointerdown', unlockHandler);
        window.removeEventListener('keydown', unlockHandler);
      }
    };

    window.addEventListener('pointerdown', unlockHandler, { passive: true });
    window.addEventListener('keydown', unlockHandler, { passive: true });

    return () => {
      disposed = true;
      window.removeEventListener('pointerdown', unlockHandler);
      window.removeEventListener('keydown', unlockHandler);
    };
  }, [audioActive]);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);

      const nodes = harmonicAudioRef.current;
      if (nodes) {
        harmonicAudioRef.current = null;
        try {
          nodes.targetFund.stop();
          nodes.targetH2.stop();
          nodes.targetH3.stop();
          nodes.userFund.stop();
          nodes.userH2.stop();
          nodes.userH3.stop();
          nodes.masterGain.disconnect();
          void nodes.ctx.close();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(250, Math.floor(rect.width - 16));
      sizeRef.current = { width, height: 214 };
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

  const spawnBurst = useCallback(() => {
    const { width, height } = sizeRef.current;
    const colors = ['#10B981', '#00E6FF', '#D4AF37', '#F6E29C', '#E2E8F0'];
    const cx = width * 0.5;
    const cy = height * 0.5;
    const next: BurstParticle[] = [];
    for (let i = 0; i < 56; i += 1) {
      const angle = (i / 56) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 75 + Math.random() * 195;
      next.push({
        x: cx + (Math.random() - 0.5) * (width * 0.42),
        y: cy + (Math.random() - 0.5) * 32,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.78,
        life: 0,
        maxLife: 0.6 + Math.random() * 0.5,
        radius: 2 + Math.random() * 3,
        color: colors[i % colors.length],
      });
    }
    particlesRef.current = [...particlesRef.current, ...next];
  }, []);

  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    let lastUiSyncMs = 0;
    let lastAxisKey = '';
    let lastFineState = false;

    const renderFrame = (nowMs: number) => {
      const dtSec = Math.min(0.035, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;
      const elapsedSec = (nowMs - startMs) / 1000;
      elapsedSecRef.current = elapsedSec;

      const cur = liveRef.current;
      const joy = joypadRef.current;
      const cmd = resolveJoypadAxis8Way(joy.x, joy.y);

      const axisKey = cmd ? `${cmd.axis}:${cmd.sign}` : '';
      if (axisKey !== lastAxisKey) {
        lastAxisKey = axisKey;
        setActiveAxis(cmd ? { axis: cmd.axis, sign: cmd.sign } : null);
      }
      if (joy.actionB !== lastFineState) {
        lastFineState = joy.actionB;
        setFineHeld(joy.actionB);
      }

      // 8-Way Joypad mapping with 0.28x FINE precision modifier while actionB is held
      if (cmd && !lockFrozenRef.current) {
        const fineScale = joy.actionB ? 0.28 : 1;
        const speedScale = cmd.strength * fineScale;

        if (cmd.axis === 'amp') {
          cur.userAmp = clamp(cur.userAmp + cmd.sign * 0.58 * speedScale * dtSec, 0.25, 1.05);
        } else if (cmd.axis === 'freq') {
          cur.userFreq = clamp(cur.userFreq + cmd.sign * 1.05 * speedScale * dtSec, 0.8, 3.2);
        } else if (cmd.axis === 'phase') {
          cur.userPhaseDeg = wrapDeg(cur.userPhaseDeg + cmd.sign * 175 * speedScale * dtSec);
        } else if (cmd.axis === 'harm') {
          cur.userHarmonic = clamp(cur.userHarmonic + cmd.sign * 0.36 * speedScale * dtSec, 0, 0.5);
        }

        if (nowMs - lastUiSyncMs >= 38) {
          setUserAmp(Number(cur.userAmp.toFixed(2)));
          setUserFreq(Number(cur.userFreq.toFixed(2)));
          setUserPhaseDeg(Math.round(cur.userPhaseDeg));
          setUserHarmonic(Number(cur.userHarmonic.toFixed(2)));
        }
      }

      const targetNow = computeTargetAtTime(cur.target, elapsedSec);
      const corr = computeCorrelationPct(
        {
          freq: targetNow.freq,
          phaseDeg: targetNow.phaseDeg,
          amp: targetNow.amp,
          harmonic: cur.target.harmonic,
          harmonic3Scale: cur.target.harmonic3Scale,
        },
        {
          freq: cur.userFreq,
          phaseDeg: cur.userPhaseDeg,
          amp: cur.userAmp,
          harmonic: cur.userHarmonic,
        },
      );

      cur.correlationPct = corr;
      if (nowMs - lastUiSyncMs >= 42) {
        lastUiSyncMs = nowMs;
        setCorrelationPct(corr);
      }

      const nodes = harmonicAudioRef.current;
      if (nodes && cur.audioActive && nodes.ctx.state === 'running') {
        const freqErr = cur.userFreq - targetNow.freq;
        const phaseDiffRad = (wrapDeg(cur.userPhaseDeg - targetNow.phaseDeg) * Math.PI) / 180;
        const ampErr = Math.abs(cur.userAmp - targetNow.amp);
        const harmErr = Math.abs(cur.userHarmonic - cur.target.harmonic);
        const lockedNow = corr >= LOCK_THRESHOLD_PCT || lockFrozenRef.current;

        const detuneHz = lockedNow
          ? 0
          : freqErr * 16 + (phaseDiffRad / Math.PI) * 3.6 + ampErr * 2.4 + harmErr * 4.5;
        const userFundHz = clamp(TARGET_AUDIO_HZ + detuneHz, 120, 420);
        const t = nodes.ctx.currentTime;

        nodes.targetFund.frequency.setTargetAtTime(TARGET_AUDIO_HZ, t, 0.03);
        nodes.targetH2.frequency.setTargetAtTime(TARGET_AUDIO_HZ * 2, t, 0.03);
        nodes.targetH3.frequency.setTargetAtTime(TARGET_AUDIO_HZ * 3, t, 0.03);
        nodes.targetH2Gain.gain.setTargetAtTime(cur.target.harmonic * 0.42, t, 0.04);
        nodes.targetH3Gain.gain.setTargetAtTime(
          cur.target.harmonic * cur.target.harmonic3Scale * 0.28,
          t,
          0.04,
        );

        nodes.userFund.frequency.setTargetAtTime(userFundHz, t, 0.03);
        nodes.userH2.frequency.setTargetAtTime(userFundHz * 2, t, 0.03);
        nodes.userH3.frequency.setTargetAtTime(userFundHz * 3, t, 0.03);
        nodes.userH2Gain.gain.setTargetAtTime(cur.userHarmonic * 0.42, t, 0.04);
        nodes.userH3Gain.gain.setTargetAtTime(
          cur.userHarmonic * cur.target.harmonic3Scale * 0.28,
          t,
          0.04,
        );
      }

      if (particlesRef.current.length > 0) {
        const alive: BurstParticle[] = [];
        for (const p of particlesRef.current) {
          const nextLife = p.life + dtSec;
          if (nextLife < p.maxLife) {
            p.x += p.vx * dtSec;
            p.y += p.vy * dtSec;
            p.vx *= 0.96;
            p.vy *= 0.96;
            p.life = nextLife;
            alive.push(p);
          }
        }
        particlesRef.current = alive;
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

          // Smoked optical glass CRT background
          const bgGrad = ctx.createRadialGradient(
            width * 0.5,
            height * 0.48,
            18,
            width * 0.5,
            height * 0.5,
            width * 0.74,
          );
          bgGrad.addColorStop(0, '#132136');
          bgGrad.addColorStop(0.62, '#0B1220');
          bgGrad.addColorStop(1, '#060A13');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, width, height);

          // Precision lab graticule grid (gold/cyan hairline)
          ctx.save();
          ctx.strokeStyle = 'rgba(0, 230, 255, 0.1)';
          ctx.lineWidth = 1;
          for (let gx = 1; gx < 10; gx += 1) {
            const x = (gx / 10) * width;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
          }
          for (let gy = 1; gy < 6; gy += 1) {
            const y = (gy / 6) * height;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
          }
          ctx.restore();

          const centerY = height * 0.5;
          const ampScale = height * 0.36;
          const scrollRad = elapsedSec * 1.18;

          // Center axis + gold sub-division ticks
          ctx.save();
          ctx.strokeStyle = 'rgba(212, 175, 55, 0.32)';
          ctx.beginPath();
          ctx.moveTo(0, centerY);
          ctx.lineTo(width, centerY);
          for (let t = 1; t < 20; t += 1) {
            const tx = (t / 20) * width;
            ctx.moveTo(tx, centerY - 3);
            ctx.lineTo(tx, centerY + 3);
          }
          ctx.stroke();
          ctx.restore();

          const tPhase = (targetNow.phaseDeg * Math.PI) / 180;
          const uPhase = (cur.userPhaseDeg * Math.PI) / 180;
          const targetYs: number[] = [];
          const userYs: number[] = [];

          for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
            const nx = i / SAMPLE_COUNT;
            targetYs.push(
              centerY -
                evalWave(
                  nx,
                  targetNow.freq,
                  tPhase,
                  targetNow.amp,
                  cur.target.harmonic,
                  cur.target.harmonic3Scale,
                  scrollRad,
                ) *
                  ampScale,
            );
            userYs.push(
              centerY -
                evalWave(
                  nx,
                  cur.userFreq,
                  uPhase,
                  cur.userAmp,
                  cur.userHarmonic,
                  cur.target.harmonic3Scale,
                  scrollRad,
                ) *
                  ampScale,
            );
          }

          trailHistoryRef.current.unshift(userYs);
          if (trailHistoryRef.current.length > 4) {
            trailHistoryRef.current.length = 4;
          }

          const lockedNow = corr >= LOCK_THRESHOLD_PCT || lockFrozenRef.current;

          // Target wave: luminous optical cyan #00E6FF dashed trace
          ctx.save();
          ctx.strokeStyle = 'rgba(0, 230, 255, 0.25)';
          ctx.lineWidth = 6;
          ctx.shadowColor = '#00E6FF';
          ctx.shadowBlur = 12;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
            const x = (i / SAMPLE_COUNT) * width;
            if (i === 0) ctx.moveTo(x, targetYs[i]);
            else ctx.lineTo(x, targetYs[i]);
          }
          ctx.stroke();

          ctx.shadowBlur = 5;
          ctx.strokeStyle = '#00E6FF';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();

          // User wave afterglow trails
          for (let tIdx = trailHistoryRef.current.length - 1; tIdx >= 1; tIdx -= 1) {
            const ghost = trailHistoryRef.current[tIdx];
            ctx.save();
            ctx.globalAlpha = 0.14 / tIdx;
            ctx.strokeStyle = lockedNow ? '#10B981' : '#D4AF37';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            for (let i = 0; i <= SAMPLE_COUNT; i += 2) {
              const x = (i / SAMPLE_COUNT) * width;
              if (i === 0) ctx.moveTo(x, ghost[i]);
              else ctx.lineTo(x, ghost[i]);
            }
            ctx.stroke();
            ctx.restore();
          }

          // User wave primary trace (champagne gold -> emerald on lock)
          ctx.save();
          ctx.strokeStyle = lockedNow ? 'rgba(16, 185, 129, 0.38)' : 'rgba(212, 175, 55, 0.34)';
          ctx.shadowColor = lockedNow ? '#10B981' : '#D4AF37';
          ctx.shadowBlur = lockedNow ? 18 : 12;
          ctx.lineWidth = lockedNow ? 7.5 : 6;
          ctx.beginPath();
          for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
            const x = (i / SAMPLE_COUNT) * width;
            if (i === 0) ctx.moveTo(x, userYs[i]);
            else ctx.lineTo(x, userYs[i]);
          }
          ctx.stroke();

          ctx.shadowBlur = 4;
          ctx.strokeStyle = lockedNow ? '#34D399' : '#F6E29C';
          ctx.lineWidth = lockedNow ? 2.8 : 2.3;
          ctx.stroke();
          ctx.restore();

          // Mini Harmonic Spectrum Analyzer in glass & gold housing
          const boxX = 8;
          const boxY = 8;
          const boxW = 82;
          const boxH = 46;
          ctx.save();
          ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
          ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, 5);
          ctx.fill();
          ctx.stroke();

          ctx.font = '700 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#E2E8F0';
          ctx.fillText('FFT H1·H2·H3', boxX + 6, boxY + 11);

          const targetBars = [
            targetNow.amp,
            cur.target.harmonic * 1.9,
            cur.target.harmonic * cur.target.harmonic3Scale * 2.5,
          ];
          const userBars = [
            cur.userAmp,
            cur.userHarmonic * 1.9,
            cur.userHarmonic * cur.target.harmonic3Scale * 2.5,
          ];

          for (let b = 0; b < 3; b += 1) {
            const bx = boxX + 9 + b * 23;
            const maxBarH = 22;
            const baseY = boxY + boxH - 9;
            const th = clamp(targetBars[b], 0.04, 1) * maxBarH;
            const uh = clamp(userBars[b], 0.04, 1) * maxBarH;

            ctx.fillStyle = 'rgba(0, 230, 255, 0.85)';
            ctx.fillRect(bx, baseY - th, 7, th);

            ctx.fillStyle = lockedNow ? '#10B981' : '#D4AF37';
            ctx.fillRect(bx + 8, baseY - uh, 7, uh);

            ctx.fillStyle = '#94A3B8';
            ctx.font = '600 7px JetBrains Mono, monospace';
            ctx.fillText(`H${b + 1}`, bx + 3, boxY + boxH - 1.5);
          }
          ctx.restore();

          // Particle burst overlay
          for (const p of particlesRef.current) {
            const alpha = Math.max(0, 1 - p.life / p.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * (0.55 + alpha * 0.55), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Top-right HUD lock status
          ctx.fillStyle = lockedNow ? '#10B981' : '#E2E8F0';
          ctx.font = '700 9.5px JetBrains Mono, monospace';
          ctx.textAlign = 'right';
          ctx.fillText(
            lockedNow ? 'LOCK READY · PREMI [LOCK]' : '8-WAY JOYPAD · [FINE] 0.28×',
            width - 10,
            17,
          );
          ctx.textAlign = 'left';

          // Optical smoked glass diagonal specular reflection & inner gold bezel rim
          const sheen = ctx.createLinearGradient(0, 0, width * 0.85, height);
          sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
          sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
          sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
          sheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
          ctx.fillStyle = sheen;
          ctx.fillRect(0, 0, width, height);

          ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
          ctx.lineWidth = 2;
          ctx.strokeRect(1, 1, width - 2, height - 2);

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const loadLevel = useCallback((lvlNum: number) => {
    const next = generateRandomStage(lvlNum);
    trailHistoryRef.current = [];
    lockFrozenRef.current = false;
    setStage(next);
    setUserFreq(next.initialUser.freq);
    setUserPhaseDeg(next.initialUser.phaseDeg);
    setUserAmp(next.initialUser.amp);
    setUserHarmonic(next.initialUser.harmonic);
    setBannerState('idle');
    setLevelModal(null);
  }, []);

  const handleAttemptLock = useCallback(() => {
    if (lockFrozenRef.current || levelModal) return;
    const currentCorr = liveRef.current.correlationPct;
    const curLevel = liveRef.current.target.level;

    if (currentCorr >= LOCK_THRESHOLD_PCT) {
      lockFrozenRef.current = true;
      setBannerState('locked');
      spawnBurst();
      sfxRef.current?.playLevelUp();

      const gained = Math.round(120 * combo + (curLevel - 1) * 60 + (currentCorr - 94) * 15);
      setScore((prev) => prev + gained);
      setCombo((prev) => Math.min(8, prev + 1));

      setLevelModal({
        completedLevel: curLevel,
        gained,
        accuracy: currentCorr,
        isCampaignWin: curLevel >= LEVELS.length,
      });
    } else {
      setCombo(1);
      setBannerState('miss');
      sfxRef.current?.playHit();
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => {
        setBannerState('idle');
      }, 950);
    }
  }, [combo, levelModal, spawnBurst]);

  const handleReset = useCallback(() => {
    setScore(0);
    setCombo(1);
    loadLevel(1);
    sfxRef.current?.playBlip(false);
  }, [loadLevel]);

  const handleNextLevel = useCallback(() => {
    if (!levelModal) return;
    if (levelModal.isCampaignWin) {
      setScore(0);
      setCombo(1);
      loadLevel(1);
    } else {
      loadLevel(levelModal.completedLevel + 1);
    }
    sfxRef.current?.playBlip(true);
  }, [levelModal, loadLevel]);

  const handleJoypadChange = useCallback((next: JoypadState) => {
    joypadRef.current = next;
  }, []);

  const isReadyToLock = correlationPct >= LOCK_THRESHOLD_PCT;
  const levelProgressPct = (stage.target.level / LEVELS.length) * 100;

  const axisCards: Array<{
    id: AxisId;
    glyph: string;
    label: string;
    value: string;
    accent: 'cyan' | 'gold';
  }> = [
    {
      id: 'amp',
      glyph: '↑↓',
      label: 'AMP',
      value: `${Math.round(userAmp * 100)}%`,
      accent: 'cyan',
    },
    {
      id: 'freq',
      glyph: '←→',
      label: 'FREQ',
      value: `${userFreq.toFixed(2)}×`,
      accent: 'gold',
    },
    {
      id: 'phase',
      glyph: '↗↙',
      label: 'FASE',
      value: `${Math.round(userPhaseDeg) > 0 ? `+${Math.round(userPhaseDeg)}` : Math.round(userPhaseDeg)}°`,
      accent: 'cyan',
    },
    {
      id: 'harm',
      glyph: '↖↘',
      label: levelDef.hasHarmonic3 ? 'HARM 2+3' : 'HARM',
      value: `${Math.round(userHarmonic * 100)}%`,
      accent: 'gold',
    },
  ];

  return (
    <div className="panel stack" style={{ gap: 10 }}>
      <div className="panel-header" style={{ marginBottom: 0 }}>
        <div>
          <h3 className="panel-title">Phase Lock Lab · 8-Way</h3>
          <p className="panel-subtitle">{levelDef.subtitle}</p>
        </div>
        <div className="row">
          <button
            type="button"
            className={`btn ${audioActive ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setLocalAudioOn((prev) => !prev)}
            aria-pressed={audioActive}
            aria-label="Attiva o disattiva audio armonico"
            style={{ minHeight: 40, padding: '4px 10px' }}
          >
            {audioActive ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <span style={{ fontSize: '0.76rem' }}>{globalMuted ? 'MUTO' : 'TONE'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleReset}
            aria-label="Reset partita"
            style={{ minHeight: 40 }}
          >
            <RotateCcw size={17} />
          </button>
        </div>
      </div>

      {/* Level Badge & Progress Bar */}
      <div className="stack" style={{ gap: 5 }}>
        <div className="row-between">
          <span className="badge badge-cyan mono" style={{ fontSize: '0.74rem' }}>
            LV {stage.target.level}/{LEVELS.length} · {levelDef.title}
          </span>
          <span
            className="mono"
            style={{
              fontSize: '0.72rem',
              color: fineHeld ? '#D4AF37' : '#94A3B8',
              fontWeight: fineHeld ? 800 : 600,
            }}
          >
            {fineHeld ? 'FINE TRIM 0.28× ATTIVO' : 'PRECISIONE 1.0×'}
          </span>
        </div>
        <div className="progress-bar" style={{ height: 6 }}>
          <div
            className="progress-bar-fill"
            style={{
              width: `${levelProgressPct}%`,
              background: 'linear-gradient(90deg, #D4AF37, #00E6FF, #10B981)',
            }}
          />
        </div>
      </div>

      {/* Score / Level / Combo / Correlation HUD */}
      <div className="telemetry-grid">
        <div className="telemetry-cell">
          <span className="telemetry-label">SCORE</span>
          <span className="telemetry-value" style={{ color: '#00E6FF' }}>
            {score}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">LEVEL</span>
          <span className="telemetry-value">
            {stage.target.level}/{LEVELS.length}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">COMBO</span>
          <span className="telemetry-value" style={{ color: '#D4AF37' }}>
            x{combo}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">CORR</span>
          <span
            className="telemetry-value"
            style={{ color: isReadyToLock ? '#10B981' : '#D4AF37' }}
          >
            {correlationPct.toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Laboratory Optical Glass & Champagne Gold Oscilloscope Housing */}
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
            'inset 0 1px 0 rgba(246, 226, 156, 0.35), 0 10px 26px rgba(0, 0, 0, 0.55)',
        }}
      >
        <canvas
          ref={canvasRef}
          className="vu-canvas"
          style={{
            height: 214,
            touchAction: 'none',
            cursor: 'grab',
            borderRadius: 8,
            boxShadow: 'inset 0 0 18px rgba(0, 0, 0, 0.8)',
          }}
          onPointerDown={(e) => {
            if (lockFrozenRef.current || levelModal) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            dragPointerIdRef.current = e.pointerId;
            dragStartRef.current = {
              x: e.clientX,
              y: e.clientY,
              phase: userPhaseDeg,
              amp: userAmp,
            };
          }}
          onPointerMove={(e) => {
            if (dragPointerIdRef.current !== e.pointerId || !dragStartRef.current) return;
            e.preventDefault();
            const dx = e.clientX - dragStartRef.current.x;
            const dy = e.clientY - dragStartRef.current.y;
            const { width, height } = sizeRef.current;

            const nextPhase = Math.round(
              wrapDeg(dragStartRef.current.phase + (dx / Math.max(180, width)) * 360),
            );
            const nextAmp = Number(
              clamp(
                dragStartRef.current.amp - (dy / Math.max(120, height)) * 0.9,
                0.25,
                1.05,
              ).toFixed(2),
            );
            setUserPhaseDeg(nextPhase);
            setUserAmp(nextAmp);
          }}
          onPointerUp={(e) => {
            if (dragPointerIdRef.current !== e.pointerId) return;
            dragPointerIdRef.current = null;
            dragStartRef.current = null;
          }}
          onPointerCancel={(e) => {
            if (dragPointerIdRef.current !== e.pointerId) return;
            dragPointerIdRef.current = null;
            dragStartRef.current = null;
          }}
        />

        {levelModal && (
          <div
            style={{
              position: 'absolute',
              inset: 8,
              borderRadius: 10,
              background: 'rgba(11, 18, 32, 0.92)',
              border: '1.5px solid rgba(16, 185, 129, 0.78)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: 14,
              textAlign: 'center',
              backdropFilter: 'blur(5px)',
            }}
          >
            <div className="row" style={{ color: '#10B981', fontWeight: 800, fontSize: '1.05rem' }}>
              {levelModal.isCampaignWin ? <Trophy size={20} /> : <Sparkles size={20} />}
              <span>
                {levelModal.isCampaignWin
                  ? 'MASTER HARMONIC LOCK COMPLETATO!'
                  : `LIVELLO ${levelModal.completedLevel}/5 COMPLETATO!`}
              </span>
            </div>
            <div className="mono" style={{ fontSize: '0.8rem', color: '#E2E8F0' }}>
              PRECISIONE {levelModal.accuracy.toFixed(1)}% · BONUS +{levelModal.gained} PT
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleNextLevel}
              style={{ minHeight: 44, padding: '8px 18px', fontWeight: 700 }}
            >
              <span>
                {levelModal.isCampaignWin ? 'NUOVA SFIDA RANDOM' : `LIVELLO ${levelModal.completedLevel + 1}`}
              </span>
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </div>

      {/* 4 Live Illuminated 8-Way Axis Indicators (Gold / Cyan) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 6,
        }}
      >
        {axisCards.map((card) => {
          const isActive = activeAxis?.axis === card.id;
          const activeColor = card.accent === 'cyan' ? '#00E6FF' : '#D4AF37';
          const activeGlow =
            card.accent === 'cyan'
              ? '0 0 14px rgba(0, 230, 255, 0.45), inset 0 1px 0 rgba(255,255,255,0.22)'
              : '0 0 14px rgba(212, 175, 55, 0.45), inset 0 1px 0 rgba(255,245,200,0.25)';

          return (
            <div
              key={card.id}
              className="mono"
              style={{
                padding: '7px 5px',
                borderRadius: 10,
                background: isActive
                  ? card.accent === 'cyan'
                    ? 'linear-gradient(180deg, rgba(0, 230, 255, 0.2), rgba(11, 18, 32, 0.96))'
                    : 'linear-gradient(180deg, rgba(212, 175, 55, 0.24), rgba(11, 18, 32, 0.96))'
                  : 'linear-gradient(180deg, #172434, #0B1220)',
                border: `1.5px solid ${isActive ? activeColor : 'rgba(212, 175, 55, 0.24)'}`,
                boxShadow: isActive ? activeGlow : 'inset 0 1px 0 rgba(255,255,255,0.06)',
                textAlign: 'center',
                transition: 'all 90ms ease',
              }}
            >
              <div
                style={{
                  fontSize: '0.66rem',
                  fontWeight: 800,
                  color: isActive ? activeColor : '#94A3B8',
                  letterSpacing: '0.02em',
                }}
              >
                {card.glyph} {card.label}
                {isActive ? (activeAxis.sign > 0 ? ' +' : ' -') : ''}
              </div>
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  color: isActive ? '#E2E8F0' : card.accent === 'cyan' ? '#67E8F9' : '#F6E29C',
                  marginTop: 2,
                }}
              >
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Status Banner */}
      <div
        className={`status-banner ${
          bannerState === 'locked' || isReadyToLock
            ? 'status-ok badge-success'
            : bannerState === 'miss'
              ? 'status-err badge-danger'
              : 'status-warn badge-amber'
        }`}
        style={{
          padding: '8px 12px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${
            bannerState === 'locked' || isReadyToLock
              ? 'rgba(16, 185, 129, 0.55)'
              : bannerState === 'miss'
                ? 'rgba(239, 68, 68, 0.5)'
                : 'rgba(212, 175, 55, 0.48)'
          }`,
          background:
            bannerState === 'locked' || isReadyToLock
              ? 'rgba(16, 185, 129, 0.14)'
              : bannerState === 'miss'
                ? 'rgba(239, 68, 68, 0.14)'
                : 'rgba(212, 175, 55, 0.12)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.8rem',
          fontWeight: 600,
        }}
      >
        <span className="row" style={{ gap: 6 }}>
          {bannerState === 'locked' ? (
            <>
              <Sparkles size={15} />
              <span>PHASE LOCKED ✓ — Livello {stage.target.level} superato!</span>
            </>
          ) : bannerState === 'miss' ? (
            <>
              <Zap size={15} />
              <span>Serve ≥ {LOCK_THRESHOLD_PCT}% di correlazione per il LOCK</span>
            </>
          ) : isReadyToLock ? (
            <>
              <Sparkles size={15} />
              <span>In fase! Premi LOCK [A] per confermare</span>
            </>
          ) : (
            <span>Usa gli 8 settori del joypad · tieni FINE (0.28×) per rifinire</span>
          )}
        </span>
        <span className="mono">{correlationPct.toFixed(1)}%</span>
      </div>

      {/* 8-Way Virtual Joypad */}
      <VirtualJoypad
        mode="8way"
        labelA="LOCK"
        toneA="cyan"
        labelB="FINE"
        toneB="amber"
        onChange={handleJoypadChange}
        onPressA={handleAttemptLock}
      />
    </div>
  );
}
