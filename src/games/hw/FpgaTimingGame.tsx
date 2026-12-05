import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Layers, RotateCcw } from 'lucide-react';

interface FpgaScenario {
  id: string;
  name: string;
  subtitle: string;
  tCq: number;
  tSetup: number;
  tHold: number;
  baseCombMax: number;
  baseCombMin: number;
  baseRoute: number;
  defaultFreqMHz: number;
  defaultSkewNs: number;
}

const FPGA_SCENARIOS: readonly FpgaScenario[] = [
  {
    id: 'mult',
    name: 'Critical Multiplier',
    subtitle: 'Moltiplicatore 24×24 DSP slice senza registro intermedio',
    tCq: 0.35,
    tSetup: 0.25,
    tHold: 0.15,
    baseCombMax: 8.4,
    baseCombMin: 0.45,
    baseRoute: 1.6,
    defaultFreqMHz: 160,
    defaultSkewNs: 0.4,
  },
  {
    id: 'i2s',
    name: 'I2S Clock Domain',
    subtitle: 'Logica serializzatore TDM8 con instradamento lungo su PCB/FPGA',
    tCq: 0.32,
    tSetup: 0.24,
    tHold: 0.16,
    baseCombMax: 6.8,
    baseCombMin: 0.4,
    baseRoute: 2.1,
    defaultFreqMHz: 180,
    defaultSkewNs: -0.25,
  },
  {
    id: 'fir',
    name: 'FIR Accumulator',
    subtitle: 'Catena sommatrice 64-tap con fanout elevato',
    tCq: 0.38,
    tSetup: 0.28,
    tHold: 0.14,
    baseCombMax: 9.2,
    baseCombMin: 0.48,
    baseRoute: 1.85,
    defaultFreqMHz: 150,
    defaultSkewNs: 0.35,
  },
];

function buildClockWavePath(
  startX: number,
  endX: number,
  yHigh: number,
  yLow: number,
  phaseOffsetPx: number,
): string {
  const periodPx = 38;
  const pts: string[] = [];
  let x = startX;
  const evalLevel = (px: number) => {
    const mod = (((px - phaseOffsetPx) % periodPx) + periodPx) % periodPx;
    return mod < periodPx * 0.5 ? yHigh : yLow;
  };
  pts.push(`M${startX},${evalLevel(startX)}`);
  while (x < endX) {
    const nextEdge = Math.min(endX, x + 2);
    const prevY = evalLevel(x);
    const nextY = evalLevel(nextEdge);
    if (prevY !== nextY) {
      pts.push(`L${nextEdge},${prevY} L${nextEdge},${nextY}`);
    }
    x = nextEdge;
  }
  pts.push(`L${endX},${evalLevel(endX)}`);
  return pts.join(' ');
}

