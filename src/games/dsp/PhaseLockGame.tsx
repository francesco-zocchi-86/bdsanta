import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Volume2, VolumeX } from 'lucide-react';

type PhaseLevelId = 1 | 2 | 3;

interface PhaseLevelConfig {
  id: PhaseLevelId;
  label: string;
  description: string;
  baseFreq: number;
  basePhaseDeg: number;
  baseAmp: number;
  secondHarmonic: number;
  drifting: boolean;
}

const LEVELS: ReadonlyArray<PhaseLevelConfig> = [
  {
    id: 1,
    label: 'Lv.1 Sinusoide',
    description: 'Allinea frequenza, fase e ampiezza su onda pura.',
    baseFreq: 2.0,
    basePhaseDeg: 48,
    baseAmp: 0.72,
    secondHarmonic: 0,
    drifting: false,
  },
  {
    id: 2,
    label: 'Lv.2 Doppia Armonica',
    description: 'Forma d’onda con 2ª armonica: più sensibile alla fase.',
    baseFreq: 1.75,
    basePhaseDeg: -62,
    baseAmp: 0.68,
    secondHarmonic: 0.36,
    drifting: false,
  },
  {
    id: 3,
    label: 'Lv.3 Deriva Lenta',
    description: 'Target con lenta deriva termica: insegui con calma.',
    baseFreq: 2.15,
    basePhaseDeg: 24,
    baseAmp: 0.74,
    secondHarmonic: 0.15,
    drifting: true,
  },
];

const SAMPLE_COUNT = 240;
const LOCK_THRESHOLD_PCT = 96;
const TARGET_AUDIO_HZ = 220;

interface AudioNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  targetOsc: OscillatorNode;
  userOsc: OscillatorNode;
}

function getLevelConfig(id: PhaseLevelId): PhaseLevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}

function wrapDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) {
    d = 180;
  }
  return d;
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
  cfg: PhaseLevelConfig,
  elapsedSec: number,
): { freq: number; phaseDeg: number; amp: number } {
  if (!cfg.drifting) {
    return {
      freq: cfg.baseFreq,
      phaseDeg: cfg.basePhaseDeg,
      amp: cfg.baseAmp,
    };
  }
  const freqDrift = 0.16 * Math.sin(elapsedSec * 0.28);
  const phaseDrift = 28 * Math.sin(elapsedSec * 0.19 + 0.7);
  const ampDrift = 0.06 * Math.cos(elapsedSec * 0.23);
  return {
    freq: cfg.baseFreq + freqDrift,
    phaseDeg: wrapDeg(cfg.basePhaseDeg + phaseDrift),
    amp: cfg.baseAmp + ampDrift,
  };
}

