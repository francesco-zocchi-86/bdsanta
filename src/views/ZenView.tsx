import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Music,
  RotateCcw,
  SkipForward,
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

const ZEN_SESSIONS = zenSessionsData as ZenSession[];
const MUSIC_TRACKS = musicTracksData as MusicTrack[];
const SLOT_ORDER: readonly SlotKey[] = ['open', 'mid', 'end'];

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

  // Sync external initialSessionId changes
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

  const handleSelectSession = useCallback(
    (session: ZenSession) => {
      stopAudio();
      stopMusic();
      triggeredSlotsRef.current.clear();
      setRunning(false);
      setElapsedSec(0);
      setActiveCueText(null);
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

    const isFreshStart = elapsedSec <= 0.05 || elapsedSec >= activeSession.durationSec;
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

  // STEP 1: Mode Selection First
  if (!activeSession) {
    return (
      <div className="stack">
        <section className="panel stack">
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="panel-title">Zen · Breath &amp; Reset</h2>
              <p className="panel-subtitle">
                Scegli una modalità prima di iniziare la sessione
              </p>
            </div>
            <span className="badge badge-cyan">
              <Wind size={14} aria-hidden="true" />
              <span>{ZEN_SESSIONS.length} modalità</span>
            </span>
          </div>

          <div className="zen-mode-grid">
            {ZEN_SESSIONS.map((session) => {
              const durationMin = Math.max(1, Math.round(session.durationSec / 60));
              return (
                <button
                  key={session.id}
                  type="button"
                  className="zen-mode-card"
                  onClick={() => handleSelectSession(session)}
                >
                  <div className="row-between" style={{ width: '100%' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                      {session.title}
                    </span>
                    <span className="badge badge-cyan mono">
                      {durationMin} min
                    </span>
                  </div>

                  <p
                    className="muted"
                    style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.4 }}
                  >
                    {session.subtitle}
                  </p>

                  <div className="row" style={{ gap: 6, marginTop: 2 }}>
                    <span className="game-pill">
                      Respiro {formatBreathSchema(session.breath)}
                    </span>
                    <span className="game-pill">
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

  // STEP 2: Professional Player
  const isCompleted = elapsedSec >= activeSession.durationSec;
  const musicOn = !musicState.muted;

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="zen-player-bar">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 44, padding: '6px 10px', fontSize: '0.82rem' }}
            onClick={handleBackToModes}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Modalità</span>
          </button>

          <div
            style={{
              minWidth: 0,
              flex: 1,
              textAlign: 'center',
              padding: '0 4px',
            }}
          >
            <div
              style={{
                fontWeight: 700,
                fontSize: '0.9rem',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {activeSession.title}
            </div>
          </div>

          <span className="badge mono" style={{ flexShrink: 0 }}>
            {formatMmSs(elapsedSec)} / {formatMmSs(activeSession.durationSec)}
          </span>
        </div>

        <BreathingOrb
          pattern={activeSession.breath}
          running={running}
          elapsedSec={elapsedSec}
          onToggleRun={handleToggleRun}
        />

        {isCompleted && (
          <div className="status-banner status-ok">
            <span>Sessione completata. Respira lento prima di tornare al lavoro.</span>
          </div>
        )}

        {activeCueText && (
          <div className="zen-cue-pill" aria-live="polite">
            {activeCueText}
          </div>
        )}

        <div className="zen-controls-grid">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleReset}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            className={voiceEnabled ? 'btn btn-secondary' : 'btn btn-ghost'}
            onClick={handleToggleVoice}
            aria-pressed={voiceEnabled}
          >
            {voiceEnabled ? (
              <Volume2 size={15} aria-hidden="true" />
            ) : (
              <VolumeX size={15} aria-hidden="true" />
            )}
            <span>{voiceEnabled ? 'Voce ON' : 'Voce OFF'}</span>
          </button>

          <button
            type="button"
            className={musicOn ? 'btn btn-secondary' : 'btn btn-ghost'}
            onClick={handleToggleMusic}
            aria-pressed={musicOn}
          >
            <Music size={15} aria-hidden="true" />
            <span>{musicOn ? 'Musica ON' : 'Musica OFF'}</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleNextTrack}
          >
            <SkipForward size={15} aria-hidden="true" />
            <span>Altra traccia</span>
          </button>
        </div>

        {(musicState.currentTrack || !musicState.available) && (
          <div className="row-between" style={{ justifyContent: 'center' }}>
            {musicState.currentTrack ? (
              <span className="badge mono" style={{ fontSize: '0.72rem' }}>
                <Music size={12} aria-hidden="true" />
                <span>{musicState.currentTrack.title}</span>
              </span>
            ) : (
              <span className="badge badge-amber mono" style={{ fontSize: '0.72rem' }}>
                Carica MP3 in public/audio/music/
              </span>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
