import type { BrushStroke } from './Restoration';
import type { GalleryScene } from '../world/GalleryScene';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KeyboardLook } from './ViewInput';
import { MeadowWake } from './MeadowWake';
import { dressPainter } from './Painter';
import { FieldSketch } from './FieldSketch';
import { TravelerPerformance } from './TravelerPerformance';
import { StarMantle } from './StarMantle';
import {starryMantle,type MantleTheme} from '../data/mantle';
import { ClothDye, TravelerCloth } from './TravelerCloth';
import { mantleSoak } from './filmCues';
import { createTravelerMaterial } from '../shaders/travelerShader';
import type { StarryNightWorld } from '../world/StarryNightWorld';
import type { Seat } from '../world/InteractionField';
import type { WorldEventState } from '../types/manifest';

const { clamp, damp, smoothstep } = THREE.MathUtils;
const V = THREE.Vector3;
const { sin, cos, atan2, hypot } = Math;
const bodyRadius=.56;
const arrivalRadius=3.65,orbitRadius=6.2;
// Keep the hem in frame on a close orbit without changing the look angle.
const boomOffset=(radius:number)=>.085+.112*smoothstep(radius,arrivalRadius,orbitRadius);
const jumpWindow=.12, riseGravity=23, fallGravity=32, jumpSpeed=Math.sqrt(2*riseGravity*1.25);
const minPitch=-.43, maxPitch=.95;
const tau=2*Math.PI, bone=.38, sole=.094, hipHeight=.847;
const footX=.11, heel=.068, toe=-.197, strike=-.311, support=.761;
const walkStride=1.56, runStride=tau/1.95; // full speed matches the audio footfalls
const pitchAxis=new V(1,0,0), yawAxis=new V(0,1,0),rollAxis=new V(0,0,1);
const brushOffset=new V(-.201,.625,-.022);
const shortest=(angle:number)=>atan2(sin(angle),cos(angle));

// Exact solution for a piecewise constant target. A short loading interval
// keeps the first planted knee from snapping even on a hard landing.
class PoseSpring {
  value=0;
  private velocity=0;
  private readonly decay:number;
  private readonly frequency:number;

  constructor(private readonly omega:number,damping:number) {
    this.decay=omega*damping;
    this.frequency=omega*Math.sqrt(1-damping*damping);
  }
  reset() {this.value=this.velocity=0;}
  advance(dt:number,target:number) {
    if(dt<=0) return;
    const d=this.value-target,v=this.velocity,a=this.decay,w=this.frequency;
    const envelope=Math.exp(-a*dt),c=cos(w*dt),s=sin(w*dt)/w;
    this.value=target+envelope*(c*d+s*(v+a*d));
    this.velocity=envelope*(c*v-s*(a*v+this.omega*this.omega*d));
  }
  load(dt:number,age:number,delay:number,force:number,base=0) {
    const before=clamp(delay-age,0,dt);
    const end=clamp(delay+.055-age,0,dt);
    this.advance(before,base);
    this.advance(end-before,base+force);
    this.advance(dt-end,base);
  }
}

class Leg {
  readonly hip=new THREE.Group();
  readonly knee=new THREE.Group();
  readonly ankle=new THREE.Group();
  readonly anchor=new V();
  readonly target=new V();
  planted=false;
  phase=0;
  travel=0;
  release=0;
  heading=0;
  readonly trail=new V();
  pitch=0;
  yaw=0;
  roll=0;
  swing=0;
  constructor(readonly side:number) {
    this.reset();
    this.hip.name=side<0 ? 'Hip.L' : 'Hip.R';
    this.knee.name='Knee';
    this.ankle.name='Ankle';
    this.hip.position.set(side*footX,hipHeight,0);
    this.knee.position.y=this.ankle.position.y=-bone;
    this.hip.add(this.knee);
    this.knee.add(this.ankle);
  }
  reset() {
    this.planted=false;
    this.phase=-strike/walkStride+(this.side>0 ? .5 : 0);
    this.travel=this.phase*walkStride;
    this.release=this.side>0 ? support/walkStride : 1;
    this.trail.set(0,0,0);
  }
}

function lathe(profile:number[][],material:THREE.ShaderMaterial,segments=48) {
  return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),segments),material);
}

// Elliptical sections with an offset centre carve the instep, toe box and heel.
function leather(sections:number[][]) {
  const points=sections.map(([y,width])=>new THREE.Vector2(width,y));
  const geometry=new THREE.LatheGeometry(points,28);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++) {
    const [,width,depth,z]=sections[i%sections.length];
    p.setZ(i,z+(width ? p.getZ(i)*depth/width : 0));
  }
  geometry.computeVertexNormals();
  return geometry;
}

export type WalkWorld=Pick<StarryNightWorld,'group'|'spawnPosition'|'viewpointLookTarget'|'getWalkHeight'|
  'getGroundHeight'|'resolveHorizontalCollision'|'constrainCloth'|'maxFootHeight'|'cameraDistance'|'skim'|'updraft'> &
  {atlas:Pick<StarryNightWorld['atlas'],'sample'|'lift'|'boost'>;
    groundMaterial?:(p:THREE.Vector3)=>string;windStrength?:number;
    cornerDirection?:(p:THREE.Vector3,tx:number,tz:number,r:number)=>number;
    soleContact?:(x:number,y:number,z:number,kind:'step'|'launch'|'land',strength:number)=>void} &
  Partial<Pick<StarryNightWorld,'clothContacts'|'inMeadow'|'traceTouch'|'bellTowerPosition'|'spireLift'>>;

