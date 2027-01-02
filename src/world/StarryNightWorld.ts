import { rooster } from './ClueObjects';
import { nightClues } from '../data/clues';
import { NightRelief } from './NightRelief';
import { nightSkyStrokes } from './NightSkyStrokes';
import { Kitten } from './Kitten';
import { LeafFall } from './LeafFall';
import { LivingTrail } from './LivingTrail';
import { MissingStrokes } from '../art/MissingStrokes';
import { Pigments } from '../gameplay/Pigments';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FlowKind } from '../shaders/painterlyShaders';
import { filmCues, paintingGate, type FilmFrame } from '../gameplay/EndingCG';
import { ClothContacts, roofProfile, SolidField, worldEdge } from './SolidField';
import { GuideNavigation } from './GuideNavigation';
import { GuideSpirit } from './GuideSpirit';
import { STARRY_NIGHT_MANIFEST } from '../data/starryNightManifest';
import { arcadeGeometry, bouquetGeometry, buildHouse, linenGeometry, pantileGeometry, VillagePlots, type VillageShape as Shape } from './VillageArchitecture';
import { bridge, brookLevel, brookWidth, brookZ, fieldMask, fieldRow, populateGardens, populateMeadow, populateSlopes,
  populateWheat, populateWoodland, type WoodlandRoots, terracePitch, terraceZ, wheatMask, woodlandTrailDistance, woodlandTrailZ,
  orchardLaneX } from './Vegetation';
import { Finish, ImpastoPalette } from '../shaders/impasto';
import { paintedGlass } from '../shaders/paintedGlass';
import { craft, type CraftShape } from './StreetCraft';
import { makeVerge } from './Verge';
import { outskirts } from './DistantVistas';
import { provence,escarpment } from './VistaTerrain';
import { SceneryBatch } from './SceneryBatch';
import { MemoryInteractions } from './MemoryInteractions';
import { InteractionField, makeSeat, type Seat } from './InteractionField';
import { WalkingEffects } from './WalkingEffects';
import { WindAtlas } from './WindAtlas';
import { NightLife, type Lamp } from './NightLife';
import { StarFlock } from './StarFlock';
import { StarryEasterEggs } from './StarryEasterEggs';
import { isMemoryId, memoryIds, type MemoryId, type WorldEventState } from '../types/manifest';

// Inject the shader module so this scene only depends on Three and the manifest.
// Example: new StarryNightWorld(painterlyShaders)
interface PaintKit {
  createPainterlySurfaceMaterial(options: {
    baseColor: THREE.ColorRepresentation; shadowColor: THREE.ColorRepresentation;
    highlightColor?: THREE.ColorRepresentation; brushScale?: number;
    emissiveColor?: THREE.ColorRepresentation; emissiveStrength?: number;
  }): THREE.ShaderMaterial;
  createBrushstrokeInstancedMaterial(options?: {
    opacity?: number; additive?: boolean; swayStrength?: number;
  }): THREE.ShaderMaterial;
  createStarrySkyMaterial(): THREE.ShaderMaterial;
  createBrookMaterial(): THREE.ShaderMaterial;
  createSmokeMaterial(): THREE.ShaderMaterial;
  createFlowMaterial(kind:FlowKind): THREE.ShaderMaterial;
  createRippleMaterial(): THREE.ShaderMaterial;
}
type Brush = THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
type Stamp = { matrix: THREE.Matrix4; color: THREE.Color };
const V = THREE.Vector3;
const TAU = Math.PI * 2;
const { sin, cos, exp, abs, hypot } = Math;
const { smoothstep, clamp, damp } = THREE.MathUtils;
const skyDepth = 80;
const vortex = new V(-.085,.23,-1).multiplyScalar(skyDepth);
const gold = '#ffda70';
const slate = '#354569';
const dark = '#101c32';
const stone = '#515c72';
const catRadius = .42;
const plumeDabs=22;
const alley=[[1.52,-4.64],[1.37,-6.37],[1.36,-9.41],[.55,-11.98],[-3.48,-15.68],[.52,-16.3],[2.21,-16.92]];
type CatMood='sleep'|'stretch'|'lead'|'wait'|'perch';
type Roof = { saltbox:boolean; x:number; y:number; z:number; halfWidth:number; halfDepth:number; rise:number; c:number; s:number };
function roofHeight(r: Roof,x: number,z: number) {
  const dx=x-r.x, dz=z-r.z;
  const across=abs(dx*r.c-dz*r.s), along=abs(dx*r.s+dz*r.c);
  if (across>r.halfWidth || along>r.halfDepth) return -Infinity;
  return r.y+r.rise*roofProfile((dx*r.s+dz*r.c)/r.halfDepth,r.saltbox);
}

const pathX = (z:number) => {
  const x=(2.6*sin((z-52)*.137)+1.45*sin((z-52)*.075))*(1-.83*smoothstep(z,45,56));
  return THREE.MathUtils.lerp(bridge.x,x,smoothstep(abs(z-bridge.z),6.5,13));
};
const onBridge=(x:number,z:number)=>abs(x-bridge.x)<=bridge.halfWidth && abs(z-bridge.z)<=bridge.halfLength;
const deckY=(z:number)=>{
  const t=(z-bridge.z)/bridge.halfLength;
  return 1.895+1.097*t+1.61*(1-t*t);
};
const archY=(z:number)=>{
  const v=(z-bridge.z)/4.82;
  return -.38+3.09*Math.sqrt(Math.max(0,1-v*v));
};
const thermals=[
  {x:1.5,z:6,radius:8.2,ceiling:18},
  {x:26,z:1.5,radius:9.5,ceiling:20},
  {x:57.5,z:36,radius:10.5,ceiling:22},
];
const distanceXZ = (a: THREE.Vector3,b: THREE.Vector3) => hypot(a.x-b.x,a.z-b.z);
const towerX=4, towerZ=-22;
// The north end of the bridge feeds the main street. Cross-streets are slower.
const lightDistance=(x:number,z:number)=>hypot(1.32*(x-bridge.x),z-(bridge.z-bridge.halfLength));
type WindowPane={pos:THREE.Vector3; yaw:number; glow:number; lit:boolean; afterglow?:number; arrival:number; tall?:boolean; scale?:number};
const terraceHeight=6.78, spireBase=8.61, spireHeight=7.0;
const vaneHeight=spireBase+spireHeight+.27;
const rampStart=towerX+3.35, rampEnd=towerX+13.8;

function hill(x:number,z:number) {
  const rise = smoothstep(z,-1,62);
  const crag = 3.7*exp(-(((x+23)/15)**2+((z-27)/16)**2));
  const ripples = .84*sin(.115*x+.064*z)+.64*cos(z*.15)+.41*sin(.18*x+.13*z);
  const valley = smoothstep(hypot(x*.83,z+15),16,44);
  const ridge = smoothstep(hypot(x,z+9),49,110)*(9+3*sin(.12*x)+2*cos(.12*z+x*.06)+1.3*sin(.29*x));
  let y=.35+rise*9.3+crag+ripples*(.055+.81*valley)+ridge;
  const field=fieldMask(x,z);
  if(field>0) {
    const row=fieldRow(x,z), n=Math.floor(row+.5), v=row-n;
    const terrace=2.45+.064*(x-29)+1.69*(n+smoothstep(v,-.14,.14))+.34*row+.42*sin(x*.122);
    y+=(terrace-y)*field;
  }
  if(z> -15 && z<40) {
    const bank=abs(z-brookZ(x))-brookWidth(x);
    const extent=3.1+smoothstep(abs(x),29,91)*9.5;
    if(bank<extent) {
      const bed=brookLevel(x)-.125+.028*sin(3*x+z)+.35*smoothstep(bank,-.65,.64);
      y=THREE.MathUtils.lerp(bed,y,smoothstep(bank,.37,extent));
    }
  }
  // Feather the abutments into the path, with a clear opening under the vault.
  if(abs(x-bridge.x)<4 && abs(z-bridge.z)<8.5) {
    const joint=abs(abs(z-bridge.z)-bridge.halfLength);
    const side=1-smoothstep(abs(x-bridge.x),2.25,4);
    const ramp=deckY(clamp(z,5.5,18.5))+.15*(z-clamp(z,5.5,18.5));
    y+=(ramp-y)*side*(1-smoothstep(joint,.06,1.75));
  }
  return y;
}



// Every 68 m tile intersects the playable square. Keep the original
// half-metre lattice for contacts, verge and normal generation. Beyond a
// two-metre apron draw four-triangle fans, splitting only the edges that
// meet the full grid or the next tile. No T-junctions at the valley seam.
const rimStart=worldEdge+2, stride=137;
function fineEdge(p:THREE.BufferAttribute|THREE.InterleavedBufferAttribute,a:number,b:number) {
  const v=a%stride===b%stride ? p.getX(a) : p.getZ(a);
  return v%68===0 || abs(v)===rimStart;
}
function simplifyRim(tile:THREE.PlaneGeometry) {
  const p=tile.attributes.position,index:number[]=[];
  for(let z=0;z<136;z+=4) for(let x=0;x<136;x+=4) {
    const a=x+stride*z,c=a+2+2*stride;
    if(Math.max(abs(p.getX(c)),abs(p.getZ(c)))<rimStart) {
      for(let j=0;j<4;j++) for(let i=0;i<4;i++) {
        const k=a+i+j*stride;
        index.push(k,k+stride,k+1,k+stride,k+stride+1,k+1);
      }
      continue;
    }
    const corners=[a,a+4*stride,a+4*stride+4,a+4,a];
    for(let side=0;side<4;side++) {
      const start=corners[side],end=corners[side+1];
      const n=fineEdge(p,start,end)?4:1,step=(end-start)/n;
      for(let j=0;j<n;j++) index.push(c,start+j*step,start+(j+1)*step);
    }
  }
  tile.setIndex(index);
}

// Invert the fan so that distant olives and walls stay on the drawn soil.
function rimHeight(p:THREE.BufferAttribute|THREE.InterleavedBufferAttribute,u:number,v:number) {
  const x=4*Math.floor(u/4)+2,z=4*Math.floor(v/4)+2,c=x+stride*z;
  const dx=u-x,dz=v-z,vertical=abs(dx)>abs(dz);
  const offset=vertical ? 2*Math.sign(dx) : 2*stride*Math.sign(dz);
  const step=vertical?stride:1,weight=Math.max(abs(dx),abs(dz))*.5;
  if(!weight) return p.getY(c);
  const a=c+offset-2*step,b=a+4*step;
  const n=fineEdge(p,a,b)?4:1,t=(.5+.25*(vertical?dz:dx)/weight)*n;
  const j=Math.min(n-1,Math.floor(t)),k=a+j*4*step/n;
  const edge=THREE.MathUtils.lerp(p.getY(k),p.getY(k+4*step/n),t-j);
  return THREE.MathUtils.lerp(p.getY(c),edge,weight);
}

export class StarryNightWorld {
  readonly group = new THREE.Group();
  readonly solids = new SolidField();
  readonly leaves=new LeafFall(this.group,true);
  private readonly soilTiles:THREE.PlaneGeometry[]=[];
  private readonly province=new THREE.Group();
  private readonly provinceLight={value:1};
  private readonly filmRidges=new THREE.Group();
  readonly clothContacts=new ClothContacts(this.solids,(x,z)=>this.meshHeight(x,z));
  private readonly plots=new VillagePlots(hill);
  readonly spawnPosition = this.at(pathX(52),52);
  readonly viewpointPosition = this.at(pathX(65),65);
  readonly viewpointLookTarget = new V(0, this.viewpointPosition.y+7,-20);
  readonly wellPosition = this.at(-1,-9);
  readonly bellTowerPosition = this.at(towerX,towerZ);
  readonly ropePosition=this.bellTowerPosition.clone().add(new V(1.18,1.36,1.99));
  private readonly bellPivot=new THREE.Group();
  private readonly cord=new THREE.Group();
  private readonly bellCenter=this.bellTowerPosition.clone().add(new V(0,4.883,.926));
  private readonly bellDust=this.bellTowerPosition.clone().add(new V(0,4.46,1.87));
  private bellAge=10;
  private readonly seats:Seat[]=[];
  interactions!:InteractionField;
  private readonly steps=new WalkingEffects();
  private readonly flock=new StarFlock();
  readonly weathervanePosition = this.bellTowerPosition.clone().add(new V(0,vaneHeight,0));
  readonly bridgePosition = this.at(bridge.x,bridge.z);
  readonly losses:MissingStrokes;
  readonly lifeTrail=new LivingTrail(this.getGroundHeight.bind(this));
  readonly spireLift=this.weathervanePosition.clone().add(new V(2.52,-.93,0));
  readonly pigments=new Pigments({
    bridge:this.at(-49,brookZ(-49)),
    wheat:this.at(75,terraceZ(75)+terracePitch*3.42),
    tower:this.at(14,woodlandTrailZ(14)),
  },this.spireLift);
  readonly cypressPosition = this.at(-12,29);
  readonly asylumShadowPosition = this.at(-26,36);
  readonly atlas=new WindAtlas();
  private readonly catSpark=new V();
  private watchedStar?:THREE.Vector3;
  private pounce=2;
  private starWindow?:WindowPane;
  private readonly echoes=new Map<number,{age:number;weight:number}>();
  private readonly catHome = this.at(1.2,-3);
  get catPosition() { return this.cat.position; }
  private readonly catGoal=new V();
  private readonly catStep=new V();

  private readonly pawMarks=Array.from({length:7},()=>({p:new V(),age:1}));
  private readonly pawLight=this.makePawLight();
  private pawIndex=0;
  private catMood:CatMood='sleep';
  private alleyIndex=0;
  private courtyardPause=0;
  private catStride=0;
  private bellAt=4.6;
  private catBell=false;
  private readonly petStart=new V();
  private readonly petEnd=new V();
  private petTime=-1;
  private joy=0;
  private cinematicTime=-1;
  private readonly filmTip=new V();
  private registration=0;
  private readonly catBookmark=new V();
  private catBookmarkYaw=0;

  private readonly state: WorldEventState = {
    wellRestored: false, weathervaneRestored: false, cypressRestored: false,
    glidingUnlocked: true, vortexRestored: false, restorationProgress: 0,
  };
  private readonly kit: PaintKit;
  private readonly materials = new Set<THREE.ShaderMaterial>();
  private readonly relief=new NightRelief();
  private readonly reliefRegistration={value:0};
  private readonly skyLife={value:0};
  private surface!: THREE.ShaderMaterial;
  private readonly palette=new ImpastoPalette();
  texturesReady!:Promise<void>;
  private readonly stamps = new Map<Exclude<Shape,'dormer'>,Stamp[]>();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly tmp = new V();
  private readonly previous = new V();
  private readonly trail = new V();
  private readonly windows:WindowPane[]=[];
  private readonly wallFeet:number[][]=[];
  private readonly roofs: Roof[] = [];
  private readonly lamps:Lamp[]=[];
  private skyStars!:Float32Array;
  life!:NightLife;
  private readonly waveRadius=Math.max(...this.plots.houses.map(h=>lightDistance(h.x,h.z)));
  private stardust!:Brush;
  private brookClock=0;
  private readonly chimneys: THREE.Vector3[] = [];
  private readonly shadowStars = new THREE.Group();
  private readonly burst = new THREE.Group();
  private readonly tree = new THREE.Group();
  private readonly cat = new THREE.Group();
  private readonly catHead = new THREE.Group();
  private readonly kitten=new Kitten(this.cat,this.catHead,(x,z)=>onBridge(x,z) ? deckY(z) : this.meshHeight(x,z));
  private readonly vaneBrass=new THREE.MeshBasicMaterial({color:gold});
  private readonly vane = new THREE.Group();
  private readonly knot = new THREE.Group();
  private readonly wellStars = new THREE.Group();
  private readonly treeStars = new THREE.Group();
  guide!:GuideSpirit;
  private water!: THREE.ShaderMaterial;
  private readonly flows:{kind:FlowKind;ribbon:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>}[]=[];
  private ripple?:THREE.Mesh<THREE.CircleGeometry,THREE.ShaderMaterial>;
  private windAge=-1;
  private thermals!:THREE.InstancedMesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  private vaneSpeed=0;
  private guideVisible=false;
  private touchLight!: Brush;
  private readonly contactPoint=new V();
  private windowLight!: THREE.InstancedMesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  private panes!: THREE.InstancedMesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  private smoke!: Brush;
  private seed = 188906;
  private lit = 0;
  private nextWindow=0;
  private wakeTime = -1;
  private wellAge = -1;
  private treeAge = -1;
  private catAge = -1;
  private shadowAge = 4;
  private burstAge = 5;
  private treeSway = 0;
  private wind = 0;
  private hasTouchedTree = false;
  memories!:MemoryInteractions;
  easterEggs!:StarryEasterEggs;
  private houseWindow!:WindowPane;
  private lastRoof = -1;

  constructor(kit: PaintKit, spirit=STARRY_NIGHT_MANIFEST.guideSpirit, private sharedPlate?:MissingStrokes,defer=false) {
    this.losses=sharedPlate ?? new MissingStrokes();
    this.kit = kit;
    if(!defer) for(const _ of this.plant(spirit)) { /* synchronous visit */ }
  }

  async prepareSurfaces(renderer:THREE.WebGLRenderer,submit:(steps:Generator<void>)=>Promise<void>) {
    await this.palette.ready;
    await submit(this.palette.upload(renderer));
  }

