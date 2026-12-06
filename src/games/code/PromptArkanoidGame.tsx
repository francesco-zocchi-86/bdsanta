import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';

type BrickKind = 'Allucinazione' | 'Bias' | 'Over-Hype' | 'Big Bang';
type PowerUpKind = 'RAG' | 'T=0.2';

interface BrickItem {
  id: number;
  kind: BrickKind;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  color: string;
}

interface FallingCapsule {
  x: number;
  y: number;
  vy: number;
  kind: PowerUpKind;
}

type GamePhase = 'playing' | 'won' | 'lost';

const CANVAS_W = 380;
const CANVAS_H = 314;
const DPR = 2;
const PADDLE_Y = CANVAS_H - 24;
const BASE_PADDLE_W = 82;
const PADDLE_H = 12;
const BALL_R = 6;

const BRICK_COLORS: Record<BrickKind, string> = {
  Allucinazione: '#f43f5e',
  Bias: '#f59e0b',
  'Over-Hype': '#a855f7',
  'Big Bang': '#fb7185',
};

function buildBricksForLevel(level: number): BrickItem[] {
  const kinds: BrickKind[] = ['Allucinazione', 'Bias', 'Over-Hype', 'Big Bang'];
  const cols = 4;
  const rows = level === 1 ? 4 : level === 2 ? 4 : 5;
  const padX = 14;
  const gap = 8;
  const bw = (CANVAS_W - padX * 2 - gap * (cols - 1)) / cols;
  const bh = 20;
  const bricks: BrickItem[] = [];
  let id = 1;

  for (let r = 0; r < rows; r += 1) {
    const kind = kinds[r % kinds.length];
    for (let c = 0; c < cols; c += 1) {
      if (level === 2 && (r + c) % 2 === 1 && r === 3) continue;
      const armored = (level >= 2 && r === 0) || (level === 3 && r <= 1);
      bricks.push({
        id,
        kind,
        x: padX + c * (bw + gap),
        y: 32 + r * (bh + 7),
        w: bw,
        h: bh,
        hp: armored ? 2 : 1,
        color: BRICK_COLORS[kind],
      });
      id += 1;
    }
  }
  return bricks;
}

