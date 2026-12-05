export type EscalationLevel = 1 | 2 | 3 | 4 | 5;

export type ViewId =
  | 'agc'
  | 'calm'
  | 'zen'
  | 'diplomatic'
  | 'reset'
  | 'prep'
  | 'assisted'
  | 'cards'
  | 'log';

export type AppRoute = {
  view: ViewId;
  level?: EscalationLevel;
  session?: string;
  card?: string;
};

export type CalmContextTag = 'management' | 'smart-working' | 'code-debate' | 'ai-hype';

export type CalmPhrase = {
  id: string;
  level: EscalationLevel;
  tags: CalmContextTag[];
  text: string;
  actionHint: string;
  audioFile: string;
};

export type BreathPattern = {
  inhaleSec: number;
  holdSec: number;
  exhaleSec: number;
  restSec: number;
};

export type ZenCueStep = {
  atSec: number;
  text: string;
};

export type ZenSession = {
  id: string;
  title: string;
  subtitle: string;
  durationSec: number;
  breath: BreathPattern;
  audioFile: string;
  steps: ZenCueStep[];
};

export type CardCategory =
  | 'Prevention'
  | 'Self-Care'
  | 'Intervention'
  | 'Assisted'
  | 'Recovery'
  | 'Legendary';

export type DeckCard = {
  id: string;
  number: number;
  title: string;
  category: CardCategory;
  tagline: string;
  instruction: string;
  dspNote: string;
  qrSlug: string;
};

export type DiplomaticTone = 'diplomatic' | 'executive' | 'maximum-zen';

export type DiplomaticReplacement = {
  pattern: string;
  flags?: string;
  replacement: string;
  label: string;
  dbSaved: number;
};

export type DiplomaticRulesData = {
  replacements: DiplomaticReplacement[];
  absolutisms: DiplomaticReplacement[];
  toneOpeners: Record<DiplomaticTone, string[]>;
  toneClosers: Record<DiplomaticTone, string[]>;
  toneInstructions: Record<DiplomaticTone, string>;
};

export type DiplomaticResult = {
  rewritten: string;
  notes: string[];
  noiseReductionDb: number;
  promptForExternalAi: string;
};

export type MeetingPrepItem = {
  id: string;
  title: string;
  detail: string;
  dspMetaphor: string;
};

export type AssistedQuickAction = {
  id: string;
  label: string;
  description: string;
  level: EscalationLevel;
  text: string;
  audioFile: string;
};

export type MeetingPrepData = {
  checklist: MeetingPrepItem[];
  assistedActions: AssistedQuickAction[];
};

export type RecoveryLogEntry = {
  id: string;
  timestampIso: string;
  level: EscalationLevel;
  triggers: string[];
  whatWorked: string;
  incrementalStep: string;
  note: string;
};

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
