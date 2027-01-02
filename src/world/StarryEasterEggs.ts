import { EggInstrument } from '../audio/EggInstrument';
import * as THREE from 'three';
import type { SolidField } from './SolidField';

const V = THREE.Vector3;
const TAU = Math.PI * 2;
const { sin, cos, exp, hypot, min, max, floor, random } = Math;
const { smoothstep, clamp, lerp } = THREE.MathUtils;

import { starryEggKey } from '../gameplay/Journey';
export { starryEggKey };
const BELL_COOLDOWN = 2.65;
const FIREFLY_COOLDOWN = 1.6;
const LANTERN_COOLDOWN = 1.05;
const LANTERN_POOL = 12;
const LANTERN_LIFE = 18;
const BELL_SHOWER_COUNT = 144;
const FIREFLIES_PER_CLUSTER = 9;
const SWIRL_TIME = 1.75, DART_TIME = .92, STAGGER = .38;

interface EggSave {
  bell: boolean;
  fireflies: boolean;
  lanterns: boolean;
  totalBellChimes: number;
  totalFireflyGathers: number;
  totalLanternsReleased: number;
}

type FireflyPhase = 'idle' | 'swirl' | 'dart' | 'lit';

interface FireflyCluster {
  home: THREE.Vector3;
  lantern: THREE.Vector3;
  phase: FireflyPhase;
  age: number;
  cooldown: number;
  lit: boolean;
  ember: number;
  flare: number;
  halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  core: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  flies: {pos: THREE.Vector3; start: THREE.Vector3; velocity: THREE.Vector3}[];
}

interface WishLantern {
  active: boolean;
  age: number;
  life: number;
  origin: THREE.Vector3;
  driftX: number;
  driftZ: number;
  swirlRadius: number;
  swirlSpeed: number;
  phase: number;
  riseSpeed: number;
}

export interface StarryEasterEggConfig {
  solids: SolidField;
  getGroundHeight: (x: number, z: number) => number;
  bellTowerPosition: THREE.Vector3;
  bellSpireTopY: number;
  bellDustPosition: THREE.Vector3;
  fireflySpots: readonly [x: number, z: number, lx: number, lz: number][];
  overlookSpot: readonly [x: number, z: number];
}

function loadSave(): EggSave {
  const empty: EggSave = {
    bell: false,
    fireflies: false,
    lanterns: false,
    totalBellChimes: 0,
    totalFireflyGathers: 0,
    totalLanternsReleased: 0,
  };
  try {
    const raw = window.localStorage.getItem(starryEggKey);
    if (!raw) return empty;
    const data = JSON.parse(raw) as Partial<EggSave>;
    return {
      bell: !!data.bell,
      fireflies: !!data.fireflies,
      lanterns: !!data.lanterns,
      totalBellChimes: Number.isFinite(data.totalBellChimes) ? max(0, floor(data.totalBellChimes!)) : 0,
      totalFireflyGathers: Number.isFinite(data.totalFireflyGathers) ? max(0, floor(data.totalFireflyGathers!)) : 0,
      totalLanternsReleased: Number.isFinite(data.totalLanternsReleased) ? max(0, floor(data.totalLanternsReleased!)) : 0,
    };
  } catch {
    return empty;
  }
}

