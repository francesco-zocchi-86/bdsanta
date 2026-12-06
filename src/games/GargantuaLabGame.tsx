import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Orbit, RotateCcw } from 'lucide-react';
import { VirtualJoypad, type JoypadState } from '../components/VirtualJoypad';

type MissionId = 'docking' | 'miller' | 'mann' | 'slingshot';
type MissionStatus = 'playing' | 'won' | 'lost';
type Tone = 'cyan' | 'amber' | 'green' | 'danger' | 'neutral';

interface HudMetric {
  label: string;
  value: string;
  tone: Tone;
}

interface HudSnapshot {
  metrics: [HudMetric, HudMetric, HudMetric];
  pillText: string;
  pillTone: Tone;
  status: MissionStatus;
  outcomeTitle: string;
  outcomeBody: string;
  showHint: boolean;
}

interface MissionMeta {
  id: MissionId;
  shortLabel: string;
  title: string;
  hint: string;
  winTitle: string;
  winBody: string;
  loseTitle: string;
  loseBody: string;
}

interface Star2D {
  nx: number;
  ny: number;
  size: number;
  alpha: number;
  tint: string;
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

interface DebrisItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vRot: number;
  kind: 'debris' | 'fuel';
}

interface IceBoulder {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vRot: number;
  label: string | null;
  points: Array<{ x: number; y: number }>;
}

interface DataNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  r: number;
  orbitalAngle: number;
  orbitalRadius: number;
  orbitalSpeed: number;
}

interface SimState {
  mission: MissionId;
  status: MissionStatus;
  time: number;
  earthYears: number;
  fuel: number;
  score: number;
  bestSlingshotScore: number;
  touchedControls: boolean;
  shake: number;
  // Ship kinematics
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  rangerRpm: number;
  rangerRollPhase: number;
  hull: number;
  invulnTimer: number;
  rcsHeat: number;
  trail: Array<{ x: number; y: number }>;
  // Stage & live telemetry flags
  stageWidth: number;
  stageHeight: number;
  slingshotHot: boolean;
  horizonWarn: boolean;
  // M1: Docking
  enduranceAngle: number;
  dockLockProgress: number;
  dockHits: number;
  // M2: Miller
  waveY: number;
  millerDebris: DebrisItem[];
  millerSpawnTimer: number;
  // M3: Mann
  iceBoulders: IceBoulder[];
  iceSpawnTimer: number;
  mannTarget: DataNode | null;
  mannCollected: number;
  // M4: Slingshot
  slingshotProbes: DataNode[];
  probesCollected: number;
  spaghettifyTimer: number;
  outOfBoundsTimer: number;
  // Shared FX
  particles: Particle[];
  loseReasonOverride: string | null;
}

interface WebGLHandle {
  render: (
    width: number,
    height: number,
    dpr: number,
    time: number,
    bhCenterXNorm: number,
    bhCenterYNorm: number,
    horizonRadiusPx: number,
    diskBrightness: number,
  ) => boolean;
  dispose: () => void;
}

const MISSIONS: readonly [MissionMeta, MissionMeta, MissionMeta, MissionMeta] = [
  {
    id: 'docking',
    shortLabel: '1·67 RPM',
    title: 'M1: Docking 67 RPM',
    hint: 'RCS sincronizza 67 RPM · ← → centra l’asse · ↑ / BURN attracca',
    winTitle: 'DOCKED ✓ — It’s Necessary!',
    winBody:
      'Aggancio riuscito a 67.0 RPM! Peccato che su raggio 32 m si generino 160,8 g: in fisica reale l’Endurance si spezzerebbe in coriandoli prima ancora dell’organo di Hans Zimmer.',
    loseTitle: 'ESPULSO DALLA CENTRIFUGA',
    loseBody:
      'A 67 RPM (160,8 g sui moduli esterni) basta un piccolo offset dall’asse o velocità d’impatto errata per tranciare il collare di attracco.',
  },
  {
    id: 'miller',
    shortLabel: '2·Miller',
    title: 'M2: Escape Miller’s Planet',
    hint: 'Tieni BURN per battere 1.3g · ← → schiva detriti · RCS stabilizza',
    winTitle: 'ORBITA RAGGIUNTA ✓',
    winBody:
      'Fuga riuscita! Nel film il Ranger decolla da 1.3g in un pozzo di Kerr da 61.320× con un singolo stadio SSTO come un taxi: in fisica reale servirebbero 3 stadi o fionde orbitali.',
    loseTitle: 'TRAVOLTO DALL’ONDA MAREALE',
    loseBody:
      'Un muro d’acqua alto 1,2 km su un oceano profondo fino alle ginocchia è puro cinema: in fisica frangerebbe all’istante sotto il limite di Roche.',
  },
  {
    id: 'mann',
    shortLabel: '3·Mann',
    title: 'M3: Mann’s Ice Slalom',
    hint: '← ↑ ↓ → pilota tra i ghiacci · BURN turbo · RCS magnete + freno',
    winTitle: 'DATA 8/8 RACCOLTI ✓',
    winBody:
      'Archimede vendicato! Ghiaccio a 917 kg/m³ in atmosfera da 1,5 kg/m³ non galleggia: precipita come macigni a 7,8 m/s², ma il tuo slalom ha battuto la sceneggiatura.',
    loseTitle: 'ABBATTUTO DA ARCHIMEDE',
    loseBody:
      'Le “nuvole solide” di Mann non possono galleggiare senza aerogel ultra-porosi o CO₂ supercritica: il principio di Archimede le fa cadere a piombo.',
  },
  {
    id: 'slingshot',
    shortLabel: '4·Horizon',
    title: 'M4: Event Horizon Slingshot',
    hint: 'BURN spinge lungo la prua · RCS circola l’orbita · Raccogli le sonde',
    winTitle: 'MAESTRO DELLE FIONDE',
    winBody: 'Orbita completata attorno all’orizzonte degli eventi.',
    loseTitle: 'ORIZZONTE SUPERATO',
    loseBody: 'Nessuna libreria 5D trovata: solo spaghettificazione.',
  },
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

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;

uniform float uTime;
uniform float uAspect;
uniform vec2 uBhCenter;
uniform float uFov;
uniform float uTiltRoll;
uniform float uDiskBrightness;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  vec3 u = f * f * (3.0 - 2.0 * f);

  return mix(
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 0.0)), hash13(i + vec3(1.0, 0.0, 0.0)), u.x),
      mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x),
      u.y
    ),
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x),
      mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x),
      u.y
    ),
    u.z
  );
}

float fbm(vec3 p) {
  float val = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    val += amp * noise3(p);
    p = p * 2.07 + vec3(13.1, 7.7, 19.3);
    amp *= 0.5;
  }
  return val;
}

vec3 starLayer(vec3 dir, float scale, float density) {
  vec3 grid = dir * scale;
  vec3 cell = floor(grid);
  vec3 local = fract(grid);
  float rnd = hash13(cell);
  if (rnd < density) {
    return vec3(0.0);
  }
  vec3 starPos = vec3(
    0.18 + 0.64 * hash13(cell + vec3(1.0, 0.0, 0.0)),
    0.18 + 0.64 * hash13(cell + vec3(0.0, 1.0, 0.0)),
    0.18 + 0.64 * hash13(cell + vec3(0.0, 0.0, 1.0))
  );
  float d = length(local - starPos);
  float mag = pow(clamp((rnd - density) / (1.0 - density), 0.0, 1.0), 2.4);
  float core = smoothstep(0.14, 0.015, d) * (0.35 + 1.35 * mag);
  float hue = hash13(cell + vec3(7.0, 3.0, 5.0));
  vec3 tint = mix(vec3(0.70, 0.86, 1.0), vec3(1.0, 0.88, 0.72), hue);
  return tint * core;
}

vec4 shadeDisk(vec3 hitP, vec3 rayDir, float time) {
  float r = length(hitP.xz);
  float rInner = 1.78;
  float rOuter = 7.45;
  if (r < rInner || r > rOuter) {
    return vec4(0.0);
  }

  float radialMask = smoothstep(rInner, rInner + 0.42, r) * smoothstep(rOuter, rOuter - 2.2, r);

  // Differential Keplerian shear without polar atan seam
  float omega = 2.35 / pow(max(r, 1.5), 1.25);
  float rotAng = -time * omega;
  float ca = cos(rotAng);
  float sa = sin(rotAng);
  vec2 rotXZ = vec2(hitP.x * ca - hitP.z * sa, hitP.x * sa + hitP.z * ca);

  // Fine concentric rings + swirling FBM filaments
  float rings = 0.55 + 0.45 * sin(r * 7.8 + 1.8 * noise3(vec3(rotXZ * 0.9, r * 0.5)));
  float swirl = fbm(vec3(rotXZ * 1.15, r * 1.35 - time * 0.25));
  float fine = fbm(vec3(rotXZ * 2.8, r * 2.9 + time * 0.15));
  float streaks = smoothstep(0.24, 0.84, swirl * 0.65 + fine * 0.35);

  float innerHot = exp(-max(r - rInner, 0.0) * 0.72);
  float density = radialMask * (0.32 + 0.68 * streaks) * (0.62 + 0.38 * rings);
  density = clamp(density + innerHot * radialMask * 0.45, 0.0, 1.0);

  // Relativistic Doppler beaming: left approaches camera (-z), right recedes (+z)
  vec3 tangentVel = normalize(vec3(-hitP.z, 0.0, hitP.x) + vec3(0.0, 0.0, 0.00001));
  float beta = clamp(sqrt(1.6 / max(r, 1.8)), 0.15, 0.68);
  float doppler = dot(tangentVel, -rayDir);
  float beam = pow(clamp(1.0 + beta * doppler * 0.78, 0.38, 1.72), 1.45);

  // Color gradient: cool blue-white (approaching left) <-> warm amber-gold (receding right)
  float shift = smoothstep(-0.72, 0.72, doppler);
  vec3 coolOuter = vec3(0.32, 0.72, 0.98);
  vec3 coolCore = vec3(0.92, 0.97, 1.0);
  vec3 warmOuter = vec3(0.84, 0.46, 0.14);
  vec3 warmCore = vec3(1.0, 0.87, 0.62);

  vec3 coolCol = mix(coolOuter, coolCore, clamp(innerHot * 0.85 + streaks * 0.45, 0.0, 1.0));
  vec3 warmCol = mix(warmOuter, warmCore, clamp(innerHot * 0.82 + streaks * 0.42, 0.0, 1.0));
  vec3 baseCol = mix(warmCol, coolCol, shift);

  vec3 finalCol = baseCol * beam * (0.85 + 1.35 * innerHot) * uDiskBrightness;
  float alpha = clamp(density * (0.58 + 0.42 * beam), 0.0, 0.96);
  return vec4(finalCol, alpha);
}

