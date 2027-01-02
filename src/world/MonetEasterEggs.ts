import { EggInstrument } from '../audio/EggInstrument';
import * as T from 'three';
import { barque } from './GardenCraft';
import { ground, soil } from './GardenTerrain';
import { landing } from './PondLife';
import type { MonetWorld } from './MonetWorld';

const { sin, cos, abs, hypot, max, min, PI, random } = Math;
const { clamp, smoothstep, lerp } = T.MathUtils;

import { monetEggKey } from '../gameplay/Journey';
export { monetEggKey };
const WATER_Y = 0.036;

// Verified walkable shoreline coordinates (zero overlap with dew, memories, boat, trees).
const SKIP_SPOT = { x: 6.9, z: 5.8, propX: 6.7, propZ: 5.64, waterX: 6.26, waterZ: 5.45 };
const SKIP_RADIUS = 2.75;
const SKIP_COOLDOWN = 0.85;
const SKIP_LAUNCH = new T.Vector3(6.48, 0.72, 5.55);
const SKIP_BASE_DIR_X = -8.45;
const SKIP_BASE_DIR_Z = 4.08;

const LANTERN_SPOT = { x: -6.55, z: 9.35, propX: -6.22, propZ: 9.22, waterX: -4.95, waterZ: 9.3 };
const LANTERN_RADIUS = 2.75;
const LANTERN_COOLDOWN = 1.0;
const LANTERN_POOL = 6;
const LANTERN_LIFETIME = 30.0;
const LANTERN_FADE_IN = 0.85;
const LANTERN_FADE_OUT = 2.6;

// Verified deep-water south-pond curve (soil < -0.44 everywhere, clear of boat & bridge).
const LANTERN_ROUTE_POINTS = [
  new T.Vector3(-4.75, WATER_Y, 9.3),
  new T.Vector3(-3.4, WATER_Y, 10.5),
  new T.Vector3(-1.2, WATER_Y, 11.6),
  new T.Vector3(1.2, WATER_Y, 11.7),
  new T.Vector3(3.2, WATER_Y, 10.5),
  new T.Vector3(4.2, WATER_Y, 8.3),
  new T.Vector3(3.6, WATER_Y, 5.9),
  new T.Vector3(1.7, WATER_Y, 4.2),
  new T.Vector3(-0.5, WATER_Y, 3.85),
  new T.Vector3(-2.3, WATER_Y, 4.9),
  new T.Vector3(-3.2, WATER_Y, 6.0),
];

export const FROG_COUNT = 3;
const FROG_PROX_RADIUS = 4.0;
const FROG_INTERACT_RADIUS = 4.2;
const FROG_GLOBAL_COOLDOWN = 0.45;
const FROG_EACH_COOLDOWN = 1.5;
const CROUCH = 0.14, LEAP = 0.52, LAND = 0.26;
const UP = new T.Vector3(0, 1, 0);

const RIPPLE_POOL = 18;
const DROP_POOL = 42;

type EggId = 'skip' | 'lantern' | 'frog';

interface EggSave {
  found: EggId[];
  skips: number;
  bestSkip: number;
  lanterns: number;
  hops: number;
}

interface LilyPad {
  x: number;
  y: number;
  z: number;
  r: number;
}

interface Ripple {
  mesh: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>;
  age: number;
  life: number;
  startR: number;
  endR: number;
  baseOpacity: number;
}

interface Drop {
  p: T.Vector3;
  v: T.Vector3;
  age: number;
  life: number;
  size: number;
  color: number;
}

interface ActiveSkip {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  bouncesLeft: number;
  bounceIndex: number;
  totalBounces: number;
  segTime: number;
  segDur: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  spin: number;
  arcH: number;
}

interface Lantern {
  group: T.Group;
  petalMat: T.MeshLambertMaterial;
  coreMat: T.MeshBasicMaterial;
  glowMat: T.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  phase: number;
  speedMul: number;
  swayAmp: number;
  hueShift: number;
}

interface Frog {
  group: T.Group;
  body: T.Group;
  hindL: T.Mesh;
  hindR: T.Mesh;
  padIndex: number;
  fromPad: number;
  toPad: number;
  throat: T.Mesh;
  phase: 'idle' | 'crouch' | 'leap' | 'land';
  age: number;
  startYaw: number;
  arcH: number;
  hopOnly: number;
  yaw: number;
  targetYaw: number;
  cooldown: number;
  breathPhase: number;
  ambientRingAt: number;
}

const barqueCos = cos(barque.yaw);
const barqueSin = sin(barque.yaw);

function nearBarque(x: number, z: number, pad = 0.85): boolean {
  const dx = x - barque.x;
  const dz = z - barque.z;
  const u = barqueCos * dx - barqueSin * dz;
  const v = barqueSin * dx + barqueCos * dz;
  return abs(u) < 0.85 + pad && abs(v) < 2.05 + pad;
}

function defaultSave(): EggSave {
  return { found: [], skips: 0, bestSkip: 0, lanterns: 0, hops: 0 };
}

function loadSave(): EggSave {
  if (typeof localStorage === 'undefined') return defaultSave();
  try {
    const raw = localStorage.getItem(monetEggKey);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<EggSave>;
    const found = Array.isArray(parsed.found)
      ? parsed.found.filter((k): k is EggId => k === 'skip' || k === 'lantern' || k === 'frog')
      : [];
    return {
      found: Array.from(new Set(found)),
      skips: typeof parsed.skips === 'number' && Number.isFinite(parsed.skips) ? max(0, parsed.skips) : 0,
      bestSkip: typeof parsed.bestSkip === 'number' && Number.isFinite(parsed.bestSkip) ? max(0, parsed.bestSkip) : 0,
      lanterns: typeof parsed.lanterns === 'number' && Number.isFinite(parsed.lanterns) ? max(0, parsed.lanterns) : 0,
      hops: typeof parsed.hops === 'number' && Number.isFinite(parsed.hops) ? max(0, parsed.hops) : 0,
    };
  } catch {
    return defaultSave();
  }
}