  *plant(spirit=STARRY_NIGHT_MANIFEST.guideSpirit) {
    const kit=this.kit;
    this.group.name = '圣雷米 · 1889';
    this.group.add(this.atlas.group);
    this.atlas.group.visible=false;
    this.surface = this.material('#ffffff','#162e59','#fff1ab',1.15);
    this.surface.defines={ARCHITECTURE:1};
    yield* this.buildVillage();
    yield;
    const {roots,tiles}=yield* this.buildLandscape();
    const brook=this.buildBrook();
    yield;
    this.buildStreets();
    this.buildChurch();
    yield;
    this.palette.placeLights(this.windows,this.lamps);
    // The four bridge posts are consecutive in the shared light texture.
    brook.water.uniforms.uEmitters={value:this.palette.emitters};
    brook.water.uniforms.uFirstPier={value:this.windows.length+brook.firstPier};
    this.palette.lamps(this.lamps,-1);
    this.water = this.buildWell();
    yield* this.buildCypress();
    yield;
    this.relief.roofs(this.roofs);
    this.relief.spire(this.bellTowerPosition.clone().add(new V(0,spireBase,0)),spireHeight,2.01);
    this.relief.parapet(deckY,archY);

    this.buildCatAndWall();
    yield;
    this.texturesReady=Promise.all([this.palette.ready,this.kitten.load().catch(()=>null)]).then(()=>{});
    this.houseWindow=this.windows.find(w=>w.tall)!;
    this.memories=new MemoryInteractions(this.solids,this.getGroundHeight.bind(this),
      this.asylumShadowPosition,this.plots.houses[3],this.houseWindow.pos);
    this.interactions=new InteractionField(this.solids,this,this.state,this.memories,this.seats,terraceHeight);
    this.easterEggs=new StarryEasterEggs({
      solids:this.solids,
      getGroundHeight:this.getGroundHeight.bind(this),
      bellTowerPosition:this.bellTowerPosition,
      bellSpireTopY:this.bellTowerPosition.y+spireBase+spireHeight*.55,
      bellDustPosition:this.bellDust,
      fireflySpots:[
        [pathX(43),43,pathX(43)-2.1,43.3],
        [pathX(27),27,pathX(27)+2.1,26.7],
        [-2.4,-1.6,-4.0,-1.2],
        [pathX(58.5),58.5,pathX(58.5)-2.1,58.3],
      ],
      overlookSpot:[pathX(65)+2.1,64.2],
    });
    this.group.add(this.memories.group,this.interactions.lights,this.steps.rings,this.steps.brushes,this.flock.mesh,this.easterEggs.group);
    const keepClear=[...memoryIds.map(id=>this.memories.target(id)),this.catHome,this.wellPosition,
      this.asylumShadowPosition,this.spawnPosition,this.viewpointPosition,...this.easterEggs.keepClearPoints];
    for(const {x,z} of nightClues) keepClear.push(this.at(x,z));
    // Test stems against the finished walls, especially along the low iris
    // tracking shot. Sampling the terrain alone would also seed the coping.
    const foot=new V(),tip=new V();
    const {material:meadow,tufts}=yield* populateMeadow(this.group,this.getGroundHeight.bind(this),pathX,(x,z,r)=>{
      if(!this.plots.clear(x,z,r) || keepClear.some(p=>(x-p.x)**2+(z-p.z)**2<1.6**2)) return false;
      const y=this.terrainHeight(x,z);
      return this.solids.sweepClear(foot.set(x,y+.09,z),tip.set(x,y+.8,z),r);
    },this.steps);
    this.materials.add(meadow);
    yield;
    const shrubs=yield* populateGardens(this.group,meadow,this.terrainHeight.bind(this),pathX,this.plots,this.solids,
      roots,this.wallFeet,keepClear,this.steps);
    yield;
    yield* populateSlopes(this.group,meadow,this.terrainHeight.bind(this),pathX,this.plots,this.solids,
      roots,keepClear,this.steps);
    yield;
    yield* this.shadeRoots(tiles,roots,shrubs,tufts);
    const leaf=this.material('#ffffff','#182643','#fff2aa',1.7);
    leaf.defines={ARCHITECTURE:1};
    leaf.vertexColors=true;
    leaf.side=THREE.DoubleSide;
    this.palette.apply(leaf,Finish.Mixed);
    this.group.add(yield* makeVerge(leaf,tiles,pathX,roots,this.stamps.get('bench') ?? [],this.stamps.get('windowBox') ?? []));
    yield;
    yield* this.palette.groundContact(this.stamps.get('bench') ?? [],this.stamps.get('standard') ?? [],
      this.wallFeet,this.wellPosition);
    this.wallFeet.length=0;
    yield;
    yield* this.bakeStamps();
    yield;
    yield* this.relief.verge(pathX,this.meshHeight.bind(this));
    yield* this.relief.mount(this.group,this.tree,this.lifeTrail,this.reliefRegistration,this.provinceLight);
    yield;

    this.panes=new THREE.InstancedMesh(new THREE.PlaneGeometry(.68,.96),paintedGlass(),this.windows.length);
    this.panes.name='圣雷米 · 彩绘玻璃';
    // One instanced wash across all facades, just in front of the window frames.
    this.windowLight = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.84,3.12),
      new THREE.ShaderMaterial({
        transparent:true, depthWrite:false, blending:THREE.CustomBlending,
        blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneFactor,
        blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
        vertexShader:`
          varying vec2 vUv;
          varying vec3 vLight;
          void main() {
            vUv=uv*2.-1.;
            vLight=instanceColor;
            gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
          }`,
        fragmentShader:`
          varying vec2 vUv;
          varying vec3 vLight;
          void main() {
            float r2=dot(vUv,vUv);
            float falloff=(.098*exp(-5.1*r2)+.14*exp(-18.*r2))*(1.-smoothstep(.54,.95,r2));
            gl_FragColor=vec4(vLight,falloff);
            #include <colorspace_fragment>
          }`,
      }),this.windows.length);
    this.windows.forEach((win,i)=>{
      const matrix=new THREE.Matrix4().makeRotationY(win.yaw).setPosition(win.pos);
      if(win.tall) matrix.scale(new V(1.12,2.71,1));
      else if(win.scale) matrix.scale(new V(win.scale,win.scale,1));
      this.panes.setMatrixAt(i,matrix);
      const offset=win.tall ? .45 : .169;
      matrix.setPosition(this.tmp.set(offset*sin(win.yaw),0,offset*cos(win.yaw)).add(win.pos));
      this.windowLight.setMatrixAt(i,matrix);
      this.tintWindow(i,0);
    });
    this.windowLight.visible=true;
    this.smoke = new THREE.InstancedMesh(new THREE.PlaneGeometry(),kit.createSmokeMaterial(),
      this.chimneys.length*plumeDabs);
    this.smoke.frustumCulled = false;
    this.smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.panes,this.windowLight,this.smoke);
    this.buildWindAndSky();
    yield;
    this.stardust=this.brushes(768,.92,true);
    this.stardust.name='漫天星屑';
    this.stardust.visible=false;
    this.stardust.material.uniforms.uMode.value=5;
    for(let i=0;i<this.stardust.count;i++) {
      const near=i%3===0;
      const x=(this.random()-.5)*(near ? 26 : 128);
      const z=near ? 29+this.random()*42 : this.random()*103-47;
      const size=(near ? .07 : .125)+this.random()*.135;
      this.dab(this.stardust,i,x,this.getGroundHeight(x,z)+.38,z,
        size,size*.47,this.random()*TAU,i%5<3 ? '#ffda72' : '#95dfff',.64+this.random()*.86);
    }
    this.buildFlows();
    yield;
    this.sparkCluster(this.burst,31,gold,1.5);
    this.guide=new GuideSpirit(spirit,new GuideNavigation(this.solids,
      this.terrainHeight.bind(this),this.getGroundHeight.bind(this),this.viewpointPosition,
      this.bellTowerPosition.y+terraceHeight,this.pigments.sites));
    for(const m of this.materials) {
      const d=m.defines;
      if(m.uniforms.uBend || m.uniforms.uBrookClock || d?.CANOPY || d?.HERO_CYPRESS ||
         d?.FIREFLY || d?.BOUQUET || d?.LINEN || d?.IMPASTO===Finish.Mixed || d?.IMPASTO===Finish.Oak)
        this.lifeTrail.bind(m);
    }
    this.group.add(this.pigments.ink.mesh,...this.pigments.tubes,this.lifeTrail.flowers);
    this.burst.visible = this.treeStars.visible = false;
    this.sparkCluster(this.shadowStars,19,'#67adff',1.19);
    this.shadowStars.visible=false;
    this.group.add(this.guide.paint.group,this.burst,this.shadowStars);
    this.touchLight=this.brushes(16,.82,true);
    this.touchLight.material.uniforms.uSway.value=0;
    this.touchLight.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for(let i=0;i<this.touchLight.count;i++)
      this.dab(this.touchLight,i,0,0,0,1,1,i*2.43,i%4 ? '#fff5bc' : '#9adfff');
    this.touchLight.visible=false;
    this.previous.copy(this.spawnPosition);
    this.updateSmoke(0);
  }

  private random() {
    this.seed = (Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }

  private at(x: number,z: number) { return new V(x,this.getGroundHeight(x,z),z); }

  private terrainHeight(x:number,z:number) {
    // Raised stone causeway east of the belfry. The mesh and controller sample
    // this identical continuous profile, including the bevel on either side.
    const approach = smoothstep(x,towerX+.5,rampStart)*(1-smoothstep(x,rampStart,rampEnd));
    const ground=this.plots.level(x,z,hill(x,z));
    return ground+4.35*approach*(1-smoothstep(abs(z-towerZ),1.4,3.25));
  }

  // Match PlaneGeometry's actual diagonal. The continuous generation
  // function can be well below a triangle at a terraced bank.
  private meshHeight(x:number,z:number) {
    const tx=Math.floor(x/68),tz=Math.floor(z/68);
    const tile=this.soilTiles[4*(tz+2)+tx+2];
    if(!tile || tx< -2 || tx>1) return this.terrainHeight(x,z);
    const p=tile.attributes.position;
    const u=(x-tx*68)*2,v=(z-tz*68)*2,i=Math.floor(u),j=Math.floor(v);
    if(Math.max(abs(x),abs(z))>rimStart) return rimHeight(p,u,v);
    const a=i+j*137,dx=u-i,dz=v-j,b=p.getY(a+1),c=p.getY(a+137);
    return dx+dz<=1 ? p.getY(a)*(1-dx-dz)+b*dx+c*dz :
      p.getY(a+138)*(dx+dz-1)+b*(1-dz)+c*(1-dx);
  }

  getGroundHeight(x: number,z: number): number {
    return onBridge(x,z) ? deckY(z) : this.terrainHeight(x,z);
  }

  getWalkHeight(x: number,z: number,feetY: number) {
    let y=this.solids.support(x,z,feetY,this.meshHeight(x,z));
    const well=this.wellPosition;
    if (feetY>=well.y+.81 && hypot(x-well.x,z-well.z)<=1.42) y=Math.max(y,well.y+.91);
    return y;
  }

  flightFloor(x:number,z:number,y:number) {
    const floor=this.getWalkHeight(x,z,y);
    return abs(z-brookZ(x))<brookWidth(x) ? Math.max(floor,brookLevel(x)) : floor;
  }

  cornerDirection(p:THREE.Vector3,tx:number,tz:number,r:number) {
    // The east ramp deliberately ends against the spire. A head-on approach
    // must stop in the updraft, not carry the player around the parapet.
    if(p.y>=this.bellTowerPosition.y+terraceHeight-.1 && distanceXZ(p,this.spireLift)<1.55) return 0;
    return this.solids.cornerDirection(p,tx,tz,r);
  }

  resolveHorizontalCollision(pos:THREE.Vector3,radius:number) {
    return this.solids.resolve(pos,radius);
  }

  maxFootHeight(pos:THREE.Vector3,radius:number) {
    return this.solids.ceiling(pos,radius,1.83)-1.83;
  }

  constrainCloth(point:THREE.Vector3) {
    this.solids.resolve(point,.088,.12);
    point.y=Math.max(point.y,this.meshHeight(point.x,point.z)+.09);
  }

  cameraDistance(origin:THREE.Vector3,dir:THREE.Vector3,length:number) {
    let limit=this.solids.cameraLimit(origin,dir,length);
    const door=this.bellTowerPosition;
    if(limit>0 && limit<.4 && limit<length && dir.z<0 && origin.z>door.z+1.59 &&
       origin.z<door.z+2.2 && abs(origin.x-door.x)<1.5 && origin.y<door.y+3) {
      // Slide along the door plane without changing the player's look angles.
      // Stay inside the close-up fade and sweep the redirected boom as well.
      const slide=.52*(1-smoothstep(limit,0,.4))*(1-smoothstep(abs(origin.x-door.x),.95,1.5))*
        (1-smoothstep(origin.y-door.y,2.3,3));
      dir.x*=limit+slide;
      dir.y=dir.y*limit+slide;
      dir.z*=limit;
      const reach=Math.min(length,.56,dir.length());
      limit=this.solids.cameraLimit(origin,dir.normalize(),reach);
    }
    for(let d=.12;d<limit+.12;d+=.12) {
      const t=Math.min(d,limit);
      if(origin.y+dir.y*t < this.terrainHeight(origin.x+dir.x*t,origin.z+dir.z*t)+.29)
        return Math.max(0,t-.12);
    }
    return limit;
  }

  inMeadow(x:number,z:number) {
    const d=abs(x-pathX(z));
    return (z>2 && z<74 && d>1.45 && d<25 && abs(z-brookZ(x))>brookWidth(x)+.4 && !onBridge(x,z))
      || wheatMask(x,z)>.15;
  }

  private readonly footPoint=new V();
  stepSound?:(surface:ReturnType<StarryNightWorld['groundMaterial']>,weight:number)=>void;
  soleContact(x:number,y:number,z:number,kind:'step'|'launch'|'land',strength:number) {
    if(!this.stepSound) return;
    const floor=this.getWalkHeight(x,z,y);
    if(abs(floor-y)>.28) return;
    const surface=this.groundMaterial(this.footPoint.set(x,floor,z));
    // WalkingEffects already synchronizes splashes with the brook ripples.
    if(surface!=='water') this.stepSound(surface,kind==='land'?.85+.5*strength:kind==='launch'?.58:.55+.45*strength);
  }

  waterProximity({x,y,z}:THREE.Vector3) {
    return (1-smoothstep(abs(z-brookZ(x))-brookWidth(x),0,10))*(1-smoothstep(y-brookLevel(x),2,10));
  }

  groundMaterial(p:THREE.Vector3):'grass'|'soil'|'stone'|'tile'|'water' {
    const {x,y,z}=p;
    if(this.lastRoof>=0 && abs(roofHeight(this.roofs[this.lastRoof],x,z)-y)<.2 ||
       y>this.meshHeight(x,z)+1.5 && this.roofs.some(r=>abs(roofHeight(r,x,z)-y)<.2)) return 'tile';
    if(abs(z-brookZ(x))<brookWidth(x) && y<brookLevel(x)+.15) return 'water';
    const lane=abs(x-pathX(z))+.16*sin(x*2+z*1.5)+.09*cos(z*3.3);
    if(onBridge(x,z) && y>=deckY(z)-.16 || x>rampStart-1 && x<rampEnd && abs(z-towerZ)<1.5 ||
       hypot(x*.94,z+8.7)<9 || hypot(x-1.5,z+17)<6.5 ||
       z<5 && hypot(.72*x,z+16)<28 || this.solids.support(x,z,y,-Infinity)>this.meshHeight(x,z)+.04) return 'stone';
    if(lane<1.6 && z>-9 || woodlandTrailDistance(x,z)<1.13 ||
       fieldMask(x,z)>.5 && abs(x-67-3.3*sin(z*.077))<1.65 ||
       abs(x)<74 && abs(z+16+3.1*sin(x*.168)-.14*x)<1.7) return 'soil';
    return 'grass';
  }

  updraft(p:THREE.Vector3) {
    if(!this.state.glidingUnlocked) return 0;
    const tip=this.spireLift;
    const d=hypot(p.x-tip.x,p.z-tip.z);
    let strength=(1-smoothstep(d,1.8,3.45))*smoothstep(p.y,tip.y-11,tip.y-8.3)*
      (1-smoothstep(p.y,tip.y-.86,tip.y+.52));
    for(const wind of thermals) {
      const d=hypot(p.x-wind.x,p.z-wind.z);
      if(d>=wind.radius) continue;
      const h=p.y-this.getGroundHeight(wind.x,wind.z);
      strength=Math.max(strength,(1-smoothstep(d,wind.radius*.26,wind.radius))*
        smoothstep(h,.55,2.6)*(1-smoothstep(h,wind.ceiling-5.5,wind.ceiling)));
    }
    return strength;
  }

  private material(baseColor: string, shadowColor: string, highlightColor: string, brushScale = 1) {
    const m = this.kit.createPainterlySurfaceMaterial({baseColor,shadowColor,highlightColor,brushScale});
    m.uniforms.uLightRadius={value:this.waveRadius};
    this.materials.add(m);
    return m;
  }

  private stamp(shape: Shape, color: string, x: number,y: number,z: number,
    w: number,h: number,d: number, roll = 0, yaw = 0) {
    this.dummy.position.set(x,y,z);
    this.dummy.scale.set(w,h,d);
    this.dummy.rotation.set(0,yaw,roll,'YXZ');
    this.dummy.updateMatrix();
    if(shape==='bench') this.seats.push(makeSeat(x,y,z,yaw,w,h,d));
    if (shape==='roof' || shape==='saltbox') {
      const saltbox=shape==='saltbox';
      this.roofs.push({saltbox,x,y:y-h/2,z,halfWidth:w/2,halfDepth:d/2,rise:h,c:cos(yaw),s:sin(yaw)});
      this.solids.box(x,z,y-h/2-.08,y-h/2,w,d,yaw,h,false,saltbox);
    }
    if(shape==='dormer') {
      // Include the overhanging tile plates and the wall below the gable.
      this.solids.box(x+.03*sin(yaw-Math.PI/2),z+.03*cos(yaw-Math.PI/2),
        y-1.15,y-h/2+.035,1.43,1.30,yaw,.43);
      shape='roof';
    }
    if(shape==='step' && !roll) this.solids.clothBox(x,z,y-h/2,y+h/2,w,d,yaw);
    if (!this.stamps.has(shape)) this.stamps.set(shape,[]);
    this.stamps.get(shape)!.push({matrix:this.dummy.matrix.clone(),color:new THREE.Color(color)});
  }

  private *bakeStamps() {
    // Triangular prism with gables at the ends of the ridge.
    const roof = new THREE.BufferGeometry();
    roof.setAttribute('position',new THREE.Float32BufferAttribute([
      -.5,-.5,.5, .5,-.5,.5, .5,.5,0, -.5,.5,0, -.5,-.5,-.5, .5,-.5,-.5,
    ],3));
    roof.setIndex([0,1,2,0,2,3, 3,2,5,3,5,4, 4,0,3,1,5,2, 4,5,1,4,1,0]);
    const gable = roof.toNonIndexed();
    gable.computeVertexNormals();
    roof.dispose();
    const profile=new THREE.Shape();
    profile.moveTo(-.5,-.5);
    profile.lineTo(.15,.5);
    profile.lineTo(.5,-.24);
    profile.lineTo(.5,-.5);
    profile.closePath();
    const cube=new THREE.BoxGeometry();
    const geometry: Record<Exclude<Shape,'dormer'|CraftShape>,THREE.BufferGeometry> = {
      masonry:cube, timber:cube, step:cube, tile:cube,
      ridge:new THREE.CylinderGeometry(.5,.5,1,14).rotateZ(Math.PI/2),
      louver:new THREE.BoxGeometry().rotateX(-.67),
      linen:linenGeometry(),bouquet:bouquetGeometry(), ivy:new THREE.OctahedronGeometry(.5),
      saltbox:new THREE.ExtrudeGeometry(profile,{depth:1,bevelEnabled:false}).translate(0,0,-.5).rotateY(Math.PI/2),
      arcade:arcadeGeometry(), pantiles:pantileGeometry(), octagon:new THREE.CylinderGeometry(.5,.5,1,8),
      block:cube, ball:new THREE.IcosahedronGeometry(.5,1),
      tube:new THREE.CylinderGeometry(.5,.5,1,12), spire:new THREE.ConeGeometry(.5,1,8), roof:gable,
    };
    const petals=this.material('#ffffff','#112946','#fff0ba',1.97);
    petals.defines={ARCHITECTURE:1,BOUQUET:1};
    petals.vertexColors=true;
    petals.side=THREE.DoubleSide;
    const linen=this.material('#ffffff','#202948','#fff2c0',1.3);
    linen.defines={ARCHITECTURE:1,LINEN:1};
    linen.side=THREE.DoubleSide;
    this.palette.apply(linen,Finish.Mixed);
    const finishes:Partial<Record<Shape,Finish>>={
      masonry:Finish.Stone,arcade:Finish.Stone,octagon:Finish.Stone,
      roof:Finish.Gable,saltbox:Finish.Gable,spire:Finish.Spire,tile:Finish.Tile,ridge:Finish.Tile,
      timber:Finish.Oak,louver:Finish.Oak,step:Finish.Paving,pantiles:Finish.Pantiles,
    };
    const surfaces=new Map<Finish,THREE.ShaderMaterial>();
    for (const [shape,items] of this.stamps) {
      const mixed=shape in craft;
      const g=mixed ? craft[shape as CraftShape]() : geometry[shape as keyof typeof geometry];
      const finish=mixed ? Finish.Mixed : finishes[shape];
      let material=shape==='bouquet' ? petals : shape==='linen' ? linen : this.surface;
      if(finish!==undefined) {
        if(!surfaces.has(finish)) {
          const m=this.material('#ffffff','#162e59','#fff1ab',1);
          m.defines={ARCHITECTURE:1};
          m.vertexColors=mixed;
          this.palette.apply(m,finish);
          surfaces.set(finish,m);
        }
        material=surfaces.get(finish)!;
      }
      const mesh = new THREE.InstancedMesh(g,material,items.length);
      mesh.castShadow=!['ivy','bouquet','louver','linen'].includes(shape);
      mesh.receiveShadow=true;
      mesh.name='圣雷米 · '+shape;
      for(let i=0;i<items.length;i++){
        if(!(i%40)) yield;
        const item=items[i];
        this.relief.facade(shape,g,item.matrix,item.color);
        mesh.setMatrixAt(i,item.matrix);
        mesh.setColorAt(i,item.color);
      }
      if(shape==='bell') {
        // Rebase the same bronze casting at its axle, outside the static LOD.
        g.translate(0,-1.015,0);
        this.bellPivot.position.setFromMatrixPosition(items[0].matrix).y+=1.015;
        mesh.setMatrixAt(0,new THREE.Matrix4());
        this.bellPivot.add(mesh);
        this.group.add(this.bellPivot);
      } else if(shape==='linen') {
        if(mesh.count>=1 && mesh.instanceColor) {
          const batch=new SceneryBatch(mesh,.17,48,undefined,true);
          yield* batch.pack();
          this.group.add(batch);
        } else this.group.add(mesh);
      } else {
        const minCount=mixed ? 2 : 100;
        if(mesh.count>=minCount && mesh.instanceColor) {
          const batch=new SceneryBatch(mesh,.12,Infinity,undefined,true);
          yield* batch.pack();
          this.group.add(batch);
        } else this.group.add(mesh);
      }
    }
    this.stamps.clear();
  }

  // Bake soft ground contact into the existing half-metre terrain grid.
  // Sample by world key so both copies of a tile seam get the same shadow.
  private *shadeRoots(tiles:THREE.PlaneGeometry[],roots:WoodlandRoots,
    shrubs:THREE.InstancedMesh,tufts:THREE.InstancedMesh[]) {
    const shade=new Map<number,number>();
    const mark=(x:number,z:number,r:number,amount:number)=>{
      for(let i=Math.ceil(2*(x-r));i<=2*(x+r);i++) for(let j=Math.ceil(2*(z-r));j<=2*(z+r);j++) {
        const weight=1-((i*.5-x)**2+(j*.5-z)**2)/(r*r);
        if(weight<=0) continue;
        const k=i+1024*j;
        shade.set(k,Math.max(shade.get(k) ?? 0,weight*weight*amount));
      }
    };
    // Project the feet and overhangs onto the same ground grid before
    // baking the instance matrices. No transparent shadow planes to sort.
    for(const {matrix} of this.stamps.get('bench') ?? []) {
      for(const x of [-.92,-.46,0,.46,.92]) {
        const p=this.tmp.set(x,0,0).applyMatrix4(matrix);
        mark(p.x,p.z,.88,.65);
      }
    }
    for(const {matrix} of this.stamps.get('standard') ?? []) {
      const p=this.tmp.set(0,-2.393,-.53).applyMatrix4(matrix);
      if(!onBridge(p.x,p.z)) mark(p.x,p.z,.69,.77);
    }
    for(const kind of ['pot','barrel'] as const) for(const {matrix} of this.stamps.get(kind) ?? []) {
      mark(matrix.elements[12],matrix.elements[14],.62,.71);
    }
    for(const [x,z] of this.wallFeet) mark(x,z,.98,.52);
    for(const tree of roots) {
      mark(tree.x,tree.z,tree.r*1.38+.94,.72);
      // A cool, broken underpainting beneath the outer branches.
      for(let i=0;i<5;i++) {
        const a=tree.x+2.4*i,r=tree.r+.9+.61*sin(tree.z+i*4);
        mark(tree.x+cos(a)*r,tree.z+sin(a)*r,1.7+.42*cos(a*3),.31+.09*sin(a));
      }
    }
    // Bake while transforms are in planting order, before frustum packing.
    for(const mesh of tufts) {
      const a=mesh.instanceMatrix.array,span=mesh.geometry.getAttribute('span').getX(0);
      for(let i=0;i<mesh.count;i++) {
        if(!(i%768)) yield;
        const j=i*16;
        mark(a[j+12],a[j+14],.34+.27*span+.16*a[j+5],span<.25?.29:.55);
      }
    }
    const m=shrubs.instanceMatrix.array;
    for(let i=0;i<shrubs.count;i++) mark(m[16*i+12],m[16*i+14],.791,.55);
    for(const {attributes:{position,color}} of tiles) for(let i=0;i<position.count;i++) {
      if(!(i%4096)) yield;
      const value=shade.get(Math.round(2*position.getX(i))+1024*Math.round(2*position.getZ(i)));
      if(value) color.setXYZ(i,color.getX(i)*(1-value),color.getY(i)*(1-value),color.getZ(i)*(1-.84*value));
    }
  }

  private *buildLandscape() {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1,48,32),this.kit.createStarrySkyMaterial());
    sky.material.uniforms.uKeepsake=this.keepsake;
    sky.material.uniforms.uLoss={value:this.losses.texture};
    sky.material.uniforms.uRepair=this.losses.repair;
    this.materials.add(sky.material);
    this.skyStars=sky.material.uniforms.uStars.value;
    sky.renderOrder = 100;
    sky.frustumCulled = false;
    const relief=nightSkyStrokes(sky.material);
    relief.material.uniforms.uAwake=this.skyLife;
    this.group.add(sky,relief);
    yield;
    // Tile the expanded terrain for frustum culling. Preserve the 401 x 401
    // pigment sequence of the original hill, including subsequent tree seeds.
    const flecks=new Float32Array(401*401);
    for(let i=0;i<flecks.length;i++) flecks[i]=this.random();
    const villageTint=new THREE.Color('#52617c'), grass=new THREE.Color('#24564e');
    const path=new THREE.Color('#535f7d'), stubble=new THREE.Color('#996129');
    const chalk=new THREE.Color('#a6886c'),heather=new THREE.Color('#514c86'),sage=new THREE.Color('#42715b');
    const tiles=this.soilTiles;
    const terrain=this.material('#f5f7ff','#112952','#ffedba',1.06);
    terrain.vertexColors=true;
    terrain.defines={TERRAIN:1};
    terrain.uniforms.uProvince=this.provinceLight;
    this.palette.apply(terrain,Finish.Paving);
    for(let tz=-2;tz<2;tz++) for(let tx=-2;tx<2;tx++) {
      const ground=new THREE.PlaneGeometry(68,68,136,136);
      ground.rotateX(-Math.PI/2);
      ground.translate(tx*68+34,0,tz*68+34);
      const p=ground.attributes.position, tint=new Float32Array(p.count*3);
      for (let i=0;i<p.count;i++) {
        if(!(i%768)) yield;
        const x=p.getX(i), z=p.getZ(i);
        p.setY(i,this.terrainHeight(x,z));
        const village=1-smoothstep(hypot(x*.76,z+16),14,30);
        const lane=1-smoothstep(abs(x-pathX(z))+.16*sin(x*2+z*1.5)+.09*cos(z*3.3),.86,2.42);
        const ramp=x>rampStart-1 && x<rampEnd && abs(z-towerZ)<1.5;
        const square=(1-smoothstep(hypot(x*.94,z+8.7),7,11))*(1-smoothstep(z,1,4));
        const nave=1-smoothstep(hypot(x-1.5,z+17),4.4,8.6);
        const farmPath=fieldMask(x,z)*(1-smoothstep(abs(x-67-3.3*sin(z*.077)),1.1,2.2));
        const trail=1-smoothstep(abs(z+16+3.1*sin(x*.168)-.14*x),1,2.4);
        const verge=woodlandTrailDistance(x,z);
        const chalkPath=verge<2 ? (1-smoothstep(verge+.17*sin(2*x+z)+.11*cos(z*3.2),.61,1.65))*
          smoothstep(abs(z-brookZ(x))-brookWidth(x),.1,1.1) : 0;
        const stoneWeight=ramp ? .72 : Math.max(lane*smoothstep(z,-13,1)*.94,
          .77*chalkPath,.76*farmPath,.76*trail*(1-smoothstep(abs(x),61,86)));
        const wheat=wheatMask(x,z);
        const paving=lane*smoothstep(z,-14,-4)*(1-smoothstep(z,4,6));
        // A few stretches of the old stone path show through the chalk.
        const worn=lane*smoothstep(z,18.3,21)*(1-smoothstep(z,63,70))*
          (.41+.17*sin(z*1.22+.67*x)+.11*cos(3.1*x-.58*z));
        ground.attributes.uv.setXY(i,stoneWeight,wheat-Math.max(square,nave,paving,worn));
        const field=.46+.21*sin(.19*x+.08*z)+.26*cos(.33*z-.17*x);
        const grain=abs(x)<=100 && abs(z)<=100 ? flecks[(200+z*2)*401+200+x*2] : .5+.5*sin(12.3*x+17.1*z);
        this.color.set('#143859').lerp(grass,field).lerp(villageTint,village)
          .lerp(path,stoneWeight).lerp(stubble,wheat*(.76+.19*field))
          .multiplyScalar(.84+.16*grain+.04*cos(.81*x+z*.62));
        if((z< -25 || x< -31 || x>32) && z<68 && !wheat) {
          const edge=Math.max(smoothstep(-z,25,44),smoothstep(abs(x),31,47))*(1-smoothstep(z,55,68));
          const drift=.52+.21*sin(.33*x+.52*z)+.19*cos(.5*x-.17*z)+.1*sin(1.53*z+.81*x);
          const bed=1-smoothstep(verge,1.1,3.74);
          this.color.lerp(sage,edge*(.12+.43*drift)).lerp(heather,edge*(.15*drift+.35*bed))
            .lerp(chalk,chalkPath*(.58+.31*grain));
        }
        if(z>18 && z<72 && abs(x-pathX(z))<3) {
          const shoulder=1-smoothstep(abs(abs(x-pathX(z))-1.58),.14,1.15);
          this.color.lerp(chalk,worn*(.34+.41*grain)).multiplyScalar(1-shoulder*(.23+.24*grain));
        }
        const bank=abs(z-brookZ(x))-brookWidth(x);
        if(abs(bank)<1.6) {
          const moist=1-smoothstep(bank+.15*sin(3*x+.1*z),.02,1.43);
          this.color.lerp(sage,.52*moist*grain).multiplyScalar(1-.42*moist);
        }
        this.color.multiplyScalar(this.plots.light(x,z));
        this.color.multiplyScalar(.46+.54*smoothstep(distanceXZ(this.wellPosition,this.tmp.set(x,0,z)),.9,2.5));
        this.color.multiplyScalar(.32+.68*smoothstep(hypot(x+12,z-29),2.05,6.7));
        this.color.toArray(tint,3*i);
      }
      ground.setAttribute('color',new THREE.BufferAttribute(tint,3));
      ground.computeVertexNormals();
      if(tx===-2 || tx===1 || tz===-2 || tz===1) simplifyRim(ground);
      tiles.push(ground);
      const tile=new THREE.Mesh(ground,terrain);
      tile.receiveShadow=true;
      this.group.add(tile);
      yield;
    }
    // The registered rail has its own calibrated ridges. Free flight
    // continues across a second valley before reaching the escarpments.
    this.filmRidges.visible=false;
    this.group.add(this.province,this.filmRidges);
    const {mesh,height}=yield* provence(this.meshHeight.bind(this),terrain);
    this.province.add(mesh);
    yield;
    yield* outskirts({
      parent:this.province,ground:[mesh.geometry,...tiles],height,night:true,
      light:{clock:terrain.uniforms.uTime,cure:terrain.uniforms.uRestoration,spray:{value:this.palette.leaves.oak}},
    });
    for (let layer=0;layer<3;layer++) {
      const ring = new THREE.PlaneGeometry(1,1,192,9);
      const attr = ring.attributes.position;
      for (let i=0;i<attr.count;i++) {
        const a = (i%193)/192*TAU, t = 1-Math.floor(i/193)/9;
        const radius = 108+layer*12+11*t+sin(7*a)*4;
        const crest = 12+layer*3.7+4.2*cos(7*a+layer)+2.6*sin(16*a+layer*4)+1.8*cos(35*a);
        const x=radius*sin(a), z=-radius*cos(a), y=-3+t*(crest+3)+sin(12*a+t*7)*t;
        // Push each mountain out along the exact ray from the opening view.
        // From the south, also clear the corners of the square playfield.
        const border=140+layer*12, eyeZ=58.1376, eyeY=12.517;
        const scale=Math.max(1,Math.min(border/Math.max(.001,abs(x)),
          (z>eyeZ ? border-eyeZ : border+eyeZ)/Math.max(.001,abs(z-eyeZ))));
        attr.setXYZ(i,x*scale,eyeY+(y-eyeY)*Math.min(scale,1.96),eyeZ+(z-eyeZ)*scale);
      }
      ring.computeVertexNormals();
      const blue = this.material(['#24447c','#325e99','#4e80b9'][layer],'#172c5a','#6698bd',.34);
      blue.defines={RIDGE:1};
      blue.uniforms.uGate={value:new THREE.Vector2(1,1)};
      blue.uniforms.uRegister={value:0};
      blue.uniforms.uLayer={value:layer};
      blue.uniforms.uProvince=this.provinceLight;
      blue.side = THREE.DoubleSide;
      this.filmRidges.add(new THREE.Mesh(ring,blue));
      const mountain=escarpment(layer,blue);
      this.relief.ridge(mountain.geometry);
      this.province.add(mountain);
      yield;
    }
    const clear=this.plots.clear.bind(this.plots);
    const roots=yield* populateWoodland(this.group,(x,z)=>this.getGroundHeight(x,z),this.solids,this.leaves,
      this.material('#ffffff','#081837','#74bfad',1.18),this.palette,this.materials,(x,z,r)=>
        clear(x,z,r) && woodlandTrailDistance(x,z)>1.32+.32*r &&
        !thermals.some(w=>hypot(w.x-x,w.z-z)<w.radius*.73+r),this.relief);
    this.materials.add(yield* populateWheat(this.group,(x,z)=>this.terrainHeight(x,z),this.steps));
    return {roots,tiles};
  }

  private buildBrook() {
    const river=new THREE.PlaneGeometry(1,1,544,12);
    const p=river.attributes.position;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i)*272, across=p.getY(i)*2;
      p.setXYZ(i,x,brookLevel(x),brookZ(x)+across*(brookWidth(x)+.23));
      river.attributes.uv.setXY(i,x,across);
    }
    const water=this.kit.createBrookMaterial();
    this.materials.add(water);
    const stream=new THREE.Mesh(river,water);
    stream.name='映月溪';
    this.group.add(stream);
    // Each stone is extruded between two cross-sections. The radial facing
    // stones, narrow mortar beds and coping stones share a single draw call.
    const xyz:number[]=[],colors:number[]=[],uv:number[]=[];
    const span=(x:number,w:number,a:number,b:number,loA:number,loB:number,hiA:number,hiB:number,ink:string,finish=Finish.Stone)=>{
      const left=x-w*.5, right=x+w*.5;
      const points=[[left,loA,a],[right,loA,a],[left,hiA,a],[right,hiA,a],
        [left,loB,b],[right,loB,b],[left,hiB,b],[right,hiB,b]];
      const color=this.color.set(ink);
      for(const idx of [0,2,3,0,3,1,4,5,7,4,7,6,0,4,6,0,6,2,1,3,7,1,7,5,2,6,7,2,7,3,0,1,5,0,5,4]) {
        const [px,py,pz]=points[idx];
        xyz.push(px,py,pz);
        uv.push(finish,0);
        colors.push(color.r,color.g,color.b);
      }
    };
    const {x,z,halfLength:l,halfWidth:r}=bridge;
    const masonry=['#696d80','#7d7983','#697289','#807878','#73748a','#797d91'];
    const patina=(i:number,j:number)=>masonry[Math.floor(3+2.99*sin(i*51.81+j*7.34+i*j*1.27))];
    const segments=32;
    for(let i=0;i<segments;i++) {
      const a=z-l+2*l*i/segments, b=a+2*l/segments;
      const h0=deckY(a),h1=deckY(b),v0=archY(a),v1=archY(b);
      span(x,r*2,a,b,v0,v1,h0-.046,h1-.046,'#414960');
      this.solids.span(x,a,b,r*2,v0,v1,h0,h1);
      // Worn, staggered paving courses. Mortar stays visible in the joints.
      const count=6+i%2;
      let left=x-r;
      for(let j=0;j<count;j++) {
        const end=j===count-1 ? x+r : x-r+(j+1)*r*2/count+.14*sin(j*2.47+i*5.1);
        span((left+end)/2,end-left-.017,a+.009,b-.009,h0-.066,h1-.066,h0,h1,patina(i,j),Finish.Paving);
        left=end;
      }
      for(const side of [-1,1]) {
        const edge=x+side*(r-.145);
        const face=x+side*r;
        span(face,.14,a+.008,b-.008,v0-.018,v1-.018,v0+.36,v1+.36,
          i===16 ? '#c4ac77' : i%2 ? '#959499' : '#b1a28c');
        if(Math.abs((a+b)*.5-z)<4.82) {
          const crown=Math.abs((a+b)*.5-z)<.5;
          span(face,.21,a+.012,b-.012,v0-.031,v1-.031,v0+.058,v1+.058,'#847984');
          span(face,crown ? .245 : .19,a+.009,b-.009,v0+.297,v1+.297,
            v0+(crown ? .487 : .387),v1+(crown ? .487 : .387),crown ? '#cfac77' : '#b5a596');
        }
        // Keep the radial arch distinct from the horizontal limestone above it.
        const rows=Math.max(1,Math.round(((h0-v0+h1-v1)*.5-.46)/.305));
        for(let j=0;j<rows;j++) {
          const from=(v:number,h:number)=>v+.36+(h-v-.48)*j/rows;
          const to=(v:number,h:number)=>v+.36+(h-v-.48)*(j+1)/rows;
          span(face,.087,a+.006,b-.006,from(v0,h0),from(v1,h1),
            to(v0,h0)-.011,to(v1,h1)-.011,patina(i+9,j+2));
        }
        span(edge,.333,a,b,h0-.19,h1-.19,h0+.65,h1+.65,'#3a435c');
        for(let j=0;j<2;j++) {
          const foot=j*.316;
          span(edge,.358,a+.008,b-.008,h0+foot,h1+foot,h0+foot+.306,h1+foot+.306,
            patina(i+2,j+5));
        }
        span(edge,.415,a+.006,b-.006,h0+.635,h1+.635,h0+.77,h1+.77,
          i%3===0 ? '#b3a390' : '#958e88');
        this.solids.span(edge,a,b,.415,h0-.18,h1-.18,h0+.77,h1+.77);
      }
    }
    const vault=new THREE.BufferGeometry();
    vault.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    vault.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    vault.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    vault.computeVertexNormals();
    const limestone=this.material('#ffffff','#142444','#f9dca0',1.68);
    limestone.vertexColors=true;
    limestone.defines={ARCHITECTURE:1};
    this.palette.apply(limestone,Finish.Mixed);
    const arch=new THREE.Mesh(vault,limestone);
    arch.castShadow=arch.receiveShadow=true;
    arch.name='星辉桥 · 石拱与女儿墙';
    const firstPier=this.lamps.length;
    water.uniforms.uBridge={value:new THREE.Vector4(x,z,r,l)};
    this.group.add(arch);
    for(const side of [-1,1]) for(const end of [-1,1]) {
      const px=x+side*(r-.008), pz=z+end*(l-.19), py=deckY(pz);
      this.stamp('masonry','#767585',px,py+.16,pz,.57,1.67,.59);
      this.stamp('pierCap','#ffffff',px,py+1.008,pz,1,1,1);
      this.solids.box(px,pz,py-.68,py+1.06,.688,.69,0,0,true);
      this.lamp(px,pz,py+1.045,.74);
    }
    // Larger wet rocks sit behind the reed and pebble instances.
    for(let i=0;i<390;i++) {
      const px=sin(i*198.13)*126, side=i%2 ? 1 : -1;
      if(abs(px-x)<3.29) continue;
      const pz=brookZ(px)+side*(brookWidth(px)+sin(i*.76)*.56);
      const py=this.terrainHeight(px,pz);
      const s=.22+.16*cos(i*5.1);
      this.stamp('ball',masonry[i%6],px,py-.03,pz,s*1.95,s,s*1.22,.19*sin(i),i);
    }
    // Low shingle fans sit in the gaps between the larger bank stones.
    // Keep the same random sequence for the village and the ending.
    const shingle=['#5f7283','#688177','#899094','#81757b','#9a907d'];
    for(let i=0;i<84;i++) {
      const center=x+(i%2 ? 1 : -1)*(2.62+36*(i/84)**1.68);
      for(let j=0;j<5;j++) {
        const px=center+.53*sin(71*i+j*3.84);
        const pz=brookZ(px)+(i%4<2 ? 1 : -1)*(brookWidth(px)+.09+.29*cos(i*21+j*5.1));
        const s=.078+.056*cos(j*72+i*3.6);
        this.stamp('octagon',shingle[(i+j)%5],px,this.terrainHeight(px,pz)-.023,pz,
          2.18*s,1.03*s,1.56*s,.17*cos(j),i+j*.68);
      }
    }
    return {water,firstPier};
  }

  private lamp(x:number,z:number,y=this.terrainHeight(x,z),scale=1) {
    const yaw=x<bridge.x ? Math.PI/2 : -Math.PI/2;
    const pos=new V(x+.53*scale*sin(yaw),y+2.393*scale,z+.53*scale*cos(yaw));
    this.stamp('standard','#ffffff',pos.x,pos.y,pos.z,scale,scale,scale,0,yaw);
    this.solids.cylinder(x,z,y-.2,y+3.07*scale,.237*scale,true);
    const bridgeLamp=scale===.74;
    const arrival=bridgeLamp ? 2.5+(z<bridge.z ? .24 : 0)+(x>bridge.x ? .11 : 0)
      : this.lightArrival(x,z);
    this.lamps.push({pos,scale,arrival,ember:bridgeLamp ? .085 : .003});
  }

  private lightLamps() {
    const glow=new THREE.ShaderMaterial({
      uniforms:{uTime:{value:0},uRestoration:{value:0},uWake:{value:-1}},
      transparent:true,depthWrite:false,blending:THREE.CustomBlending,
      blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneFactor,
      blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
      vertexShader:/* glsl */ `
        attribute vec2 ignition;
        uniform float uWake;
        varying float energy;
        varying vec2 radial;
        varying float phase;
        void main() {
          float age=uWake-ignition.x;
          energy=mix(ignition.y,1.,smoothstep(0.,.26,age))+.36*exp(-75.*(age-.28)*(age-.28));
          radial=uv*2.-1.;
          vec3 light=instanceMatrix[3].xyz;
          phase=light.z+light.x*7.;
          vec4 view=viewMatrix*vec4(light,1.);
          float size=instanceMatrix[0].x;
          view.xy+=position.xy*(3.8*size);
          view.z+=.24*size;
          gl_Position=projectionMatrix*view;
        }
      `,
      fragmentShader:/* glsl */ `
        varying vec2 radial;
        varying float phase,energy;
        uniform float uTime,uRestoration;
        void main() {
          float d=dot(radial,radial);
          float haze=(.074*exp(-4.7*d)+.156*exp(-27.*d)+.36*exp(-152.*d))*
            (.96+.036*sin(uTime*2.94+phase)+.17*uRestoration);
          gl_FragColor=vec4(mix(vec3(1.,.39,.055),vec3(1.,.91,.52),exp(-120.*d)),haze*energy);
          #include <colorspace_fragment>
        }`,
    });
    this.materials.add(glow);
    // Solid glass inside each iron cage. The halo and glass use the same
    // ignition buffer, including when viewed from behind or directly below.
    const glass=new THREE.ShaderMaterial({
      uniforms:glow.uniforms,
      vertexShader:`
        attribute vec2 ignition;
        uniform float uWake;
        varying float energy;
        varying vec2 glassUv;
        void main(){
          glassUv=uv;
          energy=mix(ignition.y,1.,smoothstep(0.,.26,uWake-ignition.x));
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying float energy;
        varying vec2 glassUv;
        void main(){
          float core=exp(-9.*pow(abs(glassUv.y-.47),2.));
          float flame=pow(max(0.,sin(glassUv.x*37.699)),6.)*core;
          vec3 gold=mix(vec3(1.18,.26,.041),vec3(3.6,1.86,.62),core)+vec3(.64,.38,.21)*flame;
          gl_FragColor=vec4(mix(vec3(.013,.025,.061),gold,energy),1.-energy);
          #include <colorspace_fragment>
        }`,
    });
    const cores=new THREE.InstancedMesh(new THREE.CylinderGeometry(.195,.162,.509,12),glass,this.lamps.length);
    const lights=new THREE.InstancedMesh(new THREE.PlaneGeometry(),glow,this.lamps.length);
    const ignition=new THREE.InstancedBufferAttribute(new Float32Array(this.lamps.length*2),2);
    this.lamps.forEach(({pos,scale,arrival,ember},i)=>{
      this.dummy.matrix.makeScale(scale,scale,scale).setPosition(pos);
      lights.setMatrixAt(i,this.dummy.matrix);
      cores.setMatrixAt(i,this.dummy.matrix);
      ignition.setXY(i,arrival,ember);
    });
    cores.geometry.setAttribute('ignition',ignition);
    lights.geometry.setAttribute('ignition',ignition);
    ignition.setUsage(THREE.DynamicDrawUsage);
    this.life=new NightLife(this.skyStars,this.lamps,ignition);
    lights.name='圣雷米煤气灯';
    lights.renderOrder=2;
    this.group.add(lights,cores);
  }

  private bench(x:number,z:number,yaw:number) {
    const y=this.terrainHeight(x,z);
    this.stamp('bench','#ffffff',x,y,z,1,1,1,0,yaw);
    this.solids.box(x,z,y-.27,y+.51,2.32,.63,yaw,0,true);
    this.solids.box(x-.21*sin(yaw),z-.21*cos(yaw),y+.46,y+1.07,2.3,.13,yaw,0,true);
  }

  // Low limestone walls and two-rail fences trace the contour, with open
  // gates along the footpaths. Collision uses each segment's actual yaw.
  private boundary(ax:number,az:number,bx:number,bz:number,wood=false) {
    const span=hypot(bx-ax,bz-az), count=Math.ceil(span/(wood ? 2.12 : 1.28));
    const yaw=-Math.atan2(bz-az,bx-ax), width=span/count;
    const px=(i:number)=>ax+(bx-ax)*i/count,pz=(i:number)=>az+(bz-az)*i/count;
    const stonework=['#635d68','#6d6a75','#878083','#66697a'];
    for(let i=0;i<count;i++) {
      const x=px(i+.5),z=pz(i+.5);
      this.wallFeet.push([x,z,yaw]);
      const a=this.terrainHeight(px(i),pz(i)), b=this.terrainHeight(px(i+1),pz(i+1));
      const slope=Math.atan2(b-a,width),len=width/cos(slope), y=(a+b)*.5;
      if(wood) {
        for(let j=i;j<=(i===count-1 ? i+1 : i);j++) {
          const base=this.terrainHeight(px(j),pz(j));
          this.stamp('timber','#67402f',px(j),base+.395,pz(j),.15,1.4,.157,0,yaw);
          this.stamp('timber','#bd8c5b',px(j),base+1.08,pz(j),.168,.063,.176,0,yaw);
        }
        for(const rise of [.42,.85]) this.stamp('timber','#985a32',x,y+rise,z,len+.067,.135,.082,slope,yaw);
      } else {
        this.stamp('masonry','#3c4054',x,y+.112,z,len-.004,.96,.459,slope,yaw);
        for(let j=0;j<2;j++) {
          this.stamp('masonry',stonework[(i+j*2)%4],x,y+.137+.28*j,z,len-.024,.267,.515,slope,yaw);
        }
        this.stamp('masonry','#978c83',x,y+.625,z,len-.02,.144,.566,slope,yaw);
      }
      this.solids.box(x,z,Math.min(a,b)-.39,Math.max(a,b)+(wood ? 1.07 : .697),
        width+(wood ? .15 : .02),wood ? .174 : .566,yaw,0,true);
    }
  }

  private woodlandWalk() {
    // Keep the low stonework in the existing architectural batches. Test the
    // finished tree trunks and plots before reserving a stretch of verge.
    const foot=new V(),head=new V();
    const free=(x:number,z:number,r:number)=>{
      const y=this.terrainHeight(x,z);
      if(abs(z-brookZ(x))<brookWidth(x)+r+.72) return false;
      return this.plots.clear(x,z,r) &&
        this.solids.sweepClear(foot.set(x,y+.1,z),head.set(x,y+1.86,z),r);
    };
    for(let i=0;i<2;i++) {
      const point=(t:number,side:number)=>i ? [orchardLaneX(t)+side,t] : [t,woodlandTrailZ(t)+side];
      for(let t=i ? -33 : -65,j=0;t<(i ? 58 : 67);t+=12.45,j++) {
        const side=(j+i)%2 ? -1 : 1;
        const [x,z]=point(t,side*1.84);
        if(free(x,z,.64)) {
          this.lamp(x,z,this.terrainHeight(x,z),.68);
          this.lamps.at(-1)!.ember=.37;
        }
        for(let k=0;k<3;k++) {
          const [a,b]=point(t+1.35+k*1.86,side*2.27);
          const [c,d]=point(t+1.35+(k+1)*1.86,side*2.27);
          if(free((a+c)/2,(b+d)/2,.57) && free(c,d,.45) && woodlandTrailDistance((a+c)/2,(b+d)/2)>1.48)
            this.boundary(a,b,c,d,j%3===1);
        }
        if(j%3===1) {
          const [bx,bz]=point(t+3,-side*2.14);
          const [ax,az]=point(t+2,-side*2.14),[cx,cz]=point(t+4,-side*2.14);
          if(free(bx,bz,1.48) && abs(this.terrainHeight(ax,az)-this.terrainHeight(cx,cz))<.35)
            this.bench(bx,bz,-Math.atan2(cz-az,cx-ax)+(side===(i ? 1 : -1) ? Math.PI : 0));
        }
      }
      for(let k=0;k<218;k++) {
        const t=(i ? -37 : -68)+k*(i ? .43 : .62);
        const [x,z]=point(t,(.46+.57*sin(k*6.82))*(k%2 ? 1 : -1));
        if(abs(z-brookZ(x))<brookWidth(x)+.2) continue;
        const r=.09+.058*cos(t*7.34);
        this.stamp('octagon',k%3 ? '#8c888b' : '#a09985',x,this.terrainHeight(x,z)-.025,z,
          r*1.7,.093,r,0,t*2.27);
      }
    }
  }

  private buildStreets() {
    for(const [x,z] of [[-4.5,2.1],[5.35,1.9],[-4.1,-6.43],[3.46,-9.48],[-3.26,-16.8],
      [5.69,-16.23],[-11,-12.8],[14.74,-11.54],[-27,-21.6],[34.84,-20.6],[53,-11.7]]) this.lamp(x,z);
    this.woodlandWalk();
    this.lightLamps();
    this.boundary(4.85,44,3.67,50.7);
    for(const [x,z,a] of [[-4.65,3.48,1.94],[5.31,3.63,-1.94],[-3.97,-4.34,1.57],
      [3.47,-6.9,-1.57],[-.53,-19.3,0],[3.21,-18.53,0],[-10.58,-11.43,.3]]) this.bench(x,z,a);
    for(const [x,z,u,v] of [[-3.25,5.13,-7.32,4.88],[4.29,5.1,8.41,4.68],
      [-4.26,-8.24,-4.36,-10.94],[3.77,-11.48,4.1,-14.74],[-3.33,-18.22,-3.33,-20.35],
      [-23,-5.89,-18,-5.49],[22,-14.32,22.42,-18.79],[40.6,-7.51,46.4,-6.36]]) {
      this.boundary(x,z,u,v);
    }
    for(let row=0;row<7;row++) {
      for(const [start,end] of [[37+(row%3)*2,53],[56,61],[73,84],[88,103-row%2*4]]) {
        const wood=(row+start)%3===0;
        const point=(x:number)=>terraceZ(x)+terracePitch*row;
        for(let x=start;x<end;x+=5) {
          const u=Math.min(x+5,end);
          this.boundary(x,point(x),u,point(u),wood);
        }
      }
    }
  }

  private lightArrival(x:number,z:number) {
    return 2.96+8.58*(lightDistance(x,z)/this.waveRadius)**1.24;
  }

  private *buildVillage() {
    for(const lot of this.plots.houses) {
      yield;
      const panes:WindowPane[]=[];
      buildHouse(lot,{
        solids:this.solids,stamp:this.stamp.bind(this),
        pane:(pos,yaw,scale)=>panes.push({pos,yaw,scale,glow:0,lit:false,arrival:0}),
        sconce:pos=>this.lamps.push({pos,scale:.515,arrival:this.lightArrival(lot.x,lot.z)+.11,ember:.009}),
        smoke:pos=>this.chimneys.push(pos),
      });
      // Start on the facade facing the approaching light, then reach the rear.
      panes.sort((a,b)=>lightDistance(a.pos.x,a.pos.z)-lightDistance(b.pos.x,b.pos.z));
      let arrival=this.lightArrival(lot.x,lot.z);
      for(const pane of panes) {
        pane.arrival=arrival;
        this.windows.push(pane);
        arrival+=.08+.17*((this.windows.length*.618034)%1);
      }
    }
  }

  private landing(x:number,top:number,z:number,w:number,d:number) {
    this.solids.box(x,z,top-.28,top,w,d,0,0,true);
    this.stamp('masonry',slate,x,top-.18,z,w,.25,d);
    this.stamp('masonry','#dba555',x,top-.072,z,w+.06,.075,d+.06);
    this.stamp('step','#59657f',x,top-.02,z,w,.04,d);
  }

  private buildChurch() {
    const {x,y,z} = this.bellTowerPosition;
    // Recess the nave itself. The masonry between the openings and the
    // jambs project 34 cm beyond the glass, with a continuous back wall.
    this.stamp('masonry','#485673',x-3,y+2.12,z-2.795,8.25,5.18,5.06);
    this.solids.box(x-3,z-2.6,y-.9,y+4.55,8.25,5.45);
    const left=x-7.125,right=x-1.49;
    const nave=(low:number,high:number,front:number,tint:string)=>{
      // A string course wraps around the ends and beds into the nave.
      const trim=front>.125 ? .024 : 0, back=-.28-trim;
      this.stamp('masonry',tint,(left+right)/2,y+(low+high)/2,z+(front+back)/2,
        right-left+2*trim,high-low,front-back);
    };
    nave(-.47,.969,.125,'#485673');
    nave(3.715,4.67,.125,'#485673');
    nave(.021,.346,.22,'#666577');
    nave(.355,.463,.272,'#928477');
    nave(4.325,4.466,.242,'#807884');
    nave(4.49,4.69,.315,'#4b5066');
    this.stamp('roof','#1f3054',x-4.242,y+5.95,z-2.6,6.236,2.66,5.9);
    this.stamp('roof','#1f3054',x+.115,y+5.95,z-3.51,2.485,2.66,4.08);
    for(let j=0;j<16;j++)
      this.stamp('timber','#684641',left+.136+j*.354,y+4.386,z+.228,.132,.193,.456);
    let edge=right;
    for(let i=1;i<=3;i++) {
      const px=x-1-i*1.59;
      const pos=new V(px,y+2.315,z-.176);
      const gap=edge-px-.381;
      this.stamp('masonry','#485673',edge-gap/2,y+2.337,z-.073,gap,2.764,.396);
      this.stamp('lancet','#ffffff',pos.x,pos.y,pos.z,1,1,1);
      this.windows.push({pos,yaw:0,tall:true,lit:false,glow:0,arrival:this.lightArrival(x,z)+(i-1)*.14});
      edge=px-.381;
    }
    this.stamp('masonry','#485673',(left+edge)/2,y+2.337,z-.073,edge-left,2.764,.396);
    for(const px of [left+.109,x-3.385,x-4.975]) {
      this.stamp('masonry','#575e77',px,y+1.899,z+.186,.269,3.97,.331);
      this.stamp('masonry','#626377',px,y+.67,z+.225,.369,1.4,.401);
      for(const h of [.24,1.31,3.908]) this.stamp('masonry','#978879',px,y+h,z+.22,.447,.141,.475);
    }
    this.stamp('masonry','#3d4c6b',x,y+2.034,z,2.98,4.83,3.05);
    // Paired piers continue the belfry's masonry down to the plinth.
    for(const side of [-1,1]) {
      const px=x+side*1.298;
      this.stamp('masonry','#53566d',px,y+2.177,z+1.503,.288,4.41,.237);
      for(const h of [.123,.342,3.12,4.139])
        this.stamp('masonry','#777482',px,y+h,z+1.533,.366,.151,.307);
    }
    this.solids.box(x,z,y-.7,y+6.58,3.07,3.18);
    this.stamp('block','#15172a',x,y+1.383,z+1.567,1.694,2.798,.094);
    for(const s of [-1,1]) {
      this.stamp('oakDoor','#ffffff',x+s*.387,y+.023,z+1.641,.858,1.269,1);
      this.stamp('masonry','#535975',x+s*.9,y+1.098,z+1.561,.239,2.337,.341);
      for(const h of [.178,2.129]) this.stamp('masonry','#9b8977',x+s*.9,y+h,z+1.602,.341,.196,.44);
    }
    for(let i=-8;i<=8;i++) {
      const a=i*.179;
      this.stamp('masonry',i===0 ? '#ba9966' : i%2 ? '#787985' : '#585d78',
        x+.904*sin(a),y+2.069+.725*cos(a),z+1.592,.165,i===0 ? .327 : .242,.365,0,-a);
    }
    this.stamp('step','#756e74',x,y+.045,z+1.751,2.116,.148,.627);
    this.stamp('step','#939197',x,y+.125,z+1.652,1.801,.066,.413);
    this.solids.box(x,z+1.751,y-.053,y+.119,2.116,.627,0,0,true);
    this.solids.box(x,z+1.652,y+.118,y+.158,1.801,.413,0,0,true);
    this.stamp('belfry','#ffffff',x,y+4.452,z,1,1,1);
    this.stamp('bell','#ffffff',x,y+4.883,z+.926,1,1,1);
    this.cord.name='钟楼 · 亚麻钟绳';
    this.cord.position.set(this.ropePosition.x,y+4.51,this.ropePosition.z);
    this.stamp('timber','#91603c',this.cord.position.x,y+4.55,z+1.67,.117,.15,.96);
    const length=this.cord.position.y-this.ropePosition.y;
    const rope=mergeGeometries([
      new THREE.CylinderGeometry(.022,.027,length-.13,8).translate(0,-(length-.13)/2,0),
      new THREE.TorusGeometry(.112,.024,8,24).scale(.82,1.32,1).translate(0,-length,0),
      new THREE.CylinderGeometry(.053,.041,.098,10).translate(0,-length+.165,0),
    ]);
    const braid=new THREE.Mesh(rope,this.material('#efb655','#98603d','#ffe996',3));
    braid.castShadow=true;
    this.cord.add(braid);
    this.group.add(this.cord);
    for (const h of [3.26,4.35,6.6]) this.stamp('masonry',slate,x,y+h,z,3.28,.23,3.29);
    // The east edge of the terrace overhangs the crest of the ramp.
    this.landing(x,y+terraceHeight,z,5.48,5.74);
    // A stone buttress closes the drop under the eaves. Walking the ramp
    // right to the end leaves headroom for a standing jump onto the landing.
    this.stamp('masonry','#455371',x+2.15,y+3.13,z,1.46,6.63,3.07);
    this.stamp('masonry',slate,x+2.15,y+6.47,z,1.51,.13,3.16);
    this.solids.box(x+2.15,z,y-.27,y+6.54,1.51,3.16,0,0,true);
    this.landing(x+5.2,y+3.88,z+3.16,3.56,2.31);
    for (const px of [x+3.89,x+6.51]) {
      this.stamp('masonry',stone,px,y+1.66,z+3.55,.42,4.19,.46);
      this.solids.box(px,z+3.55,y-.5,y+3.68,.42,.46);
    }
    this.stamp('masonry','#485673',x,y+7.72,z,2.54,2.03,2.54);
    this.solids.box(x,z,y+6.77,y+8.77,2.68,2.68);
    for (let i=0;i<4;i++) {
      const a=i*Math.PI/2;
      const pane=new V(x+1.3*sin(a),y+7.75,z+1.3*cos(a));
      this.stamp('masonry',dark,pane.x,pane.y,pane.z,.974,1.362,.086,0,a);
      pane.add(new V(.064*sin(a),0,.064*cos(a)));
      this.stamp('reveal','#ffffff',pane.x,pane.y,pane.z,1,1,1,0,a);
      this.stamp('timber','#56392c',pane.x+.14*sin(a),pane.y,pane.z+.14*cos(a),.042,.996,.045,0,a);
      this.stamp('timber','#56392c',pane.x+.14*sin(a),pane.y+.039,pane.z+.14*cos(a),.73,.038,.045,0,a);
      for(const h of [-.574,.574])
        this.stamp('masonry','#8f8072',pane.x,pane.y+h,pane.z,1.091,.142,.362,0,a);
      this.windows.push({pos:pane,yaw:a,glow:0,lit:false,arrival:this.lightArrival(x,z)+.42+i*.12});
    }
    for (let i=0;i<4;i++) {
      const low=y+spireBase+i*spireHeight/4;
      this.solids.cylinder(x,z,low-(i===0 ? .08 : 0),low+spireHeight/4,1.84-i*.44);
    }
    this.stamp('spire','#192e56',x,y+spireBase+spireHeight/2,z,4.02,spireHeight,4.02,0,Math.PI/8);
    this.stamp('tube',gold,x,y+vaneHeight-.41,z,.064,1.43,.064);
    this.vane.position.copy(this.weathervanePosition);
    this.knot.position.copy(this.weathervanePosition);
    const brass=this.vaneBrass;
    const axis = new THREE.Mesh(new THREE.BoxGeometry(1.82,.073,.095),brass);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(.254,.64,5),brass);
    arrow.position.x=.94;
    arrow.rotation.z=-Math.PI/2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(.51,.39,.061),brass);
    fin.position.x=-.77;
    const bird=new THREE.Mesh(rooster().translate(0,-.69,-.011).scale(1.65,1.65,1.65),brass);
    this.vane.add(axis,arrow,fin,bird);
    const wax = this.material('#465289','#25284f','#b0cbee',3);
    for (let i=0;i<4;i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.46+i*.08,.076,5,18),wax);
      ring.rotation.set(.75*i,.9*i,i);
      this.knot.add(ring);
    }
    this.group.add(this.vane,this.knot);
    const slab=(rampEnd-rampStart)/17;
    for (let step=0;step<17;step++) {
      const px=rampStart+(step+.5)*slab;
      const py=this.getGroundHeight(px,z);
      const slope=Math.atan2(this.getGroundHeight(px+slab/2,z)-this.getGroundHeight(px-slab/2,z),slab);
      this.stamp('step',step%2 ? '#626d86' : '#535f7d',px,py-.068,z,(slab-.009)/cos(slope),.19,2.59,slope);
      for(const side of [-1,1]) {
        this.stamp('masonry',stone,px,py+.035,z+side*1.32,(slab-.01)/cos(slope),.31,.16,slope);
        if(step%4===0) this.stamp('tube',gold,px,py+.23,z+side*1.32,.16,.14,.16);
      }
    }
  }

  private buildWell() {
    const {x,y,z} = this.wellPosition;
    this.solids.cylinder(x,z,y-.72,y+.91,1.27);
    for (const side of [-1,1]) this.solids.box(x+side,z,y+.66,y+2.96,.14,.18);
    this.solids.box(x,z,y+2.76,y+2.94,2.47,.23,0,0,true);
    this.stamp('well','#ffffff',x,y,z,1,1,1);
    const water = this.kit.createPainterlySurfaceMaterial({
      baseColor:'#2779b9',shadowColor:'#152d63',highlightColor:'#92ebff',
      emissiveColor:'#58b8fc',emissiveStrength:.22,brushScale:5,
    });
    this.materials.add(water);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(.88,32),water);
    disc.rotation.x=-Math.PI/2;
    disc.position.set(x,y+.71,z);
    this.sparkCluster(this.wellStars,40,'#ffe9a6',.97);
    this.wellStars.position.set(x,y+1.04,z);
    this.ripple=new THREE.Mesh(new THREE.CircleGeometry(.84,64),this.kit.createRippleMaterial());
    this.ripple.rotation.x=-Math.PI/2;
    this.ripple.position.set(x,y+.722,z);
    this.group.add(disc,this.wellStars,this.ripple);
    return water;
  }

  private *buildCypress() {
    const {x,y,z}=this.cypressPosition;
    this.solids.trunk(x,z,y-1,y+6.2,1.48);
    this.leaves.add(x+.46,z,y+2.4,y+20,3.08);
    this.tree.position.copy(this.cypressPosition);
    this.treeStars.position.copy(this.cypressPosition);
    this.group.add(this.tree,this.treeStars);
    const bark = this.material('#ffffff','#050e1d','#82ad93',1.52);
    bark.vertexColors=true;
    bark.defines={FOLIAGE:1,HERO_CYPRESS:1};
    bark.uniforms.uRegister={value:0};
    bark.side=THREE.DoubleSide;
    // Each ribbon has two poses. In winter the twelve satellite flames
    // grow from different nodes of a single tapering, crooked trunk.
    const parts:THREE.BufferGeometry[]=[];
    const trunk=(y:number)=>new V(.054*y*sin(y*.75)+.036*y,y,.038*y*cos(y*.71));
    // Pinch and bend every ring separately so the silhouette forks like a flame.
    for (let i=0;i<13;i++) {
      yield;
      const a=i*2.4, h=i===0 ? 20.8 : 8.1+this.random()*9.54;
      const radius=i===0 ? 1.91 : .59+this.random()*.89;
      const g = new THREE.CylinderGeometry(.012,radius,h,36,42);
      const pigments=new Float32Array(g.attributes.position.count*3);
      const bare=new THREE.BufferAttribute(new Float32Array(pigments.length),3);
      const fork=trunk(1.8+i*.67),reach=2.77+.57*sin(i*4.1);
      const axis=(t:number)=>{
        if(!i) return trunk(17.3*t-.71);
        const angle=a+.31*sin(5*t+a)+.14*t;
        const r=reach*t*(1.79-1.05*t)+t*.18*sin(17*t+a);
        return new V(fork.x+r*cos(angle),fork.y+t*(3.62+.24*h)+.31*sin(t*7),fork.z+r*sin(angle));
      };
      const p=g.attributes.position;
      for (let j=0;j<p.count;j++) {
        const t=p.getY(j)/h+.5, extent=1+.49*sin(t*Math.PI)+.18*sin(t*14+a);
        const bend=t*(1.1*sin(t*9+a)+cos(a)*1.32);
        const offset=i===0 ? 0 : 1.42*(1.-.24*t);
        const phase=Math.atan2(p.getX(j),p.getZ(j))*9+4*sin(t*4.6+a)+t*6;
        const rib=extent*(1+.095*sin(phase));
        const center=axis(t);
        const taper=(i ? .25 : .51+.25*Math.exp(-16*t))*(1+.126*sin(phase));
        bare.setXYZ(j,center.x+taper*p.getX(j),center.y,center.z+taper*p.getZ(j));
        p.setXYZ(j,p.getX(j)*rib+bend+offset*cos(a+t*.86),h*t-.71,
          p.getZ(j)*rib+offset*sin(a+t*.86)+t*.74*cos(t*11+a));
        this.color.set('#081727').lerp(new THREE.Color(i%2 ? '#357269' : '#465d49'),
          (.5+.42*sin(phase)+.08*sin(phase*2.))* (.62+.38*t)).toArray(pigments,j*3);
      }
      g.setAttribute('bare',bare);
      g.setAttribute('color',new THREE.BufferAttribute(pigments,3));
      g.computeVertexNormals();
      this.relief.flame(g,42,36,!i);
      parts.push(g);
      if(!i) continue;
      // Spent lateral shoots tuck back inside their own leader as it
      // greens. Both ends of the graft use the parent ring in either pose.
      for(const side of [-1,1]) {
        const u=side<0 ? .42 : .71,base=axis(u);
        const angle=a+side*.81,tip=new THREE.CylinderGeometry(.005,.079,1,6,7);
        const pos=tip.attributes.position,dead=pos.clone();
        const colors=new Float32Array(pos.count*3);
        for(let j=0;j<pos.count;j++) {
          const f=pos.getY(j)+.5,r=f*(1.31+.19*sin(8*f+i));
          const rise=f*(1.16+.73*f+.21*cos(i*5));
          dead.setXYZ(j,base.x+r*cos(angle)+pos.getX(j),base.y+rise,base.z+r*sin(angle)+pos.getZ(j));
          const s=u+f*.08,off=1.42*(1.-.24*s);
          pos.setXYZ(j,s*(1.1*sin(s*9+a)+cos(a)*1.32)+off*cos(a+s*.86),h*s-.71,
            off*sin(a+s*.86)+s*.74*cos(s*11+a));
          this.color.set('#324334').toArray(colors,j*3);
        }
        tip.setAttribute('bare',dead);
        tip.setAttribute('color',new THREE.BufferAttribute(colors,3));
        parts.push(tip);
      }
    }
    const branch=new THREE.Mesh(mergeGeometries(parts),bark);
    for(const part of parts) part.dispose();
    branch.castShadow=branch.receiveShadow=true;
    this.tree.add(branch);
    const marks = this.brushes(471,.69,false,this.tree);
    marks.material.defines={HERO_CYPRESS:1};
    marks.material.uniforms.uSway.value=.096;
    for (let i=0;i<471;i++) {
      const t=this.random(), a=this.random()*TAU, radius=(1-t)*2.59+.26;
      this.dab(marks,i,cos(a)*radius+t*(.55*sin(t*9)+.85),t*19.7,sin(a)*radius,
        .35+this.random()*1.54,.068+this.random()*.11,1.47+.31*sin(t*10+a),
        ['#19322b','#38513a','#152f3c','#4e633b'][i%4]);
    }
    this.sparkCluster(this.treeStars,61,gold,1.1);
  }

  private buildCatAndWall() {
    const {x,y,z} = this.asylumShadowPosition;
    this.solids.box(x,z-2,y-3,y+2.25,8.34,.86);
    for (let i=-4;i<=4;i++) {
      const xx=x+i*.92;
      this.stamp('masonry',i%2 ? '#667092' : '#71768b',xx,this.getGroundHeight(xx,z-2)-.3,z-2,.92,4.1,.55);
    }
    this.stamp('block',dark,x,y+1.01,z-1.68,2.41,1.61,.15);
    this.stamp('block','#4972a2',x,y+1.01,z-1.57,2.19,1.41,.1);
    for (let i=-3;i<=3;i++) {
      this.stamp('block',dark,x+i*.34,y+1.03,z-1.46,.053,1.6,.06);
      for (let j=0;j<17;j++) {
        const xx=x+i*.34+.049*j, zz=z-1.43+j*.21;
        this.stamp('block','#122347',xx,this.getGroundHeight(xx,zz)+.019,zz,.072,.067,.237,0,.23);
      }
    }
    this.cat.position.copy(this.catHome);
    this.cat.add(this.catHead);
    this.group.add(this.cat,this.pawLight);
    this.poseCat(0,0,0,0);
  }

  private makePawLight() {
    const m=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      vertexShader:`
        varying vec2 vUv;
        varying float age;
        void main() {
          vUv=uv*2.-1.;
          age=instanceColor.r;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 vUv;
        varying float age;
        void main() {
          float r=length(vUv);
          float ripple=exp(-abs(r-age*.84-.075)*23.)*.36;
          vec2 s=abs(vUv-vec2(.22,.13)*age);
          float glint=exp(-11.*(s.x+s.y+11.*s.x*s.y));
          gl_FragColor=vec4(1.,.54,.093,(ripple+.75*glint)*(1.-age));
          #include <colorspace_fragment>
        }`,
    });
    const marks=new THREE.InstancedMesh(new THREE.PlaneGeometry(.61,.61).rotateX(-Math.PI*.5),m,this.pawMarks.length);
    marks.setColorAt(0,new THREE.Color());
    marks.count=0;
    marks.frustumCulled=false;
    marks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return marks;
  }

  private brushes(n: number,opacity: number,additive: boolean,parent: THREE.Group = this.group): Brush {
    const geo = new THREE.PlaneGeometry();
    for (const [key,size] of [['aColor',3],['aFlow',4],['aScale',1]] as const) {
      geo.setAttribute(key,new THREE.InstancedBufferAttribute(new Float32Array(n*size),size));
    }
    const m = this.kit.createBrushstrokeInstancedMaterial({opacity,additive});
    this.materials.add(m);
    const mesh = new THREE.InstancedMesh(geo,m,n);
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  private dab(mesh: Brush,i: number,x: number,y: number,z: number,length: number,width: number,
    angle: number,ink: string,speed=1) {
    const a=mesh.geometry.attributes;
    this.color.set(ink);
    a.aColor.setXYZ(i,this.color.r,this.color.g,this.color.b);
    a.aFlow.setXYZW(i,cos(angle),sin(angle),speed,this.random()*TAU);
    a.aScale.setX(i,.85+this.random()*.3);
    this.dummy.matrix.makeScale(length,width,1).setPosition(x,y,z);
    mesh.setMatrixAt(i,this.dummy.matrix);
  }

  private sparkCluster(parent: THREE.Group,n: number,ink: string,radius: number) {
    const sparks = this.brushes(n,.9,true,parent);
    sparks.material.uniforms.uMode.value=6;
    sparks.material.uniforms.uSway.value=radius*.33;
    for (let i=0;i<n;i++) {
      const u=i/n, a=i*2.39996+this.random()*.13,r=radius*(.09+.84*Math.sqrt(u));
      const h=(this.random()-.5)*radius*.33+radius*(u-.5)*1.18;
      const size=radius*(i===0 ? 1.74 : (.27+.36*this.random())*(1-.48*u));
      this.dab(sparks,i,cos(a)*r,h,sin(a)*r,size,size*(1.12+.32*this.random()),
        .09*sin(a),i%5===2 ? '#81b9ff' : i%3===0 ? '#ffe7a7' : ink,.71+1.3*this.random());
    }
  }

  private flow(kind:FlowKind,origin:THREE.Vector3,paths:{points:THREE.Vector3[];width:number;seed:number}[]) {
    const xyz:number[]=[], tangent:number[]=[], uv:number[]=[], index:number[]=[], size:number[]=[];
    for(const {points,width,seed} of paths) {
      for(let j=0;j<points.length;j++) {
        const a=points[Math.max(j-1,0)], b=points[Math.min(j+1,points.length-1)];
        const axis=this.tmp.subVectors(b,a).normalize();
        const base=xyz.length/3;
        for(const side of [-1,1]) {
          xyz.push(...points[j].toArray());
          tangent.push(axis.x,axis.y,axis.z);
          uv.push(j/(points.length-1),side);
          size.push(width,seed);
        }
        if(j>0) index.push(base-2,base-1,base,base,base-1,base+1);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(tangent,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setAttribute('sizeSeed',new THREE.Float32BufferAttribute(size,2));
    geometry.setIndex(index);
    const ink=this.kit.createFlowMaterial(kind);
    const ribbon=new THREE.Mesh(geometry,ink);
    ribbon.position.copy(origin);
    ribbon.frustumCulled=false;
    ribbon.visible=false;
    ribbon.name=kind;
    this.flows.push({kind,ribbon});
    this.materials.add(ink);
    this.group.add(ribbon);
  }

  // A thermal is one instance. The six brushes and their loose flecks share
  // a helical centre line, with the actual lift radius and ceiling as axes.
  private buildThermals() {
    const positions:number[]=[],uv:number[]=[],indices:number[]=[];
    const strip=(lane:number,segments:number)=>{
      for(let j=0;j<=segments;j++) {
        const k=positions.length/3;
        for(const side of [-1,1]) {
          positions.push(j/segments,side,lane);
          uv.push(j/segments,side);
        }
        if(j) indices.push(k-2,k-1,k,k,k-1,k+1);
      }
    };
    for(let i=0;i<6;i++) strip(i,240);
    for(let i=0;i<108;i++) strip(6+i,1);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);
    // Bounds describe the displaced vertices, not the parameter grid.
    geometry.boundingSphere=new THREE.Sphere(new V(0,.5,0),.94);
    const ink=new THREE.ShaderMaterial({
      uniforms:{uTime:{value:0},uRestoration:{value:0},uWindFront:{value:-20},uCinema:{value:0}},
      side:THREE.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,
      blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneFactor,
      blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
      vertexShader:/* glsl */ `
        uniform float uTime,uWindFront,uCinema;
        varying vec2 brush;
        varying float lane,opacity;
        vec3 curl(float t,float arm,float scatter,float clock){
          float a=arm+clock*.31+t*10.8+.48*sin(7.2*t-.46*clock);
          float r=.27+.13*t+.073*cos(8.*t+arm)+.15*smoothstep(.68,1.,t)+scatter;
          vec2 drift=vec2(.083*sin(5.3*t+.39*clock),.061*cos(4.*t-.32*clock));
          vec2 p=r*vec2(cos(a),sin(a))+drift;
          return vec3(p.x,t,p.y);
        }
        void main(){
          lane=position.z;
          bool dust=lane>=6.;
          float seed=fract(lane*.618034);
          float arm=mod(lane,2.)*3.141593;
          float level=floor(mod(lane,6.)*.5);
          float clock=uTime+instanceMatrix[3].x*.17;
          float t=dust ? fract(seed+clock*(.082+.056*fract(lane*.17321))) : uv.x;
          float scatter=dust ? .24*sin(lane*57.2) : .046*level;
          arm+=dust ? .55*sin(lane*17.) : .09*level+.048*level*sin(13.*t+clock*.64);
          vec3 p=curl(t,arm,scatter,clock);
          vec4 view=modelViewMatrix*instanceMatrix*vec4(p,1.);
          vec3 delta=curl(t+.001,arm,scatter,clock)-curl(t-.001,arm,scatter,clock);
          vec3 tangent=mat3(modelViewMatrix)*mat3(instanceMatrix)*delta;
          // Differentiate the perspective divide. Brush width collapses
          // continuously at a head-on tangent instead of flipping the strip.
          vec2 axis=tangent.xy+view.xy*tangent.z/max(.2,-view.z);
          axis*=inversesqrt(dot(axis,axis)+.000024);
          float width=level<.5 ? .79 : (level<1.5 ? .33 : .18);
          width*=.76+.19*cos(25.*t-2.2*clock+lane)+.11*sin(9.*t-clock);
          brush=uv;
          if(dust){
            brush.x=2.*uv.x-1.;
            width=.033+.061*fract(lane*.743);
            view.xy+=axis*brush.x*width*(1.4+2.1*seed);
          }
          view.xy+=vec2(-axis.y,axis.x)*uv.y*width;
          float front=uWindFront-distance(instanceMatrix[3].xz,vec2(4.,-22.));
          float range=distance(cameraPosition,instanceMatrix[3].xyz);
          opacity=mix(.26,1.,smoothstep(-6.,9.,front))*(1.-uCinema)*(1.-smoothstep(21.,47.,range));
          opacity*=smoothstep(1.4,4.2,-view.z)*smoothstep(.02,.20,t)*(1.-smoothstep(.68,.99,t));
          if(dust) opacity*=.65+.35*sin(clock*2.5+lane*5.);
          else opacity*=smoothstep(.41,.91,length(axis));
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader:/* glsl */ `
        uniform float uTime;
        varying vec2 brush;
        varying float lane,opacity;
        void main(){
          float t=brush.x,v=brush.y;
          vec3 paint;
          float alpha;
          if(lane>=6.){
            float d=dot(brush,brush);
            alpha=(1.-smoothstep(.13,1.,d))*(.54+.74*exp(-7.*d));
            paint=mix(vec3(.58,.87,1.28),vec3(1.7,1.13,.34),step(.37,fract(lane*.419)));
          } else {
            float path=42.*t-uTime*3.9+lane*4.;
            float w=v+.103*sin(path*.53)+.046*sin(path*1.7+v*.7);
            float ridges=sin(23.*w+1.33*sin(path*.49)+lane);
            float edge=abs(w)+.039*ridges;
            float stroke=.5+.5*cos(path+1.27*sin(path*.43)+3.*w);
            float nap=(.5+.5*ridges)*(1.-smoothstep(.025,.15,fwidth(w)));
            float flick=.5+.5*sin(2.7*path+5.*w+2.8*sin(9.*w+path*.48));
            float tuft=pow(stroke,2.)*(.23+.77*nap)*(.48+.82*flick);
            float soft=1.-smoothstep(.0,1.,abs(v));
            alpha=soft*(.055+.14*stroke+.58*tuft)*(1.-smoothstep(.45,1.,edge));
            paint=mix(vec3(.065,.27,.61),vec3(.49,.86,1.),.22+.52*stroke+.26*nap);
            if(lane>=4.) paint=mix(vec3(.75,.38,.064),vec3(1.36,.91,.37),stroke);
            paint+=tuft*vec3(.31,.36,.35);
          }
          gl_FragColor=vec4(paint,alpha*opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.materials.add(ink);
    const currents=new THREE.InstancedMesh(geometry,ink,thermals.length);
    currents.name='星风 · 上升气流';
    thermals.forEach(({x,z,radius,ceiling},i)=>{
      currents.setMatrixAt(i,new THREE.Matrix4().makeScale(radius,ceiling,radius).setPosition(this.at(x,z)));
    });
    currents.visible=false;
    this.thermals=currents;
    this.group.add(currents);
  }

  private buildFlows() {
    const points=(n:number,f:(t:number)=>THREE.Vector3)=>Array.from({length:n+1},(_,i)=>f(i/n));
    this.buildThermals();
    const eye=this.starCentre;
    this.flow('descent',new V(),[-9,2,23,48].flatMap((x,i)=>[0,1,2].map(seed=>{
      const z=34+6*i;
      const line=new THREE.CatmullRomCurve3([eye,new V(x*.16-5,27,3),
        new V(x*.57+4,16,19),this.at(x,z).add(new V(0,1.3,0)),this.at(x+7,z+27).add(new V(0,.9,0))]);
      return {seed,width:seed===0 ? 1.12 : .41,points:points(112,t=>{
        const p=line.getPoint(t), r=(seed+1)*sin(Math.PI*t);
        p.x+=r*sin(t*13+i);
        p.y+=r*.66*cos(t*13+i);
        return p;
      })};
    })));
    const vane=this.weathervanePosition;
    const sweeps=[
      [[1,9,-13],[.3,5,0],[2,6,12],[5,4,32],[-2,4,56],[4,2,78]],
      [[9,10,-15],[21,7,-6],[30,5,4],[49,3.2,24],[68,1.7,47],[92,2,71]],
      [[-5,10,-13],[-14,8,0],[-23,7,13],[-28,3.6,36],[-41,2,56]],
    ];
    // The vane defines airflow for flight, never a visible fan of rays.
    for(const path of sweeps) {
      const line=new THREE.CatmullRomCurve3([vane,...path.map(([x,h,z])=>this.at(x,z).add(new V(0,h,0)))]);
      this.atlas.current(points(260,t=>line.getPointAt(t)));
    }
    this.flow('ring',vane,[0,2].map(seed=>({seed,width:seed===0 ? .37 : .13,
      points:points(112,t=>new V((5+seed*.54)*cos(t*TAU),sin(t*TAU*2)*.42,(5+seed*.54)*sin(t*TAU))),
    })));
    this.flow('well',this.wellPosition,[0,2,5].map((seed,i)=>({seed,width:.112-i*.024,
      points:points(226,t=>{
        const a=t*TAU*4+i*2.09, r=.43+.26*sin(8*t)+.97*t;
        return new V(cos(a)*r-5*t*t,.72+t*t*22+t*5,sin(a)*r-7*t*t);
      }),
    })));
    this.flow('tree',this.cypressPosition,[2,1,5].map((seed,i)=>({seed,width:i===0 ? .23 : .117,
      points:points(218,t=>{
        const a=t*TAU*2.78+i*.34, r=3.38-2.92*t+.51*sin(Math.PI*t);
        return new V(sin(a)*r+t*(1.1*sin(t*9)+1.32),.65+20*t+i*.18,cos(a)*r+.69*t*cos(t*11));
      }),
    })));
  }

  private updateFlows(dt:number) {
    if(this.windAge>=0) {
      this.windAge+=dt;
      const speed=2.14+7.6*Math.exp(-Math.max(0,this.windAge-.85)*1.22);
      this.vaneSpeed=damp(this.vaneSpeed,speed,3.6,dt);
      this.vane.rotation.y+=dt*this.vaneSpeed;
    }
    this.thermals.visible=this.state.glidingUnlocked && this.thermals.material.uniforms.uCinema.value<1;
    const front=this.windAge<0 ? -20 : Math.min(240,this.windAge*18-4);
    for(const {kind,ribbon} of this.flows) {
      const age=kind==='descent' ? this.wakeTime-.85 :
        kind==='tree' ? this.treeAge : kind==='well' ? this.wellAge : this.windAge;
      const end=kind==='tree' ? 5.6 : kind==='well' ? 7.6 : kind==='ring' ? 2 : kind==='descent' ? 2.1 : Infinity;
      ribbon.visible=age>=0 && age<end;
      ribbon.material.uniforms.uAge.value=age;
    }
    if(this.ripple) {
      this.ripple.visible=this.wellAge>=0 && this.wellAge<2.5;
      this.ripple.material.uniforms.uAge.value=this.wellAge;
    }
    return front;
  }

  private buildWindAndSky() {
    const motes=this.brushes(154,.72,true);
    motes.material.defines={FIREFLY:1};
    for (let i=0;i<motes.count;i++) {
      const z=this.random()*82-12, x=pathX(z)+this.random()*29-14.5;
      this.dab(motes,i,x,this.getGroundHeight(x,z)+this.random()*4+.36,z,
        .082+.112*this.random(),.053,this.random()*TAU,i%2 ? gold : '#92dbff');
    }
    const pollen=this.brushes(78+176,.87,true);
    pollen.material.defines={FIREFLY:1};
    pollen.material.uniforms.uMode.value=4;
    pollen.material.uniforms.uSway.value=.42;
    for (let i=0;i<78;i++) {
      const z=4+(i+this.random())*.9, x=pathX(z)+(i%2 ? 1 : -1)*(1.63+this.random()**1.4*5.1);
      const size=.14+.135*this.random();
      this.dab(pollen,i,x,this.getGroundHeight(x,z)+.69+.51*this.random(),z,
        size,size*.79,this.random()*TAU,i%3 ? '#ffd161' : '#fff0a4',.64+this.random()*.91);
    }
    for(let i=78;i<pollen.count;i++) {
      const t=(i%3 ? -66 : -36)+((i*37)%173)*(i%3 ? .77 : .53);
      const side=(i%2 ? 1 : -1)*(1.3+this.random()*4.1);
      const x=i%3 ? t : orchardLaneX(t)+side,z=i%3 ? woodlandTrailZ(t)+side : t;
      const size=.16+this.random()*.18;
      this.dab(pollen,i,x,this.terrainHeight(x,z)+.52+1.46*this.random(),z,size,size*.8,
        this.random()*TAU,i%5 ? '#ffce62' : '#f5f5b0',.62+this.random()*.82);
    }
  }

  lightShafts(air:import('../shaders/NightAir').NightAir) {
    air.setSources(this.palette.emitters,this.windows,this.lamps);
  }

  // Borrow real panes without advancing the permanent window counter.
  keyLights(from:THREE.Vector3,count=6) {
    return this.windows.map((w,i)=>({i,pos:w.pos})).sort((a,b)=>
      a.pos.distanceToSquared(from)-b.pos.distanceToSquared(from)).slice(0,count);
  }
  // Clue effects override the base for one frame. Revoke even when their
  // timeline was interrupted or the permanent window glow hasn't changed.
  private readonly borrowedPanes=new Set<number>();
  private borrowedVane=false;
  private resetBorrowedLight() {
    if(this.borrowedVane) this.answerVane(0);
    for(const i of this.borrowedPanes) this.warmPane(i,0);
  }
  warmPane(i:number,amount:number) {
    if(amount) this.borrowedPanes.add(i);
    else this.borrowedPanes.delete(i);
    const base=smoothstep(this.windows[i].glow,0,1);
    this.tintWindow(i,base+.56*amount);
    this.windowLight.instanceColor!.needsUpdate=this.panes.instanceColor!.needsUpdate=true;
  }
  answerVane(amount:number) {
    this.borrowedVane=amount!==0;
    this.vaneBrass.color.set(gold).multiplyScalar(1+3.2*amount);
  }
  windowHistory() { return this.windows.flatMap((w,i)=>w.lit ? [i] : []); }
  resumeWindows(ids:number[]) {
    for(const i of ids) if(this.windows[i] && !this.windows[i].lit) {
      this.windows[i].lit=true;
      this.lit++;
    }
  }

  get totalWindows(): number { return this.windows.length; }

  setCompanionVisible(visible:boolean) { this.cat.visible=visible; }

  getEventState(): WorldEventState { return {...this.state}; }

  resumeLandmarks(well:boolean,tree:boolean,vane:boolean) {
    if(well) { this.state.wellRestored=true; this.wellAge=24; }
    if(tree) { this.state.cypressRestored=true; this.treeAge=24; }
    if(vane) { this.state.weathervaneRestored=true; this.windAge=24; }
  }

  restoreWell(): boolean {
    const first=!this.state.wellRestored;
    this.state.wellRestored=true;
    this.wellAge=0;
    return first;
  }

  restoreWeathervane(): boolean {
    const first=!this.state.weathervaneRestored;
    this.state.weathervaneRestored=this.state.glidingUnlocked=true;
    if(first) this.windAge=0;
    else this.vaneSpeed=Math.min(10,this.vaneSpeed+1.8);
    return first;
  }

  restoreCypress(): boolean {
    const first=!this.state.cypressRestored;
    this.state.cypressRestored=true;
    this.treeAge=0;
    this.treeStars.visible=true;
    return first;
  }

  discoverMemory(id:MemoryId) {
    const first=this.memories.touch(id);
    if(id==='cobalt') this.shadowAge=0;
    if(id==='paper_house' && this.houseWindow) this.houseWindow.afterglow=10;
    return first;
  }

  get windStrength() { return this.wind; }

  private awaken(time:number) {
    this.wakeTime=time;
    const r=smoothstep(time,.3,.85);
    this.state.restorationProgress=r;
    this.state.vortexRestored=r===1;
    this.wind=smoothstep(time,.85,2.5);
    this.stardust.visible=time>2.5;
    if(time>=.85 && !this.state.weathervaneRestored) {
      this.state.weathervaneRestored=this.state.glidingUnlocked=true;
      // The sky already carries this gust. Bypass the optional belfry replay.
      this.windAge=10;
    }
  }

  // Both skip and the last rendered frame commit exactly the same world state.
  // Finish optional objects silently without replaying their discovery effects.
  finishAwakening() {
    this.awaken(filmCues.end);
    this.state.wellRestored=this.state.cypressRestored=true;
    this.wellAge=this.treeAge=this.windAge=24;
    this.knot.visible=this.wellStars.visible=this.treeStars.visible=false;
    this.guideVisible=false;
    this.skyLife.value=1;
    this.updateWindows(this.spawnPosition,0);
  }

  setVortexGuideVisible(visible:boolean) { this.guideVisible=visible; }

  getNearbyInteraction(playerPos:THREE.Vector3,forward?:THREE.Vector3) {
    return this.interactions.nearby(playerPos,forward);
  }

  get starCentre() { return this.viewpointPosition.clone().add(new V(0,1.65,0)).add(vortex); }

  canRing() { return this.bellAge>2.65; }

  ringBell() {
    if(!this.canRing()) return false;
    this.bellAge=0;
    const complete=this.state.vortexRestored;
    this.steps.dust(this.bellDust,complete ? 38 : 8,complete,true);
    const {x,y,z}=this.bellTowerPosition;
    this.flock.lift(x-3.85,y+7.32,z-2.6,1,0,complete ? 5 : 3);
    this.easterEggs.onBellChime(this.cinematicTime>=0);
    return true;
  }

  // Water is below the deck. Never count a skim across the stone arch.
  skim(p:THREE.Vector3) {
    const {x,y,z}=p;
    if(abs(z-brookZ(x))<brookWidth(x) && y>=brookLevel(x)-.2 && y<brookLevel(x)+1.27) return 'water';
    for(const roof of this.roofs) {
      if(y<roof.y || y>roof.y+roof.rise+1.42 || abs(x-roof.x)>8) continue;
      const gap=y-roofHeight(roof,x,z);
      if(gap>=0 && gap<1.42) return 'tile';
    }
  }

  watchStar(position?:THREE.Vector3) { this.watchedStar=position; }

  // Only an already-lit, visible window within earshot answers a tap.
  // The reply is temporary and never increments the discovery counter.
  tapWindow(ray:THREE.Ray) {
    let nearest=16,hit=-1;
    const {origin:o,direction:d}=ray;
    for(let i=0;i<this.windows.length;i++) {
      const w=this.windows[i];
      if(w.tall || w.glow<.52 || o.distanceToSquared(w.pos)>17**2) continue;
      const x=sin(w.yaw),z=cos(w.yaw);
      const dot=x*d.x+z*d.z;
      if(dot>-.18) continue;
      const t=((w.pos.x-o.x)*x+(w.pos.z-o.z)*z)/dot;
      if(t<.1 || t>=nearest) continue;
      const q=ray.at(t,this.tmp).sub(w.pos),pad=.12+t*.011,scale=w.scale ?? 1;
      if(abs(q.y)>.48*scale+pad || abs(q.x*z-q.z*x)>.34*scale+pad) continue;
      if(!this.solids.sweepClear(o,ray.at(Math.max(0,t-.36),this.tmp),.015)) continue;
      hit=i;
      nearest=t;
    }
    if(hit<0) return false;
    this.panes.material.uniforms.uVisitor.value.set(hit,0);
    this.answerStreet(this.windows[hit]);
    return true;
  }

  tapNight(ray:THREE.Ray) {
    if(ray.direction.y<=0 || !this.solids.sweepClear(ray.origin,ray.at(105,this.tmp),.025)) return;
    const note=this.life.tap(ray);
    if(note==='moon') {
      const p=this.bellTowerPosition;
      this.flock.lift(p.x-3.85,p.y+7.32,p.z-2.6,1,0,6);
    }
    return note;
  }

  starContact(from:THREE.Vector3,p:THREE.Vector3,commit:boolean) {
    const {x,y,z}=p;
    if(this.petTime<0 && this.pounce>=1 && distanceXZ(p,this.cat.position)<1.34 &&
        abs(y-this.cat.position.y-.62)<.96) {
      if(commit) {
        this.catSpark.copy(p);
        this.pounce=0;
        if(this.catMood==='sleep') {this.catMood='stretch';this.catAge=.49;}
      }
      return 'cat';
    }
    if(this.life.hitLamp(p,commit)) return 'lamp';
    // Include the elevated bell behind the front lip. The tower's solid box
    // extends across the open belfry, including its east and west arches.
    if(this.canRing() && (p.distanceToSquared(this.bellDust)<1.65**2 ||
        p.distanceToSquared(this.bellCenter)<1.79**2)) return 'bell';
    if(abs(z-brookZ(x))<brookWidth(x)-.22 && y<=brookLevel(x)+.13) return 'water';
    if(y<=this.terrainHeight(x,z)+.13) return this.inMeadow(x,z) ? 'meadow' : 'land';
    if(!this.solids.sweepClear(from,p,.125)){
      let closest:WindowPane|undefined,d=1.58**2;
      for(const pane of this.windows) {
        const gap=pane.pos.distanceToSquared(p);
        if(gap<d) { d=gap;closest=pane; }
      }
      if(closest) {
        if(commit) {
          this.panes.material.uniforms.uVisitor.value.set(this.windows.indexOf(closest),0);
          if(this.wakeTime<0) this.starWindow=closest;
        }
        return 'window';
      }
      return 'wall';
    }
  }

  private readonly starFoot=new V();
  paintStar(p:THREE.Vector3,impact=false) {
    // Project onto the layer beneath the light, preserving the distinction
    // between passing over the arch and skipping underneath it.
    const foot=this.starFoot.set(p.x,this.getWalkHeight(p.x,p.z,p.y),p.z);
    const tile=this.roofs.some(r=>abs(roofHeight(r,foot.x,foot.z)-foot.y)<.2);
    this.lifeTrail.paintStar(foot,tile ? 'tile' : this.groundMaterial(foot),impact);
  }

  starImpact(p:THREE.Vector3,water=false) { this.steps.starImpact(p,water); }

  chimeWave() {
    if(!this.ringBell()) return false;
    this.panes.material.uniforms.uBellWave.value.set(this.bellDust.x,this.bellDust.y,this.bellDust.z,0);
    this.atlas.pulse(this.bellDust,28);
    return true;
  }

  private updateBell(dt:number) {
    const {uVisitor,uBellWave}=this.panes.material.uniforms;
    if(uVisitor.value.y<4) uVisitor.value.y+=dt;
    const front=uBellWave.value;
    if(front.w>=0) front.w=front.w>36 || this.cinematicTime>=0 ? -1 : front.w+dt*10;
    if(this.bellAge>=8) return;
    const t=this.bellAge=Math.min(8,this.bellAge+dt);
    const wave=sin(t*5.84)*exp(-t*.83)*(1-smoothstep(t,6,8));
    this.bellPivot.rotation.z=wave*(this.state.vortexRestored ? .25 : .15);
    this.cord.rotation.z=-wave*.032;
    this.cord.scale.y=1+.066*sin(Math.PI*clamp(t/.51,0,1));
  }

  filmFrame(camera:THREE.PerspectiveCamera,shot?:FilmFrame) {
    if(shot) this.awaken(shot.time);
    this.filmCompanion(shot?.time ?? -1);
    this.registration=shot?.registration ?? 0;
    this.reliefRegistration.value=this.registration;
    this.filmRidges.visible=!!shot;
    this.province.visible=!shot;
    this.easterEggs.group.visible=!shot;
    this.provinceLight.value=shot?0:1;
    const gate=paintingGate(camera.aspect);
    for(const m of this.materials) {
      if(m.uniforms.uGate) m.uniforms.uGate.value.set(gate.width,gate.height);
      if(m.uniforms.uRegister) m.uniforms.uRegister.value=this.registration;
      if(m.uniforms.uCinema) m.uniforms.uCinema.value=shot ? smoothstep(shot.time,0,1.5) : 0;
    }
    if(shot && shot.time>=filmCues.rail) {
      // As the colours take over, let the living cypress reach its painted
      // outline. Derive its tip from the ray through (228,45) on the 1152×864
      // canvas. Only its visual group participates, never the world landmark.
      const eye=camera.position, tip=this.filmTip;
      tip.set((2*228/1152-1)*gate.width,(1-2*45/864)*gate.height,.1).unproject(camera).sub(eye);
      tip.multiplyScalar((this.cypressPosition.z+.74*cos(11)-eye.z)/tip.z).add(eye);
    }
    if(!shot) {
      this.tree.position.copy(this.cypressPosition);
      this.tree.scale.set(1,1,1);
    }
  }


  private readonly plumes:{time:number;life:number}[]=[];
  private updateSmoke(dt:number,player?:THREE.Vector3) {
    const mesh=this.smoke;
    this.chimneys.forEach((c,i)=>{
      const plume=this.plumes[i]??={time:i*.734,life:0};
      const near=player ? 1-smoothstep(distanceXZ(player,c),3,11) : 0;
      const heat=Math.max(this.wind,near,this.lifeTrail.lifeAt(c));
      plume.life=damp(plume.life,heat,heat>plume.life ? 2.4 : .36,dt);
      const life=plume.life;
      // Slow convection continues above a banked fire. Integrate locally so
      // each chimney responds to a visitor without a jump in plume phase.
      const clock=plume.time+=dt*(.46+.72*life);
      const height=(3.61+.65*cos(i*2.39))*(.72+.41*life);
      const width=.89+.17*sin(i*1.73);
      for(let j=0;j<plumeDabs;j++) {
        const t=((j+.4)/plumeDabs+clock*(.194+.018*sin(i)))%1;
        const curl=11*t+i*1.734-clock*1.46;
        const billow=sin(curl)+.38*sin(1.91*curl-.75*clock);
        const size=(.212+t*(.93+.22*billow))*width;
        const breeze=.36+2.18*life;
        const drift=breeze*t*t+.54*t*billow;
        const density=(.225+.107*life)*smoothstep(t,0,.064)*(1-smoothstep(t,.21,1));
        const e=this.dummy.matrix.elements;
        this.dummy.matrix.makeTranslation(c.x+drift,c.y+height*t,c.z+.27*t*cos(curl)+.44*life*t*t);
        e[0]=size; e[1]=size*(1.69-.49*t); e[2]=density; e[3]=life;
        e[4]=t; e[5]=clock; e[6]=i*1.734;
        e[8]=2*breeze*t+.54*billow+5.94*t*cos(curl);
        e[9]=height; e[10]=-.27*t*11*sin(curl)+.88*life*t;
        mesh.setMatrixAt(i*plumeDabs+j,this.dummy.matrix);
      }
    });
    mesh.instanceMatrix.needsUpdate=true;
  }

  // Tiny reflected flecks carry the gesture from the moving fingertip to
  // the water, the bark, the window shadow or the first curl of night air.
  traceTouch(hand?:THREE.Vector3,id='',time=0) {
    const brush=this.touchLight;
    brush.visible=!!hand && time>.14 && time<.63;
    if(!hand || !brush.visible) return;
    const end=this.contactPoint;
    if(id==='well') end.copy(this.wellPosition).y+=.76;
    else if(id==='cypress') {
      end.lerpVectors(hand,this.cypressPosition,.37);
      end.y=hand.y+.22;
    } else if(isMemoryId(id)) {
      end.copy(this.memories.target(id));
    } else {
      end.copy(hand);
      end.y+=1.8;
    }
    const front=smoothstep(time,.14,.36), fade=1-smoothstep(time,.36,.63);
    for(let i=0;i<brush.count;i++) {
      const t=1-i/(brush.count-1), u=front*t;
      const arc=sin(u*Math.PI), a=i*2.41-time*14;
      const pos=this.tmp.lerpVectors(hand,end,u);
      pos.y+=arc*(.31+.056*sin(a));
      pos.x+=arc*.074*cos(a);
      pos.z+=arc*.067*sin(a);
      const r=(i===0 ? .127 : .036+.032*cos(i*2)**2)*front*fade;
      brush.setMatrixAt(i,this.dummy.matrix.makeScale(r,r*.68,1).setPosition(pos));
    }
    brush.instanceMatrix.needsUpdate=true;
  }

  readonly keepsake={value:-1};
  private tintWindow(i:number, glow:number) {
    const dusk=(i*37)%100<8 ? .135 : 0;
    const level=dusk+(1-dusk)*glow;
    this.palette.window(i,level);
    this.panes.setColorAt(i,this.color.setScalar(level));
    this.windowLight.setColorAt(i,this.color.set(i%2 ? '#ffa333' : '#ffd168').multiplyScalar(level*(.71+.62*glow)));
  }

  // Only borrow light that is already showing. Keep the original fade clock,
  // including when the last light goes out before the reply reaches it.
  private answerStreet(source:WindowPane) {
    this.windows.forEach((pane,i)=>{
      if(pane===source || pane.tall || pane.glow<=0 || this.echoes.has(i)) return;
      const d=source.pos.distanceTo(pane.pos);
      if(d<16) this.echoes.set(i,{age:-d*.066,weight:.74*(1-smoothstep(d,3,16))});
    });
  }
  private echoStreet(dt:number) {
    for(const [i,echo] of this.echoes) {
      const age=echo.age+=dt;
      if(age<0) continue;
      const swell=smoothstep(age,0,.22)*(1-smoothstep(age,.22,1.08));
      this.warmPane(i,swell*echo.weight*this.windows[i].glow);
      if(age>=1.08) this.echoes.delete(i);
    }
  }

  private updateWindows(player: THREE.Vector3,dt: number) {
    const before=this.lit;
    if(this.wakeTime<0) {
      if(this.starWindow) this.starWindow.afterglow=10;
      if(this.starWindow && !this.starWindow.lit) {
        this.starWindow.lit=true;
        this.answerStreet(this.starWindow);
        this.lit++;
      }
      this.starWindow=undefined;
      this.nextWindow=Math.max(0,this.nextWindow-dt);
      if(this.nextWindow===0) {
        let nearest:WindowPane|undefined, best=12.25;
        for(const pane of this.windows) {
          if(pane.lit) continue;
          const d=player.distanceToSquared(pane.pos);
          if(d<=best) { nearest=pane; best=d; }
        }
        if(nearest) {
          nearest.lit=true;
          this.answerStreet(nearest);
          this.lit++;
          this.nextWindow=.14;
        }
      }
    }
    let changed=false;
    this.windows.forEach((win,i)=>{
      if(this.wakeTime>=0 && win.glow===1) return;
      // Story light never writes the discovery bit, even on a skipped frame.
      if(this.wakeTime<0) {
        const near=win.lit && player.distanceToSquared(win.pos)<17;
        win.afterglow=near ? 10 : Math.max(0,(win.afterglow??0)-dt);
      }
      const personal=this.wakeTime<0 ? Math.min(win.glow+dt*1.75,smoothstep(win.afterglow??0,0,6)) : win.glow;
      const automatic=(this.wakeTime-win.arrival)/.33;
      const glow=Math.min(1,Math.max(personal,automatic));
      if(glow===win.glow) return;
      changed=true;
      win.glow=glow;
      this.tintWindow(i,smoothstep(glow,0,1));
    });
    if (changed) {
      this.windowLight.visible=true;
      this.windowLight.instanceColor!.needsUpdate=this.panes.instanceColor!.needsUpdate=true;
    }
    return this.lit-before;
  }

  private updateRoofs(player: THREE.Vector3,dt: number,grounded:boolean) {
    const index=grounded ? this.roofs.findIndex(r=>player.y > r.y - 0.55 && player.y < r.y+r.rise+.55 &&
      abs(roofHeight(r,player.x,player.z)-player.y)<.55) : -1;
    const triggered=index>=0 && index!==this.lastRoof;
    if (triggered) {
      const r=this.roofs[index],ridge=r.saltbox ? -.3*r.halfDepth : 0;
      this.flock.lift(r.x+ridge*r.s,r.y+r.rise,r.z+ridge*r.c,r.c,r.s,3+index%3);
      this.burstAge=0;
      this.burst.position.copy(player);
      this.burst.position.y=Math.max(player.y,roofHeight(this.roofs[index],player.x,player.z))+.15;
    }
    this.lastRoof=index;
    this.burstAge+=dt;
    this.burst.visible=this.burstAge<1.66;
    if (this.burst.visible) {
      this.burst.position.y+=dt*1.6;
      this.burst.rotation.y+=dt*.69;
      this.burst.scale.setScalar(.42+this.burstAge*.89);
      (this.burst.children[0] as Brush).material.uniforms.uOpacity.value=1-smoothstep(this.burstAge,.58,1.66);
    }
    return triggered;
  }

  private poseCat(time:number,awake:number,stretch:number,pace:number,pitch=0,air=0,distSq=0,interacting=false) {
    const sleep=1-awake,breath=sin(time*2.26);
    const foot=this.catStride*5.16, bounce=.028*abs(sin(foot))*pace;
    this.catHead.position.set(-.052*sleep,.679-.365*sleep-.24*stretch+.011*breath+bounce*.62,
      .32-.033*sleep+.145*stretch);
    this.catHead.rotation.x=-.084-pitch+.35*sleep+.187*stretch+.039*sin(time*3.2);
    this.catHead.rotation.z=-.31*sleep+.044*sin(time*2)+.03*pace*sin(foot);
    const phase=(time+.27*sin(time*.67))%4.53;
    const blink=smoothstep(abs(phase-1.18),.016,.133)*smoothstep(abs(phase-4.19),.008,.104);
    const nuzzle=smoothstep(this.petTime,.57,.86)*(1-smoothstep(this.petTime,1.86,2.15));
    const rub=sin(8*this.petTime)*nuzzle;

    this.catHead.position.x+=.044*rub;
    this.catHead.position.y+=.034*nuzzle+.015*rub;
    this.catHead.rotation.z+=.18*rub;
    this.catHead.rotation.x-=.21*nuzzle;
    const aperture=awake*blink*(1-.78*stretch)*(1-nuzzle);
    this.kitten.pose(time+.18*rub,awake,stretch,pace,foot,aperture,nuzzle+this.joy,air,distSq,interacting);
  }

  private updatePaws(dt:number,travel:number) {
    const before=this.catStride;
    this.catStride+=travel;
    if(Math.floor(before/.61)!==Math.floor(this.catStride/.61)) {
      const mark=this.pawMarks[this.pawIndex++%this.pawMarks.length];
      mark.p.copy(this.cat.position);
      mark.p.x+=.106*(this.pawIndex%2 ? 1 : -1);
      mark.p.y+=.029;
      mark.age=0;
    }
    const lights=this.pawLight;
    lights.count=0;
    for(const mark of this.pawMarks) {
      if(mark.age>=1) continue;
      mark.age=Math.min(1,mark.age+dt*1.81);
      lights.setMatrixAt(lights.count,this.dummy.matrix.identity().setPosition(mark.p));
      lights.setColorAt(lights.count++,this.color.setRGB(mark.age,1,1));
    }
    if(lights.count) lights.instanceMatrix.needsUpdate=lights.instanceColor!.needsUpdate=true;
  }

  private separateCat(player:THREE.Vector3) {
    const p=this.cat.position;
    if(distanceXZ(player,p)>=1.6) return;
    // Prefer the shortest free retreat along the lane. At a wall, search
    // symmetric tangents before broadening the radius, never across the well.
    const angle=Math.atan2(p.z-player.z,p.x-player.x);
    for(let i=0;i<96;i++) {
      const a=angle+(i%2 ? 1 : -1)*Math.ceil((i%32)/2)*TAU/32;
      const reach=1.624+Math.floor(i/32)*.33;
      const probe=this.catStep.set(player.x+reach*cos(a),0,player.z+reach*sin(a));
      probe.y=this.getGroundHeight(probe.x,probe.z);
      if(!this.solids.resolve(probe,catRadius,.89) || distanceXZ(probe,player)<1.60) continue;
      const length=distanceXZ(probe,p);
      if(length>.41) {
        this.catGoal.subVectors(probe,p).normalize();
        this.tmp.copy(p).y+=.29;
        if(this.solids.cameraLimit(this.tmp,this.catGoal,length)<length-.01) continue;
      }
      p.copy(probe);
      return;
    }
    // The route endpoints are separated by 14 m and both are unobstructed.
    p.copy(distanceXZ(player,this.catHome)>1.6 ? this.catHome : this.at(2.21,-16.92));
  }

  // The film borrows the companion for a single shot. Put it back without
  // changing its quest state, bell counter or the traveller's discoveries.
  filmCompanion(t:number) {
    if(t>=0 && this.cinematicTime<0) {
      this.catBookmark.copy(this.cat.position);
      this.catBookmarkYaw=this.cat.rotation.y;
    } else if(t<0 && this.cinematicTime>=0) {
      this.cat.position.copy(this.catBookmark);
      this.cat.rotation.y=this.catBookmarkYaw;
      this.catHead.rotation.y=0;
    }
    this.cinematicTime=t;
  }

  canPet() { return this.pounce>=.82 && this.petTime<0 && this.cat.visible && this.cinematicTime<0 && this.joy<.91; }

  petContact(target:THREE.Vector3,time:number) {
    const sweep=.058*cos(time*8);
    return this.catHead.localToWorld(target.set(0,.168-2.8*sweep*sweep,sweep+.008));
  }

  beginPet(player:THREE.Vector3) {
    const cat=this.cat.position,d=distanceXZ(player,cat);
    if(!this.canPet() || d>2.6 || d<.95) return false;
    this.petStart.copy(cat);
    this.petEnd.copy(player).lerp(cat,.95/d);
    this.petEnd.y=this.getGroundHeight(this.petEnd.x,this.petEnd.z);
    this.petTime=0;
    return true;
  }

  // The approach and retreat share one clock with the traveller. Restore the
  // old waypoint on interruption as well as on a normal release.
  petPose(age:number) {
    if(this.petTime<0) return;
    if(age<0) {
      this.cat.position.copy(this.petStart);
      this.petTime=-1;
      return;
    }
    const t=smoothstep(age,.04,.68)*(1-smoothstep(age,1.96,2.55));
    const p=this.cat.position.lerpVectors(this.petStart,this.petEnd,t);
    p.y=this.getGroundHeight(p.x,p.z);
    if(this.petTime<.79 && age>=.79) this.steps.dust(p,17,true);
    this.petTime=age;
    if(age>=2.55) {
      this.petTime=-1;
      this.joy=1;
      this.catAge=Math.max(1.52,this.catAge);
      if(this.catMood!=='perch') this.catMood='lead';
    }
  }

  private updateCat(player:THREE.Vector3,dt:number,elapsed:number) {
    this.catBell=false;
    const p=this.cat.position;
    if(this.cinematicTime>=0) {
      const t=this.cinematicTime;
      p.copy(this.catHome);
      const glance=smoothstep(t,3.64,4.57);
      this.cat.rotation.y=2.38-1.26*glance;
      this.catHead.rotation.y=-1.33*glance;
      this.poseCat(elapsed,1,0,0,.22*glance,0,0,true);
      this.pawLight.count=0;
      return false;
    }
    const dist=distanceXZ(player,p);
    const woke=this.catMood==='sleep' && dist<3.65 && abs(player.y-p.y)<2.65;
    if(woke) {
      this.catMood='stretch';
      this.catAge=0;
    }
    const beforeX=p.x,beforeZ=p.z;
    if(this.catAge>=0) this.catAge+=dt;
    this.joy=Math.max(0,this.joy-dt*.29);
    if(this.petTime>=0) {
      const delta=Math.atan2(player.x-p.x,player.z-p.z)-this.cat.rotation.y;
      this.cat.rotation.y+=Math.atan2(sin(delta),cos(delta))*(1-exp(-10*dt));
      this.catHead.rotation.y=damp(this.catHead.rotation.y,0,9,dt);
      const walk=sin(Math.PI*clamp((this.petTime-.04)/.64,0,1))-
        sin(Math.PI*clamp((this.petTime-1.96)/.59,0,1));
      this.catStride+=walk*dt*2.1;
      this.poseCat(elapsed,smoothstep(this.catAge,.02,.46),0,abs(walk)*.79,0,0,0,true);
      this.updatePaws(dt,0);
      return woke;
    }
    if(this.pounce<1) {
      const t=this.pounce=Math.min(1,this.pounce+dt),arc=sin(Math.PI*clamp((t-.1)/.58,0,1));
      const angle=Math.atan2(this.catSpark.x-p.x,this.catSpark.z-p.z)-this.cat.rotation.y;
      this.cat.rotation.y+=Math.atan2(sin(angle),cos(angle))*(1-exp(-11*dt));
      const step=this.catStep.copy(p);
      const slide=Math.min(1,dt*5*arc);
      step.x+=(this.catSpark.x-step.x)*slide;step.z+=(this.catSpark.z-step.z)*slide;
      if(this.solids.resolve(step,catRadius,.89) && distanceXZ(step,p)<.43) p.copy(step);
      this.separateCat(player);
      p.y=this.getGroundHeight(p.x,p.z)+.35*arc;
      this.poseCat(elapsed,1,.48*arc,.81*arc,0,.35*arc,0,true);
      this.updatePaws(dt,0);
      return woke;
    }
    if(this.catMood==='stretch' && this.catAge>=1.45) this.catMood='lead';
    if(this.catMood==='lead' && dist>7) this.catMood='wait';
    if(this.catMood==='wait' && dist<5.88) this.catMood='lead';
    this.courtyardPause=Math.max(0,this.courtyardPause-dt);
    if(this.catMood==='lead' && !this.courtyardPause) {
      while(this.alleyIndex<alley.length && p.z<=alley[this.alleyIndex][1]+.25) {
        this.alleyIndex++;
        if(this.memories.nearby(p)?.id==='windmill') this.courtyardPause=4;
      }
      if(this.alleyIndex===alley.length) this.catMood='perch';
      else {
        const [x,z]=alley[this.alleyIndex];
        const goal=this.catGoal.set(x+.11*sin(this.catAge*2.2),p.y,z);
        const target=distanceXZ(goal,p);
        const speed=(3.46+.84*this.joy+4.78*(1-smoothstep(dist,1.66,3.9)))*smoothstep(this.catAge,1.42,1.84);
        const amount=Math.min(speed*dt,target);
        const n=Math.max(1,Math.ceil(amount/.116));
        const sx=(goal.x-p.x)*amount/Math.max(.001,target)/n;
        const sz=(goal.z-p.z)*amount/Math.max(.001,target)/n;
        for(let i=0;i<n;i++) {
          const step=this.catStep.copy(p);
          step.x+=sx;
          step.z+=sz;
          if(!this.solids.resolve(step,catRadius,.89)) break;
          p.copy(step);
        }
      }
    }
    this.separateCat(player);
    p.y=this.getGroundHeight(p.x,p.z);
    const travel=hypot(p.x-beforeX,p.z-beforeZ);
    const pace=clamp(travel/Math.max(.001,dt*2.8),0,1);
    const star=this.watchedStar;
    const watchingStar=star && p.distanceToSquared(star)<6.5**2 && this.catMood!=='sleep';
    const focus=watchingStar ? star : this.courtyardPause>0 ? this.memories.target('windmill') : player;
    const look=Math.atan2(focus.x-p.x,focus.z-p.z);
    const facing=pace>.06 ? Math.atan2(p.x-beforeX,p.z-beforeZ) : look;
    const watching=this.catMood==='wait' || this.catMood==='perch' || this.courtyardPause>0;
    const delta=facing-this.cat.rotation.y;
    const rotate=watching ? 2.42 : this.catMood==='stretch' ? 1.45 : 7.6;
    const awake=smoothstep(this.catAge,.05,.57);
    this.cat.rotation.y+=Math.atan2(sin(delta),cos(delta))*(1-exp(-rotate*dt))*awake;
    const turn=look-this.cat.rotation.y;
    const head=this.catMood==='lead' && !watchingStar ? .087*sin(this.catAge*3.2) : clamp(Math.atan2(sin(turn),cos(turn)),-1.17,1.17);
    this.catHead.rotation.y=damp(this.catHead.rotation.y,awake*head-.82*(1-awake),9,dt);
    const stretch=smoothstep(this.catAge,.25,.77)*(1-smoothstep(this.catAge,.87,1.39));
    const pitch=watchingStar ? clamp(Math.atan2(focus.y-p.y-.57,distanceXZ(focus,p)),-.32,.57)*awake : 0;
    this.poseCat(elapsed,awake,stretch,pace,pitch,0,dist*dist,false);
    this.updatePaws(dt,travel);
    if(this.catStride>=this.bellAt) {
      this.catBell=dist<7 && awake>.95;
      this.bellAt=this.catStride+6.4+sin(elapsed);
    }
    return woke;
  }

  private orbitTime=0;
  private skyPulse=0;

  update(dt: number,elapsed: number,playerPos: THREE.Vector3,playerSpeed: number,travellerVisible=true,
    grounded=true,landing=0,showMarkers=false,gliding=false,blocked?:boolean) {
    this.resetBorrowedLight();
    const order=this.pigments.order;
    this.lifeTrail.palette.set(+order.includes('bridge'),+order.includes('wheat'),+order.includes('tower'));
    const roots=this.lifeTrail.roots;
    roots.length=0;
    for(const id of memoryIds) if(this.memories.discovered(id)) roots.push(this.memories.target(id));
    const echoes=roots.length/memoryIds.length;
    for(const id of order) roots.push(this.pigments.sites[id]);
    if(this.state.wellRestored) roots.push(this.wellPosition);
    if(this.state.cypressRestored) roots.push(this.cypressPosition);
    if(this.state.weathervaneRestored) roots.push(this.bellTowerPosition);
    const below=gliding && travellerVisible ? this.getWalkHeight(playerPos.x,playerPos.z,playerPos.y) : -Infinity;
    this.lifeTrail.update(dt,playerPos,grounded && travellerVisible,this.groundMaterial(playerPos),
      order.length,this.state.restorationProgress,playerPos.y-below<=5.2 ? below : undefined);

    this.brookClock+=dt*(.012+.44*smoothstep(this.wakeTime,2.65,3.19));
    this.updateSmoke(dt,playerPos);
    if(this.windAge>=0) {
      const release=smoothstep(this.windAge,0,.65);
      this.knot.scale.setScalar(Math.max(.001,1-release));
      this.knot.visible=release<1;
    }
    const closeTree=distanceXZ(playerPos,this.cypressPosition)<4.17;
    const cypressTouched=closeTree && !this.hasTouchedTree;
    if (cypressTouched) this.hasTouchedTree=true;
    this.memories.update(dt,elapsed);
    this.shadowAge+=dt;
    this.shadowStars.visible=this.shadowAge<3.4;
    if (this.shadowStars.visible) {
      const t=this.shadowAge/3.4;
      const p=this.shadowStars.position.copy(this.asylumShadowPosition);
      p.y+=.44+t*1.25;
      p.z-=.68*t;
      this.shadowStars.rotation.y=.64*t;
      const shimmer=.43+.12*sin(elapsed*8);
      (this.shadowStars.children[0] as Brush).material.uniforms.uOpacity.value=
        shimmer*smoothstep(t,0,.13)*(1-smoothstep(t,.37,1));
    }
    this.treeSway=damp(this.treeSway,this.lifeTrail.lifeAt(this.cypressPosition),3.7,dt);
    const paint=this.registration;
    this.tree.rotation.z=.028*this.treeSway*sin(elapsed*1.67)*(1-paint);
    this.tree.scale.y=THREE.MathUtils.lerp(1+.012*this.treeSway*sin(elapsed*1.27),
      (this.filmTip.y-this.cypressPosition.y)/20.09,paint);
    // Keep the base broad as the distant lens pulls the ground away.
    this.tree.scale.x=1+paint*.72;
    this.tree.position.x=THREE.MathUtils.lerp(this.cypressPosition.x,this.filmTip.x-(1.1*sin(9)+1.32)*this.tree.scale.x,paint);
    if (this.treeAge>=0) {
      this.treeAge+=dt;
      const t=clamp(this.treeAge/4.22,0,1);
      const p=this.treeStars.position.copy(this.cypressPosition);
      const radius=3.38-2.92*t+.51*sin(Math.PI*t),angle=t*TAU*2.78;
      p.y+=.65+t*20;
      p.x+=radius*sin(angle)+t*(1.1*sin(t*9)+1.32);
      p.z+=radius*cos(angle)+.69*t*cos(t*11);
      this.treeStars.rotation.y=elapsed*3;
      this.treeStars.scale.setScalar(.64+.65*smoothstep(t,.88,1));
      (this.treeStars.children[0] as Brush).material.uniforms.uOpacity.value=1-smoothstep(this.treeAge,4.23,5.72);
      this.treeStars.visible=this.treeAge<5.72;
    }
    if (this.wellAge>=0) {
      this.wellAge+=dt;
      const t=clamp((this.wellAge-.48)/5.45,0,1),angle=t*TAU*4;
      const p=this.wellStars.position.copy(this.wellPosition);
      const r=(.43+.26*sin(8*t)+.97*t)*smoothstep(t,0,.1);
      p.x+=r*cos(angle)-5*t*t;
      p.y+=1.04+22*t*t+t*5;
      p.z+=r*sin(angle)-7*t*t;
      this.wellStars.scale.setScalar(1-.61*smoothstep(t,0,.22)+.54*t);
      (this.wellStars.children[0] as Brush).material.uniforms.uOpacity.value=1-smoothstep(t,.82,1);
      this.wellStars.visible=t<1;
    }
    this.wellStars.rotation.y=elapsed*(this.state.wellRestored ? 3.26 : .21);
    this.water.uniforms.uEmissiveStrength.value=.25+.16*sin(elapsed*2.7)+.61*smoothstep(this.wellAge,0,1.31);
    this.relief.update(elapsed,this.treeAge);
    const front=this.updateFlows(dt);
    this.guide.update(dt,playerPos);
    this.pigments.draw(dt,elapsed,playerPos);
    this.trail.lerp(this.tmp.subVectors(this.previous,playerPos).multiplyScalar(.39/Math.max(.001,dt)),
      1-exp(-dt*9)).clampLength(0,3.66);
    this.steps.step(dt,playerPos,this.previous,playerSpeed,this.groundMaterial(playerPos)==='water',
      grounded && this.cinematicTime<0,landing);
    this.previous.copy(playerPos);
    // Integrate angular velocity. Multiplying absolute play time by progress would
    // make the sky spin faster for players who spent longer exploring.
    const moving=travellerVisible ? smoothstep(playerSpeed,.25,4.6) : 0;
    const signal=Math.max(moving,this.lifeTrail.light.w,this.lifeTrail.hand.w);
    this.skyPulse=damp(this.skyPulse,signal,signal>this.skyPulse ? 3.1 : .47,dt);
    const energy=.48*this.skyPulse+.31*echoes+.13*order.length/3;
    this.skyLife.value=damp(this.skyLife.value,Math.max(energy,this.state.restorationProgress),3.8,dt);
    const flow=THREE.MathUtils.lerp(.027+energy,1.22,this.state.restorationProgress);
    const surge=this.cinematicTime>=0 ? 1+2.4*(1-smoothstep(this.cinematicTime,.13,2.74)) : 1;
    const t=this.keepsake.value;
    const rush=1+1.68*smoothstep(t,3.4,6.78)*(1-smoothstep(t,6.78,8.87));
    this.orbitTime+=dt*flow*surge*rush*(1-this.registration);
    const catWoke=this.updateCat(playerPos,dt,elapsed);
    this.updateBell(dt);
    const roofStardustTriggered=this.updateRoofs(playerPos,dt,grounded && this.cinematicTime<0);
    this.flock.update(dt);
    this.interactions.update(playerPos,elapsed,showMarkers && travellerVisible);
    this.easterEggs.update(dt,elapsed,playerPos,travellerVisible,grounded,this.cinematicTime>=0,blocked);
    for (const m of this.materials) {
      const u=m.uniforms;
      if (u.uOrbitTime) u.uOrbitTime.value=this.orbitTime;
      if (u.uWindFront) u.uWindFront.value=front;
      if (u.uGuide) u.uGuide.value=this.guideVisible ? smoothstep(this.treeAge,1.95,4.25) : 0;
      if(u.uWake) u.uWake.value=this.wakeTime;
      if(u.uSkyPulse) u.uSkyPulse.value=this.skyPulse;
      if(u.uMorning) u.uMorning.value=this.memories.morningLight*(1-this.registration);
      if(u.uBrookClock) u.uBrookClock.value=this.brookClock;
      u.uTime.value=elapsed;
      u.uRestoration.value=this.state.restorationProgress;
      if (u.uFootlight) {
        u.uFootlight.value.copy(playerPos);
        if(!travellerVisible || (this.cinematicTime>=0 && this.cinematicTime<2.3)) u.uFootlight.value.y=-100;
      }
      if(u.uKitten) {
        const p=this.cat.position;
        if(u.uPaws) u.uPaws.value=this.kitten.contacts;
        u.uKitten.value.set(p.x,this.cat.visible ? p.y : -100,p.z,this.cat.rotation.y);
      }
      if (u.uWalker) {
        u.uWalker.value.copy(playerPos);
        u.uWindStrength.value=this.wind;
      }
      if (u.uPlayerPos) {
        u.uPlayerPos.value.copy(playerPos);
        u.uPlayerSpeed.value=playerSpeed;
        u.uWindStrength.value=this.wind;
        u.uTrail.value.copy(this.trail);
      }
    }
    const lampNote=this.life.lights(dt,playerPos,this.cinematicTime<0 && travellerVisible);
    this.palette.lamps(this.lamps,this.wakeTime);
    // The thrown star already sounded on contact. Count its discovery, but
    // don't also play a proximity chord for the very same pane.
    const starLitWindow=!!this.starWindow && !this.starWindow.lit && this.wakeTime<0;
    const newlyLitWindows=this.cinematicTime<0 && this.state.vortexRestored ? 0 : this.updateWindows(playerPos,dt);
    if(this.echoes.size) this.echoStreet(dt);
    return {
      newlyLitWindows,starLitWindow,totalLitWindows:this.lit,totalWindows:this.totalWindows,
      roofStardustTriggered,splash:this.steps.splash,
      catWoke,catBell:this.catBell,cypressTouched,lampNote,
      nearBellTower:distanceXZ(playerPos,this.bellTowerPosition)<5.65,
    };
  }

  private disposed=false;
  dispose(): void {
    if(this.disposed) return;
    this.disposed=true;
    this.group.removeFromParent();
    this.easterEggs?.dispose();
    this.kitten.dispose();
    this.stepSound=undefined;
    const geometry=new Set<THREE.BufferGeometry>();
    const materials=new Set<THREE.Material>(this.materials);
    // Before plant finishes several eager brushes have no parent yet.
    for(const root of [this.atlas.group,this.steps.rings,this.steps.brushes,this.flock.mesh,
        this.pigments.ink.mesh,...this.pigments.tubes,this.lifeTrail.flowers]) {
      if(!root.parent) this.group.add(root);
    }
    materials.add(this.vaneBrass);
    this.group.traverse(obj=>{
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        geometry.add(obj.geometry);
        if(Array.isArray(obj.material)) obj.material.forEach(m=>materials.add(m));
        else materials.add(obj.material);
      }
    });
    geometry.forEach(g=>g.dispose());
    materials.forEach(m=>m.dispose());
    this.memories?.dispose();
    this.lifeTrail.map.dispose();
    this.lifeTrail.previous.value.dispose();
    this.lifeTrail.growth.dispose();
    if(!this.sharedPlate) this.losses.texture.dispose();
    this.palette.dispose();
    this.materials.clear();
    this.group.clear();
  }
}