void main() {
  vec2 p2d = (vUv - uBhCenter) * vec2(uAspect, 1.0);
  float cr = cos(uTiltRoll);
  float sr = sin(uTiltRoll);
  vec2 rotP = vec2(cr * p2d.x + sr * p2d.y, -sr * p2d.x + cr * p2d.y);

  // Camera slightly above equatorial plane so both front disk & lensed arches shine
  vec3 ro = vec3(0.0, 1.85, -9.5);
  vec3 forward = normalize(-ro);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), forward));
  vec3 up = cross(forward, right);

  vec3 rd = normalize(forward + (rotP.x * right + rotP.y * up) * uFov);

  vec3 p = ro;
  vec3 v = rd;
  vec3 L = cross(p, v);
  float L2 = dot(L, L);

  vec3 accum = vec3(0.0);
  float transmittance = 1.0;
  bool captured = false;
  float minR = 100.0;

  for (int i = 0; i < 64; i++) {
    vec3 prevP = p;
    float r = length(p);
    if (r < 1.04) {
      captured = true;
      break;
    }
    minR = min(minR, r);

    float dt = clamp(0.13 * (r - 0.52), 0.045, 0.85);
    if (abs(p.y) < 0.55 && r < 7.6) {
      dt = min(dt, 0.22);
    }

    float r2 = r * r;
    float r5 = r2 * r2 * r;
    vec3 accel = (-1.5 * L2 / max(r5, 0.001)) * p;
    // Integrate exact Schwarzschild null-geodesic ODE without renormalizing v
    v += accel * dt;
    p += v * dt;

    if (prevP.y * p.y <= 0.0 && abs(prevP.y - p.y) > 0.00001) {
      float tHit = clamp(prevP.y / (prevP.y - p.y), 0.0, 1.0);
      vec3 hitP = mix(prevP, p, tHit);
      vec4 disk = shadeDisk(hitP, normalize(v), uTime);
      if (disk.a > 0.001) {
        accum += transmittance * disk.rgb * disk.a;
        transmittance *= (1.0 - disk.a * 0.86);
      }
    }

    if (r > 11.2 && dot(p, v) > 0.0) {
      break;
    }
  }

  vec3 col = accum;

  if (!captured) {
    // Crisp gravitationally-lensed starfield
    vec3 skyDir = normalize(v);
    vec3 stars =
      starLayer(skyDir, 24.0, 0.88) * 0.95 +
      starLayer(skyDir + vec3(0.37, 0.19, 0.51), 46.0, 0.90) * 0.65;

    // Subtle deep-space background gradient
    vec3 bg = vec3(0.015, 0.024, 0.042) + stars;

    // Razor-thin luminous photon ring hugging the black shadow
    float photon = exp(-max(minR - 1.46, 0.0) * 6.8);
    float ringSide = smoothstep(-0.22, 0.22, -rotP.x);
    vec3 ringTint = mix(vec3(1.0, 0.84, 0.56), vec3(0.84, 0.94, 1.0), ringSide);
    bg += ringTint * photon * 0.85 * uDiskBrightness;

    col += transmittance * bg;
  } else {
    // Subtle inner rim highlight at horizon edge if front disk didn't cover it
    float edgeGlow = smoothstep(1.18, 1.03, minR) * 0.06;
    col += transmittance * vec3(0.01, 0.014, 0.024) + edgeGlow * vec3(0.8, 0.65, 0.45) * transmittance;
  }

  // Soft filmic tone-mapping
  col = col / (1.0 + col * 0.38);
  col = pow(max(col, vec3(0.0)), vec3(0.94));

  gl_FragColor = vec4(col, 1.0);
}
`;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createStars2D(count: number): Star2D[] {
  const tints = ['#e2e8f0', '#bae6fd', '#fde68a', '#cbd5e1'];
  const list: Star2D[] = [];
  let seed = 48271;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i += 1) {
    list.push({
      nx: rand(),
      ny: rand(),
      size: 0.7 + rand() * 1.4,
      alpha: 0.25 + rand() * 0.65,
      tint: tints[Math.floor(rand() * tints.length)] ?? '#e2e8f0',
    });
  }
  return list;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createGargantuaWebGL(canvas: HTMLCanvasElement): WebGLHandle | null {
  const attrs: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  };
  const gl: WebGLRenderingContext | WebGL2RenderingContext | null =
    canvas.getContext('webgl2', attrs) ?? canvas.getContext('webgl', attrs);

  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const vbo = gl.createBuffer();
  if (!vbo) {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const aPosLoc = gl.getAttribLocation(program, 'aPos');
  const uTimeLoc = gl.getUniformLocation(program, 'uTime');
  const uAspectLoc = gl.getUniformLocation(program, 'uAspect');
  const uBhCenterLoc = gl.getUniformLocation(program, 'uBhCenter');
  const uFovLoc = gl.getUniformLocation(program, 'uFov');
  const uTiltRollLoc = gl.getUniformLocation(program, 'uTiltRoll');
  const uDiskBrightnessLoc = gl.getUniformLocation(program, 'uDiskBrightness');

  let disposed = false;

  return {
    render(
      width,
      height,
      dpr,
      time,
      bhCenterXNorm,
      bhCenterYNorm,
      horizonRadiusPx,
      diskBrightness,
    ) {
      if (disposed || gl.isContextLost()) {
        return false;
      }

      const targetW = Math.max(1, Math.round(width * dpr));
      const targetH = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      gl.viewport(0, 0, targetW, targetH);
      gl.useProgram(program);

      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(aPosLoc);
      gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

      const safeH = Math.max(1, height);
      const desiredUvRadius = clamp(horizonRadiusPx / safeH, 0.03, 0.42);
      const fov = 0.2787 / desiredUvRadius;

      gl.uniform1f(uTimeLoc, time);
      gl.uniform1f(uAspectLoc, width / safeH);
      gl.uniform2f(uBhCenterLoc, bhCenterXNorm, 1.0 - bhCenterYNorm);
      gl.uniform1f(uFovLoc, fov);
      gl.uniform1f(uTiltRollLoc, 0.34);
      gl.uniform1f(uDiskBrightnessLoc, diskBrightness);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      gl.deleteBuffer(vbo);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      const loseExt = gl.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    },
  };
}

function drawGargantua2DFallback(
  ctx: CanvasRenderingContext2D,
  stars: readonly Star2D[],
  w: number,
  h: number,
  cx: number,
  cy: number,
  horizonR: number,
  time: number,
  brightness: number,
): void {
  const bg = ctx.createRadialGradient(cx, cy, horizonR * 0.8, cx, cy, Math.max(w, h) * 0.85);
  bg.addColorStop(0, '#0a1220');
  bg.addColorStop(1, '#04070d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i];
    if (!s) continue;
    ctx.globalAlpha = s.alpha * (0.8 + 0.2 * Math.sin(time * 2 + i));
    ctx.fillStyle = s.tint;
    ctx.beginPath();
    ctx.arc(s.nx * w, s.ny * h, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.34);

  // Lensed upper & lower arches
  const archGrad = ctx.createLinearGradient(-horizonR * 2.2, 0, horizonR * 2.2, 0);
  archGrad.addColorStop(0, `rgba(186, 230, 253, ${0.82 * brightness})`);
  archGrad.addColorStop(0.5, `rgba(254, 243, 199, ${0.88 * brightness})`);
  archGrad.addColorStop(1, `rgba(245, 158, 11, ${0.72 * brightness})`);
  ctx.strokeStyle = archGrad;
  ctx.lineWidth = horizonR * 0.38;
  ctx.beginPath();
  ctx.arc(0, 0, horizonR * 1.24, Math.PI, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = horizonR * 0.24;
  ctx.beginPath();
  ctx.arc(0, 0, horizonR * 1.18, 0, Math.PI);
  ctx.stroke();

  // Black Event Horizon shadow
  ctx.fillStyle = '#020408';
  ctx.beginPath();
  ctx.arc(0, 0, horizonR, 0, Math.PI * 2);
  ctx.fill();

  // Photon ring
  ctx.strokeStyle = `rgba(254, 240, 200, ${0.9 * brightness})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, horizonR * 1.03, 0, Math.PI * 2);
  ctx.stroke();

  // Front equatorial disk sweep
  const diskGrad = ctx.createLinearGradient(-horizonR * 3.1, 0, horizonR * 3.1, 0);
  diskGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  diskGrad.addColorStop(0.22, `rgba(224, 242, 254, ${0.9 * brightness})`);
  diskGrad.addColorStop(0.5, `rgba(255, 250, 235, ${0.95 * brightness})`);
  diskGrad.addColorStop(0.78, `rgba(245, 158, 11, ${0.82 * brightness})`);
  diskGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
  ctx.fillStyle = diskGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, horizonR * 3.1, horizonR * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function paczynskiWiitaAccel(
  dx: number,
  dy: number,
  gm: number,
  rs: number,
): { ax: number; ay: number; r: number } {
  const r = Math.max(rs * 0.5, Math.hypot(dx, dy));
  const denom = Math.max(6, r - rs);
  const mag = gm / (denom * denom);
  return {
    ax: -(dx / r) * mag,
    ay: -(dy / r) * mag,
    r,
  };
}

function buildIcePolygon(w: number, h: number): Array<{ x: number; y: number }> {
  const hw = w * 0.5;
  const hh = h * 0.5;
  return [
    { x: -hw * 0.85, y: -hh * 0.25 },
    { x: -hw * 0.4, y: -hh * 0.95 },
    { x: hw * 0.22, y: -hh * 0.88 },
    { x: hw * 0.92, y: -hh * 0.35 },
    { x: hw * 0.78, y: hh * 0.7 },
    { x: hw * 0.1, y: hh * 0.95 },
    { x: -hw * 0.65, y: hh * 0.72 },
  ];
}

