import { useCallback, useEffect, useRef, useState } from 'react';
import { Music, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

type BrickKind = 'Allucinazione' | 'Bias' | 'Over-Hype' | 'Token' | 'Halluc. Core';
type PowerUpKind = 'RAG' | 'MULTI-AGENT' | 'TEMP 0.1' | 'FINE-TUNE';
type GamePhase = 'playing' | 'won' | 'lost';

interface BrickItem {
  id: number;
  kind: BrickKind;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  color: string;
  hitFlash: number;
}

interface TruthBall {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  docked: boolean;
  trail: Array<{ x: number; y: number }>;
  piercedIds: Map<number, number>;
}

interface PaddleLaser {
  x: number;
  y: number;
  vy: number;
}

interface FallingCapsule {
  x: number;
  y: number;
  vy: number;
  kind: PowerUpKind;
}

interface BrickParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

const CANVAS_W = 380;
const CANVAS_H = 322;
const DPR = 2;
const PADDLE_Y = CANVAS_H - 24;
const BASE_PADDLE_W = 84;
const PADDLE_H = 13;
const BALL_R = 6;

const BRICK_COLORS: Record<BrickKind, string> = {
  Allucinazione: '#f43f5e',
  Bias: '#f59e0b',
  'Over-Hype': '#a855f7',
  Token: '#22d3ee',
  'Halluc. Core': '#fb7185',
};

const LEVEL_NAMES: Record<number, string> = {
  1: 'Lv.1 Context Wall',
  2: 'Lv.2 Bias Pyramid',
  3: 'Lv.3 Over-Hype Tunnel',
  4: 'Lv.4 Token Grid',
  5: 'Lv.5 Hallucination Core',
};

const POWERUP_STYLES: Record<
  PowerUpKind,
  { color: string; bg: string; text: string; banner: string }
> = {
  RAG: {
    color: '#22d3ee',
    bg: 'rgba(34, 211, 238, 0.24)',
    text: '#cffafe',
    banner: 'RAG · SYSTEM PROMPT ampliato!',
  },
  'MULTI-AGENT': {
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.24)',
    text: '#dcfce7',
    banner: 'MULTI-AGENT · Sfere TRUTH multiple!',
  },
  'TEMP 0.1': {
    color: '#f97316',
    bg: 'rgba(249, 115, 22, 0.24)',
    text: '#ffedd5',
    banner: 'TEMP 0.1 · Laser automatici attivi (7s)!',
  },
  'FINE-TUNE': {
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.26)',
    text: '#fef3c7',
    banner: 'FINE-TUNE · Sfera dorata perforante (6s)!',
  },
};