function persistSave(save: EggSave): void {
  try {
    window.localStorage.setItem(starryEggKey, JSON.stringify(save));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

class EggAudio extends EggInstrument {
  private tone(
    ctx: BaseAudioContext,
    freq: number,
    start: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    attack = 0.015,
  ): void {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(gainPeak, start + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(this.output!);
    this.track(osc,amp);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  playBellChord(step: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const chords = [
      [523.25, 659.25, 783.99],          // C5 E5 G5
      [587.33, 739.99, 880.0],           // D5 F#5 A5
      [659.25, 783.99, 987.77, 1174.66], // E5 G5 B5 D6
    ];
    const chord = chords[step % chords.length];
    const now = ctx.currentTime + 0.04;
    // Soft bronze overtone shimmer synced just behind the main toll.
    const root = chord[0] * 0.5;
    this.tone(ctx, root, now, 3.2, 0.045, 'triangle', 0.02);
    this.tone(ctx, root * 2.756, now, 1.9, 0.02, 'sine', 0.012);
    chord.forEach((hz, i) => {
      this.tone(ctx, hz, now + 0.07 + i * 0.09, 2.7 + i * 0.35, 0.042 - i * 0.005, 'sine', 0.025);
      this.tone(ctx, hz * 2, now + 0.08 + i * 0.09, 1.4, 0.014, 'sine', 0.02);
    });
  }

  playFireflySwirl(index: number, allLit: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const scale = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];
    const base = index % 3;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const hz = scale[(base + i) % scale.length];
      this.tone(ctx, hz, now + i * 0.085, 0.72, 0.036, 'sine', 0.012);
    }
    if (allLit) {
      [587.33, 880.0, 1174.66, 1479.98].forEach((hz, i) => {
        this.tone(ctx, hz, now + 0.42 + i * 0.11, 2.4, 0.034, 'triangle', 0.03);
      });
    }
  }

  playLanternIgnite(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 739.99, now, 1.4, 0.032, 'sine', 0.02);
    this.tone(ctx, 1108.73, now + 0.06, 1.7, 0.026, 'sine', 0.025);
  }

  playWishLantern(count: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Soft paper rustle
    try {
      const length = Math.floor(ctx.sampleRate * 0.24);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const env = sin((i / length) * Math.PI);
        data[i] = (random() * 2 - 1) * env * 0.45;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(750, now + 0.24);
      filter.Q.value = 1.6;
      const amp = ctx.createGain();
      amp.gain.value = 0.04;
      noise.connect(filter);
      filter.connect(amp);
      amp.connect(this.output!);
      noise.start(now);
    } catch {
      // Optional rustle
    }
    const pairs: [number, number][] = [
      [659.25, 987.77],
      [783.99, 1174.66],
      [880.0, 1318.51],
      [587.33, 880.0],
    ];
    const [a, b] = pairs[count % pairs.length];
    this.tone(ctx, a, now + 0.04, 1.9, 0.04, 'sine', 0.03);
    this.tone(ctx, b, now + 0.19, 2.3, 0.032, 'sine', 0.035);
    this.tone(ctx, b * 0.5, now + 0.09, 2.0, 0.018, 'triangle', 0.04);
  }

}

function makeBillboardGlowMaterial(additive = true): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv * 2.0 - 1.0;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.85, 0.45);
        #endif
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float s = length(instanceMatrix[0].xyz);
        mv.xy += position.xy * s;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        float r2 = dot(vUv, vUv);
        if (r2 > 1.0) discard;
        float glow = exp(-5.2 * r2) * 0.72 + exp(-18.0 * r2) * 0.85;
        float mask = 1.0 - smoothstep(0.45, 1.0, r2);
        gl_FragColor = vec4(vColor, glow * mask * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeLanternHaloMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uStrength: { value: 0.14 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.xy += position.xy * length(modelViewMatrix[0].xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        float r2 = dot(vUv, vUv);
        if (r2 > 1.0) discard;
        float a = (exp(-4.6 * r2) * 0.42 + exp(-22.0 * r2) * 0.82) * (1.0 - smoothstep(0.55, 1.0, r2));
        gl_FragColor = vec4(uColor, a * uStrength);
        #include <colorspace_fragment>
      }
    `,
  });
}

function makePaperLanternMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vState;
      void main() {
        vUv = uv;
        vState = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vState;
      void main() {
        float opacity = vState.r;
        float flicker = vState.g;
        float rib = 0.88 + 0.12 * smoothstep(0.15, 0.85, abs(sin(vUv.x * 25.1327)));
        float candle = exp(-5.2 * pow(vUv.y - 0.34, 2.0));
        vec3 base = mix(vec3(0.95, 0.56, 0.22), vec3(1.0, 0.93, 0.68), candle);
        base *= rib * (0.78 + 0.42 * flicker);
        gl_FragColor = vec4(base, opacity * 0.92);
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeShockRingMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity * (0.65 + 0.35 * sin(vUv.x * 37.699)));
        #include <colorspace_fragment>
      }
    `,
  });
}

export class StarryEasterEggs {
  readonly group = new THREE.Group();
  readonly keepClearPoints: THREE.Vector3[] = [];

  readonly audio = new EggAudio();
  private readonly save: EggSave = loadSave();
  private readonly config: StarryEasterEggConfig;

  // Egg 1: Bell harmonic resonance & star shower
  private readonly steepleOrigin = new V();
  private readonly bellHalo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly bellRingGold: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>;
  private readonly bellRingCyan: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>;
  private readonly showerMesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly showerSeeds: { angle: number; radius: number; speed: number; delay: number; size: number; gold: boolean; drift: number }[] = [];
  private bellWaveAge = -1;
  private bellStep = 0;
  private bellCooldown = 0;

  // Egg 2: Hilltop firefly gathering & stone lantern lighting
  private readonly clusters: FireflyCluster[] = [];
  private readonly fireflyMesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly lanternStoneGeo: THREE.BufferGeometry;
  private readonly lanternCoreGeo: THREE.CylinderGeometry;
  private readonly haloGeo: THREE.PlaneGeometry;
  private readonly stoneMat: THREE.MeshStandardMaterial;