function computeCorrelationPct(
  target: { freq: number; phaseDeg: number; amp: number },
  user: { freq: number; phaseDeg: number; amp: number },
  secondHarmonic: number,
): number {
  const tPhase = (target.phaseDeg * Math.PI) / 180;
  const uPhase = (user.phaseDeg * Math.PI) / 180;

  let sumSqDiff = 0;
  let sumSqT = 0;
  let sumSqU = 0;

  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const x = i / (SAMPLE_COUNT - 1);
    const tv = evalWave(x, target.freq, tPhase, target.amp, secondHarmonic, 0);
    const uv = evalWave(x, user.freq, uPhase, user.amp, secondHarmonic, 0);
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
  const [levelId, setLevelId] = useState<PhaseLevelId>(1);
  const [userFreq, setUserFreq] = useState<number>(1.55);
  const [userPhaseDeg, setUserPhaseDeg] = useState<number>(-20);
  const [userAmp, setUserAmp] = useState<number>(0.55);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [correlationPct, setCorrelationPct] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<AudioNodes | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 360, height: 196 });

  const paramsRef = useRef({
    levelId,
    userFreq,
    userPhaseDeg,
    userAmp,
    soundEnabled,
  });

  useEffect(() => {
    paramsRef.current = {
      levelId,
      userFreq,
      userPhaseDeg,
      userAmp,
      soundEnabled,
    };
  }, [levelId, userFreq, userPhaseDeg, userAmp, soundEnabled]);

  const levelCfg = useMemo(() => getLevelConfig(levelId), [levelId]);
  const isLocked = correlationPct >= LOCK_THRESHOLD_PCT;

  const stopAudio = () => {
    const nodes = audioRef.current;
    if (!nodes) {
      return;
    }
    audioRef.current = null;
    try {
      const now = nodes.ctx.currentTime;
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setTargetAtTime(0, now, 0.025);
      window.setTimeout(() => {
        try {
          nodes.targetOsc.stop();
          nodes.userOsc.stop();
          nodes.targetOsc.disconnect();
          nodes.userOsc.disconnect();
          nodes.masterGain.disconnect();
          void nodes.ctx.close();
        } catch {
          // Ignore cleanup errors on already-closed context
        }
      }, 90);
    } catch {
      try {
        void nodes.ctx.close();
      } catch {
        // Ignore
      }
    }
  };

  useEffect(() => {
    if (!soundEnabled) {
      stopAudio();
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      setSoundEnabled(false);
      return;
    }

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume();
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

      masterGain.gain.setTargetAtTime(0.04, ctx.currentTime, 0.06);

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
  }, [soundEnabled]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(260, Math.floor(rect.width - 20));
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
    let lastCorrUpdateMs = 0;

    const renderFrame = (nowMs: number) => {
      const elapsedSec = (nowMs - startMs) / 1000;
      const current = paramsRef.current;
      const cfg = getLevelConfig(current.levelId);
      const target = computeTargetAtTime(cfg, elapsedSec);

      const corr = computeCorrelationPct(
        target,
        {
          freq: current.userFreq,
          phaseDeg: current.userPhaseDeg,
          amp: current.userAmp,
        },
        cfg.secondHarmonic,
      );

      if (nowMs - lastCorrUpdateMs >= 45) {
        lastCorrUpdateMs = nowMs;
        setCorrelationPct(corr);
      }

      const nodes = audioRef.current;
      if (nodes && current.soundEnabled) {
        const freqErr = current.userFreq - target.freq;
        const phaseDiffRad = (wrapDeg(current.userPhaseDeg - target.phaseDeg) * Math.PI) / 180;
        const ampErr = Math.abs(current.userAmp - target.amp);
        const detuneHz =
          corr >= LOCK_THRESHOLD_PCT
            ? 0
            : freqErr * 14 + (phaseDiffRad / Math.PI) * 3.2 + ampErr * 2.5;
        const t = nodes.ctx.currentTime;
        nodes.targetOsc.frequency.setTargetAtTime(TARGET_AUDIO_HZ, t, 0.03);
        nodes.userOsc.frequency.setTargetAtTime(
          Math.max(110, Math.min(440, TARGET_AUDIO_HZ + detuneHz)),
          t,
          0.03,
        );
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

          ctx.fillStyle = '#090e14';
          ctx.fillRect(0, 0, width, height);

          // Subtle oscilloscope graticule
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
          const scrollRad = elapsedSec * 1.1;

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
              evalWave(nx, target.freq, tPhase, target.amp, cfg.secondHarmonic, scrollRad) *
                ampScale;
            if (i === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();

          // User wave (amber -> green when locked)
          const uPhase = (current.userPhaseDeg * Math.PI) / 180;
          const lockedNow = corr >= LOCK_THRESHOLD_PCT;
          ctx.save();
          ctx.strokeStyle = lockedNow ? '#22c55e' : '#f59e0b';
          ctx.lineWidth = lockedNow ? 3 : 2.5;
          if (lockedNow) {
            ctx.shadowColor = 'rgba(34, 197, 94, 0.55)';
            ctx.shadowBlur = 10;
          }
          ctx.beginPath();
          for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
            const nx = i / SAMPLE_COUNT;
            const x = nx * width;
            const y =
              centerY -
              evalWave(
                nx,
                current.userFreq,
                uPhase,
                current.userAmp,
                cfg.secondHarmonic,
                scrollRad,
              ) *
                ampScale;
            if (i === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleSelectLevel = (id: PhaseLevelId) => {
    setLevelId(id);
    if (id === 1) {
      setUserFreq(1.55);
      setUserPhaseDeg(-20);
      setUserAmp(0.55);
    } else if (id === 2) {
      setUserFreq(2.25);
      setUserPhaseDeg(35);
      setUserAmp(0.88);
    } else {
      setUserFreq(1.85);
      setUserPhaseDeg(-40);
      setUserAmp(0.6);
    }
  };

  const handleReset = () => {
    handleSelectLevel(levelId);
  };

  return (
    <div className="panel stack">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Phase Lock Oscilloscope</h3>
          <p className="panel-subtitle">{levelCfg.description}</p>
        </div>
        <div className="row">
          <button
            type="button"
            className={`btn ${soundEnabled ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSoundEnabled((prev) => !prev)}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
            Suono Soft
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleReset} aria-label="Reset">
            <RotateCcw size={17} />
          </button>
        </div>
      </div>

      <div className="row" role="tablist" aria-label="Livelli Phase Lock">
        {LEVELS.map((lvl) => (
          <button
            key={lvl.id}
            type="button"
            role="tab"
            aria-selected={levelId === lvl.id}
            className={`chip ${levelId === lvl.id ? 'chip-active' : ''}`}
            onClick={() => handleSelectLevel(lvl.id)}
          >
            {lvl.label}
          </button>
        ))}
      </div>

      <div ref={containerRef} className="vu-canvas-wrap">
        <canvas ref={canvasRef} className="vu-canvas" style={{ height: 196 }} />
      </div>

      <div className="row-between">
        <div className="row">
          <span className="badge badge-cyan">--- Target</span>
          <span className={`badge ${isLocked ? 'badge-success' : 'badge-amber'}`}>
            — Tua Onda
          </span>
        </div>
        <span className={`badge mono ${isLocked ? 'badge-success' : 'badge-amber'}`}>
          Correlazione {correlationPct.toFixed(1)}%
        </span>
      </div>

      <div
        className={`status-banner ${isLocked ? 'status-ok badge-success' : 'status-warn badge-amber'}`}
        style={{
          padding: '10px 14px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${isLocked ? 'rgba(34, 197, 94, 0.45)' : 'rgba(245, 158, 11, 0.45)'}`,
          background: isLocked ? 'var(--success-soft)' : 'var(--amber-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.86rem',
          fontWeight: 600,
        }}
      >
        <span>
          {isLocked
            ? 'PHASE LOCKED ✓ — Risonanza in fase pura'
            : `Allinea le onde fino a ≥ ${LOCK_THRESHOLD_PCT}% di correlazione`}
        </span>
        <span className="mono">{correlationPct.toFixed(0)}%</span>
      </div>

      <div className="stack">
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
            <span>Fase</span>
            <span className="mono">{userPhaseDeg > 0 ? `+${userPhaseDeg}` : userPhaseDeg}°</span>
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
            min={0.2}
            max={1.1}
            step={0.01}
            value={userAmp}
            onChange={(e) => setUserAmp(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
