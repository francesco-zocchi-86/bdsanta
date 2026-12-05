import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ChevronRight, Cpu, Orbit, Radio, Sparkles, Terminal } from 'lucide-react';
import { GargantuaLabGame } from '../games/GargantuaLabGame';
import { ContextDenoiserGame } from '../games/code/ContextDenoiserGame';
import { DeadlockUnwindGame } from '../games/code/DeadlockUnwindGame';
import { LlmTunerGame } from '../games/code/LlmTunerGame';
import { AsrcDriftGame } from '../games/dsp/AsrcDriftGame';
import { BeamformerGame } from '../games/dsp/BeamformerGame';
import { NotchHunterGame } from '../games/dsp/NotchHunterGame';
import { PhaseLockGame } from '../games/dsp/PhaseLockGame';
import { PoleZeroGame } from '../games/dsp/PoleZeroGame';
import { FpgaTimingGame } from '../games/hw/FpgaTimingGame';
import { HexCalmGame } from '../games/hw/HexCalmGame';
import { RtosSchedulerGame } from '../games/hw/RtosSchedulerGame';
import { SignalIntegrityGame } from '../games/hw/SignalIntegrityGame';

export interface BrainResetViewProps {
  initialGameId?: string;
  onGameChange?: (gameId?: string) => void;
}

type CategoryFilter = 'all' | 'dsp' | 'hw' | 'code';
type GameCategory = 'dsp' | 'hw' | 'code' | 'flagship';

type GameId =
  | 'gargantua'
  | 'phase-lock'
  | 'asrc-drift'
  | 'notch-hunter'
  | 'pole-zero'
  | 'beamformer'
  | 'hex-calm'
  | 'rtos-scheduler'
  | 'fpga-timing'
  | 'signal-integrity'
  | 'deadlock-unwind'
  | 'context-denoiser'
  | 'llm-tuner';

interface GameCatalogItem {
  id: GameId;
  title: string;
  category: Exclude<GameCategory, 'flagship'>;
  categoryLabel: string;
  description: string;
}

const TECHNICAL_GAMES: readonly GameCatalogItem[] = [
  {
    id: 'phase-lock',
    title: 'Phase Lock',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Riallinea fase, guadagno e bias su oscilloscopio',
  },
  {
    id: 'asrc-drift',
    title: 'ASRC Drift',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Compensa clock ppm per evitare underrun FIFO',
  },
  {
    id: 'notch-hunter',
    title: 'Notch Hunter',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Trova ed elimina il ronzio su spettro FFT',
  },
  {
    id: 'pole-zero',
    title: 'Pole-Zero Garden',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Posiziona poli e zeri nel cerchio unitario',
  },
  {
    id: 'beamformer',
    title: 'Beamformer',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Orienta il lobo polare sull’interlocutore',
  },
  {
    id: 'hex-calm',
    title: 'HexCalm 8-Bit',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Raggiungi 0xBD, 0xCA, 0xA1, 0x42 via bitwise',
  },
  {
    id: 'rtos-scheduler',
    title: 'RTOS Scheduler',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Bilancia buffer DMA e priorità su frame 10ms',
  },
  {
    id: 'fpga-timing',
    title: 'FPGA Timing',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Chiudi WNS Setup & Hold con pipeline RTL',
  },
  {
    id: 'signal-integrity',
    title: 'Signal Integrity',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Smorza ringing RLC PCB con terminazione R_s',
  },
  {
    id: 'deadlock-unwind',
    title: 'Deadlock Unwind',
    category: 'code',
    categoryLabel: 'Code/AI',
    description: 'Sblocca AB-BA, priority inversion e data race',
  },
  {
    id: 'context-denoiser',
    title: 'Context Denoiser',
    category: 'code',
    categoryLabel: 'Code/AI',
    description: 'Dissolvi token di rumore dal context window',
  },
  {
    id: 'llm-tuner',
    title: 'LLM Tuner',
    category: 'code',
    categoryLabel: 'Code/AI',
    description: 'Calibra Temperature & Top-P su softmax live',
  },
];

const VALID_GAME_IDS = new Set<string>(['gargantua', ...TECHNICAL_GAMES.map((g) => g.id)]);

function resolveGameId(raw?: string): GameId | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (VALID_GAME_IDS.has(normalized)) {
    return normalized as GameId;
  }
  return null;
}

function getCategoryBadgeClass(cat: GameCategory): string {
  switch (cat) {
    case 'flagship':
      return 'badge badge-amber';
    case 'dsp':
      return 'badge badge-cyan';
    case 'hw':
      return 'badge badge-success';
    case 'code':
      return 'badge';
  }
}

function renderGameIcon(cat: GameCategory): ReactNode {
  switch (cat) {
    case 'flagship':
      return <Orbit size={14} />;
    case 'dsp':
      return <Radio size={14} />;
    case 'hw':
      return <Cpu size={14} />;
    case 'code':
      return <Terminal size={14} />;
  }
}

