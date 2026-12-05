import { useEffect, useRef, useState } from 'react';
import { DB_FLOOR } from '../dsp/agcEngine';

export interface VuMeterCanvasProps {
  smoothedDb: number;
  peakHoldDb: number;
  thresholdDb: number;
  baselineDb: number;
  isClipping: boolean;
  isSimulation: boolean;
}

const DB_MIN = DB_FLOOR;
const DB_MAX = 0;
const SEGMENT_COUNT = 36;
const SCALE_TICKS = [-60, -48, -36, -24, -18, -12, -6, 0];

function clampDb(db: number): number {
  if (!Number.isFinite(db)) {
    return DB_MIN;
  }
  return Math.max(DB_MIN, Math.min(DB_MAX, db));
}

function dbToRatio(db: number): number {
  const clamped = clampDb(db);
  return (clamped - DB_MIN) / (DB_MAX - DB_MIN);
}

function getSegmentColor(segDb: number): { active: string; dim: string } {
  if (segDb >= -6) {
    return { active: '#ef4444', dim: 'rgba(239, 68, 68, 0.16)' };
  }
  if (segDb >= -14) {
    return { active: '#f97316', dim: 'rgba(249, 115, 22, 0.16)' };
  }
  if (segDb >= -20) {
    return { active: '#eab308', dim: 'rgba(234, 179, 8, 0.16)' };
  }
  if (segDb >= -28) {
    return { active: '#84cc16', dim: 'rgba(132, 204, 22, 0.15)' };
  }
  return { active: '#22c55e', dim: 'rgba(34, 197, 94, 0.15)' };
}

