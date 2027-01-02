import type * as THREE from 'three';
import { drawPostcardTraveler } from './PostcardTraveler';
import { formatJourneySummary, memoryLines } from '../data/starryNightManifest';
import { memoryIds, type PostcardOptions } from '../types/manifest';
import { drawMemoryStamp } from './memoryStamps';
export { drawMemoryStamp };
export { downloadCanvasAsPng } from './downloadCanvas';

export interface StarryNightRenderOptions {
  time?: number;
  missingVortex?: boolean;
  includeTraveler?: boolean;
  restoration?: number;
}

export interface StarryNightTextureOptions {
  width?: number;
  height?: number;
  missingVortex?: boolean;
}

interface FlowStroke {
  nx: number;
  ny: number;
  len: number;
  width: number;
  color: string;
  highlight: string;
  shadow: string;
  phase: number;
  speed: number;
  inVortexMask: number; // 0 = outside central vortex, 1 = core of vortex
  isRiftFill?: boolean;
}

interface StarDef {
  nx: number;
  ny: number;
  radius: number;
  rings: number;
  coreColor: string;
  ringColors: string[];
  isMorningStar?: boolean;
}

interface CottageDef {
  nx: number;
  ny: number;
  w: number;
  h: number;
  roofH: number;
  wallColor: string;
  roofColor: string;
  windows: Array<{ rx: number; ry: number; rw: number; rh: number; lit: boolean }>;
}

interface CachedArtData {
  skyStrokes: FlowStroke[];
  vortexRibbons: FlowStroke[];
  riftStrokes: FlowStroke[];
  mountainStrokes: FlowStroke[];
  hillStrokes: FlowStroke[];
  cypressStrokes: Array<{
    x0: number;
    y0: number;
    cx: number;
    cy: number;
    x1: number;
    y1: number;
    width: number;
    color: string;
    swayAmp: number;
    phase: number;
  }>;
  stars: StarDef[];
  cottages: CottageDef[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes how deeply a normalized point (nx, ny) lies inside the central twin-vortex region.
 * Returns 0 outside, up to 1 in the core.
 */
function vortexRegionWeight(nx: number, ny: number): number {
  const dx = (nx - 0.51) / 0.255;
  const dy = (ny - 0.375) / 0.175;
  const d2 = dx * dx + dy * dy;
  if (d2 >= 1) return 0;
  const t = 1 - Math.sqrt(d2);
  return clamp(t * 1.45, 0, 1);
}

/**
 * Analytical Van Gogh turbulent flow field for the sky of The Starry Night.
 * Combines the iconic primary & secondary interlocking curls with sweeping horizon waves.
 */
function sampleSkyFlow(nx: number, ny: number): { vx: number; vy: number } {
  // Base sweeping west-to-east nocturnal wind wave
  let vx = 0.85;
  let vy = Math.cos(nx * Math.PI * 2.4 - 0.4) * 0.22 - (ny - 0.35) * 0.15;

  // Primary big central vortex at (0.47, 0.365) — swirling upward and curling clockwise
  {
    const cx = 0.47;
    const cy = 0.365;
    const dx = nx - cx;
    const dy = (ny - cy) * 1.25;
    const dist = Math.hypot(dx, dy) + 0.018;
    const influence = Math.exp(-(dist * dist) / 0.032);
    // Swirl tangent + slight inward pull
    const tx = -dy / dist;
    const ty = dx / dist;
    vx += (tx * 2.4 - (dx / dist) * 0.25) * influence;
    vy += (ty * 2.4 - (dy / dist) * 0.25) * influence;
  }

  // Secondary counter-curling eddy at (0.635, 0.425)
  {
    const cx = 0.635;
    const cy = 0.425;
    const dx = nx - cx;
    const dy = (ny - cy) * 1.3;
    const dist = Math.hypot(dx, dy) + 0.016;
    const influence = Math.exp(-(dist * dist) / 0.014);
    const tx = dy / dist;
    const ty = -dx / dist;
    vx += (tx * 2.1 - (dx / dist) * 0.2) * influence;
    vy += (ty * 2.1 - (dy / dist) * 0.2) * influence;
  }

  // Upper sweeping ribbon crest pulling over the left sky into the central vortex
  {
    const bandY = 0.25 + Math.sin(nx * Math.PI * 2.2) * 0.06;
    const distY = Math.abs(ny - bandY);
    const bandInf = Math.exp(-(distY * distY) / 0.012);
    vx += 1.0 * bandInf;
    vy += Math.cos(nx * Math.PI * 2.2) * 0.45 * bandInf;
  }

  // Horizon dawn current flowing smoothly above the Alpilles mountain ridge
  if (ny > 0.5) {
    const hInf = clamp((ny - 0.5) / 0.18, 0, 1);
    const ridgeSlope = Math.cos(nx * Math.PI * 3.1 + 0.7) * 0.18;
    vx = lerp(vx, 1.0, hInf * 0.65);
    vy = lerp(vy, ridgeSlope, hInf * 0.7);
  }

  const mag = Math.hypot(vx, vy) || 1;
  return { vx: vx / mag, vy: vy / mag };
}

function getMountainRidgeY(nx: number): number {
  return (
    0.645 +
    Math.sin(nx * Math.PI * 2.3 + 0.85) * 0.036 +
    Math.sin(nx * Math.PI * 5.2 - 0.4) * 0.016 -
    Math.exp(-Math.pow((nx - 0.82) / 0.18, 2)) * 0.042 -
    Math.exp(-Math.pow((nx - 0.38) / 0.14, 2)) * 0.018
  );
}

function getForegroundHillY(nx: number): number {
  return (
    0.79 +
    Math.sin(nx * Math.PI * 1.9 + 0.25) * 0.045 +
    Math.cos(nx * Math.PI * 4.1) * 0.012
  );
}

let cachedArtData: CachedArtData | null = null;
let cachedLinenCanvas: HTMLCanvasElement | null = null;

function getLinenPatternCanvas(): HTMLCanvasElement | null {
  if (cachedLinenCanvas) return cachedLinenCanvas;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 24;
  c.height = 24;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 24, 24);
  for (let y = 0; y < 24; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,248,230,0.06)' : 'rgba(8,14,32,0.05)';
    ctx.fillRect(0, y, 24, 1);
  }
  for (let x = 0; x < 24; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(255,248,230,0.045)' : 'rgba(8,14,32,0.045)';
    ctx.fillRect(x, 0, 1, 24);
  }
  cachedLinenCanvas = c;
  return c;
}