export class PlayerController {
  private bound?:WalkWorld;
  private get world() {
    if(!this.bound) throw new Error('No active landscape');
    return this.bound;
  }
  private get village() {
    if(!this.bound || !('petContact' in this.bound)) throw new Error('Village interaction outside Starry Night');
    return this.bound as StarryNightWorld;
  }
  bindWorld(world?:WalkWorld,theme:MantleTheme=starryMantle) {
    if(this.bound!==world) this.resetInput(true);
    this.bound=world;
    if(world) this.dye.select(theme);
    this.dye.amount.value=world && !this.gallery ? 1 : 0;
    this.dye.soak.value=this.dye.amount.value;
  }
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15,.72).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,
      uniforms:{uSlope:{value:new THREE.Vector2()},uOpacity:{value:0}},
      vertexShader:`
        varying vec2 vUv;
        uniform vec2 uSlope;
        void main(){
          vUv=uv;
          vec3 p=position;
          p.y+=dot(p.xz,uSlope);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader:`
        varying vec2 vUv;
        uniform float uOpacity;
        void main(){
          vec2 p=vUv*2.-1.;
          float contact=1.-smoothstep(.18,.97,length(p));
          gl_FragColor=vec4(.002,.006,.019,uOpacity*contact);
        }
      `,
    }));
  private readonly torso = new THREE.Group();
  private readonly dye=new ClothDye();
  private readonly mantle=new StarMantle(this.dye);
  private readonly cloak = createTravelerMaterial('silk');
  private readonly ink = createTravelerMaterial('ink');
  private readonly gold = createTravelerMaterial('gold');
  private readonly legs=[new Leg(-1),new Leg(1)];
  private readonly trousers=createTravelerMaterial('leg');
  private readonly boots=createTravelerMaterial('leather');
  private elbows!: {left:THREE.Group;right:THREE.Group};
  private fitCuffs!:()=>void;
  private eyelids!:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  private hat!:THREE.Group;
  private pack!:THREE.Mesh;
  private spare!:THREE.Mesh;
  private readonly aisleLight={value:new THREE.Vector2()};
  private aisle?:{look:number;gather:number;settle:number};
  private arrivalGaze=0;
  private brushLag=0;
  private fieldSketch!:FieldSketch;
  get sketch() {return this.fieldSketch;}
  private photo=false;
  private normalRadius?:number;
  private closeFocus=0;
  get shoulderOffset() {return smoothstep(this.radius,1.75,3.6);}

  setPhoto(enabled:boolean) {
    if(enabled) this.cancelWalk();
    this.photo=enabled;
    this.sketch.detail=false;
    if(!enabled && this.normalRadius!==undefined) {
      this.targetRadius=this.normalRadius;
      this.normalRadius=undefined;
    }
  }

  sketchView(renderer:THREE.WebGLRenderer,scene:THREE.Scene,view:THREE.PerspectiveCamera) {
    this.sketch.capture(renderer,scene,this.group,this.body,this.gallery ? 'hall' : this.dye.lily.value ? 'garden' : 'night');
    return this.sketch.view(view,this.body);
  }

  private readonly performance=new TravelerPerformance();
  private wade=0;
  private brake=0;
  private bank=0;
  private crosswind=0;
  private readonly compression=new PoseSpring(15,.62);
  private readonly nod=new PoseSpring(15,.62);
  private readonly packSwing=new PoseSpring(10,.55);
  private readonly packPitch=new PoseSpring(10,.55);
  private launchAge=.16;
  private poseVelocity=0;
  private dive=0;
  private pullUp=0;
  private catchAir=0;
  private availability=1;
  private free=1;
  private shoulderL=0;
  private shoulderR=0;
  private readonly leftArm=new THREE.Group();
  private readonly footRotation=new THREE.Quaternion();
  private readonly headdress = new THREE.Group();
  private readonly sleeve = new THREE.Group();
  private readonly coat=lathe([[0,-.21],[.193,-.21],[.182,.12],[.241,.386],[.21,.484],[.096,.553],[0,.562]],this.ink);
  private rest?:{seat:Seat;origin:THREE.Vector3;from:number;time:number;duration:number;leaving:boolean;
    contact?:()=>void};
  private closeUp?:{id:'cat'|'bell';origin:THREE.Vector3;target:THREE.Vector3;from:number;time:number;
    contact?:()=>void};
  private seated=0;
  private crouch=0;
  private lens=0;
  private readonly palm=new V();
  private gesture?:{id:string;time:number;from:number;turn:number;up:boolean;point:THREE.Vector3;low:number;deep:number;contact?:()=>void};
  private reach=0;
  private grace=0;
  private gaze=0;
  private readonly cloth: TravelerCloth;
  private readonly fingertip = new V();
  private readonly fabrics = [this.ink,this.gold,this.cloak,this.mantle.material,this.trousers,this.boots];
  private readonly passage={value:0};
  private readonly exhibit={value:new THREE.Vector2()};
  private readonly presence={value:1};
  inspection=0;
  private pull=0;
  private descending=false;
  private wind = 0;
  private turn = 0;
  private landing = 0;
  private airborne = 0;
  private launchHeld=false;

  private readonly wake=new MeadowWake();
  private readonly candidate = new V();
  private readonly desired = new V();
  private readonly velocity = new V();
  private readonly stick = new THREE.Vector2();
  private readonly keys = new Set<string>();
  private readonly focus = new V();
  private readonly forward = new V();
  private readonly look=new KeyboardLook();
  private gallery?:GalleryScene;
  get viewYaw() { return this.yaw; }
  private yaw = 0;
  private pitch = -.055;
  private crestTime=0;
  get cameraFocusY() {return this.focus.y-this.position.y;}
  private radius = orbitRadius;
  private clearance = orbitRadius;
  private obstructionHold=0;
  private closingRadius=orbitRadius;
  private readonly lastBoom=new V();
  private readonly previewBoom=new V();
  private readonly lastFocus=new V();
  private readonly previewFocus=new V();
  private targetRadius = orbitRadius;
  private zoomVelocity = 0;
  private arrivalLens=false;
  private grounded = true;
  private jumping = false;
  private jumpBuffer=0;
  private coyote=0;
  private climb?:{start:THREE.Vector3;end:THREE.Vector3;time:number};
  private readonly previousStep=new V();
  private stride = -strike/walkStride;
  private gait=0;
  private lean=0;
  private landingAge=1;
  private lead=1;
  private spread = 0;
  // Reversing the command retraces the same continuous opening curve.
  private wingPhase=0;
  private enabled = false;
  speed = 0;
  gliding = false;
  glidedDistance = 0;
  private momentum=0;
  private glideAge=0;
  private launchPace=0;
  private glideY=-1.12;
  private skimDelay=0;
  skimmed?:'tile'|'water';
  flyingInWind=false;
  get airspeed() {
    const filled=smoothstep(this.glideAge,0,.79);
    return this.launchPace+(14+this.momentum-this.launchPace)*filled;
  }
  get verticalSpeed() { return this.velocity.y; }
  get flightLift() { return this.gliding ? smoothstep(this.velocity.y,0,9) : 0; }
  get position() { return this.body.position; }
  get bodyYaw() { return this.body.rotation.y; }
  get wingSpread() { return this.spread; }
  get isGrounded() { return this.grounded; }
  get interacting() { return !!(this.gesture || this.rest || this.closeUp); }
  get resting() { return !!this.rest && !this.rest.leaving; }
  landed=0;

  static async forGallery(camera:THREE.PerspectiveCamera,nextPaint:()=>Promise<void>) {
    const player=new PlayerController(undefined,camera,true);
    for(const _ of player.assemble()) await nextPaint();
    return player;
  }

  constructor(world: WalkWorld|undefined, private camera: THREE.PerspectiveCamera,defer=false) {
    this.group.add(this.body, this.wake, this.shadow);
    this.bindWorld(world);
    this.cloth=new TravelerCloth({
      getWalkHeight:(x,z,y)=>this.gallery || !this.bound ? 0 : this.world.getWalkHeight(x,z,y),
      constrainCloth:p=>{
        if(!this.gallery && this.bound) return this.bound.constrainCloth(p);
        if(!this.pull && !this.aisle) this.gallery?.solids.resolve(p,.08,.12);
        p.y=Math.max(.08,p.y);
      },
    },{
      body:this.body,torso:this.torso,joints:this.legs,velocity:this.velocity,
    });
    if(world) this.position.copy(world.spawnPosition);
    this.dye.bind(this.cloak);
    this.dye.bind(this.gold);
    if(!defer) for(const _ of this.assemble()) { /* synchronous visit */ }
  }

  private *assemble() {
    this.fieldSketch=yield* this.buildTraveler();
    this.body.traverse(o=>{
      if(o instanceof THREE.Mesh) {
        o.castShadow=o.receiveShadow=true;
        o.material.uniforms.uPassage=this.passage;
        o.material.uniforms.uExhibit=this.exhibit;
        o.material.uniforms.uPresence=this.presence;
        o.material.uniforms.uAisle=this.aisleLight;
      }
    });
    this.focus.copy(this.position);
    this.focus.y += 1.42;

    window.addEventListener('blur', this.onBlur);
  }

  private readonly onBlur=()=>this.resetInput();

  dispose() {
    window.removeEventListener('blur',this.onBlur);
    const geometry=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    this.group.traverse(node=>{
      if(node instanceof THREE.Mesh) {
        geometry.add(node.geometry);
        materials.add(node.material);
      }
    });
    geometry.forEach(g=>g.dispose());
    materials.forEach(m=>m.dispose());
    this.sketch.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }

  zoomBy(delta:number) {
    this.sketch.detail=false;
    if(this.photo) this.normalRadius??=this.arrivalLens ? orbitRadius : this.targetRadius;
    this.arrivalLens=false;
    this.targetRadius=clamp(this.targetRadius+delta*(this.photo && this.targetRadius<2 ? .35 : 1),this.photo ? 1.15 : 3.6,10.5);
  }

  turnView(dx:number,dy:number,touch=false) {
    if(!this.enabled) return;
    if(dx || dy) this.cancelWalk();
    const sensitivity=touch ? .0045 : .0026;
    this.rotateView(dx*sensitivity,dy*sensitivity*.86);
  }

  private rotateView(yaw:number,pitch:number) {
    this.sketch.detail=false;
    // Only view input and explicit scene placement set the orbit.
    this.yaw+=yaw;
    this.pitch=clamp(this.pitch+pitch,minPitch,maxPitch);
  }

  private *buildTraveler() {
    this.body.add(this.torso);
    this.torso.position.y=hipHeight;
    const coat=this.coat;
    coat.scale.z=.74;
    const suit=yield* dressPainter(this.torso,this.headdress,this.sleeve,this.leftArm,coat,this.legs,this.mantle.clasp,this.mantle.leftClasp,this.dye);
    yield;
    this.pack=suit.pack;
    this.spare=suit.spare;
    this.hat=suit.hat;
    this.eyelids=suit.eyes;
    this.elbows=suit.elbows;
    this.fitCuffs=suit.fitCuffs;
    this.headdress.position.y=.70;
    for(const part of this.headdress.children) part.position.y-=.7;
    this.sleeve.position.set(.226,.372,-.02);
    this.leftArm.position.set(-.226,.372,-.02);
    this.body.add(new THREE.Mesh(this.cloth.cloakGeometry,this.cloak),
      new THREE.Mesh(this.cloth.scarfGeometry,this.gold));
    this.torso.add(coat,this.headdress,this.mantle);
    const thigh=lathe([[0,-.444],[.047,-.43],[.072,-.392],[.078,-.354],
      [.083,-.31],[.097,-.21],[.102,-.117],[.094,.009],[0,.033]],this.trousers,28);
    const calf=lathe([[0,-bone],[.058,-.37],[.062,-.275],[.074,-.205],[.068,-.19],
      [.079,-.18],[.075,-.15],[.082,-.115],[.073,-.045],[.071,.012],[.051,.047],[0,.058]],this.trousers,28);
    // Keep the high folded cuff on the shin as the boot rocks on its sole.
    const cuffBoot=lathe([[.065,-.395],[.078,-.36],[.075,-.298],[.081,-.233],
      [.091,-.237],[.09,-.204],[.083,-.193],[.067,-.195]],this.boots,28);
    const pieces=[
      leather([[-.077,0,0,-.056],[-.076,.078,.135,-.06],[-.053,.081,.14,-.062],
        [-.03,.077,.129,-.056],[-.012,.071,.096,-.026],[.024,.071,.074,0],[.06,.066,.064,0],[.068,0,0,0]]),
      leather([[-sole,0,0,.013],[-sole,.065,.055,.013],[-.086,.069,.058,.013],[-.065,.072,.062,.012]]),
      leather([[-sole,0,0,-.116],[-sole,.075,.081,-.116],[-.085,.081,.088,-.116],[-.069,.08,.09,-.113]]),
    ];
    const boot=new THREE.Mesh(mergeGeometries(pieces),this.boots);
    pieces.forEach(g=>g.dispose());
    for(const leg of this.legs) {
      this.body.add(leg.hip);
      leg.hip.add(thigh.clone());
      leg.knee.add(calf.clone(),cuffBoot.clone());
      leg.ankle.add(boot.clone());
    }
    this.animateLegs(0,0,0,0);
    this.updateCloth(0,0);
    return new FieldSketch(suit.board,suit.brush,suit.wrists);
  }

  private updateCloth(dt:number,time:number) {
    const thermal=this.gliding ? this.world.updraft(this.position) : 0;
    const breeze=this.crosswind+(this.aisle ? .21*this.gait*sin(tau*this.stride-1.47) : 0);
    this.mantle.pose(time,this.spread,this.airborne,this.speed,this.turn,thermal,
      this.stride,this.gait,this.seated,this.compression.value,this.shoulderR,
      this.gallery || this.pull ? undefined : this.bound?.clothContacts,dt,this.shoulderL,this.brake,breeze,this.pack,
      this.dive,this.pullUp,this.catchAir);
    this.cloth.update(dt,time,this.wind,this.spread,Math.max(this.grace,this.performance.opening),thermal,
      this.seated ? this.rest?.seat : undefined,breeze,this.pack);
  }

  private resetGait() {
    this.stride=-strike/walkStride;
    this.gait=this.lean=0;
    for(const leg of this.legs) leg.reset();
  }

  // A full cycle is one strike of each foot. The stance covers a fixed
  // distance even when a longer, faster stride introduces a flight interval.
  private footTarget(leg:Leg,phase:number,strideLength:number,weight:number,moving:boolean) {
    const yaw=this.body.rotation.y, c=cos(yaw), s=sin(yaw), p=this.position;
    const lateral=leg.side*footX;
    // Measure stance travel independently of changes in cadence. A speed
    // change mid-step must never turn a recovering foot back into a support.
    const crossed=phase<leg.phase;
    if(crossed) {
      // A shortened first swing must also shorten the next footprint.
      leg.travel=moving ? -strike*(1-weight) : 0;
      leg.release=1;
      leg.planted=false;
    }
    leg.travel+=(phase-(crossed ? 0 : leg.phase))*strideLength;
    leg.phase=phase;
    let bearing=leg.travel<support && leg.release===1;
    const progress=leg.travel/support;
    let x=lateral, z=strike+leg.travel;
    let angle=.145*(1-smoothstep(progress,0,.21))-.38*smoothstep(progress,.73,1);
    if(bearing && moving && !leg.planted) {
      leg.anchor.set(p.x+c*x+s*z,0,p.z-s*x+c*z);
      leg.heading=yaw;
      // Report the first bearing frame, using the same world-space anchor
      // as the IK solver. A landing already carries both feet's impulse.
      if(!this.gallery && !this.landed && !this.interacting && this.speed>.32)
        this.bound?.soleContact?.(leg.anchor.x,p.y,leg.anchor.z,'step',clamp(this.speed/7.6,.18,1));
    }
    leg.yaw=0;
    if(leg.planted || (bearing && moving)) {
      const dx=leg.anchor.x-p.x, dz=leg.anchor.z-p.z;
      x=c*dx-s*dz;
      z=s*dx+c*dz;
      leg.yaw=leg.heading-yaw;
    }
    // On a reversal release the trailing foot before the old foothold
    // would pull the knee sideways or beyond the length of the chain.
    if(leg.planted && (Math.abs(leg.yaw)>.79 || hypot(x-lateral,z)>.48)) bearing=false;
    leg.swing=0;
    if(!bearing) {
      if(leg.release===1) {
        const excess=Math.max(0,leg.travel-support);
        leg.release=phase-excess/strideLength;
        leg.trail.set(x-lateral,leg.yaw,z-strike-support-excess);
      }
      // Unwind the previous foothold smoothly on a turn.
      const t=clamp((phase-leg.release)/(1-leg.release),0,1);
      const trail=1-smoothstep(t,0,.72);
      leg.swing=sin(Math.PI*t)**2;
      x=lateral+leg.side*.021*leg.swing+leg.trail.x*trail;
      z=strike+support*(1-smoothstep(t,0,1))+.29*t*(1-t)*(1-2*t)+leg.trail.z*trail;
      angle=-.38+.525*smoothstep(t,.07,.87);
      leg.yaw=leg.trail.y*trail;
    }
    // Take the departing boot's fixed heading and ground contact before the
    // swing releases it. A turn must not rotate the paint already in the air.
    if(leg.planted && !bearing && moving && this.speed>1.3 && !this.interacting) {
      const ax=leg.anchor.x, az=leg.anchor.z;
      if(!this.gallery && this.world.inMeadow?.(ax,az)) {
        const y=this.world.getGroundHeight(ax,az);
        if(Math.abs(y-p.y)<.32) this.wake.lift(ax,y,az,leg.heading,leg.side,this.speed);
      }
    }
    leg.planted=bearing && moving;
    const blend=leg.planted ? 1-(this.aisle?.settle??0) : weight;
    x=lateral+(x-lateral)*blend;
    z*=blend;
    // Ease each heel forward while lowering the hips. Measure the actual
    // hillside under both ends of the boot, even on the narrow garden seats.
    z-=this.seated*(.337+leg.side*.014);
    leg.yaw*=blend;
    angle*=blend;
    leg.swing*=weight;
    // Roll the unloaded boot around the toe while shifting weight.
    // Keep the bearing foot anchored through the last half of a stop.
    const idleToe=leg.side>0 ? this.performance.toe : 0;
    angle-=.21*idleToe+.132*this.wade*leg.swing;
    leg.yaw-=.096*idleToe;
    x+=.026*idleToe;
    z+=.042*idleToe;
    const pivot=angle>0 ? heel : toe;
    const wx=p.x+c*x+s*z, wz=p.z-s*x+c*z;
    const hx=sin(yaw+leg.yaw), hz=cos(yaw+leg.yaw);
    let height=0, incline=0;
    leg.roll=0;
    if(this.grounded) {
      const back=this.walkHeight(wx+hx*heel,wz+hz*heel,p.y);
      const front=this.walkHeight(wx+hx*toe,wz+hz*toe,p.y);
      // Ignore a cliff under one end of the boot at roof and bridge edges.
      if(Math.abs(front-back)<.34) {
        incline=atan2(front-back,heel-toe);
        height=back+heel*Math.tan(incline);
      } else height=this.walkHeight(wx,wz,p.y);
      height=clamp(height-p.y,-.23,.23);
      if(!leg.swing || this.seated) {
        const right=this.walkHeight(wx+.075*hz,wz-.075*hx,p.y);
        const left=this.walkHeight(wx-.075*hz,wz+.075*hx,p.y);
        if(Math.abs(right-left)<.17) leg.roll=clamp(atan2(right-left,.15),-.58,.58);
      }
    }
    // Rotate around the load-bearing point on the inclined sole.
    leg.pitch=angle+incline;
    const roll=pivot*(cos(incline)-cos(leg.pitch))+sole*sin(leg.pitch);
    leg.target.set(x+sin(leg.yaw)*roll,
      height+sole*cos(leg.pitch)/cos(leg.roll)+pivot*(sin(leg.pitch)-sin(incline))+(.017+.058*this.wade)*leg.swing,
      z+cos(leg.yaw)*roll);
  }

  private animateLegs(dt:number,distance:number,bow:number,time:number) {
    const pace=smoothstep(this.speed,2,7.6);
    const strideLength=walkStride+(runStride-walkStride)*pace;
    if(this.grounded) this.stride=(this.stride+distance/strideLength)%1;
    const moving=this.grounded && this.speed>.035 && (this.speed>1.35 || this.desired.lengthSq()>0);
    this.gait=damp(this.gait,+moving,this.grounded ? moving ? 16 : 10 : 9,dt);
    if(this.gait<.001 && !moving && this.grounded) this.resetGait();
    if(this.aisle) this.gait=Math.min(this.gait,1-this.aisle.settle);
    const phase=this.stride, wave=tau*phase;
    const weight=this.gait*(1-this.airborne);
    const motion=this.performance;
    const roll=-(.041+.022*pace)*sin(wave)*weight;
    const yaw=-(.095+.061*pace)*cos(wave-.09)*weight;
    const sway=-(.029-.01*pace)*sin(wave)*weight+motion.sway-.022*this.bank;
    const bob=(.016+.013*pace+.007*this.wade)*cos(2*(wave-tau*.22))-.026;
    const compression=this.compression.value;
    const stretch=smoothstep(this.launchAge,.05,.097)*(1-smoothstep(this.launchAge,.097,.16));
    const low=(this.gesture?.low??0)*bow,deep=(this.gesture?.deep??0)*bow;
    let pelvis=hipHeight+weight*bob-.15*compression-.053*bow-.175*low-.139*deep-.062*this.brake
      -.012*Math.abs(motion.shift)-.03*motion.scoop*(1-motion.flick);
    if(this.rest) {
      const seat=this.rest.seat;
      pelvis+=this.seated*(seat.center.y-this.position.y+.54*seat.scaleY+.127-hipHeight);
    }
    pelvis-=.293*this.crouch;
    if(this.aisle) {
      // The ankle rolls over the heel first. The knee yields under load,
      // then extends into the next arc without scaling the skeleton.
      const impact=Math.max(0,cos(2*wave-.68))**3;
      pelvis-=.024*this.aisle.gather+.011*weight*impact;
    }
    for(const leg of this.legs) {
      const u=(phase+(leg.side>0 ? .5 : 0))%1;
      this.footTarget(leg,u,strideLength,weight,moving);
      const offset=leg.side*footX;
      leg.hip.position.set(offset*cos(yaw)+sway,offset*roll,-offset*sin(yaw));
      // Bring the pelvis within reach of both soles before solving either leg.
      const dx=leg.target.x-leg.hip.position.x, dz=leg.target.z-leg.hip.position.z;
      const limit=leg.target.y+Math.sqrt(Math.max(.25,(2*bone-.002)**2-dx*dx-dz*dz))-leg.hip.position.y;
      pelvis=Math.min(pelvis,limit+.068*leg.swing);
    }
    const glide=this.spread, rise=smoothstep(this.poseVelocity,-2,5);
    const {x,y,z}=this.position;
    // Recover the ground solution before impact, including glider landings.
    const air=this.pull || (this.grounded ? 0 : this.airborne*smoothstep(y-this.walkHeight(x,z,y),.04,.52));
    for(const leg of this.legs) {
      const {hip,knee,ankle,target,side}=leg;
      hip.position.y+=pelvis;
      const dx=target.x-hip.position.x, dz=target.z-hip.position.z;
      const horizontal=dx*dx+dz*dz;
      // Lift by knee flexion. Limit late recovery as the shin reaches out
      // so the thigh does not kick through the front of the cape.
      const flex=Math.min((.96+.26*pace+.29*this.wade)*Math.sqrt(leg.swing),
        2*Math.max(.08,.60+.098*this.wade+Math.asin(clamp(dz/(2*bone),-.9,.9))));
      const down=Math.min(hip.position.y-target.y,
        Math.sqrt(Math.max(.12,(2*bone*cos(.5*flex))**2-horizontal)));
      const bend=2*Math.acos(clamp(hypot(dx,down,dz)/(2*bone),0,1));
      const forward=atan2(-dz,hypot(dx,down))+.5*bend;
      const lead=side===this.lead;
      // One last push off the trailing toe before both legs stream back.
      const lift=this.pull ? (side>0 ? .47 : -.19)-.32*glide :
        (lead ? .27+.52*rise : .096-.44*rise)*(1-glide)-(.39+.042*side)*glide;
      const tuck=this.pull ? (side>0 ? .77 : .42) :
        (lead ? .53+.43*rise : .46-.18*rise-.15*stretch)*(1-glide)+.17*glide;
      hip.rotation.set(forward*(1-air)+air*lift,
        0,atan2(dx,down)*(1-air)-side*.055*air*glide,'ZXY');
      knee.rotation.x=-bend*(1-air)-air*tuck;
      // Cancel both parent rotations so a planted boot keeps its world pose.
      const toeDown=this.pull ? .33+.46*glide : .12+.19*rise+.56*glide+(lead ? 0 : .37*stretch);
      ankle.quaternion.multiplyQuaternions(hip.quaternion,knee.quaternion).invert()
        .multiply(this.footRotation.setFromAxisAngle(yawAxis,leg.yaw*(1-air)))
        .multiply(this.footRotation.setFromAxisAngle(pitchAxis,leg.pitch*(1-air)-air*toeDown));
      if(leg.roll) ankle.quaternion.multiply(this.footRotation.setFromAxisAngle(rollAxis,leg.roll));
    }
    // Absorb the short changes of reach near toe-off above the belt.
    const breath=(.008*sin(time*2.02)+.0025*sin(3.91*time-.65))*(1-this.gait);
    this.torso.position.set(sway,damp(this.torso.position.y,pelvis+.026*this.gaze-.023*bow+breath+.022*stretch-.008*compression,34,dt),
      -.069*low-.062*deep-.036*this.crouch-.032*this.brake);
    this.torso.rotation.set(-.153*this.wind-this.lean-.116*this.airborne-.215*compression-.257*bow
        -.223*low-.187*deep+.134*this.gaze-.118*this.brake+motion.pitch+1.55*breath,
      -yaw+.167*this.reach+motion.yaw+.093*this.bank,-roll*.69+this.bank*.17-.053*this.reach+motion.roll);
    this.torso.rotation.x+=.109*stretch+glide*(.139*this.pullUp-.197*this.dive+.126*this.catchAir);
    this.torso.rotation.x+=.061*this.seated-.365*this.crouch-.21*this.seated*(1-this.seated);
    this.coat.scale.y=1-.46*this.seated;
    this.coat.position.y=.044*this.seated;
  }

  private animateTraveler(dt:number,time:number,restoration:number,distance=0,slope=0,
    paint:number|BrushStroke=0,back=false) {
    if(this.pull) {
      const morning=this.exhibit.value.y;
      const breath=sin(this.passage.value*18.-4.);
      this.spread=this.pull*(.84-.16*morning+(.095+.035*morning)*breath);
      this.wind=.91*this.pull;
      this.airborne=this.pull;
    } else {
      this.wingPhase=clamp(this.wingPhase+dt/(this.gliding ? .34 : -.4),0,1);
      this.spread=smoothstep(this.wingPhase,0,1);
      this.wind = damp(this.wind,clamp(this.speed/7.6,0,1),6,dt);
      this.airborne = damp(this.airborne,+!this.grounded,this.grounded ? 28 : 14,dt);
    }
    // A second upward impulse opens the wings. Let the joints follow its
    // lift over several frames while the physics responds immediately.
    this.poseVelocity=damp(this.poseVelocity,this.velocity.y,24,dt);
    this.launchAge=Math.min(.16,this.launchAge+dt);
    this.compression.load(dt,this.landingAge,0,2.53*this.landing);
    if(!this.gliding) {
      // Preserve the loaded profile through the fold. Only wingPhase sets span.
      this.dive*=Math.exp(-4*dt);
      this.pullUp*=Math.exp(-6*dt);
      this.catchAir*=Math.exp(-12*dt);
    }
    this.turn = damp(this.turn,0,5.6,dt);
    const motion=this.performance;
    const garden=!this.gallery && this.dye.lily.value===1;
    const wet=garden && this.grounded && this.bound?.groundMaterial?.(this.position)==='water';
    this.wade=damp(this.wade,+wet,8,dt);
    this.bank=damp(this.bank,this.turn*(.36+.64*this.wind),14,dt);
    const braking=this.grounded && !this.interacting && !this.pull && this.desired.lengthSq()===0;
    this.brake=damp(this.brake,braking ? clamp((this.wind-this.speed/7.6)*1.88,0,1) : 0,13,dt);
    const breeze=this.gallery ? .053 : .22+.69*(this.bound?.windStrength??0);
    const gust=breeze*(.7+.23*sin(time*.9)+.14*sin(time*1.77));
    this.crosswind=damp(this.crosswind,gust*cos(this.body.rotation.y+.58*sin(.47*time)),4,dt);
    const still=this.enabled && this.availability>.99 && this.grounded && !this.interacting && !this.climb &&
      this.speed<.065 && this.desired.lengthSq()===0 && !this.jumpBuffer && this.inspection<.01;
    this.sketch.update(dt,still && !motion.busy);
    // Keep the idle clock alive without letting an overlay steer the nib.
    // A cast can already be in flight when the last brush grip releases.
    // Ease the incoming action in from the now empty hands.
    this.free=this.sketch.active ? 0 : Math.min(this.availability,this.free+dt*6);
    const facing=this.gallery ? shortest(atan2(this.position.x-this.gallery.centerX,this.position.z)-this.body.rotation.y) : 0;
    motion.update(dt,time,this.gallery ? 'hall' : garden ? 'garden' : 'night',still,
      clamp(facing,-.52,.52),this.free*(1-this.reach)*(1-.78*this.spread));
    const acceleration=clamp(this.speed/7.6-this.wind,-.24,.5);
    this.lean=damp(this.lean,.34*acceleration+.35*clamp(slope,-.3,.47),10,dt);
    const bow=this.gesture && !this.gesture.up ? this.reach : 0;
    this.animateLegs(dt,distance,bow,time);
    this.wake.advance(dt);
    const wave=tau*this.stride;
    const footfall=this.gait*(1-this.airborne)*sin(2*wave+.39);
    this.headdress.rotation.x = motion.nod+.032*footfall-.067-.69*this.torso.rotation.x-.317*bow+.273*this.gaze+.16*this.seated-.19*this.crouch;
    const idle=(1-this.gait)*(1-this.reach)*(1-this.airborne);
    this.headdress.rotation.y=.195*this.turn+.049*idle*sin(1.31*time)+motion.glance-.49*this.torso.rotation.y;
    this.headdress.rotation.z = motion.tilt-.057*this.bank-.043+.069*this.reach+.015*idle*sin(1.72*time);
    if(this.aisle) {
      const {look,gather}=this.aisle;
      this.torso.rotation.x-=.058*gather;
      this.torso.rotation.y-=.063*look;
      this.headdress.rotation.y-=.31*look;
      this.headdress.rotation.z-=.061*look;
      this.headdress.rotation.x+=.083*Math.abs(look)-.065*gather;
    }
    this.headdress.rotation.x+=.2*this.arrivalGaze;
    this.headdress.rotation.y-=.112*this.arrivalGaze;
    const cycle=(time+.26*sin(.79*time))%11.5;
    const blink=Math.min(Math.abs(cycle-2.81),Math.abs(cycle-6.47),Math.abs(cycle-6.78),Math.abs(cycle-10.8));
    this.eyelids.scale.y=.075+.925*smoothstep(blink,.009,.094);
    this.eyelids.material.uniforms.uGaze.value.set(
      motion.eyeX-.59*motion.glance-.155*this.turn-.074*idle*sin(.89*time),
      motion.eyeY+.43*motion.nod-.129*bow-.176*this.crouch);
    const swing=(.38+.215*this.wind)*cos(wave-.164)*this.gait*(1-this.airborne);
    const rest=-1.52+.26*this.seated+.32*this.crouch+.03*sin(time*2.04);
    // Local -Z follows the arm. Roll opens it sideways, pitch reaches
    // forward. The two wrists follow the shoulders through a bent elbow.
    const lift=smoothstep(this.poseVelocity,-1,6);
    const air=this.airborne*(1-this.pull), glide=this.spread*(1-this.pull);
    const leap=air*(1-glide), brace=this.compression.value;
    const gather=smoothstep(this.launchAge,0,.035)*(1-smoothstep(this.launchAge,.05,.102));
    const scoopAir=glide*this.catchAir;
    const reach=this.reach;
    for(const side of [-1,1]) {
      const arm=side<0 ? this.leftArm : this.sleeve;
      const elbow=side<0 ? this.elbows.left : this.elbows.right;
      const beat=sin(2.68*time+side*.48);
      const bank=side*this.bank;
      const stride=side*swing;
      const run=this.gait*(1-air);
      const arc=.151+.064*run+.134*bank+.173*this.wade*run+.103*this.brake
        +leap*(.72-.29*lift+bank*.12)+glide*(1.22+.091*beat+.18*bank+.077*this.pullUp-.102*this.dive)
        +.19*scoopAir+.31*brace-.115*gather;
      const pitch=rest+stride-.197*run*this.wind+leap*(.22+lift*(.24+.52*side))
        +glide*(.095+.093*beat-.086*bank+.31*this.pullUp-.39*this.dive)
        +.094*scoopAir+.33*brace+.22*this.brake-.07*gather;
      arm.rotation.set(pitch,side*(-.035+glide*.12+leap*.06),side*arc,'ZXY');
      const bend=.127+leap*(.36+.43*lift+.105*side)+glide*(.136+.093*cos(2.68*time+side*.294)+.06*bank)
        +.2*gather-.115*scoopAir+glide*(.064*this.dive-.043*this.pullUp)
        +.44*brace+run*(.123+.46*this.wind)+.29*stride+.193*this.brake;
      elbow.rotation.set(bend,side*(.11*leap-.17*glide+.082*run),side*(.049*beat-.149*stride));
    }
    const right=this.sleeve,left=this.leftArm,{left:l,right:r}=this.elbows;
    motion.upperBody(right,left,r,l,this.headdress,time,this.free*(1-reach)*(1-.78*glide));
    if(this.seated) {
      motion.reach(right,r,this.seated,.186,-.014,-.374,.91,-1,.49,1.14);
      motion.reach(left,l,this.seated,-.181,.014,-.391,-.91,-1,.49,-1.14);
    }
    if(this.climb) {
      motion.reach(right,r,reach,.295,.683,-.487,.6,-1,.43,.91);
      motion.reach(left,l,reach,-.318,.616,-.474,-.6,-1,.43,-.9);
    } else if(this.closeUp && reach>.0001) {
      const t=this.closeUp.time,hand=this.palm;
      if(this.closeUp.id==='cat') {
        // Follow the moving skull between the ears, including its tilt.
        this.body.worldToLocal(this.village.petContact(hand,t));
        hand.y+=.028;
        motion.reach(left,l,this.crouch,-.27,.012,-.347,-.87,-1,.42,-.62);
        this.headdress.rotation.z+=.056*sin(8*t)*reach;
      } else {
        const pull=sin(Math.PI*clamp((t-.69)/.51,0,1));
        const age=Math.max(0,t-.69);
        hand.set(-.101*sin(age*5.84)*Math.exp(-age*.83),this.village.ropePosition.y-this.position.y-.205*pull,-.62);
        this.torso.rotation.x+=.087*(reach-2*pull);
        motion.reach(left,l,.76*reach,-.162,.278-.137*pull,-.441,-1,-1,.42,-.27);
      }
      hand.sub(this.torso.position).applyQuaternion(this.footRotation.copy(this.torso.quaternion).invert());
      if(this.closeUp.id==='cat') motion.reach(right,r,reach,hand.x,hand.y,hand.z,1,-.07,.25,.42);
      else motion.reach(right,r,reach,hand.x,hand.y,hand.z,.94,-1,.29,.074);
    } else if(this.gesture) {
      const {up,id,point,low,deep,time:t}=this.gesture;
      const dew=id==='dew',well=id==='well',gather=dew || well;
      const prepare=sin(Math.PI*smoothstep(t,0,.126));
      const arc=sin(Math.PI*smoothstep(t,.09,.33));
      const tap=sin(Math.PI*smoothstep(t,.33,.417));
      const retreat=smoothstep(t,.42,.641);
      const drag=sin(Math.PI*smoothstep(t,.467,.75));
      const collect=smoothstep(t,.401,.639);
      right.rotation.x-=.136*prepare;
      right.rotation.z+=.068*prepare;
      r.rotation.x+=.177*prepare;
      this.torso.rotation.z+=.027*prepare-.031*arc;
      if(up) {
        motion.reach(right,r,reach,.344+.16*arc+.052*drag,.694+.11*collect-.126*arc+.014*tap,
          -.408+.144*retreat,.73+.43*retreat,-1,.31,-.94-.125*tap+.336*drag);
        motion.reach(left,l,.68*reach,-.59,.196,-.31,-.82,-1,.24,.71);
      } else {
        const hand=this.palm;
        const distance=clamp(Math.hypot(point.x-this.position.x,point.z-this.position.z),.48,.86);
        hand.set(.027,well ? .98 : clamp(point.y-this.position.y,.146,1.44),-distance)
          .sub(this.torso.position).applyQuaternion(this.footRotation.copy(this.torso.quaternion).invert());
        const rise=gather ? .397*collect : .138*collect;
        motion.reach(right,r,reach,hand.x+.074*collect+.173*arc+.074*drag,
          hand.y+rise+.112*arc+.012*tap,hand.z+.187*retreat+.079*arc+.017*tap,
          .91+.48*retreat,-1,.25+.32*retreat,(gather ? .97-2.28*collect : .62)+.134*tap-.307*drag,.308);
        motion.reach(left,l,reach*(gather ? .86 : .55),gather ? -.143 : -.427-.109*deep,
          .112+.29*collect-.076*low,gather ? -.473 : -.135+.073*deep,-.77,-1,.31,gather ? 1.13 : -.62);
        this.headdress.rotation.x-=.175*low*reach;
      }
    } else if(typeof paint!=='number' && paint.reach>0) {
      const {side,height,load,roll,throw:stroke}=paint;
      // Swing around the shoulder with a little flex left even when the
      // next brush mark is in a far corner of the canvas.
      const yaw=.318+.507*side*stroke+.185*load;
      const elevation=(.344+.263*height)*stroke-.32*load;
      const radius=.461+.107*stroke-.086*load;
      const plane=radius*cos(elevation);
      motion.reach(right,r,reach,right.position.x+plane*sin(yaw),right.position.y+radius*sin(elevation),
        right.position.z-plane*cos(yaw),.69,-1,.35,-.89+1.37*roll);
      motion.reach(left,l,.51*reach,-.422-.116*stroke,.191+.044*load,-.31,-.8,-1,.38,.67);
    } else if(reach) {
      motion.reach(right,r,reach,.301,.408,-.571,.69,-1,.35,.46);
    }
    for (const material of this.fabrics) {
      material.uniforms.uTime.value = time;
      material.uniforms.uRestoration.value = restoration;
    }
    this.cloak.uniforms.uSpread.value = this.spread;
    if(this.pull) {
      const morning=this.exhibit.value.y;
      const bank=sin(this.passage.value*13.-2.8);
      this.torso.rotation.x-=(.241-.095*morning)*this.pull;
      this.torso.rotation.z+=this.pull*(-.051-.107*bank)*(1.-.41*morning);
      this.headdress.rotation.x+=.16*this.pull;
      this.leftArm.rotation.x+=(.36+.23*morning)*this.pull;
      this.leftArm.rotation.z-=(.65+.28*morning+.10*bank)*this.pull;
      this.elbows.left.rotation.x+=.28*this.pull;
    }
    if(this.gallery && (paint || this.passage.value)) this.enterPose(paint,back);
    else if(this.pull) this.sleeve.rotation.z+=.72*this.pull;
    this.sketch.pose(motion,left,right,l,r,this.headdress);
    this.fitCuffs();
    const gaze=this.eyelids.material.uniforms;
    gaze.uSquint.value=this.sketch.sighting;
    gaze.uGaze.value.y-=.39*(this.sketch.framing-this.sketch.sighting);
    gaze.uGaze.value.x+=.15*this.sketch.sighting;
    this.accessories(dt,time,footfall);
    this.landingAge+=dt;
    this.updateCloth(dt,time);
    if(this.gesture) {
      const hand=this.elbows.right.localToWorld(this.fingertip.set(-.009,.027,-.317));
      this.bound?.traceTouch?.(hand,this.gesture.id,this.gesture.time);
    } else if(garden && motion.scoop>.001) {
      const hand=this.elbows.right.localToWorld(this.fingertip.set(-.019,0,-.304));
      this.bound?.traceTouch?.(hand,'dew-cast',motion.dewTime);
    } else this.bound?.traceTouch?.();
    // A small contact shadow follows the current walk surface, including rooftops.
    const {x,y,z} = this.position;
    const floor = this.walkHeight(x,z,y);
    this.shadow.visible = y-floor<1;
    if (this.shadow.visible) {
      const u = this.shadow.material.uniforms;
      u.uOpacity.value = .86*(1-smoothstep(y-floor,0,1));
      this.shadow.position.set(x,floor+.028,z);
      u.uSlope.value.set(
        clamp((this.walkHeight(x+.2,z,y)-floor)*5,-1,1),
        clamp((this.walkHeight(x,z+.2,y)-floor)*5,-1,1));
    }
  }

  private accessories(dt:number,time:number,step:number) {
    const m=this.performance;
    // A heavy case lags the shoulder beat. Keep the pad against the sling
    // and use the same transform for the brush tracked by the final shot.
    this.packSwing.load(dt,this.landingAge,.068,.094*this.landing*this.lead,
      .054*this.bank+.029*step-.036*m.gather-.052*m.yaw);
    this.packPitch.load(dt,this.landingAge,.061,-.23*this.landing,
      .053*this.brake-.039*this.wind+.025*step+.035*m.opening-.037*this.dive);
    this.pack.rotation.set(this.packPitch.value,-.42*this.packSwing.value,.103+this.packSwing.value);
    this.pack.position.y=.108+.008*step+.021*m.gather;
    if(this.aisle) {
      const sling=this.gait*sin(tau*this.stride-1.12);
      this.pack.rotation.z+=.032*sling;
      this.pack.position.y+=.006*this.gait*cos(2*tau*this.stride-1.5);
      this.brushLag=damp(this.brushLag,.043*sling,8,dt);
      this.spare.rotation.z=-.04+this.brushLag;
    }
    this.nod.load(dt,this.landingAge,.04,-.208*this.landing,
      .046*step+.046*this.brake+.014*sin(time*2.06)-.058*m.press);
    this.hat.rotation.set(this.nod.value,0,-.027*this.bank+.011*step-.041*m.press);
    // The brooch follows the sleeve's forward elevation. A backwards
    // swing never pulls a panel through the brushes.
    this.shoulderR=damp(this.shoulderR,this.shoulder(this.sleeve),36,dt);
    this.shoulderL=damp(this.shoulderL,this.shoulder(this.leftArm),36,dt);
  }

  private shoulder(arm:THREE.Group) {
    const v=this.palm.set(0,0,-1).applyQuaternion(arm.quaternion);
    return clamp((atan2(Math.max(0,-v.z),-v.y)-.25)/1.48,0,1);
  }

  starGesture(phase:'aim'|'release'|'recall'|'cancel') {this.performance.star(phase);}
  castDew() {this.performance.dew();}
  collectPigment(age=0) {this.performance.pigment(age);}
  get receivingPaint() {return this.performance.prize>.001;}
  raisedPalm(out:THREE.Vector3) {
    this.elbows.right.localToWorld(out.set(-.01,0,-.25));
    out.y+=.136;
    return out;
  }

  private resetPerformance() {
    this.performance.reset();
    this.sketch.reset();
    this.brake=this.bank=this.wade=this.crosswind=this.dive=this.pullUp=this.catchAir=0;
    this.compression.reset();
    this.nod.reset();
    this.packSwing.reset();
    this.packPitch.reset();
    this.landingAge=1;
    this.launchAge=.16;
    this.poseVelocity=0;
    this.shoulderL=this.shoulderR=0;
    this.availability=this.free=1;
  }

  holdForMemory() {
    // Keep the hand's return stroke alive after touching an object.
    this.enabled=false;
    this.resetInput(true);
  }

  setEnabled(value: boolean) {
    this.enabled = value;
    if (!value) {
      this.sketch.cancel();
      this.resetInput(true);
      this.endPause();
      this.performance.star('cancel');
      this.bound?.traceTouch?.();
      this.gesture=undefined;
      this.reach=this.grace=this.gaze=0;
    }
  }

  // Physics stops immediately. The rig and Verlet lining keep their history
  // until the wings settle, even across input focus changes and pauses.
  private foldWings() {
    this.gliding=this.flyingInWind=false;
    this.glideAge=this.momentum=this.skimDelay=0;
    this.skimmed=undefined;
  }

  private cancelFlight() {
    this.launchHeld=false;
    this.foldWings();
  }

  resetInput(keepDirections=false) {
    this.cancelWalk();
    this.cancelFlight();
    for(const key of this.keys) if(!keepDirections || !/^Key[WASD]$/.test(key)) this.keys.delete(key);
    this.crestTime=0;
    this.stick.set(0,0);
    this.look.reset();
    this.jumping=false;
    this.jumpBuffer=this.coyote=0;
  }

  key(code: string, down: boolean) {
    if(!this.enabled && !/^Key[WASD]$/.test(code)) return;
    if(!/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Space)$/.test(code)) return;
    if(down) this.cancelWalk();
    if(down && /^(Key[WASD]|Space)$/.test(code)) this.sketch.cancel();
    if(down && this.rest && /^(Key[WASD]|Space)$/.test(code)) {
      this.stand();
      if(code==='Space') return;
    }
    if (code === 'Space') {
      if (down && !this.jumping) this.jumpBuffer=jumpWindow;
      this.jumping = down;
      if(!down) this.cancelFlight();
    }
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  moveStick(x: number, y: number) {
    if(!this.enabled) return;
    const radius=hypot(x,y);
    if(radius) this.cancelWalk();
    if(this.rest && radius>.22) this.stand();
    const gain=clamp((radius-.13)/.87,0,1);
    this.stick.set(x,y).multiplyScalar(gain*(.56+.44*gain)/Math.max(.001,radius));
  }

  private pauseMotion() {
    this.jumpBuffer=0;
    this.velocity.set(0,0,0);
    this.desired.set(0,0,0);
    this.speed=this.landing=this.turn=0;
  }

  sit(seat:Seat,contact:()=>void) {
    if(!this.enabled || !this.grounded || this.interacting) return false;
    this.pauseMotion();
    this.rest={seat,origin:this.position.clone(),from:this.body.rotation.y,time:0,
      duration:.33+.22*this.position.distanceTo(seat.stand),leaving:false,contact};
    return true;
  }

  stand() {
    if(!this.rest || this.rest.leaving) return;
    this.rest.leaving=true;
    this.rest.contact=undefined;
  }

  approach(id:'cat'|'bell',contact:()=>void) {
    if(!this.enabled || !this.grounded || this.interacting) return false;
    const target=this.position.clone();
    if(id==='cat') {
      if(!this.village.beginPet(this.position)) return false;
    } else {
      if(!this.village.canRing()) return false;
      target.copy(this.village.ropePosition);
      target.z+=.62;
      target.y=this.walkHeight(target.x,target.z,this.position.y);
    }
    this.pauseMotion();
    this.closeUp={id,origin:this.position.clone(),target,from:this.body.rotation.y,time:0,contact};
    return true;
  }

  private endPause() {
    if(this.closeUp?.id==='cat') this.village.petPose(-1);
    this.rest=this.closeUp=undefined;
    this.seated=this.crouch=this.lens=this.landed=0;
    this.camera.zoom=1;
    this.camera.updateProjectionMatrix();
  }

  private animatePause(dt:number) {
    if(this.gesture) { this.animateTouch(dt);return 0; }
    const r=this.rest,g=this.closeUp,p=this.position;
    let distance=0;
    if(r) {
      const {seat,duration}=r;
      const old=r.time;
      r.time=r.leaving ? Math.max(0,old-dt*1.34) : Math.min(duration+.73,old+dt);
      if(r.leaving && old<=duration) { this.rest=undefined;return 0; }
      const t=r.leaving ? Math.max(duration,r.time) : r.time;
      this.seated=smoothstep(t,duration,duration+.73);
      if(!r.leaving) {
        const walk=smoothstep(t,0,duration*.8);
        distance=(walk-smoothstep(old,0,duration*.8))*r.origin.distanceTo(seat.stand);
        p.lerpVectors(r.origin,seat.stand,walk);
        p.y=this.world.getGroundHeight(p.x,p.z);
        const a=atan2(r.origin.x-seat.stand.x,r.origin.z-seat.stand.z);
        const approach=shortest(a-r.from)*smoothstep(r.origin.distanceToSquared(seat.stand),.03,.49);
        this.body.rotation.y=r.from+approach*smoothstep(t,0,duration*.41)+
          shortest(seat.yaw-r.from-approach)*smoothstep(t,.33*duration,duration);
      } else p.copy(seat.stand);
      if(this.seated) {
        const shift=(.92-.296*seat.depth)*this.seated;
        p.addScaledVector(seat.front,-shift);
        p.y=this.world.getGroundHeight(p.x,p.z);
      }
      if(r.contact && this.seated>.92) {
        r.contact();
        r.contact=undefined;
      }
      if(r.leaving && r.time<=duration) this.rest=undefined;
    } else if(g) {
      const t=g.time+=dt,cat=g.id==='cat';
      const goal=cat ? this.village.catPosition : this.village.ropePosition;
      if(cat) this.village.petPose(t);
      else {
        const walk=smoothstep(t,0,.48);
        distance=(walk-smoothstep(t-dt,0,.48))*g.origin.distanceTo(g.target);
        p.lerpVectors(g.origin,g.target,walk);
        p.y=this.walkHeight(p.x,p.z,p.y);
      }
      const a=atan2(p.x-goal.x,p.z-goal.z);
      this.body.rotation.y=g.from+shortest(a-g.from)*smoothstep(t,0,.51);
      this.crouch=cat ? smoothstep(t,.13,.76)*(1-smoothstep(t,1.94,2.51)) : 0;
      this.reach=cat ? smoothstep(t,.39,.79)*(1-smoothstep(t,1.88,2.27)) :
        smoothstep(t,.34,.67)*(1-smoothstep(t,1.12,1.49));
      this.grace=.54*this.reach;
      if(g.contact && t>=(cat ? .79 : .69)) {
        g.contact();
        g.contact=undefined;
      }
      if(t>=(cat ? 2.55 : 1.49)) this.closeUp=undefined;
    }
    this.speed=distance/Math.max(.001,dt);
    return distance;
  }

  touch(point:THREE.Vector3,id:string,contact:()=>void) {
    if(!this.enabled || !this.grounded || this.interacting) return false;
    const from=this.body.rotation.y;
    const heading=atan2(this.position.x-point.x,this.position.z-point.z)-from;
    const up=id==='weathervane' || id==='cypress';
    const low=up ? 0 : id==='dew' ? .94 : id==='well' ? .49 :
      1-smoothstep(point.y-this.position.y,.39,1.31);
    const deep=up || id==='well' ? 0 : 1-smoothstep(point.y-this.position.y,.21,.56);
    this.gesture={id,time:0,from,turn:shortest(heading),up,point:point.clone(),low,deep,contact};
    this.velocity.set(0,0,0);
    this.jumpBuffer=0;
    return true;
  }

  private animateTouch(dt:number) {
    const g=this.gesture!;
    const age=g.time=Math.min(.75,g.time+dt);
    if(g.contact) this.body.rotation.y=g.from+g.turn*smoothstep(age,0,.31);
    const extend=smoothstep(age,.09,.33);
    this.reach=extend*(1-.31*smoothstep(age,.42,.59)-.69*smoothstep(age,.5,.75));
    this.grace=smoothstep(age,.09,.423)*(1-smoothstep(age,.466,.75));
    this.gaze=g.up ? this.reach : .47*this.reach*smoothstep(age,.34,.6);
    if(g.contact && age>=.33) {
      const contact=g.contact;
      g.contact=undefined;
      contact();
    }
    if(age>=.75) this.gesture=undefined;
  }

  private walk?:{index:number;path:THREE.Vector3[];best:number;stalled:number};
  get walkingTo() { return this.walk?.index; }

  walkToExhibit(index:number) {
    if(!this.gallery || !this.enabled || this.photo || this.keys.size || this.stick.lengthSq()) return;
    const path=this.gallery.route(this.position,index,bodyRadius);
    if(!path) return;
    this.sketch.cancel();
    this.look.reset();
    this.walk={index,path,best:Infinity,stalled:0};
  }

  cancelWalk() {
    if(!this.walk) return;
    this.walk=undefined;
    this.pauseMotion();
  }

  private steerWalk(h:number) {
    const path=this.walk!.path,goal=path[0];
    const direction=this.desired.subVectors(goal,this.position);
    const distance=direction.length(),final=path.length===1;
    // Brake before a corner, then take the next segment from its actual
    // endpoint. Carry speed, never sideways momentum through the bench.
    const pace=Math.min(3.35,Math.sqrt(19*distance+(final ? 0 : 1.6)));
    const speed=Math.min(pace,this.velocity.length()+12*h);
    this.velocity.copy(direction.normalize()).multiplyScalar(h ? Math.min(speed,distance/h) : 0);
    const bearing=distance ? atan2(direction.x,-direction.z) : 0;
    const yaw=clamp(bearing,-1.35,1.35)*(final ? smoothstep(distance,.55,3.9) : 1);
    const settle=final && distance<1.15 ? 15 : 5;
    this.yaw+=shortest(yaw-this.yaw)*(1-Math.exp(-settle*h));
    this.pitch=damp(this.pitch,-.05,settle,h);
  }

  enterGallery(room:GalleryScene,returned=false) {
    this.gallery=room;
    this.dye.enterHall(returned);
    if(!returned) this.dye.amount.value=0;
    const x=room.centerX-1.06;
    this.teleportTo(new V(x,0,returned ? 3.25 : 6.05),new V(x,1.83,-5));
    this.targetRadius=this.radius=this.clearance=5.45;
    this.zoomVelocity=0;
    this.group.visible=true;
    this.setEnabled(true);
    this.updateCamera(0);
  }

  // The prologue follows the same gait, IK and cloth as an ordinary walk.
  // Keep the playable orbit parked at the exact end of the dolly.
  walkAisle(z:number,distance:number,dt:number,time:number,look:number,gather:number,dawn:number) {
    // Translating the entire set must not restart the stride or drag an
    // anchored boot. Only measured travel feeds the IK and scarf inertia.
    const shift=z-this.position.z+distance;
    for(const leg of this.legs) leg.anchor.z+=shift;
    this.cloth.shiftOrigin(shift);
    this.position.z=z;
    this.aisle={look,gather,settle:smoothstep(dawn,.61,.93)};
    this.arrivalGaze=smoothstep(dawn,.48,.93);
    this.aisleLight.value.set(1-smoothstep(dawn,.18,.93),look);
    this.speed=dt ? distance/dt : 0;
    this.velocity.set(0,0,-this.speed);
    this.desired.copy(this.velocity);
    const left=this.legs[0].phase,right=this.legs[1].phase;
    this.animateTraveler(dt,time,0,distance);
    if(this.gait>.32) {
      const hit=this.legs[0].phase<left ? this.legs[0] : this.legs[1].phase<right ? this.legs[1] : null;
      if(hit?.planted) return {side:hit.side,ahead:hit.anchor.z-z};
    }
  }

  endAisle() {
    this.aisle=undefined;
    this.aisleLight.value.set(0,0);
    this.spare.rotation.z=-.04;
    this.velocity.set(0,0,0);
    this.desired.set(0,0,0);
    this.speed=0;
  }

  // Predict the initial orbit for static visibility preparation without
  // teleporting the actual rig away from the gallery during loading.
  spawnLens(world=this.world) {
    const lens=this.camera.clone(false);
    const focus=world.spawnPosition.clone();
    focus.y+=1.42;
    const target=world.viewpointLookTarget;
    const yaw=atan2(target.x-focus.x,focus.z-target.z);
    const pitch=clamp(atan2(focus.y-target.y,hypot(focus.x-target.x,focus.z-target.z)),minPitch,.7);
    const boom=pitch+boomOffset(arrivalRadius);
    const dir=new V(-sin(yaw)*cos(boom),sin(boom),cos(yaw)*cos(boom));
    lens.position.copy(focus).addScaledVector(dir,world.cameraDistance(focus,dir,arrivalRadius));
    lens.rotation.set(-pitch,-yaw,0,'YXZ');
    lens.updateMatrixWorld();
    return lens;
  }

  leaveGallery(restoring=false) {
    this.gallery=undefined;
    this.dye.amount.value=1;
    // A restoration cuts straight to the finale, with no playable descent.
    this.dye.soak.value=+restoring;
    this.teleportTo(this.world.spawnPosition,this.world.viewpointLookTarget);
    this.descending=!restoring;
    if(!restoring) {
      this.arrivalLens=true;
      this.targetRadius=this.radius=arrivalRadius;
      this.zoomVelocity=0;
      this.updateCamera(0);
    }
  }

  galleryPose(dt:number,time:number,paint:number|BrushStroke,foot:THREE.Vector3,p:number,back:boolean) {
    const gesture=typeof paint==='number' ? paint : paint.reach;
    this.passage.value=p;
    const center=this.gallery?.centerX??0;
    const morning=this.gallery?.index===1;
    this.exhibit.value.set(center,+morning);
    this.dye.amount.value=smoothstep(p,.045,.33);
    if(back) this.dye.rinse(p);
    this.body.visible=true;
    this.position.copy(foot);
    const facing=atan2(foot.x-center,foot.z)+(morning ? .17 : .11)*sin(p*6.4);
    this.body.rotation.y+=shortest(facing-this.body.rotation.y)*(1-Math.exp(-10*dt));
    this.velocity.set(0,0,0);
    this.speed=0;
    this.pull=smoothstep(p,.115,morning ? .32 : .282);
    this.reach=gesture+smoothstep(p,.015,.21)*(back ? .73 : .96);
    this.gaze=.4*gesture+.78*smoothstep(p,0,.19);
    this.animateTraveler(dt,time,0,0,0,paint,back);
  }

  private enterPose(paint:number|BrushStroke,back:boolean) {
    if(typeof paint!=='number') {
      const {side,height,load,throw:stroke,roll}=paint;
      this.torso.rotation.y+=.087*load-(.17*side+.054)*stroke;
      this.torso.rotation.x+=.047*load-.073*stroke;
      this.headdress.rotation.y-=side*(.11*load+.18*stroke);
      this.headdress.rotation.x+=height*.115*stroke;
      this.sleeve.rotation.x-=.173*load;
      this.elbows.right.rotation.x+=.248*load-.093*roll;
      this.elbows.right.rotation.z+=.26*roll-.18*load;
    }
    const p=this.passage.value,morning=this.exhibit.value.y;
    const beckon=smoothstep(p,.02,.21);
    // Lead with the wrist, then unfold the other arm as the canvas takes hold.
    const sweep=sin(Math.PI*smoothstep(p,.014,.244));
    this.sleeve.rotation.x+=(back ? .25 : morning ? .31 : .49)*beckon-.15*sweep;
    this.sleeve.rotation.y-=.25*sweep;
    this.elbows.right.rotation.z-=.62*sweep;
    this.torso.rotation.z-=.065*sweep;
    this.elbows.left.rotation.x+=.27*sweep;
    this.sleeve.rotation.y-=(morning ? .59 : .16)*this.pull;
    this.elbows.right.rotation.x+=.24*beckon*(1-smoothstep(p,.16,.35));
  }

  // Hold the orbit at its exact playable pose. Only the traveller is aloft.
  // Reuse the same leg, shoulder and cloth solvers for the last downstroke.
  arrive(dt:number,time:number,p:number,restoration:number) {
    const garden=this.exhibit.value.y;
    const glide=1-smoothstep(p,.601,.926),air=1-smoothstep(p,.65,.926);
    const aft=glide*(garden ? .81 : 1.14);
    const side=glide*(garden ? -.39 : .49)+sin(Math.PI*glide)*(garden ? -.16 : .18);
    const yaw=this.body.rotation.y;
    this.position.copy(this.world.spawnPosition);
    if(p<.926) {
      this.position.x+=cos(yaw)*side+sin(yaw)*aft;
      this.position.z+=cos(yaw)*aft-sin(yaw)*side;
      this.position.y+=(garden ? .81 : 1.31)*air+.121*sin(Math.PI*glide);
    } else if(this.descending) {
      this.absorbLanding(garden ? .52 : .72);
      this.descending=false;
    }
    this.grounded=p>=.926;
    this.pull=air;
    this.gaze=.55*air;
    this.reach=.32*air;
    this.animateTraveler(dt,time,restoration);
  }

  // The film owns the lens. Reuse the live rig, cloth constraints and
  // contact shadow without advancing movement or the orbit camera.
  stageFinale() {
    this.arrivalLens=false;
    this.dye.soak.value=0;
    this.resetInput(true);
    this.momentum=this.skimDelay=0;
    this.climb=undefined;
    this.resetPerformance();
    this.position.copy(this.world.spawnPosition);
    this.body.rotation.set(0,.046,0);
    this.body.visible=true;
    this.grounded=true;
    this.velocity.set(0,0,0);
    this.foldWings();
    this.wake.reset();
    this.landing=this.wingPhase=this.spread=this.airborne=this.turn=this.wind=this.speed=0;
    this.resetGait();
    this.torso.position.y=hipHeight;
    this.cloth.reset();
    this.mantle.reset();
    this.group.visible=false;
  }

  filmPose(dt:number,time:number,shotTime:number) {
    // The shader staggers wetting, pigment and embroidery in cloth space.
    // Use the lens clock even on replay, independent of playable time.
    this.dye.soak.value=mantleSoak(shotTime);
    this.group.visible=shotTime>=2.3;
    if(!this.group.visible) return;
    this.gaze=.64+.36*smoothstep(shotTime,11.42,14.3);
    this.grace=.49+.091*sin(time*1.81);
    this.animateTraveler(dt,time,1);
  }

  finishFinale() {
    this.dye.soak.value=1;
    this.arrivalLens=false;
  }

  brushTip(out:THREE.Vector3) {
    // The tallest hog-bristle brush in the walnut case moves with the torso.
    return this.pack.localToWorld(out.copy(brushOffset));
  }

  teleportTo(pos: THREE.Vector3, lookAt: THREE.Vector3) {
    this.arrivalLens=false;
    this.resetPerformance();
    this.arrivalGaze=0;
    this.descending=false;
    this.passage.value=this.pull=0;
    this.resetInput(!this.enabled);
    this.endPause();
    this.gesture=undefined;
    this.reach=this.grace=this.gaze=0;
    this.climb=undefined;
    this.momentum=this.skimDelay=0;
    if(this.gallery) this.position.copy(pos);
    else this.placeOnGround(pos);
    this.velocity.set(0,0,0);
    this.grounded = true;
    this.foldWings();
    this.wingPhase = this.spread = this.landing = this.turn = this.wind = this.airborne = 0;
    this.wake.reset();
    this.speed = 0;
    this.yaw=atan2(lookAt.x-this.position.x,this.position.z-lookAt.z);
    this.body.rotation.y=-this.yaw;
    this.resetGait();
    this.torso.position.y=hipHeight;
    this.cloth.reset();
    this.mantle.reset();
    this.pitch=clamp(atan2(this.position.y+1.42-lookAt.y,hypot(this.position.x-lookAt.x,this.position.z-lookAt.z)),minPitch,.7);
    this.obstructionHold=0;
    this.targetRadius=this.radius=this.clearance=orbitRadius;
    this.zoomVelocity=0;
    this.focus.copy(this.position).y+=1.42;
    this.cloak.uniforms.uSpread.value=0;
    this.updateCloth(0,this.cloak.uniforms.uTime.value);
    this.updateCamera(0);
  }

  private walkHeight(x:number,z:number,feetY:number) {
    return this.gallery || !this.bound ? 0 : this.world.getWalkHeight(x,z,feetY);
  }

  private placeOnGround(pos:THREE.Vector3) {
    // A projection out of a wall may land on a different level of the
    // hillside. Validate at that height too, before handing back control.
    const probe=this.candidate;
    for(let i=0;i<=192;i++) {
      const distance=i===0 ? 0 : .5*Math.ceil(i/16), angle=i*Math.PI/8;
      probe.set(pos.x+distance*cos(angle),0,pos.z+distance*sin(angle));
      for(let k=0;k<4;k++) {
        const {x,z}=probe;
        probe.y=this.walkHeight(x,z,this.world.getGroundHeight(x,z));
        if(!this.world.resolveHorizontalCollision(probe,bodyRadius)) break;
        if(x===probe.x && z===probe.z) {
          this.position.copy(probe);
          return;
        }
      }
    }
    this.position.copy(this.world.spawnPosition);
  }

  private step(dx:number,dz:number) {
    const p=this.position;
    const next=this.candidate.set(p.x+dx,p.y,p.z+dz),budget=dx*dx+dz*dz;
    const world=this.world;
    if(!world.resolveHorizontalCollision(next,bodyRadius)) return;
    const cost=next.distanceToSquared(p);
    if(world.cornerDirection && budget>1e-9 && cost<budget*.33) {
      // Recover the normal from the rejected displacement. A nearly normal
      // impact would otherwise lose the entire substep. Probe BOTH tangents
      // within the same distance budget, through the original solid solver.
      const nx=p.x+dx-next.x,nz=p.z+dz-next.z;
      const scale=1/hypot(nx,nz),tx=-nz*scale,tz=nx*scale;
      const hint=world.cornerDirection(p,tx,tz,bodyRadius);
      if(hint) {
        const len=Math.sqrt(budget),along=tx*dx+tz*dz;
        const sign=Math.abs(along)<len*1e-4 ? hint : Math.sign(along);
        const x=next.x,z=next.z;
        for(const side of [sign,-sign]) {
          const slide=len*.58*side-along;
          next.set(x+tx*slide,p.y,z+tz*slide);
          if(world.resolveHorizontalCollision(next,bodyRadius)) {
            const d=next.distanceToSquared(p);
            if(d>cost+budget*.001 && d<=budget*1.0001 &&
              (next.x-p.x)*dx+(next.z-p.z)*dz>=-budget*.05 &&
              this.canStand(next,p.y)) { p.copy(next);return; }
          }
        }
        next.set(x,p.y,z);
      }
    }
    if(cost<=budget+.0001 && this.canStand(next,p.y)) p.copy(next);
  }

  private canStand(next:THREE.Vector3,y:number) {
    const floor=this.walkHeight(next.x,next.z,y);
    return floor<=y+(this.grounded ? .32 : .015) && floor<=this.world.maxFootHeight(next,bodyRadius)+1e-5;
  }

  // The belfry terrace is 2.42 m above its approach. A normal jump
  // brings the hands to the lip; pull up only while pushing towards it.
  private tryClimb() {
    const tower=this.world.bellTowerPosition,p=this.position;
    if(!tower || this.desired.x>=-1 || Math.abs(p.z-tower.z)>1.55 ||
       p.x<tower.x+3.2 || p.x>tower.x+3.65) return false;
    const end=new V(tower.x+2.42,0,p.z);
    end.y=this.walkHeight(end.x,end.z,p.y+1.5);
    const reach=end.y-p.y;
    if(reach<.4 || reach>1.45 || this.world.maxFootHeight(p,bodyRadius)<end.y ||
      !this.world.resolveHorizontalCollision(end,bodyRadius) || Math.abs(end.x-tower.x-2.42)>.01 ||
      Math.abs(end.z-p.z)>.01 || this.world.maxFootHeight(end,bodyRadius)<end.y) return false;
    this.climb={start:p.clone(),end,time:0};
    this.velocity.set(0,0,0);
    this.foldWings();
    return true;
  }

  private advanceClimb(h:number) {
    const climb=this.climb!;
    const t=climb.time+=h;
    const p=this.position;
    p.lerpVectors(climb.start,climb.end,smoothstep(t,.21,.49));
    p.y=THREE.MathUtils.lerp(climb.start.y,climb.end.y,smoothstep(t,0,.31));
    this.reach=sin(Math.PI*Math.min(1,t/.49));
    if(t>=.49) {
      this.reach=0;
      this.climb=undefined;
      this.grounded=true;
    }
  }

  private startJump() {
    this.lead=this.legs[0].target.z<this.legs[1].target.z ? -1 : 1;
    if(this.grounded) {
      const {x,y,z}=this.position;
      this.bound?.soleContact?.(x,y,z,'launch',.52);
    }
    this.launchHeld=this.jumping;
    this.velocity.y=jumpSpeed;
    this.launchAge=0;
    this.poseVelocity=jumpSpeed;
    this.cloth.launch();
    this.jumpBuffer=this.coyote=0;
    this.grounded=this.gliding=false;
  }

  // Exchange excess speed for altitude only while the cloak is spread.
  // Looking around while hovering must never initiate a dive or a pull-up.
  private glideStep(h:number,throttle:number,forward:number) {
    const p=this.position,atlas=this.world.atlas;
    atlas.sample(p);
    const dive=forward*smoothstep(this.pitch,.12,.71);
    const pull=forward*smoothstep(-this.pitch,.105,.39);
    const thermal=this.world.updraft(p);
    const wind=Math.max(thermal,atlas.lift,atlas.boost);
    this.flyingInWind=wind>.32;
    this.skimDelay=Math.max(0,this.skimDelay-h);
    const skim=throttle>0 && this.skimDelay===0 && this.speed>8 && this.world.skim(p);
    if(skim) {
      this.skimmed=skim;
      this.skimDelay=1.28;
      this.momentum=Math.min(12,this.momentum+4.6);
    }
    const climb=pull*smoothstep(this.momentum,.28,6.6);
    this.momentum=clamp(this.momentum+h*(8.7*dive+10.5*wind*throttle-1.05-6.1*climb-.19*this.momentum),0,12);
    // The crossing wind lane must not carry a hovering visitor past the vane.
    const tip=this.world.spireLift;
    const inLift=tip && hypot(p.x-tip.x,p.z-tip.z)<2.6 && p.y>tip.y-9;
    const lift=inLift ? thermal : Math.max(thermal,atlas.lift);
    this.dive=damp(this.dive,dive,9,h);
    this.pullUp=damp(this.pullUp,Math.max(pull,clamp(lift,0,1)),8,h);
    const t=this.glideAge;
    this.catchAir=smoothstep(t,.105,.268)-smoothstep(t,.268,.57)
      -1.28*(smoothstep(t,0,.105)-smoothstep(t,.105,.268));
    const rise=lift*8.9+climb*9.4+smoothstep(this.skimDelay,.92,1.28)*3.4;
    this.glideY=-1.12*throttle-9.4*dive+Math.min(11,rise)*(1-smoothstep(p.y,42,49));
  }

  private absorbLanding(strength:number) {
    this.landing=strength;
    this.landingAge=0;
    this.cloth.land(strength);
  }

  private moveStep(h:number) {
    const v=this.velocity,p=this.position,from=this.previousStep.copy(p);
    const braking=this.desired.lengthSq()===0;
    const reversing=v.x*this.desired.x+v.z*this.desired.z<0;
    const response=this.gliding ? (braking ? 14 : 9) : this.grounded ? (braking ? 34 : reversing ? 30 : 22) : 12;
    v.x=damp(v.x,this.desired.x,response,h);
    v.z=damp(v.z,this.desired.z,response,h);
    if(braking && v.x*v.x+v.z*v.z<.001) v.x=v.z=0;
    this.step(v.x*h,v.z*h);
    const oldVy=v.y;
    if(this.gliding) {
      v.y=damp(v.y,this.glideY,this.glideY>0 ? 5.8 : 7,h);
    } else v.y=Math.max(-32,v.y-(v.y>0 ? riseGravity : fallGravity)*h);
    if(!this.grounded && !this.gliding && Math.abs(v.y)<=2.5 && this.tryClimb()) return;

    const ceiling=oldVy>0 ? this.world.maxFootHeight(p,bodyRadius) : Infinity;
    let y=from.y+(oldVy+v.y)*.5*h;
    if(y>ceiling) { y=ceiling; v.y=0; }

    // Sweep from the old foot height: sampling only at the new Y can
    // miss an entire bridge slice or roof during a fast descent.
    const next=this.candidate;
    const snap=this.grounded ? .26 : 0;
    let floor=0, resolved=false;
    // Try a full-width landing at the previous XZ before narrowing the
    // footprint. A cap directly under the spine can require more than
    // the normal correction limit even though there is room beside it.
    for(let attempt=0;attempt<3;attempt++) {
      next.copy(attempt ? from : p);
      floor=this.walkHeight(next.x,next.z,from.y);
      next.y=v.y<=0 && y<=floor+snap ? floor : y;
      const radius=attempt===2 ? .135 : bodyRadius;
      if(!this.world.resolveHorizontalCollision(next,radius)) continue;
      const shift=hypot(next.x-p.x,next.z-p.z);
      if(shift>.23 && attempt<2 && !(attempt===1 && this.world.cornerDirection && shift<=bodyRadius+.16)) continue;
      if(next.x!==p.x || next.z!==p.z) floor=this.walkHeight(next.x,next.z,from.y);
      p.copy(next);
      resolved=true;
      break;
    }
    // If even the boots cannot fit, retry the last XZ. Never substitute
    // the old mid-air Y for a real surface or fall through the terrain.
    if(!resolved) {
      p.copy(from);
      floor=this.walkHeight(p.x,p.z,from.y);
    }
    const supported=v.y<=0 && y<=floor+snap;
    p.y=supported ? floor : y;
    if(!supported) {
      if(this.grounded) this.coyote=jumpWindow;
    } else {
      if(!this.grounded) {
        this.absorbLanding(clamp(-v.y/9,.25,1));
        this.landed=this.landing;
        this.bound?.soleContact?.(p.x,p.y,p.z,'land',this.landing);
        if(this.airborne>.5) this.resetGait();
      }
      v.y=0;
      this.foldWings();
      this.launchHeld=false;
    }
    this.grounded=supported;
  }

  update(dt: number, time: number, state: WorldEventState, unobscured=true) {
    this.arrivalGaze=damp(this.arrivalGaze,0,2.6,dt);
    this.availability=damp(this.availability,+(this.enabled && unobscured && !this.interacting),16,dt);
    if(!this.gallery && this.enabled && unobscured && this.body.visible && this.group.visible)
      this.dye.advance(dt);
    // Keep full orbit control. The first manual zoom cancels the pullback.
    if(this.arrivalLens && this.dye.soak.value>=1) {
      this.targetRadius=damp(this.targetRadius,orbitRadius,1.55,dt);
      if(this.targetRadius>orbitRadius-.01) {
        this.targetRadius=orbitRadius;
        this.arrivalLens=false;
      }
    }
    this.landed=0;
    this.skimmed=undefined;
    this.flyingInWind=false;
    if(dt>0 && (this.radius!==this.targetRadius || this.zoomVelocity!==0)) {
      const d=this.radius-this.targetRadius,w=11,e=Math.exp(-w*dt);
      const next=this.targetRadius+(d+(this.zoomVelocity+w*d)*dt)*e;
      this.zoomVelocity=(this.zoomVelocity-w*(this.zoomVelocity+w*d)*dt)*e;
      if(Math.abs(next-this.targetRadius)<1e-4 && Math.abs(this.zoomVelocity)<1e-3) {
        this.radius=this.targetRadius;
        this.zoomVelocity=0;
      } else this.radius=next;
    }
    const pressed = (code: string) => +(this.enabled && this.keys.has(code));
    if(this.look.update(this.keys,dt)) {
      this.rotateView(this.look.yaw,this.look.pitch);
    }
    // Once the contact has fired, finish the return stroke over the
    // walk cycle. Reading a memory keeps its own input gate.
    const recovering=this.gesture && !this.gesture.contact && this.enabled;
    if(recovering) this.animateTouch(dt);
    else if(this.interacting) {
      this.foldWings();
      this.speed=0;
      this.jumpBuffer=0;
      const distance=this.animatePause(dt);
      this.animateTraveler(dt,time,state.restorationProgress,distance);
      this.updateCamera(dt);
      return;
    }
    const pace=this.gallery ? 4.8 : 7.6;
    const x = pressed('KeyD')-pressed('KeyA')+this.stick.x;
    const z = pressed('KeyW')-pressed('KeyS')-this.stick.y;
    const throttle=Math.min(1,hypot(x,z));
    const forward=clamp(z,0,1);
    const v = this.velocity, p = this.position;
    const px=p.x,py=p.y,pz=p.z;
    const flightInput=this.enabled && unobscured && !this.interacting &&
      state.glidingUnlocked && this.jumping && !this.gallery;
    if(this.gliding && (!flightInput || this.grounded || this.climb)) this.foldWings();
    const steps=Math.max(1,Math.ceil(dt*120)), h=dt/steps;
    for(let i=0;i<steps;i++) {
      if(this.gallery) {
        if(this.walk) this.steerWalk(h);
        else {
          this.desired.set(cos(this.yaw)*x+sin(this.yaw)*z,0,sin(this.yaw)*x-cos(this.yaw)*z)
            .clampLength(0,1).multiplyScalar(pace);
          v.lerp(this.desired,1-Math.exp(-18*h));
        }
        this.candidate.copy(p).addScaledVector(v,h);
        if(this.gallery.solids.resolve(this.candidate,bodyRadius)) p.copy(this.candidate);
        if(this.walk) {
          const route=this.walk, remaining=p.distanceTo(route.path[0]);
          if(route.path.length>1 && remaining<=.075) {
            route.path.shift();
            route.best=Infinity;
            route.stalled=0;
          } else if(remaining<route.best-.002) {
            route.best=remaining;
            route.stalled=0;
          } else if((route.stalled+=h)>.55) this.cancelWalk();
        }
        continue;
      }
      if(this.climb) {
        this.advanceClimb(h);
        this.jumpBuffer=0;
        continue;
      }
      if(this.jumpBuffer>0 && (this.grounded || this.coyote>0)) this.startJump();
      this.coyote=Math.max(0,this.coyote-h);
      const wasGliding=this.gliding;
      // A held jump opens on the second impulse. A midair press can catch a fall.
      const tip=this.world.spireLift;
      const inLift=tip && hypot(p.x-tip.x,p.z-tip.z)<1.55 && p.y>tip.y-7.4 && p.y<tip.y;
      if(this.launchHeld && v.y<=2) {
        this.launchHeld=false;
        if(flightInput && v.y>0) {
          v.y=8.6;
          this.gliding=!inLift;
        }
      }
      if(flightInput && !this.grounded && !this.gliding && v.y<=0) {
        // If the boots will land inside the queued jump window, let the
        // normal floor sweep fire that jump. Opening the wings here would
        // brake the fall, erase the landing and strand a held press in a hover.
        const t=this.jumpBuffer;
        const landing=t>0 && v.y<0 &&
          p.y+(v.y-.5*fallGravity*t)*t<=this.walkHeight(p.x+v.x*t,p.z+v.z*t,p.y);
        if(!landing) this.gliding=true;
      }
      if(this.gliding) {
        if(!wasGliding) {
          this.glideAge=0;
          this.launchPace=clamp(hypot(v.x,v.z),3.1,7.6);
        }
        this.glideAge+=h;
        this.glideStep(h,throttle,forward);
      } else {
        this.momentum=Math.max(0,this.momentum-h*(this.grounded ? 40 : 5));
        this.skimDelay=0;
      }
      this.desired.set(cos(this.yaw)*x+sin(this.yaw)*z,0,sin(this.yaw)*x-cos(this.yaw)*z)
        .clampLength(0,1).multiplyScalar(this.gliding ? this.airspeed : pace);
      // Keep pushing into the lip of the east ramp to perform the same
      // jump and mantle as Space. Other walls and ledges never auto-jump.
      const tower=this.world.bellTowerPosition;
      const crest=tower && this.grounded && this.desired.x< -1.8 && Math.abs(p.z-tower.z)<1.38 &&
        p.x>tower.x+3.2 && p.x<tower.x+3.61 && Math.abs(p.y-tower.y-4.35)<.24;
      this.crestTime=crest ? this.crestTime+h : 0;
      if(this.crestTime>.12) this.startJump();
      // The vane's vertical wind shaft is narrower than the wings.
      // Ride it with the cloak tucked until the spire tapers away.
      if(!this.gliding && inLift && flightInput && v.y>0)
        v.y=Math.max(v.y,6*this.world.updraft(p));
      this.moveStep(h);
      this.jumpBuffer=Math.max(0,this.jumpBuffer-h);
      if(this.grounded && this.jumpBuffer>0) this.startJump();
    }
    const distance = hypot(p.x-px,p.z-pz);
    this.speed = distance/Math.max(.001,dt);
    if(this.walk && this.walk.path.length===1 && p.distanceToSquared(this.walk.path[0])<.36) {
      const turn=shortest(-Math.atan2(1.06,3.25)-this.body.rotation.y);
      this.body.rotation.y+=turn*(1-Math.exp(-20*dt));
      if(p.distanceToSquared(this.walk.path[0])<=.08**2 && Math.abs(turn)<.095 &&
        Math.abs(shortest(this.yaw))<.055 && Math.abs(this.pitch+.05)<.045) this.cancelWalk();
    } else if (this.speed > .1) {
      const a = atan2(px-p.x,pz-p.z) - this.body.rotation.y;
      const delta=clamp(shortest(a)*(1-Math.exp(-20*dt)),-18*dt,18*dt);
      this.turn = clamp(this.turn+delta,-1.35,1.35);
      this.body.rotation.y += delta;
    }
    if(this.speed<=.1 && this.performance.aiming && this.grounded) {
      const delta=clamp(shortest(-this.yaw-this.body.rotation.y)*(1-Math.exp(-9*dt)),-6*dt,6*dt);
      this.body.rotation.y+=delta;
      this.turn=clamp(this.turn+delta,-1.35,1.35);
    }
    const slope=this.grounded && distance>.001 ? (p.y-py)/distance : 0;
    // Banking can turn a clear leading edge sideways into a wall.

    if(this.gliding) this.glidedDistance+=distance;
    this.animateTraveler(dt,time,state.restorationProgress,distance,slope);
    this.updateCamera(dt);
  }

  // The final clue can add a canopy constraint before the orbit hands off.
  canopyLimit?:(f:THREE.Vector3,dir:THREE.Vector3,distance:number)=>number;
  private boomLimit(f:THREE.Vector3,dir:THREE.Vector3,radius:number) {
    if(!this.gallery) {
      const length=this.world.cameraDistance(f,dir,radius);
      return this.canopyLimit?.(f,dir,length)??length;
    }
    const wall=this.gallery.solids.cameraLimit(f,dir,radius);
    return dir.y>0 ? Math.min(wall,(7-f.y)/dir.y) : wall;
  }

  private updateCamera(dt: number) {
    this.lens=damp(this.lens,this.seated,3.6,dt);
    if(this.lens<.001 && !this.seated) this.lens=0;
    const macro=1-smoothstep(this.radius,1.15,1.85);
    const zoom=1-.092*this.lens+(this.bound?.bellTowerPosition ? .125*this.inspection : 0)+1.39*macro;
    if(this.camera.zoom!==zoom) {
      this.camera.zoom=zoom;
      this.camera.updateProjectionMatrix();
    }
    const f = this.focus;
    // Damp the centre independently from view input. Bound lag even
    // during a dive so the focus cannot trail through a nearby wall.
    const k=dt ? 1-Math.exp(-17*dt) : 1;
    f.x+=(this.position.x-f.x)*k;
    f.z+=(this.position.z-f.z)*k;
    const lag=hypot(f.x-this.position.x,f.z-this.position.z);
    if(lag>.31) {
      f.x=this.position.x+(f.x-this.position.x)*.31/lag;
      f.z=this.position.z+(f.z-this.position.z)*.31/lag;
    }
    const height=this.position.y+1.42-.15*this.lens-.44*this.crouch;
    f.y=clamp(damp(f.y,height,this.grounded ? 13 : 9,dt),height-.48,height+.86);
    const {yaw,pitch}=this,radius=this.radius+.74*this.lens;
    let boom=pitch+(this.gallery ? .084 : boomOffset(radius));
    // At high look angles, stop lowering the eye before it hits level
    // ground. Looking up should not also zoom into the back of the hat.
    boom=Math.max(boom,Math.asin(clamp((this.position.y+.35-f.y)/Math.max(.1,radius),-1,0)));
    const dir=this.forward.set(-sin(yaw)*cos(boom),sin(boom),cos(yaw)*cos(boom));
    const limit=this.boomLimit(f,dir,radius);
    // Reserve a little travel inside a contact. This absorbs the terrain
    // sweep's discrete samples while still clipping immediately at a wall.
    const margin=Math.min(.42,Math.max(0,radius-limit),limit*.15);
    let target=limit-margin;
    // The eye can cross a trunk even when the player never rotates the
    // camera. Predict translation as well as orbit, including gliding and
    // gallery strafes. Neither prediction can change the viewing direction.
    const ahead=this.previewBoom.subVectors(dir,this.lastBoom);
    const travel=this.previewFocus.subVectors(f,this.lastFocus);
    if(dt && (travel.lengthSq()>.000001 || ahead.lengthSq()>.000001)) {
      const lead=.18/dt;
      ahead.multiplyScalar(lead).clampLength(0,.31).add(dir).normalize();
      travel.multiplyScalar(lead).clampLength(0,1.42);
      travel.y=clamp(travel.y,-.34,.34);
      travel.add(f);
      const upcoming=this.boomLimit(travel,ahead,radius);
      // A projected pivot inside a wall must not pull the eye into the
      // traveller while there is still room between the two.
      if(upcoming>0 && upcoming<radius) target=Math.min(target,upcoming+.12);
    }
    this.lastFocus.copy(f);
    this.lastBoom.copy(dir);
    // Do not pump the lens between adjacent posts. Approaching a wall
    // uses the reserve first, with a hard stop at the safe eye position.
    if(!dt) this.obstructionHold=0;
    else if(target<this.clearance-.01 && target<radius) this.obstructionHold=.095;
    else this.obstructionHold=Math.max(0,this.obstructionHold-dt);
    // Ease into a predicted obstruction as well as out of it. A real
    // contact always wins over the filter, even after a long frame.
    if(!dt) this.closingRadius=this.clearance=limit;
    else if(target<this.clearance) {
      this.closingRadius=damp(Math.min(this.closingRadius,this.clearance),target,24,dt);
      this.clearance=Math.min(limit,damp(this.clearance,this.closingRadius,22,dt));
    } else {
      // Start the return from rest. A single exponential used to
      // release all its initial velocity on the first clear frame.
      if(this.obstructionHold) this.closingRadius=this.clearance;
      else {
        this.closingRadius=damp(clamp(this.closingRadius,this.clearance,target),target,12,dt);
        this.clearance=damp(this.clearance,this.closingRadius,6.8,dt);
      }
    }
    this.camera.position.copy(f).addScaledVector(dir,this.clearance);
    const study=this.bound?.bellTowerPosition ? 1 : 1-smoothstep(this.inspection,.12,.46);
    this.presence.value=this.sketch.detail ? 1 : smoothstep(this.clearance,.58,1.13)*study;
    this.body.visible=this.presence.value>0;
    if(this.shadow.visible) this.shadow.material.uniforms.uOpacity.value*=this.presence.value;
    this.camera.rotation.set(-pitch,-yaw,0,'YXZ');
    // At macro distances ease the optical axis down to the page. The
    // physical boom and wall sweep stay centred on the traveller.
    this.closeFocus=damp(this.closeFocus,this.sketch.framing,7,dt);
    if(this.radius<3.6) {
      const amount=1-this.shoulderOffset;
      const target=this.previewFocus.set(-.1,-.25,-.451).applyQuaternion(this.body.quaternion)
        .multiplyScalar(this.closeFocus).add(f);
      this.camera.getWorldDirection(this.forward);
      this.forward.multiplyScalar(this.clearance).add(this.camera.position).lerp(target,amount);
      this.camera.lookAt(this.forward);
    }
    this.camera.updateMatrixWorld();
  }
}
