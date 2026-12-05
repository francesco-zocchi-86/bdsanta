import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, RotateCcw } from 'lucide-react';

type BufferSize = 32 | 64 | 128;
type UserPriority = 'high' | 'med' | 'low';
type TaskId = 'AUDIO_DMA' | 'DSP_FRAME' | 'CAN_BUS' | 'UI_LED';

interface TaskConfig {
  id: TaskId;
  label: string;
  periodMs: number;
  execMs: number;
  color: string;
  priorityRank: number; // higher runs first
  tieOrder: number;
}

interface GanttSegment {
  taskId: TaskId;
  startMs: number;
  endMs: number;
  preempted: boolean;
}

interface DeadlineMiss {
  taskId: TaskId;
  atMs: number;
}

interface SimResult {
  segments: GanttSegment[];
  misses: DeadlineMiss[];
  preemptionLinesMs: number[];
  cpuLoadPct: number;
  latencyMs: number;
  worstDspResponseMs: number;
  bufferLatencyMs: number;
}

const FRAME_MS = 10;
const TICK_MS = 0.05;
const TOTAL_TICKS = Math.round(FRAME_MS / TICK_MS);

const BUFFER_PROFILES: Record<BufferSize, { dmaExecMs: number; bufferLatencyMs: number; note: string }> = {
  32: {
    dmaExecMs: 1.4,
    bufferLatencyMs: 0.65,
    note: 'ISR ogni 2.5ms ad altissimo overhead CPU',
  },
  64: {
    dmaExecMs: 0.55,
    bufferLatencyMs: 1.25,
    note: 'Bilanciamento ideale tra ISR e latenza',
  },
  128: {
    dmaExecMs: 0.35,
    bufferLatencyMs: 2.65,
    note: 'CPU leggera ma latenza di buffer elevata',
  },
};

const PRIO_RANK: Record<UserPriority, number> = {
  high: 3,
  med: 2,
  low: 1,
};

