import { useCallback, useEffect, useRef, useState } from 'react';
import { Music, RotateCcw, Shield, Terminal, Volume2, VolumeX } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

type BugKind = 'NullPtr' | 'RaceCond' | 'MemLeak' | 'Heisenbug';
type WeaponKind = 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'BEAM';
type PowerUpKind = 'DOUBLE' | 'TRIPLE' | 'BEAM' | 'SHIELD';
type GamePhase = 'ready' | 'playing' | 'won' | 'lost';

interface StarPoint {
  x: number;
  y: number;
  speed: number;
  size: number;
  layer: 0 | 1 | 2;
  alpha: number;
}

interface BugEnemy {
  id: number;
  kind: BugKind;
  x: number;
  y: number;
  baseX: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  scale: number;
  phase: number;
  hitFlash: number;
  color: string;
}

interface LaserBolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromEnemy: boolean;
  piercing: boolean;
  hitIds: Set<number>;
  label?: string;
  color: string;
}

interface PowerUpCapsule {
  x: number;
  y: number;
  vy: number;
  kind: PowerUpKind;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface MonolithBoss {
  active: boolean;
  level: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  hp: number;
  maxHp: number;
  fireTimer: number;
  salvoCount: number;
  hitFlash: number;
  dropTimer: number;
}

const CANVAS_W = 380;
const CANVAS_H = 312;
const DPR = 2;
const PLAYER_Y = CANVAS_H - 28;
const PLAYER_W = 38;
const INVULN_DURATION = 1.6;

const BUG_COLORS: Record<BugKind, string> = {
  NullPtr: '#00E6FF',
  RaceCond: '#D4AF37',
  MemLeak: '#A855F7',
  Heisenbug: '#10B981',
};

const POWERUP_META: Record<
  PowerUpKind,
  { badge: string; short: string; color: string; bg: string; banner: string }
> = {
  DOUBLE: {
    badge: '⚡ DOUBLE PATCH',
    short: '⚡2x PATCH',
    color: '#00E6FF',
    bg: 'rgba(0, 230, 255, 0.22)',
    banner: '⚡ DOUBLE PATCH · Doppio laser parallelo!',
  },
  TRIPLE: {
    badge: '🔱 TRIPLE REFACTOR',
    short: '🔱3x FAN',
    color: '#D4AF37',
    bg: 'rgba(212, 175, 55, 0.24)',
    banner: '🔱 TRIPLE REFACTOR · Ventaglio 3 colpi!',
  },
  BEAM: {
    badge: '🚀 INCREMENTAL BEAM',
    short: '🚀 BEAM',
    color: '#F472B6',
    bg: 'rgba(244, 114, 182, 0.22)',
    banner: '🚀 INCREMENTAL BEAM · Raggio perforante!',
  },
  SHIELD: {
    badge: '🛡️ UNIT TEST SHIELD',
    short: '🛡️ SHIELD',
    color: '#10B981',
    bg: 'rgba(16, 185, 129, 0.22)',
    banner: '🛡️ UNIT TEST SHIELD · Scudo attivo (2 colpi)!',
  },
};

const LEVEL_TITLES: Record<number, string> = {
  1: 'LV.1 · NullPtr & RaceCond',
  2: 'LV.2 · MemLeak & Heisenbug',
  3: 'LV.3 · BOSS LEGACY MONOLITH',
  4: 'LV.4 · Production Incident',
  5: 'LV.5 · FINAL MONOLITH OMEGA',
};

function createStars(): StarPoint[] {
  const stars: StarPoint[] = [];
  for (let i = 0; i < 64; i += 1) {
    const layer = (i % 3) as 0 | 1 | 2;
    stars.push({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H,
      speed: layer === 0 ? 14 : layer === 1 ? 28 : 52,
      size: layer === 0 ? 1.0 : layer === 1 ? 1.5 : 2.1,
      layer,
      alpha: layer === 0 ? 0.32 : layer === 1 ? 0.56 : 0.85,
    });
  }
  return stars;
}

function createLevelEnemies(level: number): BugEnemy[] {
  const list: BugEnemy[] = [];
  let id = 1;

  const pushGrid = (rows: BugKind[], cols: number, startY: number, rowGap: number) => {
    const span = CANVAS_W - 88;
    const stepX = cols > 1 ? span / (cols - 1) : 0;
    for (let r = 0; r < rows.length; r += 1) {
      const kind = rows[r];
      const hp = kind === 'MemLeak' ? 2 : kind === 'Heisenbug' && level >= 4 ? 2 : 1;
      for (let c = 0; c < cols; c += 1) {
        const x = 44 + c * stepX;
        const y = Math.min(118, Math.max(34, startY + r * rowGap));
        list.push({
          id: id++,
          kind,
          x,
          baseX: x,
          y,
          w: 34,
          h: 22,
          hp,
          maxHp: hp,
          scale: 1,
          phase: (r * 0.9 + c * 0.7) % (Math.PI * 2),
          hitFlash: 0,
          color: BUG_COLORS[kind],
        });
      }
    }
  };

  if (level === 1) {
    pushGrid(['RaceCond', 'NullPtr', 'NullPtr'], 6, 36, 30);
  } else if (level === 2) {
    pushGrid(['MemLeak', 'Heisenbug', 'RaceCond', 'NullPtr'], 6, 34, 27);
  } else if (level === 4) {
    pushGrid(['Heisenbug', 'MemLeak', 'RaceCond', 'NullPtr'], 7, 34, 27);
  } else if (level === 5) {
    pushGrid(['RaceCond'], 4, 106, 28);
  }

  return list;
}

function randomPowerUpKind(): PowerUpKind {
  const pool: PowerUpKind[] = ['DOUBLE', 'TRIPLE', 'BEAM', 'SHIELD'];
  return pool[Math.floor(Math.random() * pool.length)];
}

function spawnExplosion(
  particles: Particle[],
  x: number,
  y: number,
  color: string,
  count: number,
  speedScale = 1,
): void {
  const palette = [color, '#E2E8F0', '#D4AF37', '#00E6FF'];
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const spd = (35 + Math.random() * 115) * speedScale;
    const life = 0.28 + Math.random() * 0.36;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life,
      maxLife: life,
      size: 1.8 + Math.random() * 2.4,
      color: palette[i % palette.length],
    });
  }
}

