import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Circle,
  CircleCheck,
  Flame,
  Power,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Volume2,
  Wind,
} from 'lucide-react';
import { AudioBar } from '../components/AudioBar';
import cardsJson from '../data/cards.json';
import meetingPrepJson from '../data/meetingPrep.json';
import { useAudioCue } from '../hooks/useAudioCue';
import type {
  AppRoute,
  AssistedQuickAction,
  DeckCard,
  EscalationLevel,
  MeetingPrepData,
} from '../types';
import { pickWithoutRecentRepeat } from '../utils/antiRepeat';
import { safeGetJson, safeSetJson } from '../utils/storage';

export interface MeetingAssistedViewProps {
  mode: 'prep' | 'assisted';
  onModeChange: (mode: 'prep' | 'assisted') => void;
  onNavigate: (route: AppRoute) => void;
}

const MEETING_PREP_STORAGE_KEY = 'meeting-prep-checked';
const ASSISTED_OPT_IN_STORAGE_KEY = 'assisted-opt-in';
const ASSISTED_CARD_BUCKET = 'assisted-intervention-cards';

const meetingPrepData = meetingPrepJson as MeetingPrepData;
const allCards = cardsJson as DeckCard[];

const LEVEL_ACCENT: Record<EscalationLevel, string> = {
  1: '#10b981',
  2: '#22d3ee',
  3: '#f59e0b',
  4: '#f97316',
  5: '#ef4444',
};

