import { useMemo, useState } from 'react';
import { Binary, CheckCircle2, RotateCcw, Undo2 } from 'lucide-react';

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
    subtitle: 'Allinea il registro di boot sul firma esadecimale storica',
    hint: 'Suggerimento morbido: ~x -> XOR 0x0F -> XOR 0x55',
  },
  {
    id: 'ca',
    target: 0xca,
    initial: 0x60,
    label: '0xCA · Calm',
    subtitle: 'Stabilizza la maschera di stato in modalità silenziosa',
    hint: 'Suggerimento morbido: >> 1 -> XOR 0x55 -> ROL',
  },
  {
    id: 'a1',
    target: 0xa1,
    initial: 0x7a,
    label: '0xA1 · AI',
    subtitle: 'Calibra il registro di inferenza senza forzature',
    hint: 'Suggerimento morbido: XOR 0x55 -> << 1 -> ~x',
  },
  {
    id: '42',
    target: 0x42,
    initial: 0x8b,
    label: '0x42 · Answer',
    subtitle: 'La risposta fondamentale a 8 bit',
    hint: 'Suggerimento morbido: XOR 0x55 -> ROL -> ~x',
  },
];

interface BitOp {
  id: string;
  label: string;
  detail: string;
  apply: (value: number) => number;
}