export function FpgaTimingGame() {
  const [scenarioIdx, setScenarioIdx] = useState<number>(0);
  const scenario = FPGA_SCENARIOS[scenarioIdx];

  const [pipelineEnabled, setPipelineEnabled] = useState<boolean>(false);
  const [optLevel, setOptLevel] = useState<number>(0);
  const [freqMHz, setFreqMHz] = useState<number>(scenario.defaultFreqMHz);
  const [skewNs, setSkewNs] = useState<number>(scenario.defaultSkewNs);

  const metrics = useMemo(() => {
    const tClk = 1000 / freqMHz;
    const combOptFactor = 1 - 0.09 * optLevel;
    const routeOptFactor = 1 - 0.06 * optLevel;

    const tCombMax =
      (pipelineEnabled ? scenario.baseCombMax * 0.5 : scenario.baseCombMax) * combOptFactor;
    const tRoute =
      (pipelineEnabled ? scenario.baseRoute * 0.72 : scenario.baseRoute) * routeOptFactor;
    const tCombMin =
      (pipelineEnabled ? scenario.baseCombMin * 0.85 : scenario.baseCombMin) *
      (1 - 0.03 * optLevel);

    const dataArrival = scenario.tCq + tCombMax + tRoute + scenario.tSetup;
    const wns = tClk - dataArrival + skewNs;
    const whs = scenario.tCq + tCombMin - scenario.tHold - skewNs;

    return {
      tClk,
      tCombMax,
      tCombMin,
      tRoute,
      dataArrival,
      wns,
      whs,
    };
  }, [freqMHz, optLevel, pipelineEnabled, scenario, skewNs]);

  const setupMet = metrics.wns >= 0.4;
  const holdMet = metrics.whs >= 0.1;
  const timingMet = setupMet && holdMet;

  const selectScenario = (idx: number) => {
    const next = FPGA_SCENARIOS[idx];
    setScenarioIdx(idx);
    setPipelineEnabled(false);
    setOptLevel(0);
    setFreqMHz(next.defaultFreqMHz);
    setSkewNs(next.defaultSkewNs);
  };

  const handleReset = () => {
    setPipelineEnabled(false);
    setOptLevel(0);
    setFreqMHz(scenario.defaultFreqMHz);
    setSkewNs(scenario.defaultSkewNs);
  };

  const pathStroke = timingMet ? '#22c55e' : !setupMet ? '#ef4444' : '#f59e0b';
  const skewShiftPx = skewNs * 10;

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">FPGA Timing Closure · STA</h3>
            <p className="panel-subtitle">{scenario.subtitle}</p>
          </div>
          <span className={timingMet ? 'badge badge-success' : 'badge badge-danger'}>
            <Clock size={14} />
            <span>{timingMet ? 'TIMING MET ✓' : 'VIOLATION'}</span>
          </span>
        </div>

        <div className="row" role="tablist" aria-label="Scenari FPGA">
          {FPGA_SCENARIOS.map((sc, idx) => (
            <button
              key={sc.id}
              type="button"
              role="tab"
              aria-selected={idx === scenarioIdx}
              className={idx === scenarioIdx ? 'chip chip-active' : 'chip'}
              onClick={() => selectScenario(idx)}
            >
              {sc.name}
            </button>
          ))}
        </div>

        <div className="telemetry-grid">
          <div className="telemetry-cell">
            <span className="telemetry-label">T_clk</span>
            <span className="telemetry-value">{metrics.tClk.toFixed(2)} ns</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">WNS (≥ +0.4)</span>
            <span
              className="telemetry-value"
              style={{ color: setupMet ? 'var(--level-1)' : 'var(--danger)' }}
            >
              {metrics.wns >= 0 ? `+${metrics.wns.toFixed(2)}` : metrics.wns.toFixed(2)} ns
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">WHS (≥ +0.1)</span>
            <span
              className="telemetry-value"
              style={{ color: holdMet ? 'var(--level-1)' : 'var(--danger)' }}
            >
              {metrics.whs >= 0 ? `+${metrics.whs.toFixed(2)}` : metrics.whs.toFixed(2)} ns
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Crit. Path</span>
            <span className="telemetry-value" style={{ fontSize: '0.92rem' }}>
              {(metrics.tCombMax + metrics.tRoute).toFixed(2)} ns
            </span>
          </div>
        </div>

        {/* Live RTL Diagram SVG */}
        <div
          style={{
            background: '#080d13',
            border: `1px solid ${timingMet ? 'var(--level-1)' : 'var(--border-strong)'}`,
            borderRadius: 12,
            padding: 10,
          }}
        >
          <svg
            viewBox="0 0 420 176"
            width="100%"
            role="img"
            aria-label="Diagramma RTL Timing Closure con Flip-Flop e onda di clock"
          >
            {/* FF_IN */}
            <rect
              x="16"
              y="26"
              width="58"
              height="64"
              rx="8"
              fill="#121a24"
              stroke="#22d3ee"
              strokeWidth="1.8"
            />
            <text
              x="45"
              y="50"
              textAnchor="middle"
              fill="#e6eef7"
              fontSize="11"
              fontWeight="700"
              fontFamily="var(--font-mono)"
            >
              FF_IN
            </text>
            <text
              x="45"
              y="66"
              textAnchor="middle"
              fill="#8ea3ba"
              fontSize="8.5"
              fontFamily="var(--font-mono)"
            >
              Tcq {scenario.tCq}ns
            </text>
            <polygon points="38,90 45,79 52,90" fill="none" stroke="#22d3ee" strokeWidth="1.3" />

            {pipelineEnabled ? (
              <>
                {/* Path FF_IN -> Stage1 -> FF_PIPE -> Stage2 -> FF_OUT */}
                <line x1="74" y1="58" x2="96" y2="58" stroke={pathStroke} strokeWidth="2.5" />
                <rect
                  x="96"
                  y="36"
                  width="70"
                  height="44"
                  rx="8"
                  fill="#182330"
                  stroke={pathStroke}
                  strokeWidth="1.6"
                />
                <text
                  x="131"
                  y="55"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  STAGE 1
                </text>
                <text
                  x="131"
                  y="69"
                  textAnchor="middle"
                  fill="#8ea3ba"
                  fontSize="8"
                  fontFamily="var(--font-mono)"
                >
                  {(metrics.tCombMax + metrics.tRoute).toFixed(2)}ns
                </text>

                <line x1="166" y1="58" x2="184" y2="58" stroke={pathStroke} strokeWidth="2.5" />

                {/* FF_PIPE */}
                <rect
                  x="184"
                  y="26"
                  width="52"
                  height="64"
                  rx="8"
                  fill="#0f252e"
                  stroke="#22d3ee"
                  strokeWidth="2"
                />
                <text
                  x="210"
                  y="50"
                  textAnchor="middle"
                  fill="#22d3ee"
                  fontSize="10"
                  fontWeight="800"
                  fontFamily="var(--font-mono)"
                >
                  FF_PIPE
                </text>
                <text
                  x="210"
                  y="65"
                  textAnchor="middle"
                  fill="#8ea3ba"
                  fontSize="8"
                  fontFamily="var(--font-mono)"
                >
                  PIPE ON
                </text>
                <polygon
                  points="204,90 210,80 216,90"
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="1.3"
                />

                <line x1="236" y1="58" x2="254" y2="58" stroke={pathStroke} strokeWidth="2.5" />
                <rect
                  x="254"
                  y="36"
                  width="70"
                  height="44"
                  rx="8"
                  fill="#182330"
                  stroke={pathStroke}
                  strokeWidth="1.6"
                />
                <text
                  x="289"
                  y="55"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  STAGE 2
                </text>
                <text
                  x="289"
                  y="69"
                  textAnchor="middle"
                  fill="#8ea3ba"
                  fontSize="8"
                  fontFamily="var(--font-mono)"
                >
                  {(metrics.tCombMax + metrics.tRoute).toFixed(2)}ns
                </text>
                <line x1="324" y1="58" x2="346" y2="58" stroke={pathStroke} strokeWidth="2.5" />
              </>
            ) : (
              <>
                {/* Single Combinational Cloud */}
                <line x1="74" y1="58" x2="112" y2="58" stroke={pathStroke} strokeWidth="2.8" />
                <rect
                  x="112"
                  y="30"
                  width="196"
                  height="56"
                  rx="10"
                  fill="#182330"
                  stroke={pathStroke}
                  strokeWidth="2"
                />
                <text
                  x="210"
                  y="52"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  LOGIC STAGES + ROUTING
                </text>
                <text
                  x="210"
                  y="69"
                  textAnchor="middle"
                  fill="#fbbf24"
                  fontSize="9"
                  fontFamily="var(--font-mono)"
                >
                  T_comb {metrics.tCombMax.toFixed(2)}ns + Route {metrics.tRoute.toFixed(2)}ns
                </text>
                <line x1="308" y1="58" x2="346" y2="58" stroke={pathStroke} strokeWidth="2.8" />
              </>
            )}

            {/* FF_OUT */}
            <rect
              x="346"
              y="26"
              width="58"
              height="64"
              rx="8"
              fill="#121a24"
              stroke={timingMet ? '#22c55e' : '#f59e0b'}
              strokeWidth="1.8"
            />
            <text
              x="375"
              y="50"
              textAnchor="middle"
              fill="#e6eef7"
              fontSize="11"
              fontWeight="700"
              fontFamily="var(--font-mono)"
            >
              FF_OUT
            </text>
            <text
              x="375"
              y="66"
              textAnchor="middle"
              fill="#8ea3ba"
              fontSize="8.5"
              fontFamily="var(--font-mono)"
            >
              Tsu {scenario.tSetup}ns
            </text>
            <polygon
              points="368,90 375,79 382,90"
              fill="none"
              stroke={timingMet ? '#22c55e' : '#f59e0b'}
              strokeWidth="1.3"
            />

            {/* Clock Tree & Skew Waves */}
            <line x1="45" y1="90" x2="45" y2="118" stroke="#22d3ee" strokeWidth="1.3" />
            {pipelineEnabled && (
              <line x1="210" y1="90" x2="210" y2="118" stroke="#22d3ee" strokeWidth="1.3" />
            )}
            <line
              x1="375"
              y1="90"
              x2="375"
              y2="118"
              stroke={holdMet ? '#f59e0b' : '#ef4444'}
              strokeWidth="1.3"
            />
            <line x1="45" y1="118" x2="375" y2="118" stroke="#334963" strokeWidth="1.5" />

            <text x="16" y="142" fill="#22d3ee" fontSize="8.5" fontFamily="var(--font-mono)">
              CLK_LAUNCH
            </text>
            <path
              d={buildClockWavePath(96, 200, 130, 146, 0)}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="1.6"
            />

            <text x="218" y="142" fill="#f59e0b" fontSize="8.5" fontFamily="var(--font-mono)">
              CLK_CAP ({skewNs >= 0 ? `+${skewNs.toFixed(2)}` : skewNs.toFixed(2)}ns)
            </text>
            <path
              d={buildClockWavePath(308, 404, 130, 146, skewShiftPx)}
              fill="none"
              stroke={holdMet ? '#f59e0b' : '#ef4444'}
              strokeWidth="1.6"
            />

            <text x="16" y="168" fill="#8ea3ba" fontSize="8.5" fontFamily="var(--font-mono)">
              Data Arrival: {metrics.dataArrival.toFixed(2)} ns · Required:{' '}
              {(metrics.tClk + skewNs).toFixed(2)} ns
            </text>
          </svg>
        </div>

        {timingMet ? (
          <div
            className="badge-success row"
            style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}
          >
            <CheckCircle2 size={18} />
            <span>TIMING MET ✓ (WNS ≥ +0.4 ns, Hold ≥ +0.1 ns)</span>
          </div>
        ) : (
          <div className="alert-toast mono" style={{ fontSize: '0.82rem' }}>
            {!setupMet &&
              `Setup Slack insufficiente (${metrics.wns.toFixed(2)} ns < +0.40 ns). Inserisci Pipeline Register o aumenta Logic Optimization. `}
            {!holdMet &&
              `Hold Slack critico (${metrics.whs.toFixed(2)} ns < +0.10 ns). Riduci Clock Skew positivo!`}
          </div>
        )}

        <div className="stack">
          <button
            type="button"
            className={pipelineEnabled ? 'btn btn-primary btn-wrap' : 'btn btn-secondary btn-wrap'}
            onClick={() => setPipelineEnabled((prev) => !prev)}
          >
            <Layers size={16} style={{ flexShrink: 0 }} />
            <span>
              Inserisci Pipeline Register: {pipelineEnabled ? 'ATTIVA (Path / 2)' : 'OFF'}
            </span>
          </button>

          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="fpga-opt">Logic Optimization / Retiming</label>
              <span className="mono">Livello {optLevel} / 4</span>
            </div>
            <input
              id="fpga-opt"
              className="slider-input"
              type="range"
              min={0}
              max={4}
              step={1}
              value={optLevel}
              onChange={(e) => setOptLevel(Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="fpga-freq">Clock Freq (MHz)</label>
              <span className="mono">
                {freqMHz} MHz ({metrics.tClk.toFixed(2)} ns)
              </span>
            </div>
            <input
              id="fpga-freq"
              className="slider-input"
              type="range"
              min={80}
              max={250}
              step={5}
              value={freqMHz}
              onChange={(e) => setFreqMHz(Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="fpga-skew">Clock Skew (ns)</label>
              <span className="mono">
                {skewNs >= 0 ? `+${skewNs.toFixed(2)}` : skewNs.toFixed(2)} ns
              </span>
            </div>
            <input
              id="fpga-skew"
              className="slider-input"
              type="range"
              min={-0.8}
              max={0.8}
              step={0.05}
              value={skewNs}
              onChange={(e) => setSkewNs(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={handleReset}>
            <RotateCcw size={16} />
            <span>Ripristina vincoli iniziali</span>
          </button>
        </div>
      </section>
    </div>
  );
}