export function PromptArkanoidGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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

  const simRef = useRef({
    level: 1,
    score: 0,
    lives: 3,
    phase: 'playing' as GamePhase,
    paddleX: CANVAS_W / 2,
    ragTimer: 0,
    slowTimer: 0,
    slowCooldown: 0,
    ballDocked: true,
    ballX: CANVAS_W / 2,
    ballY: PADDLE_Y - BALL_R - 2,
    ballVx: 135,
    ballVy: -195,
    trail: [] as Array<{ x: number; y: number }>,
    bricks: buildBricksForLevel(1),
    capsules: [] as FallingCapsule[],
  });

  const [hud, setHud] = useState({
    level: 1,
    score: 0,
    lives: 3,
    phase: 'playing' as GamePhase,
    ragActive: false,
    slowActive: false,
    slowReady: true,
    ballDocked: true,
  });

  const resetGame = useCallback(() => {
    const s = simRef.current;
    s.level = 1;
    s.score = 0;
    s.lives = 3;
    s.phase = 'playing';
    s.paddleX = CANVAS_W / 2;
    s.ragTimer = 0;
    s.slowTimer = 0;
    s.slowCooldown = 0;
    s.ballDocked = true;
    s.ballX = s.paddleX;
    s.ballY = PADDLE_Y - BALL_R - 2;
    s.ballVx = 135;
    s.ballVy = -195;
    s.trail = [];
    s.bricks = buildBricksForLevel(1);
    s.capsules = [];
  }, []);

  const handleLaunch = useCallback(() => {
    const s = simRef.current;
    if (s.phase !== 'playing') return;
    if (s.ballDocked) {
      s.ballDocked = false;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const baseSpd = 215 + (s.level - 1) * 24;
      s.ballVx = dir * (baseSpd * 0.58);
      s.ballVy = -baseSpd * 0.85;
    }
  }, []);

  const handleSlow = useCallback(() => {
    const s = simRef.current;
    if (s.phase !== 'playing') return;
    if (s.slowCooldown <= 0) {
      s.slowTimer = 6.0;
      s.slowCooldown = 10.0;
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
    const pw = s.ragTimer > 0 ? BASE_PADDLE_W * 1.45 : BASE_PADDLE_W;
    s.paddleX = Math.max(pw / 2 + 6, Math.min(CANVAS_W - pw / 2 - 6, x));
    if (s.ballDocked) {
      s.ballX = s.paddleX;
    }
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const s = simRef.current;
      const joy = joypadRef.current;

      if (s.ragTimer > 0) s.ragTimer = Math.max(0, s.ragTimer - dt);
      if (s.slowTimer > 0) s.slowTimer = Math.max(0, s.slowTimer - dt);
      if (s.slowCooldown > 0) s.slowCooldown = Math.max(0, s.slowCooldown - dt);

      const paddleW = s.ragTimer > 0 ? BASE_PADDLE_W * 1.45 : BASE_PADDLE_W;

      if (s.phase === 'playing') {
        if (Math.abs(joy.x) > 0.05) {
          s.paddleX = Math.max(
            paddleW / 2 + 6,
            Math.min(CANVAS_W - paddleW / 2 - 6, s.paddleX + joy.x * 265 * dt),
          );
        }

        if (s.ballDocked) {
          s.ballX = s.paddleX;
          s.ballY = PADDLE_Y - BALL_R - 2;
        } else {
          const timeScale = s.slowTimer > 0 ? 0.62 : 1.0;
          s.ballX += s.ballVx * dt * timeScale;
          s.ballY += s.ballVy * dt * timeScale;

          s.trail.push({ x: s.ballX, y: s.ballY });
          if (s.trail.length > 8) s.trail.shift();

          // Wall collisions
          if (s.ballX - BALL_R < 6) {
            s.ballX = 6 + BALL_R;
            s.ballVx = Math.abs(s.ballVx);
          } else if (s.ballX + BALL_R > CANVAS_W - 6) {
            s.ballX = CANVAS_W - 6 - BALL_R;
            s.ballVx = -Math.abs(s.ballVx);
          }
          if (s.ballY - BALL_R < 8) {
            s.ballY = 8 + BALL_R;
            s.ballVy = Math.abs(s.ballVy);
          }

          // Paddle collision
          if (
            s.ballVy > 0 &&
            s.ballY + BALL_R >= PADDLE_Y - PADDLE_H / 2 &&
            s.ballY - BALL_R <= PADDLE_Y + PADDLE_H / 2 &&
            Math.abs(s.ballX - s.paddleX) <= paddleW / 2 + BALL_R
          ) {
            const hitOffset = (s.ballX - s.paddleX) / (paddleW / 2);
            const speed = Math.hypot(s.ballVx, s.ballVy);
            const bounceAngle = hitOffset * (Math.PI * 0.36);
            s.ballVx = Math.sin(bounceAngle) * speed;
            s.ballVy = -Math.abs(Math.cos(bounceAngle) * speed);
            s.ballY = PADDLE_Y - PADDLE_H / 2 - BALL_R - 1;
          }

          // Brick collisions
          for (const b of s.bricks) {
            if (b.hp <= 0) continue;
            const closestX = Math.max(b.x, Math.min(s.ballX, b.x + b.w));
            const closestY = Math.max(b.y, Math.min(s.ballY, b.y + b.h));
            const dx = s.ballX - closestX;
            const dy = s.ballY - closestY;
            if (dx * dx + dy * dy <= BALL_R * BALL_R) {
              b.hp -= 1;
              s.score += b.hp === 0 ? 100 : 40;
              if (Math.abs(dx) > Math.abs(dy)) {
                s.ballVx *= -1;
              } else {
                s.ballVy *= -1;
              }
              if (b.hp === 0 && Math.random() < 0.28) {
                s.capsules.push({
                  x: b.x + b.w / 2,
                  y: b.y + b.h / 2,
                  vy: 86,
                  kind: Math.random() < 0.52 ? 'RAG' : 'T=0.2',
                });
              }
              break;
            }
          }
          s.bricks = s.bricks.filter((b) => b.hp > 0);

          // Bottom miss
          if (s.ballY - BALL_R > CANVAS_H + 8) {
            s.lives -= 1;
            s.trail = [];
            if (s.lives <= 0) {
              s.lives = 0;
              s.phase = 'lost';
            } else {
              s.ballDocked = true;
              s.ballX = s.paddleX;
              s.ballY = PADDLE_Y - BALL_R - 2;
            }
          }

          // Level cleared
          if (s.bricks.length === 0 && s.phase === 'playing') {
            if (s.level < 3) {
              s.level += 1;
              s.score += 300;
              s.ballDocked = true;
              s.trail = [];
              s.capsules = [];
              s.bricks = buildBricksForLevel(s.level);
            } else {
              s.score += 500;
              s.phase = 'won';
            }
          }
        }

        // Falling power-up capsules
        const nextCaps: FallingCapsule[] = [];
        for (const c of s.capsules) {
          c.y += c.vy * dt;
          if (
            Math.abs(c.y - PADDLE_Y) <= 14 &&
            Math.abs(c.x - s.paddleX) <= paddleW / 2 + 16
          ) {
            s.score += 75;
            if (c.kind === 'RAG') s.ragTimer = 10.0;
            else s.slowTimer = 9.0;
            continue;
          }
          if (c.y < CANVAS_H + 14) nextCaps.push(c);
        }
        s.capsules = nextCaps;
      }

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        ctx.fillStyle = '#070b12';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Subtle frame
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(4, 4, CANVAS_W - 8, CANVAS_H - 8);

        // Bricks
        for (const b of s.bricks) {
          ctx.fillStyle = b.hp > 1 ? 'rgba(30, 41, 59, 0.95)' : 'rgba(15, 23, 36, 0.92)';
          ctx.strokeStyle = b.color;
          ctx.lineWidth = b.hp > 1 ? 2.2 : 1.4;
          ctx.fillRect(b.x, b.y, b.w, b.h);
          ctx.strokeRect(b.x, b.y, b.w, b.h);

          ctx.font = '700 8.5px JetBrains Mono, monospace';
          ctx.fillStyle = b.color;
          ctx.textAlign = 'center';
          ctx.fillText(b.kind, b.x + b.w / 2, b.y + 13);
        }

        // Power-ups
        for (const c of s.capsules) {
          const isRag = c.kind === 'RAG';
          ctx.fillStyle = isRag ? 'rgba(34, 211, 238, 0.22)' : 'rgba(245, 158, 11, 0.22)';
          ctx.strokeStyle = isRag ? '#22d3ee' : '#fbbf24';
          ctx.lineWidth = 1.5;
          ctx.fillRect(c.x - 22, c.y - 8, 44, 16);
          ctx.strokeRect(c.x - 22, c.y - 8, 44, 16);
          ctx.font = '800 8px JetBrains Mono, monospace';
          ctx.fillStyle = isRag ? '#a5f3fc' : '#fde68a';
          ctx.textAlign = 'center';
          ctx.fillText(c.kind, c.x, c.y + 3);
        }

        // Ball trail
        s.trail.forEach((pt, idx) => {
          const alpha = ((idx + 1) / s.trail.length) * 0.35;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, BALL_R * 0.75, 0, Math.PI * 2);
          ctx.fillStyle =
            s.slowTimer > 0
              ? `rgba(251, 191, 36, ${alpha})`
              : `rgba(34, 211, 238, ${alpha})`;
          ctx.fill();
        });

        // TRUTH ball
        ctx.beginPath();
        ctx.arc(s.ballX, s.ballY, BALL_R, 0, Math.PI * 2);
        ctx.fillStyle = s.slowTimer > 0 ? '#fde68a' : '#ffffff';
        ctx.shadowColor = s.slowTimer > 0 ? '#f59e0b' : '#22d3ee';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.font = '700 7.5px JetBrains Mono, monospace';
        ctx.fillStyle = '#a5f3fc';
        ctx.textAlign = 'center';
        ctx.fillText('TRUTH', s.ballX, s.ballY - 9);

        // SYSTEM PROMPT paddle
        ctx.fillStyle = s.ragTimer > 0 ? '#0e7490' : '#164e63';
        ctx.strokeStyle = s.ragTimer > 0 ? '#67e8f9' : '#22d3ee';
        ctx.lineWidth = 2;
        ctx.fillRect(s.paddleX - paddleW / 2, PADDLE_Y - PADDLE_H / 2, paddleW, PADDLE_H);
        ctx.strokeRect(s.paddleX - paddleW / 2, PADDLE_Y - PADDLE_H / 2, paddleW, PADDLE_H);

        ctx.font = '800 8px JetBrains Mono, monospace';
        ctx.fillStyle = '#e8f0f8';
        ctx.textAlign = 'center';
        ctx.fillText('SYSTEM PROMPT', s.paddleX, PADDLE_Y + 3);

        // End screens
        if (s.phase === 'won' || s.phase === 'lost') {
          ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 18px Inter, sans-serif';
          ctx.fillStyle = s.phase === 'won' ? '#4ade80' : '#fca5a5';
          ctx.fillText(
            s.phase === 'won' ? 'GROUND TRUTH VERIFIED ✓' : 'CONTEXT EXHAUSTED',
            CANVAS_W / 2,
            CANVAS_H / 2 - 10,
          );
          ctx.font = '700 13px JetBrains Mono, monospace';
          ctx.fillStyle = '#22d3ee';
          ctx.fillText(`SCORE: ${s.score}`, CANVAS_W / 2, CANVAS_H / 2 + 16);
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
          ragActive: s.ragTimer > 0,
          slowActive: s.slowTimer > 0,
          slowReady: s.slowCooldown <= 0,
          ballDocked: s.ballDocked,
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
        <div className="row-between">
          <div className="row">
            <span className="badge badge-cyan">
              <Sparkles size={14} />
              <span>Wave {hud.level}/3</span>
            </span>
            {hud.ragActive && <span className="badge badge-success">RAG WIDE</span>}
            {hud.slowActive && <span className="badge badge-amber">T=0.2 SLOW</span>}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 38, padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={resetGame}
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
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
            T=0.2{' '}
            <strong style={{ color: hud.slowReady ? 'var(--amber-bright)' : 'var(--muted)' }}>
              {hud.slowReady ? 'READY' : 'COOLDOWN'}
            </strong>
          </span>
        </div>

        <div className="game-canvas-box">
          <canvas
            ref={canvasRef}
            width={CANVAS_W * DPR}
            height={CANVAS_H * DPR}
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              draggingRef.current = true;
              movePaddleFromPointer(e.clientX);
              if (simRef.current.ballDocked) {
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
          {hud.ballDocked
            ? 'Premi LAUNCH (o tocca il canvas) per lanciare la sfera TRUTH!'
            : 'Trascina sul canvas o usa ← → per muovere SYSTEM PROMPT. Raccogli RAG e T=0.2.'}
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="LAUNCH"
          toneA="cyan"
          labelB="SLOW"
          toneB="amber"
          onChange={handleJoypadChange}
          onPressA={handleLaunch}
          onPressB={handleSlow}
        />
      </div>
    </div>
  );
}
