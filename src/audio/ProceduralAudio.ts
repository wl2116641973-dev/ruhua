import { MathUtils } from 'three';
import type { PondSound } from '../world/PondLife';
import type { GamePhase, MemoryId } from '../types/manifest';
import { SampleBank, type PianoNote, type SamplePath } from './SampleBank';
import { filmCues, monetCues as dawn } from '../gameplay/filmCues';

export interface AmbienceParams {
  pond?:boolean;
  waterProximity?:number;
  windIntensity: number;
  nearAnomaly: number;
  isGliding: boolean;
  airspeed?:number;
  verticalSpeed?:number;
  flightLift?:number;
  galleryBlend?:number;
  galleryPan?:number;
  resting?: boolean;
  updraft?: number;
  isMoving: boolean;
  surface: 'timber'|'grass'|'soil'|'stone'|'tile'|'water';
  groundSpeed: number;
  restorationProgress: number;
}

const LOOPS = {
  air: 'sfx/ambience_night_air.ogg',
  wind: 'sfx/wind_soft_loop.ogg',
  water: 'sfx/water_ripple_loop.ogg',
} as const;
type Layer = keyof typeof LOOPS;
const MAX_VOICES = 22;
const ONE_SHOT_LIMIT = MAX_VOICES - Object.keys(LOOPS).length;
const STEP_SAMPLES = {
  stone: ['sfx/footstep_stone_01.ogg', 'sfx/footstep_stone_02.ogg', 'sfx/footstep_stone_03.ogg'],
  soil: ['sfx/footstep_dirt_01.ogg', 'sfx/footstep_dirt_02.ogg', 'sfx/footstep_dirt_03.ogg'],
  timber: ['sfx/footstep_wood_01.ogg','sfx/footstep_wood_02.ogg','sfx/footstep_wood_03.ogg'],
  grass: ['sfx/footstep_grass_01.ogg', 'sfx/footstep_grass_02.ogg'],
  water: ['sfx/water_bubble_soft.ogg'],
} as const;
const HARP = ['sfx/star_harp_c5.mp3', 'sfx/star_harp_e5.mp3', 'sfx/star_harp_g5.mp3'] as const;
const BRONZE = 'sfx/church_bell_bronze.mp3';
const BOWL = 'sfx/bell_deep_bowl.mp3';
const ROPE = 'sfx/bell_rope_toll.mp3';
const LINEN = 'sfx/canvas_cloth_unroll.ogg';
const SLIDE = 'sfx/paper_slide.wav';
const CHIME = 'sfx/star_chime_single.mp3';
const HARMONIC = 'sfx/star_chime_harmonic.mp3';
const SHIMMER = 'sfx/star_chime_shimmer.mp3';
const TREE_UP = 'sfx/star_belltree_up.ogg';
const TREE_DOWN = 'sfx/star_belltree_down.ogg';
const TRIANGLE = 'sfx/star_triangle_resonance.ogg';
const SCALE: readonly PianoNote[] = ['C4', 'D4', 'E4', 'G4', 'A4', 'B4', 'D5'];
// Leave room for the long opening bell. The three notes heard at the bridge
// come back an octave higher when the pigment takes flight.
const filmScore:readonly [number,PianoNote|SamplePath,number][]=[
  [3.42,'C3',.151],[3.87,'G3',.091],[4.31,'E4',.118],[5.23,'G4',.082],
  [6.14,'A3',.142],[6.58,'E4',.118],[7.04,'B4',.09],[7.51,HARP[1],.067],
  [8.89,'D3',.106],[9.35,'A3',.08],[10.25,'D4',.114],[11.16,'G4',.097],
  [12.52,'C4',.131],[12.97,'G4',.111],[13.43,HARP[1],.11],[14.33,'B4',.076],
  [15.23,'A3',.164],[15.47,'E4',.122],[15.92,'G4',.11],[16.38,'B4',.091],
  [16.81,'D5',.084],[filmCues.firstMark,HARMONIC,.138],
  [17.76,'E3',.18],[18.22,'B4',.096],[18.67,'A4',.1],
  [filmCues.registered,'C3',.194],[19.39,'G3',.169],[19.69,'D4',.125],
  [20.01,'E4',.132],[20.26,'G4',.098],[20.51,SHIMMER,.106],
  [21.36,'A4',.14],[21.82,'G4',.114],[22.27,'D4',.109],[22.65,HARP[2],.09],
  [23.18,'G3',.144],[23.61,'D4',.126],[24.07,'B4',.097],
  [filmCues.dry,'C3',.17],[25.03,'G3',.13],[25.32,'E4',.11],
  [filmCues.title,HARP[0],.115],
];
// D–A–E on the piano, answered in the upper register by the concert
// harp. The bass drops away at the pavilion. At the bridge the same
// intervals run in reverse before opening into a suspended D6/9.
const morningScore:readonly [number,PianoNote|SamplePath,number,Articulation?][]=[
  [1.27,'A4',.086],[1.8,'E4',.094],[2.34,'D4',.083],[2.88,HARP[1],.067],
  [dawn.studio,'G3',.145],[3.96,'D4',.106],[4.32,'B4',.108],[4.93,'A4',.083],
  [5.57,'E4',.108],[6.01,'G4',.098],
  [dawn.rise,'A3',.172],[6.58,'E4',.12],[6.86,'B4',.1],[7.24,'D5',.097],
  [7.68,HARP[1],.097],[8.25,'E3',.154],[8.61,'G3',.116],[8.96,'D4',.121],
  [9.31,'E4',.116],[9.66,'G4',.127],[9.99,'B4',.108],[10.28,'D5',.097],
  [10.55,HARP[1],.086],[dawn.summit,'C3',.21],[10.89,'G3',.179],[11.04,'D4',.147],
  [11.29,'E4',.136],[11.53,HARP[2],.127],[11.86,SHIMMER,.091,{rate:.84,attack:.07}],
  [12.55,'B4',.114],[13.19,'G4',.108],[13.82,'E4',.099],[14.55,'D4',.093],
  [dawn.pavilion,HARP[0],.084],[16.31,'G4',.073],[16.98,'A4',.081],[17.49,'E4',.078],
  [17.96,'sfx/water_drop_01.wav',.118,{rate:1.17,duration:.91,release:.43}],
  [18.33,'E3',.145],[18.72,'B4',.114],[19.11,'A4',.099],[19.5,'E4',.09],
  [19.89,'G3',.136],[20.28,'D4',.113],[20.67,'G4',.124],[21.06,HARP[1],.088],
  [21.45,'D5',.111],[21.84,'B4',.111],[dawn.river,'A3',.156],[22.56,'E4',.098],
  [22.92,'A4',.098],[23.28,'B4',.086],[23.64,'D5',.076],
  [dawn.skim,HARP[1],.098],[24.34,'D5',.105],[24.68,'A4',.119],[25.02,'E4',.127],
  [25.36,'A3',.146],[dawn.arch,'D3',.197,{cutoff:1800,send:.41}],
  [26.18,HARMONIC,.12,{rate:.78,send:.42}],[26.47,'A3',.134],[26.92,'D4',.12],
  [dawn.boat,'G3',.161],[27.93,'D4',.126],[28.26,'A4',.125],[28.59,'B4',.117],
  [28.92,HARP[1],.105],[29.36,'E3',.167],[29.74,'G3',.132],[30.12,'B4',.11],
  [30.5,'D5',.102],[dawn.registered,'D3',.214],[31.61,'A3',.182],[31.81,'E4',.164],
  [32.08,'B4',.135],[32.35,HARP[1],.111],[32.62,HARP[2],.105],
  [33.13,'G3',.178],[33.42,'D4',.133],[33.71,'G4',.121],[34,'A4',.111],
  [34.29,'D5',.112],[34.64,'A3',.173],[34.93,'E4',.15],[35.22,'B4',.13],
  [35.51,'D5',.122],[35.8,HARP[1],.121],[36.09,HARP[2],.112],[36.41,SHIMMER,.098],
  [dawn.dry,'D3',.216],[dawn.frame,'A3',.173],[37.61,'E4',.144],[37.82,'A4',.124],
  [38.03,'B4',.114],[dawn.title,HARP[0],.11,{rate:2**(2/12),duration:3,release:2.2}],
  [dawn.title+.09,TRIANGLE,.052,{rate:.68,attack:.026,release:2.4,duration:2.92}],
];
// Played from the visible passage clock. Fractions mark contact, toe-off,
// mantle extension, liquefaction, the aperture and the return of gravity.
type EntryCue=readonly [number,PianoNote|SamplePath,number,Articulation?];
const nightEntry:readonly EntryCue[]=[
  [0,LINEN,.107,{rate:.79,duration:.76,release:.44,cutoff:2300}],
  [.016,'C3',.208,{duration:2.8,release:2.1}],
  [.062,HARMONIC,.079,{rate:.63,pan:-.48,send:.32}],
  [.129,LOOPS.wind,.24,{offset:.8,duration:1.69,attack:.78,release:.87,cutoff:660,endCutoff:4200}],
  [.157,'G3',.154,{pan:-.23}],
  [.254,'E4',.131],
  [.318,HARP[0],.125,{pan:.26}],
  [.384,HARP[2],.097,{pan:.59}],
  [.443,SLIDE,.23,{rate:.68,duration:.68,attack:.06,release:.38,cutoff:2600,pan:.38}],
  [.469,LOOPS.wind,.35,{offset:1.4,duration:1.75,attack:.84,release:.89,cutoff:4400,endCutoff:510}],
  [.523,SHIMMER,.129,{rate:.82,attack:.1,pan:-.42}],
  [.608,BRONZE,.135,{rate:.63,attack:.024,duration:3.3,release:2.91,cutoff:2200,endCutoff:640,send:.36}],
  [.637,'C3',.193],
  [.713,'G3',.125,{pan:-.29}],
  [.809,'D5',.127,{pan:.33}],
  [.919,HARP[1],.088,{rate:.94,send:.34}],
];
const gardenEntry:readonly EntryCue[]=[
  [0,'sfx/water_drop_01.wav',.17,{rate:1.09,pan:-.23}],
  [.043,'D4',.128,{cutoff:2700}],
  [.086,LOOPS.water,.213,{offset:.8,duration:2.56,attack:.52,release:1.3,cutoff:1300,endCutoff:3100}],
  [.146,'sfx/water_drop_01.wav',.099,{rate:1.43,pan:.46}],
  [.184,'A4',.104,{pan:.31}],
  [.217,LOOPS.wind,.173,{duration:1.95,attack:.89,release:.93,cutoff:1200,endCutoff:4100}],
  [.282,HARP[1],.116,{pan:-.32}],
  [.366,'B4',.102,{pan:.19}],
  [.452,'sfx/water_drops_ambience.ogg',.124,{duration:1.64,attack:.21,release:.83,pan:-.42}],
  [.484,LOOPS.water,.31,{duration:2.18,offset:1.4,rate:.81,attack:.79,release:1.36,cutoff:4200,endCutoff:960}],
  [.54,HARP[0],.1,{rate:1.122,pan:.38}],
  [.602,TRIANGLE,.095,{rate:.68,duration:2.62,release:2.29,attack:.04,send:.38}],
  [.622,'D3',.19],
  [.682,'A3',.129,{pan:-.29}],
  [.76,'E4',.123,{pan:.24}],
  [.886,HARP[1],.091,{pan:.18,send:.38}],
  [.927,'sfx/water_drop_01.wav',.064,{rate:.84,cutoff:1900}],
];
const whole=[0,2,4,6,8,10];
const PHASE_LEVEL: Record<GamePhase, number> = {
  gallery: .22, entering: .58, exploring: 1, returning:.45, restoring:.82,
  ending_cg: .55, appreciation: .48, free_roam: .88,
};

