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
type MissionLevel = 1 | 2 | 3;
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
  level: MissionLevel;
  levelBadge: string;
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

interface DockingLevelSpec {
  level: MissionLevel;
  label: string;
  targetRpm: number;
  startRpm: number;
  rpmTol: number;
  distTol: number;
  centrifMult: number;
  lockRate: number;
  joke: string;
}

interface MillerLevelSpec {
  level: MissionLevel;
  label: string;
  waveHeightLabel: string;
  waveHeightFactor: number;
  gravity: number;
  itemSpeedMult: number;
  progressMult: number;
  wavePushOffset: number;
  joke: string;
}

interface MannLevelSpec {
  level: MissionLevel;
  label: string;
  stormName: string;
  targetBlocks: number;
  maxConcurrent: number;
  spawnBase: number;
  spawnMin: number;
  fallSpeedBase: number;
  iceGravity: number;
  heavyMod: number;
  dualChance: number;
  joke: string;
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
  previewSteps: number;
  buoys: ReadonlyArray<{ rx: number; ry: number; label: string }>;
  joke: string;
}

interface ImageAsset {
  img: HTMLImageElement | null;
  feathered: HTMLCanvasElement | null;
  ready: boolean;
}

interface Star3D {
  nx: number;
  ny: number;
  z: number;
  prevZ: number;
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

interface VaporPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  growRate: number;
  life: number;
  maxLife: number;
  tint: 'steam' | 'plasma';
}

interface IceShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  life: number;
  maxLife: number;
  poly: Array<{ x: number; y: number }>;
  tint: string;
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

interface SimState {
  mission: MissionId;
  level: MissionLevel;
  phase: MissionPhase;
  time: number;
  stageW: number;
  stageH: number;
  shake: number;
  particles: Particle[];
  tags: FloatingTag[];
  loseReasonOverride: string | null;

  // M1: Docking (Lv.1 38 RPM -> Lv.2 54 RPM -> Lv.3 67 RPM)
  rangerRpm: number;
  rpmVel: number;
  enduranceAngle: number;
  horizonRoll: number;
  crosshairX: number;
  crosshairY: number;
  crosshairVy: number;
  lockProgress: number;
  lockReadyChimed: boolean;
  m1Approach: number;
  m1GraceTimer: number;
  m1Hull: number;
  m1Invuln: number;

  // M2: Miller's Wave Escape (Lv.1 400m -> Lv.2 800m -> Lv.3 1.2 km)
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
  m2Vapor: VaporPuff[];

  // M3: Mann's Ice Fall (Lv.1 Grandine -> Lv.2 Valanga -> Lv.3 Tempesta di Archimede)
  m3TurretAngle: number;
  m3FireCooldown: number;
  m3MuzzleFlash: number;
  m3OverdriveTimer: number;
  m3OverdriveCharge: number;
  m3Blocks: IceBlock[];
  m3IceShards: IceShard[];
  m3CloudCracks: CloudCrack[];
  m3SkyFlash: number;
  m3Bolts: LaserBolt[];
  m3Destroyed: number;
  m3Hull: number;
  m3Invuln: number;
  m3SpawnTimer: number;
  m3LabelCursor: number;