/** Renders 3D faceted crystalline bug constructs with specular edge reflections. */
function drawBugSprite(
  ctx: CanvasRenderingContext2D,
  e: BugEnemy,
  time: number,
): void {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(e.scale, e.scale);

  let alpha = 1;
  if (e.kind === 'Heisenbug') {
    alpha = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(time * 7.5 + e.phase));
  }
  ctx.globalAlpha = alpha;

  const primary = e.hitFlash > 0 ? '#FFFFFF' : e.color;
  ctx.shadowColor = primary;
  ctx.shadowBlur = e.hitFlash > 0 ? 14 : 9;

  if (e.kind === 'NullPtr') {
    // Faceted Cyan Optical Crystal Bug
    const grad = ctx.createLinearGradient(-15, -10, 15, 10);
    grad.addColorStop(0, '#1B4D66');
    grad.addColorStop(0.5, '#0F2A3F');
    grad.addColorStop(1, '#081523');
    ctx.fillStyle = grad;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(14, -5);
    ctx.lineTo(16, 4);
    ctx.lineTo(7, 10);
    ctx.lineTo(-7, 10);
    ctx.lineTo(-16, 4);
    ctx.lineTo(-14, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner 3D facet lines + crimson core
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0, 230, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(14, -5);
    ctx.lineTo(0, 1);
    ctx.lineTo(-14, -5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : '#F43F5E';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Specular edge glint
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-12, -4);
    ctx.lineTo(0, -9.5);
    ctx.lineTo(9, -5.5);
    ctx.stroke();
  } else if (e.kind === 'RaceCond') {
    // Faceted Champagne-Gold Diamond Interceptor
    const tilt = Math.sin(time * 12 + e.phase) * 0.12;
    ctx.rotate(tilt);
    const grad = ctx.createLinearGradient(-15, -10, 15, 10);
    grad.addColorStop(0, '#F6E29C');
    grad.addColorStop(0.45, '#D4AF37');
    grad.addColorStop(1, '#6D5210');
    ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : grad;
    ctx.strokeStyle = '#FFF2B8';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(16, 0);
    ctx.lineTo(7, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-7, 10);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dark titanium facet shadow
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(11, 18, 32, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(16, 0);
    ctx.lineTo(0, 5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#00E6FF';
    ctx.fillRect(-5, -2, 3.5, 2.8);
    ctx.fillRect(1.5, -2, 3.5, 2.8);
  } else if (e.kind === 'MemLeak') {
    // Amethyst Crystalline Octagon Construct
    const pulse = 1 + 0.05 * Math.sin(time * 5 + e.phase);
    ctx.scale(pulse, pulse);
    const grad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 16);
    grad.addColorStop(0, '#C084FC');
    grad.addColorStop(0.55, '#581C87');
    grad.addColorStop(1, '#1E1035');
    ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : grad;
    ctx.strokeStyle = primary;
    ctx.lineWidth = e.hp > 1 ? 2.1 : 1.4;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const rx = Math.cos(a) * 14;
      const ry = Math.sin(a) * 10;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(0, -9);
    ctx.lineTo(10, -5);
    ctx.stroke();

    ctx.fillStyle = e.hp > 1 ? '#F0ABFC' : '#F43F5E';
    ctx.beginPath();
    ctx.arc(0, 0, e.hp > 1 ? 4.8 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Heisenbug: Emerald Quantum Prism Construct
    const grad = ctx.createLinearGradient(-15, -9, 15, 9);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.75)');
    grad.addColorStop(0.5, 'rgba(11, 44, 34, 0.92)');
    grad.addColorStop(1, 'rgba(0, 230, 255, 0.45)');
    ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : grad;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(15, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-15, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#D1FAE5';
    ctx.font = '800 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ψ?', 0, 3);
  }

  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  ctx.font = '700 6.8px JetBrains Mono, monospace';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.textAlign = 'center';
  ctx.fillText(e.kind, 0, 17);
  ctx.restore();
}

export function BugInvadersGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const synthRef = useRef<ChiptuneSynth | null>(null);
  const lastTsRef = useRef<number>(performance.now());
  const bounceCooldownRef = useRef<number>(0);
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
  const [autoFire, setAutoFire] = useState<boolean>(false);

  const sfxOnRef = useRef<boolean>(true);
  sfxOnRef.current = sfxOn;
  const autoFireRef = useRef<boolean>(false);
  autoFireRef.current = autoFire;

  const simRef = useRef({
    level: 1,
    score: 0,
    hp: 3,
    shieldHits: 0,
    phase: 'ready' as GamePhase,
    playerX: CANVAS_W / 2,
    invulnTimer: 0,
    shieldFlash: 0,
    fireCooldown: 0,
    weapon: 'SINGLE' as WeaponKind,
    weaponTimer: 0,
    enemyDir: 1,
    enemyFireTimer: 1.25,
    time: 0,
    stars: createStars(),
    enemies: createLevelEnemies(1),
    boss: {
      active: false,
      level: 3,
      x: CANVAS_W / 2,
      y: 62,
      w: 150,
      h: 46,
      vx: 78,
      hp: 28,
      maxHp: 28,
      fireTimer: 0.9,
      salvoCount: 0,
      hitFlash: 0,
      dropTimer: 6.5,
    } as MonolithBoss,
    bolts: [] as LaserBolt[],
    powerUps: [] as PowerUpCapsule[],
    particles: [] as Particle[],
    bannerText: LEVEL_TITLES[1],
    bannerTimer: 0,
  });

  const [hud, setHud] = useState({
    level: 1,
    score: 0,
    hp: 3,
    shieldHits: 0,
    phase: 'ready' as GamePhase,
    weapon: 'SINGLE' as WeaponKind,
    weaponTimer: 0,
    bossHp: 0,
    bossMaxHp: 28,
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

  const syncHudNow = useCallback(() => {
    const s = simRef.current;
    setHud({
      level: s.level,
      score: s.score,
      hp: s.hp,
      shieldHits: s.shieldHits,
      phase: s.phase,
      weapon: s.weaponTimer > 0 ? s.weapon : 'SINGLE',
      weaponTimer: s.weaponTimer,
      bossHp: s.boss.active ? s.boss.hp : 0,
      bossMaxHp: s.boss.maxHp,
    });
  }, []);

  const resetGame = useCallback(() => {
    const s = simRef.current;
    lastTsRef.current = performance.now();
    bounceCooldownRef.current = 0;
    s.level = 1;
    s.score = 0;
    s.hp = 3;
    s.shieldHits = 0;
    s.phase = 'ready';
    s.playerX = CANVAS_W / 2;
    s.invulnTimer = 0;
    s.shieldFlash = 0;
    s.fireCooldown = 0;
    s.weapon = 'SINGLE';
    s.weaponTimer = 0;
    s.enemyDir = 1;
    s.enemyFireTimer = 1.25;
    s.enemies = createLevelEnemies(1);
    s.boss = {
      active: false,
      level: 3,
      x: CANVAS_W / 2,
      y: 62,
      w: 150,
      h: 46,
      vx: 78,
      hp: 28,
      maxHp: 28,
      fireTimer: 0.9,
      salvoCount: 0,
      hitFlash: 0,
      dropTimer: 6.5,
    };
    s.bolts = [];
    s.powerUps = [];
    s.particles = [];
    s.bannerText = LEVEL_TITLES[1];
    s.bannerTimer = 0;
    syncHudNow();
  }, [syncHudNow]);

  const firePatch = useCallback(() => {
    const s = simRef.current;
    if (s.phase === 'won' || s.phase === 'lost') {
      resetGame();
      return;
    }
    if (s.phase === 'ready') {
      lastTsRef.current = performance.now();
      s.phase = 'playing';
      s.invulnTimer = 0.65;
      s.bannerText = LEVEL_TITLES[s.level];
      s.bannerTimer = 2.0;
      syncHudNow();
    }
    if (s.phase !== 'playing' || s.fireCooldown > 0) return;

    const weapon = s.weaponTimer > 0 ? s.weapon : 'SINGLE';
    if (weapon === 'DOUBLE') {
      s.fireCooldown = 0.18;
      s.bolts.push(
        {
          x: s.playerX - 10,
          y: PLAYER_Y - 14,
          vx: 0,
          vy: -335,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#00E6FF',
        },
        {
          x: s.playerX + 10,
          y: PLAYER_Y - 14,
          vx: 0,
          vy: -335,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#00E6FF',
        },
      );
    } else if (weapon === 'TRIPLE') {
      s.fireCooldown = 0.21;
      s.bolts.push(
        {
          x: s.playerX - 8,
          y: PLAYER_Y - 13,
          vx: -72,
          vy: -320,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#D4AF37',
        },
        {
          x: s.playerX,
          y: PLAYER_Y - 15,
          vx: 0,
          vy: -335,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#F6E29C',
        },
        {
          x: s.playerX + 8,
          y: PLAYER_Y - 13,
          vx: 72,
          vy: -320,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#D4AF37',
        },
      );
    } else if (weapon === 'BEAM') {
      s.fireCooldown = 0.24;
      s.bolts.push({
        x: s.playerX,
        y: PLAYER_Y - 16,
        vx: 0,
        vy: -390,
        fromEnemy: false,
        piercing: true,
        hitIds: new Set<number>(),
        color: '#F472B6',
      });
    } else {
      s.fireCooldown = 0.19;
      s.bolts.push({
        x: s.playerX,
        y: PLAYER_Y - 14,
        vx: 0,
        vy: -325,
        fromEnemy: false,
        piercing: false,
        hitIds: new Set<number>(),
        color: '#D4AF37',
      });
    }

    if (sfxOnRef.current) {
      synthRef.current?.playShoot();
    }
  }, [resetGame, syncHudNow]);

  const toggleMusic = useCallback(() => {
    const synth = synthRef.current;
    setMusicOn((prev) => {
      const next = !prev;
      if (synth) {
        if (next) {
          synth.startMusic('arcade-pulse');
        } else {
          synth.stopMusic();
        }
      }
      return next;
    });
  }, []);

  const toggleAutoFire = useCallback(() => {
    setAutoFire((prev) => !prev);
  }, []);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
  }, []);

  useEffect(() => {
    let rafId = 0;
    lastTsRef.current = performance.now();
    let hudAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;

      const s = simRef.current;
      const joy = joypadRef.current;
      s.time += dt;

      // Scroll multi-layer starfield continuously
      for (const star of s.stars) {
        star.y += star.speed * dt;
        if (star.y > CANVAS_H + 4) {
          star.y = -4;
          star.x = Math.random() * CANVAS_W;
        }
      }

      if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - dt);
      if (s.invulnTimer > 0) s.invulnTimer = Math.max(0, s.invulnTimer - dt);
      if (s.shieldFlash > 0) s.shieldFlash = Math.max(0, s.shieldFlash - dt);
      if (s.fireCooldown > 0) s.fireCooldown = Math.max(0, s.fireCooldown - dt);
      if (s.weaponTimer > 0) {
        s.weaponTimer = Math.max(0, s.weaponTimer - dt);
        if (s.weaponTimer === 0) {
          s.weapon = 'SINGLE';
        }
      }

      const aliveParticles: Particle[] = [];
      for (const pt of s.particles) {
        pt.life -= dt;
        if (pt.life > 0) {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= 0.96;
          pt.vy *= 0.96;
          aliveParticles.push(pt);
        }
      }
      s.particles = aliveParticles;

      // In 'ready' state: player can position horizontally, but NO enemies move or descend until PATCH/tap!
      if (s.phase === 'ready') {
        s.playerX = Math.max(24, Math.min(CANVAS_W - 24, s.playerX + joy.x * 230 * dt));
      } else if (s.phase === 'playing') {
        s.playerX = Math.max(24, Math.min(CANVAS_W - 24, s.playerX + joy.x * 230 * dt));

        if ((joy.actionA || autoFireRef.current) && s.fireCooldown <= 0) {
          firePatch();
        }

        if (bounceCooldownRef.current > 0) {
          bounceCooldownRef.current = Math.max(0, bounceCooldownRef.current - dt);
        }

        // Update regular enemies (check bounce safely on baseX so RaceCond oscillation cannot double-trigger)
        if (s.enemies.length > 0) {
          const speed = 20 + s.level * 5 + Math.max(0, 20 - s.enemies.length) * 0.85;
          let hitEdgeRight = false;
          let hitEdgeLeft = false;

          for (const e of s.enemies) {
            if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
            e.baseX += s.enemyDir * speed * dt;

            if (e.kind === 'RaceCond') {
              e.x = e.baseX + Math.sin(s.time * 5.8 + e.phase) * 14;
            } else {
              e.x = e.baseX;
            }

            if (e.kind === 'MemLeak') {
              e.scale = Math.min(1.42, e.scale + dt * 0.042);
            }

            const oscMargin = e.kind === 'RaceCond' ? 14 : 0;
            const halfW = (e.w * e.scale) / 2 + oscMargin;
            if (s.enemyDir > 0 && e.baseX + halfW >= CANVAS_W - 10) {
              hitEdgeRight = true;
            } else if (s.enemyDir < 0 && e.baseX - halfW <= 10) {
              hitEdgeLeft = true;
            }
          }

          if (hitEdgeRight || hitEdgeLeft) {
            s.enemyDir = hitEdgeRight ? -1 : 1;
            const canStepDown = bounceCooldownRef.current <= 0;
            const stepDownY = canStepDown ? (s.boss.active ? 4 : 6) : 0;
            if (canStepDown) {
              bounceCooldownRef.current = 0.9;
            }
            const nudgeX = hitEdgeRight ? -3 : 3;
            let reachedBottom = false;

            for (const e of s.enemies) {
              const oscMargin = e.kind === 'RaceCond' ? 14 : 0;
              const halfW = (e.w * e.scale) / 2 + oscMargin;
              e.baseX = Math.max(10 + halfW, Math.min(CANVAS_W - 10 - halfW, e.baseX + nudgeX));
              e.x = e.kind === 'RaceCond' ? e.baseX + Math.sin(s.time * 5.8 + e.phase) * 14 : e.baseX;
              e.y += stepDownY;
              if (e.y + (e.h * e.scale) / 2 >= PLAYER_Y - 16) {
                reachedBottom = true;
              }
            }

            if (reachedBottom) {
              // Deduct 1 life / shield with 1.6s invulnerability and push wave back up
              if (s.invulnTimer <= 0) {
                if (s.shieldHits > 0) {
                  s.shieldHits -= 1;
                  s.shieldFlash = 0.55;
                } else {
                  s.hp -= 1;
                }
                s.invulnTimer = INVULN_DURATION;
                spawnExplosion(s.particles, s.playerX, PLAYER_Y, '#F43F5E', 16, 1.0);
                if (sfxOnRef.current) {
                  if (s.hp <= 0) synthRef.current?.playFail();
                  else synthRef.current?.playHit();
                }
              }

              if (s.hp <= 0) {
                s.hp = 0;
                s.phase = 'lost';
              } else {
                const maxEnemyY = s.enemies.reduce((mx, en) => Math.max(mx, en.y), 0);
                const pushUp = Math.max(68, maxEnemyY - 120);
                for (const en of s.enemies) {
                  en.y = Math.max(36, en.y - pushUp);
                }
                s.bannerText = 'ONDATA RESPINTA! -1 SCUDO';
                s.bannerTimer = 1.6;
              }
            }
          }

          // Enemy regression shots
          s.enemyFireTimer -= dt;
          if (s.enemyFireTimer <= 0 && s.enemies.length > 0 && s.phase === 'playing') {
            s.enemyFireTimer = Math.max(0.55, 1.35 - s.level * 0.15);
            const shooter = s.enemies[Math.floor(Math.random() * s.enemies.length)];
            const aimVx =
              shooter.kind === 'RaceCond'
                ? Math.max(-70, Math.min(70, (s.playerX - shooter.x) * 0.42))
                : 0;
            s.bolts.push({
              x: shooter.x,
              y: shooter.y + 12,
              vx: aimVx,
              vy: 145 + s.level * 16,
              fromEnemy: true,
              piercing: false,
              hitIds: new Set<number>(),
              color: shooter.kind === 'Heisenbug' ? '#10B981' : '#F43F5E',
            });
          }
        }

        // Boss LEGACY MONOLITH logic (Lv.3 and Lv.5)
        if (s.boss.active) {
          const b = s.boss;
          if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
          b.x += b.vx * dt;
          if (b.x + b.w / 2 > CANVAS_W - 12) {
            b.x = CANVAS_W - 12 - b.w / 2;
            b.vx = -Math.abs(b.vx);
          } else if (b.x - b.w / 2 < 12) {
            b.x = 12 + b.w / 2;
            b.vx = Math.abs(b.vx);
          }

          b.dropTimer -= dt;
          if (b.dropTimer <= 0) {
            b.dropTimer = 6.2;
            s.powerUps.push({
              x: Math.max(40, Math.min(CANVAS_W - 40, b.x)),
              y: b.y + b.h / 2 + 4,
              vy: 82,
              kind: randomPowerUpKind(),
            });
          }

          b.fireTimer -= dt;
          if (b.fireTimer <= 0) {
            b.salvoCount += 1;
            const isOmega = b.level >= 5;
            b.fireTimer = isOmega ? 0.72 : 0.92;
            const by = b.y + b.h / 2;

            if (b.salvoCount % 2 === 0) {
              const angles = isOmega ? [-95, -45, 0, 45, 95] : [-65, 0, 65];
              for (const vx of angles) {
                s.bolts.push({
                  x: b.x + vx * 0.3,
                  y: by,
                  vx,
                  vy: isOmega ? 195 : 172,
                  fromEnemy: true,
                  piercing: false,
                  hitIds: new Set<number>(),
                  label: vx === 0 ? 'Deploy Ven 18' : undefined,
                  color: '#FB7185',
                });
              }
            } else {
              const dx = s.playerX - b.x;
              const aimVx = Math.max(-110, Math.min(110, dx * 0.65));
              s.bolts.push(
                {
                  x: b.x - 38,
                  y: by,
                  vx: aimVx * 0.7,
                  vy: isOmega ? 210 : 185,
                  fromEnemy: true,
                  piercing: false,
                  hitIds: new Set<number>(),
                  label: 'Deploy Ven 18',
                  color: '#F97316',
                },
                {
                  x: b.x + 38,
                  y: by,
                  vx: aimVx * 0.7,
                  vy: isOmega ? 210 : 185,
                  fromEnemy: true,
                  piercing: false,
                  hitIds: new Set<number>(),
                  color: '#F97316',
                },
              );
            }
          }
        }

        // Update bolts
        const survivingBolts: LaserBolt[] = [];
        for (const bolt of s.bolts) {
          bolt.x += bolt.vx * dt;
          bolt.y += bolt.vy * dt;
          if (bolt.y < -18 || bolt.y > CANVAS_H + 18 || bolt.x < -20 || bolt.x > CANVAS_W + 20) {
            continue;
          }

          if (bolt.fromEnemy) {
            const hitRadiusX = s.shieldHits > 0 ? PLAYER_W / 2 + 6 : PLAYER_W / 2;
            if (
              s.invulnTimer <= 0 &&
              Math.abs(bolt.x - s.playerX) < hitRadiusX &&
              Math.abs(bolt.y - PLAYER_Y) < 14
            ) {
              if (s.shieldHits > 0) {
                s.shieldHits -= 1;
                s.shieldFlash = 0.45;
                s.invulnTimer = 0.65;
                spawnExplosion(s.particles, bolt.x, PLAYER_Y - 8, '#10B981', 10, 0.8);
                if (sfxOnRef.current) synthRef.current?.playHit();
              } else {
                s.hp -= 1;
                s.invulnTimer = INVULN_DURATION;
                spawnExplosion(s.particles, s.playerX, PLAYER_Y, '#F43F5E', 14, 1.0);
                if (sfxOnRef.current) {
                  if (s.hp <= 0) synthRef.current?.playFail();
                  else synthRef.current?.playHit();
                }
                if (s.hp <= 0) {
                  s.hp = 0;
                  s.phase = 'lost';
                }
              }
              continue;
            }
            survivingBolts.push(bolt);
          } else {
            let consumed = false;

            for (const e of s.enemies) {
              if (bolt.hitIds.has(e.id)) continue;
              const hw = (e.w * e.scale) / 2 + 3;
              const hh = (e.h * e.scale) / 2 + 4;
              if (Math.abs(bolt.x - e.x) <= hw && Math.abs(bolt.y - e.y) <= hh) {
                bolt.hitIds.add(e.id);
                e.hp -= bolt.piercing ? 2 : 1;
                e.hitFlash = 0.1;
                if (e.kind === 'MemLeak') {
                  e.scale = Math.max(0.95, e.scale - 0.16);
                }

                if (!bolt.piercing) {
                  consumed = true;
                }

                if (e.hp <= 0) {
                  const pts =
                    e.kind === 'MemLeak'
                      ? 160
                      : e.kind === 'Heisenbug'
                        ? 150
                        : e.kind === 'RaceCond'
                          ? 130
                          : 100;
                  s.score += pts;
                  spawnExplosion(s.particles, e.x, e.y, e.color, 14, 1.05);
                  if (sfxOnRef.current) synthRef.current?.playHit();
                  if (Math.random() < 0.24) {
                    s.powerUps.push({
                      x: e.x,
                      y: e.y,
                      vy: 86,
                      kind: randomPowerUpKind(),
                    });
                  }
                } else {
                  spawnExplosion(s.particles, bolt.x, bolt.y, e.color, 6, 0.65);
                  if (sfxOnRef.current) synthRef.current?.playHit();
                }

                if (consumed) break;
              }
            }
            s.enemies = s.enemies.filter((e) => e.hp > 0);

            if (!consumed && s.boss.active && !bolt.hitIds.has(-99)) {
              const b = s.boss;
              if (Math.abs(bolt.x - b.x) <= b.w / 2 && Math.abs(bolt.y - b.y) <= b.h / 2) {
                bolt.hitIds.add(-99);
                b.hp -= bolt.piercing ? 2 : 1;
                b.hitFlash = 0.08;
                consumed = true;
                s.score += 45;
                spawnExplosion(s.particles, bolt.x, bolt.y, '#FB7185', 7, 0.75);
                if (sfxOnRef.current) synthRef.current?.playHit();

                if (b.hp <= 0) {
                  b.hp = 0;
                  b.active = false;
                  s.score += b.level >= 5 ? 1000 : 600;
                  spawnExplosion(s.particles, b.x, b.y, '#F43F5E', 34, 1.45);
                  spawnExplosion(s.particles, b.x - 36, b.y, '#D4AF37', 18, 1.2);
                  spawnExplosion(s.particles, b.x + 36, b.y, '#00E6FF', 18, 1.2);
                  if (b.level >= 5) {
                    s.enemies = [];
                    s.phase = 'won';
                    if (sfxOnRef.current) synthRef.current?.playWin();
                  }
                }
              }
            }

            if (!consumed) survivingBolts.push(bolt);
          }
        }
        s.bolts = survivingBolts;

        // Power-up capsules
        const nextPups: PowerUpCapsule[] = [];
        for (const p of s.powerUps) {
          p.y += p.vy * dt;
          if (Math.abs(p.x - s.playerX) < 26 && Math.abs(p.y - PLAYER_Y) < 18) {
            s.score += 120;
            const meta = POWERUP_META[p.kind];
            if (p.kind === 'SHIELD') {
              s.shieldHits = 2;
              s.shieldFlash = 0.5;
            } else {
              s.weapon = p.kind;
              s.weaponTimer = p.kind === 'BEAM' ? 8.0 : 10.0;
            }
            s.bannerText = meta.banner;
            s.bannerTimer = 2.1;
            spawnExplosion(s.particles, s.playerX, PLAYER_Y - 8, meta.color, 12, 0.9);
            if (sfxOnRef.current) synthRef.current?.playPowerup();
            continue;
          }
          if (p.y < CANVAS_H + 14) nextPups.push(p);
        }
        s.powerUps = nextPups;

        // Wave progression across 5 levels
        if (s.phase === 'playing' && s.enemies.length === 0 && !s.boss.active) {
          if (s.level < 5) {
            s.level += 1;
            s.score += 250;
            s.bolts = [];
            s.invulnTimer = 0.8;
            s.enemyDir = 1;
            bounceCooldownRef.current = 0;
            if (sfxOnRef.current) synthRef.current?.playLevelUp();

            if (s.level === 2 || s.level === 4) {
              s.enemies = createLevelEnemies(s.level);
            } else if (s.level === 3) {
              s.boss = {
                active: true,
                level: 3,
                x: CANVAS_W / 2,
                y: 62,
                w: 146,
                h: 44,
                vx: 84,
                hp: 28,
                maxHp: 28,
                fireTimer: 0.9,
                salvoCount: 0,
                hitFlash: 0,
                dropTimer: 5.5,
              };
            } else if (s.level === 5) {
              s.enemies = createLevelEnemies(5);
              s.boss = {
                active: true,
                level: 5,
                x: CANVAS_W / 2,
                y: 58,
                w: 158,
                h: 48,
                vx: 102,
                hp: 44,
                maxHp: 44,
                fireTimer: 0.75,
                salvoCount: 0,
                hitFlash: 0,
                dropTimer: 5.0,
              };
            }

            s.bannerText = LEVEL_TITLES[s.level] ?? `LV.${s.level}`;
            s.bannerTimer = 2.5;
          }
        }
      }

      // Render ANDREA DSP™ Luxury Tactical Space Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        const bgGrad = ctx.createRadialGradient(
          CANVAS_W * 0.5,
          CANVAS_H * 0.35,
          24,
          CANVAS_W * 0.5,
          CANVAS_H * 0.5,
          CANVAS_W * 0.8,
        );
        bgGrad.addColorStop(0, '#172434');
        bgGrad.addColorStop(0.55, '#0B1220');
        bgGrad.addColorStop(1, '#060A13');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        for (const star of s.stars) {
          ctx.fillStyle =
            star.layer === 2
              ? `rgba(0, 230, 255, ${star.alpha})`
              : star.layer === 1
                ? `rgba(212, 175, 55, ${star.alpha * 0.85})`
                : `rgba(226, 232, 240, ${star.alpha * 0.7})`;
          ctx.fillRect(star.x, star.y, star.size, star.size);
        }

        // Subtle optical glass horizon grid
        ctx.strokeStyle = 'rgba(0, 230, 255, 0.04)';
        ctx.lineWidth = 1;
        for (let y = 24; y < CANVAS_H; y += 36) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(CANVAS_W, y);
          ctx.stroke();
        }

        for (const e of s.enemies) {
          drawBugSprite(ctx, e, s.time);
        }

        // Boss LEGACY MONOLITH (Titanium & Gold Armored Core)
        if (s.boss.active) {
          const b = s.boss;
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.shadowColor = b.hitFlash > 0 ? '#FFFFFF' : '#F43F5E';
          ctx.shadowBlur = b.hitFlash > 0 ? 18 : 12;

          const bossGrad = ctx.createLinearGradient(-b.w / 2, -b.h / 2, b.w / 2, b.h / 2);
          bossGrad.addColorStop(0, b.hitFlash > 0 ? '#4A1D2E' : '#2C3E50');
          bossGrad.addColorStop(0.5, '#172434');
          bossGrad.addColorStop(1, '#0B1220');

          ctx.fillStyle = bossGrad;
          ctx.strokeStyle = b.hitFlash > 0 ? '#FFFFFF' : '#D4AF37';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-b.w / 2 + 12, -b.h / 2);
          ctx.lineTo(b.w / 2 - 12, -b.h / 2);
          ctx.lineTo(b.w / 2, -b.h / 2 + 12);
          ctx.lineTo(b.w / 2, b.h / 2 - 8);
          ctx.lineTo(b.w / 2 - 14, b.h / 2);
          ctx.lineTo(-b.w / 2 + 14, b.h / 2);
          ctx.lineTo(-b.w / 2, b.h / 2 - 8);
          ctx.lineTo(-b.w / 2, -b.h / 2 + 12);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          const corePulse = 0.65 + 0.35 * Math.sin(s.time * 8);
          ctx.fillStyle = `rgba(244, 63, 94, ${corePulse})`;
          ctx.fillRect(-16, -b.h / 2 + 6, 32, 6);
          ctx.fillStyle = '#D4AF37';
          ctx.fillRect(-44, b.h / 2 - 6, 12, 7);
          ctx.fillRect(32, b.h / 2 - 6, 12, 7);

          ctx.shadowBlur = 0;
          ctx.font = '800 9.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#F6E29C';
          ctx.textAlign = 'center';
          ctx.fillText(b.level >= 5 ? 'MONOLITH OMEGA' : 'LEGACY MONOLITH', 0, 4);
          ctx.restore();

          const barW = 210;
          const bx = (CANVAS_W - barW) / 2;
          ctx.fillStyle = 'rgba(11, 18, 32, 0.9)';
          ctx.fillRect(bx, 8, barW, 10);
          const hpGrad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
          hpGrad.addColorStop(0, '#F43F5E');
          hpGrad.addColorStop(1, '#D4AF37');
          ctx.fillStyle = hpGrad;
          ctx.fillRect(bx + 1, 9, Math.max(0, (barW - 2) * (b.hp / b.maxHp)), 8);
          ctx.strokeStyle = '#D4AF37';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx, 8, barW, 10);
          ctx.font = '700 7.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#E2E8F0';
          ctx.textAlign = 'center';
          ctx.fillText(`HP ${b.hp}/${b.maxHp}`, CANVAS_W / 2, 15.5);
        }

        // Power-up capsules
        for (const p of s.powerUps) {
          const meta = POWERUP_META[p.kind];
          ctx.save();
          ctx.shadowColor = meta.color;
          ctx.shadowBlur = 8;
          ctx.fillStyle = meta.bg;
          ctx.strokeStyle = meta.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(p.x - 30, p.y - 9, 60, 18, 5);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.font = '800 7.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#E2E8F0';
          ctx.textAlign = 'center';
          ctx.fillText(meta.short, p.x, p.y + 3);
          ctx.restore();
        }

        // Laser bolts
        for (const bolt of s.bolts) {
          ctx.save();
          ctx.shadowColor = bolt.color;
          ctx.shadowBlur = bolt.piercing ? 12 : 7;
          if (bolt.fromEnemy) {
            ctx.fillStyle = bolt.color;
            ctx.beginPath();
            ctx.roundRect(bolt.x - 3, bolt.y - 6, 6, 12, 2);
            ctx.fill();
            if (bolt.label) {
              ctx.shadowBlur = 0;
              ctx.font = '800 6.5px JetBrains Mono, monospace';
              ctx.fillStyle = '#F6E29C';
              ctx.textAlign = 'center';
              ctx.fillText(bolt.label, bolt.x, bolt.y - 9);
            }
          } else if (bolt.piercing) {
            ctx.fillStyle = '#FDF2F8';
            ctx.fillRect(bolt.x - 2.5, bolt.y - 12, 5, 22);
            ctx.strokeStyle = '#F472B6';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(bolt.x - 2.5, bolt.y - 12, 5, 22);
          } else {
            ctx.fillStyle = bolt.color;
            ctx.fillRect(bolt.x - 1.8, bolt.y - 8, 3.6, 14);
          }
          ctx.restore();
        }

        // Particles
        for (const pt of s.particles) {
          const alpha = Math.max(0, pt.life / pt.maxLife);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = pt.color;
          ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        // Player Drone: Gold & Brushed Titanium Interceptor
        if (s.invulnTimer <= 0 || Math.floor(s.invulnTimer * 14) % 2 === 0) {
          ctx.save();
          ctx.translate(s.playerX, PLAYER_Y);

          if (s.shieldHits > 0) {
            const shieldPulse = 0.5 + 0.35 * Math.sin(s.time * 7);
            ctx.beginPath();
            ctx.arc(0, 0, 25, Math.PI * 1.08, Math.PI * 1.92);
            ctx.strokeStyle =
              s.shieldFlash > 0
                ? '#FFFFFF'
                : s.shieldHits >= 2
                  ? `rgba(16, 185, 129, ${0.7 + shieldPulse * 0.3})`
                  : `rgba(0, 230, 255, ${0.65 + shieldPulse * 0.25})`;
            ctx.lineWidth = s.shieldHits >= 2 ? 3 : 2;
            ctx.shadowColor = '#10B981';
            ctx.shadowBlur = 10;
            ctx.stroke();
            ctx.shadowBlur = 0;
          }

          // Ion thruster glow
          const flame = 5 + Math.sin(s.time * 30) * 2.5;
          ctx.fillStyle = '#00E6FF';
          ctx.beginPath();
          ctx.moveTo(-5, 9);
          ctx.lineTo(5, 9);
          ctx.lineTo(0, 11 + flame);
          ctx.closePath();
          ctx.fill();

          // Outer gold swept wings
          const wingGrad = ctx.createLinearGradient(-19, -8, 19, 12);
          wingGrad.addColorStop(0, '#FFF2B8');
          wingGrad.addColorStop(0.45, '#D4AF37');
          wingGrad.addColorStop(1, '#8F6F1A');
          ctx.shadowColor = '#D4AF37';
          ctx.shadowBlur = 9;
          ctx.beginPath();
          ctx.moveTo(0, -16);
          ctx.lineTo(19, 10);
          ctx.lineTo(8, 7);
          ctx.lineTo(-8, 7);
          ctx.lineTo(-19, 10);
          ctx.closePath();
          ctx.fillStyle = wingGrad;
          ctx.fill();
          ctx.strokeStyle = '#F6E29C';
          ctx.lineWidth = 1;
          ctx.stroke();

          // Central titanium fuselage
          ctx.shadowBlur = 0;
          const hullGrad = ctx.createLinearGradient(0, -14, 0, 9);
          hullGrad.addColorStop(0, '#2C3E50');
          hullGrad.addColorStop(1, '#172434');
          ctx.fillStyle = hullGrad;
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.lineTo(7, 8);
          ctx.lineTo(-7, 8);
          ctx.closePath();
          ctx.fill();

          // Cyan optical canopy
          ctx.fillStyle = '#00E6FF';
          ctx.beginPath();
          ctx.ellipse(0, -3, 2.6, 5.2, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = '800 7.2px JetBrains Mono, monospace';
          ctx.fillStyle = '#F6E29C';
          ctx.textAlign = 'center';
          ctx.fillText('LINTER', 0, 21);
          ctx.restore();
        }

        // Level / Powerup Banner
        if (s.bannerTimer > 0 && s.phase === 'playing') {
          ctx.fillStyle = 'rgba(11, 18, 32, 0.88)';
          ctx.strokeStyle = 'rgba(212, 175, 55, 0.58)';
          ctx.lineWidth = 1;
          ctx.fillRect(18, CANVAS_H / 2 - 16, CANVAS_W - 36, 28);
          ctx.strokeRect(18, CANVAS_H / 2 - 16, CANVAS_W - 36, 28);
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.fillStyle = '#F6E29C';
          ctx.textAlign = 'center';
          ctx.fillText(s.bannerText, CANVAS_W / 2, CANVAS_H / 2 + 2);
        }

        // Safe READY Overlay (stationary until PATCH / canvas tap)
        if (s.phase === 'ready') {
          ctx.fillStyle = 'rgba(11, 18, 32, 0.76)';
          ctx.fillRect(22, CANVAS_H / 2 - 28, CANVAS_W - 44, 62);
          ctx.strokeStyle = '#D4AF37';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(22, CANVAS_H / 2 - 28, CANVAS_W - 44, 62);

          ctx.textAlign = 'center';
          ctx.font = '800 11px JetBrains Mono, monospace';
          ctx.fillStyle = '#00E6FF';
          ctx.fillText('DIFESA PRONTA — PREMI PATCH PER INIZIARE', CANVAS_W / 2, CANVAS_H / 2 - 3);
          ctx.font = '600 9.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#F6E29C';
          ctx.fillText('Tocca schermo o premi PATCH · 3 Vite + Scudi', CANVAS_W / 2, CANVAS_H / 2 + 18);
          ctx.textAlign = 'left';
        }

        // End screens
        if (s.phase === 'won' || s.phase === 'lost') {
          ctx.fillStyle = 'rgba(11, 18, 32, 0.88)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 17px Inter, sans-serif';
          ctx.fillStyle = s.phase === 'won' ? '#10B981' : '#FCA5A5';
          ctx.fillText(
            s.phase === 'won' ? 'BUILD GREEN ✓ MONOLITH PATCHED!' : 'REGRESSION OVERLOAD',
            CANVAS_W / 2,
            CANVAS_H / 2 - 14,
          );
          ctx.font = '700 13px JetBrains Mono, monospace';
          ctx.fillStyle = '#E2E8F0';
          ctx.fillText(`SCORE: ${s.score} · LV ${s.level}/5`, CANVAS_W / 2, CANVAS_H / 2 + 12);
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.fillStyle = '#00E6FF';
          ctx.fillText('Premi PATCH o Reset per ripartire', CANVAS_W / 2, CANVAS_H / 2 + 34);
        }

        // Optical glass specular reflection & gold rim
        const sheen = ctx.createLinearGradient(0, 0, CANVAS_W * 0.8, CANVAS_H);
        sheen.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
        sheen.addColorStop(0.3, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, CANVAS_W - 2, CANVAS_H - 2);

        ctx.textAlign = 'left';
        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        syncHudNow();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [firePatch, syncHudNow]);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 10 }}>
        <div className="row-between" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="badge badge-cyan">
              <Terminal size={14} />
              <span>Lv.{hud.level}/5</span>
            </span>
            {hud.weapon !== 'SINGLE' && (
              <span className="badge badge-amber">
                {POWERUP_META[hud.weapon].badge} ({Math.ceil(hud.weaponTimer)}s)
              </span>
            )}
            {hud.shieldHits > 0 && (
              <span className="badge badge-success">
                <Shield size={12} />
                <span>SHIELD x{hud.shieldHits}</span>
              </span>
            )}
            {hud.bossHp > 0 && (
              <span className="badge badge-danger">
                MONOLITH {hud.bossHp}/{hud.bossMaxHp}
              </span>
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
            SCORE <strong style={{ color: '#00E6FF' }}>{hud.score}</strong>
          </span>
          <span>
            HP{' '}
            <strong style={{ color: hud.hp > 1 ? '#10B981' : '#F43F5E' }}>
              {'♥'.repeat(Math.max(0, hud.hp)) || '0'}
            </strong>
          </span>
          <span>
            AUTO{' '}
            <strong style={{ color: autoFire ? '#00E6FF' : 'var(--muted)' }}>
              {autoFire ? 'ON' : 'OFF'}
            </strong>
          </span>
        </div>

        <div
          className="game-canvas-box"
          style={{
            borderColor: 'rgba(212, 175, 55, 0.55)',
            background: 'linear-gradient(145deg, #172434, #0B1220)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W * DPR}
            height={CANVAS_H * DPR}
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}`, cursor: 'pointer' }}
            onPointerDown={(e) => {
              e.preventDefault();
              firePatch();
            }}
          />
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="PATCH"
          toneA="amber"
          labelB="AUTO"
          toneB="cyan"
          onChange={handleJoypadChange}
          onPressA={firePatch}
          onPressB={toggleAutoFire}
        />
      </div>
    </div>
  );
}
