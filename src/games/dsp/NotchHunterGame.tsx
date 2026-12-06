import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, RotateCcw, ShieldCheck, Volume2, VolumeX, Zap } from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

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
}

interface LaserBeamFx {
  x: number;
  life: number;
  maxLife: number;
  hit: boolean;
}

interface ZapRingFx {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

interface QPreset {
  id: 'narrow' | 'medium' | 'wide';
  label: string;
  q: number;
}

const Q_PRESETS: readonly QPreset[] = [
  { id: 'narrow', label: 'Q14 Narrow', q: 14 },
  { id: 'medium', label: 'Q7.5 Med', q: 7.5 },
  { id: 'wide', label: 'Q3.5 Wide', q: 3.5 },
];

const FS_HZ = 48000;
const F_MIN_HZ = 200;
const F_MAX_HZ = 8000;
const DB_MIN = -54;
const DB_MAX = 6;
const CLIP_LIMIT_DB = 0;
const SUPPRESS_THRESHOLD_DB = -18;
const BIN_COUNT = 200;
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

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 19.31 + 43.17) * 43758.5453;
  return x - Math.floor(x);
}

function peakCenterAt(peak: DynamicPeak, elapsedSec: number): number {
  if (peak.sweepSpanHz <= 0 || peak.sweepRateRad <= 0) {
    return peak.baseFreqHz;
  }
  return clamp(
    peak.baseFreqHz + peak.sweepSpanHz * Math.sin(elapsedSec * peak.sweepRateRad + peak.phaseOffset),
    F_MIN_HZ + 40,
    F_MAX_HZ - 300,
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

function evalWavePeaks(wave: number, nextIdStart: number): DynamicPeak[] {
  const count = wave === 1 ? 2 : Math.min(5, 1 + Math.ceil(wave * 0.75));
  const peaks: DynamicPeak[] = [];
  for (let i = 0; i < count; i += 1) {
    const u = 0.14 + ((i + 0.35 + seededUnit(wave * 17 + i * 7) * 0.45) / count) * 0.72;
    const baseFreqHz = Math.round(normToFreqHz(clamp(u, 0.1, 0.9)));
    const canSweep = wave >= 3 && i % 2 === 0;
    peaks.push({
      id: nextIdStart + i,
      baseFreqHz,
      currentDb: -22 - i * 3,
      targetDb: 2.2 + Math.min(2.5, wave * 0.2),
      growthRateDbPerSec: 1.55 + Math.min(2.2, wave * 0.22),
      resonanceQ: 11 + (i % 3) * 2,
      sweepSpanHz: canSweep ? Math.round(baseFreqHz * 0.14) : 0,
      sweepRateRad: canSweep ? 0.45 + (i % 2) * 0.2 : 0,
      phaseOffset: i * 1.4,
    });
  }
  return peaks;
}

function evalSpectrumPower(
  freqHz: number,
  peaks: readonly DynamicPeak[],
  elapsedSec: number,
): number {
  const pinkDb = -35 - 3.0 * Math.log2(freqHz / F_MIN_HZ);
  let totalPower = Math.pow(10, pinkDb / 10);

  for (const peak of peaks) {
    const center = peakCenterAt(peak, elapsedSec);
    const peakPower = Math.pow(10, peak.currentDb / 10);
    const halfBw = center / (2 * peak.resonanceQ);
    const detune = (freqHz - center) / Math.max(12, halfBw);
    totalPower += peakPower / (1 + detune * detune);
  }

  return totalPower;
}

export function NotchHunterGame() {
  const [score, setScore] = useState<number>(0);
  const [wave, setWave] = useState<number>(1);
  const [headroomPct, setHeadroomPct] = useState<number>(100);
  const [notchNorm, setNotchNorm] = useState<number>(0.42);
  const [qPresetIdx, setQPresetIdx] = useState<number>(1);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(false);
  const [activePeakCount, setActivePeakCount] = useState<number>(2);
  const [statusMsg, setStatusMsg] = useState<string>(
    'Centra un picco rosso con il mirino e premi ZAP!',
  );

  const qPreset = Q_PRESETS[qPresetIdx];
  const notchHz = useMemo(() => normToFreqHz(notchNorm), [notchNorm]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 340, height: 214 });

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

  const nextPeakIdRef = useRef<number>(10);
  const peaksRef = useRef<DynamicPeak[]>(evalWavePeaks(1, 1));
  const lasersRef = useRef<LaserBeamFx[]>([]);
  const ringsRef = useRef<ZapRingFx[]>([]);
  const dragPointerRef = useRef<number | null>(null);

  const simRef = useRef({
    score: 0,
    wave: 1,
    headroomPct: 100,
    notchNorm: 0.42,
    qFactor: qPreset.q,
    sfxEnabled: false,
    elapsedSec: 0,
    waveClearCooldown: 0,
    softResetFlash: 0,
  });

  simRef.current.qFactor = qPreset.q;
  simRef.current.sfxEnabled = sfxEnabled;

  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    return () => {
      synth.dispose();
      synthRef.current = null;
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
    const { width, height } = sizeRef.current;
    const padL = 8;
    const padR = 8;
    const padT = 14;
    const padB = 22;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const crosshairX = padL + sim.notchNorm * plotW;
    const currentNotchHz = normToFreqHz(sim.notchNorm);

    // Tolerance in normalized log-frequency space scales nicely with wider Q
    const captureHalfWidthNorm = sim.qFactor <= 4 ? 0.11 : sim.qFactor <= 8 ? 0.075 : 0.055;

    let hitCount = 0;
    const remaining: DynamicPeak[] = [];

    for (const peak of peaksRef.current) {
      const centerHz = peakCenterAt(peak, sim.elapsedSec);
      const peakNorm = freqHzToNorm(centerHz);
      const distNorm = Math.abs(peakNorm - sim.notchNorm);
      const notchGain = computeNotchMagSq(centerHz, currentNotchHz, sim.qFactor);

      if (distNorm <= captureHalfWidthNorm || notchGain < 0.25) {
        hitCount += 1;
        const dbNorm = (clamp(peak.currentDb, DB_MIN, DB_MAX) - DB_MIN) / (DB_MAX - DB_MIN);
        const py = padT + plotH * (1 - dbNorm);
        ringsRef.current.push({
          x: padL + peakNorm * plotW,
          y: py,
          life: 0,
          maxLife: 0.45,
          color: '#22d3ee',
        });
      } else {
        remaining.push(peak);
      }
    }

    lasersRef.current.push({
      x: crosshairX,
      life: 0,
      maxLife: 0.24,
      hit: hitCount > 0,
    });

    if (sim.sfxEnabled) {
      synthRef.current?.playShoot();
    }

    if (hitCount > 0) {
      peaksRef.current = remaining;
      const points = hitCount * (120 + sim.wave * 20) + (hitCount > 1 ? 80 : 0);
      sim.score += points;
      sim.headroomPct = Math.min(100, sim.headroomPct + hitCount * 6);
      setScore(sim.score);
      setHeadroomPct(Math.round(sim.headroomPct));
      setActivePeakCount(remaining.length);

      if (sim.sfxEnabled) {
        synthRef.current?.playBlip(true);
      }

      if (remaining.length === 0) {
        sim.wave += 1;
        sim.headroomPct = Math.min(100, sim.headroomPct + 16);
        const newPeaks = evalWavePeaks(sim.wave, nextPeakIdRef.current);
        nextPeakIdRef.current += newPeaks.length + 1;
        peaksRef.current = newPeaks;
        sim.waveClearCooldown = 1.1;
        setWave(sim.wave);
        setHeadroomPct(Math.round(sim.headroomPct));
        setActivePeakCount(newPeaks.length);
        setStatusMsg(`WAVE ${sim.wave - 1} PULITA ✓ — Wave ${sim.wave} in arrivo!`);
        if (sim.sfxEnabled) {
          synthRef.current?.playWin();
        }
      } else {
        setStatusMsg(`ZAP! +${points} pts · ${remaining.length} picchi rimasti`);
      }
    } else {
      setStatusMsg('Fuori bersaglio: centra il picco rosso col mirino cyan!');
    }
  }, []);

  const handleCycleQ = useCallback(() => {
    setQPresetIdx((prev) => {
      const next = (prev + 1) % Q_PRESETS.length;
      if (simRef.current.sfxEnabled) {
        synthRef.current?.playBlip(false);
      }
      return next;
    });
  }, []);

  const handleReset = useCallback(() => {
    const sim = simRef.current;
    sim.score = 0;
    sim.wave = 1;
    sim.headroomPct = 100;
    sim.notchNorm = 0.42;
    sim.softResetFlash = 0;
    const freshPeaks = evalWavePeaks(1, nextPeakIdRef.current);
    nextPeakIdRef.current += freshPeaks.length + 1;
    peaksRef.current = freshPeaks;
    lasersRef.current = [];
    ringsRef.current = [];
    setScore(0);
    setWave(1);
    setHeadroomPct(100);
    setNotchNorm(0.42);
    setActivePeakCount(freshPeaks.length);
    setStatusMsg('Centra un picco rosso con il mirino e premi ZAP!');
  }, []);

  const handleJoypadChange = useCallback((next: JoypadState) => {
    joypadRef.current = next;
  }, []);

  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    let lastHudSyncMs = 0;

    const renderFrame = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;

      const sim = simRef.current;
      sim.elapsedSec = (nowMs - startMs) / 1000;
      if (sim.waveClearCooldown > 0) {
        sim.waveClearCooldown = Math.max(0, sim.waveClearCooldown - dtSec);
      }
      if (sim.softResetFlash > 0) {
        sim.softResetFlash = Math.max(0, sim.softResetFlash - dtSec);
      }

      // 2-way Joypad movement
      const joy = joypadRef.current;
      if (joy.x !== 0) {
        sim.notchNorm = clamp(sim.notchNorm + joy.x * 0.56 * dtSec, 0, 1);
      }

      const currentNotchHz = normToFreqHz(sim.notchNorm);
      let clippingOverflowDb = 0;
      let suppressedThisFrame = false;

      // Update resonant feedback peaks (grow slowly, attenuated if kept aligned)
      const nextPeaks: DynamicPeak[] = [];
      for (const peak of peaksRef.current) {
        const centerHz = peakCenterAt(peak, sim.elapsedSec);
        const notchGain = computeNotchMagSq(centerHz, currentNotchHz, sim.qFactor);
        const notchAttenDb = -10 * Math.log10(Math.max(1e-4, notchGain));

        if (notchAttenDb > 10) {
          // Keeping the crosshair aligned gently suppresses the feedback peak
          peak.currentDb -= (2.8 + notchAttenDb * 0.18) * dtSec;
        } else {
          peak.currentDb = Math.min(
            peak.targetDb,
            peak.currentDb + peak.growthRateDbPerSec * dtSec,
          );
        }

        const effectiveDb = peak.currentDb - notchAttenDb * 0.85;
        if (effectiveDb > CLIP_LIMIT_DB) {
          clippingOverflowDb += effectiveDb - CLIP_LIMIT_DB + 0.8;
        }

        if (peak.currentDb < -34) {
          suppressedThisFrame = true;
          sim.score += 90 + sim.wave * 15;
          const peakNorm = freqHzToNorm(centerHz);
          const { width, height } = sizeRef.current;
          ringsRef.current.push({
            x: 8 + peakNorm * (width - 16),
            y: height * 0.55,
            life: 0,
            maxLife: 0.4,
            color: '#22c55e',
          });
        } else {
          nextPeaks.push(peak);
        }
      }

      if (suppressedThisFrame) {
        peaksRef.current = nextPeaks;
        if (sim.sfxEnabled) {
          synthRef.current?.playBlip(true);
        }
        if (nextPeaks.length === 0) {
          sim.wave += 1;
          sim.headroomPct = Math.min(100, sim.headroomPct + 14);
          const newPeaks = evalWavePeaks(sim.wave, nextPeakIdRef.current);
          nextPeakIdRef.current += newPeaks.length + 1;
          peaksRef.current = newPeaks;
          setStatusMsg(`FEEDBACK DOMATO ✓ — Wave ${sim.wave} avviata!`);
          if (sim.sfxEnabled) {
            synthRef.current?.playWin();
          }
        }
      }

      // Headroom drain when peaks clip above 0 dB, gentle recovery when clean
      if (clippingOverflowDb > 0) {
        sim.headroomPct = Math.max(0, sim.headroomPct - (5.5 + clippingOverflowDb * 2.4) * dtSec);
      } else {
        sim.headroomPct = Math.min(100, sim.headroomPct + 3.2 * dtSec);
      }

      // Soft anti-stress restart when headroom hits 0%
      if (sim.headroomPct <= 0) {
        sim.headroomPct = 100;
        sim.softResetFlash = 1.1;
        const freshPeaks = evalWavePeaks(sim.wave, nextPeakIdRef.current);
        nextPeakIdRef.current += freshPeaks.length + 1;
        peaksRef.current = freshPeaks;
        setStatusMsg('PROTEZIONE CLIP — Ripartenza morbida anti-stress!');
        if (sim.sfxEnabled) {
          synthRef.current?.playHit();
        }
      }

      // Update FX lifetimes
      lasersRef.current = lasersRef.current.filter((l) => {
        l.life += dtSec;
        return l.life < l.maxLife;
      });
      ringsRef.current = ringsRef.current.filter((r) => {
        r.life += dtSec;
        return r.life < r.maxLife;
      });

      if (nowMs - lastHudSyncMs >= 55) {
        lastHudSyncMs = nowMs;
        setNotchNorm(sim.notchNorm);
        setScore(sim.score);
        setWave(sim.wave);
        setHeadroomPct(Math.round(sim.headroomPct));
        setActivePeakCount(peaksRef.current.length);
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

          ctx.fillStyle = '#080e16';
          ctx.fillRect(0, 0, width, height);

          if (sim.softResetFlash > 0) {
            ctx.fillStyle = `rgba(245, 158, 11, ${sim.softResetFlash * 0.16})`;
            ctx.fillRect(0, 0, width, height);
          }

          // Horizontal dB lines
          ctx.strokeStyle = 'rgba(51, 73, 99, 0.35)';
          ctx.lineWidth = 1;
          ctx.font = '600 10px JetBrains Mono, monospace';
          for (const dbTick of [0, -18, -36, -48]) {
            const y = dbToY(dbTick);
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(padL + plotW, y);
            ctx.stroke();
            ctx.fillStyle = dbTick === 0 ? 'rgba(248, 113, 113, 0.85)' : 'rgba(142, 163, 186, 0.7)';
            ctx.fillText(`${dbTick}`, padL + 2, y - 3);
          }

          // Frequency grid ticks
          for (const tickHz of FREQ_TICKS) {
            const u = freqHzToNorm(tickHz);
            const x = padL + u * plotW;
            ctx.strokeStyle = 'rgba(51, 73, 99, 0.35)';
            ctx.beginPath();
            ctx.moveTo(x, padT);
            ctx.lineTo(x, padT + plotH);
            ctx.stroke();
            ctx.fillStyle = '#8ea3ba';
            const label = tickHz >= 1000 ? `${tickHz / 1000}k` : `${tickHz}`;
            const offset = tickHz === 8000 ? -18 : tickHz === 200 ? 0 : -10;
            ctx.fillText(label, x + offset, height - 6);
          }

          // 0 dB Clip Warning Line
          const zeroY = dbToY(0);
          ctx.save();
          ctx.strokeStyle =
            clippingOverflowDb > 0 ? 'rgba(239, 68, 68, 0.9)' : 'rgba(245, 158, 11, 0.45)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(padL, zeroY);
          ctx.lineTo(padL + plotW, zeroY);
          ctx.stroke();
          ctx.restore();

          // Live FFT Spectrum (post-notch)
          const specPts: Array<{ x: number; y: number }> = [];
          let hottestDb = -90;
          for (let i = 0; i < BIN_COUNT; i += 1) {
            const u = i / (BIN_COUNT - 1);
            const f = normToFreqHz(u);
            const shimmer =
              0.65 * Math.sin(sim.elapsedSec * 7.8 + i * 0.45) +
              0.4 * Math.cos(sim.elapsedSec * 11.4 + i * 0.85);
            const basePwr = evalSpectrumPower(f, peaksRef.current, sim.elapsedSec);
            const g = computeNotchMagSq(f, currentNotchHz, sim.qFactor);
            const outDb = 10 * Math.log10(Math.max(1e-9, basePwr * g)) + shimmer;
            if (outDb > hottestDb) hottestDb = outDb;
            specPts.push({ x: padL + u * plotW, y: dbToY(outDb) });
          }

          const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
          grad.addColorStop(
            0,
            hottestDb > 0
              ? 'rgba(239, 68, 68, 0.48)'
              : hottestDb > SUPPRESS_THRESHOLD_DB
                ? 'rgba(245, 158, 11, 0.36)'
                : 'rgba(34, 197, 94, 0.34)',
          );
          grad.addColorStop(1, 'rgba(34, 211, 238, 0.06)');

          ctx.beginPath();
          ctx.moveTo(padL, padT + plotH);
          for (const pt of specPts) {
            ctx.lineTo(pt.x, pt.y);
          }
          ctx.lineTo(padL + plotW, padT + plotH);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.strokeStyle =
            hottestDb > 0 ? '#ef4444' : hottestDb > SUPPRESS_THRESHOLD_DB ? '#f59e0b' : '#22c55e';
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          specPts.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.stroke();

          // Resonant Peak Target Markers (pulsing red/amber reticles)
          for (const peak of peaksRef.current) {
            const centerHz = peakCenterAt(peak, sim.elapsedSec);
            const px = padL + freqHzToNorm(centerHz) * plotW;
            const py = dbToY(peak.currentDb);
            const isDanger = peak.currentDb >= -2;
            const pulse = 5.5 + Math.sin(sim.elapsedSec * 9 + peak.id) * 1.6;

            ctx.save();
            ctx.strokeStyle = isDanger ? '#ef4444' : '#f59e0b';
            ctx.fillStyle = isDanger ? 'rgba(239, 68, 68, 0.85)' : 'rgba(245, 158, 11, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(px, py, pulse, 0, Math.PI * 2);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(px, py, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Notch Filter Curve (cyan dashed)
          ctx.save();
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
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
          ctx.restore();

          // Player Notch Crosshair Beam
          const crosshairX = padL + sim.notchNorm * plotW;
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(crosshairX, padT);
          ctx.lineTo(crosshairX, padT + plotH);
          ctx.stroke();

          ctx.fillStyle = '#22d3ee';
          ctx.beginPath();
          ctx.moveTo(crosshairX - 5, padT);
          ctx.lineTo(crosshairX + 5, padT);
          ctx.lineTo(crosshairX, padT + 7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          // Laser Zap Beams
          for (const laser of lasersRef.current) {
            const alpha = Math.max(0, 1 - laser.life / laser.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = laser.hit ? '#fbbf24' : '#38bdf8';
            ctx.lineWidth = laser.hit ? 7 : 4;
            ctx.shadowColor = laser.hit ? '#f59e0b' : '#22d3ee';
            ctx.shadowBlur = 14;
            ctx.beginPath();
            ctx.moveTo(laser.x, padT);
            ctx.lineTo(laser.x, padT + plotH);
            ctx.stroke();
            ctx.restore();
          }

          // Shockwave Zap Rings
          for (const ring of ringsRef.current) {
            const progress = ring.life / ring.maxLife;
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - progress);
            ctx.strokeStyle = ring.color;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(ring.x, ring.y, 6 + progress * 34, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const headroomTone =
    headroomPct > 55 ? 'var(--level-1)' : headroomPct > 25 ? 'var(--amber-bright)' : 'var(--danger)';

  return (
    <div className="panel stack">
      <div className="panel-header" style={{ marginBottom: 0 }}>
        <div>
          <h3 className="panel-title">Notch Hunter Arcade</h3>
          <p className="panel-subtitle">
            Centra i fischi risonanti sullo spettro FFT e premi ZAP prima del clip.
          </p>
        </div>
        <div className="row">
          <button
            type="button"
            className={`btn ${sfxEnabled ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSfxEnabled((prev) => !prev)}
            aria-pressed={sfxEnabled}
            aria-label="Attiva o disattiva SFX 8-bit"
          >
            {sfxEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <span style={{ fontSize: '0.78rem' }}>SFX</span>
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleReset} aria-label="Reset">
            <RotateCcw size={17} />
          </button>
        </div>
      </div>

      {/* Telemetry: SCORE, WAVE, HEADROOM %, NOTCH */}
      <div className="telemetry-grid">
        <div className="telemetry-cell">
          <span className="telemetry-label">SCORE</span>
          <span className="telemetry-value" style={{ color: 'var(--amber-bright)' }}>
            {score}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">WAVE</span>
          <span className="telemetry-value">{wave}</span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">HEADROOM %</span>
          <span className="telemetry-value" style={{ color: headroomTone }}>
            {headroomPct}%
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">NOTCH</span>
          <span className="telemetry-value" style={{ fontSize: '0.92rem', color: 'var(--accent)' }}>
            {formatHz(notchHz)}
          </span>
        </div>
      </div>

      <div className="row-between">
        <span className="badge badge-cyan mono" style={{ fontSize: '0.74rem' }}>
          <Crosshair size={13} />
          <span>{qPreset.label}</span>
        </span>
        <span className="badge badge-amber mono" style={{ fontSize: '0.74rem' }}>
          <Zap size={13} />
          <span>{activePeakCount} picchi attivi</span>
        </span>
      </div>

      {/* HiDPI FFT Spectrum Canvas with direct finger sweep */}
      <div ref={containerRef} className="vu-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="vu-canvas"
          style={{ height: 214, touchAction: 'none', cursor: 'crosshair' }}
          onPointerDown={(e) => {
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
      </div>

      {/* Anti-stress status bar */}
      <div
        className={`status-banner ${headroomPct > 35 ? 'status-ok badge-success' : 'status-warn badge-amber'}`}
        style={{
          padding: '9px 12px',
          borderRadius: 'var(--radius-sm)',
          border: `1px solid ${headroomPct > 35 ? 'rgba(34, 197, 94, 0.42)' : 'rgba(245, 158, 11, 0.5)'}`,
          background: headroomPct > 35 ? 'var(--success-soft)' : 'var(--amber-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.82rem',
          fontWeight: 600,
        }}
      >
        <span className="row" style={{ gap: 6 }}>
          <ShieldCheck size={16} />
          <span>{statusMsg}</span>
        </span>
      </div>

      {/* Virtual Joypad (2-way + ZAP + Q-WIDE) */}
      <VirtualJoypad
        mode="2way"
        labelA="ZAP"
        toneA="amber"
        labelB="Q-WIDE"
        toneB="cyan"
        onChange={handleJoypadChange}
        onPressA={handleZap}
        onPressB={handleCycleQ}
      />
    </div>
  );
}
