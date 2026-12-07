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
  feathered: HTMLCanvasElement | null;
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

interface CloudCrack {
  xNorm: number;
  y: number;
  life: number;
  maxLife: number;
  seed: number;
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
  m3CloudCracks: CloudCrack[];
  m3SkyFlash: number;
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
  m4HorizonR: number;
  m4Unit: number;
}

// Measured exact pixel geometry of the black hole shadow in gargantua_bg.jpg (1376x768)
const GARGANTUA_BH_NORM_X = 889.5 / 1376;
const GARGANTUA_BH_NORM_Y = 381.5 / 768;
const GARGANTUA_HORIZON_NORM_H = 164.5 / 768;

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

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createSeededRng(initialSeed: number): () => number {
  let seed = initialSeed;
  return (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function createStars(count: number): Star2D[] {
  const tints = ['#E2E8F0', '#BAE6FD', '#F6E29C', '#CBD5E1'];
  const list: Star2D[] = [];
  const rand = createSeededRng(48271);
  for (let i = 0; i < count; i += 1) {
    list.push({
      nx: rand(),
      ny: rand(),
      size: 0.65 + rand() * 1.35,
      alpha: 0.25 + rand() * 0.65,
      tint: tints[Math.floor(rand() * tints.length)] ?? '#E2E8F0',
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

function createFeatheredImageCanvas(img: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || img.naturalWidth === 0 || img.naturalHeight === 0) {
    return null;
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);

  // Softly feather all four outer borders so M4 accretion disk & space blend seamlessly
  ctx.globalCompositeOperation = 'destination-in';

  const horizMask = ctx.createLinearGradient(0, 0, w, 0);
  horizMask.addColorStop(0, 'rgba(0,0,0,0)');
  horizMask.addColorStop(0.11, 'rgba(0,0,0,1)');
  horizMask.addColorStop(0.84, 'rgba(0,0,0,1)');
  horizMask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = horizMask;
  ctx.fillRect(0, 0, w, h);

  const vertMask = ctx.createLinearGradient(0, 0, 0, h);
  vertMask.addColorStop(0, 'rgba(0,0,0,0)');
  vertMask.addColorStop(0.14, 'rgba(0,0,0,1)');
  vertMask.addColorStop(0.86, 'rgba(0,0,0,1)');
  vertMask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = vertMask;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'source-over';
  return off;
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
  horizonR: number;
  unit: number;
} {
  const unit = Math.min(w, h);
  const rs = unit * 0.102;
  return {
    bhX: w * 0.54,
    bhY: h * 0.47,
    rs,
    horizonR: rs * 1.03,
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
  sim.m4HorizonR = geo.horizonR;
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
    m3CloudCracks: [],
    m3SkyFlash: 0,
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
    m4HorizonR: geo.horizonR,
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
      return '#00E6FF';
    case 'amber':
      return '#F6E29C';
    case 'green':
      return '#34D399';
    case 'danger':
      return '#FCA5A5';
    case 'neutral':
      return '#E2E8F0';
  }
}

function pillColors(tone: Tone): { border: string; bg: string; text: string; glow: string } {
  switch (tone) {
    case 'green':
      return {
        border: 'rgba(16, 185, 129, 0.58)',
        bg: 'rgba(16, 185, 129, 0.16)',
        text: '#A7F3D0',
        glow: '0 0 12px rgba(16, 185, 129, 0.24)',
      };
    case 'amber':
      return {
        border: 'rgba(212, 175, 55, 0.62)',
        bg: 'rgba(212, 175, 55, 0.18)',
        text: '#F6E29C',
        glow: '0 0 12px rgba(212, 175, 55, 0.22)',
      };
    case 'danger':
      return {
        border: 'rgba(239, 68, 68, 0.65)',
        bg: 'rgba(239, 68, 68, 0.2)',
        text: '#FECACA',
        glow: '0 0 14px rgba(239, 68, 68, 0.32)',
      };
    case 'cyan':
    case 'neutral':
      return {
        border: 'rgba(0, 230, 255, 0.55)',
        bg: 'rgba(0, 230, 255, 0.14)',
        text: '#B8F8FF',
        glow: '0 0 12px rgba(0, 230, 255, 0.22)',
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

function drawSpaceStarfield(
  ctx: CanvasRenderingContext2D,
  stars: readonly Star2D[],
  w: number,
  h: number,
  time: number,
  parallaxX = 0,
): void {
  const spaceGrad = ctx.createLinearGradient(0, 0, 0, h);
  spaceGrad.addColorStop(0, '#070C17');
  spaceGrad.addColorStop(0.55, '#0B1220');
  spaceGrad.addColorStop(1, '#0F1A2C');
  ctx.fillStyle = spaceGrad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i];
    if (!s) continue;
    const sx = ((s.nx * w + parallaxX) % w + w) % w;
    const sy = s.ny * h;
    ctx.globalAlpha = s.alpha * (0.72 + 0.28 * Math.sin(time * 2.2 + i));
    ctx.fillStyle = s.tint;
    ctx.beginPath();
    ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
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
  clampEdges = true,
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

  if (Math.abs(rotationRad) > 0.0005 || !clampEdges) {
    ctx.save();
    ctx.translate(targetX, targetY);
    if (Math.abs(rotationRad) > 0.0005) {
      ctx.rotate(rotationRad);
    }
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
  bg.addColorStop(0, '#172434');
  bg.addColorStop(1, '#0B1220');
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
  archGrad.addColorStop(0, 'rgba(0, 230, 255, 0.72)');
  archGrad.addColorStop(0.5, 'rgba(246, 226, 156, 0.92)');
  archGrad.addColorStop(1, 'rgba(212, 175, 55, 0.78)');

  ctx.strokeStyle = archGrad;
  ctx.lineWidth = rs * 0.42;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.24, Math.PI, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = rs * 0.26;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.18, 0, Math.PI);
  ctx.stroke();

  ctx.fillStyle = '#03060C';
  ctx.beginPath();
  ctx.arc(0, 0, rs, 0, Math.PI * 2);
  ctx.fill();

  const diskGrad = ctx.createLinearGradient(-rs * 3.3, 0, rs * 3.3, 0);
  diskGrad.addColorStop(0, 'rgba(0, 230, 255, 0)');
  diskGrad.addColorStop(0.24, 'rgba(224, 242, 254, 0.9)');
  diskGrad.addColorStop(0.5, 'rgba(255, 250, 235, 0.96)');
  diskGrad.addColorStop(0.76, 'rgba(212, 175, 55, 0.84)');
  diskGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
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

  const pulse = 0.74 + 0.26 * Math.sin(time * 2.6);
  const ringGrad = ctx.createRadialGradient(0, 0, rs * 0.95, 0, 0, rs * 1.32);
  ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  ringGrad.addColorStop(0.32, `rgba(246, 226, 156, ${0.26 * pulse})`);
  ringGrad.addColorStop(0.65, `rgba(0, 230, 255, ${0.15 * pulse})`);
  ringGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.32, 0, Math.PI * 2);
  ctx.fill();

  // Thin bright inner photon sphere
  ctx.strokeStyle = `rgba(254, 249, 224, ${0.42 * pulse})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, rs, 0, Math.PI * 2);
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
    ctx.globalAlpha = m.alpha * (approaching ? 0.82 : 0.62);
    ctx.fillStyle = approaching ? '#BAE6FD' : '#D4AF37';
    ctx.beginPath();
    ctx.arc(px, py, m.size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawBrushedCockpitFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  ctx.save();

  // Diagonal canopy glass reflection sheen across windshield
  const glassGrad = ctx.createLinearGradient(0, 0, w, h);
  glassGrad.addColorStop(0, 'rgba(226, 232, 240, 0.05)');
  glassGrad.addColorStop(0.28, 'rgba(0, 230, 255, 0.03)');
  glassGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.075)');
  glassGrad.addColorStop(0.54, 'rgba(0, 230, 255, 0)');
  glassGrad.addColorStop(1, 'rgba(212, 175, 55, 0.04)');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle curved inner canopy glare arc
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.09)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.16, h * 0.04);
  ctx.quadraticCurveTo(w * 0.5, h * 0.11, w * 0.84, h * 0.04);
  ctx.stroke();

  // Brushed 3D metallic canopy struts (outer shadow + brushed body + inner highlight)
  const struts: ReadonlyArray<[number, number, number, number]> = [
    [0, h * 0.26, w * 0.145, 0],
    [w, h * 0.26, w * 0.855, 0],
    [0, h * 0.76, w * 0.125, h],
    [w, h * 0.76, w * 0.875, h],
  ];

  for (let i = 0; i < struts.length; i += 1) {
    const s = struts[i];
    if (!s) continue;
    const [x1, y1, x2, y2] = s;

    // Outer dark drop shadow
    ctx.strokeStyle = 'rgba(3, 7, 15, 0.72)';
    ctx.lineWidth = 17;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Brushed titanium/steel metallic core
    const metalGrad = ctx.createLinearGradient(x1, y1, x2, y2);
    metalGrad.addColorStop(0, '#172434');
    metalGrad.addColorStop(0.38, '#3B4E64');
    metalGrad.addColorStop(0.68, '#2C3E50');
    metalGrad.addColorStop(1, '#111C2D');
    ctx.strokeStyle = metalGrad;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Specular champagne-gold inner bevel edge
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
    ctx.lineWidth = 1.4;
    const insetSignX = x1 < w * 0.5 ? 5 : -5;
    ctx.beginPath();
    ctx.moveTo(x1 + insetSignX, y1);
    ctx.lineTo(x2 + insetSignX, y2);
    ctx.stroke();

    // Rivet bolts along strut
    for (const t of [0.28, 0.68]) {
      const rx = lerp(x1, x2, t);
      const ry = lerp(y1, y2, t);
      ctx.fillStyle = '#0B1220';
      ctx.beginPath();
      ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.beginPath();
      ctx.arc(rx - 0.5, ry - 0.5, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Brushed top dashboard brow & bottom cockpit cowl
  const topBrow = ctx.createLinearGradient(0, 0, 0, 12);
  topBrow.addColorStop(0, '#0B1220');
  topBrow.addColorStop(0.6, '#172434');
  topBrow.addColorStop(1, 'rgba(23, 36, 52, 0)');
  ctx.fillStyle = topBrow;
  ctx.fillRect(0, 0, w, 12);

  ctx.restore();
}

function drawEnduranceStation(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ringR: number,
  angle: number,
  lockReady: boolean,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Outer drop shadow for 3D depth
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 10;

  // Metallic 3D ring hull
  const ringGrad = ctx.createLinearGradient(-ringR, -ringR, ringR, ringR);
  ringGrad.addColorStop(0, '#E2E8F0');
  ringGrad.addColorStop(0.5, '#94A3B8');
  ringGrad.addColorStop(1, '#475569');
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = Math.max(2.5, ringR * 0.055);
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // 4 radial metallic struts
  for (let k = 0; k < 4; k += 1) {
    const a = (k * Math.PI) / 2;
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = Math.max(2, ringR * 0.055);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * ringR * 0.16, Math.sin(a) * ringR * 0.16);
    ctx.lineTo(Math.cos(a) * ringR, Math.sin(a) * ringR);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * ringR * 0.18, Math.sin(a) * ringR * 0.18 - 1);
    ctx.lineTo(Math.cos(a) * ringR * 0.96, Math.sin(a) * ringR * 0.96 - 1);
    ctx.stroke();
  }

  // 12 faceted 3D orbital modules
  const modScale = clamp(ringR / 90, 0.35, 1.1);
  const mw = 20 * modScale;
  const mh = 13 * modScale;
  for (let m = 0; m < 12; m += 1) {
    const a = (m / 12) * Math.PI * 2;
    const mx = Math.cos(a) * ringR;
    const my = Math.sin(a) * ringR;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(a + Math.PI * 0.5);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 6;
    const modGrad = ctx.createLinearGradient(0, -mh * 0.5, 0, mh * 0.5);
    modGrad.addColorStop(0, m % 3 === 0 ? '#F8FAFC' : '#E2E8F0');
    modGrad.addColorStop(0.55, '#CBD5E1');
    modGrad.addColorStop(1, '#475569');
    ctx.fillStyle = modGrad;
    ctx.strokeStyle = '#172434';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-mw * 0.5, -mh * 0.5, mw, mh, 3 * modScale);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    // Bevel specular top highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillRect(-mw * 0.4, -mh * 0.42, mw * 0.8, Math.max(1, 1.5 * modScale));

    // Module telemetry window / gold or cyan band
    ctx.fillStyle = m === 0 ? '#00E6FF' : m % 2 === 0 ? '#D4AF37' : '#334155';
    ctx.fillRect(-mw * 0.26, -mh * 0.16, mw * 0.52, mh * 0.34);
    ctx.restore();
  }

  // Central spinning docking collar target
  const hubR = Math.max(7, ringR * 0.185);
  const hubGrad = ctx.createRadialGradient(-hubR * 0.25, -hubR * 0.25, 1, 0, 0, hubR);
  hubGrad.addColorStop(0, '#1E2E42');
  hubGrad.addColorStop(1, '#0B1220');
  ctx.fillStyle = hubGrad;
  ctx.strokeStyle = lockReady ? '#10B981' : '#00E6FF';
  ctx.lineWidth = Math.max(1.6, 2.6 * modScale);
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#F6E29C';
  ctx.lineWidth = Math.max(1.2, 2 * modScale);
  for (let t = 0; t < 4; t += 1) {
    const a = (t * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * hubR * 0.62, Math.sin(a) * hubR * 0.62);
    ctx.lineTo(Math.cos(a) * hubR, Math.sin(a) * hubR);
    ctx.stroke();
  }

  ctx.restore();
}

function drawFacetedIceBlock(
  ctx: CanvasRenderingContext2D,
  blk: IceBlock,
): void {
  ctx.save();
  ctx.translate(blk.x, blk.y);
  ctx.rotate(blk.rot);

  ctx.shadowColor = 'rgba(2, 6, 18, 0.62)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  // Apex shifted slightly toward viewer's upper-left perspective for 3D crystal relief
  const apexX = -blk.r * 0.16;
  const apexY = -blk.r * 0.18;

  // Rotate global top-left light vector (-0.65, -0.76) into local crystal space
  const cosR = Math.cos(-blk.rot);
  const sinR = Math.sin(-blk.rot);
  const lightX = cosR * -0.65 - sinR * -0.76;
  const lightY = sinR * -0.65 + cosR * -0.76;

  // Fill outer silhouette first so shadow & crisp borders stay unified
  ctx.beginPath();
  for (let p = 0; p < blk.verts.length; p += 1) {
    const pt = blk.verts[p];
    if (!pt) continue;
    if (p === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.fillStyle = '#0C4A6E';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Draw individual 3D crystal facets shaded by facet normal dot light vector
  const count = blk.verts.length;
  for (let p = 0; p < count; p += 1) {
    const v1 = blk.verts[p];
    const v2 = blk.verts[(p + 1) % count];
    if (!v1 || !v2) continue;
    const midX = (v1.x + v2.x) * 0.5;
    const midY = (v1.y + v2.y) * 0.5;
    const len = Math.max(0.001, Math.hypot(midX, midY));
    const ndotl = clamp((midX / len) * lightX + (midY / len) * lightY, -1, 1);

    let facetColor = '#38BDF8';
    if (ndotl > 0.45) {
      facetColor = '#F0F9FF';
    } else if (ndotl > 0.1) {
      facetColor = '#BAE6FD';
    } else if (ndotl > -0.25) {
      facetColor = '#38BDF8';
    } else if (ndotl > -0.6) {
      facetColor = '#0284C7';
    } else {
      facetColor = '#172434';
    }

    ctx.fillStyle = facetColor;
    ctx.beginPath();
    ctx.moveTo(apexX, apexY);
    ctx.lineTo(v1.x, v1.y);
    ctx.lineTo(v2.x, v2.y);
    ctx.closePath();
    ctx.fill();

    // Subtle specular ridge between facets
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(apexX, apexY);
    ctx.lineTo(v1.x, v1.y);
    ctx.stroke();
  }

  // Outer crystal rim
  ctx.strokeStyle = blk.hp < blk.maxHp ? '#F6E29C' : '#E0F2FE';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  for (let p = 0; p < count; p += 1) {
    const pt = blk.verts[p];
    if (!pt) continue;
    if (p === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.stroke();

  // Cracks if damaged
  if (blk.hp < blk.maxHp) {
    ctx.strokeStyle = '#0B1220';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-blk.r * 0.45, -blk.r * 0.32);
    ctx.lineTo(apexX, apexY + 4);
    ctx.lineTo(blk.r * 0.48, -blk.r * 0.12);
    ctx.moveTo(apexX, apexY + 4);
    ctx.lineTo(-blk.r * 0.08, blk.r * 0.45);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.72)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  ctx.restore();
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
    grad.addColorStop(0, staged ? '#ECFEFF' : '#FEF3C7');
    grad.addColorStop(0.4, staged ? '#00E6FF' : '#D4AF37');
    grad.addColorStop(1, 'rgba(0, 230, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-14, -5);
    ctx.lineTo(-14 - flameLen, 0);
    ctx.lineTo(-14, 5);
    ctx.closePath();
    ctx.fill();
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  // Stage 1 booster attached underneath if not staged
  if (!staged) {
    ctx.fillStyle = '#2C3E50';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-14, 5, 19, 6, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#D4AF37';
    ctx.fillRect(-10, 6.5, 4, 3);
  }

  // Main Ranger delta hull with 3D metallic top-to-bottom bevel
  const bodyGrad = ctx.createLinearGradient(-14, -10, 18, 8);
  bodyGrad.addColorStop(0, '#CBD5E1');
  bodyGrad.addColorStop(0.5, '#F8FAFC');
  bodyGrad.addColorStop(1, '#64748B');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#E2E8F0';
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

  // Gold accent wing trim
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-11, 5.5);
  ctx.lineTo(10, 1.8);
  ctx.stroke();

  // Dark heat-shield trim & cockpit canopy
  ctx.fillStyle = '#0B1220';
  ctx.beginPath();
  ctx.moveTo(12, -1);
  ctx.lineTo(1, -5.5);
  ctx.lineTo(-2, -1);
  ctx.lineTo(5, 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#00E6FF';
  ctx.globalAlpha = 0.78;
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

  const gargantuaAssetRef = useRef<ImageAsset>({ img: null, feathered: null, ready: false });
  const millerAssetRef = useRef<ImageAsset>({ img: null, feathered: null, ready: false });
  const mannAssetRef = useRef<ImageAsset>({ img: null, feathered: null, ready: false });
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

    const loadOne = (path: string, target: ImageAsset, feather = false) => {
      const img = new Image();
      target.img = img;
      img.onload = () => {
        if (!alive) return;
        target.feathered = feather ? createFeatheredImageCanvas(img) : null;
        target.ready = true;
      };
      img.onerror = () => {
        if (!alive) return;
        target.feathered = null;
        target.ready = false;
      };
      img.src = `${import.meta.env.BASE_URL}${path}`;
    };

    loadOne('assets/gargantua/gargantua_bg.jpg', gargantuaAssetRef.current, true);
    loadOne('assets/gargantua/miller_ocean.jpg', millerAssetRef.current);
    loadOne('assets/gargantua/mann_ice.jpg', mannAssetRef.current);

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
        spawnBurst(sim, sim.stageW * 0.5, sim.stageH * 0.5, '#10B981', 28, 150);
        synthRef.current?.playWin();
        syncHudNow();
      } else if (sim.m1Invuln <= 0) {
        sim.m1Hull -= 1;
        sim.m1Invuln = 1.05;
        sim.shake = 8;
        sim.crosshairVy += (sim.crosshairY >= 0 ? 1 : -1) * 48;
        addTag(sim, sim.stageW * 0.5, sim.stageH * 0.36, 'NO SYNC! -1 HULL', '#EF4444');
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
        spawnBurst(sim, sim.m4ProbeX, sim.m4ProbeY, '#D4AF37', 12, 85);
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
        addTag(sim, sim.m2X, sim.m2Y - 24, 'FUEL > 50% · ATTENDI', '#F6E29C');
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
      spawnBurst(sim, sim.m2X - 8, sim.m2Y + 8, '#00E6FF', 20, 125);
      addTag(sim, sim.m2X, sim.m2Y - 26, 'STAGE 1 SGANCIATO! Δv ×2', '#00E6FF');
      synthRef.current?.playShoot();
      synthRef.current?.playPoint();
      syncHudNow();
      return;
    }

    if (sim.mission === 'mann') {
      if (sim.m3OverdriveCharge >= 100 && sim.m3OverdriveTimer <= 0) {
        sim.m3OverdriveTimer = 3.6;
        sim.m3OverdriveCharge = 0;
        addTag(sim, sim.stageW * 0.5, sim.stageH - 74, 'OVERDRIVE 3×!', '#F6E29C');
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
      sim.m4HorizonR = geo.horizonR;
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
            '#00E6FF',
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
          spawnBurst(sim, 26, 26, '#00E6FF', 1, 50);
          spawnBurst(sim, sim.stageW - 26, 26, '#00E6FF', 1, 50);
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
          addTag(sim, sim.stageW * 0.5, sim.stageH * 0.34, 'FORZA CENTRIFUGA! -1', '#EF4444');
          synthRef.current?.playHit();
          if (sim.m1Hull <= 0) {
            sim.phase = 'lost';
            synthRef.current?.playFail();
            return;
          }
        }
      }

      // Relative spin of Endurance and Gargantua backdrop 1:1 with (67.0 - rangerRpm)
      const relRadPerSec = ((67.0 - sim.rangerRpm) / 60) * Math.PI * 2 * 0.55;
      sim.enduranceAngle += relRadPerSec * dt;
      sim.horizonRoll += relRadPerSec * 0.72 * dt;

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
            color: sim.m2Staged ? '#00E6FF' : '#D4AF37',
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
        if (sim.m2Progress < 24 && Math.random() < 0.6) {
          spawnBurst(sim, sim.m2X, waterY + 4, '#BAE6FD', 2, 70);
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

      // Detached 1st stage falling downward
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
          spawnBurst(sim, sim.m2X, sim.m2Y, '#E0F2FE', 16, 120);
          addTag(
            sim,
            sim.m2X + 12,
            sim.m2Y - 18,
            sim.m2Progress > 55 ? 'TURBOLENZA! -1 SCUDO' : 'CRESTA ONDA! -1 SCUDO',
            '#EF4444',
          );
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
            spawnBurst(sim, item.x, item.y, '#00E6FF', 12, 95);
            addTag(sim, item.x, item.y - 12, 'Δv +20%', '#00E6FF');
            synthRef.current?.playPoint();
          } else if (sim.m2Invuln <= 0) {
            sim.m2Hull -= 1;
            sim.m2Invuln = 1.2;
            sim.shake = 8;
            spawnBurst(sim, item.x, item.y, '#D4AF37', 14, 110);
            addTag(sim, item.x, item.y - 12, 'DETRITO! -1 SCUDO', '#EF4444');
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
        spawnBurst(sim, sim.m2X, sim.m2Y, '#10B981', 26, 140);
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
      sim.m3SkyFlash = Math.max(0, sim.m3SkyFlash - dt * 3.4);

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

      // Decay upper cloud fracture cracks
      const activeCracks: CloudCrack[] = [];
      for (let i = 0; i < sim.m3CloudCracks.length; i += 1) {
        const c = sim.m3CloudCracks[i];
        if (!c) continue;
        c.life -= dt;
        if (c.life > 0) activeCracks.push(c);
      }
      sim.m3CloudCracks = activeCracks;

      // Spawn solid ice blocks detaching from fractures in the upper cloud bank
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

        // Upper cloud crack + lightning flash at detachment origin
        sim.m3SkyFlash = 0.85;
        sim.m3CloudCracks.push({
          xNorm: spawnX / w,
          y: 26,
          life: 1.05,
          maxLife: 1.05,
          seed: sim.m3LabelCursor * 1.73,
        });
        spawnBurst(sim, spawnX, 26, '#00E6FF', 10, 95);

        sim.m3Blocks.push({
          x: spawnX,
          y: 22,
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

      // Check bolt vs ice blocks
      const survivedBlocks: IceBlock[] = [];
      for (let i = 0; i < sim.m3Blocks.length; i += 1) {
        const blk = sim.m3Blocks[i];
        if (!blk) continue;
        blk.vy += 24 * dt; // Archimedes gravity
        blk.x += blk.vx * dt;
        blk.y += blk.vy * dt;
        blk.rot += blk.vRot * dt;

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
            spawnBurst(sim, cx, cy, '#BAE6FD', 8, 95);
            if (blk.hp <= 0) {
              blockDestroyed = true;
              sim.m3Destroyed += 1;
              sim.m3OverdriveCharge = Math.min(100, sim.m3OverdriveCharge + 10);
              spawnBurst(sim, blk.x, blk.y, '#00E6FF', 18, 125);
              addTag(sim, blk.x, blk.y - 10, `${sim.m3Destroyed}/14`, '#00E6FF');
              synthRef.current?.playPoint();
              break;
            } else {
              addTag(sim, blk.x, blk.y - 14, 'CRACK!', '#F6E29C');
            }
          }
        }

        if (blockDestroyed) {
          continue;
        }

        const distToRanger = Math.hypot(blk.x - rangerX, blk.y - rangerY);
        if (blk.y >= h - 54 || distToRanger <= blk.r + 34) {
          spawnBurst(sim, blk.x, blk.y, '#EF4444', 18, 120);
          if (sim.m3Invuln <= 0) {
            sim.m3Hull -= 1;
            sim.m3Invuln = 0.55;
            sim.shake = 10;
            addTag(sim, rangerX, rangerY - 40, 'ARCHIMEDE! -1 SCUDO', '#EF4444');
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
        spawnBurst(sim, rangerX, rangerY - 40, '#10B981', 30, 150);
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
          sim.m4Power = clamp(sim.m4Power - joy.y * 46 * dt, 22, 100);
        }
        return;
      }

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

        // Event Horizon capture
        if (res.r <= sim.m4HorizonR) {
          spawnBurst(sim, res.x, res.y, '#EF4444', 30, 145);
          sim.shake = 12;
          sim.phase = 'lost';
          sim.loseReasonOverride = 'Nessuna libreria 5D trovata: solo spaghettificazione!';
          synthRef.current?.playFail();
          return;
        }

        const hitR = sim.m4Unit * 0.072;
        for (let b = 0; b < sim.m4Buoys.length; b += 1) {
          const buoy = sim.m4Buoys[b];
          if (!buoy || buoy.collected) continue;
          const bx = sim.m4BhX + buoy.rx * sim.m4Unit;
          const by = sim.m4BhY + buoy.ry * sim.m4Unit;
          if (Math.hypot(res.x - bx, res.y - by) <= hitR) {
            buoy.collected = true;
            spawnBurst(sim, bx, by, '#10B981', 18, 115);
            addTag(sim, bx, by - 14, `${buoy.label} OK!`, '#A7F3D0');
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
              '#10B981',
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
            '#F6E29C',
          );
          return;
        }
      }
    };

    const renderDocking = (ctx: CanvasRenderingContext2D, sim: SimState, w: number, h: number) => {
      const cx = w * 0.5;
      const cy = h * 0.46;
      const minDim = Math.min(w, h);

      // Live rotation & 1:1 offset coupling to (67.0 - rangerRpm) and (offsetX, offsetY)
      const bgTargetX = cx - sim.crosshairX * 1.15;
      const bgTargetY = cy - sim.crosshairY * 1.15;
      const rpmTilt = (67.0 - sim.rangerRpm) * 0.0045;
      const bgRot = sim.horizonRoll + rpmTilt;

      let drewImg = false;
      const gAsset = gargantuaAssetRef.current;
      if (gAsset.ready && gAsset.img && gAsset.img.naturalWidth > 0 && gAsset.img.naturalHeight > 0) {
        const iw = gAsset.img.naturalWidth;
        const ih = gAsset.img.naturalHeight;
        // Ensure zero corner clipping regardless of full 360deg rotation + (offsetX, offsetY) shift
        const minHalfSpan = Math.hypot(w * 0.5, h * 0.5) + 95;
        const safeScale = Math.max(
          minHalfSpan / (Math.min(GARGANTUA_BH_NORM_X, 1 - GARGANTUA_BH_NORM_X) * iw),
          minHalfSpan / (Math.min(GARGANTUA_BH_NORM_Y, 1 - GARGANTUA_BH_NORM_Y) * ih),
        );
        const dw = iw * safeScale;
        const dh = ih * safeScale;
        ctx.save();
        ctx.translate(bgTargetX, bgTargetY);
        ctx.rotate(bgRot);
        ctx.drawImage(
          gAsset.img,
          -GARGANTUA_BH_NORM_X * dw,
          -GARGANTUA_BH_NORM_Y * dh,
          dw,
          dh,
        );
        ctx.restore();
        drewImg = true;
      }

      if (!drewImg) {
        drawGargantuaFallback(
          ctx,
          starsRef.current,
          w,
          h,
          bgTargetX,
          bgTargetY,
          minDim * 0.13,
          sim.time,
          bgRot,
        );
      }

      drawDiskMotesAndLensing(
        ctx,
        motesRef.current,
        bgTargetX,
        bgTargetY,
        minDim * 0.13,
        sim.time,
        bgRot - 0.18,
      );

      // Subtle vignette framing forward Endurance approach
      const vig = ctx.createRadialGradient(cx, cy, minDim * 0.18, cx, cy, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(11, 18, 32, 0.08)');
      vig.addColorStop(1, 'rgba(6, 10, 20, 0.55)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // Endurance spinning station outside cockpit with subtle parallax vs offset
      const ex = cx - sim.crosshairX * 0.18;
      const ey = cy - sim.crosshairY * 0.18;
      const ringR = minDim * 0.305;
      drawEnduranceStation(
        ctx,
        ex,
        ey,
        ringR,
        sim.enduranceAngle,
        sim.lockProgress >= 0.72,
        1,
      );

      // Movable Ranger docking reticle
      const rx = cx + sim.crosshairX;
      const ry = cy + sim.crosshairY;
      const dist = Math.hypot(sim.crosshairX, sim.crosshairY);
      const rpmOk = Math.abs(67 - sim.rangerRpm) <= 3.3;
      const reticleColor =
        sim.lockProgress >= 0.72
          ? '#10B981'
          : rpmOk && dist <= 17
            ? '#D4AF37'
            : '#00E6FF';

      if (dist > 4) {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(ex, ey);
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

      // Brushed 3D metallic canopy struts & windshield glass reflections
      drawBrushedCockpitFrame(ctx, w, h);

      // Cockpit bottom HUD console & Lock Bar
      ctx.save();
      const barW = Math.min(230, w - 56);
      const barX = (w - barW) * 0.5;
      const barY = h - 30;
      ctx.fillStyle = 'rgba(11, 18, 32, 0.88)';
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(barX - 8, barY - 18, barW + 16, 36, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = sim.lockProgress >= 0.72 ? '#A7F3D0' : '#E2E8F0';
      const labelTxt =
        sim.lockProgress >= 0.72
          ? 'LOCK VERDE · PREMI A: DOCK!'
          : `SYNC 67.0 RPM (${sim.rangerRpm.toFixed(1)}) · CENTRA ↑↓`;
      ctx.fillText(labelTxt, w * 0.5, barY - 5);

      ctx.fillStyle = '#172434';
      ctx.beginPath();
      ctx.roundRect(barX, barY + 2, barW, 8, 4);
      ctx.fill();

      const fillW = barW * sim.lockProgress;
      ctx.fillStyle =
        sim.lockProgress >= 0.72
          ? '#10B981'
          : sim.lockProgress >= 0.35
            ? '#D4AF37'
            : '#00E6FF';
      if (fillW > 1) {
        ctx.beginPath();
        ctx.roundRect(barX, barY + 2, fillW, 8, 4);
        ctx.fill();
      }

      ctx.fillStyle = '#F6E29C';
      ctx.fillRect(barX + barW * 0.72 - 1, barY, 2, 12);
      ctx.restore();
    };

    const renderMiller = (ctx: CanvasRenderingContext2D, sim: SimState, w: number, h: number) => {
      // Real altitude 0..1 mapped 1:1 from sim.m2Progress (0->100%)
      const altitude = clamp(sim.m2Progress / 100, 0, 1);

      // Layer 1: Deep Orbital Space (#0B1220 + Stars + Gargantua emerging at high altitude)
      drawSpaceStarfield(ctx, starsRef.current, w, h, sim.time, -altitude * 28);

      const spaceFade = smoothstep(0.26, 0.84, altitude);
      if (spaceFade > 0.01) {
        ctx.save();
        ctx.globalAlpha = spaceFade;
        const drewGarg = drawCoverAnchored(
          ctx,
          gargantuaAssetRef.current,
          w,
          h,
          GARGANTUA_BH_NORM_X,
          GARGANTUA_BH_NORM_Y,
          w * 0.42,
          h * 0.34,
          1.05,
        );
        if (!drewGarg) {
          drawGargantuaFallback(
            ctx,
            starsRef.current,
            w,
            h,
            w * 0.42,
            h * 0.34,
            Math.min(w, h) * 0.14,
            sim.time,
            0,
          );
        }
        ctx.restore();
      }

      // Layer 2: Stratosphere atmospheric blue-cobalt sky fading out with altitude
      const atmoAlpha = clamp(1 - smoothstep(0.45, 0.96, altitude), 0, 1);
      if (atmoAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = atmoAlpha;
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, altitude > 0.25 ? '#0D1E36' : '#293D54');
        sky.addColorStop(0.55, '#172434');
        sky.addColorStop(1, '#0F172A');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Layer 3: miller_ocean.jpg descending vertically 1:1 with altitude (0 -> 100%)
      const oceanAlpha = clamp(1 - smoothstep(0.58, 0.95, altitude), 0, 1);
      const oceanDropY = altitude * h * 1.18;
      if (oceanAlpha > 0.01 && oceanDropY < h + 16) {
        const mAsset = millerAssetRef.current;
        if (mAsset.ready && mAsset.img && mAsset.img.naturalWidth > 0 && mAsset.img.naturalHeight > 0) {
          const iw = mAsset.img.naturalWidth;
          const ih = mAsset.img.naturalHeight;
          const scale = Math.max(w / iw, h / ih) * 1.12;
          const dw = iw * scale;
          const dh = ih * scale;
          const shiftX = altitude * 36;
          const dx = clamp(w * 0.42 - 0.42 * dw - shiftX * 0.3, w - dw, 0);
          const dy = oceanDropY - (dh - h) * 0.35;

          ctx.save();
          ctx.globalAlpha = oceanAlpha;
          ctx.drawImage(mAsset.img, dx, dy, dw, dh);

          // Soft atmospheric mist along upper horizon edge when planet sinks downward
          if (oceanDropY > 1) {
            const horizonMist = ctx.createLinearGradient(0, dy - 18, 0, dy + 42);
            horizonMist.addColorStop(0, 'rgba(11, 18, 32, 0)');
            horizonMist.addColorStop(0.45, 'rgba(103, 232, 249, 0.28)');
            horizonMist.addColorStop(1, 'rgba(23, 36, 52, 0)');
            ctx.fillStyle = horizonMist;
            ctx.fillRect(0, dy - 18, w, 60);
          }
          ctx.restore();
        }
      }

      // High-altitude cloud/stratosphere wind streaks rushing downward as Ranger climbs
      if (altitude > 0.12 && altitude < 0.85) {
        const windAlpha = Math.sin(clamp((altitude - 0.12) / 0.73, 0, 1) * Math.PI) * 0.3;
        ctx.strokeStyle = `rgba(186, 230, 253, ${windAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 12; i += 1) {
          const wxLine = ((i * 79 + sim.time * 16) % w);
          const wyLine = ((i * 63 + sim.time * (140 + (i % 3) * 45)) % (h + 40)) - 20;
          ctx.beginPath();
          ctx.moveTo(wxLine, wyLine);
          ctx.lineTo(wxLine - 18, wyLine + 24);
          ctx.stroke();
        }
      }

      // Subtle atmospheric contrast glaze
      const haze = ctx.createLinearGradient(0, 0, w, 0);
      haze.addColorStop(0, 'rgba(11, 18, 32, 0.14)');
      haze.addColorStop(1, 'rgba(11, 18, 32, 0.34)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, w, h);

      // Orbital Endurance emerging in top-right orbital space as altitude increases
      const enduAppear = smoothstep(0.32, 0.96, altitude);
      const px = w * 0.84;
      const py = lerp(-24, h * 0.21, enduAppear);
      if (enduAppear > 0.02) {
        drawEnduranceStation(
          ctx,
          px,
          py,
          lerp(12, 24, enduAppear),
          sim.time * 0.9,
          altitude >= 0.85,
          clamp(enduAppear, 0.2, 1),
        );
      }

      ctx.save();
      ctx.globalAlpha = clamp(0.28 + altitude * 0.72, 0.28, 1);
      ctx.strokeStyle = '#00E6FF';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(px, py, 28 + Math.sin(sim.time * 4) * 2, sim.time, sim.time + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '700 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6E29C';
      ctx.fillText(`ENDURANCE · ${Math.round(altitude * 100)}%`, px, py - 32);
      ctx.restore();

      // Dynamic left hazard: 1 km tidal wave at low altitude transitioning to Mach shockwave in orbit
      const wx = sim.m2WaveX;
      const waveOpacity = clamp(1 - altitude * 0.55, 0.42, 1);
      const waveGrad = ctx.createLinearGradient(0, 0, wx + 22, 0);
      waveGrad.addColorStop(
        0,
        altitude > 0.6 ? 'rgba(11, 18, 32, 0.65)' : 'rgba(6, 16, 28, 0.92)',
      );
      waveGrad.addColorStop(
        0.75,
        altitude > 0.6 ? 'rgba(0, 230, 255, 0.22)' : 'rgba(15, 38, 58, 0.84)',
      );
      waveGrad.addColorStop(1, 'rgba(0, 230, 255, 0.06)');
      ctx.save();
      ctx.globalAlpha = waveOpacity;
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

      ctx.strokeStyle = altitude > 0.6 ? 'rgba(0, 230, 255, 0.68)' : 'rgba(224, 242, 254, 0.72)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 14) {
        const curl = Math.sin(y * 0.045 - sim.time * 5.2) * 8 + Math.cos(y * 0.09 + sim.time * 3) * 4;
        if (y === 0) ctx.moveTo(wx + curl, y);
        else ctx.lineTo(wx + curl, y);
      }
      ctx.stroke();
      ctx.restore();

      // Shallow ocean mirror surface at bottom sinks downward with altitude
      const floorSink = altitude * 95;
      if (floorSink < 36) {
        const waterY = h - 18 + floorSink;
        ctx.fillStyle = 'rgba(0, 230, 255, 0.16)';
        ctx.fillRect(0, waterY, w, 24);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, waterY);
        ctx.lineTo(w, waterY);
        ctx.stroke();
      }

      // Detached Stage 1 falling debris
      if (sim.m2StageDrop && sim.m2StageDrop.active) {
        ctx.save();
        ctx.translate(sim.m2StageDrop.x, sim.m2StageDrop.y);
        ctx.rotate(sim.m2StageDrop.rot);
        ctx.fillStyle = '#2C3E50';
        ctx.strokeStyle = '#D4AF37';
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
          ctx.shadowColor = 'rgba(0, 230, 255, 0.7)';
          ctx.shadowBlur = 10;
          ctx.fillStyle = 'rgba(0, 230, 255, 0.22)';
          ctx.strokeStyle = '#00E6FF';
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
          ctx.fillStyle = '#ECFEFF';
          ctx.fillText('Δv', 0, 0.5);
        } else {
          ctx.fillStyle = '#2C3E50';
          ctx.strokeStyle = '#EF4444';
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

      if (sim.m2GraceTimer > 0 && sim.phase === 'playing') {
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F6E29C';
        ctx.fillText('PARTENZA SICURA · TIENI A: BURN!', sim.m2X, sim.m2Y - 26);
      } else if (sim.m2Fuel <= 50 && !sim.m2Staged && sim.phase === 'playing') {
        const pulse = 0.65 + 0.35 * Math.sin(sim.time * 9);
        ctx.globalAlpha = pulse;
        ctx.font = '800 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#00E6FF';
        ctx.fillText('PREMI B: STAGE!', sim.m2X, sim.m2Y - 26);
        ctx.globalAlpha = 1;
      }
    };

    const renderMann = (ctx: CanvasRenderingContext2D, sim: SimState, w: number, h: number) => {
      // Normalized turret aim [-1, 1] drives horizontal parallax
      const turretNorm = clamp(
        (sim.m3TurretAngle + Math.PI * 0.5) / (Math.PI * 0.5 - 0.24),
        -1,
        1,
      );
      const parallaxX = -turretNorm * (w * 0.085);

      const drewMann = drawCoverAnchored(
        ctx,
        mannAssetRef.current,
        w,
        h,
        0.5,
        0.52,
        w * 0.5 + parallaxX,
        h * 0.5,
        1.24,
      );

      if (!drewMann) {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#0B1220');
        sky.addColorStop(0.55, '#172434');
        sky.addColorStop(1, '#2C3E50');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
      }

      // Atmospheric dark frost overlay + lightning sky flash illumination
      ctx.fillStyle = `rgba(11, 18, 32, ${clamp(0.28 - sim.m3SkyFlash * 0.18, 0.08, 0.28)})`;
      ctx.fillRect(0, 0, w, h);

      if (sim.m3SkyFlash > 0.02) {
        const flashGrad = ctx.createLinearGradient(0, 0, 0, h * 0.48);
        flashGrad.addColorStop(0, `rgba(0, 230, 255, ${(sim.m3SkyFlash * 0.32).toFixed(2)})`);
        flashGrad.addColorStop(1, 'rgba(0, 230, 255, 0)');
        ctx.fillStyle = flashGrad;
        ctx.fillRect(0, 0, w, h * 0.48);
      }

      // Upper "solid ice cloud bank" shelf from which blocks fracture & detach
      ctx.save();
      const cloudShift = parallaxX * 0.55;
      const shelfGrad = ctx.createLinearGradient(0, 0, 0, 38);
      shelfGrad.addColorStop(0, '#0B1220');
      shelfGrad.addColorStop(0.65, '#172434');
      shelfGrad.addColorStop(1, 'rgba(44, 62, 80, 0.72)');
      ctx.fillStyle = shelfGrad;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(w + 20, 0);
      ctx.lineTo(w + 20, 26);
      for (let sx = w + 16; sx >= -16; sx -= 28) {
        const ridge = 24 + Math.sin((sx - cloudShift) * 0.045 + sim.time * 0.4) * 6;
        ctx.lineTo(sx, ridge);
      }
      ctx.closePath();
      ctx.fill();

      // Icy cyan subsurface rim along upper cloud bank
      ctx.strokeStyle = sim.m3SkyFlash > 0.2 ? '#00E6FF' : 'rgba(125, 211, 252, 0.42)';
      ctx.lineWidth = sim.m3SkyFlash > 0.2 ? 2.2 : 1.3;
      ctx.beginPath();
      for (let sx = -16; sx <= w + 16; sx += 28) {
        const ridge = 24 + Math.sin((sx - cloudShift) * 0.045 + sim.time * 0.4) * 6;
        if (sx === -16) ctx.moveTo(sx, ridge);
        else ctx.lineTo(sx, ridge);
      }
      ctx.stroke();

      // Glowing fractures & lightning bolts in upper cloud bank where ice blocks detached
      for (let i = 0; i < sim.m3CloudCracks.length; i += 1) {
        const c = sim.m3CloudCracks[i];
        if (!c) continue;
        const cx = c.xNorm * w;
        const alpha = clamp(c.life / c.maxLife, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = alpha > 0.55 ? '#ECFEFF' : '#00E6FF';
        ctx.shadowColor = '#00E6FF';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - 12, 4);
        ctx.lineTo(cx - 3, 14);
        ctx.lineTo(cx + 5, 19);
        ctx.lineTo(cx, c.y + 8);
        ctx.moveTo(cx - 3, 14);
        ctx.lineTo(cx - 14, 24);
        ctx.moveTo(cx + 5, 19);
        ctx.lineTo(cx + 16, 25);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // Falling snow speckles with secondary parallax
      ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
      for (let i = 0; i < 36; i += 1) {
        const sx = ((i * 73 + sim.time * (18 + (i % 4) * 8) + parallaxX * 1.45) % w + w) % w;
        const sy = (i * 59 + sim.time * (48 + (i % 3) * 14)) % (h - 32);
        ctx.fillRect(sx, sy, 1.8, 1.8);
      }

      // Ground snow landing pad
      const groundY = h - 30;
      const groundGrad = ctx.createLinearGradient(0, groundY, 0, h);
      groundGrad.addColorStop(0, '#172434');
      groundGrad.addColorStop(1, '#0B1220');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, groundY, w, 30);
      ctx.strokeStyle = 'rgba(0, 230, 255, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w, groundY);
      ctx.stroke();

      // Laser bolts
      for (let i = 0; i < sim.m3Bolts.length; i += 1) {
        const b = sim.m3Bolts[i];
        if (!b) continue;
        ctx.strokeStyle = b.overdrive ? '#F6E29C' : '#00E6FF';
        ctx.shadowColor = b.overdrive ? '#D4AF37' : '#00E6FF';
        ctx.shadowBlur = 10;
        ctx.lineWidth = b.overdrive ? 3.5 : 2.6;
        ctx.beginPath();
        ctx.moveTo(b.prevX, b.prevY);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // 3D Faceted Falling Solid Ice Cloud Blocks
      for (let i = 0; i < sim.m3Blocks.length; i += 1) {
        const blk = sim.m3Blocks[i];
        if (!blk) continue;
        drawFacetedIceBlock(ctx, blk);

        ctx.font = '800 9px monospace';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(blk.label).width + 8;
        ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.roundRect(blk.x - tw * 0.5, blk.y - blk.r - 16, tw, 13, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#BAE6FD';
        ctx.fillText(blk.label, blk.x, blk.y - blk.r - 6.5);
      }

      // Grounded Ranger + Roof Laser Turret + Hex Shield Dome
      const rangerX = w * 0.5;
      const rangerY = h - 38;

      if (sim.m3Hull > 0) {
        const shieldColor =
          sim.m3Hull === 3
            ? '0, 230, 255'
            : sim.m3Hull === 2
              ? '212, 175, 55'
              : '239, 68, 68';
        ctx.strokeStyle = `rgba(${shieldColor}, 0.78)`;
        ctx.fillStyle = `rgba(${shieldColor}, 0.1)`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rangerX, rangerY + 12, 42, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.strokeStyle =
        sim.m3OverdriveTimer > 0
          ? 'rgba(212, 175, 55, 0.45)'
          : 'rgba(0, 230, 255, 0.3)';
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

      // Rotating 3D laser turret barrel
      ctx.save();
      ctx.translate(rangerX, rangerY - 12);
      ctx.rotate(sim.m3TurretAngle);
      ctx.fillStyle = sim.m3OverdriveTimer > 0 ? '#D4AF37' : '#00E6FF';
      ctx.strokeStyle = '#0B1220';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(0, -3.5, 22, 7, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E2E8F0';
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
      sim.m4HorizonR = geo.horizonR;
      sim.m4Unit = geo.unit;

      // Deep space backdrop & stars
      drawSpaceStarfield(ctx, starsRef.current, w, h, sim.time, 0);

      // Pixel-exact alignment of gargantua_bg.jpg shadow to (bhX, bhY, horizonR)
      const gAsset = gargantuaAssetRef.current;
      let drewImg = false;
      if (gAsset.ready && gAsset.img && gAsset.img.naturalWidth > 0 && gAsset.img.naturalHeight > 0) {
        const src = gAsset.feathered ?? gAsset.img;
        const iw = gAsset.img.naturalWidth;
        const ih = gAsset.img.naturalHeight;
        const scale = geo.horizonR / (ih * GARGANTUA_HORIZON_NORM_H);
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = geo.bhX - dw * GARGANTUA_BH_NORM_X;
        const dy = geo.bhY - dh * GARGANTUA_BH_NORM_Y;
        ctx.drawImage(src, dx, dy, dw, dh);
        drewImg = true;
      }

      if (!drewImg) {
        drawGargantuaFallback(
          ctx,
          starsRef.current,
          w,
          h,
          geo.bhX,
          geo.bhY,
          geo.horizonR,
          sim.time,
          0,
        );
      }

      drawDiskMotesAndLensing(
        ctx,
        motesRef.current,
        geo.bhX,
        geo.bhY,
        geo.horizonR,
        sim.time,
        -0.11,
      );

      // Event horizon physical danger boundary (matches inner photon shadow pixel-for-pixel)
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.42)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(geo.bhX, geo.bhY, geo.horizonR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const spec = SLINGSHOT_HOLES[sim.m4Hole - 1] ?? SLINGSHOT_HOLES[0];
      const lx = geo.bhX + spec.launchDx * geo.unit;
      const ly = geo.bhY + spec.launchDy * geo.unit;

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(lx, ly, 12, 0, Math.PI * 2);
      ctx.stroke();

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
          if (step.r <= geo.horizonR) {
            hitsHorizon = true;
            break;
          }
          if (px < -20 || px > w + 20 || py < -20 || py > h + 20) {
            break;
          }
        }

        ctx.save();
        ctx.strokeStyle = hitsHorizon
          ? 'rgba(239, 68, 68, 0.9)'
          : 'rgba(0, 230, 255, 0.88)';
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

        const arrowLen = 20 + (sim.m4Power / 100) * 24;
        ctx.strokeStyle = '#D4AF37';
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
            ctx.fillStyle = '#FECACA';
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
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#A7F3D0';
          ctx.fillText('✓', 0, 0.5);
        } else {
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
          glow.addColorStop(0, 'rgba(0, 230, 255, 0.72)');
          glow.addColorStop(1, 'rgba(0, 230, 255, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 20, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#00E6FF';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, 11 + Math.sin(sim.time * 5 + i) * 1.6, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#F6E29C';
          ctx.beginPath();
          ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = '800 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#E2E8F0';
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
          ctx.strokeStyle = `rgba(212, 175, 55, ${alpha.toFixed(2)})`;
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

      // Hole title pill
      ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(10, 10, 174, 22, 8);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 9.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#F6E29C';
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

        ctx.font = '800 10.5px monospace';
        ctx.textAlign = 'center';
        for (let i = 0; i < sim.tags.length; i += 1) {
          const t = sim.tags[i];
          if (!t) continue;
          ctx.globalAlpha = clamp(t.life / 0.95, 0, 1);
          ctx.fillStyle = 'rgba(11, 18, 32, 0.78)';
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
                borderRadius: 999,
                border: active
                  ? '1px solid rgba(0, 230, 255, 0.72)'
                  : '1px solid rgba(212, 175, 55, 0.28)',
                background: active
                  ? 'linear-gradient(135deg, rgba(0, 230, 255, 0.17), rgba(212, 175, 55, 0.12))'
                  : '#172434',
                color: active ? '#ECFEFF' : '#94A3B8',
                fontSize: '0.67rem',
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
            borderRadius: 999,
            border: '1px solid rgba(212, 175, 55, 0.42)',
            background: '#172434',
            color: '#F6E29C',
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
          border: '1px solid rgba(212, 175, 55, 0.36)',
          background: '#0B1220',
          overflow: 'hidden',
          boxShadow: '0 14px 34px rgba(2, 6, 16, 0.55)',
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
              'linear-gradient(180deg, rgba(23, 36, 52, 0.96), rgba(11, 18, 32, 0.98))',
            borderBottom: '1px solid rgba(212, 175, 55, 0.22)',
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
                    color: '#94A3B8',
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
            background: '#0B1220',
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

          {/* Pre-Start Briefing Overlay */}
          {hud.phase === 'briefing' && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 12,
                background: 'rgba(8, 13, 24, 0.58)',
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
                    'linear-gradient(180deg, rgba(23, 36, 52, 0.96), rgba(11, 18, 32, 0.98))',
                  border: '1px solid rgba(212, 175, 55, 0.48)',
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
                  <strong style={{ fontSize: '0.88rem', color: '#E2E8F0', lineHeight: 1.2 }}>
                    {activeMeta.title}
                  </strong>
                  <span
                    className="badge badge-gold"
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
                    color: '#E2E8F0',
                  }}
                >
                  <div>• {activeMeta.line1}</div>
                  <div>• {activeMeta.line2}</div>
                </div>

                <div
                  style={{
                    padding: '7px 9px',
                    borderRadius: 9,
                    background: 'rgba(212, 175, 55, 0.1)',
                    border: '1px solid rgba(212, 175, 55, 0.34)',
                    fontSize: '0.72rem',
                    lineHeight: 1.35,
                    color: '#F6E29C',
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
                background: 'rgba(8, 13, 24, 0.72)',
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
                    'linear-gradient(180deg, rgba(23, 36, 52, 0.97), rgba(11, 18, 32, 0.99))',
                  border:
                    hud.phase === 'won'
                      ? '1px solid rgba(16, 185, 129, 0.58)'
                      : '1px solid rgba(239, 68, 68, 0.58)',
                  boxShadow: '0 14px 36px rgba(0, 0, 0, 0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {hud.phase === 'won' ? (
                    <CheckCircle2 size={18} color="#10B981" style={{ flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={18} color="#EF4444" style={{ flexShrink: 0 }} />
                  )}
                  <strong
                    style={{
                      fontSize: '0.88rem',
                      color: hud.phase === 'won' ? '#A7F3D0' : '#FECACA',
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
                    color: '#E2E8F0',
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
