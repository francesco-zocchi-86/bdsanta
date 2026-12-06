import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Music,
  RotateCcw,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { BreathingOrb } from '../components/BreathingOrb';
import musicTracksData from '../data/musicTracks.json';
import zenSessionsData from '../data/zenSessions.json';
import { useAudioCue } from '../hooks/useAudioCue';
import type { BreathPattern, MusicTrack, ZenSession } from '../types';
import { pickWithoutRecentRepeat } from '../utils/antiRepeat';
import {
  getMusicState,
  nextRandomMusic,
  setMusicMuted,
  startRandomMusic,
  stopMusic,
  subscribeMusicState,
  type MusicState,
} from '../utils/musicPlayer';

export interface ZenViewProps {
  initialSessionId?: string;
  onSessionChange?: (sessionId?: string) => void;
}

type SlotKey = 'open' | 'mid' | 'end';

type DrawnCue = {
  slot: SlotKey;
  atSec: number;
  variantId: string;
  text: string;
  audioFile: string;
};

type AuroraAccent = {
  glow: string;
  border: string;
  badgeBg: string;
  badgeColor: string;
};

const ZEN_SESSIONS = zenSessionsData as ZenSession[];
const MUSIC_TRACKS = musicTracksData as MusicTrack[];
const SLOT_ORDER: readonly SlotKey[] = ['open', 'mid', 'end'];

const SESSION_AURORAS: readonly AuroraAccent[] = [
  {
    glow: 'rgba(34, 211, 238, 0.16)',
    border: 'rgba(56, 217, 238, 0.24)',
    badgeBg: 'rgba(34, 211, 238, 0.12)',
    badgeColor: '#67e8f9',
  },
  {
    glow: 'rgba(99, 102, 241, 0.18)',
    border: 'rgba(129, 140, 248, 0.26)',
    badgeBg: 'rgba(129, 140, 248, 0.14)',
    badgeColor: '#c7d2fe',
  },
  {
    glow: 'rgba(45, 212, 191, 0.18)',
    border: 'rgba(45, 212, 191, 0.26)',
    badgeBg: 'rgba(45, 212, 191, 0.13)',
    badgeColor: '#99f6e4',
  },
  {
    glow: 'rgba(56, 189, 248, 0.16)',
    border: 'rgba(56, 189, 248, 0.24)',
    badgeBg: 'rgba(56, 189, 248, 0.12)',
    badgeColor: '#bae6fd',
  },
  {
    glow: 'rgba(20, 184, 166, 0.16)',
    border: 'rgba(94, 234, 212, 0.24)',
    badgeBg: 'rgba(20, 184, 166, 0.13)',
    badgeColor: '#a7f3d0',
  },
];

function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatBreathSchema(breath: BreathPattern): string {
  return breath.restSec > 0
    ? `${breath.inhaleSec}-${breath.holdSec}-${breath.exhaleSec}-${breath.restSec}`
    : `${breath.inhaleSec}-${breath.holdSec}-${breath.exhaleSec}`;
}

function drawSessionCues(session: ZenSession): DrawnCue[] {
  const drawn: DrawnCue[] = [];

  for (const slotKey of SLOT_ORDER) {
    const slot = session.slots[slotKey];
    const picked = pickWithoutRecentRepeat(
      slot.variants,
      `zen-${session.id}-${slotKey}`,
    );
    if (picked) {
      drawn.push({
        slot: slotKey,
        atSec: slot.atSec,
        variantId: picked.id,
        text: picked.text,
        audioFile: picked.audioFile,
      });
    }
  }

  return drawn.sort((a, b) => a.atSec - b.atSec);
}

function resolveSessionById(id?: string): ZenSession | null {
  if (!id) {
    return null;
  }
  return ZEN_SESSIONS.find((s) => s.id === id) ?? null;
}