  // Egg 3: Scenic overlook wish paper star-lanterns
  private readonly standPos = new V();
  private readonly lanternSpawn = new V();
  private readonly previewPivot = new THREE.Group();
  private readonly lanternBodyMesh: THREE.InstancedMesh<THREE.LatheGeometry, THREE.ShaderMaterial>;
  private readonly lanternRimMesh: THREE.InstancedMesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private readonly lanternGlowMesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly lanternPool: WishLantern[] = [];
  private lanternCursor = 0;
  private lanternCooldown = 0;

  // UI & lifecycle
  notify?: (text:string,seconds:number)=>void;
  private readonly dummy = new THREE.Object3D();
  private readonly tmp = new V();
  private readonly color = new THREE.Color();
  private readonly playerPos = new V();
  private activeTarget: { kind: 'firefly'; index: number; label: string } | { kind: 'lantern'; label: string } | null = null;
  private disposed = false;

  constructor(config: StarryEasterEggConfig) {
    this.config = config;
    this.group.name = '星月夜 · 山丘灯火';

    this.stoneMat = new THREE.MeshStandardMaterial({
      color: '#4b556b',
      roughness: 0.92,
      metalness: 0.08,
    });
    this.lanternStoneGeo = new THREE.CylinderGeometry(0.19, 0.24, 0.72, 6);
    this.lanternCoreGeo = new THREE.CylinderGeometry(0.11, 0.1, 0.22, 6);
    this.haloGeo = new THREE.PlaneGeometry(1.4, 1.4);

    // Build Egg 1: Church Bell Resonance & Star Shower
    this.steepleOrigin.set(
      config.bellTowerPosition.x,
      config.bellSpireTopY,
      config.bellTowerPosition.z,
    );
    this.bellHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), makeLanternHaloMaterial('#ffda70'));
    this.bellHalo.position.copy(config.bellDustPosition).y += 0.35;
    this.bellHalo.material.uniforms.uStrength.value = 0.2;
    this.group.add(this.bellHalo);

    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 56);
    ringGeo.rotateX(-Math.PI / 2);
    this.bellRingGold = new THREE.Mesh(ringGeo, makeShockRingMaterial('#ffdc76'));
    this.bellRingCyan = new THREE.Mesh(ringGeo, makeShockRingMaterial('#79dcff'));
    this.bellRingGold.position.copy(this.steepleOrigin);
    this.bellRingCyan.position.copy(this.steepleOrigin).y -= 0.45;
    this.bellRingGold.visible = this.bellRingCyan.visible = false;
    this.bellRingGold.renderOrder = this.bellRingCyan.renderOrder = 3;
    this.group.add(this.bellRingGold, this.bellRingCyan);

    const showerGeo = new THREE.PlaneGeometry(1, 1);
    const showerMat = makeBillboardGlowMaterial(true);
    this.showerMesh = new THREE.InstancedMesh(showerGeo, showerMat, BELL_SHOWER_COUNT);
    this.showerMesh.name = '星雨回响';
    this.showerMesh.frustumCulled = false;
    this.showerMesh.visible = false;
    this.showerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.showerMesh.setColorAt(0, new THREE.Color('#ffda70'));
    this.showerMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < BELL_SHOWER_COUNT; i++) {
      this.showerSeeds.push({
        angle: (i * 2.39996) % TAU,
        radius: 1.5 + Math.sqrt((i + 0.5) / BELL_SHOWER_COUNT) * 11.5,
        speed: 3.1 + ((i * 37) % 100) * 0.022,
        delay: ((i * 53) % 100) * 0.011,
        size: 0.24 + ((i * 19) % 10) * 0.032,
        gold: i % 3 !== 0,
        drift: 0.6 + ((i * 17) % 10) * 0.14,
      });
    }
    this.group.add(this.showerMesh);

    // Build Egg 2: Hilltop Fireflies & Stone Lanterns
    const fireflyCount = config.fireflySpots.length * FIREFLIES_PER_CLUSTER;
    this.fireflyMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      makeBillboardGlowMaterial(true),
      fireflyCount,
    );
    this.fireflyMesh.name = '山丘萤火';
    this.fireflyMesh.frustumCulled = false;
    this.fireflyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fireflyMesh.setColorAt(0, new THREE.Color('#ffdc6e'));
    this.fireflyMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.fireflyMesh);

    for (const [fx, fz, lx, lz] of config.fireflySpots) {
      const home = this.resolveSpot(fx, fz, 0.55);
      const lantern = this.resolveSpot(lx, lz, 0.65);
      this.keepClearPoints.push(lantern.clone());
      this.buildStoneLantern(home, lantern);
    }

    // Build Egg 3: Scenic Overlook Wish Star-Lantern Stand & Pool
    this.standPos.copy(this.resolveSpot(config.overlookSpot[0], config.overlookSpot[1], 0.85));
    this.keepClearPoints.push(this.standPos.clone());
    this.buildLanternStand();

    const bodyProfile = [
      new THREE.Vector2(0.08, 0.0),
      new THREE.Vector2(0.17, 0.1),
      new THREE.Vector2(0.21, 0.26),
      new THREE.Vector2(0.17, 0.42),
      new THREE.Vector2(0.06, 0.48),
    ];
    const bodyGeo = new THREE.LatheGeometry(bodyProfile, 8);
    this.lanternBodyMesh = new THREE.InstancedMesh(bodyGeo, makePaperLanternMaterial(), LANTERN_POOL);
    this.lanternBodyMesh.name = '星漩许愿灯';
    this.lanternBodyMesh.frustumCulled = false;
    this.lanternBodyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.lanternBodyMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.lanternBodyMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);

    const rimGeo = new THREE.TorusGeometry(0.11, 0.014, 5, 8);
    rimGeo.rotateX(Math.PI / 2);
    this.lanternRimMesh = new THREE.InstancedMesh(
      rimGeo,
      new THREE.MeshBasicMaterial({ color: '#3b2416' }),
      LANTERN_POOL,
    );
    this.lanternRimMesh.frustumCulled = false;
    this.lanternRimMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.lanternGlowMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      makeBillboardGlowMaterial(true),
      LANTERN_POOL,
    );
    this.lanternGlowMesh.frustumCulled = false;
    this.lanternGlowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.lanternGlowMesh.setColorAt(0, new THREE.Color('#ffcb6b'));
    this.lanternGlowMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);

    this.lanternBodyMesh.count = this.lanternRimMesh.count = this.lanternGlowMesh.count = 0;
    this.group.add(this.lanternBodyMesh, this.lanternRimMesh, this.lanternGlowMesh);

    for (let i = 0; i < LANTERN_POOL; i++) {
      this.lanternPool.push({
        active: false,
        age: 0,
        life: LANTERN_LIFE,
        origin: new V(),
        driftX: 0,
        driftZ: -0.35,
        swirlRadius: 0.7,
        swirlSpeed: 0.9,
        phase: 0,
        riseSpeed: 2.0,
      });
    }
  }

  private resolveSpot(x: number, z: number, radius: number): THREE.Vector3 {
    const y = this.config.getGroundHeight(x, z);
    const p = new V(x, y, z);
    this.config.solids.resolve(p, radius, 1.83);
    p.y = this.config.getGroundHeight(p.x, p.z);
    return p;
  }

  private buildStoneLantern(home: THREE.Vector3, pos: THREE.Vector3): void {
    const ped = new THREE.Group();
    ped.position.copy(pos);
    const pillar = new THREE.Mesh(this.lanternStoneGeo, this.stoneMat);
    pillar.position.y = 0.36;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.2, 6), this.stoneMat);
    cap.position.y = 1.01;
    const core = new THREE.Mesh(
      this.lanternCoreGeo,
      new THREE.MeshBasicMaterial({ color: '#ffae42' }),
    );
    core.position.y = 0.82;
    const halo = new THREE.Mesh(this.haloGeo, makeLanternHaloMaterial('#ffbe58'));
    halo.position.y = 0.83;
    halo.renderOrder = 3;
    ped.add(pillar, core, cap, halo);
    this.group.add(ped);
    this.config.solids.cylinder(pos.x, pos.z, pos.y - 0.12, pos.y + 1.11, 0.24);

    this.clusters.push({
      home,
      lantern: pos.clone().add(new V(0, 0.88, 0)),
      phase: 'idle',
      age: 0,
      cooldown: 0,
      lit: false,
      ember: 0.14,
      flare: 0,
      halo,
      core,
      flies: Array.from({length: FIREFLIES_PER_CLUSTER}, () => ({
        pos: home.clone().add(new V(0,1,0)), start: new V(), velocity: new V(),
      })),
    });
  }

  private buildLanternStand(): void {
    const stand = new THREE.Group();
    stand.position.copy(this.standPos);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#3b2b22', roughness: 0.88, metalness: 0.12 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.12, 8), this.stoneMat);
    base.position.y = 0.06;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, 2.08, 6), woodMat);
    post.position.y = 1.08;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.055, 0.055), woodMat);
    arm.position.set(-0.28, 2.08, 0);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.04), woodMat);
    brace.position.set(-0.15, 1.9, 0);
    brace.rotation.z = 0.72;
    stand.add(base, post, arm, brace);

    // Gently swaying preview lantern hanging from the iron hook
    this.previewPivot.position.set(-0.56, 2.06, 0);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 5), woodMat);
    cord.position.y = -0.12;
    const previewBody = new THREE.Mesh(
      new THREE.LatheGeometry([
        new THREE.Vector2(0.08, 0.0),
        new THREE.Vector2(0.17, 0.1),
        new THREE.Vector2(0.21, 0.25),
        new THREE.Vector2(0.17, 0.4),
        new THREE.Vector2(0.06, 0.46),
      ], 8),
      new THREE.MeshBasicMaterial({ color: '#ffe6a3', transparent: true, opacity: 0.9 }),
    );
    previewBody.position.y = -0.7;
    const previewHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), makeLanternHaloMaterial('#ffc768'));
    previewHalo.position.y = -0.46;
    previewHalo.material.uniforms.uStrength.value = 0.56;
    previewHalo.renderOrder = 3;
    this.previewPivot.add(cord, previewBody, previewHalo);
    stand.add(this.previewPivot);
    this.group.add(stand);
    const { x, y, z } = this.standPos;
    this.config.solids.cylinder(x, z, y - 0.12, y + 2.12, 0.32);

    this.lanternSpawn.copy(this.standPos).add(new V(-0.56, 1.48, 0));
  }

  get prompt() { return this.activeTarget?.label ?? ''; }

  private uiBlocked(): boolean {
    if (typeof document === 'undefined' || document.hidden || typeof document.querySelector !== 'function') return true;
    const uiRoot = document.getElementById('ui-root');
    if (uiRoot?.classList.contains('resonating') || uiRoot?.inert || uiRoot?.dataset.art === 'water-lilies') return true;
    const phase = uiRoot?.getAttribute('data-phase');
    if (phase && phase !== 'exploring' && phase !== 'free_roam') return true;
    if (document.querySelector('dialog[open]')) return true;
    if (document.querySelector('.finder[aria-hidden="false"]')) return true;
    const help = document.querySelector('.help');
    if (help && !help.hasAttribute('hidden')) return true;
    return false;
  }

  interact(): void {
    if (this.disposed || this.uiBlocked() || !this.activeTarget) return;
    if (this.activeTarget.kind === 'firefly') {
      this.triggerFireflyCluster(this.activeTarget.index, true);
    } else if (this.activeTarget.kind === 'lantern') {
      this.releaseWishLantern();
    }
  }

  onBellChime(inCinematic = false): void {
    if (this.disposed || inCinematic || this.bellCooldown > 0) return;
    this.bellCooldown = BELL_COOLDOWN;
    this.bellWaveAge = 0;
    const step = this.bellStep;
    this.bellStep = (this.bellStep + 1) % 3;
    this.audio.playBellChord(step);

    this.save.bell = true;
    this.save.totalBellChimes++;
    persistSave(this.save);

    const lines = ['钟声落下，星雨初来', '余音漫过蓝色屋顶', '满天星落'];
    this.notify?.(lines[step], 2.4);
  }

  private triggerFireflyCluster(index: number, fromKey: boolean): void {
    const c = this.clusters[index];
    if (!c || c.cooldown > 0 || c.phase === 'swirl' || c.phase === 'dart') return;
    if (!fromKey && c.lit) return;
    c.cooldown = FIREFLY_COOLDOWN;
    c.phase = 'swirl';
    c.age = 0;
    for (const fly of c.flies) fly.velocity.set(0,0,0);
    // A second swarm can be gathered while the first is still flying.
    // Count each lamp once, including its committed, in-flight swarm.
    const litCount = this.clusters.filter(k => k.phase !== 'idle').length;
    const becomingAll = !c.lit && litCount === this.clusters.length;
    this.audio.playFireflySwirl(index, becomingAll);
    if (becomingAll) this.save.fireflies = true;
    this.save.totalFireflyGathers++;
    persistSave(this.save);

    const first = !this.save.fireflies && litCount === 1 && !c.lit;
    const notice = becomingAll ? '山丘星灯尽亮' : first ? '萤火飞去点亮石灯' :
      c.lit ? '星灯摇曳' : '萤火飞向石灯';
    this.notify?.(notice, 2.4);
  }

  private releaseWishLantern(): void {
    if (this.lanternCooldown > 0) return;
    this.lanternCooldown = LANTERN_COOLDOWN;

    // Pick first free slot, or recycle the oldest active lantern
    let slot = this.lanternPool.find(l => !l.active);
    if (!slot) {
      slot = this.lanternPool[this.lanternCursor % this.lanternPool.length];
      this.lanternCursor++;
    }
    slot.active = true;
    slot.age = 0;
    slot.life = LANTERN_LIFE + random() * 3;
    // Slight forward/side offset so rising lanterns frame the village sky without blocking camera
    slot.origin.copy(this.lanternSpawn).add(new V((random() - 0.5) * 0.45, 0, -0.55 - random() * 0.35));
    slot.driftX = -0.28 + (random() - 0.5) * 0.42;
    slot.driftZ = -0.95 - random() * 0.48;
    slot.swirlRadius = 0.55 + random() * 0.65;
    slot.swirlSpeed = 0.72 + random() * 0.46;
    slot.phase = random() * TAU;
    slot.riseSpeed = 1.65 + random() * 0.55;

    this.save.lanterns = true;
    this.save.totalLanternsReleased++;
    persistSave(this.save);

    this.audio.playWishLantern(this.save.totalLanternsReleased);
    this.notify?.('纸灯飘入星河', 2.4);
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    travellerVisible: boolean,
    grounded: boolean,
    inCinematic: boolean,
    blocked?: boolean,
  ): void {
    if (this.disposed) return;
    this.playerPos.copy(playerPos);
    const interactive = travellerVisible && !inCinematic;
    this.bellCooldown = max(0, this.bellCooldown - dt);
    this.lanternCooldown = max(0, this.lanternCooldown - dt);

    this.updateBellEffects(dt, elapsed);
    const playable = interactive && !(blocked ?? this.uiBlocked());
    this.updateFireflies(dt, elapsed, playerPos, playable);
    this.updateLanterns(dt, elapsed);

    // Pick closest custom egg prompt (never steals F from main InteractionField!)
    let nextTarget: typeof this.activeTarget = null;
    if (playable && grounded) {
      let bestDist = Infinity;
      const dLantern = hypot(playerPos.x - this.standPos.x, playerPos.z - this.standPos.z);
      if (this.lanternCooldown <= 0 && dLantern < (this.activeTarget?.kind==='lantern' ? 3.61 : 3.45) && Math.abs(playerPos.y - this.standPos.y) < 1.9) {
        bestDist = dLantern - (this.activeTarget?.kind==='lantern' ? .16 : 0);
        nextTarget = { kind: 'lantern', label: '放飞星漩纸灯' };
      }
      for (let i = 0; i < this.clusters.length; i++) {
        const c = this.clusters[i];
        if (c.cooldown>0 || c.phase === 'swirl' || c.phase === 'dart') continue;
        const dHome = hypot(playerPos.x - c.home.x, playerPos.z - c.home.z);
        const dLan = hypot(playerPos.x - c.lantern.x, playerPos.z - c.lantern.z);
        const held=this.activeTarget?.kind==='firefly' && this.activeTarget.index===i;
        const d = min(dHome, dLan)-(held ? .16 : 0);
        if (d < 3.15 && d < bestDist && Math.abs(playerPos.y - c.home.y) < 1.8) {
          bestDist = d;
          nextTarget = { kind: 'firefly', index: i, label: c.lit ? '再聚星萤' : '捉萤点亮石灯' };
        }
      }
    }
    this.activeTarget = nextTarget;
  }

  private updateBellEffects(dt: number, elapsed: number): void {
    // Soft ambient lure halo over church belfry
    this.bellHalo.material.uniforms.uStrength.value = 0.16 + 0.08 * sin(elapsed * 2.1);

    if (this.bellWaveAge < 0) return;
    this.bellWaveAge += dt;
    const t = this.bellWaveAge;

    const ringDur = 3.2;
    const showRing = t < ringDur;
    this.bellRingGold.visible = this.bellRingCyan.visible = showRing;
    if (showRing) {
      const p1 = clamp(t / ringDur, 0, 1);
      const p2 = clamp((t - 0.18) / (ringDur - 0.18), 0, 1);
      const s1 = 1.6 + 24.0 * (1 - (1 - p1) ** 2.4);
      const s2 = 1.4 + 29.0 * (1 - (1 - p2) ** 2.2);
      this.bellRingGold.scale.setScalar(s1);
      this.bellRingCyan.scale.setScalar(s2);
      this.bellRingGold.position.y = this.steepleOrigin.y + p1 * 1.4;
      this.bellRingCyan.position.y = this.steepleOrigin.y - 0.45 + p2 * 2.2;
      this.bellRingGold.material.uniforms.uOpacity.value = 0.72 * (1 - p1) * smoothstep(t, 0, 0.18);
      this.bellRingCyan.material.uniforms.uOpacity.value = 0.56 * (1 - p2) * smoothstep(t, 0.18, 0.36);
    }

    const showerDur = 5.2;
    this.showerMesh.visible = t < showerDur;
    if (this.showerMesh.visible) {
      for (let i = 0; i < BELL_SHOWER_COUNT; i++) {
        const s = this.showerSeeds[i];
        const age = t - s.delay;
        if (age <= 0 || age > 4.2) {
          this.dummy.matrix.makeScale(0, 0, 0);
          this.showerMesh.setMatrixAt(i, this.dummy.matrix);
          continue;
        }
        const u = age / 4.2;
        const push = 1-(1-clamp(age/.29,0,1))**3;
        const fall = max(0,age-.35), radius = s.radius*(.34+.66*push);
        const angle = s.angle+fall*.18;
        const x = this.steepleOrigin.x+cos(angle)*radius+sin(fall*s.drift+i)*.65;
        const z = this.steepleOrigin.z+sin(angle)*radius+cos(fall*s.drift+i)*.55;
        const y = this.steepleOrigin.y+6.8+.7*push-s.speed*fall*fall/(fall+.64)+sin(fall*2.2+i)*.18;
        const fade = smoothstep(age,0,.11)*(1-smoothstep(u,.62,1));
        const size = s.size * (0.65 + 0.55 * sin(elapsed * 5.2 + i)) * (0.35 + 0.65 * fade);
        this.dummy.matrix.makeScale(size, size, size).setPosition(x, y, z);
        this.showerMesh.setMatrixAt(i, this.dummy.matrix);
        this.color.set(s.gold ? '#ffdc70' : '#8edfff').multiplyScalar(fade * 1.15);
        this.showerMesh.setColorAt(i, this.color);
      }
      this.showerMesh.instanceMatrix.needsUpdate = true;
      this.showerMesh.instanceColor!.needsUpdate = true;
    }
  }

  private updateFireflies(dt: number, elapsed: number, playerPos: THREE.Vector3, interactive: boolean): void {
    let idx = 0;
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      c.cooldown = max(0, c.cooldown - dt);

      // Gentle walk-into trigger (non-blocking, auto-discovers organically!)
      if (interactive && c.cooldown <= 0) {
        const dHome = hypot(playerPos.x - c.home.x, playerPos.z - c.home.z);
        if (dHome < 2.25 && Math.abs(playerPos.y - c.home.y) < 1.5 && c.phase === 'idle') {
          this.triggerFireflyCluster(i, false);
        }
      }

      if (c.phase !== 'idle') c.age += dt;
      if (c.phase === 'swirl' && c.age >= SWIRL_TIME) {
        c.phase = 'dart';
        c.age -= SWIRL_TIME;
        // Freeze the last displayed position. Each waiting fly takes off
        // from its own point, even when the traveller has kept walking.
        for (const fly of c.flies) fly.start.copy(fly.pos);
      }
      if (c.phase === 'dart' && c.age >= DART_TIME+STAGGER) {
        c.phase = 'lit';
        c.age -= DART_TIME+STAGGER;
        c.lit = true;
        c.flare = 1;
        if (interactive) this.audio.playLanternIgnite();
      }
      const flare = c.phase === 'lit' ? smoothstep(c.age,0,.13)-smoothstep(c.age,.13,.58) : 0;
      c.halo.scale.setScalar(1+.42*flare);
      c.flare = max(0, c.flare - dt * 1.45);
      const targetEmber = c.lit ? 1.0 : 0.14;
      c.ember = lerp(c.ember, targetEmber, 1 - exp(-dt * 4.5));
      const flicker = 0.88 + 0.12 * sin(elapsed * 4.3 + i * 1.9);
      const strength = (c.ember * 0.86 + c.flare * 0.85) * flicker;
      c.halo.material.uniforms.uStrength.value = strength;
      c.core.material.color.set('#3f3b3a').lerp(this.color.set('#ffd26e'), clamp(c.ember + c.flare * 0.5, 0, 1));

      for (let j = 0; j < FIREFLIES_PER_CLUSTER; j++) {
        const seed = i * 11.7 + j * 2.31;
        const {pos:p, start, velocity} = c.flies[j];
        if (c.phase === 'idle') {
          const t = elapsed * (0.72 + (j % 3) * 0.14) + seed;
          p.set(
            c.home.x + cos(t) * (0.55 + 0.48 * sin(t * 0.6 + j)),
            c.home.y + 0.75 + 0.45 * sin(t * 1.7 + j) + 0.25 * (j % 3),
            c.home.z + sin(t * 0.9) * (0.55 + 0.45 * cos(t * 0.7)),
          );
        } else if (c.phase === 'swirl') {
          const u = c.age/SWIRL_TIME;
          const a = seed+c.age*(3.8+(j%3)*.55);
          const r = lerp(1.35,.72,sin(u*Math.PI*.75))+.22*sin(c.age*5+j);
          const target = this.tmp.set(playerPos.x+cos(a)*r, playerPos.y+1+.35*sin(a*1.5+j)+.45*u, playerPos.z+sin(a)*r);
          // Exact underdamped spring for a piecewise constant target.
          const decay = exp(-8*dt), wave = sin(9*dt)/9, phase = cos(9*dt);
          start.subVectors(p,target);
          p.copy(start).multiplyScalar(decay*(phase+8*wave)).addScaledVector(velocity,decay*wave).add(target);
          velocity.multiplyScalar(decay*(phase-8*wave)).addScaledVector(start,-145*decay*wave);
        } else if (c.phase === 'dart') {
          const delay = STAGGER*j/(FIREFLIES_PER_CLUSTER-1);
          const u = smoothstep(c.age-delay,0,DART_TIME);
          p.lerpVectors(start,c.lantern,u);
          p.y += sin(u*Math.PI)*(.57+.125*j+.14*sin(seed));
        } else {
          // Orbit softly around the lit stone lantern, inviting replay!
          const t = elapsed * 0.85 + seed;
          const release = smoothstep(c.age,0,.68);
          const r = (.48+.34*sin(t*.7+j))*release;
          p.set(
            c.lantern.x + cos(t) * r,
            c.lantern.y + (.28+.42*sin(t*1.6+j))*release,
            c.lantern.z + sin(t) * r,
          );
        }

        const pulse = 0.62 + 0.38 * sin(elapsed * 5.6 + seed * 1.7);
        const size = (c.phase === 'swirl' ? 0.25 : 0.19) * pulse;
        this.dummy.matrix.makeScale(size, size, size).setPosition(p);
        this.fireflyMesh.setMatrixAt(idx, this.dummy.matrix);
        this.color.set(j % 4 === 0 ? '#fff0a4' : '#ffcf5c').multiplyScalar(0.85 + 0.45 * pulse);
        this.fireflyMesh.setColorAt(idx, this.color);
        idx++;
      }
    }
    this.fireflyMesh.instanceMatrix.needsUpdate = true;
    this.fireflyMesh.instanceColor!.needsUpdate = true;
  }

  private updateLanterns(dt: number, elapsed: number): void {
    // Gentle breeze sway on the preview lantern
    this.previewPivot.rotation.z = 0.055 * sin(elapsed * 1.35);
    this.previewPivot.rotation.x = 0.032 * cos(elapsed * 1.05);

    let activeCount = 0;
    for (let i = 0; i < this.lanternPool.length; i++) {
      const l = this.lanternPool[i];
      if (!l.active) continue;
      l.age += dt;
      if (l.age >= l.life) {
        l.active = false;
        continue;
      }
      const u = l.age / l.life;
      const fill = smoothstep(l.age,0,.42), flight = max(0,l.age-.42);
      const fade = (.58+.42*fill)*(1-smoothstep(u,.68,1));
      const flicker = (.56+.44*fill)*(.9+.14*sin(elapsed*6.4+l.phase)*cos(elapsed*3.1+l.phase*.7));
      // Integral of smoothstep velocity, then uniform rise. Both the
      // displacement and its derivative match at the end of acceleration.
      const q = min(1,flight/1.25), lift = 1.25*q**3*(1-.5*q)+max(0,flight-1.25);
      const spiral = l.phase+flight*l.swirlSpeed;
      const r = l.swirlRadius*smoothstep(flight,0,2.2)+u*1.1;
      const x = l.origin.x+l.driftX*lift+cos(spiral)*r;
      const z = l.origin.z+l.driftZ*lift+sin(spiral)*r*.6;
      const y = l.origin.y-.10*fill+lift*l.riseSpeed+.19*sin(flight*1.4+l.phase)*smoothstep(flight,.65,2);
      const lag = spiral-.19*l.swirlSpeed;
      const tilt = .095*r*l.swirlSpeed**2;
      this.dummy.position.set(x,y,z);
      this.dummy.rotation.set(-.6*tilt*sin(lag),spiral*.4,tilt*cos(lag),'ZXY');
      const scale = .91+.14*fill, width = scale*(.84+.16*fill+.08*sin(Math.PI*fill));
      this.dummy.scale.set(width,scale,width);
      this.dummy.updateMatrix();
      this.lanternBodyMesh.setMatrixAt(activeCount, this.dummy.matrix);
      this.color.setRGB(fade, flicker, 1);
      this.lanternBodyMesh.setColorAt(activeCount, this.color);

      this.dummy.position.set(x, y + 0.02 * scale, z);
      this.dummy.updateMatrix();
      this.lanternRimMesh.setMatrixAt(activeCount, this.dummy.matrix);

      const haloSize = 1.95 * scale * (0.85 + 0.2 * flicker);
      this.dummy.matrix.makeScale(haloSize, haloSize, haloSize).setPosition(x, y + 0.22 * scale, z);
      this.lanternGlowMesh.setMatrixAt(activeCount, this.dummy.matrix);
      this.color.set('#ffc766').multiplyScalar(fade * (0.68 + 0.32 * flicker));
      this.lanternGlowMesh.setColorAt(activeCount, this.color);
      activeCount++;
    }

    this.lanternBodyMesh.count = this.lanternRimMesh.count = this.lanternGlowMesh.count = activeCount;
    if (activeCount > 0) {
      this.lanternBodyMesh.instanceMatrix.needsUpdate = true;
      this.lanternBodyMesh.instanceColor!.needsUpdate = true;
      this.lanternRimMesh.instanceMatrix.needsUpdate = true;
      this.lanternGlowMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.audio.dispose();
    this.notify=undefined;

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse(obj => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach(m => materials.add(m));
        else materials.add(obj.material);
      }
    });
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
    this.group.parent?.remove(this.group);
    this.group.clear();
  }
}
