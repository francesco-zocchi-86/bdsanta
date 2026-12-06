import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, RotateCcw } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { DPadDirection, JoypadState } from '../../components/VirtualJoypad';

interface GridPt {
  x: number;
  y: number;
}

type ComponentKind = 'R_s' | 'C_dec';

interface PickupItem {
  x: number;
  y: number;
  kind: ComponentKind;
}

type BoardStatus = 'playing' | 'won' | 'fault';

const COLS = 19;
const ROWS = 15;
const CELL = 20;
const CANVAS_W = COLS * CELL; // 380
const CANVAS_H = ROWS * CELL; // 300
const DPR = 2;
const TARGET_COMPONENTS = 6;

const DIR_VECTORS: Record<DPadDirection, GridPt> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function isOpposite(a: DPadDirection, b: DPadDirection): boolean {
  return (
    (a === 'up' && b === 'down') ||
    (a === 'down' && b === 'up') ||
    (a === 'left' && b === 'right') ||
    (a === 'right' && b === 'left')
  );
}

function buildEmiBlocks(level: number): GridPt[] {
  const base: GridPt[] = [
    { x: 5, y: 3 },
    { x: 5, y: 4 },
    { x: 13, y: 10 },
    { x: 13, y: 11 },
  ];
  if (level >= 2) {
    base.push({ x: 12, y: 3 }, { x: 13, y: 3 }, { x: 6, y: 11 }, { x: 7, y: 11 });
  }
  if (level >= 3) {
    base.push({ x: 9, y: 4 }, { x: 9, y: 10 }, { x: 3, y: 8 }, { x: 15, y: 6 });
  }
  return base;
}

