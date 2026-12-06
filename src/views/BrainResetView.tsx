import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ChevronRight, Cpu, Orbit, Radio, Sparkles, Terminal } from 'lucide-react';
import { GargantuaLabGame } from '../games/GargantuaLabGame';
import { BugInvadersGame } from '../games/code/BugInvadersGame';
import { PromptArkanoidGame } from '../games/code/PromptArkanoidGame';
import { AsrcSurferGame } from '../games/dsp/AsrcSurferGame';
import { BeamformerDefenderGame } from '../games/dsp/BeamformerDefenderGame';
import { NotchHunterGame } from '../games/dsp/NotchHunterGame';
import { PhaseLockGame } from '../games/dsp/PhaseLockGame';
import { HexCalmGame } from '../games/hw/HexCalmGame';
import { MemoryStackGame } from '../games/hw/MemoryStackGame';
import { OscilloscopeFlappyGame } from '../games/hw/OscilloscopeFlappyGame';
import { PcbDashGame } from '../games/hw/PcbDashGame';

export interface BrainResetViewProps {
  initialGameId?: string;
  onGameChange?: (gameId?: string) => void;
}

type CategoryFilter = 'all' | 'dsp' | 'hw' | 'code';
type GameCategory = 'dsp' | 'hw' | 'code' | 'flagship';

type GameId =
  | 'gargantua'
  | 'phase-lock'
  | 'notch-hunter'
  | 'asrc-surfer'
  | 'beamformer-defender'
  | 'hex-calm'
  | 'pcb-dash'
  | 'memory-stack'
  | 'osc-flappy'
  | 'bug-invaders'
  | 'prompt-arkanoid';

interface GameCatalogItem {
  id: Exclude<GameId, 'gargantua'>;
  title: string;
  category: Exclude<GameCategory, 'flagship'>;
  categoryLabel: string;
  description: string;
}

const ARCADE_GAMES: readonly GameCatalogItem[] = [
  {
    id: 'phase-lock',
    title: 'Phase Lock',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Riallinea fase, guadagno e bias su oscilloscopio',
  },
  {
    id: 'notch-hunter',
    title: 'Notch Hunter',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Trova ed elimina il ronzio su spettro FFT',
  },
  {
    id: 'asrc-surfer',
    title: 'ASRC Buffer Surfer',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Surfa il FIFO con Stimatore Drift e LOCK col joypad',
  },
  {
    id: 'beamformer-defender',
    title: 'Beamformer Defender',
    category: 'dsp',
    categoryLabel: 'DSP/Audio',
    description: 'Ruota il lobo polare a 360°: cattura VOX e annulla EMI',
  },
  {
    id: 'hex-calm',
    title: 'HexCalm 8-Bit',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Raggiungi 0xBD, 0xCA, 0xA1, 0x42 via bitwise',
  },
  {
    id: 'pcb-dash',
    title: 'PCB Trace Dash',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Guida l’impulso clock su PCB tra R_s, C_dec ed EMI',
  },
  {
    id: 'memory-stack',
    title: 'Memory Stack',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Allinea blocchi SRAM/DMA su bus 8-bit senza overflow',
  },
  {
    id: 'osc-flappy',
    title: 'Oscilloscope Flappy',
    category: 'hw',
    categoryLabel: 'HW/FPGA',
    description: 'Pilota il trigger CRT tra spike EMI e soglie di tensione',
  },
  {
    id: 'bug-invaders',
    title: 'Bug Invaders',
    category: 'code',
    categoryLabel: 'Code/AI',
    description: '5 livelli: NullPtr, RaceCond, MemLeak, Heisenbug & Monolith',
  },
  {
    id: 'prompt-arkanoid',
    title: 'Prompt Arkanoid',
    category: 'code',
    categoryLabel: 'Code/AI',
    description: '5 schemi neon con RAG, Multi-Agent, Laser & Fine-Tune',
  },
];

const VALID_GAME_IDS = new Set<string>(['gargantua', ...ARCADE_GAMES.map((g) => g.id)]);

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
    case 'notch-hunter':
      return <NotchHunterGame />;
    case 'asrc-surfer':
      return <AsrcSurferGame />;
    case 'beamformer-defender':
      return <BeamformerDefenderGame />;
    case 'hex-calm':
      return <HexCalmGame />;
    case 'pcb-dash':
      return <PcbDashGame />;
    case 'memory-stack':
      return <MemoryStackGame />;
    case 'osc-flappy':
      return <OscilloscopeFlappyGame />;
    case 'bug-invaders':
      return <BugInvadersGame />;
    case 'prompt-arkanoid':
      return <PromptArkanoidGame />;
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
      return ARCADE_GAMES;
    }
    return ARCADE_GAMES.filter((g) => g.category === filter);
  }, [filter]);

  const activeMeta = useMemo(() => {
    if (!activeGame) {
      return null;
    }
    if (activeGame === 'gargantua') {
      return {
        title: 'GARGANTUA: No Time for Hollywood',
        category: 'flagship' as GameCategory,
        categoryLabel: 'FLAGSHIP · 4 GIOCHI INTERSTELLAR',
      };
    }
    const found = ARCADE_GAMES.find((g) => g.id === activeGame);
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
            <h2 className="panel-title">Brain Reset · 11 Giochi Arcade & Lab</h2>
            <p className="panel-subtitle">
              1 Flagship Interstellar + 10 Arcade su DSP audio, HW/FPGA e Code/AI
            </p>
          </div>
          <span className="badge badge-cyan">
            <Sparkles size={14} />
            <span>Touch + Joypad</span>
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
              <span>FLAGSHIP · 4 GIOCHI INTERSTELLAR</span>
            </span>
            <ChevronRight size={18} style={{ color: 'var(--accent)' }} />
          </div>
          <div>
            <div style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--text)' }}>
              GARGANTUA: No Time for Hollywood
            </div>
            <div className="muted" style={{ fontSize: '0.84rem', marginTop: 2 }}>
              Cockpit Docking, Miller Escape, Mann Turret &amp; Black Hole Slingshot
            </div>
          </div>
        </button>

        {/* Category Filters */}
        <div className="row" role="tablist" aria-label="Filtra giochi per categoria">
          {(
            [
              { id: 'all', label: 'Tutti (10)' },
              { id: 'dsp', label: 'DSP (4)' },
              { id: 'hw', label: 'HW/FPGA (4)' },
              { id: 'code', label: 'Code/AI (2)' },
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

        {/* 2-Column Symmetric Arcade Grid (2x5) */}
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
