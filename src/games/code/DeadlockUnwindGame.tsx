import { useState } from 'react';
import { CheckCircle2, GitBranch, Lock, RotateCcw, Unlock } from 'lucide-react';

interface ConcurrencyAction {
  id: string;
  label: string;
  isCorrect: boolean;
  explanation: string;
}

interface DeadlockScenario {
  id: 'abba' | 'prio-inv' | 'data-race';
  title: string;
  shortName: string;
  summary: string;
  problemLabel: string;
  resolvedLabel: string;
  actions: readonly ConcurrencyAction[];
}

const SCENARIOS: readonly DeadlockScenario[] = [
  {
    id: 'abba',
    title: '1. Classic AB-BA Deadlock',
    shortName: 'AB-BA Deadlock',
    summary:
      'AudioThread acquisisce MtxA e attende MtxB; ControlThread acquisisce MtxB e attende MtxA.',
    problemLabel: 'CICLO DI ATTESA CIRCOLARE: AudioThread ⇄ ControlThread',
    resolvedLabel: 'ORDINAMENTO GLOBALE MtxA → MtxB RISPETTATO',
    actions: [
      {
        id: 'invert-order',
        label: 'Inverti Lock Order su ControlThread (MtxA → MtxB)',
        isCorrect: true,
        explanation:
          'Perfetto: imponendo un ordinamento totale globale (MtxA prima di MtxB) su tutti i thread si rompe la condizione di attesa circolare (Coffman #4).',
      },
      {
        id: 'add-timeout',
        label: 'Aggiungi try_lock() con sleep(1ms) casuale',
        isCorrect: false,
        explanation:
          'Non basta: evita il blocco infinito ma introduce livelock e jitter imprevedibile sul thread audio real-time.',
      },
      {
        id: 'increase-stack',
        label: 'Raddoppia stack size dei due thread',
        isCorrect: false,
        explanation:
          'Lo stack non influisce sull’ordine di acquisizione dei mutex: il ciclo AB-BA resta identico.',
      },
    ],
  },
  {
    id: 'prio-inv',
    title: '2. Audio Priority Inversion',
    shortName: 'Priority Inversion',
    summary:
      'AudioThread (Alta priorità) è bloccato su MtxLog tenuto da LoggerThread (Bassa priorità), preemptato da WorkerThread (Media).',
    problemLabel: 'AUDIO BLOCKED BY LOW-PRIO LOGGER (PREEMPTED BY WORKER)',
    resolvedLabel: 'PRIORITY INHERITANCE + ZERO I/O IN SEZIONE CRITICA',
    actions: [
      {
        id: 'prio-inherit',
        label: 'Abilita Priority Inheritance + sposta I/O fuori sezione critica',
        isCorrect: true,
        explanation:
          'Corretto! LoggerThread eredita temporaneamente la priorità di AudioThread evitando la preemption di WorkerThread, e l’I/O lento esce dal lock.',
      },
      {
        id: 'raise-worker',
        label: 'Alza la priorità di WorkerThread a Critica',
        isCorrect: false,
        explanation:
          'Peggiora il problema: WorkerThread continuerebbe a bloccare LoggerThread tenendo fermo MtxLog più a lungo.',
      },
      {
        id: 'spinlock',
        label: 'Sostituisci il mutex con uno Spinlock su AudioThread',
        isCorrect: false,
        explanation:
          'Pericoloso su single-core o RTOS: AudioThread brucia 100% CPU in busy-wait impedendo a LoggerThread di rilasciare la risorsa!',
      },
    ],
  },
  {
    id: 'data-race',
    title: '3. Shared Buffer Data Race',
    shortName: 'Data Race DMA/DSP',
    summary:
      'DMA Producer ISR e DSP Consumer leggono/scrivono lo stesso buffer e gli indici senza barriere o sincronizzazione.',
    problemLabel: 'DATA RACE NON SINCRONIZZATO SU SHARED BUFFER',
    resolvedLabel: 'LOCK-FREE SPSC RING BUFFER CON ATOMIC ACQUIRE/RELEASE',
    actions: [
      {
        id: 'spsc-ring',
        label: 'Usa Lock-Free SPSC Ring Buffer (indici atomic acquire/release)',
        isCorrect: true,
        explanation:
          'Ideale per audio embedded: Single-Producer Single-Consumer garantisce zero lock nel DMA ISR, zero priority inversion e memoria coerente.',
      },
      {
        id: 'global-mutex',
        label: 'Proteggi DMA ISR e DSP con un std::mutex globale',
        isCorrect: false,
        explanation:
          'Un ISR DMA non può bloccarsi su un mutex! Rischi deadlock immediato o glitch audio ad ogni frame.',
      },
      {
        id: 'volatile-only',
        label: 'Dichiara il buffer `volatile` senza barriere atomiche',
        isCorrect: false,
        explanation:
          '`volatile` non garantisce atomicità né memory ordering tra core/cache: lettura e scrittura parziali restano in race.',
      },
    ],
  },
];

