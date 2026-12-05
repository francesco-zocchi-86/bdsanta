import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { BreathingOrb } from '../components/BreathingOrb';
import zenSessionsRaw from '../data/zenSessions.json';
import { useAudioCue } from '../hooks/useAudioCue';
import type { ZenSession } from '../types';

export interface DailyZenViewProps {
  initialSessionId?: string;
  onSessionChange?: (sessionId: string) => void;
}

const zenSessions = zenSessionsRaw as ZenSession[];

function formatMmSs(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function findSessionOrDefault(id?: string): ZenSession {
  if (id) {
    const match = zenSessions.find((s) => s.id === id);
    if (match) {
      return match;
    }
  }
  return zenSessions[0];
}

export function DailyZenView({ initialSessionId, onSessionChange }: DailyZenViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    () => findSessionOrDefault(initialSessionId).id,
  );
  const [running, setRunning] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);

  const { source, play, stop: stopAudio } = useAudioCue();

  const lastTickRef = useRef<number | null>(null);
  const lastInitialRef = useRef<string | undefined>(initialSessionId);
  const spokenStepIndexRef = useRef<number>(-1);
  const usingFullAudioFileRef = useRef<boolean>(false);

  const selectedSession = useMemo(
    () => findSessionOrDefault(selectedId),
    [selectedId],
  );

  useEffect(() => {
    if (initialSessionId === lastInitialRef.current) {
      return;
    }
    lastInitialRef.current = initialSessionId;
    if (!initialSessionId) {
      return;
    }
    const found = zenSessions.find((s) => s.id === initialSessionId);
    if (found) {
      stopAudio();
      setRunning(false);
      setElapsedSec(0);
      spokenStepIndexRef.current = -1;
      usingFullAudioFileRef.current = false;
      setSelectedId(found.id);
    }
  }, [initialSessionId, stopAudio]);

  // Smooth RAF timer while running
  useEffect(() => {
    if (!running) {
      lastTickRef.current = null;
      return;
    }

    let rafId = 0;
    lastTickRef.current = performance.now();

    const loop = (now: number) => {
      const prev = lastTickRef.current ?? now;
      lastTickRef.current = now;
      const dtSec = Math.max(0, (now - prev) / 1000);

      setElapsedSec((current) => Math.min(selectedSession.durationSec, current + dtSec));

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [running, selectedSession.durationSec]);

  useEffect(() => {
    if (running && elapsedSec >= selectedSession.durationSec) {
      setRunning(false);
    }
  }, [running, elapsedSec, selectedSession.durationSec]);

  const currentStepIndex = useMemo(() => {
    const wholeSec = Math.floor(elapsedSec);
    let idx = 0;
    for (let i = 0; i < selectedSession.steps.length; i += 1) {
      if (selectedSession.steps[i].atSec <= wholeSec) {
        idx = i;
      }
    }
    return idx;
  }, [elapsedSec, selectedSession.steps]);

  const currentStep = selectedSession.steps[currentStepIndex] ?? null;

  // Trigger cue audio when reaching a new step while running
  useEffect(() => {
    if (!running || audioMuted || !currentStep) {
      return;
    }
    if (currentStepIndex <= spokenStepIndexRef.current) {
      return;
    }
    if (usingFullAudioFileRef.current) {
      spokenStepIndexRef.current = currentStepIndex;
      return;
    }

    spokenStepIndexRef.current = currentStepIndex;
    const tryAudioFile = currentStepIndex === 0 ? selectedSession.audioFile : undefined;

    void play({
      audioPath: tryAudioFile,
      fallbackText: currentStep.text,
    }).then((res) => {
      if (res.source === 'file') {
        usingFullAudioFileRef.current = true;
      }
    });
  }, [running, audioMuted, currentStepIndex, currentStep, selectedSession.audioFile, play]);

  const handleSelectSession = useCallback(
    (session: ZenSession) => {
      stopAudio();
      setRunning(false);
      setElapsedSec(0);
      spokenStepIndexRef.current = -1;
      usingFullAudioFileRef.current = false;
      setSelectedId(session.id);
      onSessionChange?.(session.id);
    },
    [stopAudio, onSessionChange],
  );

  const handleTogglePlay = () => {
    if (running) {
      setRunning(false);
      stopAudio();
      usingFullAudioFileRef.current = false;
      return;
    }
    if (elapsedSec >= selectedSession.durationSec) {
      setElapsedSec(0);
      spokenStepIndexRef.current = -1;
      usingFullAudioFileRef.current = false;
    }
    setRunning(true);
  };

  const handleReset = () => {
    setRunning(false);
    setElapsedSec(0);
    stopAudio();
    spokenStepIndexRef.current = -1;
    usingFullAudioFileRef.current = false;
  };

  const handleToggleMute = () => {
    setAudioMuted((prev) => {
      const next = !prev;
      if (next) {
        stopAudio();
        usingFullAudioFileRef.current = false;
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const remainingSec = Math.max(0, selectedSession.durationSec - elapsedSec);
  const progressPct =
    selectedSession.durationSec > 0
      ? Math.min(100, (elapsedSec / selectedSession.durationSec) * 100)
      : 0;

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">{selectedSession.title}</h2>
            <p className="panel-subtitle">{selectedSession.subtitle}</p>
          </div>
          <span className="badge badge-cyan mono">
            <Clock size={14} />
            <span>
              {formatMmSs(elapsedSec)} / {formatMmSs(selectedSession.durationSec)}
            </span>
          </span>
        </div>

        <BreathingOrb
          pattern={selectedSession.breath}
          running={running}
          elapsedSec={elapsedSec}
        />

        <div className="stack" style={{ gap: 6 }}>
          <div className="row-between" style={{ fontSize: '0.82rem' }}>
            <span className="muted">Avanzamento sessione</span>
            <span className="mono muted">Rimanente: -{formatMmSs(remainingSec)}</span>
          </div>
          <div className="progress-bar">
            <div className="progress-bar-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="row-between">
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleTogglePlay}
            >
              {running ? <Pause size={16} /> : <Play size={16} />}
              <span>
                {running
                  ? 'Pausa'
                  : elapsedSec >= selectedSession.durationSec
                    ? 'Ripeti'
                    : elapsedSec > 0
                      ? 'Riprendi'
                      : 'Avvia'}
              </span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleReset}
            >
              <RotateCcw size={16} />
              <span>Reset</span>
            </button>
          </div>

          <button
            type="button"
            className={audioMuted ? 'chip' : 'chip chip-active'}
            onClick={handleToggleMute}
            aria-pressed={!audioMuted}
          >
            {audioMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            <span>
              {audioMuted
                ? 'Audio Muto'
                : source === 'file'
                  ? 'Audio Locale'
                  : 'TTS Guida Attivo'}
            </span>
          </button>
        </div>

        {currentStep && (
          <div className="cue-box" aria-live="polite">
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="badge badge-cyan mono">
                Cue {currentStepIndex + 1}/{selectedSession.steps.length} · @
                {formatMmSs(currentStep.atSec)}
              </span>
            </div>
            <p style={{ margin: 0 }}>{currentStep.text}</p>
          </div>
        )}
      </section>

      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">Catalogo Sessioni Daily Zen (8)</h3>
            <p className="panel-subtitle">
              Protocolli audio-respiratori da 2 a 8 minuti per decompressione mirata
            </p>
          </div>
        </div>

        <div className="card-grid">
          {zenSessions.map((session) => {
            const isActive = session.id === selectedSession.id;
            return (
              <button
                key={session.id}
                type="button"
                className={isActive ? 'zen-session-card active' : 'zen-session-card'}
                onClick={() => handleSelectSession(session)}
              >
                <div className="row-between" style={{ width: '100%' }}>
                  <strong style={{ fontSize: '0.95rem' }}>{session.title}</strong>
                  <span className="badge mono">{Math.round(session.durationSec / 60)}m</span>
                </div>
                <span className="muted" style={{ fontSize: '0.82rem', lineHeight: 1.4 }}>
                  {session.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