function createInitialSim(
  mission: MissionId,
  w: number,
  h: number,
  prevBestSlingshot: number,
  touchedControls: boolean,
): SimState {
  const base: SimState = {
    mission,
    status: 'playing',
    time: 0,
    earthYears: 0,
    fuel: 100,
    score: 0,
    bestSlingshotScore: prevBestSlingshot,
    touchedControls,
    shake: 0,
    x: w * 0.5,
    y: h * 0.5,
    vx: 0,
    vy: 0,
    angle: -Math.PI * 0.5,
    rangerRpm: 0,
    rangerRollPhase: 0,
    hull: 3,
    invulnTimer: 0,
    rcsHeat: 0,
    trail: [],
    stageWidth: w,
    stageHeight: h,
    slingshotHot: false,
    horizonWarn: false,
    enduranceAngle: 0,
    dockLockProgress: 0,
    dockHits: 0,
    waveY: h * 0.98,
    millerDebris: [],
    millerSpawnTimer: 0.4,
    iceBoulders: [],
    iceSpawnTimer: 0.35,
    mannTarget: null,
    mannCollected: 0,
    slingshotProbes: [],
    probesCollected: 0,
    spaghettifyTimer: 0,
    outOfBoundsTimer: 0,
    particles: [],
    loseReasonOverride: null,
  };

  if (mission === 'docking') {
    base.x = w * 0.5 + 24;
    base.y = h * 0.82;
    base.rangerRpm = 24.0;
    base.earthYears = 1.2;
  } else if (mission === 'miller') {
    base.x = w * 0.5;
    base.y = h * 0.76;
    base.waveY = h * 0.95;
    base.millerDebris = [
      {
        x: w * 0.32,
        y: h * 0.38,
        vx: 18,
        vy: 38,
        r: 11,
        rot: 0,
        vRot: 1.8,
        kind: 'fuel',
      },
      {
        x: w * 0.68,
        y: h * 0.24,
        vx: -14,
        vy: 36,
        r: 11,
        rot: 0.8,
        vRot: -1.6,
        kind: 'fuel',
      },
    ];
  } else if (mission === 'mann') {
    base.x = w * 0.5;
    base.y = h * 0.78;
    base.mannTarget = {
      x: w * 0.36,
      y: h * 0.42,
      vx: 22,
      vy: 14,
      phase: 0,
      r: 12,
      orbitalAngle: 0,
      orbitalRadius: 0,
      orbitalSpeed: 0,
    };
  } else {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rs = Math.min(w, h) * 0.105;
    const rOrbit = Math.max(rs * 3.05, Math.min(w, h) * 0.33);
    const gm = rs * 31_000;
    const vCirc = Math.sqrt(gm * rOrbit) / Math.max(6, rOrbit - rs);
    base.x = cx + rOrbit;
    base.y = cy;
    base.vx = 0;
    base.vy = -vCirc;
    base.angle = -Math.PI * 0.5;
    base.trail = [{ x: base.x, y: base.y }];
    base.slingshotProbes = [
      {
        x: cx - rOrbit * 0.86,
        y: cy - 18,
        vx: 0,
        vy: 0,
        phase: 0,
        r: 11,
        orbitalAngle: Math.PI,
        orbitalRadius: rOrbit * 0.86,
        orbitalSpeed: 0.58,
      },
      {
        x: cx,
        y: cy + rs * 2.2,
        vx: 0,
        vy: 0,
        phase: 1.7,
        r: 11,
        orbitalAngle: Math.PI * 0.5,
        orbitalRadius: rs * 2.25,
        orbitalSpeed: -0.92,
      },
    ];
  }

  return base;
}

function spawnParticles(
  sim: SimState,
  x: number,
  y: number,
  count: number,
  color: string,
  speed: number,
  maxLife: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const sp = speed * (0.35 + Math.random() * 0.75);
    sim.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: maxLife * (0.65 + Math.random() * 0.35),
      maxLife,
      size: 1.5 + Math.random() * 2.4,
      color,
    });
  }
  if (sim.particles.length > 140) {
    sim.particles.splice(0, sim.particles.length - 140);
  }
}