export function ZenView({ initialSessionId, onSessionChange }: ZenViewProps) {
  const { play, stop: stopAudio } = useAudioCue();
  const lastInitialRef = useRef<string | undefined>(initialSessionId);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(() => {
    const match = resolveSessionById(initialSessionId);
    return match ? match.id : null;
  });

  const activeSession = useMemo(
    () => (selectedSessionId ? resolveSessionById(selectedSessionId) : null),
    [selectedSessionId],
  );

  const [running, setRunning] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [musicState, setMusicState] = useState<MusicState>(() => getMusicState());
  const [drawnCues, setDrawnCues] = useState<DrawnCue[]>(() =>
    activeSession ? drawSessionCues(activeSession) : [],
  );
  const [activeCueText, setActiveCueText] = useState<string | null>(null);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [hoveredControl, setHoveredControl] = useState<string | null>(null);

  const [renderedWhisper, setRenderedWhisper] = useState<string | null>(null);
  const [whisperVisible, setWhisperVisible] = useState<boolean>(true);
  const renderedWhisperRef = useRef<string | null>(null);

  const voiceEnabledRef = useRef<boolean>(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;

  const musicMutedRef = useRef<boolean>(musicState.muted);
  musicMutedRef.current = musicState.muted;

  const triggeredSlotsRef = useRef<Set<string>>(new Set());
  const lastFrameRef = useRef<number | null>(null);

  // Subscribe to ambient music player state
  useEffect(() => {
    return subscribeMusicState((next) => {
      setMusicState(next);
      musicMutedRef.current = next.muted;
    });
  }, []);

  // Sync external initialSessionId changes (e.g. clicking top Zen tab resets to mode list)
  useEffect(() => {
    if (initialSessionId === lastInitialRef.current) {
      return;
    }
    lastInitialRef.current = initialSessionId;

    const resolved = resolveSessionById(initialSessionId);
    if (!resolved) {
      stopAudio();
      stopMusic();
      triggeredSlotsRef.current.clear();
      setRunning(false);
      setElapsedSec(0);
      setActiveCueText(null);
      renderedWhisperRef.current = null;
      setRenderedWhisper(null);
      setHoveredCardId(null);
      setHoveredControl(null);
      setSelectedSessionId(null);
      setDrawnCues([]);
      return;
    }

    if (resolved.id === selectedSessionId) {
      return;
    }

    stopAudio();
    stopMusic();
    triggeredSlotsRef.current.clear();
    setRunning(false);
    setElapsedSec(0);
    setActiveCueText(null);
    renderedWhisperRef.current = null;
    setRenderedWhisper(null);
    setHoveredCardId(null);
    setHoveredControl(null);
    setSelectedSessionId(resolved.id);
    setDrawnCues(drawSessionCues(resolved));
  }, [initialSessionId, selectedSessionId, stopAudio]);

  // Cleanup audio & ambient music on unmount
  useEffect(() => {
    return () => {
      stopAudio();
      stopMusic();
    };
  }, [stopAudio]);

  // Pure timer loop (React 18 StrictMode safe)
  useEffect(() => {
    if (!running || !activeSession) {
      lastFrameRef.current = null;
      return undefined;
    }

    const durationSec = activeSession.durationSec;
    let rafId = 0;
    lastFrameRef.current = performance.now();

    const tick = (now: number) => {
      const prev = lastFrameRef.current ?? now;
      lastFrameRef.current = now;
      const dtSec = Math.max(0, Math.min(0.25, (now - prev) / 1000));

      setElapsedSec((curr) => Math.min(durationSec, curr + dtSec));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [running, activeSession]);

  // Trigger slot cues & completion side-effects outside state updater
  useEffect(() => {
    if (!running || !activeSession) {
      return;
    }

    for (const cue of drawnCues) {
      const cueKey = `${cue.slot}-${cue.atSec}`;
      if (elapsedSec >= cue.atSec && !triggeredSlotsRef.current.has(cueKey)) {
        triggeredSlotsRef.current.add(cueKey);
        setActiveCueText(cue.text);

        if (voiceEnabledRef.current) {
          void play({
            audioPath: cue.audioFile,
            fallbackText: cue.text,
          });
        }
      }
    }

    if (elapsedSec >= activeSession.durationSec) {
      setRunning(false);
    }
  }, [running, elapsedSec, activeSession, drawnCues, play]);

  const isCompleted = activeSession
    ? elapsedSec >= activeSession.durationSec
    : false;

  const targetWhisper = useMemo(() => {
    if (!activeSession) {
      return null;
    }
    if (isCompleted) {
      return 'Sessione completata. Respira lento prima di tornare al lavoro.';
    }
    if (activeCueText) {
      return activeCueText;
    }
    if (elapsedSec <= 0.05) {
      return activeSession.subtitle;
    }
    return null;
  }, [activeSession, isCompleted, activeCueText, elapsedSec]);

  // Soft fade cross-transition for whisper guidance text
  useEffect(() => {
    if (!targetWhisper) {
      renderedWhisperRef.current = null;
      setWhisperVisible(false);
      setRenderedWhisper(null);
      return undefined;
    }

    if (renderedWhisperRef.current === null) {
      renderedWhisperRef.current = targetWhisper;
      setRenderedWhisper(targetWhisper);
      setWhisperVisible(true);
      return undefined;
    }

    if (targetWhisper === renderedWhisperRef.current) {
      setWhisperVisible(true);
      return undefined;
    }

    setWhisperVisible(false);
    const timer = window.setTimeout(() => {
      renderedWhisperRef.current = targetWhisper;
      setRenderedWhisper(targetWhisper);
      setWhisperVisible(true);
    }, 180);

    return () => {
      window.clearTimeout(timer);
    };
  }, [targetWhisper]);

  const handleSelectSession = useCallback(
    (session: ZenSession) => {
      stopAudio();
      stopMusic();
      triggeredSlotsRef.current.clear();
      setRunning(false);
      setElapsedSec(0);
      setActiveCueText(null);
      renderedWhisperRef.current = null;
      setRenderedWhisper(null);
      setHoveredCardId(null);
      setHoveredControl(null);
      setSelectedSessionId(session.id);
      setDrawnCues(drawSessionCues(session));
      onSessionChange?.(session.id);
    },
    [onSessionChange, stopAudio],
  );

  const handleBackToModes = useCallback(() => {
    stopAudio();
    stopMusic();
    triggeredSlotsRef.current.clear();
    setRunning(false);
    setElapsedSec(0);
    setActiveCueText(null);
    renderedWhisperRef.current = null;
    setRenderedWhisper(null);
    setHoveredCardId(null);
    setHoveredControl(null);
    setSelectedSessionId(null);
    onSessionChange?.(undefined);
  }, [onSessionChange, stopAudio]);

  const handleToggleRun = useCallback(() => {
    if (!activeSession) {
      return;
    }

    if (running) {
      setRunning(false);
      stopAudio();
      stopMusic();
      return;
    }

    const isFreshStart =
      elapsedSec <= 0.05 || elapsedSec >= activeSession.durationSec;
    if (isFreshStart) {
      triggeredSlotsRef.current.clear();
      setElapsedSec(0);
      setActiveCueText(null);
      setDrawnCues(drawSessionCues(activeSession));
    }

    setRunning(true);
    if (!musicMutedRef.current) {
      void startRandomMusic(MUSIC_TRACKS);
    }
  }, [activeSession, running, elapsedSec, stopAudio]);

  const handleReset = useCallback(() => {
    if (!activeSession) {
      return;
    }
    setRunning(false);
    stopAudio();
    stopMusic();
    triggeredSlotsRef.current.clear();
    setElapsedSec(0);
    setActiveCueText(null);
    setDrawnCues(drawSessionCues(activeSession));
  }, [activeSession, stopAudio]);

  const handleToggleVoice = useCallback(() => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      voiceEnabledRef.current = next;
      if (!next) {
        stopAudio();
      }
      return next;
    });
  }, [stopAudio]);

  const handleToggleMusic = useCallback(() => {
    const nextMuted = !musicMutedRef.current;
    musicMutedRef.current = nextMuted;
    setMusicMuted(nextMuted);
    if (!nextMuted && running && !musicState.playing) {
      void startRandomMusic(MUSIC_TRACKS);
    }
  }, [running, musicState.playing]);

  const handleNextTrack = useCallback(() => {
    if (musicMutedRef.current) {
      musicMutedRef.current = false;
      setMusicMuted(false);
    }
    void nextRandomMusic(MUSIC_TRACKS);
  }, []);

  // STEP 1: Mode Selection First (Twilight / Aurora Style)
  if (!activeSession) {
    return (
      <div className="stack">
        <section
          style={{
            borderRadius: 20,
            padding: '16px 14px 18px',
            border: '1px solid rgba(140, 205, 228, 0.14)',
            background:
              'radial-gradient(circle at 12% 0%, rgba(34, 211, 238, 0.14), transparent 46%), radial-gradient(circle at 92% 10%, rgba(99, 102, 241, 0.14), transparent 44%), linear-gradient(175deg, rgba(14, 24, 38, 0.94) 0%, rgba(9, 14, 23, 0.98) 100%)',
            boxShadow: '0 18px 44px rgba(2, 6, 14, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            minWidth: 0,
          }}
        >
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background:
                    'radial-gradient(circle at 30% 25%, rgba(45, 212, 191, 0.25), rgba(14, 116, 144, 0.16))',
                  border: '1px solid rgba(94, 234, 212, 0.28)',
                  color: '#99f6e4',
                  flexShrink: 0,
                }}
              >
                <Wind size={18} strokeWidth={1.9} />
              </span>
              <div>
                <h2
                  className="panel-title"
                  style={{ fontSize: '1.05rem', letterSpacing: '0.01em' }}
                >
                  Zen · Breath &amp; Reset
                </h2>
                <p className="panel-subtitle" style={{ color: '#9ab0c7' }}>
                  Scegli una modalità prima di iniziare la sessione
                </p>
              </div>
            </div>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 11px',
                borderRadius: 999,
                border: '1px solid rgba(94, 234, 212, 0.26)',
                background: 'rgba(20, 184, 166, 0.11)',
                color: '#99f6e4',
                fontSize: '0.72rem',
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>{ZEN_SESSIONS.length} modalità</span>
            </span>
          </div>

          <div className="zen-mode-grid">
            {ZEN_SESSIONS.map((session, idx) => {
              const durationMin = Math.max(1, Math.round(session.durationSec / 60));
              const aurora = SESSION_AURORAS[idx % SESSION_AURORAS.length];
              const isHovered = hoveredCardId === session.id;

              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => handleSelectSession(session)}
                  onMouseEnter={() => setHoveredCardId(session.id)}
                  onMouseLeave={() => setHoveredCardId(null)}
                  style={{
                    width: '100%',
                    minHeight: 44,
                    textAlign: 'left',
                    padding: '14px 15px',
                    borderRadius: 14,
                    border: `1px solid ${
                      isHovered ? aurora.border : 'rgba(136, 194, 224, 0.14)'
                    }`,
                    background: `radial-gradient(circle at 92% 8%, ${aurora.glow}, transparent 54%), linear-gradient(155deg, rgba(20, 32, 48, 0.86), rgba(11, 18, 28, 0.94))`,
                    color: '#edf6ff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    boxShadow: isHovered
                      ? `0 10px 26px rgba(3, 8, 18, 0.45), 0 0 18px ${aurora.glow}`
                      : '0 6px 18px rgba(3, 8, 18, 0.26)',
                    transition:
                      'border-color 0.2s ease, box-shadow 0.2s ease, transform 0.12s ease',
                    minWidth: 0,
                  }}
                >
                  <div className="row-between" style={{ width: '100%' }}>
                    <span
                      style={{
                        fontWeight: 600,
                        fontSize: '0.96rem',
                        color: '#f1f7fd',
                        letterSpacing: '0.01em',
                      }}
                    >
                      {session.title}
                    </span>
                    <span
                      className="mono"
                      style={{
                        fontSize: '0.71rem',
                        fontWeight: 600,
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: aurora.badgeBg,
                        border: `1px solid ${aurora.border}`,
                        color: aurora.badgeColor,
                        flexShrink: 0,
                      }}
                    >
                      {durationMin} min
                    </span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.82rem',
                      lineHeight: 1.45,
                      color: '#9bb2c9',
                    }}
                  >
                    {session.subtitle}
                  </p>

                  <div className="row" style={{ gap: 6, marginTop: 2 }}>
                    <span
                      className="mono"
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        padding: '3px 8px',
                        borderRadius: 999,
                        border: '1px solid rgba(136, 194, 224, 0.16)',
                        background: 'rgba(8, 14, 22, 0.56)',
                        color: '#94aec7',
                      }}
                    >
                      Respiro {formatBreathSchema(session.breath)}
                    </span>
                    <span
                      className="mono"
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        padding: '3px 8px',
                        borderRadius: 999,
                        border: '1px solid rgba(136, 194, 224, 0.16)',
                        background: 'rgba(8, 14, 22, 0.56)',
                        color: '#94aec7',
                      }}
                    >
                      {formatMmSs(session.durationSec)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // STEP 2: Luxury Open-Stage Breathing Player
  const musicOn = !musicState.muted;
  const isFreshPreStart =
    !isCompleted && !activeCueText && elapsedSec <= 0.05;

  return (
    <section
      aria-label={`Sessione Zen: ${activeSession.title}`}
      style={{
        position: 'relative',
        borderRadius: 22,
        padding: '8px 10px 16px',
        border: '1px solid rgba(140, 205, 228, 0.1)',
        background:
          'radial-gradient(ellipse 88% 58% at 50% 42%, rgba(22, 74, 98, 0.24), rgba(10, 18, 30, 0.86) 62%, rgba(7, 12, 20, 0.96) 100%)',
        boxShadow: '0 22px 52px rgba(2, 6, 14, 0.48)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 10,
        minHeight: 'min(560px, calc(100dvh - 154px))',
        overflow: 'hidden',
        minWidth: 0,
      }}
    >
      {/* Thin Top Bar: <- Modalità · Session Title · MM:SS / MM:SS */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          paddingBottom: 8,
          borderBottom: '1px solid rgba(148, 204, 228, 0.12)',
          minWidth: 0,
        }}
      >
        <button
          type="button"
          onClick={handleBackToModes}
          onMouseEnter={() => setHoveredControl('back')}
          onMouseLeave={() => setHoveredControl(null)}
          style={{
            minHeight: 44,
            padding: '6px 8px',
            borderRadius: 999,
            border: '1px solid transparent',
            background:
              hoveredControl === 'back'
                ? 'rgba(148, 204, 228, 0.08)'
                : 'transparent',
            color: hoveredControl === 'back' ? '#eef7ff' : '#9fb6cd',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.82rem',
            fontWeight: 500,
            flexShrink: 0,
            whiteSpace: 'nowrap',
            transition: 'color 0.18s ease, background-color 0.18s ease',
          }}
        >
          <ArrowLeft size={15} strokeWidth={1.9} aria-hidden="true" />
          <span>Modalità</span>
        </button>

        <div
          style={{
            flex: 1,
            minWidth: 0,
            textAlign: 'center',
            fontSize: '0.88rem',
            fontWeight: 500,
            letterSpacing: '0.01em',
            color: '#e2effa',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            padding: '0 4px',
          }}
        >
          {activeSession.title}
        </div>

        <div
          className="mono"
          style={{
            fontSize: '0.78rem',
            fontWeight: 500,
            color: '#9db6cf',
            flexShrink: 0,
            whiteSpace: 'nowrap',
            paddingRight: 4,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatMmSs(elapsedSec)} / {formatMmSs(activeSession.durationSec)}
        </div>
      </header>

      {/* Center Airy Breathing Lotus Stage (No Heavy Box) */}
      <div
        style={{
          flex: '1 1 auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '4px 0',
          minWidth: 0,
        }}
      >
        <BreathingOrb
          pattern={activeSession.breath}
          running={running}
          elapsedSec={elapsedSec}
          onToggleRun={handleToggleRun}
        />
      </div>

      {/* Whisper Guidance Cue Below the Orb */}
      <div
        style={{
          minHeight: 48,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 10px',
        }}
      >
        {renderedWhisper && (
          <p
            aria-live="polite"
            style={{
              margin: 0,
              maxWidth: 320,
              textAlign: 'center',
              fontSize: '0.92rem',
              lineHeight: 1.5,
              fontWeight: 400,
              letterSpacing: '0.01em',
              color: isCompleted
                ? '#99f6e4'
                : isFreshPreStart
                  ? 'rgba(174, 202, 224, 0.68)'
                  : 'rgba(232, 244, 252, 0.9)',
              opacity: whisperVisible ? 1 : 0,
              transform: whisperVisible ? 'translateY(0)' : 'translateY(4px)',
              transition: 'opacity 520ms ease, transform 520ms ease',
            }}
          >
            {renderedWhisper}
          </p>
        )}
      </div>

      {/* Bottom Slim Dark-Glass Pill Bar + Subtle Track Info */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
          width: '100%',
        }}
      >
        <nav
          aria-label="Controlli sessione Zen"
          style={{
            width: '100%',
            maxWidth: 336,
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            alignItems: 'center',
            gap: 2,
            padding: '4px 6px',
            borderRadius: 9999,
            background: 'rgba(9, 15, 24, 0.74)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(148, 204, 228, 0.16)',
            boxShadow:
              '0 12px 30px rgba(2, 6, 14, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
          }}
        >
          <button
            type="button"
            onClick={handleToggleVoice}
            onMouseEnter={() => setHoveredControl('voice')}
            onMouseLeave={() => setHoveredControl(null)}
            aria-pressed={voiceEnabled}
            aria-label={
              voiceEnabled
                ? 'Voce guida attiva, premi per disattivare'
                : 'Voce guida disattivata, premi per attivare'
            }
            style={{
              minHeight: 46,
              minWidth: 0,
              padding: '6px 1px',
              borderRadius: 9999,
              border: 'none',
              background:
                hoveredControl === 'voice'
                  ? 'rgba(148, 204, 228, 0.1)'
                  : voiceEnabled
                    ? 'rgba(34, 211, 238, 0.08)'
                    : 'transparent',
              color: voiceEnabled ? '#9cecf7' : '#7389a1',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              transition: 'background-color 0.18s ease, color 0.18s ease',
            }}
          >
            {voiceEnabled ? (
              <Volume2 size={16} strokeWidth={1.85} aria-hidden="true" />
            ) : (
              <VolumeX size={16} strokeWidth={1.85} aria-hidden="true" />
            )}
            <span
              style={{
                fontSize: '0.62rem',
                fontWeight: 600,
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '100%',
              }}
            >
              Voce
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleMusic}
            onMouseEnter={() => setHoveredControl('music')}
            onMouseLeave={() => setHoveredControl(null)}
            aria-pressed={musicOn}
            aria-label={
              musicOn
                ? 'Musica ambient attiva, premi per disattivare'
                : 'Musica ambient disattivata, premi per attivare'
            }
            style={{
              minHeight: 46,
              minWidth: 0,
              padding: '6px 1px',
              borderRadius: 9999,
              border: 'none',
              background:
                hoveredControl === 'music'
                  ? 'rgba(148, 204, 228, 0.1)'
                  : musicOn
                    ? 'rgba(45, 212, 191, 0.08)'
                    : 'transparent',
              color: musicOn ? '#99f6e4' : '#7389a1',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              transition: 'background-color 0.18s ease, color 0.18s ease',
            }}
          >
            <Music size={16} strokeWidth={1.85} aria-hidden="true" />
            <span
              style={{
                fontSize: '0.62rem',
                fontWeight: 600,
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '100%',
              }}
            >
              Musica
            </span>
          </button>

          <button
            type="button"
            onClick={handleNextTrack}
            onMouseEnter={() => setHoveredControl('next')}
            onMouseLeave={() => setHoveredControl(null)}
            aria-label="Altra traccia"
            style={{
              minHeight: 46,
              minWidth: 0,
              padding: '6px 1px',
              borderRadius: 9999,
              border: 'none',
              background:
                hoveredControl === 'next'
                  ? 'rgba(148, 204, 228, 0.1)'
                  : 'transparent',
              color: hoveredControl === 'next' ? '#e2f2ff' : '#a2bacf',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              transition: 'background-color 0.18s ease, color 0.18s ease',
            }}
          >
            <SkipForward size={16} strokeWidth={1.85} aria-hidden="true" />
            <span
              style={{
                fontSize: '0.61rem',
                fontWeight: 600,
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '100%',
              }}
            >
              Altra traccia
            </span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            onMouseEnter={() => setHoveredControl('reset')}
            onMouseLeave={() => setHoveredControl(null)}
            aria-label="Reset sessione"
            style={{
              minHeight: 46,
              minWidth: 0,
              padding: '6px 1px',
              borderRadius: 9999,
              border: 'none',
              background:
                hoveredControl === 'reset'
                  ? 'rgba(148, 204, 228, 0.1)'
                  : 'transparent',
              color: hoveredControl === 'reset' ? '#e2f2ff' : '#a2bacf',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              transition: 'background-color 0.18s ease, color 0.18s ease',
            }}
          >
            <RotateCcw size={16} strokeWidth={1.85} aria-hidden="true" />
            <span
              style={{
                fontSize: '0.62rem',
                fontWeight: 600,
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '100%',
              }}
            >
              Reset
            </span>
          </button>
        </nav>

        {(musicState.currentTrack || !musicState.available) && (
          <div
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              fontSize: '0.68rem',
              color: musicState.currentTrack
                ? 'rgba(156, 196, 220, 0.72)'
                : 'rgba(251, 191, 36, 0.78)',
              textAlign: 'center',
            }}
          >
            {musicState.currentTrack ? (
              <>
                <Music size={11} aria-hidden="true" />
                <span>{musicState.currentTrack.title}</span>
              </>
            ) : (
              <span>Carica MP3 in public/audio/music/</span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
