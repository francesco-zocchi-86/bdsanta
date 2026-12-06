import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Binary,
  CheckCircle2,
  Flame,
  Music,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ChiptuneSynth } from '../../utils/chiptune';

interface HexLevel {
  id: string;
  target: number;
  initial: number;
  label: string;
  subtitle: string;
  hint: string;
}

const HEX_LEVELS: readonly HexLevel[] = [
  {
    id: 'bd',
    target: 0xbd,
    initial: 0x18,
    label: '0xBD · BDsound!',
    subtitle: 'Allinea il registro di boot sulla firma esadecimale storica',
    hint: 'Percorso: ~NOT -> XOR 0x0F -> XOR 0x55',
  },
  {
    id: 'ca',
    target: 0xca,
    initial: 0x60,
    label: '0xCA · Calm',
    subtitle: 'Stabilizza la maschera di stato in modalità silenziosa',
    hint: 'Percorso: >> 1 -> XOR 0x55 -> ROL',
  },
  {
    id: 'a1',
    target: 0xa1,
    initial: 0x7a,
    label: '0xA1 · AI',
    subtitle: 'Calibra il registro di inferenza senza forzature',
    hint: 'Percorso: XOR 0x55 -> << 1 -> ~NOT',
  },
  {
    id: '42',
    target: 0x42,
    initial: 0x8b,
    label: '0x42 · Answer',
    subtitle: 'La risposta fondamentale a 8 bit',
    hint: 'Percorso: XOR 0x55 -> ROL -> ~NOT',
  },
  {
    id: '5a',
    target: 0x5a,
    initial: 0x77,
    label: '0x5A · Sync',
    subtitle: 'Allinea il byte alternato di sincronizzazione clock',
    hint: 'Percorso: XOR 0xF0 -> ROL -> XOR 0x55',
  },
  {
    id: 'ff',
    target: 0xff,
    initial: 0x4b,
    label: '0xFF · FullScale',
    subtitle: 'Porta tutti gli 8 LED al registro massimo 0xFF',
    hint: 'Percorso: XOR 0x55 -> >> 1 -> XOR 0xF0',
  },
];

interface BitOp {
  id: string;
  label: string;
  detail: string;
  tone: 'cyan' | 'amber' | 'green';
  apply: (value: number) => number;
}

const BIT_OPS: readonly BitOp[] = [
  {
    id: 'xor-0f',
    label: 'XOR 0x0F',
    detail: 'Nibble basso',
    tone: 'cyan',
    apply: (v) => (v ^ 0x0f) & 0xff,
  },
  {
    id: 'xor-55',
    label: 'XOR 0x55',
    detail: 'Bit alternati',
    tone: 'cyan',
    apply: (v) => (v ^ 0x55) & 0xff,
  },
  {
    id: 'xor-f0',
    label: 'XOR 0xF0',
    detail: 'Nibble alto',
    tone: 'cyan',
    apply: (v) => (v ^ 0xf0) & 0xff,
  },
  {
    id: 'lshift',
    label: '<< 1',
    detail: 'Shift sinistra',
    tone: 'amber',
    apply: (v) => (v << 1) & 0xff,
  },
  {
    id: 'rshift',
    label: '>> 1',
    detail: 'Shift destra',
    tone: 'amber',
    apply: (v) => (v >> 1) & 0xff,
  },
  {
    id: 'rol',
    label: 'ROL',
    detail: 'Ruota sx 1 bit',
    tone: 'green',
    apply: (v) => ((v << 1) | (v >> 7)) & 0xff,
  },
  {
    id: 'not',
    label: '~NOT',
    detail: 'Inverti tutti',
    tone: 'green',
    apply: (v) => ~v & 0xff,
  },
];

function formatHex(value: number): string {
  return `0x${(value & 0xff).toString(16).toUpperCase().padStart(2, '0')}`;
}

function formatBin(value: number): string {
  const bin = (value & 0xff).toString(2).padStart(8, '0');
  return `${bin.slice(0, 4)} ${bin.slice(4)}`;
}

const BIT_INDICES = [7, 6, 5, 4, 3, 2, 1, 0] as const;

const OP_TONE_BORDER: Record<BitOp['tone'], string> = {
  cyan: 'rgba(34, 211, 238, 0.5)',
  amber: 'rgba(245, 158, 11, 0.5)',
  green: 'rgba(34, 197, 94, 0.5)',
};

