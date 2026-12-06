import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Terminal, Volume2, VolumeX } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';
import { ChiptuneSynth } from '../../utils/chiptune';

type BugKind = 'NullPtr' | 'Race' | 'MemLeak' | 'Fri18';

interface BugEnemy {
  id: number;
  kind: BugKind;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  color: string;
}

interface LaserBolt {
  x: number;
  y: number;
  vy: number;
  fromEnemy: boolean;
}

interface PowerUpCapsule {
  x: number;
  y: number;
  vy: number;
}

interface MonolithBoss {
  active: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  hp: number;
  maxHp: number;
  fireTimer: number;
}

type GamePhase = 'playing' | 'won' | 'lost';

const CANVAS_W = 380;
const CANVAS_H = 304;
const DPR = 2;
const PLAYER_Y = CANVAS_H - 28;
const PLAYER_W = 38;

const BUG_STYLES: Record<BugKind, { color: string; hp: number }> = {
  NullPtr: { color: '#ef4444', hp: 1 },
  Race: { color: '#f59e0b', hp: 1 },
  MemLeak: { color: '#c084fc', hp: 1 },
  Fri18: { color: '#fb923c', hp: 2 },
};

function createWaveEnemies(wave: number): BugEnemy[] {
  const kinds: BugKind[] = ['Fri18', 'MemLeak', 'Race', 'NullPtr'];
  const list: BugEnemy[] = [];
  const cols = 5;
  const rows = wave >= 2 ? 4 : 3;
  let id = 1;
  for (let r = 0; r < rows; r += 1) {
    const kind = kinds[r % kinds.length];
    const style = BUG_STYLES[kind];
    for (let c = 0; c < cols; c += 1) {
      list.push({
        id,
        kind,
        x: 42 + c * 66,
        y: 36 + r * 34,
        w: 48,
        h: 22,
        hp: style.hp,
        color: style.color,
      });
    }
    id += 1;
  }
  return list;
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

  const [musicOn, setMusicOn] = useState<boolean>(false);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const sfxOnRef = useRef<boolean>(true);
  sfxOnRef.current = sfxOn;

  const simRef = useRef({
    wave: 1,
    score: 0,
    hp: 3,
    phase: 'playing' as GamePhase,
    playerX: CANVAS_W / 2,
    invulnTimer: 0,
    fireCooldown: 0,
    doubleShotTimer: 0,
    enemyDir: 1,
    enemyFireTimer: 1.1,
    enemies: createWaveEnemies(1),
    boss: {
      active: false,
      x: CANVAS_W / 2,
      y: 56,
      w: 136,
      h: 42,
      vx: 72,
      hp: 24,
      maxHp: 24,
      fireTimer: 0.9,
    } as MonolithBoss,
    bolts: [] as LaserBolt[],
    powerUps: [] as PowerUpCapsule[],
    bannerText: 'WAVE 1 · Elimina NullPtr, Race, MemLeak e Fri18',
    bannerTimer: 2.5,
  });

  const [hud, setHud] = useState({
    wave: 1,
    score: 0,
    hp: 3,
    phase: 'playing' as GamePhase,
    doubleShot: false,
    bossHp: 0,
    bossMaxHp: 24,
  });

  const getSynth = useCallback(() => {
    if (!synthRef.current) {
      synthRef.current = new ChiptuneSynth();
    }
    return synthRef.current;
  }, []);

  useEffect(() => {
    return () => {
      synthRef.current?.dispose();
      synthRef.current = null;
    };
  }, []);

  const resetGame = useCallback(() => {
    const s = simRef.current;
    s.wave = 1;
    s.score = 0;
    s.hp = 3;
    s.phase = 'playing';
    s.playerX = CANVAS_W / 2;
    s.invulnTimer = 0;
    s.fireCooldown = 0;
    s.doubleShotTimer = 0;
    s.enemyDir = 1;
    s.enemyFireTimer = 1.1;
    s.enemies = createWaveEnemies(1);
    s.boss = {
      active: false,
      x: CANVAS_W / 2,
      y: 56,
      w: 136,
      h: 42,
      vx: 72,
      hp: 24,
      maxHp: 24,
      fireTimer: 0.9,
    };
    s.bolts = [];
    s.powerUps = [];
    s.bannerText = 'WAVE 1 · LINTER pronto al deploy';
    s.bannerTimer = 2.2;
  }, []);

  const firePatch = useCallback(() => {
    const s = simRef.current;
    if (s.phase !== 'playing' || s.fireCooldown > 0) return;
    s.fireCooldown = 0.2;
    if (s.doubleShotTimer > 0) {
      s.bolts.push(
        { x: s.playerX - 10, y: PLAYER_Y - 12, vy: -310, fromEnemy: false },
        { x: s.playerX + 10, y: PLAYER_Y - 12, vy: -310, fromEnemy: false },
      );
    } else {
      s.bolts.push({ x: s.playerX, y: PLAYER_Y - 12, vy: -310, fromEnemy: false });
    }
    if (sfxOnRef.current) {
      getSynth().playShoot();
    }
  }, [getSynth]);

  const toggleMusic = useCallback(() => {
    const synth = getSynth();
    setMusicOn((prev) => {
      const next = !prev;
      if (next) {
        synth.startMusic('arcade-pulse');
      } else {
        synth.stopMusic();
      }
      return next;
    });
  }, [getSynth]);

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

      if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - dt);
      if (s.invulnTimer > 0) s.invulnTimer = Math.max(0, s.invulnTimer - dt);
      if (s.fireCooldown > 0) s.fireCooldown = Math.max(0, s.fireCooldown - dt);
      if (s.doubleShotTimer > 0) s.doubleShotTimer = Math.max(0, s.doubleShotTimer - dt);

      if (s.phase === 'playing') {
        // Player movement
        s.playerX = Math.max(
          24,
          Math.min(CANVAS_W - 24, s.playerX + joy.x * 210 * dt),
        );

        // Hold A for continuous auto-fire
        if (joy.actionA && s.fireCooldown <= 0) {
          firePatch();
        }

        // Move regular enemies
        if (s.enemies.length > 0) {
          const speed = 34 + s.wave * 10 + Math.max(0, 16 - s.enemies.length) * 2.2;
          let hitEdge = false;
          for (const e of s.enemies) {
            e.x += s.enemyDir * speed * dt;
            if (e.x + e.w / 2 > CANVAS_W - 10 || e.x - e.w / 2 < 10) {
              hitEdge = true;
            }
          }
          if (hitEdge) {
            s.enemyDir *= -1;
            for (const e of s.enemies) {
              e.y += 12;
              if (e.y + e.h / 2 >= PLAYER_Y - 12) {
                s.hp = 0;
                s.phase = 'lost';
              }
            }
          }

          // Enemy Regression shot
          s.enemyFireTimer -= dt;
          if (s.enemyFireTimer <= 0 && s.enemies.length > 0) {
            s.enemyFireTimer = Math.max(0.55, 1.35 - s.wave * 0.18);
            const shooter = s.enemies[Math.floor(Math.random() * s.enemies.length)];
            s.bolts.push({
              x: shooter.x,
              y: shooter.y + 12,
              vy: 145 + s.wave * 18,
              fromEnemy: true,
            });
          }
        } else if (s.boss.active) {
          // Mini-boss LEGACY MONOLITH
          const b = s.boss;
          b.x += b.vx * dt;
          if (b.x + b.w / 2 > CANVAS_W - 14) {
            b.x = CANVAS_W - 14 - b.w / 2;
            b.vx = -Math.abs(b.vx);
          } else if (b.x - b.w / 2 < 14) {
            b.x = 14 + b.w / 2;
            b.vx = Math.abs(b.vx);
          }
          b.fireTimer -= dt;
          if (b.fireTimer <= 0) {
            b.fireTimer = 0.85;
            s.bolts.push(
              { x: b.x - 36, y: b.y + b.h / 2, vy: 175, fromEnemy: true },
              { x: b.x, y: b.y + b.h / 2, vy: 195, fromEnemy: true },
              { x: b.x + 36, y: b.y + b.h / 2, vy: 175, fromEnemy: true },
            );
          }
        }

        // Update bolts
        const survivingBolts: LaserBolt[] = [];
        for (const bolt of s.bolts) {
          bolt.y += bolt.vy * dt;
          if (bolt.y < -10 || bolt.y > CANVAS_H + 10) continue;

          if (bolt.fromEnemy) {
            if (
              s.invulnTimer <= 0 &&
              Math.abs(bolt.x - s.playerX) < PLAYER_W / 2 &&
              Math.abs(bolt.y - PLAYER_Y) < 12
            ) {
              s.hp -= 1;
              s.invulnTimer = 1.2;
              if (sfxOnRef.current) getSynth().playHit();
              if (s.hp <= 0) {
                s.phase = 'lost';
              }
              continue;
            }
            survivingBolts.push(bolt);
          } else {
            let consumed = false;
            for (const e of s.enemies) {
              if (
                Math.abs(bolt.x - e.x) <= e.w / 2 + 2 &&
                Math.abs(bolt.y - e.y) <= e.h / 2 + 4
              ) {
                e.hp -= 1;
                consumed = true;
                if (sfxOnRef.current) getSynth().playHit();
                if (e.hp <= 0) {
                  s.score += e.kind === 'Fri18' ? 150 : 100;
                  if (Math.random() < 0.18) {
                    s.powerUps.push({ x: e.x, y: e.y, vy: 82 });
                  }
                }
                break;
              }
            }
            s.enemies = s.enemies.filter((e) => e.hp > 0);

            if (!consumed && s.boss.active) {
              const b = s.boss;
              if (
                Math.abs(bolt.x - b.x) <= b.w / 2 &&
                Math.abs(bolt.y - b.y) <= b.h / 2
              ) {
                b.hp -= 1;
                consumed = true;
                s.score += 40;
                if (sfxOnRef.current) getSynth().playHit();
                if (b.hp <= 0) {
                  b.active = false;
                  s.score += 600;
                  s.phase = 'won';
                  if (sfxOnRef.current) getSynth().playWin();
                }
              }
            }

            if (!consumed) survivingBolts.push(bolt);
          }
        }
        s.bolts = survivingBolts;

        // Power-up capsules (Incremental)
        const nextPups: PowerUpCapsule[] = [];
        for (const p of s.powerUps) {
          p.y += p.vy * dt;
          if (Math.abs(p.x - s.playerX) < 24 && Math.abs(p.y - PLAYER_Y) < 16) {
            s.doubleShotTimer = 8.5;
            s.score += 120;
            s.bannerText = 'INCREMENTAL BUILD · Doppio laser PATCH!';
            s.bannerTimer = 2.0;
            if (sfxOnRef.current) getSynth().playBlip(true);
            continue;
          }
          if (p.y < CANVAS_H + 12) nextPups.push(p);
        }
        s.powerUps = nextPups;

        // Wave clear check
        if (s.phase === 'playing' && s.enemies.length === 0 && !s.boss.active) {
          if (s.wave === 1) {
            s.wave = 2;
            s.enemies = createWaveEnemies(2);
            s.bannerText = 'WAVE 2 · Bug Sprint intensivo!';
            s.bannerTimer = 2.2;
          } else if (s.wave === 2) {
            s.wave = 3;
            s.boss.active = true;
            s.boss.hp = 24;
            s.boss.maxHp = 24;
            s.bannerText = 'BOSS WAVE · LEGACY MONOLITH!';
            s.bannerTimer = 2.6;
          }
        }
      }

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        ctx.fillStyle = '#070b12';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Subtle scanlines
        ctx.fillStyle = 'rgba(34, 211, 238, 0.03)';
        for (let y = 0; y < CANVAS_H; y += 6) {
          ctx.fillRect(0, y, CANVAS_W, 1);
        }

        // Enemies
        for (const e of s.enemies) {
          ctx.fillStyle = 'rgba(15, 23, 36, 0.92)';
          ctx.strokeStyle = e.color;
          ctx.lineWidth = 1.5;
          ctx.fillRect(e.x - e.w / 2, e.y - e.h / 2, e.w, e.h);
          ctx.strokeRect(e.x - e.w / 2, e.y - e.h / 2, e.w, e.h);
          ctx.font = '700 8.5px JetBrains Mono, monospace';
          ctx.fillStyle = e.color;
          ctx.textAlign = 'center';
          ctx.fillText(e.kind, e.x, e.y + 3);
        }

        // Boss LEGACY MONOLITH
        if (s.boss.active) {
          const b = s.boss;
          ctx.fillStyle = '#1e1b2e';
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 2;
          ctx.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
          ctx.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
          ctx.font = '800 10px JetBrains Mono, monospace';
          ctx.fillStyle = '#fda4af';
          ctx.textAlign = 'center';
          ctx.fillText('LEGACY MONOLITH', b.x, b.y + 3);

          // Boss HP bar
          const barW = 180;
          const bx = (CANVAS_W - barW) / 2;
          ctx.fillStyle = '#111827';
          ctx.fillRect(bx, 10, barW, 8);
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(bx, 10, barW * (b.hp / b.maxHp), 8);
          ctx.strokeStyle = '#fda4af';
          ctx.lineWidth = 1;
          ctx.strokeRect(bx, 10, barW, 8);
        }

        // Power-up capsules
        for (const p of s.powerUps) {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 1.5;
          ctx.fillRect(p.x - 24, p.y - 8, 48, 16);
          ctx.strokeRect(p.x - 24, p.y - 8, 48, 16);
          ctx.font = '700 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#86efac';
          ctx.textAlign = 'center';
          ctx.fillText('INCR 2x', p.x, p.y + 3);
        }

        // Bolts
        for (const bolt of s.bolts) {
          if (bolt.fromEnemy) {
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(bolt.x - 2.5, bolt.y - 5, 5, 10);
          } else {
            ctx.fillStyle = '#fbbf24';
            ctx.fillRect(bolt.x - 1.8, bolt.y - 7, 3.6, 13);
          }
        }

        // Player ship LINTER
        if (s.invulnTimer <= 0 || Math.floor(s.invulnTimer * 14) % 2 === 0) {
          ctx.save();
          ctx.translate(s.playerX, PLAYER_Y);
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.lineTo(18, 10);
          ctx.lineTo(6, 6);
          ctx.lineTo(-6, 6);
          ctx.lineTo(-18, 10);
          ctx.closePath();
          ctx.fillStyle = s.doubleShotTimer > 0 ? '#4ade80' : '#22d3ee';
          ctx.fill();
          ctx.font = '700 8px JetBrains Mono, monospace';
          ctx.fillStyle = '#a5f3fc';
          ctx.textAlign = 'center';
          ctx.fillText('LINTER', 0, 20);
          ctx.restore();
        }

        // Banner text
        if (s.bannerTimer > 0 && s.phase === 'playing') {
          ctx.fillStyle = 'rgba(11, 16, 22, 0.78)';
          ctx.fillRect(24, CANVAS_H / 2 - 16, CANVAS_W - 48, 28);
          ctx.font = '700 10.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.textAlign = 'center';
          ctx.fillText(s.bannerText, CANVAS_W / 2, CANVAS_H / 2 + 2);
        }

        // End screens
        if (s.phase === 'won' || s.phase === 'lost') {
          ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 18px Inter, sans-serif';
          ctx.fillStyle = s.phase === 'won' ? '#4ade80' : '#fca5a5';
          ctx.fillText(
            s.phase === 'won' ? 'BUILD GREEN ✓ MONOLITH PATCHED!' : 'REGRESSION OVERLOAD',
            CANVAS_W / 2,
            CANVAS_H / 2 - 10,
          );
          ctx.font = '700 13px JetBrains Mono, monospace';
          ctx.fillStyle = '#e8f0f8';
          ctx.fillText(`SCORE: ${s.score}`, CANVAS_W / 2, CANVAS_H / 2 + 16);
        }

        ctx.textAlign = 'left';
        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        setHud({
          wave: s.wave,
          score: s.score,
          hp: s.hp,
          phase: s.phase,
          doubleShot: s.doubleShotTimer > 0,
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
  }, [firePatch, getSynth]);

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 10 }}>
        <div className="row-between">
          <div className="row">
            <span className="badge badge-cyan">
              <Terminal size={14} />
              <span>Wave {hud.wave}/3</span>
            </span>
            {hud.doubleShot && <span className="badge badge-success">INCREMENTAL 2x</span>}
            {hud.bossHp > 0 && (
              <span className="badge badge-danger">
                MONOLITH {hud.bossHp}/{hud.bossMaxHp}
              </span>
            )}
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 38, padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={() => setSfxOn((v) => !v)}
              aria-label={sfxOn ? 'Disattiva SFX' : 'Attiva SFX'}
            >
              {sfxOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>SFX</span>
            </button>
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
        </div>

        <div className="game-metric-row mono">
          <span>
            SCORE <strong style={{ color: 'var(--accent)' }}>{hud.score}</strong>
          </span>
          <span>
            SHIELD{' '}
            <strong style={{ color: hud.hp > 1 ? 'var(--success)' : 'var(--danger)' }}>
              {'♥'.repeat(Math.max(0, hud.hp)) || '0'}
            </strong>
          </span>
          <span>
            8-BIT{' '}
            <strong style={{ color: musicOn ? 'var(--amber-bright)' : 'var(--muted)' }}>
              {musicOn ? 'ON' : 'OFF'}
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
          labelB="8-BIT"
          toneB="cyan"
          onChange={handleJoypadChange}
          onPressA={firePatch}
          onPressB={toggleMusic}
        />
      </div>
    </div>
  );
}
