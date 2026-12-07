import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';
import { isGlobalAudioMuted, subscribeGlobalAudioMuted } from '../../utils/audioSettings';

type StreamItemKind = 'sync' | 'turbo' | 'magnet' | 'shield' | 'spike';

interface StreamItem {
  id: number;
  kind: StreamItemKind;
  fifoX: number; // 0..100
  y: number;
  speed: number;
  phase: number;
  resolved: boolean;
}

interface SplashParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface WakePoint {
  x: number;
  y: number;
  life: number;
}

interface SampleRateLevel {
  level: number;
  name: string;
  rateLabel: string;
  targetSyncs: number;
  basePpm: number;
  thermalAmp: number;
  thermalFreq: number;
  flowSpeed: number;
}

const LEVELS: readonly SampleRateLevel[] = [
  {
    level: 1,
    name: '44.1 kHz',
    rateLabel: '44.1 kHz · +45 ppm',
    targetSyncs: 5,
    basePpm: 45,
    thermalAmp: 0,
    thermalFreq: 0,
    flowSpeed: 74,
  },
  {
    level: 2,
    name: '48 kHz',
    rateLabel: '48 kHz · -58 ppm',
    targetSyncs: 6,
    basePpm: -58,
    thermalAmp: 8,
    thermalFreq: 0.45,
    flowSpeed: 84,
  },
  {
    level: 3,
    name: '96 kHz',
    rateLabel: '96 kHz · Drift Osc.',
    targetSyncs: 7,
    basePpm: 36,
    thermalAmp: 34,
    thermalFreq: 0.6,
    flowSpeed: 96,
  },
  {
    level: 4,
    name: '192 kHz Thermal Drift',
    rateLabel: '192 kHz · Thermal Drift',
    targetSyncs: 8,
    basePpm: -48,
    thermalAmp: 46,
    thermalFreq: 0.8,
    flowSpeed: 108,
  },
];

const CANVAS_W = 380;
const CANVAS_H = 264;
const DPR = 2;
const BOAT_Y = 204;
const TRACK_LEFT = 22;
const TRACK_RIGHT = CANVAS_W - 22;
const TRACK_W = TRACK_RIGHT - TRACK_LEFT;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function fifoToCanvasX(fifoPct: number): number {
  return TRACK_LEFT + (clamp(fifoPct, 0, 100) / 100) * TRACK_W;
}

function drawHexDataCrystal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  isTurbo: boolean,
  phase: number,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Soft outer aura
  const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.9);
  aura.addColorStop(0, isTurbo ? 'rgba(212, 175, 55, 0.45)' : 'rgba(0, 230, 255, 0.45)');
  aura.addColorStop(0.55, isTurbo ? 'rgba(212, 175, 55, 0.14)' : 'rgba(0, 230, 255, 0.14)');
  aura.addColorStop(1, 'rgba(11, 18, 32, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
  ctx.fill();

  const pts: Array<{ x: number; y: number }> = [];
  const innerPts: Array<{ x: number; y: number }> = [];
  const rot = Math.sin(phase * 0.5) * 0.16;
  for (let i = 0; i < 6; i += 1) {
    const a = rot + (i * Math.PI) / 3 - Math.PI / 2;
    const rx = r * (i % 3 === 0 ? 1.05 : 0.92);
    const ry = r * (i % 3 === 0 ? 1.15 : 0.98);
    pts.push({ x: Math.cos(a) * rx, y: Math.sin(a) * ry });
    innerPts.push({ x: Math.cos(a) * rx * 0.52, y: Math.sin(a) * ry * 0.52 });
  }

  // Faceted 6-bevel outer perimeter
  const faceColors = isTurbo
    ? ['#FFF2B8', '#F6E29C', '#D4AF37', '#8F6F1A', '#A16207', '#EAB308']
    : ['#E2E8F0', '#7DD3FC', '#00E6FF', '#0284C7', '#172434', '#D4AF37'];

  for (let i = 0; i < 6; i += 1) {
    const next = (i + 1) % 6;
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[next].x, pts[next].y);
    ctx.lineTo(innerPts[next].x, innerPts[next].y);
    ctx.lineTo(innerPts[i].x, innerPts[i].y);
    ctx.closePath();
    ctx.fillStyle = faceColors[i];
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // Central hexagonal table facet
  ctx.beginPath();
  innerPts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  const tableGrad = ctx.createLinearGradient(-r * 0.5, -r * 0.5, r * 0.5, r * 0.5);
  tableGrad.addColorStop(0, '#FFFFFF');
  tableGrad.addColorStop(0.5, isTurbo ? '#D4AF37' : '#00E6FF');
  tableGrad.addColorStop(1, '#172434');
  ctx.fillStyle = tableGrad;
  ctx.fill();

  // Rotating internal specular glint
  const glintA = phase * 1.4;
  ctx.save();
  ctx.rotate(glintA);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.48);
  ctx.lineTo(r * 0.14, 0);
  ctx.lineTo(0, r * 0.48);
  ctx.lineTo(-r * 0.14, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp outer crystal rim
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.strokeStyle = isTurbo ? '#FFF2B8' : '#A5F3FC';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.restore();
}

function drawCrystalFacet(
  ctx: CanvasRenderingContext2D,
  r: number,
  topColor: string,
  midColor: string,
  edgeColor: string,
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, topColor);
  grad.addColorStop(0.55, midColor);
  grad.addColorStop(1, '#0B1220');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = edgeColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Inner top facet bevel
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.86, -r * 0.5);
  ctx.lineTo(0, 0);
  ctx.lineTo(-r * 0.86, -r * 0.5);
  ctx.closePath();
  ctx.fill();
}