const OP_TONE_COLOR: Record<BitOp['tone'], string> = {
  cyan: '#22d3ee',
  amber: '#fbbf24',
  green: '#4ade80',
};

export function HexCalmGame() {
  const [levelIdx, setLevelIdx] = useState<number>(0);
  const level = HEX_LEVELS[levelIdx];

  const [history, setHistory] = useState<number[]>([level.initial]);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [musicOn, setMusicOn] = useState<boolean>(false);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const [streak, setStreak] = useState<number>(0);
  const [solvedIds, setSolvedIds] = useState<ReadonlyArray<string>>([]);

  const synthRef = useRef<ChiptuneSynth | null>(null);

  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    return () => {
      synth.dispose();
      synthRef.current = null;
    };
  }, []);

  const current = history[history.length - 1] ?? level.initial;
  const moves = history.length - 1;
  const isMatched = current === level.target;

  const diffCount = useMemo(() => {
    let diff = (current ^ level.target) & 0xff;
    let count = 0;
    while (diff > 0) {
      count += diff & 1;
      diff >>= 1;
    }
    return count;
  }, [current, level.target]);

  const toggleMusic = () => {
    const synth = synthRef.current;
    if (!synth) return;
    if (musicOn) {
      synth.stopMusic();
      setMusicOn(false);
    } else {
      synth.startMusic('hex-calm');
      setMusicOn(true);
    }
  };

  const selectLevel = (idx: number) => {
    const next = HEX_LEVELS[idx];
    setLevelIdx(idx);
    setHistory([next.initial]);
    setShowHint(false);
    if (sfxOn) {
      synthRef.current?.playBlip(false);
    }
  };

  const applyValue = (nextValue: number, highBlip = false) => {
    const masked = nextValue & 0xff;
    const wasMatched = current === level.target;
    const nowMatched = masked === level.target;

    setHistory((prev) => [...prev, masked]);

    if (!wasMatched && nowMatched) {
      if (sfxOn) {
        synthRef.current?.playWin();
      }
      if (!solvedIds.includes(level.id)) {
        setSolvedIds((prev) => [...prev, level.id]);
        setStreak((prev) => prev + 1);
      }
    } else if (sfxOn) {
      synthRef.current?.playBlip(highBlip);
    }
  };

  const handleToggleBit = (bitIndex: number) => {
    const nextVal = current ^ (1 << bitIndex);
    const bitTurnedOn = ((nextVal >> bitIndex) & 1) === 1;
    applyValue(nextVal, bitTurnedOn);
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    setHistory((prev) => prev.slice(0, prev.length - 1));
    if (sfxOn) {
      synthRef.current?.playBlip(false);
    }
  };

  const handleReset = () => {
    setHistory([level.initial]);
    setShowHint(false);
    if (sfxOn) {
      synthRef.current?.playBlip(false);
    }
  };

  const handleNextLevel = () => {
    const nextIdx = (levelIdx + 1) % HEX_LEVELS.length;
    selectLevel(nextIdx);
  };

  return (
    <div className="stack">
      <section
        className="panel stack"
        style={{
          border: `2px solid ${isMatched ? 'rgba(34, 197, 94, 0.85)' : 'rgba(34, 211, 238, 0.55)'}`,
          boxShadow: isMatched
            ? '0 0 24px rgba(34, 197, 94, 0.25), inset 0 0 18px rgba(34, 197, 94, 0.08)'
            : '0 0 22px rgba(34, 211, 238, 0.16), inset 0 0 16px rgba(34, 211, 238, 0.06)',
          background:
            'linear-gradient(180deg, rgba(14, 22, 34, 0.98) 0%, rgba(8, 13, 21, 0.99) 100%)',
        }}
      >
        {/* Top Retro Console Header + Prominent 8-BIT MUSIC ON/OFF */}
        <div
          className="row-between"
          style={{
            gap: 8,
            paddingBottom: 10,
            borderBottom: '1px dashed rgba(34, 211, 238, 0.28)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h3 className="panel-title mono" style={{ letterSpacing: '0.03em' }}>
              HEX-CALM 8-BIT CONSOLE
            </h3>
            <p className="panel-subtitle">{level.subtitle}</p>
          </div>
          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className={`btn mono ${musicOn ? 'btn-primary' : 'btn-secondary'}`}
              onClick={toggleMusic}
              aria-pressed={musicOn}
              style={{
                padding: '7px 11px',
                fontSize: '0.73rem',
                fontWeight: 800,
                border: musicOn
                  ? '1.5px solid rgba(34, 197, 94, 0.9)'
                  : '1.5px solid rgba(34, 211, 238, 0.55)',
                boxShadow: musicOn ? '0 0 14px rgba(34, 197, 94, 0.35)' : 'none',
              }}
            >
              <Music size={15} />
              <span>8-BIT MUSIC {musicOn ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              className={`btn ${sfxOn ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={() => setSfxOn((prev) => !prev)}
              aria-pressed={sfxOn}
              aria-label="Attiva o disattiva SFX 8-bit"
              title="SFX 8-bit"
              style={{ padding: '7px 8px' }}
            >
              {sfxOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
          </div>
        </div>

        {/* Streak / Moves / Solved Counter */}
        <div className="row-between" style={{ gap: 8 }}>
          <span className="badge badge-amber mono" style={{ fontSize: '0.75rem' }}>
            <Flame size={14} />
            <span>STREAK {streak}</span>
          </span>
          <span className="badge badge-cyan mono" style={{ fontSize: '0.75rem' }}>
            <span>
              SOLVED {solvedIds.length}/{HEX_LEVELS.length}
            </span>
          </span>
          <span
            className={isMatched ? 'badge badge-success mono' : 'badge badge-cyan mono'}
            style={{ fontSize: '0.75rem' }}
          >
            <Binary size={14} />
            <span>{moves} MOSSE</span>
          </span>
        </div>

        {/* 6 Level Selector Tabs */}
        <div className="row" role="tablist" aria-label="Livelli registro esadecimale" style={{ gap: 6 }}>
          {HEX_LEVELS.map((lv, idx) => {
            const done = solvedIds.includes(lv.id);
            return (
              <button
                key={lv.id}
                type="button"
                role="tab"
                aria-selected={idx === levelIdx}
                className={idx === levelIdx ? 'chip chip-active mono' : 'chip mono'}
                onClick={() => selectLevel(idx)}
                style={{
                  fontSize: '0.74rem',
                  padding: '5px 9px',
                  borderColor: done && idx !== levelIdx ? 'rgba(34, 197, 94, 0.55)' : undefined,
                }}
              >
                {done ? '✓ ' : ''}
                {lv.label}
              </button>
            );
          })}
        </div>

        {/* 8-bit Register Readout */}
        <div className="telemetry-grid">
          <div className="telemetry-cell">
            <span className="telemetry-label">CURRENT HEX</span>
            <span
              className="telemetry-value"
              style={{ color: isMatched ? 'var(--level-1)' : 'var(--accent)' }}
            >
              {formatHex(current)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">TARGET HEX</span>
            <span className="telemetry-value" style={{ color: 'var(--amber-bright)' }}>
              {formatHex(level.target)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">CURRENT BIN</span>
            <span className="telemetry-value" style={{ fontSize: '0.88rem' }}>
              {formatBin(current)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">DEC</span>
            <span className="telemetry-value">
              {current}{' '}
              <span className="muted" style={{ fontSize: '0.74rem' }}>
                / {level.target}
              </span>
            </span>
          </div>
        </div>

        {/* 8 Tactile Retro LEDs */}
        <div
          style={{
            background: '#060a10',
            border: `2px solid ${isMatched ? 'rgba(34, 197, 94, 0.8)' : 'rgba(34, 211, 238, 0.4)'}`,
            boxShadow: isMatched
              ? '0 0 18px rgba(34, 197, 94, 0.22)'
              : 'inset 0 0 14px rgba(0, 0, 0, 0.8)',
            borderRadius: 12,
            padding: '10px 8px',
          }}
        >
          <div className="row-between" style={{ marginBottom: 8, gap: 6 }}>
            <span className="mono" style={{ fontSize: '0.7rem', color: '#67e8f9' }}>
              8-BIT LED REGISTER (tap LED)
            </span>
            <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>
              {formatBin(level.target)} ({diffCount} diff)
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
              gap: 4,
            }}
          >
            {BIT_INDICES.map((bit) => {
              const isOn = ((current >> bit) & 1) === 1;
              const targetOn = ((level.target >> bit) & 1) === 1;
              const matchesBit = isOn === targetOn;

              return (
                <button
                  key={bit}
                  type="button"
                  onClick={() => handleToggleBit(bit)}
                  aria-label={`Bit ${bit}, valore ${isOn ? 1 : 0}`}
                  style={{
                    minHeight: 68,
                    padding: '6px 1px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    border: `1.5px solid ${
                      isMatched
                        ? '#22c55e'
                        : matchesBit
                          ? 'rgba(34, 197, 94, 0.55)'
                          : 'rgba(148, 163, 184, 0.28)'
                    }`,
                    background: isOn
                      ? isMatched
                        ? 'linear-gradient(180deg, rgba(34, 197, 94, 0.28), rgba(16, 40, 26, 0.9))'
                        : 'linear-gradient(180deg, rgba(34, 211, 238, 0.24), rgba(13, 28, 42, 0.92))'
                      : 'linear-gradient(180deg, #101824, #090e16)',
                    boxShadow: isOn
                      ? `0 0 10px ${isMatched ? 'rgba(34, 197, 94, 0.35)' : 'rgba(34, 211, 238, 0.25)'}`
                      : 'inset 0 2px 6px rgba(0,0,0,0.65)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <span
                    style={{
                      width: 15,
                      height: 15,
                      borderRadius: 999,
                      background: isOn
                        ? isMatched
                          ? '#22c55e'
                          : '#22d3ee'
                        : '#1e293b',
                      boxShadow: isOn
                        ? `0 0 11px ${isMatched ? '#22c55e' : '#22d3ee'}`
                        : 'none',
                      border: '1px solid rgba(255,255,255,0.2)',
                    }}
                  />
                  <span className="mono" style={{ fontSize: '0.84rem', fontWeight: 800 }}>
                    {isOn ? '1' : '0'}
                  </span>
                  <span className="mono muted" style={{ fontSize: '0.62rem' }}>
                    b{bit}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Register Match Celebration Banner */}
        {isMatched && (
          <div
            className="badge-success row-between"
            style={{
              padding: '11px 12px',
              borderRadius: 10,
              fontWeight: 700,
              border: '1.5px solid rgba(34, 197, 94, 0.7)',
              gap: 8,
            }}
          >
            <span className="row" style={{ gap: 7, fontSize: '0.84rem' }}>
              <CheckCircle2 size={18} />
              <span>
                REGISTER MATCH ✓ · {formatHex(level.target)} in {moves} mosse
              </span>
            </span>
            <button
              type="button"
              className="btn btn-primary mono"
              onClick={handleNextLevel}
              style={{ padding: '6px 10px', fontSize: '0.75rem' }}
            >
              <span>Next</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* Retro Arcade Bitwise Pad */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(102px, 1fr))',
            gap: 8,
          }}
        >
          {BIT_OPS.map((op) => (
            <button
              key={op.id}
              type="button"
              className="btn btn-secondary"
              style={{
                flexDirection: 'column',
                gap: 2,
                padding: '9px 8px',
                minHeight: 54,
                border: `1.5px solid ${OP_TONE_BORDER[op.tone]}`,
                background: 'linear-gradient(180deg, rgba(22, 34, 50, 0.96), rgba(11, 17, 26, 0.98))',
                boxShadow: '0 3px 0 rgba(0, 0, 0, 0.55)',
              }}
              onClick={() => applyValue(op.apply(current), op.tone !== 'amber')}
            >
              <span
                className="mono"
                style={{ fontSize: '0.86rem', fontWeight: 800, color: OP_TONE_COLOR[op.tone] }}
              >
                {op.label}
              </span>
              <span className="muted" style={{ fontSize: '0.68rem', fontWeight: 500 }}>
                {op.detail}
              </span>
            </button>
          ))}
        </div>

        {/* Utility Controls */}
        <div className="row-between" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleUndo}
              disabled={history.length <= 1}
              style={{ padding: '7px 11px', fontSize: '0.8rem' }}
            >
              <Undo2 size={15} />
              <span>Undo</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleReset}
              style={{ padding: '7px 11px', fontSize: '0.8rem' }}
            >
              <RotateCcw size={15} />
              <span>Reset</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowHint((prev) => !prev)}
            style={{ padding: '7px 10px', fontSize: '0.78rem' }}
          >
            <span>{showHint ? 'Nascondi hint' : 'Hint 8-bit'}</span>
          </button>
        </div>

        {showHint && (
          <div className="action-hint-box mono" style={{ marginTop: 0, fontSize: '0.78rem' }}>
            {level.hint}
          </div>
        )}
      </section>
    </div>
  );
}
