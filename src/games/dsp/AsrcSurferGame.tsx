import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Waves } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';

interface SyncStar {
  id: number;
  fifoX: number; // 0..100 (% along FIFO width)
  y: number;
  speed: number;
  phase: number;
  collected: boolean;
}

interface SplashParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface WaveDef {
  name: string;
  basePpm: number;
  thermalAmp: number;
  thermalFreq: number;
}

const WAVES: readonly WaveDef[] = [
  { name: 'Onda 1 · +45 ppm', basePpm: 45, thermalAmp: 0, thermalFreq: 0 },
  { name: 'Onda 2 · -60 ppm', basePpm: -60, thermalAmp: 4, thermalFreq: 0.4 },
  { name: 'Onda 3 · Deriva Termica', basePpm: 35, thermalAmp: 36, thermalFreq: 0.55 },
  { name: 'Onda 4 · Quarzo Caldo', basePpm: -48, thermalAmp: 42, thermalFreq: 0.72 },
];

const CANVAS_W = 380;
const CANVAS_H = 256;
const DPR = 2;
const BOAT_Y = 204;
const TRACK_LEFT = 24;
const TRACK_RIGHT = CANVAS_W - 24;
const TRACK_W = TRACK_RIGHT - TRACK_LEFT;

function fifoToCanvasX(fifoPct: number): number {
  return TRACK_LEFT + (Math.max(0, Math.min(100, fifoPct)) / 100) * TRACK_W;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  rot: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = rot + (i * Math.PI) / 5;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function AsrcSurferGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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
    score: 0,
    starsCollected: 0,
    waveIdx: 0,
    waveTime: 0,
    totalTime: 0,
    fifoPct: 50,
    trimPpm: 0,
    estimPpm: 0,
    trueDriftPpm: 45,
    estimPulse: 0,
    lockTimer: 0,
    feedbackMsg: 'Usa ← → per regolare il trim ASRC e resta nel verde!',
    feedbackTone: 'cyan' as 'cyan' | 'green' | 'amber',
    feedbackTimer: 3.0,
    nextStarId: 1,
    spawnTimer: 0.7,
    stars: [] as SyncStar[],
    particles: [] as SplashParticle[],
  });

  const [hud, setHud] = useState({
    score: 0,
    waveIdx: 0,
    fifoPct: 50,
    trimPpm: 0,
    estimPpm: 0,
    errPpm: 45,
    locked: false,
    lockTimer: 0,
    feedbackMsg: 'Usa ← → per regolare il trim ASRC e resta nel verde!',
    feedbackTone: 'cyan' as 'cyan' | 'green' | 'amber',
  });

  const handleReset = useCallback(() => {
    const s = simRef.current;
    s.score = 0;
    s.starsCollected = 0;
    s.waveIdx = 0;
    s.waveTime = 0;
    s.fifoPct = 50;
    s.trimPpm = 0;
    s.estimPpm = 0;
    s.trueDriftPpm = WAVES[0].basePpm;
    s.estimPulse = 0;
    s.lockTimer = 0;
    s.spawnTimer = 0.6;
    s.stars = [];
    s.particles = [];
    s.feedbackMsg = 'Nuova sessione: segui lo stimatore con ESTIM!';
    s.feedbackTone = 'cyan';
    s.feedbackTimer = 2.6;
  }, []);

  const handlePressEstim = useCallback(() => {
    const s = simRef.current;
    // Converge Drift Estimator strongly toward real hidden drift + gentle assist on trim
    s.estimPpm += (s.trueDriftPpm - s.estimPpm) * 0.78;
    s.trimPpm += (s.trueDriftPpm - s.trimPpm) * 0.35;
    s.estimPulse = 1.0;
    s.feedbackMsg = `Stimatore convergente: ~${s.estimPpm >= 0 ? '+' : ''}${s.estimPpm.toFixed(1)} ppm`;
    s.feedbackTone = 'cyan';
    s.feedbackTimer = 2.2;
  }, []);

  const handlePressLock = useCallback(() => {
    const s = simRef.current;
    const err = Math.abs(s.trueDriftPpm - s.trimPpm);
    if (err < 4) {
      s.lockTimer = 6.0;
      s.score += 250;
      s.feedbackMsg = 'ASRC LOCKED! +250 pt · Boost 2x attivo';
      s.feedbackTone = 'green';
      s.feedbackTimer = 2.8;
      const bx = fifoToCanvasX(s.fifoPct);
      for (let i = 0; i < 16; i += 1) {
        const ang = (i / 16) * Math.PI * 2;
        s.particles.push({
          x: bx,
          y: BOAT_Y,
          vx: Math.cos(ang) * (50 + Math.random() * 55),
          vy: Math.sin(ang) * (50 + Math.random() * 55),
          life: 0.7,
          color: '#22c55e',
        });
      }
    } else {
      s.feedbackMsg = `Errore ${err.toFixed(1)} ppm (serve < 4 ppm per LOCK)`;
      s.feedbackTone = 'amber';
      s.feedbackTimer = 2.0;
    }
  }, []);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const s = simRef.current;
      const joy = joypadRef.current;
      s.totalTime += dt;
      s.waveTime += dt;
      if (s.estimPulse > 0) s.estimPulse = Math.max(0, s.estimPulse - dt * 1.4);
      if (s.feedbackTimer > 0) s.feedbackTimer = Math.max(0, s.feedbackTimer - dt);

      // Wave progression every 16s
      if (s.waveTime >= 16) {
        s.waveTime = 0;
        s.waveIdx = (s.waveIdx + 1) % WAVES.length;
        s.feedbackMsg = `${WAVES[s.waveIdx].name} in arrivo!`;
        s.feedbackTone = 'amber';
        s.feedbackTimer = 2.5;
      }

      const wave = WAVES[s.waveIdx];
      s.trueDriftPpm =
        wave.basePpm +
        (wave.thermalAmp > 0
          ? wave.thermalAmp * Math.sin(s.totalTime * wave.thermalFreq)
          : 0);

      // Player trim control via joypad X
      if (Math.abs(joy.x) > 0.05) {
        s.trimPpm = Math.max(-120, Math.min(120, s.trimPpm + joy.x * 86 * dt));
      }

      // Locked mode gently tracks drift and stabilizes FIFO
      if (s.lockTimer > 0) {
        s.lockTimer = Math.max(0, s.lockTimer - dt);
        s.trimPpm += (s.trueDriftPpm - s.trimPpm) * Math.min(1, dt * 4.5);
        s.fifoPct += (50 - s.fifoPct) * Math.min(1, dt * 2.4);
      }

      const errPpm = s.trueDriftPpm - s.trimPpm;
      // Drift pushes FIFO level; joypad movement also gives direct responsive steering
      s.fifoPct += errPpm * 0.14 * dt + joy.x * 26 * dt;
      if (s.fifoPct < 6) {
        s.fifoPct = 6;
      } else if (s.fifoPct > 94) {
        s.fifoPct = 94;
      }

      // Spawn Sync stars
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        s.spawnTimer = 1.15 + Math.random() * 0.55;
        s.stars.push({
          id: s.nextStarId,
          fifoX: 28 + Math.random() * 44,
          y: 26,
          speed: 68 + s.waveIdx * 8,
          phase: Math.random() * Math.PI * 2,
          collected: false,
        });
        s.nextStarId += 1;
      }

      const boatX = fifoToCanvasX(s.fifoPct);
      const inGreenZone = s.fifoPct >= 35 && s.fifoPct <= 65;

      // Update stars & collisions
      for (const star of s.stars) {
        star.y += star.speed * dt;
        star.phase += dt * 3.2;
        if (!star.collected) {
          const sx = fifoToCanvasX(star.fifoX);
          const dist = Math.hypot(sx - boatX, star.y - BOAT_Y);
          if (dist < 24) {
            star.collected = true;
            s.starsCollected += 1;
            const mult = s.lockTimer > 0 ? 2 : 1;
            const pts = (inGreenZone ? 100 : 50) * mult;
            s.score += pts;
            for (let i = 0; i < 8; i += 1) {
              const a = (i / 8) * Math.PI * 2;
              s.particles.push({
                x: sx,
                y: star.y,
                vx: Math.cos(a) * 48,
                vy: Math.sin(a) * 48,
                life: 0.45,
                color: '#22d3ee',
              });
            }
          }
        }
      }
      s.stars = s.stars.filter((st) => !st.collected && st.y < CANVAS_H - 22);

      // Update particles
      for (const p of s.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
      }
      s.particles = s.particles.filter((p) => p.life > 0);

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        // Deep river background
        const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bgGrad.addColorStop(0, '#07111b');
        bgGrad.addColorStop(1, '#091926');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Flowing audio sine river streamlines
        for (let r = 0; r < 5; r += 1) {
          ctx.beginPath();
          const xBase = TRACK_LEFT + ((r + 0.5) / 5) * TRACK_W;
          for (let y = 0; y <= CANVAS_H; y += 12) {
            const waveOffset = Math.sin(y * 0.045 - s.totalTime * 4.2 + r * 1.3) * 8;
            if (y === 0) ctx.moveTo(xBase + waveOffset, y);
            else ctx.lineTo(xBase + waveOffset, y);
          }
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.11)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Green Safe Zone river channel (35%..65%)
        const gx1 = fifoToCanvasX(35);
        const gx2 = fifoToCanvasX(65);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.09)';
        ctx.fillRect(gx1, 14, gx2 - gx1, CANVAS_H - 50);
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.32)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(gx1, 14);
        ctx.lineTo(gx1, CANVAS_H - 36);
        ctx.moveTo(gx2, 14);
        ctx.lineTo(gx2, CANVAS_H - 36);
        ctx.stroke();
        ctx.setLineDash([]);

        // Drift Estimator radar pulse
        if (s.estimPulse > 0) {
          ctx.beginPath();
          ctx.arc(boatX, BOAT_Y, (1 - s.estimPulse) * 65 + 14, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(34, 211, 238, ${s.estimPulse * 0.7})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Sync Stars
        for (const star of s.stars) {
          const sx = fifoToCanvasX(star.fifoX);
          ctx.save();
          drawStar(ctx, sx, star.y, 9, 4.2, star.phase);
          ctx.fillStyle = '#22d3ee';
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 10;
          ctx.fill();
          ctx.restore();
        }

        // Particles
        for (const p of s.particles) {
          ctx.globalAlpha = Math.max(0, p.life * 1.6);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Boat / ASRC Cursor
        ctx.save();
        ctx.translate(boatX, BOAT_Y);
        ctx.rotate(Math.max(-0.26, Math.min(0.26, joy.x * 0.22)));
        if (s.lockTimer > 0) {
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 1.6;
          ctx.fill();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.lineTo(14, 12);
        ctx.lineTo(0, 6);
        ctx.lineTo(-14, 12);
        ctx.closePath();
        ctx.fillStyle = s.lockTimer > 0 ? '#4ade80' : inGreenZone ? '#22d3ee' : '#f59e0b';
        ctx.shadowColor = s.lockTimer > 0 ? '#22c55e' : '#22d3ee';
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.restore();

        // Bottom FIFO Buffer Bar (0%..100%)
        const barY = CANVAS_H - 26;
        const barH = 14;
        ctx.fillStyle = '#0d1722';
        ctx.fillRect(TRACK_LEFT, barY, TRACK_W, barH);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
        ctx.fillRect(TRACK_LEFT, barY, TRACK_W * 0.2, barH);
        ctx.fillRect(TRACK_LEFT + TRACK_W * 0.8, barY, TRACK_W * 0.2, barH);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.34)';
        ctx.fillRect(gx1, barY, gx2 - gx1, barH);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.strokeRect(TRACK_LEFT, barY, TRACK_W, barH);

        // FIFO Cursor tick
        ctx.fillStyle = '#e8f0f8';
        ctx.fillRect(boatX - 2, barY - 3, 4, barH + 6);

        ctx.font = '600 9px JetBrains Mono, monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('UNDERRUN', TRACK_LEFT + 4, barY + 10);
        ctx.fillText('FIFO 35..65%', gx1 + 14, barY + 10);
        ctx.fillText('OVERRUN', TRACK_RIGHT - 48, barY + 10);

        // Top canvas telemetry strip
        ctx.fillStyle = 'rgba(11, 16, 22, 0.72)';
        ctx.fillRect(8, 6, CANVAS_W - 16, 22);
        ctx.font = '700 10px JetBrains Mono, monospace';
        ctx.fillStyle = '#22d3ee';
        ctx.fillText(`TRIM ${s.trimPpm >= 0 ? '+' : ''}${s.trimPpm.toFixed(1)} ppm`, 14, 20);
        ctx.fillStyle = '#a5f3fc';
        ctx.fillText(`ESTIM ${s.estimPpm >= 0 ? '+' : ''}${s.estimPpm.toFixed(1)}`, 156, 20);
        ctx.fillStyle = Math.abs(errPpm) < 4 ? '#4ade80' : '#fbbf24';
        ctx.fillText(`ERR ${errPpm >= 0 ? '+' : ''}${errPpm.toFixed(1)}`, 284, 20);

        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        setHud({
          score: s.score,
          waveIdx: s.waveIdx,
          fifoPct: Math.round(s.fifoPct),
          trimPpm: Math.round(s.trimPpm * 10) / 10,
          estimPpm: Math.round(s.estimPpm * 10) / 10,
          errPpm: Math.round(errPpm * 10) / 10,
          locked: s.lockTimer > 0,
          lockTimer: Math.ceil(s.lockTimer),
          feedbackMsg: s.feedbackMsg,
          feedbackTone: s.feedbackTone,
        });
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const fifoInZone = hud.fifoPct >= 35 && hud.fifoPct <= 65;

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: 10 }}>
        <div className="row-between">
          <div className="row">
            <span className="badge badge-cyan">
              <Waves size={14} />
              <span>{WAVES[hud.waveIdx].name}</span>
            </span>
            {hud.locked && (
              <span className="badge badge-success">ASRC LOCKED ({hud.lockTimer}s)</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 38, padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={handleReset}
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
            FIFO{' '}
            <strong style={{ color: fifoInZone ? 'var(--success)' : 'var(--amber-bright)' }}>
              {hud.fifoPct}%
            </strong>
          </span>
          <span>
            |ERR|{' '}
            <strong
              style={{
                color: Math.abs(hud.errPpm) < 4 ? 'var(--success)' : 'var(--amber-bright)',
              }}
            >
              {Math.abs(hud.errPpm).toFixed(1)} ppm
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

        <div
          className="action-hint-box"
          style={{
            borderColor:
              hud.feedbackTone === 'green'
                ? 'rgba(34, 197, 94, 0.45)'
                : hud.feedbackTone === 'amber'
                  ? 'rgba(245, 158, 11, 0.45)'
                  : 'rgba(34, 211, 238, 0.3)',
          }}
        >
          {hud.feedbackMsg}
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="ESTIM"
          toneA="cyan"
          labelB="LOCK"
          toneB="green"
          onChange={handleJoypadChange}
          onPressA={handlePressEstim}
          onPressB={handlePressLock}
        />
      </div>
    </div>
  );
}
