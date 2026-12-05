import { useMemo, useState } from 'react';
import { Bot, CheckCircle2, RotateCcw } from 'lucide-react';

interface TokenCandidate {
  token: string;
  logit: number;
}

interface LlmPromptScenario {
  id: string;
  title: string;
  promptText: string;
  sweetSpot: {
    tempMin: number;
    tempMax: number;
    topPMin: number;
    topPMax: number;
    label: string;
  };
  defaultTemp: number;
  defaultTopP: number;
  candidates: readonly TokenCandidate[];
  previews: {
    cold: string;
    sweet: string;
    hot: string;
    narrowTopP: string;
  };
}

const LLM_SCENARIOS: readonly LlmPromptScenario[] = [
  {
    id: 'release',
    title: 'Release Notes',
    promptText: 'Scrivi changelog v2.4.1 per team e clienti:',
    sweetSpot: {
      tempMin: 0.25,
      tempMax: 0.65,
      topPMin: 0.55,
      topPMax: 0.9,
      label: 'T 0.25–0.65 · Top-P 0.55–0.90',
    },
    defaultTemp: 1.45,
    defaultTopP: 0.95,
    candidates: [
      { token: 'ridotta', logit: 4.1 },
      { token: 'risolto', logit: 3.7 },
      { token: 'ottimizzato', logit: 3.2 },
      { token: 'magia', logit: 1.5 },
      { token: 'rivoluzione', logit: 1.1 },
      { token: 'banana', logit: 0.2 },
    ],
    previews: {
      cold: 'Fix bug. Update audio. Build ok.',
      sweet:
        'v2.4.1: ridotta latenza I2S di 1.4 ms su buffer 64 sample, risolto deadlock su riconnessione USB-C.',
      hot: 'Questa release danza tra i registri del silicio come una supernova poetica di bit dorati!',
      narrowTopP: 'v2.4.1: ridotta ridotta latenza senza note aggiuntive.',
    },
  },
  {
    id: 'email',
    title: 'Email Cliente Delicata',
    promptText: 'Rispondi a segnalazione urgente su bug in produzione:',
    sweetSpot: {
      tempMin: 0.45,
      tempMax: 0.85,
      topPMin: 0.65,
      topPMax: 0.92,
      label: 'T 0.45–0.85 · Top-P 0.65–0.92',
    },
    defaultTemp: 0.1,
    defaultTopP: 0.3,
    candidates: [
      { token: 'grazie', logit: 4.0 },
      { token: 'isolato', logit: 3.6 },
      { token: 'verifichiamo', logit: 3.3 },
      { token: 'purtroppo', logit: 2.5 },
      { token: 'colpa', logit: 1.0 },
      { token: 'karma', logit: 0.3 },
    ],
    previews: {
      cold: 'TICKET RICEVUTO. ERRORE CONFERMATO. ATTENDERE AGGIORNAMENTI.',
      sweet:
        'Grazie per la segnalazione: abbiamo isolato la causa sul driver e preparato una patch incrementale da validare domani.',
      hot: 'Carissimi amici dell’etere! Abbracciamo questo imprevisto come un assolo jazz cosmico!',
      narrowTopP: 'Grazie. Verifichiamo. Restiamo a disposizione.',
    },
  },
  {
    id: 'brainstorm',
    title: 'Brainstorming Feature DSP',
    promptText: 'Proponi 3 idee originali per il prossimo firmware audio:',
    sweetSpot: {
      tempMin: 0.85,
      tempMax: 1.3,
      topPMin: 0.78,
      topPMax: 0.98,
      label: 'T 0.85–1.30 · Top-P 0.78–0.98',
    },
    defaultTemp: 0.15,
    defaultTopP: 0.35,
    candidates: [
      { token: 'adattivo', logit: 3.6 },
      { token: 'sidechain', logit: 3.4 },
      { token: 'beamforming', logit: 3.1 },
      { token: 'ambientale', logit: 2.8 },
      { token: 'preset', logit: 2.4 },
      { token: 'telepatia', logit: 0.9 },
    ],
    previews: {
      cold: '1. Filtro passa-basso. 2. Controllo volume. 3. Limiter standard.',
      sweet:
        '1. Sidechain adattivo sul rumore sala. 2. Beamforming morbido per call. 3. Preset one-tap anti-rimbombo.',
      hot: 'E se l’equalizzatore cambiasse fase in base all’oroscopo lunare del microfono?!',
      narrowTopP: '1. Filtro adattivo standard. Fine brainstorming.',
    },
  },
  {
    id: 'debug',
    title: 'Debug Bug Produzione',
    promptText: 'Analizza root cause su hard-fault DMA sporadico:',
    sweetSpot: {
      tempMin: 0.08,
      tempMax: 0.4,
      topPMin: 0.35,
      topPMax: 0.8,
      label: 'T 0.08–0.40 · Top-P 0.35–0.80',
    },
    defaultTemp: 1.4,
    defaultTopP: 0.95,
    candidates: [
      { token: 'race_condition', logit: 4.4 },
      { token: 'memory_barrier', logit: 3.9 },
      { token: 'alignment', logit: 3.1 },
      { token: 'overflow', logit: 2.3 },
      { token: 'forse', logit: 1.2 },
      { token: 'mistero', logit: 0.2 },
    ],
    previews: {
      cold: 'Stack trace: race_condition su dma_rx_buf al cambio sample rate. Inserisci memory_barrier + test unitario.',
      sweet:
        'Root cause: race_condition tra ISR DMA e DSP su dma_rx_buf. Fix: memory_barrier acquire/release + test di regressione.',
      hot: 'Forse il bus AHB sta sognando pecore elettriche o un neutrino ha invertito il bit 3!',
      narrowTopP: 'race_condition su buffer.',
    },
  },
];

