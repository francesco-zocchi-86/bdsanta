import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Minus,
  Plus,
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
    subtitle: 'Allinea Fase (← →) e Ampiezza (↑ ↓), poi premi LOCK.',
    varyFreq: false,
    hasHarmonic2: false,
    hasHarmonic3: false,
    drifting: false,
  },
  {
    level: 2,
    title: 'Cambio Frequenza',
    subtitle: 'Regola FREQ (- / +) insieme a Fase e Ampiezza.',
    varyFreq: true,
    hasHarmonic2: false,
    hasHarmonic3: false,
    drifting: false,
  },
  {
    level: 3,
    title: 'Doppia Armonica',
    subtitle: 'Combina HARM (- / +) per domare la 2ª armonica.',
    varyFreq: true,
    hasHarmonic2: true,
    hasHarmonic3: false,
    drifting: false,
  },
  {
    level: 4,
    title: 'Deriva Termica',
    subtitle: 'Target in lenta deriva: insegui e blocca ≥ 94%!',
    varyFreq: true,
    hasHarmonic2: true,
    hasHarmonic3: false,
    drifting: true,
  },
  {
    level: 5,
    title: 'Master Harmonic Lock',
    subtitle: 'Alta precisione multi-armonica (H1 + H2 + H3) con deriva.',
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

  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(1);
  const [localAudioOn, setLocalAudioOn] = useState<boolean>(true);
  const [globalMuted, setGlobalMuted] = useState<boolean>(() => isGlobalAudioMuted());
  const [correlationPct, setCorrelationPct] = useState<number>(0);
  const [bannerState, setBannerState] = useState<'idle' | 'locked' | 'miss' | 'autofine'>('idle');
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
  const sizeRef = useRef<{ width: number; height: number }>({ width: 340, height: 210 });

  const sfxRef = useRef<ChiptuneSynth | null>(null);
  const harmonicAudioRef = useRef<HarmonicAudioNodes | null>(null);
  const elapsedSecRef = useRef<number>(0);
  const repeatTimerRef = useRef<number | null>(null);
  const repeatDelayRef = useRef<number | null>(null);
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

  // Subscribe to global mute in header + ChiptuneSynth SFX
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

  // Sync local mute state into ChiptuneSynth
  useEffect(() => {
    sfxRef.current?.setLocalMuted(!localAudioOn);
  }, [localAudioOn]);

  // Continuous dual-oscillator harmonic audio engine (unlocked on first gesture, honors global mute)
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

  // Teardown all audio & timers on unmount
  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (repeatDelayRef.current !== null) window.clearTimeout(repeatDelayRef.current);
      if (repeatTimerRef.current !== null) window.clearInterval(repeatTimerRef.current);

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

  // Responsive canvas sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(250, Math.floor(rect.width - 16));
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

  const spawnBurst = useCallback(() => {
    const { width, height } = sizeRef.current;
    const colors = ['#22c55e', '#22d3ee', '#fbbf24', '#a855f7', '#86efac'];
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

  // Main 60fps simulation & enhanced CRT oscilloscope render loop
  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    let lastUiSyncMs = 0;

    const renderFrame = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;
      const elapsedSec = (nowMs - startMs) / 1000;
      elapsedSecRef.current = elapsedSec;

      const cur = liveRef.current;
      const joy = joypadRef.current;

      // 4-way joypad ALWAYS modifies Phase (left/right) and Amplitude (up/down)
      if ((joy.x !== 0 || joy.y !== 0) && !lockFrozenRef.current) {
        const nextPhase = wrapDeg(cur.userPhaseDeg + joy.x * 165 * dtSec);
        const nextAmp = clamp(cur.userAmp - joy.y * 0.56 * dtSec, 0.25, 1.05);
        cur.userPhaseDeg = nextPhase;
        cur.userAmp = nextAmp;

        if (nowMs - lastUiSyncMs >= 38) {
          setUserPhaseDeg(Math.round(nextPhase));
          setUserAmp(Number(nextAmp.toFixed(2)));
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

      // Live harmonic audio beat synthesis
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

      // Advance burst particles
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

      // Render Enhanced Phosphor CRT Oscilloscope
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

          // Radial phosphor CRT background
          const bgGrad = ctx.createRadialGradient(
            width * 0.5,
            height * 0.5,
            18,
            width * 0.5,
            height * 0.5,
            width * 0.72,
          );
          bgGrad.addColorStop(0, '#0b1826');
          bgGrad.addColorStop(1, '#04080e');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, width, height);

          // Phosphor glow graticule grid
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
          ctx.shadowColor = 'rgba(34, 211, 238, 0.28)';
          ctx.shadowBlur = 4;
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
          const ampScale = height * 0.37;
          const scrollRad = elapsedSec * 1.18;

          // Glowing center axis + subticks
          ctx.save();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
          ctx.beginPath();
          ctx.moveTo(0, centerY);
          ctx.lineTo(width, centerY);
          ctx.stroke();
          ctx.restore();

          // Compute target & user wave points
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

          // Store user wave persistence trails (afterglow double-trace effect)
          trailHistoryRef.current.unshift(userYs);
          if (trailHistoryRef.current.length > 4) {
            trailHistoryRef.current.length = 4;
          }

          const lockedNow = corr >= LOCK_THRESHOLD_PCT || lockFrozenRef.current;

          // Target wave: dual-pass glowing cyan dashed trace
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
          ctx.lineWidth = 6;
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 12;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
            const x = (i / SAMPLE_COUNT) * width;
            if (i === 0) ctx.moveTo(x, targetYs[i]);
            else ctx.lineTo(x, targetYs[i]);
          }
          ctx.stroke();

          ctx.shadowBlur = 6;
          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();

          // User wave afterglow ghost trails
          for (let tIdx = trailHistoryRef.current.length - 1; tIdx >= 1; tIdx -= 1) {
            const ghost = trailHistoryRef.current[tIdx];
            ctx.save();
            ctx.globalAlpha = 0.14 / tIdx;
            ctx.strokeStyle = lockedNow ? '#4ade80' : '#f59e0b';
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

          // User wave primary neon dual-pass trace
          ctx.save();
          ctx.strokeStyle = lockedNow ? 'rgba(34, 197, 94, 0.36)' : 'rgba(245, 158, 11, 0.34)';
          ctx.shadowColor = lockedNow ? '#22c55e' : '#f59e0b';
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
          ctx.strokeStyle = lockedNow ? '#4ade80' : '#fbbf24';
          ctx.lineWidth = lockedNow ? 2.8 : 2.3;
          ctx.stroke();
          ctx.restore();

          // Mini Harmonic Spectrum Bars in top-left corner (H1, H2, H3)
          const boxX = 8;
          const boxY = 8;
          const boxW = 78;
          const boxH = 44;
          ctx.save();
          ctx.fillStyle = 'rgba(6, 12, 20, 0.78)';
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
          ctx.lineWidth = 1;
          ctx.fillRect(boxX, boxY, boxW, boxH);
          ctx.strokeRect(boxX, boxY, boxW, boxH);

          ctx.font = '700 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#94a3b8';
          ctx.fillText('FFT H1·H2·H3', boxX + 5, boxY + 10);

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
            const bx = boxX + 8 + b * 23;
            const maxBarH = 22;
            const baseY = boxY + boxH - 8;
            const th = clamp(targetBars[b], 0.04, 1) * maxBarH;
            const uh = clamp(userBars[b], 0.04, 1) * maxBarH;

            ctx.fillStyle = 'rgba(34, 211, 238, 0.75)';
            ctx.fillRect(bx, baseY - th, 7, th);

            ctx.fillStyle = lockedNow ? '#4ade80' : '#f59e0b';
            ctx.fillRect(bx + 8, baseY - uh, 7, uh);

            ctx.fillStyle = '#64748b';
            ctx.font = '600 7px JetBrains Mono, monospace';
            ctx.fillText(`H${b + 1}`, bx + 3, boxY + boxH - 1);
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
          ctx.fillStyle = lockedNow ? '#4ade80' : '#94a3b8';
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.textAlign = 'right';
          ctx.fillText(
            lockedNow ? 'LOCK READY · PREMI [LOCK]' : 'TRASCINA ONDA O USA JOYPAD',
            width - 8,
            17,
          );
          ctx.textAlign = 'left';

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

  // B: AUTO-FINE intelligent phase micro-trim
  const handleAutoFinePhase = useCallback(() => {
    if (lockFrozenRef.current || levelModal) return;
    const targetNow = computeTargetAtTime(liveRef.current.target, elapsedSecRef.current);
    const diff = wrapDeg(targetNow.phaseDeg - liveRef.current.userPhaseDeg);
    const step = clamp(diff * 0.55, -28, 28);
    const nextPhase = Math.round(wrapDeg(liveRef.current.userPhaseDeg + step));
    setUserPhaseDeg(nextPhase);
    sfxRef.current?.playBlip(Math.abs(diff) < 12);
    setBannerState('autofine');
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerState('idle');
    }, 700);
  }, [levelModal]);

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

  const adjustFreq = useCallback((delta: number) => {
    if (lockFrozenRef.current) return;
    setUserFreq((prev) => Number(clamp(prev + delta, 0.8, 3.2).toFixed(2)));
  }, []);

  const adjustHarm = useCallback((delta: number) => {
    if (lockFrozenRef.current) return;
    setUserHarmonic((prev) => Number(clamp(prev + delta, 0, 0.5).toFixed(2)));
  }, []);

  const stopButtonRepeat = useCallback(() => {
    if (repeatDelayRef.current !== null) {
      window.clearTimeout(repeatDelayRef.current);
      repeatDelayRef.current = null;
    }
    if (repeatTimerRef.current !== null) {
      window.clearInterval(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
  }, []);

  const startButtonRepeat = useCallback(
    (action: () => void) => {
      stopButtonRepeat();
      action();
      sfxRef.current?.playBlip(false);
      repeatDelayRef.current = window.setTimeout(() => {
        repeatTimerRef.current = window.setInterval(action, 75);
      }, 250);
    },
    [stopButtonRepeat],
  );

  const handleJoypadChange = useCallback((next: JoypadState) => {
    joypadRef.current = next;
  }, []);

  const isReadyToLock = correlationPct >= LOCK_THRESHOLD_PCT;
  const levelProgressPct = (stage.target.level / LEVELS.length) * 100;

  return (
    <div className="panel stack" style={{ gap: 10 }}>
      <div className="panel-header" style={{ marginBottom: 0 }}>
        <div>
          <h3 className="panel-title">Phase Lock Arcade</h3>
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
          <span className="mono muted" style={{ fontSize: '0.72rem' }}>
            FASE {Math.round(userPhaseDeg) > 0 ? `+${Math.round(userPhaseDeg)}` : Math.round(userPhaseDeg)}° · AMP{' '}
            {Math.round(userAmp * 100)}%
          </span>
        </div>
        <div className="progress-bar" style={{ height: 6 }}>
          <div
            className="progress-bar-fill"
            style={{
              width: `${levelProgressPct}%`,
              background: 'linear-gradient(90deg, #22d3ee, #22c55e)',
            }}
          />
        </div>
      </div>

      {/* Arcade Score / Combo / Correlation HUD */}
      <div className="telemetry-grid">
        <div className="telemetry-cell">
          <span className="telemetry-label">SCORE</span>
          <span className="telemetry-value" style={{ color: 'var(--accent)' }}>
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
          <span className="telemetry-value" style={{ color: 'var(--amber-bright)' }}>
            x{combo}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">CORR</span>
          <span
            className="telemetry-value"
            style={{ color: isReadyToLock ? 'var(--level-1)' : 'var(--amber-bright)' }}
          >
            {correlationPct.toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Interactive HiDPI CRT Oscilloscope Canvas + Level Clear Overlay */}
      <div ref={containerRef} className="vu-canvas-wrap" style={{ position: 'relative' }}>
        <canvas
          ref={canvasRef}
          className="vu-canvas"
          style={{ height: 210, touchAction: 'none', cursor: 'grab' }}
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
              background: 'rgba(6, 12, 20, 0.9)',
              border: '1.5px solid rgba(34, 197, 94, 0.7)',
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
            <div className="row" style={{ color: '#4ade80', fontWeight: 800, fontSize: '1.05rem' }}>
              {levelModal.isCampaignWin ? <Trophy size={20} /> : <Sparkles size={20} />}
              <span>
                {levelModal.isCampaignWin
                  ? 'MASTER HARMONIC LOCK COMPLETATO!'
                  : `LIVELLO ${levelModal.completedLevel}/5 COMPLETATO!`}
              </span>
            </div>
            <div className="mono" style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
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
              ? 'rgba(34, 197, 94, 0.5)'
              : bannerState === 'miss'
                ? 'rgba(239, 68, 68, 0.5)'
                : 'rgba(245, 158, 11, 0.45)'
          }`,
          background:
            bannerState === 'locked' || isReadyToLock
              ? 'var(--success-soft)'
              : bannerState === 'miss'
                ? 'rgba(239, 68, 68, 0.14)'
                : 'var(--amber-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.81rem',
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
          ) : bannerState === 'autofine' ? (
            <>
              <Sparkles size={15} />
              <span>AUTO-FINE: micro-trim fase applicato</span>
            </>
          ) : isReadyToLock ? (
            <>
              <Sparkles size={15} />
              <span>In fase! Premi LOCK [A] per confermare</span>
            </>
          ) : (
            <span>Allinea Fase/Amp (Joypad) + Freq/Harm → ≥ {LOCK_THRESHOLD_PCT}%</span>
          )}
        </span>
        <span className="mono">{correlationPct.toFixed(1)}%</span>
      </div>

      {/* Dual Always-Ready Arcade Mini-Controls for FREQ & HARM (44px touch targets) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8,
        }}
      >
        {/* FREQ Mini Control */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 4,
            padding: '6px 6px',
            borderRadius: 12,
            background: 'linear-gradient(180deg, rgba(16, 26, 38, 0.94), rgba(10, 16, 24, 0.96))',
            border: '1px solid rgba(34, 211, 238, 0.3)',
          }}
        >
          <button
            type="button"
            aria-label="Diminuisci frequenza"
            onPointerDown={(e) => {
              e.preventDefault();
              startButtonRepeat(() => adjustFreq(-0.04));
            }}
            onPointerUp={stopButtonRepeat}
            onPointerCancel={stopButtonRepeat}
            onPointerLeave={stopButtonRepeat}
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              border: '1px solid rgba(34, 211, 238, 0.45)',
              background: 'rgba(34, 211, 238, 0.14)',
              color: '#cffafe',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              touchAction: 'manipulation',
              flexShrink: 0,
            }}
          >
            <Minus size={18} />
          </button>
          <div style={{ textAlign: 'center', minWidth: 0 }}>
            <div style={{ fontSize: '0.64rem', color: '#94a3b8', fontWeight: 700 }}>FREQ</div>
            <div className="mono" style={{ fontSize: '0.84rem', fontWeight: 800, color: '#22d3ee' }}>
              {userFreq.toFixed(2)}×
            </div>
          </div>
          <button
            type="button"
            aria-label="Aumenta frequenza"
            onPointerDown={(e) => {
              e.preventDefault();
              startButtonRepeat(() => adjustFreq(0.04));
            }}
            onPointerUp={stopButtonRepeat}
            onPointerCancel={stopButtonRepeat}
            onPointerLeave={stopButtonRepeat}
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              border: '1px solid rgba(34, 211, 238, 0.45)',
              background: 'rgba(34, 211, 238, 0.14)',
              color: '#cffafe',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              touchAction: 'manipulation',
              flexShrink: 0,
            }}
          >
            <Plus size={18} />
          </button>
        </div>

        {/* HARM Mini Control */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 4,
            padding: '6px 6px',
            borderRadius: 12,
            background: 'linear-gradient(180deg, rgba(16, 26, 38, 0.94), rgba(10, 16, 24, 0.96))',
            border: '1px solid rgba(245, 158, 11, 0.32)',
          }}
        >
          <button
            type="button"
            aria-label="Diminuisci armonica"
            onPointerDown={(e) => {
              e.preventDefault();
              startButtonRepeat(() => adjustHarm(-0.02));
            }}
            onPointerUp={stopButtonRepeat}
            onPointerCancel={stopButtonRepeat}
            onPointerLeave={stopButtonRepeat}
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              border: '1px solid rgba(245, 158, 11, 0.45)',
              background: 'rgba(245, 158, 11, 0.14)',
              color: '#fde68a',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              touchAction: 'manipulation',
              flexShrink: 0,
            }}
          >
            <Minus size={18} />
          </button>
          <div style={{ textAlign: 'center', minWidth: 0 }}>
            <div style={{ fontSize: '0.64rem', color: '#94a3b8', fontWeight: 700 }}>
              {levelDef.hasHarmonic3 ? 'HARM 2+3' : 'HARM'}
            </div>
            <div className="mono" style={{ fontSize: '0.84rem', fontWeight: 800, color: '#fbbf24' }}>
              {Math.round(userHarmonic * 100)}%
            </div>
          </div>
          <button
            type="button"
            aria-label="Aumenta armonica"
            onPointerDown={(e) => {
              e.preventDefault();
              startButtonRepeat(() => adjustHarm(0.02));
            }}
            onPointerUp={stopButtonRepeat}
            onPointerCancel={stopButtonRepeat}
            onPointerLeave={stopButtonRepeat}
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              border: '1px solid rgba(245, 158, 11, 0.45)',
              background: 'rgba(245, 158, 11, 0.14)',
              color: '#fde68a',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              touchAction: 'manipulation',
              flexShrink: 0,
            }}
          >
            <Plus size={18} />
          </button>
        </div>
      </div>

      {/* Virtual Joypad (4-way: Left/Right = Phase, Up/Down = Amp, A = LOCK, B = AUTO-FINE) */}
      <VirtualJoypad
        mode="4way"
        labelA="LOCK"
        toneA="green"
        labelB="AUTO-FINE"
        toneB="cyan"
        onChange={handleJoypadChange}
        onPressA={handleAttemptLock}
        onPressB={handleAutoFinePhase}
      />
    </div>
  );
}
