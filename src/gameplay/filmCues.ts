import { MathUtils, type PerspectiveCamera } from 'three';

const { smoothstep, lerp } = MathUtils;
const paintingAspect = 4 / 3;
const monetAspect = 1200 / 968;

// Seconds are shared by the lens, score, paint deposition and museum handoff.
export const filmCues = {
  // The hem is still below the frame on the turn. Let the wash reach the
  // visible pleats as they enter, and the collar before the first mark.
  hem: 11.65, collar: 17.25,
  rail: 15.2, registered: 19.2, firstMark: 17.6, dry: 24.8, frame: 25.15, title: 26.15, end: 28.5,
} as const;

export function mantleSoak(time: number) {
  const { hem, collar } = filmCues;
  const u = MathUtils.clamp((time - hem) / (collar - hem), 0, 1);
  // Linger over the broad pleats while the back fills the frame. The
  // front moves faster below the crop and again on the distant shoulders.
  return u + .07 * Math.sin(2 * Math.PI * u);
}

export function openFinale(camera: PerspectiveCamera) {
  camera.position.set(-1.6, 14.1, -10.3);
  camera.rotation.set(.247, .04, 0, 'YXZ');
  camera.updateMatrixWorld();
}

export function framedScale(aspect: number) {
  return lerp(.89, .78, smoothstep(aspect, .85, 1.34));
}

export interface FilmFrame {
  time: number;
  registration: number;
  melt: number;
  mount: number;
  plaque: number;
  done: boolean;
}

// The camera exposes a 4:3 negative. Portrait screens get more sky and
// foreground, widescreens get more landscape, never a stretched painting.
export function paintingGate(aspect: number, mount = 0) {
  const scale = lerp(1, framedScale(aspect), mount);
  return { width: scale * Math.min(1, paintingAspect / aspect), height: scale * Math.min(1, aspect / paintingAspect) };
}

export function monetGate(screen: number, mount = 0) {
  const scale = lerp(1, framedScale(screen), mount);
  return { width: Math.min(1, monetAspect / screen) * scale, height: Math.min(1, screen / monetAspect) * scale };
}

// One clock for the portal, the flight, drying paint, frame, music and credits.
export const monetCues = {
  studio: 3.6, rise: 6.4, summit: 10.8, pavilion: 15.8, river: 22.2,
  skim: 24, arch: 26, boat: 27.6, registered: 31.5, dry: 37.2, frame: 37.4,
  title: 38.78, mounted: 39.4, held: 39.95, end: 41.5,
} as const;

export function openMonet(camera: PerspectiveCamera) {
  const rad = Math.PI / 180;
  camera.position.set(45.2, 5.24, -37.2);
  camera.rotation.set(13 * rad, -35 * rad, 1 * rad, 'YXZ');
  camera.fov = 47;
  camera.zoom = Math.min(1, Math.pow(camera.aspect, .72));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