function persistSave(data: EggSave): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(monetEggKey, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

class EggAudio extends EggInstrument {
  private noise?: AudioBuffer;
  private ensure() {
    const ctx=this.ensureContext();
    if(ctx && !this.noise) {
      const buf=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.25),ctx.sampleRate);
      const ch=buf.getChannelData(0);
      for(let i=0;i<ch.length;i++) ch[i]=random()*2-1;
      this.noise=buf;
    }
    return ctx;
  }

  skipBounce(bounceIdx: number): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitch = [340, 415, 505, 610, 740][min(4, max(0, bounceIdx))];

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.48, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.9, now + 0.14);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.095, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(g).connect(this.output!);
    this.track(osc,g);
    osc.start(now);
    osc.stop(now + 0.2);

    if (this.noise) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(pitch * 3.1, now);
      bp.Q.value = 2.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.042, now + 0.006);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      src.connect(bp).connect(ng).connect(this.output!);
      this.track(src,bp,ng);
      src.start(now);
      src.stop(now + 0.11);
    }
  }

  fiveSkipChord(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Gentle Impressionist Dmaj9 shimmer (D5, F#5, A5, E6).
    const freqs = [587.33, 739.99, 880, 1318.51];
    freqs.forEach((f, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.045 - i * 0.006, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
      osc.connect(g).connect(this.output!);
      this.track(osc,g);
      osc.start(t);
      osc.stop(t + 1.1);
    });
  }

  lanternLaunch(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.noise) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1600, now);
      hp.frequency.exponentialRampToValueAtTime(920, now + 0.18);
      hp.Q.value = 1.1;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.028, now + 0.035);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      src.connect(hp).connect(ng).connect(this.output!);
      this.track(src,hp,ng);
      src.start(now);
      src.stop(now + 0.24);
    }

    const notes = [440, 587.33];
    notes.forEach((f, i) => {
      const t = now + 0.06 + i * 0.11;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055 - i * 0.01, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      osc.connect(g).connect(this.output!);
      this.track(osc,g);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }

  frogCroak(frogIdx: number, reply = false): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = [196, 233.08, 261.63][frogIdx % 3] * (reply ? 1.25 : 1);

    for (let pulse = 0; pulse < 2; pulse++) {
      const t = now + pulse * 0.088;
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base * (pulse ? 1.16 : 0.94), t);
      osc.frequency.exponentialRampToValueAtTime(base * (pulse ? 1.32 : 1.08), t + 0.062);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(base * 2.2, t);
      bp.Q.value = 3.2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(reply ? 0.055 : 0.072, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      osc.connect(bp).connect(g).connect(this.output!);
      this.track(osc,bp,g);
      osc.start(t);
      osc.stop(t + 0.11);
    }

    // Soft wooden marimba ping on top so it stays Impressionist and gentle.
    const ping = ctx.createOscillator();
    const pg = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(base * (reply ? 4 : 3), now + 0.02);
    pg.gain.setValueAtTime(0.0001, now + 0.02);
    pg.gain.linearRampToValueAtTime(0.024, now + 0.032);
    pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    ping.connect(pg).connect(this.output!);
    this.track(ping,pg);
    ping.start(now + 0.02);
    ping.stop(now + 0.3);
  }

  dispose() {
    this.noise=undefined;
    super.dispose();
  }
}

export class MonetEasterEggs {
  readonly group = new T.Group();
  readonly audio = new EggAudio();
  notify?: (text:string,seconds:number)=>void;
  private readonly save: EggSave;
  private readonly lanternCurve: T.CatmullRomCurve3;
  private readonly ripples: Ripple[] = [];
  private rippleIdx = 0;
  private readonly drops: Drop[] = [];
  private dropIdx = 0;
  private dropMesh?: T.InstancedMesh;
  private readonly dummy = new T.Object3D();
  private readonly tmpColor = new T.Color();
  private readonly tmpPos = new T.Vector3();
  private readonly tmpTan = new T.Vector3();

  private skipStone?: T.Mesh<T.CylinderGeometry, T.MeshLambertMaterial>;
  private skipCue?: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>;
  private skipGlints: { mesh: T.Mesh; baseX: number; baseZ: number; phase: number }[] = [];
  private lanternCue?: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>;
  private idleLanternCore?: T.MeshBasicMaterial;
  private readonly lanterns: Lantern[] = [];

  private readonly pads: LilyPad[] = [];
  private readonly frogs: Frog[] = [];
  private frogGlobalCD = 0;
  private recentHops: number[] = [];
  private readonly timers: number[] = [];

