import { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, Sparkles } from 'lucide-react';

interface ContextToken {
  id: string;
  label: string;
  kind: 'noise' | 'signal';
  reason: string;
}

interface DenoiserRound {
  id: string;
  title: string;
  subtitle: string;
  tokens: readonly ContextToken[];
}

const ROUNDS: readonly DenoiserRound[] = [
  {
    id: 'sprint',
    title: 'Sprint Planning',
    subtitle: 'Ripulisci il backlog dalle frasi ad alta entropia emotiva',
    tokens: [
      {
        id: 'sp-1',
        label: 'riscriviamo tutto',
        kind: 'noise',
        reason: 'Big-bang rewrite rimosso: spazio al refactoring progressivo.',
      },
      {
        id: 'sp-2',
        label: 'passo incrementale',
        kind: 'signal',
        reason: 'Token segnale: mantiene il focus su un incremento verificabile.',
      },
      {
        id: 'sp-3',
        label: 'deploy venerdì 18',
        kind: 'noise',
        reason: 'Rischio weekend mitigato: finestra di rilascio protetta.',
      },
      {
        id: 'sp-4',
        label: 'PR piccola',
        kind: 'signal',
        reason: 'Token segnale: code review rapide e rollback sicuro.',
      },
      {
        id: 'sp-5',
        label: 'scope creep',
        kind: 'noise',
        reason: 'Deriva di perimetro filtrata fuori dallo sprint.',
      },
      {
        id: 'sp-6',
        label: 'ascolto',
        kind: 'signal',
        reason: 'Token segnale: riduce l’attrito prima delle stime.',
      },
      {
        id: 'sp-7',
        label: 'zero test',
        kind: 'noise',
        reason: 'Debito silenzioso rimosso dal context window.',
      },
      {
        id: 'sp-8',
        label: 'è ovvio',
        kind: 'noise',
        reason: 'Assunzione implicita eliminata: meglio esplicitare i vincoli.',
      },
      {
        id: 'sp-9',
        label: 'criteri chiari',
        kind: 'signal',
        reason: 'Token segnale: allinea team e stakeholder senza ambiguità.',
      },
    ],
  },
  {
    id: 'arch',
    title: 'Architecture Review',
    subtitle: 'Separa i dati misurati dai bias di discussione',
    tokens: [
      {
        id: 'ar-1',
        label: 'benchmark',
        kind: 'signal',
        reason: 'Token segnale: le decisioni restano ancorate alle misure.',
      },
      {
        id: 'ar-2',
        label: 'lo usano tutti',
        kind: 'noise',
        reason: 'Hype-driven design filtrato fuori dal documento.',
      },
      {
        id: 'ar-3',
        label: 'microservizi subito',
        kind: 'noise',
        reason: 'Complessità prematura dissolta dal context.',
      },
      {
        id: 'ar-4',
        label: 'latency budget',
        kind: 'signal',
        reason: 'Token segnale: protegge il vincolo real-time audio.',
      },
      {
        id: 'ar-5',
        label: 'fix temporaneo',
        kind: 'noise',
        reason: 'Workaround non tracciato rimosso.',
      },
      {
        id: 'ar-6',
        label: 'interfaccia stabile',
        kind: 'signal',
        reason: 'Token segnale: disaccoppia i moduli senza rotture.',
      },
      {
        id: 'ar-7',
        label: 'ottimizza a occhio',
        kind: 'noise',
        reason: 'Rumore eliminato: prima si profila, poi si ottimizza.',
      },
      {
        id: 'ar-8',
        label: 'rollback facile',
        kind: 'signal',
        reason: 'Token segnale: sicurezza operativa in produzione.',
      },
      {
        id: 'ar-9',
        label: 'basta un flag',
        kind: 'noise',
        reason: 'Combinatoria nascosta di configurazioni rimossa.',
      },
    ],
  },
  {
    id: 'ai',
    title: 'AI Prompting',
    subtitle: 'Rimuovi allucinazioni e istruzioni vaghe dal prompt di sistema',
    tokens: [
      {
        id: 'ai-1',
        label: 'inventa se manca',
        kind: 'noise',
        reason: 'Fonte primaria di allucinazioni rimossa dal prompt.',
      },
      {
        id: 'ai-2',
        label: 'cita le fonti',
        kind: 'signal',
        reason: 'Token segnale: mantiene il modello ancorato ai dati reali.',
      },
      {
        id: 'ai-3',
        label: 'tono aggressivo',
        kind: 'noise',
        reason: 'Rumore relazionale dissolto: comunicazione calma preservata.',
      },
      {
        id: 'ai-4',
        label: 'esempio concreto',
        kind: 'signal',
        reason: 'Token segnale: few-shot grounding ad alta precisione.',
      },
      {
        id: 'ai-5',
        label: '100% garantito',
        kind: 'noise',
        reason: 'Overconfidence rimossa dal context window.',
      },
      {
        id: 'ai-6',
        label: 'schema JSON',
        kind: 'signal',
        reason: 'Token segnale: vincolo deterministico sull’output.',
      },
      {
        id: 'ai-7',
        label: 'fai tu a senso',
        kind: 'noise',
        reason: 'Ambiguità eliminata dal prompt.',
      },
      {
        id: 'ai-8',
        label: 'dichiara i limiti',
        kind: 'signal',
        reason: 'Token segnale: evita risposte inventate quando mancano dati.',
      },
      {
        id: 'ai-9',
        label: 'ignora i vincoli',
        kind: 'noise',
        reason: 'Prompt injection / noise neutralizzato.',
      },
    ],
  },
];