  // M4: Black Hole Slingshot (Lv.1 -> Lv.2 -> Lv.3)
  m4SubState: 'aiming' | 'flying';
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

const DOCKING_LEVELS: readonly [DockingLevelSpec, DockingLevelSpec, DockingLevelSpec] = [
  {
    level: 1,
    label: 'Lv.1 · 38 RPM',
    targetRpm: 38.0,
    startRpm: 16.0,
    rpmTol: 4.2,
    distTol: 19,
    centrifMult: 0.72,
    lockRate: 0.78,
    joke: 'Livello 1: a 38 RPM siamo "solo" a 51.7 g — i piloti vedono già i colori al contrario, ma il collare regge!',
  },
  {
    level: 2,
    label: 'Lv.2 · 54 RPM',
    targetRpm: 54.0,
    startRpm: 20.0,
    rpmTol: 3.6,
    distTol: 17.5,
    centrifMult: 0.96,
    lockRate: 0.72,
    joke: 'Livello 2: 54 RPM superano i 104 g — la centrifuga di addestramento NASA si è arresa 95 g fa.',
  },
  {
    level: 3,
    label: 'Lv.3 · 67 RPM Endurance',
    targetRpm: 67.0,
    startRpm: 24.0,
    rpmTol: 3.1,
    distTol: 16.5,
    centrifMult: 1.16,
    lockRate: 0.68,
    joke: 'Livello 3 Finale: a 67.0 RPM su 64m di diametro i moduli esterni subiscono 160,8 g — marmellata relativistica!',
  },
];

const MILLER_LEVELS: readonly [MillerLevelSpec, MillerLevelSpec, MillerLevelSpec] = [
  {
    level: 1,
    label: 'Lv.1 · Onda 400m',
    waveHeightLabel: '400m',
    waveHeightFactor: 0.62,
    gravity: 160,
    itemSpeedMult: 0.88,
    progressMult: 1.15,
    wavePushOffset: -14,
    joke: 'Livello 1: onda "modesta" da 400 metri in acqua alle caviglie — un’altra violazione idrodinamica certificata!',
  },
  {
    level: 2,
    label: 'Lv.2 · Onda 800m',
    waveHeightLabel: '800m',
    waveHeightFactor: 0.82,
    gravity: 182,
    itemSpeedMult: 1.02,
    progressMult: 1.0,
    wavePushOffset: 0,
    joke: 'Livello 2: muro d’acqua da 800m in rimonta! Sulla Terra intanto hanno finito il sequel.',
  },
  {
    level: 3,
    label: 'Lv.3 · Onda 1.2 km',
    waveHeightLabel: '1.2 km',
    waveHeightFactor: 1.0,
    gravity: 200,
    itemSpeedMult: 1.18,
    progressMult: 0.9,
    wavePushOffset: 14,
    joke: 'Livello 3 Finale: parete oceanica da 1,2 km! Un Ranger SSTO non decollerebbe mai da 1.3g senza stage vero!',
  },
];

const MANN_LEVELS: readonly [MannLevelSpec, MannLevelSpec, MannLevelSpec] = [
  {
    level: 1,
    label: 'Lv.1 · Grandine',
    stormName: 'GRANDINE',
    targetBlocks: 10,
    maxConcurrent: 3,
    spawnBase: 1.18,
    spawnMin: 0.78,
    fallSpeedBase: 26,
    iceGravity: 20,
    heavyMod: 5,
    dualChance: 0,
    joke: 'Livello 1: prime schegge di “nuvola solida” che scoprono la gravità terrestre.',
  },
  {
    level: 2,
    label: 'Lv.2 · Valanga',
    stormName: 'VALANGA',
    targetBlocks: 14,
    maxConcurrent: 4,
    spawnBase: 1.02,
    spawnMin: 0.62,
    fallSpeedBase: 32,
    iceGravity: 25,
    heavyMod: 3,
    dualChance: 0.22,
    joke: 'Livello 2: blocchi da 917 kg/m³ in aria da 1,5 kg/m³ — Archimede prepara la denuncia!',
  },
  {
    level: 3,
    label: 'Lv.3 · Tempesta di Archimede',
    stormName: 'TEMPESTA DI ARCHIMEDE',
    targetBlocks: 18,
    maxConcurrent: 5,
    spawnBase: 0.88,
    spawnMin: 0.52,
    fallSpeedBase: 38,
    iceGravity: 31,
    heavyMod: 2,
    dualChance: 0.38,
    joke: 'Livello 3 Finale: collasso totale delle nuvole solide! Nemmeno il budget IMAX le tiene sospese.',
  },
];

const SLINGSHOT_HOLES: readonly [HoleSpec, HoleSpec, HoleSpec] = [
  {
    name: 'GRAVITY ASSIST 101',
    launchDx: -0.43,
    launchDy: 0.28,
    defaultAngle: -42,
    defaultPower: 52,
    previewSteps: 145,
    buoys: [
      { rx: -0.24, ry: -0.02, label: 'B1' },
      { rx: 0.04, ry: -0.17, label: 'B2' },
      { rx: 0.34, ry: -0.09, label: 'B3' },
    ],
    joke: 'Orbita 1/3: fionda gravitazionale classica (Paczyński-Wiita) attorno all’anello fotonico di Gargantua.',
  },
  {
    name: 'ORBITA RETROGRADA',
    launchDx: -0.43,
    launchDy: -0.25,
    defaultAngle: 36,
    defaultPower: 64,
    previewSteps: 130,
    buoys: [
      { rx: -0.22, ry: 0.06, label: 'B1' },
      { rx: 0.08, ry: 0.21, label: 'B2' },
      { rx: 0.36, ry: 0.22, label: 'B3' },
    ],
    joke: 'Orbita 2/3: ingresso inverso nel pozzo relativistico — sfiora l’orizzonte senza farti spaghettificare!',
  },
  {
    name: 'DOPPLER HAIRPIN',
    launchDx: -0.43,
    launchDy: 0.28,
    defaultAngle: -46,
    defaultPower: 58,
    previewSteps: 115,
    buoys: [
      { rx: -0.24, ry: 0.02, label: 'B1' },
      { rx: 0.04, ry: -0.15, label: 'B2' },
      { rx: 0.26, ry: 0.02, label: 'B3' },
      { rx: 0.31, ry: 0.2, label: 'B4' },
    ],
    joke: 'Orbita 3/3 Finale: tornante estremo con 4 boe attorno al bordo fotonico — zero librerie 5D ammesse!',
  },
];

const MISSIONS: readonly [MissionMeta, MissionMeta, MissionMeta, MissionMeta] = [
  {
    id: 'docking',
    shortLabel: '1·Docking',
    title: 'M1 · RANGER DOCKING',
    line1: '← → regola il roll verso il target RPM (B: STAB frena la rotazione).',
    line2: '↑ ↓ centra il mirino sul mozzo; quando il Lock è verde premi A: DOCK!',
    joke: 'Tre fasi progressive (38 → 54 → 67 RPM): più sale la velocità, più l’abitacolo urla sotto i g!',
    joypadMode: '4way',
    labelA: 'DOCK',
    labelB: 'STAB',
    toneA: 'green',
    toneB: 'cyan',
    winTitle: 'DOCKED ✓ — It’s Necessary!',
    winBody:
      'Aggancio perfetto! Peccato che alle alte rotazioni i tuoi astronauti siano diventati marmellata relativistica prima ancora dell’organo epico.',
    loseTitle: 'COLLARE TRANCATO',
    loseBody:
      'Senza sincronia esatta la forza centrifuga scaraventa il Ranger contro il bordo dell’Endurance.',
  },
  {
    id: 'miller',
    shortLabel: '2·Miller',
    title: 'M2 · MILLER’S WAVE ESCAPE',
    line1: 'Tieni A: BURN per salire contro 1.3g · ← → schiva detriti e prendi celle Δv.',
    line2: 'Sotto il 50% fuel premi B: STAGE per sganciare il 1° stadio verso l’orbita!',
    joke: 'Onda da 400m fino a 1.2 km su acqua alle ginocchia e Ranger SSTO: qui serve uno stage vero!',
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
      'La parete d’acqua (impossibile su oceano basso senza frangere) ha raggiunto il Ranger prima dell’uscita orbitale.',
  },
  {
    id: 'mann',
    shortLabel: '3·Mann',
    title: 'M3 · MANN’S ICE FALL',
    line1: '← → (o tocca lo schermo) ruota la torretta dorsale sopra il Ranger.',
    line2: 'A: LASER · B: RAPID overdrive! Sublima i ghiacci prima che sfondino i 3 scudi.',
    joke: 'Le “nuvole di ghiaccio solido” (917 kg/m³) obbediscono finalmente ad Archimede e ti cascano in testa!',
    joypadMode: '2way',
    labelA: 'LASER',
    labelB: 'RAPID',
    toneA: 'cyan',
    toneB: 'amber',
    winTitle: 'ARCHIMEDE VENDICATO ✓',
    winBody:
      'Blocchi sublimati! Il ghiaccio a 917 kg/m³ non galleggia nell’aria nemmeno con il budget IMAX di Nolan.',
    loseTitle: 'SCUDI SFONDATI DAL GHIACCIO',
    loseBody:
      'Il principio di Archimede ha presentato il conto: le “nuvole solide” pesano tonnellate e non perdonano.',
  },
  {
    id: 'slingshot',
    shortLabel: '4·Slingshot',
    title: 'M4 · BLACK HOLE SLINGSHOT',
    line1: '← → Angolo, ↑ ↓ Potenza (o trascina sul canvas) seguendo la curva tratteggiata.',
    line2: 'A: LAUNCH lancia la sonda scientifica verso tutte le boe (B: RESET richiama).',
    joke: 'Fionda gravitazionale reale (Paczyński-Wiita): se entri nell’orizzonte degli eventi nessuna libreria 5D ti salva!',
    joypadMode: '4way',
    labelA: 'LAUNCH',
    labelB: 'RESET',
    toneA: 'amber',
    toneB: 'cyan',
    winTitle: 'FIONDA RELATIVISTICA ✓',
    winBody:
      'Traiettoria completata sfruttando la curvatura gravitazionale di Gargantua senza nemmeno un tesseract!',
    loseTitle: 'ORIZZONTE SUPERATO',
    loseBody: 'Nessuna libreria 5D trovata: solo spaghettificazione!',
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

function createStars3D(count: number): Star3D[] {
  const tints = ['#E2E8F0', '#BAE6FD', '#F6E29C', '#CBD5E1'];
  const list: Star3D[] = [];
  const rand = createSeededRng(48271);
  for (let i = 0; i < count; i += 1) {
    const z = 0.12 + rand() * 0.88;
    list.push({
      nx: rand(),
      ny: rand(),
      z,
      prevZ: z,
      size: 0.7 + rand() * 1.4,
      alpha: 0.28 + rand() * 0.66,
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
      orbitR: 1.12 + rand() * 1.9,
      angle: rand() * Math.PI * 2,
      speed: 0.28 + rand() * 0.62,
      size: 0.8 + rand() * 1.7,
      alpha: 0.3 + rand() * 0.6,
    });
  }
  return motes;
}

function makeIcePoly(r: number, seedVal: number, sides = 7): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    const jitter = 0.72 + 0.28 * Math.abs(Math.sin(seedVal * 3.1 + i * 2.3));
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

function getDockingSpec(level: MissionLevel): DockingLevelSpec {
  return DOCKING_LEVELS[level - 1] ?? DOCKING_LEVELS[0];
}

function getMillerSpec(level: MissionLevel): MillerLevelSpec {
  return MILLER_LEVELS[level - 1] ?? MILLER_LEVELS[0];
}

function getMannSpec(level: MissionLevel): MannLevelSpec {
  return MANN_LEVELS[level - 1] ?? MANN_LEVELS[0];
}

function getHoleSpec(level: MissionLevel): HoleSpec {
  return SLINGSHOT_HOLES[level - 1] ?? SLINGSHOT_HOLES[0];
}

function getMannTurretGeometry(
  w: number,
  h: number,
  angleRad: number,
): {
  groundY: number;
  rangerX: number;
  rangerY: number;
  pivotX: number;
  pivotY: number;
  barrelLen: number;
  tipX: number;
  tipY: number;
} {
  const groundY = h - 30;
  const rangerX = w * 0.5;
  const rangerY = groundY - 14;
  const pivotX = rangerX - 2;
  const pivotY = groundY - 26;
  const barrelLen = 30;
  return {
    groundY,
    rangerX,
    rangerY,
    pivotX,
    pivotY,
    barrelLen,
    tipX: pivotX + Math.cos(angleRad) * barrelLen,
    tipY: pivotY + Math.sin(angleRad) * barrelLen,
  };
}

function setupSlingshotHole(sim: SimState, level: MissionLevel): void {
  const spec = getHoleSpec(level);
  const geo = getSlingshotGeometry(sim.stageW, sim.stageH);
  sim.m4SubState = 'aiming';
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
  level: MissionLevel,
  phase: MissionPhase,
  w: number,
  h: number,
): SimState {
  const geo = getSlingshotGeometry(w, h);
  const dockSpec = getDockingSpec(level);
  const holeSpec = getHoleSpec(level);

  const sim: SimState = {
    mission,
    level,
    phase,
    time: 0,
    stageW: w,
    stageH: h,
    shake: 0,
    particles: [],
    tags: [],
    loseReasonOverride: null,

    rangerRpm: dockSpec.startRpm,
    rpmVel: 0,
    enduranceAngle: 0,
    horizonRoll: 0,
    crosshairX: 0,
    crosshairY: 16,
    crosshairVy: 0,
    lockProgress: 0,
    lockReadyChimed: false,
    m1Approach: 0,
    m1GraceTimer: 1.4,
    m1Hull: 3,
    m1Invuln: 0,

    m2X: w * 0.56,
    m2Y: h * 0.62,
    m2Vx: 0,
    m2Vy: 0,
    m2GraceTimer: 1.7,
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
        y: h * 0.44,
        vx: -88,
        vy: 5,
        r: 12,
        rot: 0,
        vRot: 1.4,
        kind: 'fuel',
      },
      {
        x: w * 0.94,
        y: h * 0.3,
        vx: -98,
        vy: 7,
        r: 12,
        rot: 0.7,
        vRot: -1.6,
        kind: 'fuel',
      },
    ],
    m2SpawnTimer: 0.9,
    m2Vapor: [],

    m3TurretAngle: -Math.PI * 0.5,
    m3FireCooldown: 0,
    m3MuzzleFlash: 0,
    m3OverdriveTimer: 0,
    m3OverdriveCharge: 100,
    m3Blocks: [],
    m3IceShards: [],
    m3CloudCracks: [],
    m3SkyFlash: 0,
    m3Bolts: [],
    m3Destroyed: 0,
    m3Hull: 3,
    m3Invuln: 0,
    m3SpawnTimer: 0.75,
    m3LabelCursor: 0,

    m4SubState: 'aiming',
    m4AngleDeg: holeSpec.defaultAngle,
    m4Power: holeSpec.defaultPower,
    m4ShotsUsed: 0,
    m4MaxShots: 5,
    m4TotalShots: 0,
    m4ProbeX: geo.bhX + holeSpec.launchDx * geo.unit,
    m4ProbeY: geo.bhY + holeSpec.launchDy * geo.unit,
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

  setupSlingshotHole(sim, level);
  return sim;
}

function getMissionMeta(id: MissionId): MissionMeta {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

function getLevelDescription(mission: MissionId, level: MissionLevel): {
  levelLabel: string;
  joke: string;
  winTitle: string;
  winBody: string;
} {
  const meta = getMissionMeta(mission);
  if (mission === 'docking') {
    const spec = getDockingSpec(level);
    return {
      levelLabel: spec.label,
      joke: spec.joke,
      winTitle:
        level < 3
          ? `LV ${level}/3 · ${spec.targetRpm.toFixed(0)} RPM AGGANCIATO ✓`
          : meta.winTitle,
      winBody:
        level < 3
          ? `Sincronia esatta a ${spec.targetRpm.toFixed(1)} RPM! Preparati alla rampa centrifuga successiva.`
          : meta.winBody,
    };
  }
  if (mission === 'miller') {
    const spec = getMillerSpec(level);
    return {
      levelLabel: spec.label,
      joke: spec.joke,
      winTitle:
        level < 3
          ? `LV ${level}/3 · ONDA ${spec.waveHeightLabel} SUPERATA ✓`
          : meta.winTitle,
      winBody:
        level < 3
          ? `Decollo orbitale completato davanti all’onda da ${spec.waveHeightLabel}! Prossima mareggiata ancora più alta.`
          : meta.winBody,
    };
  }
  if (mission === 'mann') {
    const spec = getMannSpec(level);
    return {
      levelLabel: spec.label,
      joke: spec.joke,
      winTitle:
        level < 3
          ? `LV ${level}/3 · ${spec.stormName} RESPINTA ✓`
          : meta.winTitle,
      winBody:
        level < 3
          ? `Tutti i ${spec.targetBlocks} blocchi di ghiaccio sublimati! Le nuvole sopra il ghiacciaio si spaccano di nuovo.`
          : meta.winBody,
    };
  }
  const hole = getHoleSpec(level);
  return {
    levelLabel: `Lv.${level} · ${hole.name}`,
    joke: hole.joke,
    winTitle:
      level < 3
        ? `LV ${level}/3 · ${hole.name} COMPLETA ✓`
        : 'MAESTRO DELLE FIONDE ✓',
    winBody:
      level < 3
        ? `Tutte le boe dell’orbita ${level}/3 raccolte in ${SIM_SHOT_TOKEN} lanci!`
        : `Tutte e 3 le orbite relativistiche completate (lanci totali: ${SIM_SHOT_TOKEN}) senza mai toccare il tesseract!`,
  };
}

const SIM_SHOT_TOKEN = '__SHOTS__';

function buildHudSnapshot(sim: SimState): HudSnapshot {
  const meta = getMissionMeta(sim.mission);
  const lvlInfo = getLevelDescription(sim.mission, sim.level);
  const rawWinBody = lvlInfo.winBody.replace(
    SIM_SHOT_TOKEN,
    String(sim.level < 3 ? sim.m4ShotsUsed : sim.m4TotalShots),
  );
  const outcomeTitle = sim.phase === 'won' ? lvlInfo.winTitle : meta.loseTitle;
  const outcomeBody =
    sim.phase === 'lost' && sim.loseReasonOverride
      ? sim.loseReasonOverride
      : sim.phase === 'won'
        ? rawWinBody
        : meta.loseBody;

  const levelBadge = `LV ${sim.level}/3`;

  if (sim.mission === 'docking') {
    const spec = getDockingSpec(sim.level);
    const rpmDiff = Math.abs(spec.targetRpm - sim.rangerRpm);
    const gForce = Math.pow(sim.rangerRpm / 67, 2) * 160.8;
    const dist = Math.hypot(sim.crosshairX, sim.crosshairY);
    const lockPct = Math.round(sim.lockProgress * 100);
    return {
      phase: sim.phase,
      level: sim.level,
      levelBadge,
      metrics: [
        {
          label: `RPM/${spec.targetRpm.toFixed(0)}`,
          value: `${sim.rangerRpm.toFixed(1)}`,
          tone: rpmDiff <= spec.rpmTol ? 'green' : rpmDiff <= 10 ? 'amber' : 'cyan',
        },
        {
          label: 'ASSE',
          value: dist <= spec.distTol ? 'OK' : `${Math.round(dist)}m`,
          tone: dist <= spec.distTol ? 'green' : 'amber',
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
    const spec = getMillerSpec(sim.level);
    const stageReady = sim.m2Fuel <= 50 && !sim.m2Staged;
    return {
      phase: sim.phase,
      level: sim.level,
      levelBadge,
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
          ? `ONDA ${spec.waveHeightLabel}`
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
    const spec = getMannSpec(sim.level);
    const overdriveActive = sim.m3OverdriveTimer > 0;
    return {
      phase: sim.phase,
      level: sim.level,
      levelBadge,
      metrics: [
        {
          label: 'GHIACCIO',
          value: `${sim.m3Destroyed}/${spec.targetBlocks}`,
          tone: sim.m3Destroyed >= spec.targetBlocks - 3 ? 'green' : 'cyan',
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
          : spec.stormName.split(' ')[0] ?? 'DIFESA',
      pillTone: overdriveActive ? 'amber' : sim.m3Hull <= 1 ? 'danger' : 'cyan',
      outcomeTitle,
      outcomeBody,
    };
  }

  const collected = sim.m4Buoys.filter((b) => b.collected).length;
  const totalBuoys = sim.m4Buoys.length || 3;
  return {
    phase: sim.phase,
    level: sim.level,
    levelBadge,
    metrics: [
      {
        label: 'BOE',
        value: `${collected}/${totalBuoys}`,
        tone: collected === totalBuoys ? 'green' : 'amber',
      },
      {
        label: 'ANG',
        value: `${Math.round(sim.m4AngleDeg)}°`,
        tone: 'cyan',
      },
      {
        label: 'PWR',
        value: `${Math.round(sim.m4Power)}%`,
        tone: 'neutral',
      },
    ],
    pillText:
      sim.m4SubState === 'flying'
        ? `LANCIO ${sim.m4ShotsUsed}/${sim.m4MaxShots}`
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

function spawnIceShards(sim: SimState, x: number, y: number, count: number, power = 1): void {
  const tints = ['#F0F9FF', '#BAE6FD', '#38BDF8', '#7DD3FC'];
  for (let i = 0; i < count; i += 1) {
    const a = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8 + (Math.random() - 0.5) * 1.4;
    const spd = (55 + Math.random() * 145) * power;
    const sz = 4 + Math.random() * 6.5;
    sim.m3IceShards.push({
      x,
      y,
      vx: Math.cos(a) * spd + (Math.random() - 0.5) * 40,
      vy: Math.sin(a) * spd - 35,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 12,
      size: sz,
      life: 0.55 + Math.random() * 0.45,
      maxLife: 0.95,
      poly: makeIcePoly(sz, i * 1.37 + Math.random(), 4),
      tint: tints[i % tints.length] ?? '#BAE6FD',
    });
  }
}

function addTag(sim: SimState, x: number, y: number, text: string, color: string): void {
  sim.tags.push({ x, y, text, color, life: 0.95 });
}

function drawSpaceStarfield(
  ctx: CanvasRenderingContext2D,
  stars: readonly Star3D[],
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

function drawForwardStarstreaks(
  ctx: CanvasRenderingContext2D,
  stars: Star3D[],
  cx: number,
  cy: number,
  w: number,
  h: number,
  rollRad: number,
  speedScale: number,
  dt: number,
): void {
  const span = Math.max(w, h) * 0.78;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rollRad);

  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i];
    if (!s) continue;
    s.prevZ = s.z;
    s.z -= dt * speedScale * (0.24 + (1 - s.z) * 0.36);
    if (s.z <= 0.06) {
      s.z = 0.98;
      s.prevZ = 1.0;
    }

    const ox = s.nx - 0.5;
    const oy = s.ny - 0.5;
    const x1 = (ox / s.prevZ) * span;
    const y1 = (oy / s.prevZ) * span;
    const x2 = (ox / s.z) * span;
    const y2 = (oy / s.z) * span;

    if (Math.abs(x2) > w * 0.85 && Math.abs(y2) > h * 0.85) continue;

    const depthAlpha = clamp((1 - s.z) * 1.15, 0.12, 0.95) * s.alpha;
    ctx.globalAlpha = depthAlpha;
    ctx.strokeStyle = s.tint;
    ctx.lineWidth = clamp((1 - s.z) * 2.1 + 0.5, 0.7, 2.4);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x2, y2, clamp((1 - s.z) * 1.45, 0.4, 1.8), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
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
  stars: readonly Star3D[],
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

function drawDynamicPhotonRing(
  ctx: CanvasRenderingContext2D,
  motes: readonly DiskMote[],
  cx: number,
  cy: number,
  rs: number,
  time: number,
  tiltRad: number,
  enhanced = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tiltRad);

  const pulse = 0.76 + 0.24 * Math.sin(time * 2.8);
  const ringGrad = ctx.createRadialGradient(0, 0, rs * 0.94, 0, 0, rs * 1.42);
  ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  ringGrad.addColorStop(0.26, `rgba(254, 243, 199, ${enhanced ? 0.36 * pulse : 0.24 * pulse})`);
  ringGrad.addColorStop(0.54, `rgba(0, 230, 255, ${enhanced ? 0.22 * pulse : 0.14 * pulse})`);
  ringGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.42, 0, Math.PI * 2);
  ctx.fill();

  // Thin crisp inner photon sphere
  ctx.strokeStyle = `rgba(254, 249, 224, ${(enhanced ? 0.62 : 0.42) * pulse})`;
  ctx.lineWidth = enhanced ? 1.8 : 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, rs * 1.01, 0, Math.PI * 2);
  ctx.stroke();

  if (enhanced) {
    // Relativistic Doppler-shifted photon arcs spinning around event horizon
    for (let k = 0; k < 3; k += 1) {
      const a0 = time * (0.95 + k * 0.35) + k * 2.1;
      const arcR = rs * (1.03 + k * 0.045);
      ctx.strokeStyle =
        k === 0
          ? 'rgba(186, 230, 253, 0.72)'
          : k === 1
            ? 'rgba(246, 226, 156, 0.65)'
            : 'rgba(0, 230, 255, 0.48)';
      ctx.lineWidth = 2 - k * 0.35;
      ctx.beginPath();
      ctx.arc(0, 0, arcR, a0, a0 + Math.PI * 0.62);
      ctx.stroke();
    }
  }

  // Relativistic Doppler-beamed swirling disk particles
  for (let i = 0; i < motes.length; i += 1) {
    const m = motes[i];
    if (!m) continue;
    const ang = m.angle + time * m.speed;
    const rx = rs * m.orbitR * 1.55;
    const ry = rs * m.orbitR * 0.25;
    const px = Math.cos(ang) * rx;
    const py = Math.sin(ang) * ry;
    const approaching = px < 0;
    ctx.globalAlpha = m.alpha * (approaching ? 0.85 : 0.62);
    ctx.fillStyle = approaching ? '#BAE6FD' : '#D4AF37';
    ctx.beginPath();
    ctx.arc(px, py, m.size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawRivet(ctx: CanvasRenderingContext2D, x: number, y: number, r = 2.4): void {
  ctx.fillStyle = '#070C16';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  ctx.fillStyle = 'rgba(241, 245, 249, 0.62)';
  ctx.beginPath();
  ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.36, 0, Math.PI * 2);
  ctx.fill();
}

function drawRangerCockpit3D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sim: SimState,
  targetRpm: number,
  horizonTiltRad: number,
  joy: JoypadState,
): void {
  ctx.save();

  // 1. Windshield glass condensation frost around inner gasket perimeter
  const frost = ctx.createRadialGradient(
    w * 0.5,
    h * 0.42,
    Math.min(w, h) * 0.26,
    w * 0.5,
    h * 0.46,
    Math.max(w, h) * 0.76,
  );
  frost.addColorStop(0, 'rgba(186, 230, 253, 0)');
  frost.addColorStop(0.76, 'rgba(148, 163, 184, 0.03)');
  frost.addColorStop(1, 'rgba(186, 230, 253, 0.14)');
  ctx.fillStyle = frost;
  ctx.fillRect(0, 0, w, h);

  // Diagonal canopy glass reflection glare
  const glassGrad = ctx.createLinearGradient(0, 0, w, h * 0.85);
  glassGrad.addColorStop(0, 'rgba(226, 232, 240, 0.06)');
  glassGrad.addColorStop(0.24, 'rgba(0, 230, 255, 0.03)');
  glassGrad.addColorStop(0.39, 'rgba(255, 255, 255, 0.085)');
  glassGrad.addColorStop(0.51, 'rgba(0, 230, 255, 0)');
  glassGrad.addColorStop(1, 'rgba(212, 175, 55, 0.04)');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(0, 0, w, h);

  // Curved upper windshield specular arcs + fine surface micro-scratches
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.11)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.07);
  ctx.quadraticCurveTo(w * 0.5, h * 0.14, w * 0.82, h * 0.07);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(246, 226, 156, 0.07)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.24, h * 0.11);
  ctx.quadraticCurveTo(w * 0.5, h * 0.17, w * 0.76, h * 0.11);
  ctx.stroke();

  // Subtle hairline canopy micro-scratches in upper corners
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.09)';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(w * 0.16, h * 0.18);
  ctx.lineTo(w * 0.21, h * 0.22);
  ctx.moveTo(w * 0.175, h * 0.16);
  ctx.lineTo(w * 0.2, h * 0.19);
  ctx.moveTo(w * 0.82, h * 0.19);
  ctx.lineTo(w * 0.77, h * 0.23);
  ctx.stroke();

  // 2. Active exterior RCS thruster flares near cockpit bow edges when steering
  const drawRcsFlare = (fx: number, fy: number, dx: number, dy: number, active: boolean) => {
    if (!active) return;
    const pulse = 0.75 + 0.25 * Math.sin(sim.time * 42);
    const rg = ctx.createRadialGradient(fx, fy, 1, fx + dx * 12, fy + dy * 12, 24);
    rg.addColorStop(0, `rgba(236, 254, 255, ${0.9 * pulse})`);
    rg.addColorStop(0.45, `rgba(0, 230, 255, ${0.55 * pulse})`);
    rg.addColorStop(1, 'rgba(0, 230, 255, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(fx + dx * 6, fy + dy * 6, 22, 0, Math.PI * 2);
    ctx.fill();
  };
  drawRcsFlare(w * 0.13, h * 0.34, 1, 0.2, joy.x < -0.05 || joy.actionB);
  drawRcsFlare(w * 0.87, h * 0.34, -1, 0.2, joy.x > 0.05 || joy.actionB);
  drawRcsFlare(w * 0.5, h * 0.09, 0, 1, joy.y > 0.05 || joy.actionB);
  drawRcsFlare(w * 0.5, h * 0.72, 0, -1, joy.y < -0.05 || joy.actionB);

  // 3. Heavy 3D Armored Cockpit Canopy Frame (Left/Right A-pillars, Top Header, Lower Sills)
  const browH = 18;
  const dashTopY = h - 62;
  const pillarTopIn = w * 0.13;
  const pillarBotIn = w * 0.085;

  // Ambient occlusion shadow around canopy window perimeter
  ctx.strokeStyle = 'rgba(2, 6, 14, 0.72)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.28);
  ctx.lineTo(pillarTopIn, browH);
  ctx.lineTo(w - pillarTopIn, browH);
  ctx.lineTo(w, h * 0.28);
  ctx.stroke();

  // Top canopy overhead bulkhead beam
  const topMetal = ctx.createLinearGradient(0, 0, 0, browH + 4);
  topMetal.addColorStop(0, '#0B1220');
  topMetal.addColorStop(0.45, '#2A3B4F');
  topMetal.addColorStop(0.82, '#1A2839');
  topMetal.addColorStop(1, '#0F1827');
  ctx.fillStyle = topMetal;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.22);
  ctx.lineTo(w - pillarTopIn, browH);
  ctx.lineTo(pillarTopIn, browH);
  ctx.lineTo(0, h * 0.22);
  ctx.closePath();
  ctx.fill();

  // Left & Right 3D angled A-pillar struts
  const drawPillar3D = (side: -1 | 1) => {
    const outerX = side < 0 ? 0 : w;
    const topInnerX = side < 0 ? pillarTopIn : w - pillarTopIn;
    const botInnerX = side < 0 ? pillarBotIn : w - pillarBotIn;
    const grad = ctx.createLinearGradient(outerX, 0, topInnerX, 0);
    grad.addColorStop(0, '#0C1422');
    grad.addColorStop(0.48, '#364A61');
    grad.addColorStop(0.84, '#243548');
    grad.addColorStop(1, '#111C2D');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(outerX, h * 0.14);
    ctx.lineTo(topInnerX, browH);
    ctx.lineTo(botInnerX, dashTopY + 8);
    ctx.lineTo(outerX, h);
    ctx.closePath();
    ctx.fill();

    // Inner champagne-gold & brushed specular bevel edge
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.44)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(topInnerX, browH);
    ctx.lineTo(botInnerX, dashTopY + 8);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(topInnerX - side * 4, browH + 2);
    ctx.lineTo(botInnerX - side * 4, dashTopY + 8);
    ctx.stroke();

    // Strut rivets
    for (const t of [0.16, 0.42, 0.68, 0.9]) {
      const rx = lerp(topInnerX - side * 8, botInnerX - side * 8, t);
      const ry = lerp(browH + 6, dashTopY, t);
      drawRivet(ctx, rx, ry, 2.1);
    }
  };

  drawPillar3D(-1);
  drawPillar3D(1);

  // Upper header specular edge + overhead micro-rivets + center overhead status housing
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pillarTopIn, browH);
  ctx.lineTo(w - pillarTopIn, browH);
  ctx.stroke();

  const ohW = Math.min(136, w * 0.36);
  const ohX = w * 0.5 - ohW * 0.5;
  ctx.fillStyle = '#121E2E';
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(ohX, 3, ohW, 18, 4);
  ctx.fill();
  ctx.stroke();

  drawRivet(ctx, ohX + 7, 12, 1.8);
  drawRivet(ctx, ohX + ohW - 7, 12, 1.8);
  drawRivet(ctx, pillarTopIn + 14, 10, 1.9);
  drawRivet(ctx, w - pillarTopIn - 14, 10, 1.9);

  // Overhead warning status strip
  const lockReady = sim.lockProgress >= 0.72;
  ctx.fillStyle = lockReady ? '#10B981' : '#00E6FF';
  ctx.fillRect(w * 0.5 - 24, 9, 48, 3);
  ctx.font = '700 8px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(`RANGER · TARGET ${targetRpm.toFixed(0)} RPM`, w * 0.5, 18.5);

  // 4. Physical 3D Lower Instrument Dashboard Console
  const dashGrad = ctx.createLinearGradient(0, dashTopY, 0, h);
  dashGrad.addColorStop(0, '#2A3B4F');
  dashGrad.addColorStop(0.14, '#182638');
  dashGrad.addColorStop(0.55, '#0F1A2A');
  dashGrad.addColorStop(1, '#070C16');
  ctx.fillStyle = dashGrad;
  ctx.beginPath();
  ctx.moveTo(0, dashTopY + 12);
  ctx.lineTo(w * 0.08, dashTopY);
  ctx.lineTo(w * 0.92, dashTopY);
  ctx.lineTo(w, dashTopY + 12);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Dashboard top glare lip & gold edge trim
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, dashTopY + 12);
  ctx.lineTo(w * 0.08, dashTopY);
  ctx.lineTo(w * 0.92, dashTopY);
  ctx.lineTo(w, dashTopY + 12);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.09, dashTopY + 3);
  ctx.lineTo(w * 0.91, dashTopY + 3);
  ctx.stroke();

  const panelTop = dashTopY + 7;
  const panelH = h - panelTop - 5;

  // --- Instrument 1 (Left): Artificial Horizon Attitude Ball ---
  const ahR = Math.min(22, panelH * 0.45);
  const ahX = clamp(w * 0.16, ahR + 18, w * 0.22);
  const ahY = panelTop + panelH * 0.5;

  ctx.fillStyle = '#0B1220';
  ctx.strokeStyle = '#475E76';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(ahX, ahY, ahR + 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(ahX, ahY, ahR, 0, Math.PI * 2);
  ctx.clip();

  ctx.translate(ahX, ahY);
  ctx.rotate(horizonTiltRad);
  const pitchOffset = clamp(sim.crosshairY * 0.2, -ahR * 0.55, ahR * 0.55);

  ctx.fillStyle = '#15446E';
  ctx.fillRect(-ahR * 1.5, -ahR * 1.6, ahR * 3, ahR * 1.6 + pitchOffset);
  ctx.fillStyle = '#2A1D12';
  ctx.fillRect(-ahR * 1.5, pitchOffset, ahR * 3, ahR * 1.6);

  // Horizon line & pitch ladder
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-ahR * 1.2, pitchOffset);
  ctx.lineTo(ahR * 1.2, pitchOffset);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.6)';
  ctx.lineWidth = 1;
  for (const d of [-7, 7]) {
    ctx.beginPath();
    ctx.moveTo(-6, pitchOffset + d);
    ctx.lineTo(6, pitchOffset + d);
    ctx.stroke();
  }
  ctx.restore();