  private readonly activeSkip: ActiveSkip = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    bouncesLeft: 0,
    bounceIndex: 0,
    totalBounces: 0,
    segTime: 0,
    segDur: 0.35,
    startX: 0,
    startZ: 0,
    endX: 0,
    endZ: 0,
    spin: 0,
    arcH: 0.3,
  };

  private skipCD = 0;
  private lanternCD = 0;
  private time = 0;
  private planted = false;
  private disposed = false;
  private visible = false;
  private filming = false;
  private blocked?: boolean;
  private readonly playerPos = new T.Vector3();
  private hasPlayerPos = false;
  private throwSeed = 0;
  constructor(private readonly world: MonetWorld) {
    this.group.name = '吉维尼 · 池畔';
    this.save = loadSave();
    this.lanternCurve = new T.CatmullRomCurve3(LANTERN_ROUTE_POINTS, false, 'centripetal', 0.5);
  }

  plant(): void {
    if (this.planted || this.disposed) return;
    this.planted = true;
    this.buildSkipShore();
    this.buildLanternDock();
    this.buildEffects();
    this.buildFrogs();
    this.world.group.add(this.group);
  }

  private buildSkipShore(): void {
    const baseY = ground(SKIP_SPOT.propX, SKIP_SPOT.propZ);
    const pile = new T.Group();
    pile.name = '桥畔石子堆';

    const pebbleGeo = new T.SphereGeometry(1, 9, 6);
    const palette = [0x8ea09c, 0xa89b82, 0x76857f, 0xc3b49b, 0x86919c, 0x9fa99c, 0xb6a488];
    const offsets: [number, number, number, number, number, number][] = [
      [0, 0.025, 0, 0.14, 0.036, 0.11],
      [0.14, 0.022, 0.07, 0.11, 0.03, 0.09],
      [-0.13, 0.022, 0.06, 0.12, 0.032, 0.095],
      [0.05, 0.024, -0.12, 0.105, 0.028, 0.085],
      [-0.08, 0.055, -0.02, 0.1, 0.028, 0.082],
      [0.04, 0.056, 0.03, 0.092, 0.024, 0.075],
      [-0.01, 0.082, 0.0, 0.076, 0.021, 0.062],
    ];
    offsets.forEach(([ox, oy, oz, sx, sy, sz], i) => {
      const m = new T.Mesh(
        pebbleGeo,
        new T.MeshLambertMaterial({ color: palette[i % palette.length] }),
      );
      m.scale.set(sx, sy, sz);
      m.position.set(SKIP_SPOT.propX + ox, baseY + oy - 0.015, SKIP_SPOT.propZ + oz);
      m.rotation.y = i * 1.13;
      m.layers.enable(1);
      pile.add(m);
    });

    // Subtle shimmer cue resting on the nearby water edge.
    const cueGeo = new T.RingGeometry(0.18, 0.25, 24).rotateX(-PI / 2);
    const cueMat = new T.MeshBasicMaterial({
      color: 0x9ef0df,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: T.DoubleSide,
    });
    const cue = new T.Mesh(cueGeo, cueMat);
    cue.position.set(SKIP_SPOT.waterX, WATER_Y + 0.012, SKIP_SPOT.waterZ);
    pile.add(cue);
    this.skipCue = cue;

    const stoneGeo = new T.CylinderGeometry(0.085, 0.085, 0.024, 12);
    const stoneMat = new T.MeshLambertMaterial({ color: 0xe6e0d0, transparent: true });
    const stone = new T.Mesh(stoneGeo, stoneMat);
    stone.visible = false;
    pile.add(stone);
    this.skipStone = stone;

    // Tiny pearlescent floating water glints along the start of the lane.
    const glintGeo = new T.CircleGeometry(0.045, 8).rotateX(-PI / 2);
    for (let i = 0; i < 4; i++) {
      const g = new T.Mesh(
        glintGeo,
        new T.MeshBasicMaterial({
          color: i % 2 ? 0xffd2e0 : 0xa5f5e5,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        }),
      );
      const bx = SKIP_SPOT.waterX - i * 0.42;
      const bz = SKIP_SPOT.waterZ + i * 0.2;
      g.position.set(bx, WATER_Y + 0.016, bz);
      pile.add(g);
      this.skipGlints.push({ mesh: g, baseX: bx, baseZ: bz, phase: i * 1.45 });
    }

    this.group.add(pile);
  }

  private buildLanternDock(): void {
    const baseY = ground(LANTERN_SPOT.propX, LANTERN_SPOT.propZ);
    const tray = new T.Group();
    tray.name = '折纸荷花灯';

    // Low weathered cedar tray resting solidly on the bank beside the mooring.
    const board = new T.Mesh(
      new T.BoxGeometry(0.56, 0.045, 0.46),
      new T.MeshLambertMaterial({ color: 0x7c6244 }),
    );
    board.position.set(LANTERN_SPOT.propX, baseY + 0.022, LANTERN_SPOT.propZ);
    board.rotation.y = 0.28;
    tray.add(board);

    const idleLantern = this.createLanternInstance(0);
    idleLantern.group.visible = true;
    idleLantern.group.position.set(LANTERN_SPOT.propX, baseY + 0.044, LANTERN_SPOT.propZ);
    idleLantern.group.scale.setScalar(1.05);
    this.idleLanternCore = idleLantern.coreMat;
    tray.add(idleLantern.group);

    // Warm golden ambient ring on the water right off the mooring launch point.
    const cueGeo = new T.RingGeometry(0.2, 0.28, 24).rotateX(-PI / 2);
    const cueMat = new T.MeshBasicMaterial({
      color: 0xffd788,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: T.DoubleSide,
    });
    const cue = new T.Mesh(cueGeo, cueMat);
    cue.position.set(LANTERN_SPOT.waterX, WATER_Y + 0.012, LANTERN_SPOT.waterZ);
    tray.add(cue);
    this.lanternCue = cue;

    // Pooled active lanterns drifting on the pond.
    for (let i = 0; i < LANTERN_POOL; i++) {
      const l = this.createLanternInstance(i + 1);
      l.group.visible = false;
      tray.add(l.group);
      this.lanterns.push(l);
    }

    this.group.add(tray);
  }

  private createLanternInstance(seed: number): Lantern {
    const g = new T.Group();
    const baseMat = new T.MeshLambertMaterial({
      color: 0xb78b56,
      transparent: true,
      opacity: 1,
    });
    const base = new T.Mesh(new T.CylinderGeometry(0.145, 0.115, 0.036, 8), baseMat);
    base.position.y = 0.016;
    g.add(base);

    const petalTint = [0xffc4d2, 0xffe4c4, 0xf7b2cf][seed % 3];
    const petalMat = new T.MeshLambertMaterial({
      color: petalTint,
      emissive: 0x6b3a1c,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.94,
      side: T.DoubleSide,
    });
    const outerGeo = new T.ConeGeometry(0.068, 0.165, 4);
    outerGeo.scale(0.95, 1, 0.24);
    outerGeo.translate(0, 0.078, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      const m = new T.Mesh(outerGeo, petalMat);
      m.position.set(cos(a) * 0.088, 0.025, sin(a) * 0.088);
      m.rotation.order = 'YXZ';
      m.rotation.y = -a + PI / 2;
      m.rotation.x = 0.92;
      g.add(m);
    }
    const innerGeo = new T.ConeGeometry(0.052, 0.135, 4);
    innerGeo.scale(0.9, 1, 0.24);
    innerGeo.translate(0, 0.064, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2 + 0.35;
      const m = new T.Mesh(innerGeo, petalMat);
      m.position.set(cos(a) * 0.05, 0.032, sin(a) * 0.05);
      m.rotation.order = 'YXZ';
      m.rotation.y = -a + PI / 2;
      m.rotation.x = 0.56;
      g.add(m);
    }

    const coreMat = new T.MeshBasicMaterial({
      color: 0xffe9a3,
      transparent: true,
      opacity: 0.95,
    });
    const core = new T.Mesh(new T.SphereGeometry(0.042, 8, 6), coreMat);
    core.position.y = 0.085;
    g.add(core);

    // Painted water reflection glow disc directly beneath the lantern (zero point-light cost).
    const glowMat = new T.MeshBasicMaterial({
      color: 0xffc86b,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    const glow = new T.Mesh(new T.CircleGeometry(0.38, 16).rotateX(-PI / 2), glowMat);
    glow.position.y = -0.008;
    g.add(glow);

    g.traverse(child => child.layers.enable(1));
    return {
      group: g,
      petalMat,
      coreMat,
      glowMat,
      active: false,
      age: 0,
      life: LANTERN_LIFETIME,
      phase: seed * 1.73,
      speedMul: 0.9 + (seed % 3) * 0.08,
      swayAmp: 0.14 + (seed % 2) * 0.06,
      hueShift: seed * 0.61,
    };
  }

  private buildEffects(): void {
    const ringGeo = new T.RingGeometry(0.84, 1.0, 28).rotateX(-PI / 2);
    for (let i = 0; i < RIPPLE_POOL; i++) {
      const mat = new T.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffb8d4 : i % 3 === 1 ? 0x92f0df : 0xffe39a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const mesh = new T.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.ripples.push({ mesh, age: 99, life: 1.4, startR: 0.08, endR: 1.4, baseOpacity: 0.72 });
    }

    const dropGeo = new T.SphereGeometry(0.028, 6, 5);
    // The local +Y pole leads the flight. Taper the trailing half.
    const vertices = dropGeo.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const width = 1 - .55*smoothstep(-vertices.getY(i), 0, .028);
      vertices.setX(i,vertices.getX(i)*width);
      vertices.setZ(i,vertices.getZ(i)*width);
    }
    dropGeo.computeVertexNormals();
    const dropMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const dropMesh = new T.InstancedMesh(dropGeo, dropMat, DROP_POOL);
    dropMesh.name = '水花涟滴';
    dropMesh.frustumCulled = false;
    dropMesh.count = 0;
    dropMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    dropMesh.setColorAt(0, this.tmpColor.setHex(0xfff5dc));
    if (dropMesh.instanceColor) dropMesh.instanceColor.setUsage(T.DynamicDrawUsage);
    this.dropMesh = dropMesh;
    this.group.add(dropMesh);

    for (let i = 0; i < DROP_POOL; i++) {
      this.drops.push({
        p: new T.Vector3(),
        v: new T.Vector3(),
        age: 99,
        life: 0.6,
        size: 1,
        color: 0xfff5dc,
      });
    }
  }

  private buildFrogs(): void {
    // Gather REAL flower-free floating lily pads directly from the planted pond mesh.
    const padObj = this.world.group.getObjectByName('莲叶 · 卷边与放射脉');
    if (padObj instanceof T.InstancedMesh) {
      const blossom = padObj.geometry.getAttribute('blossom');
      const m = new T.Matrix4();
      for (let i = 1; i < padObj.count; i += 2) {
        if (blossom && blossom.getX(i) > 0.5) continue;
        padObj.getMatrixAt(i, m);
        const x = m.elements[12];
        const y = m.elements[13];
        const z = m.elements[14];
        const r = hypot(m.elements[0], m.elements[2]);
        if (abs(x) > 6.2 || z < 2.4 || z > 14.8 || r < 0.25) continue;
        if (soil(x, z) > -0.1 || landing(x, z) || nearBarque(x, z, 0.55)) continue;
        if (hypot(x - this.world.dew.x, z - this.world.dew.z) < 1.15) continue;
        this.pads.push({ x, y, z, r });
      }
    }

    if (this.pads.length === 0) return;

    // Choose up to FROG_COUNT well-spaced initial pads visible from spawn/bridge/shore.
    const desired: [number, number][] = [
      [-0.68, 8.28],
      [2.53, 9.35],
      [1.43, 6.62],
    ];
    const picked: number[] = [];
    for (const [tx, tz] of desired) {
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < this.pads.length; i++) {
        if (picked.includes(i)) continue;
        const p = this.pads[i];
        const tooClose = picked.some((j) => hypot(p.x - this.pads[j].x, p.z - this.pads[j].z) < 1.9);
        if (tooClose) continue;
        const d = hypot(p.x - tx, p.z - tz);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      if (best >= 0) picked.push(best);
    }
    while (picked.length < min(FROG_COUNT, this.pads.length)) {
      const idx = this.pads.findIndex((_, i) => !picked.includes(i));
      if (idx < 0) break;
      picked.push(idx);
    }

    const bodyTones = [0x4c8d4f, 0x5c9c56, 0x3f7c54];
    const spotTones = [0x8dc269, 0x99cc73, 0x76b064];
    picked.forEach((padIndex, i) => {
      const frog = this.createFrogMesh(bodyTones[i % 3], spotTones[i % 3], padIndex, i);
      const pad = this.pads[padIndex];
      frog.group.position.set(pad.x, pad.y + 0.012, pad.z);
      frog.yaw = frog.targetYaw = i * 2.1 + 0.4;
      frog.group.rotation.y = frog.yaw;
      this.group.add(frog.group);
      this.frogs.push(frog);
    });
  }

  private createFrogMesh(bodyHex: number, spotHex: number, padIndex: number, idx: number): Frog {
    const group = new T.Group();
    group.name = `荷叶蛙${idx + 1}`;
    const body = new T.Group();
    group.add(body);

    const bodyMat = new T.MeshLambertMaterial({ color: bodyHex });
    const spotMat = new T.MeshLambertMaterial({ color: spotHex });
    const bellyMat = new T.MeshLambertMaterial({ color: 0xdbe6a8 });
    const eyeWhiteMat = new T.MeshLambertMaterial({ color: 0xf6de7a });
    const pupilMat = new T.MeshBasicMaterial({ color: 0x16241b });

    // Squat Impressionist frog torso.
    const torso = new T.Mesh(new T.SphereGeometry(0.115, 10, 8), bodyMat);
    torso.scale.set(0.95, 0.7, 1.2);
    torso.position.set(0, 0.068, 0);
    body.add(torso);

    const belly = new T.Mesh(new T.SphereGeometry(0.088, 8, 6), bellyMat);
    belly.scale.set(0.84, 0.56, 0.92);
    belly.position.set(0, 0.048, 0.045);
    body.add(belly);

    // Subtle dorsal Impressionist stipple spots.
    const spotGeo = new T.SphereGeometry(0.028, 6, 5);
    for (const [sx, sy, sz] of [
      [-0.036, 0.132, -0.025],
      [0.036, 0.132, -0.015],
      [0, 0.125, -0.075],
    ] as const) {
      const sp = new T.Mesh(spotGeo, spotMat);
      sp.scale.set(1.1, 0.35, 1.2);
      sp.position.set(sx, sy, sz);
      body.add(sp);
    }

    // Two prominent golden-ringed eyes perched forward on top.
    const eyeGeo = new T.SphereGeometry(0.036, 8, 6);
    const pupilGeo = new T.SphereGeometry(0.019, 6, 5);
    for (const side of [-1, 1]) {
      const eye = new T.Mesh(eyeGeo, eyeWhiteMat);
      eye.position.set(side * 0.056, 0.132, 0.088);
      body.add(eye);
      const pupil = new T.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * 0.062, 0.136, 0.114);
      body.add(pupil);
    }

    // Folded hind legs (pivoted to extend backwards mid-leap).
    const hindGeo = new T.SphereGeometry(0.062, 8, 6);
    hindGeo.scale(0.68, 0.62, 1.45);
    const hindL = new T.Mesh(hindGeo, bodyMat);
    hindL.position.set(-0.092, 0.044, -0.055);
    hindL.rotation.y = 0.25;
    body.add(hindL);
    const hindR = new T.Mesh(hindGeo, bodyMat);
    hindR.position.set(0.092, 0.044, -0.055);
    hindR.rotation.y = -0.25;
    body.add(hindR);

    // Tiny front paws.
    const pawGeo = new T.SphereGeometry(0.026, 6, 5);
    for (const side of [-1, 1]) {
      const paw = new T.Mesh(pawGeo, spotMat);
      paw.scale.set(0.9, 0.55, 1.35);
      paw.position.set(side * 0.072, 0.02, 0.098);
      body.add(paw);
    }

    group.traverse(child => child.layers.enable(1));
    return {
      group,
      body,
      hindL,
      hindR,
      padIndex,
      fromPad: padIndex,
      toPad: padIndex,
      throat: belly,
      phase: 'idle',
      age: 0,
      startYaw: 0,
      arcH: 0.62,
      hopOnly: 0,
      yaw: 0,
      targetYaw: 0,
      cooldown: 0,
      breathPhase: idx * 2.09,
      ambientRingAt: 2.2 + idx * 1.9,
    };
  }

  private spawnRipple(
    x: number,
    z: number,
    startR: number,
    endR: number,
    life: number,
    colorHex: number,
    opacity = 0.68,
  ): void {
    const r = this.ripples[this.rippleIdx++ % this.ripples.length];
    r.age = 0;
    r.life = life;
    r.startR = startR;
    r.endR = endR;
    r.baseOpacity = opacity;
    r.mesh.material.color.setHex(colorHex);
    r.mesh.material.opacity = opacity;
    r.mesh.position.set(x, WATER_Y + 0.015, z);
    r.mesh.scale.setScalar(startR);
    r.mesh.visible = true;
  }

  private spawnSplash(x: number, z: number, count: number, power: number, colorHex: number): void {
    for (let i = 0; i < count; i++) {
      const d = this.drops[this.dropIdx++ % this.drops.length];
      const a = (i / count) * PI * 2 + random() * 0.45;
      const spd = (0.45 + random() * 0.72) * power;
      d.p.set(x + cos(a) * 0.06, WATER_Y + 0.02, z + sin(a) * 0.06);
      d.v.set(cos(a) * spd, (1.15 + random() * 0.9) * power, sin(a) * spd);
      d.age = 0;
      d.life = 0.36 + random() * 0.24;
      d.size = 0.7 + random() * 0.65;
      d.color = colorHex;
    }
  }

  private markFound(id: EggId): void {
    if (!this.save.found.includes(id)) {
      this.save.found.push(id);
    }
    persistSave(this.save);
  }

  private gameplayBlocked(): boolean {
    if (this.disposed || this.filming || !this.visible || !this.hasPlayerPos) return true;
    if (this.blocked !== undefined) return this.blocked;
    if (typeof document === 'undefined' || document.hidden || typeof document.querySelector !== 'function') return true;
    if (document.querySelector('dialog[open]')) return true;
    if (document.querySelector('.help:not([hidden])')) return true;
    if (document.querySelector('.finder[aria-hidden="false"]')) return true;
    const uiRoot = document.getElementById('ui-root');
    if (uiRoot?.classList.contains('resonating') || uiRoot?.hasAttribute('inert') || uiRoot?.dataset.art === 'starry-night') return true;
    const phase = uiRoot?.dataset.phase ?? document.getElementById('app')?.getAttribute('data-phase') ?? '';
    if (phase && phase !== 'exploring' && phase !== 'free_roam') return true;
    return false;
  }

  get prompt() {
    const egg = this.getPromptEgg();
    return egg==='skip' ? '在桥畔打水漂' : egg==='lantern' ? '放一盏折纸荷花灯' : egg==='frog' ? '惊起荷叶蛙' : '';
  }

  private focused:EggId|null=null;
  private getPromptEgg(): EggId | null {
    this.focused=this.pickPrompt();
    return this.focused;
  }

  private pickPrompt(): EggId | null {
    if (this.gameplayBlocked()) return null;
    const p = this.playerPos;
    // Main-story dew and memories ALWAYS take strict priority over easter eggs.
    if (this.world.canGather(p) || this.world.nearby(p)) return null;
    if (!this.activeSkip.active && this.skipCD<=0 &&
        hypot(p.x-SKIP_SPOT.x,p.z-SKIP_SPOT.z)<=SKIP_RADIUS+(this.focused==='skip' ? .16 : 0)) return 'skip';
    if (this.lanternCD<=0 &&
        hypot(p.x-LANTERN_SPOT.x,p.z-LANTERN_SPOT.z)<=LANTERN_RADIUS+(this.focused==='lantern' ? .16 : 0)) return 'lantern';
    if (this.frogGlobalCD<=0 && this.findNearestFrog(p)>=0) return 'frog';
    return null;
  }

  interact(): void {
    const target = this.getPromptEgg();
    if (!target) return;
    if (target === 'skip') this.triggerSkip();
    else if (target === 'lantern') this.triggerLantern();
    else if (target === 'frog') this.triggerFrog(this.findNearestFrog(this.playerPos));
  }

  private triggerSkip(): void {
    if (this.skipCD > 0 || this.activeSkip.active) return;
    this.skipCD = SKIP_COOLDOWN;

    // Varied natural 3-5 skips; every 3rd throw leans playful toward 5.
    this.throwSeed++;
    const roll = random();
    const totalBounces = roll > 0.62 || this.throwSeed % 4 === 0 ? 5 : roll > 0.25 ? 4 : 3;
    const yawSpread = (random() - 0.5) * 0.24;
    const cs = cos(yawSpread);
    const sn = sin(yawSpread);
    const baseLen = hypot(SKIP_BASE_DIR_X, SKIP_BASE_DIR_Z);
    const dx = (SKIP_BASE_DIR_X * cs - SKIP_BASE_DIR_Z * sn) / baseLen;
    const dz = (SKIP_BASE_DIR_X * sn + SKIP_BASE_DIR_Z * cs) / baseLen;

    const firstDist = 1.95 + random() * 0.25;
    const endX = SKIP_LAUNCH.x + dx * firstDist;
    const endZ = SKIP_LAUNCH.z + dz * firstDist;

    const s = this.activeSkip;
    s.active = true;
    s.x = SKIP_LAUNCH.x;
    s.y = SKIP_LAUNCH.y;
    s.z = SKIP_LAUNCH.z;
    s.startX = SKIP_LAUNCH.x;
    s.startZ = SKIP_LAUNCH.z;
    s.endX = endX;
    s.endZ = endZ;
    s.vx = dx;
    s.vz = dz;
    s.vy = 0;
    s.segTime = 0;
    s.segDur = 0.3;
    s.arcH = 0.16;
    s.bouncesLeft = totalBounces;
    s.bounceIndex = 0;
    s.totalBounces = totalBounces;
    s.spin = 0;
    if (this.skipStone) {
      this.skipStone.visible = true;
      this.skipStone.material.opacity = 1;
      this.skipStone.rotation.set(-.12, Math.atan2(dx,dz), 0, 'YXZ');
      this.skipStone.position.set(s.x, s.y, s.z);
    }
    this.save.skips++;
    this.markFound('skip');
  }

  private advanceSkip(dt: number): void {
    const s = this.activeSkip;
    if (!s.active || !this.skipStone) return;
    s.segTime += dt;
    s.spin += dt * 18;
    const u = clamp(s.segTime / max(0.01, s.segDur), 0, 1);
    const yaw = Math.atan2(s.vx,s.vz);
    if (!s.bouncesLeft) {
      const slip = 1-(1-u)**3, sink = smoothstep(u,.37,1);
      s.x = s.startX + s.vx*.36*slip;
      s.z = s.startZ + s.vz*.36*slip;
      s.y = WATER_Y+.015-.17*sink;
      this.skipStone.position.set(s.x,s.y,s.z);
      this.skipStone.rotation.set(.055-.71*smoothstep(u,.12,.73), yaw, .30*sink, 'YXZ');
      this.skipStone.material.opacity = 1-smoothstep(u,.38,1);
      if (s.segTime-dt < .15 && s.segTime >= .15) {
        this.spawnRipple(s.x,s.z,.015,.23,.54,0xd9ffff,.6);
        this.spawnRipple(s.x-.04,s.z+.04,.012,.11,.38,0xffefcf,.65);
      }
      if (u === 1) {
        s.active = false;
        this.skipStone.visible = false;
      }
      return;
    }
    const px = lerp(s.startX, s.endX, u);
    const pz = lerp(s.startZ, s.endZ, u);
    const py =
      s.bounceIndex === 0
        ? lerp(SKIP_LAUNCH.y, WATER_Y + 0.015, u * u) + 0.14 * sin(PI * u)
        : WATER_Y + 0.015 + s.arcH * 4 * u * (1 - u);
    s.x = px;
    s.y = py;
    s.z = pz;
    this.skipStone.position.set(px, py, pz);
    const pitch = s.bounceIndex ? .055-.24*smoothstep(u,0,.24)+.24*smoothstep(u,.24,1) : -.12+.175*u*u;
    this.skipStone.rotation.set(pitch, yaw, .05*cos(s.spin), 'YXZ');

    if (u < 1) return;

    // Bounce contact on pond water.
    const idx = s.bounceIndex;
    this.audio.skipBounce(idx);
    const ringColor = idx === 4 ? 0xffe082 : idx % 2 === 0 ? 0xffb8d4 : 0x92f0df;
    this.spawnRipple(px, pz, 0.09, 1.05 + idx * 0.14, 1.35, ringColor, 0.78);
    this.spawnRipple(px, pz, 0.05, 0.58 + idx * 0.08, 0.9, 0xfff3c8, 0.55);
    this.spawnSplash(px, pz, 5 + min(3, idx), 0.75 + idx * 0.08, idx % 2 ? 0xffd7e8 : 0xbcf7ee);
    this.tmpPos.set(px, 0, pz);
    this.world.pond.ring(this.tmpPos, 0.78 + idx * 0.08);

    s.bounceIndex++;
    s.bouncesLeft--;
    s.startX = px;
    s.startZ = pz;
    s.segTime -= s.segDur;
    s.segDur = .28;
    if (s.bouncesLeft <= 0) {
      if (s.totalBounces > this.save.bestSkip) {
        this.save.bestSkip = s.totalBounces;
        persistSave(this.save);
      }
      if (s.totalBounces >= 5) {
        this.audio.fiveSkipChord();
        this.spawnRipple(px, pz, 0.12, 2.0, 1.9, 0xffe48d, 0.85);
        this.notify?.('金波应声', 2.4);
      } else {
        this.notify?.('涟漪一路开花', 2.4);
      }
      return;
    }

    // Plan next hop strictly over open water (never pier, boat, or shore).
    const hopDist = 1.65 * Math.pow(0.84, idx);
    const nextX = px + s.vx * hopDist;
    const nextZ = pz + s.vz * hopDist;
    if (soil(nextX, nextZ) >= -0.08 || nextZ < 2.1 || nearBarque(nextX, nextZ, 0.75)) {
      s.bouncesLeft = 0;
      this.notify?.('水纹渐远', 2.2);
      return;
    }
    s.endX = nextX;
    s.endZ = nextZ;
    s.segDur = 0.27 * Math.pow(0.88, idx);
    s.arcH = 0.24 * Math.pow(0.82, idx);
  }

  private triggerLantern(): void {
    if (this.lanternCD > 0) return;
    this.lanternCD = LANTERN_COOLDOWN;

    // Pool cap of 6: reuse an inactive slot, else smoothly recycle the oldest slot.
    let slot = this.lanterns.find((l) => !l.active);
    let recycled = false;
    if (!slot) {
      let oldest = this.lanterns[0];
      for (const l of this.lanterns) {
        if (l.age > oldest.age) oldest = l;
      }
      this.spawnRipple(oldest.group.position.x, oldest.group.position.z, 0.16, 1.15, 1.5, 0xffd585, 0.45);
      slot = oldest;
      recycled = true;
    }

    slot.active = true;
    slot.age = 0;
    slot.life = LANTERN_LIFETIME;
    slot.speedMul = 0.92 + random() * 0.16;
    slot.swayAmp = 0.12 + random() * 0.14;
    slot.group.visible = true;
    slot.group.scale.setScalar(0.35);

    const start = this.lanternCurve.getPointAt(0, this.tmpPos);
    slot.group.position.set(start.x, WATER_Y, start.z);
    this.spawnRipple(start.x, start.z, 0.14, 1.35, 1.7, 0xffd585, 0.68);
    this.world.pond.ring(start, 0.72);
    this.audio.lanternLaunch();
    this.save.lanterns++;
    this.markFound('lantern');
    this.notify?.(recycled ? '新灯入水，旧灯渐远' : '荷灯随波而去', 2.4);
  }

  private findNearestFrog(p: T.Vector3): number {
    let best = -1;
    let bestD = FROG_INTERACT_RADIUS+(this.focused==='frog' ? .16 : 0);
    for (let i = 0; i < this.frogs.length; i++) {
      const f = this.frogs[i];
      if (f.phase !== 'idle' || f.cooldown>0) continue;
      const d = hypot(p.x - f.group.position.x, p.z - f.group.position.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  private triggerFrog(index: number, fromProx = false): void {
    if (index < 0 || index >= this.frogs.length) return;
    if (this.frogGlobalCD > 0) return;
    const f = this.frogs[index];
    if (f.phase !== 'idle' || f.cooldown > 0) return;

    // Pick another real, unoccupied lily pad within clean leaping distance.
    const occupied = new Set(this.frogs.map((o) => (o.phase === 'idle' ? o.padIndex : o.toPad)));
    const cur = this.pads[f.padIndex];
    const candidates: number[] = [];
    for (let i = 0; i < this.pads.length; i++) {
      if (i === f.padIndex || occupied.has(i)) continue;
      const p = this.pads[i];
      const d = hypot(p.x - cur.x, p.z - cur.z);
      if (d < 1.0 || d > 5.2) continue;
      const mx = (p.x + cur.x) * 0.5;
      const mz = (p.z + cur.z) * 0.5;
      if (soil(mx, mz) >= -0.05 || nearBarque(mx, mz, 0.5)) continue;
      candidates.push(i);
    }
    if (candidates.length === 0) return;

    const toPad = candidates[Math.floor(random() * candidates.length)];
    const dst = this.pads[toPad];
    f.fromPad = f.padIndex;
    f.toPad = toPad;
    f.phase = 'crouch';
    f.age = 0;
    f.hopOnly = 0;
    f.startYaw = f.yaw;
    f.arcH = 0.52 + clamp(hypot(dst.x - cur.x, dst.z - cur.z) * 0.09, 0.08, 0.34);
    f.cooldown = FROG_EACH_COOLDOWN;
    f.targetYaw = Math.atan2(dst.x - cur.x, dst.z - cur.z);
    this.frogGlobalCD = FROG_GLOBAL_COOLDOWN;

    this.audio.frogCroak(index, false);

    this.save.hops++;
    this.markFound('frog');

    // Track rapid hops for multi-frog chorus reply.
    this.recentHops = this.recentHops.filter((t) => this.time - t < 3.5);
    this.recentHops.push(this.time);
    if (this.recentHops.length >= 2) {
      const otherIdx = (index + 1 + Math.floor(random() * max(1, this.frogs.length - 1))) % this.frogs.length;
      if (otherIdx !== index && typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
        const timer = window.setTimeout(() => {
          const idx = this.timers.indexOf(timer);
          if (idx >= 0) this.timers.splice(idx, 1);
          if (this.gameplayBlocked()) return;
          const other = this.frogs[otherIdx];
          if (!other || other.phase !== 'idle') return;
          other.hopOnly = 0.34;
          this.audio.frogCroak(otherIdx, true);
          this.spawnRipple(other.group.position.x, other.group.position.z, 0.12, 1.15, 1.4, 0xffd0df, 0.62);
        }, 380);
        this.timers.push(timer);
        if (!fromProx) this.notify?.('荷叶蛙应声而歌', 2.4);
      }
    } else if (!fromProx) {
      this.notify?.('蛙跃，涟漪轻起', 2.4);
    }
  }

  private advanceFrog(f: Frog, step: number, displacement: T.Vector3) {
    // GardenDetail repacks both LODs. Only the root XZ identifies a leaf across views.
    const pushDown = -.016;
    const a = this.pads[f.fromPad], b = this.pads[f.toPad];
    f.age += step;
    f.throat.scale.set(.84, .56, .92);
    if (f.phase === 'crouch') {
      const u = smoothstep(f.age, 0, CROUCH);
      const turn = f.targetYaw - f.startYaw;
      f.group.rotation.y = f.yaw = f.startYaw + Math.atan2(sin(turn), cos(turn)) * u;
      f.body.scale.set(1 + .22*u, 1 - .30*u, 1 + .18*u);
      f.body.rotation.x = -.16*u;
      displacement.set(a.x, a.z, pushDown*u);
      f.group.position.set(a.x, a.y + .012 + displacement.z, a.z);
      if (f.age < CROUCH) return;
      f.phase = 'leap';
      f.age -= CROUCH;
      this.spawnRipple(a.x, a.z, .14, 1.05, 1.25, 0x92f0df, .65);
      this.spawnSplash(a.x, a.z, 5, .65, 0xcffaf2);
      this.world.pond.ring(this.tmpPos.set(a.x, 0, a.z), .62);
    }
    if (f.phase === 'leap') {
      const t = min(1, f.age / LEAP);
      // Slow both coordinates around the apex, preserving the arc tangent.
      const u = t + .065*sin(2*PI*t), slope = b.y - a.y + 4*f.arcH*(1 - 2*u);
      const release = min(1, f.age / .24);
      displacement.set(a.x, a.z, pushDown*(1-release)**2*cos(2*PI*release));
      const y = lerp(a.y,b.y,u) + .012 + f.arcH*4*u*(1-u) + pushDown*(1-u);
      f.group.position.set(lerp(a.x,b.x,u), y, lerp(a.z,b.z,u));
      const push = smoothstep(t, 0, .115), stretch = push * (1-smoothstep(t,.24,.66)+.52*smoothstep(t,.69,1));
      f.body.scale.set(1+.22*(1-push)-.20*stretch, 1-.30*(1-push)+.28*stretch, 1+.18*(1-push)+.24*stretch);
      f.body.rotation.x = lerp(-.16, -.78*Math.atan2(slope, hypot(b.x-a.x,b.z-a.z)), push);
      const kick = smoothstep(t,.035,.18)*(1-smoothstep(t,.37,.81));
      for (const leg of [f.hindL, f.hindR]) {
        leg.rotation.x = -.48*kick;
        leg.scale.z = 1+.59*kick;
        leg.position.z = -.055-.076*kick;
      }
      if (f.age < LEAP) return;
      f.phase = 'land';
      f.age -= LEAP;
      f.padIndex = f.toPad;
      this.spawnRipple(b.x,b.z,.14,1.35,1.5,0x92f0df,.72);
      this.spawnSplash(b.x,b.z,6,.7,0xcffaf2);
      this.world.pond.ring(this.tmpPos.set(b.x,0,b.z), .72);
    }
    // The landing pad settles completely before this slot returns to idle.
    const t = min(1, f.age/LAND), u = clamp((t-.16)/.84,0,1);
    const impact = smoothstep(t,0,.16), ring = (1-u)*Math.exp(-2.25*u);
    const squash = impact*ring*cos(4*PI*u);
    const dip = -.025*impact*ring*cos(2*PI*u);
    const reach = .52*(1-impact);
    f.body.scale.set(1+.28*squash-.20*reach, 1-.34*squash+.28*reach, 1+.22*squash+.24*reach);
    const approach = -.78*Math.atan2(b.y-a.y-4*f.arcH, hypot(b.x-a.x,b.z-a.z));
    f.body.rotation.x = (1-impact)*approach + .07*squash;
    f.group.position.set(b.x,b.y+.012+dip,b.z);
    displacement.set(b.x, b.z, dip);
    if (t === 1) f.phase = 'idle';
  }

  update(dt: number, time: number, playerPos: T.Vector3, visible = true, filming = false, blocked?: boolean): void {
    if (!this.planted || this.disposed) return;
    const step = clamp(dt, 0, 0.08);
    this.time = time;
    this.visible = visible;
    this.filming = filming;
    this.blocked = blocked;
    if(blocked || !visible || filming) this.focused=null;
    this.playerPos.copy(playerPos);
    this.hasPlayerPos = true;

    this.skipCD = max(0, this.skipCD - step);
    this.lanternCD = max(0, this.lanternCD - step);
    this.frogGlobalCD = max(0, this.frogGlobalCD - step);

    // Ambient idle cues.
    if (this.skipCue) {
      const pulse = 0.88 + 0.18 * sin(time * 2.1);
      this.skipCue.scale.setScalar(pulse);
      this.skipCue.material.opacity = 0.24 + 0.18 * (0.5 + 0.5 * sin(time * 2.1));
    }
    for (const g of this.skipGlints) {
      const w = 0.5 + 0.5 * sin(time * 2.6 + g.phase);
      g.mesh.position.set(g.baseX, WATER_Y + 0.015 + 0.008 * sin(time * 1.9 + g.phase), g.baseZ);
      g.mesh.scale.setScalar(0.75 + 0.45 * w);
      (g.mesh.material as T.MeshBasicMaterial).opacity = 0.16 + 0.24 * w;
    }
    if (this.lanternCue) {
      const pulse = 0.9 + 0.16 * sin(time * 1.7 + 1.0);
      this.lanternCue.scale.setScalar(pulse);
      this.lanternCue.material.opacity = 0.22 + 0.18 * (0.5 + 0.5 * sin(time * 1.7 + 1.0));
    }
    if (this.idleLanternCore) {
      this.idleLanternCore.opacity = 0.82 + 0.15 * sin(time * 5.2);
    }

    // Active stone skip flight.
    if(filming || !visible) {
      this.activeSkip.active=false;
      if(this.skipStone) this.skipStone.visible=false;
    } else this.advanceSkip(step);

    // Drifting floating lotus lanterns.
    for (const l of this.lanterns) {
      if (!l.active) continue;
      l.group.visible = !filming;
      l.age += step;
      if (l.age >= l.life) {
        l.active = false;
        l.group.visible = false;
        continue;
      }
      if (filming) continue;
      const progress = clamp((l.age / l.life) * l.speedMul, 0, 1);
      const pos = this.lanternCurve.getPointAt(progress, this.tmpPos);
      const tan = this.lanternCurve.getTangentAt(progress, this.tmpTan);
      const sideX = -tan.z;
      const sideZ = tan.x;
      const sway = l.swayAmp * sin(time * 0.72 + l.phase);
      const fadeIn = smoothstep(l.age, 0, LANTERN_FADE_IN);
      const fadeOut = 1 - smoothstep(l.age, l.life - LANTERN_FADE_OUT, l.life);
      const vis = fadeIn * fadeOut;
      const bob = 0.011 * sin(time * 2.1 + l.phase);

      l.group.position.set(pos.x + sideX * sway, WATER_Y + bob, pos.z + sideZ * sway);
      l.group.rotation.set(
        0.045 * sin(time * 1.65 + l.phase),
        time * 0.14 + l.phase,
        0.055 * cos(time * 1.35 + l.hueShift),
      );
      l.group.scale.setScalar(0.5 + 0.5 * fadeIn);
      const flicker = 0.86 + 0.14 * sin(time * 6.8 + l.phase * 3) + 0.05 * cos(time * 11.3 + l.hueShift);
      l.petalMat.opacity = 0.94 * vis;
      l.petalMat.emissiveIntensity = 0.35 * flicker * vis;
      l.coreMat.opacity = 0.95 * vis * flicker;
      l.glowMat.opacity = 0.34 * vis * flicker;
    }

    // Lily-pad frogs: breathing, ambient ripple, proximity leap & chorus hop.
    const canProx = !this.gameplayBlocked();
    for (let i = 0; i < this.frogs.length; i++) {
      const f = this.frogs[i];
      f.cooldown = max(0, f.cooldown - step);
      if (f.phase !== 'idle') {
        this.advanceFrog(f, step, this.world.light.frogDip.value[i]);
      } else {
        const pad = this.pads[f.padIndex];
        let hopY = 0;
        if (f.hopOnly > 0) {
          f.hopOnly = max(0, f.hopOnly - step);
          hopY = 0.16 * sin((1 - f.hopOnly / 0.34) * PI);
        }
        const beat = (time + f.breathPhase) % 1.78;
        const puff = smoothstep(beat,0,.17)-smoothstep(beat,.17,.42)
          + .7*(smoothstep(beat,.48,.60)-smoothstep(beat,.60,.91));
        f.throat.scale.set(.84+.17*puff, .56+.12*puff, .92+.36*puff);
        f.body.scale.set(1-.018*puff, 1+.058*puff, 1);
        f.group.position.set(pad.x, pad.y + 0.012 + hopY, pad.z);

        f.ambientRingAt -= step;
        if (f.ambientRingAt <= 0) {
          f.ambientRingAt = 3.6 + random() * 2.6;
          this.spawnRipple(pad.x, pad.z, pad.r * 0.9, pad.r + 0.45, 1.5, 0xa8f2e4, 0.32);
        }

        if (canProx && f.cooldown <= 0 && this.frogGlobalCD <= 0) {
          const d = hypot(playerPos.x - pad.x, playerPos.z - pad.z);
          if (d < FROG_PROX_RADIUS && Math.abs(playerPos.y - pad.y) <= 2.6) {
            this.triggerFrog(i, true);
          }
        }
      }
    }

    // Expanding painterly ripple rings.
    for (const r of this.ripples) {
      if (r.age >= r.life) continue;
      r.age += step;
      if (r.age >= r.life) {
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.life;
      const ease = 1 - (1 - u) * (1 - u);
      r.mesh.scale.setScalar(lerp(r.startR, r.endR, ease));
      r.mesh.material.opacity = r.baseOpacity * (1 - u);
    }

    // Parabolic splash droplet instanced mesh.
    if (this.dropMesh) {
      let count = 0;
      for (const d of this.drops) {
        if (d.age >= d.life) continue;
        d.age += step;
        if (d.age >= d.life) continue;
        const t = d.age;
        const px = d.p.x + d.v.x * t;
        const py = d.p.y + d.v.y * t - 4.9 * t * t;
        const pz = d.p.z + d.v.z * t;
        if (py < WATER_Y - 0.02) {
          d.age = d.life;
          continue;
        }
        const fade = 1 - t / d.life;
        this.dummy.position.set(px, py, pz);
        const velocity = this.tmpTan.set(d.v.x,d.v.y-9.8*t,d.v.z);
        const length = 1+min(1.48, .8*velocity.length());
        const size = d.size*(.45+.65*fade), width = size/Math.sqrt(length);
        this.dummy.scale.set(width,size*length,width);
        this.dummy.quaternion.setFromUnitVectors(UP,velocity.normalize());
        this.dummy.updateMatrix();
        this.dropMesh.setMatrixAt(count, this.dummy.matrix);
        this.dropMesh.setColorAt(count, this.tmpColor.setHex(d.color));
        count++;
      }
      this.dropMesh.count = count;
      if (count > 0) {
        this.dropMesh.instanceMatrix.needsUpdate = true;
        if (this.dropMesh.instanceColor) this.dropMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  cancelChorus() {
    this.recentHops.length=0;
    if (typeof window !== 'undefined') {
      if (typeof window.clearTimeout === 'function') {
        for (const timer of this.timers) window.clearTimeout(timer);
      }
    }
    this.timers.length = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelChorus();
    this.audio.dispose();
    this.notify=undefined;
    // Meshes, InstancedMesh, geometries, and materials live inside world.group and are
    // disposed once by MonetWorld.dispose() (avoids double-disposal errors).
    this.ripples.length = 0;
    this.drops.length = 0;
    this.skipGlints.length = 0;
    this.lanterns.length = 0;
    for (const dip of this.world.light.frogDip.value) dip.set(0, 0, 0);
    this.pads.length = 0;
    this.frogs.length = 0;
    this.dropMesh = undefined;
    this.skipStone = undefined;
    this.skipCue = undefined;
    this.lanternCue = undefined;
    this.idleLanternCore = undefined;
  }
}
