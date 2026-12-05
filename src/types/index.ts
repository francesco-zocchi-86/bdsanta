export type EscalationLevel = 1 | 2 | 3 | 4 | 5;

export type VuBand = 'warn' | 'clip' | 'red';

export type ViewId = 'vu' | 'zen' | 'reset';

export type AppRoute = {
  view: ViewId;
  session?: string;
  game?: string;
};

export type VuPhrase = {
  id: string;
  band: VuBand;
  text: string;
  audioFile: string;
};

export type BreathPattern = {
  inhaleSec: number;
  holdSec: number;
  exhaleSec: number;
  restSec: number;
};

export type ZenSlotCue = {
  id: string;
  text: string;
  audioFile: string;
};

export type ZenSession = {
  id: string;
  title: string;
  subtitle: string;
  durationSec: number;
  breath: BreathPattern;
  slots: {
    open: {
      atSec: number;
      variants: ZenSlotCue[];
    };
    mid: {
      atSec: number;
      variants: ZenSlotCue[];
    };
    end: {
      atSec: number;
      variants: ZenSlotCue[];
    };
  };
};

export type MusicTrack = {
  id: string;
  title: string;
  file: string;
};

export type GameCategory = 'scifi' | 'dsp' | 'hw' | 'code';

export type GameId =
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

export type AgcConfig = {
  thresholdDb: number;
  hysteresisDb: number;
  attackMs: number;
  releaseMs: number;
  cooldownSec: number;
  baselineDb: number;
};

export type FrameMetrics = {
  rms: number;
  peak: number;
  rmsDb: number;
  peakDb: number;
};

export type AgcStepResult = {
  smoothedDb: number;
  peakHoldDb: number;
  level: EscalationLevel;
  isClipping: boolean;
  shouldTriggerAlert: boolean;
  cooldownRemainingSec: number;
  isCalibrating: boolean;
  calibrationProgress: number;
};

export type PlaybackSource = 'file' | 'tts' | 'silent';

export type PlaybackRequest = {
  audioPath?: string;
  fallbackText: string;
  lang?: string;
  rate?: number;
};
