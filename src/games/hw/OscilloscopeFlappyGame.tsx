import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Music, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

type GamePhase = 'ready' | 'playing' | 'clipped';

interface GainStage {
  stage: number;
  label: string;
  gainDb: string;
  minScore: number;
  phosphor: string;
  glow: string;
  railColor: string;
  bgTint: string;
  speed: number;
  gap: number;
}

const GAIN_STAGES: readonly GainStage[] = [
  {
    stage: 1,
    label: 'STAGE 1 · CYAN',
    gainDb: '+6dB',
    minScore: 0,
    phosphor: '#00E6FF',
    glow: 'rgba(0, 230, 255, 0.82)',
    railColor: '#D4AF37',
    bgTint: 'rgba(0, 230, 255, 0.05)',
    speed: 112,
    gap: 112,
  },
  {
    stage: 2,
    label: 'STAGE 2 · EMERALD',
    gainDb: '+12dB',
    minScore: 5,
    phosphor: '#10B981',
    glow: 'rgba(16, 185, 129, 0.8)',
    railColor: '#D4AF37',
    bgTint: 'rgba(16, 185, 129, 0.06)',
    speed: 126,
    gap: 106,
  },
  {
    stage: 3,
    label: 'STAGE 3 · GOLD',
    gainDb: '+18dB',
    minScore: 10,
    phosphor: '#F6E29C',
    glow: 'rgba(212, 175, 55, 0.82)',
    railColor: '#D4AF37',
    bgTint: 'rgba(212, 175, 55, 0.07)',
    speed: 140,
    gap: 100,
  },
  {
    stage: 4,
    label: 'STAGE 4 · OPTICAL',
    gainDb: '+24dB',
    minScore: 16,
    phosphor: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.82)',
    railColor: '#D4AF37',
    bgTint: 'rgba(0, 230, 255, 0.08)',
    speed: 152,
    gap: 95,
  },
  {
    stage: 5,
    label: 'STAGE 5 · MASTER',
    gainDb: 'MASTER',
    minScore: 23,
    phosphor: '#00E6FF',
    glow: 'rgba(0, 230, 255, 0.9)',
    railColor: '#D4AF37',
    bgTint: 'rgba(212, 175, 55, 0.09)',
    speed: 164,
    gap: 90,
  },
];

function getStageForScore(score: number): GainStage {
  let chosen = GAIN_STAGES[0];
  for (const st of GAIN_STAGES) {
    if (score >= st.minScore) chosen = st;
  }
  return chosen;
}

interface RailPair {
  x: number;
  w: number;
  gapCenterY: number;
  gapH: number;
  passed: boolean;
  coinY: number | null;
  coinCollected: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

const CANVAS_W = 380;
const CANVAS_H = 300;
const DPR = 2;
const PLAYER_X = 96;
const PLAYER_R = 8;
const GRAVITY = 610;
const PULSE_IMPULSE = -238;
const RAIL_SPACING = 178;

export function OscilloscopeFlappyGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const synthRef = useRef<ChiptuneSynth | null>(null);

  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const sfxOnRef = useRef<boolean>(true);
  sfxOnRef.current = sfxOn;

  const dampHeldRef = useRef<boolean>(false);
  const dampTapTimerRef = useRef<number>(0);

  const simRef = useRef({
    phase: 'ready' as GamePhase,
    y: CANVAS_H / 2,
    vy: 0,
    score: 0,
    bestScore: 0,
    stage: 1,
    rails: [] as RailPair[],
    trail: [] as number[],
    sparks: [] as Spark[],
    scrollX: 0,
    time: 0,
    bannerText: '',
    bannerTimer: 0,
    clipFlash: 0,
  });

  const [hud, setHud] = useState({
    phase: 'ready' as GamePhase,
    score: 0,
    bestScore: 0,
    stage: 1,
    damping: false,
  });

  const syncHud = useCallback(() => {
    const s = simRef.current;
    setHud({
      phase: s.phase,
      score: s.score,
      bestScore: s.bestScore,
      stage: s.stage,
      damping: dampHeldRef.current || dampTapTimerRef.current > 0,
    });
  }, []);

  const spawnRail = (xPos: number, gapH: number): RailPair => {
    const margin = 46 + gapH / 2;
    const gapCenterY = margin + Math.random() * (CANVAS_H - margin * 2);
    const hasCoin = Math.random() < 0.85;
    const coinOffset = (Math.random() - 0.5) * (gapH * 0.42);
    return {
      x: xPos,
      w: 34,
      gapCenterY,
      gapH,
      passed: false,
      coinY: hasCoin ? gapCenterY + coinOffset : null,
      coinCollected: false,
    };
  };

