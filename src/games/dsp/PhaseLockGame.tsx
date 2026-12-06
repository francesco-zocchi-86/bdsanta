import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Sparkles, Volume2, VolumeX, Zap } from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../../components/VirtualJoypad';

interface PhaseWaveConfig {
  wave: number;
  label: string;
  description: string;
  baseFreq: number;
  basePhaseDeg: number;
  baseAmp: number;
  secondHarmonic: number;
  drifting: boolean;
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

type TuneAxisMode = 'phase-amp' | 'freq-harm';

const SAMPLE_COUNT = 220;
const LOCK_THRESHOLD_PCT = 94;
const TARGET_AUDIO_HZ = 220;

interface AudioNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  targetOsc: OscillatorNode;
  userOsc: OscillatorNode;
}

function wrapDeg(deg: number): number {
  let d = (((deg + 180) % 360) + 360) % 360 - 180;
  if (d === -180) {
    d = 180;
  }
  return d;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function buildWaveConfig(wave: number): PhaseWaveConfig {
  if (wave === 1) {
    return {
      wave: 1,
      label: 'Wave 1 · Sinusoide Pura',
      description: 'Allinea Fase (← →) e Ampiezza (↑ ↓), poi premi LOCK.',
      baseFreq: 1.85,
      basePhaseDeg: 68,
      baseAmp: 0.74,
      secondHarmonic: 0,
      drifting: false,
    };
  }
  if (wave === 2) {
    return {
      wave: 2,
      label: 'Wave 2 · Armonica Calda',
      description: 'Usa anche FREQ/HARM per domare la 2ª armonica.',
      baseFreq: 2.15,
      basePhaseDeg: -84,
      baseAmp: 0.68,
      secondHarmonic: 0.28,
      drifting: false,
    };
  }
  if (wave === 3) {
    return {
      wave: 3,
      label: 'Wave 3 · Risonanza Rapida',
      description: 'Frequenza più alta e fase stretta: sintonizza con precisione.',
      baseFreq: 2.55,
      basePhaseDeg: 118,
      baseAmp: 0.82,
      secondHarmonic: 0.2,
      drifting: false,
    };
  }

  const f = 1.25 + seededUnit(wave * 3 + 1) * 1.55;
  const p = Math.round(-155 + seededUnit(wave * 5 + 2) * 310);
  const a = 0.45 + seededUnit(wave * 7 + 3) * 0.45;
  const h = wave >= 5 ? Number((0.1 + seededUnit(wave * 11 + 4) * 0.34).toFixed(2)) : 0.16;

  return {
    wave,
    label: `Wave ${wave} · Deriva Termica`,
    description: 'Target infinito con leggera deriva: insegui e blocca ≥ 94%!',
    baseFreq: Number(f.toFixed(2)),
    basePhaseDeg: p,
    baseAmp: Number(a.toFixed(2)),
    secondHarmonic: h,
    drifting: true,
  };
}

function initialUserForWave(cfg: PhaseWaveConfig): {
  freq: number;
  phaseDeg: number;
  amp: number;
  harmonic: number;
} {
  if (cfg.wave === 1) {
    return {
      freq: cfg.baseFreq,
      phaseDeg: -38,
      amp: 0.46,
      harmonic: 0,
    };
  }
  const freqOffset = cfg.wave % 2 === 0 ? -0.35 : 0.32;
  return {
    freq: Number(clamp(cfg.baseFreq + freqOffset, 0.9, 3.1).toFixed(2)),
    phaseDeg: wrapDeg(cfg.basePhaseDeg + (cfg.wave % 2 === 0 ? 96 : -104)),
    amp: Number(clamp(cfg.baseAmp + (cfg.wave % 2 === 0 ? -0.22 : 0.2), 0.3, 1.0).toFixed(2)),
    harmonic: Number(clamp(cfg.secondHarmonic + (cfg.wave >= 4 ? -0.14 : -0.18), 0, 0.48).toFixed(2)),
  };
}

function evalWave(
  normX: number,
  freq: number,
  phaseRad: number,
  amp: number,
  secondHarmonic: number,
  scrollRad: number,
): number {
  const arg = normX * Math.PI * 2 * freq + phaseRad + scrollRad;
  const fundamental = Math.sin(arg);
  const harmonic = secondHarmonic > 0 ? secondHarmonic * Math.sin(2 * arg) : 0;
  const normFactor = 1 / (1 + secondHarmonic);
  return amp * normFactor * (fundamental + harmonic);
}

function computeTargetAtTime(
  cfg: PhaseWaveConfig,
  elapsedSec: number,
): { freq: number; phaseDeg: number; amp: number } {
  if (!cfg.drifting) {
    return {
      freq: cfg.baseFreq,
      phaseDeg: cfg.basePhaseDeg,
      amp: cfg.baseAmp,
    };
  }
  const driftScale = Math.min(1.35, 0.75 + (cfg.wave - 3) * 0.08);
  const freqDrift = 0.08 * driftScale * Math.sin(elapsedSec * 0.32);
  const phaseDrift = 18 * driftScale * Math.sin(elapsedSec * 0.24 + 0.6);
  const ampDrift = 0.045 * driftScale * Math.cos(elapsedSec * 0.27);
  return {
    freq: cfg.baseFreq + freqDrift,
    phaseDeg: wrapDeg(cfg.basePhaseDeg + phaseDrift),
    amp: clamp(cfg.baseAmp + ampDrift, 0.35, 0.98),
  };
}

function computeCorrelationPct(
  target: { freq: number; phaseDeg: number; amp: number; harmonic: number },
  user: { freq: number; phaseDeg: number; amp: number; harmonic: number },
): number {
  const tPhase = (target.phaseDeg * Math.PI) / 180;
  const uPhase = (user.phaseDeg * Math.PI) / 180;

  let sumSqDiff = 0;
  let sumSqT = 0;
  let sumSqU = 0;

  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const x = i / (SAMPLE_COUNT - 1);
    const tv = evalWave(x, target.freq, tPhase, target.amp, target.harmonic, 0);
    const uv = evalWave(x, user.freq, uPhase, user.amp, user.harmonic, 0);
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
  const [wave, setWave] = useState<number>(1);
  const waveCfg = useMemo(() => buildWaveConfig(wave), [wave]);
  const initialUser = useMemo(() => initialUserForWave(waveCfg), [waveCfg]);

  const [tuneMode, setTuneMode] = useState<TuneAxisMode>('phase-amp');
  const [userFreq, setUserFreq] = useState<number>(initialUser.freq);
  const [userPhaseDeg, setUserPhaseDeg] = useState<number>(initialUser.phaseDeg);
  const [userAmp, setUserAmp] = useState<number>(initialUser.amp);
  const [userHarmonic, setUserHarmonic] = useState<number>(initialUser.harmonic);

  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(1);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [correlationPct, setCorrelationPct] = useState<number>(0);
  const [bannerState, setBannerState] = useState<'idle' | 'locked' | 'miss'>('idle');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<AudioNodes | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 340, height: 196 });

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
  const dragPointerIdRef = useRef<number | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    phase: number;
    amp: number;
    freq: number;
    harmonic: number;
  } | null>(null);
  const lockTransitionRef = useRef<boolean>(false);
  const advanceTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const liveParamsRef = useRef({
    waveCfg,
    tuneMode,
    userFreq,
    userPhaseDeg,
    userAmp,
    userHarmonic,
    soundEnabled,
    correlationPct,
  });

  liveParamsRef.current = {
    waveCfg,
    tuneMode,
    userFreq,
    userPhaseDeg,
    userAmp,
    userHarmonic,
    soundEnabled,
    correlationPct,
  };

  const spawnBurst = useCallback(() => {
    const { width, height } = sizeRef.current;
    const colors = ['#22c55e', '#22d3ee', '#fbbf24', '#86efac'];
    const cx = width * 0.5;
    const cy = height * 0.5;
    const next: BurstParticle[] = [];
    for (let i = 0; i < 42; i += 1) {
      const angle = (i / 42) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 75 + Math.random() * 175;
      next.push({
        x: cx + (Math.random() - 0.5) * (width * 0.36),
        y: cy + (Math.random() - 0.5) * 28,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.72,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
        radius: 2 + Math.random() * 2.8,
        color: colors[i % colors.length],
      });
    }
    particlesRef.current = [...particlesRef.current, ...next];
  }, []);

  const stopAudio = useCallback(() => {
    const nodes = audioRef.current;
    if (!nodes) return;
    audioRef.current = null;
    try {
      const now = nodes.ctx.currentTime;
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setTargetAtTime(0, now, 0.02);
      window.setTimeout(() => {
        try {
          nodes.targetOsc.stop();
          nodes.userOsc.stop();
          nodes.targetOsc.disconnect();
          nodes.userOsc.disconnect();
          nodes.masterGain.disconnect();
          void nodes.ctx.close();
        } catch {
          // Ignore teardown errors
        }
      }, 85);
    } catch {
      try {
        void nodes.ctx.close();
      } catch {
        // Ignore
      }
    }
  }, []);

  useEffect(() => {
    if (!soundEnabled) {
      stopAudio();
      return;
    }

    const win = window as Window & { webkitAudioContext?: typeof AudioContext };
    const AudioCtx = window.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtx) {
      setSoundEnabled(false);
      return;
    }

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.0001;
      masterGain.connect(ctx.destination);

      const targetOsc = ctx.createOscillator();
      targetOsc.type = 'sine';
      targetOsc.frequency.value = TARGET_AUDIO_HZ;

      const userOsc = ctx.createOscillator();
      userOsc.type = 'sine';
      userOsc.frequency.value = TARGET_AUDIO_HZ;

      targetOsc.connect(masterGain);
      userOsc.connect(masterGain);

      targetOsc.start();
      userOsc.start();

      masterGain.gain.setTargetAtTime(0.04, ctx.currentTime, 0.05);

      audioRef.current = {
        ctx,
        masterGain,
        targetOsc,
        userOsc,
      };
    } catch {
      setSoundEnabled(false);
    }

    return () => {
      stopAudio();
    };
  }, [soundEnabled, stopAudio]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(250, Math.floor(rect.width - 16));
      sizeRef.current = { width, height: 196 };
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

  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    let lastUiSyncMs = 0;

    const renderFrame = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;
      const elapsedSec = (nowMs - startMs) / 1000;

      const cur = liveParamsRef.current;
      const joy = joypadRef.current;

      // Smooth 60fps VirtualJoypad tuning
      if ((joy.x !== 0 || joy.y !== 0) && !lockTransitionRef.current) {
        if (cur.tuneMode === 'phase-amp') {
          const nextPhase = wrapDeg(cur.userPhaseDeg + joy.x * 165 * dtSec);
          const nextAmp = clamp(cur.userAmp - joy.y * 0.55 * dtSec, 0.25, 1.05);
          cur.userPhaseDeg = nextPhase;
          cur.userAmp = nextAmp;
        } else {
          const nextFreq = clamp(cur.userFreq + joy.x * 0.95 * dtSec, 0.8, 3.2);
          const nextHarm = clamp(cur.userHarmonic - joy.y * 0.38 * dtSec, 0, 0.5);
          cur.userFreq = nextFreq;
          cur.userHarmonic = nextHarm;
        }

        if (nowMs - lastUiSyncMs >= 40) {
          setUserPhaseDeg(cur.userPhaseDeg);
          setUserAmp(cur.userAmp);
          setUserFreq(cur.userFreq);
          setUserHarmonic(cur.userHarmonic);
        }
      }

      const target = computeTargetAtTime(cur.waveCfg, elapsedSec);
      const corr = computeCorrelationPct(
        {
          freq: target.freq,
          phaseDeg: target.phaseDeg,
          amp: target.amp,
          harmonic: cur.waveCfg.secondHarmonic,
        },
        {
          freq: cur.userFreq,
          phaseDeg: cur.userPhaseDeg,
          amp: cur.userAmp,
          harmonic: cur.userHarmonic,
        },
      );

      cur.correlationPct = corr;
      if (nowMs - lastUiSyncMs >= 45) {
        lastUiSyncMs = nowMs;
        setCorrelationPct(corr);
      }

      // Update optional soft acoustic beat (0 Hz beat when locked)
      const nodes = audioRef.current;
      if (nodes && cur.soundEnabled) {
        const freqErr = cur.userFreq - target.freq;
        const phaseDiffRad = (wrapDeg(cur.userPhaseDeg - target.phaseDeg) * Math.PI) / 180;
        const ampErr = Math.abs(cur.userAmp - target.amp);
        const harmErr = Math.abs(cur.userHarmonic - cur.waveCfg.secondHarmonic);
        const isLockedNow = corr >= LOCK_THRESHOLD_PCT || lockTransitionRef.current;
        const detuneHz = isLockedNow
          ? 0
          : freqErr * 15 + (phaseDiffRad / Math.PI) * 3.8 + ampErr * 2.5 + harmErr * 4.2;
        const t = nodes.ctx.currentTime;
        nodes.targetOsc.frequency.setTargetAtTime(TARGET_AUDIO_HZ, t, 0.03);
        nodes.userOsc.frequency.setTargetAtTime(
          clamp(TARGET_AUDIO_HZ + detuneHz, 120, 420),
          t,
          0.03,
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

      // Render HiDPI Canvas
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

          ctx.fillStyle = '#080e16';
          ctx.fillRect(0, 0, width, height);

          // CRT grid
          ctx.strokeStyle = 'rgba(51, 73, 99, 0.35)';
          ctx.lineWidth = 1;
          for (let gx = 1; gx < 8; gx += 1) {
            const x = (gx / 8) * width;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
          }
          for (let gy = 1; gy < 4; gy += 1) {
            const y = (gy / 4) * height;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
          }

          const centerY = height / 2;
          const ampScale = height * 0.38;
          const scrollRad = elapsedSec * 1.15;

          // Center axis
          ctx.strokeStyle = 'rgba(142, 163, 186, 0.35)';
          ctx.beginPath();
          ctx.moveTo(0, centerY);
          ctx.lineTo(width, centerY);
          ctx.stroke();

          // Target wave (cyan dashed)
          const tPhase = (target.phaseDeg * Math.PI) / 180;
          ctx.save();
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2.25;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
            const nx = i / SAMPLE_COUNT;
            const x = nx * width;
            const y =
              centerY -
              evalWave(
                nx,
                target.freq,
                tPhase,
                target.amp,
                cur.waveCfg.secondHarmonic,
                scrollRad,
              ) *
                ampScale;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();

          // User wave (amber -> bright green when locked)
          const uPhase = (cur.userPhaseDeg * Math.PI) / 180;
          const lockedNow = corr >= LOCK_THRESHOLD_PCT || lockTransitionRef.current;
          ctx.save();
          ctx.strokeStyle = lockedNow ? '#22c55e' : '#f59e0b';
          ctx.lineWidth = lockedNow ? 3.2 : 2.5;
          if (lockedNow) {
            ctx.shadowColor = 'rgba(34, 197, 94, 0.65)';
            ctx.shadowBlur = 12;
          }
          ctx.beginPath();
          for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
            const nx = i / SAMPLE_COUNT;
            const x = nx * width;
            const y =
              centerY -
              evalWave(
                nx,
                cur.userFreq,
                uPhase,
                cur.userAmp,
                cur.userHarmonic,
                scrollRad,
              ) *
                ampScale;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();

          // Particle burst overlay
          for (const p of particlesRef.current) {
            const alpha = Math.max(0, 1 - p.life / p.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * (0.6 + alpha * 0.5), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Top-right HUD lock hint
          ctx.fillStyle = lockedNow ? '#4ade80' : '#94a3b8';
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.textAlign = 'right';
          ctx.fillText(
            lockedNow ? 'LOCK READY · PRESS [LOCK]' : 'DRAG WAVE OR USE JOYPAD',
            width - 8,
            15,
          );

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const applyWaveState = useCallback((nextWave: number) => {
    const nextCfg = buildWaveConfig(nextWave);
    const nextUser = initialUserForWave(nextCfg);
    setWave(nextWave);
    setUserFreq(nextUser.freq);
    setUserPhaseDeg(nextUser.phaseDeg);
    setUserAmp(nextUser.amp);
    setUserHarmonic(nextUser.harmonic);
    setTuneMode('phase-amp');
    setBannerState('idle');
    lockTransitionRef.current = false;
  }, []);

  const handleAttemptLock = useCallback(() => {
    if (lockTransitionRef.current) return;
    const currentCorr = liveParamsRef.current.correlationPct;

    if (currentCorr >= LOCK_THRESHOLD_PCT) {
      lockTransitionRef.current = true;
      setBannerState('locked');
      spawnBurst();

      const gained = 100 * combo + (wave - 1) * 25;
      setScore((prev) => prev + gained);
      setCombo((prev) => Math.min(8, prev + 1));

      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      advanceTimerRef.current = window.setTimeout(() => {
        applyWaveState(wave + 1);
      }, 950);
    } else {
      setCombo(1);
      setBannerState('miss');
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setBannerState('idle');
      }, 900);
    }
  }, [applyWaveState, combo, spawnBurst, wave]);

  const handleToggleAudio = useCallback(() => {
    setSoundEnabled((prev) => !prev);
  }, []);

  const handleReset = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
    }
    setScore(0);
    setCombo(1);
    applyWaveState(1);
  }, [applyWaveState]);

  const handleJoypadChange = useCallback((next: JoypadState) => {
    joypadRef.current = next;
  }, []);

  const isReadyToLock = correlationPct >= LOCK_THRESHOLD_PCT;

  return (
    <div className="panel stack">
      <div className="panel-header" style={{ marginBottom: 0 }}>
        <div>
          <h3 className="panel-title">Phase Lock Arcade</h3>
          <p className="panel-subtitle">{waveCfg.description}</p>
        </div>
        <div className="row">
          <button
            type="button"
            className={`btn ${soundEnabled ? 'btn-primary' : 'btn-ghost'}`}
            onClick={handleToggleAudio}
            aria-pressed={soundEnabled}
            aria-label="Attiva o disattiva suono soft"
          >
            {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <span style={{ fontSize: '0.78rem' }}>Soft</span>
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleReset} aria-label="Reset">
            <RotateCcw size={17} />
          </button>
        </div>
      </div>

      {/* Arcade Score / Wave / Combo / Correlation HUD */}
      <div className="telemetry-grid">
        <div className="telemetry-cell">
          <span className="telemetry-label">SCORE</span>
          <span className="telemetry-value" style={{ color: 'var(--accent)' }}>
            {score}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">WAVE</span>
          <span className="telemetry-value">{wave}</span>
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

      <div className="row-between">
        <span className="badge badge-cyan mono" style={{ fontSize: '0.74rem' }}>
          {waveCfg.label}
        </span>
        <div className="row" role="group" aria-label="Assi Joypad">
          <button
            type="button"
            className={`chip mono ${tuneMode === 'phase-amp' ? 'chip-active' : ''}`}
            onClick={() => setTuneMode('phase-amp')}
            style={{ padding: '4px 10px', fontSize: '0.72rem' }}
          >
            FASE · AMP
          </button>
          <button
            type="button"
            className={`chip mono ${tuneMode === 'freq-harm' ? 'chip-active' : ''}`}
            onClick={() => setTuneMode('freq-harm')}
            style={{ padding: '4px 10px', fontSize: '0.72rem' }}
          >
            FREQ · HARM
          </button>
        </div>
      </div>

      {/* Interactive HiDPI Oscilloscope Canvas with direct touch/pointer drag */}
      <div ref={containerRef} className="vu-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="vu-canvas"
          style={{ height: 196, touchAction: 'none', cursor: 'grab' }}
          onPointerDown={(e) => {
            if (lockTransitionRef.current) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            dragPointerIdRef.current = e.pointerId;
            dragStartRef.current = {
              x: e.clientX,
              y: e.clientY,
              phase: userPhaseDeg,
              amp: userAmp,
              freq: userFreq,
              harmonic: userHarmonic,
            };
          }}
          onPointerMove={(e) => {
            if (dragPointerIdRef.current !== e.pointerId || !dragStartRef.current) return;
            e.preventDefault();
            const dx = e.clientX - dragStartRef.current.x;
            const dy = e.clientY - dragStartRef.current.y;
            const { width, height } = sizeRef.current;

            if (tuneMode === 'phase-amp') {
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
            } else {
              const nextFreq = Number(
                clamp(
                  dragStartRef.current.freq + (dx / Math.max(180, width)) * 2.2,
                  0.8,
                  3.2,
                ).toFixed(2),
              );
              const nextHarm = Number(
                clamp(
                  dragStartRef.current.harmonic - (dy / Math.max(120, height)) * 0.55,
                  0,
                  0.5,
                ).toFixed(2),
              );
              setUserFreq(nextFreq);
              setUserHarmonic(nextHarm);
            }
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
          padding: '10px 12px',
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
          fontSize: '0.84rem',
          fontWeight: 600,
        }}
      >
        <span className="row" style={{ gap: 6 }}>
          {bannerState === 'locked' ? (
            <>
              <Sparkles size={16} />
              <span>PHASE LOCKED ✓ — Wave {wave} completata!</span>
            </>
          ) : bannerState === 'miss' ? (
            <>
              <Zap size={16} />
              <span>Serve ≥ {LOCK_THRESHOLD_PCT}% di correlazione per il LOCK</span>
            </>
          ) : isReadyToLock ? (
            <>
              <Sparkles size={16} />
              <span>In fase! Premi LOCK per confermare</span>
            </>
          ) : (
            <span>Allinea fino a ≥ {LOCK_THRESHOLD_PCT}% e premi LOCK</span>
          )}
        </span>
        <span className="mono">{correlationPct.toFixed(1)}%</span>
      </div>

      {/* Virtual Joypad Arcade Controller */}
      <VirtualJoypad
        mode="4way"
        labelA="LOCK"
        toneA="green"
        labelB="AUDIO"
        toneB="cyan"
        onChange={handleJoypadChange}
        onPressA={handleAttemptLock}
        onPressB={handleToggleAudio}
      />

      {/* Compact Precision Readouts / Fine Trim Sliders */}
      <div className="grid-2" style={{ gap: 10 }}>
        <label className="slider-row">
          <div className="slider-row-head">
            <span>Fase</span>
            <span className="mono">
              {Math.round(userPhaseDeg) > 0
                ? `+${Math.round(userPhaseDeg)}`
                : Math.round(userPhaseDeg)}
              °
            </span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={-180}
            max={180}
            step={1}
            value={userPhaseDeg}
            onChange={(e) => setUserPhaseDeg(Number(e.target.value))}
          />
        </label>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Ampiezza</span>
            <span className="mono">{Math.round(userAmp * 100)}%</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={0.25}
            max={1.05}
            step={0.01}
            value={userAmp}
            onChange={(e) => setUserAmp(Number(e.target.value))}
          />
        </label>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>Frequenza</span>
            <span className="mono">{userFreq.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={0.8}
            max={3.2}
            step={0.01}
            value={userFreq}
            onChange={(e) => setUserFreq(Number(e.target.value))}
          />
        </label>

        <label className="slider-row">
          <div className="slider-row-head">
            <span>2ª Armonica</span>
            <span className="mono">{Math.round(userHarmonic * 100)}%</span>
          </div>
          <input
            type="range"
            className="slider-input"
            min={0}
            max={0.5}
            step={0.01}
            value={userHarmonic}
            onChange={(e) => setUserHarmonic(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
