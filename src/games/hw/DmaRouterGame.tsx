import { useCallback, useEffect, useRef, useState } from 'react';
import { Cpu, RotateCcw } from 'lucide-react';
import { VirtualJoypad } from '../../components/VirtualJoypad';
import type { DPadDirection, JoypadState } from '../../components/VirtualJoypad';

type PacketType = 'AUDIO' | 'DSP' | 'CAN';
type BusSegment = 'trunk' | 'audio' | 'toSw2' | 'dsp' | 'can';
type SwitchPos = 'left' | 'right';

interface DmaPacket {
  id: number;
  kind: PacketType;
  seg: BusSegment;
  t: number; // 0..1 along current segment
}

interface RouteFlash {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const CANVAS_W = 380;
const CANVAS_H = 296;
const DPR = 2;

const PT_SRC = { x: 190, y: 20 };
const PT_SW1 = { x: 190, y: 94 };
const PT_SW2 = { x: 256, y: 170 };
const PT_AUDIO = { x: 74, y: 252 };
const PT_DSP = { x: 194, y: 252 };
const PT_CAN = { x: 318, y: 252 };

const PACKET_META: Record<PacketType, { color: string; bg: string; target: string }> = {
  AUDIO: { color: '#22d3ee', bg: 'rgba(34, 211, 238, 0.22)', target: 'AUDIO_BUF' },
  DSP: { color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.22)', target: 'DSP_BUF' },
  CAN: { color: '#4ade80', bg: 'rgba(34, 197, 94, 0.22)', target: 'CAN_BUF' },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getSegmentEndpoints(seg: BusSegment): {
  from: { x: number; y: number };
  to: { x: number; y: number };
} {
  switch (seg) {
    case 'trunk':
      return { from: PT_SRC, to: PT_SW1 };
    case 'audio':
      return { from: PT_SW1, to: PT_AUDIO };
    case 'toSw2':
      return { from: PT_SW1, to: PT_SW2 };
    case 'dsp':
      return { from: PT_SW2, to: PT_DSP };
    case 'can':
      return { from: PT_SW2, to: PT_CAN };
  }
}

export function DmaRouterGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const simRef = useRef({
    sw1: 'left' as SwitchPos,
    sw2: 'left' as SwitchPos,
    score: 0,
    combo: 1,
    routedOk: 0,
    routedTotal: 0,
    bufFill: { AUDIO: 0.25, DSP: 0.25, CAN: 0.25 },
    spawnTimer: 0.7,
    nextId: 1,
    packets: [] as DmaPacket[],
    flashes: [] as RouteFlash[],
  });

  const [hud, setHud] = useState({
    sw1: 'left' as SwitchPos,
    sw2: 'left' as SwitchPos,
    score: 0,
    combo: 1,
    routedOk: 0,
    accuracyPct: 100,
  });

  const toggleSw1 = useCallback(() => {
    const s = simRef.current;
    s.sw1 = s.sw1 === 'left' ? 'right' : 'left';
  }, []);

  const toggleSw2 = useCallback(() => {
    const s = simRef.current;
    s.sw2 = s.sw2 === 'left' ? 'right' : 'left';
  }, []);

  const resetGame = useCallback(() => {
    const s = simRef.current;
    s.sw1 = 'left';
    s.sw2 = 'left';
    s.score = 0;
    s.combo = 1;
    s.routedOk = 0;
    s.routedTotal = 0;
    s.bufFill = { AUDIO: 0.25, DSP: 0.25, CAN: 0.25 };
    s.spawnTimer = 0.6;
    s.packets = [];
    s.flashes = [];
  }, []);

  const handleDirectionTap = useCallback(
    (dir: DPadDirection) => {
      if (dir === 'left') toggleSw1();
      else if (dir === 'right') toggleSw2();
    },
    [toggleSw1, toggleSw2],
  );

  const handleJoypadChange = useCallback((_state: JoypadState) => {
    // Discrete actions handled via onPressA, onPressB, onDirectionTap
  }, []);

  const handleCanvasPointerDown = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * CANVAS_W;
      const y = ((clientY - rect.top) / rect.height) * CANVAS_H;

      const d1 = Math.hypot(x - PT_SW1.x, y - PT_SW1.y);
      const d2 = Math.hypot(x - PT_SW2.x, y - PT_SW2.y);
      if (d1 < 44 && d1 <= d2) {
        toggleSw1();
      } else if (d2 < 44) {
        toggleSw2();
      } else if (y < 140) {
        toggleSw1();
      } else {
        toggleSw2();
      }
    },
    [toggleSw1, toggleSw2],
  );

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const s = simRef.current;

      // Gently drain ring buffers smoothly
      s.bufFill.AUDIO = Math.max(0.15, s.bufFill.AUDIO - dt * 0.06);
      s.bufFill.DSP = Math.max(0.15, s.bufFill.DSP - dt * 0.06);
      s.bufFill.CAN = Math.max(0.15, s.bufFill.CAN - dt * 0.06);

      // Gentle progressive speed
      const levelSpeed = 1 + Math.min(1.15, s.routedOk * 0.018);
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        s.spawnTimer = Math.max(1.05, 2.05 - Math.min(0.85, s.routedOk * 0.015));
        const kinds: PacketType[] = ['AUDIO', 'DSP', 'CAN'];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        s.packets.push({ id: s.nextId, kind, seg: 'trunk', t: 0 });
        s.nextId += 1;
      }

      const nextPackets: DmaPacket[] = [];
      for (const pkt of s.packets) {
        const segSpeed = (pkt.seg === 'trunk' ? 0.95 : 0.85) * levelSpeed;
        pkt.t += segSpeed * dt;

        if (pkt.t >= 1) {
          if (pkt.seg === 'trunk') {
            pkt.seg = s.sw1 === 'left' ? 'audio' : 'toSw2';
            pkt.t = pkt.t - 1;
            nextPackets.push(pkt);
          } else if (pkt.seg === 'toSw2') {
            pkt.seg = s.sw2 === 'left' ? 'dsp' : 'can';
            pkt.t = pkt.t - 1;
            nextPackets.push(pkt);
          } else {
            // Arrived at buffer!
            const arrivedBuf: PacketType =
              pkt.seg === 'audio' ? 'AUDIO' : pkt.seg === 'dsp' ? 'DSP' : 'CAN';
            const destPt =
              arrivedBuf === 'AUDIO' ? PT_AUDIO : arrivedBuf === 'DSP' ? PT_DSP : PT_CAN;

            s.routedTotal += 1;
            if (arrivedBuf === pkt.kind) {
              s.routedOk += 1;
              const pts = 100 * s.combo;
              s.score += pts;
              s.combo = Math.min(5, s.combo + 1);
              s.bufFill[arrivedBuf] = Math.min(1, s.bufFill[arrivedBuf] + 0.28);
              s.flashes.push({
                x: destPt.x,
                y: destPt.y - 22,
                text: `+${pts}`,
                color: PACKET_META[arrivedBuf].color,
                life: 0.9,
              });
            } else {
              // Zero punitive stress: reset combo softly
              s.combo = 1;
              s.flashes.push({
                x: destPt.x,
                y: destPt.y - 22,
                text: 'RE-ROUTE',
                color: '#94a3b8',
                life: 0.85,
              });
            }
          }
        } else {
          nextPackets.push(pkt);
        }
      }
      s.packets = nextPackets;

      for (const f of s.flashes) {
        f.y -= 18 * dt;
        f.life -= dt;
      }
      s.flashes = s.flashes.filter((f) => f.life > 0);

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        ctx.fillStyle = '#070d14';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Draw inactive and active bus paths
        const drawBusLine = (
          a: { x: number; y: number },
          b: { x: number; y: number },
          active: boolean,
          color: string,
        ) => {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = active ? color : 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = active ? 5 : 3;
          ctx.lineCap = 'round';
          ctx.stroke();
        };

        drawBusLine(PT_SRC, PT_SW1, true, '#38bdf8');
        drawBusLine(PT_SW1, PT_AUDIO, s.sw1 === 'left', '#22d3ee');
        drawBusLine(PT_SW1, PT_SW2, s.sw1 === 'right', '#fbbf24');
        drawBusLine(PT_SW2, PT_DSP, s.sw1 === 'right' && s.sw2 === 'left', '#fbbf24');
        drawBusLine(PT_SW2, PT_CAN, s.sw1 === 'right' && s.sw2 === 'right', '#4ade80');

        // DMA Source node
        ctx.fillStyle = '#111923';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.fillRect(PT_SRC.x - 42, PT_SRC.y - 12, 84, 22);
        ctx.strokeRect(PT_SRC.x - 42, PT_SRC.y - 12, 84, 22);
        ctx.font = '700 9.5px JetBrains Mono, monospace';
        ctx.fillStyle = '#e8f0f8';
        ctx.textAlign = 'center';
        ctx.fillText('DMA_SRC', PT_SRC.x, PT_SRC.y + 3);

        // Hardware Switch Gates (SW 1 & SW 2)
        const drawSwitch = (
          pt: { x: number; y: number },
          label: string,
          pos: SwitchPos,
          accent: string,
        ) => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
          ctx.fillStyle = '#0f1724';
          ctx.fill();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2.2;
          ctx.stroke();

          // Gate indicator needle
          const angle = pos === 'left' ? Math.PI * 0.72 : Math.PI * 0.28;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x + Math.cos(angle) * 14, pt.y + Math.sin(angle) * 14);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.4;
          ctx.stroke();

          ctx.font = '800 9px JetBrains Mono, monospace';
          ctx.fillStyle = accent;
          ctx.textAlign = 'center';
          ctx.fillText(`${label} ${pos === 'left' ? '◀' : '▶'}`, pt.x, pt.y - 23);
        };

        drawSwitch(PT_SW1, 'SW 1', s.sw1, '#22d3ee');
        drawSwitch(PT_SW2, 'SW 2', s.sw2, '#fbbf24');

        // 3 Ring Buffers at bottom
        const drawRingBuf = (pt: { x: number; y: number }, kind: PacketType) => {
          const meta = PACKET_META[kind];
          const fill = s.bufFill[kind];
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 24, 0, Math.PI * 2);
          ctx.fillStyle = meta.bg;
          ctx.fill();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
          ctx.lineWidth = 4;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fill);
          ctx.strokeStyle = meta.color;
          ctx.lineWidth = 4.5;
          ctx.stroke();

          ctx.font = '800 9px JetBrains Mono, monospace';
          ctx.fillStyle = meta.color;
          ctx.textAlign = 'center';
          ctx.fillText(meta.target, pt.x, pt.y + 3);
        };

        drawRingBuf(PT_AUDIO, 'AUDIO');
        drawRingBuf(PT_DSP, 'DSP');
        drawRingBuf(PT_CAN, 'CAN');

        // Moving DMA packets
        for (const pkt of s.packets) {
          const { from, to } = getSegmentEndpoints(pkt.seg);
          const px = lerp(from.x, to.x, pkt.t);
          const py = lerp(from.y, to.y, pkt.t);
          const meta = PACKET_META[pkt.kind];

          ctx.fillStyle = '#0b1016';
          ctx.strokeStyle = meta.color;
          ctx.lineWidth = 2;
          ctx.fillRect(px - 22, py - 10, 44, 20);
          ctx.strokeRect(px - 22, py - 10, 44, 20);

          ctx.font = '800 8.5px JetBrains Mono, monospace';
          ctx.fillStyle = meta.color;
          ctx.textAlign = 'center';
          ctx.fillText(pkt.kind, px, py + 3);
        }

        // Flashes
        for (const f of s.flashes) {
          ctx.globalAlpha = Math.min(1, f.life * 1.4);
          ctx.font = '800 11px JetBrains Mono, monospace';
          ctx.fillStyle = f.color;
          ctx.textAlign = 'center';
          ctx.fillText(f.text, f.x, f.y);
        }
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        const acc =
          s.routedTotal > 0 ? Math.round((s.routedOk / s.routedTotal) * 100) : 100;
        setHud({
          sw1: s.sw1,
          sw2: s.sw2,
          score: s.score,
          combo: s.combo,
          routedOk: s.routedOk,
          accuracyPct: acc,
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
              <Cpu size={14} />
              <span>SW1: {hud.sw1 === 'left' ? 'AUDIO' : 'SW2'}</span>
            </span>
            <span className="badge badge-amber">
              <span>SW2: {hud.sw2 === 'left' ? 'DSP' : 'CAN'}</span>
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
            COMBO <strong style={{ color: 'var(--amber-bright)' }}>x{hud.combo}</strong>
          </span>
          <span>
            ACC{' '}
            <strong style={{ color: 'var(--success)' }}>
              {hud.accuracyPct}% ({hud.routedOk})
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
              e.preventDefault();
              handleCanvasPointerDown(e.clientX, e.clientY);
            }}
          />
        </div>

        <div className="action-hint-box">
          Tocca gli scambi sul bus (o usa <strong>SW 1 / SW 2</strong> e <strong>← / →</strong>)
          per instradare ogni pacchetto nel suo ring buffer.
        </div>

        <VirtualJoypad
          mode="2way"
          labelA="SW 1"
          toneA="cyan"
          labelB="SW 2"
          toneB="amber"
          onChange={handleJoypadChange}
          onDirectionTap={handleDirectionTap}
          onPressA={toggleSw1}
          onPressB={toggleSw2}
        />
      </div>
    </div>
  );
}