export function VuMeterCanvas({
  smoothedDb,
  peakHoldDb,
  thresholdDb,
  baselineDb,
  isClipping,
  isSimulation,
}: VuMeterCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: 148,
  });
  const [clipBlinkOn, setClipBlinkOn] = useState<boolean>(true);

  useEffect(() => {
    if (!isClipping) {
      setClipBlinkOn(false);
      return;
    }
    setClipBlinkOn(true);
    const id = window.setInterval(() => {
      setClipBlinkOn((prev) => !prev);
    }, 260);
    return () => {
      window.clearInterval(id);
    };
  }, [isClipping]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextWidth = Math.max(260, Math.floor(rect.width - 20));
      setSize({ width: nextWidth, height: 148 });
    };

    updateSize();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => {
        window.removeEventListener('resize', updateSize);
      };
    }

    const observer = new ResizeObserver(() => {
      updateSize();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const dpr = typeof window !== 'undefined' ? Math.max(1, window.devicePixelRatio || 1) : 1;
    const width = size.width;
    const height = size.height;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }, [size]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const width = size.width;
    const height = size.height;
    ctx.clearRect(0, 0, width, height);

    const padX = 14;
    const meterX = padX;
    const meterW = width - padX * 2;
    const meterY = 42;
    const meterH = 54;
    const isNarrow = width < 430;

    // Header bar on canvas: Headroom title + [SIMULAZIONE] + CLIPPING
    const clipWidth = isNarrow ? 68 : 84;
    const simWidth = isNarrow ? 90 : 108;
    const badgeGap = isNarrow ? 6 : 8;
    const clipX = width - padX - clipWidth;
    const clipY = 6;
    const clipH = 20;

    let leftMostBadgeX = clipX;
    if (isSimulation) {
      leftMostBadgeX = clipX - badgeGap - simWidth;
    }

    ctx.font = isNarrow
      ? '700 10px ui-monospace, SFMono-Regular, Menlo, monospace'
      : '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8ea3ba';
    ctx.textAlign = 'left';
    const titleText = isNarrow ? 'VU HEADROOM' : 'VU / HEADROOM METER (dBFS rel.)';
    const titleMaxW = Math.max(40, leftMostBadgeX - 8 - meterX);
    ctx.fillText(titleText, meterX, 16, titleMaxW);

    // CLIPPING indicator
    ctx.fillStyle = isClipping
      ? clipBlinkOn
        ? '#ef4444'
        : 'rgba(239, 68, 68, 0.35)'
      : 'rgba(36, 52, 71, 0.45)';
    ctx.beginPath();
    ctx.roundRect(clipX, clipY, clipWidth, clipH, 5);
    ctx.fill();

    ctx.strokeStyle = isClipping ? '#fca5a5' : '#243447';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = isClipping ? '#ffffff' : '#647991';
    ctx.textAlign = 'center';
    ctx.fillText('CLIPPING', clipX + clipWidth / 2, clipY + clipH / 2 + 0.5);

    // [SIMULAZIONE] badge
    if (isSimulation) {
      const simX = leftMostBadgeX;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.beginPath();
      ctx.roundRect(simX, clipY, simWidth, clipH, 5);
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('[SIMULAZIONE]', simX + simWidth / 2, clipY + clipH / 2 + 0.5);
    }

    // Meter housing
    ctx.fillStyle = '#070b10';
    ctx.beginPath();
    ctx.roundRect(meterX - 4, meterY - 4, meterW + 8, meterH + 8, 8);
    ctx.fill();
    ctx.strokeStyle = '#243447';
    ctx.lineWidth = 1;
    ctx.stroke();

    // LED segments
    const gap = 3;
    const segW = Math.max(2, (meterW - gap * (SEGMENT_COUNT - 1)) / SEGMENT_COUNT);
    const activeRatio = dbToRatio(smoothedDb);
    const activeThresholdRatio = Math.max(0, Math.min(1, activeRatio));

    for (let i = 0; i < SEGMENT_COUNT; i += 1) {
      const segStartRatio = i / SEGMENT_COUNT;
      const segMidRatio = (i + 0.5) / SEGMENT_COUNT;
      const segDb = DB_MIN + segMidRatio * (DB_MAX - DB_MIN);
      const colors = getSegmentColor(segDb);
      const isLit = segStartRatio < activeThresholdRatio && smoothedDb > DB_MIN + 0.3;

      const x = meterX + i * (segW + gap);
      ctx.fillStyle = isLit ? colors.active : colors.dim;
      ctx.beginPath();
      ctx.roundRect(x, meterY + 4, segW, meterH - 8, 2);
      ctx.fill();
    }

    // Peak hold bar
    if (peakHoldDb > DB_MIN + 0.3) {
      const peakX = meterX + dbToRatio(peakHoldDb) * meterW;
      ctx.fillStyle = peakHoldDb >= thresholdDb ? '#fef08a' : '#e6eef7';
      ctx.fillRect(Math.max(meterX, Math.min(meterX + meterW - 3, peakX - 1.5)), meterY + 2, 3, meterH - 4);
    }

    // Baseline marker (cyan)
    const baseX = meterX + dbToRatio(baselineDb) * meterW;
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(baseX, meterY - 7);
    ctx.lineTo(baseX, meterY + meterH + 7);
    ctx.stroke();

    ctx.fillStyle = '#22d3ee';
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = baseX < meterX + 40 ? 'left' : baseX > meterX + meterW - 40 ? 'right' : 'center';
    ctx.fillText(`BASE ${baselineDb.toFixed(0)}`, baseX, meterY - 12);

    // Threshold marker (amber)
    const thrX = meterX + dbToRatio(thresholdDb) * meterW;
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(thrX, meterY - 7);
    ctx.lineTo(thrX, meterY + meterH + 7);
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = thrX < meterX + 40 ? 'left' : thrX > meterX + meterW - 40 ? 'right' : 'center';
    ctx.fillText(`THR ${thresholdDb.toFixed(0)}`, thrX, meterY + meterH + 16);

    // Scale ticks (-60 .. 0)
    const scaleY = meterY + meterH + 34;
    ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#8ea3ba';

    for (const tick of SCALE_TICKS) {
      const tx = meterX + dbToRatio(tick) * meterW;
      ctx.strokeStyle = '#334963';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, meterY + meterH + 4);
      ctx.lineTo(tx, meterY + meterH + 9);
      ctx.stroke();

      ctx.textAlign = tick === -60 ? 'left' : tick === 0 ? 'right' : 'center';
      ctx.fillText(`${tick}`, tx, scaleY);
    }
  }, [size, smoothedDb, peakHoldDb, thresholdDb, baselineDb, isClipping, isSimulation, clipBlinkOn]);

  return (
    <div ref={containerRef} className="vu-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="vu-canvas"
        aria-label={`VU Meter: ${smoothedDb.toFixed(1)} dBFS relativi, picco ${peakHoldDb.toFixed(1)} dBFS, soglia ${thresholdDb.toFixed(1)} dBFS${isClipping ? ', clipping attivo' : ''}`}
      />
    </div>
  );
}
