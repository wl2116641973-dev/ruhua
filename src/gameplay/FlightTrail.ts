import * as THREE from 'three';
import { vividDepth } from '../shaders/Vivid';

export type FlightTheme = 'starry' | 'garden';

const MAX = 260;
const TAU = Math.PI * 2;

const scratchColor = new THREE.Color();
const scratchSize = new THREE.Vector2();
const scratchWarmPos = new THREE.Vector3();
const scratchWarmDir = new THREE.Vector3();

type RGB = readonly [number, number, number];
function hexToLinear(hex: number): RGB {
  scratchColor.setHex(hex);
  return [scratchColor.r, scratchColor.g, scratchColor.b];
}

// Starry Night: Van Gogh golden-amber, warm starlight, luminous cobalt-cyan
const STARRY_GOLD = hexToLinear(0xffd256);
const STARRY_LIGHT = hexToLinear(0xfff4cf);
const STARRY_COBALT = hexToLinear(0x5ea6ff);
const STARRY_SOFT_BLUE = hexToLinear(0x88beff);

// Water Lilies: Monet sunlit rose-pink, cream-white, misty turquoise
const GARDEN_ROSE = hexToLinear(0xffb8d2);
const GARDEN_CREAM = hexToLinear(0xfff7e8);
const GARDEN_TURQUOISE = hexToLinear(0x76decb);
const GARDEN_WAKE_GOLD = hexToLinear(0xffe8a6);
const GARDEN_WAKE_MINT = hexToLinear(0xb8fff2);

const BURST_GOLD = hexToLinear(0xffe48a);

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aLife;
  attribute float aSeed;

  uniform float uTime;
  uniform float uScale;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSeed;
  varying float vAngle;
  varying float vLife;

  void main() {
    if (aLife <= 0.001 || aSize <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }

    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.5, -mvPos.z);

    float fadeIn = smoothstep(1.0, 0.84, aLife);
    float fadeOut = pow(aLife, 1.3);
    float nearFade = smoothstep(0.45, 1.75, -mvPos.z);
    float farFade = 1.0 - smoothstep(42.0, 115.0, -mvPos.z);
    vAlpha = fadeIn * fadeOut * nearFade * farFade;

    float pulse = 0.86 + 0.14 * sin(uTime * 4.8 + aSeed * 37.0);
    float sizeEnv = 0.54 + 0.54 * sin(aLife * 3.14159265);
    gl_PointSize = clamp(aSize * sizeEnv * pulse * uScale / dist, 1.5, 40.0);

    float spin = (fract(aSeed * 7.13) - 0.5) * 2.2;
    vAngle = aSeed * 6.2831853 + uTime * spin;
    vColor = aColor;
    vSeed = aSeed;
    vLife = aLife;

    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  ${vividDepth}
  uniform float uTheme;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSeed;
  varying float vAngle;
  varying float vLife;

  void main() {
    if (vAlpha <= 0.004 || occluded()) discard;

    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float c = cos(vAngle);
    float s = sin(vAngle);
    vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);

    float kindRoll = fract(vSeed * 13.71);
    float shape = 0.0;
    float core = 0.0;

    if (uTheme < 0.5) {
      if (kindRoll < 0.34) {
        // Delicate Van Gogh painted star glint with soft circular falloff
        float r2 = dot(p, p);
        float d = sqrt(r2);
        float flare = exp(-13.5 * abs(q.x) - 3.6 * abs(q.y))
                    + exp(-13.5 * abs(q.y) - 3.6 * abs(q.x));
        float halo = exp(-5.2 * r2);
        float edge = 1.0 - smoothstep(0.22, 0.96, d);
        shape = (0.62 * halo + 0.56 * flare) * edge;
        core = exp(-16.0 * r2);
      } else {
        // Curved oil brushstroke fleck with fine impasto bristle striations
        float vc = q.y - 0.24 * q.x * q.x;
        float r = length(vec2(q.x * 0.74, vc * 1.82));
        float grain = 0.82 + 0.18 * cos(vc * 18.0 + sin(q.x * 6.0) + vSeed * 19.0);
        float edge = 1.0 - smoothstep(0.24, 0.98, r);
        shape = (exp(-3.4 * r * r) + 0.48 * exp(-14.0 * r * r)) * edge * grain;
        core = exp(-12.5 * r * r);
      }
    } else {
      if (kindRoll < 0.60) {
        // Monet sunlit petal / pollen dab
        float u2 = q.x * (1.0 + 0.34 * q.y);
        float r = length(vec2(u2 * 1.14, q.y * 0.94));
        float grain = 0.86 + 0.14 * cos(q.x * 11.0 - q.y * 9.0 + vSeed * 17.0);
        float edge = 1.0 - smoothstep(0.22, 0.96, r);
        vec2 off = q - vec2(0.0, 0.12);
        shape = (exp(-3.2 * r * r) + 0.38 * exp(-11.5 * dot(off, off))) * edge * grain;
        core = exp(-11.0 * dot(off, off));
      } else {
        // Impressionist shimmering water-glint brushstroke
        float vc = q.y - 0.14 * q.x * q.x;
        float r = length(vec2(q.x * 0.72, vc * 1.92));
        float grain = 0.84 + 0.16 * cos(vc * 18.0 + vSeed * 23.0);
        float edge = 1.0 - smoothstep(0.22, 0.96, r);
        shape = (exp(-3.5 * r * r) + 0.44 * exp(-14.0 * r * r)) * edge * grain;
        core = exp(-13.0 * r * r);
      }
    }

    float alpha = clamp(shape * vAlpha * (uTheme < 0.5 ? 0.86 : 0.76), 0.0, 1.0);
    if (alpha < 0.008) discard;

    vec3 highlight = uTheme < 0.5 ? vec3(1.0, 0.92, 0.72) : vec3(1.0, 0.96, 0.88);
    vec3 rgb = mix(vColor, highlight, core * (uTheme < 0.5 ? 0.18 : 0.12));
    gl_FragColor = vec4(rgb, alpha);
    #include <colorspace_fragment>
  }
