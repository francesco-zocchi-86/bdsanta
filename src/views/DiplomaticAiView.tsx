import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Mic, MicOff, Sparkles, Trash2 } from 'lucide-react';
import type { DiplomaticTone } from '../types';
import { transformStatement } from '../utils/diplomaticEngine';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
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

const TONE_OPTIONS: ReadonlyArray<{ id: DiplomaticTone; label: string; hint: string }> = [
  { id: 'diplomatic', label: 'Diplomatic', hint: 'Collaborativo ed equilibrato' },
  { id: 'executive', label: 'Executive', hint: 'Sintetico e orientato ai fatti' },
  { id: 'maximum-zen', label: 'Maximum Zen', hint: 'Minimo attrito, massima calma' },
];

export function DiplomaticAiView() {
  const [rawInput, setRawInput] = useState<string>('');
  const [tone, setTone] = useState<DiplomaticTone>('diplomatic');
  const [listening, setListening] = useState<boolean>(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [copiedLocal, setCopiedLocal] = useState<boolean>(false);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const copiedLocalTimerRef = useRef<number | null>(null);
  const copiedPromptTimerRef = useRef<number | null>(null);
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const result = useMemo(
    () => transformStatement(rawInput, tone),
    [rawInput, tone],
  );

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
      if (copiedLocalTimerRef.current !== null) {
        window.clearTimeout(copiedLocalTimerRef.current);
      }
      if (copiedPromptTimerRef.current !== null) {
        window.clearTimeout(copiedPromptTimerRef.current);
      }
    };
  }, []);

  const handleToggleDictation = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop error
      }
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError('Dettatura vocale non supportata da questo browser.');
      return;
    }

    setSpeechError(null);

    try {
      const recognition = new Ctor();
      recognition.lang = 'it-IT';
      recognition.interimResults = false;
      recognition.continuous = false;

      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const res = event.results[i];
          if (res?.isFinal && res[0]?.transcript) {
            parts.push(res[0].transcript.trim());
          }
        }
        const transcript = parts.join(' ').trim();
        if (transcript) {
          setRawInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setSpeechError('Permesso microfono negato per la dettatura vocale.');
        } else if (event.error === 'no-speech') {
          setSpeechError('Nessun parlato rilevato. Riprova.');
        } else {
          setSpeechError(`Errore dettatura vocale: ${event.error}`);
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setSpeechError('Impossibile avviare la dettatura vocale.');
    }
  };

  const handleCopyLocal = async () => {
    if (!result.rewritten) {
      return;
    }
    const ok = await copyTextWithFallback(result.rewritten);
    if (ok) {
      setCopiedLocal(true);
      if (copiedLocalTimerRef.current !== null) {
        window.clearTimeout(copiedLocalTimerRef.current);
      }
      copiedLocalTimerRef.current = window.setTimeout(() => {
        copiedLocalTimerRef.current = null;
        setCopiedLocal(false);
      }, 1800);
    }
  };

  const handleCopyPrompt = async () => {
    const ok = await copyTextWithFallback(result.promptForExternalAi);
    if (ok) {
      setCopiedPrompt(true);
      if (copiedPromptTimerRef.current !== null) {
        window.clearTimeout(copiedPromptTimerRef.current);
      }
      copiedPromptTimerRef.current = window.setTimeout(() => {
        copiedPromptTimerRef.current = null;
        setCopiedPrompt(false);
      }, 1800);
    }
  };

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">Diplomatic AI</h2>
            <p className="panel-subtitle">
              Compressore lessicale locale 100% offline + prompt builder per AI esterne
            </p>
          </div>
          <span className="badge badge-cyan mono">
            Noise floor -{result.noiseReductionDb} dB
          </span>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <label htmlFor="diplomatic-input" className="muted" style={{ fontSize: '0.86rem' }}>
            Bozza grezza (resta sempre sul dispositivo)
          </label>
          <textarea
            id="diplomatic-input"
            className="input-field"
            rows={4}
            placeholder="Cosa vorresti dire davvero..."
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
          />

          <div className="row-between">
            <div className="row">
              {speechSupported && (
                <button
                  type="button"
                  className={listening ? 'btn btn-danger' : 'btn btn-secondary'}
                  onClick={handleToggleDictation}
                >
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                  <span>{listening ? 'Ferma dettatura' : 'Dettatura vocale'}</span>
                </button>
              )}

              {rawInput.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setRawInput('')}
                >
                  <Trash2 size={16} />
                  <span>Pulisci</span>
                </button>
              )}
            </div>

            <span className="mono muted" style={{ fontSize: '0.78rem' }}>
              {rawInput.length} caratteri
            </span>
          </div>

          {speechSupported && (
            <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
              Il testo digitato resta 100% locale; la dettatura vocale opzionale usa il servizio di
              riconoscimento del browser.
            </p>
          )}

          {speechError && (
            <div className="badge-amber" style={{ padding: '8px 12px', borderRadius: 8, fontSize: '0.84rem' }}>
              {speechError}
            </div>
          )}
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            Selettore profilo tonale
          </span>
          <div className="row" role="group" aria-label="Profilo tonale">
            {TONE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={tone === option.id ? 'chip chip-active' : 'chip'}
                onClick={() => setTone(option.id)}
                aria-pressed={tone === option.id}
                title={option.hint}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">Output 1 · Riformulazione Locale 100% Offline</h3>
            <p className="panel-subtitle">
              De-escalation immediata di toni, assolutismi e punteggiatura
            </p>
          </div>
          <span className="badge badge-success mono">
            Noise floor -{result.noiseReductionDb} dB
          </span>
        </div>

        {result.rewritten ? (
          <div className="phrase-hero">
            <p style={{ margin: 0, fontSize: '1.05rem', lineHeight: 1.55 }}>
              {result.rewritten}
            </p>
          </div>
        ) : (
          <div className="empty-state">
            Scrivi o detta una frase sopra per vedere la riformulazione diplomatica istantanea.
          </div>
        )}

        {result.notes.length > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            <span className="muted" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Interventi applicati dal filtro:
            </span>
            <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--muted)', fontSize: '0.86rem' }}>
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              void handleCopyLocal();
            }}
            disabled={!result.rewritten}
          >
            {copiedLocal ? <Check size={16} /> : <Copy size={16} />}
            <span>{copiedLocal ? 'Copiato!' : 'Copia testo riformulato'}</span>
          </button>
        </div>
      </section>

      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">Output 2 · Prompt Builder per AI Esterne</h3>
            <p className="panel-subtitle">
              Prompt strutturato pronto da incollare se vuoi una rifinitura extra
            </p>
          </div>
          <Sparkles size={18} style={{ color: 'var(--amber)' }} />
        </div>

        <pre
          className="mono"
          style={{
            margin: 0,
            padding: 12,
            borderRadius: 10,
            background: '#0b1118',
            border: '1px solid var(--border-strong)',
            whiteSpace: 'pre-wrap',
            fontSize: '0.82rem',
            lineHeight: 1.45,
            color: '#cde0f5',
          }}
        >
          {result.promptForExternalAi}
        </pre>

        <div className="row-between">
          <button
            type="button"
            className="btn btn-amber"
            onClick={() => {
              void handleCopyPrompt();
            }}
          >
            {copiedPrompt ? <Check size={16} /> : <Copy size={16} />}
            <span>{copiedPrompt ? 'Copiato!' : 'Copia prompt ottimizzato'}</span>
          </button>

          <div className="row">
            <a
              className="btn btn-secondary"
              href="https://chatgpt.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>ChatGPT</span>
              <ExternalLink size={14} />
            </a>
            <a
              className="btn btn-secondary"
              href="https://gemini.google.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Gemini</span>
              <ExternalLink size={14} />
            </a>
            <a
              className="btn btn-secondary"
              href="https://claude.ai/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Claude</span>
              <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
