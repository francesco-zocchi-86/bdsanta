import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Lock,
  Mic,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Square,
  Waves,
} from 'lucide-react';
import { LevelBadge } from '../components/LevelBadge';
import { VuMeterCanvas } from '../components/VuMeterCanvas';
import calmPhrasesRaw from '../data/calmPhrases.json';
import { useAudioCue } from '../hooks/useAudioCue';
import { useMicrophoneAgc } from '../hooks/useMicrophoneAgc';
import type { AppRoute, CalmPhrase, EscalationLevel } from '../types';
import { pickWithoutRecentRepeat } from '../utils/antiRepeat';
import { safeGetJson, safeSetJson } from '../utils/storage';

export interface AgcViewProps {
  onNavigate: (route: AppRoute) => void;
}

const calmPhrases = calmPhrasesRaw as CalmPhrase[];
const SILENT_MODE_KEY = 'agc-silent-mode';

type AlertNotice = {
  phrase: CalmPhrase;
  level: EscalationLevel;
  timeLabel: string;
};

export function AgcView({ onNavigate }: AgcViewProps) {
  const {
    status,
    error,
    config,
    metrics,
    simDb,
    simWaveEnabled,
    startMicrophone,
    startSimulation,
    stop,
    setSimDb,
    setSimWaveEnabled,
    updateConfig,
    resetConfig,
    startCalibration,
  } = useMicrophoneAgc();

  const { playing, play, stop: stopAudio } = useAudioCue();

  const [silentMode, setSilentMode] = useState<boolean>(() =>
    safeGetJson<boolean>(SILENT_MODE_KEY, false),
  );
  const silentModeRef = useRef<boolean>(silentMode);
  const [dspExpanded, setDspExpanded] = useState<boolean>(true);
  const [lastAlert, setLastAlert] = useState<AlertNotice | null>(null);

  useEffect(() => {
    silentModeRef.current = silentMode;
  }, [silentMode]);

  useEffect(() => () => stopAudio(), [stopAudio]);

  const toggleSilentMode = () => {
    setSilentMode((prev) => {
      const next = !prev;
      silentModeRef.current = next;
      safeSetJson(SILENT_MODE_KEY, next);
      if (next && playing) {
        stopAudio();
      }
      return next;
    });
  };

  useEffect(() => {
    if (!metrics.shouldTriggerAlert) {
      return;
    }

    const levelPool = calmPhrases.filter((item) => item.level === metrics.level);
    const candidates = levelPool.length > 0 ? levelPool : calmPhrases;
    const picked = pickWithoutRecentRepeat(candidates, `agc-alert-l${metrics.level}`);
    if (!picked) {
      return;
    }

    const nowLabel = new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setLastAlert({
      phrase: picked,
      level: metrics.level,
      timeLabel: nowLabel,
    });

    if (!silentModeRef.current) {
      void play({
        audioPath: picked.audioFile,
        fallbackText: picked.text,
      });
    }
  }, [metrics, play]);

  const isRunning = status === 'live' || status === 'simulation';
  const isSimulation = status === 'simulation';
  const calibrationPct = Math.round(metrics.calibrationProgress * 100);

  const handleStop = () => {
    stopAudio();
    stop();
  };

  return (
    <div className="stack">
      <div className="privacy-banner" role="note">
        <Lock size={16} style={{ flexShrink: 0, color: 'var(--accent)' }} />
        <span>
          100% locale — nessun audio inviato in rete; livelli espressi in dBFS relativi (non
          dB SPL certificati).
        </span>
      </div>

      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">Console AGC &amp; Headroom</h2>
            <p className="panel-subtitle">
              Monitoraggio dinamico in tempo reale della pressione vocale
            </p>
          </div>
          <LevelBadge level={metrics.level} />
        </div>

        <VuMeterCanvas
          smoothedDb={metrics.smoothedDb}
          peakHoldDb={metrics.peakHoldDb}
          thresholdDb={config.thresholdDb}
          baselineDb={config.baselineDb}
          isClipping={metrics.isClipping}
          isSimulation={isSimulation}
        />

        <div className="telemetry-grid">
          <div className="telemetry-cell">
            <span className="telemetry-label">Livello RMS</span>
            <span className="telemetry-value">{metrics.smoothedDb.toFixed(1)} dBFS rel.</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Peak Hold</span>
            <span className="telemetry-value">{metrics.peakHoldDb.toFixed(1)} dBFS</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Stato</span>
            <span
              className="telemetry-value"
              style={{ color: metrics.isClipping ? 'var(--level-5)' : 'var(--accent)' }}
            >
              {metrics.isClipping ? 'CLIPPING' : status.toUpperCase()}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">Cooldown</span>
            <span className="telemetry-value">
              {metrics.cooldownRemainingSec > 0
                ? `${metrics.cooldownRemainingSec.toFixed(1)}s`
                : 'Pronto'}
            </span>
          </div>
        </div>

        {error && (
          <div className="badge-danger" style={{ padding: '10px 12px', borderRadius: 10 }}>
            <strong>Microfono non disponibile:</strong> {error}
          </div>
        )}

        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              void startMicrophone();
            }}
            disabled={status === 'starting' || status === 'live'}
          >
            <Mic size={16} />
            <span>{status === 'starting' ? 'Avvio...' : 'Attiva Microfono'}</span>
          </button>

          <button
            type="button"
            className="btn btn-amber"
            onClick={startSimulation}
            disabled={status === 'simulation'}
          >
            <Waves size={16} />
            <span>Simulazione</span>
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={handleStop}
            disabled={!isRunning && status !== 'starting'}
          >
            <Square size={16} />
            <span>Stop</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={startCalibration}
            disabled={!isRunning || metrics.isCalibrating}
          >
            <span>{metrics.isCalibrating ? `Calibra (${calibrationPct}%)` : 'Calibra (3s)'}</span>
          </button>
        </div>

        {metrics.isCalibrating && (
          <div className="stack" style={{ gap: 6 }}>
            <div className="row-between" style={{ fontSize: '0.82rem' }}>
              <span className="muted">Calibrazione rumore ambientale in corso (parla normale o stai in silenzio)...</span>
              <span className="mono">{calibrationPct}%</span>
            </div>
            <div className="progress-bar" aria-label="Progresso calibrazione">
              <div className="progress-bar-fill" style={{ width: `${calibrationPct}%` }} />
            </div>
          </div>
        )}

        <div className="row-between">
          <button
            type="button"
            className={silentMode ? 'chip chip-active' : 'chip'}
            onClick={toggleSilentMode}
            aria-pressed={silentMode}
          >
            {silentMode ? <BellOff size={15} /> : <Bell size={15} />}
            <span>{silentMode ? 'Silent Mode (solo visivo)' : 'Audio Alert attivo'}</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ view: 'calm', level: metrics.level })}
          >
            <ShieldAlert size={16} />
            <span>Apri Emergency Calm (Livello {metrics.level})</span>
          </button>
        </div>
      </section>

      {isSimulation && (
        <section className="sim-panel stack" aria-label="Controlli simulazione">
          <div className="row-between">
            <span className="badge badge-amber mono">[SIMULAZIONE]</span>
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              Segnale sintetico per testare soglie senza microfono
            </span>
          </div>

          <div className="slider-row">
            <div className="slider-row-head">
              <label htmlFor="sim-db-slider">Livello simulato (dBFS rel.)</label>
              <span className="mono">{simDb.toFixed(1)} dBFS</span>
            </div>
            <input
              id="sim-db-slider"
              className="slider-input"
              type="range"
              min={-55}
              max={0}
              step={0.5}
              value={simDb}
              onChange={(e) => setSimDb(Number(e.target.value))}
            />
          </div>

          <div className="row">
            <button
              type="button"
              className={simWaveEnabled ? 'chip chip-active' : 'chip'}
              onClick={() => setSimWaveEnabled(!simWaveEnabled)}
              aria-pressed={simWaveEnabled}
            >
              <Waves size={15} />
              <span>Onda vocale sintetica: {simWaveEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </section>
      )}

      {lastAlert && (
        <section className="alert-toast stack" aria-live="polite">
          <div className="row-between">
            <div className="row">
              <LevelBadge level={lastAlert.level} compact />
              <span className="mono muted" style={{ fontSize: '0.78rem' }}>
                Alert · {lastAlert.timeLabel}
              </span>
            </div>
            <span className="badge badge-amber">
              {silentMode ? 'Solo visivo' : 'Alert audio'}
            </span>
          </div>
          <p style={{ margin: 0, fontWeight: 600 }}>{lastAlert.phrase.text}</p>
          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
            Suggerimento: {lastAlert.phrase.actionHint}
          </p>
        </section>
      )}

      <section className="panel stack">
        <div className="row-between">
          <div className="row">
            <Sliders size={17} style={{ color: 'var(--accent)' }} />
            <h3 className="panel-title">Parametri DSP</h3>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={resetConfig}
              style={{ minHeight: 38, padding: '6px 10px', fontSize: '0.82rem' }}
            >
              <RotateCcw size={14} />
              <span>Reset parametri</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setDspExpanded((prev) => !prev)}
              aria-expanded={dspExpanded}
              style={{ minHeight: 38, padding: '6px 10px', fontSize: '0.82rem' }}
            >
              {dspExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              <span>{dspExpanded ? 'Comprimi' : 'Espandi'}</span>
            </button>
          </div>
        </div>

        {dspExpanded && (
          <div className="grid-2">
            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="dsp-threshold">Threshold (dBFS)</label>
                <span className="mono">{config.thresholdDb.toFixed(1)} dBFS</span>
              </div>
              <input
                id="dsp-threshold"
                className="slider-input"
                type="range"
                min={-36}
                max={-4}
                step={0.5}
                value={config.thresholdDb}
                onChange={(e) => updateConfig({ thresholdDb: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="dsp-attack">Attack (ms)</label>
                <span className="mono">{config.attackMs} ms</span>
              </div>
              <input
                id="dsp-attack"
                className="slider-input"
                type="range"
                min={10}
                max={250}
                step={5}
                value={config.attackMs}
                onChange={(e) => updateConfig({ attackMs: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="dsp-release">Release (ms)</label>
                <span className="mono">{config.releaseMs} ms</span>
              </div>
              <input
                id="dsp-release"
                className="slider-input"
                type="range"
                min={100}
                max={1500}
                step={20}
                value={config.releaseMs}
                onChange={(e) => updateConfig({ releaseMs: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="dsp-cooldown">Cooldown (s)</label>
                <span className="mono">{config.cooldownSec} s</span>
              </div>
              <input
                id="dsp-cooldown"
                className="slider-input"
                type="range"
                min={3}
                max={45}
                step={1}
                value={config.cooldownSec}
                onChange={(e) => updateConfig({ cooldownSec: Number(e.target.value) })}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