const BIT_OPS: readonly BitOp[] = [
  {
    id: 'xor-0f',
    label: 'XOR 0x0F',
    detail: 'Inverti nibble basso',
    apply: (v) => (v ^ 0x0f) & 0xff,
  },
  {
    id: 'xor-55',
    label: 'XOR 0x55',
    detail: 'Alterna bit pari',
    apply: (v) => (v ^ 0x55) & 0xff,
  },
  {
    id: 'xor-f0',
    label: 'XOR 0xF0',
    detail: 'Inverti nibble alto',
    apply: (v) => (v ^ 0xf0) & 0xff,
  },
  {
    id: 'lshift',
    label: 'LSHIFT << 1',
    detail: 'Scorrimento sinistra',
    apply: (v) => (v << 1) & 0xff,
  },
  {
    id: 'rshift',
    label: 'RSHIFT >> 1',
    detail: 'Scorrimento destra',
    apply: (v) => (v >> 1) & 0xff,
  },
  {
    id: 'not',
    label: 'NOT ~x',
    detail: 'Complemento a 1',
    apply: (v) => ~v & 0xff,
  },
  {
    id: 'rol',
    label: 'ROL',
    detail: 'Rotate left 1 bit',
    apply: (v) => ((v << 1) | (v >> 7)) & 0xff,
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

export function HexCalmGame() {
  const [levelIdx, setLevelIdx] = useState<number>(0);
  const level = HEX_LEVELS[levelIdx];

  const [history, setHistory] = useState<number[]>([level.initial]);
  const [showHint, setShowHint] = useState<boolean>(false);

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

  const selectLevel = (idx: number) => {
    const next = HEX_LEVELS[idx];
    setLevelIdx(idx);
    setHistory([next.initial]);
    setShowHint(false);
  };

  const applyValue = (nextValue: number) => {
    const masked = nextValue & 0xff;
    setHistory((prev) => [...prev, masked]);
  };

  const handleToggleBit = (bitIndex: number) => {
    applyValue(current ^ (1 << bitIndex));
  };

  const handleUndo = () => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, prev.length - 1) : prev));
  };

  const handleReset = () => {
    setHistory([level.initial]);
    setShowHint(false);
  };

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">HexCalm · Registro 8-Bit</h3>
            <p className="panel-subtitle">{level.subtitle}</p>
          </div>
          <span className={isMatched ? 'badge badge-success mono' : 'badge badge-cyan mono'}>
            <Binary size={14} />
            <span>{moves} mosse</span>
          </span>
        </div>

        <div className="row" role="tablist" aria-label="Livelli registro esadecimale">
          {HEX_LEVELS.map((lv, idx) => (
            <button
              key={lv.id}
              type="button"
              role="tab"
              aria-selected={idx === levelIdx}
              className={idx === levelIdx ? 'chip chip-active mono' : 'chip mono'}
              onClick={() => selectLevel(idx)}
            >
              {lv.label}
            </button>
          ))}
        </div>

        <div className="telemetry-grid">
          <div className="telemetry-cell">
            <span className="telemetry-label">Current HEX</span>
            <span
              className="telemetry-value"
              style={{ color: isMatched ? 'var(--level-1)' : 'var(--accent)' }}
            >
              {formatHex(current)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Target HEX</span>
            <span className="telemetry-value" style={{ color: 'var(--amber-bright)' }}>
              {formatHex(level.target)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Current BIN</span>
            <span className="telemetry-value" style={{ fontSize: '0.92rem' }}>
              {formatBin(current)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Current DEC</span>
            <span className="telemetry-value">
              {current} <span className="muted" style={{ fontSize: '0.75rem' }}>/ {level.target}</span>
            </span>
          </div>
        </div>

        <div
          style={{
            background: '#090e15',
            border: `1px solid ${isMatched ? 'var(--level-1)' : 'var(--border-strong)'}`,
            borderRadius: 12,
            padding: '12px 10px',
          }}
        >
          <div className="row-between" style={{ marginBottom: 10 }}>
            <span className="muted mono" style={{ fontSize: '0.75rem' }}>
              8-BIT LED REGISTER (tocca un LED per toggle diretto)
            </span>
            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              Target: {formatBin(level.target)} ({diffCount} bit diff)
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
              gap: 6,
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
                    minHeight: 62,
                    padding: '6px 2px',
                    borderRadius: 10,
                    border: `1px solid ${
                      isMatched
                        ? 'var(--level-1)'
                        : matchesBit
                          ? 'rgba(34, 197, 94, 0.45)'
                          : 'var(--border-strong)'
                    }`,
                    background: isOn ? 'rgba(34, 211, 238, 0.16)' : '#0f1722',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 999,
                      background: isOn
                        ? isMatched
                          ? '#22c55e'
                          : '#22d3ee'
                        : '#1d2939',
                      boxShadow: isOn
                        ? `0 0 10px ${isMatched ? '#22c55e' : '#22d3ee'}`
                        : 'none',
                      border: '1px solid rgba(255,255,255,0.14)',
                    }}
                  />
                  <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    {isOn ? '1' : '0'}
                  </span>
                  <span className="mono muted" style={{ fontSize: '0.65rem' }}>
                    b{bit}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {isMatched && (
          <div
            className="badge-success row"
            style={{ padding: '12px 14px', borderRadius: 10, fontWeight: 700 }}
          >
            <CheckCircle2 size={18} />
            <span>
              REGISTER MATCH ✓ · {formatHex(level.target)} raggiunto in {moves} mosse
            </span>
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))',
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
                padding: '8px 10px',
                minHeight: 52,
              }}
              onClick={() => applyValue(op.apply(current))}
            >
              <span className="mono" style={{ fontSize: '0.88rem', color: 'var(--accent)' }}>
                {op.label}
              </span>
              <span className="muted" style={{ fontSize: '0.7rem', fontWeight: 500 }}>
                {op.detail}
              </span>
            </button>
          ))}
        </div>

        <div className="row-between">
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleUndo}
              disabled={history.length <= 1}
            >
              <Undo2 size={16} />
              <span>Undo</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleReset}>
              <RotateCcw size={16} />
              <span>Reset</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowHint((prev) => !prev)}
          >
            <span>{showHint ? 'Nascondi percorso' : 'Percorso suggerito'}</span>
          </button>
        </div>

        {showHint && (
          <div className="action-hint-box mono" style={{ marginTop: 0 }}>
            {level.hint}
          </div>
        )}
      </section>
    </div>
  );
}