function drawRanger(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  burnActive: boolean,
  rcsLeft: boolean,
  rcsRight: boolean,
  rcsStabilize: boolean,
  shieldFlash: number,
  stretchX = 1,
  stretchY = 1,
): void {
  ctx.save();
  ctx.translate(x, y);
  // Sprite is drawn pointing UP (0, -1), rotate to match heading `angle`
  ctx.rotate(angle + Math.PI * 0.5);
  ctx.scale(scale * stretchX, scale * stretchY);

  // Protective / RCS halo
  if (rcsStabilize || shieldFlash > 0) {
    ctx.strokeStyle =
      shieldFlash > 0
        ? `rgba(248, 113, 113, ${0.45 + 0.4 * Math.sin(shieldFlash * 22)})`
        : 'rgba(34, 211, 238, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 24, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Main BURN Engine Plumes (Amber-gold + white core)
  if (burnActive) {
    const flicker = 0.85 + Math.random() * 0.35;
    const len = 24 * flicker;
    for (const ex of [-5.2, 5.2]) {
      const grad = ctx.createLinearGradient(ex, 12, ex, 12 + len);
      grad.addColorStop(0, '#fffbeb');
      grad.addColorStop(0.28, '#fbbf24');
      grad.addColorStop(0.68, 'rgba(245, 158, 11, 0.72)');
      grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ex - 3.6, 12);
      ctx.lineTo(ex + 3.6, 12);
      ctx.lineTo(ex, 12 + len);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Subtle idle ion glow
    ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
    for (const ex of [-5.2, 5.2]) {
      ctx.beginPath();
      ctx.arc(ex, 13.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cyan RCS Thruster Jets
  const drawRcsCone = (rx: number, ry: number, dx: number, dy: number) => {
    const g = ctx.createLinearGradient(rx, ry, rx + dx * 12, ry + dy * 12);
    g.addColorStop(0, 'rgba(207, 250, 254, 0.95)');
    g.addColorStop(0.45, 'rgba(34, 211, 238, 0.7)');
    g.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + dx * 12 - dy * 2.6, ry + dy * 12 + dx * 2.6);
    ctx.lineTo(rx + dx * 12 + dy * 2.6, ry + dy * 12 - dx * 2.6);
    ctx.closePath();
    ctx.fill();
  };

  if (rcsLeft || rcsStabilize) {
    drawRcsCone(13, 3, 1, 0.15);
    drawRcsCone(-8, -7, -1, -0.2);
  }
  if (rcsRight || rcsStabilize) {
    drawRcsCone(-13, 3, -1, 0.15);
    drawRcsCone(8, -7, 1, -0.2);
  }

  // Delta Wing Silhouette (Ranger)
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(15, 11);
  ctx.lineTo(9, 13);
  ctx.lineTo(-9, 13);
  ctx.lineTo(-15, 11);
  ctx.closePath();
  ctx.fill();

  // Bright White/Slate Dorsal Hull
  const hullGrad = ctx.createLinearGradient(-12, -16, 12, 12);
  hullGrad.addColorStop(0, '#f8fafc');
  hullGrad.addColorStop(0.55, '#e2e8f0');
  hullGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(13, 9.5);
  ctx.lineTo(7.5, 11.5);
  ctx.lineTo(-7.5, 11.5);
  ctx.lineTo(-13, 9.5);
  ctx.closePath();
  ctx.fill();

  // Central fuselage ridge & engine bells
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(0, -15.5);
  ctx.lineTo(4.8, 10.5);
  ctx.lineTo(-4.8, 10.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-7.2, 10.2, 4, 3);
  ctx.fillRect(3.2, 10.2, 4, 3);

  // Dark Glass Cockpit Canopy
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(0, -10.5);
  ctx.lineTo(3.4, -3);
  ctx.lineTo(2.4, 0.5);
  ctx.lineTo(-2.4, 0.5);
  ctx.lineTo(-3.4, -3);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.restore();
}

function drawEndurance(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  spinAngle: number,
  tiltY: number,
  alignGood: boolean,
  lockProgress: number,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Soft backing shadow so ring pops over bright accretion rays
  ctx.fillStyle = 'rgba(4, 7, 13, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.15, radius * 1.15 * tiltY, 0, 0, Math.PI * 2);
  ctx.fill();

  // Structural spokes (4 primary radial trusses)
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2.6;
  for (let s = 0; s < 4; s += 1) {
    const a = spinAngle + (s * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.24, Math.sin(a) * radius * 0.24 * tiltY);
    ctx.lineTo(Math.cos(a) * radius * 0.92, Math.sin(a) * radius * 0.92 * tiltY);
    ctx.stroke();
  }

  // Ring connector backbone
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius, radius * tiltY, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 12 Articulated Modules
  const modCount = 12;
  for (let i = 0; i < modCount; i += 1) {
    const a = spinAngle + (i * Math.PI * 2) / modCount;
    const mx = Math.cos(a) * radius;
    const my = Math.sin(a) * radius * tiltY;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(Math.atan2(Math.cos(a) * tiltY, -Math.sin(a)));

    const isKeyModule = i % 3 === 0;
    ctx.fillStyle = isKeyModule ? '#f8fafc' : '#cbd5e1';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    const mw = radius * 0.34;
    const mh = radius * 0.21;
    ctx.fillRect(-mw * 0.5, -mh * 0.5, mw, mh);
    ctx.strokeRect(-mw * 0.5, -mh * 0.5, mw, mh);

    // Module window / radiator seam
    ctx.fillStyle = isKeyModule ? '#22d3ee' : '#475569';
    ctx.fillRect(-mw * 0.22, -mh * 0.2, mw * 0.44, mh * 0.4);
    ctx.restore();
  }

  // Central Cylindrical Docking Hub
  const hubR = Math.max(10, radius * 0.28);
  const hubGrad = ctx.createRadialGradient(-hubR * 0.25, -hubR * 0.25, 2, 0, 0, hubR);
  hubGrad.addColorStop(0, '#f1f5f9');
  hubGrad.addColorStop(0.7, '#94a3b8');
  hubGrad.addColorStop(1, '#334155');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();

  // Spinning alignment notch crosshair on hub
  ctx.strokeStyle = alignGood ? '#22c55e' : '#f59e0b';
  ctx.lineWidth = 2;
  for (let k = 0; k < 2; k += 1) {
    const a = spinAngle + k * Math.PI * 0.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (hubR * 0.45), Math.sin(a) * (hubR * 0.45));
    ctx.lineTo(Math.cos(a) * (hubR * 0.92), Math.sin(a) * (hubR * 0.92));
    ctx.stroke();
  }

  // Docking Port Ring & Lock Progress Arc
  ctx.strokeStyle = alignGood ? 'rgba(34, 197, 94, 0.85)' : 'rgba(245, 158, 11, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, hubR * 1.32, 0, Math.PI * 2);
  ctx.stroke();

  if (lockProgress > 0.01) {
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      hubR * 1.56,
      -Math.PI * 0.5,
      -Math.PI * 0.5 + Math.PI * 2 * clamp(lockProgress, 0, 1),
    );
    ctx.stroke();
  }

  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: readonly Particle[]): void {
  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i];
    if (!p) continue;
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function computeHud(sim: SimState, meta: MissionMeta): HudSnapshot {
  const showHint = !sim.touchedControls && sim.status === 'playing';
  const isLost = sim.status === 'lost';
  const isWon = sim.status === 'won';

  let outcomeTitle = '';
  let outcomeBody = '';
  if (isWon) {
    outcomeTitle = meta.winTitle;
    outcomeBody = meta.winBody;
  } else if (isLost) {
    outcomeTitle = meta.loseTitle;
    outcomeBody = sim.loseReasonOverride ?? meta.loseBody;
  }

  if (sim.mission === 'docking') {
    const rpmDiff = Math.abs(sim.rangerRpm - 67.0);
    const spinOk = rpmDiff <= 3.2;
    const axisOk = Math.abs(sim.x - sim.stageWidth * 0.5) <= 13;
    let pillText = 'SYNC SPIN';
    let pillTone: Tone = 'cyan';
    if (isWon) {
      pillText = 'DOCKED ✓';
      pillTone = 'green';
    } else if (isLost) {
      pillText = 'SHEARED ✗';
      pillTone = 'danger';
    } else if (sim.dockLockProgress > 0.05) {
      pillText = 'LOCKING...';
      pillTone = 'green';
    } else if (!spinOk) {
      pillText = 'SYNC SPIN';
      pillTone = 'cyan';
    } else if (!axisOk) {
      pillText = 'ALIGN AXIS';
      pillTone = 'amber';
    } else {
      pillText = 'APPROACH ↑';
      pillTone = 'green';
    }

    return {
      metrics: [
        {
          label: 'RPM',
          value: sim.rangerRpm.toFixed(1),
          tone: spinOk ? 'green' : rpmDiff < 12 ? 'amber' : 'cyan',
        },
        {
          label: 'Δv',
          value: `${Math.round(sim.fuel)}%`,
          tone: sim.fuel > 25 ? 'neutral' : 'danger',
        },
        {
          label: 'EARTH',
          value: `+${sim.earthYears.toFixed(1)}Y`,
          tone: 'neutral',
        },
      ],
      pillText,
      pillTone,
      status: sim.status,
      outcomeTitle,
      outcomeBody,
      showHint,
    };
  }

  if (sim.mission === 'miller') {
    const launchY = sim.stageHeight * 0.76;
    const orbitY = sim.stageHeight * 0.125;
    const altPct = clamp(
      Math.round(((launchY - sim.y) / Math.max(1, launchY - orbitY)) * 100),
      0,
      100,
    );
    const waveDist = sim.waveY - sim.y;
    let pillText = '1.3g CLIMB';
    let pillTone: Tone = 'cyan';
    if (isWon) {
      pillText = 'ORBIT ✓';
      pillTone = 'green';
    } else if (isLost) {
      pillText = 'SWAMPED ✗';
      pillTone = 'danger';
    } else if (waveDist < 48) {
      pillText = 'WAVE CLOSE';
      pillTone = 'danger';
    } else if (altPct > 72) {
      pillText = 'HIGH ORBIT';
      pillTone = 'green';
    }

    return {
      metrics: [
        { label: 'ALT', value: `${altPct}%`, tone: altPct > 70 ? 'green' : 'cyan' },
        {
          label: 'Δv',
          value: `${Math.round(sim.fuel)}%`,
          tone: sim.fuel > 25 ? 'amber' : 'danger',
        },
        { label: 'EARTH', value: `+${sim.earthYears.toFixed(1)}Y`, tone: 'neutral' },
      ],
      pillText,
      pillTone,
      status: sim.status,
      outcomeTitle,
      outcomeBody,
      showHint,
    };
  }

  if (sim.mission === 'mann') {
    let pillText = 'SLALOM';
    let pillTone: Tone = 'cyan';
    if (isWon) {
      pillText = 'DATA 8/8 ✓';
      pillTone = 'green';
    } else if (isLost) {
      pillText = 'CRUSHED ✗';
      pillTone = 'danger';
    } else if (sim.hull === 1) {
      pillText = 'HULL CRIT!';
      pillTone = 'danger';
    } else if (sim.mannCollected >= 6) {
      pillText = 'FINAL RUN';
      pillTone = 'amber';
    }

    return {
      metrics: [
        {
          label: 'DATA',
          value: `${sim.mannCollected}/8`,
          tone: sim.mannCollected >= 8 ? 'green' : 'cyan',
        },
        {
          label: 'HULL',
          value: `${sim.hull}/3`,
          tone: sim.hull === 3 ? 'green' : sim.hull === 2 ? 'amber' : 'danger',
        },
        {
          label: 'g_NET',
          value: '-7.8m/s²',
          tone: 'amber',
        },
      ],
      pillText,
      pillTone,
      status: sim.status,
      outcomeTitle,
      outcomeBody,
      showHint,
    };
  }

  // M4: Event Horizon Slingshot
  const slingshotHot = sim.slingshotHot;
  let pillText = 'ORBITING';
  let pillTone: Tone = 'cyan';
  if (isLost) {
    pillText = 'HORIZON ✗';
    pillTone = 'danger';
  } else if (sim.horizonWarn) {
    pillText = 'HORIZON!';
    pillTone = 'danger';
  } else if (slingshotHot) {
    pillText = 'SLINGSHOT 2×';
    pillTone = 'amber';
  }

  return {
    metrics: [
      { label: 'SCORE', value: `${sim.score}`, tone: 'cyan' },
      {
        label: 'Δv',
        value: `${Math.round(sim.fuel)}%`,
        tone: sim.fuel > 25 ? 'amber' : 'danger',
      },
      { label: 'EARTH', value: `+${sim.earthYears.toFixed(1)}Y`, tone: 'neutral' },
    ],
    pillText,
    pillTone,
    status: sim.status,
    outcomeTitle,
    outcomeBody,
    showHint,
  };
}

function pillColors(tone: Tone): { border: string; bg: string; text: string; glow: string } {
  switch (tone) {
    case 'green':
      return {
        border: 'rgba(34, 197, 94, 0.72)',
        bg: 'rgba(34, 197, 94, 0.2)',
        text: '#86efac',
        glow: '0 0 12px rgba(34, 197, 94, 0.35)',
      };
    case 'amber':
      return {
        border: 'rgba(245, 158, 11, 0.75)',
        bg: 'rgba(245, 158, 11, 0.2)',
        text: '#fde68a',
        glow: '0 0 12px rgba(245, 158, 11, 0.35)',
      };
    case 'danger':
      return {
        border: 'rgba(239, 68, 68, 0.78)',
        bg: 'rgba(239, 68, 68, 0.22)',
        text: '#fecaca',
        glow: '0 0 12px rgba(239, 68, 68, 0.38)',
      };
    case 'cyan':
      return {
        border: 'rgba(34, 211, 238, 0.85)',
        bg: 'rgba(34, 211, 238, 0.2)',
        text: '#cffafe',
        glow: '0 0 14px rgba(34, 211, 238, 0.45)',
      };
    case 'neutral':
      return {
        border: 'rgba(148, 163, 184, 0.45)',
        bg: 'rgba(148, 163, 184, 0.12)',
        text: '#e2e8f0',
        glow: 'none',
      };
  }
}

function metricTextColor(tone: Tone): string {
  switch (tone) {
    case 'green':
      return '#86efac';
    case 'amber':
      return '#fde68a';
    case 'danger':
      return '#fca5a5';
    case 'cyan':
      return '#67e8f9';
    case 'neutral':
      return '#f1f5f9';
  }
}

export function GargantuaLabGame() {
  const [missionId, setMissionId] = useState<MissionId>('docking');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglRef = useRef<WebGLHandle | null>(null);

  const sizeRef = useRef<{ w: number; h: number }>({ w: 360, h: 320 });
  const joypadRef = useRef<JoypadState>(INITIAL_JOYPAD);
  const stars2DRef = useRef<Star2D[]>(createStars2D(110));

  const simRef = useRef<SimState>(createInitialSim('docking', 360, 320, 0, false));

  const [hud, setHud] = useState<HudSnapshot>(() => computeHud(simRef.current, MISSIONS[0]));

  const resetMission = useCallback((nextId: MissionId) => {
    const { w, h } = sizeRef.current;
    const prevBest = simRef.current.bestSlingshotScore;
    const touched = simRef.current.touchedControls;
    const next = createInitialSim(nextId, w, h, prevBest, touched);
    simRef.current = next;
    const meta = MISSIONS.find((m) => m.id === nextId) ?? MISSIONS[0];
    setHud(computeHud(next, meta));
  }, []);

  const selectMission = useCallback(
    (nextId: MissionId) => {
      setMissionId(nextId);
      resetMission(nextId);
    },
    [resetMission],
  );

  const advanceMission = useCallback(() => {
    const idx = MISSIONS.findIndex((m) => m.id === missionId);
    const nextMeta = MISSIONS[(idx + 1) % MISSIONS.length] ?? MISSIONS[0];
    selectMission(nextMeta.id);
  }, [missionId, selectMission]);

  const handleJoypadChange = useCallback((nextState: JoypadState) => {
    joypadRef.current = nextState;
    if (
      nextState.x !== 0 ||
      nextState.y !== 0 ||
      nextState.actionA ||
      nextState.actionB
    ) {
      simRef.current.touchedControls = true;
    }
  }, []);

  // Initialize WebGL, ResizeObserver & 60fps Game Loop with strict unmount cleanup
  useEffect(() => {
    const stageEl = stageRef.current;
    const webglCanvas = webglCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!stageEl || !webglCanvas || !overlayCanvas) {
      return undefined;
    }

    const syncDimensions = () => {
      const rect = stageEl.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(220, Math.round(rect.height));
      sizeRef.current = { w, h };
      simRef.current.stageWidth = w;
      simRef.current.stageHeight = h;

      const dprOverlay = clamp(window.devicePixelRatio || 1, 1, 2.5);
      const ow = Math.round(w * dprOverlay);
      const oh = Math.round(h * dprOverlay);
      if (overlayCanvas.width !== ow || overlayCanvas.height !== oh) {
        overlayCanvas.width = ow;
        overlayCanvas.height = oh;
      }
    };

    syncDimensions();
    resetMission(simRef.current.mission);
    webglRef.current = createGargantuaWebGL(webglCanvas);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      webglRef.current?.dispose();
      webglRef.current = null;
    };
    const handleContextRestored = () => {
      webglRef.current = createGargantuaWebGL(webglCanvas);
    };
    webglCanvas.addEventListener('webglcontextlost', handleContextLost);
    webglCanvas.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver(() => {
      syncDimensions();
    });
    resizeObserver.observe(stageEl);

    let rafId = 0;
    let lastTs = performance.now();
    let lastHudSyncTs = 0;

    const stepSimulation = (dt: number) => {
      const sim = simRef.current;
      const jp = joypadRef.current;
      const { w, h } = sizeRef.current;

      sim.time += dt;
      sim.shake = Math.max(0, sim.shake - dt * 18);
      if (sim.invulnTimer > 0) {
        sim.invulnTimer = Math.max(0, sim.invulnTimer - dt);
      }

      // Update floating particles
      for (let i = sim.particles.length - 1; i >= 0; i -= 1) {
        const pt = sim.particles[i];
        if (!pt) continue;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) {
          sim.particles.splice(i, 1);
        }
      }

      if (sim.status !== 'playing') {
        if (sim.mission === 'docking') {
          sim.enduranceAngle += ((2 * Math.PI * 67) / 60) * 0.42 * dt;
        }
        return;
      }

      const burn = jp.actionA && sim.fuel > 0;
      const rcs = jp.actionB && sim.fuel > 0;

      // -------------------- MISSION 1: DOCKING 67 RPM --------------------
      if (sim.mission === 'docking') {
        const hubX = w * 0.5;
        const hubY = h * 0.42;
        const omegaVisual = ((2 * Math.PI * 67) / 60) * 0.42;
        sim.enduranceAngle += omegaVisual * dt;
        sim.rangerRollPhase += ((2 * Math.PI * sim.rangerRpm) / 60) * 0.42 * dt;
        sim.earthYears += dt * 0.42;

        // Spin sync via RCS & ← →
        if (rcs) {
          const diff = 67.0 - sim.rangerRpm;
          const autoSyncRate = clamp(diff * 2.4, -36, 36);
          sim.rangerRpm = clamp(sim.rangerRpm + (autoSyncRate + jp.x * 38) * dt, 0, 95);
          sim.vx *= Math.exp(-4.2 * dt);
          sim.fuel = Math.max(0, sim.fuel - 3.6 * dt);
        } else {
          // Without RCS held, ← → centers horizontally & nudges spin gently
          sim.rangerRpm = clamp(sim.rangerRpm + jp.x * 16 * dt, 0, 95);
        }

        // Lateral translation to stay centered on the docking axis
        const lateralThrust = jp.x * (rcs ? 145 : 195);
        sim.vx += lateralThrust * dt;

        // Real centrifugal force pushing outward when off-axis while spinning
        const dx = sim.x - hubX;
        const spinFactor = (sim.rangerRpm / 67.0) * (sim.rangerRpm / 67.0);
        const centrifugalAccel = dx * 4.4 * Math.max(0.15, spinFactor);
        sim.vx += centrifugalAccel * dt;

        // Vertical approach toward hub
        if (burn) {
          sim.vy -= 210 * dt;
          sim.fuel = Math.max(0, sim.fuel - 8.5 * dt);
        }
        sim.vy += jp.y * 125 * dt;

        // Gentle space damping
        sim.vx *= Math.exp(-1.55 * dt);
        sim.vy *= Math.exp(-1.75 * dt);

        sim.x = clamp(sim.x + sim.vx * dt, 22, w - 22);
        sim.y = clamp(sim.y + sim.vy * dt, hubY - 8, h - 22);
        sim.angle = -Math.PI * 0.5 + clamp(sim.vx * 0.0022, -0.25, 0.25);

        const dist = Math.hypot(sim.x - hubX, sim.y - hubY);
        const speed = Math.hypot(sim.vx, sim.vy);
        const rpmDiff = Math.abs(sim.rangerRpm - 67.0);
        const aligned = rpmDiff <= 3.2 && Math.abs(sim.x - hubX) <= 13;

        if (dist <= 18) {
          if (aligned && speed <= 82) {
            sim.dockLockProgress = Math.min(1, sim.dockLockProgress + dt / 0.42);
            sim.x = lerp(sim.x, hubX, 7 * dt);
            sim.y = lerp(sim.y, hubY + 6, 7 * dt);
            if (sim.dockLockProgress >= 1) {
              sim.status = 'won';
              spawnParticles(sim, hubX, hubY, 26, '#4ade80', 110, 0.75);
            }
          } else {
            // Hard docking collar bounce
            sim.dockLockProgress = 0;
            sim.dockHits += 1;
            sim.vy = 88;
            sim.vx += (sim.x >= hubX ? 1 : -1) * 55;
            sim.y = hubY + 22;
            sim.shake = 6;
            spawnParticles(sim, sim.x, hubY + 12, 16, '#fbbf24', 95, 0.55);
            if (sim.dockHits >= 3) {
              sim.status = 'lost';
              spawnParticles(sim, sim.x, sim.y, 28, '#ef4444', 130, 0.8);
            }
          }
        } else {
          sim.dockLockProgress = Math.max(0, sim.dockLockProgress - dt * 1.5);
        }

        if (sim.fuel <= 0 && dist > 20 && speed < 8) {
          sim.status = 'lost';
          sim.loseReasonOverride = 'Carburante Δv esaurito prima dell’aggancio assiale.';
        }
        return;
      }

      // -------------------- MISSION 2: ESCAPE MILLER'S PLANET --------------------
      if (sim.mission === 'miller') {
        const altNorm = clamp((h - sim.y) / Math.max(1, h * 0.78), 0, 1);
        const dilationRate = 1.95 * (1 - altNorm * 0.85) + 0.15;
        sim.earthYears += dt * dilationRate;

        // 1.3g downward gravity
        const gravity = 132;
        sim.vy += gravity * dt;

        if (burn) {
          sim.vy -= 265 * dt;
          sim.vx += jp.x * 160 * dt;
          sim.fuel = Math.max(0, sim.fuel - 9.2 * dt);
        } else {
          // Aux RCS directional trim (cannot overcome 1.3g alone without BURN)
          sim.vy += jp.y * 68 * dt;
          sim.vx += jp.x * 185 * dt;
        }

        if (rcs) {
          sim.vx *= Math.exp(-5.0 * dt);
          sim.vy -= 42 * dt;
          sim.fuel = Math.max(0, sim.fuel - 3.0 * dt);
        }

        sim.vx *= Math.exp(-1.8 * dt);
        sim.vy = clamp(sim.vy * Math.exp(-0.45 * dt), -175, 200);
        sim.x = clamp(sim.x + sim.vx * dt, 22, w - 22);
        sim.y = clamp(sim.y + sim.vy * dt, 18, h - 10);
        sim.angle = -Math.PI * 0.5 + clamp(sim.vx * 0.0028, -0.45, 0.45);

        // Rising 1 km tidal wave
        sim.waveY -= 21 * dt;

        // Spawn Roche debris & occasional Δv fuel cells
        sim.millerSpawnTimer -= dt;
        if (sim.millerSpawnTimer <= 0) {
          sim.millerSpawnTimer = 0.72 + Math.random() * 0.45;
          const isFuel = Math.random() < 0.22;
          sim.millerDebris.push({
            x: 26 + Math.random() * (w - 52),
            y: -18,
            vx: (Math.random() - 0.5) * 48,
            vy: isFuel ? 58 : 78 + Math.random() * 48,
            r: isFuel ? 10.5 : 10 + Math.random() * 8,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 3.5,
            kind: isFuel ? 'fuel' : 'debris',
          });
        }

        for (let i = sim.millerDebris.length - 1; i >= 0; i -= 1) {
          const d = sim.millerDebris[i];
          if (!d) continue;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.rot += d.vRot * dt;
          if (d.x < 16 || d.x > w - 16) d.vx *= -1;

          const dist = Math.hypot(d.x - sim.x, d.y - sim.y);
          if (dist < d.r + 13) {
            if (d.kind === 'fuel') {
              sim.fuel = Math.min(100, sim.fuel + 18);
              spawnParticles(sim, d.x, d.y, 14, '#22d3ee', 85, 0.5);
              sim.millerDebris.splice(i, 1);
              continue;
            }
            if (sim.invulnTimer <= 0) {
              sim.invulnTimer = 0.75;
              sim.vy = Math.max(sim.vy + 75, 55);
              sim.fuel = Math.max(0, sim.fuel - 10);
              sim.shake = 5.5;
              spawnParticles(sim, d.x, d.y, 16, '#f59e0b', 100, 0.55);
              sim.millerDebris.splice(i, 1);
              continue;
            }
          }

          if (d.y > h + 30) {
            sim.millerDebris.splice(i, 1);
          }
        }

        // Check win: Endurance orbit at top
        if (sim.y <= h * 0.125) {
          sim.status = 'won';
          spawnParticles(sim, sim.x, sim.y, 26, '#4ade80', 110, 0.75);
          return;
        }

        // Check lose: swallowed by rising tidal wave
        if (sim.y >= sim.waveY - 6) {
          sim.status = 'lost';
          sim.shake = 7;
          spawnParticles(sim, sim.x, sim.waveY, 26, '#38bdf8', 120, 0.8);
        }
        return;
      }

      // -------------------- MISSION 3: MANN'S ICE SLALOM --------------------
      if (sim.mission === 'mann') {
        sim.earthYears += dt * 0.08;

        // RCS capacitor recharge when not held
        if (jp.actionB && sim.rcsHeat < 1) {
          sim.rcsHeat = Math.min(1, sim.rcsHeat + dt * 0.65);
        } else if (!jp.actionB) {
          sim.rcsHeat = Math.max(0, sim.rcsHeat - dt * 0.48);
        }
        const rcsBoostActive = jp.actionB && sim.rcsHeat < 0.96;

        const accelX = 520;
        const accelY = 440;
        sim.vx += jp.x * accelX * dt;
        sim.vy += jp.y * accelY * dt;
        if (burn) {
          sim.vy -= 260 * dt;
          sim.fuel = Math.max(0, sim.fuel - 5.5 * dt);
        } else {
          sim.fuel = Math.min(100, sim.fuel + 8 * dt);
        }

        const damp = rcsBoostActive ? 6.5 : 4.2;
        sim.vx *= Math.exp(-damp * dt);
        sim.vy *= Math.exp(-damp * dt);
        sim.x = clamp(sim.x + sim.vx * dt, 22, w - 22);
        sim.y = clamp(sim.y + sim.vy * dt, h * 0.22, h - 22);
        sim.angle = -Math.PI * 0.5 + clamp(sim.vx * 0.0024, -0.45, 0.45);

        // Spawn solid ice boulders falling under Archimedes
        sim.iceSpawnTimer -= dt;
        if (sim.iceSpawnTimer <= 0) {
          sim.iceSpawnTimer = Math.max(0.36, 0.62 - sim.mannCollected * 0.028);
          const bw = 30 + Math.random() * 34;
          const bh = 18 + Math.random() * 14;
          const tagRoll = Math.random();
          const label =
            tagRoll < 0.16 ? 'ARCHIMEDE' : tagRoll < 0.28 ? '917 kg/m³' : null;
          sim.iceBoulders.push({
            x: 24 + Math.random() * (w - 48),
            y: -26,
            vx: (Math.random() - 0.5) * 32,
            vy: 82 + Math.random() * 48,
            w: bw,
            h: bh,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 1.4,
            label,
            points: buildIcePolygon(bw, bh),
          });
        }

        for (let i = sim.iceBoulders.length - 1; i >= 0; i -= 1) {
          const ice = sim.iceBoulders[i];
          if (!ice) continue;
          // Downward acceleration ~ Archimedes g_net = 7.84 m/s^2 scaled
          ice.vy = Math.min(245, ice.vy + 68 * dt);
          ice.x += ice.vx * dt;
          ice.y += ice.vy * dt;
          ice.rot += ice.vRot * dt;

          const hitR = (ice.w + ice.h) * 0.23 + 11;
          if (
            sim.invulnTimer <= 0 &&
            Math.hypot(ice.x - sim.x, ice.y - sim.y) < hitR
          ) {
            sim.hull -= 1;
            sim.invulnTimer = 1.1;
            sim.shake = 6;
            spawnParticles(sim, ice.x, ice.y, 18, '#bae6fd', 120, 0.55);
            sim.iceBoulders.splice(i, 1);
            if (sim.hull <= 0) {
              sim.status = 'lost';
              return;
            }
            continue;
          }
          if (ice.y > h + 40) {
            sim.iceBoulders.splice(i, 1);
          }
        }

        // Collect Data Nucleus
        const tgt = sim.mannTarget;
        if (tgt) {
          tgt.phase += dt * 4;
          tgt.x += tgt.vx * dt;
          tgt.y += tgt.vy * dt;
          if (tgt.x < 30 || tgt.x > w - 30) tgt.vx *= -1;
          if (tgt.y < h * 0.24 || tgt.y > h * 0.72) tgt.vy *= -1;

          const pickupR = rcsBoostActive ? 40 : 24;
          if (Math.hypot(tgt.x - sim.x, tgt.y - sim.y) < pickupR) {
            sim.mannCollected += 1;
            spawnParticles(sim, tgt.x, tgt.y, 18, '#22d3ee', 105, 0.6);
            if (sim.mannCollected >= 8) {
              sim.status = 'won';
              sim.mannTarget = null;
              return;
            }
            sim.mannTarget = {
              x: 34 + Math.random() * (w - 68),
              y: h * (0.26 + Math.random() * 0.42),
              vx: (Math.random() - 0.5) * 46,
              vy: (Math.random() - 0.5) * 30,
              phase: 0,
              r: 12,
              orbitalAngle: 0,
              orbitalRadius: 0,
              orbitalSpeed: 0,
            };
          }
        }
        return;
      }

      // -------------------- MISSION 4: EVENT HORIZON SLINGSHOT --------------------
      const cx = w * 0.5;
      const cy = h * 0.5;
      const rs = Math.min(w, h) * 0.105;
      const gm = rs * 31_000;

      // Symplectic sub-stepping for crisp Paczynski-Wiita orbital stability
      const substeps = 3;
      const subDt = dt / substeps;
      const stickMag = Math.hypot(jp.x, jp.y);

      if (stickMag > 0.22) {
        const targetAng = Math.atan2(jp.y, jp.x);
        const diff = Math.atan2(
          Math.sin(targetAng - sim.angle),
          Math.cos(targetAng - sim.angle),
        );
        sim.angle += diff * Math.min(1, 12 * dt);
      } else if (Math.hypot(sim.vx, sim.vy) > 4) {
        const prograde = Math.atan2(sim.vy, sim.vx);
        const diff = Math.atan2(
          Math.sin(prograde - sim.angle),
          Math.cos(prograde - sim.angle),
        );
        sim.angle += diff * Math.min(1, 6 * dt);
      }

      for (let s = 0; s < substeps; s += 1) {
        const dx = sim.x - cx;
        const dy = sim.y - cy;
        const { ax, ay } = paczynskiWiitaAccel(dx, dy, gm, rs);

        let thrustX = jp.x * 58;
        let thrustY = jp.y * 58;

        if (burn) {
          thrustX += Math.cos(sim.angle) * 245;
          thrustY += Math.sin(sim.angle) * 245;
        }

        if (rcs) {
          // Circularize: damp radial velocity component relative to Gargantua
          const dist = Math.max(1, Math.hypot(dx, dy));
          const rx = dx / dist;
          const ry = dy / dist;
          const vRad = sim.vx * rx + sim.vy * ry;
          thrustX -= rx * vRad * 3.8;
          thrustY -= ry * vRad * 3.8;
        }

        sim.vx += (ax + thrustX) * subDt;
        sim.vy += (ay + thrustY) * subDt;
        sim.x += sim.vx * subDt;
        sim.y += sim.vy * subDt;
      }

      const rNow = Math.hypot(sim.x - cx, sim.y - cy);
      sim.slingshotHot = rNow < rs * 2.55;
      sim.horizonWarn = rNow < rs * 1.55;

      // Time dilation grows steeply near the horizon
      const dilation = 1.0 / Math.sqrt(clamp(1.0 - (rs * 0.92) / Math.max(rs * 0.98, rNow), 0.04, 1));
      sim.earthYears += dt * dilation * 0.55;

      if (burn) {
        sim.fuel = Math.max(0, sim.fuel - 9.5 * dt);
      } else if (rcs) {
        sim.fuel = Math.max(0, sim.fuel - 4.0 * dt);
      } else {
        // Passive solar/accretion scoop recharge (faster in inner slingshot zone!)
        sim.fuel = Math.min(100, sim.fuel + (sim.slingshotHot ? 9.5 : 4.8) * dt);
      }

      // Record glowing cyan orbit history ribbon
      const lastPt = sim.trail[sim.trail.length - 1];
      if (!lastPt || Math.hypot(sim.x - lastPt.x, sim.y - lastPt.y) > 4.5) {
        sim.trail.push({ x: sim.x, y: sim.y });
        if (sim.trail.length > 68) {
          sim.trail.shift();
        }
      }

      // Update orbiting Data Probes
      for (let i = 0; i < sim.slingshotProbes.length; i += 1) {
        const pr = sim.slingshotProbes[i];
        if (!pr) continue;
        pr.phase += dt * 4.2;
        pr.orbitalAngle += pr.orbitalSpeed * dt;
        pr.x = cx + Math.cos(pr.orbitalAngle) * pr.orbitalRadius;
        pr.y = cy + Math.sin(pr.orbitalAngle) * pr.orbitalRadius;

        const pickupDist = rcs ? 32 : 20;
        if (Math.hypot(pr.x - sim.x, pr.y - sim.y) < pickupDist) {
          const pts = sim.slingshotHot ? 250 : 100;
          sim.score += pts;
          sim.bestSlingshotScore = Math.max(sim.bestSlingshotScore, sim.score);
          sim.probesCollected += 1;
          sim.fuel = Math.min(100, sim.fuel + 25);
          spawnParticles(
            sim,
            pr.x,
            pr.y,
            20,
            sim.slingshotHot ? '#fbbf24' : '#22d3ee',
            105,
            0.65,
          );

          // Respawn probe in a new orbital shell
          const minShell = rs * 1.9;
          const maxShell = Math.min(w, h) * 0.44;
          const nextR = minShell + Math.random() * Math.max(20, maxShell - minShell);
          const nextAng = pr.orbitalAngle + Math.PI * (0.65 + Math.random() * 0.7);
          const dirSign = Math.random() < 0.5 ? 1 : -1;
          pr.orbitalRadius = nextR;
          pr.orbitalAngle = nextAng;
          pr.orbitalSpeed = dirSign * (0.45 + 95 / Math.max(30, nextR));
          pr.x = cx + Math.cos(nextAng) * nextR;
          pr.y = cy + Math.sin(nextAng) * nextR;
        }
      }

      // Check Event Horizon capture
      if (rNow <= rs * 1.04) {
        sim.status = 'lost';
        sim.spaghettifyTimer = 0.5;
        sim.shake = 8;
        sim.loseReasonOverride = null;
        spawnParticles(sim, sim.x, sim.y, 26, '#fbbf24', 120, 0.75);
        return;
      }

      // Check deep-space escape far outside viewport
      const maxEscapeR = Math.max(w, h) * 0.72;
      if (rNow > maxEscapeR) {
        sim.outOfBoundsTimer += dt;
        if (sim.outOfBoundsTimer > 1.8) {
          sim.status = 'lost';
          sim.loseReasonOverride =
            'Velocità di fuga superata: hai lasciato Gargantua (e la trama) alle spalle.';
        }
      } else {
        sim.outOfBoundsTimer = Math.max(0, sim.outOfBoundsTimer - dt * 2);
      }
    };

    const drawOverlay = () => {
      const ctx = overlayCanvas.getContext('2d');
      if (!ctx) return;

      const sim = simRef.current;
      const jp = joypadRef.current;
      const { w, h } = sizeRef.current;
      const dpr = overlayCanvas.width / Math.max(1, w);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Subtle screen shake on collision
      if (sim.shake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * sim.shake,
          (Math.random() - 0.5) * sim.shake,
        );
      }

      // Compute Gargantua coordinates per mission (matches WebGL layer)
      let bhX = w * 0.5;
      let bhY = h * 0.42;
      let horizonR = Math.min(w, h) * 0.135;
      let diskBright = 1.0;

      if (sim.mission === 'miller') {
        const altNorm = clamp((h - sim.y) / Math.max(1, h * 0.78), 0, 1);
        bhX = w * 0.52;
        bhY = h * (0.26 + altNorm * 0.08);
        horizonR = Math.min(w, h) * 0.105;
        diskBright = 0.88;
      } else if (sim.mission === 'mann') {
        bhX = w * 0.76;
        bhY = h * 0.22;
        horizonR = Math.min(w, h) * 0.072;
        diskBright = 0.75;
      } else if (sim.mission === 'slingshot') {
        bhX = w * 0.5;
        bhY = h * 0.5;
        horizonR = Math.min(w, h) * 0.105;
        diskBright = 1.05;
      }

      // WebGL render or Canvas 2D fallback
      const webglOk =
        webglRef.current?.render(
          w,
          h,
          clamp(window.devicePixelRatio || 1, 1, 1.35),
          sim.time,
          bhX / w,
          bhY / h,
          horizonR,
          diskBright,
        ) ?? false;

      if (!webglOk) {
        drawGargantua2DFallback(
          ctx,
          stars2DRef.current,
          w,
          h,
          bhX,
          bhY,
          horizonR,
          sim.time,
          diskBright,
        );
      }

      const burn = jp.actionA && sim.fuel > 0 && sim.status === 'playing';
      const rcs = jp.actionB && sim.fuel > 0 && sim.status === 'playing';

      // -------------------- DRAW MISSION 1: DOCKING 67 RPM --------------------
      if (sim.mission === 'docking') {
        const hubX = w * 0.5;
        const hubY = h * 0.42;
        const ringR = Math.min(w, h) * 0.145;

        // Glowing cyan orbital arc around Gargantua (homage to mockup)
        ctx.save();
        ctx.translate(bhX, bhY + horizonR * 0.82);
        ctx.rotate(-0.18);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.48)';
        ctx.shadowColor = 'rgba(34, 211, 238, 0.7)';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.34, h * 0.17, 0, -0.15, Math.PI + 0.35);
        ctx.stroke();
        ctx.restore();

        // Docking axis corridor lines
        const axisOk = Math.abs(sim.x - hubX) <= 13;
        const rpmDiff = Math.abs(sim.rangerRpm - 67.0);
        const spinOk = rpmDiff <= 3.2;

        ctx.strokeStyle = axisOk ? 'rgba(34, 197, 94, 0.35)' : 'rgba(245, 158, 11, 0.25)';
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(hubX, hubY + 14);
        ctx.lineTo(hubX, h * 0.9);
        ctx.stroke();
        ctx.setLineDash([]);

        // Centrifugal pull vector arrow if off-axis
        const dx = sim.x - hubX;
        if (Math.abs(dx) > 10 && sim.status === 'playing') {
          const dir = Math.sign(dx);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(sim.x + dir * 16, sim.y);
          ctx.lineTo(sim.x + dir * 32, sim.y);
          ctx.lineTo(sim.x + dir * 26, sim.y - 4);
          ctx.moveTo(sim.x + dir * 32, sim.y);
          ctx.lineTo(sim.x + dir * 26, sim.y + 4);
          ctx.stroke();
        }

        // Endurance spinning station
        drawEndurance(
          ctx,
          hubX,
          hubY,
          ringR,
          sim.enduranceAngle,
          0.74,
          spinOk && axisOk,
          sim.dockLockProgress,
        );

        // Spin-Sync Ring Indicator + Roll Phase Marker around Ranger
        ctx.save();
        ctx.translate(sim.x, sim.y);
        ctx.strokeStyle = spinOk ? 'rgba(74, 222, 128, 0.72)' : 'rgba(34, 211, 238, 0.48)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2 * clamp(sim.rangerRpm / 67.0, 0, 1.25));
        ctx.stroke();

        const rx = Math.cos(sim.rangerRollPhase);
        const ry = Math.sin(sim.rangerRollPhase);
        ctx.fillStyle = spinOk ? '#4ade80' : '#22d3ee';
        ctx.beginPath();
        ctx.arc(rx * 22, ry * 22, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (sim.dockHits > 0 && sim.status === 'playing') {
          ctx.fillStyle = '#fbbf24';
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`URTI ${sim.dockHits}/3`, hubX, hubY - ringR - 8);
        }

        const rollScaleX = 0.76 + 0.24 * Math.abs(Math.cos(sim.rangerRollPhase));
        drawRanger(
          ctx,
          sim.x,
          sim.y,
          sim.angle,
          1.0,
          burn,
          jp.left || rcs,
          jp.right || rcs,
          rcs,
          sim.invulnTimer,
          rollScaleX,
          1,
        );
      }

      // -------------------- DRAW MISSION 2: MILLER'S PLANET --------------------
      if (sim.mission === 'miller') {
        // Shallow planetary atmosphere tint fading near top
        const atm = ctx.createLinearGradient(0, h * 0.25, 0, h);
        atm.addColorStop(0, 'rgba(14, 116, 144, 0)');
        atm.addColorStop(0.65, 'rgba(14, 116, 144, 0.16)');
        atm.addColorStop(1, 'rgba(8, 51, 68, 0.55)');
        ctx.fillStyle = atm;
        ctx.fillRect(0, 0, w, h);

        // Endurance waiting in high orbit at top
        const targetY = h * 0.105;
        drawEndurance(ctx, w * 0.5, targetY, 24, sim.time * 0.65, 0.56, true, 0);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(w * 0.5, targetY, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Roche debris & fuel cells
        for (let i = 0; i < sim.millerDebris.length; i += 1) {
          const d = sim.millerDebris[i];
          if (!d) continue;
          ctx.save();
          ctx.translate(d.x, d.y);
          ctx.rotate(d.rot);
          if (d.kind === 'fuel') {
            ctx.fillStyle = 'rgba(34, 211, 238, 0.26)';
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(0, 0, d.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#cffafe';
            ctx.font = '700 8px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Δv', 0, 0.5);
          } else {
            ctx.fillStyle = '#64748b';
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(-d.r, -d.r * 0.3);
            ctx.lineTo(0, -d.r);
            ctx.lineTo(d.r, -d.r * 0.2);
            ctx.lineTo(d.r * 0.7, d.r * 0.9);
            ctx.lineTo(-d.r * 0.6, d.r * 0.8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }

        // Ranger
        drawRanger(
          ctx,
          sim.x,
          sim.y,
          sim.angle,
          0.95,
          burn,
          jp.left || rcs,
          jp.right || rcs,
          rcs,
          sim.invulnTimer,
        );

        // Surging 1 km Tidal Wave wall
        const wy = sim.waveY;
        const waveGrad = ctx.createLinearGradient(0, wy - 28, 0, h + 10);
        waveGrad.addColorStop(0, 'rgba(186, 230, 253, 0.88)');
        waveGrad.addColorStop(0.14, 'rgba(14, 116, 144, 0.86)');
        waveGrad.addColorStop(0.55, 'rgba(8, 47, 73, 0.94)');
        waveGrad.addColorStop(1, 'rgba(3, 18, 30, 0.98)');
        ctx.fillStyle = waveGrad;
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(0, wy);
        for (let wx = 0; wx <= w; wx += 18) {
          const crest = Math.sin(wx * 0.045 + sim.time * 5.2) * 5.5 + Math.cos(wx * 0.09 - sim.time * 3.1) * 3;
          ctx.lineTo(wx, wy + crest);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();

        // White glowing wave crest highlight
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let wx = 0; wx <= w; wx += 18) {
          const crest = Math.sin(wx * 0.045 + sim.time * 5.2) * 5.5 + Math.cos(wx * 0.09 - sim.time * 3.1) * 3;
          if (wx === 0) ctx.moveTo(wx, wy + crest);
          else ctx.lineTo(wx, wy + crest);
        }
        ctx.stroke();

        ctx.fillStyle = 'rgba(224, 242, 254, 0.78)';
        ctx.font = '700 9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('ONDA MAREALE 1.2 KM', 10, Math.min(h - 10, wy + 18));
      }

      // -------------------- DRAW MISSION 3: MANN'S ICE SLALOM --------------------
      if (sim.mission === 'mann') {
        // Icy atmosphere haze + rushing vertical wind lines
        const iceAtm = ctx.createLinearGradient(0, 0, 0, h);
        iceAtm.addColorStop(0, 'rgba(186, 230, 253, 0.14)');
        iceAtm.addColorStop(1, 'rgba(15, 23, 42, 0.28)');
        ctx.fillStyle = iceAtm;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(186, 230, 253, 0.14)';
        ctx.lineWidth = 1;
        for (let s = 0; s < 14; s += 1) {
          const sx = ((s * 67 + 29) % w);
          const sy = ((sim.time * 180 + s * 53) % (h + 40)) - 20;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx, sy + 20);
          ctx.stroke();
        }

        // Target Data Nucleus
        const tgt = sim.mannTarget;
        if (tgt) {
          const pulse = 1 + 0.15 * Math.sin(tgt.phase);
          ctx.save();
          ctx.translate(tgt.x, tgt.y);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.75)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, tgt.r * 1.45 * pulse, 0, Math.PI * 2);
          ctx.stroke();

          ctx.rotate(sim.time * 2.1);
          ctx.fillStyle = '#22d3ee';
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(8, 0);
          ctx.lineTo(0, 10);
          ctx.lineTo(-8, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Falling Solid Ice Cloud Boulders
        for (let i = 0; i < sim.iceBoulders.length; i += 1) {
          const ice = sim.iceBoulders[i];
          if (!ice) continue;
          ctx.save();
          ctx.translate(ice.x, ice.y);
          ctx.rotate(ice.rot);

          const grad = ctx.createLinearGradient(-ice.w * 0.5, -ice.h * 0.5, ice.w * 0.5, ice.h * 0.5);
          grad.addColorStop(0, 'rgba(240, 249, 255, 0.92)');
          grad.addColorStop(0.5, 'rgba(125, 211, 252, 0.78)');
          grad.addColorStop(1, 'rgba(56, 189, 248, 0.65)');
          ctx.fillStyle = grad;
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let p = 0; p < ice.points.length; p += 1) {
            const pt = ice.points[p];
            if (!pt) continue;
            if (p === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          if (ice.label) {
            ctx.fillStyle = 'rgba(224, 242, 254, 0.88)';
            ctx.font = '700 8.5px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(ice.label, ice.x, ice.y - ice.h * 0.68);
          }
        }

        const rcsMagneticActive = rcs && sim.rcsHeat < 0.96;
        if (rcsMagneticActive) {
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.42)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(sim.x, sim.y, 40, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        drawRanger(
          ctx,
          sim.x,
          sim.y,
          sim.angle,
          0.95,
          burn,
          jp.left || rcs,
          jp.right || rcs,
          rcsMagneticActive,
          sim.invulnTimer,
        );
      }

      // -------------------- DRAW MISSION 4: EVENT HORIZON SLINGSHOT --------------------
      if (sim.mission === 'slingshot') {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const rs = horizonR;
        const gm = rs * 31_000;

        // Slingshot 2x bonus zone ring
        ctx.strokeStyle = sim.slingshotHot
          ? 'rgba(245, 158, 11, 0.5)'
          : 'rgba(245, 158, 11, 0.2)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(cx, cy, rs * 2.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing Cyan History Ribbon
        if (sim.trail.length > 1) {
          for (let i = 1; i < sim.trail.length; i += 1) {
            const p0 = sim.trail[i - 1];
            const p1 = sim.trail[i];
            if (!p0 || !p1) continue;
            const alpha = (i / sim.trail.length) * 0.8;
            ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.2 + (i / sim.trail.length) * 1.6;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }

        // Predicted Paczynski-Wiita Trajectory Arc
        if (sim.status === 'playing') {
          let px = sim.x;
          let py = sim.y;
          let pvx = sim.vx;
          let pvy = sim.vy;
          let hitsHorizon = false;
          const predPts: Array<{ x: number; y: number }> = [{ x: px, y: py }];
          for (let k = 0; k < 28; k += 1) {
            const { ax, ay, r } = paczynskiWiitaAccel(px - cx, py - cy, gm, rs);
            if (r <= rs * 1.04) {
              hitsHorizon = true;
              break;
            }
            pvx += ax * 0.042;
            pvy += ay * 0.042;
            px += pvx * 0.042;
            py += pvy * 0.042;
            predPts.push({ x: px, y: py });
          }

          ctx.strokeStyle = hitsHorizon
            ? 'rgba(239, 68, 68, 0.65)'
            : 'rgba(103, 232, 249, 0.42)';
          ctx.setLineDash([3, 4]);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          for (let k = 0; k < predPts.length; k += 1) {
            const pt = predPts[k];
            if (!pt) continue;
            if (k === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Floating Data Probes
        for (let i = 0; i < sim.slingshotProbes.length; i += 1) {
          const pr = sim.slingshotProbes[i];
          if (!pr) continue;
          const inBonus = pr.orbitalRadius < rs * 2.55;
          const pulse = 1 + 0.16 * Math.sin(pr.phase);
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.strokeStyle = inBonus ? 'rgba(251, 191, 36, 0.85)' : 'rgba(34, 211, 238, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, pr.r * 1.35 * pulse, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = inBonus ? '#fbbf24' : '#22d3ee';
          ctx.beginPath();
          ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Spaghettification stretch on horizon loss
        const stretch = sim.status === 'lost' && sim.loseReasonOverride === null ? 1.85 : 1.0;
        drawRanger(
          ctx,
          sim.x,
          sim.y,
          sim.angle,
          0.9,
          burn,
          jp.left || rcs,
          jp.right || rcs,
          rcs,
          sim.invulnTimer,
          1 / stretch,
          stretch,
        );
      }

      drawParticles(ctx, sim.particles);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      stepSimulation(dt);
      drawOverlay();

      const sim = simRef.current;
      if (now - lastHudSyncTs >= 65 || sim.status !== 'playing') {
        lastHudSyncTs = now;
        const meta =
          MISSIONS.find((m) => m.id === sim.mission) ?? MISSIONS[0];
        setHud(computeHud(sim, meta));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      webglCanvas.removeEventListener('webglcontextlost', handleContextLost);
      webglCanvas.removeEventListener('webglcontextrestored', handleContextRestored);
      webglRef.current?.dispose();
      webglRef.current = null;
    };
  }, [resetMission]);

  const activeMeta = MISSIONS.find((m) => m.id === missionId) ?? MISSIONS[0];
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
                padding: '4px 6px',
                borderRadius: 10,
                border: active
                  ? '1px solid rgba(34, 211, 238, 0.72)'
                  : '1px solid rgba(50, 72, 97, 0.75)',
                background: active
                  ? 'rgba(34, 211, 238, 0.16)'
                  : 'rgba(17, 25, 35, 0.88)',
                color: active ? '#67e8f9' : '#94a3b8',
                fontSize: '0.7rem',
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
          onClick={() => resetMission(missionId)}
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

      {/* Unified Tactical Frame: Top HUD + Dual-Layer Spatial Viewport */}
      <div
        style={{
          borderRadius: 16,
          border: '1px solid rgba(56, 189, 248, 0.28)',
          background: '#050910',
          overflow: 'hidden',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Compact Tactical HUD Strip (Mockup Style) */}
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
                  gap: 4,
                  minWidth: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                <span
                  style={{
                    fontSize: '0.62rem',
                    color: '#7c93ad',
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '0.03em',
                  }}
                >
                  {metric.label}
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: '0.78rem',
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
              padding: '3px 9px',
              borderRadius: 999,
              border: `1px solid ${pillStyle.border}`,
              background: pillStyle.bg,
              color: pillStyle.text,
              boxShadow: pillStyle.glow,
              fontSize: '0.66rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              whiteSpace: 'nowrap',
            }}
          >
            {hud.pillText}
          </span>
        </div>

        {/* Dual-Layer Spatial Viewport (WebGL Gargantua + 2D HiDPI Foreground) */}
        <div
          ref={stageRef}
          style={{
            position: 'relative',
            width: '100%',
            height: 'clamp(295px, 41dvh, 342px)',
            background: '#04070d',
            overflow: 'hidden',
          }}
        >
          <canvas
            ref={webglCanvasRef}
            style={{
              display: 'block',
              width: '100%',
              height: '100%',
            }}
          />

          <canvas
            ref={overlayCanvasRef}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
          />

          {/* Subtle Initial Mission Control Cue (fades out once joypad is touched) */}
          {hud.showHint && (
            <div
              style={{
                position: 'absolute',
                left: 10,
                right: 10,
                bottom: 8,
                pointerEvents: 'none',
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  padding: '5px 10px',
                  borderRadius: 999,
                  background: 'rgba(8, 13, 21, 0.82)',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  color: '#bae6fd',
                  fontSize: '0.68rem',
                  fontFamily: 'var(--font-mono)',
                  textAlign: 'center',
                  maxWidth: '100%',
                }}
              >
                {activeMeta.hint}
              </div>
            </div>
          )}

          {/* Mission End Debrief Overlay (Scientific Ironic Verdict + Instant Retry) */}
          {hud.status !== 'playing' && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 14,
                background: 'rgba(4, 7, 13, 0.72)',
                backdropFilter: 'blur(6px)',
                WebkitBackdropFilter: 'blur(6px)',
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: 330,
                  padding: '14px',
                  borderRadius: 14,
                  background: 'linear-gradient(180deg, rgba(17, 25, 35, 0.96), rgba(9, 14, 21, 0.98))',
                  border:
                    hud.status === 'won'
                      ? '1px solid rgba(34, 197, 94, 0.55)'
                      : '1px solid rgba(239, 68, 68, 0.55)',
                  boxShadow: '0 14px 36px rgba(0, 0, 0, 0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {hud.status === 'won' ? (
                    <CheckCircle2 size={18} color="#4ade80" style={{ flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={18} color="#fca5a5" style={{ flexShrink: 0 }} />
                  )}
                  <strong
                    style={{
                      fontSize: '0.88rem',
                      color: hud.status === 'won' ? '#86efac' : '#fecaca',
                      lineHeight: 1.2,
                    }}
                  >
                    {hud.outcomeTitle}
                  </strong>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.78rem',
                    lineHeight: 1.44,
                    color: '#dce8f4',
                  }}
                >
                  {hud.outcomeBody}
                </p>

                {missionId === 'slingshot' && (
                  <div
                    className="mono"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '6px 9px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 34, 0.8)',
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                      fontSize: '0.7rem',
                      color: '#67e8f9',
                    }}
                  >
                    <span>
                      <Orbit size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {hud.metrics[0].value} pts · {simRef.current.probesCollected} sonde
                    </span>
                    <span>BEST {simRef.current.bestSlingshotScore}</span>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, minHeight: 44, padding: '8px 12px', fontSize: '0.84rem' }}
                    onClick={() => resetMission(missionId)}
                  >
                    <RotateCcw size={15} />
                    <span>Riprova</span>
                  </button>

                  {missionId !== 'slingshot' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, minHeight: 44, padding: '8px 12px', fontSize: '0.84rem' }}
                      onClick={advanceMission}
                    >
                      <span>Prossima</span>
                      <ChevronRight size={15} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Virtual Joypad (100% Touch + Keyboard Controls) */}
      <VirtualJoypad
        mode="4way"
        labelA="BURN"
        toneA="amber"
        labelB="RCS"
        toneB="cyan"
        onChange={handleJoypadChange}
      />
    </section>
  );
}
