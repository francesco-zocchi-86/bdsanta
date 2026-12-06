import { useCallback, useEffect, useRef, useState } from 'react';
import { Music, RotateCcw, Shield, Terminal, Volume2, VolumeX } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

type BugKind = 'NullPtr' | 'RaceCond' | 'MemLeak' | 'Heisenbug';
type WeaponKind = 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'BEAM';
type PowerUpKind = 'DOUBLE' | 'TRIPLE' | 'BEAM' | 'SHIELD';
type GamePhase = 'playing' | 'won' | 'lost';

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
const PLAYER_W = 36;

const BUG_COLORS: Record<BugKind, string> = {
  NullPtr: '#22d3ee',
  RaceCond: '#facc15',
  MemLeak: '#c084fc',
  Heisenbug: '#4ade80',
};

const POWERUP_META: Record<
  PowerUpKind,
  { badge: string; short: string; color: string; bg: string; banner: string }
> = {
  DOUBLE: {
    badge: '⚡ DOUBLE PATCH',
    short: '⚡2x PATCH',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.22)',
    banner: '⚡ DOUBLE PATCH · Doppio laser parallelo!',
  },
  TRIPLE: {
    badge: '🔱 TRIPLE REFACTOR',
    short: '🔱3x FAN',
    color: '#facc15',
    bg: 'rgba(250, 204, 21, 0.22)',
    banner: '🔱 TRIPLE REFACTOR · Ventaglio 3 colpi!',
  },
  BEAM: {
    badge: '🚀 INCREMENTAL BEAM',
    short: '🚀 BEAM',
    color: '#f472b6',
    bg: 'rgba(244, 114, 182, 0.22)',
    banner: '🚀 INCREMENTAL BEAM · Raggio perforante!',
  },
  SHIELD: {
    badge: '🛡️ UNIT TEST SHIELD',
    short: '🛡️ SHIELD',
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.22)',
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
    const span = CANVAS_W - 76;
    const stepX = cols > 1 ? span / (cols - 1) : 0;
    for (let r = 0; r < rows.length; r += 1) {
      const kind = rows[r];
      const hp = kind === 'MemLeak' ? 2 : kind === 'Heisenbug' && level >= 4 ? 2 : 1;
      for (let c = 0; c < cols; c += 1) {
        const x = 38 + c * stepX;
        list.push({
          id: id++,
          kind,
          x,
          baseX: x,
          y: startY + r * rowGap,
          w: 36,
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
    pushGrid(['RaceCond', 'NullPtr', 'NullPtr'], 6, 40, 34);
  } else if (level === 2) {
    pushGrid(['MemLeak', 'Heisenbug', 'RaceCond', 'NullPtr'], 6, 36, 33);
  } else if (level === 4) {
    pushGrid(['Heisenbug', 'MemLeak', 'RaceCond', 'NullPtr'], 7, 36, 32);
  } else if (level === 5) {
    // Escort drones alongside final boss
    pushGrid(['RaceCond'], 4, 108, 30);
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
  const palette = [color, '#ffffff', '#fbbf24', '#38bdf8'];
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
    alpha = 0.24 + 0.76 * (0.5 + 0.5 * Math.sin(time * 7.5 + e.phase));
  }
  ctx.globalAlpha = alpha;

  const primary = e.hitFlash > 0 ? '#ffffff' : e.color;
  ctx.shadowColor = primary;
  ctx.shadowBlur = e.hitFlash > 0 ? 14 : 8;

  if (e.kind === 'NullPtr') {
    // Cyan/red pointer-crab bug
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-13, -6);
    ctx.lineTo(13, -6);
    ctx.lineTo(16, 2);
    ctx.lineTo(9, 9);
    ctx.lineTo(-9, 9);
    ctx.lineTo(-16, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Red null core & claws
    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#ef4444';
    ctx.fillRect(-5, -3, 10, 6);
    ctx.fillStyle = primary;
    ctx.fillRect(-15, -9, 3, 4);
    ctx.fillRect(12, -9, 3, 4);
    ctx.fillRect(-10, 9, 3, 3);
    ctx.fillRect(7, 9, 3, 3);
  } else if (e.kind === 'RaceCond') {
    // Fast yellow lightning-bolt interceptor
    const tilt = Math.sin(time * 14 + e.phase) * 0.14;
    ctx.rotate(tilt);
    ctx.fillStyle = 'rgba(30, 27, 15, 0.92)';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(16, 0);
    ctx.lineTo(7, 9);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 9);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin flickering eyes
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-6, -3, 4, 3);
    ctx.fillRect(2, -3, 4, 3);
  } else if (e.kind === 'MemLeak') {
    // Bloated purple hex-core bug that expands
    const pulse = 1 + 0.06 * Math.sin(time * 5 + e.phase);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(36, 16, 56, 0.92)';
    ctx.strokeStyle = primary;
    ctx.lineWidth = e.hp > 1 ? 2.2 : 1.5;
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

    // Inner leak core + HP pips
    ctx.fillStyle = e.hp > 1 ? '#e879f9' : '#f43f5e';
    ctx.beginPath();
    ctx.arc(0, 0, e.hp > 1 ? 5 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Heisenbug: quantum ghostly saucer
    ctx.fillStyle = 'rgba(10, 34, 24, 0.88)';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 2]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#bbf7d0';
    ctx.font = '800 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ψ?', 0, 3);
  }

  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  ctx.font = '700 6.8px JetBrains Mono, monospace';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
  ctx.textAlign = 'center';
  ctx.fillText(e.kind, 0, 17);
  ctx.restore();
}