function buildArtData(): CachedArtData {
  if (cachedArtData) return cachedArtData;
  const rng = mulberry32(18890619); // June 1889 Saint-Rémy seed

  const skyPaletteDeep = ['#0e1f4a', '#162d66', '#1c3b82', '#224a9c', '#2957b8'];
  const skyPaletteMid = ['#244d9c', '#2f62bc', '#3e78c8', '#5386c6', '#6da1d4'];
  const skyPaletteBright = ['#76acd9', '#9bc4e2', '#c8dfea', '#e8ead7', '#f4eedc'];
  const skyPaletteGold = ['#e9d89c', '#f6df8c', '#f2c138'];

  const skyStrokes: FlowStroke[] = [];
  const vortexRibbons: FlowStroke[] = [];
  const riftStrokes: FlowStroke[] = [];

  // 1. Stratified base sky impasto strokes (~980 strokes)
  const cols = 42;
  const rows = 24;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const nx = (c + 0.15 + rng() * 0.7) / cols;
      const ny = (r + 0.15 + rng() * 0.7) / rows * 0.69;
      if (ny > getMountainRidgeY(nx) + 0.01) continue;

      const vWeight = vortexRegionWeight(nx, ny);
      const nearHorizon = clamp((ny - 0.47) / 0.18, 0, 1);

      let color: string;
      let highlight: string;
      let shadow: string;

      if (nearHorizon > 0.35 && rng() < 0.72) {
        color =
          rng() < 0.25
            ? skyPaletteGold[Math.floor(rng() * skyPaletteGold.length)]
            : skyPaletteBright[Math.floor(rng() * skyPaletteBright.length)];
        highlight = '#faf5e4';
        shadow = '#3767a8';
      } else if (vWeight > 0.25) {
        const pick = rng();
        if (pick < 0.34) {
          color = skyPaletteBright[Math.floor(rng() * skyPaletteBright.length)];
          highlight = '#fcf8ec';
          shadow = '#244d96';
        } else if (pick < 0.78) {
          color = skyPaletteMid[Math.floor(rng() * skyPaletteMid.length)];
          highlight = '#9dc6e4';
          shadow = '#122758';
        } else {
          color = skyPaletteDeep[Math.floor(rng() * skyPaletteDeep.length)];
          highlight = '#4a7ec7';
          shadow = '#091433';
        }
      } else {
        const pick = rng();
        if (pick < 0.56) {
          color = skyPaletteDeep[Math.floor(rng() * skyPaletteDeep.length)];
          highlight = '#3e73be';
          shadow = '#091433';
        } else if (pick < 0.9) {
          color = skyPaletteMid[Math.floor(rng() * skyPaletteMid.length)];
          highlight = '#8ab8df';
          shadow = '#102350';
        } else {
          color = skyPaletteBright[Math.floor(rng() * 3)];
          highlight = '#f4eedc';
          shadow = '#1f4488';
        }
      }

      skyStrokes.push({
        nx,
        ny,
        len: 0.024 + rng() * 0.024,
        width: 0.0055 + rng() * 0.0045,
        color,
        highlight,
        shadow,
        phase: rng() * Math.PI * 2,
        speed: 0.35 + rng() * 0.55,
        inVortexMask: vWeight,
      });
    }
  }

  // 2. Hero luminous twin-vortex streamlines (dense iconic cobalt/cerulean/cream spiral ribbons)
  const ribbonSeeds: Array<{ cx: number; cy: number; count: number; maxR: number; dir: number }> = [
    { cx: 0.47, cy: 0.365, count: 220, maxR: 0.21, dir: 1 },
    { cx: 0.635, cy: 0.425, count: 120, maxR: 0.135, dir: -1 },
  ];
  for (const seed of ribbonSeeds) {
    for (let i = 0; i < seed.count; i++) {
      const t = (i + rng() * 0.8) / seed.count;
      const radius = 0.015 + Math.pow(t, 0.78) * seed.maxR;
      const angle = t * Math.PI * 8.5 * seed.dir + rng() * 0.5;
      const nx = seed.cx + Math.cos(angle) * radius;
      const ny = seed.cy + Math.sin(angle) * (radius * 0.74);
      if (nx < 0.04 || nx > 0.96 || ny < 0.05 || ny > 0.62) continue;

      const bandPick = (Math.floor(radius * 55) + i) % 5;
      let color = '#2957b8';
      let highlight = '#a7cde8';
      if (bandPick === 0) {
        color = '#f4eedc';
        highlight = '#fffdf5';
      } else if (bandPick === 1) {
        color = '#8cbce0';
        highlight = '#edf2e6';
      } else if (bandPick === 2) {
        color = '#3b74c6';
        highlight = '#9fc7e6';
      } else if (bandPick === 3) {
        color = '#1d4592';
        highlight = '#588dd1';
      } else {
        color = '#dbe7e3';
        highlight = '#f8f2dc';
      }

      vortexRibbons.push({
        nx,
        ny,
        len: 0.025 + rng() * 0.025,
        width: 0.0052 + rng() * 0.0042,
        color,
        highlight,
        shadow: '#0c1c45',
        phase: angle + rng() * 0.5,
        speed: 0.7 + rng() * 0.5,
        inVortexMask: 1,
      });
    }
  }

  // Sweeping upper-left-to-center main blue-white Milky Way river connecting into the vortex
  for (let i = 0; i < 110; i++) {
    const u = i / 110;
    const baseNx = lerp(0.14, 0.69, u);
    const baseNy =
      0.34 - Math.sin(u * Math.PI * 1.45) * 0.08 + (rng() - 0.5) * 0.08;
    const isBright = i % 3 === 0;
    vortexRibbons.push({
      nx: baseNx,
      ny: baseNy,
      len: 0.028 + rng() * 0.024,
      width: 0.0054 + rng() * 0.0038,
      color: isBright ? '#e6ecdf' : i % 2 === 0 ? '#5c93d1' : '#2552ab',
      highlight: isBright ? '#fffdf5' : '#a8cee9',
      shadow: '#0e204b',
      phase: u * 9 + rng(),
      speed: 0.65 + rng() * 0.35,
      inVortexMask: clamp(vortexRegionWeight(baseNx, baseNy) + 0.35, 0, 1),
    });
  }

  // 3. Stagnant deep-blue rift strokes (shown when missingVortex=true or restoration < 1)
  for (let i = 0; i < 130; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng());
    const nx = 0.51 + Math.cos(a) * rad * 0.23;
    const ny = 0.375 + Math.sin(a) * rad * 0.155;
    riftStrokes.push({
      nx,
      ny,
      len: 0.016 + rng() * 0.018,
      width: 0.0055 + rng() * 0.005,
      color: rng() < 0.65 ? '#0b1838' : '#12244f',
      highlight: '#1d366d',
      shadow: '#060e24',
      phase: rng() * Math.PI * 2,
      speed: 0.04,
      inVortexMask: 1,
      isRiftFill: true,
    });
  }

  // 4. Rolling Alpilles Mountains impasto strokes
  const mountainStrokes: FlowStroke[] = [];
  const mountainColors = ['#11214a', '#172c5e', '#1e3874', '#264486', '#2e4e8d', '#1b2b59'];
  for (let i = 0; i < 240; i++) {
    const nx = rng();
    const topY = getMountainRidgeY(nx);
    const botY = getForegroundHillY(nx) + 0.02;
    const ny = lerp(topY + 0.004, Math.min(botY, topY + 0.14), rng());
    const isCrest = ny - topY < 0.018;
    mountainStrokes.push({
      nx,
      ny,
      len: 0.022 + rng() * 0.024,
      width: 0.0055 + rng() * 0.0045,
      color: isCrest
        ? rng() < 0.55
          ? '#0b1636'
          : '#3d6bb0'
        : mountainColors[Math.floor(rng() * mountainColors.length)],
      highlight: isCrest ? '#73a3d4' : '#3a5fa6',
      shadow: '#081028',
      phase: rng() * Math.PI * 2,
      speed: 0,
      inVortexMask: 0,
    });
  }

  // 5. Foreground hills, fields & olive groves impasto strokes
  const hillStrokes: FlowStroke[] = [];
  const hillColors = ['#182b3a', '#1e3842', '#26474b', '#335243', '#233b5c', '#4a5a3a', '#6d6938'];
  for (let i = 0; i < 280; i++) {
    const nx = rng();
    const topY = getForegroundHillY(nx) - 0.015;
    const ny = lerp(topY, 0.995, rng());
    hillStrokes.push({
      nx,
      ny,
      len: 0.024 + rng() * 0.028,
      width: 0.006 + rng() * 0.005,
      color: hillColors[Math.floor(rng() * hillColors.length)],
      highlight: rng() < 0.3 ? '#9a8c4e' : '#4a7074',
      shadow: '#0c1624',
      phase: rng() * Math.PI * 2,
      speed: 0.08,
      inVortexMask: 0,
    });
  }

  // 6. Iconic 11 stars (including Venus Morning Star at 0.34, 0.54)
  const stars: StarDef[] = [
    // Brilliant Morning Star (Venus) — aligned with manifest hotspot (0.34, 0.54)
    {
      nx: 0.34,
      ny: 0.54,
      radius: 0.021,
      rings: 4,
      coreColor: '#fffdf2',
      ringColors: ['#faf1cc', '#f6df8c', '#c8e0df', '#7eb2d8'],
      isMorningStar: true,
    },
    {
      nx: 0.1,
      ny: 0.17,
      radius: 0.013,
      rings: 3,
      coreColor: '#fff7d6',
      ringColors: ['#f6df8c', '#e6c052', '#7ba9d4'],
    },
    {
      nx: 0.26,
      ny: 0.14,
      radius: 0.012,
      rings: 3,
      coreColor: '#fff9de',
      ringColors: ['#f6df8c', '#e8c766', '#6b9ed1'],
    },
    {
      nx: 0.42,
      ny: 0.11,
      radius: 0.013,
      rings: 3,
      coreColor: '#fffbe6',
      ringColors: ['#f4e29a', '#efc248', '#7ba9d4'],
    },
    {
      nx: 0.58,
      ny: 0.15,
      radius: 0.014,
      rings: 3,
      coreColor: '#fff8db',
      ringColors: ['#f7df87', '#eab93c', '#74a4d2'],
    },
    {
      nx: 0.075,
      ny: 0.39,
      radius: 0.012,
      rings: 2,
      coreColor: '#fff7d6',
      ringColors: ['#f3d67a', '#7aa9d4'],
    },
    {
      nx: 0.255,
      ny: 0.33,
      radius: 0.013,
      rings: 3,
      coreColor: '#fffbe6',
      ringColors: ['#f5e095', '#e4bd4f', '#89b7dc'],
    },
    {
      nx: 0.385,
      ny: 0.255,
      radius: 0.011,
      rings: 2,
      coreColor: '#fff8db',
      ringColors: ['#f6df8c', '#82b1d8'],
    },
    {
      nx: 0.725,
      ny: 0.285,
      radius: 0.014,
      rings: 3,
      coreColor: '#fff9df',
      ringColors: ['#f7df8a', '#ecc044', '#7eaed8'],
    },
    {
      nx: 0.87,
      ny: 0.44,
      radius: 0.012,
      rings: 3,
      coreColor: '#fff7d2',
      ringColors: ['#f5da7d', '#dfb03b', '#6d9dcd'],
    },
    {
      nx: 0.67,
      ny: 0.515,
      radius: 0.011,
      rings: 2,
      coreColor: '#fffbe6',
      ringColors: ['#f4e4a4', '#94bfdf'],
    },
  ];

  // 7. Saint-Rémy / imagined Dutch village cottages nestled below the church steeple
  const cottages: CottageDef[] = [
    {
      nx: 0.365,
      ny: 0.83,
      w: 0.056,
      h: 0.044,
      roofH: 0.025,
      wallColor: '#365878',
      roofColor: '#1a2f52',
      windows: [
        { rx: 0.26, ry: 0.32, rw: 0.18, rh: 0.28, lit: true },
        { rx: 0.62, ry: 0.35, rw: 0.16, rh: 0.25, lit: true },
      ],
    },
    {
      nx: 0.435,
      ny: 0.805,
      w: 0.052,
      h: 0.042,
      roofH: 0.026,
      wallColor: '#416982',
      roofColor: '#1d355e',
      windows: [{ rx: 0.4, ry: 0.34, rw: 0.22, rh: 0.3, lit: true }],
    },
    {
      nx: 0.495,
      ny: 0.825,
      w: 0.048,
      h: 0.04,
      roofH: 0.024,
      wallColor: '#2d4d6e',
      roofColor: '#162847',
      windows: [
        { rx: 0.22, ry: 0.3, rw: 0.18, rh: 0.28, lit: true },
        { rx: 0.6, ry: 0.3, rw: 0.18, rh: 0.28, lit: false },
      ],
    },
    {
      nx: 0.61,
      ny: 0.805,
      w: 0.06,
      h: 0.046,
      roofH: 0.027,
      wallColor: '#3a5d7c',
      roofColor: '#1b3158',
      windows: [
        { rx: 0.22, ry: 0.3, rw: 0.18, rh: 0.3, lit: true },
        { rx: 0.62, ry: 0.3, rw: 0.18, rh: 0.3, lit: true },
      ],
    },
    {
      nx: 0.68,
      ny: 0.835,
      w: 0.064,
      h: 0.048,
      roofH: 0.028,
      wallColor: '#486b7e',
      roofColor: '#213a61',
      windows: [
        { rx: 0.2, ry: 0.34, rw: 0.17, rh: 0.28, lit: true },
        { rx: 0.52, ry: 0.34, rw: 0.17, rh: 0.28, lit: true },
      ],
    },
    {
      nx: 0.755,
      ny: 0.815,
      w: 0.056,
      h: 0.044,
      roofH: 0.026,
      wallColor: '#2e4c6b',
      roofColor: '#17294a',
      windows: [{ rx: 0.42, ry: 0.32, rw: 0.2, rh: 0.3, lit: true }],
    },
    {
      nx: 0.825,
      ny: 0.845,
      w: 0.062,
      h: 0.046,
      roofH: 0.026,
      wallColor: '#3b5c77',
      roofColor: '#1a2f52',
      windows: [
        { rx: 0.25, ry: 0.34, rw: 0.18, rh: 0.28, lit: true },
        { rx: 0.62, ry: 0.34, rw: 0.16, rh: 0.26, lit: true },
      ],
    },
    {
      nx: 0.46,
      ny: 0.895,
      w: 0.072,
      h: 0.052,
      roofH: 0.03,
      wallColor: '#2c4966',
      roofColor: '#152542',
      windows: [
        { rx: 0.22, ry: 0.34, rw: 0.16, rh: 0.28, lit: true },
        { rx: 0.58, ry: 0.34, rw: 0.18, rh: 0.28, lit: true },
      ],
    },
    {
      nx: 0.635,
      ny: 0.89,
      w: 0.076,
      h: 0.054,
      roofH: 0.031,
      wallColor: '#365672',
      roofColor: '#182b4c',
      windows: [
        { rx: 0.24, ry: 0.32, rw: 0.16, rh: 0.28, lit: true },
        { rx: 0.62, ry: 0.32, rw: 0.16, rh: 0.28, lit: true },
      ],
    },
    {
      nx: 0.78,
      ny: 0.905,
      w: 0.068,
      h: 0.048,
      roofH: 0.028,
      wallColor: '#28435e',
      roofColor: '#14233e',
      windows: [{ rx: 0.42, ry: 0.35, rw: 0.2, rh: 0.28, lit: true }],
    },
  ];

  // 8. Towering left foreground Flame Cypress impasto strands (aligned with hotspot 0.17, 0.62)
  const cypressStrokes: CachedArtData['cypressStrokes'] = [];
  const cypressPalette = [
    '#0d1614',
    '#121f1a',
    '#16241d',
    '#1d3024',
    '#243a29',
    '#2f4229',
    '#3e3c24', // subtle warm sienna-olive flame lick
  ];

  // Main towering flame spine + secondary licking side tongues
  const tongues = [
    { baseX: 0.165, topX: 0.172, topY: 0.105, spread: 0.088, count: 165 },
    { baseX: 0.125, topX: 0.115, topY: 0.26, spread: 0.052, count: 70 },
    { baseX: 0.215, topX: 0.228, topY: 0.38, spread: 0.048, count: 65 },
  ];

  for (const tongue of tongues) {
    for (let i = 0; i < tongue.count; i++) {
      const hFrac = rng(); // 0 = base (bottom), 1 = tip (top)
      const y0 = lerp(1.02, tongue.topY + 0.05, hFrac);
      const y1 = Math.max(tongue.topY, y0 - (0.06 + rng() * 0.1));
      const widthAtH = tongue.spread * Math.pow(1 - hFrac * 0.88, 0.75);
      const waveCenter =
        lerp(tongue.baseX, tongue.topX, hFrac) +
        Math.sin(hFrac * Math.PI * 3.1 + tongue.baseX * 15) * 0.015;
      const xOffset = (rng() - 0.5) * 2 * widthAtH;
      const x0 = waveCenter + xOffset;
      const x1 =
        waveCenter +
        xOffset * 0.72 +
        Math.sin((hFrac + 0.12) * Math.PI * 4.5) * 0.014;
      const cx = (x0 + x1) * 0.5 + (rng() - 0.5) * 0.022;
      const cy = (y0 + y1) * 0.5;

      const isEdge = Math.abs(xOffset) > widthAtH * 0.62;
      const color = isEdge && rng() < 0.28
        ? cypressPalette[5 + Math.floor(rng() * 2)]
        : cypressPalette[Math.floor(rng() * 5)];

      cypressStrokes.push({
        x0,
        y0,
        cx,
        cy,
        x1,
        y1,
        width: 0.0055 + (1 - hFrac * 0.5) * 0.0075,
        color,
        swayAmp: Math.pow(hFrac, 1.45) * 0.009,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  cachedArtData = {
    skyStrokes,
    vortexRibbons,
    riftStrokes,
    mountainStrokes,
    hillStrokes,
    cypressStrokes,
    stars,
    cottages,
  };
  return cachedArtData;
}

function drawImpastoStroke(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  lenPx: number,
  widthPx: number,
  color: string,
  highlight: string,
  shadow: string,
  alpha = 1
): void {
  const half = lenPx * 0.5;
  const x0 = x - vx * half;
  const y0 = y - vy * half;
  const x1 = x + vx * half;
  const y1 = y + vy * half;
  // Subtle organic brushstroke curvature
  const nx = -vy;
  const ny = vx;
  const curve = lenPx * 0.11;
  const cx = x + nx * curve;
  const cy = y + ny * curve;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';

  // Shadow bed for thick oil paint relief
  ctx.strokeStyle = shadow;
  ctx.lineWidth = widthPx * 1.12;
  ctx.beginPath();
  ctx.moveTo(x0 + nx * 1.1, y0 + ny * 1.1);
  ctx.quadraticCurveTo(cx + nx * 1.1, cy + ny * 1.1, x1 + nx * 1.1, y1 + ny * 1.1);
  ctx.stroke();

  // Main oil pigment body
  ctx.strokeStyle = color;
  ctx.lineWidth = widthPx;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.stroke();

  // Subtle impasto ridge highlight
  ctx.strokeStyle = highlight;
  ctx.globalAlpha = alpha * 0.42;
  ctx.lineWidth = Math.max(1, widthPx * 0.28);
  ctx.beginPath();
  ctx.moveTo(x0 - nx * widthPx * 0.22, y0 - ny * widthPx * 0.22);
  ctx.quadraticCurveTo(
    cx - nx * widthPx * 0.22,
    cy - ny * widthPx * 0.22,
    x1 - nx * widthPx * 0.22,
    y1 - ny * widthPx * 0.22
  );
  ctx.stroke();

  ctx.restore();
}

function drawStarWithHalos(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  star: StarDef,
  time: number
): void {
  const sx = star.nx * w;
  const sy = star.ny * h;
  const baseR = star.radius * Math.min(w, h);
  const pulse = 1 + Math.sin(time * 1.8 + star.nx * 12) * 0.04;

  // Soft glowing aura
  const aura = ctx.createRadialGradient(sx, sy, baseR * 0.2, sx, sy, baseR * (star.rings * 1.28));
  aura.addColorStop(0, star.isMorningStar ? 'rgba(255,252,226,0.92)' : 'rgba(255,244,195,0.72)');
  aura.addColorStop(0.45, star.isMorningStar ? 'rgba(246,223,140,0.42)' : 'rgba(242,193,56,0.28)');
  aura.addColorStop(1, 'rgba(83,134,198,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(sx, sy, baseR * (star.rings * 1.28), 0, Math.PI * 2);
  ctx.fill();

  // Concentric rings of Van Gogh dashed impasto arcs
  for (let ring = 1; ring <= star.rings; ring++) {
    const r = baseR * (0.95 + ring * 0.82) * pulse;
    const dashes = 8 + ring * 5;
    const rot = time * (ring % 2 === 0 ? 0.16 : -0.12) + star.ny * 10 + ring;
    const strokeW = Math.max(2, baseR * (0.34 - ring * 0.035));
    const color = star.ringColors[Math.min(ring - 1, star.ringColors.length - 1)];

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.9 - ring * 0.12;

    for (let d = 0; d < dashes; d++) {
      const a0 = rot + (d / dashes) * Math.PI * 2;
      const arcSpan = (Math.PI * 2) / dashes * 0.56;
      ctx.beginPath();
      ctx.arc(sx, sy, r, a0, a0 + arcSpan);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Thick bright star core dab
  ctx.save();
  ctx.fillStyle = star.coreColor;
  ctx.beginPath();
  ctx.arc(sx, sy, baseR * 0.62 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCrescentMoon(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number
): void {
  const mx = 0.86 * w;
  const my = 0.2 * h;
  const moonR = Math.min(w, h) * 0.052;
  const pulse = 1 + Math.sin(time * 1.1) * 0.025;

  // Radiant golden-ochre halo bloom
  const glow = ctx.createRadialGradient(mx, my, moonR * 0.3, mx, my, moonR * 3.4);
  glow.addColorStop(0, 'rgba(255,232,120,0.88)');
  glow.addColorStop(0.32, 'rgba(242,193,56,0.48)');
  glow.addColorStop(0.68, 'rgba(201,138,46,0.18)');
  glow.addColorStop(1, 'rgba(41,87,184,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(mx, my, moonR * 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Concentric golden impasto dash halos
  const haloSpecs = [
    { rMul: 1.32, dashes: 18, color: '#fff2b3', wMul: 0.16, speed: 0.1 },
    { rMul: 1.72, dashes: 24, color: '#f6df8c', wMul: 0.15, speed: -0.08 },
    { rMul: 2.15, dashes: 28, color: '#f2c138', wMul: 0.13, speed: 0.06 },
    { rMul: 2.58, dashes: 32, color: '#d49d35', wMul: 0.11, speed: -0.05 },
  ];

  for (const spec of haloSpecs) {
    ctx.save();
    ctx.strokeStyle = spec.color;
    ctx.lineWidth = Math.max(2.2, moonR * spec.wMul);
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.88;
    const rot = time * spec.speed;
    for (let d = 0; d < spec.dashes; d++) {
      const a0 = rot + (d / spec.dashes) * Math.PI * 2;
      const span = ((Math.PI * 2) / spec.dashes) * 0.58;
      ctx.beginPath();
      ctx.arc(mx, my, moonR * spec.rMul * pulse, a0, a0 + span);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Deep golden crescent body (facing left/upward just like Van Gogh's Starry Night)
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(-0.28);

  // Outer chrome yellow disc
  ctx.fillStyle = '#f2b724';
  ctx.beginPath();
  ctx.arc(0, 0, moonR, 0, Math.PI * 2);
  ctx.fill();

  // Warm orange-ochre inner contour crescent
  ctx.fillStyle = '#e5951d';
  ctx.beginPath();
  ctx.arc(0, 0, moonR * 0.94, 0.25, Math.PI * 1.75);
  ctx.fill();

  // Bright chrome/naples inner highlight crescent
  ctx.fillStyle = '#ffe573';
  ctx.beginPath();
  ctx.arc(moonR * 0.08, 0, moonR * 0.84, -Math.PI * 0.62, Math.PI * 0.62);
  ctx.fill();

  // Cutout shadow circle to carve the sharp radiant crescent
  ctx.fillStyle = '#f6df8c';
  ctx.globalAlpha = 0.24;
  ctx.beginPath();
  ctx.arc(-moonR * 0.34, -moonR * 0.08, moonR * 0.72, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.88;
  ctx.fillStyle = '#c8872b';
  ctx.beginPath();
  ctx.arc(-moonR * 0.36, -moonR * 0.08, moonR * 0.68, 0, Math.PI * 2);
  ctx.fill();

  // Dark sky crescent recess for unmistakable crisp moon silhouette
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = '#254a8e';
  ctx.beginPath();
  ctx.arc(-moonR * 0.4, -moonR * 0.1, moonR * 0.58, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawChurchAndVillage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cottages: CottageDef[],
  time: number
): void {
  const unit = Math.min(w, h);

  // Winding pale ochre village lane
  ctx.save();
  ctx.strokeStyle = '#6f8299';
  ctx.lineWidth = unit * 0.014;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.28, h * 0.96);
  ctx.bezierCurveTo(w * 0.45, h * 0.89, w * 0.58, h * 0.87, w * 0.86, h * 0.88);
  ctx.stroke();
  ctx.restore();

  // Small dark blue-green garden trees & hedges tucked around the village
  const trees = [
    { nx: 0.33, ny: 0.81, r: 0.025 },
    { nx: 0.42, ny: 0.85, r: 0.022 },
    { nx: 0.53, ny: 0.86, r: 0.024 },
    { nx: 0.61, ny: 0.855, r: 0.021 },
    { nx: 0.725, ny: 0.87, r: 0.026 },
    { nx: 0.88, ny: 0.82, r: 0.028 },
    { nx: 0.92, ny: 0.87, r: 0.03 },
  ];
  for (const t of trees) {
    ctx.save();
    ctx.fillStyle = '#14262b';
    ctx.beginPath();
    ctx.ellipse(t.nx * w, t.ny * h, t.r * w * 0.9, t.r * h * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2b4f4a';
    ctx.lineWidth = Math.max(1.5, unit * 0.004);
    ctx.beginPath();
    ctx.arc(t.nx * w - 2, t.ny * h - 2, t.r * unit * 0.72, -2.3, 0.2);
    ctx.stroke();
    ctx.restore();
  }

  // Provençal cottages with dark outlines and warm glowing amber windows
  for (let i = 0; i < cottages.length; i++) {
    const c = cottages[i];
    const x = c.nx * w;
    const y = c.ny * h;
    const cw = c.w * w;
    const ch = c.h * h;
    const rh = c.roofH * h;

    ctx.save();
    // Wall body
    ctx.fillStyle = c.wallColor;
    ctx.fillRect(x, y, cw, ch);

    // Subtle impasto wall highlight strokes
    ctx.strokeStyle = '#6f96b3';
    ctx.lineWidth = Math.max(1.2, unit * 0.0028);
    ctx.beginPath();
    ctx.moveTo(x + cw * 0.1, y + ch * 0.25);
    ctx.lineTo(x + cw * 0.1, y + ch * 0.85);
    ctx.stroke();

    // Pitched slate-blue roof
    ctx.fillStyle = c.roofColor;
    ctx.beginPath();
    ctx.moveTo(x - cw * 0.08, y + 1);
    ctx.lineTo(x + cw * 0.48, y - rh);
    ctx.lineTo(x + cw * 1.08, y + 1);
    ctx.closePath();
    ctx.fill();

    // Bold Van Gogh Prussian-black architectural contour lines
    ctx.strokeStyle = '#091229';
    ctx.lineWidth = Math.max(1.6, unit * 0.0032);
    ctx.strokeRect(x, y, cw, ch);
    ctx.beginPath();
    ctx.moveTo(x - cw * 0.08, y + 1);
    ctx.lineTo(x + cw * 0.48, y - rh);
    ctx.lineTo(x + cw * 1.08, y + 1);
    ctx.stroke();

    // Glowing cottage windows
    for (const win of c.windows) {
      if (!win.lit) continue;
      const wx = x + win.rx * cw;
      const wy = y + win.ry * ch;
      const ww = Math.max(3, win.rw * cw);
      const wh = Math.max(4, win.rh * ch);
      const flicker = 0.9 + Math.sin(time * 2.2 + i * 1.7) * 0.1;

      const wg = ctx.createRadialGradient(
        wx + ww * 0.5,
        wy + wh * 0.5,
        1,
        wx + ww * 0.5,
        wy + wh * 0.5,
        ww * 1.9
      );
      wg.addColorStop(0, `rgba(255, 224, 128, ${0.48 * flicker})`);
      wg.addColorStop(1, 'rgba(255, 195, 70, 0)');
      ctx.fillStyle = wg;
      ctx.fillRect(wx - ww * 1.4, wy - wh * 1.4, ww * 3.8, wh * 3.8);

      ctx.fillStyle = '#ffcf6b';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(wx + ww * 0.2, wy + wh * 0.15, ww * 0.55, wh * 0.55);
    }

    ctx.restore();
  }

  // Iconic Dutch-inspired Church & Tall Needle Steeple piercing past the horizon!
  // Positioned at nx = 0.565 (aligned with manifest hotspot 'village' at 0.57, 0.78)
  const cx = w * 0.565;
  const naveTop = h * 0.755;
  const naveBottom = h * 0.855;
  const naveW = w * 0.052;
  const towerW = w * 0.022;
  const spireBaseY = h * 0.67;
  const spireTipY = h * 0.495;

  ctx.save();
  // Church nave
  ctx.fillStyle = '#2b4d74';
  ctx.fillRect(cx - naveW * 0.55, naveTop, naveW * 1.25, naveBottom - naveTop);

  // Nave roof
  ctx.fillStyle = '#182e54';
  ctx.beginPath();
  ctx.moveTo(cx - naveW * 0.62, naveTop + 2);
  ctx.lineTo(cx + naveW * 0.15, naveTop - h * 0.032);
  ctx.lineTo(cx + naveW * 0.76, naveTop + 2);
  ctx.closePath();
  ctx.fill();

  // Bell tower shaft
  ctx.fillStyle = '#335982';
  ctx.fillRect(cx - towerW * 0.5, spireBaseY, towerW, naveBottom - spireBaseY);

  // Tall needle spire rising cleanly into the pale horizon glow
  ctx.fillStyle = '#1d3866';
  ctx.beginPath();
  ctx.moveTo(cx - towerW * 0.62, spireBaseY + 2);
  ctx.lineTo(cx, spireTipY);
  ctx.lineTo(cx + towerW * 0.62, spireBaseY + 2);
  ctx.closePath();
  ctx.fill();

  // Subtle moonlight highlight along right edge of the steeple
  ctx.strokeStyle = '#9fc7e4';
  ctx.lineWidth = Math.max(1.4, unit * 0.0028);
  ctx.beginPath();
  ctx.moveTo(cx, spireTipY);
  ctx.lineTo(cx + towerW * 0.56, spireBaseY);
  ctx.stroke();

  // Crisp Prussian outline
  ctx.strokeStyle = '#081126';
  ctx.lineWidth = Math.max(1.8, unit * 0.0034);
  ctx.beginPath();
  ctx.moveTo(cx - towerW * 0.62, spireBaseY + 2);
  ctx.lineTo(cx, spireTipY);
  ctx.lineTo(cx + towerW * 0.62, spireBaseY + 2);
  ctx.moveTo(cx - towerW * 0.5, spireBaseY);
  ctx.lineTo(cx - towerW * 0.5, naveBottom);
  ctx.moveTo(cx + towerW * 0.5, spireBaseY);
  ctx.lineTo(cx + towerW * 0.5, naveBottom);
  ctx.stroke();

  // Tiny warm arched church window
  ctx.fillStyle = '#ffd478';
  ctx.fillRect(cx - towerW * 0.18, naveTop + (naveBottom - naveTop) * 0.25, towerW * 0.36, h * 0.022);
  ctx.fillRect(cx + naveW * 0.2, naveTop + (naveBottom - naveTop) * 0.35, towerW * 0.32, h * 0.018);

  ctx.restore();
}

function drawFlameCypress(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  strokes: CachedArtData['cypressStrokes'],
  time: number
): void {
  const unit = Math.min(w, h);

  // Dark silhouetted organic core so no stray sky pixels poke harshly through the trunk
  ctx.save();
  const swayTop = Math.sin(time * 0.85) * w * 0.007;
  ctx.fillStyle = '#0e1815';
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h * 1.02);
  ctx.bezierCurveTo(
    w * 0.075,
    h * 0.72,
    w * 0.095,
    h * 0.42,
    w * 0.172 + swayTop,
    h * 0.105
  );
  ctx.bezierCurveTo(
    w * 0.205 + swayTop * 0.6,
    h * 0.34,
    w * 0.245,
    h * 0.65,
    w * 0.258,
    h * 1.02
  );
  ctx.closePath();
  ctx.fill();

  // Flame-like layered thick brushwork sweeping upward toward the stars
  ctx.lineCap = 'round';
  for (const s of strokes) {
    const sway = Math.sin(time * 1.15 + s.phase) * s.swayAmp * w;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = Math.max(2, s.width * unit);
    ctx.beginPath();
    ctx.moveTo(s.x0 * w, s.y0 * h);
    ctx.quadraticCurveTo(
      s.cx * w + sway * 0.6,
      s.cy * h,
      s.x1 * w + sway,
      s.y1 * h
    );
    ctx.stroke();
  }
  ctx.restore();
}

export function drawTravelerSilhouette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number
): void {
  const scale = Math.min(w,h)*.00132;
  const wind = Math.sin(time*2.2)*3;
  ctx.save();
  ctx.translate(w*.305,h*.875);
  ctx.scale(scale,scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(4,12,27,.62)';
  ctx.beginPath();
  ctx.ellipse(-3,1,17,2.7,-.07,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle = '#081528';
  for (const side of [-1,1]) {
    ctx.beginPath();
    ctx.moveTo(side*6,-23);
    ctx.lineTo(side*7,0);
    ctx.lineTo(side*3,0);
    ctx.lineTo(side,-22);
    ctx.fill();
  }
  const cloak = ctx.createLinearGradient(-14,-28,13,-26);
  cloak.addColorStop(0,'#0a254f');
  cloak.addColorStop(.28,'#326ca6');
  cloak.addColorStop(.44,'#17335f');
  cloak.addColorStop(.69,'#295685');
  cloak.addColorStop(.88,'#13386b');
  cloak.addColorStop(1,'#618bb3');
  ctx.fillStyle = cloak;
  ctx.strokeStyle = '#091324';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-4,-44);
  ctx.bezierCurveTo(-13,-42,-8,-30,-18+wind,-15);
  ctx.quadraticCurveTo(-3,-8,13+wind,-14);
  ctx.quadraticCurveTo(10,-39,5,-44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#f2b857';
  ctx.beginPath();
  ctx.moveTo(5,-43);
  ctx.quadraticCurveTo(10,-39,13+wind,-14);
  ctx.stroke();
  ctx.strokeStyle = '#e7c572';
  ctx.beginPath();
  ctx.moveTo(-15+wind,-16);
  ctx.quadraticCurveTo(-4,-11,11+wind,-16);
  ctx.stroke();
  ctx.fillStyle = '#081329';
  ctx.beginPath();
  ctx.ellipse(0,-49,6.5,7,.08,0,Math.PI*2);
  ctx.fill();
  // A single folded ribbon, wide at the neck with a lifted, notched end.
  const scarf = ctx.createLinearGradient(0,-43,58,-48);
  scarf.addColorStop(0,'#db9879');
  scarf.addColorStop(.5,'#ffe5c9');
  scarf.addColorStop(1,'#ffc88e');
  ctx.fillStyle = scarf;
  ctx.strokeStyle = '#624122';
  ctx.lineWidth = .85;
  ctx.beginPath();
  ctx.moveTo(-7,-45);
  ctx.bezierCurveTo(14,-40,16,-54+wind,32,-50+wind);
  ctx.quadraticCurveTo(49,-44,60,-56+wind);
  ctx.lineTo(56,-49+wind);
  ctx.lineTo(62,-50+wind);
  ctx.quadraticCurveTo(49,-38,32,-44+wind);
  ctx.bezierCurveTo(19,-49+wind,14,-36,-7,-40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle='#453748';
  for(let x=-4;x<62;x+=6) {
    ctx.beginPath();ctx.moveTo(x,-56);ctx.lineTo(x+2,-37);ctx.stroke();
  }
  ctx.restore();
  const hair=ctx.createLinearGradient(0,-61,0,-44);
  hair.addColorStop(0,'#fff4bc');
  hair.addColorStop(.48,'#ffca62');
  hair.addColorStop(1,'#bc6839');
  ctx.fillStyle=hair;
  ctx.strokeStyle='#512e28';
  ctx.lineWidth=.62;
  const locks=new Path2D('M-8 -47 Q-11 -52 -7 -56 L-10 -55 Q-7 -59 -2 -58 Q-4 -61 -6 -60 Q-3 -62 0 -59 Q5 -61 9 -56 L6 -57 Q10 -54 9 -49 Q8 -51 7 -51 Q8 -47 5 -44 L5 -46 Q2 -42 -3 -44 L-3 -43 Q-6 -44 -7 -48 Z');
  ctx.fill(locks);ctx.stroke(locks);
  ctx.strokeStyle='#fff0ae';
  ctx.lineWidth=1.15;
  ctx.stroke(new Path2D('M-7 -53 Q-6 -57 -2 -57 M0 -57 Q4 -56 6 -53'));
  ctx.restore();
}

/**
 * Renders (or re-renders) The Starry Night onto an existing HTMLCanvasElement.
 */
export function updateStarryNightCanvas(
  canvas: HTMLCanvasElement,
  options?: StarryNightRenderOptions
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return;

  const time = options?.time ?? 0;
  const restoration =
    options?.restoration !== undefined
      ? clamp(options.restoration, 0, 1)
      : options?.missingVortex
        ? 0
        : 1;
  const includeTraveler = Boolean(options?.includeTraveler);

  const data = buildArtData();
  const unit = Math.min(w, h);

  // 1. Rich Underpainting Sky Base Gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  skyGrad.addColorStop(0, '#0a1738');
  skyGrad.addColorStop(0.42, '#173472');
  skyGrad.addColorStop(0.76, '#2f65b3');
  skyGrad.addColorStop(0.95, '#8fbde0');
  skyGrad.addColorStop(1, '#dce6d8');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Flowing Sky Impasto Brushstrokes
  for (const s of data.skyStrokes) {
    // If inside the vortex zone and un-restored, suppress bright vortex strokes
    const suppress = s.inVortexMask * (1 - restoration);
    if (suppress > 0.72) continue;

    const flowDrift = time * s.speed * 0.008 * (1 - suppress * 0.8);
    const f = sampleSkyFlow(s.nx, s.ny);
    const sx = (s.nx + f.vx * Math.sin(flowDrift + s.phase) * 0.006) * w;
    const sy = (s.ny + f.vy * Math.sin(flowDrift + s.phase) * 0.006) * h;

    drawImpastoStroke(
      ctx,
      sx,
      sy,
      f.vx,
      f.vy,
      s.len * unit,
      Math.max(2, s.width * unit),
      s.color,
      s.highlight,
      s.shadow,
      1 - suppress * 0.85
    );
  }

  // 3. Central Twin-Vortex: either Stagnant Deep-Blue Rift (restoration < 1) or Radiant Swirling Ribbons
  if (restoration < 0.99) {
    const riftAlpha = 1 - restoration;
    ctx.save();
    const riftGrad = ctx.createRadialGradient(
      w * 0.51,
      h * 0.375,
      unit * 0.02,
      w * 0.51,
      h * 0.375,
      w * 0.255
    );
    riftGrad.addColorStop(0, `rgba(7, 15, 38, ${0.95 * riftAlpha})`);
    riftGrad.addColorStop(0.65, `rgba(11, 24, 56, ${0.84 * riftAlpha})`);
    riftGrad.addColorStop(1, 'rgba(13, 27, 62, 0)');
    ctx.fillStyle = riftGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.51, h * 0.375, w * 0.26, h * 0.18, -0.08, 0, Math.PI * 2);
    ctx.fill();

    // Halted fractured short strokes inside the stagnant sky rift
    for (const rs of data.riftStrokes) {
      const angle = rs.phase;
      drawImpastoStroke(
        ctx,
        rs.nx * w,
        rs.ny * h,
        Math.cos(angle),
        Math.sin(angle) * 0.4,
        rs.len * unit,
        Math.max(2, rs.width * unit),
        rs.color,
        rs.highlight,
        rs.shadow,
        0.92 * riftAlpha
      );
    }

    // Faint breathing anomaly rim hinting where the missing swirl belongs
    const rimPulse = 0.22 + Math.sin(time * 2.1) * 0.1;
    ctx.strokeStyle = `rgba(142, 190, 232, ${rimPulse * riftAlpha})`;
    ctx.lineWidth = Math.max(1.5, unit * 0.003);
    ctx.setLineDash([unit * 0.015, unit * 0.012]);
    ctx.beginPath();
    ctx.ellipse(w * 0.51, h * 0.375, w * 0.21, h * 0.135, -0.06, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (restoration > 0.02) {
    for (const vr of data.vortexRibbons) {
      const f = sampleSkyFlow(vr.nx, vr.ny);
      const drift = Math.sin(time * vr.speed + vr.phase) * 0.009 * restoration;
      const sx = (vr.nx + f.vx * drift) * w;
      const sy = (vr.ny + f.vy * drift) * h;

      drawImpastoStroke(
        ctx,
        sx,
        sy,
        f.vx,
        f.vy,
        vr.len * unit * (0.75 + 0.25 * restoration),
        Math.max(2, vr.width * unit),
        vr.color,
        vr.highlight,
        vr.shadow,
        restoration
      );
    }
  }

  // 4. Radiant Crescent Moon & 11 Haloed Stars (including Venus Morning Star)
  drawCrescentMoon(ctx, w, h, time);
  for (const star of data.stars) {
    drawStarWithHalos(ctx, w, h, star, time);
  }

  // 5. Rolling Alpilles Blue Mountain Ridge
  ctx.save();
  ctx.fillStyle = '#132656';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i <= 60; i++) {
    const nx = i / 60;
    ctx.lineTo(nx * w, getMountainRidgeY(nx) * h);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Luminous dawn crest outline along the mountain tops
  ctx.strokeStyle = 'rgba(182, 214, 232, 0.55)';
  ctx.lineWidth = Math.max(2, unit * 0.006);
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const nx = i / 60;
    const my = getMountainRidgeY(nx) * h;
    if (i === 0) ctx.moveTo(nx * w, my);
    else ctx.lineTo(nx * w, my);
  }
  ctx.stroke();
  ctx.restore();

  for (const ms of data.mountainStrokes) {
    const slope =
      (getMountainRidgeY(ms.nx + 0.01) - getMountainRidgeY(ms.nx - 0.01)) / 0.02;
    const mag = Math.hypot(1, slope) || 1;
    drawImpastoStroke(
      ctx,
      ms.nx * w,
      ms.ny * h,
      1 / mag,
      slope / mag,
      ms.len * unit,
      Math.max(2, ms.width * unit),
      ms.color,
      ms.highlight,
      ms.shadow
    );
  }

  // 6. Foreground Rolling Hills & Provençal Valley Base
  ctx.save();
  const hillGrad = ctx.createLinearGradient(0, h * 0.72, 0, h);
  hillGrad.addColorStop(0, '#16294a');
  hillGrad.addColorStop(0.5, '#19323d');
  hillGrad.addColorStop(1, '#11202c');
  ctx.fillStyle = hillGrad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i <= 50; i++) {
    const nx = i / 50;
    ctx.lineTo(nx * w, getForegroundHillY(nx) * h);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  for (const hs of data.hillStrokes) {
    const waveAngle = Math.sin(hs.nx * Math.PI * 3.5 + hs.ny * 6) * 0.35;
    drawImpastoStroke(
      ctx,
      hs.nx * w,
      hs.ny * h,
      Math.cos(waveAngle),
      Math.sin(waveAngle),
      hs.len * unit,
      Math.max(2, hs.width * unit),
      hs.color,
      hs.highlight,
      hs.shadow
    );
  }

  // 7. Quiet Saint-Rémy Village & Needle Church Steeple
  drawChurchAndVillage(ctx, w, h, data.cottages, time);

  // 8. Optional Minimalist Cloaked Traveler Silhouette
  if (includeTraveler) {
    drawTravelerSilhouette(ctx, w, h, time);
  }

  // 9. Towering Left Foreground Flame Cypress (rises heroically over sky & village)
  drawFlameCypress(ctx, w, h, data.cypressStrokes, time);

  // 10. Subtle Woven Linen Canvas Tooth & Museum Varnish Vignette
  const linen = getLinenPatternCanvas();
  if (linen) {
    const pattern = ctx.createPattern(linen, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  const vig = ctx.createRadialGradient(
    w * 0.5,
    h * 0.48,
    unit * 0.35,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(6,10,24,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

/**
 * Creates a fresh HTMLCanvasElement and renders The Starry Night onto it.
 */
export function renderStarryNightCanvas(
  width: number,
  height: number,
  options?: StarryNightRenderOptions
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  updateStarryNightCanvas(canvas, options);
  return canvas;
}

/**
 * Creates a Three.js CanvasTexture of The Starry Night ready for gallery frames & 3D planes.
 */
export function createStarryNightTexture(
  three: Pick<typeof import('three'), 'CanvasTexture' | 'SRGBColorSpace'>,
  options?: StarryNightTextureOptions
): THREE.CanvasTexture {
  const width = options?.width ?? 1024;
  const height = options?.height ?? 820;
  const canvas = renderStarryNightCanvas(width, height, {
    missingVortex: options?.missingVortex ?? false,
    restoration: options?.missingVortex ? 0 : 1,
  });

  const texture = new three.CanvasTexture(canvas);
  texture.colorSpace = three.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Wraps CJK and Latin text cleanly within maxWidth pixels.
 */
function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let current = '';

  for (const ch of text) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawCardstockPaperTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  // Warm archival museum cotton paper base
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#f7f1e4');
  bg.addColorStop(0.5, '#f4ede0');
  bg.addColorStop(1, '#ede4d2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Delicate deterministic cotton paper fibers & subtle speckles
  const rng = mulberry32(20261214);
  ctx.save();
  for (let i = 0; i < 1600; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 0.5 + rng() * 1.1;
    ctx.fillStyle =
      rng() < 0.5
        ? `rgba(130, 112, 84, ${0.03 + rng() * 0.04})`
        : `rgba(255, 252, 245, ${0.12 + rng() * 0.12})`;
    ctx.fillRect(x, y, r * 2.2, r);
  }
  ctx.restore();

  // Subtle embossed outer postcard framing lines
  ctx.save();
  ctx.strokeStyle = 'rgba(138, 118, 86, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.strokeStyle = 'rgba(138, 118, 86, 0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(32, 32, w - 64, h - 64);
  ctx.restore();
}

function drawCommemorativeStampAndPostmark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dateLabel: string
): void {
  const sw = 118;
  const sh = 142;

  ctx.save();

  // Soft shadow behind postage stamp
  ctx.fillStyle = 'rgba(30, 26, 20, 0.12)';
  ctx.fillRect(x + 3, y + 4, sw, sh);

  // Cream perforated stamp paper
  ctx.fillStyle = '#fbf7ee';
  ctx.fillRect(x, y, sw, sh);

  // Scalloped perforation holes along stamp edges
  ctx.fillStyle = '#f2eadb';
  const step = 11;
  for (let px = x + 6; px < x + sw; px += step) {
    ctx.beginPath();
    ctx.arc(px, y, 3.2, 0, Math.PI * 2);
    ctx.arc(px, y + sh, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let py = y + 6; py < y + sh; py += step) {
    ctx.beginPath();
    ctx.arc(x, py, 3.2, 0, Math.PI * 2);
    ctx.arc(x + sw, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stamp inner artwork: deep starry cobalt sky + golden crescent moon
  const ix = x + 11;
  const iy = y + 11;
  const iw = sw - 22;
  const ih = sh - 38;
  const g = ctx.createLinearGradient(ix, iy, ix, iy + ih);
  g.addColorStop(0, '#0f224f');
  g.addColorStop(0.65, '#2553a8');
  g.addColorStop(1, '#4c80c4');
  ctx.fillStyle = g;
  ctx.fillRect(ix, iy, iw, ih);

  // Miniature golden swirl & crescent inside stamp
  ctx.strokeStyle = 'rgba(246, 223, 140, 0.72)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(ix + iw * 0.42, iy + ih * 0.58, 22, 0.4, Math.PI * 1.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ix + iw * 0.42, iy + ih * 0.58, 13, 1.1, Math.PI * 2.2);
  ctx.stroke();

  ctx.fillStyle = '#f5ca45';
  ctx.beginPath();
  ctx.arc(ix + iw * 0.74, iy + ih * 0.28, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#18377a';
  ctx.beginPath();
  ctx.arc(ix + iw * 0.69, iy + ih * 0.25, 8.5, 0, Math.PI * 2);
  ctx.fill();

  // Stamp caption text
  ctx.fillStyle = '#1d325c';
  ctx.font = '600 10px "Georgia", "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.fillText('SAINT-RÉMY · 1889', x + sw * 0.5, y + sh - 11);

  // Circular vintage indigo postmark overlapping left edge of the stamp
  const pmX = x - 34;
  const pmY = y + 66;
  const pmR = 45;

  ctx.save();
  ctx.translate(pmX, pmY);
  ctx.rotate(-0.14);
  ctx.strokeStyle = 'rgba(30, 56, 106, 0.62)';
  ctx.fillStyle = 'rgba(30, 56, 106, 0.68)';

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, pmR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, pmR - 5.5, 0, Math.PI * 2);
  ctx.stroke();

  // Horizontal postmark date band
  ctx.beginPath();
  ctx.moveTo(-pmR + 8, -11);
  ctx.lineTo(pmR - 8, -11);
  ctx.moveTo(-pmR + 8, 11);
  ctx.lineTo(pmR - 8, 11);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '600 10px "Noto Serif SC", "Songti SC", "SimSun", serif';
  ctx.fillText('圣雷米 · 星夜回廊', 0, -17, 54);
  ctx.font = '700 11px "Georgia", monospace';
  ctx.fillText(dateLabel, 0, 4);
  ctx.font = '600 8.5px "Georgia", serif';
  ctx.fillText('STARRY NIGHT', 0, 24);

  // Wavy cancellation lines sweeping across stamp
  ctx.lineWidth = 1.3;
  for (let line = -1; line <= 1; line++) {
    const ly = line * 11;
    ctx.beginPath();
    ctx.moveTo(pmR + 2, ly);
    ctx.bezierCurveTo(pmR + 24, ly - 7, pmR + 46, ly + 7, pmR + 72, ly);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

/** Cover the frame with a centered, undistorted crop of the decoded painting. */
export function drawFramedArtwork(ctx: CanvasRenderingContext2D,
  artwork: HTMLImageElement | HTMLCanvasElement, w: number, h: number) {
  const sw = 'naturalWidth' in artwork ? artwork.naturalWidth : artwork.width;
  const sh = 'naturalHeight' in artwork ? artwork.naturalHeight : artwork.height;
  const scale = Math.min(sw / w, sh / h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(artwork, (sw - w*scale)/2, (sh - h*scale)/2, w*scale, h*scale, 0, 0, w, h);
}

/**
 * Generates a 3200×2000 keepsake memory postcard combining the awakened
 * Starry Night painting (left) with museum cardstock, postmark, Van Gogh quote,
 * and the player's actual journey memories (right).
 */
export function renderMemoryPostcard(options: PostcardOptions): HTMLCanvasElement {
  const W = 1600;
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(2, 2);
  const { manifest, telemetry, traveler } = options;
  const now = new Date();
  const dateLabel =
    options.dateLabel ??
    `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

  // 1. Archival cream cotton cardstock base
  drawCardstockPaperTexture(ctx, W, H);

  // 2. Left side: Museum Mat + Living Impasto Starry Night Painting
  const matX = 58;
  const matY = 66;
  const matW = 804;
  const matH = 868;

  ctx.save();
  ctx.shadowColor = 'rgba(25, 28, 42, 0.16)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = '#fbf8f0';
  ctx.fillRect(matX, matY, matW, matH);
  ctx.restore();

  ctx.strokeStyle = 'rgba(176, 152, 110, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(matX, matY, matW, matH);

  // Inner painting dimensions honoring 92.1 x 73.7 (1.25 : 1) aspect ratio
  const paintX = matX + 24;
  const paintY = matY + 24;
  const paintW = 756;
  const paintH = 605;

  ctx.save();
  ctx.translate(paintX, paintY);
  const artwork = options.artwork ?? renderStarryNightCanvas(paintW, paintH, {
    time: 1.2, missingVortex: false, restoration: 1,
  });
  drawFramedArtwork(ctx, artwork, paintW, paintH);
  if(!options.artwork) artwork.width=artwork.height=0;
  if (traveler) drawPostcardTraveler(ctx, traveler);
  ctx.scale(paintW, paintH);
  const shade = ctx.createRadialGradient(.5,.48,.29,.5,.48,.72);
  shade.addColorStop(0,'rgba(4,13,36,0)');
  shade.addColorStop(.65,'rgba(4,13,36,.045)');
  shade.addColorStop(1,'rgba(4,13,36,.21)');
  ctx.fillStyle = shade;
  ctx.fillRect(0,0,1,1);
  ctx.restore();

  // Thin gilded bevel around artwork
  ctx.strokeStyle = '#c5a463';
  ctx.lineWidth = 2;
  ctx.strokeRect(paintX - 1, paintY - 1, paintW + 2, paintH + 2);

  // Elegant museum label inside the lower white mat beneath the painting
  const labelTop = paintY + paintH + 46;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#132245';
  ctx.font = '600 28px "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", Georgia, serif';
  ctx.fillText(manifest.title, paintX + 4, labelTop);

  ctx.fillStyle = '#4f5d75';
  ctx.font = 'italic 20px "Georgia", "Times New Roman", serif';
  ctx.fillText(manifest.englishTitle, paintX + 148, labelTop - 1);

  ctx.fillStyle = '#6c665b';
  ctx.font = '400 15px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif';
  ctx.fillText(
    `${manifest.artist} · ${manifest.year} · ${manifest.dimensions}`,
    paintX + 4,
    labelTop + 34
  );

  ctx.fillStyle = '#8b7e6a';
  ctx.font = '400 14px "Georgia", "Noto Serif SC", serif';
  ctx.fillText(`现藏于 ${manifest.museum}`, paintX + 4, labelTop + 60);

  // Small gilded star mark bottom-right of mat
  ctx.fillStyle = '#c9963a';
  ctx.font = '18px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText('✦', paintX + paintW - 4, labelTop + 56);

  // 3. Center vertical postcard divider
  const divX = 892;
  ctx.save();
  ctx.strokeStyle = 'rgba(138, 122, 96, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(divX, 74);
  ctx.lineTo(divX, H - 74);
  ctx.stroke();

  ctx.fillStyle = '#f4ede0';
  ctx.beginPath();
  ctx.arc(divX, H * 0.5, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b9934d';
  ctx.font = '14px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦', divX, H * 0.5 + 5);
  ctx.restore();

  // 4. Right side: Authentic Postcard Back (Stamp, Postmark, Quote & Journey Memories)
  const rightX = 928;
  const rightMaxW = 602;

  // Header
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a7248';
  ctx.font = '600 13px "Georgia", "Times New Roman", serif';
  ctx.fillText('STARRY NIGHT CORRIDOR · MEMORY POSTCARD', rightX, 98);

  ctx.fillStyle = '#14264f';
  ctx.font = '600 26px "Noto Serif SC", "Songti SC", "SimSun", serif';
  ctx.fillText('星夜回廊纪念明信片', rightX, 134);

  // Subtle decorative bar under header
  ctx.strokeStyle = '#c7a461';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rightX, 152);
  ctx.lineTo(rightX + 92, 152);
  ctx.stroke();

  // Postage Stamp & Saint-Rémy Postmark in upper right
  drawCommemorativeStampAndPostmark(ctx, W - 180, 68, dateLabel);

  // Van Gogh Hero Quote block
  const quoteY = 236;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 38, 79, 0.045)';
  ctx.fillRect(rightX, quoteY - 34, rightMaxW, 102);
  ctx.fillStyle = '#c9963a';
  ctx.fillRect(rightX, quoteY - 34, 4, 102);

  ctx.fillStyle = '#162954';
  ctx.font = 'italic 600 22px "Noto Serif SC", "Songti SC", "SimSun", Georgia, serif';
  ctx.fillText(`“${manifest.heroQuote}”`, rightX + 20, quoteY + 6);

  ctx.fillStyle = '#5c6678';
  ctx.font = '400 15px "Noto Serif SC", "Songti SC", serif';
  ctx.textAlign = 'right';
  ctx.fillText(`—— ${manifest.heroQuoteAuthor}`, rightX + rightMaxW - 20, quoteY + 46);
  ctx.restore();

  const found=telemetry.discoveredMemories;
  memoryIds.forEach((id,i)=>{
    const x=rightX+(i+.5)*rightMaxW/4;
    const lit=found.includes(id);
    drawMemoryStamp(ctx,id,x,373,49,lit);
    ctx.save();
    ctx.textAlign='center';
    ctx.font='16px "Songti SC","SimSun",serif';
    ctx.fillStyle=lit ? '#74572a' : '#a39784';
    ctx.fillText(manifest.memories[id].stamp,x,446);
    ctx.restore();
  });

  ctx.font='16.5px "Songti SC","SimSun",serif';
  ctx.fillStyle='#24385d';
  let cursorY=484;
  for(const sentence of memoryLines(manifest,telemetry)) {
    // Keep the closing punctuation on the same line across CJK font metrics.
    ctx.fillText(sentence,rightX+2,cursorY,rightMaxW-8);
    ctx.fillStyle='#995e21';
    cursorY+=30;
  }

  ctx.fillStyle='#8a7248';
  ctx.font='600 14px "Songti SC","SimSun",serif';
  const heading=Math.max(548,cursorY+8);
  ctx.fillText('此夜行迹 · YOUR JOURNEY IN SAINT-RÉMY',rightX,heading);
  for(let i=0;i<telemetry.pigments.length;i++) {
    ctx.save();
    ctx.translate(rightX+rightMaxW-18-i*24,heading-5);
    ctx.fillStyle='#bd8424';
    ctx.beginPath();
    for(let j=0;j<8;j++) {
      const a=j*Math.PI/4,r=j%2 ? 2.5 : 9;
      ctx.lineTo(Math.sin(a)*r,Math.cos(a)*r);
    }
    ctx.closePath();ctx.fill();ctx.restore();
  }
  ctx.font='16px "Songti SC","SimSun","Microsoft YaHei",serif';
  const lines=formatJourneySummary(telemetry).flatMap(sentence=>{
    const width=ctx.measureText(sentence).width;
    if(width<=rightMaxW-8) return [sentence];
    const pause=sentence.lastIndexOf('，')+1;
    if(pause && ctx.measureText(sentence.slice(0,pause)).width<=rightMaxW-8 &&
        ctx.measureText(sentence.slice(pause)).width<=rightMaxW-8)
      return [sentence.slice(0,pause),sentence.slice(pause)];
    return wrapTextLines(ctx,sentence,Math.min(rightMaxW-8,width/2+18));
  });
  const spacing=Math.min(32,(790-heading)/lines.length);
  ctx.fillStyle='#24314a';
  ctx.strokeStyle='rgba(154, 138, 112, 0.25)';
  ctx.lineWidth=1;
  lines.forEach((line,i)=>{
    const y=heading+(i+1)*spacing;
    ctx.fillText(line,rightX+2,y);
    ctx.beginPath();
    ctx.moveTo(rightX,y+5);
    ctx.lineTo(rightX+rightMaxW,y+5);
    ctx.stroke();
  });

  // Telemetry keepsake pills bar
  const pillY = 824;
  const stats = [
    `暖窗 ${Math.max(0, Math.round(telemetry.windowsLitCount))}/${Math.max(1, Math.round(telemetry.totalWindows))}`,
    `颜料 ${telemetry.pigments.length}/3`,
    `滑翔风程 ${Math.max(0, Math.round(telemetry.glidedDistance))} m`,
    traveler ? '画中留影 · 已印记' : '纯粹原画 · 纪念版',
  ];

  ctx.save();
  ctx.font = '500 13.5px "Noto Serif SC", "Microsoft YaHei", sans-serif';
  let pillX = rightX;
  for (const label of stats) {
    const tw = ctx.measureText(label).width;
    const pw = tw + 22;
    if (pillX + pw > rightX + rightMaxW + 4) break;
    ctx.fillStyle = 'rgba(26, 51, 102, 0.08)';
    ctx.strokeStyle = 'rgba(26, 51, 102, 0.22)';
    ctx.lineWidth = 1;
    drawRoundedRectPath(ctx, pillX, pillY - 19, pw, 28, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#213a6e';
    ctx.fillText(label, pillX + 11, pillY);
    pillX += pw + 10;
  }
  ctx.restore();

  // Bottom Museum Plaque Footer
  ctx.save();
  ctx.strokeStyle = 'rgba(154, 138, 112, 0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rightX, 868);
  ctx.lineTo(rightX + rightMaxW, 868);
  ctx.stroke();

  ctx.fillStyle = '#6f675a';
  ctx.font = '400 13px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif';
  const plaqueLines = wrapTextLines(ctx, manifest.plaqueText, rightMaxW);
  if(plaqueLines.length===2 && manifest.plaqueText.includes(' · 现藏于')) {
    const [title,museum]=manifest.plaqueText.split(' · 现藏于');
    plaqueLines.splice(0,2,title,'现藏于'+museum);
  }
  plaqueLines.slice(0, 2).forEach((pl, idx) => {
    ctx.fillText(pl, rightX, 894 + idx * 22);
  });
  ctx.restore();

  return canvas;
}
