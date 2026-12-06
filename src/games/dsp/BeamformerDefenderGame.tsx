import { useCallback, useEffect, useRef, useState } from 'react';
import { Radio, RotateCcw } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { JoypadState } from '../../components/VirtualJoypad';

type WaveSourceKind = 'voice' | 'noise';

interface IncomingWave {
  id: number;
  kind: WaveSourceKind;
  angle: number; // radians
  dist: number; // distance from center
  speed: number;
  resolved: boolean;
}

interface NullPulse {
  angle: number;
  dist: number;
  life: number;
}

interface FloatingTag {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const CANVAS_W = 380;
const CANVAS_H = 310;
const DPR = 2;
const CX = CANVAS_W / 2;
const CY = CANVAS_H / 2;
const ARRAY_RADIUS = 24;
const MAX_DIST = 165;

function normalizeAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function BeamformerDefenderGame() {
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
    score: 0,
    integrity: 5,
    voicesCaptured: 0,
    noisesNulled: 0,
    beamAngle: -Math.PI / 2,
    wideMode: false,
    gameOver: false,
    spawnTimer: 0.9,
    nextId: 1,
    waves: [] as IncomingWave[],
    pulses: [] as NullPulse[],
    tags: [] as FloatingTag[],
    totalTime: 0,
  });

  const [hud, setHud] = useState({
    score: 0,
    integrity: 5,
    voicesCaptured: 0,
    noisesNulled: 0,
    wideMode: false,
    angleDeg: 270,
    gameOver: false,
  });

  const resetGame = useCallback(() => {
    const s = simRef.current;
    s.score = 0;
    s.integrity = 5;
    s.voicesCaptured = 0;
    s.noisesNulled = 0;
    s.beamAngle = -Math.PI / 2;
    s.wideMode = false;
    s.gameOver = false;
    s.spawnTimer = 0.8;
    s.waves = [];
    s.pulses = [];
    s.tags = [];
  }, []);

  const handlePressNull = useCallback(() => {
    const s = simRef.current;
    if (s.gameOver) return;
    s.pulses.push({ angle: s.beamAngle, dist: 26, life: 0.4 });
    const halfCone = s.wideMode ? 0.52 : 0.36;
    let hitAny = false;
    for (const w of s.waves) {
      if (w.resolved || w.kind !== 'noise') continue;
      const diff = Math.abs(normalizeAngleDiff(w.angle, s.beamAngle));
      if (diff <= halfCone) {
        w.resolved = true;
        hitAny = true;
        s.noisesNulled += 1;
        s.score += 150;
        s.tags.push({
          x: CX + Math.cos(w.angle) * w.dist,
          y: CY + Math.sin(w.angle) * w.dist,
          text: 'NULL +150',
          color: '#fbbf24',
          life: 0.9,
        });
      }
    }
    if (!hitAny) {
      s.tags.push({
        x: CX + Math.cos(s.beamAngle) * 76,
        y: CY + Math.sin(s.beamAngle) * 76,
        text: 'NULL PULSE',
        color: '#94a3b8',
        life: 0.55,
      });
    }
  }, []);

  const handlePressWide = useCallback(() => {
    const s = simRef.current;
    if (s.gameOver) return;
    s.wideMode = !s.wideMode;
  }, []);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
  }, []);

  const aimFromPointer = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((clientY - rect.top) / rect.height) * CANVAS_H;
    simRef.current.beamAngle = Math.atan2(y - CY, x - CX);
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
      s.totalTime += dt;

      if (!s.gameOver) {
        const rotSpeed = s.wideMode ? 2.6 : 3.5;
        if (Math.abs(joy.x) > 0.05) {
          s.beamAngle += joy.x * rotSpeed * dt;
        }

        // Spawn circular voice/noise wavefronts
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          const difficulty = Math.min(0.85, (s.voicesCaptured + s.noisesNulled) * 0.015);
          s.spawnTimer = Math.max(0.75, 1.65 - difficulty);
          const kind: WaveSourceKind = Math.random() < 0.52 ? 'voice' : 'noise';
          s.waves.push({
            id: s.nextId,
            kind,
            angle: Math.random() * Math.PI * 2,
            dist: MAX_DIST,
            speed: 38 + Math.random() * 14 + difficulty * 18,
            resolved: false,
          });
          s.nextId += 1;
        }

        const captureHalfAngle = s.wideMode ? 0.58 : 0.36;
        for (const w of s.waves) {
          if (w.resolved) continue;
          w.dist -= w.speed * dt;
          if (w.dist <= ARRAY_RADIUS + 8) {
            w.resolved = true;
            const diff = Math.abs(normalizeAngleDiff(w.angle, s.beamAngle));
            const px = CX + Math.cos(w.angle) * (ARRAY_RADIUS + 14);
            const py = CY + Math.sin(w.angle) * (ARRAY_RADIUS + 14);

            if (w.kind === 'voice') {
              if (diff <= captureHalfAngle) {
                s.voicesCaptured += 1;
                s.score += 100;
                s.tags.push({ x: px, y: py, text: 'VOICE +100', color: '#22d3ee', life: 0.9 });
              } else {
                s.tags.push({ x: px, y: py, text: 'OFF-AXIS', color: '#64748b', life: 0.7 });
              }
            } else {
              // Red noise hit the array!
              s.integrity -= 1;
              s.tags.push({ x: px, y: py, text: 'NOISE HIT!', color: '#ef4444', life: 1.0 });
              if (s.integrity <= 0) {
                s.integrity = 0;
                s.gameOver = true;
              }
            }
          }
        }
        s.waves = s.waves.filter((w) => !w.resolved);
      }

      // Update pulses & floating tags
      for (const p of s.pulses) {
        p.dist += 320 * dt;
        p.life -= dt;
      }
      s.pulses = s.pulses.filter((p) => p.life > 0);

      for (const t of s.tags) {
        t.y -= 18 * dt;
        t.life -= dt;
      }
      s.tags = s.tags.filter((t) => t.life > 0);

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        ctx.fillStyle = '#060c14';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Polar rings
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.lineWidth = 1;
        for (const r of [48, 92, 136]) {
          ctx.beginPath();
          ctx.arc(CX, CY, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Crosshairs
        ctx.beginPath();
        ctx.moveTo(CX - 146, CY);
        ctx.lineTo(CX + 146, CY);
        ctx.moveTo(CX, CY - 146);
        ctx.lineTo(CX, CY + 146);
        ctx.stroke();

        // Polar Cardioid/Beamforming Lobe rotated to beamAngle
        ctx.save();
        ctx.translate(CX, CY);
        ctx.rotate(s.beamAngle);
        const lobeLen = s.wideMode ? 112 : 136;
        const lobeSpread = s.wideMode ? 0.56 : 0.34;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let a = -Math.PI; a <= Math.PI; a += 0.08) {
          const cosDiff = Math.max(0, Math.cos(a));
          const power = Math.pow(cosDiff, s.wideMode ? 1.7 : 3.6);
          const rad = 16 + lobeLen * power;
          ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        const lobeGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, lobeLen);
        lobeGrad.addColorStop(0, 'rgba(34, 211, 238, 0.36)');
        lobeGrad.addColorStop(1, 'rgba(6, 182, 212, 0.08)');
        ctx.fillStyle = lobeGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Aim cone guide lines
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(lobeSpread) * 145, Math.sin(lobeSpread) * 145);
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(-lobeSpread) * 145, Math.sin(-lobeSpread) * 145);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Anti-phase NULL pulses
        for (const p of s.pulses) {
          const arcSpan = s.wideMode ? 0.5 : 0.34;
          ctx.beginPath();
          ctx.arc(CX, CY, p.dist, p.angle - arcSpan, p.angle + arcSpan);
          ctx.strokeStyle = `rgba(251, 191, 36, ${Math.min(1, p.life * 2.5)})`;
          ctx.lineWidth = 4;
          ctx.stroke();
        }

        // Incoming waves (Voice cyan / Noise red)
        for (const w of s.waves) {
          const wx = CX + Math.cos(w.angle) * w.dist;
          const wy = CY + Math.sin(w.angle) * w.dist;
          const isVoice = w.kind === 'voice';

          // Wavefront arc
          ctx.beginPath();
          ctx.arc(CX, CY, w.dist, w.angle - 0.16, w.angle + 0.16);
          ctx.strokeStyle = isVoice ? 'rgba(34, 211, 238, 0.75)' : 'rgba(239, 68, 68, 0.85)';
          ctx.lineWidth = 3;
          ctx.stroke();

          // Source node
          ctx.beginPath();
          ctx.arc(wx, wy, 8.5, 0, Math.PI * 2);
          ctx.fillStyle = isVoice ? '#0891b2' : '#dc2626';
          ctx.fill();
          ctx.strokeStyle = isVoice ? '#a5f3fc' : '#fca5a5';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.font = '700 7.5px JetBrains Mono, monospace';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(isVoice ? 'VOX' : 'EMI', wx, wy + 2.5);
        }

        // Center 4-Mic Array
        ctx.beginPath();
        ctx.arc(CX, CY, ARRAY_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = '#0f1724';
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        for (let m = 0; m < 4; m += 1) {
          const ma = (m * Math.PI) / 2 + Math.PI / 4;
          const mx = CX + Math.cos(ma) * 12;
          const my = CY + Math.sin(ma) * 12;
          ctx.beginPath();
          ctx.arc(mx, my, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#22d3ee';
          ctx.fill();
        }

        // Floating tags
        for (const t of s.tags) {
          ctx.globalAlpha = Math.min(1, t.life * 1.4);
          ctx.font = '700 10px JetBrains Mono, monospace';
          ctx.fillStyle = t.color;
          ctx.textAlign = 'center';
          ctx.fillText(t.text, t.x, t.y);
        }
        ctx.globalAlpha = 1;

        if (s.gameOver) {
          ctx.fillStyle = 'rgba(6, 12, 20, 0.84)';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          ctx.textAlign = 'center';
          ctx.font = '800 18px Inter, sans-serif';
          ctx.fillStyle = '#fca5a5';
          ctx.fillText('ARRAY SATURATED', CX, CY - 10);
          ctx.font = '700 13px JetBrains Mono, monospace';
          ctx.fillStyle = '#22d3ee';
          ctx.fillText(`SCORE: ${s.score}`, CX, CY + 16);
        }

        ctx.textAlign = 'left';
        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        const deg = Math.round((((s.beamAngle * 180) / Math.PI) % 360 + 360) % 360);
        setHud({
          score: s.score,
          integrity: s.integrity,
          voicesCaptured: s.voicesCaptured,
          noisesNulled: s.noisesNulled,
          wideMode: s.wideMode,
          angleDeg: deg,
          gameOver: s.gameOver,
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
              <Radio size={14} />
              <span>4-Mic Array · {hud.angleDeg}°</span>
            </span>
            <span className={hud.wideMode ? 'badge badge-amber' : 'badge'}>
              {hud.wideMode ? 'BEAM: WIDE' : 'BEAM: NARROW'}
            </span>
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
            VOX <strong style={{ color: '#a5f3fc' }}>{hud.voicesCaptured}</strong> · NULL{' '}
            <strong style={{ color: 'var(--amber-bright)' }}>{hud.noisesNulled}</strong>
          </span>
          <span>
            ARRAY{' '}
            <strong style={{ color: hud.integrity > 2 ? 'var(--success)' : 'var(--danger)' }}>
              {'●'.repeat(hud.integrity)}
              {'○'.repeat(5 - hud.integrity)}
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
              aimFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              aimFromPointer(e.clientX, e.clientY);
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
          Ruota il lobo con ← → (o trascina sul radar): cattura <strong>VOX (cyan)</strong> e
          distruggi <strong>EMI (rosso)</strong> con <strong>NULL</strong>!
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="NULL"
          toneA="amber"
          labelB="WIDE"
          toneB="cyan"
          onChange={handleJoypadChange}
          onPressA={handlePressNull}
          onPressB={handlePressWide}
        />
      </div>
    </div>
  );
}