export function AsrcSurferGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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

  const [localAudioOn, setLocalAudioOn] = useState<boolean>(true);
  const [globalMuted, setGlobalMuted] = useState<boolean>(() => isGlobalAudioMuted());
  const audioActive = localAudioOn && !globalMuted;

  const simRef = useRef({
    score: 0,
    levelIdx: 0,
    levelSyncs: 0,
    totalTime: 0,
    gridOffset: 0,
    fifoPct: 50,
    trimPpm: 0,
    estimPpm: 0,
    trueDriftPpm: LEVELS[0].basePpm,
    estimPulse: 0,
    lockTimer: 0,
    turboTimer: 0,
    magnetTimer: 0,
    shields: 0,
    hitFlash: 0,
    edgeCooldown: 0,
    pausedForLevelModal: false,
    feedbackMsg: 'Raccogli stelle SYNC, Power-up e schiva i Jitter Spike!',
    feedbackTone: 'cyan' as 'cyan' | 'green' | 'amber' | 'danger',
    nextItemId: 1,
    spawnTimer: 0.65,
    items: [] as StreamItem[],
    particles: [] as SplashParticle[],
    wake: [] as WakePoint[],
  });

  const [hud, setHud] = useState({
    score: 0,
    levelIdx: 0,
    levelSyncs: 0,
    fifoPct: 50,
    trimPpm: 0,
    estimPpm: 0,
    errPpm: LEVELS[0].basePpm,
    locked: false,
    lockTimer: 0,
    turboTimer: 0,
    magnetTimer: 0,
    shields: 0,
    feedbackMsg: 'Raccogli stelle SYNC, Power-up e schiva i Jitter Spike!',
    feedbackTone: 'cyan' as 'cyan' | 'green' | 'amber' | 'danger',
  });

  const [levelModal, setLevelModal] = useState<{
    completedLevel: number;
    isVictory: boolean;
  } | null>(null);

  // ChiptuneSynth music ('dsp-chill') + SFX ON by default, respecting global mute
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

  const spawnBurst = useCallback((x: number, y: number, color: string, count = 12) => {
    const s = simRef.current;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 45 + Math.random() * 75;
      s.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.48,
        color,
        size: 2.2 + Math.random() * 1.8,
      });
    }
  }, []);

  const setupLevel = useCallback((lvlIdx: number, resetScore: boolean) => {
    const s = simRef.current;
    const lvl = LEVELS[lvlIdx];
    if (resetScore) {
      s.score = 0;
      s.shields = 0;
      s.turboTimer = 0;
      s.magnetTimer = 0;
    }
    s.levelIdx = lvlIdx;
    s.levelSyncs = 0;
    s.fifoPct = 50;
    s.trimPpm = 0;
    s.estimPpm = 0;
    s.trueDriftPpm = lvl.basePpm;
    s.estimPulse = 0;
    s.lockTimer = 0;
    s.hitFlash = 0;
    s.edgeCooldown = 0;
    s.spawnTimer = 0.55;
    s.items = [];
    s.particles = [];
    s.wake = [];
    s.pausedForLevelModal = false;
    s.feedbackMsg = `LV ${lvl.level}/4 ${lvl.name} · Raccogli ${lvl.targetSyncs} stelle SYNC!`;
    s.feedbackTone = 'cyan';
    setLevelModal(null);
  }, []);

  const handleReset = useCallback(() => {
    setupLevel(0, true);
    synthRef.current?.playBlip(false);
  }, [setupLevel]);

  const handleNextLevel = useCallback(() => {
    if (!levelModal) return;
    if (levelModal.isVictory) {
      setupLevel(0, true);
    } else {
      setupLevel(levelModal.completedLevel, false);
    }
    synthRef.current?.playBlip(true);
  }, [levelModal, setupLevel]);

  const handlePressEstim = useCallback(() => {
    const s = simRef.current;
    if (s.pausedForLevelModal) return;
    s.estimPpm += (s.trueDriftPpm - s.estimPpm) * 0.8;
    s.trimPpm += (s.trueDriftPpm - s.trimPpm) * 0.36;
    s.estimPulse = 1.0;
    s.feedbackMsg = `Stimatore: ~${s.estimPpm >= 0 ? '+' : ''}${s.estimPpm.toFixed(1)} ppm`;
    s.feedbackTone = 'cyan';
    synthRef.current?.playBlip(true);
  }, []);

  const handlePressLock = useCallback(() => {
    const s = simRef.current;
    if (s.pausedForLevelModal) return;
    const err = Math.abs(s.trueDriftPpm - s.trimPpm);
    if (err < 4.5) {
      s.lockTimer = 6.0;
      s.score += 200;
      s.feedbackMsg = 'ASRC LOCKED! +200 pt · Trim agganciato!';
      s.feedbackTone = 'green';
      spawnBurst(fifoToCanvasX(s.fifoPct), BOAT_Y, '#22c55e', 18);
      synthRef.current?.playPowerup();
    } else {
      s.feedbackMsg = `Errore ${err.toFixed(1)} ppm (serve < 4.5 ppm per LOCK)`;
      s.feedbackTone = 'amber';
      synthRef.current?.playBlip(false);
    }
  }, [spawnBurst]);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;

    const step = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const s = simRef.current;
      const joy = joypadRef.current;
      const lvl = LEVELS[s.levelIdx];

      s.totalTime += dt;
      if (s.estimPulse > 0) s.estimPulse = Math.max(0, s.estimPulse - dt * 1.5);
      if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt * 2.1);
      if (s.edgeCooldown > 0) s.edgeCooldown = Math.max(0, s.edgeCooldown - dt);

      if (!s.pausedForLevelModal) {
        if (s.lockTimer > 0) s.lockTimer = Math.max(0, s.lockTimer - dt);
        if (s.turboTimer > 0) s.turboTimer = Math.max(0, s.turboTimer - dt);
        if (s.magnetTimer > 0) s.magnetTimer = Math.max(0, s.magnetTimer - dt);

        const isTurbo = s.turboTimer > 0;
        const speedMult = isTurbo ? 1.58 : 1;
        s.gridOffset = (s.gridOffset + dt * (isTurbo ? 3.2 : 1.7)) % 1;

        s.trueDriftPpm =
          lvl.basePpm +
          (lvl.thermalAmp > 0 ? lvl.thermalAmp * Math.sin(s.totalTime * lvl.thermalFreq) : 0);

        if (Math.abs(joy.x) > 0.05) {
          s.trimPpm = clamp(s.trimPpm + joy.x * 88 * dt, -120, 120);
        }

        if (s.lockTimer > 0) {
          s.trimPpm += (s.trueDriftPpm - s.trimPpm) * Math.min(1, dt * 4.5);
          s.fifoPct += (50 - s.fifoPct) * Math.min(1, dt * 2.2);
        }

        const errPpm = s.trueDriftPpm - s.trimPpm;
        s.fifoPct += errPpm * 0.135 * dt + joy.x * 32 * dt;

        // Edge Underrun / Overrun check with Shield protection
        if ((s.fifoPct <= 6 || s.fifoPct >= 94) && s.edgeCooldown <= 0) {
          s.edgeCooldown = 1.1;
          if (s.shields > 0) {
            s.shields -= 1;
            s.fifoPct = 50;
            s.feedbackMsg = '🛡️ BUFFER SHIELD ha assorbito un Underrun/Overrun!';
            s.feedbackTone = 'cyan';
            spawnBurst(fifoToCanvasX(s.fifoPct), BOAT_Y, '#22d3ee', 16);
            synthRef.current?.playPowerup();
          } else {
            s.hitFlash = 0.8;
            s.fifoPct = clamp(s.fifoPct, 12, 88);
            s.score = Math.max(0, s.score - 50);
            s.feedbackMsg =
              s.fifoPct <= 14 ? 'UNDERRUN! -50 pt · Centra il FIFO' : 'OVERRUN! -50 pt · Centra il FIFO';
            s.feedbackTone = 'danger';
            synthRef.current?.playHit();
          }
        } else {
          s.fifoPct = clamp(s.fifoPct, 6, 94);
        }

        // Spawn SYNC stars, Power-ups (Turbo, Magnet, Shield), and Jitter Spikes
        s.spawnTimer -= dt * speedMult;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = 0.78 + Math.random() * 0.48;
          const r = Math.random();
          let kind: StreamItemKind = 'sync';
          if (r < 0.54) kind = 'sync';
          else if (r < 0.74) kind = 'spike';
          else if (r < 0.84) kind = 'turbo';
          else if (r < 0.93) kind = 'magnet';
          else kind = 'shield';

          s.items.push({
            id: s.nextItemId,
            kind,
            fifoX: 16 + Math.random() * 68,
            y: 26,
            speed: lvl.flowSpeed * (kind === 'spike' ? 1.1 : 1.0),
            phase: Math.random() * Math.PI * 2,
            resolved: false,
          });
          s.nextItemId += 1;
        }

        const boatX = fifoToCanvasX(s.fifoPct);
        const inGreenZone = s.fifoPct >= 35 && s.fifoPct <= 65;

        // Add wake point behind shuttle
        s.wake.unshift({ x: boatX, y: BOAT_Y + 11, life: isTurbo ? 0.55 : 0.28 });
        if (s.wake.length > 26) s.wake.length = 26;

        // Update items & collisions
        for (const item of s.items) {
          item.y += item.speed * speedMult * dt;
          item.phase += dt * 3.4;

          // Phase Magnet attracts SYNC stars toward shuttle cursor
          if (s.magnetTimer > 0 && item.kind === 'sync' && item.y > 40 && item.y < BOAT_Y + 10) {
            const diffFifo = s.fifoPct - item.fifoX;
            item.fifoX += diffFifo * Math.min(1, dt * 4.8);
          }

          if (!item.resolved) {
            const ix = fifoToCanvasX(item.fifoX);
            const dist = Math.hypot(ix - boatX, item.y - BOAT_Y);
            if (dist < 23) {
              item.resolved = true;

              if (item.kind === 'sync') {
                const mult = (isTurbo ? 2 : 1) * (s.lockTimer > 0 ? 2 : 1);
                const pts = (inGreenZone ? 100 : 60) * mult;
                s.score += pts;
                s.levelSyncs += 1;
                s.feedbackMsg = `SYNC +${pts} pt${mult > 1 ? ` (${mult}×!)` : ''}`;
                s.feedbackTone = 'green';
                spawnBurst(ix, item.y, isTurbo ? '#fbbf24' : '#22d3ee', 10);
                synthRef.current?.playPoint();

                if (s.levelSyncs >= lvl.targetSyncs) {
                  s.pausedForLevelModal = true;
                  s.score += 180 + lvl.level * 70;
                  synthRef.current?.playLevelUp();
                  setLevelModal({
                    completedLevel: lvl.level,
                    isVictory: lvl.level >= LEVELS.length,
                  });
                }
              } else if (item.kind === 'turbo') {
                s.turboTimer = 6.0;
                s.score += 120;
                s.feedbackMsg = '⚡ TURBO CLOCK! Punti 2× e scia dorata per 6s!';
                s.feedbackTone = 'amber';
                spawnBurst(ix, item.y, '#fbbf24', 16);
                synthRef.current?.playPowerup();
              } else if (item.kind === 'magnet') {
                s.magnetTimer = 6.0;
                s.score += 100;
                s.feedbackMsg = '🧲 PHASE MAGNET! I pacchetti Sync puntano su di te!';
                s.feedbackTone = 'cyan';
                spawnBurst(ix, item.y, '#c084fc', 16);
                synthRef.current?.playPowerup();
              } else if (item.kind === 'shield') {
                s.shields = Math.min(2, s.shields + 1);
                s.score += 100;
                s.feedbackMsg = '🛡️ BUFFER SHIELD pronto! Assorbe 1 colpo o underrun.';
                s.feedbackTone = 'green';
                spawnBurst(ix, item.y, '#4ade80', 14);
                synthRef.current?.playPowerup();
              } else if (item.kind === 'spike') {
                if (s.shields > 0) {
                  s.shields -= 1;
                  s.feedbackMsg = '🛡️ BUFFER SHIELD ha bloccato il Jitter Spike!';
                  s.feedbackTone = 'cyan';
                  spawnBurst(ix, item.y, '#22d3ee', 16);
                  synthRef.current?.playPowerup();
                } else {
                  s.hitFlash = 1.0;
                  s.score = Math.max(0, s.score - 80);
                  s.turboTimer = 0;
                  s.feedbackMsg = '🔥 JITTER SPIKE! -80 pt!';
                  s.feedbackTone = 'danger';
                  spawnBurst(ix, item.y, '#ef4444', 18);
                  synthRef.current?.playHit();
                }
              }
            }
          }
        }
        s.items = s.items.filter((it) => !it.resolved && it.y < CANVAS_H - 24);
      }

      // Update wake & particles
      for (const w of s.wake) {
        w.y += (s.turboTimer > 0 ? 150 : 95) * dt;
        w.life -= dt;
      }
      s.wake = s.wake.filter((w) => w.life > 0);

      for (const p of s.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life += dt;
      }
      s.particles = s.particles.filter((p) => p.life < p.maxLife);

      // Render Enhanced Perspective Multi-Wave DSP River Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        const boatX = fifoToCanvasX(s.fifoPct);
        const inGreenZone = s.fifoPct >= 35 && s.fifoPct <= 65;
        const isTurbo = s.turboTimer > 0;
        const errPpm = s.trueDriftPpm - s.trimPpm;

        // Realistic Dark Fluid Channel with Cyan #00E6FF Reflections
        const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bgGrad.addColorStop(0, '#0B1220');
        bgGrad.addColorStop(0.52, '#112238');
        bgGrad.addColorStop(1, '#091829');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        if (s.hitFlash > 0) {
          ctx.fillStyle = `rgba(239, 68, 68, ${s.hitFlash * 0.25})`;
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        }

        // Specular fluid light sheen across the dark channel
        const fluidSheen = ctx.createRadialGradient(
          boatX,
          BOAT_Y - 26,
          12,
          boatX,
          BOAT_Y - 12,
          170,
        );
        fluidSheen.addColorStop(0, 'rgba(0, 230, 255, 0.16)');
        fluidSheen.addColorStop(0.55, 'rgba(0, 230, 255, 0.04)');
        fluidSheen.addColorStop(1, 'rgba(11, 18, 32, 0)');
        ctx.fillStyle = fluidSheen;
        ctx.fillRect(TRACK_LEFT, 24, TRACK_W, CANVAS_H - 58);

        // Perspective receding grid lines
        const vpX = CANVAS_W * 0.5;
        ctx.save();
        ctx.strokeStyle = isTurbo ? 'rgba(212, 175, 55, 0.22)' : 'rgba(0, 230, 255, 0.14)';
        ctx.lineWidth = 1;
        for (let g = -5; g <= 5; g += 1) {
          const bottomX = vpX + g * 44;
          ctx.beginPath();
          ctx.moveTo(vpX + g * 12, 24);
          ctx.lineTo(bottomX, CANVAS_H - 34);
          ctx.stroke();
        }
        for (let row = 0; row < 8; row += 1) {
          const t = ((row / 8) + s.gridOffset * 0.125) % 1;
          const y = 26 + Math.pow(t, 1.55) * (CANVAS_H - 62);
          ctx.beginPath();
          ctx.moveTo(TRACK_LEFT, y);
          ctx.lineTo(TRACK_RIGHT, y);
          ctx.stroke();
        }
        ctx.restore();

        // Multi-wave DSP river sine ribbons
        for (let r = 0; r < 6; r += 1) {
          ctx.beginPath();
          const xBase = TRACK_LEFT + ((r + 0.5) / 6) * TRACK_W;
          for (let y = 24; y <= CANVAS_H - 34; y += 10) {
            const waveOffset =
              Math.sin(y * 0.045 - s.totalTime * (isTurbo ? 7.5 : 4.2) + r * 1.2) * 9;
            if (y === 24) ctx.moveTo(xBase + waveOffset, y);
            else ctx.lineTo(xBase + waveOffset, y);
          }
          ctx.strokeStyle =
            r % 2 === 0
              ? isTurbo
                ? 'rgba(251, 191, 36, 0.22)'
                : 'rgba(34, 211, 238, 0.18)'
              : 'rgba(56, 189, 248, 0.11)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Green Safe Zone river channel (35%..65%)
        const gx1 = fifoToCanvasX(35);
        const gx2 = fifoToCanvasX(65);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
        ctx.fillRect(gx1, 24, gx2 - gx1, CANVAS_H - 58);
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.38)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(gx1, 24);
        ctx.lineTo(gx1, CANVAS_H - 34);
        ctx.moveTo(gx2, 24);
        ctx.lineTo(gx2, CANVAS_H - 34);
        ctx.stroke();
        ctx.setLineDash([]);

        // Drift Estimator radar pulse
        if (s.estimPulse > 0) {
          ctx.beginPath();
          ctx.arc(boatX, BOAT_Y, (1 - s.estimPulse) * 68 + 14, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(34, 211, 238, ${s.estimPulse * 0.75})`;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        // Magnet field aura
        if (s.magnetTimer > 0) {
          const pulseR = 26 + Math.sin(s.totalTime * 10) * 5;
          ctx.save();
          ctx.strokeStyle = 'rgba(192, 132, 252, 0.65)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(boatX, BOAT_Y, pulseR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Neon wake trail behind shuttle (elongated & golden during Turbo!)
        if (s.wake.length > 1) {
          ctx.save();
          for (let i = 0; i < s.wake.length - 1; i += 1) {
            const p0 = s.wake[i];
            const p1 = s.wake[i + 1];
            const frac = 1 - i / s.wake.length;
            ctx.strokeStyle = isTurbo
              ? `rgba(251, 191, 36, ${frac * 0.85})`
              : `rgba(34, 211, 238, ${frac * 0.65})`;
            ctx.lineWidth = (isTurbo ? 8 : 5) * frac;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Draw Faceted 3D Hexagonal Data Crystals & Upgraded Power-Up Icons
        for (const item of s.items) {
          const ix = fifoToCanvasX(item.fifoX);
          ctx.save();
          if (item.kind === 'sync') {
            drawHexDataCrystal(ctx, ix, item.y, 10.5, isTurbo, item.phase);
          } else if (item.kind === 'turbo') {
            ctx.translate(ix, item.y);
            ctx.shadowColor = '#D4AF37';
            ctx.shadowBlur = 13;
            drawCrystalFacet(ctx, 13, '#FFF2B8', '#D4AF37', '#F6E29C');
            ctx.shadowBlur = 0;
            // Crisp lightning bolt vector icon
            ctx.fillStyle = '#0B1220';
            ctx.beginPath();
            ctx.moveTo(1.5, -7.5);
            ctx.lineTo(-4.5, 0.5);
            ctx.lineTo(-0.5, 0.5);
            ctx.lineTo(-2.5, 7.5);
            ctx.lineTo(4.5, -1);
            ctx.lineTo(0.5, -1);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#FFF2B8';
            ctx.lineWidth = 0.7;
            ctx.stroke();
          } else if (item.kind === 'magnet') {
            ctx.translate(ix, item.y);
            ctx.shadowColor = '#00E6FF';
            ctx.shadowBlur = 13;
            drawCrystalFacet(ctx, 13, '#E0F2FE', '#00E6FF', '#A5F3FC');
            ctx.shadowBlur = 0;
            // U-shaped phase magnet icon
            ctx.strokeStyle = '#0B1220';
            ctx.lineWidth = 2.8;
            ctx.lineCap = 'butt';
            ctx.beginPath();
            ctx.arc(0, 1.5, 4.6, 0, Math.PI, false);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-4.6, 1.5);
            ctx.lineTo(-4.6, -4.5);
            ctx.moveTo(4.6, 1.5);
            ctx.lineTo(4.6, -4.5);
            ctx.stroke();
            // Gold magnetic tips
            ctx.fillStyle = '#D4AF37';
            ctx.fillRect(-6, -5.5, 2.8, 2.5);
            ctx.fillRect(3.2, -5.5, 2.8, 2.5);
          } else if (item.kind === 'shield') {
            ctx.translate(ix, item.y);
            ctx.shadowColor = '#10B981';
            ctx.shadowBlur = 13;
            drawCrystalFacet(ctx, 13, '#A7F3D0', '#10B981', '#34D399');
            ctx.shadowBlur = 0;
            // Inner shield emblem
            ctx.fillStyle = '#0B1220';
            ctx.beginPath();
            ctx.moveTo(0, -6.5);
            ctx.lineTo(5.2, -4);
            ctx.lineTo(4.4, 2.2);
            ctx.lineTo(0, 6.8);
            ctx.lineTo(-4.4, 2.2);
            ctx.lineTo(-5.2, -4);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#A7F3D0';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#10B981';
            ctx.beginPath();
            ctx.arc(0, -0.5, 1.8, 0, Math.PI * 2);
            ctx.fill();
          } else if (item.kind === 'spike') {
            ctx.translate(ix, item.y);
            ctx.rotate(item.phase * 0.65);
            // Red-amber danger aura
            const dangerAura = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
            dangerAura.addColorStop(0, 'rgba(239, 68, 68, 0.45)');
            dangerAura.addColorStop(1, 'rgba(239, 68, 68, 0)');
            ctx.fillStyle = dangerAura;
            ctx.beginPath();
            ctx.arc(0, 0, 16, 0, Math.PI * 2);
            ctx.fill();

            ctx.beginPath();
            for (let k = 0; k < 10; k += 1) {
              const r = k % 2 === 0 ? 12.5 : 5.8;
              const a = (k / 10) * Math.PI * 2;
              const px = Math.cos(a) * r;
              const py = Math.sin(a) * r;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            const spikeGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 12.5);
            spikeGrad.addColorStop(0, '#FDE68A');
            spikeGrad.addColorStop(0.42, '#EF4444');
            spikeGrad.addColorStop(1, '#4C0519');
            ctx.fillStyle = spikeGrad;
            ctx.strokeStyle = '#FECDD3';
            ctx.lineWidth = 1.3;
            ctx.shadowColor = '#EF4444';
            ctx.shadowBlur = 12;
            ctx.fill();
            ctx.stroke();
            ctx.shadowBlur = 0;
            // Dark core dot
            ctx.fillStyle = '#0B1220';
            ctx.beginPath();
            ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Particles
        for (const p of s.particles) {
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

        // 3D Titanium/White & Champagne Gold #D4AF37 Hydrofoil Craft
        ctx.save();
        ctx.translate(boatX, BOAT_Y);

        // Wave surface specular reflections under the hydrofoil
        const rippleW = 20 + Math.sin(s.totalTime * 11) * 3;
        const surfReflect = ctx.createRadialGradient(0, 13, 2, 0, 13, rippleW);
        surfReflect.addColorStop(0, isTurbo ? 'rgba(212, 175, 55, 0.52)' : 'rgba(0, 230, 255, 0.45)');
        surfReflect.addColorStop(0.55, 'rgba(0, 230, 255, 0.14)');
        surfReflect.addColorStop(1, 'rgba(11, 18, 32, 0)');
        ctx.fillStyle = surfReflect;
        ctx.beginPath();
        ctx.ellipse(0, 13, rippleW, 7.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isTurbo ? 'rgba(246, 226, 156, 0.55)' : 'rgba(0, 230, 255, 0.48)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 10, 15 + Math.sin(s.totalTime * 9) * 1.5, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();

        ctx.rotate(clamp(joy.x * 0.25, -0.28, 0.28));

        if (s.shields > 0) {
          ctx.beginPath();
          ctx.arc(0, 0, 25, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(16, 185, 129, 0.15)';
          ctx.strokeStyle = '#10B981';
          ctx.lineWidth = 1.8;
          ctx.fill();
          ctx.stroke();
        }

        // Volumetric Twin Rear Thruster Plumes
        const thrustLen = (isTurbo ? 16 : 10.5) + Math.sin(s.totalTime * 34) * 2.5;
        for (const tx of [-5.5, 5.5]) {
          const plumeGrad = ctx.createLinearGradient(tx, 10, tx, 10 + thrustLen);
          plumeGrad.addColorStop(0, '#FFFFFF');
          plumeGrad.addColorStop(0.32, isTurbo ? '#F6E29C' : '#00E6FF');
          plumeGrad.addColorStop(1, 'rgba(0, 230, 255, 0)');
          ctx.fillStyle = plumeGrad;
          ctx.beginPath();
          ctx.moveTo(tx - 2.6, 10);
          ctx.lineTo(tx + 2.6, 10);
          ctx.lineTo(tx, 10 + thrustLen);
          ctx.closePath();
          ctx.fill();
        }

        // Champagne Gold #D4AF37 Lateral Hydrofoil Wings & Wingtip Skids
        const wingGrad = ctx.createLinearGradient(-19, -4, 19, 13);
        wingGrad.addColorStop(0, '#FFF2B8');
        wingGrad.addColorStop(0.45, '#D4AF37');
        wingGrad.addColorStop(1, '#7C5E12');

        ctx.shadowColor = isTurbo ? '#D4AF37' : '#00E6FF';
        ctx.shadowBlur = isTurbo ? 16 : 10;
        ctx.fillStyle = wingGrad;
        ctx.strokeStyle = '#F6E29C';
        ctx.lineWidth = 1;

        // Left & right swept hydrofoil wings
        ctx.beginPath();
        ctx.moveTo(-4, -5);
        ctx.lineTo(-19, 6);
        ctx.lineTo(-17, 11);
        ctx.lineTo(-5, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(4, -5);
        ctx.lineTo(19, 6);
        ctx.lineTo(17, 11);
        ctx.lineTo(5, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Gold wingtip hydrofoil pods
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#D4AF37';
        ctx.fillRect(-19.5, 4, 2.6, 8);
        ctx.fillRect(16.9, 4, 2.6, 8);

        // Twin Titanium Thruster Nozzles
        ctx.fillStyle = '#172434';
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 0.9;
        ctx.fillRect(-7.8, 7.5, 4.6, 3.8);
        ctx.strokeRect(-7.8, 7.5, 4.6, 3.8);
        ctx.fillRect(3.2, 7.5, 4.6, 3.8);
        ctx.strokeRect(3.2, 7.5, 4.6, 3.8);

        // Tapered 3D Titanium/White Fuselage (left sunlit half + right shaded half)
        const fuseLeftGrad = ctx.createLinearGradient(-7, -20, 0, 10);
        fuseLeftGrad.addColorStop(0, '#FFFFFF');
        fuseLeftGrad.addColorStop(0.5, '#E2E8F0');
        fuseLeftGrad.addColorStop(1, '#64748B');
        ctx.fillStyle = fuseLeftGrad;
        ctx.beginPath();
        ctx.moveTo(0, -21);
        ctx.lineTo(-5.8, -6);
        ctx.lineTo(-7.2, 9);
        ctx.lineTo(0, 11);
        ctx.closePath();
        ctx.fill();

        const fuseRightGrad = ctx.createLinearGradient(0, -20, 7, 10);
        fuseRightGrad.addColorStop(0, '#E2E8F0');
        fuseRightGrad.addColorStop(0.55, '#475569');
        fuseRightGrad.addColorStop(1, '#172434');
        ctx.fillStyle = fuseRightGrad;
        ctx.beginPath();
        ctx.moveTo(0, -21);
        ctx.lineTo(5.8, -6);
        ctx.lineTo(7.2, 9);
        ctx.lineTo(0, 11);
        ctx.closePath();
        ctx.fill();

        // Fuselage outer chamfer stroke
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(0, -21);
        ctx.lineTo(5.8, -6);
        ctx.lineTo(7.2, 9);
        ctx.lineTo(0, 11);
        ctx.lineTo(-7.2, 9);
        ctx.lineTo(-5.8, -6);
        ctx.closePath();
        ctx.stroke();

        // Dark Cyan Glass Cockpit Canopy with Specular Reflection
        const canopyGrad = ctx.createLinearGradient(-3, -10, 3, 4);
        canopyGrad.addColorStop(0, '#0E7490');
        canopyGrad.addColorStop(0.55, '#083344');
        canopyGrad.addColorStop(1, '#0B1220');
        ctx.fillStyle = canopyGrad;
        ctx.strokeStyle = s.lockTimer > 0 ? '#10B981' : '#00E6FF';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -11.5);
        ctx.lineTo(3.4, -3);
        ctx.lineTo(2.6, 4.2);
        ctx.lineTo(0, 5.5);
        ctx.lineTo(-2.6, 4.2);
        ctx.lineTo(-3.4, -3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Specular glass highlight streak on canopy
        ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.beginPath();
        ctx.ellipse(-1.1, -5.2, 0.9, 2.7, -0.18, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        // Ultra-Readable Bottom FIFO Buffer Bar (0%..100%)
        const barY = CANVAS_H - 28;
        const barH = 18;
        ctx.fillStyle = '#09111b';
        ctx.fillRect(TRACK_LEFT, barY, TRACK_W, barH);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
        ctx.fillRect(TRACK_LEFT, barY, TRACK_W * 0.18, barH);
        ctx.fillRect(TRACK_LEFT + TRACK_W * 0.82, barY, TRACK_W * 0.18, barH);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.36)';
        ctx.fillRect(gx1, barY, gx2 - gx1, barH);

        ctx.strokeStyle = inGreenZone ? 'rgba(74, 222, 128, 0.7)' : 'rgba(248, 113, 113, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(TRACK_LEFT, barY, TRACK_W, barH);

        // Glowing FIFO Cursor Needle
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = inGreenZone ? '#22c55e' : '#ef4444';
        ctx.shadowBlur = 8;
        ctx.fillRect(boatX - 2.5, barY - 3, 5, barH + 6);
        ctx.restore();

        ctx.font = '700 9px JetBrains Mono, monospace';
        ctx.fillStyle = '#fca5a5';
        ctx.fillText('UNDER', TRACK_LEFT + 4, barY + 12);
        ctx.fillText('OVER', TRACK_RIGHT - 30, barY + 12);
        ctx.fillStyle = '#dcfce7';
        ctx.fillText(`FIFO ${Math.round(s.fifoPct)}%`, gx1 + 18, barY + 12);

        // Top canvas telemetry strip
        ctx.fillStyle = 'rgba(6, 12, 20, 0.8)';
        ctx.fillRect(8, 6, CANVAS_W - 16, 20);
        ctx.font = '700 10px JetBrains Mono, monospace';
        ctx.fillStyle = '#22d3ee';
        ctx.fillText(`TRIM ${s.trimPpm >= 0 ? '+' : ''}${s.trimPpm.toFixed(1)}`, 14, 19);
        ctx.fillStyle = '#a5f3fc';
        ctx.fillText(`EST ${s.estimPpm >= 0 ? '+' : ''}${s.estimPpm.toFixed(1)}`, 146, 19);
        ctx.fillStyle = Math.abs(errPpm) < 4.5 ? '#4ade80' : '#fbbf24';
        ctx.fillText(`ERR ${errPpm >= 0 ? '+' : ''}${errPpm.toFixed(1)} ppm`, 258, 19);

        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        const errPpm = s.trueDriftPpm - s.trimPpm;
        setHud({
          score: s.score,
          levelIdx: s.levelIdx,
          levelSyncs: s.levelSyncs,
          fifoPct: Math.round(s.fifoPct),
          trimPpm: Math.round(s.trimPpm * 10) / 10,
          estimPpm: Math.round(s.estimPpm * 10) / 10,
          errPpm: Math.round(errPpm * 10) / 10,
          locked: s.lockTimer > 0,
          lockTimer: Math.ceil(s.lockTimer),
          turboTimer: Math.ceil(s.turboTimer),
          magnetTimer: Math.ceil(s.magnetTimer),
          shields: s.shields,
          feedbackMsg: s.feedbackMsg,
          feedbackTone: s.feedbackTone,
        });
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [spawnBurst]);

  const currentLvl = LEVELS[hud.levelIdx];
  const fifoInZone = hud.fifoPct >= 35 && hud.fifoPct <= 65;
  const levelProgressPct = clamp((hud.levelSyncs / currentLvl.targetSyncs) * 100, 0, 100);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 10 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">ASRC Surfer Arcade</h3>
            <p className="panel-subtitle">Naviga il fiume DSP tra Turbo Clock, Magnet, Shield e Jitter Spike.</p>
          </div>
          <div className="row">
            <button
              type="button"
              className={`btn ${audioActive ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setLocalAudioOn((prev) => !prev)}
              aria-pressed={audioActive}
              aria-label="Attiva o disattiva audio"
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

        {/* Sample-Rate Level Badge + Progress */}
        <div className="stack" style={{ gap: 5 }}>
          <div className="row-between">
            <span className="badge badge-cyan mono" style={{ fontSize: '0.74rem' }}>
              <Waves size={13} />
              <span>
                LV {currentLvl.level}/{LEVELS.length} · {currentLvl.rateLabel}
              </span>
            </span>
            <span className="mono muted" style={{ fontSize: '0.72rem' }}>
              {hud.levelSyncs}/{currentLvl.targetSyncs} SYNC
            </span>
          </div>
          <div className="progress-bar" style={{ height: 6 }}>
            <div
              className="progress-bar-fill"
              style={{
                width: `${levelProgressPct}%`,
                background: 'linear-gradient(90deg, #22d3ee, #4ade80)',
              }}
            />
          </div>
        </div>

        {/* Active Power-Up Pills */}
        {(hud.turboTimer > 0 || hud.magnetTimer > 0 || hud.shields > 0 || hud.locked) && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {hud.turboTimer > 0 && (
              <span className="badge badge-amber mono" style={{ fontSize: '0.72rem' }}>
                <Zap size={12} />
                <span>TURBO 2× ({hud.turboTimer}s)</span>
              </span>
            )}
            {hud.magnetTimer > 0 && (
              <span className="badge badge-cyan mono" style={{ fontSize: '0.72rem' }}>
                <span>🧲 MAGNET ({hud.magnetTimer}s)</span>
              </span>
            )}
            {hud.shields > 0 && (
              <span className="badge badge-success mono" style={{ fontSize: '0.72rem' }}>
                <Shield size={12} />
                <span>SHIELD ×{hud.shields}</span>
              </span>
            )}
            {hud.locked && (
              <span className="badge badge-success mono" style={{ fontSize: '0.72rem' }}>
                LOCK ({hud.lockTimer}s)
              </span>
            )}
          </div>
        )}

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span>
            FIFO{' '}
            <strong style={{ color: fifoInZone ? 'var(--success)' : 'var(--danger)' }}>
              {hud.fifoPct}%
            </strong>
          </span>
          <span>
            |ERR|{' '}
            <strong
              style={{
                color: Math.abs(hud.errPpm) < 4.5 ? 'var(--success)' : 'var(--amber-bright)',
              }}
            >
              {Math.abs(hud.errPpm).toFixed(1)} ppm
            </strong>
          </span>
        </div>

        <div
          className="game-canvas-box"
          style={{
            position: 'relative',
            borderColor: 'rgba(212, 175, 55, 0.58)',
            background: 'linear-gradient(145deg, #172434, #0B1220)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W * DPR}
            height={CANVAS_H * DPR}
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
          />

          {levelModal && (
            <div
              style={{
                position: 'absolute',
                inset: 8,
                borderRadius: 10,
                background: 'rgba(4, 9, 20, 0.9)',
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
              <div className="row" style={{ color: '#4ade80', fontWeight: 800, fontSize: '1.02rem' }}>
                {levelModal.isVictory ? <Trophy size={20} /> : <Sparkles size={20} />}
                <span>
                  {levelModal.isVictory
                    ? '192 kHz MASTERED!'
                    : `LV ${levelModal.completedLevel}/4 (${LEVELS[levelModal.completedLevel - 1].name}) COMPLETATO!`}
                </span>
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                SCORE {hud.score} PT · PROSSIMO SAMPLE RATE PRONTO
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNextLevel}
                style={{ minHeight: 44, padding: '8px 18px', fontWeight: 700 }}
              >
                <span>
                  {levelModal.isVictory
                    ? 'NUOVA CORSA 44.1→192 kHz'
                    : `PASSA A ${LEVELS[levelModal.completedLevel].name}`}
                </span>
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </div>

        <div
          className="action-hint-box"
          style={{
            borderColor:
              hud.feedbackTone === 'green'
                ? 'rgba(34, 197, 94, 0.45)'
                : hud.feedbackTone === 'danger'
                  ? 'rgba(239, 68, 68, 0.55)'
                  : hud.feedbackTone === 'amber'
                    ? 'rgba(245, 158, 11, 0.45)'
                    : 'rgba(34, 211, 238, 0.3)',
          }}
        >
          {hud.feedbackMsg}
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="ESTIM"
          toneA="cyan"
          labelB="LOCK"
          toneB="green"
          onChange={handleJoypadChange}
          onPressA={handlePressEstim}
          onPressB={handlePressLock}
        />
      </div>
    </div>
  );
}