interface Mix {
  ctx: AudioContext;
  bank: SampleBank;
  volume: GainNode;
  gate: GainNode;
  ambience: GainNode;
  eggs: GainNode;
  room: ConvolverNode;
  sum: DynamicsCompressorNode;
}

interface Loop {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  level: GainNode;
  panner?: StereoPannerNode;
}

interface Articulation {
  rate?: number;
  offset?: number;
  duration?: number;
  attack?: number;
  release?: number;
  cutoff?: number;
  endCutoff?: number;
  send?: number;
  maxLate?: number;
  pan?:number;
  purr?: boolean;
}

function unit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function hold(param: AudioParam, now: number): void {
  const level = param.value;
  if (param.cancelAndHoldAtTime?.(now)) return;
  param.cancelScheduledValues(now);
  param.setValueAtTime(level, now);
}

// Fold the first 80 ms into the tail once, then loop from the end of that head.
function joinLoop(buffer: AudioBuffer): number {
  const frames = Math.min(Math.floor(buffer.sampleRate * .08), Math.floor(buffer.length / 2));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < frames; i++) {
      const t = (i + 1) / frames;
      const tail = data.length - frames + i;
      data[tail] = data[tail] * Math.cos(t * Math.PI / 2) + data[i] * Math.sin(t * Math.PI / 2);
    }
  }
  return frames / buffer.sampleRate;
}

function createRoom(ctx: AudioContext): ConvolverNode {
  const room = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * 1.5), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      low = .76 * low + .24 * (Math.random() * 2 - 1);
      data[i] = low * (1 - i / data.length) ** 2.6;
    }
  }
  room.buffer = impulse;
  return room;
}

/** Sample-based score and foley. */
export class ProceduralAudio {
  private mix: Mix | null = null;
  private readonly loops = new Map<Layer, Loop>();
  private readonly voices = new Set<AudioScheduledSourceNode>();
  private lastHover=-Infinity;
  private shutterNoise?:AudioBuffer;
  private galleryBlend=0;
  private galleryPan=0;
  private lastGalleryMix=-Infinity;
  private readonly purrs = new Set<OscillatorNode>();
  private disposed = false;
  private muted = false;
  private suspended=false;
  private muteTimer?:ReturnType<typeof setTimeout>;
  private nextResume=0;
  private readonly envelopes=new Map<AudioScheduledSourceNode,AudioParam>();
  private generation = 0;
  private phase: GamePhase = 'gallery';
  private nextPhrase = 0;
  private quietLetter = false;
  private phrase = 0;
  private garden=false;
  private morningPhrase=0;
  private lastWater=-Infinity;
  private nextFilmNote = 0;
  private nextEntryNote = 0;
  private filmTime=0;
  private nextMix = 0;
  private hushUntil = 0;
  private stepAccumulator = 0;
  private previousStep?: SamplePath;
  private lastBrush = -Infinity;
  private lastHarp = -Infinity;
  private lastStar = -Infinity;