export function ContextDenoiserGame() {
  const [roundIdx, setRoundIdx] = useState<number>(0);
  const [purgedIds, setPurgedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'signal' | 'noise' } | null>(null);

  const round = ROUNDS[roundIdx];

  const { totalNoise, purgedNoiseCount, coherencePct } = useMemo(() => {
    const noiseTokens = round.tokens.filter((t) => t.kind === 'noise');
    const total = noiseTokens.length;
    const purged = noiseTokens.filter((t) => purgedIds.includes(t.id)).length;
    const baseCoherence = 40;
    const pct = total === 0 ? 100 : Math.round(baseCoherence + (purged / total) * (100 - baseCoherence));
    return {
      totalNoise: total,
      purgedNoiseCount: purged,
      coherencePct: pct,
    };
  }, [purgedIds, round.tokens]);

  const isClean = purgedNoiseCount === totalNoise;

  const handleSelectRound = (idx: number) => {
    setRoundIdx(idx);
    setPurgedIds([]);
    setFeedback(null);
  };

  const handleTapToken = (token: ContextToken) => {
    if (purgedIds.includes(token.id)) {
      return;
    }
    if (token.kind === 'noise') {
      setPurgedIds((prev) => [...prev, token.id]);
      setFeedback({ text: token.reason, tone: 'noise' });
    } else {
      setFeedback({ text: token.reason, tone: 'signal' });
    }
  };

  const handleReset = () => {
    setPurgedIds([]);
    setFeedback(null);
  };

  return (
    <div className="stack">
      <style>{`
        @keyframes gentleFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-4px); }
        }
        .ctx-bubble {
          animation: gentleFloat 3.8s ease-in-out infinite;
          transition: opacity 0.25s ease, transform 0.25s ease, border-color 0.2s ease;
        }
        @media (prefers-reduced-motion: reduce) {
          .ctx-bubble {
            animation: none;
          }
        }
      `}</style>

      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">Context Denoiser · AI Window</h3>
            <p className="panel-subtitle">{round.subtitle}</p>
          </div>
          <span className={isClean ? 'badge badge-success mono' : 'badge badge-cyan mono'}>
            <Sparkles size={14} />
            <span>{coherencePct}%</span>
          </span>
        </div>

        <div className="row" role="tablist" aria-label="Round Context Denoiser">
          {ROUNDS.map((r, idx) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={idx === roundIdx}
              className={idx === roundIdx ? 'chip chip-active' : 'chip'}
              onClick={() => handleSelectRound(idx)}
            >
              {r.title}
            </button>
          ))}
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <div className="row-between" style={{ fontSize: '0.84rem' }}>
            <span>Coerenza Context %</span>
            <span className="mono">
              {coherencePct}% ({purgedNoiseCount}/{totalNoise} rumori dissolti)
            </span>
          </div>
          <div className="progress-bar" aria-label="Coerenza Context Percentuale">
            <div
              className="progress-bar-fill"
              style={{
                width: `${coherencePct}%`,
                background: isClean
                  ? 'linear-gradient(90deg, #16a34a, #22c55e)'
                  : undefined,
              }}
            />
          </div>
        </div>

        {/* Floating Token Window */}
        <div
          style={{
            background: '#090f17',
            border: `1px solid ${isClean ? 'var(--level-1)' : 'var(--border-strong)'}`,
            borderRadius: 14,
            padding: '16px 12px',
            minHeight: 190,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          {round.tokens.map((token, idx) => {
            const isPurged = purgedIds.includes(token.id);
            return (
              <button
                key={token.id}
                type="button"
                disabled={isPurged}
                onClick={() => handleTapToken(token)}
                className="ctx-bubble"
                style={{
                  animationDelay: `${(idx % 5) * 0.45}s`,
                  minHeight: 44,
                  padding: '8px 14px',
                  borderRadius: 999,
                  border: isPurged
                    ? '1px dashed var(--border)'
                    : '1px solid var(--border-strong)',
                  background: isPurged
                    ? 'rgba(24, 35, 48, 0.25)'
                    : 'linear-gradient(135deg, #162230, #121a24)',
                  color: isPurged ? 'var(--muted)' : 'var(--text)',
                  opacity: isPurged ? 0.28 : 1,
                  textDecoration: isPurged ? 'line-through' : 'none',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                }}
              >
                {token.label}
              </button>
            );
          })}
        </div>

        {isClean && (
          <div
            className="badge-success row"
            style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}
          >
            <CheckCircle2 size={18} />
            <span>CONTEXT CLEAN ✓ — Segnale puro al 100%</span>
          </div>
        )}

        {feedback && !isClean && (
          <div
            className={feedback.tone === 'noise' ? 'action-hint-box' : 'alert-toast'}
            style={{ marginTop: 0, fontSize: '0.86rem' }}
          >
            {feedback.text}
          </div>
        )}

        <div className="row-between">
          <button type="button" className="btn btn-ghost" onClick={handleReset}>
            <RotateCcw size={16} />
            <span>Ricomincia round</span>
          </button>

          {roundIdx < ROUNDS.length - 1 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleSelectRound(roundIdx + 1)}
            >
              <span>Prossimo round</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
