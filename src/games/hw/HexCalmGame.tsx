import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Binary,
  CheckCircle2,
  Flame,
  Lock,
  Music,
  RotateCcw,
  Star,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ChiptuneSynth } from '../../utils/chiptune';
import type { ChiptuneTrack } from '../../utils/chiptune';

type WorldId = 1 | 2 | 3;

interface WorldTheme {
  id: WorldId;
  name: string;
  track: ChiptuneTrack;
  trackLabel: string;
  primary: string;
  primarySoft: string;
  border: string;
  glow: string;
  ledBgOn: string;
  badgeText: string;
}

const WORLDS: Record<WorldId, WorldTheme> = {
  1: {
    id: 1,
    name: 'Mondo 1 · Emerald Precision',
    track: 'hex-calm',
    trackLabel: 'HEX-CALM',
    primary: '#10B981',
    primarySoft: 'rgba(16, 185, 129, 0.16)',
    border: 'rgba(212, 175, 55, 0.65)',
    glow: 'rgba(16, 185, 129, 0.28)',
    ledBgOn: 'linear-gradient(180deg, rgba(16, 185, 129, 0.25), rgba(11, 18, 32, 0.96))',
    badgeText: '#6EE7B7',
  },
  2: {
    id: 2,
    name: 'Mondo 2 · Optical Cyan',
    track: 'hex-groove',
    trackLabel: 'HEX-GROOVE',
    primary: '#00E6FF',
    primarySoft: 'rgba(0, 230, 255, 0.16)',
    border: 'rgba(0, 230, 255, 0.62)',
    glow: 'rgba(0, 230, 255, 0.28)',
    ledBgOn: 'linear-gradient(180deg, rgba(0, 230, 255, 0.24), rgba(11, 18, 32, 0.96))',
    badgeText: '#A5F3FC',
  },
  3: {
    id: 3,
    name: 'Mondo 3 · Champagne Gold',
    track: 'hex-boss',
    trackLabel: 'HEX-BOSS',
    primary: '#D4AF37',
    primarySoft: 'rgba(212, 175, 55, 0.2)',
    border: 'rgba(212, 175, 55, 0.78)',
    glow: 'rgba(212, 175, 55, 0.3)',
    ledBgOn: 'linear-gradient(180deg, rgba(212, 175, 55, 0.28), rgba(11, 18, 32, 0.96))',
    badgeText: '#F6E29C',
  },
};

interface HexLevel {
  id: string;
  lvNum: number;
  world: WorldId;
  target: number;
  initial: number;
  parMoves: number;
  lockedBit?: number;
  label: string;
  subtitle: string;
  hint: string;
}

