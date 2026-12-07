import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Mic,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { AudioBar } from '../components/AudioBar';
import { LevelBadge } from '../components/LevelBadge';
import { VuMeterCanvas } from '../components/VuMeterCanvas';
import vuPhrasesData from '../data/vuPhrases.json';
import { DB_FLOOR } from '../dsp/agcEngine';
import { useAudioCue } from '../hooks/useAudioCue';
import { useMicrophoneAgc } from '../hooks/useMicrophoneAgc';
import type { AppRoute, VuPhrase } from '../types';
import { pickWithoutRecentRepeat } from '../utils/antiRepeat';

const ENABLE_SIM_MODE = true;

export interface VuMeterViewProps {
  onNavigate: (route: AppRoute) => void;
}

type VuBand = 'warn' | 'clip' | 'red';

const VU_PHRASES = vuPhrasesData as VuPhrase[];

function mapLevelToBand(level: number): VuBand {
  if (level >= 5) {
    return 'red';
  }
  if (level === 4) {
    return 'clip';
  }
  return 'warn';
}

function bandLabel(band: VuBand): string {
  switch (band) {
    case 'red':
      return 'RED';
    case 'clip':
      return 'CLIP';
    case 'warn':
      return 'WARN';
  }
}

export function VuMeterView({ onNavigate }: VuMeterViewProps) {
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

  const { playing, source, play, stop: stopAudio } = useAudioCue();

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [showParams, setShowParams] = useState<boolean>(false);
  const [lastPhrase, setLastPhrase] = useState<VuPhrase | null>(null);

  const voiceEnabledRef = useRef<boolean>(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;

  const isRunning = status === 'live' || status === 'simulation';

  const triggerBandPhrase = useCallback(
    (band: VuBand, speak: boolean) => {
      const filtered = VU_PHRASES.filter((item) => item.band === band);
      const pool = filtered.length > 0 ? filtered : VU_PHRASES;
      const chosen = pickWithoutRecentRepeat(pool, `vu-${band}`);
      if (!chosen) {
        return;
      }
      setLastPhrase(chosen);
      if (speak) {
        void play({
          audioPath: chosen.audioFile,
          fallbackText: chosen.text,
        });
      }
    },
    [play],
  );

  // Trigger audio cue only when alert fires while Voice is ON
  useEffect(() => {
    if (!metrics.shouldTriggerAlert || !voiceEnabledRef.current) {
      return;
    }
    const band = mapLevelToBand(metrics.level);
    triggerBandPhrase(band, true);
  }, [metrics.shouldTriggerAlert, metrics.level, triggerBandPhrase]);

  // Cleanup audio cue on unmount
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const handleToggleVoice = () => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      voiceEnabledRef.current = next;
      if (!next) {
        stopAudio();
      }
      return next;
    });
  };

  const handleStopAll = () => {
    stop();
    stopAudio();
  };

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">VU Meter · Vocal Unstability</h2>
            <p className="panel-subtitle">
              ANDREA DSP™ AGC Monitor · {VU_PHRASES.length} cue vocali
            </p>
          </div>
          <LevelBadge level={metrics.level} compact />
        </div>

        <VuMeterCanvas
          smoothedDb={metrics.smoothedDb}
          peakHoldDb={metrics.peakHoldDb}
          thresholdDb={config.thresholdDb}
          baselineDb={config.baselineDb}
          isClipping={metrics.isClipping}
          isSimulation={status === 'simulation'}
        />

        <div className="vu-metrics-bar">
          <div className="vu-metric-cell">
            <span className="vu-metric-label">dBFS rel.</span>
            <span className="vu-metric-value" style={{ color: '#00E6FF' }}>
              {metrics.smoothedDb <= DB_FLOOR + 0.2
                ? '-∞'
                : `${metrics.smoothedDb.toFixed(1)} dB`}
            </span>
          </div>

          <div className="vu-metric-cell">
            <span className="vu-metric-label">Peak Hold</span>
            <span className="vu-metric-value" style={{ color: '#F6E29C' }}>
              {metrics.peakHoldDb <= DB_FLOOR + 0.2
                ? '-∞'
                : `${metrics.peakHoldDb.toFixed(1)} dB`}
            </span>
          </div>

          <LevelBadge level={metrics.level} compact />
        </div>

        <div className="vu-actions-grid">
          {isRunning ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleStopAll}
            >
              <Square size={16} aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                void startMicrophone();
              }}
              disabled={status === 'starting'}
            >
              <Mic size={16} aria-hidden="true" />
              <span>{status === 'starting' ? 'Avvio...' : 'Avvia Mic'}</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={startCalibration}
            disabled={!isRunning || metrics.isCalibrating}
          >
            <span>
              {metrics.isCalibrating
                ? `${Math.round(metrics.calibrationProgress * 100)}%`
                : 'Calibra 3s'}
            </span>
          </button>

          <button
            type="button"
            className={voiceEnabled ? 'btn btn-secondary' : 'btn btn-ghost'}
            onClick={handleToggleVoice}
            aria-pressed={voiceEnabled}
          >
            {voiceEnabled ? (
              <Volume2 size={16} aria-hidden="true" />
            ) : (
              <VolumeX size={16} aria-hidden="true" />
            )}
            <span>{voiceEnabled ? 'Voce ON' : 'Muto'}</span>
          </button>

          {ENABLE_SIM_MODE && (
            <button
              type="button"
              className={status === 'simulation' ? 'btn btn-amber' : 'btn btn-ghost'}
              onClick={() => {
                if (status === 'simulation') {
                  handleStopAll();
                } else {
                  startSimulation();
                }
              }}
            >
              <FlaskConical size={15} aria-hidden="true" />
              <span>Test Sim</span>
            </button>
          )}
        </div>

        {metrics.isCalibrating && (
          <div className="stack" style={{ gap: 6 }}>
            <div className="row-between" style={{ fontSize: '0.78rem' }}>
              <span className="muted">Calibrazione rumore ambiente (3s)...</span>
              <span className="mono" style={{ color: '#00E6FF' }}>
                {Math.round(metrics.calibrationProgress * 100)}%
              </span>
            </div>
            <div className="progress-bar">
              <div
                className="progress-bar-fill"
                style={{ width: `${Math.round(metrics.calibrationProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {status === 'error' && error && (
          <div className="status-banner status-err" role="alert">
            <span>{error}</span>
          </div>
        )}

        {ENABLE_SIM_MODE && status === 'simulation' && (
          <div className="sim-panel stack" style={{ gap: 10 }}>
            <div className="row-between">
              <span className="badge badge-gold mono">[SIMULAZIONE TEST]</span>
              <button
                type="button"
                className={simWaveEnabled ? 'chip chip-active' : 'chip'}
                style={{ minHeight: 36, padding: '4px 10px', fontSize: '0.76rem' }}
                onClick={() => setSimWaveEnabled(!simWaveEnabled)}
              >
                {simWaveEnabled ? 'Onda ON' : 'Onda OFF'}
              </button>
            </div>

            <div className="slider-row">
              <div className="slider-row-head">
                <label htmlFor="vu-sim-db">Livello simulato</label>
                <span className="mono" style={{ color: '#00E6FF' }}>
                  {simDb.toFixed(1)} dBFS
                </span>
              </div>
              <input
                id="vu-sim-db"
                className="slider-input"
                type="range"
                min={DB_FLOOR}
                max={0}
                step={0.5}
                value={simDb}
                onChange={(e) => setSimDb(Number(e.target.value))}
              />
            </div>

            <div className="row" style={{ gap: 6 }}>
              <span className="mono muted" style={{ fontSize: '0.72rem' }}>
                Test frase:
              </span>
              {(['warn', 'clip', 'red'] as const).map((band) => (
                <button
                  key={band}
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 36, padding: '4px 10px', fontSize: '0.76rem' }}
                  onClick={() => triggerBandPhrase(band, voiceEnabledRef.current)}
                >
                  {bandLabel(band)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <button
            type="button"
            className="accordion-btn"
            aria-expanded={showParams}
            aria-controls="vu-params-panel"
            onClick={() => setShowParams((prev) => !prev)}
          >
            <span className="row" style={{ gap: 8 }}>
              <SlidersHorizontal size={15} style={{ color: '#D4AF37' }} aria-hidden="true" />
              <span>
                Parametri DSP (Soglia {config.thresholdDb.toFixed(0)} dBFS)
              </span>
            </span>
            {showParams ? (
              <ChevronUp size={16} aria-hidden="true" />
            ) : (
              <ChevronDown size={16} aria-hidden="true" />
            )}
          </button>

          {showParams && (
            <div id="vu-params-panel" className="accordion-body">
              <div className="slider-row">
                <div className="slider-row-head">
                  <label htmlFor="vu-threshold">Threshold</label>
                  <span className="mono" style={{ color: '#F6E29C' }}>
                    {config.thresholdDb.toFixed(1)} dBFS
                  </span>
                </div>
                <input
                  id="vu-threshold"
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
                  <label htmlFor="vu-attack">Attack</label>
                  <span className="mono">{config.attackMs} ms</span>
                </div>
                <input
                  id="vu-attack"
                  className="slider-input"
                  type="range"
                  min={5}
                  max={250}
                  step={5}
                  value={config.attackMs}
                  onChange={(e) => updateConfig({ attackMs: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-row-head">
                  <label htmlFor="vu-release">Release</label>
                  <span className="mono">{config.releaseMs} ms</span>
                </div>
                <input
                  id="vu-release"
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
                  <label htmlFor="vu-cooldown">Cooldown</label>
                  <span className="mono">{config.cooldownSec} s</span>
                </div>
                <input
                  id="vu-cooldown"
                  className="slider-input"
                  type="range"
                  min={3}
                  max={30}
                  step={1}
                  value={config.cooldownSec}
                  onChange={(e) => updateConfig({ cooldownSec: Number(e.target.value) })}
                />
              </div>

              <div className="row-between">
                <span className="mono muted" style={{ fontSize: '0.74rem' }}>
                  Baseline: {config.baselineDb.toFixed(1)} dBFS
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={resetConfig}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {lastPhrase && (
          <div className="alert-toast stack" style={{ gap: 8 }}>
            <div className="row-between">
              <span className="badge badge-gold mono">
                CUE · {bandLabel(lastPhrase.band)}
              </span>
              {metrics.cooldownRemainingSec > 0 && (
                <span className="mono muted" style={{ fontSize: '0.72rem' }}>
                  Cooldown {Math.ceil(metrics.cooldownRemainingSec)}s
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: '0.94rem', fontWeight: 600 }}>
              {lastPhrase.text}
            </p>
            <AudioBar
              playing={playing}
              source={source}
              onPlay={() => {
                void play({
                  audioPath: lastPhrase.audioFile,
                  fallbackText: lastPhrase.text,
                });
              }}
              onStop={stopAudio}
              label="Riascolta"
            />
          </div>
        )}

        <div className="row-between" style={{ paddingTop: 2 }}>
          <span className="mono muted" style={{ fontSize: '0.72rem' }}>
            100% locale · dBFS relativi (nessun audio in rete)
          </span>

          {metrics.level >= 4 && (
            <button
              type="button"
              className="btn btn-amber"
              style={{ minHeight: 44, padding: '6px 12px', fontSize: '0.8rem' }}
              onClick={() => onNavigate({ view: 'zen', session: 'emergency-cooling' })}
            >
              <Wind size={15} aria-hidden="true" />
              <span>Passa a Zen Cooling</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
