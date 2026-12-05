import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Snowflake } from 'lucide-react';
import { AudioBar } from '../components/AudioBar';
import { LEVEL_META, LevelBadge } from '../components/LevelBadge';
import calmPhrasesRaw from '../data/calmPhrases.json';
import { useAudioCue } from '../hooks/useAudioCue';
import type { AppRoute, CalmContextTag, CalmPhrase, EscalationLevel } from '../types';
import { pickWithoutRecentRepeat } from '../utils/antiRepeat';

export interface EmergencyCalmViewProps {
  initialLevel?: EscalationLevel;
  onLevelChange?: (level: EscalationLevel) => void;
  onNavigate: (route: AppRoute) => void;
}

const calmPhrases = calmPhrasesRaw as CalmPhrase[];

type TagFilter = 'all' | CalmContextTag;

const TAG_OPTIONS: ReadonlyArray<{ id: TagFilter; label: string }> = [
  { id: 'all', label: 'Tutti' },
  { id: 'management', label: 'Management' },
  { id: 'smart-working', label: 'Smart Working' },
  { id: 'code-debate', label: 'Code/Spec' },
  { id: 'ai-hype', label: 'AI Over-hype' },
];

const LEVELS: readonly EscalationLevel[] = [1, 2, 3, 4, 5];

function pickPhraseFor(level: EscalationLevel, tag: TagFilter): CalmPhrase | null {
  const byLevel = calmPhrases.filter((phrase) => phrase.level === level);
  const byTag =
    tag === 'all' ? byLevel : byLevel.filter((phrase) => phrase.tags.includes(tag));
  const pool = byTag.length > 0 ? byTag : byLevel;
  return pickWithoutRecentRepeat(pool, `calm-l${level}-${tag}`);
}

export function EmergencyCalmView({
  initialLevel = 3,
  onLevelChange,
  onNavigate,
}: EmergencyCalmViewProps) {
  const [level, setLevel] = useState<EscalationLevel>(initialLevel);
  const [tagFilter, setTagFilter] = useState<TagFilter>('all');
  const [currentPhrase, setCurrentPhrase] = useState<CalmPhrase | null>(() =>
    pickPhraseFor(initialLevel, 'all'),
  );

  const { playing, source, play, stop } = useAudioCue();

  useEffect(() => {
    if (initialLevel !== undefined && initialLevel !== level) {
      stop();
      setLevel(initialLevel);
      setCurrentPhrase(pickPhraseFor(initialLevel, tagFilter));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLevel]);

  const matchingCount = useMemo(() => {
    const byLevel = calmPhrases.filter((p) => p.level === level);
    if (tagFilter === 'all') {
      return byLevel.length;
    }
    return byLevel.filter((p) => p.tags.includes(tagFilter)).length;
  }, [level, tagFilter]);

  const handleSelectLevel = (nextLevel: EscalationLevel) => {
    stop();
    setLevel(nextLevel);
    setCurrentPhrase(pickPhraseFor(nextLevel, tagFilter));
    onLevelChange?.(nextLevel);
  };

  const handleSelectTag = (nextTag: TagFilter) => {
    stop();
    setTagFilter(nextTag);
    setCurrentPhrase(pickPhraseFor(level, nextTag));
  };

  const handleNextPhrase = useCallback(() => {
    stop();
    setCurrentPhrase(pickPhraseFor(level, tagFilter));
  }, [level, tagFilter, stop]);

  const handlePlay = () => {
    if (!currentPhrase) {
      return;
    }
    void play({
      audioPath: currentPhrase.audioFile,
      fallbackText: currentPhrase.text,
    });
  };

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">Emergency Calm</h2>
            <p className="panel-subtitle">
              De-escalation rapida per livello di saturazione e contesto
            </p>
          </div>
          <LevelBadge level={level} />
        </div>

        <div className="level-selector" role="tablist" aria-label="Livello di escalation">
          {LEVELS.map((lvl) => {
            const meta = LEVEL_META[lvl];
            const isSelected = lvl === level;
            return (
              <button
                key={lvl}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className="level-tab"
                onClick={() => handleSelectLevel(lvl)}
                style={{
                  borderColor: isSelected ? meta.colorVar : undefined,
                  backgroundColor: isSelected ? 'rgba(24, 35, 48, 0.95)' : undefined,
                  color: isSelected ? meta.colorVar : undefined,
                  boxShadow: isSelected ? `inset 0 0 0 1px ${meta.colorVar}` : undefined,
                }}
              >
                <span className="mono">{meta.shortLabel}</span>
                <span style={{ fontSize: '0.68rem', opacity: 0.9 }}>{meta.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        <div className="row" role="group" aria-label="Filtro contesto">
          {TAG_OPTIONS.map((tag) => (
            <button
              key={tag.id}
              type="button"
              className={tagFilter === tag.id ? 'chip chip-active' : 'chip'}
              onClick={() => handleSelectTag(tag.id)}
              aria-pressed={tagFilter === tag.id}
            >
              {tag.label}
            </button>
          ))}
        </div>

        {currentPhrase ? (
          <div className="phrase-hero">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="row">
                {currentPhrase.tags.map((t) => (
                  <span key={t} className="badge mono">
                    #{t}
                  </span>
                ))}
              </div>
              <span className="mono muted" style={{ fontSize: '0.76rem' }}>
                {matchingCount} frasi nel filtro
              </span>
            </div>

            <p className="phrase-text">{currentPhrase.text}</p>

            <div className="action-hint-box">
              <strong>Azione immediata:</strong> {currentPhrase.actionHint}
            </div>
          </div>
        ) : (
          <div className="empty-state">
            Nessuna frase trovata per questa combinazione.
          </div>
        )}

        <AudioBar
          playing={playing}
          source={source}
          onPlay={handlePlay}
          onStop={stop}
          label="Ascolta frase"
        />

        <div className="row-between">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleNextPhrase}
          >
            <RefreshCw size={16} />
            <span>Altra frase</span>
          </button>

          {level >= 4 && (
            <button
              type="button"
              className="btn btn-amber"
              onClick={() => onNavigate({ view: 'zen', session: 'emergency-cooling' })}
            >
              <Snowflake size={16} />
              <span>Emergency Cooling (2m)</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
