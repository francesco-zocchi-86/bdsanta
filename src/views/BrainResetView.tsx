import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CircleCheck,
  Copy,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Wind,
} from 'lucide-react';
import { BreathingOrb } from '../components/BreathingOrb';
import type { AppRoute, BreathPattern } from '../types';

export interface BrainResetViewProps {
  onNavigate: (route: AppRoute) => void;
}

type ResetActivityId = 'breathe' | 'balance' | 'incremental';

const BREATHE_DURATION_SEC = 60;
const BREATHE_PATTERN: BreathPattern = {
  inhaleSec: 4,
  holdSec: 2,
  exhaleSec: 6,
  restSec: 0,
};

const INCREMENTAL_QUESTIONS: ReadonlyArray<{
  step: number;
  question: string;
  placeholder: string;
}> = [
  {
    step: 1,
    question: '1. Cosa conta davvero in questa discussione?',
    placeholder: 'Es. Garantire la stabilità della release senza introdurre debito tecnico nascosto...',
  },
  {
    step: 2,
    question: '2. Quale ipotesi alternativa merita 5 minuti di ascolto?',
    placeholder: 'Es. Forse il prototipo rapido serve solo per validare la UX con un cliente pilota...',
  },
  {
    step: 3,
    question: '3. Qual è il singolo passo incrementale da proporre adesso?',
    placeholder: 'Es. Testiamo un solo endpoint in sandbox per 48 ore con metriche chiare...',
  },
];

function buildSinePath(
  width: number,
  centerY: number,
  amplitude: number,
  cycles: number,
  phaseRad: number,
  yOffset: number,
): string {
  const points: string[] = [];
  const steps = 84;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = t * width;
    const y = centerY + yOffset - Math.sin(t * Math.PI * 2 * cycles + phaseRad) * amplitude;
    points.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return points.join(' ');
}

