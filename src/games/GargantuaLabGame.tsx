import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

type LabMode = 'cases' | 'sandbox';
type SensorMode = 'cinema' | 'telemetry';

interface CaseParams {
  // Case 1: Miller Time Dilation & Delta-V
  c1Spin: number;
  c1OrbitRs: number;
  c1Stages: number;
  // Case 2: Miller Wave & Roche
  c2RocheMult: number;
  c2OceanDepth: number;
  // Case 3: Mann Ice Clouds
  c3AtmDensity: number;
  c3CloudDensity: number;
  // Case 4: Endurance 67 RPM Docking
  c4Rpm: number;
  c4MisalignCm: number;
  c4RcsPct: number;
  // Case 5: Gargantua X-Rays & Blueshift
  c5DiskTempK: number;
  c5Blueshift: number;
  c5ShieldPct: number;
  // Case 6: Gravity Wheel & Coriolis
  c6RadiusM: number;
  c6Rpm: number;
  // Case 7: Sound & Laser in Vacuum
  c7PressureKpa: number;
  c7DustPct: number;
  c7Sensor: SensorMode;
  // Case 8: 0.2c Travel & Dust
  c8Beta: number;
  c8ShieldPct: number;
  c8DeflectPct: number;
}

interface TelemetryMetric {
  label: string;
  value: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
}

interface CaseEvaluation {
  bsPercent: number;
  isPeerReviewed: boolean;
  statusHeadline: string;
  metrics: TelemetryMetric[];
  verdictTitle: string;
  verdictBody: string;
}

interface CaseDefinition {
  id: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  isInterstellar: boolean;
  hasBlackHole: boolean;
  verdictBody: string;
}

interface Star {
  nx: number;
  ny: number;
  size: number;
  alpha: number;
  tint: string;
  layer: number;
}

interface DiskParticle {
  radiusFactor: number;
  angle: number;
  speed: number;
  size: number;
  layer: number;
  brightness: number;
}

interface CloudBlock {
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  phase: number;
}

interface DustStreak {
  x: number;
  y: number;
  speed: number;
  size: number;
  deflected: boolean;
  flash: number;
}

interface Probe {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Array<{ x: number; y: number }>;
  color: string;
  totalAngle: number;
  prevAngle: number;
  orbits: number;
  status: 'orbiting' | 'captured' | 'escaped';
}

interface DragLaunch {
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

const DEFAULT_PARAMS: CaseParams = {
  c1Spin: 0.9999,
  c1OrbitRs: 1.35,
  c1Stages: 1,
  c2RocheMult: 0.92,
  c2OceanDepth: 2,
  c3AtmDensity: 1.5,
  c3CloudDensity: 917,
  c4Rpm: 67,
  c4MisalignCm: 28,
  c4RcsPct: 45,
  c5DiskTempK: 52000,
  c5Blueshift: 3.4,
  c5ShieldPct: 12,
  c6RadiusM: 25,
  c6Rpm: 5.5,
  c7PressureKpa: 0,
  c7DustPct: 0,
  c7Sensor: 'cinema',
  c8Beta: 0.2,
  c8ShieldPct: 15,
  c8DeflectPct: 10,
};

const CASES: readonly CaseDefinition[] = [
  {
    id: 1,
    shortTitle: 'Miller Δv',
    title: 'Miller: Dilatazione & Δv',
    subtitle: 'Orbita estrema di Kerr e fuga SSTO con il Ranger',
    isInterstellar: true,
    hasBlackHole: true,
    verdictBody:
      'Nel film il Ranger decolla da un pianeta con 1.3g immerso in un pozzo gravitazionale da 61.320x come fosse un taxi a Fiumicino. Con stadi multipli e orbita esterna salvi i conti... anche se Cooper perderebbe la scena strappalacrime.',
  },
  {
    id: 2,
    shortTitle: 'Onda & Roche',
    title: 'Miller: Onda 1km & Roche',
    subtitle: 'Disgregazione mareale vs onda oceanica da un chilometro',
    isInterstellar: true,
    hasBlackHole: true,
    verdictBody:
      'Un muro d’acqua alto 1.200 metri che scorre compatto su un oceano profondo fino alle ginocchia è puro cinema: in fisica frangerebbe all’istante o il pianeta verrebbe macinato dal limite di Roche.',
  },
  {
    id: 3,
    shortTitle: 'Nuvole Mann',
    title: 'Mann: Nuvole di Ghiaccio',
    subtitle: 'Principio di Archimede tra ghiaccio solido e gas atmosferico',
    isInterstellar: true,
    hasBlackHole: false,
    verdictBody:
      'Ghiaccio d’acqua (917 kg/m³) sospeso come panna montata in atmosfera rarefatta? Nemmeno Nolan può sospendere Archimede: servono aerogel di ghiaccio ultra-poroso e un’atmosfera densa quasi come CO₂ supercritica.',
  },
  {
    id: 4,
    shortTitle: 'Docking 67 RPM',
    title: 'Endurance: Docking 67 RPM',
    subtitle: 'Accelerazione centrifuga sui moduli esterni e aggancio assiale',
    isInterstellar: true,
    hasBlackHole: false,
    verdictBody:
      '“It’s necessary!” — peccato che a 67 RPM su raggio 32 m si generino oltre 160 g: invece di riagganciarsi eroicamente, l’Endurance diventerebbe una centrifuga per frullato di astronauti.',
  },
  {
    id: 5,
    shortTitle: 'Raggi X',
    title: 'Gargantua: Raggi X & Blueshift',
    subtitle: 'Spettro del disco di accrescimento, effetto Doppler e dose letale',
    isInterstellar: true,
    hasBlackHole: true,
    verdictBody:
      'Kip Thorne ha convinto Nolan a tenere un disco “anemico” e tiepido color arancio: un vero nucleo galattico attivo ti avrebbe sterilizzato in raggi X blueshiftati prima ancora dei titoli di testa.',
  },
  {
    id: 6,
    shortTitle: 'Ruota Coriolis',
    title: 'Ruota Gravità & Coriolis',
    subtitle: 'Compromesso tra raggio anello, g artificiale e nausea vestibolare',
    isInterstellar: false,
    hasBlackHole: false,
    verdictBody:
      'Le astronavi compatte dei film girano a 6 RPM come lavatrici: al primo passo verso destra il tuo orecchio interno ti spedisce contro la paratia. Con un grande anello lento vinci tu — e l’equilibrio.',
  },
  {
    id: 7,
    shortTitle: 'Vuoto & Laser',
    title: 'Suoni & Laser nel Vuoto',
    subtitle: 'Propagazione acustica e visibilità laterale dei fasci coerenti',
    isInterstellar: false,
    hasBlackHole: false,
    verdictBody:
      'Nello spazio nessuno può sentirti urlare — e nemmeno vedere il laser passare di fianco! Senza aria né pulviscolo, niente “pew pew” e niente raggi verdi: solo telemetria IR sul casco.',
  },
  {
    id: 8,
    shortTitle: 'Viaggio 0.2c',
    title: 'Viaggio 0.2c & Polvere',
    subtitle: 'Energia cinetica relativistica di 1 mg di polvere interstellare',
    isInterstellar: false,
    hasBlackHole: false,
    verdictBody:
      'A 0.2c un singolo milligrammo di polvere colpisce come mezza tonnellata di tritolo. Andare a tutta birra con il parabrezza di vetro funziona solo nei trailer: qui servono scudo di ghiaccio e deflettore magnetico.',
  },
];

const SANDBOX_GM = 1_450_000;
const HORIZON_RADIUS_PX = 28;
const PROBE_COLORS = ['#22d3ee', '#fbbf24', '#a78bfa', '#34d399', '#fb7185'] as const;
const C_KM_S = 299_792.458;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createStarfield(count: number): Star[] {
  const tints = ['#e2e8f0', '#bae6fd', '#fde68a', '#cbd5e1', '#93c5fd'];
  const stars: Star[] = [];
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i += 1) {
    const layer = i % 3;
    stars.push({
      nx: rand(),
      ny: rand(),
      size: 0.6 + rand() * (layer === 2 ? 1.8 : 1.1),
      alpha: 0.28 + rand() * 0.68,
      tint: tints[Math.floor(rand() * tints.length)] ?? '#e2e8f0',
      layer,
    });
  }
  return stars;
}

function createDiskParticles(count: number): DiskParticle[] {
  const particles: DiskParticle[] = [];
  let seed = 9001;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i += 1) {
    const rFactor = 1.48 + Math.pow(rand(), 1.35) * 2.55;
    particles.push({
      radiusFactor: rFactor,
      angle: rand() * Math.PI * 2,
      speed: 0.9 / Math.pow(rFactor, 1.35),
      size: 0.9 + rand() * 1.9,
      layer: i % 3,
      brightness: 0.45 + rand() * 0.55,
    });
  }
  return particles;
}

function createCloudBlocks(): CloudBlock[] {
  return [
    { x: 0.2, y: 0.34, vy: 0, w: 54, h: 24, phase: 0.2 },
    { x: 0.48, y: 0.42, vy: 0, w: 68, h: 28, phase: 1.7 },
    { x: 0.76, y: 0.3, vy: 0, w: 48, h: 22, phase: 3.1 },
  ];
}

function createDustStreaks(count: number): DustStreak[] {
  const streaks: DustStreak[] = [];
  let seed = 4242;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i += 1) {
    streaks.push({
      x: rand(),
      y: 0.1 + rand() * 0.8,
      speed: 0.7 + rand() * 0.8,
      size: 1 + rand() * 1.8,
      deflected: false,
      flash: 0,
    });
  }
  return streaks;
}