  // Fixed yellow/gold datum wings over artificial horizon + glass glint
  ctx.strokeStyle = '#F6E29C';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(ahX - 10, ahY);
  ctx.lineTo(ahX - 3, ahY);
  ctx.lineTo(ahX, ahY + 3);
  ctx.lineTo(ahX + 3, ahY);
  ctx.lineTo(ahX + 10, ahY);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(ahX, ahY, ahR - 2, -Math.PI * 0.85, -Math.PI * 0.25);
  ctx.stroke();

  // --- Instrument 2 (Center): Analog/Digital RPM Dial + Docking Lock Console ---
  const centerW = clamp(w * 0.44, 134, 210);
  const centerX = w * 0.5 - centerW * 0.5;
  ctx.fillStyle = '#09111E';
  ctx.strokeStyle = lockReady ? 'rgba(16, 185, 129, 0.72)' : 'rgba(212, 175, 55, 0.44)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(centerX, panelTop, centerW, panelH, 8);
  ctx.fill();
  ctx.stroke();

  // Mini analog RPM dial on left side of center module
  const dialR = Math.min(16, panelH * 0.36);
  const dialX = centerX + dialR + 8;
  const dialY = panelTop + panelH * 0.52;

  ctx.strokeStyle = '#1E2E42';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(dialX, dialY, dialR, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();

  // Target green tick on dial
  const rpmRatio = clamp(sim.rangerRpm / 90, 0, 1);
  const targetRatio = clamp(targetRpm / 90, 0, 1);
  const startA = Math.PI * 0.8;
  const sweepA = Math.PI * 1.4;
  const targetA = startA + sweepA * targetRatio;
  const needleA = startA + sweepA * rpmRatio;

  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(dialX, dialY, dialR, targetA - 0.14, targetA + 0.14);
  ctx.stroke();

  ctx.strokeStyle = Math.abs(targetRpm - sim.rangerRpm) <= 4 ? '#10B981' : '#00E6FF';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(dialX, dialY);
  ctx.lineTo(dialX + Math.cos(needleA) * (dialR - 2), dialY + Math.sin(needleA) * (dialR - 2));
  ctx.stroke();

  ctx.fillStyle = '#F6E29C';
  ctx.beginPath();
  ctx.arc(dialX, dialY, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Digital RPM + Lock bar inside center module
  const readoutX = dialX + dialR + 7;
  const readoutW = centerX + centerW - readoutX - 7;
  ctx.font = '800 9px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = lockReady ? '#A7F3D0' : '#E2E8F0';
  ctx.fillText(
    lockReady ? 'A: DOCK NOW!' : `RPM ${sim.rangerRpm.toFixed(1)}/${targetRpm.toFixed(0)}`,
    readoutX,
    panelTop + 16,
  );

  const lockBarY = panelTop + panelH - 17;
  ctx.fillStyle = '#172434';
  ctx.beginPath();
  ctx.roundRect(readoutX, lockBarY, readoutW, 8, 4);
  ctx.fill();

  const lockFill = readoutW * sim.lockProgress;
  if (lockFill > 1) {
    ctx.fillStyle = lockReady ? '#10B981' : sim.lockProgress >= 0.35 ? '#D4AF37' : '#00E6FF';
    ctx.beginPath();
    ctx.roundRect(readoutX, lockBarY, lockFill, 8, 4);
    ctx.fill();
  }
  ctx.fillStyle = '#F6E29C';
  ctx.fillRect(readoutX + readoutW * 0.72 - 1, lockBarY - 2, 2, 12);

  // --- Instrument 3 (Right): Live RCS Thruster Annunciator Lamps ---
  const rcsX = centerX + centerW + 7;
  const rcsW = Math.max(54, w * 0.91 - rcsX);
  ctx.fillStyle = '#09111E';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(rcsX, panelTop, rcsW, panelH, 7);
  ctx.fill();
  ctx.stroke();

  const lamps: ReadonlyArray<{ label: string; active: boolean; col: string }> = [
    { label: '◄L', active: joy.x < -0.05, col: '#00E6FF' },
    { label: 'R►', active: joy.x > 0.05, col: '#00E6FF' },
    { label: '▲U', active: joy.y < -0.05, col: '#00E6FF' },
    { label: '▼D', active: joy.y > 0.05, col: '#00E6FF' },
    { label: 'STAB', active: joy.actionB, col: '#F6E29C' },
  ];

  const cols = 2;
  const cellW = (rcsW - 10) / cols;
  const cellH = (panelH - 12) / 3;
  for (let i = 0; i < lamps.length; i += 1) {
    const lamp = lamps[i];
    if (!lamp) continue;
    const isLast = i === 4;
    const colIdx = isLast ? 0 : i % 2;
    const rowIdx = Math.floor(i / 2);
    const lx = rcsX + 4 + colIdx * (cellW + 2);
    const ly = panelTop + 4 + rowIdx * (cellH + 2);
    const lw = isLast ? rcsW - 8 : cellW;

    ctx.fillStyle = lamp.active ? lamp.col : '#162334';
    if (lamp.active) {
      ctx.shadowColor = lamp.col;
      ctx.shadowBlur = 7;
    }
    ctx.beginPath();
    ctx.roundRect(lx, ly, lw, cellH, 3);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.font = '800 7.5px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = lamp.active ? '#070C16' : '#64748B';
    ctx.fillText(lamp.label, lx + lw * 0.5, ly + cellH * 0.5 + 0.5);
  }
  ctx.textBaseline = 'alphabetic';

  // Panel corner screws
  drawRivet(ctx, centerX + 5, panelTop + 5, 1.5);
  drawRivet(ctx, centerX + centerW - 5, panelTop + 5, 1.5);
  drawRivet(ctx, rcsX + rcsW - 5, panelTop + 5, 1.5);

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

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 10;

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

  const modScale = clamp(ringR / 90, 0.35, 1.25);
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
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillRect(-mw * 0.4, -mh * 0.42, mw * 0.8, Math.max(1, 1.5 * modScale));

    ctx.fillStyle = m === 0 ? '#00E6FF' : m % 2 === 0 ? '#D4AF37' : '#334155';
    ctx.fillRect(-mw * 0.26, -mh * 0.16, mw * 0.52, mh * 0.34);
    ctx.restore();
  }

  const hubR = Math.max(7, ringR * 0.19);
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

  const apexX = -blk.r * 0.16;
  const apexY = -blk.r * 0.18;

  const cosR = Math.cos(-blk.rot);
  const sinR = Math.sin(-blk.rot);
  const lightX = cosR * -0.65 - sinR * -0.76;
  const lightY = sinR * -0.65 + cosR * -0.76;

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

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(apexX, apexY);
    ctx.lineTo(v1.x, v1.y);
    ctx.stroke();
  }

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

function drawRangerFlightSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  scale: number,
  thrusting: boolean,
  staged: boolean,
  invulnFlash: boolean,
  time: number,
): void {
  if (invulnFlash) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.scale(scale, scale);

  // Volumetric multi-layer flame & plasma exhaust plume
  if (thrusting) {
    const flicker = 0.85 + 0.3 * Math.sin(time * 54);
    const flameLen = (staged ? 34 : 25) * flicker;
    const outerGrad = ctx.createLinearGradient(-15, 0, -15 - flameLen * 1.25, 0);
    outerGrad.addColorStop(0, staged ? 'rgba(0, 230, 255, 0.82)' : 'rgba(245, 158, 11, 0.78)');
    outerGrad.addColorStop(0.55, staged ? 'rgba(56, 189, 248, 0.36)' : 'rgba(212, 175, 55, 0.32)');
    outerGrad.addColorStop(1, 'rgba(0, 230, 255, 0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.moveTo(-14, -7.5);
    ctx.quadraticCurveTo(-18 - flameLen * 0.65, -4, -15 - flameLen * 1.25, 0);
    ctx.quadraticCurveTo(-18 - flameLen * 0.65, 4, -14, 7.5);
    ctx.closePath();
    ctx.fill();

    // Inner bright plasma core + Mach shock diamonds
    const coreGrad = ctx.createLinearGradient(-14, 0, -14 - flameLen * 0.78, 0);
    coreGrad.addColorStop(0, '#FFFFFF');
    coreGrad.addColorStop(0.4, staged ? '#ECFEFF' : '#FEF3C7');
    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.moveTo(-14, -3.6);
    ctx.lineTo(-14 - flameLen * 0.78, 0);
    ctx.lineTo(-14, 3.6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    for (let d = 1; d <= 2; d += 1) {
      const dx = -16 - d * (flameLen * 0.25);
      ctx.beginPath();
      ctx.moveTo(dx + 3, 0);
      ctx.lineTo(dx, -2.1);
      ctx.lineTo(dx - 3, 0);
      ctx.lineTo(dx, 2.1);
      ctx.closePath();
      ctx.fill();
    }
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
    ctx.roundRect(-15, 5, 20, 6.5, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#D4AF37';
    ctx.fillRect(-10, 6.8, 5, 3);
  }

  // Main Ranger delta hull with 3D metallic top-to-bottom bevel
  const bodyGrad = ctx.createLinearGradient(-14, -10, 18, 8);
  bodyGrad.addColorStop(0, '#CBD5E1');
  bodyGrad.addColorStop(0.48, '#F8FAFC');
  bodyGrad.addColorStop(1, '#64748B');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(21, 0);
  ctx.lineTo(-8, -11);
  ctx.lineTo(-15, -7);
  ctx.lineTo(-13, 7);
  ctx.lineTo(-6, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = 'rgba(212, 175, 55, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-11, 5.5);
  ctx.lineTo(10, 1.8);
  ctx.stroke();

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

  ctx.fillStyle = '#475569';
  ctx.fillRect(-16, -4.5, 3.2, 9);

  ctx.restore();
}

function getMillerWaveCrestTop(h: number, heightFactor: number, altitude: number): number {
  const baseTop = h * (1 - heightFactor * 0.88);
  const sinkOffset = smoothstep(0.32, 0.96, altitude) * (h * 0.44);
  return clamp(baseTop + sinkOffset, 10, h * 0.82);
}

function drawMillerAnimatedTidalWave(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  waveX: number,
  altitude: number,
  heightFactor: number,
  time: number,
): void {
  // Wave naturally scales with level heightFactor (400m -> 800m -> 1.2km) and recedes as Ranger climbs to orbit
  const waveOpacity = clamp(1 - altitude * 0.58, 0.36, 1);
  const waterBaseY = h - 18 + altitude * 95;
  const crestTopY = getMillerWaveCrestTop(h, heightFactor, altitude);

  ctx.save();
  ctx.globalAlpha = waveOpacity;

  // 1. Background distant secondary ocean swell wall for true 3D depth
  const backX = waveX + 26 + Math.sin(time * 1.8) * 6;
  const backGrad = ctx.createLinearGradient(0, crestTopY - 12, backX + 24, h);
  backGrad.addColorStop(0, 'rgba(12, 56, 86, 0.55)');
  backGrad.addColorStop(0.5, 'rgba(9, 34, 58, 0.75)');
  backGrad.addColorStop(1, 'rgba(6, 18, 34, 0.85)');
  ctx.fillStyle = backGrad;
  ctx.beginPath();
  ctx.moveTo(0, crestTopY - 10);
  ctx.quadraticCurveTo(backX * 0.72, crestTopY - 18, backX + 12, crestTopY + 26);
  ctx.quadraticCurveTo(backX - 10, (crestTopY + h) * 0.52, backX + 34, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // 2. Main 3D curling tidal wave body with backlit translucent crest gradient
  const mainGrad = ctx.createLinearGradient(0, crestTopY, waveX + 38, h);
  mainGrad.addColorStop(0, altitude > 0.65 ? 'rgba(56, 189, 248, 0.5)' : '#1D8EB8');
  mainGrad.addColorStop(0.24, altitude > 0.65 ? 'rgba(14, 116, 144, 0.56)' : '#0C4A6E');
  mainGrad.addColorStop(0.65, '#082742');
  mainGrad.addColorStop(1, '#041222');

  ctx.fillStyle = mainGrad;
  ctx.beginPath();
  ctx.moveTo(0, crestTopY + 12);

  // Top wave shoulder arching upward & forward into curling lip
  const lipTipX = waveX + 34 + Math.sin(time * 4.4) * 5;
  const lipTipY = Math.min(h - 10, crestTopY + 18 + Math.cos(time * 3.2) * 3);
  ctx.quadraticCurveTo(waveX * 0.68, crestTopY - 14, lipTipX, lipTipY);

  // Inner concave curling barrel face sweeping down into the trough
  const midCurlX = waveX - 4 + Math.sin(time * 4.8) * 6;
  const midCurlY = lerp(lipTipY, h, 0.44);
  ctx.quadraticCurveTo(waveX + 2, lipTipY + 28, midCurlX, midCurlY);
  ctx.quadraticCurveTo(waveX + 18, h * 0.82, waveX + 46, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // 3. Animated 3D water flow striations climbing along the curving face
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
  ctx.lineWidth = 1.4;
  for (let rib = 0; rib < 6; rib += 1) {
    const phase = ((time * 0.8 + rib / 6) % 1);
    const ry = lerp(h - 14, lipTipY + 8, phase);
    const rx = lerp(waveX + 36, lipTipX - 4, phase * phase) + Math.sin(phase * 7 + time * 4) * 5;
    ctx.beginPath();
    ctx.moveTo(Math.max(4, rx - 34), ry + 12);
    ctx.quadraticCurveTo(rx - 14, ry + 2, rx, ry - 4);
    ctx.stroke();
  }

  // 4. Churning foaming curling crest billows (Cresta spumeggiante dinamica)
  const foamCount = 7;
  for (let f = 0; f < foamCount; f += 1) {
    const t = f / (foamCount - 1);
    const fx = lerp(waveX * 0.35, lipTipX + 2, t) + Math.sin(time * 6 + f * 1.4) * 3;
    const fy = lerp(crestTopY + 5, lipTipY + 2, t * t) + Math.cos(time * 5 + f) * 2.5;
    const fr = 6 + (1 - Math.abs(t - 0.7)) * 6;

    const foamGrad = ctx.createRadialGradient(fx, fy, 1, fx, fy, fr);
    foamGrad.addColorStop(0, 'rgba(248, 250, 252, 0.94)');
    foamGrad.addColorStop(0.55, 'rgba(186, 230, 253, 0.7)');
    foamGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
    ctx.fillStyle = foamGrad;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Luminous breaking lip outline
  ctx.strokeStyle = altitude > 0.68 ? 'rgba(0, 230, 255, 0.72)' : 'rgba(224, 242, 254, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(waveX * 0.42, crestTopY + 2);
  ctx.quadraticCurveTo(waveX * 0.88, crestTopY - 6, lipTipX, lipTipY);
  ctx.stroke();

  // 5. Silver-blue specular ocean reflections underneath (Riflessi blu-argento)
  if (waterBaseY < h + 28) {
    const seaGrad = ctx.createLinearGradient(0, waterBaseY - 4, 0, h);
    seaGrad.addColorStop(0, 'rgba(14, 52, 82, 0.78)');
    seaGrad.addColorStop(0.5, 'rgba(8, 28, 48, 0.88)');
    seaGrad.addColorStop(1, 'rgba(4, 12, 24, 0.95)');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, waterBaseY, w, h - waterBaseY + 12);

    // Shimmering silver-blue wave mirror streaks across shallow ocean
    for (let s = 0; s < 14; s += 1) {
      const sy = waterBaseY + 3 + (s % 4) * 4.5;
      if (sy > h - 1) continue;
      const sx = ((s * 67 + Math.sin(time * 3 + s) * 18) % (w - 30));
      const sw = 18 + (s % 3) * 14;
      ctx.fillStyle =
        s % 2 === 0 ? 'rgba(226, 232, 240, 0.44)' : 'rgba(56, 189, 248, 0.42)';
      ctx.fillRect(sx, sy, sw, 1.4);
    }

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const wy = waterBaseY + Math.sin(x * 0.045 - time * 4.2) * 2.1;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawGroundedRangerWithTurret(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  turretAngle: number,
  overdriveActive: boolean,
  muzzleFlash: number,
  hull: number,
  invulnFlash: boolean,
  time: number,
): void {
  const geo = getMannTurretGeometry(w, h, turretAngle);
  const { groundY, rangerX, rangerY, pivotX, pivotY, barrelLen, tipX, tipY } = geo;

  // 1. Glacier Landing Pad Surface & Shadows
  const groundGrad = ctx.createLinearGradient(0, groundY, 0, h);
  groundGrad.addColorStop(0, '#274059');
  groundGrad.addColorStop(0.28, '#172434');
  groundGrad.addColorStop(1, '#080F1B');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, groundY, w, h - groundY);

  // Snow drifts & icy specular crest along ground plane
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(w, groundY);
  ctx.stroke();

  // Landing pad beacon markers flanking the Ranger
  for (const bx of [rangerX - 58, rangerX + 58]) {
    ctx.fillStyle = '#00E6FF';
    ctx.fillRect(bx - 3, groundY - 3, 6, 3);
    const bg = ctx.createRadialGradient(bx, groundY - 2, 1, bx, groundY - 2, 12);
    bg.addColorStop(0, 'rgba(0, 230, 255, 0.55)');
    bg.addColorStop(1, 'rgba(0, 230, 255, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, groundY - 2, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Contact shadow directly beneath landed Ranger on the ice
  ctx.fillStyle = 'rgba(2, 6, 14, 0.65)';
  ctx.beginPath();
  ctx.ellipse(rangerX, groundY + 2, 46, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Protective Hex Shield Dome over landed Ranger
  if (hull > 0) {
    const shieldColor =
      hull === 3 ? '0, 230, 255' : hull === 2 ? '212, 175, 55' : '239, 68, 68';
    ctx.strokeStyle = `rgba(${shieldColor}, 0.78)`;
    ctx.fillStyle = `rgba(${shieldColor}, 0.09)`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(rangerX, groundY, 56, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Aiming optical telemetry laser guide pointing upward from turret tip
  ctx.strokeStyle = overdriveActive
    ? 'rgba(246, 226, 156, 0.45)'
    : 'rgba(0, 230, 255, 0.34)';
  ctx.setLineDash([4, 6]);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(
    pivotX + Math.cos(turretAngle) * 165,
    pivotY + Math.sin(turretAngle) * 165,
  );
  ctx.stroke();
  ctx.setLineDash([]);

  if (invulnFlash) return;

  ctx.save();

  // 3. Heavy 3D Landing Gear Struts & Snow Pads clearly resting ON groundY
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  // Aft landing leg (left) + nose landing leg (right)
  ctx.beginPath();
  ctx.moveTo(rangerX - 24, rangerY + 4);
  ctx.lineTo(rangerX - 28, groundY - 1);
  ctx.moveTo(rangerX + 20, rangerY + 4);
  ctx.lineTo(rangerX + 24, groundY - 1);
  // Diagonal shock-absorber brace
  ctx.lineWidth = 1.4;
  ctx.moveTo(rangerX - 18, rangerY + 4);
  ctx.lineTo(rangerX - 26, groundY - 2);
  ctx.moveTo(rangerX + 14, rangerY + 4);
  ctx.lineTo(rangerX + 22, groundY - 2);
  ctx.stroke();

  // Flat articulated landing skid shoes resting flat on the glacier
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.fillRect(rangerX - 35, groundY - 3, 14, 3);
  ctx.strokeRect(rangerX - 35, groundY - 3, 14, 3);
  ctx.fillRect(rangerX + 17, groundY - 3, 14, 3);
  ctx.strokeRect(rangerX + 17, groundY - 3, 14, 3);

  // 4. Horizontal Landed Ranger Fuselage (White ceramic / Brushed titanium / Gold trim / Heat-shield belly)
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 8;

  // Lower black carbon heat-shield belly
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(rangerX - 36, rangerY + 2);
  ctx.lineTo(rangerX + 38, rangerY + 3);
  ctx.lineTo(rangerX + 43, rangerY);
  ctx.lineTo(rangerX - 34, rangerY - 2);
  ctx.closePath();
  ctx.fill();

  // Main upper horizontal lifting-body fuselage
  const hullGrad = ctx.createLinearGradient(0, rangerY - 13, 0, rangerY + 4);
  hullGrad.addColorStop(0, '#F8FAFC');
  hullGrad.addColorStop(0.5, '#CBD5E1');
  hullGrad.addColorStop(1, '#64748B');
  ctx.fillStyle = hullGrad;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(rangerX + 44, rangerY); // Sharp nose pointing strictly horizontal right
  ctx.lineTo(rangerX + 18, rangerY - 9); // Sloped cockpit windshield
  ctx.lineTo(rangerX - 8, rangerY - 12); // Flat dorsal deck for turret mount
  ctx.lineTo(rangerX - 35, rangerY - 10); // Aft spine
  ctx.lineTo(rangerX - 38, rangerY + 2); // Aft engine bulkhead
  ctx.lineTo(rangerX + 36, rangerY + 2); // Flat horizontal lower fuselage edge
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;

  // Champagne-gold thermal band & panel seams
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rangerX - 32, rangerY - 1);
  ctx.lineTo(rangerX + 32, rangerY - 1);
  ctx.stroke();

  // Armored forward cockpit canopy window
  ctx.fillStyle = '#0B1220';
  ctx.beginPath();
  ctx.moveTo(rangerX + 31, rangerY - 3);
  ctx.lineTo(rangerX + 17, rangerY - 8.5);
  ctx.lineTo(rangerX + 9, rangerY - 8.5);
  ctx.lineTo(rangerX + 12, rangerY - 3);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(0, 230, 255, 0.78)';
  ctx.beginPath();
  ctx.moveTo(rangerX + 28, rangerY - 3.5);
  ctx.lineTo(rangerX + 18, rangerY - 7.5);
  ctx.lineTo(rangerX + 13, rangerY - 7.5);
  ctx.lineTo(rangerX + 15, rangerY - 3.5);
  ctx.closePath();
  ctx.fill();

  // Aft idle thruster nozzle housing on left
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1;
  ctx.fillRect(rangerX - 41, rangerY - 7, 4, 8);
  ctx.strokeRect(rangerX - 41, rangerY - 7, 4, 8);

  // 5. Dorsal Laser Turret Mounted Clearly ON TOP of Fuselage pointing UPWARD
  // Turret armored base pedestal collar
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(pivotX - 11, pivotY - 1, 22, 6, 3);
  ctx.fill();
  ctx.stroke();

  // Rotating gun mount & upward-aimed optical laser barrel
  ctx.save();
  ctx.translate(pivotX, pivotY);
  ctx.rotate(turretAngle);

  // Breech housing + cooling ribs
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(-4, -5.5, 16, 11, 3);
  ctx.fill();
  ctx.stroke();

  // Extended barrel tube
  const barrelGrad = ctx.createLinearGradient(6, -3.5, barrelLen, 3.5);
  barrelGrad.addColorStop(0, '#94A3B8');
  barrelGrad.addColorStop(0.6, overdriveActive ? '#F6E29C' : '#E2E8F0');
  barrelGrad.addColorStop(1, overdriveActive ? '#D4AF37' : '#00E6FF');
  ctx.fillStyle = barrelGrad;
  ctx.strokeStyle = '#0B1220';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(8, -3, barrelLen - 8, 6, 2);
  ctx.fill();
  ctx.stroke();

  // Glowing cyan/gold energy coils along barrel
  ctx.fillStyle = overdriveActive ? '#F6E29C' : '#00E6FF';
  ctx.fillRect(14, -2.5, 2.5, 5);
  ctx.fillRect(20, -2.5, 2.5, 5);
  ctx.fillRect(barrelLen - 4, -3.5, 4, 7);

  // Swivel dome cap
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = overdriveActive ? '#D4AF37' : '#00E6FF';
  ctx.beginPath();
  ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 6. Bright Cyan Muzzle Flash at exact barrel tip when firing
  if (muzzleFlash > 0) {
    const t = clamp(muzzleFlash / 0.11, 0, 1);
    const flashR = (overdriveActive ? 22 : 17) * t;
    const fGrad = ctx.createRadialGradient(tipX, tipY, 1, tipX, tipY, flashR);
    fGrad.addColorStop(0, '#FFFFFF');
    fGrad.addColorStop(0.35, overdriveActive ? 'rgba(246, 226, 156, 0.92)' : 'rgba(0, 230, 255, 0.95)');
    fGrad.addColorStop(1, 'rgba(0, 230, 255, 0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(tipX, tipY, flashR, 0, Math.PI * 2);
    ctx.fill();

    // 4-point star flare at muzzle tip
    ctx.strokeStyle = '#ECFEFF';
    ctx.lineWidth = 1.6 * t;
    const ray = flashR * 1.15;
    const rot = time * 14;
    for (let r = 0; r < 4; r += 1) {
      const a = rot + (r * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(tipX - Math.cos(a) * ray * 0.4, tipY - Math.sin(a) * ray * 0.4);
      ctx.lineTo(tipX + Math.cos(a) * ray, tipY + Math.sin(a) * ray);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawDeepSpaceProbe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  thrusting: boolean,
  time: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);

  // Relativistic cyan ion drive plume at tail
  if (thrusting) {
    const flick = 0.85 + 0.3 * Math.sin(time * 48);
    const pLen = 22 * flick;
    const pGrad = ctx.createLinearGradient(-10, 0, -10 - pLen, 0);
    pGrad.addColorStop(0, '#FFFFFF');
    pGrad.addColorStop(0.35, 'rgba(0, 230, 255, 0.92)');
    pGrad.addColorStop(1, 'rgba(0, 230, 255, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.moveTo(-9, -3.4);
    ctx.lineTo(-10 - pLen, 0);
    ctx.lineTo(-9, 3.4);
    ctx.closePath();
    ctx.fill();
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 7;

  // Twin Champagne-Gold (#D4AF37) Solar Panel Wings with photovoltaic grid
  for (const side of [-1, 1] as const) {
    // Mounting strut
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-1, side * 4);
    ctx.lineTo(-1, side * 17);
    ctx.stroke();

    const wingY = side < 0 ? -19 : 6;
    const wingGrad = ctx.createLinearGradient(-7, wingY, 5, wingY + 13);
    wingGrad.addColorStop(0, '#F6E29C');
    wingGrad.addColorStop(0.5, '#D4AF37');
    wingGrad.addColorStop(1, '#9A7B20');
    ctx.fillStyle = wingGrad;
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(-6.5, wingY, 11, 13, 1.5);
    ctx.fill();
    ctx.stroke();

    // Photovoltaic cell cross-grid lines
    ctx.strokeStyle = 'rgba(11, 18, 32, 0.55)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-6.5, wingY + 4.3);
    ctx.lineTo(4.5, wingY + 4.3);
    ctx.moveTo(-6.5, wingY + 8.6);
    ctx.lineTo(4.5, wingY + 8.6);
    ctx.moveTo(-1, wingY);
    ctx.lineTo(-1, wingY + 13);
    ctx.stroke();
  }

  // Central Metallic Cylindrical/Octagonal Bus
  const busGrad = ctx.createLinearGradient(-9, -5, -9, 5);
  busGrad.addColorStop(0, '#F8FAFC');
  busGrad.addColorStop(0.5, '#94A3B8');
  busGrad.addColorStop(1, '#334155');
  ctx.fillStyle = busGrad;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-9, -4.8, 15, 9.6, 2.5);
  ctx.fill();
  ctx.stroke();

  // Champagne-gold foil telemetry collar
  ctx.fillStyle = '#D4AF37';
  ctx.fillRect(-4, -4.5, 4, 9);

  // High-Gain Parabolic Radio Dish Antenna mounted forward
  ctx.shadowBlur = 0;
  const dishGrad = ctx.createLinearGradient(5, -7, 11, 7);
  dishGrad.addColorStop(0, '#FFFFFF');
  dishGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = dishGrad;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(7.5, 0, 3.8, 7.2, 0, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Feed horn needle pointing forward from parabolic dish
  ctx.strokeStyle = '#00E6FF';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(7.5, 0);
  ctx.lineTo(13.5, 0);
  ctx.stroke();

  ctx.fillStyle = '#ECFEFF';
  ctx.beginPath();
  ctx.arc(13.8, 0, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawHolographicBuoy(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  buoy: SlingshotBuoy,
  index: number,
  time: number,
): void {
  const bob = Math.sin(time * 3.4 + index * 1.4) * 2.5;
  ctx.save();
  ctx.translate(bx, by + bob);

  if (buoy.collected) {
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
    ctx.fill();

    ctx.font = '800 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#A7F3D0';
    ctx.fillText('✓', 0, 0.5);
    ctx.restore();
    return;
  }

  // Holographic cyan radial field glow
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
  glow.addColorStop(0, 'rgba(0, 230, 255, 0.52)');
  glow.addColorStop(0.55, 'rgba(0, 230, 255, 0.16)');
  glow.addColorStop(1, 'rgba(0, 230, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();

  // Outer rotating segmented holographic reticle ring
  const outerR = 13 + Math.sin(time * 4.5 + index) * 1.3;
  ctx.save();
  ctx.rotate(time * 1.3 + index);
  ctx.strokeStyle = 'rgba(0, 230, 255, 0.86)';
  ctx.lineWidth = 1.5;
  for (let s = 0; s < 3; s += 1) {
    const a0 = (s * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, a0, a0 + 1.25);
    ctx.stroke();
  }
  ctx.restore();

  // Counter-rotating inner gold holographic bracket arc
  ctx.save();
  ctx.rotate(-time * 1.8 - index);
  ctx.strokeStyle = 'rgba(246, 226, 156, 0.78)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 8.2, 0, Math.PI * 0.65);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 8.2, Math.PI, Math.PI * 1.65);
  ctx.stroke();
  ctx.restore();

  // Central miniature metallic sensor core + vertical antenna spire
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(0, 7);
  ctx.stroke();

  ctx.fillStyle = '#F6E29C';
  ctx.strokeStyle = '#0B1220';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Blinking telemetry tip LED
  ctx.fillStyle = Math.sin(time * 8 + index) > 0 ? '#ECFEFF' : '#00E6FF';
  ctx.beginPath();
  ctx.arc(0, -7.5, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Crisp holographic callout tag
  ctx.font = '800 8.5px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#E0F2FE';
  ctx.fillText(buoy.label, 0, -17);

  ctx.restore();
}

export function GargantuaLabGame() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const synthRef = useRef<ChiptuneSynth | null>(null);
  const joypadRef = useRef<JoypadState>({ ...INITIAL_JOYPAD });
  const simRef = useRef<SimState>(createSim('docking', 1, 'briefing', 360, 320));
  const starsRef = useRef<Star3D[]>(createStars3D(105));
  const motesRef = useRef<DiskMote[]>(createDiskMotes(68));

  const gargantuaAssetRef = useRef<ImageAsset>({ img: null, feathered: null, ready: false });
  const millerAssetRef = useRef<ImageAsset>({ img: null, feathered: null, ready: false });
  const mannAssetRef = useRef<ImageAsset>({ img: null, feathered: null, ready: false });
  const pointerAimingRef = useRef<boolean>(false);

  const [missionId, setMissionId] = useState<MissionId>('docking');
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(simRef.current));

  const syncHudNow = useCallback(() => {
    setHud(buildHudSnapshot(simRef.current));
  }, []);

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
    (nextMission: MissionId, nextLevel: MissionLevel, targetPhase: MissionPhase) => {
      const stage = stageRef.current;
      const w = stage ? Math.max(280, stage.clientWidth) : 360;
      const h = stage ? Math.max(250, stage.clientHeight) : 320;
      simRef.current = createSim(nextMission, nextLevel, targetPhase, w, h);
      setMissionId(nextMission);
      setHud(buildHudSnapshot(simRef.current));
    },
    [],
  );

  const selectMission = useCallback(
    (nextMission: MissionId) => {
      resetMission(nextMission, 1, 'briefing');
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

  const advanceLevel = useCallback(() => {
    const sim = simRef.current;
    if (sim.level >= 3) return;
    const nextLvl = (sim.level + 1) as MissionLevel;
    resetMission(sim.mission, nextLvl, 'playing');
    const info = getLevelDescription(sim.mission, nextLvl);
    addTag(
      simRef.current,
      simRef.current.stageW * 0.5,
      simRef.current.stageH * 0.24,
      info.levelLabel.toUpperCase(),
      '#00E6FF',
    );
    synthRef.current?.playPoint();
  }, [resetMission]);

  const advanceMission = useCallback(() => {
    const order: MissionId[] = ['docking', 'miller', 'mann', 'slingshot'];
    const idx = order.indexOf(missionId);
    const next = order[(idx + 1) % order.length] ?? 'docking';
    resetMission(next, 1, 'briefing');
  }, [missionId, resetMission]);

  const fireMannBolt = useCallback((sim: SimState) => {
    const geo = getMannTurretGeometry(sim.stageW, sim.stageH, sim.m3TurretAngle);
    const overdrive = sim.m3OverdriveTimer > 0;
    const speed = overdrive ? 540 : 420;
    const angles = overdrive
      ? [sim.m3TurretAngle - 0.055, sim.m3TurretAngle + 0.055]
      : [sim.m3TurretAngle];

    for (let i = 0; i < angles.length; i += 1) {
      const a = angles[i] ?? sim.m3TurretAngle;
      const mx = geo.pivotX + Math.cos(a) * geo.barrelLen;
      const my = geo.pivotY + Math.sin(a) * geo.barrelLen;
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
    sim.m3MuzzleFlash = 0.11;
    sim.m3FireCooldown = overdrive ? 0.095 : 0.21;
    synthRef.current?.playShoot();
  }, []);

  const handlePressA = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'playing') return;

    if (sim.mission === 'docking') {
      if (sim.lockProgress >= 0.72) {
        sim.phase = 'won';
        spawnBurst(sim, sim.stageW * 0.5, sim.stageH * 0.45, '#10B981', 30, 150);
        if (sim.level < 3) {
          synthRef.current?.playLevelUp();
        } else {
          synthRef.current?.playWin();
        }
        syncHudNow();
      } else if (sim.m1Invuln <= 0) {
        sim.m1Hull -= 1;
        sim.m1Invuln = 1.05;
        sim.shake = 8;
        sim.crosshairVy += (sim.crosshairY >= 0 ? 1 : -1) * 48;
        addTag(sim, sim.stageW * 0.5, sim.stageH * 0.34, 'NO SYNC! -1 HULL', '#EF4444');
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
        const spec = getHoleSpec(sim.level);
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
        addTag(sim, sim.stageW * 0.5, sim.stageH - 76, 'OVERDRIVE 3×!', '#F6E29C');
        synthRef.current?.playPowerup();
        syncHudNow();
      }
      return;
    }

    if (sim.mission === 'slingshot') {
      const spec = getHoleSpec(sim.level);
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
            'Hai esaurito i 5 lanci orbitali senza raccogliere tutte le boe scientifiche!';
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
        const geo = getMannTurretGeometry(sim.stageW, sim.stageH, sim.m3TurretAngle);
        const ang = Math.atan2(py - geo.pivotY, px - geo.pivotX);
        sim.m3TurretAngle = clamp(ang, -Math.PI + 0.22, -0.22);
        if (isPress && sim.m3FireCooldown <= 0) {
          fireMannBolt(sim);
        }
      } else if (sim.mission === 'slingshot' && sim.m4SubState === 'aiming') {
        const spec = getHoleSpec(sim.level);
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
      setupSlingshotHole(simRef.current, simRef.current.level);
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
        const spec = getHoleSpec(sim.level);
        sim.m4ProbeX = geo.bhX + spec.launchDx * geo.unit;
        sim.m4ProbeY = geo.bhY + spec.launchDy * geo.unit;
      }
    });
    ro.observe(stage);

    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;

    const updateDocking = (sim: SimState, joy: JoypadState, dt: number) => {
      const spec = getDockingSpec(sim.level);
      sim.m1Invuln = Math.max(0, sim.m1Invuln - dt);
      sim.m1GraceTimer = Math.max(0, sim.m1GraceTimer - dt);

      if (Math.abs(joy.x) > 0.04) {
        const rpmErr = Math.abs(spec.targetRpm - sim.rangerRpm);
        const gain = rpmErr < 5 ? 36 : 58;
        sim.rpmVel += joy.x * gain * dt;
      } else {
        sim.rpmVel *= Math.exp(-3.8 * dt);
      }

      if (joy.actionB) {
        sim.rpmVel *= Math.exp(-9.5 * dt);
        sim.crosshairVy *= Math.exp(-8.5 * dt);
      }

      sim.rangerRpm = clamp(sim.rangerRpm + sim.rpmVel * dt, 0, 96);
      sim.rpmVel = clamp(sim.rpmVel, -38, 38);

      if (Math.abs(joy.y) > 0.04) {
        sim.crosshairVy += joy.y * 305 * dt;
      }
      if (sim.m1GraceTimer <= 0 && Math.abs(sim.crosshairY) > 5) {
        const centrif =
          Math.sign(sim.crosshairY) *
          Math.min(68 * spec.centrifMult, Math.abs(sim.crosshairY) * 1.05 * spec.centrifMult);
        sim.crosshairVy += centrif * dt;
      }
      sim.crosshairVy *= Math.exp(-3.5 * dt);
      sim.crosshairY += sim.crosshairVy * dt;

      const rpmErr = Math.abs(spec.targetRpm - sim.rangerRpm);
      const swayAmp = Math.min(24, rpmErr * 0.85) * (joy.actionB ? 0.35 : 1) * spec.centrifMult;
      const targetX = Math.sin(sim.time * 2.6) * swayAmp;
      sim.crosshairX = lerp(sim.crosshairX, targetX, Math.min(1, dt * 6));

      if (Math.abs(sim.crosshairY) > 68) {
        sim.crosshairY = Math.sign(sim.crosshairY) * 52;
        sim.crosshairVy = -Math.sign(sim.crosshairY) * 26;
        if (sim.m1Invuln <= 0 && sim.m1GraceTimer <= 0) {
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

      // Relative spin of Endurance and Gargantua backdrop 1:1 with (targetRpm - rangerRpm)
      const relRadPerSec = ((spec.targetRpm - sim.rangerRpm) / 60) * Math.PI * 2 * 0.55;
      sim.enduranceAngle += relRadPerSec * dt;
      sim.horizonRoll += relRadPerSec * 0.72 * dt;

      const distErr = Math.hypot(sim.crosshairX, sim.crosshairY);
      const inSync = rpmErr <= spec.rpmTol && distErr <= spec.distTol;
      if (inSync) {
        sim.lockProgress = clamp(sim.lockProgress + dt * spec.lockRate, 0, 1);
      } else {
        sim.lockProgress = clamp(sim.lockProgress - dt * 0.25, 0, 1);
      }

      // Continuous forward approach illusion toward Endurance
      const approachSpeed = 0.025 + (inSync ? 0.085 : 0.015) + sim.lockProgress * 0.09;
      sim.m1Approach = clamp(sim.m1Approach + dt * approachSpeed, 0, 1);

      if (sim.lockProgress >= 0.72 && !sim.lockReadyChimed) {
        sim.lockReadyChimed = true;
        synthRef.current?.playPoint();
      } else if (sim.lockProgress < 0.65) {
        sim.lockReadyChimed = false;
      }
    };

    const updateMiller = (sim: SimState, joy: JoypadState, dt: number) => {
      const spec = getMillerSpec(sim.level);
      const w = sim.stageW;
      const h = sim.stageH;
      sim.m2GraceTimer = Math.max(0, sim.m2GraceTimer - dt);
      sim.m2Invuln = Math.max(0, sim.m2Invuln - dt);
      sim.m2EarthYears += dt * 3.1;

      const altitude = clamp(sim.m2Progress / 100, 0, 1);
      const gravity = sim.m2GraceTimer > 0 ? 70 : spec.gravity;

      if (joy.actionA) {
        const burnRate = sim.m2Staged ? 6.4 : 10.6;
        const hasFuel = sim.m2Fuel > 0;
        sim.m2Fuel = Math.max(0, sim.m2Fuel - burnRate * dt);
        const upPower = hasFuel ? (sim.m2Staged ? 445 : 308) : 198;
        sim.m2Vy -= upPower * dt;
        sim.m2Vx += (sim.m2Staged ? 74 : 42) * dt;
        sim.m2Progress += (sim.m2Staged ? 9.6 : 5.4) * spec.progressMult * dt;

        // Realistic volumetric vapor + flame puffs behind Ranger engines
        if (Math.random() < 0.85) {
          sim.m2Vapor.push({
            x: sim.m2X - 18,
            y: sim.m2Y + 2 + (Math.random() - 0.5) * 5,
            vx: -95 - Math.random() * 55,
            vy: 16 + (Math.random() - 0.5) * 32,
            radius: sim.m2Staged ? 4.2 : 5.5,
            growRate: altitude < 0.62 ? 16 : 9,
            life: 0.36 + Math.random() * 0.24,
            maxLife: 0.6,
            tint: sim.m2Staged || altitude > 0.62 ? 'plasma' : 'steam',
          });
        }
      } else {
        sim.m2Progress += (sim.m2Staged ? 2.4 : 1.35) * spec.progressMult * dt;
      }

      // Advance volumetric vapor puffs
      const nextVapor: VaporPuff[] = [];
      for (let i = 0; i < sim.m2Vapor.length; i += 1) {
        const v = sim.m2Vapor[i];
        if (!v) continue;
        v.life -= dt;
        if (v.life > 0) {
          v.x += v.vx * dt;
          v.y += v.vy * dt;
          v.radius += v.growRate * dt;
          nextVapor.push(v);
        }
      }
      sim.m2Vapor = nextVapor;

      // Continuous ocean crest sea-spray droplets thrown forward from breaking wave lip
      if (altitude < 0.75 && Math.random() < 0.55) {
        const crestTopY = getMillerWaveCrestTop(h, spec.waveHeightFactor, altitude);
        sim.particles.push({
          x: sim.m2WaveX + 26 + Math.random() * 14,
          y: crestTopY + 14 + Math.random() * 14,
          vx: 36 + Math.random() * 58,
          vy: -42 + Math.random() * 68,
          life: 0.32 + Math.random() * 0.28,
          maxLife: 0.6,
          size: 1.4 + Math.random() * 2,
          color: Math.random() < 0.5 ? '#ECFEFF' : '#7DD3FC',
        });
      }

      sim.m2Vx += joy.x * (sim.m2Staged ? 290 : 225) * dt;
      sim.m2Vy += joy.y * 108 * dt;
      sim.m2Vy += gravity * dt;

      sim.m2Vx *= Math.exp(-2.4 * dt);
      sim.m2Vy *= Math.exp(-1.05 * dt);

      sim.m2X += sim.m2Vx * dt;
      sim.m2Y += sim.m2Vy * dt;

      const waterY = h - 22;
      if (sim.m2Y > waterY) {
        sim.m2Y = waterY;
        sim.m2Vy = Math.min(sim.m2Vy, -64);
        if (sim.m2Progress < 26 && Math.random() < 0.6) {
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

      if (sim.m2StageDrop && sim.m2StageDrop.active) {
        sim.m2StageDrop.vy += 170 * dt;
        sim.m2StageDrop.x += sim.m2StageDrop.vx * dt;
        sim.m2StageDrop.y += sim.m2StageDrop.vy * dt;
        sim.m2StageDrop.rot -= 3.2 * dt;
        if (sim.m2StageDrop.y > h + 20 || sim.m2StageDrop.x < -30) {
          sim.m2StageDrop.active = false;
        }
      }

      if (sim.m2GraceTimer <= 0) {
        const threatX = clamp(
          w * 0.25 +
            spec.wavePushOffset -
            (joy.actionA ? 24 : -24) -
            (sim.m2Staged ? 24 : 0) +
            Math.sin(sim.time * 1.5) * 9,
          w * 0.14,
          w * 0.44,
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

      sim.m2SpawnTimer -= dt;
      if (sim.m2SpawnTimer <= 0) {
        sim.m2SpawnTimer = (0.72 + Math.random() * 0.42) / spec.itemSpeedMult;
        const fuelBias = sim.m2Fuel < 45 ? 0.58 : 0.42;
        const kind: 'fuel' | 'debris' = Math.random() < fuelBias ? 'fuel' : 'debris';
        sim.m2Items.push({
          x: w + 18,
          y: 34 + Math.random() * (h - 82),
          vx: -(105 + Math.random() * 55 + (sim.m2Staged ? 35 : 0)) * spec.itemSpeedMult,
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
            sim.m2Progress += 3.5 * spec.progressMult;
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
        spawnBurst(sim, sim.m2X, sim.m2Y, '#10B981', 28, 145);
        if (sim.level < 3) {
          synthRef.current?.playLevelUp();
        } else {
          synthRef.current?.playWin();
        }
      }
    };

    const updateMann = (sim: SimState, joy: JoypadState, dt: number) => {
      const spec = getMannSpec(sim.level);
      const w = sim.stageW;
      const h = sim.stageH;
      const geo = getMannTurretGeometry(w, h, sim.m3TurretAngle);

      sim.m3Invuln = Math.max(0, sim.m3Invuln - dt);
      sim.m3FireCooldown = Math.max(0, sim.m3FireCooldown - dt);
      sim.m3MuzzleFlash = Math.max(0, sim.m3MuzzleFlash - dt);
      sim.m3SkyFlash = Math.max(0, sim.m3SkyFlash - dt * 3.4);

      if (sim.m3OverdriveTimer > 0) {
        sim.m3OverdriveTimer = Math.max(0, sim.m3OverdriveTimer - dt);
      } else {
        sim.m3OverdriveCharge = Math.min(100, sim.m3OverdriveCharge + dt * 20);
      }

      if (Math.abs(joy.x) > 0.04) {
        sim.m3TurretAngle = clamp(sim.m3TurretAngle + joy.x * 2.85 * dt, -Math.PI + 0.22, -0.22);
      }

      if (joy.actionA && sim.m3FireCooldown <= 0) {
        fireMannBolt(sim);
      }

      const activeCracks: CloudCrack[] = [];
      for (let i = 0; i < sim.m3CloudCracks.length; i += 1) {
        const c = sim.m3CloudCracks[i];
        if (!c) continue;
        c.life -= dt;
        if (c.life > 0) activeCracks.push(c);
      }
      sim.m3CloudCracks = activeCracks;

      // Advance 3D exploding ice crystal shards
      const nextShards: IceShard[] = [];
      for (let i = 0; i < sim.m3IceShards.length; i += 1) {
        const s = sim.m3IceShards[i];
        if (!s) continue;
        s.life -= dt;
        if (s.life > 0) {
          s.vy += 240 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.rot += s.vRot * dt;
          nextShards.push(s);
        }
      }
      sim.m3IceShards = nextShards;

      // Spawn solid ice blocks detaching from upper cloud shelf
      sim.m3SpawnTimer -= dt;
      if (
        sim.m3SpawnTimer <= 0 &&
        sim.m3Destroyed + sim.m3Blocks.length < spec.targetBlocks &&
        sim.m3Blocks.length < spec.maxConcurrent
      ) {
        const progressRatio = sim.m3Destroyed / spec.targetBlocks;
        sim.m3SpawnTimer = Math.max(spec.spawnMin, spec.spawnBase - progressRatio * 0.34);

        const spawnCount =
          sim.m3Destroyed + sim.m3Blocks.length + 1 < spec.targetBlocks &&
          sim.m3Blocks.length + 1 < spec.maxConcurrent &&
          Math.random() < spec.dualChance
            ? 2
            : 1;

        for (let sc = 0; sc < spawnCount; sc += 1) {
          const spawnX = w * 0.12 + Math.random() * (w * 0.76);
          const targetX = geo.rangerX + (Math.random() - 0.5) * (w * 0.34);
          const heavy = sim.m3LabelCursor % spec.heavyMod === spec.heavyMod - 1;
          const r = heavy ? 20 : 15;
          const label = ICE_LABELS[sim.m3LabelCursor % ICE_LABELS.length] ?? '917 kg/m³';
          sim.m3LabelCursor += 1;

          sim.m3SkyFlash = 0.88;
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
            vy: spec.fallSpeedBase + progressRatio * 20 + Math.random() * 14,
            r,
            hp: heavy ? (sim.level === 3 ? 3 : 2) : 1,
            maxHp: heavy ? (sim.level === 3 ? 3 : 2) : 1,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 1.4,
            label,
            verts: makeIcePoly(r, sim.m3LabelCursor + Math.random()),
          });
        }
      }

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

      const survivedBlocks: IceBlock[] = [];
      for (let i = 0; i < sim.m3Blocks.length; i += 1) {
        const blk = sim.m3Blocks[i];
        if (!blk) continue;
        blk.vy += spec.iceGravity * dt;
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
          if (Math.hypot(blk.x - cx, blk.y - cy) <= blk.r + 7) {
            sim.m3Bolts.splice(j, 1);
            blk.hp -= 1;
            spawnBurst(sim, cx, cy, '#BAE6FD', 8, 95);
            spawnIceShards(sim, cx, cy, 4, 0.75);
            if (blk.hp <= 0) {
              blockDestroyed = true;
              sim.m3Destroyed += 1;
              sim.m3OverdriveCharge = Math.min(100, sim.m3OverdriveCharge + 11);
              spawnBurst(sim, blk.x, blk.y, '#00E6FF', 16, 130);
              spawnIceShards(sim, blk.x, blk.y, 11, 1.15);
              addTag(sim, blk.x, blk.y - 10, `${sim.m3Destroyed}/${spec.targetBlocks}`, '#00E6FF');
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

        const distToRanger = Math.hypot(blk.x - geo.rangerX, blk.y - geo.rangerY);
        if (blk.y >= geo.groundY - 12 || distToRanger <= blk.r + 38) {
          spawnBurst(sim, blk.x, blk.y, '#EF4444', 18, 120);
          spawnIceShards(sim, blk.x, blk.y, 8, 1);
          if (sim.m3Invuln <= 0) {
            sim.m3Hull -= 1;
            sim.m3Invuln = 0.55;
            sim.shake = 10;
            addTag(sim, geo.rangerX, geo.rangerY - 42, 'ARCHIMEDE! -1 SCUDO', '#EF4444');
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

      if (sim.m3Destroyed >= spec.targetBlocks) {
        sim.m3Blocks = [];
        sim.phase = 'won';
        spawnBurst(sim, geo.rangerX, geo.rangerY - 36, '#10B981', 30, 150);
        if (sim.level < 3) {
          synthRef.current?.playLevelUp();
        } else {
          synthRef.current?.playWin();
        }
      }
    };

    const updateSlingshot = (sim: SimState, joy: JoypadState, dt: number) => {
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
        if (sim.m4Trail.length > 170) {
          sim.m4Trail.shift();
        }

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
            spawnBurst(sim, bx, by, '#10B981', 20, 120);
            addTag(sim, bx, by - 14, `${buoy.label} OK!`, '#A7F3D0');
            synthRef.current?.playPoint();
          }
        }

        if (sim.m4Buoys.every((b) => b.collected)) {
          sim.phase = 'won';
          spawnBurst(sim, sim.m4ProbeX, sim.m4ProbeY, '#10B981', 28, 135);
          if (sim.level < 3) {
            synthRef.current?.playLevelUp();
          } else {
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
              'Hai terminato tutti i 5 lanci della sonda su questa orbita senza prendere tutte le boe!';
            synthRef.current?.playFail();
            return;
          }
          const spec = getHoleSpec(sim.level);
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

    const renderDocking = (
      ctx: CanvasRenderingContext2D,
      sim: SimState,
      joy: JoypadState,
      w: number,
      h: number,
      dt: number,
    ) => {
      const spec = getDockingSpec(sim.level);
      const cx = w * 0.5;
      const cy = h * 0.41;
      const minDim = Math.min(w, h);

      const approachZoom = 1.0 + sim.m1Approach * 0.24 + sim.lockProgress * 0.14;
      const bgTargetX = cx - sim.crosshairX * 1.15;
      const bgTargetY = cy - sim.crosshairY * 1.15;
      const rpmTilt = (spec.targetRpm - sim.rangerRpm) * 0.0045;
      const bgRot = sim.horizonRoll + rpmTilt;

      let drewImg = false;
      const gAsset = gargantuaAssetRef.current;
      if (gAsset.ready && gAsset.img && gAsset.img.naturalWidth > 0 && gAsset.img.naturalHeight > 0) {
        const iw = gAsset.img.naturalWidth;
        const ih = gAsset.img.naturalHeight;
        const minHalfSpan = Math.hypot(w * 0.5, h * 0.5) + 110;
        const safeScale =
          Math.max(
            minHalfSpan / (Math.min(GARGANTUA_BH_NORM_X, 1 - GARGANTUA_BH_NORM_X) * iw),
            minHalfSpan / (Math.min(GARGANTUA_BH_NORM_Y, 1 - GARGANTUA_BH_NORM_Y) * ih),
          ) * approachZoom;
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
          minDim * 0.125 * approachZoom,
          sim.time,
          bgRot,
        );
      }

      drawDynamicPhotonRing(
        ctx,
        motesRef.current,
        bgTargetX,
        bgTargetY,
        minDim * 0.125 * approachZoom,
        sim.time,
        bgRot - 0.18,
        true,
      );

      // Forward-flight 3D depth starstreaks radiating outward from center
      const warpSpeed = sim.phase === 'playing' ? 0.52 + sim.lockProgress * 0.55 : 0.22;
      drawForwardStarstreaks(ctx, starsRef.current, cx, cy, w, h, bgRot, warpSpeed, dt);

      const vig = ctx.createRadialGradient(cx, cy, minDim * 0.16, cx, cy, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(11, 18, 32, 0.06)');
      vig.addColorStop(1, 'rgba(6, 10, 20, 0.58)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // Subtle holographic 3D perspective approach corridor rings
      const ex = cx - sim.crosshairX * 0.18;
      const ey = cy - sim.crosshairY * 0.18;
      for (let rIdx = 0; rIdx < 3; rIdx += 1) {
        const phase = (sim.time * 0.65 + rIdx / 3) % 1;
        const corrR = lerp(minDim * 0.08, minDim * 0.42, phase);
        ctx.strokeStyle = `rgba(0, 230, 255, ${(1 - phase) * 0.16})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(lerp(ex, cx, phase), lerp(ey, cy, phase), corrR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Endurance station dynamically growing as Ranger closes distance
      const ringR = minDim * (0.23 + sim.m1Approach * 0.075 + sim.lockProgress * 0.05);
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
      const rpmOk = Math.abs(spec.targetRpm - sim.rangerRpm) <= spec.rpmTol;
      const reticleColor =
        sim.lockProgress >= 0.72
          ? '#10B981'
          : rpmOk && dist <= spec.distTol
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

      // Realistic 3D spacecraft cockpit frame, glass reflections, instruments & RCS lights
      drawRangerCockpit3D(ctx, w, h, sim, spec.targetRpm, bgRot, joy);
    };

    const renderMiller = (ctx: CanvasRenderingContext2D, sim: SimState, w: number, h: number) => {
      const spec = getMillerSpec(sim.level);
      const altitude = clamp(sim.m2Progress / 100, 0, 1);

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

      if (altitude > 0.12 && altitude < 0.85) {
        const windAlpha = Math.sin(clamp((altitude - 0.12) / 0.73, 0, 1) * Math.PI) * 0.3;
        ctx.strokeStyle = `rgba(186, 230, 253, ${windAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 12; i += 1) {
          const wxLine = (i * 79 + sim.time * 16) % w;
          const wyLine = ((i * 63 + sim.time * (140 + (i % 3) * 45)) % (h + 40)) - 20;
          ctx.beginPath();
          ctx.moveTo(wxLine, wyLine);
          ctx.lineTo(wxLine - 18, wyLine + 24);
          ctx.stroke();
        }
      }

      const haze = ctx.createLinearGradient(0, 0, w, 0);
      haze.addColorStop(0, 'rgba(11, 18, 32, 0.12)');
      haze.addColorStop(1, 'rgba(11, 18, 32, 0.3)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, w, h);

      // Orbital Endurance emerging top-right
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

      // Multi-layer 3D animated tidal wave behind Ranger + ocean reflections
      drawMillerAnimatedTidalWave(
        ctx,
        w,
        h,
        sim.m2WaveX,
        altitude,
        spec.waveHeightFactor,
        sim.time,
      );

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

      // Volumetric steam & plasma vapor trail behind Ranger engines
      for (let i = 0; i < sim.m2Vapor.length; i += 1) {
        const v = sim.m2Vapor[i];
        if (!v) continue;
        const a = clamp(v.life / v.maxLife, 0, 1) * 0.48;
        const vg = ctx.createRadialGradient(v.x, v.y, 1, v.x, v.y, v.radius);
        if (v.tint === 'plasma') {
          vg.addColorStop(0, `rgba(186, 230, 253, ${a})`);
          vg.addColorStop(0.5, `rgba(0, 230, 255, ${a * 0.5})`);
          vg.addColorStop(1, 'rgba(0, 230, 255, 0)');
        } else {
          vg.addColorStop(0, `rgba(241, 245, 249, ${a})`);
          vg.addColorStop(0.55, `rgba(148, 163, 184, ${a * 0.45})`);
          vg.addColorStop(1, 'rgba(148, 163, 184, 0)');
        }
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(v.x, v.y, v.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      const pitch = clamp(sim.m2Vy * 0.0028, -0.52, 0.45);
      const flash = sim.m2Invuln > 0 && Math.floor(sim.time * 16) % 2 === 0;
      drawRangerFlightSprite(
        ctx,
        sim.m2X,
        sim.m2Y,
        pitch,
        1.08,
        joypadRef.current.actionA,
        sim.m2Staged,
        flash,
        sim.time,
      );

      if (sim.m2GraceTimer > 0 && sim.phase === 'playing') {
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F6E29C';
        ctx.fillText(`LV ${sim.level}/3 · ONDA ${spec.waveHeightLabel} · TIENI A: BURN!`, sim.m2X, sim.m2Y - 26);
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
      const turretNorm = clamp(
        (sim.m3TurretAngle + Math.PI * 0.5) / (Math.PI * 0.5 - 0.22),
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

      ctx.fillStyle = `rgba(11, 18, 32, ${clamp(0.28 - sim.m3SkyFlash * 0.18, 0.08, 0.28)})`;
      ctx.fillRect(0, 0, w, h);

      if (sim.m3SkyFlash > 0.02) {
        const flashGrad = ctx.createLinearGradient(0, 0, 0, h * 0.48);
        flashGrad.addColorStop(0, `rgba(0, 230, 255, ${(sim.m3SkyFlash * 0.32).toFixed(2)})`);
        flashGrad.addColorStop(1, 'rgba(0, 230, 255, 0)');
        ctx.fillStyle = flashGrad;
        ctx.fillRect(0, 0, w, h * 0.48);
      }

      // Upper "solid ice cloud bank" shelf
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

      ctx.strokeStyle = sim.m3SkyFlash > 0.2 ? '#00E6FF' : 'rgba(125, 211, 252, 0.42)';
      ctx.lineWidth = sim.m3SkyFlash > 0.2 ? 2.2 : 1.3;
      ctx.beginPath();
      for (let sx = -16; sx <= w + 16; sx += 28) {
        const ridge = 24 + Math.sin((sx - cloudShift) * 0.045 + sim.time * 0.4) * 6;
        if (sx === -16) ctx.moveTo(sx, ridge);
        else ctx.lineTo(sx, ridge);
      }
      ctx.stroke();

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

      // Falling snow speckles
      ctx.fillStyle = 'rgba(226, 232, 240, 0.44)';
      for (let i = 0; i < 36; i += 1) {
        const sx = ((i * 73 + sim.time * (18 + (i % 4) * 8) + parallaxX * 1.45) % w + w) % w;
        const sy = (i * 59 + sim.time * (48 + (i % 3) * 14)) % (h - 32);
        ctx.fillRect(sx, sy, 1.8, 1.8);
      }

      // Multi-layer Optical Laser Bolts
      for (let i = 0; i < sim.m3Bolts.length; i += 1) {
        const b = sim.m3Bolts[i];
        if (!b) continue;
        const dx = b.x - b.prevX;
        const dy = b.y - b.prevY;
        const len = Math.max(1, Math.hypot(dx, dy));
        const tailX = b.prevX - (dx / len) * 14;
        const tailY = b.prevY - (dy / len) * 14;

        // Layer 1: Soft outer bloom aura
        ctx.strokeStyle = b.overdrive ? 'rgba(212, 175, 55, 0.42)' : 'rgba(0, 230, 255, 0.36)';
        ctx.lineWidth = b.overdrive ? 10 : 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Layer 2: Saturated plasma body
        ctx.strokeStyle = b.overdrive ? '#F6E29C' : '#00E6FF';
        ctx.lineWidth = b.overdrive ? 4.4 : 3.4;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Layer 3: White-hot optical laser core
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(b.prevX, b.prevY);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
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

      // Exploding 3D Ice Crystal Shards
      for (let i = 0; i < sim.m3IceShards.length; i += 1) {
        const shard = sim.m3IceShards[i];
        if (!shard) continue;
        ctx.save();
        ctx.globalAlpha = clamp(shard.life / shard.maxLife, 0, 1);
        ctx.translate(shard.x, shard.y);
        ctx.rotate(shard.rot);
        ctx.fillStyle = shard.tint;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let p = 0; p < shard.poly.length; p += 1) {
          const pt = shard.poly[p];
          if (!pt) continue;
          if (p === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      // Grounded Horizontal Ranger with Landing Gear + Dorsal Upward-Rotating Turret + Muzzle Flash
      drawGroundedRangerWithTurret(
        ctx,
        w,
        h,
        sim.m3TurretAngle,
        sim.m3OverdriveTimer > 0,
        sim.m3MuzzleFlash,
        sim.m3Hull,
        sim.m3Invuln > 0 && Math.floor(sim.time * 16) % 2 === 0,
        sim.time,
      );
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

      drawSpaceStarfield(ctx, starsRef.current, w, h, sim.time, 0);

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

      drawDynamicPhotonRing(
        ctx,
        motesRef.current,
        geo.bhX,
        geo.bhY,
        geo.horizonR,
        sim.time,
        -0.11,
        true,
      );

      // Event horizon danger boundary aligned to gargantua_bg.jpg shadow
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.46)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(geo.bhX, geo.bhY, geo.horizonR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const spec = getHoleSpec(sim.level);
      const lx = geo.bhX + spec.launchDx * geo.unit;
      const ly = geo.bhY + spec.launchDy * geo.unit;

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.62)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(lx, ly, 13, 0, Math.PI * 2);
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
        for (let i = 0; i < spec.previewSteps; i += 1) {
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

      // Detailed Holographic Scientific Buoys
      for (let i = 0; i < sim.m4Buoys.length; i += 1) {
        const buoy = sim.m4Buoys[i];
        if (!buoy) continue;
        const bx = geo.bhX + buoy.rx * geo.unit;
        const by = geo.bhY + buoy.ry * geo.unit;
        drawHolographicBuoy(ctx, bx, by, buoy, i, sim.time);
      }

      // Luminous Relativistic Probe Trail (Doppler gold -> cyan blueshift near horizon)
      if (sim.m4Trail.length > 1) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 1; i < sim.m4Trail.length; i += 1) {
          const prev = sim.m4Trail[i - 1];
          const curr = sim.m4Trail[i];
          if (!prev || !curr) continue;
          const progress = i / sim.m4Trail.length;
          const rDist = Math.hypot(curr.x - geo.bhX, curr.y - geo.bhY);
          const nearBh = rDist < geo.horizonR * 2.3;

          // Outer glow bloom
          ctx.strokeStyle = nearBh
            ? `rgba(0, 230, 255, ${(progress * 0.35).toFixed(2)})`
            : `rgba(212, 175, 55, ${(progress * 0.32).toFixed(2)})`;
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();

          // Bright plasma core ribbon
          ctx.strokeStyle = nearBh
            ? `rgba(186, 230, 253, ${(progress * 0.92).toFixed(2)})`
            : `rgba(246, 226, 156, ${(progress * 0.88).toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Realistic 3D Scientific Deep-Space Probe with Champagne-Gold Solar Wings & Dish
      const px = sim.m4SubState === 'aiming' ? lx : sim.m4ProbeX;
      const py = sim.m4SubState === 'aiming' ? ly : sim.m4ProbeY;
      const probeAng =
        sim.m4SubState === 'aiming'
          ? (sim.m4AngleDeg * Math.PI) / 180
          : Math.atan2(sim.m4ProbeVy, sim.m4ProbeVx);
      drawDeepSpaceProbe(ctx, px, py, probeAng, sim.m4SubState === 'flying', sim.time);

      // Orbit title pill
      ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(10, 10, 186, 22, 8);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 9.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#F6E29C';
      ctx.fillText(`ORBITA ${sim.level}/3 · ${spec.name}`, 18, 24);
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
            renderDocking(ctx, sim, joy, stageW, stageH, dt);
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
  const activeLevelInfo = getLevelDescription(missionId, hud.level);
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
          aria-label="Riavvia briefing missione"
          onClick={() => resetMission(missionId, hud.level, 'briefing')}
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

      {/* Unified Tactical Frame: Top HUD with LV X/3 Badge + Cinematographic Viewport */}
      <div
        style={{
          borderRadius: 16,
          border: '1px solid rgba(212, 175, 55, 0.36)',
          background: '#0B1220',
          overflow: 'hidden',
          boxShadow: '0 14px 34px rgba(2, 6, 16, 0.55)',
        }}
      >
        {/* Compact HUD: LV X/3 Badge + 3 Metrics + Status Pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            padding: '7px 9px',
            background:
              'linear-gradient(180deg, rgba(23, 36, 52, 0.96), rgba(11, 18, 32, 0.98))',
            borderBottom: '1px solid rgba(212, 175, 55, 0.22)',
            minWidth: 0,
          }}
        >
          <span
            className="mono"
            style={{
              flexShrink: 0,
              padding: '2px 7px',
              borderRadius: 999,
              border: '1px solid rgba(212, 175, 55, 0.6)',
              background: 'rgba(212, 175, 55, 0.14)',
              color: '#F6E29C',
              fontSize: '0.62rem',
              fontWeight: 800,
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
            }}
          >
            {hud.levelBadge}
          </span>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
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
                    fontSize: '0.57rem',
                    color: '#94A3B8',
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '0.015em',
                  }}
                >
                  {metric.label}
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: '0.72rem',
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
              padding: '3px 7px',
              borderRadius: 999,
              border: `1px solid ${pillStyle.border}`,
              background: pillStyle.bg,
              color: pillStyle.text,
              boxShadow: pillStyle.glow,
              fontSize: '0.61rem',
              fontWeight: 800,
              letterSpacing: '0.02em',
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
            height: 'clamp(296px, 43dvh, 355px)',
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
                    <span>{`${hud.levelBadge} · ${activeLevelInfo.levelLabel}`}</span>
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    fontSize: '0.75rem',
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
                  {activeLevelInfo.joke}
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%', minHeight: 44, fontSize: '0.86rem' }}
                  onClick={startMission}
                >
                  <Play size={15} fill="currentColor" />
                  <span>AVVIA MISSIONE ({hud.levelBadge})</span>
                </button>
              </div>
            </div>
          )}

          {/* Level Completion / Mission Victory / Defeat Debrief Overlay */}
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
                  maxWidth: 344,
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
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    {hud.phase === 'won' ? (
                      <CheckCircle2 size={18} color="#10B981" style={{ flexShrink: 0 }} />
                    ) : (
                      <AlertTriangle size={18} color="#EF4444" style={{ flexShrink: 0 }} />
                    )}
                    <strong
                      style={{
                        fontSize: '0.86rem',
                        color: hud.phase === 'won' ? '#A7F3D0' : '#FECACA',
                        lineHeight: 1.2,
                      }}
                    >
                      {hud.outcomeTitle}
                    </strong>
                  </div>
                  <span
                    className="mono"
                    style={{
                      flexShrink: 0,
                      padding: '2px 6px',
                      borderRadius: 999,
                      border: '1px solid rgba(212, 175, 55, 0.5)',
                      background: 'rgba(212, 175, 55, 0.14)',
                      color: '#F6E29C',
                      fontSize: '0.62rem',
                      fontWeight: 700,
                    }}
                  >
                    {hud.levelBadge}
                  </span>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.76rem',
                    lineHeight: 1.42,
                    color: '#E2E8F0',
                  }}
                >
                  {hud.outcomeBody}
                </p>

                {hud.phase === 'won' && hud.level < 3 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ width: '100%', minHeight: 44, padding: '8px 12px', fontSize: '0.84rem' }}
                      onClick={advanceLevel}
                    >
                      <span>Livello Successivo (LV {hud.level + 1}/3)</span>
                      <ChevronRight size={15} />
                    </button>
                    <div style={{ display: 'flex', gap: 7 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ flex: 1, minHeight: 44, padding: '8px 10px', fontSize: '0.78rem' }}
                        onClick={() => resetMission(missionId, hud.level, 'playing')}
                      >
                        <RotateCcw size={13} />
                        <span>Riprova</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ flex: 1, minHeight: 44, padding: '8px 10px', fontSize: '0.78rem' }}
                        onClick={advanceMission}
                      >
                        <span>Cambia Missione</span>
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1, minHeight: 44, padding: '8px 10px', fontSize: '0.82rem' }}
                      onClick={() => resetMission(missionId, hud.level, 'playing')}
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
                )}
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