async function copySummaryText(text: string): Promise<boolean> {
  if (!text) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') {
    return false;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', 'true');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

export function BrainResetView({ onNavigate }: BrainResetViewProps) {
  const [activity, setActivity] = useState<ResetActivityId>('breathe');

  // Activity 1: Breathe & Follow (60s)
  const [breathRunning, setBreathRunning] = useState<boolean>(false);
  const [breathElapsedSec, setBreathElapsedSec] = useState<number>(0);
  const breathLastTickRef = useRef<number | null>(null);

  useEffect(() => {
    if (!breathRunning) {
      breathLastTickRef.current = null;
      return;
    }
    let rafId = 0;
    breathLastTickRef.current = performance.now();

    const tick = (now: number) => {
      const prev = breathLastTickRef.current ?? now;
      breathLastTickRef.current = now;
      const dtSec = Math.max(0, (now - prev) / 1000);

      setBreathElapsedSec((curr) => Math.min(BREATHE_DURATION_SEC, curr + dtSec));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [breathRunning]);

  useEffect(() => {
    if (breathRunning && breathElapsedSec >= BREATHE_DURATION_SEC) {
      setBreathRunning(false);
    }
  }, [breathRunning, breathElapsedSec]);

  // Activity 2: Balance the System (45s)
  const [phaseDeg, setPhaseDeg] = useState<number>(36);
  const [gain, setGain] = useState<number>(1.32);
  const [bias, setBias] = useState<number>(-14);

  const isPhaseLocked =
    Math.abs(phaseDeg) <= 8 && Math.abs(gain - 1.0) <= 0.08 && Math.abs(bias) <= 3;

  const oscPaths = useMemo(() => {
    const w = 420;
    const cy = 76;
    const baseAmp = 28;
    const phaseRad = (phaseDeg * Math.PI) / 180;

    const reference = buildSinePath(w, cy, baseAmp, 2, 0, 0);
    const wave1 = buildSinePath(w, cy, baseAmp * gain, 2, phaseRad, bias);
    const wave2 = buildSinePath(w, cy, baseAmp * (2 - gain), 2, -phaseRad * 0.7, -bias * 0.6);
    const harmonic = buildSinePath(
      w,
      cy,
      baseAmp * ((gain + 1) / 2),
      2,
      phaseRad * 0.35,
      bias * 0.4,
    );

    return { reference, wave1, wave2, harmonic };
  }, [phaseDeg, gain, bias]);

  // Activity 3: Incremental Step (30-60s)
  const [wizardStep, setWizardStep] = useState<number>(0); // 0, 1, 2, or 3 (summary)
  const [answers, setAnswers] = useState<[string, string, string]>(['', '', '']);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const summaryText = useMemo(() => {
    return [
      'ANDREACALM™ · Incremental Step',
      `1. Cosa conta davvero: ${answers[0].trim() || '(non compilato)'}`,
      `2. Ipotesi alternativa da ascoltare: ${answers[1].trim() || '(non compilato)'}`,
      `3. Singolo passo incrementale: ${answers[2].trim() || '(non compilato)'}`,
    ].join('\n');
  }, [answers]);

  const handleCopySummary = async () => {
    const ok = await copySummaryText(summaryText);
    if (ok) {
      setCopiedSummary(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedSummary(false);
      }, 1800);
    }
  };

  const breathPct = Math.min(100, (breathElapsedSec / BREATHE_DURATION_SEC) * 100);
  const breathDone = breathElapsedSec >= BREATHE_DURATION_SEC;

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">Brain Reset (Micro-Attività)</h2>
            <p className="panel-subtitle">
              3 esercizi calmi da 30–90 secondi per abbassare la latenza emotiva senza fretta
            </p>
          </div>
          <span className="badge badge-cyan">
            <Sparkles size={14} />
            <span>Zero penalità</span>
          </span>
        </div>

        <div className="row" role="tablist" aria-label="Scegli micro-attività">
          <button
            type="button"
            role="tab"
            aria-selected={activity === 'breathe'}
            className={activity === 'breathe' ? 'chip chip-active' : 'chip'}
            onClick={() => setActivity('breathe')}
          >
            <Wind size={15} />
            <span>1. Breathe &amp; Follow (60s)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activity === 'balance'}
            className={activity === 'balance' ? 'chip chip-active' : 'chip'}
            onClick={() => setActivity('balance')}
          >
            <Sliders size={15} />
            <span>2. Balance the System (45s)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activity === 'incremental'}
            className={activity === 'incremental' ? 'chip chip-active' : 'chip'}
            onClick={() => setActivity('incremental')}
          >
            <CircleCheck size={15} />
            <span>3. Incremental Step (30–60s)</span>
          </button>
        </div>
      </section>

      {activity === 'breathe' && (
        <section className="panel stack">
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="panel-title">Breathe &amp; Follow · 4-2-6</h3>
              <p className="panel-subtitle">
                Segui l&apos;espansione dell&apos;anello per 60 secondi: 4s inspira, 2s trattieni, 6s espira
              </p>
            </div>
            <span className="badge mono">
              {Math.floor(breathElapsedSec)}s / {BREATHE_DURATION_SEC}s
            </span>
          </div>

          <BreathingOrb
            pattern={BREATHE_PATTERN}
            running={breathRunning}
            elapsedSec={breathElapsedSec}
          />

          <div className="progress-bar" aria-label="Progresso respiro 60 secondi">
            <div className="progress-bar-fill" style={{ width: `${breathPct}%` }} />
          </div>

          {breathDone && (
            <div className="badge-success" style={{ padding: '10px 12px', borderRadius: 10 }}>
              Ciclo da 60 secondi completato. Frequenza cardiaca e tono vocale stabilizzati.
            </div>
          )}

          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (breathDone) {
                  setBreathElapsedSec(0);
                }
                setBreathRunning((prev) => !prev);
              }}
            >
              {breathRunning ? <Pause size={16} /> : <Play size={16} />}
              <span>
                {breathRunning ? 'Pausa' : breathDone ? 'Ripeti 60s' : 'Avvia 60s'}
              </span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setBreathRunning(false);
                setBreathElapsedSec(0);
              }}
            >
              <RotateCcw size={16} />
              <span>Reset</span>
            </button>
          </div>
        </section>
      )}

      {activity === 'balance' && (
        <section className="panel stack">
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="panel-title">Balance the System · Oscilloscopio Morbido</h3>
              <p className="panel-subtitle">
                Riallinea Fase, Guadagno e Bias fino a far convergere le 3 onde sulla linea armonica
              </p>
            </div>
            <span className={isPhaseLocked ? 'badge badge-success' : 'badge badge-amber'}>
              {isPhaseLocked ? 'Phase Locked' : 'In taratura'}
            </span>
          </div>

          <div
            style={{
              background: '#080d13',
              border: `1px solid ${isPhaseLocked ? 'var(--level-1)' : 'var(--border-strong)'}`,
              borderRadius: 12,
              padding: 10,
            }}
          >
            <svg
              viewBox="0 0 420 152"
              width="100%"
              height="152"
              role="img"
              aria-label="Oscilloscopio armonico a 3 sinusoidi"
            >
              <line x1="0" y1="76" x2="420" y2="76" stroke="#1e2c3c" strokeWidth="1" />
              <line x1="210" y1="8" x2="210" y2="144" stroke="#182330" strokeWidth="1" />

              <path
                d={oscPaths.reference}
                fill="none"
                stroke="rgba(142, 163, 186, 0.35)"
                strokeWidth="1.5"
                strokeDasharray="5 5"
              />
              <path
                d={oscPaths.wave1}
                fill="none"
                stroke={isPhaseLocked ? '#22c55e' : '#f59e0b'}
                strokeWidth="2"
                opacity="0.85"
              />
              <path
                d={oscPaths.wave2}
                fill="none"
                stroke={isPhaseLocked ? '#22d3ee' : '#38bdf8'}
                strokeWidth="2"
                opacity="0.8"
              />
              <path
                d={oscPaths.harmonic}
                fill="none"
                stroke={isPhaseLocked ? '#86efac' : '#22d3ee'}
                strokeWidth="2.8"
              />
            </svg>
          </div>

          {isPhaseLocked && (
            <div className="badge-success" style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}>
              Phase Locked — Sistema Bilanciato
            </div>
          )}

          <div className="stack">
            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="reset-phase">Fase (target ~0°)</label>
                <span className="mono">{phaseDeg > 0 ? `+${phaseDeg}` : phaseDeg}°</span>
              </div>
              <input
                id="reset-phase"
                className="slider-input"
                type="range"
                min={-90}
                max={90}
                step={1}
                value={phaseDeg}
                onChange={(e) => setPhaseDeg(Number(e.target.value))}
              />
            </div>

            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="reset-gain">Guadagno (target ~1.00x)</label>
                <span className="mono">{gain.toFixed(2)}x</span>
              </div>
              <input
                id="reset-gain"
                className="slider-input"
                type="range"
                min={0.4}
                max={1.6}
                step={0.02}
                value={gain}
                onChange={(e) => setGain(Number(e.target.value))}
              />
            </div>

            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="reset-bias">Bias DC (target ~0)</label>
                <span className="mono">{bias > 0 ? `+${bias}` : bias}</span>
              </div>
              <input
                id="reset-bias"
                className="slider-input"
                type="range"
                min={-30}
                max={30}
                step={1}
                value={bias}
                onChange={(e) => setBias(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPhaseDeg(36);
                setGain(1.32);
                setBias(-14);
              }}
            >
              <RotateCcw size={16} />
              <span>Disallinea per riprovare</span>
            </button>
          </div>
        </section>
      )}

      {activity === 'incremental' && (
        <section className="panel stack">
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="panel-title">Incremental Step · 3 Passi</h3>
              <p className="panel-subtitle">
                Sposta la discussione dal conflitto globale al prossimo passo verificabile
              </p>
            </div>
            <span className="badge badge-cyan mono">
              {wizardStep < 3 ? `Passo ${wizardStep + 1}/3` : 'Riepilogo'}
            </span>
          </div>

          {wizardStep < 3 ? (
            <div className="stack">
              <label
                htmlFor="incremental-step-input"
                style={{ fontWeight: 700, fontSize: '1rem' }}
              >
                {INCREMENTAL_QUESTIONS[wizardStep].question}
              </label>
              <textarea
                id="incremental-step-input"
                className="input-field"
                rows={4}
                placeholder={INCREMENTAL_QUESTIONS[wizardStep].placeholder}
                value={answers[wizardStep]}
                onChange={(e) => {
                  const val = e.target.value;
                  setAnswers((prev) => {
                    const next: [string, string, string] = [prev[0], prev[1], prev[2]];
                    next[wizardStep] = val;
                    return next;
                  });
                }}
              />

              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setWizardStep((s) => Math.max(0, s - 1))}
                  disabled={wizardStep === 0}
                >
                  Indietro
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setWizardStep((s) => Math.min(3, s + 1))}
                >
                  {wizardStep < 2 ? 'Avanti' : 'Vedi riepilogo'}
                </button>
              </div>
            </div>
          ) : (
            <div className="stack">
              <pre
                className="mono"
                style={{
                  margin: 0,
                  padding: 14,
                  borderRadius: 10,
                  background: '#0b1118',
                  border: '1px solid var(--border-strong)',
                  whiteSpace: 'pre-wrap',
                  fontSize: '0.86rem',
                  lineHeight: 1.5,
                }}
              >
                {summaryText}
              </pre>

              <div className="row-between">
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setWizardStep(0)}
                  >
                    Modifica passi
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void handleCopySummary();
                    }}
                  >
                    {copiedSummary ? <Check size={16} /> : <Copy size={16} />}
                    <span>{copiedSummary ? 'Copiato!' : 'Copia riepilogo'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => onNavigate({ view: 'log' })}
                >
                  <BookOpen size={16} />
                  <span>Vai a Recovery Log</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