function simulateRtosFrame(
  bufferSize: BufferSize,
  dspPrio: UserPriority,
  canPrio: UserPriority,
  uiPrio: UserPriority,
): SimResult {
  const profile = BUFFER_PROFILES[bufferSize];

  const tasks: TaskConfig[] = [
    {
      id: 'AUDIO_DMA',
      label: 'AUDIO_DMA',
      periodMs: 2.5,
      execMs: profile.dmaExecMs,
      color: '#22d3ee',
      priorityRank: 4,
      tieOrder: 0,
    },
    {
      id: 'DSP_FRAME',
      label: 'DSP_FRAME',
      periodMs: 5.0,
      execMs: 1.15,
      color: '#22c55e',
      priorityRank: PRIO_RANK[dspPrio],
      tieOrder: 3, // on tie, peripheral/UI contention delays DSP
    },
    {
      id: 'CAN_BUS',
      label: 'CAN_BUS',
      periodMs: 5.0,
      execMs: 0.85,
      color: '#f59e0b',
      priorityRank: PRIO_RANK[canPrio],
      tieOrder: 2,
    },
    {
      id: 'UI_LED',
      label: 'UI_LED',
      periodMs: 10.0,
      execMs: 0.95,
      color: '#a78bfa',
      priorityRank: PRIO_RANK[uiPrio],
      tieOrder: 1,
    },
  ];

  interface ActiveJob {
    task: TaskConfig;
    releaseMs: number;
    deadlineMs: number;
    remainingTicks: number;
  }

  const jobs: ActiveJob[] = [];
  const segments: GanttSegment[] = [];
  const misses: DeadlineMiss[] = [];
  const preemptionLinesMs: number[] = [];

  let worstDspResponseMs = 0;
  let activeBusyTicks = 0;
  let prevRunningJob: ActiveJob | null = null;

  for (let tick = 0; tick < TOTAL_TICKS; tick += 1) {
    const tMs = Number((tick * TICK_MS).toFixed(4));

    // Check deadline misses at exact boundary
    for (let i = jobs.length - 1; i >= 0; i -= 1) {
      const job = jobs[i];
      if (tMs >= job.deadlineMs - 1e-6 && job.remainingTicks > 0) {
        misses.push({ taskId: job.task.id, atMs: job.deadlineMs });
        jobs.splice(i, 1);
      }
    }

    // Release periodic jobs
    for (const task of tasks) {
      const releaseIndex = Math.round(tMs / task.periodMs);
      if (Math.abs(tMs - releaseIndex * task.periodMs) < 1e-5) {
        jobs.push({
          task,
          releaseMs: tMs,
          deadlineMs: Number((tMs + task.periodMs).toFixed(4)),
          remainingTicks: Math.round(task.execMs / TICK_MS),
        });
      }
    }

    // Pick highest priority ready job
    const ready = jobs.filter((j) => j.remainingTicks > 0);
    ready.sort((a, b) => {
      if (b.task.priorityRank !== a.task.priorityRank) {
        return b.task.priorityRank - a.task.priorityRank;
      }
      return a.task.tieOrder - b.task.tieOrder;
    });

    const chosen = ready[0] ?? null;

    if (prevRunningJob && prevRunningJob.remainingTicks > 0 && chosen && chosen !== prevRunningJob) {
      preemptionLinesMs.push(tMs);
      const lastSeg = segments[segments.length - 1];
      if (lastSeg && lastSeg.taskId === prevRunningJob.task.id) {
        lastSeg.preempted = true;
      }
    }

    if (chosen) {
      activeBusyTicks += 1;
      chosen.remainingTicks -= 1;

      const lastSeg = segments[segments.length - 1];
      const segEndMs = Number(((tick + 1) * TICK_MS).toFixed(4));
      if (lastSeg && lastSeg.taskId === chosen.task.id && Math.abs(lastSeg.endMs - tMs) < 1e-5) {
        lastSeg.endMs = segEndMs;
      } else {
        segments.push({
          taskId: chosen.task.id,
          startMs: tMs,
          endMs: segEndMs,
          preempted: false,
        });
      }

      if (chosen.remainingTicks === 0 && chosen.task.id === 'DSP_FRAME') {
        const responseMs = segEndMs - chosen.releaseMs;
        if (responseMs > worstDspResponseMs) {
          worstDspResponseMs = responseMs;
        }
      }
    }

    prevRunningJob = chosen;
  }

  // Check end-of-frame deadline misses at t = 10.0 ms
  for (const job of jobs) {
    if (job.deadlineMs <= FRAME_MS + 1e-6 && job.remainingTicks > 0) {
      misses.push({ taskId: job.task.id, atMs: job.deadlineMs });
    }
  }

  const nominalDemandMs = tasks.reduce(
    (sum, t) => sum + (FRAME_MS / t.periodMs) * t.execMs,
    0,
  );
  const cpuLoadPct = Math.max(
    (activeBusyTicks / TOTAL_TICKS) * 100,
    (nominalDemandMs / FRAME_MS) * 100,
  );
  const latencyMs =
    worstDspResponseMs > 0
      ? profile.bufferLatencyMs + worstDspResponseMs
      : profile.bufferLatencyMs + 5.0;

  return {
    segments,
    misses,
    preemptionLinesMs,
    cpuLoadPct,
    latencyMs,
    worstDspResponseMs,
    bufferLatencyMs: profile.bufferLatencyMs,
  };
}

const LANE_META: readonly { id: TaskId; label: string; period: string; color: string }[] = [
  { id: 'AUDIO_DMA', label: 'AUDIO_DMA', period: '2.5ms', color: '#22d3ee' },
  { id: 'DSP_FRAME', label: 'DSP_FRAME', period: '5.0ms', color: '#22c55e' },
  { id: 'CAN_BUS', label: 'CAN_BUS', period: '5.0ms', color: '#f59e0b' },
  { id: 'UI_LED', label: 'UI_LED', period: '10ms', color: '#a78bfa' },
];