`;

export class FlightTrail {
  readonly mesh: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly theme: FlightTheme;
  private readonly positions = new Float32Array(MAX * 3);
  private readonly colors = new Float32Array(MAX * 3);
  private readonly sizes = new Float32Array(MAX);
  private readonly lives = new Float32Array(MAX);
  private readonly seeds = new Float32Array(MAX);

  private readonly vel = new Float32Array(MAX * 3);
  private readonly age = new Float32Array(MAX);
  private readonly dur = new Float32Array(MAX);
  private readonly kind = new Uint8Array(MAX);
  private readonly aux = new Float32Array(MAX * 4);
  private readonly aux2 = new Float32Array(MAX * 2);

  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly lifeAttr: THREE.BufferAttribute;
  private readonly seedAttr: THREE.BufferAttribute;

  private cursor = 0;
  private activeCount = 0;
  private wingAcc = 0;
  private wakeAcc = 0;
  private dirty = false;

  constructor(theme: FlightTheme) {
    this.theme = theme;
    const geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage);
    this.lifeAttr = new THREE.BufferAttribute(this.lives, 1).setUsage(THREE.DynamicDrawUsage);
    this.seedAttr = new THREE.BufferAttribute(this.seeds, 1).setUsage(THREE.DynamicDrawUsage);

    geometry.setAttribute('position', this.posAttr);
    geometry.setAttribute('aColor', this.colAttr);
    geometry.setAttribute('aSize', this.sizeAttr);
    geometry.setAttribute('aLife', this.lifeAttr);
    geometry.setAttribute('aSeed', this.seedAttr);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 440 },
        uTheme: { value: theme === 'garden' ? 1 : 0 },
        uLandscape: { value: null as THREE.Texture | null },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.Points(geometry, material);
    this.mesh.name = theme === 'garden' ? '花径飞絮 · 翼迹' : '星尘翼迹 · 流彩';
    this.mesh.layers.set(2);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    // Stay visible initially so prelude shader precompilation and primeView
    // warm the VAO and program with zero visible pixels; clear() hides it.
    this.mesh.visible = true;
    this.mesh.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(scratchSize);
      material.uniforms.uScale.value = scratchSize.y * 0.48;
    };
  }

  private allocSlot(): number {
    const i = this.cursor;
    this.cursor = (i + 1) % MAX;
    if (this.dur[i] === 0) this.activeCount++;
    return i;
  }

  private spawn(
    px: number, py: number, pz: number,
    vx: number, vy: number, vz: number,
    rgb: RGB,
    size: number,
    life: number,
    kind: number,
    a0 = 0, a1 = 0, a2 = 0, a3 = 0,
    b0 = 0, b1 = 0,
  ) {
    const i = this.allocSlot();
    const i3 = i * 3;
    const i4 = i * 4;
    const i2 = i * 2;
    this.positions[i3] = px;
    this.positions[i3 + 1] = py;
    this.positions[i3 + 2] = pz;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.colors[i3] = rgb[0];
    this.colors[i3 + 1] = rgb[1];
    this.colors[i3 + 2] = rgb[2];
    this.sizes[i] = size;
    this.lives[i] = 1;
    this.seeds[i] = Math.random();
    this.age[i] = 0;
    this.dur[i] = life;
    this.kind[i] = kind;
    this.aux[i4] = a0;
    this.aux[i4 + 1] = a1;
    this.aux[i4 + 2] = a2;
    this.aux[i4 + 3] = a3;
    this.aux2[i2] = b0;
    this.aux2[i2 + 1] = b1;
    this.dirty = true;
    this.mesh.visible = true;
  }

  burstPigment(
    pos: { readonly x: number; readonly y: number; readonly z: number },
    hexColor: string,
    reducedMotion = false,
  ) {
    scratchColor.set(hexColor);
    const pr = scratchColor.r;
    const pg = scratchColor.g;
    const pb = scratchColor.b;
    const count = reducedMotion ? 10 : 42;
    const cx = pos.x;
    const cy = pos.y + 0.48;
    const cz = pos.z;

    for (let k = 0; k < count; k++) {
      const strand = k & 1;
      const frac = k / count;
      const angle0 = frac * Math.PI * 3.0 + strand * Math.PI + (Math.random() - 0.5) * 0.28;
      const baseRadius = 0.55 + Math.random() * 0.28;
      const omega = (3.4 + Math.random() * 1.45) * (strand ? 1 : 0.92);
      const y0 = cy + frac * 1.05 + (Math.random() - 0.5) * 0.18;
      const vy = 1.65 + Math.random() * 1.15;
      const life = 1.26 + Math.random() * 0.22;
      const size = (reducedMotion ? 0.30 : 0.36) + Math.random() * 0.22;

      const i = this.allocSlot();
      const i3 = i * 3;
      const i4 = i * 4;
      const i2 = i * 2;
      this.positions[i3] = cx + Math.cos(angle0) * baseRadius;
      this.positions[i3 + 1] = y0;
      this.positions[i3 + 2] = cz + Math.sin(angle0) * baseRadius;
      this.vel[i3] = 0;
      this.vel[i3 + 1] = vy;
      this.vel[i3 + 2] = 0;

      const goldMix = Math.random();
      if (goldMix < 0.22) {
        this.colors[i3] = BURST_GOLD[0];
        this.colors[i3 + 1] = BURST_GOLD[1];
        this.colors[i3 + 2] = BURST_GOLD[2];
      } else if (goldMix < 0.34) {
        this.colors[i3] = pr * 0.6 + STARRY_LIGHT[0] * 0.4;
        this.colors[i3 + 1] = pg * 0.6 + STARRY_LIGHT[1] * 0.4;
        this.colors[i3 + 2] = pb * 0.6 + STARRY_LIGHT[2] * 0.4;
      } else {
        this.colors[i3] = pr;
        this.colors[i3 + 1] = pg;
        this.colors[i3 + 2] = pb;
      }

      this.sizes[i] = size;
      this.lives[i] = 1;
      this.seeds[i] = Math.random();
      this.age[i] = 0;
      this.dur[i] = life;
      this.kind[i] = 3;
      this.aux[i4] = cx;
      this.aux[i4 + 1] = y0;
      this.aux[i4 + 2] = cz;
      this.aux[i4 + 3] = angle0;
      this.aux2[i2] = baseRadius;
      this.aux2[i2 + 1] = omega;
    }

    this.dirty = true;
    this.mesh.visible = true;
  }

  update(
    dt: number,
    elapsed: number,
    pos: { readonly x: number; readonly y: number; readonly z: number },
    bodyYaw: number,
    wingSpread: number,
    gliding: boolean,
    speed: number,
    landingImpulse: number,
    overWater: boolean,
    waterY: number,
    reducedMotion: boolean,
  ) {
    const shouldEmit = gliding || landingImpulse > 0.25;
    if (this.activeCount === 0 && !shouldEmit) {
      if (this.mesh.visible) this.mesh.visible = false;
      this.wingAcc = 0;
      this.wakeAcc = 0;
      return;
    }

    const h = Math.min(Math.max(dt, 0), 0.05);
    const isGarden = this.theme === 'garden';
    const rx = Math.cos(bodyYaw);
    const rz = -Math.sin(bodyYaw);
    const bx = Math.sin(bodyYaw);
    const bz = Math.cos(bodyYaw);

    // 1. Wingtip flight streams
    if (gliding) {
      const dive = speed > 12 ? Math.min(1, (speed - 12) / 9) : 0;
      const spread = Math.min(1, Math.max(0, wingSpread));
      // Track the visible outer wingtip hem from fold (~1.05m) to full glide (~1.55m)
      const tipSpan = 1.05 + 0.50 * spread;
      const pairRate = reducedMotion ? 8 : 30 + 18 * dive;
      this.wingAcc = Math.min(this.wingAcc + h * pairRate, 4);
      while (this.wingAcc >= 1) {
        this.wingAcc -= 1;
        for (let s = 0; s < 2; s++) {
          const side = s === 0 ? -1 : 1;
          const jx = (Math.random() - 0.5) * 0.16;
          const jy = (Math.random() - 0.5) * 0.14;
          const jz = (Math.random() - 0.5) * 0.16;
          const wx = pos.x + side * tipSpan * rx + 0.46 * bx + jx;
          const wy = pos.y + 1.2 + jy;
          const wz = pos.z + side * tipSpan * rz + 0.46 * bz + jz;

          const out = side * (0.34 + Math.random() * 0.36);
          const trail = 0.52 + Math.random() * 0.62;
          const vx = out * rx + trail * bx + (Math.random() - 0.5) * 0.26;
          const vz = out * rz + trail * bz + (Math.random() - 0.5) * 0.26;

          if (!isGarden) {
            const roll = Math.random();
            const goldBias = 0.46 + 0.24 * dive;
            const rgb = roll < goldBias
              ? STARRY_GOLD
              : roll < goldBias + 0.24
                ? STARRY_LIGHT
                : STARRY_COBALT;
            const vy = 0.12 + Math.random() * 0.38;
            const size = 0.30 + Math.random() * 0.20 + 0.08 * dive;
            const life = 1.15 + Math.random() * 0.52;
            this.spawn(wx, wy, wz, vx, vy, vz, rgb, size, life, 0, side);
          } else {
            const roll = Math.random();
            const rgb = roll < 0.38
              ? GARDEN_ROSE
              : roll < 0.66
                ? GARDEN_CREAM
                : GARDEN_TURQUOISE;
            const vy = -0.16 - Math.random() * 0.32;
            const size = 0.28 + Math.random() * 0.18;
            const life = 1.2 + Math.random() * 0.55;
            this.spawn(wx, wy, wz, vx, vy, vz, rgb, size, life, 0, side);
          }
        }
      }
    } else {
      this.wingAcc = 0;
    }

    // 2. Low-skim Monet pond sparkle wake
    if (isGarden && gliding && overWater) {
      const clearance = pos.y - waterY;
      if (clearance > -0.15 && clearance < 2.5) {
        const prox = 1 - Math.max(0, clearance) / 2.5;
        const wakeRate = reducedMotion ? 8 : 24 + 32 * prox;
        this.wakeAcc = Math.min(this.wakeAcc + h * wakeRate, 5);
        while (this.wakeAcc >= 1) {
          this.wakeAcc -= 1;
          const side = Math.random() < 0.5 ? -1 : 1;
          const lat = side * (0.45 + Math.random() * 0.72);
          const back = 0.35 + Math.random() * 0.52;
          const wx = pos.x + lat * rx + back * bx + (Math.random() - 0.5) * 0.18;
          const wy = waterY + 0.06 + Math.random() * 0.09;
          const wz = pos.z + lat * rz + back * bz + (Math.random() - 0.5) * 0.18;
          const spreadSpeed = side * (1.05 + (0.65 + 0.65 * prox) * Math.random());
          const vx = spreadSpeed * rx + (0.4 + Math.random() * 0.5) * bx;
          const vy = 0.22 + Math.random() * 0.42;
          const vz = spreadSpeed * rz + (0.4 + Math.random() * 0.5) * bz;
          const roll = Math.random();
          const rgb = roll < 0.4
            ? GARDEN_WAKE_GOLD
            : roll < 0.72
              ? GARDEN_TURQUOISE
              : GARDEN_WAKE_MINT;
          const size = 0.3 + Math.random() * 0.22 + 0.08 * prox;
          const life = 0.72 + Math.random() * 0.42;
          this.spawn(wx, wy, wz, vx, vy, vz, rgb, size, life, 1, waterY);
        }
      } else {
        this.wakeAcc = 0;
      }
    } else {
      this.wakeAcc = 0;
    }

    // 3. Touchdown dust / starlight puff
    if (landingImpulse > 0.25) {
      const strength = Math.min(1, landingImpulse);
      const count = reducedMotion ? 4 : Math.round(10 + 4 * strength);
      for (let k = 0; k < count; k++) {
        const angle = (k / count) * TAU + (Math.random() - 0.5) * 0.35;
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const rad = 0.28 + Math.random() * 0.16;
        const speedOut = (1.15 + Math.random() * 0.95) * (0.75 + 0.45 * strength);
        const px = pos.x + ca * rad;
        const py = pos.y + 0.1 + Math.random() * 0.12;
        const pz = pos.z + sa * rad;
        const roll = Math.random();
        const rgb = !isGarden
          ? (roll < 0.45 ? STARRY_LIGHT : roll < 0.8 ? STARRY_GOLD : STARRY_SOFT_BLUE)
          : (roll < 0.42 ? GARDEN_CREAM : roll < 0.75 ? GARDEN_ROSE : GARDEN_TURQUOISE);
        const size = 0.3 + Math.random() * 0.18;
        const life = 0.62 + Math.random() * 0.32;
        this.spawn(px, py, pz, ca * speedOut, 0.42 + Math.random() * 0.46, sa * speedOut, rgb, size, life, 2);
      }
    }

    // Integrate active particles
    let alive = 0;
    const dragStarry = Math.exp(-1.12 * h);
    const dragGarden = Math.exp(-1.35 * h);
    const dragWake = Math.exp(-2.15 * h);
    const dragPuff = Math.exp(-2.75 * h);

    for (let i = 0; i < MAX; i++) {
      const d = this.dur[i];
      if (d === 0) continue;
      const a = this.age[i] + h;
      if (a >= d) {
        this.dur[i] = 0;
        this.lives[i] = 0;
        this.sizes[i] = 0;
        this.dirty = true;
        continue;
      }
      this.age[i] = a;
      const u = a / d;
      this.lives[i] = 1 - u;
      alive++;

      const i3 = i * 3;
      const k = this.kind[i];
      if (k === 3) {
        // Pigment double-helix vortex
        const i4 = i * 4;
        const i2 = i * 2;
        const cx = this.aux[i4];
        const cz = this.aux[i4 + 2];
        const theta = this.aux[i4 + 3] + this.aux2[i2 + 1] * a;
        const rad = this.aux2[i2] + 1.05 * Math.sin(u * Math.PI * 0.82) + 0.24 * u;
        this.positions[i3] = cx + Math.cos(theta) * rad;
        this.positions[i3 + 1] += this.vel[i3 + 1] * (1 - 0.36 * u) * h;
        this.positions[i3 + 2] = cz + Math.sin(theta) * rad;
      } else if (k === 0) {
        const seed = this.seeds[i];
        if (!isGarden) {
          // Helical Van Gogh wind curl
          const swirlX = Math.sin(elapsed * 3.3 + seed * 21.0) * 0.95;
          const swirlY = Math.cos(elapsed * 2.9 + seed * 17.0) * 0.62;
          const swirlZ = Math.cos(elapsed * 3.1 + seed * 25.0) * 0.95;
          this.vel[i3] = (this.vel[i3] + swirlX * h) * dragStarry;
          this.vel[i3 + 1] = (this.vel[i3 + 1] + swirlY * h) * dragStarry;
          this.vel[i3 + 2] = (this.vel[i3 + 2] + swirlZ * h) * dragStarry;
        } else {
          // Monet pollen & petal breeze flutter
          const swayX = Math.sin(elapsed * 2.5 + seed * 19.0) * 0.72;
          const swayZ = Math.cos(elapsed * 2.1 + seed * 23.0) * 0.72;
          this.vel[i3] = (this.vel[i3] + swayX * h) * dragGarden;
          this.vel[i3 + 1] = (this.vel[i3 + 1] - 0.24 * h) * dragGarden;
          this.vel[i3 + 2] = (this.vel[i3 + 2] + swayZ * h) * dragGarden;
        }
        this.positions[i3] += this.vel[i3] * h;
        this.positions[i3 + 1] += this.vel[i3 + 1] * h;
        this.positions[i3 + 2] += this.vel[i3 + 2] * h;
      } else if (k === 1) {
        // Pond surface wake
        const wY = this.aux[i * 4];
        this.vel[i3] *= dragWake;
        this.vel[i3 + 1] = (this.vel[i3 + 1] - 0.55 * h) * dragWake;
        this.vel[i3 + 2] *= dragWake;
        this.positions[i3] += this.vel[i3] * h;
        const ny = this.positions[i3 + 1] + this.vel[i3 + 1] * h;
        this.positions[i3 + 1] = ny < wY + 0.04 ? wY + 0.04 : ny;
        this.positions[i3 + 2] += this.vel[i3 + 2] * h;
      } else {
        // Touchdown ring puff
        this.vel[i3] *= dragPuff;
        this.vel[i3 + 1] = (this.vel[i3 + 1] - 0.85 * h) * dragPuff;
        this.vel[i3 + 2] *= dragPuff;
        this.positions[i3] += this.vel[i3] * h;
        this.positions[i3 + 1] += this.vel[i3 + 1] * h;
        this.positions[i3 + 2] += this.vel[i3 + 2] * h;
      }
      this.dirty = true;
    }

    this.activeCount = alive;
    this.mesh.material.uniforms.uTime.value = elapsed;
    this.mesh.visible = alive > 0;

    if (this.dirty) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
      this.sizeAttr.needsUpdate = true;
      this.lifeAttr.needsUpdate = true;
      this.seedAttr.needsUpdate = true;
      this.dirty = false;
    }
  }

  warm(camera: THREE.Camera) {
    camera.getWorldPosition(scratchWarmPos);
    camera.getWorldDirection(scratchWarmDir);
    scratchWarmPos.addScaledVector(scratchWarmDir, 3.0);
    for (let i = 0; i < 2; i++) {
      const i3 = i * 3;
      this.positions[i3] = scratchWarmPos.x + (i ? 0.04 : -0.04);
      this.positions[i3 + 1] = scratchWarmPos.y;
      this.positions[i3 + 2] = scratchWarmPos.z;
      this.colors[i3] = 1;
      this.colors[i3 + 1] = 1;
      this.colors[i3 + 2] = 1;
      this.sizes[i] = 0.08;
      // Low life keeps vAlpha > 0.004 so fragment shader executes occluded()
      // and both brushstroke branches while alpha < 0.008 discards invisibly.
      this.lives[i] = 0.015;
      this.seeds[i] = i === 0 ? 0.2 : 0.7;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.lifeAttr.needsUpdate = true;
    this.seedAttr.needsUpdate = true;
    this.mesh.visible = true;
  }

  clear() {
    this.dur.fill(0);
    this.age.fill(0);
    this.lives.fill(0);
    this.sizes.fill(0);
    this.activeCount = 0;
    this.wingAcc = 0;
    this.wakeAcc = 0;
    this.lifeAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.dirty = false;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.material.uniforms.uLandscape.value = null;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