const HEX_LEVELS: readonly HexLevel[] = [
  // Mondo 1 — Phosphor Green (hex-calm)
  {
    id: 'bd',
    lvNum: 1,
    world: 1,
    target: 0xbd,
    initial: 0x18,
    parMoves: 3,
    label: '0xBD · BDsound!',
    subtitle: 'Allinea il registro di boot sulla firma esadecimale storica',
    hint: 'Percorso Par (3): ~NOT -> XOR 0x0F -> XOR 0x55',
  },
  {
    id: 'ca',
    lvNum: 2,
    world: 1,
    target: 0xca,
    initial: 0x60,
    parMoves: 3,
    label: '0xCA · Calm',
    subtitle: 'Stabilizza la maschera di stato in modalità silenziosa',
    hint: 'Percorso Par (3): >> 1 -> XOR 0x55 -> ROL',
  },
  {
    id: '42',
    lvNum: 3,
    world: 1,
    target: 0x42,
    initial: 0x8b,
    parMoves: 3,
    label: '0x42 · Answer',
    subtitle: 'La risposta fondamentale a 8 bit',
    hint: 'Percorso Par (3): XOR 0x55 -> ROL -> ~NOT',
  },
  {
    id: 'a1',
    lvNum: 4,
    world: 1,
    target: 0xa1,
    initial: 0x7a,
    parMoves: 3,
    label: '0xA1 · AI',
    subtitle: 'Calibra il registro di inferenza senza forzature',
    hint: 'Percorso Par (3): XOR 0x55 -> << 1 -> ~NOT',
  },

  // Mondo 2 — Cyber Cyan (hex-groove) — Sfida Par Mosse ★
  {
    id: '5a',
    lvNum: 5,
    world: 2,
    target: 0x5a,
    initial: 0x77,
    parMoves: 3,
    label: '0x5A · Sync',
    subtitle: 'Sfida Par ★: allinea il byte alternato di clock in 3 mosse',
    hint: 'Percorso Par (3): XOR 0xF0 -> ROL -> XOR 0x55',
  },
  {
    id: 'f0',
    lvNum: 6,
    world: 2,
    target: 0xf0,
    initial: 0xd2,
    parMoves: 3,
    label: '0xF0 · MaskHi',
    subtitle: 'Sfida Par ★: isola il nibble superiore del registro',
    hint: 'Percorso Par (3): ~NOT -> XOR 0x55 -> << 1',
  },
  {
    id: '3c',
    lvNum: 7,
    world: 2,
    target: 0x3c,
    initial: 0x66,
    parMoves: 4,
    label: '0x3C · Window',
    subtitle: 'Sfida Par ★: centra i 4 bit interni con rotazione e XOR',
    hint: 'Percorso Par (4): << 1 -> XOR 0x55 -> ROL -> XOR 0x0F',
  },
  {
    id: '99',
    lvNum: 8,
    world: 2,
    target: 0x99,
    initial: 0x44,
    parMoves: 4,
    label: '0x99 · Mirror',
    subtitle: 'Sfida Par ★: simmetria speculare dei due nibble',
    hint: 'Percorso Par (4): XOR 0xF0 -> ROL -> XOR 0x0F -> ~NOT',
  },

  // Mondo 3 — Amber Gold (hex-boss) — 1 Bit Write-Protected!
  {
    id: 'de',
    lvNum: 9,
    world: 3,
    target: 0xde,
    initial: 0x35,
    parMoves: 4,
    lockedBit: 7,
    label: '0xDE · Guarded',
    subtitle: 'Bit b7 protetto in scrittura: aggiralo con shift/rotate/XOR!',
    hint: 'Percorso (4): XOR 0x0F -> << 1 -> XOR 0x55 -> ~NOT',
  },
  {
    id: 'ad',
    lvNum: 10,
    world: 3,
    target: 0xad,
    initial: 0x04,
    parMoves: 4,
    lockedBit: 3,
    label: '0xAD · FuseLock',
    subtitle: 'Bit b3 write-protected: usa operazioni bitwise per sbloccarlo!',
    hint: 'Percorso (4): ~NOT -> XOR 0x55 -> ROL -> XOR 0xF0',
  },
  {
    id: 'be',
    lvNum: 11,
    world: 3,
    target: 0xbe,
    initial: 0x05,
    parMoves: 4,
    lockedBit: 0,
    label: '0xBE · LSB-Lock',
    subtitle: 'Bit b0 protetto in scrittura: ruota e shifta per azzerarlo!',
    hint: 'Percorso (4): ~NOT -> XOR 0x55 -> ROL -> << 1',
  },
  {
    id: 'ef',
    lvNum: 12,
    world: 3,
    target: 0xef,
    initial: 0xbb,
    parMoves: 4,
    lockedBit: 4,
    label: '0xEF · FinalFuse',
    subtitle: 'Boss Finale! Bit b4 protetto: chiudi la sequenza 0xDEADBEEF!',
    hint: 'Percorso (4): >> 1 -> XOR 0x55 -> << 1 -> ~NOT',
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
    detail: 'Shift sx',
    tone: 'amber',
    apply: (v) => (v << 1) & 0xff,
  },
  {
    id: 'rshift',
    label: '>> 1',
    detail: 'Shift dx',
    tone: 'amber',
    apply: (v) => (v >> 1) & 0xff,
  },
  {
    id: 'rol',
    label: 'ROL',
    detail: 'Ruota sx 1b',
    tone: 'green',
    apply: (v) => ((v << 1) | (v >> 7)) & 0xff,
  },
  {
    id: 'not',
    label: '~NOT',
    detail: 'Inverti 8b',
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

function computeStars(moves: number, parMoves: number): number {
  if (moves <= parMoves) return 3;
  if (moves <= parMoves + 2) return 2;
  return 1;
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
  const world = WORLDS[level.world];

  const [history, setHistory] = useState<number[]>([level.initial]);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const [streak, setStreak] = useState<number>(0);
  const [starsByLevel, setStarsByLevel] = useState<Record<string, number>>({});
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  const synthRef = useRef<ChiptuneSynth | null>(null);
  const currentTrackRef = useRef<ChiptuneTrack | null>(null);

  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    synth.startMusic(WORLDS[1].track);
    currentTrackRef.current = WORLDS[1].track;
    return () => {
      synth.dispose();
      synthRef.current = null;
      currentTrackRef.current = null;
    };
  }, []);

  useEffect(() => {
    const synth = synthRef.current;
    if (!synth) return;
    if (musicOn && currentTrackRef.current !== world.track) {
      synth.startMusic(world.track);
      currentTrackRef.current = world.track;
    }
  }, [musicOn, world.track]);

  const current = history[history.length - 1] ?? level.initial;
  const moves = history.length - 1;
  const isMatched = current === level.target;

  const solvedCount = Object.keys(starsByLevel).length;
  const totalStars = useMemo(
    () => Object.values(starsByLevel).reduce((acc, s) => acc + s, 0),
    [starsByLevel],
  );

  const diffCount = useMemo(() => {
    let diff = (current ^ level.target) & 0xff;
    let count = 0;
    while (diff > 0) {
      count += diff & 1;
      diff >>= 1;
    }
    return count;
  }, [current, level.target]);

  const worldLevels = useMemo(
    () => HEX_LEVELS.filter((lv) => lv.world === level.world),
    [level.world],
  );

  const toggleMusic = () => {
    const synth = synthRef.current;
    if (!synth) return;
    if (musicOn) {
      synth.stopMusic();
      currentTrackRef.current = null;
      setMusicOn(false);
    } else {
      synth.startMusic(world.track);
      currentTrackRef.current = world.track;
      setMusicOn(true);
    }
  };

  const selectLevel = (idx: number) => {
    const next = HEX_LEVELS[idx];
    setLevelIdx(idx);
    setHistory([next.initial]);
    setShowHint(false);
    setLockNotice(null);
    if (sfxOn) {
      synthRef.current?.playBlip(false);
    }
  };

  const selectWorld = (wId: WorldId) => {
    const firstIdx = HEX_LEVELS.findIndex((lv) => lv.world === wId);
    if (firstIdx >= 0) {
      selectLevel(firstIdx);
    }
  };

  const applyValue = (nextValue: number, highBlip = false) => {
    const masked = nextValue & 0xff;
    const wasMatched = current === level.target;
    const nowMatched = masked === level.target;
    const nextMoves = history.length;

    setLockNotice(null);
    setHistory((prev) => [...prev, masked]);

    if (!wasMatched && nowMatched) {
      const earnedStars = computeStars(nextMoves, level.parMoves);
      const isNewSolve = starsByLevel[level.id] === undefined;
      setStarsByLevel((prev) => ({
        ...prev,
        [level.id]: Math.max(prev[level.id] ?? 0, earnedStars),
      }));
      if (isNewSolve) {
        setStreak((prev) => prev + 1);
      }
      if (sfxOn) {
        if (level.lvNum === HEX_LEVELS.length || level.lvNum % 4 === 0) {
          synthRef.current?.playWin();
        } else {
          synthRef.current?.playLevelUp();
        }
      }
    } else if (sfxOn) {
      synthRef.current?.playBlip(highBlip);
    }
  };

  const handleToggleBit = (bitIndex: number) => {
    if (level.lockedBit === bitIndex) {
      setLockNotice(`Bit b${bitIndex} WRITE-PROTECTED! Usa XOR / shift / ROL`);
      if (sfxOn) {
        synthRef.current?.playBlip(false);
      }
      return;
    }
    const nextVal = current ^ (1 << bitIndex);
    const bitTurnedOn = ((nextVal >> bitIndex) & 1) === 1;
    applyValue(nextVal, bitTurnedOn);
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    setHistory((prev) => prev.slice(0, prev.length - 1));
    setLockNotice(null);
    if (sfxOn) {
      synthRef.current?.playBlip(false);
    }
  };

  const handleReset = () => {
    setHistory([level.initial]);
    setShowHint(false);
    setLockNotice(null);
    if (sfxOn) {
      synthRef.current?.playBlip(false);
    }
  };

  const handleNextLevel = () => {
    const nextIdx = (levelIdx + 1) % HEX_LEVELS.length;
    selectLevel(nextIdx);
  };

  const progressPct = Math.round(((levelIdx + 1) / HEX_LEVELS.length) * 100);
  const currentEarnedStars = isMatched ? computeStars(moves, level.parMoves) : 0;

  return (
    <div className="stack">
      <section
        className="panel stack"
        style={{
          gap: 10,
          border: `2px solid ${isMatched ? '#10B981' : 'rgba(212, 175, 55, 0.72)'}`,
          boxShadow: isMatched
            ? '0 0 26px rgba(16, 185, 129, 0.28), inset 0 1px 0 rgba(255,255,255,0.12)'
            : '0 12px 30px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(246, 226, 156, 0.22)',
          background:
            'repeating-linear-gradient(90deg, rgba(255,255,255,0.014) 0px, rgba(255,255,255,0.014) 1px, transparent 1px, transparent 3px), linear-gradient(155deg, #213247 0%, #172434 52%, #0B1220 100%)',
        }}
      >
        {/* Top Console Header + Audio Controls */}
        <div
          className="row-between"
          style={{
            gap: 8,
            paddingBottom: 8,
            borderBottom: `1px dashed ${world.border}`,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div className="row" style={{ gap: 6, marginBottom: 2 }}>
              <span
                className="mono"
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: world.primarySoft,
                  border: `1px solid ${world.border}`,
                  color: world.badgeText,
                }}
              >
                {world.name}
              </span>
            </div>
            <h3 className="panel-title mono" style={{ letterSpacing: '0.03em', fontSize: '0.96rem' }}>
              HEX-CALM · {level.label}
            </h3>
            <p className="panel-subtitle" style={{ fontSize: '0.77rem' }}>
              {level.subtitle}
            </p>
          </div>
          <div className="row" style={{ gap: 5, flexShrink: 0 }}>
            <button
              type="button"
              className={`btn mono ${musicOn ? 'btn-primary' : 'btn-secondary'}`}
              onClick={toggleMusic}
              aria-pressed={musicOn}
              style={{
                padding: '6px 9px',
                minHeight: 34,
                fontSize: '0.7rem',
                fontWeight: 800,
                border: `1.5px solid ${musicOn ? world.border : 'rgba(148, 163, 184, 0.4)'}`,
                boxShadow: musicOn ? `0 0 12px ${world.glow}` : 'none',
              }}
            >
              <Music size={14} />
              <span>{musicOn ? world.trackLabel : 'MUSIC OFF'}</span>
            </button>
            <button
              type="button"
              className={`btn ${sfxOn ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={() => setSfxOn((prev) => !prev)}
              aria-pressed={sfxOn}
              aria-label="Attiva o disattiva SFX 8-bit"
              title="SFX 8-bit"
              style={{ padding: '6px 8px', minHeight: 34 }}
            >
              {sfxOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
          </div>
        </div>

        {/* Progress Bar LV X/12 + Stars / Streak / Moves */}
        <div className="stack" style={{ gap: 6 }}>
          <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="badge badge-amber mono" style={{ fontSize: '0.72rem' }}>
              <Star size={13} />
              <span>
                {totalStars}/{HEX_LEVELS.length * 3} ★
              </span>
            </span>
            <span className="badge badge-success mono" style={{ fontSize: '0.72rem' }}>
              <Flame size={13} />
              <span>
                LV {level.lvNum}/{HEX_LEVELS.length} · {solvedCount}/12
              </span>
            </span>
            <span
              className={isMatched ? 'badge badge-success mono' : 'badge badge-cyan mono'}
              style={{ fontSize: '0.72rem' }}
            >
              <Binary size={13} />
              <span>
                {moves} / PAR {level.parMoves} ★
              </span>
            </span>
          </div>

          <div
            aria-label={`Avanzamento livello ${level.lvNum} su ${HEX_LEVELS.length}`}
            style={{
              height: 6,
              borderRadius: 999,
              background: 'rgba(15, 23, 34, 0.95)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                background: `linear-gradient(90deg, ${world.primary}, #ffffff88)`,
                boxShadow: `0 0 10px ${world.primary}`,
                transition: 'width 200ms ease',
              }}
            />
          </div>
        </div>

        {/* 3 World Tabs + 4 Level Chips per World */}
        <div className="stack" style={{ gap: 6 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 6,
            }}
          >
            {([1, 2, 3] as const).map((wId) => {
              const wt = WORLDS[wId];
              const active = level.world === wId;
              const worldSolved = HEX_LEVELS.filter(
                (lv) => lv.world === wId && starsByLevel[lv.id] !== undefined,
              ).length;
              return (
                <button
                  key={wId}
                  type="button"
                  onClick={() => selectWorld(wId)}
                  className="mono"
                  style={{
                    padding: '6px 6px',
                    borderRadius: 9,
                    fontSize: '0.71rem',
                    fontWeight: 800,
                    border: `1.5px solid ${active ? wt.border : 'rgba(148, 163, 184, 0.24)'}`,
                    background: active ? wt.primarySoft : 'rgba(15, 23, 34, 0.8)',
                    color: active ? wt.badgeText : 'var(--muted)',
                    boxShadow: active ? `0 0 12px ${wt.glow}` : 'none',
                  }}
                >
                  W{wId} · {worldSolved}/4
                </button>
              );
            })}
          </div>

          <div
            role="tablist"
            aria-label="Livelli registro esadecimale"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 6,
            }}
          >
            {worldLevels.map((lv) => {
              const idx = HEX_LEVELS.findIndex((item) => item.id === lv.id);
              const stars = starsByLevel[lv.id] ?? 0;
              const active = idx === levelIdx;
              return (
                <button
                  key={lv.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectLevel(idx)}
                  className="mono"
                  style={{
                    padding: '6px 4px',
                    borderRadius: 8,
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    border: `1.5px solid ${
                      active
                        ? world.primary
                        : stars > 0
                          ? 'rgba(34, 197, 94, 0.5)'
                          : 'rgba(148, 163, 184, 0.24)'
                    }`,
                    background: active ? world.primarySoft : 'rgba(10, 16, 25, 0.9)',
                    color: active ? '#f8fafc' : stars > 0 ? '#86efac' : 'var(--muted)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 1,
                  }}
                >
                  <span>{formatHex(lv.target)}</span>
                  <span style={{ fontSize: '0.62rem', color: stars > 0 ? '#fbbf24' : 'var(--muted)' }}>
                    {stars > 0 ? '★'.repeat(stars) : `Lv.${lv.lvNum}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* LCD Glow 8-bit Register Readout */}
        <div
          className="telemetry-grid"
          style={{
            padding: 8,
            borderRadius: 12,
            background: '#05090f',
            border: `1.5px solid ${world.border}`,
            boxShadow: `inset 0 0 18px ${world.glow}`,
          }}
        >
          <div className="telemetry-cell">
            <span className="telemetry-label">CURRENT HEX</span>
            <span
              className="telemetry-value"
              style={{
                color: isMatched ? '#4ade80' : world.primary,
                textShadow: `0 0 10px ${isMatched ? 'rgba(74,222,128,0.55)' : world.glow}`,
              }}
            >
              {formatHex(current)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">TARGET HEX</span>
            <span className="telemetry-value" style={{ color: '#fbbf24' }}>
              {formatHex(level.target)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">CURRENT BIN</span>
            <span className="telemetry-value" style={{ fontSize: '0.86rem' }}>
              {formatBin(current)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">STREAK · DEC</span>
            <span className="telemetry-value" style={{ fontSize: '0.88rem' }}>
              {streak}🔥 · {current}
            </span>
          </div>
        </div>

        {/* Anodized Aluminum #172434 Deck with Gold #D4AF37 Screws & 8 Domed 3D Glass LEDs */}
        <div
          style={{
            position: 'relative',
            background:
              'linear-gradient(160deg, #1E2E42 0%, #172434 50%, #0B1220 100%)',
            border: `2px solid ${isMatched ? 'rgba(16, 185, 129, 0.88)' : 'rgba(212, 175, 55, 0.75)'}`,
            boxShadow: isMatched
              ? '0 0 18px rgba(16, 185, 129, 0.28), inset 0 1px 0 rgba(255,255,255,0.14)'
              : 'inset 0 2px 12px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(246, 226, 156, 0.25)',
            borderRadius: 12,
            padding: '12px 9px',
          }}
        >
          {/* 4 Champagne Gold Corner Screws */}
          {(
            [
              { top: 5, left: 5 },
              { top: 5, right: 5 },
              { bottom: 5, left: 5 },
              { bottom: 5, right: 5 },
            ] as const
          ).map((pos, i) => (
            <span
              key={i}
              aria-hidden="true"
              style={{
                position: 'absolute',
                ...pos,
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 32% 32%, #FFF2B8, #D4AF37 60%, #6D5210)',
                boxShadow: '0 1px 2px rgba(0,0,0,0.75)',
                pointerEvents: 'none',
              }}
            />
          ))}

          <div className="row-between" style={{ marginBottom: 8, gap: 6, padding: '0 8px' }}>
            <span className="mono" style={{ fontSize: '0.69rem', color: '#F6E29C', fontWeight: 700 }}>
              8-BIT OPTICAL LED BANK {level.lockedBit !== undefined ? `(b${level.lockedBit} LOCKED)` : '(tap LED)'}
            </span>
            <span className="mono" style={{ fontSize: '0.69rem', color: '#94A3B8' }}>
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
              const isLocked = level.lockedBit === bit;

              return (
                <button
                  key={bit}
                  type="button"
                  onClick={() => handleToggleBit(bit)}
                  aria-label={`Bit ${bit}, valore ${isOn ? 1 : 0}${isLocked ? ', protetto in scrittura' : ''}`}
                  style={{
                    minHeight: 70,
                    padding: '6px 1px',
                    borderRadius: 8,
                    cursor: isLocked ? 'not-allowed' : 'pointer',
                    border: `1.5px solid ${
                      isLocked
                        ? '#f59e0b'
                        : isMatched
                          ? '#22c55e'
                          : matchesBit
                            ? 'rgba(34, 197, 94, 0.55)'
                            : 'rgba(148, 163, 184, 0.28)'
                    }`,
                    background: isOn
                      ? isMatched
                        ? 'linear-gradient(180deg, rgba(34, 197, 94, 0.28), rgba(16, 40, 26, 0.9))'
                        : world.ledBgOn
                      : 'linear-gradient(180deg, #101824, #090e16)',
                    boxShadow: isOn
                      ? `0 0 11px ${isMatched ? 'rgba(34, 197, 94, 0.35)' : world.glow}`
                      : 'inset 0 2px 6px rgba(0,0,0,0.65)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    position: 'relative',
                  }}
                >
                  {isLocked && (
                    <Lock
                      size={10}
                      style={{
                        position: 'absolute',
                        top: 3,
                        right: 3,
                        color: '#fbbf24',
                      }}
                    />
                  )}
                  {/* 3D Domed Optical Glass LED Lens with Specular White Highlight */}
                  <span
                    style={{
                      position: 'relative',
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      padding: 2,
                      background: 'linear-gradient(145deg, #D4AF37, #6D5210)',
                      boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.7), 0 1px 2px rgba(0,0,0,0.6)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        position: 'relative',
                        width: 15,
                        height: 15,
                        borderRadius: '50%',
                        background: isOn
                          ? isMatched
                            ? 'radial-gradient(circle at 38% 35%, #FFFFFF 0%, #34D399 40%, #059669 82%, #064E3B 100%)'
                            : `radial-gradient(circle at 38% 35%, #FFFFFF 0%, ${world.primary} 46%, #0B1220 100%)`
                          : 'radial-gradient(circle at 38% 35%, #475569 0%, #1E293B 50%, #0B1220 100%)',
                        boxShadow: isOn
                          ? `0 0 12px ${isMatched ? '#10B981' : world.primary}, inset 0 -2px 3px rgba(0,0,0,0.45)`
                          : 'inset 0 2px 4px rgba(0,0,0,0.85)',
                        overflow: 'hidden',
                      }}
                    >
                      {/* Specular white glass dome highlight */}
                      <span
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          top: 2,
                          left: 2.5,
                          width: 6,
                          height: 3.5,
                          borderRadius: '50%',
                          background: 'rgba(255, 255, 255, 0.78)',
                          transform: 'rotate(-28deg)',
                        }}
                      />
                    </span>
                  </span>
                  <span className="mono" style={{ fontSize: '0.84rem', fontWeight: 800 }}>
                    {isOn ? '1' : '0'}
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.6rem',
                      color: isLocked ? '#fbbf24' : 'var(--muted)',
                    }}
                  >
                    b{bit}
                  </span>
                </button>
              );
            })}
          </div>

          {lockNotice && (
            <div
              className="mono"
              style={{
                marginTop: 7,
                padding: '5px 8px',
                borderRadius: 7,
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                color: '#fde68a',
                fontSize: '0.72rem',
                textAlign: 'center',
              }}
            >
              {lockNotice}
            </div>
          )}
        </div>

        {/* Register Match Celebration Banner */}
        {isMatched && (
          <div
            className="badge-success row-between"
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              fontWeight: 700,
              border: '1.5px solid rgba(34, 197, 94, 0.75)',
              gap: 8,
            }}
          >
            <span className="row" style={{ gap: 7, fontSize: '0.82rem' }}>
              <CheckCircle2 size={18} />
              <span>
                MATCH {formatHex(level.target)} · {moves} mosse ·{' '}
                {'★'.repeat(currentEarnedStars)}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-primary mono"
              onClick={handleNextLevel}
              style={{ padding: '6px 10px', minHeight: 34, fontSize: '0.75rem' }}
            >
              <span>{levelIdx === HEX_LEVELS.length - 1 ? 'Lv.1' : `Lv.${level.lvNum + 1}`}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* Retro Arcade Bitwise Pad */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))',
            gap: 7,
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
                padding: '8px 6px',
                minHeight: 52,
                border: `1.5px solid ${OP_TONE_BORDER[op.tone]}`,
                background: 'linear-gradient(180deg, rgba(22, 34, 50, 0.96), rgba(11, 17, 26, 0.98))',
                boxShadow: '0 3px 0 rgba(0, 0, 0, 0.55)',
              }}
              onClick={() => applyValue(op.apply(current), op.tone !== 'amber')}
            >
              <span
                className="mono"
                style={{ fontSize: '0.84rem', fontWeight: 800, color: OP_TONE_COLOR[op.tone] }}
              >
                {op.label}
              </span>
              <span className="muted" style={{ fontSize: '0.67rem', fontWeight: 500 }}>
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
              style={{ padding: '7px 11px', minHeight: 38, fontSize: '0.79rem' }}
            >
              <Undo2 size={15} />
              <span>Undo</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleReset}
              style={{ padding: '7px 11px', minHeight: 38, fontSize: '0.79rem' }}
            >
              <RotateCcw size={15} />
              <span>Reset</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowHint((prev) => !prev)}
            style={{ padding: '7px 10px', minHeight: 38, fontSize: '0.77rem' }}
          >
            <span>{showHint ? 'Nascondi hint' : 'Hint 8-bit'}</span>
          </button>
        </div>

        {showHint && (
          <div className="action-hint-box mono" style={{ marginTop: 0, fontSize: '0.76rem' }}>
            {level.hint}
          </div>
        )}
      </section>
    </div>
  );
}