function buildBricksForLevel(level: number): BrickItem[] {
  const bricks: BrickItem[] = [];
  let id = 1;

  const add = (
    x: number,
    y: number,
    w: number,
    h: number,
    kind: BrickKind,
    hp: number,
  ) => {
    bricks.push({
      id: id++,
      kind,
      x,
      y,
      w,
      h,
      hp,
      maxHp: hp,
      color: BRICK_COLORS[kind],
      hitFlash: 0,
    });
  };

  if (level === 1) {
    // Lv.1 Context Wall (classic wall)
    const kinds: BrickKind[] = ['Allucinazione', 'Bias', 'Over-Hype', 'Token'];
    const cols = 5;
    const rows = 4;
    const padX = 16;
    const gap = 7;
    const bw = (CANVAS_W - padX * 2 - gap * (cols - 1)) / cols;
    const bh = 19;
    for (let r = 0; r < rows; r += 1) {
      const kind = kinds[r % kinds.length];
      for (let c = 0; c < cols; c += 1) {
        add(padX + c * (bw + gap), 30 + r * (bh + 7), bw, bh, kind, 1);
      }
    }
  } else if (level === 2) {
    // Lv.2 Bias Pyramid (armored 2 HP edges + inner Bias core)
    const colsMax = 7;
    const bw = 44;
    const bh = 18;
    const gap = 5;
    const rowCounts = [1, 3, 5, 7, 5];
    rowCounts.forEach((count, r) => {
      const totalW = count * bw + (count - 1) * gap;
      const startX = (CANVAS_W - totalW) / 2;
      for (let c = 0; c < count; c += 1) {
        const isEdge = c === 0 || c === count - 1 || r === 0;
        const kind: BrickKind = isEdge
          ? 'Bias'
          : r % 2 === 0
            ? 'Allucinazione'
            : 'Over-Hype';
        add(
          startX + c * (bw + gap),
          28 + r * (bh + 6),
          bw,
          bh,
          kind,
          isEdge && count <= colsMax ? 2 : 1,
        );
      }
    });
  } else if (level === 3) {
    // Lv.3 Over-Hype Tunnel (multi-bounce corridors)
    const cols = 6;
    const padX = 16;
    const gap = 6;
    const bw = (CANVAS_W - padX * 2 - gap * (cols - 1)) / cols;
    const bh = 18;
    for (let r = 0; r < 5; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        // Leave narrow vertical entry tunnels at cols 1 and 4 on lower rows
        if (r >= 2 && (c === 1 || c === 4)) continue;
        const armored = r === 0 || c === 0 || c === cols - 1 || (r === 2 && (c === 2 || c === 3));
        const kind: BrickKind =
          r === 0 ? 'Over-Hype' : c === 0 || c === cols - 1 ? 'Bias' : 'Allucinazione';
        add(
          padX + c * (bw + gap),
          28 + r * (bh + 7),
          bw,
          bh,
          kind,
          armored ? 2 : 1,
        );
      }
    }
  } else if (level === 4) {
    // Lv.4 Token Grid (high-density checkerboard)
    const cols = 7;
    const rows = 6;
    const padX = 14;
    const gap = 5;
    const bw = (CANVAS_W - padX * 2 - gap * (cols - 1)) / cols;
    const bh = 16;
    const kinds: BrickKind[] = ['Token', 'Over-Hype', 'Bias', 'Allucinazione'];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if ((r + c) % 2 === 1 && r > 0 && r < rows - 1) continue;
        const kind = kinds[(r + c) % kinds.length];
        const hp = r <= 1 || (r === 3 && c % 2 === 0) ? 2 : 1;
        add(padX + c * (bw + gap), 26 + r * (bh + 6), bw, bh, kind, hp);
      }
    }
  } else {
    // Lv.5 Hallucination Core (central 4 HP core protected by ring!)
    const coreW = 86;
    const coreH = 26;
    const cx = (CANVAS_W - coreW) / 2;
    const cy = 78;
    add(cx, cy, coreW, coreH, 'Halluc. Core', 4);

    // Protective ring around the core
    const ringSlots: Array<{ x: number; y: number; w: number; h: number; kind: BrickKind; hp: number }> = [
      // Top shield arc
      { x: 54, y: 34, w: 62, h: 17, kind: 'Bias', hp: 2 },
      { x: 124, y: 28, w: 62, h: 17, kind: 'Over-Hype', hp: 2 },
      { x: 194, y: 28, w: 62, h: 17, kind: 'Over-Hype', hp: 2 },
      { x: 264, y: 34, w: 62, h: 17, kind: 'Bias', hp: 2 },
      // Side guards
      { x: 26, y: 66, w: 54, h: 18, kind: 'Allucinazione', hp: 2 },
      { x: 90, y: 66, w: 48, h: 18, kind: 'Token', hp: 1 },
      { x: 242, y: 66, w: 48, h: 18, kind: 'Token', hp: 1 },
      { x: 300, y: 66, w: 54, h: 18, kind: 'Allucinazione', hp: 2 },
      { x: 26, y: 94, w: 54, h: 18, kind: 'Allucinazione', hp: 2 },
      { x: 90, y: 94, w: 48, h: 18, kind: 'Bias', hp: 1 },
      { x: 242, y: 94, w: 48, h: 18, kind: 'Bias', hp: 1 },
      { x: 300, y: 94, w: 54, h: 18, kind: 'Allucinazione', hp: 2 },
      // Bottom shield wall
      { x: 54, y: 124, w: 62, h: 17, kind: 'Token', hp: 2 },
      { x: 124, y: 128, w: 62, h: 17, kind: 'Allucinazione', hp: 2 },
      { x: 194, y: 128, w: 62, h: 17, kind: 'Allucinazione', hp: 2 },
      { x: 264, y: 124, w: 62, h: 17, kind: 'Token', hp: 2 },
    ];
    for (const slot of ringSlots) {
      add(slot.x, slot.y, slot.w, slot.h, slot.kind, slot.hp);
    }
  }

  return bricks;
}

function createDockedBall(id: number, paddleX: number): TruthBall {
  return {
    id,
    x: paddleX,
    y: PADDLE_Y - PADDLE_H / 2 - BALL_R - 2,
    vx: 138,
    vy: -205,
    docked: true,
    trail: [],
    piercedIds: new Map<number, number>(),
  };
}

function randomPowerUpKind(): PowerUpKind {
  const kinds: PowerUpKind[] = ['RAG', 'MULTI-AGENT', 'TEMP 0.1', 'FINE-TUNE'];
  return kinds[Math.floor(Math.random() * kinds.length)];
}

function spawnBrickParticles(
  particles: BrickParticle[],
  x: number,
  y: number,
  color: string,
  count: number,
): void {
  const palette = [color, '#ffffff', '#67e8f9', '#fde68a'];
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const spd = 40 + Math.random() * 110;
    const life = 0.25 + Math.random() * 0.35;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life,
      maxLife: life,
      size: 2 + Math.random() * 2.2,
      color: palette[i % palette.length],
    });
  }
}