function renderGameComponent(gameId: GameId): ReactNode {
  switch (gameId) {
    case 'gargantua':
      return <GargantuaLabGame />;
    case 'phase-lock':
      return <PhaseLockGame />;
    case 'asrc-drift':
      return <AsrcDriftGame />;
    case 'notch-hunter':
      return <NotchHunterGame />;
    case 'pole-zero':
      return <PoleZeroGame />;
    case 'beamformer':
      return <BeamformerGame />;
    case 'hex-calm':
      return <HexCalmGame />;
    case 'rtos-scheduler':
      return <RtosSchedulerGame />;
    case 'fpga-timing':
      return <FpgaTimingGame />;
    case 'signal-integrity':
      return <SignalIntegrityGame />;
    case 'deadlock-unwind':
      return <DeadlockUnwindGame />;
    case 'context-denoiser':
      return <ContextDenoiserGame />;
    case 'llm-tuner':
      return <LlmTunerGame />;
  }
}

export function BrainResetView({ initialGameId, onGameChange }: BrainResetViewProps) {
  const lastInitialRef = useRef<string | undefined>(initialGameId);
  const [activeGame, setActiveGame] = useState<GameId | null>(() =>
    resolveGameId(initialGameId),
  );
  const [filter, setFilter] = useState<CategoryFilter>('all');

  useEffect(() => {
    if (initialGameId !== lastInitialRef.current) {
      lastInitialRef.current = initialGameId;
      setActiveGame(resolveGameId(initialGameId));
    }
  }, [initialGameId]);

  const selectGame = (gameId: GameId | null) => {
    setActiveGame(gameId);
    onGameChange?.(gameId ?? undefined);
  };

  const filteredGames = useMemo(() => {
    if (filter === 'all') {
      return TECHNICAL_GAMES;
    }
    return TECHNICAL_GAMES.filter((g) => g.category === filter);
  }, [filter]);

  const activeMeta = useMemo(() => {
    if (!activeGame) {
      return null;
    }
    if (activeGame === 'gargantua') {
      return {
        title: 'Gargantua Physics Lab',
        category: 'flagship' as GameCategory,
        categoryLabel: 'FLAGSHIP · HARD SCI-FI',
      };
    }
    const found = TECHNICAL_GAMES.find((g) => g.id === activeGame);
    if (!found) {
      return null;
    }
    return {
      title: found.title,
      category: found.category as GameCategory,
      categoryLabel: found.categoryLabel,
    };
  }, [activeGame]);

  if (activeGame && activeMeta) {
    return (
      <div className="stack">
        <div
          className="panel row-between"
          style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)' }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 40, padding: '6px 12px' }}
            onClick={() => selectGame(null)}
          >
            <ArrowLeft size={16} />
            <span>Giochi</span>
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minWidth: 0,
              flexWrap: 'wrap',
              justifyContent: 'flex-end',
            }}
          >
            <strong style={{ fontSize: '0.96rem' }}>{activeMeta.title}</strong>
            <span className={getCategoryBadgeClass(activeMeta.category)}>
              {renderGameIcon(activeMeta.category)}
              <span>{activeMeta.categoryLabel}</span>
            </span>
          </div>
        </div>

        <div className="game-stage">{renderGameComponent(activeGame)}</div>
      </div>
    );
  }

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">Brain Reset · 13 Technical Labs</h2>
            <p className="panel-subtitle">
              Micro-simulazioni calme su fisica, DSP audio, HW/FPGA e software concurrency
            </p>
          </div>
          <span className="badge badge-cyan">
            <Sparkles size={14} />
            <span>Zero timer punitivi</span>
          </span>
        </div>

        {/* Flagship Banner */}
        <button
          type="button"
          className="game-flagship-card"
          onClick={() => selectGame('gargantua')}
        >
          <div className="row-between">
            <span className="badge badge-amber">
              <Orbit size={14} />
              <span>FLAGSHIP · HARD SCI-FI</span>
            </span>
            <ChevronRight size={18} style={{ color: 'var(--accent)' }} />
          </div>
          <div>
            <div style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--text)' }}>
              Gargantua Physics Lab
            </div>
            <div className="muted" style={{ fontSize: '0.84rem', marginTop: 2 }}>
              5 casi Interstellar + 3 Sci-Fi + Orbital Sandbox
            </div>
          </div>
        </button>

        {/* Category Filters */}
        <div className="row" role="tablist" aria-label="Filtra giochi per categoria">
          {(
            [
              { id: 'all', label: 'Tutti (12)' },
              { id: 'dsp', label: 'DSP/Audio (5)' },
              { id: 'hw', label: 'HW/FPGA (4)' },
              { id: 'code', label: 'Code/AI (3)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              className={filter === tab.id ? 'chip chip-active' : 'chip'}
              style={{ minHeight: 40, padding: '6px 12px', fontSize: '0.8rem' }}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 2-Column Technical Grid */}
        <div className="game-grid-2">
          {filteredGames.map((game) => (
            <button
              key={game.id}
              type="button"
              className="game-card"
              onClick={() => selectGame(game.id)}
            >
              <div className="row-between" style={{ gap: 6 }}>
                <span className="game-pill">
                  {renderGameIcon(game.category)}
                  <span>{game.categoryLabel}</span>
                </span>
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    color: 'var(--text)',
                    lineHeight: 1.25,
                  }}
                >
                  {game.title}
                </div>
                <div
                  className="muted"
                  style={{
                    fontSize: '0.75rem',
                    lineHeight: 1.35,
                    marginTop: 4,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {game.description}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
