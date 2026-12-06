import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../components/VirtualJoypad';
import { ChiptuneSynth } from '../utils/chiptune';

type MissionId = 'docking' | 'miller' | 'mann' | 'slingshot';
type MissionPhase = 'briefing' | 'playing' | 'won' | 'lost';
type Tone = 'cyan' | 'amber' | 'green' | 'danger' | 'neutral';
type JoypadTone = 'amber' | 'cyan' | 'green' | 'danger';

interface HudMetric {
  label: string;
  value: string;
  tone: Tone;
}

interface HudSnapshot {
  phase: MissionPhase;
  metrics: [HudMetric, HudMetric, HudMetric];
  pillText: string;
  pillTone: Tone;
  outcomeTitle: string;
  outcomeBody: string;
}

interface MissionMeta {
  id: MissionId;
  shortLabel: string;
  title: string;
  line1: string;
  line2: string;
  joke: string;
  joypadMode: '4way' | '2way';
  labelA: string;
  labelB: string;
  toneA: JoypadTone;
  toneB: JoypadTone;
  winTitle: string;
  winBody: string;
  loseTitle: string;
  loseBody: string;
}

interface ImageAsset {
  img: HTMLImageElement | null;
  ready: boolean;
}

interface Star2D {
  nx: number;
  ny: number;
  size: number;
  alpha: number;
  tint: string;
}

interface DiskMote {
  orbitR: number;
  angle: number;
  speed: number;
  size: number;
  alpha: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingTag {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface MillerItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vRot: number;
  kind: 'fuel' | 'debris';
}

interface DetachedStage {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  active: boolean;
}

interface IceBlock {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  rot: number;
  vRot: number;
  label: string;
  verts: Array<{ x: number; y: number }>;
}

interface LaserBolt {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  overdrive: boolean;
}

interface SlingshotBuoy {
  rx: number;
  ry: number;
  collected: boolean;
  label: string;
}

interface HoleSpec {
  name: string;
  launchDx: number;
  launchDy: number;
  defaultAngle: number;
  defaultPower: number;
  buoys: ReadonlyArray<{ rx: number; ry: number; label: string }>;
}

interface SimState {
  mission: MissionId;
  phase: MissionPhase;
  time: number;
  stageW: number;
  stageH: number;
  shake: number;
  particles: Particle[];
  tags: FloatingTag[];
  loseReasonOverride: string | null;

  // M1: 67 RPM Docking
  rangerRpm: number;
  rpmVel: number;
  enduranceAngle: number;
  horizonRoll: number;
  crosshairX: number;
  crosshairY: number;
  crosshairVy: number;
  lockProgress: number;
  lockReadyChimed: boolean;
  m1Hull: number;
  m1Invuln: number;

  // M2: Miller's Wave Escape
  m2X: number;
  m2Y: number;
  m2Vx: number;
  m2Vy: number;
  m2GraceTimer: number;
  m2Fuel: number;
  m2Staged: boolean;
  m2StageDrop: DetachedStage | null;
  m2Progress: number;
  m2EarthYears: number;
  m2Hull: number;
  m2Invuln: number;
  m2WaveX: number;
  m2Items: MillerItem[];
  m2SpawnTimer: number;

  // M3: Mann's Ice Fall
  m3TurretAngle: number;
  m3FireCooldown: number;
  m3OverdriveTimer: number;
  m3OverdriveCharge: number;
  m3Blocks: IceBlock[];
  m3Bolts: LaserBolt[];
  m3Destroyed: number;
  m3Hull: number;
  m3Invuln: number;
  m3SpawnTimer: number;
  m3LabelCursor: number;