export function MeetingAssistedView({
  mode,
  onModeChange,
  onNavigate,
}: MeetingAssistedViewProps) {
  const audio = useAudioCue();
  const stopAudio = audio.stop;

  useEffect(() => () => stopAudio(), [stopAudio]);

  const [checkedIds, setCheckedIds] = useState<string[]>(() => {
    const stored = safeGetJson<string[]>(MEETING_PREP_STORAGE_KEY, []);
    const validIds = new Set(meetingPrepData.checklist.map((item) => item.id));
    return Array.isArray(stored) ? stored.filter((id) => validIds.has(id)) : [];
  });

  const [assistedOptIn, setAssistedOptIn] = useState<boolean>(() =>
    safeGetJson<boolean>(ASSISTED_OPT_IN_STORAGE_KEY, false),
  );

  const [lastAction, setLastAction] = useState<AssistedQuickAction | null>(null);
  const [drawnCard, setDrawnCard] = useState<DeckCard | null>(null);

  const assistedInterventionCards = useMemo(
    () =>
      allCards.filter(
        (card) => card.category === 'Assisted' || card.category === 'Intervention',
      ),
    [],
  );

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const totalChecklist = meetingPrepData.checklist.length;
  const completedCount = checkedIds.length;
  const isPrepComplete = totalChecklist > 0 && completedCount === totalChecklist;

  const toggleChecklistItem = useCallback((itemId: string) => {
    setCheckedIds((prev) => {
      const exists = prev.includes(itemId);
      const next = exists ? prev.filter((id) => id !== itemId) : [...prev, itemId];
      safeSetJson(MEETING_PREP_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const resetChecklist = useCallback(() => {
    setCheckedIds([]);
    safeSetJson(MEETING_PREP_STORAGE_KEY, []);
  }, []);

  const handleToggleOptIn = useCallback(
    (enabled: boolean) => {
      setAssistedOptIn(enabled);
      safeSetJson(ASSISTED_OPT_IN_STORAGE_KEY, enabled);
      if (!enabled) {
        audio.stop();
        setLastAction(null);
      }
    },
    [audio],
  );

  const handlePlayAction = useCallback(
    (action: AssistedQuickAction) => {
      setLastAction(action);
      void audio.play({
        audioPath: action.audioFile,
        fallbackText: action.text,
      });
    },
    [audio],
  );

  const handleReplayOrFirstAction = useCallback(() => {
    const target = lastAction ?? meetingPrepData.assistedActions[0];
    if (target) {
      handlePlayAction(target);
    }
  }, [handlePlayAction, lastAction]);

  const handleDrawAssistedCard = useCallback(() => {
    const picked = pickWithoutRecentRepeat(
      assistedInterventionCards,
      ASSISTED_CARD_BUCKET,
    );
    if (picked) {
      setDrawnCard(picked);
    }
  }, [assistedInterventionCards]);

  const handleListenCard = useCallback(
    (card: DeckCard) => {
      void audio.play({
        fallbackText: `${card.title}. ${card.instruction}`,
      });
    },
    [audio],
  );

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Meeting Prep &amp; Assisted Mode</h2>
            <p className="mono" style={{ opacity: 0.78, marginTop: '0.25rem' }}>
              Taratura pre-riunione e supporto condiviso volontario (zero giudizio)
            </p>
          </div>
          <div className="row" role="tablist" aria-label="Modalità Meeting e Assisted">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'prep'}
              className={`chip ${mode === 'prep' ? 'chip-active' : ''}`}
              onClick={() => onModeChange('prep')}
            >
              Meeting Prep
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'assisted'}
              className={`chip ${mode === 'assisted' ? 'chip-active' : ''}`}
              onClick={() => onModeChange('assisted')}
            >
              Assisted Mode (Opt-In)
            </button>
          </div>
        </div>
      </section>

      {mode === 'prep' ? (
        <section className="panel stack" aria-label="Checklist pre-riunione">
          <div className="panel-header">
            <div className="row" style={{ alignItems: 'center', gap: '0.75rem' }}>
              <span className="badge mono">
                {completedCount}/{totalChecklist} completati
              </span>
              {isPrepComplete ? (
                <span
                  className="badge mono"
                  style={{
                    borderColor: '#10b981',
                    color: '#34d399',
                    backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  }}
                >
                  Ready for Sync — Headroom Nominal
                </span>
              ) : (
                <span className="mono" style={{ opacity: 0.75, fontSize: '0.85rem' }}>
                  Pre-flight check prima di aprire il microfono
                </span>
              )}
            </div>

            <div className="row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  onNavigate({ view: 'zen', session: 'management-meeting-prep' })
                }
              >
                <Wind size={16} />
                Meditazione Meeting Prep (2m)
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={resetChecklist}
                disabled={completedCount === 0}
              >
                <RotateCcw size={16} />
                Reset rapido
              </button>
            </div>
          </div>

          <div className="stack">
            {meetingPrepData.checklist.map((item) => {
              const checked = checkedSet.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleChecklistItem(item.id)}
                  aria-pressed={checked}
                  className="panel"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderColor: checked ? 'rgba(16, 185, 129, 0.5)' : undefined,
                    background: checked
                      ? 'rgba(16, 185, 129, 0.08)'
                      : undefined,
                    transition: 'border-color 160ms ease, background 160ms ease',
                  }}
                >
                  <div className="row" style={{ alignItems: 'flex-start', gap: '0.85rem' }}>
                    <span
                      style={{
                        color: checked ? '#34d399' : '#64748b',
                        marginTop: '0.15rem',
                        flexShrink: 0,
                      }}
                    >
                      {checked ? <CircleCheck size={22} /> : <Circle size={22} />}
                    </span>
                    <div className="stack" style={{ gap: '0.35rem', flex: 1 }}>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <strong
                          style={{
                            textDecoration: checked ? 'line-through' : 'none',
                            opacity: checked ? 0.8 : 1,
                          }}
                        >
                          {item.title}
                        </strong>
                      </div>
                      <p style={{ margin: 0, opacity: 0.88, lineHeight: 1.45 }}>
                        {item.detail}
                      </p>
                      <p
                        className="mono"
                        style={{
                          margin: 0,
                          fontSize: '0.82rem',
                          color: '#22d3ee',
                          opacity: 0.9,
                        }}
                      >
                        DSP: {item.dspMetaphor}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="panel stack" aria-label="Assisted Mode Opt-In">
          <div
            className="panel"
            style={{
              borderColor: assistedOptIn
                ? 'rgba(34, 211, 238, 0.45)'
                : 'rgba(245, 158, 11, 0.45)',
              background: assistedOptIn
                ? 'rgba(34, 211, 238, 0.06)'
                : 'rgba(245, 158, 11, 0.06)',
            }}
          >
            <div className="row" style={{ alignItems: 'flex-start', gap: '0.85rem' }}>
              <ShieldCheck
                size={22}
                style={{
                  color: assistedOptIn ? '#22d3ee' : '#f59e0b',
                  flexShrink: 0,
                  marginTop: '0.15rem',
                }}
              />
              <div className="stack" style={{ gap: '0.5rem', flex: 1 }}>
                <strong>Patto d&apos;uso — Assisted Mode (Opt-In)</strong>
                <p style={{ margin: 0, lineHeight: 1.5 }}>
                  Modalità attivata volontariamente da Andrea. È uno strumento leggero di
                  supporto condiviso, mai un arbitro punitivo o un punteggio.
                </p>
                <label
                  className="row"
                  style={{
                    alignItems: 'center',
                    gap: '0.6rem',
                    cursor: 'pointer',
                    marginTop: '0.25rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={assistedOptIn}
                    onChange={(e) => handleToggleOptIn(e.target.checked)}
                    style={{ width: '1.15rem', height: '1.15rem', accentColor: '#22d3ee' }}
                  />
                  <span>
                    {assistedOptIn
                      ? 'Consenso Opt-In attivo: pannello sbloccato'
                      : 'Attiva volontariamente la Modalità Assistita'}
                  </span>
                </label>
              </div>
            </div>
          </div>

          {!assistedOptIn ? (
            <div className="empty-state">
              <p style={{ margin: 0 }}>
                Spunta il consenso Opt-In qui sopra per aprire i pulsanti rapidi di
                supporto condiviso durante una call.
              </p>
            </div>
          ) : (
            <div className="stack">
              <AudioBar
                playing={audio.playing}
                source={audio.source}
                onPlay={handleReplayOrFirstAction}
                onStop={audio.stop}
                label={lastAction ? `Riascolta: ${lastAction.label}` : 'Ascolta cue'}
              />

              {lastAction && (
                <div
                  className="panel"
                  style={{
                    borderColor: LEVEL_ACCENT[lastAction.level],
                    background: 'rgba(15, 23, 42, 0.7)',
                  }}
                >
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="badge mono">
                      Cue attivo · L{lastAction.level}
                    </span>
                    <span className="mono" style={{ fontSize: '0.8rem', opacity: 0.75 }}>
                      {lastAction.label}
                    </span>
                  </div>
                  <p style={{ margin: '0.6rem 0 0', fontSize: '1.05rem', lineHeight: 1.5 }}>
                    “{lastAction.text}”
                  </p>
                </div>
              )}

              <div className="grid-2">
                {meetingPrepData.assistedActions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    className="panel"
                    onClick={() => handlePlayAction(action)}
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      minHeight: '5.5rem',
                      borderColor:
                        lastAction?.id === action.id
                          ? LEVEL_ACCENT[action.level]
                          : undefined,
                    }}
                  >
                    <div
                      className="row"
                      style={{
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '0.4rem',
                      }}
                    >
                      <strong style={{ fontSize: '1rem' }}>{action.label}</strong>
                      <span
                        className="badge mono"
                        style={{ borderColor: LEVEL_ACCENT[action.level] }}
                      >
                        <Volume2 size={14} /> L{action.level}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.88rem', opacity: 0.85, lineHeight: 1.4 }}>
                      {action.description}
                    </p>
                  </button>
                ))}
              </div>

              <div className="row" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleDrawAssistedCard}
                >
                  <Shuffle size={16} />
                  Pesca carta Assisted / Intervention
                </button>

                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() =>
                    onNavigate({ view: 'zen', session: 'emergency-cooling' })
                  }
                >
                  <Flame size={16} />
                  Avvia Emergency Cooling (2m)
                </button>

                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleToggleOptIn(false)}
                >
                  <Power size={16} />
                  Disattiva Modalità Assistita
                </button>
              </div>

              {drawnCard && (
                <article
                  className="panel stack"
                  style={{ borderColor: 'rgba(34, 211, 238, 0.4)' }}
                >
                  <div className="panel-header">
                    <div className="row" style={{ alignItems: 'center', gap: '0.5rem' }}>
                      <span className="badge mono">#{drawnCard.number}</span>
                      <span className="badge">{drawnCard.category}</span>
                      <strong>{drawnCard.title}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleListenCard(drawnCard)}
                    >
                      <Volume2 size={16} />
                      Ascolta
                    </button>
                  </div>
                  <p style={{ margin: 0, fontStyle: 'italic', opacity: 0.88 }}>
                    {drawnCard.tagline}
                  </p>
                  <p style={{ margin: 0, lineHeight: 1.5 }}>{drawnCard.instruction}</p>
                  <p className="mono" style={{ margin: 0, fontSize: '0.84rem', color: '#22d3ee' }}>
                    DSP: {drawnCard.dspNote}
                  </p>
                </article>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