export function BugInvadersGame() {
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
    phase: 'playing' as GamePhase,
    playerX: CANVAS_W / 2,
    invulnTimer: 0,
    shieldFlash: 0,
    fireCooldown: 0,
    weapon: 'SINGLE' as WeaponKind,
    weaponTimer: 0,
    enemyDir: 1,
    enemyFireTimer: 1.0,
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
    bannerTimer: 2.3,
  });

  const [hud, setHud] = useState({
    level: 1,
    score: 0,
    hp: 3,
    shieldHits: 0,
    phase: 'playing' as GamePhase,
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

  const resetGame = useCallback(() => {
    const s = simRef.current;
    s.level = 1;
    s.score = 0;
    s.hp = 3;
    s.shieldHits = 0;
    s.phase = 'playing';
    s.playerX = CANVAS_W / 2;
    s.invulnTimer = 0;
    s.shieldFlash = 0;
    s.fireCooldown = 0;
    s.weapon = 'SINGLE';
    s.weaponTimer = 0;
    s.enemyDir = 1;
    s.enemyFireTimer = 1.0;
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
    s.bannerTimer = 2.3;
  }, []);

  const firePatch = useCallback(() => {
    const s = simRef.current;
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
          color: '#38bdf8',
        },
        {
          x: s.playerX + 10,
          y: PLAYER_Y - 14,
          vx: 0,
          vy: -335,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#38bdf8',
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
          color: '#facc15',
        },
        {
          x: s.playerX,
          y: PLAYER_Y - 15,
          vx: 0,
          vy: -335,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#fef08a',
        },
        {
          x: s.playerX + 8,
          y: PLAYER_Y - 13,
          vx: 72,
          vy: -320,
          fromEnemy: false,
          piercing: false,
          hitIds: new Set<number>(),
          color: '#facc15',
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
        color: '#f472b6',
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
        color: '#fbbf24',
      });
    }

    if (sfxOnRef.current) {
      synthRef.current?.playShoot();
    }
  }, []);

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
    let lastTs = performance.now();
    let hudAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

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

      // Update particles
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

      if (s.phase === 'playing') {
        s.playerX = Math.max(
          24,
          Math.min(CANVAS_W - 24, s.playerX + joy.x * 230 * dt),
        );

        if ((joy.actionA || autoFireRef.current) && s.fireCooldown <= 0) {
          firePatch();
        }

        // Update regular enemies
        if (s.enemies.length > 0) {
          const speed = 30 + s.level * 9 + Math.max(0, 20 - s.enemies.length) * 1.9;
          let hitEdge = false;
          for (const e of s.enemies) {
            if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
            e.baseX += s.enemyDir * speed * dt;

            if (e.kind === 'RaceCond') {
              // Fast horizontal zig-zag oscillation
              e.x = e.baseX + Math.sin(s.time * 6.4 + e.phase) * 18;
            } else {
              e.x = e.baseX;
            }

            if (e.kind === 'MemLeak') {
              // Expands slowly if not hit!
              e.scale = Math.min(1.52, e.scale + dt * 0.048);
            }

            const halfW = (e.w * e.scale) / 2;
            if (e.x + halfW > CANVAS_W - 8 || e.x - halfW < 8) {
              hitEdge = true;
            }
          }

          if (hitEdge) {
            s.enemyDir *= -1;
            for (const e of s.enemies) {
              e.y += s.boss.active ? 4 : 11;
              e.baseX = Math.max(26, Math.min(CANVAS_W - 26, e.baseX));
              if (e.y + (e.h * e.scale) / 2 >= PLAYER_Y - 14) {
                s.hp = 0;
                s.phase = 'lost';
                if (sfxOnRef.current) synthRef.current?.playFail();
              }
            }
          }

          // Enemy regression shots
          s.enemyFireTimer -= dt;
          if (s.enemyFireTimer <= 0 && s.enemies.length > 0) {
            s.enemyFireTimer = Math.max(0.45, 1.25 - s.level * 0.16);
            const shooter = s.enemies[Math.floor(Math.random() * s.enemies.length)];
            const aimVx =
              shooter.kind === 'RaceCond'
                ? Math.max(-75, Math.min(75, (s.playerX - shooter.x) * 0.45))
                : 0;
            s.bolts.push({
              x: shooter.x,
              y: shooter.y + 12,
              vx: aimVx,
              vy: 150 + s.level * 18,
              fromEnemy: true,
              piercing: false,
              hitIds: new Set<number>(),
              color: shooter.kind === 'Heisenbug' ? '#4ade80' : '#ef4444',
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

          // Periodic powerup drops during boss fights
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
              // Spread salvo "Deploy Venerdì 18"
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
                  color: '#fb7185',
                });
              }
            } else {
              // Aimed twin burst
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
                  color: '#f97316',
                },
                {
                  x: b.x + 38,
                  y: by,
                  vx: aimVx * 0.7,
                  vy: isOmega ? 210 : 185,
                  fromEnemy: true,
                  piercing: false,
                  hitIds: new Set<number>(),
                  color: '#f97316',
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
                s.invulnTimer = 0.45;
                spawnExplosion(s.particles, bolt.x, PLAYER_Y - 8, '#4ade80', 10, 0.8);
                if (sfxOnRef.current) synthRef.current?.playHit();
              } else {
                s.hp -= 1;
                s.invulnTimer = 1.25;
                spawnExplosion(s.particles, s.playerX, PLAYER_Y, '#ef4444', 14, 1.0);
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
                spawnExplosion(s.particles, bolt.x, bolt.y, '#fb7185', 7, 0.75);
                if (sfxOnRef.current) synthRef.current?.playHit();

                if (b.hp <= 0) {
                  b.hp = 0;
                  b.active = false;
                  s.score += b.level >= 5 ? 1000 : 600;
                  spawnExplosion(s.particles, b.x, b.y, '#f43f5e', 34, 1.45);
                  spawnExplosion(s.particles, b.x - 36, b.y, '#fbbf24', 18, 1.2);
                  spawnExplosion(s.particles, b.x + 36, b.y, '#22d3ee', 18, 1.2);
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

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // Deep space backdrop
        const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bgGrad.addColorStop(0, '#040811');
        bgGrad.addColorStop(0.55, '#070f1d');
        bgGrad.addColorStop(1, '#091426');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Multi-layer scrolling starfield
        for (const star of s.stars) {
          ctx.fillStyle =
            star.layer === 2
              ? `rgba(103, 232, 249, ${star.alpha})`
              : star.layer === 1
                ? `rgba(165, 180, 252, ${star.alpha})`
                : `rgba(148, 163, 184, ${star.alpha})`;
          ctx.fillRect(star.x, star.y, star.size, star.size);
        }

        // Subtle cyber scanlines
        ctx.fillStyle = 'rgba(34, 211, 238, 0.025)';
        for (let y = 0; y < CANVAS_H; y += 6) {
          ctx.fillRect(0, y, CANVAS_W, 1);
        }

        // Enemies
        for (const e of s.enemies) {
          drawBugSprite(ctx, e, s.time);
        }

        // Boss LEGACY MONOLITH
        if (s.boss.active) {
          const b = s.boss;
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.shadowColor = b.hitFlash > 0 ? '#ffffff' : '#f43f5e';
          ctx.shadowBlur = b.hitFlash > 0 ? 18 : 12;

          ctx.fillStyle = b.hitFlash > 0 ? '#3f1d2e' : '#181326';
          ctx.strokeStyle = b.hitFlash > 0 ? '#ffffff' : '#f43f5e';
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

          // Glowing vents & turrets
          const corePulse = 0.65 + 0.35 * Math.sin(s.time * 8);
          ctx.fillStyle = `rgba(244, 63, 94, ${corePulse})`;
          ctx.fillRect(-16, -b.h / 2 + 6, 32, 6);
          ctx.fillStyle = '#fb923c';
          ctx.fillRect(-44, b.h / 2 - 6, 12, 7);
          ctx.fillRect(32, b.h / 2 - 6, 12, 7);

          ctx.shadowBlur = 0;
          ctx.font = '800 9.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#fecdd3';
          ctx.textAlign = 'center';
          ctx.fillText(
            b.level >= 5 ? 'MONOLITH OMEGA' : 'LEGACY MONOLITH',
            0,
            4,
          );
          ctx.restore();

          // Large Boss HP Bar
          const barW = 210;
          const bx = (CANVAS_W - barW) / 2;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.fillRect(bx, 8, barW, 10);
          const hpGrad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
          hpGrad.addColorStop(0, '#f43f5e');
          hpGrad.addColorStop(1, '#fb923c');
          ctx.fillStyle = hpGrad;
          ctx.fillRect(bx + 1, 9, Math.max(0, (barW - 2) * (b.hp / b.maxHp)), 8);
          ctx.strokeStyle = '#fda4af';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx, 8, barW, 10);
          ctx.font = '700 7.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#fff1f2';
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
          ctx.fillStyle = '#f8fafc';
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
              ctx.fillStyle = '#fed7aa';
              ctx.textAlign = 'center';
              ctx.fillText(bolt.label, bolt.x, bolt.y - 9);
            }
          } else if (bolt.piercing) {
            ctx.fillStyle = '#fdf2f8';
            ctx.fillRect(bolt.x - 2.5, bolt.y - 12, 5, 22);
            ctx.strokeStyle = '#f472b6';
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

        // Player ship LINTER + Visible Unit Test Shield
        if (s.invulnTimer <= 0 || Math.floor(s.invulnTimer * 16) % 2 === 0) {
          ctx.save();
          ctx.translate(s.playerX, PLAYER_Y);

          // Visible energy shield
          if (s.shieldHits > 0) {
            const shieldPulse = 0.5 + 0.35 * Math.sin(s.time * 7);
            ctx.beginPath();
            ctx.arc(0, 0, 24, Math.PI * 1.08, Math.PI * 1.92);
            ctx.strokeStyle =
              s.shieldFlash > 0
                ? '#ffffff'
                : s.shieldHits >= 2
                  ? `rgba(74, 222, 128, ${0.7 + shieldPulse * 0.3})`
                  : `rgba(34, 211, 238, ${0.65 + shieldPulse * 0.25})`;
            ctx.lineWidth = s.shieldHits >= 2 ? 3 : 2;
            ctx.shadowColor = '#4ade80';
            ctx.shadowBlur = 10;
            ctx.stroke();

            if (s.shieldHits >= 2) {
              ctx.beginPath();
              ctx.arc(0, 0, 27, Math.PI * 1.15, Math.PI * 1.85);
              ctx.strokeStyle = 'rgba(134, 239, 172, 0.45)';
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }
            ctx.shadowBlur = 0;
          }

          // Thruster glow
          const flame = 5 + Math.sin(s.time * 32) * 2.5;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(-5, 9);
          ctx.lineTo(5, 9);
          ctx.lineTo(0, 10 + flame);
          ctx.closePath();
          ctx.fill();

          // Ship chassis
          const shipColor =
            s.weapon === 'BEAM'
              ? '#f472b6'
              : s.weapon === 'TRIPLE'
                ? '#facc15'
                : s.weapon === 'DOUBLE'
                  ? '#38bdf8'
                  : '#22d3ee';
          ctx.shadowColor = shipColor;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(0, -15);
          ctx.lineTo(18, 10);
          ctx.lineTo(7, 7);
          ctx.lineTo(-7, 7);
          ctx.lineTo(-18, 10);
          ctx.closePath();
          ctx.fillStyle = shipColor;
          ctx.fill();
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.shadowBlur = 0;

          ctx.font = '800 7.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#bae6fd';
          ctx.textAlign = 'center';
          ctx.fillText('LINTER', 0, 21);
          ctx.restore();
        }

        // Level / Powerup Banner
        if (s.bannerTimer > 0 && s.phase === 'playing') {
          ctx.fillStyle = 'rgba(7, 11, 20, 0.84)';
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
          ctx.lineWidth = 1;
          ctx.fillRect(18, CANVAS_H / 2 - 16, CANVAS_W - 36, 28);
          ctx.strokeRect(18, CANVAS_H / 2 - 16, CANVAS_W - 36, 28);
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.textAlign = 'center';
          ctx.fillText(s.bannerText, CANVAS_W / 2, CANVAS_H / 2 + 2);
        }

        // End screens
        if (s.phase === 'won' || s.phase === 'lost') {
          ctx.fillStyle = 'rgba(4, 8, 17, 0.86)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 17px Inter, sans-serif';
          ctx.fillStyle = s.phase === 'won' ? '#4ade80' : '#fca5a5';
          ctx.fillText(
            s.phase === 'won' ? 'BUILD GREEN ✓ MONOLITH PATCHED!' : 'REGRESSION OVERLOAD',
            CANVAS_W / 2,
            CANVAS_H / 2 - 12,
          );
          ctx.font = '700 13px JetBrains Mono, monospace';
          ctx.fillStyle = '#e2e8f0';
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
          hp: s.hp,
          shieldHits: s.shieldHits,
          phase: s.phase,
          weapon: s.weaponTimer > 0 ? s.weapon : 'SINGLE',
          weaponTimer: s.weaponTimer,
          bossHp: s.boss.active ? s.boss.hp : 0,
          bossMaxHp: s.boss.maxHp,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [firePatch]);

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
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span>
            HP{' '}
            <strong style={{ color: hud.hp > 1 ? 'var(--success)' : 'var(--danger)' }}>
              {'♥'.repeat(Math.max(0, hud.hp)) || '0'}
            </strong>
          </span>
          <span>
            AUTO{' '}
            <strong style={{ color: autoFire ? '#22d3ee' : 'var(--muted)' }}>
              {autoFire ? 'ON' : 'OFF'}
            </strong>
          </span>
        </div>

        <div className="game-canvas-box">
          <canvas
            ref={canvasRef}
            width={CANVAS_W * DPR}
            height={CANVAS_H * DPR}
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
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
