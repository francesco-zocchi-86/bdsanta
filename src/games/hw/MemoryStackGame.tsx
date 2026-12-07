import { useCallback, useEffect, useRef, useState } from 'react';
import { HardDrive, Music, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { DPadDirection, JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

type BlockId = 'INT8' | 'FLOAT32' | 'DMA' | 'STRUCT' | 'FIFO' | 'HEAP' | 'STACK';

interface BlockDef {
  id: BlockId;
  color: string;
  glow: string;
  matrix: number[][];
}

const BLOCK_DEFS: Record<BlockId, BlockDef> = {
  INT8: {
    id: 'INT8',
    color: '#00E6FF',
    glow: 'rgba(0, 230, 255, 0.72)',
    matrix: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
  },
  FLOAT32: {
    id: 'FLOAT32',
    color: '#D4AF37',
    glow: 'rgba(212, 175, 55, 0.75)',
    matrix: [
      [1, 1],
      [1, 1],
    ],
  },
  DMA: {
    id: 'DMA',
    color: '#A855F7',
    glow: 'rgba(168, 85, 247, 0.72)',
    matrix: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
  },
  STRUCT: {
    id: 'STRUCT',
    color: '#10B981',
    glow: 'rgba(16, 185, 129, 0.72)',
    matrix: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
  },
  FIFO: {
    id: 'FIFO',
    color: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.72)',
    matrix: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
  },
  HEAP: {
    id: 'HEAP',
    color: '#F472B6',
    glow: 'rgba(244, 114, 182, 0.72)',
    matrix: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
  },
  STACK: {
    id: 'STACK',
    color: '#F6E29C',
    glow: 'rgba(246, 226, 156, 0.72)',
    matrix: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
  },
};

const ALL_BLOCK_IDS: readonly BlockId[] = [
  'INT8',
  'FLOAT32',
  'DMA',
  'STRUCT',
  'FIFO',
  'HEAP',
  'STACK',
];

const COLS = 10;
const ROWS = 16;
const CELL = 20;
const GRID_X = 44;
const GRID_Y = 8;
const GRID_W = COLS * CELL; // 200
const GRID_H = ROWS * CELL; // 320
const SIDE_X = GRID_X + GRID_W + 10;
const CANVAS_W = 368;
const CANVAS_H = 336;
const DPR = 2;

interface ActivePiece {
  id: BlockId;
  matrix: number[][];
  x: number;
  y: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FlashRow {
  row: number;
  timer: number;
}

function createEmptyGrid(): Array<Array<BlockId | null>> {
  return Array.from({ length: ROWS }, () => Array<BlockId | null>(COLS).fill(null));
}

function rotateMatrixCW(mat: number[][]): number[][] {
  const n = mat.length;
  const res: number[][] = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      res[c][n - 1 - r] = mat[r][c];
    }
  }
  return res;
}

function shuffledBag(): BlockId[] {
  const bag = [...ALL_BLOCK_IDS];
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return bag;
}

function collides(
  grid: Array<Array<BlockId | null>>,
  matrix: number[][],
  px: number,
  py: number,
): boolean {
  for (let r = 0; r < matrix.length; r += 1) {
    for (let c = 0; c < matrix[r].length; c += 1) {
      if (!matrix[r][c]) continue;
      const gx = px + c;
      const gy = py + r;
      if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
      if (gy >= 0 && grid[gy][gx] !== null) return true;
    }
  }
  return false;
}

function spawnPiece(id: BlockId): ActivePiece {
  const def = BLOCK_DEFS[id];
  const matrix = def.matrix.map((row) => [...row]);
  const x = Math.floor((COLS - matrix[0].length) / 2);
  return { id, matrix, x, y: -1 };
}