  private primed?: {ctx:AudioContext;room:ConvolverNode};

  // Opening the device and generating the impulse can block the first walk.
  // Keep this graph silent and disconnected until an actual input resumes it.
  public prime(): void {
    if(this.disposed || this.mix || this.primed) return;
    const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    let ctx:AudioContext|undefined;
    try {
      ctx=new Context();
      void ctx.suspend().catch(()=>{});
      this.primed={ctx,room:createRoom(ctx)};
    } catch {
      if(ctx) void ctx.close().catch(()=>{});
    }
  }

  public init(): void {
    if (this.disposed || this.muted || this.suspended || typeof window === 'undefined') return;
    let ctx = this.mix?.ctx;
    try {
      if (!ctx) {
        const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) return;
        const primed=this.primed;
        this.primed=undefined;
        ctx = primed?.ctx ?? new Context();
        if(primed && ctx.state==='running') void ctx.resume().catch(()=>{});
        const volume = ctx.createGain();
        volume.gain.value = this.muted ? 0 : .85;
        const gate = ctx.createGain();
        const ambience = ctx.createGain();
        const room = primed?.room ?? createRoom(ctx);
        const sum = ctx.createDynamicsCompressor();
        sum.threshold.value = -15;
        sum.knee.value = 16;
        sum.ratio.value = 4;
        sum.attack.value = .006;
        sum.release.value = .2;

        // The room return and every dry voice pass through the same final hush gate.
        room.connect(sum);
        ambience.connect(sum);
        const eggs=ctx.createGain();
        eggs.gain.value=this.quietLetter ? .13 : 1;
        eggs.connect(sum);
        sum.connect(gate);
        gate.connect(volume);
        volume.connect(ctx.destination);
        const bank = new SampleBank(ctx);
        this.mix = { ctx, volume, gate, ambience, eggs, room, sum, bank };
        bank.preload([HARMONIC,'sfx/tile_contact.ogg',...STEP_SAMPLES.stone]);
        bank.preload([...nightEntry,...gardenEntry].map(([,note])=>this.path(note)));
        for (const layer of Object.keys(LOOPS) as Layer[]) this.startLoop(this.mix, layer);
        this.preparePhase();
      }
      if (ctx.state==='suspended' || (ctx.state as string)==='interrupted') {
        this.nextResume=performance.now()+500;
        void ctx.resume().catch(()=>{});
      }
    } catch {
      if (!this.mix && ctx) void ctx.close().catch(() => {});
    }
  }

  /** Pause the shared device while the tab is hidden and resume it on return. */
  public setSuspended(hidden: boolean): void {
    if (this.disposed) return;
    this.suspended=hidden;
    const ctx = this.mix?.ctx;
    if (!ctx || ctx.state === 'closed') return;
    if (hidden) {
      if (ctx.state !== 'suspended') void ctx.suspend().catch(() => {});
    } else if (!this.muted) {
      void ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    clearTimeout(this.muteTimer);
    this.muted = muted;
    if (muted) this.retireVoices(.035);
    else this.init();
    if (!this.mix || this.mix.ctx.state === 'closed') return;
    const { ctx, volume } = this.mix;
    const now = ctx.currentTime;
    hold(volume.gain, now);
    volume.gain.linearRampToValueAtTime(muted ? 0 : .85, now + .04);
    if(muted) this.muteTimer=setTimeout(()=>{
      if(this.muted && !this.disposed && ctx.state!=='closed') void ctx.suspend().catch(()=>{});
    },65);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setPhase(phase: GamePhase,garden=false): void {
    if (this.phase===phase && this.garden===garden) return;
    this.retireVoices(.085);
    this.garden=garden;
    this.phase = phase;
    this.preparePhase();
  }

  private retireVoices(seconds:number) {
    this.generation++;
    if(!this.mix) return;
    const now=this.mix.ctx.currentTime,end=now+seconds;
    for(const [source,envelope] of this.envelopes) {
      hold(envelope,now);
      envelope.linearRampToValueAtTime(0,end);
      source.stop(end+.005);
      this.voices.delete(source);
    }
    this.envelopes.clear();
    for(const pulse of this.purrs) pulse.stop(end);
    this.purrs.clear();
  }

  private preparePhase(): void {
    if (!this.mix) return;
    const { bank, ctx } = this.mix;
    this.nextPhrase = ctx.currentTime + (this.phase === 'gallery' ? .45 : 1.8);
    if(this.garden) bank.preload([...HARP,'sfx/water_drop_01.wav','sfx/water_drops_ambience.ogg',
      ...STEP_SAMPLES.water,HARMONIC,CHIME,TRIANGLE,...morningScore.map(([,n])=>this.path(n))]);
    if (this.phase === 'gallery' || this.phase === 'entering' || this.phase === 'exploring') {
      bank.preload([...Object.values(STEP_SAMPLES).flat(),'sfx/tile_contact.ogg',
        'sfx/paper_scroll_open.ogg', 'sfx/paper_page_flip_01.ogg', CHIME, HARMONIC,
        'piano/C4.mp3', 'piano/G4.mp3', 'piano/A3.mp3', 'piano/D5.mp3', BOWL, ROPE,
        BRONZE,LINEN,'sfx/water_drop_01.wav']);
    }
    if (this.phase === 'restoring') {
      bank.preload([BRONZE,BOWL,ROPE,TREE_UP,...HARP,'piano/D5.mp3',...filmScore.map(([,note])=>this.path(note))]);
    }
  }

  private startLoop(mix: Mix, layer: Layer): void {
    const { ctx, bank, ambience } = mix;
    void bank.load(LOOPS[layer], false).then(buffer => {
      if (!buffer || this.mix !== mix || ctx.state === 'closed') return;
      const source = ctx.createBufferSource();
      source.loopStart = joinLoop(buffer);
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = .35;
      const level = ctx.createGain();
      level.gain.value = 0;
      source.connect(filter);
      filter.connect(level);
      const panner=ctx.createStereoPanner?.();
      if(panner) level.connect(panner).connect(ambience);
      else level.connect(ambience);
      source.start();
      this.loops.set(layer, { source, filter, level, panner });
    }).catch(() => {});
  }

  private blend(layer: Layer, now: number, level: number, cutoff: number, response: number, pan=0): void {
    const loop = this.loops.get(layer);
    if (!loop) return;
    loop.level.gain.setTargetAtTime(level * PHASE_LEVEL[this.phase] * (this.quietLetter ? .13 : 1), now, response);
    loop.filter.frequency.setTargetAtTime(cutoff, now, response);
    loop.panner?.pan.setTargetAtTime(pan,now,response);
  }

  public updateAmbience(dt: number, params: AmbienceParams): void {
    if(!this.mix || this.suspended || this.muted) return;
    if(this.mix.ctx.state!=='running') {
      if(performance.now()>=this.nextResume) this.init();
      return;
    }
    const now = this.mix.ctx.currentTime;
    const restoration = unit(params.restorationProgress);
    const near = unit(params.nearAnomaly) * (1 - restoration);
    // The filters interpolate between control updates independently of frame rate.
    if (now >= this.nextMix) {
      this.nextMix = now + .05;
      if(this.phase==='gallery' && params.galleryBlend!==undefined) {
        // Physical beds and the next phrase follow the same listener, even
        // after returning from a different canvas or a saved journey.
        const blend=unit(params.galleryBlend??0);
        const pan=MathUtils.clamp(params.galleryPan??0,-.28,.28);
        const follow=1-Math.exp(-(now-this.lastGalleryMix)/.8);
        this.lastGalleryMix=now;
        this.galleryBlend+=(blend-this.galleryBlend)*follow;
        this.galleryPan+=(pan-this.galleryPan)*follow;
        this.blend('air',now,.17-.105*blend,2450,.8,pan);
        this.blend('wind',now,.061-.049*blend,980+440*blend,.8,Math.max(-.28,pan-.14*blend));
        this.blend('water',now,.24*blend,3000+1750*blend,.8,Math.min(.28,pan+.14*(1-blend)));
      } else this.landscapeMix(params,now,restoration,near);
    }

    if (this.muted || now < this.hushUntil) return;
    // Inside paintings both feet report contacts directly from the gait solver.
    if (this.phase==='gallery' && params.isMoving) {
      this.stepAccumulator += Math.min(unit(dt), .25) * unit(params.groundSpeed / 8.2) * 8.2 * 1.95;
      if (this.stepAccumulator >= Math.PI) {
        this.stepAccumulator %= Math.PI;
        this.footfall(now, params.surface);
      }
    } else {
      this.stepAccumulator = Math.min(this.stepAccumulator, 1.1);
    }
    if (!this.quietLetter && now >= this.nextPhrase && (this.phase === 'gallery' || this.phase === 'exploring'
      || this.phase === 'free_roam' || this.phase === 'appreciation')) {
      if(this.phase==='gallery' && params.galleryBlend!==undefined) this.hallPhrase(now);
      else if(params.pond) this.morning(now,restoration,params.waterProximity??0);
      else this.nocturne(now, restoration, near);
    }
  }

  private landscapeMix(params:AmbienceParams,now:number,restoration:number,near:number) {
    const wind = unit(params.windIntensity);
    const film=this.garden && this.phase==='ending_cg';
    const t=this.filmTime;
    const swell=(at:number,width:number)=>Math.exp(-(((t-at)/width)**2));
    const lift=film ? swell(dawn.summit,4.2)+.52*swell(dawn.river-1.7,1.7) : unit(params.updraft ?? 0);
    const glide=film ? lift : params.isGliding ? 1 : 0;
    const breath = .9 + .1 * Math.sin(now * 1.65);
    const speed=MathUtils.smoothstep(params.airspeed??params.groundSpeed,7.6,26);
    const dive=MathUtils.smoothstep(-(params.verticalSpeed??0),1.5,9);
    const rise=unit(params.flightLift??lift);
    const rush=film ? (.053 * glide + .058 * lift) * breath :
      params.isGliding ? .025+.074*speed+.035*dive+.042*rise : 0;
    const still=params.resting ? .055+.038*Math.sin(now*1.07) : 0;
    this.blend('air', now, params.pond ? 0 : (.15 + restoration * .08 + still) * (1 - .45 * near - .2 * glide),
      2450 + 2100 * restoration - 720 * near, .48);
    this.blend('wind', now, (.018 + .045 * wind + rush) * (1 - .35 * near),
      !film && params.isGliding ? 1800+1000*speed+3000*dive-530*rise :
        600 + 950 * wind + 440 * restoration + 1280 * glide + 1700 * lift,
      film ? (glide || lift ? .16 : .36) : params.isGliding ? .18 : .3);
    const water=film ? .12+.58*swell(dawn.pavilion+1,2.3)+.95*swell(dawn.arch,3.17)
      : params.surface === 'water' ? 1 : .66*unit(params.waterProximity??0);
    this.blend('water', now, (.16 + .115 * restoration) * water * (1 - .62 * glide),
      1250 + 1800 * restoration + 1600 * water, .55);
  }

  private hallPhrase(now:number) {
    this.nextPhrase=now+9+Math.random()*4;
    const i=this.phrase++%3,pond=this.galleryBlend,night=1-pond;
    const pan=Math.max(-.28,this.galleryPan-.14*pond);
    const bass=['C3','A3','G3'] as const;
    this.sample(this.path(bass[i]),now,.12-.075*pond,{pan,duration:4.8,release:2,cutoff:2400,send:.24});
    if(night>.015) {
      this.sample('piano/E4.mp3',now+.35,.084*night,{pan,cutoff:2600,duration:3.5,release:2,send:.23});
      this.sample(CHIME,now+1.6,.038*night,{pan,rate:.76,cutoff:3000,duration:2,release:1.6});
    }
    if(pond>.015) {
      const pan=Math.min(.28,this.galleryPan+.14*night);
      this.sample(HARP[i],now+.45,.108*pond,{pan,attack:.02,duration:3.2,release:2,send:.33});
      this.sample(HARP[(i+1)%3],now+1.5,.07*pond,{pan,duration:2.6,release:1.7,send:.33});
    }
  }

  private waterNote(at:number,semi:number,gain:number,long=false) {
    const i=semi<3?0:semi<6?1:2;
    this.sample(HARP[i],at,gain,{rate:2**((semi-[0,4,7][i])/12),cutoff:5600,endCutoff:2700,
      duration:long?2.8:1.12,release:long?1.76:.86,send:.32});
  }
  private morning(now:number,light:number,water=1) {
    const i=this.morningPhrase++%4;
    const phrases:PianoNote[][]=[['D4','A4','E4'],['G3','D4','B4'],['E4','B4','D5'],['A3','E4','G4']];
    this.nextPhrase=now+9.5+2.3*Math.random();
    this.chord(now,phrases[i],.083+.029*light,.39);
    this.waterNote(now+1.04,whole[i],.079,true);
    this.waterNote(now+1.39,whole[i+2],.054,true);
    if(water>.08) this.sample('sfx/water_drops_ambience.ogg',now+1.7,.071*water,{duration:2.42,attack:.26,release:1.33,send:.14});
  }

  public pondSound(event:PondSound,step=0,weight=1) {
    const t=this.cueTime();
    if(t===null) return;
    if(event==='skip' || event==='drop') {
      this.waterNote(t,whole[step],.12-.006*step);
      this.sample('sfx/water_drop_01.wav',t,.091,{rate:1.17+step*.104,duration:.42,release:.28,cutoff:5700,send:.18});
      this.nextPhrase=Math.max(this.nextPhrase,t+2);
    } else if(event==='bell') {
      this.sample(CHIME,t,.142,{rate:1.27,cutoff:6800,send:.47,duration:2.3,release:1.75});
      this.sample(HARMONIC,t+.156,.091,{rate:1.52,cutoff:5200,send:.38,duration:2.9,release:2});
      this.waterNote(t+.39,10,.068,true);
    } else if(event==='koi') {
      this.sample(STEP_SAMPLES.water[0],t,.13,{rate:1.4+.12*(step%4),duration:.38,release:.19,cutoff:3900});
    } else if(event==='board') {
      this.sample(LOOPS.water,t,.32,{duration:1.26,attack:.09,release:.89,rate:.86,cutoff:2400});
      this.footfall(t+.04,'timber',.45);
    } else if(event==='timber' || event==='grass' || event==='soil' || event==='stone') {
      this.footfall(t,event,weight);
    } else if(event==='wade') {
      this.sample(LOOPS.water,t,.088+.1*weight,{duration:.37,attack:.012,release:.32,rate:1.6-.21*weight});
      if(weight>.8) this.sample('sfx/water_drop_01.wav',t+.056,.052*weight,{rate:1.44-.3*weight,release:.23,send:.06});
    } else if(event==='leaves') {
      this.sample(STEP_SAMPLES.grass[step%2],t,.083*weight,{attack:.038,duration:.38,release:.26,rate:1.48,cutoff:5300});
      this.sample(LOOPS.wind,t+.036,.091*weight,{duration:.68,attack:.1,release:.53,rate:1.92,cutoff:4400});
    } else if(event==='pane') {
      this.piano(t,SCALE[step],.118);
      this.waterNote(t+.16,2*(step%6),.057,true);
    } else if(event==='pollen') {
      this.waterNote(t,2*(step%6),.074*weight);
    } else if(event==='lift') {
      this.sample(HARMONIC,t,.083,{attack:.26,duration:2.1,release:1.64,rate:.83,send:.29});
    } else this.sample(LOOPS.wind,t,.143,{duration:.61,rate:1.61,attack:.063,release:.47,cutoff:4100});
  }
  public gardenMemory(id:MemoryId) {
    const t=this.cueTime();
    if(t===null || id==='windmill') return;
    const notes:Record<Exclude<MemoryId,'windmill'>,PianoNote>={letter:'B4',cobalt:'E4',paper_house:'G4'};
    if(id==='letter') this.playScrollUnfurl(true);
    this.piano(t,notes[id],.123);
    this.waterNote(t+.3,id==='letter'?4:id==='cobalt'?8:2,.098,true);
  }

  private nocturne(now: number, restoration: number, near: number): void {
    const voice = .095 + .04 * restoration;
    this.nextPhrase = now + 13 + Math.random() * 4;
    switch (this.phrase++ % 4) {
      case 0:
        this.chord(now, ['C3', 'G3', 'E4'], voice, .23);
        this.harp(now + 1.7, 0, .08);
        break;
      case 1:
        this.piano(now, 'A4', voice);
        this.piano(now + 1.2, 'G4', voice * .7);
        break;
      case 2:
        this.chord(now, ['A3', 'E4', 'B4'], voice, .29);
        this.harp(now + 1.9, 1, .065);
        break;
      case 3:
        this.piano(now, 'D4', voice);
        this.harp(now + 1.35, 2, .08);
        break;
    }
    if (near > .45) this.sample(SHIMMER, now + .6, .065 * near, { rate: .74, cutoff: 2100, send: .23 });
  }

  // The opening film never opens or resumes a device on a render tick.
  // Once unlocked, use the same muted, compressed bus as the gallery.
  public aisle(kind:'step'|'light',index:number) {
    if(this.disposed || this.muted || this.mix?.ctx.state!=='running') return;
    const now=this.mix.ctx.currentTime;
    if(kind==='step') this.footfall(now,'tile',.32);
    else this.sample(HARMONIC,now,.048,{
      rate:2**([0,7,4,9,2,7][index%6]/12),attack:.06,duration:1.63,release:1.34,
      cutoff:4100,send:.18,pan:index%2?.36:-.36,maxLate:.18
    });
  }

  public walk(surface:AmbienceParams['surface'],weight:number) {
    const t=this.cueTime();
    if(t!==null) this.footfall(t,surface,weight);
  }

  private footfall(now: number, surface: AmbienceParams['surface'],weight=1): void {
    if(surface==='tile') this.sample('sfx/tile_contact.ogg',now+.012,.043*weight,{
      rate:.78+.09*Math.random(),duration:.14,release:.09,cutoff:5200,maxLate:.07});
    const pool = STEP_SAMPLES[surface === 'tile' ? 'stone' : surface];
    let index = Math.floor(Math.random() * pool.length);
    if (pool[index] === this.previousStep) index = (index + 1) % pool.length;
    const step = pool[index];
    this.previousStep = step;
    const vary = () => .96 + .08 * Math.random();
    const gain = surface === 'timber' ? .18 : surface === 'grass' || surface === 'soil' ? .14 : surface === 'water' ? .085 : .11;
    this.sample(step, now, gain * vary()*weight, {
      rate: vary(), attack: .003, release: .045, send: .012, maxLate: .07,
      cutoff: surface === 'timber' ? 6200 : surface === 'tile' ? 4900 : surface === 'water' ? 1850 : 3250,
    });
  }

  public setLetterQuiet(quiet: boolean) {
    this.quietLetter = quiet;
    if(this.mix) this.mix.eggs.gain.setTargetAtTime(quiet ? .13 : 1,this.mix.ctx.currentTime,.045);
  }

  eggBus() {
    if(document.hidden || this.cueTime()===null) return;
    return this.mix?.eggs;
  }

  public playRest() {
    const now=this.cueTime();
    if(now===null) return;
    this.piano(now,'G4',.144);
    this.nextPhrase=Math.max(this.nextPhrase,now+6.8);
  }

  public playLeaves() {
    const t=this.cueTime();
    if(t===null) return;
    // A soft gust under two short, staggered scrapes of dry grass.
    this.sample(LOOPS.wind,t,.105,{offset:1.2,duration:.84,rate:2.04,attack:.09,release:.68,cutoff:4900,endCutoff:1600});
    this.sample(STEP_SAMPLES.grass[0],t,.092,{rate:1.36,attack:.047,release:.24,cutoff:5800});
    this.sample(STEP_SAMPLES.grass[1],t+.117,.068,{rate:1.12,attack:.052,release:.33,cutoff:4400});
  }

  public playSplash(strength:number) {
    const now=this.cueTime();
    if(now===null) return;
    if(this.garden) {
      if(now-this.lastWater<.26) return;
      this.lastWater=now;
      this.sample(LOOPS.water,now,.084+.17*strength,{duration:.54,attack:.036,release:.45,rate:1.36+Math.random()*.38});
      return;
    }
    this.sample(LOOPS.water,now,.09+.1*strength,{duration:.36,attack:.012,release:.3,rate:1.54-.22*strength});
    this.sample('sfx/water_drop_01.wav',now+.035,.046+.092*strength,{
      rate:1.18-.36*strength+.14*Math.random(),cutoff:3700,release:.23,send:.06,maxLate:.09,
    });
    if(strength>.8) this.sample(LOOPS.water,now,.27,{duration:1.24,attack:.024,release:1,rate:1.38});
  }

  public playDistantBell(soft = false): void {
    const now = this.cueTime();
    if (now === null) return;
    this.nextPhrase = Math.max(this.nextPhrase, now + 4.2);
    this.sample(BRONZE, now, soft ? .052 : .126, {
      rate: soft ? .63 : .85, duration: 4.2, attack: .035, release: 3.5,
      cutoff: soft ? 1400 : 2700, endCutoff: 690, send: .25,
    });
  }

  public playBellChime(complete: boolean): void {
    const now = this.cueTime();
    if (now === null) return;
    this.nextPhrase = Math.max(this.nextPhrase, now + 7);
    this.toll(now, complete);
    if (complete) this.chord(now + .22, ['C3', 'G3', 'E4', 'D5'], .15, .17);
  }

  private toll(at: number, complete: boolean): void {
    this.sample(BRONZE, at, complete ? .29 : .21, {
      rate: .56, duration: complete ? 9 : 2.15, attack: .008,
      release: complete ? 2.5 : 1.65, cutoff: complete ? 2650 : 1750,
      endCutoff: complete ? 1550 : 390, send: complete ? .18 : .065,
    });
    this.sample(BOWL, at + .025, complete ? .17 : .1, {
      offset: .145, rate: .755, duration: complete ? 7 : 1.7, cutoff: 1050,
      release: complete ? 4.9 : 1.35, send: .12,
    });
    this.sample(ROPE, at + .075, complete ? .055 : .035, {
      offset: .32, rate: .59, duration: complete ? 2.8 : .82,
      cutoff: 1450, endCutoff: 620, attack: .085, release: 2, send: .08,
    });
  }

  private effectTime() {
    if(this.quietLetter || (typeof document!=='undefined' && document.hidden)) return null;
    return this.cueTime();
  }

  public playShutter() {
    const now=this.effectTime();
    if(now===null || !this.mix || this.voices.size+2>ONE_SHOT_LIMIT) return;
    const {ctx,sum}=this.mix;
    // Both curtains share a single source and filter. The 43 ms spacing
    // is sample-accurate even during a slow WebGL readback.
    if(!this.shutterNoise) {
      const rate=ctx.sampleRate;
      this.shutterNoise=ctx.createBuffer(1,Math.ceil(rate*.068),rate);
      const data=this.shutterNoise.getChannelData(0);
      for(let i=0;i<data.length;i++) {
        const t=i/rate,second=t>=.043,age=second?t-.043:t;
        if(age<.019) data[i]=(Math.random()*2-1)*(second?.45:.78)*Math.exp(-age*248);
      }
    }
    const click=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
    click.buffer=this.shutterNoise;
    filter.type='bandpass';
    filter.frequency.value=2950;
    filter.Q.value=.85;
    click.connect(filter).connect(sum);
    const body=ctx.createOscillator(),gain=ctx.createGain();
    body.frequency.setValueAtTime(171,now);
    body.frequency.exponentialRampToValueAtTime(69,now+.058);
    gain.gain.setValueAtTime(.062,now);
    gain.gain.exponentialRampToValueAtTime(.0001,now+.07);
    body.connect(gain).connect(sum);
    for(const [source,node] of [[click,filter],[body,gain]] as const) {
      this.voices.add(source);
      source.onended=()=>{
        this.voices.delete(source);
        source.disconnect();
        node.disconnect();
      };
      source.start(now);
      source.stop(now+.074);
    }
  }

  public playUiHover() {
    if(this.mix?.ctx.state!=='running') return;
    const t=this.effectTime();
    if(t===null || t-this.lastHover<.12) return;
    this.lastHover=t;
    this.sample(HARMONIC,t,.028,{duration:.09,attack:.004,release:.08,cutoff:3400,send:.03,maxLate:.05});
  }

  public playUiConfirm() {
    const t=this.effectTime();
    if(t===null) return;
    this.sample('sfx/tile_contact.ogg',t,.064,{duration:.085,attack:.002,release:.06,rate:1.16,cutoff:5500,maxLate:.08});
    this.sample(HARMONIC,t+.018,.035,{duration:.27,rate:.88,release:.23,send:.15,maxLate:.09});
  }

  public playFullscreenToggle(entered:boolean) {
    const t=this.effectTime();
    if(t!==null) this.sample(HARMONIC,t,.079,{rate:entered?1.18:.84,attack:.026,duration:.58,
      release:.52,cutoff:entered?1900:4500,endCutoff:entered?5200:1600,send:.2});
  }

  public playPigmentBloom(count:number,garden:boolean) {
    const t=this.effectTime();
    if(t===null) return;
    const n=MathUtils.clamp(Math.round(count),1,3);
    const tones:PianoNote[]=garden?['D4','A4','D5','G4']:['C4','G4','E4','D5'];
    this.chord(t,tones.slice(0,n===3?4:n),.122,.092);
    this.sample(garden?HARP[n-1]:HARMONIC,t+.051,.094,{rate:garden?1:.74+.11*n,send:.29,duration:2.2,release:1.65});
    if(n===3) {
      this.piano(t,garden?'D3':'C3',.115);
      this.sample(SHIMMER,t+.29,.075,{duration:2.9,attack:.08,release:2.3,send:.28});
    }
    this.nextPhrase=Math.max(this.nextPhrase,t+3+n);
  }

  public playLightChain(step:number) {
    const t=this.effectTime();
    if(t===null) return;
    const depth=MathUtils.clamp(Math.round(step),1,3);
    for(let i=0;i<depth;i++) this.sample(i===0?HARMONIC:HARP[i],t+.078*i,.072*.78**i,{
      rate:2**((depth-2)*2/12),attack:.006,cutoff:3900+i*600,duration:.82+.18*i,release:.72+.18*i,send:.25,
    });
  }

  public playWindowLight(): void {
    const now = this.cueTime();
    if (now === null) return;
    this.chord(now, ['C4', 'E4', 'A4'], .13, .105);
    this.sample(HARMONIC, now + .18, .045, { rate: .78, cutoff: 2300, duration: 1.5 });
  }

  public playAsylumEcho(): void {
    const now = this.cueTime();
    if (now === null) return;
    this.piano(now, 'E3', .14);
    this.sample(TRIANGLE, now + .14, .095, { rate: .52, cutoff: 1900, send: .24 });
    this.sample(TREE_DOWN, now + .46, .05, { rate: .68, cutoff: 2500, duration: 2.6, release: 1.7 });
    this.piano(now + .7, 'B4', .055);
  }

  public playGuideCall(voiceId: string): void {
    if(voiceId==='dew') {
      const t=this.cueTime();
      if(t!==null) {
        this.harp(t,0,.14);
        this.harp(t+.155,2,.105);
        this.sample('sfx/water_drop_01.wav',t+.22,.12,{rate:1.4,cutoff:4200});
      }
      return;
    }
    if (voiceId !== 'starry-piano') return this.playStardustChime(4);
    const now = this.cueTime();
    if (now === null || now - this.lastStar < .18) return;
    this.lastStar = now;
    this.chord(now, ['E4', 'G4', 'D5'], .145, .175);
    this.sample(CHIME, now + .36, .078, { rate: .88, cutoff: 3100, send: .29, duration: 2.1 });
  }

  public playStardustChime(pitchIndex = 0): void {
    const now = this.cueTime();
    if (now === null || now - this.lastStar < .09) return;
    this.lastStar = now;
    const index = Number.isFinite(pitchIndex) ? Math.round(pitchIndex) : 0;
    const degree = ((index % SCALE.length) + SCALE.length) % SCALE.length;
    const spirit = this.phase === 'restoring';
    this.piano(now, SCALE[degree], spirit ? .14 : .095);
    this.sample(spirit ? HARMONIC : CHIME, now + .035, .078, {
      rate: .62 + degree * .035, cutoff: 2350, send: .22, duration: 2.1,
    });
    if (spirit) {
      this.harp(now + .19, degree % 3, .11);
      this.sample(TREE_UP, now + .12, .085, { rate: .82, cutoff: 3650, duration: 2.6, release: 1.8 });
    } else {
      this.sample(TRIANGLE, now + .1, .06, { rate: .77, cutoff: 3200, duration: 1.45 });
    }
  }

  public playWellRipple(): void {
    const now = this.cueTime();
    if (now === null) return;
    this.sample('sfx/water_drop_01.wav', now, .68, { cutoff: 4800, send: .18 });
    this.sample('sfx/water_bubble_soft.ogg', now + .24, .1, { rate: .86, cutoff: 1900 });
    this.harp(now + .38, 0, .105);
    this.harp(now + .67, 2, .075);
  }

  public playWeathervaneWind(): void {
    const now = this.cueTime();
    if (now === null) return;
    this.sample(TRIANGLE, now, .1, { rate: .62, duration: 1.5, cutoff: 2400 });
    this.sample(LOOPS.wind, now + .09, .135, {
      offset: 4, duration: 2.4, attack: .65, release: 1.75, cutoff: 2450, endCutoff: 780,
    });
    this.piano(now + .4, 'D4', .125);
    this.piano(now + .79, 'A4', .09);
  }

  public playCypressBreath(): void {
    const now = this.cueTime();
    if (now === null) return;
    this.sample(LOOPS.wind, now, .12, {
      offset: 17, rate: .76, duration: 3.2, attack: 1.15, release: 2.05, cutoff: 980, endCutoff: 350,
    });
    this.chord(now + .2, ['D3', 'A3'], .135, .36);
    this.sample(SHIMMER, now + .76, .07, { rate: .75, cutoff: 1750, attack: .32, send: .23 });
  }

  public playCatPurr(petted=false): void {
    const now = this.cueTime();
    if (now === null) return;
    // A low, brushed cloth rumble and a small rising piano figure for the cat.
    for (let i = 0; i < 3; i++) {
      this.sample(LINEN, now + i * .31, (petted ? .23 : .14) - i * .025, {
        offset: .08, duration: .62, rate: .65, cutoff: 310, attack: .12, release: .42, send: .02, purr:petted,
      });
    }
    if(!petted) this.chord(now + .08, ['G4', 'A4'], .07, .15);
  }

  public playCatBell():void {
    const now = this.cueTime();
    if (now !== null) this.sample(CHIME, now, .055, { rate: .88, duration: .58, release: .42, cutoff: 2700 });
  }

  public playScrollUnfurl(open: boolean): void {
    const now = this.cueTime();
    if (now === null) return;
    this.sample(LINEN, now, .185, { rate: open ? .82 : 1, cutoff: 2700, send: .025 });
    this.sample(open ? 'sfx/paper_scroll_open.ogg' : 'sfx/paper_page_flip_01.ogg', now + .06,
      open ? .18 : .15, { offset: open ? 0 : .24, cutoff: 4300, send: .03 });
  }

  public playBrushStroke(velocity: number): void {
    const now = this.cueTime();
    if (now === null || now - this.lastBrush < .085) return;
    this.lastBrush = now;
    const speed = unit(Number.isFinite(velocity) ? velocity / 1.2 : .4);
    this.sample(SLIDE, now, .23 + .27 * speed, {
      rate: .72 + speed * .32, offset: .04 + Math.random() * .17, duration: .205,
      attack: .025, release: .125, cutoff: 2350 + speed * 2200, send: .015, maxLate: .08,
    });
    this.sample(LINEN, now, .034 + .026 * speed, {
      rate: .75 + Math.random() * .25, offset: .06 + Math.random() * .25, duration: .18,
      attack: .035, release: .115, cutoff: 1700, send: 0, maxLate: .08,
    });
    if (now - this.lastHarp > .78) {
      this.lastHarp = now;
      this.harp(now, Math.round(speed * 2), .048 + .023 * speed);
    }
  }

  public beginPassage() {
    this.nextEntryNote=0;
    this.scorePassage(0);
  }

  public scorePassage(progress:number) {
    const score=this.garden ? gardenEntry : nightEntry;
    while(this.nextEntryNote<score.length && score[this.nextEntryNote][0]<=progress) {
      const [at,note,gain,options]=score[this.nextEntryNote++];
      const now=this.cueTime();
      if(now===null || progress-at>.055) continue;
      this.sample(this.path(note),now,gain,{
        duration:2.65,release:1.78,cutoff:3900,send:.23,...options,
      });
    }
  }

  public playEcho(index:number):void {
    const now=this.cueTime();
    if(now===null) return;
    const voices: PianoNote[][]=[['C3','G3','E4'],['G3','D4','B4'],['D4','A4','D5']];
    this.chord(now,voices[index],.145,.115);
    this.harp(now+.26,index,.12);
    this.sample(([HARMONIC,TRIANGLE,SHIMMER] as const)[index],now,.13,
      { rate:.73+.14*index,cutoff:3300,send:.26,duration:2.3,release:1.8 });
  }

  private path(note:PianoNote|SamplePath):SamplePath {
    return note.includes('/') ? note as SamplePath : `piano/${note as PianoNote}.mp3`;
  }

  public scoreFilm(seconds:number) {
    // Trigger off the same visible clock as the motion. An interrupted
    // film cannot leave a queue of future notes behind in the gallery.
    this.filmTime=seconds;
    const score=this.garden?morningScore:filmScore;
    while(this.nextFilmNote<score.length && score[this.nextFilmNote][0]<=seconds) {
      const [at,note,gain,options]=score[this.nextFilmNote++];
      if(seconds-at>.25) continue;
      const now=this.cueTime();
      if(now===null) continue;
      this.sample(this.path(note),now,gain,{
        duration:4.8,release:2.1,cutoff:4000,endCutoff:1550,send:.27,...options,
      });
    }
  }

  public playAwakeningSilenceAndBurst(): void {
    this.nextFilmNote=this.filmTime=0;
    const now = this.cueTime();
    if (now === null || !this.mix) return;
    const { gate, ambience } = this.mix;
    // Schedule the strike on the animation cue. The gate is downstream of the
    // compressor, so use its 6 ms look-ahead for the fade and hold zero for 300 ms.
    const at = now + .30;
    const fade = .006;
    this.hushUntil = at + fade;
    this.generation++;
    for (const param of [gate.gain, ambience.gain]) {
      hold(param, now);
      param.linearRampToValueAtTime(0, now + fade);
      param.setValueAtTime(0, this.hushUntil);
    }
    gate.gain.linearRampToValueAtTime(1, this.hushUntil + fade);
    ambience.gain.linearRampToValueAtTime(1, this.hushUntil + 1.7);

    // Retire the prior voices inside the hush, before any burst voice can start.
    this.envelopes.clear();
    for (const source of this.voices) source.stop(now + .016);
    this.voices.clear();
    // A purr's low-frequency oscillator outlives its cloth sample unless it
    // is stopped with the same hush, otherwise its rumble returns under the strike.
    for (const pulse of this.purrs) {
      try { pulse.stop(now + .016); } catch { pulse.disconnect(); }
    }
    this.purrs.clear();
    if(this.garden) {
      this.chord(at,['D3','A3','E4','B4'],.139,.14);
      this.waterNote(at+.38,2,.129,true);
      this.waterNote(at+.63,6,.092,true);
      this.sample(LOOPS.water,at,.31,{duration:2.8,attack:.28,release:1.84,send:.24});
      return;
    }
    this.toll(at, true);
    this.chord(at + .045, ['C3', 'G3', 'D4', 'E4', 'B4', 'D5'], .2, .118);
    HARP.forEach((_, i) => this.harp(at + .54 + i * .19, i, .14 - .015 * i));
    this.sample(TREE_UP, at + .21, .16, { rate: .83, cutoff: 4200, release: 2.2, send: .2 });
  }

  public dispose(): void {
    clearTimeout(this.muteTimer);
    this.envelopes.clear();
    if (this.disposed) return;
    this.disposed = true;
    if(this.primed) {
      void this.primed.ctx.close().catch(()=>{});
      this.primed=undefined;
    }
    const mix = this.mix;
    this.mix = null;
    if (!mix) return;
    mix.bank.dispose();
    for (const source of this.voices) {
      source.stop();
      source.disconnect();
    }
    this.voices.clear();
    for (const pulse of this.purrs) {
      try { pulse.stop(); } catch { /* already stopped */ }
      pulse.disconnect();
    }
    this.purrs.clear();
    this.shutterNoise=undefined;
    for (const { source, filter, level, panner } of this.loops.values()) {
      panner?.disconnect();
      source.stop();
      source.disconnect();
      filter.disconnect();
      level.disconnect();
    }
    this.loops.clear();
    for (const node of [mix.room, mix.ambience, mix.eggs, mix.sum, mix.gate, mix.volume]) node.disconnect();
    if (mix.ctx.state !== 'closed') void mix.ctx.close().catch(() => {});
  }

  // Guest instruments share the museum's mute gate and master limiter.
  clueBus(space:number) {
    const now=this.cueTime();
    if(now===null) return;
    // Keep the existing phrase's tail. Leave room before the next piano entry.
    this.nextPhrase=Math.max(this.nextPhrase,now+space);
    return this.mix?.sum;
  }

  private cueTime(): number | null {
    if (this.disposed || this.muted || this.suspended) return null;
    const state=this.mix?.ctx.state as string|undefined;
    if(!state || state==='suspended' || state==='interrupted') this.init();
    const ctx = this.mix?.ctx;
    if (!ctx || ctx.state !== 'running' || ctx.currentTime < this.hushUntil) return null;
    return ctx.currentTime;
  }

  private piano(at: number, note: PianoNote, gain: number): void {
    this.sample(`piano/${note}.mp3`, at, gain, {
      duration: 5.2, release: 1.8, cutoff: 3800, endCutoff: 1750, send: .22,
    });
  }

  private chord(at: number, notes: PianoNote[], gain: number, spread: number): void {
    notes.forEach((note, i) => this.piano(at + spread * i, note, gain * .91 ** i));
  }

  private harp(at: number, index: number, gain: number): void {
    this.sample(HARP[index], at, gain, { duration: 3.2, release: 1.35, cutoff: 3600, send: .24 });
  }

  private sample(path: SamplePath, at: number, gain: number, options: Articulation = {}): void {
    const mix = this.mix;
    if (!mix || this.muted || this.suspended || mix.ctx.state!=='running') return;
    const { ctx, sum, room } = mix;
    const generation = this.generation;
    void mix.bank.load(path).then(buffer => {
      if (!buffer || this.mix !== mix || generation !== this.generation || this.suspended || ctx.state !== 'running') return;
      // Reserve three slots even while the long ambience files are still decoding.
      if (this.voices.size >= ONE_SHOT_LIMIT) return;
      const now = ctx.currentTime;
      if (now - at > (options.maxLate ?? .25)) return;
      const start = Math.max(now, at);
      const { rate = 1, offset = 0, cutoff = 3600, send = .1 } = options;
      const end = Math.min(at + (options.duration ?? Infinity), start + (buffer.duration - offset) / rate);
      if (end - start < .015) return;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = .35;
      filter.frequency.setValueAtTime(cutoff, start);
      if (options.endCutoff) filter.frequency.exponentialRampToValueAtTime(options.endCutoff, end);
      const level = ctx.createGain();
      const peak = start + Math.min(options.attack ?? .009, (end - start) * .5);
      const release = Math.max(peak, end - (options.release ?? .32));
      level.gain.setValueAtTime(0, start);
      level.gain.linearRampToValueAtTime(gain, peak);
      if (release > peak) level.gain.setValueAtTime(gain, release);
      level.gain.linearRampToValueAtTime(0, end);
      if(options.purr) {
        // Modulate the soft cloth recording with a low rolling pulse.
        const pulse=ctx.createOscillator(),depth=ctx.createGain();
        pulse.frequency.setValueAtTime(25,start);
        pulse.frequency.linearRampToValueAtTime(22,end);
        depth.gain.setValueAtTime(0,start);
        depth.gain.linearRampToValueAtTime(.67*gain,peak);
        depth.gain.linearRampToValueAtTime(0,end);
        pulse.connect(depth).connect(level.gain);
        pulse.onended=()=>{this.purrs.delete(pulse);pulse.disconnect();depth.disconnect();};
        this.purrs.add(pulse);
        pulse.start(start);
        pulse.stop(end);
      }
      source.connect(filter);
      filter.connect(level);
      const pan=options.pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if(pan) {
        pan.pan.value=options.pan!;
        level.connect(pan);
        pan.connect(sum);
      } else level.connect(sum);
      const wet = send > 0 ? ctx.createGain() : null;
      if (wet) {
        wet.gain.value = send;
        level.connect(wet);
        wet.connect(room);
      }
      this.envelopes.set(source,level.gain);
      source.onended = () => {
        this.envelopes.delete(source);
        this.voices.delete(source);
        source.disconnect();
        filter.disconnect();
        level.disconnect();
        wet?.disconnect();
        pan?.disconnect();
      };
      source.start(start, offset);
      this.voices.add(source);
      source.stop(end);
    }).catch(() => {});
  }
}