  const resetScope = useCallback(() => {
    const s = simRef.current;
    s.phase = 'ready';
    s.y = CANVAS_H / 2;
    s.vy = 0;
    s.score = 0;
    s.stage = 1;
    s.rails = [
      spawnRail(CANVAS_W + 70, GAIN_STAGES[0].gap),
      spawnRail(CANVAS_W + 70 + RAIL_SPACING, GAIN_STAGES[0].gap),
      spawnRail(CANVAS_W + 70 + RAIL_SPACING * 2, GAIN_STAGES[0].gap),
    ];
    s.trail = Array<number>(52).fill(CANVAS_H / 2);
    s.sparks = [];
    s.bannerText = '';
    s.bannerTimer = 0;
    s.clipFlash = 0;
    dampTapTimerRef.current = 0;
    syncHud();
  }, [syncHud]);

  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    synth.startMusic('arcade-pulse');
    resetScope();
    return () => {
      synth.dispose();
      synthRef.current = null;
    };
  }, [resetScope]);

  const toggleMusic = () => {
    const synth = synthRef.current;
    if (!synth) return;
    if (musicOn) {
      synth.stopMusic();
      setMusicOn(false);
    } else {
      synth.startMusic('arcade-pulse');
      setMusicOn(true);
    }
  };

  const triggerPulse = useCallback(() => {
    const s = simRef.current;
    if (s.phase === 'clipped') {
      resetScope();
      return;
    }
    if (s.phase === 'ready') {
      s.phase = 'playing';
      s.bannerText = 'SIGNAL LOCKED!';
      s.bannerTimer = 0.9;
    }
    s.vy = PULSE_IMPULSE;
    if (sfxOnRef.current) synthRef.current?.playBlip(true);
    syncHud();
  }, [resetScope, syncHud]);

  const triggerDamp = useCallback(() => {
    const s = simRef.current;
    if (s.phase !== 'playing') return;
    dampTapTimerRef.current = 0.34;
    if (s.vy > 0) {
      s.vy *= 0.45;
    }
    if (sfxOnRef.current) synthRef.current?.playBlip(false);
    syncHud();
  }, [syncHud]);

  const handleJoypadChange = useCallback(
    (state: JoypadState) => {
      const wasHeld = dampHeldRef.current;
      dampHeldRef.current = state.actionB;
      if (wasHeld !== state.actionB) {
        syncHud();
      }
    },
    [syncHud],
  );

  // Main 60fps Oscilloscope loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const spawnBurst = (x: number, y: number, color: string, count = 12) => {
      const s = simRef.current;
      for (let i = 0; i < count; i += 1) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const spd = 45 + Math.random() * 90;
        s.sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.45,
          maxLife: 0.45,
          color,
        });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const s = simRef.current;
      s.time += dt;
      if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - dt);
      if (s.clipFlash > 0) s.clipFlash = Math.max(0, s.clipFlash - dt);
      if (dampTapTimerRef.current > 0) {
        dampTapTimerRef.current = Math.max(0, dampTapTimerRef.current - dt);
      }

      const stageDef = getStageForScore(s.score);
      const isDamping = dampHeldRef.current || dampTapTimerRef.current > 0;

      // Update sparks
      if (s.sparks.length > 0) {
        s.sparks = s.sparks
          .map((sp) => ({
            ...sp,
            x: sp.x + sp.vx * dt,
            y: sp.y + sp.vy * dt,
            life: sp.life - dt,
          }))
          .filter((sp) => sp.life > 0);
      }

      if (s.phase === 'ready') {
        s.scrollX = (s.scrollX + 65 * dt) % 38;
        s.y = CANVAS_H / 2 + Math.sin(s.time * 3.2) * 18;
        s.trail.push(s.y);
        if (s.trail.length > 52) s.trail.shift();
      } else if (s.phase === 'playing') {
        s.scrollX = (s.scrollX + stageDef.speed * dt) % 38;

        const effGravity = isDamping ? GRAVITY * 0.46 : GRAVITY;
        s.vy += effGravity * dt;
        if (isDamping && s.vy > 0) {
          s.vy = Math.min(s.vy * Math.exp(-7.5 * dt), 78);
        } else {
          s.vy = Math.min(s.vy, 340);
        }
        s.y += s.vy * dt;

        s.trail.push(s.y);
        if (s.trail.length > 52) s.trail.shift();

        // Bounds clipping check (top/bottom oscilloscope bezel rails)
        let clipped = s.y - PLAYER_R < 10 || s.y + PLAYER_R > CANVAS_H - 10;

        // Move rails & check collisions / scoring
        for (const rail of s.rails) {
          rail.x -= stageDef.speed * dt;

          const topH = rail.gapCenterY - rail.gapH / 2;
          const botY = rail.gapCenterY + rail.gapH / 2;

          // Check 6dB coin collection
          if (rail.coinY !== null && !rail.coinCollected) {
            const coinX = rail.x + rail.w / 2;
            if (Math.hypot(PLAYER_X - coinX, s.y - rail.coinY) <= PLAYER_R + 11) {
              rail.coinCollected = true;
              s.score += 2;
              s.bestScore = Math.max(s.bestScore, s.score);
              spawnBurst(coinX, rail.coinY, '#fbbf24', 10);
              if (sfxOnRef.current) synthRef.current?.playPoint();

              const nextSt = getStageForScore(s.score);
              if (nextSt.stage > s.stage) {
                s.stage = nextSt.stage;
                s.bannerText = `${nextSt.label} (${nextSt.gainDb})`;
                s.bannerTimer = 1.4;
                if (sfxOnRef.current) synthRef.current?.playLevelUp();
              }
              syncHud();
            }
          }

          // Check rail collision
          const inX = PLAYER_X + PLAYER_R - 2 > rail.x && PLAYER_X - PLAYER_R + 2 < rail.x + rail.w;
          if (inX && (s.y - PLAYER_R + 2 < topH || s.y + PLAYER_R - 2 > botY)) {
            clipped = true;
          }

          // Score when passing rail center
          if (!rail.passed && rail.x + rail.w < PLAYER_X - PLAYER_R) {
            rail.passed = true;
            s.score += 1;
            s.bestScore = Math.max(s.bestScore, s.score);
            if (sfxOnRef.current) synthRef.current?.playPoint();

            const nextSt = getStageForScore(s.score);
            if (nextSt.stage > s.stage) {
              s.stage = nextSt.stage;
              s.bannerText = `${nextSt.label} (${nextSt.gainDb})`;
              s.bannerTimer = 1.4;
              if (sfxOnRef.current) synthRef.current?.playLevelUp();
            }
            syncHud();
          }
        }

        // Recycle rails off-screen
        if (s.rails.length > 0 && s.rails[0].x + s.rails[0].w < -10) {
          s.rails.shift();
          const lastX = s.rails[s.rails.length - 1]?.x ?? CANVAS_W;
          const activeStage = getStageForScore(s.score);
          s.rails.push(spawnRail(lastX + RAIL_SPACING, activeStage.gap));
        }

        if (clipped) {
          s.phase = 'clipped';
          s.clipFlash = 0.45;
          s.bestScore = Math.max(s.bestScore, s.score);
          spawnBurst(PLAYER_X, Math.max(14, Math.min(CANVAS_H - 14, s.y)), '#ef4444', 18);
          if (sfxOnRef.current) synthRef.current?.playFail();
          syncHud();
        }
      }

      // Draw Digital Oscilloscope CRT Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // Curved CRT Oscilloscope Tube with Anti-Glare Optical Glass
        const tubeGrad = ctx.createRadialGradient(
          CANVAS_W * 0.5,
          CANVAS_H * 0.5,
          24,
          CANVAS_W * 0.5,
          CANVAS_H * 0.5,
          CANVAS_W * 0.72,
        );
        tubeGrad.addColorStop(0, '#132236');
        tubeGrad.addColorStop(0.65, '#0B1220');
        tubeGrad.addColorStop(1, '#040810');
        ctx.fillStyle = tubeGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        ctx.fillStyle = stageDef.bgTint;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Graticule Grid (scrolling X + fixed Y divisions)
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        for (let x = -s.scrollX; x <= CANVAS_W; x += 38) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, CANVAS_H);
          ctx.stroke();
        }
        for (let y = 30; y < CANVAS_H; y += 30) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(CANVAS_W, y);
          ctx.stroke();
        }

        // Center 0V Reference Axis with tick marks
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.beginPath();
        ctx.moveTo(0, CANVAS_H / 2);
        ctx.lineTo(CANVAS_W, CANVAS_H / 2);
        ctx.stroke();

        // Top +VDD / Bottom -VDD boundary warning strips
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.fillRect(0, 0, CANVAS_W, 8);
        ctx.fillRect(0, CANVAS_H - 8, CANVAS_W, 8);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.6)';
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.lineTo(CANVAS_W, 8);
        ctx.moveTo(0, CANVAS_H - 8);
        ctx.lineTo(CANVAS_W, CANVAS_H - 8);
        ctx.stroke();

        // Metallic Gold #D4AF37 +VDD / -VDD Electrodes
        for (const rail of s.rails) {
          const topH = rail.gapCenterY - rail.gapH / 2;
          const botY = rail.gapCenterY + rail.gapH / 2;

          const electrodeGrad = ctx.createLinearGradient(rail.x, 0, rail.x + rail.w, 0);
          electrodeGrad.addColorStop(0, '#8F6F1A');
          electrodeGrad.addColorStop(0.35, '#D4AF37');
          electrodeGrad.addColorStop(0.65, '#F6E29C');
          electrodeGrad.addColorStop(1, '#6D5210');

          // Top +VDD Metallic Gold Electrode
          ctx.fillStyle = electrodeGrad;
          ctx.fillRect(rail.x, 8, rail.w, Math.max(0, topH - 8));
          ctx.strokeStyle = '#FFF2B8';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(rail.x, 8, rail.w, Math.max(0, topH - 8));
          // Glowing electrode tip cap
          ctx.fillStyle = '#0B1220';
          ctx.fillRect(rail.x - 2, topH - 6, rail.w + 4, 6);
          ctx.strokeStyle = '#D4AF37';
          ctx.strokeRect(rail.x - 2, topH - 6, rail.w + 4, 6);
          ctx.font = '800 7px JetBrains Mono, monospace';
          ctx.fillStyle = '#0B1220';
          ctx.fillText('+VDD', rail.x + 5, Math.max(20, topH - 12));

          // Bottom -VDD Metallic Gold Electrode
          const botH = Math.max(0, CANVAS_H - 8 - botY);
          ctx.fillStyle = electrodeGrad;
          ctx.fillRect(rail.x, botY, rail.w, botH);
          ctx.strokeStyle = '#FFF2B8';
          ctx.strokeRect(rail.x, botY, rail.w, botH);
          ctx.fillStyle = '#0B1220';
          ctx.fillRect(rail.x - 2, botY, rail.w + 4, 6);
          ctx.strokeStyle = '#D4AF37';
          ctx.strokeRect(rail.x - 2, botY, rail.w + 4, 6);
          ctx.fillStyle = '#0B1220';
          ctx.fillText('-VDD', rail.x + 5, Math.min(CANVAS_H - 14, botY + 18));

          // 6dB Collectible Coin
          if (rail.coinY !== null && !rail.coinCollected) {
            const cx = rail.x + rail.w / 2;
            const cy = rail.coinY + Math.sin(s.time * 5 + rail.x * 0.03) * 3;
            ctx.save();
            ctx.shadowColor = '#fbbf24';
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(cx, cy, 10.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
            ctx.fill();
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 1.8;
            ctx.stroke();
            ctx.shadowBlur = 0;
            ctx.font = '800 7.5px JetBrains Mono, monospace';
            ctx.fillStyle = '#fde68a';
            ctx.textAlign = 'center';
            ctx.fillText('6dB', cx, cy + 2.8);
            // Anti-glare curved CRT glass reflection + gold rounded rim
        const glassSheen = ctx.createLinearGradient(0, 0, CANVAS_W * 0.8, CANVAS_H);
        glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        glassSheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
        glassSheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
        glassSheen.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = glassSheen;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.62)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(2, 2, CANVAS_W - 4, CANVAS_H - 4, 16);
        ctx.stroke();

        ctx.restore();
          }
        }

        // Sinusoidal Phosphor Signal Trail behind V_sig
        if (s.trail.length > 1) {
          ctx.save();
          ctx.beginPath();
          const stepX = 1.9;
          for (let i = 0; i < s.trail.length; i += 1) {
            const idxFromHead = s.trail.length - 1 - i;
            const tx = PLAYER_X - idxFromHead * stepX;
            const shimmer = Math.sin(s.time * 16 - i * 0.55) * (s.phase === 'playing' ? 1.8 : 0.8);
            const ty = s.trail[i] + shimmer;
            if (i === 0) ctx.moveTo(tx, ty);
            else ctx.lineTo(tx, ty);
          }
          ctx.shadowColor = stageDef.glow;
          ctx.shadowBlur = 12;
          ctx.strokeStyle = stageDef.phosphor;
          ctx.lineWidth = 2.8;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          // Anti-glare curved CRT glass reflection + gold rounded rim
        const glassSheen = ctx.createLinearGradient(0, 0, CANVAS_W * 0.8, CANVAS_H);
        glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        glassSheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
        glassSheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
        glassSheen.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = glassSheen;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.62)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(2, 2, CANVAS_W - 4, CANVAS_H - 4, 16);
        ctx.stroke();

        ctx.restore();
        }

        // V_sig Head Node + Damping Aura
        if (isDamping && s.phase === 'playing') {
          ctx.beginPath();
          ctx.arc(PLAYER_X, s.y, PLAYER_R + 6, 0, Math.PI * 2);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.save();
        ctx.shadowColor = s.phase === 'clipped' ? '#ef4444' : stageDef.glow;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(PLAYER_X, s.y, PLAYER_R, 0, Math.PI * 2);
        ctx.fillStyle = s.phase === 'clipped' ? '#ef4444' : '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = s.phase === 'clipped' ? '#fca5a5' : stageDef.phosphor;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Anti-glare curved CRT glass reflection + gold rounded rim
        const glassSheen = ctx.createLinearGradient(0, 0, CANVAS_W * 0.8, CANVAS_H);
        glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        glassSheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
        glassSheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
        glassSheen.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = glassSheen;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.62)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(2, 2, CANVAS_W - 4, CANVAS_H - 4, 16);
        ctx.stroke();

        ctx.restore();

        // V_sig Callout Label
        ctx.font = '800 8px JetBrains Mono, monospace';
        ctx.fillStyle = stageDef.phosphor;
        ctx.fillText('V_sig', PLAYER_X - 14, Math.max(20, s.y - 13));

        // Sparks
        for (const sp of s.sparks) {
          ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
          ctx.fillStyle = sp.color;
          ctx.fillRect(sp.x - 1.8, sp.y - 1.8, 3.6, 3.6);
        }
        ctx.globalAlpha = 1;

        // Scope HUD Telemetry Overlay (top corners)
        ctx.font = '700 8.5px JetBrains Mono, monospace';
        ctx.fillStyle = stageDef.phosphor;
        ctx.fillText(`CH1: ${stageDef.gainDb} · 2V/div`, 10, 21);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.textAlign = 'right';
        ctx.fillText(`TRIG: AUTO · BEST ${s.bestScore}`, CANVAS_W - 10, 21);
        ctx.textAlign = 'left';

        // Stage Up Banner
        if (s.bannerTimer > 0 && s.phase === 'playing') {
          ctx.save();
          ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.4);
          ctx.fillStyle = 'rgba(4, 10, 14, 0.86)';
          ctx.fillRect(CANVAS_W / 2 - 96, 32, 192, 22);
          ctx.strokeStyle = stageDef.phosphor;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(CANVAS_W / 2 - 96, 32, 192, 22);
          ctx.font = '800 10px JetBrains Mono, monospace';
          ctx.fillStyle = stageDef.phosphor;
          ctx.textAlign = 'center';
          ctx.fillText(s.bannerText, CANVAS_W / 2, 46);
          // Anti-glare curved CRT glass reflection + gold rounded rim
        const glassSheen = ctx.createLinearGradient(0, 0, CANVAS_W * 0.8, CANVAS_H);
        glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        glassSheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
        glassSheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
        glassSheen.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = glassSheen;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.62)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(2, 2, CANVAS_W - 4, CANVAS_H - 4, 16);
        ctx.stroke();

        ctx.restore();
        }

        // Safe Start Ready Prompt
        if (s.phase === 'ready') {
          ctx.fillStyle = 'rgba(4, 10, 14, 0.74)';
          ctx.fillRect(CANVAS_W / 2 - 118, CANVAS_H / 2 + 28, 236, 44);
          ctx.strokeStyle = stageDef.phosphor;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(CANVAS_W / 2 - 118, CANVAS_H / 2 + 28, 236, 44);
          ctx.textAlign = 'center';
          ctx.font = '800 12px JetBrains Mono, monospace';
          ctx.fillStyle = stageDef.phosphor;
          ctx.fillText('TAP / PULSE PER INIZIARE', CANVAS_W / 2, CANVAS_H / 2 + 47);
          ctx.font = '600 9.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#cbd5e1';
          ctx.fillText('Evita +VDD / -VDD · DAMP per planare', CANVAS_W / 2, CANVAS_H / 2 + 64);
          ctx.textAlign = 'left';
        }

        // Hard Clipping Game Over Overlay
        if (s.phase === 'clipped') {
          if (s.clipFlash > 0) {
            ctx.fillStyle = `rgba(239, 68, 68, ${s.clipFlash * 0.45})`;
            ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          }
          ctx.fillStyle = 'rgba(14, 6, 10, 0.82)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 18px JetBrains Mono, monospace';
          ctx.fillStyle = '#ef4444';
          ctx.fillText('HARD CLIPPING!', CANVAS_W / 2, CANVAS_H / 2 - 16);
          ctx.font = '700 12px JetBrains Mono, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.fillText(
            `SCORE ${s.score} · ${stageDef.gainDb} · BEST ${s.bestScore}`,
            CANVAS_W / 2,
            CANVAS_H / 2 + 8,
          );
          ctx.fillStyle = '#67e8f9';
          ctx.fillText('Tocca schermo o PULSE per Riprovare', CANVAS_W / 2, CANVAS_H / 2 + 30);
          ctx.textAlign = 'left';
        }

        // Anti-glare curved CRT glass reflection + gold rounded rim
        const glassSheen = ctx.createLinearGradient(0, 0, CANVAS_W * 0.8, CANVAS_H);
        glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        glassSheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
        glassSheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
        glassSheen.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = glassSheen;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.62)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(2, 2, CANVAS_W - 4, CANVAS_H - 4, 16);
        ctx.stroke();

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [syncHud]);

  const activeStage = getStageForScore(hud.score);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 9 }}>
        <div className="row-between" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span
              className="badge mono"
              style={{
                background: activeStage.bgTint,
                borderColor: activeStage.phosphor,
                color: activeStage.phosphor,
              }}
            >
              <Activity size={14} />
              <span>{activeStage.label}</span>
            </span>
          </div>

          <div className="row" style={{ gap: 5 }}>
            <button
              type="button"
              className={`btn mono ${musicOn ? 'btn-primary' : 'btn-secondary'}`}
              onClick={toggleMusic}
              aria-pressed={musicOn}
              style={{ minHeight: 34, padding: '4px 8px', fontSize: '0.7rem', fontWeight: 800 }}
            >
              <Music size={13} />
              <span>{musicOn ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              className={`btn ${sfxOn ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={() => setSfxOn((p) => !p)}
              aria-pressed={sfxOn}
              aria-label="Attiva o disattiva SFX"
              style={{ minHeight: 34, padding: '4px 8px' }}
            >
              {sfxOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>
            <button
              type="button"
              className={`btn ${hud.phase === 'clipped' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={resetScope}
              style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.76rem' }}
            >
              <RotateCcw size={13} />
              <span>{hud.phase === 'clipped' ? 'Riprova' : 'Reset'}</span>
            </button>
          </div>
        </div>

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: activeStage.phosphor }}>{hud.score}</strong>
          </span>
          <span>
            GAIN <strong style={{ color: '#fbbf24' }}>{activeStage.gainDb}</strong>
          </span>
          <span>
            BEST <strong style={{ color: 'var(--accent)' }}>{hud.bestScore}</strong>
          </span>
          <span>
            DAMP{' '}
            <strong style={{ color: hud.damping ? '#fbbf24' : 'var(--muted)' }}>
              {hud.damping ? 'ACTIVE' : 'OFF'}
            </strong>
          </span>
        </div>

        <div
          className="game-canvas-box"
          style={{
            borderRadius: 18,
            border: '2px solid rgba(212, 175, 55, 0.68)',
            background: 'linear-gradient(145deg, #2C3E50, #172434, #0B1220)',
            boxShadow: 'inset 0 1px 0 rgba(246, 226, 156, 0.28), 0 8px 22px rgba(0,0,0,0.5)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W * DPR}
            height={CANVAS_H * DPR}
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}`, cursor: 'pointer' }}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerPulse();
            }}
          />
        </div>

        <div className="action-hint-box" style={{ fontSize: '0.78rem', padding: '8px 10px' }}>
          Tap sul canvas o <strong>PULSE</strong> per spinta verso l’alto, tieni premuto{' '}
          <strong>DAMP</strong> per smorzare la caduta e raccogliere le monete <strong>6dB</strong>!
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="PULSE"
          toneA="cyan"
          labelB="DAMP"
          toneB="amber"
          onChange={handleJoypadChange}
          onPressA={triggerPulse}
          onPressB={triggerDamp}
        />
      </div>
    </div>
  );
}