export function MemoryStackGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const synthRef = useRef<ChiptuneSynth | null>(null);

  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const sfxOnRef = useRef<boolean>(true);
  sfxOnRef.current = sfxOn;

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

  const gestureRef = useRef<{
    startX: number;
    startY: number;
    lastStepX: number;
    moved: boolean;
    dropped: boolean;
  } | null>(null);

  const simRef = useRef({
    grid: createEmptyGrid(),
    bag: [] as BlockId[],
    current: spawnPiece('INT8'),
    nextId: 'DMA' as BlockId,
    score: 0,
    bestScore: 0,
    lines: 0,
    level: 1,
    gameOver: false,
    fallAccum: 0,
    dasDir: 0 as -1 | 0 | 1,
    dasTimer: 0,
    arrTimer: 0,
    softDropHeld: false,
    flashRows: [] as FlashRow[],
    bannerText: '',
    bannerTimer: 0,
    particles: [] as Particle[],
    pulseTime: 0,
  });

  const [hud, setHud] = useState({
    score: 0,
    bestScore: 0,
    lines: 0,
    level: 1,
    nextId: 'DMA' as BlockId,
    currentId: 'INT8' as BlockId,
    gameOver: false,
  });

  const syncHud = useCallback(() => {
    const s = simRef.current;
    setHud({
      score: s.score,
      bestScore: s.bestScore,
      lines: s.lines,
      level: s.level,
      nextId: s.nextId,
      currentId: s.current.id,
      gameOver: s.gameOver,
    });
  }, []);

  const drawNextFromBag = (s: typeof simRef.current): BlockId => {
    if (s.bag.length === 0) {
      s.bag = shuffledBag();
    }
    return s.bag.pop() ?? 'INT8';
  };

  const resetGame = useCallback(() => {
    const s = simRef.current;
    s.grid = createEmptyGrid();
    s.bag = shuffledBag();
    const firstId = drawNextFromBag(s);
    const nextId = drawNextFromBag(s);
    s.current = spawnPiece(firstId);
    s.nextId = nextId;
    s.score = 0;
    s.lines = 0;
    s.level = 1;
    s.gameOver = false;
    s.fallAccum = 0;
    s.dasDir = 0;
    s.dasTimer = 0;
    s.arrTimer = 0;
    s.flashRows = [];
    s.bannerText = '';
    s.bannerTimer = 0;
    s.particles = [];
    syncHud();
  }, [syncHud]);

  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    synth.startMusic('hex-calm');
    resetGame();
    return () => {
      synth.dispose();
      synthRef.current = null;
    };
  }, [resetGame]);

  const toggleMusic = () => {
    const synth = synthRef.current;
    if (!synth) return;
    if (musicOn) {
      synth.stopMusic();
      setMusicOn(false);
    } else {
      synth.startMusic('hex-calm');
      setMusicOn(true);
    }
  };

  const tryMove = useCallback((dx: number, dy: number): boolean => {
    const s = simRef.current;
    if (s.gameOver) return false;
    if (!collides(s.grid, s.current.matrix, s.current.x + dx, s.current.y + dy)) {
      s.current.x += dx;
      s.current.y += dy;
      return true;
    }
    return false;
  }, []);

  const tryRotate = useCallback(() => {
    const s = simRef.current;
    if (s.gameOver) return;
    if (s.current.id === 'FLOAT32') return; // 2x2 square doesn't change
    const rotated = rotateMatrixCW(s.current.matrix);
    const kicks = [
      { dx: 0, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: -2, dy: 0 },
      { dx: 2, dy: 0 },
      { dx: 0, dy: -1 },
    ];
    for (const k of kicks) {
      if (!collides(s.grid, rotated, s.current.x + k.dx, s.current.y + k.dy)) {
        s.current.matrix = rotated;
        s.current.x += k.dx;
        s.current.y += k.dy;
        if (sfxOnRef.current) synthRef.current?.playBlip(true);
        return;
      }
    }
  }, []);

  const lockCurrentPiece = useCallback(() => {
    const s = simRef.current;
    const { matrix, x, y, id } = s.current;
    let overflowed = false;

    for (let r = 0; r < matrix.length; r += 1) {
      for (let c = 0; c < matrix[r].length; c += 1) {
        if (!matrix[r][c]) continue;
        const gx = x + c;
        const gy = y + r;
        if (gy < 0) {
          overflowed = true;
        } else if (gy < ROWS && gx >= 0 && gx < COLS) {
          s.grid[gy][gx] = id;
        }
      }
    }

    if (overflowed) {
      s.gameOver = true;
      s.bestScore = Math.max(s.bestScore, s.score);
      if (sfxOnRef.current) synthRef.current?.playFail();
      syncHud();
      return;
    }

    // Check completed rows
    const fullRows: number[] = [];
    for (let r = 0; r < ROWS; r += 1) {
      if (s.grid[r].every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length > 0) {
      const clearSet = new Set(fullRows);
      for (const r of fullRows) {
        s.flashRows.push({ row: r, timer: 0.34 });
        for (let c = 0; c < COLS; c += 1) {
          const cellId = s.grid[r][c];
          const color = cellId ? BLOCK_DEFS[cellId].color : '#22d3ee';
          const px = GRID_X + c * CELL + CELL / 2;
          const py = GRID_Y + r * CELL + CELL / 2;
          for (let p = 0; p < 3; p += 1) {
            s.particles.push({
              x: px,
              y: py,
              vx: (Math.random() - 0.5) * 140,
              vy: -30 - Math.random() * 90,
              life: 0.5,
              maxLife: 0.5,
              color,
            });
          }
        }
      }

      const remaining = s.grid.filter((_, idx) => !clearSet.has(idx));
      while (remaining.length < ROWS) {
        remaining.unshift(Array<BlockId | null>(COLS).fill(null));
      }
      s.grid = remaining;

      const lineScores = [0, 100, 300, 500, 800];
      const cleared = fullRows.length;
      const prevLevel = s.level;
      s.lines += cleared;
      s.score += (lineScores[cleared] ?? 800) * s.level;
      s.level = Math.min(8, 1 + Math.floor(s.lines / 6));
      s.bestScore = Math.max(s.bestScore, s.score);

      s.bannerText =
        cleared === 4
          ? 'FREE(4) · DEFRAG TETRIS!'
          : cleared >= 2
            ? `DEFRAG x${cleared} · FREE()`
            : 'FREE() · 16B FREED';
      s.bannerTimer = 1.25;

      if (sfxOnRef.current) {
        if (s.level > prevLevel || cleared === 4) {
          synthRef.current?.playLevelUp();
        } else {
          synthRef.current?.playPoint();
        }
      }
    } else {
      s.score += 10;
      s.bestScore = Math.max(s.bestScore, s.score);
      if (sfxOnRef.current) synthRef.current?.playBlip(false);
    }

    // Spawn next piece
    const nextSpawn = spawnPiece(s.nextId);
    s.nextId = drawNextFromBag(s);
    if (collides(s.grid, nextSpawn.matrix, nextSpawn.x, nextSpawn.y + 1) && collides(s.grid, nextSpawn.matrix, nextSpawn.x, nextSpawn.y)) {
      s.current = nextSpawn;
      s.gameOver = true;
      if (sfxOnRef.current) synthRef.current?.playFail();
    } else {
      s.current = nextSpawn;
    }
    s.fallAccum = 0;
    syncHud();
  }, [syncHud]);

  const hardDrop = useCallback(() => {
    const s = simRef.current;
    if (s.gameOver) return;
    let droppedRows = 0;
    while (!collides(s.grid, s.current.matrix, s.current.x, s.current.y + 1)) {
      s.current.y += 1;
      droppedRows += 1;
    }
    s.score += droppedRows * 2;
    s.bestScore = Math.max(s.bestScore, s.score);
    lockCurrentPiece();
  }, [lockCurrentPiece]);

  const handleDirectionTap = useCallback(
    (dir: DPadDirection) => {
      const s = simRef.current;
      if (s.gameOver) return;
      if (dir === 'left') {
        if (tryMove(-1, 0) && sfxOnRef.current) synthRef.current?.playBlip(false);
        s.dasDir = -1;
        s.dasTimer = 0.165;
        s.arrTimer = 0;
      } else if (dir === 'right') {
        if (tryMove(1, 0) && sfxOnRef.current) synthRef.current?.playBlip(false);
        s.dasDir = 1;
        s.dasTimer = 0.165;
        s.arrTimer = 0;
      }
    },
    [tryMove],
  );

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
    const s = simRef.current;
    if (!state.left && !state.right) {
      s.dasDir = 0;
    } else if (state.left && !state.right && s.dasDir !== -1) {
      s.dasDir = -1;
      s.dasTimer = 0.165;
      s.arrTimer = 0;
    } else if (state.right && !state.left && s.dasDir !== 1) {
      s.dasDir = 1;
      s.dasTimer = 0.165;
      s.arrTimer = 0;
    }
  }, []);

  // Extra keyboard shortcuts (ArrowUp/W rotate, ArrowDown/S soft drop)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        tryRotate();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        simRef.current.softDropHeld = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        simRef.current.softDropHeld = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [tryRotate]);

  // Main 60fps simulation + canvas render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const drawCell = (
      ctx: CanvasRenderingContext2D,
      px: number,
      py: number,
      color: string,
      glow: string,
    ) => {
      const x = px + 1.2;
      const y = py + 1.2;
      const s = CELL - 2.4;
      ctx.save();
      ctx.shadowColor = glow;
      ctx.shadowBlur = 7;

      // 3D beveled glass/metal module gradient
      const modGrad = ctx.createLinearGradient(x, y, x + s, y + s);
      modGrad.addColorStop(0, color);
      modGrad.addColorStop(0.65, '#172434');
      modGrad.addColorStop(1, '#0B1220');
      ctx.fillStyle = modGrad;
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, 3);
      ctx.fill();

      ctx.shadowBlur = 0;
      // Top-left metallic/glass chamfer highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 1);
      ctx.lineTo(x + s - 2, y + 1);
      ctx.lineTo(x + s - 4, y + 4);
      ctx.lineTo(x + 4, y + 4);
      ctx.closePath();
      ctx.fill();

      // Inner colored glass core
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.68;
      ctx.fillRect(x + 3.5, y + 4.5, s - 7, s - 8);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.strokeRect(x, y, s, s);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const s = simRef.current;
      s.pulseTime += dt;

      if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - dt);

      if (s.flashRows.length > 0) {
        s.flashRows = s.flashRows
          .map((fr) => ({ ...fr, timer: fr.timer - dt }))
          .filter((fr) => fr.timer > 0);
      }

      if (s.particles.length > 0) {
        s.particles = s.particles
          .map((p) => ({
            ...p,
            x: p.x + p.vx * dt,
            y: p.y + p.vy * dt,
            vy: p.vy + 220 * dt,
            life: p.life - dt,
          }))
          .filter((p) => p.life > 0);
      }

      if (!s.gameOver) {
        // Horizontal auto-repeat (DAS/ARR)
        if (s.dasDir !== 0 && (joypadRef.current.left || joypadRef.current.right)) {
          if (s.dasTimer > 0) {
            s.dasTimer -= dt;
          } else {
            s.arrTimer -= dt;
            if (s.arrTimer <= 0) {
              s.arrTimer = 0.062;
              tryMove(s.dasDir, 0);
            }
          }
        }

        // Gentle progressive gravity (Lv.1 = 0.72s down to Lv.8 = 0.22s)
        const baseInterval = Math.max(0.22, 0.72 - (s.level - 1) * 0.07);
        const interval = s.softDropHeld ? Math.min(0.075, baseInterval * 0.2) : baseInterval;
        s.fallAccum += dt;

        while (s.fallAccum >= interval && !s.gameOver) {
          s.fallAccum -= interval;
          if (!tryMove(0, 1)) {
            lockCurrentPiece();
          }
        }
      }

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // Background Wafer Chamber Chassis
        ctx.fillStyle = '#0B1220';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Wafer Memory Grid Chamber
        const chamberGrad = ctx.createLinearGradient(GRID_X, GRID_Y, GRID_X, GRID_Y + GRID_H);
        chamberGrad.addColorStop(0, '#111C2D');
        chamberGrad.addColorStop(1, '#080E1A');
        ctx.fillStyle = chamberGrad;
        ctx.fillRect(GRID_X, GRID_Y, GRID_W, GRID_H);

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.08)';
        ctx.lineWidth = 1;
        for (let c = 0; c <= COLS; c += 1) {
          ctx.beginPath();
          ctx.moveTo(GRID_X + c * CELL, GRID_Y);
          ctx.lineTo(GRID_X + c * CELL, GRID_Y + GRID_H);
          ctx.stroke();
        }
        for (let r = 0; r <= ROWS; r += 1) {
          ctx.beginPath();
          ctx.moveTo(GRID_X, GRID_Y + r * CELL);
          ctx.lineTo(GRID_X + GRID_W, GRID_Y + r * CELL);
          ctx.stroke();
        }

        // Hex Addresses 0x00..0xF0 on left margin
        ctx.font = '700 9.5px JetBrains Mono, monospace';
        ctx.textAlign = 'right';
        for (let r = 0; r < ROWS; r += 1) {
          const addr = `0x${(r * 16).toString(16).toUpperCase().padStart(2, '0')}`;
          const rowOccupied = s.grid[r].some((cell) => cell !== null);
          ctx.fillStyle = rowOccupied ? '#67e8f9' : 'rgba(142, 164, 188, 0.55)';
          ctx.fillText(addr, GRID_X - 6, GRID_Y + r * CELL + 13.5);
        }
        ctx.textAlign = 'left';

        // Champagne Gold #D4AF37 Wafer Chamber Frame
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.78)';
        ctx.lineWidth = 2;
        ctx.strokeRect(GRID_X, GRID_Y, GRID_W, GRID_H);

        // Placed blocks in RAM
        for (let r = 0; r < ROWS; r += 1) {
          for (let c = 0; c < COLS; c += 1) {
            const cellId = s.grid[r][c];
            if (!cellId) continue;
            const def = BLOCK_DEFS[cellId];
            drawCell(ctx, GRID_X + c * CELL, GRID_Y + r * CELL, def.color, def.glow);
          }
        }

        // Ghost piece (dashed landing outline)
        if (!s.gameOver) {
          let ghostY = s.current.y;
          while (!collides(s.grid, s.current.matrix, s.current.x, ghostY + 1)) {
            ghostY += 1;
          }
          const def = BLOCK_DEFS[s.current.id];
          ctx.save();
          ctx.strokeStyle = def.color;
          ctx.globalAlpha = 0.48;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([3, 3]);
          for (let r = 0; r < s.current.matrix.length; r += 1) {
            for (let c = 0; c < s.current.matrix[r].length; c += 1) {
              if (!s.current.matrix[r][c]) continue;
              const gy = ghostY + r;
              if (gy < 0) continue;
              const px = GRID_X + (s.current.x + c) * CELL;
              const py = GRID_Y + gy * CELL;
              ctx.strokeRect(px + 2, py + 2, CELL - 4, CELL - 4);
            }
          }
          ctx.restore();

          // Active falling piece
          for (let r = 0; r < s.current.matrix.length; r += 1) {
            for (let c = 0; c < s.current.matrix[r].length; c += 1) {
              if (!s.current.matrix[r][c]) continue;
              const gy = s.current.y + r;
              if (gy < 0) continue;
              drawCell(
                ctx,
                GRID_X + (s.current.x + c) * CELL,
                GRID_Y + gy * CELL,
                def.color,
                def.glow,
              );
            }
          }
        }

        // Row Defrag Flash Animation
        for (const fr of s.flashRows) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, fr.timer * 3);
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(GRID_X + 1, GRID_Y + fr.row * CELL + 1, GRID_W - 2, CELL - 2);
          ctx.restore();
        }

        // Particles
        for (const p of s.particles) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
          ctx.restore();
        }

        // Right Sidebar inside Canvas: NEXT BLOCK + RAM CLK + STATS
        const sideW = CANVAS_W - SIDE_X - 8;
        ctx.fillStyle = '#0c1624';
        ctx.fillRect(SIDE_X, GRID_Y, sideW, 108);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(SIDE_X, GRID_Y, sideW, 108);

        ctx.font = '800 9px JetBrains Mono, monospace';
        ctx.fillStyle = '#67e8f9';
        ctx.fillText('NEXT BLOCK', SIDE_X + 8, GRID_Y + 15);

        const nextDef = BLOCK_DEFS[s.nextId];
        ctx.font = '800 10px JetBrains Mono, monospace';
        ctx.fillStyle = nextDef.color;
        ctx.fillText(nextDef.id, SIDE_X + 8, GRID_Y + 30);

        const previewCell = 15;
        const pMat = nextDef.matrix;
        const pCols = pMat[0].length;
        const pRows = pMat.length;
        const pOffX = SIDE_X + (sideW - pCols * previewCell) / 2;
        const pOffY = GRID_Y + 42 + ((4 - pRows) * previewCell) / 2;
        for (let r = 0; r < pRows; r += 1) {
          for (let c = 0; c < pCols; c += 1) {
            if (!pMat[r][c]) continue;
            ctx.fillStyle = nextDef.color;
            ctx.fillRect(
              pOffX + c * previewCell + 1,
              pOffY + r * previewCell + 1,
              previewCell - 2,
              previewCell - 2,
            );
          }
        }

        // Active Type Box
        const curDef = BLOCK_DEFS[s.current.id];
        ctx.fillStyle = '#0c1624';
        ctx.fillRect(SIDE_X, GRID_Y + 118, sideW, 56);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.strokeRect(SIDE_X, GRID_Y + 118, sideW, 56);
        ctx.font = '700 8.5px JetBrains Mono, monospace';
        ctx.fillStyle = '#8ea4bc';
        ctx.fillText('ALLOCATING', SIDE_X + 8, GRID_Y + 134);
        ctx.font = '800 12px JetBrains Mono, monospace';
        ctx.fillStyle = curDef.color;
        ctx.fillText(curDef.id, SIDE_X + 8, GRID_Y + 154);

        // RAM CLK Level & Defrag Counter
        ctx.fillStyle = '#0c1624';
        ctx.fillRect(SIDE_X, GRID_Y + 184, sideW, 136);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.strokeRect(SIDE_X, GRID_Y + 184, sideW, 136);

        ctx.font = '700 8.5px JetBrains Mono, monospace';
        ctx.fillStyle = '#8ea4bc';
        ctx.fillText('RAM CLK', SIDE_X + 8, GRID_Y + 202);
        ctx.font = '800 13px JetBrains Mono, monospace';
        ctx.fillStyle = '#4ade80';
        ctx.fillText(`Lv.${s.level}/8`, SIDE_X + 8, GRID_Y + 220);

        ctx.font = '700 8.5px JetBrains Mono, monospace';
        ctx.fillStyle = '#8ea4bc';
        ctx.fillText('FREED ROWS', SIDE_X + 8, GRID_Y + 244);
        ctx.font = '800 13px JetBrains Mono, monospace';
        ctx.fillStyle = '#fbbf24';
        ctx.fillText(`${s.lines}`, SIDE_X + 8, GRID_Y + 262);

        ctx.font = '700 8.5px JetBrains Mono, monospace';
        ctx.fillStyle = '#8ea4bc';
        ctx.fillText('BEST', SIDE_X + 8, GRID_Y + 286);
        ctx.font = '800 12px JetBrains Mono, monospace';
        ctx.fillStyle = '#e8f0f8';
        ctx.fillText(`${s.bestScore}`, SIDE_X + 8, GRID_Y + 304);

        // FREE() / DEFRAG! Banner
        if (s.bannerTimer > 0 && !s.gameOver) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.4);
          ctx.fillStyle = 'rgba(6, 12, 20, 0.88)';
          ctx.fillRect(GRID_X + 10, GRID_Y + 24, GRID_W - 20, 26);
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(GRID_X + 10, GRID_Y + 24, GRID_W - 20, 26);
          ctx.font = '800 11px JetBrains Mono, monospace';
          ctx.fillStyle = '#4ade80';
          ctx.textAlign = 'center';
          ctx.fillText(s.bannerText, GRID_X + GRID_W / 2, GRID_Y + 41);
          ctx.restore();
        }

        // Soft Game Over Overlay
        if (s.gameOver) {
          ctx.fillStyle = 'rgba(8, 12, 20, 0.84)';
          ctx.fillRect(GRID_X, GRID_Y, GRID_W, GRID_H);
          ctx.textAlign = 'center';
          ctx.font = '800 15px JetBrains Mono, monospace';
          ctx.fillStyle = '#fb7185';
          ctx.fillText('OUT OF MEMORY', GRID_X + GRID_W / 2, GRID_Y + GRID_H / 2 - 18);
          ctx.font = '700 11px JetBrains Mono, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.fillText(`SCORE ${s.score} · ${s.lines} ROWS`, GRID_X + GRID_W / 2, GRID_Y + GRID_H / 2 + 4);
          ctx.fillStyle = '#67e8f9';
          ctx.fillText('Tocca Riprova', GRID_X + GRID_W / 2, GRID_Y + GRID_H / 2 + 26);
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
  }, [lockCurrentPiece, tryMove]);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 9 }}>
        <div className="row-between" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="badge badge-cyan mono">
              <HardDrive size={14} />
              <span>RAM DEFRAG</span>
            </span>
            <span className="badge badge-success mono">CLK Lv.{hud.level}</span>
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
              className={`btn ${hud.gameOver ? 'btn-primary' : 'btn-secondary'}`}
              onClick={resetGame}
              style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.76rem' }}
            >
              <RotateCcw size={13} />
              <span>{hud.gameOver ? 'Riprova' : 'Reset'}</span>
            </button>
          </div>
        </div>

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span>
            DEFRAG <strong style={{ color: 'var(--success)' }}>{hud.lines}</strong>
          </span>
          <span>
            NEXT <strong style={{ color: BLOCK_DEFS[hud.nextId].color }}>{hud.nextId}</strong>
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
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
            onPointerDown={(e) => {
              gestureRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                lastStepX: e.clientX,
                moved: false,
                dropped: false,
              };
            }}
            onPointerMove={(e) => {
              const g = gestureRef.current;
              if (!g || simRef.current.gameOver) return;
              const dxStep = e.clientX - g.lastStepX;
              const dyTotal = e.clientY - g.startY;
              if (Math.abs(dxStep) >= 22) {
                const dir = dxStep > 0 ? 1 : -1;
                if (tryMove(dir, 0) && sfxOnRef.current) synthRef.current?.playBlip(false);
                g.lastStepX = e.clientX;
                g.moved = true;
              } else if (!g.dropped && dyTotal >= 44 && Math.abs(e.clientX - g.startX) < 30) {
                g.dropped = true;
                g.moved = true;
                hardDrop();
              }
            }}
            onPointerUp={(e) => {
              const g = gestureRef.current;
              gestureRef.current = null;
              if (!g) return;
              if (simRef.current.gameOver) {
                resetGame();
                return;
              }
              if (!g.moved && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < 12) {
                tryRotate();
              }
            }}
          />
        </div>

        <div className="action-hint-box" style={{ fontSize: '0.78rem', padding: '8px 10px' }}>
          Tap sul canvas o <strong>ROT</strong> per ruotare (wall-kick), <strong>DROP</strong> o
          swipe giù per allocazione rapida!
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="ROT"
          toneA="cyan"
          labelB="DROP"
          toneB="amber"
          onChange={handleJoypadChange}
          onDirectionTap={handleDirectionTap}
          onPressA={tryRotate}
          onPressB={hardDrop}
        />
      </div>
    </div>
  );
}
