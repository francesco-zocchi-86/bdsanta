import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Music, RotateCcw, Shield, Timer, Volume2, VolumeX } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { DPadDirection, JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

interface GridPt {
  x: number;
  y: number;
}

type ComponentKind = 'R_s' | 'C_dec';
type PowerUpKind = 'slow' | 'shield';

interface PickupItem {
  x: number;
  y: number;
  kind: ComponentKind;
}

interface PowerUpItem {
  x: number;
  y: number;
  kind: PowerUpKind;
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

interface BoardConfig {
  level: number;
  code: string;
  title: string;
  emi: GridPt[];
  ics: Array<{ label: string; gx: number; gy: number; gw: number; gh: number }>;
}

type BoardStatus = 'playing' | 'won' | 'fault';

const COLS = 19;
const ROWS = 15;
const CELL = 20;
const CANVAS_W = COLS * CELL; // 380
const CANVAS_H = ROWS * CELL; // 300
const DPR = 2;
const TARGET_COMPONENTS = 6;
const MAX_LEVELS = 5;

const BOARDS: readonly BoardConfig[] = [
  {
    level: 1,
    code: 'AUDIO_PRE',
    title: 'Rev.1 · Audio Front-End',
    emi: [
      { x: 6, y: 3 },
      { x: 6, y: 4 },
      { x: 12, y: 10 },
      { x: 12, y: 11 },
    ],
    ics: [
      { label: 'DSP', gx: 2, gy: 2, gw: 2, gh: 2 },
      { label: 'FPGA', gx: 14, gy: 2, gw: 3, gh: 2 },
      { label: 'PLL', gx: 8, gy: 11, gw: 2, gh: 2 },
    ],
  },
  {
    level: 2,
    code: 'DSP_CORE',
    title: 'Rev.2 · DSP Matrix',
    emi: [
      { x: 7, y: 3 },
      { x: 8, y: 3 },
      { x: 11, y: 3 },
      { x: 12, y: 3 },
      { x: 7, y: 11 },
      { x: 8, y: 11 },
      { x: 11, y: 11 },
      { x: 12, y: 11 },
    ],
    ics: [
      { label: 'DSP', gx: 9, gy: 6, gw: 2, gh: 2 },
      { label: 'FPGA', gx: 2, gy: 10, gw: 3, gh: 2 },
      { label: 'PLL', gx: 14, gy: 2, gw: 2, gh: 2 },
    ],
  },
  {
    level: 3,
    code: 'FPGA_FABRIC',
    title: 'Rev.3 · FPGA Routing',
    emi: [
      { x: 5, y: 2 },
      { x: 5, y: 3 },
      { x: 9, y: 4 },
      { x: 9, y: 5 },
      { x: 9, y: 9 },
      { x: 9, y: 10 },
      { x: 13, y: 11 },
      { x: 13, y: 12 },
      { x: 14, y: 6 },
      { x: 15, y: 6 },
    ],
    ics: [
      { label: 'FPGA', gx: 11, gy: 2, gw: 3, gh: 2 },
      { label: 'DSP', gx: 2, gy: 11, gw: 2, gh: 2 },
      { label: 'PLL', gx: 15, gy: 9, gw: 2, gh: 2 },
    ],
  },
  {
    level: 4,
    code: 'PLL_CLOCK',
    title: 'Rev.4 · High-Speed PLL',
    emi: [
      { x: 6, y: 2 },
      { x: 6, y: 3 },
      { x: 6, y: 11 },
      { x: 6, y: 12 },
      { x: 12, y: 2 },
      { x: 12, y: 3 },
      { x: 12, y: 11 },
      { x: 12, y: 12 },
      { x: 9, y: 5 },
      { x: 9, y: 9 },
      { x: 15, y: 7 },
      { x: 15, y: 8 },
    ],
    ics: [
      { label: 'PLL', gx: 8, gy: 6, gw: 3, gh: 2 },
      { label: 'DSP', gx: 2, gy: 2, gw: 2, gh: 2 },
      { label: 'FPGA', gx: 14, gy: 10, gw: 3, gh: 2 },
    ],
  },
  {
    level: 5,
    code: 'MASTER_BUS',
    title: 'Rev.5 · Master 8-Layer',
    emi: [
      { x: 5, y: 3 },
      { x: 6, y: 3 },
      { x: 12, y: 3 },
      { x: 13, y: 3 },
      { x: 5, y: 11 },
      { x: 6, y: 11 },
      { x: 12, y: 11 },
      { x: 13, y: 11 },
      { x: 9, y: 2 },
      { x: 9, y: 5 },
      { x: 9, y: 9 },
      { x: 9, y: 12 },
      { x: 15, y: 5 },
      { x: 15, y: 9 },
    ],
    ics: [
      { label: 'FPGA', gx: 7, gy: 6, gw: 2, gh: 2 },
      { label: 'DSP', gx: 11, gy: 6, gw: 2, gh: 2 },
      { label: 'PLL', gx: 2, gy: 11, gw: 2, gh: 2 },
    ],
  },
];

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
  const synthRef = useRef<ChiptuneSynth | null>(null);
  const boostHeldRef = useRef<boolean>(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const sfxOnRef = useRef<boolean>(true);
  sfxOnRef.current = sfxOn;

  const simRef = useRef({
    level: 1,
    score: 0,
    collected: 0,
    status: 'playing' as BoardStatus,
    waitingStart: true,
    dir: 'right' as DPadDirection,
    dirQueue: [] as DPadDirection[],
    trail: [
      { x: 4, y: 7 },
      { x: 3, y: 7 },
      { x: 2, y: 7 },
    ] as GridPt[],
    emi: BOARDS[0].emi.map((p) => ({ ...p })),
    pickup: { x: 10, y: 7, kind: 'R_s' as ComponentKind } as PickupItem,
    powerUp: { x: 8, y: 4, kind: 'shield' as PowerUpKind } as PowerUpItem | null,
    clkOut: null as GridPt | null,
    slowTimer: 0,
    hasShield: false,
    sparks: [] as Spark[],
    stepAccum: 0,
    pulseTime: 0,
    boostFlash: 0,
    bannerText: '',
    bannerTimer: 0,
  });

  const [hud, setHud] = useState({
    level: 1,
    score: 0,
    collected: 0,
    status: 'playing' as BoardStatus,
    clkOutOpen: false,
    nextKind: 'R_s' as ComponentKind,
    slowLeft: 0,
    hasShield: false,
  });

  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    synth.startMusic('hex-groove');
    return () => {
      synth.dispose();
      synthRef.current = null;
    };
  }, []);

  const syncHudFromSim = useCallback(() => {
    const s = simRef.current;
    setHud({
      level: s.level,
      score: s.score,
      collected: s.collected,
      status: s.status,
      clkOutOpen: s.clkOut !== null,
      nextKind: s.pickup.kind,
      slowLeft: Math.ceil(s.slowTimer),
      hasShield: s.hasShield,
    });
  }, []);

  const spawnSparks = (gx: number, gy: number, color: string, count = 10) => {
    const s = simRef.current;
    const cx = gx * CELL + CELL / 2;
    const cy = gy * CELL + CELL / 2;
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 45 + Math.random() * 75;
      s.sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45,
        maxLife: 0.45,
        color,
      });
    }
  };

  const initBoard = useCallback(
    (level: number, keepScore: boolean) => {
      const clampedLv = Math.max(1, Math.min(MAX_LEVELS, level));
      const cfg = BOARDS[clampedLv - 1];
      const s = simRef.current;
      s.level = clampedLv;
      if (!keepScore) {
        s.score = 0;
      }
      s.collected = 0;
      s.status = 'playing';
      s.waitingStart = true;
      s.dir = 'right';
      s.dirQueue = [];
      s.trail = [
        { x: 4, y: 7 },
        { x: 3, y: 7 },
        { x: 2, y: 7 },
      ];
      s.emi = cfg.emi.map((p) => ({ ...p }));
      const firstSpot = findFreeCell([...s.trail, ...s.emi]);
      s.pickup = { x: firstSpot.x, y: firstSpot.y, kind: 'R_s' };
      const pwrSpot = findFreeCell([...s.trail, ...s.emi, firstSpot]);
      s.powerUp = {
        x: pwrSpot.x,
        y: pwrSpot.y,
        kind: clampedLv % 2 === 1 ? 'shield' : 'slow',
      };
      s.clkOut = null;
      s.slowTimer = 0;
      s.hasShield = false;
      s.sparks = [];
      s.stepAccum = 0;
      s.boostFlash = 0;
      s.bannerText = cfg.title;
      s.bannerTimer = 1.6;
      syncHudFromSim();
    },
    [syncHudFromSim],
  );

  useEffect(() => {
    initBoard(1, false);
  }, [initBoard]);

  const toggleMusic = () => {
    const synth = synthRef.current;
    if (!synth) return;
    if (musicOn) {
      synth.stopMusic();
      setMusicOn(false);
    } else {
      synth.startMusic('hex-groove');
      setMusicOn(true);
    }
  };

  const handleDirectionTap = useCallback((dir: DPadDirection) => {
    const s = simRef.current;
    if (s.status !== 'playing') return;
    if (s.waitingStart) {
      if (!isOpposite(dir, s.dir)) {
        s.dir = dir;
        s.waitingStart = false;
        s.stepAccum = 0;
      }
      return;
    }
    const lastPlanned = s.dirQueue.length > 0 ? s.dirQueue[s.dirQueue.length - 1] : s.dir;
    if (dir !== lastPlanned && !isOpposite(dir, lastPlanned) && s.dirQueue.length < 2) {
      s.dirQueue.push(dir);
    }
  }, []);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    boostHeldRef.current = state.actionA;
    const s = simRef.current;
    if (s.status === 'playing' && s.waitingStart) {
      if (state.up) handleDirectionTap('up');
      else if (state.down) handleDirectionTap('down');
      else if (state.right) handleDirectionTap('right');
      else if (state.left) handleDirectionTap('left');
    }
  }, [handleDirectionTap]);

  const handlePressBoost = useCallback(() => {
    const s = simRef.current;
    if (s.status === 'playing' && s.waitingStart) {
      s.waitingStart = false;
      s.stepAccum = 0;
    }
    s.boostFlash = 0.35;
  }, []);

  const handlePressReset = useCallback(() => {
    const s = simRef.current;
    if (s.status === 'won') {
      const nextLv = s.level >= MAX_LEVELS ? 1 : s.level + 1;
      initBoard(nextLv, s.level < MAX_LEVELS);
    } else {
      initBoard(s.level, false);
    }
  }, [initBoard]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastSlowSec = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const s = simRef.current;
      s.pulseTime += dt;
      if (s.boostFlash > 0) s.boostFlash = Math.max(0, s.boostFlash - dt);
      if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - dt);

      if (s.slowTimer > 0) {
        s.slowTimer = Math.max(0, s.slowTimer - dt);
        const ceilSec = Math.ceil(s.slowTimer);
        if (ceilSec !== lastSlowSec) {
          lastSlowSec = ceilSec;
          syncHudFromSim();
        }
      }

      // Update spark particles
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

      if (s.status === 'playing' && !s.waitingStart) {
        const baseStepInterval = Math.max(0.11, 0.205 - (s.level - 1) * 0.018);
        let stepInterval = baseStepInterval;
        if (s.slowTimer > 0) stepInterval *= 1.65;
        if (boostHeldRef.current) stepInterval *= 0.56;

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

          const hitWall = nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS;
          const emiIdx = s.emi.findIndex((e) => e.x === nx && e.y === ny);
          const willGrow = nx === s.pickup.x && ny === s.pickup.y && s.collected < TARGET_COMPONENTS;
          const bodyToCheck = willGrow ? s.trail : s.trail.slice(0, -1);
          const hitSelf = bodyToCheck.some((seg) => seg.x === nx && seg.y === ny);

          let lethalEmi = false;
          if (emiIdx >= 0) {
            if (s.hasShield) {
              // Consume EMI shield and smash through the EMI block!
              s.hasShield = false;
              s.emi.splice(emiIdx, 1);
              s.score += 150;
              s.bannerText = 'EMI SHIELD ABSORBED!';
              s.bannerTimer = 1.2;
              spawnSparks(nx, ny, '#38bdf8', 14);
              if (sfxOnRef.current) synthRef.current?.playPowerup();
              syncHudFromSim();
            } else {
              lethalEmi = true;
            }
          }

          if (hitWall || lethalEmi || hitSelf) {
            s.status = 'fault';
            spawnSparks(head.x, head.y, '#ef4444', 16);
            if (sfxOnRef.current) synthRef.current?.playFail();
            syncHudFromSim();
            break;
          }

          const nextTrail = [{ x: nx, y: ny }, ...s.trail];

          // Check Power-Up pickup
          if (s.powerUp && nx === s.powerUp.x && ny === s.powerUp.y) {
            if (s.powerUp.kind === 'slow') {
              s.slowTimer = 5.0;
              lastSlowSec = 5;
              s.bannerText = 'SLOW CLOCK · 5.0s';
              spawnSparks(nx, ny, '#fbbf24', 12);
            } else {
              s.hasShield = true;
              s.bannerText = 'EMI SHIELD ARMED';
              spawnSparks(nx, ny, '#38bdf8', 12);
            }
            s.bannerTimer = 1.3;
            s.score += 75;
            s.powerUp = null;
            if (sfxOnRef.current) synthRef.current?.playPowerup();
            syncHudFromSim();
          }

          // Check Golden CLK_OUT victory pad
          if (s.clkOut && nx === s.clkOut.x && ny === s.clkOut.y) {
            s.trail = nextTrail;
            s.score += 350 + s.level * 120;
            s.status = 'won';
            spawnSparks(nx, ny, '#fbbf24', 18);
            if (sfxOnRef.current) synthRef.current?.playLevelUp();
            syncHudFromSim();
            break;
          }

          if (willGrow) {
            s.trail = nextTrail;
            s.collected += 1;
            s.score += boostHeldRef.current ? 160 : 100;
            spawnSparks(nx, ny, '#4ade80', 10);
            if (sfxOnRef.current) synthRef.current?.playPoint();

            if (s.collected >= TARGET_COMPONENTS) {
              s.clkOut = findFreeCell([
                ...s.trail,
                ...s.emi,
                ...(s.powerUp ? [{ x: s.powerUp.x, y: s.powerUp.y }] : []),
              ]);
            } else {
              const nextKind: ComponentKind = s.pickup.kind === 'R_s' ? 'C_dec' : 'R_s';
              const occupied = [
                ...s.trail,
                ...s.emi,
                ...(s.powerUp ? [{ x: s.powerUp.x, y: s.powerUp.y }] : []),
              ];
              const nextPos = findFreeCell(occupied);
              s.pickup = { x: nextPos.x, y: nextPos.y, kind: nextKind };

              // Spawn complementary powerup midway if slot is empty
              if (!s.powerUp && (s.collected === 2 || s.collected === 4)) {
                const pPos = findFreeCell([...occupied, nextPos]);
                const pKind: PowerUpKind = s.hasShield ? 'slow' : s.collected === 4 ? 'slow' : 'shield';
                s.powerUp = { x: pPos.x, y: pPos.y, kind: pKind };
              }
            }
            syncHudFromSim();
          } else {
            nextTrail.pop();
            s.trail = nextTrail;
          }
        }
      }

      // Draw realistic emerald PCB canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        const cfg = BOARDS[s.level - 1];
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // Matte Midnight-Navy #0B1220 PCB Substrate + 24k ENIG Gold #D4AF37 Traces
        const bgGrad = ctx.createRadialGradient(
          CANVAS_W * 0.5,
          CANVAS_H * 0.45,
          20,
          CANVAS_W * 0.5,
          CANVAS_H * 0.5,
          CANVAS_W * 0.72,
        );
        bgGrad.addColorStop(0, '#172434');
        bgGrad.addColorStop(0.6, '#0B1220');
        bgGrad.addColorStop(1, '#060B15');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Subtle ENIG gold routing grid
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.08)';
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

        // ENIG Gold 24k Corner Fiducials & Mounting Holes
        const fiducials: GridPt[] = [
          { x: 10, y: 10 },
          { x: CANVAS_W - 10, y: 10 },
          { x: 10, y: CANVAS_H - 10 },
          { x: CANVAS_W - 10, y: CANVAS_H - 10 },
        ];
        for (const f of fiducials) {
          const fg = ctx.createRadialGradient(f.x - 1.5, f.y - 1.5, 0.5, f.x, f.y, 5.5);
          fg.addColorStop(0, '#FFF2B8');
          fg.addColorStop(0.6, '#D4AF37');
          fg.addColorStop(1, '#8F6F1A');
          ctx.beginPath();
          ctx.arc(f.x, f.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = fg;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(f.x, f.y, 2.1, 0, Math.PI * 2);
          ctx.fillStyle = '#0B1220';
          ctx.fill();
        }

        // Realistic 3D IC Chips (DSP, FPGA, PLL) with Gold ENIG Leads & Epoxy Bevel
        for (const ic of cfg.ics) {
          const ix = ic.gx * CELL + 2;
          const iy = ic.gy * CELL + 2;
          const iw = ic.gw * CELL - 4;
          const ih = ic.gh * CELL - 4;

          // Gold ENIG gull-wing leads
          ctx.fillStyle = '#D4AF37';
          const pinCountX = Math.max(3, ic.gw * 2);
          for (let i = 0; i < pinCountX; i += 1) {
            const px = ix + 4 + (i * (iw - 8)) / Math.max(1, pinCountX - 1);
            ctx.fillRect(px - 1.2, iy - 3, 2.4, 3.5);
            ctx.fillRect(px - 1.2, iy + ih - 0.5, 2.4, 3.5);
          }

          // 3D beveled epoxy package
          const icGrad = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
          icGrad.addColorStop(0, '#2C3E50');
          icGrad.addColorStop(0.5, '#172434');
          icGrad.addColorStop(1, '#0B1220');
          ctx.fillStyle = icGrad;
          ctx.fillRect(ix, iy, iw, ih);

          ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
          ctx.lineWidth = 1.1;
          ctx.strokeRect(ix, iy, iw, ih);

          // Top chamfer highlight
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fillRect(ix + 1, iy + 1, iw - 2, 2.5);

          // Pin-1 gold marker
          ctx.beginPath();
          ctx.arc(ix + 5, iy + 5, 1.7, 0, Math.PI * 2);
          ctx.fillStyle = '#D4AF37';
          ctx.fill();

          ctx.font = '700 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#E2E8F0';
          ctx.textAlign = 'center';
          ctx.fillText(ic.label, ix + iw / 2, iy + ih / 2 + 3);
          ctx.textAlign = 'left';
        }

        // White/Gold PCB Silkscreen Legend
        ctx.font = '700 8.5px JetBrains Mono, monospace';
        ctx.fillStyle = 'rgba(246, 226, 156, 0.65)';
        ctx.fillText(`PCB:${cfg.code}`, 20, 13);
        ctx.fillText('Z0=50Ω · 24K ENIG', CANVAS_W - 102, 13);
        ctx.fillText(`REV_${s.level}.0/5`, 20, CANVAS_H - 6);

        // 24k Gold Keepout Frame
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.58)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, CANVAS_W - 2, CANVAS_H - 2);

        // EMI Interference Blocks
        for (const e of s.emi) {
          const px = e.x * CELL;
          const py = e.y * CELL;
          const pulse = 0.65 + 0.35 * Math.sin(s.pulseTime * 5 + e.x + e.y);
          ctx.fillStyle = `rgba(239, 68, 68, ${0.26 * pulse})`;
          ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px + 2.5, py + 2.5, CELL - 5, CELL - 5);
          ctx.font = '800 7px JetBrains Mono, monospace';
          ctx.fillStyle = '#fecaca';
          ctx.fillText('EMI', px + 3.2, py + 12.5);
        }

        // Power-Up Pad (SLOW CLOCK or EMI SHIELD)
        if (s.powerUp) {
          const px = s.powerUp.x * CELL + CELL / 2;
          const py = s.powerUp.y * CELL + CELL / 2;
          const isSlow = s.powerUp.kind === 'slow';
          const pColor = isSlow ? '#fbbf24' : '#38bdf8';
          const halo = 8.5 + Math.sin(s.pulseTime * 6) * 2;

          ctx.beginPath();
          ctx.arc(px, py, halo, 0, Math.PI * 2);
          ctx.strokeStyle = pColor;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(px, py, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = isSlow ? 'rgba(245, 158, 11, 0.35)' : 'rgba(56, 189, 248, 0.35)';
          ctx.fill();

          ctx.font = '800 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.fillText(isSlow ? '⏱' : '🛡', px, py + 3);
          ctx.textAlign = 'left';
        }

        // Pickup R_s / C_dec with ENIG Gold Pads
        if (s.collected < TARGET_COMPONENTS) {
          const px = s.pickup.x * CELL;
          const py = s.pickup.y * CELL;
          const isRes = s.pickup.kind === 'R_s';

          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 7;
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(px + 2, py + 5, 4.5, 10);
          ctx.fillRect(px + CELL - 6.5, py + 5, 4.5, 10);
          ctx.shadowBlur = 0;

          ctx.fillStyle = isRes ? '#92400e' : '#0e7490';
          ctx.fillRect(px + 6.5, py + 5, CELL - 13, 10);
          ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(px + 6.5, py + 5, CELL - 13, 10);

          ctx.font = '800 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#fef3c7';
          ctx.fillText(isRes ? 'R' : 'C', px + 7.5, py + 13);
        }

        // Golden ENIG CLK_OUT Pad when unlocked
        if (s.clkOut) {
          const cx = s.clkOut.x * CELL + CELL / 2;
          const cy = s.clkOut.y * CELL + CELL / 2;
          const ringR = 10 + Math.sin(s.pulseTime * 7) * 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.shadowColor = '#f59e0b';
          ctx.shadowBlur = 12;
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(s.clkOut.x * CELL + 2, s.clkOut.y * CELL + 2, CELL - 4, CELL - 4);
          ctx.shadowBlur = 0;
          ctx.font = '800 7px JetBrains Mono, monospace';
          ctx.fillStyle = '#041610';
          ctx.fillText('OUT', s.clkOut.x * CELL + 3, s.clkOut.y * CELL + 12.5);
        }

        // Soft electric aura trail under the electronic snake
        if (s.trail.length > 1) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let i = 0; i < s.trail.length - 1; i += 1) {
            const p0 = s.trail[i];
            const p1 = s.trail[i + 1];
            const frac = 1 - i / s.trail.length;
            ctx.beginPath();
            ctx.moveTo(p0.x * CELL + CELL / 2, p0.y * CELL + CELL / 2);
            ctx.lineTo(p1.x * CELL + CELL / 2, p1.y * CELL + CELL / 2);
            ctx.strokeStyle =
              s.status === 'fault'
                ? `rgba(239, 68, 68, ${0.26 * frac})`
                : boostHeldRef.current
                  ? `rgba(212, 175, 55, ${0.34 * frac})`
                  : `rgba(0, 230, 255, ${0.25 * frac})`;
            ctx.lineWidth = 11 * frac + 2;
            ctx.stroke();
          }
          ctx.restore();
        }

        // Articulated body: rounded champagne-gold & titanium segments tapering toward tail,
        // linked by glowing cyan joints
        const segCount = s.trail.length;
        for (let idx = segCount - 1; idx >= 1; idx -= 1) {
          const seg = s.trail[idx];
          const prev = s.trail[idx - 1];
          const sx = seg.x * CELL + CELL / 2;
          const sy = seg.y * CELL + CELL / 2;
          const px = prev.x * CELL + CELL / 2;
          const py = prev.y * CELL + CELL / 2;

          const t = idx / Math.max(1, segCount - 1); // 0 near head -> 1 at tail tip
          const segRadius = 7.2 - t * 3.8;
          const jointX = (sx + px) * 0.5;
          const jointY = (sy + py) * 0.5;

          // Luminous cyan articulated joint connecting adjacent segments
          ctx.save();
          const jointPulse = 0.72 + 0.28 * Math.sin(s.pulseTime * 9 - idx * 0.8);
          ctx.strokeStyle = s.status === 'fault' ? '#EF4444' : '#00E6FF';
          ctx.lineWidth = Math.max(1.8, (1 - t * 0.55) * 3.4);
          ctx.globalAlpha = 0.78 * jointPulse;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(px, py);
          ctx.stroke();

          ctx.globalAlpha = 1;
          ctx.fillStyle = s.status === 'fault' ? '#FCA5A5' : '#00E6FF';
          ctx.shadowColor = s.status === 'fault' ? '#EF4444' : '#00E6FF';
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.arc(jointX, jointY, Math.max(1.7, segRadius * 0.36), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Rounded capsule body segment (oriented toward prev segment)
          const segAngle = Math.atan2(py - sy, px - sx);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(segAngle);

          const bodyGrad = ctx.createLinearGradient(0, -segRadius, 0, segRadius);
          if (s.status === 'fault') {
            bodyGrad.addColorStop(0, '#FCA5A5');
            bodyGrad.addColorStop(0.5, '#DC2626');
            bodyGrad.addColorStop(1, '#450A0A');
          } else if (s.slowTimer > 0) {
            bodyGrad.addColorStop(0, '#E0F2FE');
            bodyGrad.addColorStop(0.45, '#00E6FF');
            bodyGrad.addColorStop(1, '#172434');
          } else {
            bodyGrad.addColorStop(0, '#FFF2B8');
            bodyGrad.addColorStop(0.42, '#D4AF37');
            bodyGrad.addColorStop(1, '#172434');
          }

          ctx.fillStyle = bodyGrad;
          ctx.strokeStyle = boostHeldRef.current ? '#FFF2B8' : 'rgba(246, 226, 156, 0.78)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(
            -segRadius * 1.1,
            -segRadius * 0.88,
            segRadius * 2.2,
            segRadius * 1.76,
            segRadius * 0.85,
          );
          ctx.fill();
          ctx.stroke();

          // Titanium dorsal plate & cyan energy spine dot
          ctx.fillStyle = '#172434';
          ctx.beginPath();
          ctx.roundRect(
            -segRadius * 0.55,
            -segRadius * 0.44,
            segRadius * 1.1,
            segRadius * 0.88,
            segRadius * 0.4,
          );
          ctx.fill();

          ctx.fillStyle =
            s.status === 'fault' ? '#EF4444' : boostHeldRef.current ? '#FFF2B8' : '#00E6FF';
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(1.1, segRadius * 0.25), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Cute & High-Tech Golden Micro-Probe Electronic Snake Head
        const head = s.trail[0];
        const hx = head.x * CELL + CELL / 2;
        const hy = head.y * CELL + CELL / 2;
        const headAngle =
          s.dir === 'right'
            ? 0
            : s.dir === 'down'
              ? Math.PI / 2
              : s.dir === 'left'
                ? Math.PI
                : -Math.PI / 2;

        if (s.hasShield) {
          ctx.beginPath();
          ctx.arc(hx, hy, 12.5 + Math.sin(s.pulseTime * 8) * 1.2, 0, Math.PI * 2);
          ctx.strokeStyle = '#00E6FF';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(headAngle);

        // Twin delicate micro-antennae with pulsing cyan tips
        const antWave = Math.sin(s.pulseTime * 10) * 0.9;
        ctx.strokeStyle = '#D4AF37';
        ctx.lineWidth = 1.2;
        ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(4, side * 4.5);
          ctx.quadraticCurveTo(9, side * (6.8 + antWave * 0.4), 12, side * (6.2 + antWave));
          ctx.stroke();

          ctx.fillStyle = s.status === 'fault' ? '#EF4444' : '#00E6FF';
          ctx.shadowColor = s.status === 'fault' ? '#EF4444' : '#00E6FF';
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.arc(12, side * (6.2 + antWave), 1.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        // Rounded champagne-gold & titanium micro-probe head shell
        const headGrad = ctx.createLinearGradient(-8, -8, 9, 8);
        if (s.status === 'fault') {
          headGrad.addColorStop(0, '#FCA5A5');
          headGrad.addColorStop(0.5, '#DC2626');
          headGrad.addColorStop(1, '#450A0A');
        } else {
          headGrad.addColorStop(0, '#FFF2B8');
          headGrad.addColorStop(0.45, '#D4AF37');
          headGrad.addColorStop(1, '#7C5E12');
        }

        ctx.shadowColor = s.status === 'fault' ? '#EF4444' : boostHeldRef.current ? '#F6E29C' : '#D4AF37';
        ctx.shadowBlur = 10;
        ctx.fillStyle = headGrad;
        ctx.strokeStyle = '#FFF2B8';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-7.5, -6.5);
        ctx.quadraticCurveTo(2, -8.5, 8.8, -4.2);
        ctx.quadraticCurveTo(10.8, 0, 8.8, 4.2);
        ctx.quadraticCurveTo(2, 8.5, -7.5, 6.5);
        ctx.quadraticCurveTo(-9.5, 0, -7.5, -6.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Titanium forehead crest
        ctx.fillStyle = '#172434';
        ctx.beginPath();
        ctx.roundRect(-6.2, -4.2, 8.2, 8.4, 3.2);
        ctx.fill();

        // Luminous Cyan #00E6FF Optical Visor & Cute Expressive Eyes looking forward
        const visorColor =
          s.status === 'fault' ? '#EF4444' : boostHeldRef.current ? '#FFF2B8' : '#00E6FF';
        ctx.fillStyle = '#0B1220';
        ctx.beginPath();
        ctx.roundRect(1.2, -5.0, 5.4, 10.0, 2.6);
        ctx.fill();

        for (const eyeY of [-2.4, 2.4]) {
          ctx.fillStyle = visorColor;
          ctx.shadowColor = visorColor;
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.arc(4.0, eyeY, 1.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;

          // Specular eye catchlight
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(4.5, eyeY - 0.55, 0.65, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();

        // Sparks
        for (const sp of s.sparks) {
          ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
          ctx.fillStyle = sp.color;
          ctx.fillRect(sp.x - 1.5, sp.y - 1.5, 3, 3);
        }
        ctx.globalAlpha = 1;

        // Transient in-board banner
        if (s.bannerTimer > 0 && s.status === 'playing') {
          ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.2);
          ctx.fillStyle = 'rgba(4, 22, 16, 0.85)';
          ctx.fillRect(CANVAS_W / 2 - 96, 20, 192, 22);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
          ctx.lineWidth = 1;
          ctx.strokeRect(CANVAS_W / 2 - 96, 20, 192, 22);
          ctx.font = '800 10px JetBrains Mono, monospace';
          ctx.fillStyle = '#67e8f9';
          ctx.textAlign = 'center';
          ctx.fillText(s.bannerText, CANVAS_W / 2, 34);
          ctx.textAlign = 'left';
          ctx.globalAlpha = 1;
        }

        // Safe Start Prompt until first direction chosen
        if (s.status === 'playing' && s.waitingStart) {
          ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
          ctx.fillRect(CANVAS_W / 2 - 134, CANVAS_H - 52, 268, 34);
          ctx.strokeStyle = '#D4AF37';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(CANVAS_W / 2 - 134, CANVAS_H - 52, 268, 34);
          ctx.font = '800 9.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#00E6FF';
          ctx.textAlign = 'center';
          ctx.fillText('SCEGLI DIREZIONE PER AVVIARE IL CLOCK', CANVAS_W / 2, CANVAS_H - 31);
          ctx.textAlign = 'left';
        }

        // End Overlays
        if (s.status === 'won') {
          ctx.fillStyle = 'rgba(4, 22, 16, 0.84)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.font = '800 18px Inter, sans-serif';
          ctx.fillStyle = '#4ade80';
          ctx.textAlign = 'center';
          ctx.fillText(
            s.level >= MAX_LEVELS ? 'ALL 5 PCBS ROUTED ✓' : `PCB REV.${s.level} CLOSED ✓`,
            CANVAS_W / 2,
            CANVAS_H / 2 - 8,
          );
          ctx.font = '600 11.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.fillText(
            s.level >= MAX_LEVELS
              ? 'Premi Rigioca Rev.1 o RESET'
              : `Premi Scheda ${s.level + 1} per continuare`,
            CANVAS_W / 2,
            CANVAS_H / 2 + 18,
          );
          ctx.textAlign = 'left';
        } else if (s.status === 'fault') {
          ctx.fillStyle = 'rgba(20, 8, 12, 0.8)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.font = '800 17px Inter, sans-serif';
          ctx.fillStyle = '#fca5a5';
          ctx.textAlign = 'center';
          ctx.fillText('DRC VIOLATION · EMI / SHORT', CANVAS_W / 2, CANVAS_H / 2 - 8);
          ctx.font = '600 11.5px JetBrains Mono, monospace';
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
  }, [syncHudFromSim]);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 9 }}>
        <div className="row-between" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="badge badge-success mono">
              <Cpu size={14} />
              <span>
                PCB {hud.level}/{MAX_LEVELS}
              </span>
            </span>
            {hud.clkOutOpen ? (
              <span className="badge badge-amber mono">CLK_OUT!</span>
            ) : (
              <span className="badge badge-cyan mono">
                {hud.nextKind} ({hud.collected}/{TARGET_COMPONENTS})
              </span>
            )}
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
            {hud.status === 'won' ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.76rem' }}
                onClick={() =>
                  initBoard(hud.level >= MAX_LEVELS ? 1 : hud.level + 1, hud.level < MAX_LEVELS)
                }
              >
                <CheckCircle2 size={14} />
                <span>{hud.level >= MAX_LEVELS ? 'Rev.1' : `Scheda ${hud.level + 1}`}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 34, padding: '4px 9px', fontSize: '0.76rem' }}
                onClick={() => initBoard(hud.level, false)}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* 5-Board Quick Selector */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
            gap: 5,
          }}
        >
          {BOARDS.map((b) => {
            const active = hud.level === b.level;
            return (
              <button
                key={b.level}
                type="button"
                onClick={() => initBoard(b.level, false)}
                className="mono"
                style={{
                  padding: '5px 2px',
                  borderRadius: 8,
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  border: `1.5px solid ${active ? 'rgba(34, 197, 94, 0.8)' : 'var(--border)'}`,
                  background: active ? 'rgba(34, 197, 94, 0.16)' : 'var(--surface)',
                  color: active ? '#86efac' : 'var(--muted)',
                }}
              >
                PCB.{b.level}
              </button>
            );
          })}
        </div>

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <Timer size={13} style={{ color: hud.slowLeft > 0 ? '#fbbf24' : 'var(--muted)' }} />
            <strong style={{ color: hud.slowLeft > 0 ? '#fbbf24' : 'var(--muted)' }}>
              {hud.slowLeft > 0 ? `SLOW ${hud.slowLeft}s` : '1x CLK'}
            </strong>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <Shield size={13} style={{ color: hud.hasShield ? '#38bdf8' : 'var(--muted)' }} />
            <strong style={{ color: hud.hasShield ? '#38bdf8' : 'var(--muted)' }}>
              {hud.hasShield ? 'SHIELD ON' : 'NO SHIELD'}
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

        <div className="action-hint-box" style={{ fontSize: '0.79rem', padding: '8px 10px' }}>
          {hud.clkOutOpen
            ? '6/6 SMD raccolti! Raggiungi il pad dorato OUT per chiudere il timing della scheda.'
            : 'Raccogli R_s / C_dec + ⏱ SLOW CLOCK (5s) e 🛡 EMI SHIELD (attraversa 1 blocco EMI)!'}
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