export function RtosSchedulerGame() {
  const [bufferSize, setBufferSize] = useState<BufferSize>(32);
  const [dspPrio, setDspPrio] = useState<UserPriority>('low');
  const [canPrio, setCanPrio] = useState<UserPriority>('high');
  const [uiPrio, setUiPrio] = useState<UserPriority>('med');

  const sim = useMemo(
    () => simulateRtosFrame(bufferSize, dspPrio, canPrio, uiPrio),
    [bufferSize, dspPrio, canPrio, uiPrio],
  );

  const isStable =
    sim.cpuLoadPct < 80 && sim.latencyMs <= 3.0 && sim.misses.length === 0;

  const handleReset = () => {
    setBufferSize(32);
    setDspPrio('low');
    setCanPrio('high');
    setUiPrio('med');
  };

  // SVG Geometry
  const svgW = 420;
  const leftPad = 84;
  const rightPad = 14;
  const plotW = svgW - leftPad - rightPad;
  const topPad = 18;
  const laneH = 34;
  const svgH = topPad + LANE_META.length * laneH + 24;

  const xForMs = (ms: number) => leftPad + (ms / FRAME_MS) * plotW;

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">RTOS Scheduler · Frame 10 ms</h3>
            <p className="panel-subtitle">
              Bilancia Buffer DMA e priorità dei task per azzerare glitch e deadline miss
            </p>
          </div>
          <span className={isStable ? 'badge badge-success' : 'badge badge-danger'}>
            <Cpu size={14} />
            <span>{isStable ? 'Stabile' : `${sim.misses.length} miss`}</span>
          </span>
        </div>

        <div className="telemetry-grid">
          <div className="telemetry-cell">
            <span className="telemetry-label">CPU Load (&lt;80%)</span>
            <span
              className="telemetry-value"
              style={{ color: sim.cpuLoadPct < 80 ? 'var(--level-1)' : 'var(--danger)' }}
            >
              {sim.cpuLoadPct.toFixed(1)}%
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Latency (≤3.0ms)</span>
            <span
              className="telemetry-value"
              style={{ color: sim.latencyMs <= 3.0 ? 'var(--level-1)' : 'var(--amber-bright)' }}
            >
              {sim.latencyMs.toFixed(2)} ms
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Deadline Miss</span>
            <span
              className="telemetry-value"
              style={{ color: sim.misses.length === 0 ? 'var(--level-1)' : 'var(--danger)' }}
            >
              {sim.misses.length}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">DMA + DSP</span>
            <span className="telemetry-value" style={{ fontSize: '0.88rem' }}>
              {sim.bufferLatencyMs.toFixed(2)}+{sim.worstDspResponseMs.toFixed(2)}
            </span>
          </div>
        </div>

        <div
          style={{
            background: '#080d13',
            border: `1px solid ${isStable ? 'var(--level-1)' : 'var(--border-strong)'}`,
            borderRadius: 12,
            padding: 10,
          }}
        >
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            width="100%"
            role="img"
            aria-label="Timeline Gantt RTOS 10 millisecondi"
          >
            {/* Grid ticks every 2.5 ms */}
            {[0, 2.5, 5, 7.5, 10].map((ms) => {
              const x = xForMs(ms);
              return (
                <g key={ms}>
                  <line
                    x1={x}
                    y1={topPad}
                    x2={x}
                    y2={topPad + LANE_META.length * laneH}
                    stroke="#1e2c3c"
                    strokeWidth="1"
                    strokeDasharray={ms === 0 || ms === 10 ? undefined : '3 3'}
                  />
                  <text
                    x={x}
                    y={svgH - 6}
                    textAnchor="middle"
                    fill="#8ea3ba"
                    fontSize="9"
                    fontFamily="var(--font-mono)"
                  >
                    {ms}ms
                  </text>
                </g>
              );
            })}

            {/* Preemption markers */}
            {sim.preemptionLinesMs.map((ms, idx) => {
              const x = xForMs(ms);
              return (
                <line
                  key={`pre-${idx}`}
                  x1={x}
                  y1={topPad}
                  x2={x}
                  y2={topPad + LANE_META.length * laneH}
                  stroke="rgba(245, 158, 11, 0.45)"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              );
            })}

            {/* Task lanes */}
            {LANE_META.map((lane, laneIdx) => {
              const y = topPad + laneIdx * laneH;
              const laneSegments = sim.segments.filter((s) => s.taskId === lane.id);
              const laneMisses = sim.misses.filter((m) => m.taskId === lane.id);

              return (
                <g key={lane.id}>
                  <rect
                    x={leftPad}
                    y={y + 4}
                    width={plotW}
                    height={laneH - 8}
                    rx={4}
                    fill="#0e1620"
                  />
                  <text
                    x={4}
                    y={y + 16}
                    fill="#e6eef7"
                    fontSize="9.5"
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                  >
                    {lane.label}
                  </text>
                  <text
                    x={4}
                    y={y + 27}
                    fill="#8ea3ba"
                    fontSize="8"
                    fontFamily="var(--font-mono)"
                  >
                    T={lane.period}
                  </text>

                  {laneSegments.map((seg, i) => {
                    const x = xForMs(seg.startMs);
                    const w = Math.max(2, xForMs(seg.endMs) - x);
                    return (
                      <g key={`${lane.id}-${i}`}>
                        <rect
                          x={x}
                          y={y + 6}
                          width={w}
                          height={laneH - 12}
                          rx={3}
                          fill={lane.color}
                          fillOpacity={0.85}
                        />
                        {seg.preempted && (
                          <rect
                            x={x + w - 2}
                            y={y + 5}
                            width={2.5}
                            height={laneH - 10}
                            fill="#fbbf24"
                          />
                        )}
                      </g>
                    );
                  })}

                  {laneMisses.map((miss, i) => {
                    const x = xForMs(miss.atMs);
                    return (
                      <g key={`miss-${lane.id}-${i}`}>
                        <line
                          x1={x}
                          y1={y + 2}
                          x2={x}
                          y2={y + laneH - 2}
                          stroke="#ef4444"
                          strokeWidth="2.2"
                        />
                        <rect
                          x={Math.min(x - 28, svgW - 56)}
                          y={y + 8}
                          width={52}
                          height={16}
                          rx={4}
                          fill="#991b1b"
                          stroke="#ef4444"
                          strokeWidth="1"
                        />
                        <text
                          x={Math.min(x - 2, svgW - 30)}
                          y={y + 19}
                          textAnchor="middle"
                          fill="#fecaca"
                          fontSize="7.5"
                          fontWeight="800"
                          fontFamily="var(--font-mono)"
                        >
                          DEADLINE MISS
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>

          <div className="row" style={{ marginTop: 6, fontSize: '0.72rem' }}>
            <span className="muted mono">Barra gialla = preemption</span>
            <span className="muted mono">·</span>
            <span style={{ color: '#fca5a5' }} className="mono">
              Rosso = DEADLINE MISS
            </span>
          </div>
        </div>

        {isStable ? (
          <div
            className="badge-success row"
            style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}
          >
            <CheckCircle2 size={18} />
            <span>REAL-TIME STABLE ✓ — Zero Audio Glitch</span>
          </div>
        ) : (
          <div className="alert-toast row" style={{ fontSize: '0.84rem' }}>
            <AlertTriangle size={16} style={{ color: 'var(--amber-bright)', flexShrink: 0 }} />
            <span>
              {sim.misses.length > 0
                ? 'Sovraccarico ISR: aumenta Audio Buffer Size per liberare CPU.'
                : sim.cpuLoadPct >= 80
                  ? 'CPU Load >= 80%: troppo overhead DMA.'
                  : 'Latenza > 3.0 ms: riduci buffer o dai priorità alta a DSP_FRAME.'}
            </span>
          </div>
        )}

        <div className="stack">
          <div className="slider-row">
            <div className="slider-row-head">
              <strong>Audio Buffer Size</strong>
              <span className="mono muted">{BUFFER_PROFILES[bufferSize].note}</span>
            </div>
            <div className="row" style={{ marginTop: 4 }}>
              {([32, 64, 128] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={bufferSize === sz ? 'chip chip-active mono' : 'chip mono'}
                  style={{ flex: 1 }}
                  onClick={() => setBufferSize(sz)}
                >
                  {sz} sample
                </button>
              ))}
            </div>
          </div>

          <div className="slider-row">
            <div className="slider-row-head">
              <strong>Priorità Task (AUDIO_DMA = Critica fissa)</strong>
            </div>

            {(
              [
                {
                  id: 'DSP_FRAME',
                  desc: 'Elaborazione audio (5ms)',
                  val: dspPrio,
                  setter: setDspPrio,
                },
                {
                  id: 'CAN_BUS',
                  desc: 'Telemetria bus (5ms)',
                  val: canPrio,
                  setter: setCanPrio,
                },
                {
                  id: 'UI_LED',
                  desc: 'Aggiornamento LED/UI (10ms)',
                  val: uiPrio,
                  setter: setUiPrio,
                },
              ] as const
            ).map((item) => (
              <div
                key={item.id}
                className="row-between"
                style={{
                  paddingTop: 6,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <div>
                  <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    {item.id}
                  </div>
                  <div className="muted" style={{ fontSize: '0.72rem' }}>
                    {item.desc}
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {(['high', 'med', 'low'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={item.val === p ? 'chip chip-active' : 'chip'}
                      style={{ minHeight: 38, padding: '4px 10px', fontSize: '0.75rem' }}
                      onClick={() => item.setter(p)}
                    >
                      {p === 'high' ? 'High' : p === 'med' ? 'Med' : 'Low'}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={handleReset}>
            <RotateCcw size={16} />
            <span>Ripristina configurazione critica</span>
          </button>
        </div>
      </section>
    </div>
  );
}