  // M4: Black Hole Slingshot
  m4Hole: 1 | 2 | 3;
  m4SubState: 'aiming' | 'flying' | 'holeClear';
  m4HoleClearTimer: number;
  m4AngleDeg: number;
  m4Power: number;
  m4ShotsUsed: number;
  m4MaxShots: number;
  m4TotalShots: number;
  m4ProbeX: number;
  m4ProbeY: number;
  m4ProbeVx: number;
  m4ProbeVy: number;
  m4Trail: Array<{ x: number; y: number }>;
  m4FlightTime: number;
  m4Buoys: SlingshotBuoy[];
  m4BhX: number;
  m4BhY: number;
  m4Rs: number;
  m4Unit: number;
}

const MISSIONS: readonly [MissionMeta, MissionMeta, MissionMeta, MissionMeta] = [
  {
    id: 'docking',
    shortLabel: '1·67 RPM',
    title: 'M1 · 67 RPM DOCKING',
    line1: '← → regola il roll fino a 67.0 RPM (B: STAB frena la rotazione).',
    line2: '↑ ↓ centra il mirino sul mozzo; quando il Lock è verde premi A: DOCK!',
    joke: 'A 67 RPM su 64m di diametro i moduli esterni subiscono 160 g: nel film nessuno sviene, qui sì!',
    joypadMode: '4way',
    labelA: 'DOCK',
    labelB: 'STAB',
    toneA: 'green',
    toneB: 'cyan',
    winTitle: 'DOCKED ✓ — It’s Necessary!',
    winBody:
      'Aggancio perfetto a 67.0 RPM! Peccato che a 160,8 g i tuoi astronauti siano diventati marmellata relativistica ancora prima della musica epica.',
    loseTitle: 'COLLARE TRANCATO A 160 G',
    loseBody:
      'Senza sincronia esatta a 67 RPM la forza centrifuga ti scaraventa contro il bordo dell’Endurance.',
  },
  {
    id: 'miller',
    shortLabel: '2·Miller',
    title: 'M2 · MILLER’S WAVE ESCAPE',
    line1: 'Tieni A: BURN per salire contro 1.3g · ← → schiva detriti e prendi celle Δv.',
    line2: 'Sotto il 50% fuel premi B: STAGE per sganciare il 1° stadio verso l’orbita!',
    joke: 'Onda da 1.2 km su acqua alle ginocchia e Ranger SSTO che decolla da 1.3g come un taxi: qui serve uno stage vero!',
    joypadMode: '4way',
    labelA: 'BURN',
    labelB: 'STAGE',
    toneA: 'amber',
    toneB: 'cyan',
    winTitle: 'ORBITA ENDURANCE ✓',
    winBody:
      'Fuga riuscita con staging vero! Sulla Terra intanto sono passati decenni mentre Hollywood usava un serbatoio magico SSTO.',
    loseTitle: 'TRAVOLTO DALL’ONDA MAREALE',
    loseBody:
      'La parete d’acqua da 1 km (impossibile su oceano basso senza frangere) ha raggiunto il Ranger prima dell’uscita orbitale.',
  },
  {
    id: 'mann',
    shortLabel: '3·Mann',
    title: 'M3 · MANN’S ICE FALL',
    line1: '← → (o tocca lo schermo) ruota la torretta laser del Ranger.',
    line2: 'A: LASER · B: RAPID overdrive! Distruggi 14 ghiacci prima che rompano i 3 scudi.',
    joke: 'Le famose “nuvole di ghiaccio solido” (917 kg/m³ in aria da 1.5 kg/m³) obbediscono finalmente ad Archimede e ti cascano in testa!',
    joypadMode: '2way',
    labelA: 'LASER',
    labelB: 'RAPID',
    toneA: 'cyan',
    toneB: 'amber',
    winTitle: 'ARCHIMEDE VENDICATO ✓',
    winBody:
      '14/14 blocchi sublimati! Il ghiaccio a 917 kg/m³ non galleggia nell’aria nemmeno con il budget IMAX di Nolan.',
    loseTitle: 'SCUDI SFONDATI DAL GHIACCIO',
    loseBody:
      'Il principio di Archimede ha presentato il conto: le “nuvole solide” pesano tonnellate e non perdonano.',
  },
  {
    id: 'slingshot',
    shortLabel: '4·Slingshot',
    title: 'M4 · BLACK HOLE SLINGSHOT',
    line1: '← → Angolo, ↑ ↓ Potenza (o trascina sul canvas) seguendo l’arco tratteggiato.',
    line2: 'A: LAUNCH lancia la sonda per prendere 3 boe in 3 orbite (B: RESET richiama).',
    joke: 'Fionda gravitazionale reale (Paczyński-Wiita): se entri nell’orizzonte degli eventi nessuna libreria 5D ti salva!',
    joypadMode: '4way',
    labelA: 'LAUNCH',
    labelB: 'RESET',
    toneA: 'amber',
    toneB: 'cyan',
    winTitle: 'MAESTRO DELLE FIONDE ✓',
    winBody:
      'Tutte e 3 le orbite completate sfruttando la curvatura relativistica di Gargantua senza nemmeno un tesseract!',
    loseTitle: 'ORIZZONTE SUPERATO',
    loseBody: 'Nessuna libreria 5D trovata: solo spaghettificazione!',
  },
];

const SLINGSHOT_HOLES: readonly [HoleSpec, HoleSpec, HoleSpec] = [
  {
    name: 'GRAVITY ASSIST 101',
    launchDx: -0.43,
    launchDy: 0.28,
    defaultAngle: -42,
    defaultPower: 52,
    buoys: [
      { rx: -0.24, ry: -0.02, label: 'B1' },
      { rx: 0.04, ry: -0.17, label: 'B2' },
      { rx: 0.34, ry: -0.09, label: 'B3' },
    ],
  },
  {
    name: 'ORBITA RETROGRADA',
    launchDx: -0.43,
    launchDy: -0.25,
    defaultAngle: 36,
    defaultPower: 64,
    buoys: [
      { rx: -0.22, ry: 0.06, label: 'B1' },
      { rx: 0.08, ry: 0.21, label: 'B2' },
      { rx: 0.36, ry: 0.22, label: 'B3' },
    ],
  },
  {
    name: 'DOPPLER HAIRPIN',
    launchDx: -0.43,
    launchDy: 0.28,
    defaultAngle: -46,
    defaultPower: 58,
    buoys: [
      { rx: -0.05, ry: -0.16, label: 'B1' },
      { rx: 0.2, ry: -0.03, label: 'B2' },
      { rx: 0.3, ry: 0.16, label: 'B3' },
    ],
  },
];

const ICE_LABELS: readonly string[] = [
  '917 kg/m³',
  'ARCHIMEDE!',
  'BUOYANCY FAIL',
  'NO AEROGEL',
  'ρ = 0.92',
  'GRAVITÀ!',
];

const INITIAL_JOYPAD: JoypadState = {
  up: false,
  down: false,
  left: false,
  right: false,
  x: 0,
  y: 0,
  actionA: false,
  actionB: false,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createSeededRng(initialSeed: number): () => number {
  let seed = initialSeed;
  return (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function createStars(count: number): Star2D[] {
  const tints = ['#e2e8f0', '#bae6fd', '#fde68a', '#cbd5e1'];
  const list: Star2D[] = [];
  const rand = createSeededRng(48271);
  for (let i = 0; i < count; i += 1) {
    list.push({
      nx: rand(),
      ny: rand(),
      size: 0.65 + rand() * 1.35,
      alpha: 0.25 + rand() * 0.65,
      tint: tints[Math.floor(rand() * tints.length)] ?? '#e2e8f0',
    });
  }
  return list;
}

function createDiskMotes(count: number): DiskMote[] {
  const motes: DiskMote[] = [];
  const rand = createSeededRng(91823);
  for (let i = 0; i < count; i += 1) {
    motes.push({
      orbitR: 1.15 + rand() * 1.9,
      angle: rand() * Math.PI * 2,
      speed: 0.28 + rand() * 0.62,
      size: 0.8 + rand() * 1.7,
      alpha: 0.3 + rand() * 0.6,
    });
  }
  return motes;
}

function makeIcePoly(r: number, seedVal: number): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const sides = 7;
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    const jitter = 0.74 + 0.26 * Math.abs(Math.sin(seedVal * 3.1 + i * 2.3));
    pts.push({
      x: Math.cos(a) * r * jitter,
      y: Math.sin(a) * r * jitter * 0.86,
    });
  }
  return pts;
}

function stepSlingshotPhysics(
  x: number,
  y: number,
  vx: number,
  vy: number,
  bhX: number,
  bhY: number,
  rs: number,
  unit: number,
  dt: number,
): { x: number; y: number; vx: number; vy: number; r: number } {
  const dx = x - bhX;
  const dy = y - bhY;
  const r = Math.max(rs * 0.5, Math.hypot(dx, dy));
  const gm = unit * unit * unit * 0.015;
  const denom = Math.max(unit * 0.025, r - rs);
  const mag = gm / (denom * denom);
  const ax = -(dx / r) * mag;
  const ay = -(dy / r) * mag;
  return {
    x: x + vx * dt + 0.5 * ax * dt * dt,
    y: y + vy * dt + 0.5 * ay * dt * dt,
    vx: vx + ax * dt,
    vy: vy + ay * dt,
    r,
  };
}

function getSlingshotGeometry(w: number, h: number): {
  bhX: number;
  bhY: number;
  rs: number;
  unit: number;
} {
  const unit = Math.min(w, h);
  return {
    bhX: w * 0.54,
    bhY: h * 0.47,
    rs: unit * 0.102,
    unit,
  };
}

function setupSlingshotHole(sim: SimState, hole: 1 | 2 | 3): void {
  const spec = SLINGSHOT_HOLES[hole - 1] ?? SLINGSHOT_HOLES[0];
  const geo = getSlingshotGeometry(sim.stageW, sim.stageH);
  sim.m4Hole = hole;
  sim.m4SubState = 'aiming';
  sim.m4HoleClearTimer = 0;
  sim.m4AngleDeg = spec.defaultAngle;
  sim.m4Power = spec.defaultPower;
  sim.m4ShotsUsed = 0;
  sim.m4BhX = geo.bhX;
  sim.m4BhY = geo.bhY;
  sim.m4Rs = geo.rs;
  sim.m4Unit = geo.unit;
  sim.m4ProbeX = geo.bhX + spec.launchDx * geo.unit;
  sim.m4ProbeY = geo.bhY + spec.launchDy * geo.unit;
  sim.m4ProbeVx = 0;
  sim.m4ProbeVy = 0;
  sim.m4Trail = [];
  sim.m4FlightTime = 0;
  sim.m4Buoys = spec.buoys.map((b) => ({
    rx: b.rx,
    ry: b.ry,
    collected: false,
    label: b.label,
  }));
}

function createSim(
  mission: MissionId,
  phase: MissionPhase,
  w: number,
  h: number,
): SimState {
  const geo = getSlingshotGeometry(w, h);
  const sim: SimState = {
    mission,
    phase,
    time: 0,
    stageW: w,
    stageH: h,
    shake: 0,
    particles: [],
    tags: [],
    loseReasonOverride: null,

    rangerRpm: 24.0,
    rpmVel: 0,
    enduranceAngle: 0,
    horizonRoll: 0,
    crosshairX: 0,
    crosshairY: 28,
    crosshairVy: 0,
    lockProgress: 0,
    lockReadyChimed: false,
    m1Hull: 3,
    m1Invuln: 0,

    m2X: w * 0.56,
    m2Y: h * 0.64,
    m2Vx: 0,
    m2Vy: 0,
    m2GraceTimer: 1.5,
    m2Fuel: 100,
    m2Staged: false,
    m2StageDrop: null,
    m2Progress: 0,
    m2EarthYears: 0,
    m2Hull: 3,
    m2Invuln: 0,
    m2WaveX: w * 0.14,
    m2Items: [
      {
        x: w * 0.78,
        y: h * 0.42,
        vx: -90,
        vy: 6,
        r: 12,
        rot: 0,
        vRot: 1.4,
        kind: 'fuel',
      },
      {
        x: w * 0.94,
        y: h * 0.28,
        vx: -102,
        vy: 8,
        r: 12,
        rot: 0.7,
        vRot: -1.6,
        kind: 'fuel',
      },
    ],
    m2SpawnTimer: 0.85,

    m3TurretAngle: -Math.PI * 0.5,
    m3FireCooldown: 0,
    m3OverdriveTimer: 0,
    m3OverdriveCharge: 100,
    m3Blocks: [],
    m3Bolts: [],
    m3Destroyed: 0,
    m3Hull: 3,
    m3Invuln: 0,
    m3SpawnTimer: 0.35,
    m3LabelCursor: 0,

    m4Hole: 1,
    m4SubState: 'aiming',
    m4HoleClearTimer: 0,
    m4AngleDeg: -42,
    m4Power: 52,
    m4ShotsUsed: 0,
    m4MaxShots: 5,
    m4TotalShots: 0,
    m4ProbeX: geo.bhX + SLINGSHOT_HOLES[0].launchDx * geo.unit,
    m4ProbeY: geo.bhY + SLINGSHOT_HOLES[0].launchDy * geo.unit,
    m4ProbeVx: 0,
    m4ProbeVy: 0,
    m4Trail: [],
    m4FlightTime: 0,
    m4Buoys: [],
    m4BhX: geo.bhX,
    m4BhY: geo.bhY,
    m4Rs: geo.rs,
    m4Unit: geo.unit,
  };

  setupSlingshotHole(sim, 1);
  return sim;
}

function getMissionMeta(id: MissionId): MissionMeta {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

function buildHudSnapshot(sim: SimState): HudSnapshot {
  const meta = getMissionMeta(sim.mission);
  const outcomeTitle = sim.phase === 'won' ? meta.winTitle : meta.loseTitle;
  const outcomeBody =
    sim.phase === 'lost' && sim.loseReasonOverride
      ? sim.loseReasonOverride
      : sim.phase === 'won'
        ? sim.mission === 'slingshot'
          ? `${meta.winBody} (Totale lanci: ${sim.m4TotalShots})`
          : meta.winBody
        : meta.loseBody;

  if (sim.mission === 'docking') {
    const rpmDiff = Math.abs(67 - sim.rangerRpm);
    const gForce = Math.pow(sim.rangerRpm / 67, 2) * 160.8;
    const dist = Math.hypot(sim.crosshairX, sim.crosshairY);
    const lockPct = Math.round(sim.lockProgress * 100);
    return {
      phase: sim.phase,
      metrics: [
        {
          label: 'RPM',
          value: `${sim.rangerRpm.toFixed(1)}`,
          tone: rpmDiff <= 3.2 ? 'green' : rpmDiff <= 10 ? 'amber' : 'cyan',
        },
        {
          label: 'ASSE',
          value: dist <= 16 ? 'OK' : `${Math.round(dist)}m`,
          tone: dist <= 16 ? 'green' : 'amber',
        },
        {
          label: 'G',
          value: `${gForce.toFixed(0)}g`,
          tone: gForce > 130 ? 'amber' : 'neutral',
        },
      ],
      pillText:
        sim.lockProgress >= 0.72
          ? 'DOCK READY!'
          : `LOCK ${lockPct}% · ${sim.m1Hull}/3`,
      pillTone:
        sim.lockProgress >= 0.72
          ? 'green'
          : sim.m1Hull <= 1
            ? 'danger'
            : 'cyan',
      outcomeTitle,
      outcomeBody,
    };
  }

  if (sim.mission === 'miller') {
    const stageReady = sim.m2Fuel <= 50 && !sim.m2Staged;
    return {
      phase: sim.phase,
      metrics: [
        {
          label: 'ORBITA',
          value: `${Math.min(100, Math.round(sim.m2Progress))}%`,
          tone: sim.m2Progress >= 75 ? 'green' : 'cyan',
        },
        {
          label: 'Δv',
          value: `${Math.round(sim.m2Fuel)}%${sim.m2Staged ? '×2' : ''}`,
          tone: sim.m2Fuel <= 22 ? 'danger' : sim.m2Fuel <= 50 ? 'amber' : 'green',
        },
        {
          label: 'EARTH',
          value: `+${sim.m2EarthYears.toFixed(1)}y`,
          tone: 'amber',
        },
      ],
      pillText: stageReady
        ? 'PREMI STAGE!'
        : sim.m2GraceTimer > 0
          ? 'MOTORI OK'
          : `SCUDO ${sim.m2Hull}/3`,
      pillTone: stageReady
        ? 'cyan'
        : sim.m2Hull <= 1
          ? 'danger'
          : sim.m2Staged
            ? 'green'
            : 'amber',
      outcomeTitle,
      outcomeBody,
    };
  }

  if (sim.mission === 'mann') {
    const overdriveActive = sim.m3OverdriveTimer > 0;
    return {
      phase: sim.phase,
      metrics: [
        {
          label: 'GHIACCIO',
          value: `${sim.m3Destroyed}/14`,
          tone: sim.m3Destroyed >= 10 ? 'green' : 'cyan',
        },
        {
          label: 'SCUDI',
          value: `${sim.m3Hull}/3`,
          tone: sim.m3Hull <= 1 ? 'danger' : 'green',
        },
        {
          label: 'RAPID',
          value: overdriveActive
            ? `${sim.m3OverdriveTimer.toFixed(1)}s`
            : sim.m3OverdriveCharge >= 100
              ? 'READY'
              : `${Math.round(sim.m3OverdriveCharge)}%`,
          tone: overdriveActive || sim.m3OverdriveCharge >= 100 ? 'amber' : 'neutral',
        },
      ],
      pillText: overdriveActive
        ? 'OVERDRIVE!'
        : sim.m3OverdriveCharge >= 100
          ? 'B: RAPID OK'
          : 'DIFESA ATTIVA',
      pillTone: overdriveActive ? 'amber' : sim.m3Hull <= 1 ? 'danger' : 'cyan',
      outcomeTitle,
      outcomeBody,
    };
  }

  const collected = sim.m4Buoys.filter((b) => b.collected).length;
  return {
    phase: sim.phase,
    metrics: [
      {
        label: 'ORBITA',
        value: `${sim.m4Hole}/3`,
        tone: 'cyan',
      },
      {
        label: 'BOE',
        value: `${collected}/3`,
        tone: collected === 3 ? 'green' : 'amber',
      },
      {
        label: 'TIRO',
        value: `${Math.round(sim.m4AngleDeg)}°·${Math.round(sim.m4Power)}%`,
        tone: 'neutral',
      },
    ],
    pillText:
      sim.m4SubState === 'flying'
        ? `LANCI ${sim.m4ShotsUsed}/${sim.m4MaxShots}`
        : `COLPI ${sim.m4MaxShots - sim.m4ShotsUsed}`,
    pillTone:
      sim.m4MaxShots - sim.m4ShotsUsed <= 1
        ? 'danger'
        : sim.m4SubState === 'flying'
          ? 'amber'
          : 'cyan',
    outcomeTitle,
    outcomeBody,
  };
}

function metricTextColor(tone: Tone): string {
  switch (tone) {
    case 'cyan':
      return '#22d3ee';
    case 'amber':
      return '#fbbf24';
    case 'green':
      return '#4ade80';
    case 'danger':
      return '#f87171';
    case 'neutral':
      return '#e2e8f0';
  }
}

function pillColors(tone: Tone): { border: string; bg: string; text: string; glow: string } {
  switch (tone) {
    case 'green':
      return {
        border: 'rgba(34, 197, 94, 0.55)',
        bg: 'rgba(34, 197, 94, 0.16)',
        text: '#86efac',
        glow: '0 0 12px rgba(34, 197, 94, 0.25)',
      };
    case 'amber':
      return {
        border: 'rgba(245, 158, 11, 0.55)',
        bg: 'rgba(245, 158, 11, 0.18)',
        text: '#fde68a',
        glow: '0 0 12px rgba(245, 158, 11, 0.25)',
      };
    case 'danger':
      return {
        border: 'rgba(239, 68, 68, 0.65)',
        bg: 'rgba(239, 68, 68, 0.2)',
        text: '#fecaca',
        glow: '0 0 14px rgba(239, 68, 68, 0.32)',
      };
    case 'cyan':
    case 'neutral':
      return {
        border: 'rgba(34, 211, 238, 0.5)',
        bg: 'rgba(34, 211, 238, 0.14)',
        text: '#67e8f9',
        glow: '0 0 12px rgba(34, 211, 238, 0.22)',
      };
  }
}

function spawnBurst(
  sim: SimState,
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 110,
): void {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
    const spd = speed * (0.35 + Math.random() * 0.75);
    sim.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life: 0.32 + Math.random() * 0.35,
      maxLife: 0.65,
      size: 1.5 + Math.random() * 2.4,
      color,
    });
  }
}