interface ComputedTokenProb {
  token: string;
  rawProb: number;
  nucleusProb: number;
  inNucleus: boolean;
}

function computeSoftmaxTopP(
  candidates: readonly TokenCandidate[],
  temperature: number,
  topP: number,
): ComputedTokenProb[] {
  const safeT = Math.max(0.05, temperature);
  const scaled = candidates.map((c) => c.logit / safeT);
  const maxLogit = Math.max(...scaled);
  const exps = scaled.map((s) => Math.exp(s - maxLogit));
  const sumExp = exps.reduce((acc, v) => acc + v, 0);

  const withRaw = candidates
    .map((c, idx) => ({
      token: c.token,
      rawProb: exps[idx] / sumExp,
    }))
    .sort((a, b) => b.rawProb - a.rawProb);

  let cumulative = 0;
  let cutoffReached = false;
  const marked = withRaw.map((item, idx) => {
    const inNucleus = idx === 0 || !cutoffReached;
    cumulative += item.rawProb;
    if (cumulative >= topP) {
      cutoffReached = true;
    }
    return {
      ...item,
      inNucleus,
    };
  });

  const nucleusSum = marked.reduce((acc, m) => (m.inNucleus ? acc + m.rawProb : acc), 0);

  return marked.map((m) => ({
    token: m.token,
    rawProb: m.rawProb,
    nucleusProb: m.inNucleus && nucleusSum > 0 ? m.rawProb / nucleusSum : 0,
    inNucleus: m.inNucleus,
  }));
}