function evaluateCase(caseId: number, p: CaseParams): CaseEvaluation {
  const def = CASES.find((c) => c.id === caseId) ?? CASES[0];

  switch (caseId) {
    case 1: {
      // Kerr ISCO in r_s units (r_s = 2M)
      const a = clamp(p.c1Spin, 0.5, 0.9999);
      const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
      const z2 = Math.sqrt(3 * a * a + z1 * z1);
      const rIscoM = 3 + z2 - Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
      const rIscoRs = rIscoM / 2;
      const rM = 2 * p.c1OrbitRs;
      const denom = rM ** 3 - 3 * rM ** 2 + 2 * a * rM ** 1.5;
      const timeDilation = denom > 0.05 ? (rM ** 1.5 + a) / Math.sqrt(denom) : 25;
      // Relativistic gravitational well escape + orbital Δv proxy (km/s)
      const dvRequired = Math.round(
        (C_KM_S * (Math.SQRT2 - 1)) / Math.sqrt(Math.max(0.25, 2 * p.c1OrbitRs - 1)) * 0.34,
      );
      const stageDeltaVMap: Record<number, number> = {
        1: 18_500,
        2: 42_000,
        3: 82_000,
        4: 118_000,
      };
      const slingshotFactor = 0.75 + a * 0.45;
      const dvAvailable = Math.round((stageDeltaVMap[p.c1Stages] ?? 18_500) * slingshotFactor);
      const dvRatio = dvAvailable / Math.max(1, dvRequired);
      const isOutsideIsco = p.c1OrbitRs >= Math.max(rIscoRs * 1.25, 1.5);

      let bs = 0;
      if (dvRatio < 1) {
        bs += clamp((1 - dvRatio) * 85, 0, 72);
      }
      if (p.c1Stages < 3) {
        bs += (3 - p.c1Stages) * 14;
      }
      if (!isOutsideIsco || p.c1OrbitRs < 5.0) {
        bs += clamp((5.0 - p.c1OrbitRs) * 14, 0, 42);
      }
      if (p.c1Spin < 0.85) {
        bs += (0.85 - p.c1Spin) * 40;
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline: isPeerReviewed
          ? 'Margine Δv positivo: fuga dall’orbita di Kerr fisicamente plausibile'
          : dvRatio < 1
            ? 'Δv insufficiente: il Ranger resta intrappolato nel pozzo gravitazionale'
            : 'Orbita troppo profonda o stadi insufficienti per il rientro',
        metrics: [
          {
            label: 'Dilatazione dt/dτ',
            value: `${timeDilation.toFixed(2)}×`,
            tone: p.c1OrbitRs >= 5 ? 'good' : 'warn',
          },
          {
            label: 'ISCO Kerr',
            value: `${rIscoRs.toFixed(2)} r_s`,
            tone: p.c1OrbitRs > rIscoRs ? 'good' : 'bad',
          },
          {
            label: 'Δv Richiesto',
            value: `${(dvRequired / 1000).toFixed(1)} Mm/s`,
            tone: dvRatio >= 1 ? 'good' : 'bad',
          },
          {
            label: 'Δv Disponibile',
            value: `${(dvAvailable / 1000).toFixed(1)} Mm/s`,
            tone: dvRatio >= 1 ? 'good' : 'bad',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }

    case 2: {
      const d = p.c2RocheMult;
      const depth = p.c2OceanDepth;
      // Tidal wave amplitude scales as 1/d^3 around ~180m at d=1.0
      const tidalWaveM = Math.round(180 / Math.pow(d, 3));
      const breakingMaxM = Math.round(depth * 0.78);
      const isIntact = d >= 1.25;
      const waveCoherent = tidalWaveM <= breakingMaxM;

      let bs = 0;
      if (!isIntact) {
        bs += clamp((1.25 - d) * 145, 0, 75);
      }
      if (!waveCoherent) {
        const deficit = (tidalWaveM - breakingMaxM) / Math.max(1, tidalWaveM);
        bs += clamp(deficit * 68, 0, 58);
      }
      if (depth < 120) {
        bs += clamp((120 - depth) * 0.25, 0, 28);
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline:
          d < 1.0
            ? 'Sotto il limite di Roche: il pianeta Miller si disgrega in anelli mareali!'
            : !waveCoherent
              ? 'Onda mareale superiore al limite di frangimento (0.78 × profondità)'
              : isPeerReviewed
                ? 'Orbita sicura e bacino oceanico coerente con l’onda mareale'
                : 'Margine mareale ancora stretto: allontana l’orbita o aumenta i fondali',
        metrics: [
          {
            label: 'Distanza Roche',
            value: `${d.toFixed(2)}× r_R`,
            tone: isIntact ? 'good' : d >= 1.0 ? 'warn' : 'bad',
          },
          {
            label: 'Stato Crosta',
            value: d < 1.0 ? 'Disgregato' : !isIntact ? 'Stress critico' : 'Integro',
            tone: isIntact ? 'good' : 'bad',
          },
          {
            label: 'Onda Mareale',
            value: `${tidalWaveM} m`,
            tone: waveCoherent ? 'good' : 'warn',
          },
          {
            label: 'Limite Frang.',
            value: `${breakingMaxM} m`,
            tone: waveCoherent ? 'good' : 'bad',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }

    case 3: {
      const gMann = 7.85; // 0.8 g
      const rhoAtm = p.c3AtmDensity;
      const rhoCloud = p.c3CloudDensity;
      const netAccel = gMann * ((rhoAtm - rhoCloud) / rhoCloud);
      const floats = rhoCloud <= rhoAtm;
      const ratio = rhoCloud / Math.max(0.1, rhoAtm);

      let bs = 0;
      if (!floats) {
        bs = clamp(Math.log10(ratio) * 42 + 18, 15, 100);
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline: floats
          ? 'Spinta di Archimede positiva: le formazioni restano sospese!'
          : 'ρ_cloud > ρ_atm: i blocchi di ghiaccio precipitano come macigni',
        metrics: [
          {
            label: 'ρ Atmosfera',
            value: `${rhoAtm.toFixed(1)} kg/m³`,
            tone: 'neutral',
          },
          {
            label: 'ρ Nuvola',
            value: `${rhoCloud.toFixed(0)} kg/m³`,
            tone: floats ? 'good' : 'bad',
          },
          {
            label: 'Accel. Netta',
            value: `${netAccel >= 0 ? '+' : ''}${netAccel.toFixed(2)} m/s²`,
            tone: floats ? 'good' : 'bad',
          },
          {
            label: 'Bilancio',
            value: floats ? 'Galleggia ✓' : 'Precipita ✗',
            tone: floats ? 'good' : 'bad',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }

    case 4: {
      const r = 32;
      const omega = (2 * Math.PI * p.c4Rpm) / 60;
      const gOuter = (omega * omega * r) / 9.80665;
      const torqueReqPct = Math.round(clamp((p.c4Rpm / 68) * 70 + (p.c4MisalignCm / 60) * 45, 5, 120));
      const rcsMargin = p.c4RcsPct - torqueReqPct;

      let bs = 0;
      if (gOuter > 4.5) {
        bs += clamp((gOuter - 4.5) * 3.8, 0, 72);
      }
      if (p.c4MisalignCm > 5) {
        bs += clamp((p.c4MisalignCm - 5) * 1.1, 0, 28);
      }
      if (rcsMargin < 0) {
        bs += clamp(Math.abs(rcsMargin) * 0.9, 0, 28);
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline: isPeerReviewed
          ? 'Docking assiale controllato: equipaggio e giunti entro i limiti strutturali'
          : gOuter > 12
            ? `Sovraccarico letale (${gOuter.toFixed(1)} g): cedimento strutturale sui moduli!`
            : 'Disallineamento o coppia RCS non ancora calibrati per aggancio pulito',
        metrics: [
          {
            label: 'Centrifuga (32m)',
            value: `${gOuter.toFixed(1)} g`,
            tone: gOuter <= 4.5 ? 'good' : gOuter <= 12 ? 'warn' : 'bad',
          },
          {
            label: 'ω Angolare',
            value: `${omega.toFixed(2)} rad/s`,
            tone: 'neutral',
          },
          {
            label: 'Offset Assiale',
            value: `${p.c4MisalignCm} cm`,
            tone: p.c4MisalignCm <= 5 ? 'good' : 'warn',
          },
          {
            label: 'Coppia RCS',
            value: `${p.c4RcsPct}% / ${torqueReqPct}%`,
            tone: rcsMargin >= 0 ? 'good' : 'bad',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }

    case 5: {
      const tObs = p.c5DiskTempK * p.c5Blueshift;
      const wienNm = 2_897_771 / tObs;
      // Reference solar-like habitable ceiling ~12,000 K observed before heavy shielding
      const fluxRatio = Math.pow(tObs / 6500, 4);
      const shieldFactor = Math.pow(1 - p.c5ShieldPct / 100, 2.6);
      const doseSvH = fluxRatio * 0.045 * shieldFactor;

      let bs = 0;
      if (doseSvH > 0.05) {
        bs += clamp(Math.log10(doseSvH / 0.05) * 32 + 18, 12, 85);
      }
      if (wienNm < 120) {
        bs += clamp((120 - wienNm) * 0.35, 0, 25);
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      const spectrumLabel =
        wienNm < 10 ? 'Raggi X Duri' : wienNm < 120 ? 'UV Estremo' : wienNm < 400 ? 'UV / Blu' : 'Visibile / IR';

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline: isPeerReviewed
          ? 'Disco temperato + schermatura magnetica: dose compatibile con equipaggio'
          : `Emissione in ${spectrumLabel}: dose radiativa letale (${doseSvH.toFixed(2)} Sv/h)`,
        metrics: [
          {
            label: 'T Osservata',
            value: `${Math.round(tObs).toLocaleString('it-IT')} K`,
            tone: tObs <= 15000 ? 'good' : tObs <= 40000 ? 'warn' : 'bad',
          },
          {
            label: 'Picco Wien',
            value: `${wienNm.toFixed(0)} nm`,
            tone: wienNm >= 250 ? 'good' : wienNm >= 80 ? 'warn' : 'bad',
          },
          {
            label: 'Banda',
            value: spectrumLabel,
            tone: wienNm >= 250 ? 'good' : 'bad',
          },
          {
            label: 'Dose Stimata',
            value: doseSvH >= 100 ? `${Math.round(doseSvH)} Sv/h` : `${doseSvH.toFixed(2)} Sv/h`,
            tone: doseSvH <= 0.05 ? 'good' : doseSvH <= 0.5 ? 'warn' : 'bad',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }

    case 6: {
      const omega = (2 * Math.PI * p.c6Rpm) / 60;
      const gEff = (omega * omega * p.c6RadiusM) / 9.80665;
      const vWalk = 1.5;
      const aCor = 2 * omega * vWalk;
      const corRatioPct = Math.round((aCor / Math.max(0.1, gEff * 9.80665)) * 100);

      let bs = 0;
      if (gEff < 0.75) {
        bs += clamp((0.75 - gEff) * 90, 0, 55);
      } else if (gEff > 1.05) {
        bs += clamp((gEff - 1.05) * 65, 0, 60);
      }
      if (p.c6Rpm > 2.2) {
        bs += clamp((p.c6Rpm - 2.2) * 18, 0, 65);
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline: isPeerReviewed
          ? 'Anello O’Neill calibrato: gravità terrestre confortevole senza chinetosi'
          : p.c6Rpm > 2.2
            ? 'RPM troppo elevato: effetto Coriolis severo sull’orecchio interno'
            : 'Gravità centrifuga fuori dalla fascia target (0.75–1.05 g)',
        metrics: [
          {
            label: 'Gravità g_eff',
            value: `${gEff.toFixed(2)} g`,
            tone: gEff >= 0.75 && gEff <= 1.05 ? 'good' : 'warn',
          },
          {
            label: 'Rotazione',
            value: `${p.c6Rpm.toFixed(1)} RPM`,
            tone: p.c6Rpm <= 2.2 ? 'good' : 'bad',
          },
          {
            label: 'Defless. Coriolis',
            value: `${corRatioPct}%`,
            tone: p.c6Rpm <= 2.2 ? 'good' : 'bad',
          },
          {
            label: 'Vel. Tangenziale',
            value: `${(omega * p.c6RadiusM).toFixed(1)} m/s`,
            tone: 'neutral',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }

    case 7: {
      const hasMediumForSound = p.c7PressureKpa >= 15;
      const hasDustForBeam = p.c7DustPct >= 18;
      const isVacuum = p.c7PressureKpa <= 1 && p.c7DustPct <= 5;
      const acousticDb = p.c7PressureKpa <= 0.1 ? 0 : Math.round(45 + Math.log10(p.c7PressureKpa + 1) * 32);

      let bs = 0;
      if (p.c7Sensor === 'cinema') {
        if (!hasMediumForSound) {
          bs += clamp((15 - p.c7PressureKpa) * 3.5, 0, 52);
        }
        if (!hasDustForBeam) {
          bs += clamp((18 - p.c7DustPct) * 2.7, 0, 48);
        }
      } else {
        // Telemetry / IR mode correctly hides audio in vacuum and draws HUD vector lock
        bs = 0;
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline:
          p.c7Sensor === 'telemetry'
            ? 'Sensore IR/Telemetria attivo: silenzio nel vuoto e tracciamento digitale coerente'
            : isPeerReviewed
              ? 'Atmosfera e particolato presenti: onde sonore e scattering laser reali'
              : isVacuum
                ? 'Modalità Cinema nel vuoto: boom sonori e raggi visibili laterali impossibili!'
                : 'Mezzo ancora troppo tenue per sostenere sia boato che raggio visibile',
        metrics: [
          {
            label: 'Pressione',
            value: `${p.c7PressureKpa} kPa`,
            tone: p.c7Sensor === 'telemetry' || hasMediumForSound ? 'good' : 'bad',
          },
          {
            label: 'SPL Acustico',
            value: `${acousticDb} dB`,
            tone: acousticDb > 40 || p.c7Sensor === 'telemetry' ? 'good' : 'warn',
          },
          {
            label: 'Scattering Laser',
            value: p.c7Sensor === 'telemetry' ? 'HUD IR' : `${p.c7DustPct}%`,
            tone: p.c7Sensor === 'telemetry' || hasDustForBeam ? 'good' : 'bad',
          },
          {
            label: 'Rendering',
            value: p.c7Sensor === 'telemetry' ? 'Telemetria' : 'Cinema FX',
            tone: p.c7Sensor === 'telemetry' ? 'good' : 'warn',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }

    case 8:
    default: {
      const beta = p.c8Beta;
      const gamma = 1 / Math.sqrt(1 - beta * beta);
      // 1 mg = 1e-6 kg; mc^2 = 89,875.5 MJ
      const energyMj = (gamma - 1) * 89_875.518;
      const tntKg = energyMj / 4.184;
      const protection = (p.c8ShieldPct / 100) * 0.55 + (p.c8DeflectPct / 100) * 0.45;
      const residualRiskPct = Math.round(
        clamp((energyMj / 1850) * (1 - protection * 0.92) * 115, 0, 100),
      );

      let bs = 0;
      if (residualRiskPct > 14) {
        bs = clamp((residualRiskPct - 14) * 1.22, 0, 100);
      }

      const bsPercent = Math.round(clamp(bs, 0, 100));
      const isPeerReviewed = bsPercent <= 8;

      return {
        bsPercent,
        isPeerReviewed,
        statusHeadline: isPeerReviewed
          ? 'Scudo Whipple + deflettore magnetico sufficienti per la polvere relativistica'
          : `Impatto energetico critico (${energyMj.toFixed(0)} MJ/mg): perforazione scafo!`,
        metrics: [
          {
            label: 'Fattore γ',
            value: gamma.toFixed(4),
            tone: 'neutral',
          },
          {
            label: 'E_k (1 mg)',
            value: `${energyMj >= 1000 ? `${(energyMj / 1000).toFixed(2)} GJ` : `${energyMj.toFixed(0)} MJ`}`,
            tone: energyMj > 900 ? 'warn' : 'good',
          },
          {
            label: 'Equiv. TNT',
            value: `${tntKg.toFixed(0)} kg`,
            tone: 'neutral',
          },
          {
            label: 'Rischio Scafo',
            value: `${residualRiskPct}%`,
            tone: residualRiskPct <= 14 ? 'good' : residualRiskPct <= 40 ? 'warn' : 'bad',
          },
        ],
        verdictTitle: 'Verdetto Scientifico vs Regia',
        verdictBody: def.verdictBody,
      };
    }
  }
}

function drawStarfield(
  ctx: CanvasRenderingContext2D,
  stars: readonly Star[],
  w: number,
  h: number,
  cx: number,
  cy: number,
  lensRadius: number,
  time: number,
  betaAbberation: number,
): void {
  const einsteinR = lensRadius * 1.45;
  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i];
    let sx = s.nx * w;
    let sy = s.ny * h;

    if (betaAbberation > 0) {
      // Relativistic aberration + streaming in Case 8
      const flowSpeed = (0.04 + betaAbberation * 0.9) * (0.45 + s.layer * 0.35);
      sx = ((s.nx - time * flowSpeed) % 1 + 1) % 1 * w;
      const dy = sy - cy;
      sy = cy + dy * (1 - betaAbberation * 0.35);
      const streakLen = 3 + betaAbberation * 55 * (0.5 + s.layer * 0.4);
      ctx.strokeStyle = betaAbberation > 0.14 ? 'rgba(125, 211, 252, 0.72)' : 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = s.size * 0.85;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + streakLen, sy);
      ctx.stroke();
      continue;
    }

    if (lensRadius > 0) {
      const dx = sx - cx;
      const dy = sy - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < lensRadius * 0.86) {
        continue;
      }
      // Gravitational lensing radial deflection: theta_img ~ theta + theta_E^2 / theta
      const safeDist = Math.max(dist, lensRadius * 0.9);
      const shift = (einsteinR * einsteinR) / (safeDist * 1.6);
      const nx = dx / safeDist;
      const ny = dy / safeDist;
      sx = cx + nx * (safeDist + shift * 0.55);
      sy = cy + ny * (safeDist + shift * 0.55);

      const twinkle = 0.78 + 0.22 * Math.sin(time * 2.1 + i);
      ctx.globalAlpha = s.alpha * twinkle;

      // Tangential Einstein arc stretch close to the photon sphere
      if (dist < einsteinR * 1.65) {
        const arcFactor = clamp(1 - (dist - lensRadius) / (einsteinR * 1.2), 0.1, 1);
        const tx = -ny;
        const ty = nx;
        const arcLen = 3 + arcFactor * 14;
        ctx.strokeStyle = s.tint;
        ctx.lineWidth = s.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(sx - tx * arcLen, sy - ty * arcLen);
        ctx.lineTo(sx + tx * arcLen, sy + ty * arcLen);
        ctx.stroke();
        continue;
      }
    } else {
      ctx.globalAlpha = s.alpha * (0.8 + 0.2 * Math.sin(time * 1.7 + i));
    }

    ctx.fillStyle = s.tint;
    ctx.beginPath();
    ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGargantua(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  bhRadius: number,
  spin: number,
  diskParticles: readonly DiskParticle[],
  time: number,
  tempKelvin: number,
  blueshiftBoost: number,
): void {
  const tempNorm = clamp((tempKelvin - 3000) / 80_000, 0, 1);
  const dopplerStrength = clamp(0.65 + blueshiftBoost * 0.14, 0.5, 1.35);

  // Outer gravitational halo
  const halo = ctx.createRadialGradient(cx, cy, bhRadius * 0.95, cx, cy, bhRadius * 4.4);
  halo.addColorStop(0, 'rgba(34, 211, 238, 0.25)');
  halo.addColorStop(0.28, tempNorm > 0.45 ? 'rgba(125, 211, 252, 0.2)' : 'rgba(245, 158, 11, 0.18)');
  halo.addColorStop(0.62, 'rgba(234, 88, 12, 0.06)');
  halo.addColorStop(1, 'rgba(11, 16, 22, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, bhRadius * 4.4, 0, Math.PI * 2);
  ctx.fill();

  // Upper & Lower Lensed Accretion Arches (back of the disk bent over/under shadow)
  for (const sign of [-1, 1] as const) {
    for (let layer = 0; layer < 4; layer += 1) {
      const rArc = bhRadius * (1.22 + layer * 0.16);
      const grad = ctx.createLinearGradient(cx - rArc, cy, cx + rArc, cy);
      grad.addColorStop(0, `rgba(186, 230, 253, ${(0.52 - layer * 0.1) * dopplerStrength})`);
      grad.addColorStop(0.35, tempNorm > 0.45 ? 'rgba(56, 189, 248, 0.42)' : 'rgba(253, 224, 71, 0.4)');
      grad.addColorStop(0.68, 'rgba(245, 158, 11, 0.34)');
      grad.addColorStop(1, 'rgba(154, 52, 18, 0.16)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(1.5, bhRadius * (0.19 - layer * 0.032));
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy + sign * bhRadius * 0.08,
        rArc * 1.06,
        rArc * 0.96,
        0,
        sign < 0 ? Math.PI + 0.08 : 0.08,
        sign < 0 ? Math.PI * 2 - 0.08 : Math.PI - 0.08,
      );
      ctx.stroke();
    }
  }

  // Back half of equatorial accretion disk (behind black hole)
  const diskTilt = 0.24;
  for (let pass = 0; pass < 2; pass += 1) {
    const isFront = pass === 1;

    // Smooth plasma bands
    for (let ring = 0; ring < 5; ring += 1) {
      const rx = bhRadius * (1.52 + ring * 0.45);
      const ry = rx * diskTilt;
      const bandGrad = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy);
      const alphaScale = (0.64 - ring * 0.1) * (isFront ? 1 : 0.72);
      bandGrad.addColorStop(0, `rgba(224, 247, 255, ${clamp(alphaScale * dopplerStrength, 0.15, 0.95)})`);
      bandGrad.addColorStop(
        0.28,
        tempNorm > 0.4 ? `rgba(56, 189, 248, ${alphaScale * 0.85})` : `rgba(251, 191, 36, ${alphaScale * 0.85})`,
      );
      bandGrad.addColorStop(0.65, `rgba(245, 158, 11, ${alphaScale * 0.6})`);
      bandGrad.addColorStop(1, `rgba(124, 45, 18, ${alphaScale * 0.25})`);

      ctx.strokeStyle = bandGrad;
      ctx.lineWidth = Math.max(1.5, bhRadius * (0.28 - ring * 0.038));
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        rx,
        ry,
        -0.06,
        isFront ? 0 : Math.PI,
        isFront ? Math.PI : Math.PI * 2,
      );
      ctx.stroke();
    }

    // Orbiting relativistic plasma particles
    for (let i = 0; i < diskParticles.length; i += 1) {
      const pt = diskParticles[i];
      const ang = pt.angle + time * pt.speed * (0.8 + spin * 0.9);
      const sinA = Math.sin(ang);
      const inFront = sinA >= 0;
      if (inFront !== isFront) {
        continue;
      }
      const cosA = Math.cos(ang);
      const rx = bhRadius * pt.radiusFactor;
      const ry = rx * diskTilt;
      const rot = -0.06;
      const lx = cosA * rx;
      const ly = sinA * ry;
      const px = cx + lx * Math.cos(rot) - ly * Math.sin(rot);
      const py = cy + lx * Math.sin(rot) + ly * Math.cos(rot);

      // Doppler beaming: cosA < 0 is left side (approaching -> blueshift bright!)
      const doppler = clamp(1 - cosA * 0.72 * dopplerStrength, 0.22, 1.85);
      if (cosA < -0.1) {
        ctx.fillStyle = tempNorm > 0.4 ? `rgba(186, 230, 253, ${clamp(0.45 * doppler, 0.2, 0.95)})` : `rgba(224, 247, 255, ${clamp(0.45 * doppler, 0.2, 0.95)})`;
      } else if (cosA < 0.35) {
        ctx.fillStyle = `rgba(253, 224, 71, ${clamp(0.45 * doppler, 0.15, 0.85)})`;
      } else {
        ctx.fillStyle = `rgba(234, 88, 12, ${clamp(0.45 * doppler, 0.1, 0.65)})`;
      }

      ctx.beginPath();
      ctx.arc(px, py, pt.size * (0.75 + doppler * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }

    // After back pass, draw Event Horizon Shadow + Photon Ring!
    if (!isFront) {
      // Subtle Kerr spin D-shape shift
      const shadowOffsetX = spin * bhRadius * 0.08;

      // Glowing Photon Ring
      const photonGrad = ctx.createLinearGradient(cx - bhRadius, cy, cx + bhRadius, cy);
      photonGrad.addColorStop(0, 'rgba(224, 247, 255, 0.96)');
      photonGrad.addColorStop(0.45, 'rgba(34, 211, 238, 0.82)');
      photonGrad.addColorStop(1, 'rgba(251, 191, 36, 0.7)');

      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = photonGrad;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(cx + shadowOffsetX * 0.4, cy, bhRadius * 1.03, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Absolute Black Event Horizon
      ctx.fillStyle = '#020408';
      ctx.beginPath();
      ctx.arc(cx + shadowOffsetX * 0.4, cy, bhRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function GargantuaLabGame() {
  const [mode, setMode] = useState<LabMode>('cases');
  const [activeCaseId, setActiveCaseId] = useState<number>(1);
  const [params, setParams] = useState<CaseParams>(DEFAULT_PARAMS);
  const [solvedCases, setSolvedCases] = useState<number[]>(() => {
    try {
      const raw = sessionStorage.getItem('gargantua_solved_cases');
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is number => typeof x === 'number');
      }
      return [];
    } catch {
      return [];
    }
  });

  const [sandboxStatus, setSandboxStatus] = useState<string>(
    'Trascina sul canvas per lanciare una sonda attorno a Gargantua.',
  );
  const [probeCount, setProbeCount] = useState<number>(0);
  const [maxOrbits, setMaxOrbits] = useState<number>(0);

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 360, h: 285 });

  // Mutable animation refs to keep 60fps loop allocation-free & fresh
  const modeRef = useRef<LabMode>(mode);
  const caseIdRef = useRef<number>(activeCaseId);
  const paramsRef = useRef<CaseParams>(params);
  modeRef.current = mode;
  caseIdRef.current = activeCaseId;
  paramsRef.current = params;

  const starsRef = useRef<Star[]>(createStarfield(130));
  const diskParticlesRef = useRef<DiskParticle[]>(createDiskParticles(135));
  const cloudBlocksRef = useRef<CloudBlock[]>(createCloudBlocks());
  const dustStreaksRef = useRef<DustStreak[]>(createDustStreaks(42));
  const enduranceAngleRef = useRef<number>(0);
  const coriolisAngleRef = useRef<number>(0);
  const probesRef = useRef<Probe[]>([]);
  const nextProbeIdRef = useRef<number>(1);
  const dragLaunchRef = useRef<DragLaunch | null>(null);
  const lastSandboxUiSyncRef = useRef<number>(0);

  const activeCase = useMemo(
    () => CASES.find((c) => c.id === activeCaseId) ?? CASES[0],
    [activeCaseId],
  );

  const evaluation = useMemo(
    () => evaluateCase(activeCaseId, params),
    [activeCaseId, params],
  );

  // Persist solved status in session
  useEffect(() => {
    if (mode !== 'cases' || !evaluation.isPeerReviewed) {
      return;
    }
    setSolvedCases((prev) => {
      if (prev.includes(activeCaseId)) {
        return prev;
      }
      const next = [...prev, activeCaseId];
      try {
        sessionStorage.setItem('gargantua_solved_cases', JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, [activeCaseId, evaluation.isPeerReviewed, mode]);

  const updateParam = useCallback(<K extends keyof CaseParams>(key: K, value: CaseParams[K]) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  }, []);

  const spawnPresetOrbit = useCallback(() => {
    const { w, h } = sizeRef.current;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const orbitR = Math.min(w, h) * 0.34;
    const clampedR = Math.max(HORIZON_RADIUS_PX * 3.1, orbitR);
    // Paczynski-Wiita circular orbit velocity: sqrt(GM * r) / (r - r_s)
    const vCirc = Math.sqrt(SANDBOX_GM * clampedR) / (clampedR - HORIZON_RADIUS_PX);
    const id = nextProbeIdRef.current;
    nextProbeIdRef.current += 1;
    const x = cx + clampedR;
    const y = cy;
    const probe: Probe = {
      id,
      x,
      y,
      vx: 0,
      vy: -vCirc * 0.96,
      trail: [{ x, y }],
      color: PROBE_COLORS[(id - 1) % PROBE_COLORS.length] ?? '#22d3ee',
      totalAngle: 0,
      prevAngle: Math.atan2(y - cy, x - cx),
      orbits: 0,
      status: 'orbiting',
    };
    probesRef.current = [...probesRef.current.slice(-7), probe];
    setProbeCount(probesRef.current.length);
    setSandboxStatus('Sonda preset lanciata in orbita relativistica stabile.');
  }, []);

  const clearProbes = useCallback(() => {
    probesRef.current = [];
    dragLaunchRef.current = null;
    setProbeCount(0);
    setMaxOrbits(0);
    setSandboxStatus('Spazio libero: trascina sul canvas per lanciare nuove sonde.');
  }, []);

  // Pointer handlers for Orbital Sandbox
  const getLocalCoords = (e: ReactPointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'sandbox') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = getLocalCoords(e);
    const { w, h } = sizeRef.current;
    const dist = Math.hypot(pos.x - w * 0.5, pos.y - h * 0.5);
    if (dist < HORIZON_RADIUS_PX * 1.35) {
      setSandboxStatus('Troppo vicino all’orizzonte degli eventi: parti più esterno!');
      return;
    }
    dragLaunchRef.current = {
      startX: pos.x,
      startY: pos.y,
      currX: pos.x,
      currY: pos.y,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'sandbox' || !dragLaunchRef.current) return;
    const pos = getLocalCoords(e);
    dragLaunchRef.current.currX = pos.x;
    dragLaunchRef.current.currY = pos.y;
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'sandbox' || !dragLaunchRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const drag = dragLaunchRef.current;
    dragLaunchRef.current = null;
    const { w, h } = sizeRef.current;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const dx = drag.currX - drag.startX;
    const dy = drag.currY - drag.startY;
    const dragLen = Math.hypot(dx, dy);

    let vx = dx * 2.4;
    let vy = dy * 2.4;

    // Quick tap without drag spawns near-circular tangent velocity
    if (dragLen < 10) {
      const rx = drag.startX - cx;
      const ry = drag.startY - cy;
      const r = Math.max(HORIZON_RADIUS_PX * 1.6, Math.hypot(rx, ry));
      const vCirc = Math.sqrt(SANDBOX_GM * r) / (r - HORIZON_RADIUS_PX);
      vx = (-ry / r) * vCirc;
      vy = (rx / r) * vCirc;
    }

    const id = nextProbeIdRef.current;
    nextProbeIdRef.current += 1;
    const probe: Probe = {
      id,
      x: drag.startX,
      y: drag.startY,
      vx,
      vy,
      trail: [{ x: drag.startX, y: drag.startY }],
      color: PROBE_COLORS[(id - 1) % PROBE_COLORS.length] ?? '#22d3ee',
      totalAngle: 0,
      prevAngle: Math.atan2(drag.startY - cy, drag.startX - cx),
      orbits: 0,
      status: 'orbiting',
    };
    probesRef.current = [...probesRef.current.slice(-7), probe];
    setProbeCount(probesRef.current.length);
    setSandboxStatus(`Sonda #${id} lanciata!`);
  };

  // HiDPI ResizeObserver + 60fps Canvas Loop
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(280, Math.round(rect.width));
      const h = Math.max(250, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      sizeRef.current = { w, h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = clamp((now - lastTime) / 1000, 0.001, 0.05);
      lastTime = now;
      const t = now * 0.001;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const { w, h } = sizeRef.current;
      const cx = w * 0.5;
      const cy = h * 0.5;

      // Clear deep space
      ctx.fillStyle = '#060a10';
      ctx.fillRect(0, 0, w, h);

      const curMode = modeRef.current;
      const curCase = caseIdRef.current;
      const p = paramsRef.current;

      if (curMode === 'sandbox') {
        drawStarfield(ctx, starsRef.current, w, h, cx, cy, HORIZON_RADIUS_PX, t, 0);
        drawGargantua(ctx, cx, cy, HORIZON_RADIUS_PX, 0.95, diskParticlesRef.current, t, 8500, 1.2);

        // Draw ISCO guide ring (3 * r_s)
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, HORIZON_RADIUS_PX * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Integrate probes with Velocity Verlet + Paczynski-Wiita potential
        const substeps = 8;
        const subDt = dt / substeps;
        const escapeDist = Math.max(w, h) * 0.82;
        let topOrbits = 0;
        let eventMessage: string | null = null;

        for (let i = 0; i < probesRef.current.length; i += 1) {
          const pr = probesRef.current[i];
          if (pr.status === 'orbiting') {
            for (let s = 0; s < substeps; s += 1) {
              const rx = pr.x - cx;
              const ry = pr.y - cy;
              const r = Math.hypot(rx, ry);
              if (r <= HORIZON_RADIUS_PX * 1.05) {
                pr.status = 'captured';
                eventMessage =
                  'Orizzonte superato: nel film finivi dietro una libreria, qui sei spaghettificato.';
                break;
              }
              const rEff = Math.max(4, r - HORIZON_RADIUS_PX);
              const accMag = -SANDBOX_GM / (rEff * rEff);
              const ax1 = (accMag * rx) / r;
              const ay1 = (accMag * ry) / r;

              const nx = pr.x + pr.vx * subDt + 0.5 * ax1 * subDt * subDt;
              const ny = pr.y + pr.vy * subDt + 0.5 * ay1 * subDt * subDt;

              const nrx = nx - cx;
              const nry = ny - cy;
              const nr = Math.hypot(nrx, nry);
              if (nr <= HORIZON_RADIUS_PX * 1.05) {
                pr.x = nx;
                pr.y = ny;
                pr.status = 'captured';
                eventMessage =
                  'Orizzonte superato: nel film finivi dietro una libreria, qui sei spaghettificato.';
                break;
              }
              const nrEff = Math.max(4, nr - HORIZON_RADIUS_PX);
              const nAccMag = -SANDBOX_GM / (nrEff * nrEff);
              const ax2 = (nAccMag * nrx) / nr;
              const ay2 = (nAccMag * nry) / nr;

              pr.vx += 0.5 * (ax1 + ax2) * subDt;
              pr.vy += 0.5 * (ay1 + ay2) * subDt;
              pr.x = nx;
              pr.y = ny;

              const ang = Math.atan2(nry, nrx);
              let dAng = ang - pr.prevAngle;
              if (dAng > Math.PI) dAng -= Math.PI * 2;
              if (dAng < -Math.PI) dAng += Math.PI * 2;
              pr.totalAngle += dAng;
              pr.prevAngle = ang;

              const completed = Math.floor(Math.abs(pr.totalAngle) / (Math.PI * 2));
              if (completed > pr.orbits) {
                pr.orbits = completed;
                if (pr.orbits === 2) {
                  eventMessage = 'Orbita stabile! Kip Thorne approva.';
                }
              }

              const specEnergy = 0.5 * (pr.vx * pr.vx + pr.vy * pr.vy) - SANDBOX_GM / nrEff;
              if (nr > escapeDist && specEnergy > 0) {
                pr.status = 'escaped';
                eventMessage =
                  'Velocità di fuga superata: sonda persa nello spazio interstellare.';
                break;
              }
            }
            pr.trail.push({ x: pr.x, y: pr.y });
            if (pr.trail.length > 150) {
              pr.trail.shift();
            }
          }
          if (pr.orbits > topOrbits) {
            topOrbits = pr.orbits;
          }

          // Render probe trail
          if (pr.trail.length > 1) {
            ctx.lineWidth = 2;
            for (let k = 1; k < pr.trail.length; k += 1) {
              const alpha = (k / pr.trail.length) * 0.85;
              ctx.strokeStyle = pr.color;
              ctx.globalAlpha = alpha;
              ctx.beginPath();
              ctx.moveTo(pr.trail[k - 1].x, pr.trail[k - 1].y);
              ctx.lineTo(pr.trail[k].x, pr.trail[k].y);
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
          }

          if (pr.status === 'orbiting') {
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = pr.color;
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(pr.x, pr.y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        }

        // Draw drag launch vector
        const drag = dragLaunchRef.current;
        if (drag) {
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(drag.startX, drag.startY);
          ctx.lineTo(drag.currX, drag.currY);
          ctx.stroke();

          ctx.fillStyle = '#22d3ee';
          ctx.beginPath();
          ctx.arc(drag.startX, drag.startY, 5, 0, Math.PI * 2);
          ctx.fill();

          const dx = drag.currX - drag.startX;
          const dy = drag.currY - drag.startY;
          const speedPx = Math.hypot(dx, dy) * 2.4;
          ctx.font = '600 11px JetBrains Mono, monospace';
          ctx.fillStyle = '#bae6fd';
          ctx.fillText(`v₀ ${Math.round(speedPx)} u/s`, drag.currX + 8, drag.currY - 8);
        }

        if (eventMessage) {
          setSandboxStatus(eventMessage);
        }
        if (t - lastSandboxUiSyncRef.current > 0.25) {
          lastSandboxUiSyncRef.current = t;
          setMaxOrbits(topOrbits);
        }

        rafId = requestAnimationFrame(frame);
        return;
      }

      // 8 SCI-FI CASES VISUALIZATIONS
      if (curCase === 1) {
        const bhR = Math.min(w, h) * 0.125;
        const bhCx = w * 0.36;
        const bhCy = cy;
        drawStarfield(ctx, starsRef.current, w, h, bhCx, bhCy, bhR, t, 0);
        drawGargantua(ctx, bhCx, bhCy, bhR, p.c1Spin, diskParticlesRef.current, t, 6500, 1.1);

        // Orbit ring & Miller's planet
        const orbitPx = bhR * (1.55 + ((p.c1OrbitRs - 1.2) / 10.8) * 2.4);
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(bhCx, bhCy, orbitPx, orbitPx * 0.56, -0.06, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        const planetAng = t * (1.9 / Math.pow(p.c1OrbitRs, 0.7));
        const px = bhCx + Math.cos(planetAng) * orbitPx;
        const py = bhCy + Math.sin(planetAng) * orbitPx * 0.56;

        // Planet Miller
        const pGrad = ctx.createRadialGradient(px - 3, py - 3, 2, px, py, 10);
        pGrad.addColorStop(0, '#7dd3fc');
        pGrad.addColorStop(1, '#0369a1');
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(px, py, 9.5, 0, Math.PI * 2);
        ctx.fill();

        // Ranger Δv escape arc
        const stagesColor = p.c1Stages >= 3 ? '#22c55e' : '#ef4444';
        ctx.strokeStyle = stagesColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px + 28, py - 24, px + 48 + p.c1Stages * 8, py - 10);
        ctx.stroke();

        // Proper time vs Coordinate time clocks on right
        const boxX = w - 122;
        const boxY = 16;
        ctx.fillStyle = 'rgba(11, 16, 22, 0.76)';
        ctx.strokeStyle = 'rgba(51, 73, 99, 0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, 108, 66, 8);
        ctx.fill();
        ctx.stroke();

        const eval1 = evaluateCase(1, p);
        const dtFactor = parseFloat(eval1.metrics[0]?.value ?? '1') || 1;
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10px JetBrains Mono, monospace';
        ctx.fillText('OROLOGI', boxX + 10, boxY + 16);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`Terra: ${(t % 60).toFixed(1)}s`, boxX + 10, boxY + 34);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(`Miller: ${((t / dtFactor) % 60).toFixed(1)}s`, boxX + 10, boxY + 51);
      } else if (curCase === 2) {
        const bhR = Math.min(w, h) * 0.11;
        const bhCx = w * 0.25;
        const bhCy = cy;
        drawStarfield(ctx, starsRef.current, w, h, bhCx, bhCy, bhR, t, 0);
        drawGargantua(ctx, bhCx, bhCy, bhR, 0.96, diskParticlesRef.current, t, 5500, 1.0);

        // Roche limit circle around Gargantua
        const rochePx = bhR * 2.45;
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bhCx, bhCy, rochePx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#fca5a5';
        ctx.font = '600 10px JetBrains Mono, monospace';
        ctx.fillText('r_Roche', bhCx + rochePx * 0.7, bhCy - rochePx * 0.65);

        // Planet positioned at c2RocheMult * rochePx
        const planetX = clamp(bhCx + rochePx * p.c2RocheMult * 0.85, bhCx + bhR * 1.4, w - 58);
        const planetY = cy;
        const tidalStretch = p.c2RocheMult < 1.1 ? 1 + (1.1 - p.c2RocheMult) * 1.2 : 1.05;

        ctx.save();
        ctx.translate(planetX, planetY);
        if (p.c2RocheMult < 1.0) {
          // Tidal disruption debris
          for (let d = -3; d <= 3; d += 1) {
            ctx.fillStyle = d % 2 === 0 ? '#7dd3fc' : '#94a3b8';
            ctx.beginPath();
            ctx.arc(d * 11, Math.sin(t * 4 + d) * 6, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.scale(tidalStretch, 1 / tidalStretch);
          const pGrad = ctx.createRadialGradient(-6, -6, 3, 0, 0, 22);
          pGrad.addColorStop(0, '#7dd3fc');
          pGrad.addColorStop(1, '#0284c7');
          ctx.fillStyle = pGrad;
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Ocean wave cross-section inset at bottom right
        const insetW = 148;
        const insetH = 68;
        const ix = w - insetW - 12;
        const iy = h - insetH - 12;
        ctx.fillStyle = 'rgba(10, 15, 22, 0.85)';
        ctx.strokeStyle = 'rgba(51, 73, 99, 0.9)';
        ctx.beginPath();
        ctx.roundRect(ix, iy, insetW, insetH, 8);
        ctx.fill();
        ctx.stroke();

        const depthFrac = clamp(p.c2OceanDepth / 500, 0.06, 0.7);
        const waterBaseY = iy + insetH - 8;
        const waterTopY = waterBaseY - depthFrac * 42;
        ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
        ctx.fillRect(ix + 6, waterTopY, insetW - 12, waterBaseY - waterTopY);

        const wavePx = clamp(24 / Math.pow(p.c2RocheMult, 2.2), 6, 44);
        const waveX = ix + 18 + ((t * 36) % (insetW - 44));
        const breaking = wavePx > (waterBaseY - waterTopY) * 0.95;
        ctx.fillStyle = breaking ? '#f97316' : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(waveX - 12, waterTopY);
        ctx.quadraticCurveTo(waveX + 2, waterTopY - wavePx, waveX + 10, waterTopY);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 10px JetBrains Mono, monospace';
        ctx.fillText(`Prof: ${p.c2OceanDepth}m`, ix + 10, iy + 15);
      } else if (curCase === 3) {
        // Case 3: Mann's Ice Clouds (Stratified atmosphere + Archimedes blocks)
        const atmNorm = clamp(p.c3AtmDensity / 60, 0, 1);
        const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
        skyGrad.addColorStop(0, '#0a1422');
        skyGrad.addColorStop(0.45, `rgba(29, 78, 118, ${0.35 + atmNorm * 0.45})`);
        skyGrad.addColorStop(1, `rgba(148, 163, 184, ${0.2 + atmNorm * 0.5})`);
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, w, h);

        // Stratified pressure contour bands
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.12 + atmNorm * 0.22})`;
        ctx.lineWidth = 1;
        for (let b = 1; b <= 5; b += 1) {
          const by = (h / 6) * b;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 24) {
            const wy = by + Math.sin(x * 0.02 + t * 0.8 + b) * 3;
            if (x === 0) ctx.moveTo(x, wy);
            else ctx.lineTo(x, wy);
          }
          ctx.stroke();
        }

        // Ground at bottom
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, h - 24, w, 24);
        ctx.strokeStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(0, h - 24);
        ctx.lineTo(w, h - 24);
        ctx.stroke();

        const gMann = 7.85;
        const netAcc = gMann * ((p.c3AtmDensity - p.c3CloudDensity) / p.c3CloudDensity);
        const floats = p.c3CloudDensity <= p.c3AtmDensity;
        const blocks = cloudBlocksRef.current;

        for (let i = 0; i < blocks.length; i += 1) {
          const blk = blocks[i];
          const targetY = floats ? 0.34 + Math.sin(t * 1.4 + blk.phase) * 0.04 : 0.86;
          if (floats) {
            blk.vy = (targetY - blk.y) * 2.2;
            blk.y += blk.vy * dt;
          } else {
            blk.vy += clamp(-netAcc, 1, 9) * 0.18 * dt;
            blk.y += blk.vy * dt;
            if (blk.y >= 0.85) {
              blk.y = 0.2;
              blk.vy = 0;
            }
          }

          const bx = blk.x * w - blk.w * 0.5;
          const by = blk.y * (h - 32);

          // Ice block gradient
          const iceGrad = ctx.createLinearGradient(bx, by, bx, by + blk.h);
          iceGrad.addColorStop(0, '#e0f2fe');
          iceGrad.addColorStop(1, '#7dd3fc');
          ctx.fillStyle = iceGrad;
          ctx.strokeStyle = floats ? '#22c55e' : '#ef4444';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(bx, by, blk.w, blk.h, 6);
          ctx.fill();
          ctx.stroke();

          // Buoyancy vs Gravity vector arrow
          const ax = bx + blk.w * 0.5;
          const ay = by + blk.h * 0.5;
          const vecLen = floats ? -28 : 28;
          ctx.strokeStyle = floats ? '#22c55e' : '#ef4444';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax, ay + vecLen);
          ctx.stroke();
        }
      } else if (curCase === 4) {
        // Case 4: Endurance 67 RPM Docking
        drawStarfield(ctx, starsRef.current, w, h, cx, cy, 0, t, 0);
        const omega = (2 * Math.PI * p.c4Rpm) / 60;
        // Visually cap high RPM angular step to avoid strobe aliasing while keeping violent speed feel
        const visualOmega = Math.min(omega, 11);
        enduranceAngleRef.current += visualOmega * dt;

        const ringR = Math.min(w, h) * 0.34;
        const gOuter = (omega * omega * 32) / 9.80665;
        const vecColor = gOuter > 12 ? '#ef4444' : gOuter > 4.5 ? '#f59e0b' : '#22c55e';

        // Ring structure
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // 12 outer modules + centrifugal vectors
        for (let m = 0; m < 12; m += 1) {
          const ang = enduranceAngleRef.current + (m * Math.PI * 2) / 12;
          const mx = cx + Math.cos(ang) * ringR;
          const my = cy + Math.sin(ang) * ringR;

          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(ang);
          ctx.fillStyle = '#cbd5e1';
          ctx.strokeStyle = vecColor;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(-9, -6, 18, 12, 3);
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          // Centrifugal vector outward
          const vecLen = clamp(6 + gOuter * 0.38, 8, 42);
          ctx.strokeStyle = vecColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.lineTo(mx + Math.cos(ang) * vecLen, my + Math.sin(ang) * vecLen);
          ctx.stroke();
        }

        // Central hub + misaligned Ranger attempting axial dock
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.stroke();

        const offsetPx = (p.c4MisalignCm / 60) * 18;
        const rangerX = cx + offsetPx * Math.cos(t * 2.5);
        const rangerY = cy + offsetPx * Math.sin(t * 2.5);
        ctx.save();
        ctx.translate(rangerX, rangerY);
        ctx.rotate(enduranceAngleRef.current * (p.c4RcsPct / 100));
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(10, 9);
        ctx.lineTo(-10, 9);
        ctx.closePath();
        ctx.fill();
        // RCS plumes
        if (p.c4RcsPct > 20) {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.beginPath();
          ctx.arc(-11, 5, 2.5, 0, Math.PI * 2);
          ctx.arc(11, -5, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        ctx.font = '700 11px JetBrains Mono, monospace';
        ctx.fillStyle = vecColor;
        ctx.fillText(`${gOuter.toFixed(1)} g @ ${p.c4Rpm} RPM`, 12, 22);
      } else if (curCase === 5) {
        // Case 5: Gargantua X-Rays & Blueshift
        const bhR = Math.min(w, h) * 0.125;
        const bhCx = w * 0.38;
        const bhCy = cy;
        drawStarfield(ctx, starsRef.current, w, h, bhCx, bhCy, bhR, t, 0);
        drawGargantua(
          ctx,
          bhCx,
          bhCy,
          bhR,
          0.98,
          diskParticlesRef.current,
          t,
          p.c5DiskTempK,
          p.c5Blueshift,
        );

        // X-ray radiation wavefront hitting Ranger on left (blueshifted side)
        const shipX = w * 0.82;
        const shipY = cy;
        const eval5 = evaluateCase(5, p);
        const highRad = !eval5.isPeerReviewed;

        if (highRad) {
          for (let ray = -2; ray <= 2; ray += 1) {
            const ry = shipY + ray * 16;
            const beamGrad = ctx.createLinearGradient(bhCx, bhCy, shipX, ry);
            beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
            beamGrad.addColorStop(0.6, 'rgba(125, 211, 252, 0.48)');
            beamGrad.addColorStop(1, 'rgba(239, 68, 68, 0.7)');
            ctx.strokeStyle = beamGrad;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(bhCx + bhR * 1.1, bhCy);
            ctx.lineTo(shipX - 14, ry);
            ctx.stroke();
          }
        }

        // Magnetic deflector shield arc
        if (p.c5ShieldPct > 5) {
          ctx.strokeStyle = `rgba(34, 211, 238, ${0.25 + (p.c5ShieldPct / 100) * 0.7})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(shipX, shipY, 26, Math.PI * 0.65, Math.PI * 1.35);
          ctx.stroke();
        }

        // Ranger icon
        ctx.fillStyle = highRad ? '#fca5a5' : '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(shipX - 13, shipY);
        ctx.lineTo(shipX + 11, shipY - 9);
        ctx.lineTo(shipX + 11, shipY + 9);
        ctx.closePath();
        ctx.fill();
      } else if (curCase === 6) {
        // Case 6: Gravity Wheel & Coriolis
        drawStarfield(ctx, starsRef.current, w, h, cx, cy, 0, t, 0);
        const omega = (2 * Math.PI * p.c6Rpm) / 60;
        coriolisAngleRef.current += omega * dt * 1.8;

        const visualR = clamp(42 + ((p.c6RadiusM - 15) / 235) * (Math.min(w, h) * 0.25), 42, Math.min(w, h) * 0.41);
        const gEff = (omega * omega * p.c6RadiusM) / 9.80665;
        const goodRpm = p.c6Rpm <= 2.2 && gEff >= 0.75 && gEff <= 1.05;

        // Habitat Ring
        ctx.strokeStyle = goodRpm ? '#22c55e' : '#38bdf8';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, visualR, 0, Math.PI * 2);
        ctx.stroke();

        // Spokes
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 2;
        for (let s = 0; s < 4; s += 1) {
          const ang = coriolisAngleRef.current + (s * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * visualR, cy + Math.sin(ang) * visualR);
          ctx.stroke();
        }

        // Astronaut on floor + Coriolis deflection arrow
        const astroAng = coriolisAngleRef.current + Math.PI * 0.5;
        const ax = cx + Math.cos(astroAng) * (visualR - 14);
        const ay = cy + Math.sin(astroAng) * (visualR - 14);

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(ax, ay, 6, 0, Math.PI * 2);
        ctx.fill();

        // Coriolis curved deflection trajectory
        const curveStrength = clamp((p.c6Rpm / 8) * 34, 4, 34);
        const radialInX = -Math.cos(astroAng);
        const radialInY = -Math.sin(astroAng);
        const tangX = -Math.sin(astroAng);
        const tangY = Math.cos(astroAng);

        ctx.strokeStyle = p.c6Rpm > 2.2 ? '#ef4444' : '#22c55e';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(
          ax + radialInX * 22 + tangX * curveStrength,
          ay + radialInY * 22 + tangY * curveStrength,
          ax + radialInX * 36 + tangX * curveStrength * 1.4,
          ay + radialInY * 36 + tangY * curveStrength * 1.4,
        );
        ctx.stroke();

        ctx.font = '700 11px JetBrains Mono, monospace';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`r=${p.c6RadiusM}m | ${gEff.toFixed(2)}g`, 12, 22);
      } else if (curCase === 7) {
        // Case 7: Sound & Laser in Vacuum
        drawStarfield(ctx, starsRef.current, w, h, cx, cy, 0, t, 0);

        // Dust haze overlay
        if (p.c7DustPct > 0) {
          ctx.fillStyle = `rgba(148, 163, 184, ${(p.c7DustPct / 100) * 0.22})`;
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < Math.round(p.c7DustPct * 0.7); i += 1) {
            const dx = ((i * 97 + t * 14) % w);
            const dy = ((i * 53) % h);
            ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
            ctx.fillRect(dx, dy, 1.5, 1.5);
          }
        }

        const leftX = w * 0.2;
        const rightX = w * 0.82;

        // Sound wave rings from left emitter
        const soundAlpha = clamp(p.c7PressureKpa / 35, 0, 1);
        for (let r = 0; r < 3; r += 1) {
          const phase = ((t * 0.9 + r * 0.33) % 1);
          const rad = 12 + phase * 76;
          if (soundAlpha > 0.04) {
            ctx.strokeStyle = `rgba(251, 191, 36, ${(1 - phase) * soundAlpha * 0.85})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(leftX, cy, rad, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Laser beam from left ship to right target
        const beamVis = clamp(p.c7DustPct / 30, 0, 1);
        if (p.c7Sensor === 'telemetry') {
          ctx.save();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(leftX + 18, cy);
          ctx.lineTo(rightX - 18, cy);
          ctx.stroke();
          ctx.restore();
        } else if (beamVis > 0.04) {
          ctx.shadowColor = '#22c55e';
          ctx.shadowBlur = 12 * beamVis;
          ctx.strokeStyle = `rgba(74, 222, 128, ${beamVis})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(leftX + 18, cy);
          ctx.lineTo(rightX - 18, cy);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Impact hotspot on target hull (always real energy transfer!)
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(rightX - 17, cy, 4 + Math.sin(t * 14) * 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Ships
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.moveTo(leftX + 18, cy);
        ctx.lineTo(leftX - 14, cy - 11);
        ctx.lineTo(leftX - 14, cy + 11);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.roundRect(rightX - 16, cy - 14, 28, 28, 5);
        ctx.fill();

        ctx.font = '700 11px JetBrains Mono, monospace';
        ctx.fillStyle = p.c7PressureKpa <= 1 ? '#fca5a5' : '#fde68a';
        ctx.fillText(
          p.c7PressureKpa <= 1 ? 'VUOTO: SUONO 0 dB' : `ARIA: ${p.c7PressureKpa} kPa`,
          12,
          22,
        );
      } else {
        // Case 8: 0.2c Relativistic Travel & Interstellar Dust
        drawStarfield(ctx, starsRef.current, w, h, cx, cy, 0, t, p.c8Beta);

        const shipX = w * 0.66;
        const shipY = cy;
        const eval8 = evaluateCase(8, p);
        const safe = eval8.isPeerReviewed;

        // Magnetic deflector cone ahead of ship
        if (p.c8DeflectPct > 4) {
          ctx.strokeStyle = `rgba(34, 211, 238, ${0.2 + (p.c8DeflectPct / 100) * 0.75})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(shipX + 10, shipY, 56, -Math.PI * 0.42, Math.PI * 0.42);
          ctx.stroke();
        }

        // Ice/Whipple forward shield
        const shieldThick = 2 + (p.c8ShieldPct / 100) * 9;
        ctx.strokeStyle = p.c8ShieldPct > 50 ? '#7dd3fc' : '#f59e0b';
        ctx.lineWidth = shieldThick;
        ctx.beginPath();
        ctx.arc(shipX + 6, shipY, 27, -Math.PI * 0.44, Math.PI * 0.44);
        ctx.stroke();

        // Dust grains streaming from right to left at beta*c
        const streaks = dustStreaksRef.current;
        for (let i = 0; i < streaks.length; i += 1) {
          const st = streaks[i];
          st.x -= dt * (0.25 + p.c8Beta * 3.4) * st.speed;
          if (st.x < -0.05) {
            st.x = 1.05;
            st.y = 0.08 + ((i * 37) % 84) / 100;
            st.deflected = false;
            st.flash = 0;
          }
          const sx = st.x * w;
          const sy = st.y * h;
          const dy = sy - shipY;

          // Check magnetic deflection near deflector arc
          if (Math.abs(sx - (shipX + 58)) < 14 && Math.abs(dy) < 42) {
            if ((i % 100) < p.c8DeflectPct) {
              st.deflected = true;
            }
          }
          const renderY = st.deflected ? sy + Math.sign(dy || 1) * 34 : sy;

          // Impact spark if hits hull
          if (!st.deflected && Math.abs(sx - (shipX + 26)) < 10 && Math.abs(dy) < 22) {
            st.flash = 1;
          }
          if (st.flash > 0) {
            st.flash = Math.max(0, st.flash - dt * 5);
            ctx.fillStyle = safe ? 'rgba(125, 211, 252, 0.7)' : 'rgba(239, 68, 68, 0.9)';
            ctx.beginPath();
            ctx.arc(shipX + 28, renderY, 5 + (1 - st.flash) * 8, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.strokeStyle = st.deflected ? '#22d3ee' : '#fbbf24';
          ctx.lineWidth = st.size;
          ctx.beginPath();
          ctx.moveTo(sx, renderY);
          ctx.lineTo(sx + 10 + p.c8Beta * 40, renderY);
          ctx.stroke();
        }

        // Relativistic starship silhouette
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(shipX + 24, shipY);
        ctx.lineTo(shipX - 28, shipY - 12);
        ctx.lineTo(shipX - 20, shipY);
        ctx.lineTo(shipX - 28, shipY + 12);
        ctx.closePath();
        ctx.fill();

        // Fusion torch exhaust
        ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.beginPath();
        ctx.moveTo(shipX - 24, shipY - 5);
        ctx.lineTo(shipX - 58 - Math.sin(t * 20) * 8, shipY);
        ctx.lineTo(shipX - 24, shipY + 5);
        ctx.closePath();
        ctx.fill();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const bsColor =
    evaluation.bsPercent <= 8
      ? '#22c55e'
      : evaluation.bsPercent <= 45
        ? '#eab308'
        : '#ef4444';

  const toneColor = (tone: TelemetryMetric['tone']): string => {
    switch (tone) {
      case 'good':
        return '#4ade80';
      case 'warn':
        return '#fbbf24';
      case 'bad':
        return '#f87171';
      default:
        return 'var(--text)';
    }
  };

  return (
    <section className="stack" aria-label="Gargantua Physics Lab">
      {/* Header + Mode Switch */}
      <div className="panel">
        <div className="panel-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="panel-title">Gargantua Physics Lab</h2>
            <p className="panel-subtitle">
              Motore relativistico 2D &amp; debunking interattivo di 8 classici sci-fi
            </p>
          </div>
          <span className="badge badge-cyan mono">
            {solvedCases.length}/8 PEER-REVIEWED ✓
          </span>
        </div>

        <div className="grid-2" role="tablist" aria-label="Modalità laboratorio">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'cases'}
            className={`chip ${mode === 'cases' ? 'chip-active' : ''}`}
            onClick={() => setMode('cases')}
          >
            8 Casi Sci-Fi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'sandbox'}
            className={`chip ${mode === 'sandbox' ? 'chip-active' : ''}`}
            onClick={() => setMode('sandbox')}
          >
            Orbital Sandbox
          </button>
        </div>
      </div>

      {/* Case Selector Strip (only in Cases mode) */}
      {mode === 'cases' && (
        <div
          className="row"
          style={{
            flexWrap: 'nowrap',
            overflowX: 'auto',
            paddingBottom: 4,
            WebkitOverflowScrolling: 'touch',
          }}
          aria-label="Selettore 8 casi sci-fi"
        >
          {CASES.map((c) => {
            const isActive = c.id === activeCaseId;
            const isSolved = solvedCases.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                className={`chip ${isActive ? 'chip-active' : ''}`}
                style={{
                  flexShrink: 0,
                  borderRadius: '12px',
                  padding: '8px 12px',
                  borderColor: isSolved && !isActive ? 'rgba(34, 197, 94, 0.45)' : undefined,
                }}
                onClick={() => setActiveCaseId(c.id)}
              >
                <span className="mono" style={{ opacity: 0.85 }}>
                  #{c.id}
                </span>
                <span>{c.shortTitle}</span>
                {c.isInterstellar && (
                  <span
                    style={{
                      fontSize: '0.62rem',
                      padding: '2px 5px',
                      borderRadius: 999,
                      background: 'rgba(245, 158, 11, 0.2)',
                      color: '#fbbf24',
                      letterSpacing: '0.04em',
                    }}
                  >
                    INTERSTELLAR
                  </span>
                )}
                {isSolved && (
                  <span style={{ color: '#4ade80', fontWeight: 800 }} aria-label="Risolto">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Main HiDPI Canvas Stage */}
      <div className="panel" style={{ padding: 12 }}>
        <div className="row-between" style={{ marginBottom: 8 }}>
          <div>
            <div className="row" style={{ gap: 8 }}>
              <strong style={{ fontSize: '0.96rem' }}>
                {mode === 'sandbox' ? 'Orbital Sandbox — Gargantua' : activeCase.title}
              </strong>
              {mode === 'cases' && activeCase.isInterstellar && (
                <span className="badge badge-amber" style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                  INTERSTELLAR
                </span>
              )}
            </div>
            <div className="panel-subtitle" style={{ fontSize: '0.78rem' }}>
              {mode === 'sandbox'
                ? 'Tocca e trascina per impostare velocità di lancio (potenziale Paczyński–Wiita)'
                : activeCase.subtitle}
            </div>
          </div>
        </div>

        <div
          ref={canvasWrapRef}
          style={{
            position: 'relative',
            width: '100%',
            height: 'clamp(250px, 44vh, 330px)',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            border: '1px solid var(--border-strong)',
            background: '#060a10',
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              display: 'block',
              width: '100%',
              height: '100%',
              touchAction: mode === 'sandbox' ? 'none' : 'pan-y',
              cursor: mode === 'sandbox' ? 'crosshair' : 'default',
            }}
          />
          <div
            className="mono"
            style={{
              position: 'absolute',
              bottom: 8,
              left: 10,
              fontSize: '0.68rem',
              color: 'rgba(226, 232, 240, 0.72)',
              pointerEvents: 'none',
            }}
          >
            {mode === 'sandbox'
              ? `SONDE: ${probeCount} • MAX ORBITE: ${maxOrbits}`
              : activeCase.hasBlackHole
                ? 'KERR DOPPLER LENSING • 60FPS'
                : 'TELEMETRIA LIVE • 60FPS'}
          </div>
        </div>

        {/* Sandbox Controls */}
        {mode === 'sandbox' && (
          <div className="stack" style={{ marginTop: 12, gap: 10 }}>
            <div
              className="status-banner"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface)',
                border: '1px solid var(--border-strong)',
                fontSize: '0.84rem',
              }}
            >
              {sandboxStatus}
            </div>
            <div className="grid-2">
              <button type="button" className="btn btn-primary" onClick={spawnPresetOrbit}>
                Lancio Preset Orbita
              </button>
              <button type="button" className="btn btn-secondary" onClick={clearProbes}>
                Pulisci sonde
              </button>
            </div>
          </div>
        )}
      </div>

      {/* BS Meter + Telemetry + Verdict + Sliders (Cases Mode) */}
      {mode === 'cases' && (
        <>
          <div className="panel stack" style={{ gap: 12 }}>
            {/* Hollywood BS Meter */}
            <div className="stack" style={{ gap: 8 }}>
              <div className="row-between">
                <span className="telemetry-label">Hollywood BS Meter</span>
                <span
                  className="mono"
                  style={{
                    fontWeight: 800,
                    fontSize: '0.88rem',
                    color: bsColor,
                  }}
                >
                  {evaluation.isPeerReviewed
                    ? `${evaluation.bsPercent}% PEER-REVIEWED ✓`
                    : `${evaluation.bsPercent}% HOLLYWOOD BS`}
                </span>
              </div>
              <div
                className="progress-bar"
                style={{
                  height: 12,
                  background: '#090e15',
                }}
              >
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${Math.max(4, evaluation.bsPercent)}%`,
                    background:
                      evaluation.isPeerReviewed
                        ? 'linear-gradient(90deg, #16a34a, #4ade80)'
                        : 'linear-gradient(90deg, #22c55e 0%, #eab308 45%, #ef4444 100%)',
                  }}
                />
              </div>
              <div
                className="status-banner"
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: `1px solid ${evaluation.isPeerReviewed ? 'rgba(34, 197, 94, 0.45)' : 'rgba(245, 158, 11, 0.35)'}`,
                  background: evaluation.isPeerReviewed
                    ? 'rgba(34, 197, 94, 0.12)'
                    : 'rgba(245, 158, 11, 0.08)',
                  fontSize: '0.84rem',
                  color: evaluation.isPeerReviewed ? '#bbf7d0' : '#fde68a',
                }}
              >
                {evaluation.statusHeadline}
              </div>
            </div>

            {/* Ironic Verdict Card when Peer-Reviewed */}
            {evaluation.isPeerReviewed && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid rgba(34, 211, 238, 0.45)',
                  background: 'rgba(34, 211, 238, 0.09)',
                }}
              >
                <div
                  className="row-between"
                  style={{ marginBottom: 4 }}
                >
                  <strong style={{ color: 'var(--accent)', fontSize: '0.9rem' }}>
                    {evaluation.verdictTitle}
                  </strong>
                  <span className="badge badge-success" style={{ fontSize: '0.68rem' }}>
                    PEER-REVIEWED ✓
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.5, color: '#e2f6fb' }}>
                  {evaluation.verdictBody}
                </p>
              </div>
            )}

            {/* Live Physics Telemetry Grid */}
            <div className="telemetry-grid">
              {evaluation.metrics.map((m) => (
                <div key={m.label} className="telemetry-cell">
                  <span className="telemetry-label">{m.label}</span>
                  <span className="telemetry-value" style={{ color: toneColor(m.tone), fontSize: '0.95rem' }}>
                    {m.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Case-Specific Interactive Sliders */}
          <div className="panel stack" style={{ gap: 10 }}>
            <div className="row-between">
              <strong style={{ fontSize: '0.92rem' }}>Parametri Sperimentali</strong>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: 36, padding: '6px 10px', fontSize: '0.78rem' }}
                onClick={() => setParams(DEFAULT_PARAMS)}
              >
                Reset Hollywood
              </button>
            </div>

            {activeCaseId === 1 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Spin Kerr a/M</span>
                    <span className="mono">{params.c1Spin.toFixed(4)}</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0.5}
                    max={0.9999}
                    step={0.0001}
                    value={params.c1Spin}
                    onChange={(e) => updateParam('c1Spin', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Orbita r / r_s</span>
                    <span className="mono">{params.c1OrbitRs.toFixed(2)} r_s</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={1.2}
                    max={12}
                    step={0.05}
                    value={params.c1OrbitRs}
                    onChange={(e) => updateParam('c1OrbitRs', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Stadi propulsione</span>
                    <span className="mono">
                      {params.c1Stages === 1 ? '1 (SSTO)' : `${params.c1Stages} stadi`}
                    </span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={1}
                    max={4}
                    step={1}
                    value={params.c1Stages}
                    onChange={(e) => updateParam('c1Stages', Number(e.target.value))}
                  />
                </div>
              </>
            )}

            {activeCaseId === 2 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Distanza orbitale (× r_Roche)</span>
                    <span className="mono">{params.c2RocheMult.toFixed(2)}×</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0.7}
                    max={2.5}
                    step={0.05}
                    value={params.c2RocheMult}
                    onChange={(e) => updateParam('c2RocheMult', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Profondità oceano</span>
                    <span className="mono">{params.c2OceanDepth} m</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={1}
                    max={500}
                    step={5}
                    value={params.c2OceanDepth}
                    onChange={(e) => updateParam('c2OceanDepth', Number(e.target.value))}
                  />
                </div>
              </>
            )}

            {activeCaseId === 3 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Densità atmosfera ρ_atm</span>
                    <span className="mono">{params.c3AtmDensity.toFixed(1)} kg/m³</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0.5}
                    max={60}
                    step={0.5}
                    value={params.c3AtmDensity}
                    onChange={(e) => updateParam('c3AtmDensity', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Densità &ldquo;nuvola&rdquo; ρ_cloud</span>
                    <span className="mono">{params.c3CloudDensity} kg/m³</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={10}
                    max={920}
                    step={5}
                    value={params.c3CloudDensity}
                    onChange={(e) => updateParam('c3CloudDensity', Number(e.target.value))}
                  />
                </div>
              </>
            )}

            {activeCaseId === 4 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Rotazione Endurance</span>
                    <span className="mono">{params.c4Rpm} RPM</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={1}
                    max={68}
                    step={1}
                    value={params.c4Rpm}
                    onChange={(e) => updateParam('c4Rpm', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Disallineamento assiale</span>
                    <span className="mono">{params.c4MisalignCm} cm</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0}
                    max={60}
                    step={1}
                    value={params.c4MisalignCm}
                    onChange={(e) => updateParam('c4MisalignCm', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Coppia RCS disponibile</span>
                    <span className="mono">{params.c4RcsPct}%</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={params.c4RcsPct}
                    onChange={(e) => updateParam('c4RcsPct', Number(e.target.value))}
                  />
                </div>
              </>
            )}

            {activeCaseId === 5 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Temperatura disco T_disk</span>
                    <span className="mono">{params.c5DiskTempK.toLocaleString('it-IT')} K</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={3000}
                    max={100000}
                    step={500}
                    value={params.c5DiskTempK}
                    onChange={(e) => updateParam('c5DiskTempK', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Fattore Blueshift</span>
                    <span className="mono">{params.c5Blueshift.toFixed(1)}×</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={1}
                    max={5}
                    step={0.1}
                    value={params.c5Blueshift}
                    onChange={(e) => updateParam('c5Blueshift', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Schermatura magnetica</span>
                    <span className="mono">{params.c5ShieldPct}%</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={params.c5ShieldPct}
                    onChange={(e) => updateParam('c5ShieldPct', Number(e.target.value))}
                  />
                </div>
              </>
            )}

            {activeCaseId === 6 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Raggio anello</span>
                    <span className="mono">{params.c6RadiusM} m</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={15}
                    max={250}
                    step={5}
                    value={params.c6RadiusM}
                    onChange={(e) => updateParam('c6RadiusM', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Velocità angolare</span>
                    <span className="mono">{params.c6Rpm.toFixed(1)} RPM</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0.5}
                    max={8}
                    step={0.1}
                    value={params.c6Rpm}
                    onChange={(e) => updateParam('c6Rpm', Number(e.target.value))}
                  />
                </div>
              </>
            )}

            {activeCaseId === 7 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Pressione ambiente</span>
                    <span className="mono">{params.c7PressureKpa} kPa</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={params.c7PressureKpa}
                    onChange={(e) => updateParam('c7PressureKpa', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Densità pulviscolo</span>
                    <span className="mono">{params.c7DustPct}%</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={params.c7DustPct}
                    onChange={(e) => updateParam('c7DustPct', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Modalità sensore</span>
                    <span className="mono">
                      {params.c7Sensor === 'cinema' ? 'Cinema' : 'Spettro IR/Telemetria'}
                    </span>
                  </div>
                  <div className="grid-2">
                    <button
                      type="button"
                      className={`chip ${params.c7Sensor === 'cinema' ? 'chip-active' : ''}`}
                      onClick={() => updateParam('c7Sensor', 'cinema')}
                    >
                      Cinema
                    </button>
                    <button
                      type="button"
                      className={`chip ${params.c7Sensor === 'telemetry' ? 'chip-active' : ''}`}
                      onClick={() => updateParam('c7Sensor', 'telemetry')}
                    >
                      Spettro IR/Telemetria
                    </button>
                  </div>
                </div>
              </>
            )}

            {activeCaseId === 8 && (
              <>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Velocità β = v/c</span>
                    <span className="mono">{params.c8Beta.toFixed(2)}c</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0.02}
                    max={0.3}
                    step={0.01}
                    value={params.c8Beta}
                    onChange={(e) => updateParam('c8Beta', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Spessore scudo Whipple/ghiaccio</span>
                    <span className="mono">{params.c8ShieldPct}%</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={params.c8ShieldPct}
                    onChange={(e) => updateParam('c8ShieldPct', Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span>Deflessione magnetica</span>
                    <span className="mono">{params.c8DeflectPct}%</span>
                  </div>
                  <input
                    className="slider-input"
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={params.c8DeflectPct}
                    onChange={(e) => updateParam('c8DeflectPct', Number(e.target.value))}
                  />
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