function addTag(sim: SimState, x: number, y: number, text: string, color: string): void {
  sim.tags.push({ x, y, text, color, life: 0.95 });
}

function drawCoverAnchored(
  ctx: CanvasRenderingContext2D,
  asset: ImageAsset,
  w: number,
  h: number,
  anchorX: number,
  anchorY: number,
  targetX: number,
  targetY: number,
  zoom: number,
  rotationRad = 0,
): { cx: number; cy: number } | null {
  const img = asset.img;
  if (!asset.ready || !img || img.naturalWidth === 0 || img.naturalHeight === 0) {
    return null;
  }

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale;
  const dh = ih * scale;

  if (Math.abs(rotationRad) > 0.0005) {
    ctx.save();
    ctx.translate(targetX, targetY);
    ctx.rotate(rotationRad);
    ctx.drawImage(img, -anchorX * dw, -anchorY * dh, dw, dh);
    ctx.restore();
    return { cx: targetX, cy: targetY };
  }

  const dx = clamp(targetX - anchorX * dw, w - dw, 0);
  const dy = clamp(targetY - anchorY * dh, h - dh, 0);
  ctx.drawImage(img, dx, dy, dw, dh);
  return { cx: dx + anchorX * dw, cy: dy + anchorY * dh };
}

function drawGargantuaFallback(
  ctx: CanvasRenderingContext2D,
  stars: readonly Star2D[],
  w: number,
  h: number,
  cx: number,
  cy: number,
  rs: number,
  time: number,
  rotationRad: number,
): void {
  const bg = ctx.createRadialGradient(cx, cy, rs * 0.7, cx, cy, Math.max(w, h) * 0.85);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(1, '#03060c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotationRad);

  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i];
    if (!s) continue;
    ctx.globalAlpha = s.alpha * (0.75 + 0.25 * Math.sin(time * 2 + i));
    ctx.fillStyle = s.tint;
    ctx.beginPath();
    ctx.arc((s.nx - 0.5) * w * 1.4, (s.ny - 0.5) * h * 1.4, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.rotate(-0.26);
  const archGrad = ctx.createLinearGradient(-rs * 2.3, 0, rs * 2.3, 0);
  archGrad.addColorStop(0, 'rgba(186, 230, 253, 0.82)');
  archGrad.addColorStop(0.5, 'rgba(255, 248, 225, 0.92)');
  archGrad.addColorStop(1, 'rgba(245, 158, 11, 0.75)');

  ctx.strokeStyle = archGrad;
  ctx.lineWidth = rs * 0.42;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.24, Math.PI, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = rs * 0.26;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.18, 0, Math.PI);
  ctx.stroke();

  ctx.fillStyle = '#020408';
  ctx.beginPath();
  ctx.arc(0, 0, rs, 0, Math.PI * 2);
  ctx.fill();

  const diskGrad = ctx.createLinearGradient(-rs * 3.3, 0, rs * 3.3, 0);
  diskGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  diskGrad.addColorStop(0.24, 'rgba(224, 242, 254, 0.92)');
  diskGrad.addColorStop(0.5, 'rgba(255, 250, 235, 0.96)');
  diskGrad.addColorStop(0.76, 'rgba(245, 158, 11, 0.84)');
  diskGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
  ctx.fillStyle = diskGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, rs * 3.3, rs * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawDiskMotesAndLensing(
  ctx: CanvasRenderingContext2D,
  motes: readonly DiskMote[],
  cx: number,
  cy: number,
  rs: number,
  time: number,
  tiltRad: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tiltRad);

  // Pulsing relativistic lensing photon ring
  const pulse = 0.72 + 0.28 * Math.sin(time * 2.6);
  const ringGrad = ctx.createRadialGradient(0, 0, rs * 0.94, 0, 0, rs * 1.28);
  ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  ringGrad.addColorStop(0.32, `rgba(254, 243, 199, ${0.26 * pulse})`);
  ringGrad.addColorStop(0.65, `rgba(125, 211, 252, ${0.14 * pulse})`);
  ringGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.28, 0, Math.PI * 2);
  ctx.fill();

  // Thin bright inner photon halo
  ctx.strokeStyle = `rgba(254, 249, 224, ${0.38 * pulse})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.03, 0, Math.PI * 2);
  ctx.stroke();

  // Relativistic Doppler-beamed swirling disk particles
  for (let i = 0; i < motes.length; i += 1) {
    const m = motes[i];
    if (!m) continue;
    const ang = m.angle + time * m.speed;
    const rx = rs * m.orbitR * 1.55;
    const ry = rs * m.orbitR * 0.26;
    const px = Math.cos(ang) * rx;
    const py = Math.sin(ang) * ry;
    const approaching = px < 0;
    ctx.globalAlpha = m.alpha * (approaching ? 0.85 : 0.62);
    ctx.fillStyle = approaching ? '#e0f2fe' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, py, m.size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawRangerSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  scale: number,
  thrusting: boolean,
  staged: boolean,
  invulnFlash: boolean,
): void {
  if (invulnFlash) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.scale(scale, scale);

  // Volumetric exhaust plume
  if (thrusting) {
    const flameLen = (staged ? 26 : 19) + Math.random() * 8;
    const grad = ctx.createLinearGradient(-15, 0, -15 - flameLen, 0);
    grad.addColorStop(0, staged ? '#e0f2fe' : '#fef3c7');
    grad.addColorStop(0.4, staged ? '#22d3ee' : '#f59e0b');
    grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-14, -5);
    ctx.lineTo(-14 - flameLen, 0);
    ctx.lineTo(-14, 5);
    ctx.closePath();
    ctx.fill();
  }

  // Soft drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  // Stage 1 booster attached underneath if not staged
  if (!staged) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-14, 5, 19, 6, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-10, 6.5, 4, 3);
  }

  // Main Ranger delta hull
  const bodyGrad = ctx.createLinearGradient(-14, -10, 18, 8);
  bodyGrad.addColorStop(0, '#cbd5e1');
  bodyGrad.addColorStop(0.55, '#f8fafc');
  bodyGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-8, -11);
  ctx.lineTo(-15, -7);
  ctx.lineTo(-13, 7);
  ctx.lineTo(-6, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Dark heat-shield trim & cockpit canopy
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(12, -1);
  ctx.lineTo(1, -5.5);
  ctx.lineTo(-2, -1);
  ctx.lineTo(5, 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#22d3ee';
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(10, -1.2);
  ctx.lineTo(3, -4);
  ctx.lineTo(1.5, -1.2);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Aft engine bell
  ctx.fillStyle = '#475569';
  ctx.fillRect(-16, -4, 3, 8);

  ctx.restore();
}

export function GargantuaLabGame() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const synthRef = useRef<ChiptuneSynth | null>(null);
  const joypadRef = useRef<JoypadState>({ ...INITIAL_JOYPAD });
  const simRef = useRef<SimState>(createSim('docking', 'briefing', 360, 320));
  const starsRef = useRef<Star2D[]>(createStars(95));
  const motesRef = useRef<DiskMote[]>(createDiskMotes(64));

  const gargantuaAssetRef = useRef<ImageAsset>({ img: null, ready: false });
  const millerAssetRef = useRef<ImageAsset>({ img: null, ready: false });
  const pointerAimingRef = useRef<boolean>(false);

  const [missionId, setMissionId] = useState<MissionId>('docking');
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(simRef.current));

  const syncHudNow = useCallback(() => {
    setHud(buildHudSnapshot(simRef.current));
  }, []);

  // Load real photographic HD assets with procedural fallbacks
  useEffect(() => {
    if (typeof Image === 'undefined') return undefined;
    let alive = true;

    const loadOne = (path: string, target: ImageAsset) => {
      const img = new Image();
      target.img = img;
      img.onload = () => {
        if (!alive) return;
        target.ready = true;
      };
      img.onerror = () => {
        if (!alive) return;
        target.ready = false;
      };
      img.src = `${import.meta.env.BASE_URL}${path}`;
    };

    loadOne('assets/gargantua/gargantua_bg.jpg', gargantuaAssetRef.current);
    loadOne('assets/gargantua/miller_ocean.jpg', millerAssetRef.current);

    return () => {
      alive = false;
    };
  }, []);

  // Audio synthesizer: space-synth music ON by default, honors global header mute
  useEffect(() => {
    const synth = new ChiptuneSynth();
    synthRef.current = synth;
    synth.startMusic('space-synth');
    return () => {
      synth.dispose();
      synthRef.current = null;
    };
  }, []);

  const resetMission = useCallback(
    (nextMission: MissionId, targetPhase: MissionPhase) => {
      const stage = stageRef.current;
      const w = stage ? Math.max(280, stage.clientWidth) : 360;
      const h = stage ? Math.max(250, stage.clientHeight) : 320;
      simRef.current = createSim(nextMission, targetPhase, w, h);
      setMissionId(nextMission);
      setHud(buildHudSnapshot(simRef.current));
    },
    [],
  );

  const selectMission = useCallback(
    (nextMission: MissionId) => {
      resetMission(nextMission, 'briefing');
    },
    [resetMission],
  );

  const startMission = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'briefing') return;
    sim.phase = 'playing';
    synthRef.current?.playPoint();
    syncHudNow();
  }, [syncHudNow]);

  const advanceMission = useCallback(() => {
    const order: MissionId[] = ['docking', 'miller', 'mann', 'slingshot'];
    const idx = order.indexOf(missionId);
    const next = order[(idx + 1) % order.length] ?? 'docking';
    resetMission(next, 'briefing');
  }, [missionId, resetMission]);

  const fireMannBolt = useCallback((sim: SimState) => {
    const originX = sim.stageW * 0.5;
    const originY = sim.stageH - 52;
    const overdrive = sim.m3OverdriveTimer > 0;
    const speed = overdrive ? 520 : 410;
    const angles = overdrive
      ? [sim.m3TurretAngle - 0.055, sim.m3TurretAngle + 0.055]
      : [sim.m3TurretAngle];

    for (let i = 0; i < angles.length; i += 1) {
      const a = angles[i] ?? sim.m3TurretAngle;
      const mx = originX + Math.cos(a) * 20;
      const my = originY + Math.sin(a) * 20;
      sim.m3Bolts.push({
        x: mx,
        y: my,
        prevX: mx,
        prevY: my,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        overdrive,
      });
    }
    sim.m3FireCooldown = overdrive ? 0.095 : 0.22;
    synthRef.current?.playShoot();
  }, []);

  const handlePressA = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'playing') return;

    if (sim.mission === 'docking') {
      if (sim.lockProgress >= 0.72) {
        sim.phase = 'won';
        spawnBurst(sim, sim.stageW * 0.5, sim.stageH * 0.5, '#4ade80', 28, 150);
        synthRef.current?.playWin();
        syncHudNow();
      } else if (sim.m1Invuln <= 0) {
        sim.m1Hull -= 1;
        sim.m1Invuln = 1.05;
        sim.shake = 8;
        sim.crosshairVy += (sim.crosshairY >= 0 ? 1 : -1) * 48;
        addTag(sim, sim.stageW * 0.5, sim.stageH * 0.36, 'NO SYNC! -1 HULL', '#f87171');
        synthRef.current?.playHit();
        if (sim.m1Hull <= 0) {
          sim.phase = 'lost';
          sim.loseReasonOverride =
            'Hai premuto DOCK fuori sincronia tre volte: collare del Ranger sbriciolato contro la giuntura dell’Endurance!';
          synthRef.current?.playFail();
        }
        syncHudNow();
      }
      return;
    }

    if (sim.mission === 'mann') {
      if (sim.m3FireCooldown <= 0) {
        fireMannBolt(sim);
      }
      return;
    }

    if (sim.mission === 'slingshot') {
      if (sim.m4SubState === 'aiming') {
        const rad = (sim.m4AngleDeg * Math.PI) / 180;
        const speed = sim.m4Unit * (0.34 + (sim.m4Power / 100) * 0.62);
        const spec = SLINGSHOT_HOLES[sim.m4Hole - 1] ?? SLINGSHOT_HOLES[0];
        sim.m4ProbeX = sim.m4BhX + spec.launchDx * sim.m4Unit;
        sim.m4ProbeY = sim.m4BhY + spec.launchDy * sim.m4Unit;
        sim.m4ProbeVx = Math.cos(rad) * speed;
        sim.m4ProbeVy = Math.sin(rad) * speed;
        sim.m4Trail = [{ x: sim.m4ProbeX, y: sim.m4ProbeY }];
        sim.m4FlightTime = 0;
        sim.m4ShotsUsed += 1;
        sim.m4TotalShots += 1;
        sim.m4SubState = 'flying';
        spawnBurst(sim, sim.m4ProbeX, sim.m4ProbeY, '#fbbf24', 12, 85);
        synthRef.current?.playShoot();
        syncHudNow();
      }
    }
  }, [fireMannBolt, syncHudNow]);

  const handlePressB = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'playing') return;

    if (sim.mission === 'miller') {
      if (sim.m2Staged) return;
      if (sim.m2Fuel > 50) {
        addTag(sim, sim.m2X, sim.m2Y - 24, 'FUEL > 50% · ATTENDI', '#fbbf24');
        return;
      }
      sim.m2Staged = true;
      sim.m2Fuel = Math.min(100, sim.m2Fuel + 26);
      sim.m2Vy -= 78;
      sim.m2Vx += 65;
      sim.m2Progress += 7;
      sim.m2StageDrop = {
        x: sim.m2X - 10,
        y: sim.m2Y + 8,
        vx: -88,
        vy: 35,
        rot: 0,
        active: true,
      };
      spawnBurst(sim, sim.m2X - 8, sim.m2Y + 8, '#22d3ee', 20, 125);
      addTag(sim, sim.m2X, sim.m2Y - 26, 'STAGE 1 SGANCIATO! Δv ×2', '#67e8f9');
      synthRef.current?.playShoot();
      synthRef.current?.playPoint();
      syncHudNow();
      return;
    }

    if (sim.mission === 'mann') {
      if (sim.m3OverdriveCharge >= 100 && sim.m3OverdriveTimer <= 0) {
        sim.m3OverdriveTimer = 3.6;
        sim.m3OverdriveCharge = 0;
        addTag(sim, sim.stageW * 0.5, sim.stageH - 74, 'OVERDRIVE 3×!', '#fbbf24');
        synthRef.current?.playPoint();
        syncHudNow();
      }
      return;
    }

    if (sim.mission === 'slingshot') {
      const spec = SLINGSHOT_HOLES[sim.m4Hole - 1] ?? SLINGSHOT_HOLES[0];
      if (sim.m4SubState === 'flying') {
        sim.m4SubState = 'aiming';
        sim.m4ProbeX = sim.m4BhX + spec.launchDx * sim.m4Unit;
        sim.m4ProbeY = sim.m4BhY + spec.launchDy * sim.m4Unit;
        sim.m4ProbeVx = 0;
        sim.m4ProbeVy = 0;
        sim.m4Trail = [];
        if (sim.m4ShotsUsed >= sim.m4MaxShots) {
          sim.phase = 'lost';
          sim.loseReasonOverride =
            'Hai esaurito i 5 lanci orbitali senza raccogliere tutte e 3 le boe scientifiche!';
          synthRef.current?.playFail();
        }
        syncHudNow();
      } else if (sim.m4SubState === 'aiming') {
        sim.m4AngleDeg = spec.defaultAngle;
        sim.m4Power = spec.defaultPower;
        syncHudNow();
      }
    }
  }, [syncHudNow]);

  const handleJoypadChange = useCallback((state: JoypadState) => {
    joypadRef.current = state;
  }, []);

  const handleCanvasPointer = useCallback(
    (clientX: number, clientY: number, isPress: boolean) => {
      const sim = simRef.current;
      const canvas = canvasRef.current;
      if (sim.phase !== 'playing' || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const px = ((clientX - rect.left) / rect.width) * sim.stageW;
      const py = ((clientY - rect.top) / rect.height) * sim.stageH;

      if (sim.mission === 'mann') {
        const originX = sim.stageW * 0.5;
        const originY = sim.stageH - 52;
        const ang = Math.atan2(py - originY, px - originX);
        sim.m3TurretAngle = clamp(ang, -Math.PI + 0.24, -0.24);
        if (isPress && sim.m3FireCooldown <= 0) {
          fireMannBolt(sim);
        }
      } else if (sim.mission === 'slingshot' && sim.m4SubState === 'aiming') {
        const spec = SLINGSHOT_HOLES[sim.m4Hole - 1] ?? SLINGSHOT_HOLES[0];
        const lx = sim.m4BhX + spec.launchDx * sim.m4Unit;
        const ly = sim.m4BhY + spec.launchDy * sim.m4Unit;
        const dx = px - lx;
        const dy = py - ly;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          sim.m4AngleDeg = clamp(deg, -82, 82);
          sim.m4Power = clamp((dist / (sim.m4Unit * 0.56)) * 100, 22, 100);
        }
      }
    },
    [fireMannBolt],
  );

  const onCanvasPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (simRef.current.phase !== 'playing') return;
      if (simRef.current.mission !== 'mann' && simRef.current.mission !== 'slingshot') return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerAimingRef.current = true;
      handleCanvasPointer(e.clientX, e.clientY, true);
    },
    [handleCanvasPointer],
  );

  const onCanvasPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (!pointerAimingRef.current) return;
      handleCanvasPointer(e.clientX, e.clientY, false);
    },
    [handleCanvasPointer],
  );

  const onCanvasPointerUp = useCallback(() => {
    pointerAimingRef.current = false;
  }, []);

  // Main 60fps simulation & HiDPI rendering loop
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;

    let stageW = Math.max(280, stage.clientWidth);
    let stageH = Math.max(250, stage.clientHeight);
    simRef.current.stageW = stageW;
    simRef.current.stageH = stageH;
    if (simRef.current.mission === 'slingshot') {
      setupSlingshotHole(simRef.current, simRef.current.m4Hole);
    }

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.max(280, Math.round(entry.contentRect.width));
      const nextH = Math.max(250, Math.round(entry.contentRect.height));
      if (nextW === stageW && nextH === stageH) return;
      stageW = nextW;
      stageH = nextH;
      const sim = simRef.current;
      sim.stageW = stageW;
      sim.stageH = stageH;
      const geo = getSlingshotGeometry(stageW, stageH);
      sim.m4BhX = geo.bhX;
      sim.m4BhY = geo.bhY;
      sim.m4Rs = geo.rs;
      sim.m4Unit = geo.unit;
      if (sim.mission === 'slingshot' && sim.m4SubState === 'aiming') {
        const spec = SLINGSHOT_HOLES[sim.m4Hole - 1] ?? SLINGSHOT_HOLES[0];
        sim.m4ProbeX = geo.bhX + spec.launchDx * geo.unit;
        sim.m4ProbeY = geo.bhY + spec.launchDy * geo.unit;
      }
    });
    ro.observe(stage);

    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;

    const updateDocking = (sim: SimState, joy: JoypadState, dt: number) => {
      sim.m1Invuln = Math.max(0, sim.m1Invuln - dt);

      if (Math.abs(joy.x) > 0.04) {
        const rpmErr = Math.abs(67 - sim.rangerRpm);
        const gain = rpmErr < 5 ? 36 : 58;
        sim.rpmVel += joy.x * gain * dt;
        if (Math.random() < 0.45) {
          spawnBurst(
            sim,
            joy.x > 0 ? 22 : sim.stageW - 22,
            sim.stageH - 28,
            '#67e8f9',
            1,
            55,
          );
        }
      } else {
        sim.rpmVel *= Math.exp(-3.8 * dt);
      }

      if (joy.actionB) {
        sim.rpmVel *= Math.exp(-9.5 * dt);
        sim.crosshairVy *= Math.exp(-8.5 * dt);
        if (Math.random() < 0.45) {
          spawnBurst(sim, 26, 26, '#22d3ee', 1, 50);
          spawnBurst(sim, sim.stageW - 26, 26, '#22d3ee', 1, 50);
        }
      }

      sim.rangerRpm = clamp(sim.rangerRpm + sim.rpmVel * dt, 0, 96);
      sim.rpmVel = clamp(sim.rpmVel, -38, 38);

      // Vertical hub centering + outward centrifugal drift
      if (Math.abs(joy.y) > 0.04) {
        sim.crosshairVy += joy.y * 310 * dt;
      }
      if (Math.abs(sim.crosshairY) > 5) {
        const centrif = Math.sign(sim.crosshairY) * Math.min(68, Math.abs(sim.crosshairY) * 1.05);
        sim.crosshairVy += centrif * dt;
      }
      sim.crosshairVy *= Math.exp(-3.4 * dt);
      sim.crosshairY += sim.crosshairVy * dt;

      // Precession horizontal wobble shrinks smoothly to 0 as RPM approaches 67.0
      const rpmErr = Math.abs(67.0 - sim.rangerRpm);
      const swayAmp = Math.min(24, rpmErr * 0.85) * (joy.actionB ? 0.35 : 1);
      const targetX = Math.sin(sim.time * 2.7) * swayAmp;
      sim.crosshairX = lerp(sim.crosshairX, targetX, Math.min(1, dt * 6));

      // Outer docking ring collision if flung too far off axis
      if (Math.abs(sim.crosshairY) > 68) {
        sim.crosshairY = Math.sign(sim.crosshairY) * 52;
        sim.crosshairVy = -Math.sign(sim.crosshairY) * 26;
        if (sim.m1Invuln <= 0) {
          sim.m1Hull -= 1;
          sim.m1Invuln = 1.2;
          sim.shake = 9;
          addTag(sim, sim.stageW * 0.5, sim.stageH * 0.34, 'FORZA CENTRIFUGA! -1', '#f87171');
          synthRef.current?.playHit();
          if (sim.m1Hull <= 0) {
            sim.phase = 'lost';
            synthRef.current?.playFail();
            return;
          }
        }
      }

      // Relative spin of Endurance and horizon roll
      const relRadPerSec = ((67.0 - sim.rangerRpm) / 60) * Math.PI * 2 * 0.55;
      sim.enduranceAngle += relRadPerSec * dt;
      sim.horizonRoll -= (sim.rangerRpm / 60) * Math.PI * 2 * 0.14 * dt;

      const distErr = Math.hypot(sim.crosshairX, sim.crosshairY);
      const inSync = rpmErr <= 3.3 && distErr <= 17;
      if (inSync) {
        sim.lockProgress = clamp(sim.lockProgress + dt * 0.7, 0, 1);
      } else {
        sim.lockProgress = clamp(sim.lockProgress - dt * 0.28, 0, 1);
      }

      if (sim.lockProgress >= 0.72 && !sim.lockReadyChimed) {
        sim.lockReadyChimed = true;
        synthRef.current?.playPoint();
      } else if (sim.lockProgress < 0.65) {
        sim.lockReadyChimed = false;
      }
    };

    const updateMiller = (sim: SimState, joy: JoypadState, dt: number) => {
      const w = sim.stageW;
      const h = sim.stageH;
      sim.m2GraceTimer = Math.max(0, sim.m2GraceTimer - dt);
      sim.m2Invuln = Math.max(0, sim.m2Invuln - dt);
      sim.m2EarthYears += dt * 3.1;

      const gravity = sim.m2GraceTimer > 0 ? 70 : 182;
      if (joy.actionA) {
        const burnRate = sim.m2Staged ? 6.4 : 10.6;
        const hasFuel = sim.m2Fuel > 0;
        sim.m2Fuel = Math.max(0, sim.m2Fuel - burnRate * dt);
        const upPower = hasFuel ? (sim.m2Staged ? 435 : 300) : 195;
        sim.m2Vy -= upPower * dt;
        sim.m2Vx += (sim.m2Staged ? 74 : 42) * dt;
        sim.m2Progress += (sim.m2Staged ? 9.6 : 5.4) * dt;

        if (Math.random() < 0.8) {
          sim.particles.push({
            x: sim.m2X - 16,
            y: sim.m2Y + 3 + (Math.random() - 0.5) * 4,
            vx: -115 - Math.random() * 60,
            vy: 25 + (Math.random() - 0.5) * 35,
            life: 0.25 + Math.random() * 0.2,
            maxLife: 0.45,
            size: sim.m2Staged ? 3.2 : 2.6,
            color: sim.m2Staged ? '#22d3ee' : '#f59e0b',
          });
        }
      } else {
        sim.m2Progress += (sim.m2Staged ? 2.4 : 1.35) * dt;
      }

      sim.m2Vx += joy.x * (sim.m2Staged ? 290 : 225) * dt;
      sim.m2Vy += joy.y * 105 * dt;
      sim.m2Vy += gravity * dt;

      sim.m2Vx *= Math.exp(-2.4 * dt);
      sim.m2Vy *= Math.exp(-1.05 * dt);

      sim.m2X += sim.m2Vx * dt;
      sim.m2Y += sim.m2Vy * dt;

      const waterY = h - 22;
      if (sim.m2Y > waterY) {
        sim.m2Y = waterY;
        sim.m2Vy = Math.min(sim.m2Vy, -64);
        if (Math.random() < 0.6) {
          spawnBurst(sim, sim.m2X, waterY + 4, '#bae6fd', 2, 70);
        }
      }
      if (sim.m2Y < 22) {
        sim.m2Y = 22;
        sim.m2Vy = Math.max(0, sim.m2Vy);
      }
      if (sim.m2X > w - 26) {
        sim.m2X = w - 26;
        sim.m2Vx = Math.min(0, sim.m2Vx);
      }

      // Detached 1st stage falling into the wave
      if (sim.m2StageDrop && sim.m2StageDrop.active) {
        sim.m2StageDrop.vy += 170 * dt;
        sim.m2StageDrop.x += sim.m2StageDrop.vx * dt;
        sim.m2StageDrop.y += sim.m2StageDrop.vy * dt;
        sim.m2StageDrop.rot -= 3.2 * dt;
        if (sim.m2StageDrop.y > h + 20 || sim.m2StageDrop.x < -30) {
          sim.m2StageDrop.active = false;
        }
      }

      // Tidal 1 km wave position on the left
      if (sim.m2GraceTimer <= 0) {
        const threatX = clamp(
          w * 0.25 - (joy.actionA ? 24 : -26) - (sim.m2Staged ? 24 : 0) + Math.sin(sim.time * 1.5) * 9,
          w * 0.14,
          w * 0.42,
        );
        sim.m2WaveX = lerp(sim.m2WaveX, threatX, Math.min(1, dt * 0.95));
      }

      if (sim.m2X < sim.m2WaveX + 18) {
        if (sim.m2Invuln <= 0 && sim.m2GraceTimer <= 0) {
          sim.m2Hull -= 1;
          sim.m2Invuln = 1.35;
          sim.shake = 10;
          sim.m2Vx = 148;
          sim.m2Vy = -118;
          spawnBurst(sim, sim.m2X, sim.m2Y, '#e0f2fe', 16, 120);
          addTag(sim, sim.m2X + 12, sim.m2Y - 18, 'CRESTA ONDA! -1 SCUDO', '#f87171');
          synthRef.current?.playHit();
          if (sim.m2Hull <= 0) {
            sim.phase = 'lost';
            synthRef.current?.playFail();
            return;
          }
        }
        sim.m2X = sim.m2WaveX + 20;
      }

      // Spawn Δv fuel cells & tidal debris
      sim.m2SpawnTimer -= dt;
      if (sim.m2SpawnTimer <= 0) {
        sim.m2SpawnTimer = 0.72 + Math.random() * 0.42;
        const fuelBias = sim.m2Fuel < 45 ? 0.58 : 0.42;
        const kind: 'fuel' | 'debris' = Math.random() < fuelBias ? 'fuel' : 'debris';
        sim.m2Items.push({
          x: w + 18,
          y: 34 + Math.random() * (h - 82),
          vx: -(105 + Math.random() * 55 + (sim.m2Staged ? 35 : 0)),
          vy: (Math.random() - 0.5) * 24,
          r: kind === 'fuel' ? 12 : 11 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 4,
          kind,
        });
      }

      const remaining: MillerItem[] = [];
      for (let i = 0; i < sim.m2Items.length; i += 1) {
        const item = sim.m2Items[i];
        if (!item) continue;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.rot += item.vRot * dt;

        const d = Math.hypot(item.x - sim.m2X, item.y - sim.m2Y);
        if (d < item.r + 14) {
          if (item.kind === 'fuel') {
            sim.m2Fuel = Math.min(100, sim.m2Fuel + 20);
            sim.m2Progress += 3.5;
            spawnBurst(sim, item.x, item.y, '#22d3ee', 12, 95);
            addTag(sim, item.x, item.y - 12, 'Δv +20%', '#67e8f9');
            synthRef.current?.playPoint();
          } else if (sim.m2Invuln <= 0) {
            sim.m2Hull -= 1;
            sim.m2Invuln = 1.2;
            sim.shake = 8;
            spawnBurst(sim, item.x, item.y, '#fbbf24', 14, 110);
            addTag(sim, item.x, item.y - 12, 'DETRITO! -1 SCUDO', '#f87171');
            synthRef.current?.playHit();
            if (sim.m2Hull <= 0) {
              sim.phase = 'lost';
              synthRef.current?.playFail();
              return;
            }
          }
          continue;
        }

        if (item.x > -30) {
          remaining.push(item);
        }
      }
      sim.m2Items = remaining;

      if (sim.m2Progress >= 100) {
        sim.m2Progress = 100;
        sim.phase = 'won';
        spawnBurst(sim, sim.m2X, sim.m2Y, '#4ade80', 26, 140);
        synthRef.current?.playWin();
      }
    };

    const updateMann = (sim: SimState, joy: JoypadState, dt: number) => {
      const w = sim.stageW;
      const h = sim.stageH;
      const rangerX = w * 0.5;
      const rangerY = h - 38;

      sim.m3Invuln = Math.max(0, sim.m3Invuln - dt);
      sim.m3FireCooldown = Math.max(0, sim.m3FireCooldown - dt);

      if (sim.m3OverdriveTimer > 0) {
        sim.m3OverdriveTimer = Math.max(0, sim.m3OverdriveTimer - dt);
      } else {
        sim.m3OverdriveCharge = Math.min(100, sim.m3OverdriveCharge + dt * 20);
      }

      if (Math.abs(joy.x) > 0.04) {
        sim.m3TurretAngle = clamp(sim.m3TurretAngle + joy.x * 2.8 * dt, -Math.PI + 0.24, -0.24);
      }

      if (joy.actionA && sim.m3FireCooldown <= 0) {
        fireMannBolt(sim);
      }

      // Spawn solid ice blocks until destroyed + active == 14 (prevents softlock if one hits shield)
      sim.m3SpawnTimer -= dt;
      if (
        sim.m3SpawnTimer <= 0 &&
        sim.m3Destroyed + sim.m3Blocks.length < 14 &&
        sim.m3Blocks.length < 4
      ) {
        const progressRatio = sim.m3Destroyed / 14;
        sim.m3SpawnTimer = Math.max(0.62, 1.05 - progressRatio * 0.36);
        const spawnX = w * 0.12 + Math.random() * (w * 0.76);
        const targetX = rangerX + (Math.random() - 0.5) * (w * 0.36);
        const heavy = sim.m3LabelCursor % 4 === 2;
        const r = heavy ? 20 : 15;
        const label = ICE_LABELS[sim.m3LabelCursor % ICE_LABELS.length] ?? '917 kg/m³';
        sim.m3LabelCursor += 1;
        sim.m3Blocks.push({
          x: spawnX,
          y: -18,
          vx: (targetX - spawnX) * 0.22,
          vy: 30 + progressRatio * 22 + Math.random() * 14,
          r,
          hp: heavy ? 2 : 1,
          maxHp: heavy ? 2 : 1,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 1.4,
          label,
          verts: makeIcePoly(r, sim.m3LabelCursor + Math.random()),
        });
      }

      // Advance bolts
      const activeBolts: LaserBolt[] = [];
      for (let i = 0; i < sim.m3Bolts.length; i += 1) {
        const b = sim.m3Bolts[i];
        if (!b) continue;
        b.prevX = b.x;
        b.prevY = b.y;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x > -20 && b.x < w + 20 && b.y > -20 && b.y < h + 20) {
          activeBolts.push(b);
        }
      }
      sim.m3Bolts = activeBolts;

      // Check bolt vs ice blocks (segment distance)
      const survivedBlocks: IceBlock[] = [];
      for (let i = 0; i < sim.m3Blocks.length; i += 1) {
        const blk = sim.m3Blocks[i];
        if (!blk) continue;
        blk.vy += 24 * dt; // Archimedes gravity!
        blk.x += blk.vx * dt;
        blk.y += blk.vy * dt;
        blk.rot += blk.vRot * dt;

        // Keep inside horizontal screen corridor
        if (blk.x < blk.r + 8) {
          blk.x = blk.r + 8;
          blk.vx = Math.abs(blk.vx);
        } else if (blk.x > w - blk.r - 8) {
          blk.x = w - blk.r - 8;
          blk.vx = -Math.abs(blk.vx);
        }

        let blockDestroyed = false;
        for (let j = sim.m3Bolts.length - 1; j >= 0; j -= 1) {
          const b = sim.m3Bolts[j];
          if (!b) continue;
          const sx = b.x - b.prevX;
          const sy = b.y - b.prevY;
          const len2 = sx * sx + sy * sy;
          const tProj =
            len2 > 0.001
              ? clamp(((blk.x - b.prevX) * sx + (blk.y - b.prevY) * sy) / len2, 0, 1)
              : 0;
          const cx = b.prevX + sx * tProj;
          const cy = b.prevY + sy * tProj;
          if (Math.hypot(blk.x - cx, blk.y - cy) <= blk.r + 6) {
            sim.m3Bolts.splice(j, 1);
            blk.hp -= 1;
            spawnBurst(sim, cx, cy, '#bae6fd', 8, 95);
            if (blk.hp <= 0) {
              blockDestroyed = true;
              sim.m3Destroyed += 1;
              sim.m3OverdriveCharge = Math.min(100, sim.m3OverdriveCharge + 10);
              spawnBurst(sim, blk.x, blk.y, '#38bdf8', 18, 125);
              addTag(sim, blk.x, blk.y - 10, `${sim.m3Destroyed}/14`, '#67e8f9');
              synthRef.current?.playPoint();
              break;
            } else {
              addTag(sim, blk.x, blk.y - 14, 'CRACK!', '#fde68a');
            }
          }
        }

        if (blockDestroyed) {
          continue;
        }

        // Check ground / shield dome hit
        const distToRanger = Math.hypot(blk.x - rangerX, blk.y - rangerY);
        if (blk.y >= h - 54 || distToRanger <= blk.r + 34) {
          spawnBurst(sim, blk.x, blk.y, '#f87171', 18, 120);
          if (sim.m3Invuln <= 0) {
            sim.m3Hull -= 1;
            sim.m3Invuln = 0.55;
            sim.shake = 10;
            addTag(sim, rangerX, rangerY - 40, 'ARCHIMEDE! -1 SCUDO', '#f87171');
            synthRef.current?.playHit();
            if (sim.m3Hull <= 0) {
              sim.phase = 'lost';
              synthRef.current?.playFail();
              return;
            }
          }
          continue;
        }

        survivedBlocks.push(blk);
      }
      sim.m3Blocks = survivedBlocks;

      if (sim.m3Destroyed >= 14) {
        sim.m3Blocks = [];
        sim.phase = 'won';
        spawnBurst(sim, rangerX, rangerY - 40, '#4ade80', 30, 150);
        synthRef.current?.playWin();
      }
    };

    const updateSlingshot = (sim: SimState, joy: JoypadState, dt: number) => {
      if (sim.m4SubState === 'holeClear') {
        sim.m4HoleClearTimer -= dt;
        if (sim.m4HoleClearTimer <= 0) {
          const nextHole = (sim.m4Hole + 1) as 1 | 2 | 3;
          setupSlingshotHole(sim, nextHole);
        }
        return;
      }

      if (sim.m4SubState === 'aiming') {
        if (Math.abs(joy.x) > 0.04) {
          sim.m4AngleDeg = clamp(sim.m4AngleDeg + joy.x * 58 * dt, -82, 82);
        }
        if (Math.abs(joy.y) > 0.04) {
          // Up (joy.y < 0) increases power
          sim.m4Power = clamp(sim.m4Power - joy.y * 46 * dt, 22, 100);
        }
        return;
      }

      // Flying probe: run fixed 0.016 substeps matching predicted trajectory
      sim.m4FlightTime += dt;
      const steps = dt > 0.022 ? 2 : 1;
      const subDt = 0.016;

      for (let s = 0; s < steps; s += 1) {
        const res = stepSlingshotPhysics(
          sim.m4ProbeX,
          sim.m4ProbeY,
          sim.m4ProbeVx,
          sim.m4ProbeVy,
          sim.m4BhX,
          sim.m4BhY,
          sim.m4Rs,
          sim.m4Unit,
          subDt,
        );
        sim.m4ProbeX = res.x;
        sim.m4ProbeY = res.y;
        sim.m4ProbeVx = res.vx;
        sim.m4ProbeVy = res.vy;

        sim.m4Trail.push({ x: res.x, y: res.y });
        if (sim.m4Trail.length > 160) {
          sim.m4Trail.shift();
        }

        // Event Horizon capture -> Spaghettification!
        if (res.r <= sim.m4Rs * 1.03) {
          spawnBurst(sim, res.x, res.y, '#ef4444', 30, 145);
          sim.shake = 12;
          sim.phase = 'lost';
          sim.loseReasonOverride = 'Nessuna libreria 5D trovata: solo spaghettificazione!';
          synthRef.current?.playFail();
          return;
        }

        // Check buoys
        const hitR = sim.m4Unit * 0.072;
        for (let b = 0; b < sim.m4Buoys.length; b += 1) {
          const buoy = sim.m4Buoys[b];
          if (!buoy || buoy.collected) continue;
          const bx = sim.m4BhX + buoy.rx * sim.m4Unit;
          const by = sim.m4BhY + buoy.ry * sim.m4Unit;
          if (Math.hypot(res.x - bx, res.y - by) <= hitR) {
            buoy.collected = true;
            spawnBurst(sim, bx, by, '#4ade80', 18, 115);
            addTag(sim, bx, by - 14, `${buoy.label} OK!`, '#86efac');
            synthRef.current?.playPoint();
          }
        }

        if (sim.m4Buoys.every((b) => b.collected)) {
          if (sim.m4Hole < 3) {
            sim.m4SubState = 'holeClear';
            sim.m4HoleClearTimer = 1.1;
            addTag(
              sim,
              sim.stageW * 0.5,
              sim.stageH * 0.2,
              `ORBITA ${sim.m4Hole}/3 COMPLETA!`,
              '#4ade80',
            );
            synthRef.current?.playPoint();
          } else {
            sim.phase = 'won';
            synthRef.current?.playWin();
          }
          return;
        }

        const margin = sim.m4Unit * 0.14;
        if (
          res.x < -margin ||
          res.x > sim.stageW + margin ||
          res.y < -margin ||
          res.y > sim.stageH + margin ||
          sim.m4FlightTime > 7.2
        ) {
          if (sim.m4ShotsUsed >= sim.m4MaxShots) {
            sim.phase = 'lost';
            sim.loseReasonOverride =
              'Hai terminato tutti i 5 lanci della sonda su questa orbita senza prendere le 3 boe!';
            synthRef.current?.playFail();
            return;
          }
          const spec = SLINGSHOT_HOLES[sim.m4Hole - 1] ?? SLINGSHOT_HOLES[0];
          sim.m4SubState = 'aiming';
          sim.m4ProbeX = sim.m4BhX + spec.launchDx * sim.m4Unit;
          sim.m4ProbeY = sim.m4BhY + spec.launchDy * sim.m4Unit;
          sim.m4ProbeVx = 0;
          sim.m4ProbeVy = 0;
          sim.m4Trail = [];
          addTag(
            sim,
            sim.m4ProbeX + 36,
            sim.m4ProbeY - 12,
            `RIPROVA (${sim.m4MaxShots - sim.m4ShotsUsed} rim.)`,
            '#fde68a',
          );
          return;
        }
      }
    };

    const renderDocking = (ctx: CanvasRenderingContext2D, sim: SimState, w: number, h: number) => {
      const cx = w * 0.5;
      const cy = h * 0.46;
      const minDim = Math.min(w, h);

      const drewImg = drawCoverAnchored(
        ctx,
        gargantuaAssetRef.current,
        w,
        h,
        0.585,
        0.455,
        cx,
        cy,
        2.15,
        sim.horizonRoll,
      );
      if (!drewImg) {
        drawGargantuaFallback(ctx, starsRef.current, w, h, cx, cy, minDim * 0.13, sim.time, sim.horizonRoll);
      }

      drawDiskMotesAndLensing(
        ctx,
        motesRef.current,
        cx,
        cy,
        minDim * 0.13,
        sim.time,
        sim.horizonRoll - 0.18,
      );

      // Subtle vignette to emphasize forward Endurance cockpit view
      const vig = ctx.createRadialGradient(cx, cy, minDim * 0.18, cx, cy, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(4, 7, 13, 0.08)');
      vig.addColorStop(1, 'rgba(3, 6, 12, 0.55)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // Endurance spinning station in front of the Ranger cockpit
      const ringR = minDim * 0.305;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sim.enduranceAngle);

      // Structural inner ring
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.78)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // 4 main radial spokes
      for (let k = 0; k < 4; k += 1) {
        const a = (k * Math.PI) / 2;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
        ctx.lineTo(Math.cos(a) * ringR, Math.sin(a) * ringR);
        ctx.stroke();
      }

      // 12 orbital modules around the 64m ring
      for (let m = 0; m < 12; m += 1) {
        const a = (m / 12) * Math.PI * 2;
        const mx = Math.cos(a) * ringR;
        const my = Math.sin(a) * ringR;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(a + Math.PI * 0.5);

        ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
        ctx.shadowBlur = 6;
        ctx.fillStyle = m % 3 === 0 ? '#e2e8f0' : '#cbd5e1';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-10, -6.5, 20, 13, 3);
        ctx.fill();
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.fillStyle = m === 0 ? '#22d3ee' : m % 2 === 0 ? '#f59e0b' : '#475569';
        ctx.fillRect(-5, -2.5, 10, 5);
        ctx.restore();
      }

      // Central spinning docking collar target
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = sim.lockProgress >= 0.72 ? '#4ade80' : '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Docking hub alignment tabs
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      for (let t = 0; t < 4; t += 1) {
        const a = (t * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 11, Math.sin(a) * 11);
        ctx.lineTo(Math.cos(a) * 17, Math.sin(a) * 17);
        ctx.stroke();
      }

      ctx.restore();

      // Movable Ranger docking reticle (controlled by ↑ ↓ + centrifugal pull)
      const rx = cx + sim.crosshairX;
      const ry = cy + sim.crosshairY;
      const dist = Math.hypot(sim.crosshairX, sim.crosshairY);
      const rpmOk = Math.abs(67 - sim.rangerRpm) <= 3.3;
      const reticleColor =
        sim.lockProgress >= 0.72
          ? '#4ade80'
          : rpmOk && dist <= 17
            ? '#fbbf24'
            : '#22d3ee';

      // Guide line from hub to reticle when drifting
      if (dist > 4) {
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(rx, ry);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.save();
      ctx.translate(rx, ry);
      ctx.strokeStyle = reticleColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-9, 0);
      ctx.moveTo(9, 0);
      ctx.lineTo(20, 0);
      ctx.moveTo(0, -20);
      ctx.lineTo(0, -9);
      ctx.moveTo(0, 9);
      ctx.lineTo(0, 20);
      ctx.stroke();
      ctx.restore();

      // Cockpit canopy armored trapezoidal struts (First-person framing!)
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.95)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.25);
      ctx.lineTo(w * 0.14, 0);
      ctx.moveTo(w, h * 0.25);
      ctx.lineTo(w * 0.86, 0);
      ctx.moveTo(0, h * 0.76);
      ctx.lineTo(w * 0.12, h);
      ctx.moveTo(w, h * 0.76);
      ctx.lineTo(w * 0.88, h);
      ctx.stroke();

      // Cockpit bottom HUD console & Lock Bar
      const barW = Math.min(230, w - 56);
      const barX = (w - barW) * 0.5;
      const barY = h - 30;
      ctx.fillStyle = 'rgba(8, 13, 21, 0.84)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(barX - 8, barY - 18, barW + 16, 36, 10);
      ctx.fill();
      ctx.stroke();

      // Target RPM indicator text
      ctx.font = '700 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = sim.lockProgress >= 0.72 ? '#86efac' : '#bae6fd';
      const labelTxt =
        sim.lockProgress >= 0.72
          ? 'LOCK VERDE · PREMI A: DOCK!'
          : `SYNC 67.0 RPM (${sim.rangerRpm.toFixed(1)}) · CENTRA ↑↓`;
      ctx.fillText(labelTxt, w * 0.5, barY - 5);

      // Lock progress bar track + threshold marker at 72%
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(barX, barY + 2, barW, 8, 4);
      ctx.fill();

      const fillW = barW * sim.lockProgress;
      ctx.fillStyle =
        sim.lockProgress >= 0.72
          ? '#22c55e'
          : sim.lockProgress >= 0.35
            ? '#f59e0b'
            : '#38bdf8';
      if (fillW > 1) {
        ctx.beginPath();
        ctx.roundRect(barX, barY + 2, fillW, 8, 4);
        ctx.fill();
      }

      // 72% green threshold tick
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(barX + barW * 0.72 - 1, barY, 2, 12);
      ctx.restore();
    };

    const renderMiller = (ctx: CanvasRenderingContext2D, sim: SimState, w: number, h: number) => {
      const shiftX = (sim.m2Progress / 100) * 38;
      const drewImg = drawCoverAnchored(
        ctx,
        millerAssetRef.current,
        w,
        h,
        0.42,
        0.52,
        w * 0.42 - shiftX * 0.3,
        h * 0.52,
        1.14,
      );

      if (!drewImg) {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#334155');
        sky.addColorStop(0.6, '#475569');
        sky.addColorStop(1, '#0f172a');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
      }

      // Darken upper-right slightly so HUD elements pop sharply
      const haze = ctx.createLinearGradient(0, 0, w, 0);
      haze.addColorStop(0, 'rgba(6, 12, 22, 0.15)');
      haze.addColorStop(1, 'rgba(6, 12, 22, 0.38)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, w, h);

      // Orbit Endurance Escape Portal (top right)
      const portalAlpha = clamp((sim.m2Progress - 40) / 55, 0.22, 1);
      const px = w * 0.85;
      const py = h * 0.2;
      ctx.save();
      ctx.globalAlpha = portalAlpha;
      const pGlow = ctx.createRadialGradient(px, py, 4, px, py, 36);
      pGlow.addColorStop(0, 'rgba(34, 211, 238, 0.75)');
      pGlow.addColorStop(0.5, 'rgba(34, 211, 238, 0.2)');
      pGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = pGlow;
      ctx.beginPath();
      ctx.arc(px, py, 36, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(px, py, 20 + Math.sin(sim.time * 4) * 2, sim.time, sim.time + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '700 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#cffafe';
      ctx.fillText('ORBITA ENDURANCE', px, py - 24);
      ctx.restore();

      // Dynamic 1 km Tidal Wave wall chasing from left
      const wx = sim.m2WaveX;
      const waveGrad = ctx.createLinearGradient(0, 0, wx + 22, 0);
      waveGrad.addColorStop(0, 'rgba(5, 16, 28, 0.92)');
      waveGrad.addColorStop(0.75, 'rgba(15, 38, 58, 0.85)');
      waveGrad.addColorStop(1, 'rgba(56, 189, 248, 0.08)');
      ctx.fillStyle = waveGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(wx + 12, 0);
      for (let y = 0; y <= h; y += 16) {
        const curl = Math.sin(y * 0.045 - sim.time * 5.2) * 8 + Math.cos(y * 0.09 + sim.time * 3) * 4;
        ctx.lineTo(wx + curl, y);
      }
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Frothing white wave crest edge
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 14) {
        const curl = Math.sin(y * 0.045 - sim.time * 5.2) * 8 + Math.cos(y * 0.09 + sim.time * 3) * 4;
        if (y === 0) ctx.moveTo(wx + curl, y);
        else ctx.lineTo(wx + curl, y);
      }
      ctx.stroke();

      // Shallow ocean mirror surface at bottom
      const waterY = h - 18;
      ctx.fillStyle = 'rgba(14, 116, 144, 0.26)';
      ctx.fillRect(0, waterY, w, 18);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, waterY);
      ctx.lineTo(w, waterY);
      ctx.stroke();

      // Detached Stage 1 falling debris
      if (sim.m2StageDrop && sim.m2StageDrop.active) {
        ctx.save();
        ctx.translate(sim.m2StageDrop.x, sim.m2StageDrop.y);
        ctx.rotate(sim.m2StageDrop.rot);
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        ctx.fillRect(-10, -4, 20, 8);
        ctx.strokeRect(-10, -4, 20, 8);
        ctx.restore();
      }

      // Δv cells & tidal debris
      for (let i = 0; i < sim.m2Items.length; i += 1) {
        const item = sim.m2Items[i];
        if (!item) continue;
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rot);
        if (item.kind === 'fuel') {
          ctx.shadowColor = 'rgba(34, 211, 238, 0.7)';
          ctx.shadowBlur = 10;
          ctx.fillStyle = 'rgba(34, 211, 238, 0.24)';
          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-10, -10, 20, 20, 5);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.rotate(-item.rot);
          ctx.font = '800 9px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#cffafe';
          ctx.fillText('Δv', 0, 0.5);
        } else {
          ctx.fillStyle = '#475569';
          ctx.strokeStyle = '#f87171';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-10, -4);
          ctx.lineTo(2, -11);
          ctx.lineTo(11, 2);
          ctx.lineTo(-4, 10);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Ranger spacecraft
      const pitch = clamp(sim.m2Vy * 0.0028, -0.52, 0.45);
      const flash = sim.m2Invuln > 0 && Math.floor(sim.time * 16) % 2 === 0;
      drawRangerSprite(
        ctx,
        sim.m2X,
        sim.m2Y,
        pitch,
        1.05,
        joypadRef.current.actionA,
        sim.m2Staged,
        flash,
      );

      // Callout badge when ready to Stage or during safe grace period
      if (sim.m2GraceTimer > 0 && sim.phase === 'playing') {
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde68a';
        ctx.fillText('PARTENZA SICURA · TIENI A: BURN!', sim.m2X, sim.m2Y - 26);
      } else if (sim.m2Fuel <= 50 && !sim.m2Staged && sim.phase === 'playing') {
        const pulse = 0.65 + 0.35 * Math.sin(sim.time * 9);
        ctx.globalAlpha = pulse;
        ctx.font = '800 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#67e8f9';
        ctx.fillText('PREMI B: STAGE!', sim.m2X, sim.m2Y - 26);
        ctx.globalAlpha = 1;
      }
    };

    const renderMann = (ctx: CanvasRenderingContext2D, sim: SimState, w: number, h: number) => {
      // Moody frozen atmosphere of Mann's planet with subtle Gargantua sky ghost
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0c1b2e');
      sky.addColorStop(0.55, '#1e3a5f');
      sky.addColorStop(1, '#334155');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.globalAlpha = 0.22;
      drawCoverAnchored(ctx, gargantuaAssetRef.current, w, h, 0.585, 0.455, w * 0.72, h * 0.24, 1.05);
      ctx.restore();

      // Volumetric drifting icy clouds
      ctx.fillStyle = 'rgba(186, 230, 253, 0.08)';
      for (let c = 0; c < 4; c += 1) {
        const cx = ((c * 130 + sim.time * (14 + c * 4)) % (w + 140)) - 70;
        const cy = 28 + c * 32;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 85, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Falling snow speckles
      ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
      for (let i = 0; i < 36; i += 1) {
        const sx = (i * 73 + sim.time * (18 + (i % 4) * 8)) % w;
        const sy = (i * 59 + sim.time * (48 + (i % 3) * 14)) % (h - 32);
        ctx.fillRect(sx, sy, 1.8, 1.8);
      }

      // Jagged glacial mountain horizon & ground
      const groundY = h - 30;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, groundY - 12);
      ctx.lineTo(w * 0.18, groundY - 34);
      ctx.lineTo(w * 0.36, groundY - 8);
      ctx.lineTo(w * 0.65, groundY - 14);
      ctx.lineTo(w * 0.84, groundY - 38);
      ctx.lineTo(w, groundY - 10);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, groundY, w, 30);
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w, groundY);
      ctx.stroke();

      // Laser bolts
      for (let i = 0; i < sim.m3Bolts.length; i += 1) {
        const b = sim.m3Bolts[i];
        if (!b) continue;
        ctx.strokeStyle = b.overdrive ? '#fbbf24' : '#22d3ee';
        ctx.shadowColor = b.overdrive ? '#f59e0b' : '#22d3ee';
        ctx.shadowBlur = 10;
        ctx.lineWidth = b.overdrive ? 3.5 : 2.6;
        ctx.beginPath();
        ctx.moveTo(b.prevX, b.prevY);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Falling Solid Ice Cloud Blocks
      for (let i = 0; i < sim.m3Blocks.length; i += 1) {
        const blk = sim.m3Blocks[i];
        if (!blk) continue;
        ctx.save();
        ctx.translate(blk.x, blk.y);
        ctx.rotate(blk.rot);

        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 8;
        const iceGrad = ctx.createLinearGradient(-blk.r, -blk.r, blk.r, blk.r);
        iceGrad.addColorStop(0, '#e0f2fe');
        iceGrad.addColorStop(0.5, '#7dd3fc');
        iceGrad.addColorStop(1, '#0284c7');
        ctx.fillStyle = iceGrad;
        ctx.strokeStyle = blk.hp < blk.maxHp ? '#fde68a' : '#f0f9ff';
        ctx.lineWidth = 1.8;

        ctx.beginPath();
        for (let p = 0; p < blk.verts.length; p += 1) {
          const pt = blk.verts[p];
          if (!pt) continue;
          if (p === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Cracks if damaged
        if (blk.hp < blk.maxHp) {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-blk.r * 0.4, -blk.r * 0.3);
          ctx.lineTo(0, 2);
          ctx.lineTo(blk.r * 0.45, -blk.r * 0.15);
          ctx.stroke();
        }
        ctx.restore();

        // High-contrast ironic physics badge above each ice cloud
        ctx.font = '800 9px monospace';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(blk.label).width + 8;
        ctx.fillStyle = 'rgba(8, 13, 21, 0.8)';
        ctx.beginPath();
        ctx.roundRect(blk.x - tw * 0.5, blk.y - blk.r - 16, tw, 13, 4);
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        ctx.fillText(blk.label, blk.x, blk.y - blk.r - 6.5);
      }

      // Grounded Ranger + Roof Laser Turret + Hex Shield Dome
      const rangerX = w * 0.5;
      const rangerY = h - 38;

      // Shield dome
      if (sim.m3Hull > 0) {
        const shieldColor =
          sim.m3Hull === 3
            ? '34, 211, 238'
            : sim.m3Hull === 2
              ? '245, 158, 11'
              : '239, 68, 68';
        ctx.strokeStyle = `rgba(${shieldColor}, 0.72)`;
        ctx.fillStyle = `rgba(${shieldColor}, 0.1)`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rangerX, rangerY + 12, 42, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Aim guide dotted line
      ctx.strokeStyle =
        sim.m3OverdriveTimer > 0
          ? 'rgba(251, 191, 36, 0.38)'
          : 'rgba(34, 211, 238, 0.26)';
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(rangerX, rangerY - 14);
      ctx.lineTo(
        rangerX + Math.cos(sim.m3TurretAngle) * 145,
        rangerY - 14 + Math.sin(sim.m3TurretAngle) * 145,
      );
      ctx.stroke();
      ctx.setLineDash([]);

      // Grounded Ranger hull
      drawRangerSprite(
        ctx,
        rangerX,
        rangerY + 2,
        0,
        1.15,
        false,
        true,
        sim.m3Invuln > 0 && Math.floor(sim.time * 16) % 2 === 0,
      );

      // Rotating laser turret barrel
      ctx.save();
      ctx.translate(rangerX, rangerY - 12);
      ctx.rotate(sim.m3TurretAngle);
      ctx.fillStyle = sim.m3OverdriveTimer > 0 ? '#fbbf24' : '#38bdf8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(0, -3.5, 22, 7, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const renderSlingshot = (
      ctx: CanvasRenderingContext2D,
      sim: SimState,
      w: number,
      h: number,
    ) => {
      const geo = getSlingshotGeometry(w, h);
      sim.m4BhX = geo.bhX;
      sim.m4BhY = geo.bhY;
      sim.m4Rs = geo.rs;
      sim.m4Unit = geo.unit;

      const drewImg = drawCoverAnchored(
        ctx,
        gargantuaAssetRef.current,
        w,
        h,
        0.585,
        0.455,
        geo.bhX,
        geo.bhY,
        1.06,
      );

      if (!drewImg) {
        drawGargantuaFallback(
          ctx,
          starsRef.current,
          w,
          h,
          geo.bhX,
          geo.bhY,
          geo.rs,
          sim.time,
          0,
        );
      }

      drawDiskMotesAndLensing(
        ctx,
        motesRef.current,
        geo.bhX,
        geo.bhY,
        geo.rs,
        sim.time,
        -0.16,
      );

      // Subtle event horizon danger boundary
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(geo.bhX, geo.bhY, geo.rs * 1.03, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const spec = SLINGSHOT_HOLES[sim.m4Hole - 1] ?? SLINGSHOT_HOLES[0];
      const lx = geo.bhX + spec.launchDx * geo.unit;
      const ly = geo.bhY + spec.launchDy * geo.unit;

      // Launch platform marker
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(lx, ly, 12, 0, Math.PI * 2);
      ctx.stroke();

      // Predicted gravitational slingshot trajectory when aiming
      if (sim.m4SubState === 'aiming') {
        const rad = (sim.m4AngleDeg * Math.PI) / 180;
        const speed = geo.unit * (0.34 + (sim.m4Power / 100) * 0.62);
        let px = lx;
        let py = ly;
        let pvx = Math.cos(rad) * speed;
        let pvy = Math.sin(rad) * speed;
        let hitsHorizon = false;

        const previewPts: Array<{ x: number; y: number }> = [{ x: px, y: py }];
        for (let i = 0; i < 145; i += 1) {
          const step = stepSlingshotPhysics(
            px,
            py,
            pvx,
            pvy,
            geo.bhX,
            geo.bhY,
            geo.rs,
            geo.unit,
            0.016,
          );
          px = step.x;
          py = step.y;
          pvx = step.vx;
          pvy = step.vy;
          previewPts.push({ x: px, y: py });
          if (step.r <= geo.rs * 1.03) {
            hitsHorizon = true;
            break;
          }
          if (px < -20 || px > w + 20 || py < -20 || py > h + 20) {
            break;
          }
        }

        // Draw dashed curved preview arc
        ctx.save();
        ctx.strokeStyle = hitsHorizon
          ? 'rgba(248, 113, 113, 0.9)'
          : 'rgba(103, 232, 249, 0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        for (let i = 0; i < previewPts.length; i += 1) {
          const pt = previewPts[i];
          if (!pt) continue;
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Aim vector arrow from probe
        const arrowLen = 20 + (sim.m4Power / 100) * 24;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + Math.cos(rad) * arrowLen, ly + Math.sin(rad) * arrowLen);
        ctx.stroke();

        if (hitsHorizon) {
          const endPt = previewPts[previewPts.length - 1];
          if (endPt) {
            ctx.font = '800 9px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fca5a5';
            ctx.fillText('⚠ ORIZZONTE!', endPt.x, endPt.y - 10);
          }
        }
        ctx.restore();
      }

      // Luminous Scientific Buoys
      for (let i = 0; i < sim.m4Buoys.length; i += 1) {
        const buoy = sim.m4Buoys[i];
        if (!buoy) continue;
        const bx = geo.bhX + buoy.rx * geo.unit;
        const by = geo.bhY + buoy.ry * geo.unit;
        const bob = Math.sin(sim.time * 3.5 + i * 1.4) * 2.5;

        ctx.save();
        ctx.translate(bx, by + bob);
        if (buoy.collected) {
          ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#86efac';
          ctx.fillText('✓', 0, 0.5);
        } else {
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
          glow.addColorStop(0, 'rgba(34, 211, 238, 0.72)');
          glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 20, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, 11 + Math.sin(sim.time * 5 + i) * 1.6, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#fde68a';
          ctx.beginPath();
          ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = '800 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#e0f2fe';
          ctx.fillText(buoy.label, 0, -15);
        }
        ctx.restore();
      }

      // Probe flight trail
      if (sim.m4Trail.length > 1) {
        ctx.save();
        for (let i = 1; i < sim.m4Trail.length; i += 1) {
          const prev = sim.m4Trail[i - 1];
          const curr = sim.m4Trail[i];
          if (!prev || !curr) continue;
          const alpha = (i / sim.m4Trail.length) * 0.85;
          ctx.strokeStyle = `rgba(251, 191, 36, ${alpha.toFixed(2)})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Probe sprite
      const px = sim.m4SubState === 'aiming' ? lx : sim.m4ProbeX;
      const py = sim.m4SubState === 'aiming' ? ly : sim.m4ProbeY;
      const probeAng =
        sim.m4SubState === 'aiming'
          ? (sim.m4AngleDeg * Math.PI) / 180
          : Math.atan2(sim.m4ProbeVy, sim.m4ProbeVx);
      drawRangerSprite(ctx, px, py, probeAng, 0.72, sim.m4SubState === 'flying', true, false);

      // Hole title pill at top left of canvas
      ctx.fillStyle = 'rgba(8, 13, 21, 0.78)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(10, 10, 168, 22, 8);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 9.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(`BUCA ${sim.m4Hole}/3 · ${spec.name}`, 18, 24);
    };

    const tick = (now: number) => {
      const dt = clamp((now - lastTs) / 1000, 0.001, 0.05);
      lastTs = now;

      const sim = simRef.current;
      const joy = joypadRef.current;
      sim.time += dt;
      sim.shake = Math.max(0, sim.shake - dt * 24);

      if (sim.phase === 'playing') {
        switch (sim.mission) {
          case 'docking':
            updateDocking(sim, joy, dt);
            break;
          case 'miller':
            updateMiller(sim, joy, dt);
            break;
          case 'mann':
            updateMann(sim, joy, dt);
            break;
          case 'slingshot':
            updateSlingshot(sim, joy, dt);
            break;
        }
      }

      // Shared particles & floating tags update
      const nextParticles: Particle[] = [];
      for (let i = 0; i < sim.particles.length; i += 1) {
        const p = sim.particles[i];
        if (!p) continue;
        p.life -= dt;
        if (p.life > 0) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          nextParticles.push(p);
        }
      }
      sim.particles = nextParticles;

      const nextTags: FloatingTag[] = [];
      for (let i = 0; i < sim.tags.length; i += 1) {
        const t = sim.tags[i];
        if (!t) continue;
        t.life -= dt;
        if (t.life > 0) {
          t.y -= 20 * dt;
          nextTags.push(t);
        }
      }
      sim.tags = nextTags;

      // Render HiDPI 2D Canvas
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.round(stageW * dpr));
      const targetH = Math.max(1, Math.round(stageH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);

        if (sim.shake > 0.2) {
          ctx.translate(
            (Math.random() - 0.5) * sim.shake,
            (Math.random() - 0.5) * sim.shake,
          );
        }

        switch (sim.mission) {
          case 'docking':
            renderDocking(ctx, sim, stageW, stageH);
            break;
          case 'miller':
            renderMiller(ctx, sim, stageW, stageH);
            break;
          case 'mann':
            renderMann(ctx, sim, stageW, stageH);
            break;
          case 'slingshot':
            renderSlingshot(ctx, sim, stageW, stageH);
            break;
        }

        // Render particles
        for (let i = 0; i < sim.particles.length; i += 1) {
          const p = sim.particles[i];
          if (!p) continue;
          ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Render floating tags
        ctx.font = '800 10.5px monospace';
        ctx.textAlign = 'center';
        for (let i = 0; i < sim.tags.length; i += 1) {
          const t = sim.tags[i];
          if (!t) continue;
          ctx.globalAlpha = clamp(t.life / 0.95, 0, 1);
          ctx.fillStyle = 'rgba(4, 7, 13, 0.72)';
          ctx.fillText(t.text, t.x + 1, t.y + 1);
          ctx.fillStyle = t.color;
          ctx.fillText(t.text, t.x, t.y);
        }
        ctx.globalAlpha = 1;

        ctx.restore();
      }

      hudAccum += dt;
      if (hudAccum >= 0.085) {
        hudAccum = 0;
        syncHudNow();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [fireMannBolt, syncHudNow]);

  const activeMeta = getMissionMeta(missionId);
  const pillStyle = pillColors(hud.pillTone);

  return (
    <section
      className="stack"
      style={{
        gap: 8,
        width: '100%',
        maxWidth: '100%',
        overflowX: 'hidden',
      }}
    >
      {/* Compact 4-Mission Selector Strip */}
      <div
        role="tablist"
        aria-label="Seleziona missione Gargantua"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr)) auto',
          gap: 5,
          alignItems: 'center',
        }}
      >
        {MISSIONS.map((m) => {
          const active = m.id === missionId;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectMission(m.id)}
              style={{
                minHeight: 36,
                padding: '4px 5px',
                borderRadius: 10,
                border: active
                  ? '1px solid rgba(34, 211, 238, 0.72)'
                  : '1px solid rgba(50, 72, 97, 0.75)',
                background: active
                  ? 'rgba(34, 211, 238, 0.16)'
                  : 'rgba(17, 25, 35, 0.88)',
                color: active ? '#67e8f9' : '#94a3b8',
                fontSize: '0.68rem',
                fontWeight: 700,
                fontFamily: 'var(--font-mono)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {m.shortLabel}
            </button>
          );
        })}

        <button
          type="button"
          aria-label="Riavvia missione"
          onClick={() => resetMission(missionId, 'briefing')}
          style={{
            minHeight: 36,
            minWidth: 36,
            padding: '0 8px',
            borderRadius: 10,
            border: '1px solid rgba(50, 72, 97, 0.85)',
            background: 'rgba(17, 25, 35, 0.92)',
            color: '#cbd5e1',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <RotateCcw size={14} />
        </button>
      </div>

      {/* Unified Tactical Frame: Top HUD + Cinematographic Viewport */}
      <div
        style={{
          borderRadius: 16,
          border: '1px solid rgba(56, 189, 248, 0.28)',
          background: '#050910',
          overflow: 'hidden',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Compact 3-Metric HUD + Status Pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            padding: '7px 10px',
            background:
              'linear-gradient(180deg, rgba(16, 25, 37, 0.96), rgba(9, 14, 22, 0.96))',
            borderBottom: '1px solid rgba(56, 189, 248, 0.16)',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minWidth: 0,
              flex: 1,
              overflow: 'hidden',
            }}
          >
            {hud.metrics.map((metric) => (
              <div
                key={metric.label}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 3,
                  minWidth: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                <span
                  style={{
                    fontSize: '0.6rem',
                    color: '#7c93ad',
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '0.02em',
                  }}
                >
                  {metric.label}
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: metricTextColor(metric.tone),
                  }}
                >
                  {metric.value}
                </span>
              </div>
            ))}
          </div>

          <span
            className="mono"
            style={{
              flexShrink: 0,
              padding: '3px 8px',
              borderRadius: 999,
              border: `1px solid ${pillStyle.border}`,
              background: pillStyle.bg,
              color: pillStyle.text,
              boxShadow: pillStyle.glow,
              fontSize: '0.64rem',
              fontWeight: 800,
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
            }}
          >
            {hud.pillText}
          </span>
        </div>

        {/* HiDPI 60fps Cinematographic Viewport */}
        <div
          ref={stageRef}
          style={{
            position: 'relative',
            width: '100%',
            height: 'clamp(290px, 42dvh, 345px)',
            background: '#04070d',
            overflow: 'hidden',
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={onCanvasPointerDown}
            onPointerMove={onCanvasPointerMove}
            onPointerUp={onCanvasPointerUp}
            onPointerCancel={onCanvasPointerUp}
            style={{
              display: 'block',
              width: '100%',
              height: '100%',
              touchAction: 'none',
            }}
          />

          {/* Pre-Start Briefing Overlay (Zero Instant Deaths!) */}
          {hud.phase === 'briefing' && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 12,
                background: 'rgba(4, 7, 13, 0.56)',
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: 344,
                  padding: '13px 14px',
                  borderRadius: 14,
                  background:
                    'linear-gradient(180deg, rgba(16, 25, 38, 0.94), rgba(9, 14, 22, 0.97))',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  boxShadow: '0 14px 36px rgba(0, 0, 0, 0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <strong style={{ fontSize: '0.88rem', color: '#f8fafc', lineHeight: 1.2 }}>
                    {activeMeta.title}
                  </strong>
                  <span
                    className="badge badge-amber"
                    style={{ fontSize: '0.62rem', padding: '2px 7px' }}
                  >
                    <Sparkles size={11} />
                    <span>INTERSTELLAR AUDIT</span>
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    fontSize: '0.76rem',
                    lineHeight: 1.36,
                    color: '#e2e8f0',
                  }}
                >
                  <div>• {activeMeta.line1}</div>
                  <div>• {activeMeta.line2}</div>
                </div>

                <div
                  style={{
                    padding: '7px 9px',
                    borderRadius: 9,
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    fontSize: '0.72rem',
                    lineHeight: 1.35,
                    color: '#fde68a',
                    fontStyle: 'italic',
                  }}
                >
                  {activeMeta.joke}
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%', minHeight: 44, fontSize: '0.86rem' }}
                  onClick={startMission}
                >
                  <Play size={15} fill="currentColor" />
                  <span>AVVIA MISSIONE</span>
                </button>
              </div>
            </div>
          )}

          {/* Mission Victory / Defeat Debrief Overlay */}
          {(hud.phase === 'won' || hud.phase === 'lost') && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 12,
                background: 'rgba(4, 7, 13, 0.72)',
                backdropFilter: 'blur(5px)',
                WebkitBackdropFilter: 'blur(5px)',
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: 336,
                  padding: '14px',
                  borderRadius: 14,
                  background:
                    'linear-gradient(180deg, rgba(17, 25, 35, 0.96), rgba(9, 14, 21, 0.98))',
                  border:
                    hud.phase === 'won'
                      ? '1px solid rgba(34, 197, 94, 0.58)'
                      : '1px solid rgba(239, 68, 68, 0.58)',
                  boxShadow: '0 14px 36px rgba(0, 0, 0, 0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {hud.phase === 'won' ? (
                    <CheckCircle2 size={18} color="#4ade80" style={{ flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={18} color="#fca5a5" style={{ flexShrink: 0 }} />
                  )}
                  <strong
                    style={{
                      fontSize: '0.88rem',
                      color: hud.phase === 'won' ? '#86efac' : '#fecaca',
                      lineHeight: 1.2,
                    }}
                  >
                    {hud.outcomeTitle}
                  </strong>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.77rem',
                    lineHeight: 1.42,
                    color: '#dce8f4',
                  }}
                >
                  {hud.outcomeBody}
                </p>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, minHeight: 44, padding: '8px 10px', fontSize: '0.82rem' }}
                    onClick={() => resetMission(missionId, 'playing')}
                  >
                    <RotateCcw size={14} />
                    <span>Riprova</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1, minHeight: 44, padding: '8px 10px', fontSize: '0.8rem' }}
                    onClick={advanceMission}
                  >
                    <span>Prossima Missione</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dynamic Per-Mission VirtualJoypad */}
      <VirtualJoypad
        mode={activeMeta.joypadMode}
        labelA={activeMeta.labelA}
        toneA={activeMeta.toneA}
        labelB={activeMeta.labelB}
        toneB={activeMeta.toneB}
        onChange={handleJoypadChange}
        onPressA={handlePressA}
        onPressB={handlePressB}
      />
    </section>
  );
}