function findFreeCell(occupied: GridPt[]): GridPt {
  const blocked = new Set(occupied.map((p) => `${p.x},${p.y}`));
  const candidates: GridPt[] = [];
  for (let y = 1; y < ROWS - 1; y += 1) {
    for (let x = 1; x < COLS - 1; x += 1) {
      if (!blocked.has(`${x},${y}`)) {
        candidates.push({ x, y });
      }
    }
  }
  if (candidates.length === 0) {
    return { x: 1, y: 1 };
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function PcbDashGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boostHeldRef = useRef<boolean>(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const simRef = useRef({
    level: 1,
    score: 0,
    collected: 0,
    status: 'playing' as BoardStatus,
    dir: 'right' as DPadDirection,
    dirQueue: [] as DPadDirection[],
    trail: [
      { x: 4, y: 7 },
      { x: 3, y: 7 },
      { x: 2, y: 7 },
    ] as GridPt[],
    emi: buildEmiBlocks(1),
    pickup: { x: 10, y: 7, kind: 'R_s' as ComponentKind } as PickupItem,
    clkOut: null as GridPt | null,
    stepAccum: 0,
    pulseTime: 0,
    boostFlash: 0,
  });

  const [hud, setHud] = useState({
    level: 1,
    score: 0,
    collected: 0,
    status: 'playing' as BoardStatus,
    clkOutOpen: false,
    nextKind: 'R_s' as ComponentKind,
  });

  const initBoard = useCallback((level: number, keepScore: boolean) => {
    const s = simRef.current;
    s.level = level;
    if (!keepScore) {
      s.score = 0;
    }
    s.collected = 0;
    s.status = 'playing';
    s.dir = 'right';
    s.dirQueue = [];
    s.trail = [
      { x: 4, y: 7 },
      { x: 3, y: 7 },
      { x: 2, y: 7 },
    ];
    s.emi = buildEmiBlocks(level);
    const firstSpot = findFreeCell([...s.trail, ...s.emi]);
    s.pickup = { x: firstSpot.x, y: firstSpot.y, kind: 'R_s' };
    s.clkOut = null;
    s.stepAccum = 0;
    s.boostFlash = 0;
    setHud({
      level: s.level,
      score: s.score,
      collected: 0,
      status: 'playing',
      clkOutOpen: false,
      nextKind: 'R_s',
    });
  }, []);

  const handleDirectionTap = useCallback((dir: DPadDirection) => {
    const s = simRef.current;
    if (s.status !== 'playing') return;
    const lastPlanned = s.dirQueue.length > 0 ? s.dirQueue[s.dirQueue.length - 1] : s.dir;
    if (dir !== lastPlanned && !isOpposite(dir, lastPlanned) && s.dirQueue.length < 2) {
      s.dirQueue.push(dir);
    }
  }, []);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    boostHeldRef.current = state.actionA;
  }, []);

  const handlePressBoost = useCallback(() => {
    simRef.current.boostFlash = 0.35;
  }, []);

  const handlePressReset = useCallback(() => {
    const s = simRef.current;
    initBoard(s.status === 'won' ? s.level + 1 : s.level, s.status === 'won');
  }, [initBoard]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const s = simRef.current;
      s.pulseTime += dt;
      if (s.boostFlash > 0) s.boostFlash = Math.max(0, s.boostFlash - dt);

      if (s.status === 'playing') {
        const baseStepInterval = Math.max(0.115, 0.21 - (s.level - 1) * 0.022);
        const stepInterval = boostHeldRef.current ? baseStepInterval * 0.52 : baseStepInterval;
        s.stepAccum += dt;

        while (s.stepAccum >= stepInterval && s.status === 'playing') {
          s.stepAccum -= stepInterval;

          if (s.dirQueue.length > 0) {
            const nextDir = s.dirQueue.shift();
            if (nextDir && !isOpposite(nextDir, s.dir)) {
              s.dir = nextDir;
            }
          }

          const head = s.trail[0];
          const vec = DIR_VECTORS[s.dir];
          const nx = head.x + vec.x;
          const ny = head.y + vec.y;

          // Check boundary or EMI collision
          const hitWall = nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS;
          const hitEmi = s.emi.some((e) => e.x === nx && e.y === ny);
          const willGrow = nx === s.pickup.x && ny === s.pickup.y && s.collected < TARGET_COMPONENTS;
          const bodyToCheck = willGrow ? s.trail : s.trail.slice(0, -1);
          const hitSelf = bodyToCheck.some((seg) => seg.x === nx && seg.y === ny);

          if (hitWall || hitEmi || hitSelf) {
            s.status = 'fault';
            setHud({
              level: s.level,
              score: s.score,
              collected: s.collected,
              status: 'fault',
              clkOutOpen: s.clkOut !== null,
              nextKind: s.pickup.kind,
            });
            break;
          }

          const nextTrail = [{ x: nx, y: ny }, ...s.trail];

          if (s.clkOut && nx === s.clkOut.x && ny === s.clkOut.y) {
            s.trail = nextTrail;
            s.score += 350 + s.level * 100;
            s.status = 'won';
            setHud({
              level: s.level,
              score: s.score,
              collected: s.collected,
              status: 'won',
              clkOutOpen: true,
              nextKind: s.pickup.kind,
            });
            break;
          }

          if (willGrow) {
            s.trail = nextTrail;
            s.collected += 1;
            s.score += boostHeldRef.current ? 160 : 100;
            if (s.collected >= TARGET_COMPONENTS) {
              s.clkOut = findFreeCell([...s.trail, ...s.emi]);
            } else {
              const nextKind: ComponentKind = s.pickup.kind === 'R_s' ? 'C_dec' : 'R_s';
              const nextPos = findFreeCell([...s.trail, ...s.emi]);
              s.pickup = { x: nextPos.x, y: nextPos.y, kind: nextKind };
            }
            setHud({
              level: s.level,
              score: s.score,
              collected: s.collected,
              status: s.status,
              clkOutOpen: s.clkOut !== null,
              nextKind: s.pickup.kind,
            });
          } else {
            nextTrail.pop();
            s.trail = nextTrail;
          }
        }
      }

      // Draw PCB canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // Dark green/slate solder-mask background
        ctx.fillStyle = '#071a14';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Subtle PCB grid & copper ground vias
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.08)';
        ctx.lineWidth = 1;
        for (let c = 0; c <= COLS; c += 1) {
          ctx.beginPath();
          ctx.moveTo(c * CELL, 0);
          ctx.lineTo(c * CELL, CANVAS_H);
          ctx.stroke();
        }
        for (let r = 0; r <= ROWS; r += 1) {
          ctx.beginPath();
          ctx.moveTo(0, r * CELL);
          ctx.lineTo(CANVAS_W, r * CELL);
          ctx.stroke();
        }

        // Silkscreen labels
        ctx.font = '700 9px JetBrains Mono, monospace';
        ctx.fillStyle = 'rgba(134, 239, 172, 0.24)';
        ctx.fillText('U1_FPGA_CLK', 8, 14);
        ctx.fillText('Z0=50Ω', CANVAS_W - 46, 14);
        ctx.fillText(`REV_${s.level}.0`, 8, CANVAS_H - 7);

        // Board perimeter copper keepout frame
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, CANVAS_W - 2, CANVAS_H - 2);

        // EMI interference blocks
        for (const e of s.emi) {
          const px = e.x * CELL;
          const py = e.y * CELL;
          const pulse = 0.65 + 0.35 * Math.sin(s.pulseTime * 5 + e.x);
          ctx.fillStyle = `rgba(239, 68, 68, ${0.22 * pulse})`;
          ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(px + 2.5, py + 2.5, CELL - 5, CELL - 5);
          ctx.font = '700 7px JetBrains Mono, monospace';
          ctx.fillStyle = '#fca5a5';
          ctx.fillText('EMI', px + 3, py + 12.5);
        }

        // Pickup R_s / C_dec SMD pad
        if (s.collected < TARGET_COMPONENTS) {
          const px = s.pickup.x * CELL;
          const py = s.pickup.y * CELL;
          const isRes = s.pickup.kind === 'R_s';
          // Gold solder pads
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(px + 2, py + 5, 4, 10);
          ctx.fillRect(px + CELL - 6, py + 5, 4, 10);
          // SMD body
          ctx.fillStyle = isRes ? '#b45309' : '#0e7490';
          ctx.fillRect(px + 6, py + 5, CELL - 12, 10);
          ctx.font = '700 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#fef3c7';
          ctx.fillText(isRes ? 'R' : 'C', px + 7.5, py + 13);
        }

        // Golden CLK_OUT pad when unlocked
        if (s.clkOut) {
          const cx = s.clkOut.x * CELL + CELL / 2;
          const cy = s.clkOut.y * CELL + CELL / 2;
          const ringR = 9 + Math.sin(s.pulseTime * 7) * 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(s.clkOut.x * CELL + 2, s.clkOut.y * CELL + 2, CELL - 4, CELL - 4);
          ctx.font = '700 7px JetBrains Mono, monospace';
          ctx.fillStyle = '#071a14';
          ctx.fillText('OUT', s.clkOut.x * CELL + 3, s.clkOut.y * CELL + 12.5);
        }

        // Copper trace (snake body)
        if (s.trail.length > 1) {
          ctx.beginPath();
          s.trail.forEach((seg, idx) => {
            const sx = seg.x * CELL + CELL / 2;
            const sy = seg.y * CELL + CELL / 2;
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.strokeStyle = boostHeldRef.current ? '#fbbf24' : '#34d399';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();

          ctx.strokeStyle = boostHeldRef.current ? '#fef3c7' : '#22d3ee';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        // Clock pulse head
        const head = s.trail[0];
        const hx = head.x * CELL + CELL / 2;
        const hy = head.y * CELL + CELL / 2;
        ctx.beginPath();
        ctx.arc(hx, hy, 7, 0, Math.PI * 2);
        ctx.fillStyle =
          s.status === 'fault'
            ? '#ef4444'
            : boostHeldRef.current
              ? '#fbbf24'
              : '#22d3ee';
        ctx.shadowColor = s.status === 'fault' ? '#ef4444' : '#22d3ee';
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;

        // End overlays
        if (s.status === 'won') {
          ctx.fillStyle = 'rgba(7, 26, 20, 0.82)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.font = '800 18px Inter, sans-serif';
          ctx.fillStyle = '#4ade80';
          ctx.textAlign = 'center';
          ctx.fillText('TIMING CLOSED ✓', CANVAS_W / 2, CANVAS_H / 2 - 8);
          ctx.font = '600 12px JetBrains Mono, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.fillText('Premi RESET o Prossimo Livello', CANVAS_W / 2, CANVAS_H / 2 + 18);
          ctx.textAlign = 'left';
        } else if (s.status === 'fault') {
          ctx.fillStyle = 'rgba(20, 10, 14, 0.78)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.font = '800 17px Inter, sans-serif';
          ctx.fillStyle = '#fca5a5';
          ctx.textAlign = 'center';
          ctx.fillText('DRC VIOLATION · EMI / SHORT', CANVAS_W / 2, CANVAS_H / 2 - 8);
          ctx.font = '600 12px JetBrains Mono, monospace';
          ctx.fillStyle = '#cbd5e1';
          ctx.fillText('Premi RESET per riprovare la pista', CANVAS_W / 2, CANVAS_H / 2 + 18);
          ctx.textAlign = 'left';
        }

        ctx.restore();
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
            <span className="badge badge-success">
              <Cpu size={14} />
              <span>PCB Rev.{hud.level}</span>
            </span>
            {hud.clkOutOpen ? (
              <span className="badge badge-amber">CLK_OUT APERTO!</span>
            ) : (
              <span className="badge badge-cyan">
                Target: {hud.nextKind} ({hud.collected}/{TARGET_COMPONENTS})
              </span>
            )}
          </div>
          {hud.status === 'won' ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 38, padding: '4px 12px', fontSize: '0.8rem' }}
              onClick={() => initBoard(hud.level + 1, true)}
            >
              <CheckCircle2 size={14} />
              <span>Livello {hud.level + 1}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 38, padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={() => initBoard(hud.level, false)}
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span>
            SMD{' '}
            <strong style={{ color: 'var(--success)' }}>
              {hud.collected}/{TARGET_COMPONENTS}
            </strong>
          </span>
          <span>
            PIN{' '}
            <strong style={{ color: hud.clkOutOpen ? 'var(--amber-bright)' : 'var(--muted)' }}>
              {hud.clkOutOpen ? 'CLK_OUT READY' : 'LOCKED'}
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
              swipeStartRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              const start = swipeStartRef.current;
              swipeStartRef.current = null;
              if (!start) return;
              const dx = e.clientX - start.x;
              const dy = e.clientY - start.y;
              if (Math.hypot(dx, dy) < 16) return;
              if (Math.abs(dx) > Math.abs(dy)) {
                handleDirectionTap(dx > 0 ? 'right' : 'left');
              } else {
                handleDirectionTap(dy > 0 ? 'down' : 'up');
              }
            }}
          />
        </div>

        <div className="action-hint-box">
          {hud.clkOutOpen
            ? '6/6 componenti raccolti! Raggiungi il pad dorato CLK_OUT per chiudere il timing.'
            : 'Guida l’impulso clock con il D-Pad per raccogliere 6 R_s / C_dec evitando i blocchi EMI rossi.'}
        </div>

        <VirtualJoypad
          mode="4way"
          labelA="BOOST"
          toneA="amber"
          labelB="RESET"
          toneB="cyan"
          onChange={handleJoypadChange}
          onDirectionTap={handleDirectionTap}
          onPressA={handlePressBoost}
          onPressB={handlePressReset}
        />
      </div>
    </div>
  );
}
