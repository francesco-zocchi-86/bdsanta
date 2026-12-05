import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  Copy,
  Download,
  Lock,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import cardsJson from '../data/cards.json';
import { useAudioCue } from '../hooks/useAudioCue';
import type {
  CardCategory,
  DeckCard,
  EscalationLevel,
  RecoveryLogEntry,
} from '../types';
import { pickWithoutRecentRepeat } from '../utils/antiRepeat';
import { buildRouteUrl } from '../utils/deepLink';
import { safeGetJson, safeSetJson } from '../utils/storage';

export interface DeckLogViewProps {
  mode: 'cards' | 'log';
  initialCardSlug?: string;
  onModeChange: (mode: 'cards' | 'log') => void;
  onCardSelect?: (slug?: string) => void;
}

const RECOVERY_LOG_STORAGE_KEY = 'recovery-log';
const DECK_RANDOM_BUCKET = 'deck-32-random';

const allCards = cardsJson as DeckCard[];

const CATEGORIES: readonly ('Tutte' | CardCategory)[] = [
  'Tutte',
  'Prevention',
  'Self-Care',
  'Intervention',
  'Assisted',
  'Recovery',
  'Legendary',
] as const;

const TRIGGER_TAGS: readonly string[] = [
  'Escalation reciproca',
  'Interruzione',
  'Stanchezza',
  'AI Over-hype',
  'Deadlines',
  'Spec ambigue',
] as const;

const LEVEL_OPTIONS: readonly {
  level: EscalationLevel;
  label: string;
  color: string;
}[] = [
  { level: 1, label: 'L1 Calmo', color: '#10b981' },
  { level: 2, label: 'L2 Tiepido', color: '#22d3ee' },
  { level: 3, label: 'L3 Teso', color: '#f59e0b' },
  { level: 4, label: 'L4 Alto', color: '#f97316' },
  { level: 5, label: 'L5 Limiter', color: '#ef4444' },
] as const;

const LEVEL_COLOR_MAP: Record<EscalationLevel, string> = {
  1: '#10b981',
  2: '#22d3ee',
  3: '#f59e0b',
  4: '#f97316',
  5: '#ef4444',
};

function createEntryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isValidRecoveryLogEntry(raw: unknown): raw is RecoveryLogEntry {
  if (typeof raw !== 'object' || raw === null) {
    return false;
  }
  const item = raw as Record<string, unknown>;
  const validLevel =
    typeof item.level === 'number' &&
    Number.isInteger(item.level) &&
    item.level >= 1 &&
    item.level <= 5;
  const validTriggers =
    Array.isArray(item.triggers) &&
    item.triggers.every((t) => typeof t === 'string');

  return (
    typeof item.id === 'string' &&
    typeof item.timestampIso === 'string' &&
    validLevel &&
    validTriggers &&
    typeof item.whatWorked === 'string' &&
    typeof item.incrementalStep === 'string' &&
    typeof item.note === 'string'
  );
}

function loadRecoveryLog(): RecoveryLogEntry[] {
  const stored = safeGetJson<unknown>(RECOVERY_LOG_STORAGE_KEY, []);
  if (!Array.isArray(stored)) {
    return [];
  }
  return stored
    .filter(isValidRecoveryLogEntry)
    .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
}