export function DeadlockUnwindGame() {
  const [scenarioIdx, setScenarioIdx] = useState<number>(0);
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);

  const scenario = SCENARIOS[scenarioIdx];
  const selectedAction = scenario.actions.find((a) => a.id === selectedActionId) ?? null;
  const isResolved = Boolean(selectedAction?.isCorrect);

  const selectScenario = (idx: number) => {
    setScenarioIdx(idx);
    setSelectedActionId(null);
  };

  const handleReset = () => {
    setSelectedActionId(null);
  };

  const edgeColor = isResolved ? '#22c55e' : '#ef4444';
  const edgeClass = isResolved ? 'dl-edge-ok' : 'dl-edge-bad';

  return (
    <div className="stack">
      <style>{`
        @keyframes dlPulseBad {
          0%, 100% { stroke-opacity: 0.95; }
          50% { stroke-opacity: 0.35; }
        }
        @keyframes dlFlowOk {
          from { stroke-dashoffset: 24; }
          to { stroke-dashoffset: 0; }
        }
        .dl-edge-bad {
          animation: dlPulseBad 1.2s ease-in-out infinite;
        }
        .dl-edge-ok {
          stroke-dasharray: 6 4;
          animation: dlFlowOk 1.1s linear infinite;
        }
      `}</style>

      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">Deadlock Unwind · Concurrency</h3>
            <p className="panel-subtitle">{scenario.summary}</p>
          </div>
          <span className={isResolved ? 'badge badge-success' : 'badge badge-danger'}>
            {isResolved ? <Unlock size={14} /> : <Lock size={14} />}
            <span>{isResolved ? 'DEADLOCK FREE ✓' : 'BLOCCO ATTIVO'}</span>
          </span>
        </div>

        <div className="row" role="tablist" aria-label="Scenari Concurrency">
          {SCENARIOS.map((sc, idx) => (
            <button
              key={sc.id}
              type="button"
              role="tab"
              aria-selected={idx === scenarioIdx}
              className={idx === scenarioIdx ? 'chip chip-active' : 'chip'}
              onClick={() => selectScenario(idx)}
            >
              {sc.shortName}
            </button>
          ))}
        </div>

        {/* Animated Thread/Mutex SVG Graph */}
        <div
          style={{
            background: '#080d13',
            border: `1px solid ${isResolved ? 'var(--level-1)' : 'rgba(239, 68, 68, 0.5)'}`,
            borderRadius: 12,
            padding: 10,
          }}
        >
          <svg
            viewBox="0 0 420 184"
            width="100%"
            role="img"
            aria-label={`Grafo thread e mutex per ${scenario.shortName}`}
          >
            <defs>
              <marker
                id="dl-arrow-red"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
              </marker>
              <marker
                id="dl-arrow-green"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#22c55e" />
              </marker>
            </defs>

            {scenario.id === 'abba' && (
              <>
                {/* Nodes: AudioThread (left), ControlThread (right), MtxA (top), MtxB (bottom) */}
                <rect
                  x="18"
                  y="64"
                  width="110"
                  height="48"
                  rx="10"
                  fill="#121a24"
                  stroke="#22d3ee"
                  strokeWidth="1.8"
                />
                <text
                  x="73"
                  y="86"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  AudioThread
                </text>
                <text
                  x="73"
                  y="101"
                  textAnchor="middle"
                  fill="#8ea3ba"
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  MtxA → MtxB
                </text>

                <rect
                  x="292"
                  y="64"
                  width="110"
                  height="48"
                  rx="10"
                  fill="#121a24"
                  stroke="#f59e0b"
                  strokeWidth="1.8"
                />
                <text
                  x="347"
                  y="86"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  ControlThread
                </text>
                <text
                  x="347"
                  y="101"
                  textAnchor="middle"
                  fill={isResolved ? '#86efac' : '#fca5a5'}
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  {isResolved ? 'MtxA → MtxB' : 'MtxB → MtxA'}
                </text>

                <circle cx="210" cy="34" r="22" fill="#182330" stroke="#22d3ee" strokeWidth="1.6" />
                <text
                  x="210"
                  y="38"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  MtxA
                </text>

                <circle cx="210" cy="142" r="22" fill="#182330" stroke="#f59e0b" strokeWidth="1.6" />
                <text
                  x="210"
                  y="146"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  MtxB
                </text>

                {/* Edges */}
                <line
                  x1="128"
                  y1="74"
                  x2="188"
                  y2="42"
                  stroke={edgeColor}
                  strokeWidth="2.4"
                  className={edgeClass}
                  markerEnd={`url(#${isResolved ? 'dl-arrow-green' : 'dl-arrow-red'})`}
                />
                <line
                  x1="188"
                  y1="136"
                  x2="128"
                  y2="102"
                  stroke={edgeColor}
                  strokeWidth="2.4"
                  className={edgeClass}
                  markerEnd={`url(#${isResolved ? 'dl-arrow-green' : 'dl-arrow-red'})`}
                />

                {isResolved ? (
                  <>
                    <line
                      x1="292"
                      y1="74"
                      x2="232"
                      y2="42"
                      stroke="#22c55e"
                      strokeWidth="2.4"
                      className="dl-edge-ok"
                      markerEnd="url(#dl-arrow-green)"
                    />
                    <line
                      x1="292"
                      y1="102"
                      x2="232"
                      y2="136"
                      stroke="#22c55e"
                      strokeWidth="2.4"
                      className="dl-edge-ok"
                      markerEnd="url(#dl-arrow-green)"
                    />
                  </>
                ) : (
                  <>
                    <line
                      x1="232"
                      y1="42"
                      x2="292"
                      y2="74"
                      stroke="#ef4444"
                      strokeWidth="2.4"
                      className="dl-edge-bad"
                      markerEnd="url(#dl-arrow-red)"
                    />
                    <line
                      x1="232"
                      y1="136"
                      x2="292"
                      y2="102"
                      stroke="#ef4444"
                      strokeWidth="2.4"
                      className="dl-edge-bad"
                      markerEnd="url(#dl-arrow-red)"
                    />
                  </>
                )}
              </>
            )}

            {scenario.id === 'prio-inv' && (
              <>
                <rect
                  x="16"
                  y="24"
                  width="116"
                  height="44"
                  rx="9"
                  fill="#121a24"
                  stroke="#22d3ee"
                  strokeWidth="1.8"
                />
                <text
                  x="74"
                  y="44"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  AudioThread
                </text>
                <text
                  x="74"
                  y="58"
                  textAnchor="middle"
                  fill="#22d3ee"
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  PRIO: HIGH
                </text>

                <circle cx="210" cy="46" r="22" fill="#182330" stroke={edgeColor} strokeWidth="1.8" />
                <text
                  x="210"
                  y="50"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  MtxLog
                </text>

                <rect
                  x="288"
                  y="24"
                  width="116"
                  height="44"
                  rx="9"
                  fill="#121a24"
                  stroke={isResolved ? '#22c55e' : '#a78bfa'}
                  strokeWidth="1.8"
                />
                <text
                  x="346"
                  y="44"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  LoggerThread
                </text>
                <text
                  x="346"
                  y="58"
                  textAnchor="middle"
                  fill={isResolved ? '#86efac' : '#c4b5fd'}
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  {isResolved ? 'INHERIT: HIGH' : 'PRIO: LOW (I/O)'}
                </text>

                <rect
                  x="152"
                  y="112"
                  width="116"
                  height="42"
                  rx="9"
                  fill="#121a24"
                  stroke="#f59e0b"
                  strokeWidth="1.6"
                />
                <text
                  x="210"
                  y="131"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  WorkerThread
                </text>
                <text
                  x="210"
                  y="145"
                  textAnchor="middle"
                  fill="#fbbf24"
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  PRIO: MED
                </text>

                <line
                  x1="132"
                  y1="46"
                  x2="186"
                  y2="46"
                  stroke={edgeColor}
                  strokeWidth="2.4"
                  className={edgeClass}
                  markerEnd={`url(#${isResolved ? 'dl-arrow-green' : 'dl-arrow-red'})`}
                />
                <line
                  x1="288"
                  y1="46"
                  x2="234"
                  y2="46"
                  stroke={edgeColor}
                  strokeWidth="2.4"
                  className={edgeClass}
                  markerEnd={`url(#${isResolved ? 'dl-arrow-green' : 'dl-arrow-red'})`}
                />
                {!isResolved && (
                  <line
                    x1="268"
                    y1="126"
                    x2="338"
                    y2="70"
                    stroke="#ef4444"
                    strokeWidth="2.2"
                    className="dl-edge-bad"
                    markerEnd="url(#dl-arrow-red)"
                  />
                )}
              </>
            )}

            {scenario.id === 'data-race' && (
              <>
                <rect
                  x="16"
                  y="56"
                  width="106"
                  height="52"
                  rx="9"
                  fill="#121a24"
                  stroke="#22d3ee"
                  strokeWidth="1.8"
                />
                <text
                  x="69"
                  y="79"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  DMA ISR
                </text>
                <text
                  x="69"
                  y="95"
                  textAnchor="middle"
                  fill="#22d3ee"
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  Producer
                </text>

                <rect
                  x="156"
                  y="44"
                  width="108"
                  height="76"
                  rx="10"
                  fill="#182330"
                  stroke={edgeColor}
                  strokeWidth="2"
                />
                <text
                  x="210"
                  y="73"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  {isResolved ? 'SPSC Ring' : 'Shared Buf'}
                </text>
                <text
                  x="210"
                  y="90"
                  textAnchor="middle"
                  fill={isResolved ? '#86efac' : '#fca5a5'}
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  {isResolved ? 'atomic wr/rd' : 'UNSYNC R/W!'}
                </text>

                <rect
                  x="298"
                  y="56"
                  width="106"
                  height="52"
                  rx="9"
                  fill="#121a24"
                  stroke="#22c55e"
                  strokeWidth="1.8"
                />
                <text
                  x="351"
                  y="79"
                  textAnchor="middle"
                  fill="#e6eef7"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  DSP Task
                </text>
                <text
                  x="351"
                  y="95"
                  textAnchor="middle"
                  fill="#86efac"
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                >
                  Consumer
                </text>

                <line
                  x1="122"
                  y1="82"
                  x2="154"
                  y2="82"
                  stroke={edgeColor}
                  strokeWidth="2.5"
                  className={edgeClass}
                  markerEnd={`url(#${isResolved ? 'dl-arrow-green' : 'dl-arrow-red'})`}
                />
                <line
                  x1="264"
                  y1="82"
                  x2="296"
                  y2="82"
                  stroke={edgeColor}
                  strokeWidth="2.5"
                  className={edgeClass}
                  markerEnd={`url(#${isResolved ? 'dl-arrow-green' : 'dl-arrow-red'})`}
                />
              </>
            )}

            <text
              x="210"
              y="174"
              textAnchor="middle"
              fill={isResolved ? '#86efac' : '#fca5a5'}
              fontSize="9"
              fontWeight="700"
              fontFamily="var(--font-mono)"
            >
              {isResolved ? scenario.resolvedLabel : scenario.problemLabel}
            </text>
          </svg>
        </div>

        {isResolved && (
          <div
            className="badge-success row"
            style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}
          >
            <CheckCircle2 size={18} />
            <span>DEADLOCK FREE ✓ — Flusso concorrente verificato</span>
          </div>
        )}

        <div className="stack">
          <div className="muted mono" style={{ fontSize: '0.78rem' }}>
            Scegli l&apos;intervento architetturale corretto:
          </div>
          {scenario.actions.map((action) => {
            const isPicked = selectedActionId === action.id;
            const cls = isPicked
              ? action.isCorrect
                ? 'btn btn-primary btn-wrap'
                : 'btn btn-danger btn-wrap'
              : 'btn btn-secondary btn-wrap';
            return (
              <button
                key={action.id}
                type="button"
                className={cls}
                style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                onClick={() => setSelectedActionId(action.id)}
              >
                <GitBranch size={16} style={{ flexShrink: 0 }} />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>

        {selectedAction && (
          <div
            className={selectedAction.isCorrect ? 'action-hint-box' : 'alert-toast'}
            style={{ marginTop: 0, fontSize: '0.88rem' }}
          >
            {selectedAction.explanation}
          </div>
        )}

        <div className="row-between">
          <button type="button" className="btn btn-ghost" onClick={handleReset}>
            <RotateCcw size={16} />
            <span>Ripristina scenario</span>
          </button>

          {scenarioIdx < SCENARIOS.length - 1 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => selectScenario(scenarioIdx + 1)}
            >
              <span>Prossimo scenario</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