export function LlmTunerGame() {
  const [scenarioIdx, setScenarioIdx] = useState<number>(0);
  const scenario = LLM_SCENARIOS[scenarioIdx];

  const [temperature, setTemperature] = useState<number>(scenario.defaultTemp);
  const [topP, setTopP] = useState<number>(scenario.defaultTopP);

  const tokenProbs = useMemo(
    () => computeSoftmaxTopP(scenario.candidates, temperature, topP),
    [scenario.candidates, temperature, topP],
  );

  const { sweetSpot } = scenario;
  const tempOk = temperature >= sweetSpot.tempMin && temperature <= sweetSpot.tempMax;
  const topPOk = topP >= sweetSpot.topPMin && topP <= sweetSpot.topPMax;
  const isCalibrated = tempOk && topPOk;

  const activeTokensCount = tokenProbs.filter((t) => t.inNucleus).length;

  const previewText = useMemo(() => {
    if (isCalibrated) {
      return scenario.previews.sweet;
    }
    if (topP < sweetSpot.topPMin) {
      return scenario.previews.narrowTopP;
    }
    if (temperature < sweetSpot.tempMin) {
      return scenario.previews.cold;
    }
    if (temperature > sweetSpot.tempMax) {
      return scenario.previews.hot;
    }
    return scenario.previews.sweet;
  }, [isCalibrated, scenario.previews, sweetSpot, temperature, topP]);

  const selectScenario = (idx: number) => {
    const next = LLM_SCENARIOS[idx];
    setScenarioIdx(idx);
    setTemperature(next.defaultTemp);
    setTopP(next.defaultTopP);
  };

  const handleReset = () => {
    setTemperature(scenario.defaultTemp);
    setTopP(scenario.defaultTopP);
  };

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">LLM Inference Tuner · Softmax &amp; Top-P</h3>
            <p className="panel-subtitle">
              Target Incremental Sweet Spot: <span className="mono">{sweetSpot.label}</span>
            </p>
          </div>
          <span className={isCalibrated ? 'badge badge-success' : 'badge badge-amber'}>
            <Bot size={14} />
            <span>{isCalibrated ? 'CALIBRATED ✓' : `${activeTokensCount}/6 attivi`}</span>
          </span>
        </div>

        <div className="row" role="tablist" aria-label="Prompt LLM aziendali">
          {LLM_SCENARIOS.map((sc, idx) => (
            <button
              key={sc.id}
              type="button"
              role="tab"
              aria-selected={idx === scenarioIdx}
              className={idx === scenarioIdx ? 'chip chip-active' : 'chip'}
              onClick={() => selectScenario(idx)}
            >
              {sc.title}
            </button>
          ))}
        </div>

        <div className="cue-box" style={{ fontSize: '0.88rem' }}>
          <div className="muted mono" style={{ fontSize: '0.72rem', marginBottom: 4 }}>
            PROMPT
          </div>
          <strong>{scenario.promptText}</strong>
        </div>

        {/* Live Softmax + Top-P Bar Chart */}
        <div
          style={{
            background: '#080d13',
            border: `1px solid ${isCalibrated ? 'var(--level-1)' : 'var(--border-strong)'}`,
            borderRadius: 12,
            padding: 12,
          }}
        >
          <div className="row-between" style={{ marginBottom: 10 }}>
            <span className="muted mono" style={{ fontSize: '0.74rem' }}>
              NEXT-TOKEN SOFTMAX (T={temperature.toFixed(2)}, P={topP.toFixed(2)})
            </span>
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent)' }}>
              Nucleus: {activeTokensCount} token
            </span>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            {tokenProbs.map((item) => {
              const pct = item.rawProb * 100;
              return (
                <div key={item.token} style={{ opacity: item.inNucleus ? 1 : 0.36 }}>
                  <div className="row-between" style={{ fontSize: '0.8rem', marginBottom: 3 }}>
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {item.token}{' '}
                      {!item.inNucleus && (
                        <span className="muted" style={{ fontSize: '0.7rem', fontWeight: 400 }}>
                          (filtrato Top-P)
                        </span>
                      )}
                    </span>
                    <span className="mono">
                      {pct.toFixed(1)}%
                      {item.inNucleus && item.nucleusProb > item.rawProb + 0.002 && (
                        <span className="muted"> → {(item.nucleusProb * 100).toFixed(0)}%</span>
                      )}
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: 10,
                      borderRadius: 999,
                      background: '#111923',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.max(2, pct)}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: item.inNucleus
                          ? isCalibrated
                            ? 'linear-gradient(90deg, #16a34a, #22c55e)'
                            : 'linear-gradient(90deg, #0891b2, #22d3ee)'
                          : '#475569',
                        transition: 'width 0.14s ease',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Output Preview */}
        <div
          className="phrase-hero"
          style={{
            padding: 14,
            borderColor: isCalibrated ? 'var(--level-1)' : 'var(--border-strong)',
          }}
        >
          <div className="muted mono" style={{ fontSize: '0.72rem', marginBottom: 6 }}>
            ANTEPRIMA RISPOSTA GENERATA
          </div>
          <p style={{ margin: 0, fontSize: '0.96rem', lineHeight: 1.5 }}>{previewText}</p>
        </div>

        {isCalibrated && (
          <div
            className="badge-success row"
            style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}
          >
            <CheckCircle2 size={18} />
            <span>CALIBRATED ✓ — Sweet Spot raggiunto ({sweetSpot.label})</span>
          </div>
        )}

        <div className="stack">
          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="llm-temp">Temperature (T)</label>
              <span
                className="mono"
                style={{ color: tempOk ? 'var(--level-1)' : 'var(--amber-bright)' }}
              >
                {temperature.toFixed(2)}
              </span>
            </div>
            <input
              id="llm-temp"
              className="slider-input"
              type="range"
              min={0.05}
              max={1.8}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="llm-topp">Top-P (Nucleus Sampling)</label>
              <span
                className="mono"
                style={{ color: topPOk ? 'var(--level-1)' : 'var(--amber-bright)' }}
              >
                {topP.toFixed(2)}
              </span>
            </div>
            <input
              id="llm-topp"
              className="slider-input"
              type="range"
              min={0.15}
              max={1.0}
              step={0.05}
              value={topP}
              onChange={(e) => setTopP(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={handleReset}>
            <RotateCcw size={16} />
            <span>Ripristina parametri iniziali</span>
          </button>
        </div>
      </section>
    </div>
  );
}
