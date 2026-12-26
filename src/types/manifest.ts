import type * as THREE from 'three';

export type GamePhase =
  | 'gallery'
  | 'entering'
  | 'exploring'
  | 'returning'
  | 'restoring'
  | 'ending_cg'
  | 'appreciation'
  | 'free_roam';



export const memoryIds = ['letter', 'cobalt', 'windmill', 'paper_house'] as const;
export type MemoryId = typeof memoryIds[number];
export function isMemoryId(id: string): id is MemoryId {
  return memoryIds.some(key => key === id);
}

export interface StoryLine {
  text: string;
  seconds: number;
  cue?: 'star' | 'village' | 'spire' | 'home';
}

export interface HotspotInfo {
  id: 'morning_star' | 'vortex' | 'cypress' | 'village' | 'willow' | 'arch' | 'nymphea' | 'mirror';
  title: string;
  subtitle: string;
  /** Normalized 2D coordinates on the painting [0..1] */
  x: number;
  y: number;
  /** <= 60 Chinese characters concise art-history note */
  insight: string;
  /** Ground coordinates [x, z]. Height is sampled from the restored world. */
  revisitPosition: [number, number];
  revisitLookAt: [number, number, number];
}

export interface GalleryPlaceholder {
  id: string;
  title: string;
  subtitle: string;
}

export interface PaintingPalette {
  prussianBlue: string;
  cobaltBlue: string;
  ultramarine: string;
  cerulean: string;
  chromeYellow: string;
  naplesYellow: string;
  ochre: string;
  cypressDark: string;
  warmWindow: string;
  creamWhite: string;
}

export interface GuideSpiritConfig {
  name: string;
  actionLabel: string;
  appearanceId: string;
  coreColor: string;
  wingColor: string;
  trailColor: string;
  voiceId: string;
}

export interface PaintingManifest {
  guideSpirit: GuideSpiritConfig;
  id: string;
  title: string;
  englishTitle: string;
  artist: string;
  year: string;
  dimensions: string;
  museum: string;
  plaqueText: string;
  heroQuote: string;
  heroQuoteAuthor: string;
  monologue: { title: string; lines: StoryLine[] }[];
  memories: Record<MemoryId, { prompt: string; whisper: string; stamp: string; recollection: string }>;
  palette: PaintingPalette;
  hotspots: HotspotInfo[];
  galleryPlaceholders: GalleryPlaceholder[];
}

export interface WorldEventState {
  wellRestored: boolean;
  weathervaneRestored: boolean;
  cypressRestored: boolean;
  glidingUnlocked: boolean;
  vortexRestored: boolean;
  /** 0 = dormant anomaly, 1 = fully awakened */
  restorationProgress: number;
}

export interface JourneyTelemetry {
  endingSeen:boolean;
  cluesUnlocked:boolean;
  clueMask:number;
  clueLetterRead:boolean;
  discoveredMemories: MemoryId[];
  startedAt: number;
  windowsLitCount: number;
  totalWindows: number;
  roofStardustTriggered: boolean;
  catFollowed: boolean;
  catPets: number;
  cypressTouched: boolean;
  asylumShadowDiscovered: boolean;
  bellTowerTimeSeconds: number;
  wellRestored: boolean;
  weathervaneRestored: boolean;
  cypressRestored: boolean;
  scrollOpenedCount: number;
  glidedDistance: number;
  pigments: import('../gameplay/Pigments').PigmentId[];
  skyNotes: number;
  lampChains: number;
  starThrows:number;
  starSkips:number;
  catCaughtStar:boolean;
  starBell:boolean;
  starMeadow:boolean;
  skimCount:number;
  paintingRestored:boolean;
}

export interface InteractivePrompt {
  id: string;
  label: string;
  keyHint: string;
  worldPosition: THREE.Vector3;
  distance: number;
}

export interface PostcardOptions {
  artwork?: HTMLImageElement | HTMLCanvasElement;
  traveler?: import('../art/PostcardTraveler').PostcardTraveler;
  telemetry: JourneyTelemetry;
  manifest: PaintingManifest;
  dateLabel?: string;
}
