import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Radio,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';
import { isGlobalAudioMuted, subscribeGlobalAudioMuted } from '../../utils/audioSettings';

type WaveSourceKind = 'voice' | 'noise' | 'engine' | 'boss';

interface LevelDef {
  level: number;
  title: string;
  subtitle: string;
  targetResolved: number;
  spawnIntervalSec: number;
  baseSpeed: number;
  oppositePairs: boolean;
  orbiting: boolean;
  carCabinNoise: boolean;
  isBoss: boolean;
}

interface IncomingWave {
  id: number;
  kind: WaveSourceKind;
  angle: number;
  angVel: number;
  dist: number;
  speed: number;
  hp: number;
  maxHp: number;
  resolved: boolean;
}

interface NullPulse {
  angle: number;
  dist: number;
  life: number;
  maxLife: number;
}

interface CancelParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface FloatingTag {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const LEVELS: readonly LevelDef[] = [
  {
    level: 1,
    title: 'Studio',
    subtitle: 'Cattura VOX (cyan) nel lobo e cancella EMI (rosso) con NULL.',
    targetResolved: 6,
    spawnIntervalSec: 1.55,
    baseSpeed: 36,
    oppositePairs: false,
    orbiting: false,
    carCabinNoise: false,
    isBoss: false,
  },
  {
    level: 2,
    title: 'Disturbi Opposti',
    subtitle: 'Coppie EMI contrapposte a 180°: ruota rapido e colpisci!',
    targetResolved: 8,
    spawnIntervalSec: 1.8,
    baseSpeed: 38,
    oppositePairs: true,
    orbiting: false,
    carCabinNoise: false,
    isBoss: false,
  },
  {
    level: 3,
    title: 'Sorgenti Orbitanti',
    subtitle: 'Le onde orbitano mentre avanzano: anticipa la traiettoria!',
    targetResolved: 9,
    spawnIntervalSec: 1.4,
    baseSpeed: 35,
    oppositePairs: false,
    orbiting: true,
    carCabinNoise: false,
    isBoss: false,
  },
  {
    level: 4,
    title: 'Abitacolo Auto',
    subtitle: 'Rumore motore costante (ENG) + interferenze stradali!',
    targetResolved: 10,
    spawnIntervalSec: 1.35,
    baseSpeed: 42,
    oppositePairs: false,
    orbiting: true,
    carCabinNoise: true,
    isBoss: false,
  },
  {
    level: 5,
    title: 'Siren Boss',
    subtitle: 'Onda rossa gigante multi-colpo: colpiscila ripetutamente con NULL!',
    targetResolved: 1,
    spawnIntervalSec: 2.1,
    baseSpeed: 40,
    oppositePairs: false,
    orbiting: true,
    carCabinNoise: false,
    isBoss: true,
  },
];

const CANVAS_W = 380;
const CANVAS_H = 312;
const DPR = 2;
const CX = CANVAS_W / 2;
const CY = CANVAS_H / 2;
const ARRAY_RADIUS = 23;
const MAX_DIST = 158;
const BOSS_MAX_HP = 7;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function BeamformerDefenderGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const synthRef = useRef<ChiptuneSynth | null>(null);
  const draggingRef = useRef<boolean>(false);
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
    levelProgress: 0,
    integrity: 5,
    voicesCaptured: 0,
    noisesNulled: 0,
    beamAngle: -Math.PI / 2,
    sweepAngle: 0,
    wideMode: false,
    gameOver: false,
    pausedForModal: false,
    spawnTimer: 0.7,
    engineTimer: 2.2,
    nextId: 1,
    waves: [] as IncomingWave[],
    pulses: [] as NullPulse[],
    particles: [] as CancelParticle[],
    tags: [] as FloatingTag[],
    totalTime: 0,
    bossHp: BOSS_MAX_HP,
  });

  const [hud, setHud] = useState({
    score: 0,
    levelIdx: 0,
    levelProgress: 0,
    integrity: 5,
    voicesCaptured: 0,
    noisesNulled: 0,
    wideMode: false,
    angleDeg: 270,
    gameOver: false,
    bossHp: BOSS_MAX_HP,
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

  const spawnCancelExplosion = useCallback((x: number, y: number, color: string, count = 16) => {
    const s = simRef.current;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 45 + Math.random() * 110;
      s.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.2,
        color,
        size: 2 + Math.random() * 2.2,
      });
    }
  }, []);

  const startLevel = useCallback((lvlIdx: number, resetAll: boolean) => {
    const s = simRef.current;
    const lvl = LEVELS[lvlIdx];
    if (resetAll) {
      s.score = 0;
      s.integrity = 5;
      s.voicesCaptured = 0;
      s.noisesNulled = 0;
      s.beamAngle = -Math.PI / 2;
      s.wideMode = false;
    } else {
      s.integrity = Math.min(5, s.integrity + 1);
    }

    s.levelIdx = lvlIdx;
    s.levelProgress = 0;
    s.gameOver = false;
    s.pausedForModal = false;
    s.spawnTimer = 0.65;
    s.engineTimer = 1.6;
    s.waves = [];
    s.pulses = [];
    s.particles = [];
    s.tags = [];
    s.bossHp = BOSS_MAX_HP;

    if (lvl.isBoss) {
      s.waves.push({
        id: s.nextId,
        kind: 'boss',
        angle: -Math.PI / 2,
        angVel: 0.48,
        dist: 132,
        speed: 8.5,
        hp: BOSS_MAX_HP,
        maxHp: BOSS_MAX_HP,
        resolved: false,
      });
      s.nextId += 1;
    }

    setLevelModal(null);
  }, []);

  const resetGame = useCallback(() => {
    startLevel(0, true);
    synthRef.current?.playBlip(false);
  }, [startLevel]);

  const handleNextLevel = useCallback(() => {
    if (!levelModal) return;
    if (levelModal.isVictory) {
      startLevel(0, true);
    } else {
      startLevel(levelModal.completedLevel, false);
    }
    synthRef.current?.playBlip(true);
  }, [levelModal, startLevel]);

  const completeCurrentLevel = useCallback(() => {
    const s = simRef.current;
    s.pausedForModal = true;
    s.waves = [];
    s.score += 200 + s.levelIdx * 80;
    synthRef.current?.playLevelUp();
    setLevelModal({
      completedLevel: s.levelIdx + 1,
      isVictory: s.levelIdx + 1 >= LEVELS.length,
    });
  }, []);

  const handlePressNull = useCallback(() => {
    const s = simRef.current;
    if (s.gameOver || s.pausedForModal) return;
    s.pulses.push({ angle: s.beamAngle, dist: 26, life: 0.38, maxLife: 0.38 });
    synthRef.current?.playShoot();

    const halfCone = s.wideMode ? 0.56 : 0.38;
    let hitAny = false;

    for (const w of s.waves) {
      if (w.resolved || w.kind === 'voice') continue;
      const diff = Math.abs(normalizeAngleDiff(w.angle, s.beamAngle));
      const hitThreshold = w.kind === 'boss' ? halfCone + 0.14 : halfCone;

      if (diff <= hitThreshold) {
        hitAny = true;
        const wx = CX + Math.cos(w.angle) * w.dist;
        const wy = CY + Math.sin(w.angle) * w.dist;

        if (w.kind === 'boss') {
          w.hp -= 1;
          s.bossHp = Math.max(0, w.hp);
          w.dist = Math.min(MAX_DIST - 16, w.dist + 18);
          w.angVel = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.35);
          s.score += 180;
          s.noisesNulled += 1;
          spawnCancelExplosion(wx, wy, '#fb7185', 22);
          s.tags.push({ x: wx, y: wy - 10, text: 'SIREN HIT -1 HP', color: '#fbbf24', life: 0.85 });
          synthRef.current?.playPoint();

          if (w.hp <= 0) {
            w.resolved = true;
            s.levelProgress = 1;
            spawnCancelExplosion(wx, wy, '#22d3ee', 36);
            completeCurrentLevel();
            return;
          }
        } else {
          w.resolved = true;
          s.noisesNulled += 1;
          s.levelProgress += 1;
          const pts = w.kind === 'engine' ? 180 : 150;
          s.score += pts;
          spawnCancelExplosion(wx, wy, w.kind === 'engine' ? '#fb923c' : '#fbbf24', 16);
          s.tags.push({
            x: wx,
            y: wy,
            text: w.kind === 'engine' ? 'ENG NULL +180' : 'NULL +150',
            color: '#fbbf24',
            life: 0.9,
          });
          synthRef.current?.playPoint();
        }
      }
    }

    if (!hitAny) {
      s.tags.push({
        x: CX + Math.cos(s.beamAngle) * 76,
        y: CY + Math.sin(s.beamAngle) * 76,
        text: 'NULL PULSE',
        color: '#94a3b8',
        life: 0.5,
      });
    } else {
      const lvl = LEVELS[s.levelIdx];
      if (!lvl.isBoss && s.levelProgress >= lvl.targetResolved) {
        completeCurrentLevel();
      }
    }
  }, [completeCurrentLevel, spawnCancelExplosion]);

  const handlePressWide = useCallback(() => {
    const s = simRef.current;
    if (s.gameOver || s.pausedForModal) return;
    s.wideMode = !s.wideMode;
    synthRef.current?.playBlip(s.wideMode);
  }, []);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
  }, []);

  const aimFromPointer = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((clientY - rect.top) / rect.height) * CANVAS_H;
    simRef.current.beamAngle = Math.atan2(y - CY, x - CX);
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const s = simRef.current;
      const joy = joypadRef.current;
      const lvl = LEVELS[s.levelIdx];

      s.totalTime += dt;
      s.sweepAngle = (s.sweepAngle + dt * 1.45) % (Math.PI * 2);

      if (!s.gameOver && !s.pausedForModal) {
        const rotSpeed = s.wideMode ? 2.75 : 3.65;
        if (Math.abs(joy.x) > 0.05) {
          s.beamAngle += joy.x * rotSpeed * dt;
        }

        // Spawn level-specific incoming wavefronts
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = lvl.spawnIntervalSec * (0.85 + Math.random() * 0.3);

          if (lvl.oppositePairs && Math.random() < 0.6) {
            const ang = Math.random() * Math.PI * 2;
            s.waves.push(
              {
                id: s.nextId,
                kind: 'noise',
                angle: ang,
                angVel: 0,
                dist: MAX_DIST,
                speed: lvl.baseSpeed + Math.random() * 10,
                hp: 1,
                maxHp: 1,
                resolved: false,
              },
              {
                id: s.nextId + 1,
                kind: 'noise',
                angle: ang + Math.PI,
                angVel: 0,
                dist: MAX_DIST,
                speed: lvl.baseSpeed + Math.random() * 10,
                hp: 1,
                maxHp: 1,
                resolved: false,
              },
            );
            s.nextId += 2;
          } else {
            const kind: WaveSourceKind = lvl.isBoss
              ? Math.random() < 0.45
                ? 'voice'
                : 'noise'
              : Math.random() < 0.46
                ? 'voice'
                : 'noise';
            const angVel =
              lvl.orbiting && kind !== 'voice'
                ? (Math.random() < 0.5 ? -1 : 1) * (0.42 + Math.random() * 0.35)
                : 0;
            s.waves.push({
              id: s.nextId,
              kind,
              angle: Math.random() * Math.PI * 2,
              angVel,
              dist: MAX_DIST,
              speed: lvl.baseSpeed + Math.random() * 12,
              hp: 1,
              maxHp: 1,
              resolved: false,
            });
            s.nextId += 1;
          }
        }

        // Lv.4 Abitacolo Auto: persistent engine rumble emitters from front/rear
        if (lvl.carCabinNoise) {
          s.engineTimer -= dt;
          if (s.engineTimer <= 0) {
            s.engineTimer = 2.6;
            const engineAngle = Math.random() < 0.5 ? -Math.PI / 2 : Math.PI / 2;
            s.waves.push({
              id: s.nextId,
              kind: 'engine',
              angle: engineAngle + (Math.random() - 0.5) * 0.35,
              angVel: 0,
              dist: MAX_DIST,
              speed: 44,
              hp: 1,
              maxHp: 1,
              resolved: false,
            });
            s.nextId += 1;
          }
        }

        const captureHalfAngle = s.wideMode ? 0.6 : 0.38;
        for (const w of s.waves) {
          if (w.resolved) continue;
          w.angle += w.angVel * dt;
          w.dist -= w.speed * dt;

          if (w.dist <= ARRAY_RADIUS + (w.kind === 'boss' ? 16 : 8)) {
            if (w.kind === 'boss') {
              // Boss slams array, loses distance back out, costs 1 integrity
              w.dist = 112;
              s.integrity -= 1;
              const px = CX + Math.cos(w.angle) * (ARRAY_RADIUS + 18);
              const py = CY + Math.sin(w.angle) * (ARRAY_RADIUS + 18);
              s.tags.push({ x: px, y: py, text: 'SIREN IMPACT!', color: '#ef4444', life: 1.0 });
              synthRef.current?.playHit();
              if (s.integrity <= 0) {
                s.integrity = 0;
                s.gameOver = true;
              }
              continue;
            }

            w.resolved = true;
            const diff = Math.abs(normalizeAngleDiff(w.angle, s.beamAngle));
            const px = CX + Math.cos(w.angle) * (ARRAY_RADIUS + 14);
            const py = CY + Math.sin(w.angle) * (ARRAY_RADIUS + 14);

            if (w.kind === 'voice') {
              if (diff <= captureHalfAngle) {
                s.voicesCaptured += 1;
                s.levelProgress += 1;
                s.score += 110;
                s.tags.push({ x: px, y: py, text: 'VOX +110', color: '#22d3ee', life: 0.9 });
                spawnCancelExplosion(px, py, '#22d3ee', 10);
                synthRef.current?.playPoint();

                if (!lvl.isBoss && s.levelProgress >= lvl.targetResolved) {
                  completeCurrentLevel();
                  break;
                }
              } else {
                s.tags.push({ x: px, y: py, text: 'OFF-AXIS', color: '#64748b', life: 0.65 });
              }
            } else {
              s.integrity -= 1;
              s.tags.push({
                x: px,
                y: py,
                text: w.kind === 'engine' ? 'ENGINE NOISE!' : 'EMI HIT!',
                color: '#ef4444',
                life: 1.0,
              });
              spawnCancelExplosion(px, py, '#ef4444', 14);
              synthRef.current?.playHit();
              if (s.integrity <= 0) {
                s.integrity = 0;
                s.gameOver = true;
              }
            }
          }
        }
        s.waves = s.waves.filter((w) => !w.resolved);
      }

      // Advance pulses, particles & floating tags
      for (const p of s.pulses) {
        p.dist += 330 * dt;
        p.life -= dt;
      }
      s.pulses = s.pulses.filter((p) => p.life > 0);

      for (const pt of s.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.life += dt;
      }
      s.particles = s.particles.filter((pt) => pt.life < pt.maxLife);

      for (const t of s.tags) {
        t.y -= 18 * dt;
        t.life -= dt;
      }
      s.tags = s.tags.filter((t) => t.life > 0);

      // Render High-Tech Phosphor Sonar Radar Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // High-Tech Optical Smoked Glass Radar Backdrop
        const bgGrad = ctx.createRadialGradient(CX, CY, 14, CX, CY, 192);
        bgGrad.addColorStop(0, '#172434');
        bgGrad.addColorStop(0.58, '#0B1220');
        bgGrad.addColorStop(1, '#060A13');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Graduated distance rings + degree ticks
        for (const [idx, r] of [42, 78, 114, 150].entries()) {
          ctx.strokeStyle = idx === 3 ? 'rgba(34, 211, 238, 0.28)' : 'rgba(16, 185, 129, 0.18)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(CX, CY, r, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Degree ticks every 30 deg
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
        for (let d = 0; d < 12; d += 1) {
          const ang = (d * Math.PI) / 6;
          const rIn = d % 3 === 0 ? 140 : 145;
          ctx.beginPath();
          ctx.moveTo(CX + Math.cos(ang) * rIn, CY + Math.sin(ang) * rIn);
          ctx.lineTo(CX + Math.cos(ang) * 152, CY + Math.sin(ang) * 152);
          ctx.stroke();
        }

        // Crosshairs
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.18)';
        ctx.beginPath();
        ctx.moveTo(CX - 152, CY);
        ctx.lineTo(CX + 152, CY);
        ctx.moveTo(CX, CY - 152);
        ctx.lineTo(CX, CY + 152);
        ctx.stroke();

        // Phosphor Rotating Radar Sweep Wedge with Afterglow Trail
        ctx.save();
        for (let seg = 0; seg < 10; seg += 1) {
          const a0 = s.sweepAngle - seg * 0.065;
          const a1 = a0 - 0.068;
          ctx.beginPath();
          ctx.moveTo(CX, CY);
          ctx.arc(CX, CY, 150, a1, a0);
          ctx.closePath();
          ctx.fillStyle = `rgba(34, 197, 94, ${0.14 * (1 - seg / 10)})`;
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.lineTo(CX + Math.cos(s.sweepAngle) * 150, CY + Math.sin(s.sweepAngle) * 150);
        ctx.stroke();
        ctx.restore();

        // Lv.4 Abitacolo Auto engine background hum indicator
        if (lvl.carCabinNoise) {
          ctx.save();
          ctx.font = '700 8px JetBrains Mono, monospace';
          ctx.fillStyle = 'rgba(251, 146, 60, 0.65)';
          ctx.textAlign = 'center';
          ctx.fillText('CABIN ENGINE RUMBLE ZONE', CX, 14);
          ctx.restore();
        }

        // Volumetric Cyan #00E6FF Acoustic Dome & Polar Beamforming Lobe
        ctx.save();
        ctx.translate(CX, CY);
        ctx.rotate(s.beamAngle);
        const lobeLen = s.wideMode ? 118 : 144;
        const lobeSpread = s.wideMode ? 0.58 : 0.36;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let a = -Math.PI; a <= Math.PI; a += 0.07) {
          const cosDiff = Math.max(0, Math.cos(a));
          const power = Math.pow(cosDiff, s.wideMode ? 1.6 : 3.5);
          const rad = 16 + lobeLen * power;
          ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();

        const lobeGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, lobeLen);
        lobeGrad.addColorStop(0, 'rgba(0, 230, 255, 0.46)');
        lobeGrad.addColorStop(0.55, 'rgba(0, 230, 255, 0.2)');
        lobeGrad.addColorStop(1, 'rgba(0, 230, 255, 0.03)');
        ctx.fillStyle = lobeGrad;
        ctx.fill();

        ctx.shadowColor = '#00E6FF';
        ctx.shadowBlur = 14;
        ctx.strokeStyle = 'rgba(0, 230, 255, 0.9)';
        ctx.lineWidth = 1.9;
        ctx.stroke();

        // Acoustic dome outer arc cap
        ctx.beginPath();
        ctx.arc(0, 0, lobeLen * 0.92, -lobeSpread * 0.6, lobeSpread * 0.6);
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.52)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Aim cone guide lines
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(0, 230, 255, 0.32)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(lobeSpread) * 150, Math.sin(lobeSpread) * 150);
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(-lobeSpread) * 150, Math.sin(-lobeSpread) * 150);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Anti-phase NULL pulses
        for (const p of s.pulses) {
          const arcSpan = s.wideMode ? 0.54 : 0.36;
          ctx.save();
          ctx.beginPath();
          ctx.arc(CX, CY, p.dist, p.angle - arcSpan, p.angle + arcSpan);
          ctx.strokeStyle = `rgba(251, 191, 36, ${clamp(p.life / p.maxLife, 0, 1)})`;
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 12;
          ctx.lineWidth = 4.5;
          ctx.stroke();
          ctx.restore();
        }

        // Incoming waves (VOX, EMI, ENG, BOSS)
        for (const w of s.waves) {
          const wx = CX + Math.cos(w.angle) * w.dist;
          const wy = CY + Math.sin(w.angle) * w.dist;

          if (w.kind === 'boss') {
            // Giant multi-hit Red Siren Boss Wavefront + HP Bar
            const pulse = 1 + Math.sin(s.totalTime * 8) * 0.12;
            ctx.save();
            ctx.beginPath();
            ctx.arc(CX, CY, w.dist, w.angle - 0.38, w.angle + 0.38);
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.92)';
            ctx.shadowColor = '#ef4444';
            ctx.shadowBlur = 18;
            ctx.lineWidth = 6 * pulse;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(wx, wy, 14 * pulse, 0, Math.PI * 2);
            ctx.fillStyle = '#dc2626';
            ctx.fill();
            ctx.strokeStyle = '#fecdd3';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.font = '800 8px JetBrains Mono, monospace';
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.fillText('SIREN', wx, wy + 3);

            // Boss HP Bar right above boss node
            const bw = 38;
            const bh = 5;
            ctx.fillStyle = '#090d16';
            ctx.fillRect(wx - bw / 2, wy - 23, bw, bh);
            ctx.fillStyle = '#f43f5e';
            ctx.fillRect(wx - bw / 2, wy - 23, (w.hp / w.maxHp) * bw, bh);
            ctx.strokeStyle = '#fecdd3';
            ctx.lineWidth = 1;
            ctx.strokeRect(wx - bw / 2, wy - 23, bw, bh);
            ctx.restore();
            continue;
          }

          const isVoice = w.kind === 'voice';
          const isEngine = w.kind === 'engine';

          ctx.save();
          ctx.beginPath();
          ctx.arc(CX, CY, w.dist, w.angle - 0.16, w.angle + 0.16);
          ctx.strokeStyle = isVoice
            ? 'rgba(34, 211, 238, 0.8)'
            : isEngine
              ? 'rgba(251, 146, 60, 0.9)'
              : 'rgba(239, 68, 68, 0.88)';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(wx, wy, 9, 0, Math.PI * 2);
          ctx.fillStyle = isVoice ? '#0891b2' : isEngine ? '#ea580c' : '#dc2626';
          ctx.shadowColor = ctx.fillStyle;
          ctx.shadowBlur = 10;
          ctx.fill();
          ctx.strokeStyle = isVoice ? '#a5f3fc' : isEngine ? '#fed7aa' : '#fca5a5';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.shadowBlur = 0;
          ctx.font = '700 7.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(isVoice ? 'VOX' : isEngine ? 'ENG' : 'EMI', wx, wy + 2.5);
          ctx.restore();
        }

        // Phase cancellation explosion particles
        for (const pt of s.particles) {
          const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = pt.color;
          ctx.shadowColor = pt.color;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Central Brushed Titanium Hardware Module + 4 Champagne Gold #D4AF37 Mic Capsules + Acoustic Dome
        ctx.save();
        // Translucent cyan acoustic dome halo
        const domeGrad = ctx.createRadialGradient(CX - 5, CY - 5, 4, CX, CY, ARRAY_RADIUS + 8);
        domeGrad.addColorStop(0, 'rgba(0, 230, 255, 0.28)');
        domeGrad.addColorStop(0.7, 'rgba(0, 230, 255, 0.1)');
        domeGrad.addColorStop(1, 'rgba(0, 230, 255, 0)');
        ctx.fillStyle = domeGrad;
        ctx.beginPath();
        ctx.arc(CX, CY, ARRAY_RADIUS + 8, 0, Math.PI * 2);
        ctx.fill();

        // Brushed titanium circular chassis plate
        const plateGrad = ctx.createLinearGradient(
          CX - ARRAY_RADIUS,
          CY - ARRAY_RADIUS,
          CX + ARRAY_RADIUS,
          CY + ARRAY_RADIUS,
        );
        plateGrad.addColorStop(0, '#33465C');
        plateGrad.addColorStop(0.45, '#172434');
        plateGrad.addColorStop(1, '#0B1220');
        ctx.beginPath();
        ctx.arc(CX, CY, ARRAY_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = plateGrad;
        ctx.fill();
        ctx.strokeStyle = '#00E6FF';
        ctx.shadowColor = '#00E6FF';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Inner gold trim ring
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(CX, CY, ARRAY_RADIUS - 3, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.62)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 4 Champagne Gold #D4AF37 Microphone Capsules
        for (let m = 0; m < 4; m += 1) {
          const ma = (m * Math.PI) / 2 + Math.PI / 4;
          const mx = CX + Math.cos(ma) * 11.5;
          const my = CY + Math.sin(ma) * 11.5;

          const micGrad = ctx.createRadialGradient(mx - 1.5, my - 1.5, 0.5, mx, my, 4.6);
          micGrad.addColorStop(0, '#FFF2B8');
          micGrad.addColorStop(0.55, '#D4AF37');
          micGrad.addColorStop(1, '#6D5210');

          ctx.beginPath();
          ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = micGrad;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 242, 184, 0.7)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }

        // Center optical cyan status LED
        ctx.beginPath();
        ctx.arc(CX, CY, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = '#00E6FF';
        ctx.fill();
        ctx.restore();

        // Floating tags
        for (const t of s.tags) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, t.life * 1.4);
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.fillStyle = t.color;
          ctx.textAlign = 'center';
          ctx.fillText(t.text, t.x, t.y);
          ctx.restore();
        }

        if (s.gameOver) {
          ctx.fillStyle = 'rgba(4, 8, 16, 0.86)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 18px Inter, sans-serif';
          ctx.fillStyle = '#fca5a5';
          ctx.fillText('ARRAY SATURATED', CX, CY - 12);
          ctx.font = '700 13px JetBrains Mono, monospace';
          ctx.fillStyle = '#22d3ee';
          ctx.fillText(`SCORE: ${s.score} · LV ${s.levelIdx + 1}/5`, CX, CY + 14);
        }

        ctx.textAlign = 'left';
        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        const deg = Math.round((((s.beamAngle * 180) / Math.PI) % 360 + 360) % 360);
        setHud({
          score: s.score,
          levelIdx: s.levelIdx,
          levelProgress: s.levelProgress,
          integrity: s.integrity,
          voicesCaptured: s.voicesCaptured,
          noisesNulled: s.noisesNulled,
          wideMode: s.wideMode,
          angleDeg: deg,
          gameOver: s.gameOver,
          bossHp: s.bossHp,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [completeCurrentLevel, spawnCancelExplosion]);

  const currentLvl = LEVELS[hud.levelIdx];
  const progressPct = currentLvl.isBoss
    ? clamp(((BOSS_MAX_HP - hud.bossHp) / BOSS_MAX_HP) * 100, 0, 100)
    : clamp((hud.levelProgress / currentLvl.targetResolved) * 100, 0, 100);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 10 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">Beamformer Defender</h3>
            <p className="panel-subtitle">{currentLvl.subtitle}</p>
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
              onClick={resetGame}
              aria-label="Reset"
              style={{ minHeight: 40 }}
            >
              <RotateCcw size={17} />
            </button>
          </div>
        </div>

        {/* Level Badge + Progress / Boss HP Bar */}
        <div className="stack" style={{ gap: 5 }}>
          <div className="row-between">
            <span className="badge badge-cyan mono" style={{ fontSize: '0.74rem' }}>
              <Radio size={13} />
              <span>
                LV {currentLvl.level}/{LEVELS.length} · {currentLvl.title}
              </span>
            </span>
            <span className="mono" style={{ fontSize: '0.72rem', color: currentLvl.isBoss ? '#fb7185' : '#94a3b8' }}>
              {currentLvl.isBoss
                ? `BOSS HP ${hud.bossHp}/${BOSS_MAX_HP}`
                : `${hud.levelProgress}/${currentLvl.targetResolved} TARGET`}
            </span>
          </div>
          <div className="progress-bar" style={{ height: 6 }}>
            <div
              className="progress-bar-fill"
              style={{
                width: `${currentLvl.isBoss ? (hud.bossHp / BOSS_MAX_HP) * 100 : progressPct}%`,
                background: currentLvl.isBoss
                  ? 'linear-gradient(90deg, #ef4444, #f43f5e)'
                  : 'linear-gradient(90deg, #22d3ee, #4ade80)',
              }}
            />
          </div>
        </div>

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span>
            {hud.angleDeg}° ·{' '}
            <strong style={{ color: hud.wideMode ? 'var(--amber-bright)' : '#67e8f9' }}>
              {hud.wideMode ? 'WIDE' : 'NARROW'}
            </strong>
          </span>
          <span>
            ARRAY{' '}
            <strong style={{ color: hud.integrity > 2 ? 'var(--success)' : 'var(--danger)' }}>
              {'●'.repeat(hud.integrity)}
              {'○'.repeat(5 - hud.integrity)}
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
            onPointerDown={(e) => {
              if (simRef.current.gameOver || simRef.current.pausedForModal) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              draggingRef.current = true;
              aimFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              aimFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
          />

          {hud.gameOver && (
            <div
              style={{
                position: 'absolute',
                inset: 8,
                borderRadius: 10,
                background: 'rgba(4, 8, 16, 0.88)',
                border: '1.5px solid rgba(239, 68, 68, 0.7)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: 14,
                textAlign: 'center',
              }}
            >
              <div className="row" style={{ color: '#fca5a5', fontWeight: 800, fontSize: '1.05rem' }}>
                <ShieldAlert size={20} />
                <span>ARRAY SATURATO!</span>
              </div>
              <div className="mono" style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                SCORE {hud.score} PT · LIVELLO {currentLvl.level}/5
              </div>
              <button
                type="button"
                className="btn btn-danger"
                onClick={resetGame}
                style={{ minHeight: 44, padding: '8px 18px', fontWeight: 700 }}
              >
                <RotateCcw size={16} />
                <span>RIPROVA</span>
              </button>
            </div>
          )}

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
              <div className="row" style={{ color: '#4ade80', fontWeight: 800, fontSize: '1.05rem' }}>
                {levelModal.isVictory ? <Trophy size={20} /> : <Sparkles size={20} />}
                <span>
                  {levelModal.isVictory
                    ? 'SIREN BOSS ANNULLATA!'
                    : `LIVELLO ${levelModal.completedLevel}/5 COMPLETATO!`}
                </span>
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                SCORE {hud.score} PT · VOX {hud.voicesCaptured} · NULL {hud.noisesNulled}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNextLevel}
                style={{ minHeight: 44, padding: '8px 18px', fontWeight: 700 }}
              >
                <span>
                  {levelModal.isVictory ? 'NUOVA DIFESA' : `LIVELLO ${levelModal.completedLevel + 1}`}
                </span>
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </div>

        <div className="action-hint-box">
          Ruota il lobo con ← → (o trascina sul radar): cattura <strong>VOX (cyan)</strong> e
          distruggi <strong>EMI / SIREN (rosso)</strong> con <strong>NULL</strong>!
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="NULL"
          toneA="amber"
          labelB="WIDE"
          toneB="cyan"
          onChange={handleJoypadChange}
          onPressA={handlePressNull}
          onPressB={handlePressWide}
        />
      </div>
    </div>
  );
}