function formatDateTime(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return iso;
    }
    return date.toLocaleString('it-IT', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatShortDate(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    return date.toLocaleDateString('it-IT', {
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return '';
  }
}

export function DeckLogView({
  mode,
  initialCardSlug,
  onModeChange,
  onCardSelect,
}: DeckLogViewProps) {
  const audio = useAudioCue();
  const stopAudio = audio.stop;

  useEffect(() => () => stopAudio(), [stopAudio]);

  // Deck state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<'Tutte' | CardCategory>(
    'Tutte',
  );
  const [selectedCard, setSelectedCard] = useState<DeckCard | null>(() => {
    if (!initialCardSlug) {
      return null;
    }
    return (
      allCards.find(
        (card) =>
          card.qrSlug === initialCardSlug || card.id === initialCardSlug,
      ) ?? null
    );
  });
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Recovery Log state
  const [entries, setEntries] = useState<RecoveryLogEntry[]>(loadRecoveryLog);
  const [formLevel, setFormLevel] = useState<EscalationLevel>(2);
  const [formTriggers, setFormTriggers] = useState<string[]>([]);
  const [whatWorked, setWhatWorked] = useState<string>('');
  const [incrementalStep, setIncrementalStep] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  useEffect(() => {
    if (!initialCardSlug) {
      setSelectedCard(null);
      return;
    }
    const found =
      allCards.find(
        (card) =>
          card.qrSlug === initialCardSlug || card.id === initialCardSlug,
      ) ?? null;
    setSelectedCard(found);
  }, [initialCardSlug]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const filteredCards = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allCards.filter((card) => {
      if (selectedCategory !== 'Tutte' && card.category !== selectedCategory) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = [
        String(card.number),
        card.title,
        card.category,
        card.tagline,
        card.instruction,
        card.dspNote,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [searchQuery, selectedCategory]);

  const openCardDetail = useCallback(
    (card: DeckCard) => {
      setSelectedCard(card);
      onCardSelect?.(card.qrSlug);
    },
    [onCardSelect],
  );

  const closeCardDetail = useCallback(() => {
    setSelectedCard(null);
    audio.stop();
    onCardSelect?.(undefined);
  }, [audio, onCardSelect]);

  const handleDrawRandomCard = useCallback(() => {
    const pool = filteredCards.length > 0 ? filteredCards : allCards;
    const picked = pickWithoutRecentRepeat(pool, DECK_RANDOM_BUCKET);
    if (picked) {
      openCardDetail(picked);
    }
  }, [filteredCards, openCardDetail]);

  const handleListenCard = useCallback(
    (card: DeckCard) => {
      void audio.play({
        fallbackText: `${card.title}. ${card.tagline}. ${card.instruction}`,
      });
    },
    [audio],
  );

  const handleCopyQrLink = useCallback(async (card: DeckCard) => {
    const routePath = buildRouteUrl({ view: 'cards', card: card.qrSlug });
    const fullUrl =
      typeof window !== 'undefined' &&
      window.location?.origin &&
      window.location.origin !== 'null'
        ? `${window.location.origin}${routePath}`
        : routePath;

    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(fullUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = fullUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedSlug(card.qrSlug);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedSlug(null);
      }, 2000);
    }
  }, []);

  const toggleTriggerTag = useCallback((tag: string) => {
    setFormTriggers((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  }, []);

  const handleSaveEntry = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const newEntry: RecoveryLogEntry = {
        id: createEntryId(),
        timestampIso: new Date().toISOString(),
        level: formLevel,
        triggers: formTriggers,
        whatWorked: whatWorked.trim(),
        incrementalStep: incrementalStep.trim(),
        note: note.trim(),
      };

      setEntries((prev) => {
        const next = [newEntry, ...prev];
        safeSetJson(RECOVERY_LOG_STORAGE_KEY, next);
        return next;
      });

      setFormTriggers([]);
      setWhatWorked('');
      setIncrementalStep('');
      setNote('');
      setConfirmClear(false);
    },
    [formLevel, formTriggers, incrementalStep, note, whatWorked],
  );

  const handleDeleteEntry = useCallback((id: string) => {
    setEntries((prev) => {
      const next = prev.filter((entry) => entry.id !== id);
      safeSetJson(RECOVERY_LOG_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handleClearLog = useCallback(() => {
    setEntries([]);
    safeSetJson(RECOVERY_LOG_STORAGE_KEY, []);
    setConfirmClear(false);
  }, []);

  const handleExportJson = useCallback(() => {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') {
      return;
    }
    const payload = JSON.stringify(entries, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `andreacalm-recovery-log-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [entries]);

  // Metrics and SVG chart data (chronological order of last 14 entries)
  const last7Avg = useMemo(() => {
    if (entries.length === 0) {
      return null;
    }
    const slice = entries.slice(0, 7);
    const sum = slice.reduce((acc, item) => acc + item.level, 0);
    return sum / slice.length;
  }, [entries]);

  const chartEntries = useMemo(() => {
    return [...entries.slice(0, 14)].reverse();
  }, [entries]);

  const chartGeometry = useMemo(() => {
    const width = 640;
    const height = 190;
    const padLeft = 42;
    const padRight = 22;
    const padTop = 20;
    const padBottom = 30;
    const plotWidth = width - padLeft - padRight;
    const plotHeight = height - padTop - padBottom;

    const points = chartEntries.map((entry, idx) => {
      const x =
        chartEntries.length === 1
          ? padLeft + plotWidth / 2
          : padLeft + (idx / (chartEntries.length - 1)) * plotWidth;
      const y = padTop + ((5 - entry.level) / 4) * plotHeight;
      return { x, y, entry };
    });

    const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotWidth,
      plotHeight,
      points,
      polylinePoints,
    };
  }, [chartEntries]);

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Deck 32 Carte &amp; Recovery Log</h2>
            <p className="mono" style={{ opacity: 0.78, marginTop: '0.25rem' }}>
              Companion digitale del mazzo fisico + diario privato post-discussione
            </p>
          </div>
          <div className="row" role="tablist" aria-label="Modalità Deck e Log">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'cards'}
              className={`chip ${mode === 'cards' ? 'chip-active' : ''}`}
              onClick={() => onModeChange('cards')}
            >
              Deck 32 Carte
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'log'}
              className={`chip ${mode === 'log' ? 'chip-active' : ''}`}
              onClick={() => onModeChange('log')}
            >
              Recovery Log (Privato)
            </button>
          </div>
        </div>
      </section>

      {mode === 'cards' ? (
        <div className="stack">
          <section className="panel stack" aria-label="Filtri e ricerca carte">
            <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: '1 1 240px' }}>
                <Search
                  size={16}
                  style={{
                    position: 'absolute',
                    left: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    opacity: 0.6,
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="search"
                  className="input-field"
                  style={{ paddingLeft: '2.25rem', width: '100%' }}
                  placeholder="Cerca per titolo, numero, nota DSP..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Cerca nel deck"
                />
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={handleDrawRandomCard}
              >
                <Shuffle size={16} />
                Pesca carta casuale
              </button>
            </div>

            <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              {CATEGORIES.map((category) => {
                const isActive = selectedCategory === category;
                const isLegendary = category === 'Legendary';
                return (
                  <button
                    key={category}
                    type="button"
                    className={`chip ${isActive ? 'chip-active' : ''}`}
                    onClick={() => setSelectedCategory(category)}
                    style={
                      isLegendary
                        ? {
                            borderColor: isActive ? '#fbbf24' : 'rgba(245, 158, 11, 0.5)',
                            color: '#fbbf24',
                            backgroundColor: isActive
                              ? 'rgba(245, 158, 11, 0.2)'
                              : 'rgba(245, 158, 11, 0.08)',
                          }
                        : undefined
                    }
                  >
                    {isLegendary && <Sparkles size={14} />}
                    {category}
                  </button>
                );
              })}
            </div>

            <div className="mono" style={{ fontSize: '0.82rem', opacity: 0.75 }}>
              {filteredCards.length} / {allCards.length} carte visibili
            </div>
          </section>

          {selectedCard && (
            <section
              className="panel stack"
              role="dialog"
              aria-label={`Dettaglio carta ${selectedCard.title}`}
              style={{
                borderColor:
                  selectedCard.category === 'Legendary'
                    ? '#f59e0b'
                    : 'rgba(34, 211, 238, 0.65)',
                background:
                  selectedCard.category === 'Legendary'
                    ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(15, 23, 42, 0.92))'
                    : 'rgba(15, 23, 42, 0.92)',
              }}
            >
              <div className="panel-header">
                <div className="row" style={{ alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="badge mono">#{selectedCard.number}</span>
                  <span
                    className="badge"
                    style={
                      selectedCard.category === 'Legendary'
                        ? {
                            borderColor: '#f59e0b',
                            color: '#fbbf24',
                            backgroundColor: 'rgba(245, 158, 11, 0.15)',
                          }
                        : undefined
                    }
                  >
                    {selectedCard.category === 'Legendary' && <Sparkles size={13} />}
                    {selectedCard.category}
                  </span>
                  <h3 style={{ margin: 0 }}>{selectedCard.title}</h3>
                </div>

                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={closeCardDetail}
                  aria-label="Chiudi dettaglio carta"
                >
                  <X size={18} />
                </button>
              </div>

              <p style={{ margin: 0, fontStyle: 'italic', fontSize: '1.02rem', opacity: 0.92 }}>
                “{selectedCard.tagline}”
              </p>

              <div className="stack" style={{ gap: '0.4rem' }}>
                <strong style={{ fontSize: '0.9rem', opacity: 0.8 }}>Istruzione</strong>
                <p style={{ margin: 0, lineHeight: 1.55 }}>{selectedCard.instruction}</p>
              </div>

              <div className="stack" style={{ gap: '0.35rem' }}>
                <strong className="mono" style={{ fontSize: '0.82rem', color: '#22d3ee' }}>
                  Nota DSP
                </strong>
                <p className="mono" style={{ margin: 0, fontSize: '0.86rem', opacity: 0.9, lineHeight: 1.45 }}>
                  {selectedCard.dspNote}
                </p>
              </div>

              <div className="row" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
                {audio.playing ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={audio.stop}
                  >
                    <Square size={15} />
                    Ferma audio
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleListenCard(selectedCard)}
                  >
                    <Volume2 size={16} />
                    Ascolta via TTS
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCopyQrLink(selectedCard)}
                >
                  {copiedSlug === selectedCard.qrSlug ? (
                    <>
                      <Check size={16} />
                      Link QR copiato
                    </>
                  ) : (
                    <>
                      <Copy size={16} />
                      Copia link QR (?view=cards&amp;card={selectedCard.qrSlug})
                    </>
                  )}
                </button>
              </div>
            </section>
          )}

          {filteredCards.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: 0 }}>
                Nessuna carta trovata per i filtri attuali. Prova a pulire la ricerca.
              </p>
            </div>
          ) : (
            <div className="card-grid">
              {filteredCards.map((card) => {
                const isLegendary = card.category === 'Legendary';
                const isSelected = selectedCard?.id === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => openCardDetail(card)}
                    className="panel stack"
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      gap: '0.55rem',
                      borderColor: isSelected
                        ? '#22d3ee'
                        : isLegendary
                          ? 'rgba(245, 158, 11, 0.65)'
                          : undefined,
                      background: isLegendary
                        ? 'linear-gradient(155deg, rgba(245, 158, 11, 0.12), rgba(15, 23, 42, 0.72))'
                        : undefined,
                      boxShadow: isLegendary
                        ? '0 0 0 1px rgba(245, 158, 11, 0.2)'
                        : undefined,
                    }}
                  >
                    <div
                      className="row"
                      style={{ justifyContent: 'space-between', alignItems: 'center' }}
                    >
                      <span className="badge mono">#{card.number}</span>
                      <span
                        className="badge"
                        style={
                          isLegendary
                            ? {
                                borderColor: '#f59e0b',
                                color: '#fbbf24',
                                backgroundColor: 'rgba(245, 158, 11, 0.16)',
                              }
                            : undefined
                        }
                      >
                        {isLegendary && <Sparkles size={12} />}
                        {card.category}
                      </span>
                    </div>
                    <strong style={{ fontSize: '1.05rem', color: isLegendary ? '#fde68a' : undefined }}>
                      {card.title}
                    </strong>
                    <p style={{ margin: 0, fontSize: '0.88rem', opacity: 0.85, lineHeight: 1.4 }}>
                      {card.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="stack">
          <section
            className="panel"
            style={{
              borderColor: 'rgba(16, 185, 129, 0.45)',
              background: 'rgba(16, 185, 129, 0.08)',
            }}
          >
            <div className="row" style={{ alignItems: 'center', gap: '0.75rem' }}>
              <Lock size={18} style={{ color: '#34d399', flexShrink: 0 }} />
              <p style={{ margin: 0, fontSize: '0.92rem' }}>
                <strong>Privacy garantita:</strong> Solo su questo dispositivo (
                <span className="mono">localStorage</span>). Nessun invio esterno,
                nessuna condivisione.
              </p>
            </div>
          </section>

          <section className="panel stack" aria-label="Nuova annotazione post-discussione">
            <h3 style={{ margin: 0 }}>Nuova riflessione post-discussione</h3>
            <form className="stack" onSubmit={handleSaveEntry}>
              <div className="stack" style={{ gap: '0.45rem' }}>
                <span style={{ fontSize: '0.9rem', opacity: 0.85 }}>
                  Livello percepito (1 = calmo, 5 = hard limiter)
                </span>
                <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  {LEVEL_OPTIONS.map((opt) => {
                    const active = formLevel === opt.level;
                    return (
                      <button
                        key={opt.level}
                        type="button"
                        onClick={() => setFormLevel(opt.level)}
                        className={`chip ${active ? 'chip-active' : ''}`}
                        style={{
                          borderColor: active ? opt.color : 'rgba(148, 163, 184, 0.35)',
                          backgroundColor: active ? `${opt.color}29` : undefined,
                          color: active ? opt.color : undefined,
                          fontWeight: active ? 700 : 500,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="stack" style={{ gap: '0.45rem' }}>
                <span style={{ fontSize: '0.9rem', opacity: 0.85 }}>
                  Trigger rilevati
                </span>
                <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  {TRIGGER_TAGS.map((tag) => {
                    const selected = formTriggers.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        className={`chip ${selected ? 'chip-active' : ''}`}
                        onClick={() => toggleTriggerTag(tag)}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid-2">
                <label className="stack" style={{ gap: '0.35rem' }}>
                  <span style={{ fontSize: '0.9rem', opacity: 0.85 }}>
                    Cosa ha funzionato
                  </span>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Es. Pausa di 3 secondi prima di rispondere"
                    value={whatWorked}
                    onChange={(e) => setWhatWorked(e.target.value)}
                  />
                </label>

                <label className="stack" style={{ gap: '0.35rem' }}>
                  <span style={{ fontSize: '0.9rem', opacity: 0.85 }}>
                    Passo incrementale
                  </span>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Es. Proporre canary da 48h invece di refactor totale"
                    value={incrementalStep}
                    onChange={(e) => setIncrementalStep(e.target.value)}
                  />
                </label>
              </div>

              <label className="stack" style={{ gap: '0.35rem' }}>
                <span style={{ fontSize: '0.9rem', opacity: 0.85 }}>Nota libera</span>
                <textarea
                  rows={2}
                  className="input-field"
                  placeholder="Osservazioni rapide sul contesto o sul tuo headroom..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>

              <div className="row">
                <button type="submit" className="btn btn-primary">
                  <Plus size={16} />
                  Salva nel Recovery Log
                </button>
              </div>
            </form>
          </section>

          <section className="panel stack" aria-label="Andamento e metriche Recovery Log">
            <div className="panel-header">
              <div>
                <h3 style={{ margin: 0 }}>Andamento ultimi 14 episodi</h3>
                <p className="mono" style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', opacity: 0.75 }}>
                  Scala percepita 1..5 nel tempo
                </p>
              </div>
              <div className="row" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
                <span className="badge mono">
                  Media ultimi 7: {last7Avg !== null ? last7Avg.toFixed(1) : '—'}
                </span>
                <span className="badge mono">
                  Totale riflessioni: {entries.length}
                </span>
              </div>
            </div>

            {chartEntries.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: 0 }}>
                  Nessuna annotazione registrata finora. Salva la prima riflessione per
                  visualizzare il grafico di tendenza.
                </p>
              </div>
            ) : (
              <div style={{ width: '100%', overflowX: 'auto' }}>
                <svg
                  viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                  role="img"
                  aria-label="Grafico andamento livello percepito ultime 14 annotazioni"
                  style={{ width: '100%', height: 'auto', minWidth: '320px', display: 'block' }}
                >
                  {[1, 2, 3, 4, 5].map((lvl) => {
                    const y =
                      chartGeometry.padTop +
                      ((5 - lvl) / 4) * chartGeometry.plotHeight;
                    return (
                      <g key={lvl}>
                        <line
                          x1={chartGeometry.padLeft}
                          y1={y}
                          x2={chartGeometry.width - chartGeometry.padRight}
                          y2={y}
                          stroke="rgba(148, 163, 184, 0.2)"
                          strokeDasharray="4 4"
                        />
                        <text
                          x={chartGeometry.padLeft - 10}
                          y={y + 4}
                          textAnchor="end"
                          fill="#94a3b8"
                          fontSize="11"
                          fontFamily="monospace"
                        >
                          L{lvl}
                        </text>
                      </g>
                    );
                  })}

                  {chartGeometry.points.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={chartGeometry.polylinePoints}
                    />
                  )}

                  {chartGeometry.points.map(({ x, y, entry }, index) => {
                    const color = LEVEL_COLOR_MAP[entry.level];
                    const showLabel =
                      chartGeometry.points.length <= 7 ||
                      index === 0 ||
                      index === chartGeometry.points.length - 1 ||
                      index % 2 === 0;
                    return (
                      <g key={entry.id}>
                        <circle
                          cx={x}
                          cy={y}
                          r={6}
                          fill={color}
                          stroke="#0b1016"
                          strokeWidth="2"
                        >
                          <title>
                            {`${formatDateTime(entry.timestampIso)} — Livello ${entry.level}`}
                          </title>
                        </circle>
                        {showLabel && (
                          <text
                            x={x}
                            y={chartGeometry.height - 8}
                            textAnchor="middle"
                            fill="#94a3b8"
                            fontSize="10"
                            fontFamily="monospace"
                          >
                            {formatShortDate(entry.timestampIso)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportJson}
                disabled={entries.length === 0}
              >
                <Download size={16} />
                Esporta JSON locale
              </button>

              {entries.length > 0 &&
                (!confirmClear ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setConfirmClear(true)}
                  >
                    <Trash2 size={16} />
                    Svuota log
                  </button>
                ) : (
                  <div className="row" style={{ gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={handleClearLog}
                    >
                      Conferma svuotamento
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setConfirmClear(false)}
                    >
                      Annulla
                    </button>
                  </div>
                ))}
            </div>
          </section>

          <section className="panel stack" aria-label="Elenco cronologico Recovery Log">
            <h3 style={{ margin: 0 }}>Cronologia riflessioni</h3>
            {entries.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: 0 }}>Nessuna voce nel Recovery Log.</p>
              </div>
            ) : (
              <div className="stack">
                {entries.map((entry) => (
                  <article
                    key={entry.id}
                    className="panel stack"
                    style={{
                      gap: '0.5rem',
                      borderColor: `${LEVEL_COLOR_MAP[entry.level]}55`,
                    }}
                  >
                    <div
                      className="row"
                      style={{ justifyContent: 'space-between', alignItems: 'center' }}
                    >
                      <div className="row" style={{ alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span
                          className="badge mono"
                          style={{
                            borderColor: LEVEL_COLOR_MAP[entry.level],
                            color: LEVEL_COLOR_MAP[entry.level],
                          }}
                        >
                          L{entry.level}
                        </span>
                        <span className="mono" style={{ fontSize: '0.82rem', opacity: 0.78 }}>
                          {formatDateTime(entry.timestampIso)}
                        </span>
                        {entry.triggers.map((trigger) => (
                          <span key={trigger} className="badge">
                            {trigger}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => handleDeleteEntry(entry.id)}
                        aria-label="Elimina annotazione"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    {entry.whatWorked && (
                      <p style={{ margin: 0, fontSize: '0.92rem' }}>
                        <strong>Cosa ha funzionato:</strong> {entry.whatWorked}
                      </p>
                    )}
                    {entry.incrementalStep && (
                      <p style={{ margin: 0, fontSize: '0.92rem' }}>
                        <strong>Passo incrementale:</strong> {entry.incrementalStep}
                      </p>
                    )}
                    {entry.note && (
                      <p style={{ margin: 0, fontSize: '0.9rem', opacity: 0.86 }}>
                        {entry.note}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