export function PromptArkanoidGame() {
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

  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const sfxOnRef = useRef<boolean>(true);
  sfxOnRef.current = sfxOn;

  const simRef = useRef({
    level: 1,
    score: 0,
    lives: 3,
    phase: 'playing' as GamePhase,
    paddleX: CANVAS_W / 2,
    ragTimer: 0,
    tempLaserTimer: 0,
    tempLaserFireCd: 0,
    manualLaserCd: 0,
    fineTuneTimer: 0,
    nextBallId: 2,
    balls: [createDockedBall(1, CANVAS_W / 2)],
    lasers: [] as PaddleLaser[],
    bricks: buildBricksForLevel(1),
    capsules: [] as FallingCapsule[],
    particles: [] as BrickParticle[],
    bannerText: LEVEL_NAMES[1],
    bannerTimer: 2.4,
    time: 0,
  });

  const [hud, setHud] = useState({
    level: 1,
    score: 0,
    lives: 3,
    phase: 'playing' as GamePhase,
    ballCount: 1,
    ballDocked: true,
    ragActive: false,
    tempLaserActive: false,
    fineTuneActive: false,
    laserReady: true,
  });

  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    synth.startMusic('arcade-pulse');
    return () => {
      synth.dispose();
      synthRef.current = null;
    };
  }, []);

  const toggleMusic = useCallback(() => {
    const synth = synthRef.current;
    setMusicOn((prev) => {
      const next = !prev;
      if (synth) {
        if (next) synth.startMusic('arcade-pulse');
        else synth.stopMusic();
      }
      return next;
    });
  }, []);

  const resetGame = useCallback(() => {
    const s = simRef.current;
    s.level = 1;
    s.score = 0;
    s.lives = 3;
    s.phase = 'playing';
    s.paddleX = CANVAS_W / 2;
    s.ragTimer = 0;
    s.tempLaserTimer = 0;
    s.tempLaserFireCd = 0;
    s.manualLaserCd = 0;
    s.fineTuneTimer = 0;
    s.nextBallId = 2;
    s.balls = [createDockedBall(1, s.paddleX)];
    s.lasers = [];
    s.bricks = buildBricksForLevel(1);
    s.capsules = [];
    s.particles = [];
    s.bannerText = LEVEL_NAMES[1];
    s.bannerTimer = 2.4;
  }, []);

  const handleLaunch = useCallback(() => {
    const s = simRef.current;
    if (s.phase !== 'playing') return;
    let launched = false;
    const baseSpd = 215 + (s.level - 1) * 18;
    for (const ball of s.balls) {
      if (ball.docked) {
        ball.docked = false;
        const dir = Math.random() < 0.5 ? -1 : 1;
        ball.vx = dir * (baseSpd * 0.56);
        ball.vy = -baseSpd * 0.86;
        launched = true;
      }
    }
    if (launched && sfxOnRef.current) {
      synthRef.current?.playBlip(true);
    }
  }, []);

  const handleLaser = useCallback(() => {
    const s = simRef.current;
    if (s.phase !== 'playing') return;
    if (s.manualLaserCd > 0) return;

    const paddleW = s.ragTimer > 0 ? BASE_PADDLE_W * 1.48 : BASE_PADDLE_W;
    s.lasers.push(
      { x: s.paddleX - paddleW / 2 + 6, y: PADDLE_Y - 10, vy: -360 },
      { x: s.paddleX + paddleW / 2 - 6, y: PADDLE_Y - 10, vy: -360 },
    );
    s.manualLaserCd = s.tempLaserTimer > 0 ? 0.25 : 1.35;
    if (sfxOnRef.current) {
      synthRef.current?.playBlip(true);
    }
  }, []);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
  }, []);

  const movePaddleFromPointer = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const s = simRef.current;
    const pw = s.ragTimer > 0 ? BASE_PADDLE_W * 1.48 : BASE_PADDLE_W;
    s.paddleX = Math.max(pw / 2 + 6, Math.min(CANVAS_W - pw / 2 - 6, x));
    for (const ball of s.balls) {
      if (ball.docked) {
        ball.x = s.paddleX;
      }
    }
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
      s.time += dt;

      if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - dt);
      if (s.ragTimer > 0) s.ragTimer = Math.max(0, s.ragTimer - dt);
      if (s.tempLaserTimer > 0) s.tempLaserTimer = Math.max(0, s.tempLaserTimer - dt);
      if (s.tempLaserFireCd > 0) s.tempLaserFireCd = Math.max(0, s.tempLaserFireCd - dt);
      if (s.manualLaserCd > 0) s.manualLaserCd = Math.max(0, s.manualLaserCd - dt);
      if (s.fineTuneTimer > 0) s.fineTuneTimer = Math.max(0, s.fineTuneTimer - dt);

      // Update brick flash & particles
      for (const b of s.bricks) {
        if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
      }
      const nextParticles: BrickParticle[] = [];
      for (const pt of s.particles) {
        pt.life -= dt;
        if (pt.life > 0) {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= 0.96;
          pt.vy *= 0.96;
          nextParticles.push(pt);
        }
      }
      s.particles = nextParticles;

      const paddleW = s.ragTimer > 0 ? BASE_PADDLE_W * 1.48 : BASE_PADDLE_W;

      if (s.phase === 'playing') {
        if (Math.abs(joy.x) > 0.05) {
          s.paddleX = Math.max(
            paddleW / 2 + 6,
            Math.min(CANVAS_W - paddleW / 2 - 6, s.paddleX + joy.x * 275 * dt),
          );
        }

        // TEMP 0.1 auto-lasers on paddle edges
        if (s.tempLaserTimer > 0 && s.tempLaserFireCd <= 0) {
          s.tempLaserFireCd = 0.28;
          s.lasers.push(
            { x: s.paddleX - paddleW / 2 + 6, y: PADDLE_Y - 10, vy: -360 },
            { x: s.paddleX + paddleW / 2 - 6, y: PADDLE_Y - 10, vy: -360 },
          );
        }

        // Update lasers
        const activeLasers: PaddleLaser[] = [];
        for (const lz of s.lasers) {
          lz.y += lz.vy * dt;
          if (lz.y < 6) continue;
          let hitBrick = false;
          for (const b of s.bricks) {
            if (b.hp <= 0) continue;
            if (lz.x >= b.x && lz.x <= b.x + b.w && lz.y >= b.y && lz.y <= b.y + b.h) {
              b.hp -= 1;
              b.hitFlash = 0.1;
              hitBrick = true;
              s.score += b.hp <= 0 ? 90 : 35;
              spawnBrickParticles(
                s.particles,
                lz.x,
                lz.y,
                b.color,
                b.hp <= 0 ? 11 : 4,
              );
              if (sfxOnRef.current) {
                if (b.hp <= 0) synthRef.current?.playPoint();
                else synthRef.current?.playBlip(false);
              }
              if (b.hp <= 0 && Math.random() < 0.25) {
                s.capsules.push({
                  x: b.x + b.w / 2,
                  y: b.y + b.h / 2,
                  vy: 90,
                  kind: randomPowerUpKind(),
                });
              }
              break;
            }
          }
          if (!hitBrick) activeLasers.push(lz);
        }
        s.lasers = activeLasers;
        s.bricks = s.bricks.filter((b) => b.hp > 0);

        // Update TRUTH balls
        const fineTune = s.fineTuneTimer > 0;
        const survivingBalls: TruthBall[] = [];

        for (const ball of s.balls) {
          if (ball.docked) {
            ball.x = s.paddleX;
            ball.y = PADDLE_Y - PADDLE_H / 2 - BALL_R - 2;
            survivingBalls.push(ball);
            continue;
          }

          // Decay per-brick pierce cooldowns
          for (const [bid, cd] of ball.piercedIds.entries()) {
            if (cd - dt <= 0) ball.piercedIds.delete(bid);
            else ball.piercedIds.set(bid, cd - dt);
          }

          ball.x += ball.vx * dt;
          ball.y += ball.vy * dt;

          ball.trail.push({ x: ball.x, y: ball.y });
          if (ball.trail.length > 10) ball.trail.shift();

          // Wall collisions
          if (ball.x - BALL_R < 6) {
            ball.x = 6 + BALL_R;
            ball.vx = Math.abs(ball.vx);
            if (sfxOnRef.current) synthRef.current?.playBlip(false);
          } else if (ball.x + BALL_R > CANVAS_W - 6) {
            ball.x = CANVAS_W - 6 - BALL_R;
            ball.vx = -Math.abs(ball.vx);
            if (sfxOnRef.current) synthRef.current?.playBlip(false);
          }
          if (ball.y - BALL_R < 8) {
            ball.y = 8 + BALL_R;
            ball.vy = Math.abs(ball.vy);
            if (sfxOnRef.current) synthRef.current?.playBlip(false);
          }

          // Paddle collision
          if (
            ball.vy > 0 &&
            ball.y + BALL_R >= PADDLE_Y - PADDLE_H / 2 &&
            ball.y - BALL_R <= PADDLE_Y + PADDLE_H / 2 &&
            Math.abs(ball.x - s.paddleX) <= paddleW / 2 + BALL_R
          ) {
            const hitOffset = Math.max(
              -0.96,
              Math.min(0.96, (ball.x - s.paddleX) / (paddleW / 2)),
            );
            const speed = Math.hypot(ball.vx, ball.vy);
            const bounceAngle = hitOffset * (Math.PI * 0.36);
            ball.vx = Math.sin(bounceAngle) * speed;
            ball.vy = -Math.max(70, Math.abs(Math.cos(bounceAngle) * speed));
            ball.y = PADDLE_Y - PADDLE_H / 2 - BALL_R - 1;
            if (sfxOnRef.current) synthRef.current?.playBlip(true);
          }

          // Brick collisions
          for (const b of s.bricks) {
            if (b.hp <= 0) continue;
            if (fineTune && ball.piercedIds.has(b.id)) continue;

            const closestX = Math.max(b.x, Math.min(ball.x, b.x + b.w));
            const closestY = Math.max(b.y, Math.min(ball.y, b.y + b.h));
            const dx = ball.x - closestX;
            const dy = ball.y - closestY;

            if (dx * dx + dy * dy <= BALL_R * BALL_R) {
              const dmg = fineTune ? 2 : 1;
              b.hp -= dmg;
              b.hitFlash = 0.1;
              s.score += b.hp <= 0 ? (b.kind === 'Halluc. Core' ? 400 : 100) : 45;

              spawnBrickParticles(
                s.particles,
                closestX,
                closestY,
                fineTune ? '#fbbf24' : b.color,
                b.hp <= 0 ? 12 : 5,
              );

              if (sfxOnRef.current) {
                if (b.hp <= 0) synthRef.current?.playPoint();
                else synthRef.current?.playBlip(false);
              }

              if (b.hp <= 0 && Math.random() < 0.3) {
                s.capsules.push({
                  x: b.x + b.w / 2,
                  y: b.y + b.h / 2,
                  vy: 90,
                  kind: randomPowerUpKind(),
                });
              }

              if (fineTune) {
                // Pierces cleanly without bouncing unless hitting an ultra-armored brick that survived
                ball.piercedIds.set(b.id, 0.22);
              } else {
                if (Math.abs(dx) > Math.abs(dy)) {
                  ball.vx *= -1;
                } else {
                  ball.vy *= -1;
                }
                // Prevent nearly horizontal lock
                if (Math.abs(ball.vy) < 48) {
                  ball.vy = ball.vy >= 0 ? 55 : -55;
                }
                break;
              }
            }
          }
          s.bricks = s.bricks.filter((b) => b.hp > 0);

          if (ball.y - BALL_R <= CANVAS_H + 10) {
            survivingBalls.push(ball);
          }
        }

        s.balls = survivingBalls;

        // Check if all balls were lost
        if (s.balls.length === 0) {
          s.lives -= 1;
          if (sfxOnRef.current) synthRef.current?.playFail();
          if (s.lives <= 0) {
            s.lives = 0;
            s.phase = 'lost';
          } else {
            s.balls = [createDockedBall(s.nextBallId++, s.paddleX)];
          }
        }

        // Falling power-up capsules
        const nextCaps: FallingCapsule[] = [];
        for (const c of s.capsules) {
          c.y += c.vy * dt;
          if (
            Math.abs(c.y - PADDLE_Y) <= 15 &&
            Math.abs(c.x - s.paddleX) <= paddleW / 2 + 18
          ) {
            s.score += 80;
            const style = POWERUP_STYLES[c.kind];
            if (c.kind === 'RAG') {
              s.ragTimer = 11.0;
            } else if (c.kind === 'TEMP 0.1') {
              s.tempLaserTimer = 7.0;
              s.tempLaserFireCd = 0;
            } else if (c.kind === 'FINE-TUNE') {
              s.fineTuneTimer = 6.0;
            } else if (c.kind === 'MULTI-AGENT') {
              const refBall = s.balls[0];
              if (refBall) {
                if (refBall.docked) {
                  refBall.docked = false;
                  refBall.vx = 0;
                  refBall.vy = -225;
                }
                const speed = Math.max(210, Math.hypot(refBall.vx, refBall.vy));
                while (s.balls.length < 3) {
                  const spread = s.balls.length === 1 ? -0.45 : 0.45;
                  const baseAngle = Math.atan2(refBall.vy, refBall.vx) + spread;
                  s.balls.push({
                    id: s.nextBallId++,
                    x: refBall.x,
                    y: refBall.y,
                    vx: Math.cos(baseAngle) * speed,
                    vy:
                      Math.abs(Math.sin(baseAngle) * speed) < 60
                        ? -speed * 0.75
                        : Math.sin(baseAngle) * speed,
                    docked: false,
                    trail: [],
                    piercedIds: new Map<number, number>(),
                  });
                }
              }
            }

            s.bannerText = style.banner;
            s.bannerTimer = 2.0;
            spawnBrickParticles(s.particles, s.paddleX, PADDLE_Y - 6, style.color, 10);
            if (sfxOnRef.current) synthRef.current?.playPowerup();
            continue;
          }
          if (c.y < CANVAS_H + 16) nextCaps.push(c);
        }
        s.capsules = nextCaps;

        // Level progression across 5 levels
        if (s.bricks.length === 0 && s.phase === 'playing') {
          if (s.level < 5) {
            s.level += 1;
            s.score += 350;
            s.balls = [createDockedBall(s.nextBallId++, s.paddleX)];
            s.lasers = [];
            s.capsules = [];
            s.bricks = buildBricksForLevel(s.level);
            s.bannerText = LEVEL_NAMES[s.level] ?? `Lv.${s.level}`;
            s.bannerTimer = 2.5;
            if (sfxOnRef.current) synthRef.current?.playLevelUp();
          } else {
            s.score += 750;
            s.phase = 'won';
            if (sfxOnRef.current) synthRef.current?.playWin();
          }
        }
      }

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // Neon-glass dark gradient backdrop
        const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bg.addColorStop(0, '#050914');
        bg.addColorStop(0.6, '#091122');
        bg.addColorStop(1, '#0b172b');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Subtle cyber grid
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.045)';
        ctx.lineWidth = 1;
        for (let gx = 20; gx < CANVAS_W; gx += 28) {
          ctx.beginPath();
          ctx.moveTo(gx, 6);
          ctx.lineTo(gx, CANVAS_H - 6);
          ctx.stroke();
        }
        for (let gy = 20; gy < CANVAS_H; gy += 28) {
          ctx.beginPath();
          ctx.moveTo(6, gy);
          ctx.lineTo(CANVAS_W - 6, gy);
          ctx.stroke();
        }

        // Arena neon glass frame
        ctx.strokeStyle =
          s.fineTuneTimer > 0
            ? 'rgba(251, 191, 36, 0.45)'
            : 'rgba(34, 211, 238, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(4, 4, CANVAS_W - 8, CANVAS_H - 8);

        // 3D Beveled Optical Glass Prisms (Bricks)
        for (const b of s.bricks) {
          const baseColor = b.hitFlash > 0 ? '#FFFFFF' : b.color;
          ctx.save();
          ctx.shadowColor = baseColor;
          ctx.shadowBlur = b.hp > 1 ? 10 : 6;

          const grad = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
          grad.addColorStop(0, b.hp > 1 ? 'rgba(44, 62, 80, 0.94)' : 'rgba(23, 36, 52, 0.94)');
          grad.addColorStop(0.55, 'rgba(11, 18, 32, 0.96)');
          grad.addColorStop(1, 'rgba(6, 10, 19, 0.98)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(b.x, b.y, b.w, b.h, 3.5);
          ctx.fill();

          ctx.strokeStyle = baseColor;
          ctx.lineWidth = b.hp > 1 ? 2 : 1.3;
          ctx.stroke();
          ctx.shadowBlur = 0;

          // Beveled optical prism top & left highlights
          ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.beginPath();
          ctx.moveTo(b.x + 2, b.y + 1.5);
          ctx.lineTo(b.x + b.w - 2, b.y + 1.5);
          ctx.lineTo(b.x + b.w - 5, b.y + 4.5);
          ctx.lineTo(b.x + 5, b.y + 4.5);
          ctx.closePath();
          ctx.fill();

          // Diagonal glass sheen across prism
          ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
          ctx.beginPath();
          ctx.moveTo(b.x + 4, b.y + 2);
          ctx.lineTo(b.x + b.w * 0.45, b.y + 2);
          ctx.lineTo(b.x + b.w * 0.22, b.y + b.h - 2);
          ctx.lineTo(b.x + 4, b.y + b.h - 2);
          ctx.closePath();
          ctx.fill();

          // Bottom 3D bevel shadow
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.fillRect(b.x + 2, b.y + b.h - 3.5, b.w - 4, 2.2);

          ctx.font = b.kind === 'Halluc. Core' ? '800 8.5px JetBrains Mono, monospace' : '700 7.2px JetBrains Mono, monospace';
          ctx.fillStyle = b.hitFlash > 0 ? '#0B1220' : baseColor;
          ctx.textAlign = 'center';
          const shortLabel =
            b.kind === 'Allucinazione' && b.w < 54
              ? 'Alluc.'
              : b.kind === 'Over-Hype' && b.w < 54
                ? 'Hype'
                : b.kind;
          ctx.fillText(shortLabel, b.x + b.w / 2, b.y + b.h / 2 + 3);

          if (b.hp > 1) {
            ctx.fillStyle = '#F6E29C';
            ctx.font = '800 6.5px JetBrains Mono, monospace';
            ctx.textAlign = 'right';
            ctx.fillText(`×${b.hp}`, b.x + b.w - 3, b.y + 8);
          }
          ctx.restore();
        }

        // Falling power-up capsules
        for (const c of s.capsules) {
          const st = POWERUP_STYLES[c.kind];
          ctx.save();
          ctx.shadowColor = st.color;
          ctx.shadowBlur = 9;
          ctx.fillStyle = st.bg;
          ctx.strokeStyle = st.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(c.x - 32, c.y - 8.5, 64, 17, 6);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.font = '800 7.2px JetBrains Mono, monospace';
          ctx.fillStyle = st.text;
          ctx.textAlign = 'center';
          ctx.fillText(c.kind, c.x, c.y + 3);
          ctx.restore();
        }

        // Paddle lasers
        for (const lz of s.lasers) {
          ctx.save();
          ctx.shadowColor = '#fb923c';
          ctx.shadowBlur = 8;
          ctx.fillStyle = '#fed7aa';
          ctx.fillRect(lz.x - 1.6, lz.y - 7, 3.2, 13);
          ctx.restore();
        }

        // Brick break particles
        for (const pt of s.particles) {
          ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
          ctx.fillStyle = pt.color;
          ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        // 3D #00E6FF Sphere (Champagne Gold during FINE-TUNE) + Specular Highlight
        const isGolden = s.fineTuneTimer > 0;
        for (const ball of s.balls) {
          ball.trail.forEach((pt, idx) => {
            const frac = (idx + 1) / ball.trail.length;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, BALL_R * (0.4 + frac * 0.5), 0, Math.PI * 2);
            ctx.fillStyle = isGolden
              ? `rgba(212, 175, 55, ${frac * 0.45})`
              : `rgba(0, 230, 255, ${frac * 0.42})`;
            ctx.fill();
          });

          ctx.save();
          const ballGrad = ctx.createRadialGradient(
            ball.x - 2,
            ball.y - 2,
            1,
            ball.x,
            ball.y,
            BALL_R + 1,
          );
          if (isGolden) {
            ballGrad.addColorStop(0, '#FFFFFF');
            ballGrad.addColorStop(0.45, '#F6E29C');
            ballGrad.addColorStop(1, '#8F6F1A');
          } else {
            ballGrad.addColorStop(0, '#FFFFFF');
            ballGrad.addColorStop(0.45, '#00E6FF');
            ballGrad.addColorStop(1, '#08677E');
          }
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
          ctx.fillStyle = ballGrad;
          ctx.shadowColor = isGolden ? '#D4AF37' : '#00E6FF';
          ctx.shadowBlur = isGolden ? 14 : 12;
          ctx.fill();
          ctx.restore();

          ctx.font = '700 7px JetBrains Mono, monospace';
          ctx.fillStyle = isGolden ? '#F6E29C' : '#A5F3FC';
          ctx.textAlign = 'center';
          ctx.fillText('TRUTH', ball.x, ball.y - 9);
        }

        // Brushed Champagne Gold #D4AF37 Paddle
        ctx.save();
        const pLeft = s.paddleX - paddleW / 2;
        const pTop = PADDLE_Y - PADDLE_H / 2;
        const pGrad = ctx.createLinearGradient(pLeft, pTop, pLeft, pTop + PADDLE_H);
        pGrad.addColorStop(0, '#FFF2B8');
        pGrad.addColorStop(0.35, '#D4AF37');
        pGrad.addColorStop(0.75, '#A68221');
        pGrad.addColorStop(1, '#6D5210');
        ctx.fillStyle = pGrad;
        ctx.strokeStyle =
          s.tempLaserTimer > 0 ? '#00E6FF' : s.ragTimer > 0 ? '#67E8F9' : '#FFF2B8';
        ctx.shadowColor = s.tempLaserTimer > 0 ? '#00E6FF' : '#D4AF37';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(pLeft, pTop, paddleW, PADDLE_H, 5);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Edge laser emitters
        ctx.fillStyle = s.tempLaserTimer > 0 ? '#00E6FF' : '#E2E8F0';
        ctx.fillRect(pLeft + 4, pTop - 3, 4, 4);
        ctx.fillRect(pLeft + paddleW - 8, pTop - 3, 4, 4);

        ctx.font = '800 7.6px JetBrains Mono, monospace';
        ctx.fillStyle = '#0B1220';
        ctx.textAlign = 'center';
        ctx.fillText('SYSTEM PROMPT', s.paddleX, PADDLE_Y + 3);
        ctx.restore();

        // Banner overlay
        if (s.bannerTimer > 0 && s.phase === 'playing') {
          ctx.fillStyle = 'rgba(7, 11, 20, 0.85)';
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
          ctx.lineWidth = 1;
          ctx.fillRect(20, CANVAS_H / 2 + 12, CANVAS_W - 40, 26);
          ctx.strokeRect(20, CANVAS_H / 2 + 12, CANVAS_W - 40, 26);
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.textAlign = 'center';
          ctx.fillText(s.bannerText, CANVAS_W / 2, CANVAS_H / 2 + 29);
        }

        // End screens
        if (s.phase === 'won' || s.phase === 'lost') {
          ctx.fillStyle = 'rgba(5, 9, 20, 0.86)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 17px Inter, sans-serif';
          ctx.fillStyle = s.phase === 'won' ? '#4ade80' : '#fca5a5';
          ctx.fillText(
            s.phase === 'won' ? 'GROUND TRUTH VERIFIED ✓' : 'CONTEXT EXHAUSTED',
            CANVAS_W / 2,
            CANVAS_H / 2 - 12,
          );
          ctx.font = '700 13px JetBrains Mono, monospace';
          ctx.fillStyle = '#22d3ee';
          ctx.fillText(`SCORE: ${s.score} · LV ${s.level}/5`, CANVAS_W / 2, CANVAS_H / 2 + 16);
        }

        ctx.textAlign = 'left';
        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        setHud({
          level: s.level,
          score: s.score,
          lives: s.lives,
          phase: s.phase,
          ballCount: s.balls.length,
          ballDocked: s.balls.some((b) => b.docked),
          ragActive: s.ragTimer > 0,
          tempLaserActive: s.tempLaserTimer > 0,
          fineTuneActive: s.fineTuneTimer > 0,
          laserReady: s.manualLaserCd <= 0,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 10 }}>
        <div className="row-between" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="badge badge-cyan">
              <Sparkles size={14} />
              <span>Lv.{hud.level}/5</span>
            </span>
            {hud.ragActive && <span className="badge badge-cyan">RAG WIDE</span>}
            {hud.tempLaserActive && <span className="badge badge-amber">TEMP 0.1</span>}
            {hud.fineTuneActive && <span className="badge badge-amber">FINE-TUNE</span>}
            {hud.ballCount > 1 && (
              <span className="badge badge-success">MULTI x{hud.ballCount}</span>
            )}
          </div>

          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '4px 8px', fontSize: '0.75rem' }}
              onClick={toggleMusic}
              aria-label={musicOn ? 'Disattiva musica 8-bit' : 'Attiva musica 8-bit'}
            >
              <Music size={13} />
              <span>{musicOn ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '4px 8px', fontSize: '0.75rem' }}
              onClick={() => setSfxOn((v) => !v)}
              aria-label={sfxOn ? 'Disattiva SFX' : 'Attiva SFX'}
            >
              {sfxOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span>SFX</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '4px 8px', fontSize: '0.75rem' }}
              onClick={resetGame}
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span>
            CONTEXT{' '}
            <strong style={{ color: hud.lives > 1 ? 'var(--success)' : 'var(--danger)' }}>
              {'♥'.repeat(hud.lives) || '0'}
            </strong>
          </span>
          <span>
            LASER{' '}
            <strong
              style={{
                color: hud.tempLaserActive
                  ? '#fb923c'
                  : hud.laserReady
                    ? 'var(--amber-bright)'
                    : 'var(--muted)',
              }}
            >
              {hud.tempLaserActive ? 'AUTO' : hud.laserReady ? 'READY' : 'WAIT'}
            </strong>
          </span>
        </div>

        <div
          className="game-canvas-box"
          style={{
            borderColor: 'rgba(212, 175, 55, 0.58)',
            background: 'linear-gradient(145deg, #172434, #0B1220)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W * DPR}
            height={CANVAS_H * DPR}
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}`, touchAction: 'none' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              draggingRef.current = true;
              movePaddleFromPointer(e.clientX);
              if (simRef.current.balls.some((b) => b.docked)) {
                handleLaunch();
              }
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              movePaddleFromPointer(e.clientX);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
          />
        </div>

        <div className="action-hint-box">
          {hud.phase !== 'playing'
            ? 'Partita conclusa: premi Reset per una nuova run su tutti i 5 livelli.'
            : hud.ballDocked
              ? `${LEVEL_NAMES[hud.level]} · Premi LAUNCH (o tocca il canvas) per lanciare TRUTH!`
              : `${LEVEL_NAMES[hud.level]} · Trascina sul canvas o usa ← →. Power-up: RAG, MULTI-AGENT, TEMP 0.1, FINE-TUNE.`}
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="LAUNCH"
          toneA="cyan"
          labelB="LASER"
          toneB="amber"
          onChange={handleJoypadChange}
          onPressA={handleLaunch}
          onPressB={handleLaser}
        />
      </div>
    </div>
  );
}
