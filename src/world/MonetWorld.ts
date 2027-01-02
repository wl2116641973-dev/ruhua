import { acquireGrove } from './GroveTextures';
import { brokenReflections } from './GardenStrokes';
import { LeafFall } from './LeafFall';
import * as T from 'three';
import { monetPigments } from '../data/monet';
import { arch,front,railHeight,monetCues } from '../gameplay/MonetCG';
import { morningDew,paintTube } from '../art/GardenCollectibles';
import { Pigments } from '../gameplay/Pigments';
import type { WalkWorld } from '../gameplay/PlayerController';
import { GardenMemories } from './GardenMemories';
import { barque } from './GardenCraft';
import { gossamer } from './WaterFauna';
import { PondLife,boatHeight,landing } from './PondLife';
import { isMemoryId, type WorldEventState } from '../types/manifest';
import type { GardenTree } from './GardenGrove';
import { plantGarden } from './GardenScenery';
import { ground,soil,path,bank,shore,thermal,currents,crossings } from './GardenTerrain';
import { MeadowTouch } from './GardenMeadow';
import { GardenTouch } from './GardenTouch';
import { GardenDetail } from './GardenDetail';
import { GardenBloom } from './GardenBloom';
import { GardenWake,footSlots,castSlots } from './GardenWake';
import { GardenRoute,type GardenGoal } from './GardenRoute';
import { grindPigments,pigment,pondSurface } from '../shaders/GardenPaint';
import { ClothContacts, SolidField } from './SolidField';
import { Ink } from './WindAtlas';
import { FROG_COUNT, MonetEasterEggs } from './MonetEasterEggs';

const V=T.Vector3;
const {sin,cos,abs,hypot,PI}=Math;
const {clamp,smoothstep}=T.MathUtils;

// Beyond the end posts the bank wraps around the rail. The extrapolated
// parabola there is below the ground and must not block a broadside approach.
const bridgeEnd=8.38;
const underBridge=(p:T.Vector3,r:number)=>abs(p.x)<=bridgeEnd && abs(p.z)<1.25+r && p.y<arch(abs(p.x))-.22;
const soffitLimit=(x:number,r:number)=>arch(abs(x)+r)-.33-1.83;

class Dragonfly {
  readonly group=new T.Group();
  private readonly wings:T.Mesh[]=[];
  private goal?:GardenGoal;
  readonly route:GardenRoute;
  private readonly aim=new V();
  private readonly velocity=new V();
  private readonly axis=new V();
  private readonly next=new V();
  private readonly previous=new V();
  private readonly simulated=new V();
  private residual=0;
  private readonly change=new V();
  private readonly lastVisitor=new V();
  private wait=0;
  private turn=0;
  private wingPhase=0;
  private readonly a=new V();
  private readonly b=new V();
  constructor(private world:MonetWorld) {
    this.route=new GardenRoute(world);
    this.wings.push(...gossamer(this.group));
    this.group.visible=false;
    this.group.name='漪漪 · 金尾碧蜓';
    world.group.add(this.group);
  }
  get marker() { return this.goal ? this.group.position : undefined; }
  stepFrom(p:T.Vector3) {
    const bend=this.route.bend;
    if(bend && !this.route.clear(p,this.group.position) && this.route.clear(p,bend) && hypot(p.x-bend.x,p.z-bend.z)<4.5) {
      return this.b.set(bend.x,this.world.getGroundHeight(bend.x,bend.z)+1.72,bend.z);
    }
  }
  call(p:T.Vector3,right:T.Vector3,goal:GardenGoal) {
    this.route.plan(p,goal);
    // A second call can change the destination in mid-flight.
    if(!this.goal) {
      const q=this.group.position.copy(p).addScaledVector(right,.34);
      q.y=p.y+1.61;
      this.previous.copy(q);this.simulated.copy(q);this.residual=0;
      const lead=this.route.lead(p,goal,this.aim);
      this.group.rotation.set(0,Math.atan2(q.x-lead.x,q.z-lead.z),0,'YXZ');
      this.velocity.set(0,0,0);
      this.lastVisitor.copy(p);
      this.turn=this.wait=0;
    }
    this.goal=goal;
    this.group.visible=true;
    return true;
  }
  dismiss(id?:GardenGoal) {
    if(id && id!==this.goal) return;
    this.route.clearPath();
    this.goal=undefined;
    this.group.visible=false;
    this.world.light.guide.value.w=0;
  }
  update(p:T.Vector3,time:number,dt:number,ink:Ink) {
    if(!this.goal) return;
    const q=this.group.position,v=this.velocity,rotation=this.group.rotation;
    const target=this.route.lead(p,this.goal,this.aim);
    const still=p.distanceToSquared(this.lastVisitor)<(.4*dt)**2;
    this.lastVisitor.copy(p);
    this.wait=clamp(this.wait+(still?dt:-3*dt),0,1.35);
    const hover=smoothstep(this.wait,.32,1.27);
    // At a low rail shorten both the orbit and wings before banking.
    let room=1;
    if(this.goal instanceof V) {
      for(const margin of [1,.55,.24,.08,0]) {
        room=margin;
        this.a.copy(target);
        if(this.world.resolveHorizontalCollision(this.a,.56+margin) && this.a.distanceToSquared(target)<1e-6) break;
      }
    }
    const spread=Math.min(.7*room,(this.route.clear(p,target)?1:.12)*(.085+.39*hover));
    target.x+=spread*sin(1.73*time);
    target.z+=spread*.72*cos(1.73*time);
    target.y+=1.72+room*(.11*sin(time*3.1)+.08*hover*sin(time*4.2));
    // Apply terrain clearance to the setpoint. Snapping the rendered
    // height to a new bridge deck would bypass the flight controller.
    const ground=this.world.getWalkHeight(q.x,q.z,q.y-1.25);
    target.y=Math.max(target.y,ground+1.29,Math.min(p.y+1.34,target.y+4.2));
    // Integrate at bounded substeps. A route replacement, a short edge or
    // a reversal can change our acceleration, never the pose or velocity.
    const h=1/120;
    this.residual+=dt;
    const steps=Math.floor((this.residual+1e-9)/h);
    this.residual-=steps*h;
    q.copy(this.simulated);
    if(this.goal instanceof V) {
      for(let i=1;i<=6;i++) {
        this.a.lerpVectors(q,target,i/6);
        target.y=Math.max(target.y,this.world.getWalkHeight(this.a.x,this.a.z,this.a.y-1.1)+1.28);
      }
    }
    for(let j=0;j<steps;j++) {
      const change=this.change.subVectors(target,q);
      const d=change.length();
      const speed=Math.min(13,Math.sqrt(75*d),d*7.5);
      change.multiplyScalar(speed/Math.max(.001,d)).sub(v);
      change.multiplyScalar(1-Math.exp(-19*h)).clampLength(0,53*h);
      this.previous.copy(q);
      if(this.goal instanceof V && v.lengthSq()>.0001) {
        // An arbitrarily small target reversal near hover should not flip
        // the flight tangent. Bank through it while shedding speed.
        const next=this.next.addVectors(v,change),angle=v.angleTo(next);
        if(angle>h*9.4) {
          const axis=this.axis.crossVectors(v,next);
          if(axis.lengthSq()<1e-12) axis.set(0,1,0);
          const speed=Math.min(next.length(),Math.max(.13,v.length()-.27));
          next.copy(v).setLength(speed).applyAxisAngle(axis.normalize(),h*9.4);
          change.subVectors(next,v).clampLength(0,53*h);
        }
      }
      q.addScaledVector(v,h).addScaledVector(change,h*.5);
      v.add(change);
      if(this.goal instanceof V && !this.world.solids.sweepClear(this.previous,q,.31)) {
        q.copy(this.previous);
        this.route.plan(p,this.goal);
        v.multiplyScalar(.5);
        break;
      }
      // The eyes face -Z. Look back only after easing into the orbit,
      // keeping the last bearing at the centre of a turn.
      let angle=rotation.y;
      if(hover>.45 && hypot(q.x-p.x,q.z-p.z)>.45) angle=Math.atan2(q.x-p.x,q.z-p.z);
      else if(hypot(v.x,v.z)>1.05) angle=Math.atan2(-v.x,-v.z);
      const error=angle-rotation.y;
      const spin=clamp(7.5*Math.atan2(sin(error),cos(error)),-4.6,4.6);
      this.turn=T.MathUtils.damp(this.turn,spin,13,h);
      rotation.y+=this.turn*h;
      rotation.z=T.MathUtils.damp(rotation.z,-.068*this.turn,8,h);
      rotation.x=T.MathUtils.damp(rotation.x,clamp(.058*v.y,-.31,.31),8,h);
    }
    this.simulated.copy(q);
    q.lerpVectors(this.previous,this.simulated,Math.max(0,this.residual/h));
    this.world.light.guide.value.set(q.x,q.y,q.z,1);
    this.wingPhase=(this.wingPhase+dt*(32+v.length()*.52))%(2*PI);
    this.wings.forEach((wing,i)=>{
      const dir=i<2?-1:1,phase=this.wingPhase+i%2;
      wing.scale.x=T.MathUtils.damp(wing.scale.x,.56+.44*room,12,dt);
      wing.rotation.z=dir*(.21+.28*smoothstep(v.length(),1,8))*sin(phase);
      const echo=wing.children.at(-1) as T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
      echo.rotation.z=-dir*.18*cos(phase);
      echo.material.opacity=.17*smoothstep(v.length(),3,10);
    });
    ink.line(q,q,.57,0xffe38f,.38);
    this.world.waterLight.line(q,q,.87,0xffce71,.21);
    // Reflected gold breaks into short flecks only over actual water.
    if(this.world.waterProximity(q)>.48 && q.y<3.3) for(let i=0;i<7;i++) {
      const f=(i+.3)*.018;
      const a=this.a.copy(q).addScaledVector(v,-f);
      a.y=.052;
      a.x+=.12*sin(8*time+i);
      this.b.copy(a).x+=.17+.11*cos(i*4+time);
      this.world.waterLight.line(a,this.b,.028,0xffca65,.61*(1-i/7));
    }
  }
}

export class MonetWorld implements WalkWorld {
  readonly group=new T.Group();
  readonly solids=new SolidField();
  readonly leaves=new LeafFall(this.group,false);
  surfaceHeight=ground;
  readonly trees:GardenTree[]=[];
  readonly detail=new GardenDetail();
  readonly bloom=new GardenBloom();
  private readonly wake=new GardenWake();
  readonly clothContacts=new ClothContacts(this.solids,(x,z,y)=>{
    const deck=arch(x);
    return abs(x)<8.54 && abs(z)<1.32 && y>=deck-.52 ?
      Math.max(deck,this.shoreHeight(x,z)) : this.shoreHeight(x,z);
  });
  readonly spawnPosition=new V(0,ground(0,14),14);
  readonly viewpointPosition=this.spawnPosition;
  readonly viewpointLookTarget=new V(0,.43,0);
  readonly ink=new Ink();
  readonly waterLight=new Ink(true);
  readonly lotus=morningDew();
  readonly pigments=new Pigments({bridge:new V(.65,arch(.65),0),wheat:new V(61,ground(61,43),43),
    tower:new V(-69,ground(-69,-35),-35)},new V(),monetPigments,paintTube);
  readonly guide=new Dragonfly(this);
  readonly reflection={value:null as T.Texture|null};
  readonly basin=new T.DataTexture(null,1,1,T.RedFormat);
  private readonly grove=acquireGrove();
  readonly finishes={cedar:{value:new T.Texture()},mineral:{value:new T.Texture()},
    oakWood:{value:this.grove.bark},willowWood:{value:new T.Texture()},birchWood:{value:new T.Texture()},
    oakLeaf:{value:this.grove.leaves.oak},ashLeaf:{value:this.grove.leaves.ash},aspenLeaf:{value:this.grove.leaves.aspen}};
  readonly bucketPads:T.Vector3[]=[];
  readonly light={keepsake:{value:-1},dewDance:{value:Array.from({length:7},()=>new T.Vector4(0,0,0,0))},...this.finishes,grain:{value:pigment(128,true)},oil:{value:new T.Texture()},clock:{value:0},flight:{value:-1},cure:{value:0},registration:{value:0},
    visitor:{value:new T.Vector4(0,0,0,0)},dragWake:{value:new T.Vector4()},guide:{value:new T.Vector4(0,0,0,0)},
    pane:{value:new T.Vector4(0,0,0,-100)},
    frogDip:{value:Array.from({length:FROG_COUNT},()=>new V())},
    gust:{value:Array.from({length:6},()=>new T.Vector4(0,0,-100,0))},
    ripples:{value:Array.from({length:8},()=>new T.Vector4(0,0,-100,0))},
    trail:{value:this.wake.trail},wakeMap:this.wake.current,priorWake:this.wake.previous,
    wakeFraction:this.wake.fraction,shootMap:{value:this.wake.growth}};
  readonly atlas={lift:0,boost:0,sample:(p:T.Vector3)=>{
    const breeze=thermal(p.x,p.z,p.y);
    // Cover the same shoulder radius as the walking controller, including the lip.
    this.atlas.lift=underBridge(p,.56) ? 0 : .124*(1-smoothstep(p.y,.75,2.6));
    this.atlas.boost=Math.max(breeze,.47*(1-smoothstep(p.y,1.1,4.5)));
  }};
  readonly boat=new T.Group();
  readonly memories=new GardenMemories();
  readonly pond=new PondLife(this);
  readonly touch=new GardenTouch(this);
  readonly meadow=new MeadowTouch(this);
  readonly easterEggs=new MonetEasterEggs(this);
  private next=0;
  private readonly sun=new T.DirectionalLight(0xffebba,1.48);
  private readonly sky=new T.HemisphereLight(0xe1e6f5,0x9ac3ae,1.51);
  private castCursor=0;
  private readonly lastCast=new V(999,999,999);
  private last=new V(99,99,99);
  private readonly a=new V();
  private readonly b=new V();
  private lastAt=-10;
  private disposed=false;
  private filming=false;
  private readonly flash=new V();
  private splashTime=-10;
  get windStrength() { return .12+.66*this.light.cure.value; }
  constructor(deferPlanting=false) {
    if(typeof Image!=='undefined') {
      const {cedar,mineral,willowWood,birchWood}=this.finishes;
      const tile=(map:T.Texture,file:string,wrap:T.Wrapping=T.RepeatWrapping)=>{
        const img=new Image();
        map.wrapS=map.wrapT=wrap;
        img.onload=()=>{ if(!this.disposed) { map.image=img;map.needsUpdate=true; } };
        img.onerror=()=>{
          if(this.disposed) return;
          // A neutral texel keeps the original material and texture ownership.
          if(typeof ImageData!=='undefined') {
            map.image=new ImageData(new Uint8ClampedArray([128,128,128,255]),1,1);
            map.needsUpdate=true;
          }
          console.warn('本地纹理加载失败',file);
        };
        img.src=new URL('./textures/'+file,document.baseURI).href;
      };
      tile(this.light.oil.value,'giverny-oil.jpg',T.MirroredRepeatWrapping);
      tile(cedar.value,'garden-cedar.png');
      tile(mineral.value,'garden-mineral.png');
      tile(willowWood.value,'ez-tree/willow.jpg');
      tile(birchWood.value,'ez-tree/birch.jpg');
    }
    this.group.name='吉维尼 · 早晨的水园';
    for(let i=-17;i<17;i++) for(const side of [-1,1]) {
      const x=(i+.5)*.5, y=arch(x);
      this.solids.clothBox(x,side*front,y-.16,y+railHeight+.115,.51,.21);
    }
    this.boat.position.set(barque.x,0,barque.z);
    this.boat.rotation.y=barque.yaw;
    this.boat.layers.enable(1);
    this.group.add(this.boat);
    this.sun.position.set(8,14,5);
    this.group.add(this.sky,this.sun,this.ink.mesh,this.waterLight.mesh,
      this.lotus.flower,this.pigments.ink.mesh,...this.pigments.tubes);
    if(!deferPlanting) for(const _ of this.plant()) { /* build synchronously */ }
  }

  *plant() {
    yield* grindPigments(this.light);
    yield* plantGarden(this);
    yield* this.memories.plant(this.group,this.boat);
    this.touch.plant();
    yield;
    this.guide.route.prepare();
    yield;
    this.water();
    yield;
    yield* brokenReflections(this);
    yield;
    this.easterEggs.plant();
  }

  private water() {
    const material=new T.ShaderMaterial({
      uniforms:{...this.light,reflection:this.reflection,basin:{value:this.basin}},
      transparent:true,depthWrite:true,
      vertexShader:`
        varying vec4 clip;
        varying vec3 w;
        void main(){
          w=(modelMatrix*vec4(position,1.)).xyz;
          clip=projectionMatrix*viewMatrix*vec4(w,1.);
          gl_Position=clip;
        }`,
      fragmentShader:pondSurface,
    });
    const water=new T.Mesh(new T.PlaneGeometry(260,260).rotateX(-PI/2),material);
    water.renderOrder=-10;
    water.name='镜池 · 风纹与倒影';
    this.group.add(water);
  }

  private readonly fingertip=new V();
  private touchTarget?:T.Vector3;
  private touchTime=0;

  // Use the existing glints to bridge the remaining distance when F is
  // pressed at the edge of the interaction radius. No change to ballistics.
  traceTouch(hand?:T.Vector3,id='',age=0) {
    this.touchTarget=undefined;
    if(!hand) return;
    this.fingertip.copy(hand);
    this.touchTime=age;
    if(id==='dew') this.touchTarget=this.dew;
    else if(id==='dew-cast' && this.pond.flying) this.touchTarget=this.pond.flight;
    else if(isMemoryId(id)) this.touchTarget=this.memories.target(id);
  }

  private glints() {
    const end=this.touchTarget;
    if(!end || this.filming) return;
    const cast=end===this.pond.flight,t=this.touchTime;
    const alpha=cast ? smoothstep(t,.035,.13)*(1-smoothstep(t,.19,.34)) :
      smoothstep(t,.13,.32)*(1-smoothstep(t,.42,.66));
    if(alpha<=0) return;
    const a=this.a;
    for(let i=0;i<13;i++) {
      const u=(i/13+t*(cast ? 2.4 : -1.8)+2)%1;
      const arc=sin(u*PI);
      a.lerpVectors(this.fingertip,end,u);
      a.y+=arc*(.097+.03*cos(6*i+7*t));
      a.x+=.043*arc*sin(i*3+8*t);
      this.waterLight.line(a,a,.032+.016*arc,i%3 ? 0xffedd3 : 0x86e7db,alpha*(.39+.55*arc));
    }
  }

  readonly dew=new V(-1.65,.74,10.85);
  dewTaken=false;
  private inReach=false;
  canGather(p:T.Vector3) {
    this.inReach=!this.dewTaken && p.distanceToSquared(this.dew)<(this.inReach ? 2.51 : 2.35)**2;
    return this.inReach;
  }
  gatherDew() {
    if(this.dewTaken) return;
    this.dewTaken=true;
    this.pulse(this.dew,5);
    this.pond.stir(this.a.copy(this.dew).setY(0),1.2,true);
  }
  private paintDew(t:number) {
    const {x,z}=this.dew,a=this.a;
    this.lotus.flower.position.copy(this.dew);
    this.lotus.clock.value=t;
    for(let i=0;i<10;i++) {
      const f=(t*.32+i/10)%1;
      a.set(x+.46*cos(t*.6+i*4),.21+1.23*f,z+.46*sin(t*.6+i*4));
      this.waterLight.line(a,a,.029+.018*sin(PI*f),i%2?0xffeda8:0x61ffed,.87*sin(PI*f));
    }
  }

  getEventState():WorldEventState {
    const r=this.light.cure.value;
    return {wellRestored:this.dewTaken,cypressRestored:false,weathervaneRestored:false,glidingUnlocked:true,
      vortexRestored:r===1,restorationProgress:r};
  }
  filmFrame(_camera:T.Camera,shot?:{time:number;registration?:number}) {
    if(shot && !this.filming) {
      this.pond.settle();
      for(const q of this.wake.trail) q.z=-100;
      this.wake.draw(this.light.clock.value,true);
      this.splashTime=-10;
      this.memories.close();
    }
    this.filming=!!shot;
    const previous=this.light.flight.value;
    this.light.flight.value=shot?.time??-1;
    this.light.registration.value=shot?.registration??0;
    if(!shot) {
      this.light.pane.value.w=-100;
      return;
    }
    const t=shot.time;
    this.light.cure.value=smoothstep(t,.15,monetCues.rise);
    // Attract the school ahead of the lens. Trigger once even across resize.
    if(previous<monetCues.skim-1 && t>=monetCues.skim-1)
      this.pond.stir(this.a.set(.14,0,-7.4),1.2,true);
    if(previous<monetCues.arch-.2 && t>=monetCues.arch-.2)
      this.pond.stir(this.a.set(-1.2,0,5.9),1.27,true);
  }
  finishAwakening() { this.light.cure.value=1; }
  private shoreHeight(x:number,z:number) {
    return Math.max(this.surfaceHeight(x,z),boatHeight(this.boat,x,z),landing(x,z) ? .275 : 0);
  }
  getGroundHeight(x:number,z:number) {
    const surface=abs(x)<=8.5 && abs(z)<=1.24 ? Math.max(arch(x),this.surfaceHeight(x,z)) : this.shoreHeight(x,z);
    return this.solids.support(x,z,Infinity,surface);
  }
  getWalkHeight(x:number,z:number,y:number) {
    const surface=abs(x)<=8.5 && abs(z)<=1.24 && y>=arch(x)-.22 ? Math.max(arch(x),this.surfaceHeight(x,z)) : this.shoreHeight(x,z);
    return this.solids.support(x,z,y,surface);
  }
  waterProximity({x,y,z}:T.Vector3) {
    const distance=Math.min(bank(x,z),(shore(x,z)-1)*8);
    return (1-smoothstep(distance,0,10))*(1-smoothstep(y,1.5,9));
  }
  groundMaterial({x,y,z}:T.Vector3):'timber'|'stone'|'water'|'grass'|'soil' {
    const deck=boatHeight(this.boat,x,z);
    if(abs(z)<=1.24 && abs(x)<=8.5 && y>=arch(x)-.15 ||
       landing(x,z) && abs(y-.275)<.14 ||
       deck>0 && abs(y-deck)<.14 ||
       crossings.some(b=>abs(x-b.x)<=b.half && abs(z-b.z)<=1.41 && abs(y-.52)<.12)) return 'timber';
    if(this.solids.support(x,z,y,0)>.03) return 'stone';
    if(soil(x,z)<=.03) return 'water';
    return path(x,z)+.12*(1+sin(x*1.21+z*.78)*cos(z*1.38-x*.76))<1.18 ? 'soil' : 'grass';
  }
  skim(p:T.Vector3) { return p.y<1.27 && this.groundMaterial(p)==='water' ? 'water' as const : undefined; }
  updraft(p:T.Vector3) { return thermal(p.x,p.z,p.y); }
  maxFootHeight(p:T.Vector3,r:number) {
    return underBridge(p,r) ? soffitLimit(p.x,r) : Infinity;
  }
  // Choose a way around a terminal post in bridge coordinates. A head-on
  // approach from the bank goes onto the deck, a broadside goes off the end.
  cornerDirection(p:T.Vector3,tx:number,tz:number,r:number) {
    let x=p.x,z=p.z,half=bridgeEnd;
    for(const span of crossings) if(abs(z-span.z)<2.4) {
      x-=span.x;z-=span.z;half=span.half-.26;
      break;
    }
    if(abs(abs(x)-half)<1.52 && abs(z)<2.36 && abs(z)>.27)
      return Math.sign(abs(tx)>abs(tz) ? tx*x : -tz*z);
    return this.solids.cornerDirection(p,tx,tz,r);
  }

  resolveHorizontalCollision(p:T.Vector3,r:number) {
    if(!this.solids.resolve(p,r)) return false;
    const x=abs(p.x),z=abs(p.z);
    if(x>8.5+r || z>1.31+r) return true;
    const top=arch(Math.min(8.5,x));
    if(p.y>=top+railHeight+.05) return true;
    if(p.y<top-.22 && x<=bridgeEnd) {
      // Preserve the opening under the crown. Slide along the abutment
      // when the whole capsule cannot pass below the soffit.
      // Test height directly. Inverting the parabola at contact can round the
      // horizontal limit below zero and eject a stationary visitor at the crown.
      if(z>=1.25+r || p.y<=soffitLimit(x,r)+1e-7) return true;
      const limit=Math.sqrt(Math.max(0,(arch(0)-.33-1.83-p.y)/.0305))-r;
      if(limit>0 && x-limit<1.25+r-z) p.x=Math.sign(p.x)*limit;
      else p.z=(Math.sign(p.z)||1)*(1.25+r);
      return true;
    }
    // Capsule against each *continuous* rail, including rounded end caps.
    // The controller keeps the tangential component, even at 120 Hz.
    // Grow contact from boot to shoulder over the first 38 cm of a
    // descent. A fall onto the cap cannot leave a boot-sized slot that
    // rejects the following full-radius horizontal step.
    const reach=Math.min(r,.135+1.14*(top+railHeight+.05-p.y))+.094,dx=x-Math.min(x,bridgeEnd),dz=z-front;
    if(dx*dx+dz*dz>=(reach-1e-6)**2) return true;
    const side=Math.sign(p.z)||1;
    if(x<=bridgeEnd) p.z=side*(front+(dz<0?-reach:reach));
    else {
      const d=hypot(dx,dz);
      p.x=Math.sign(p.x)*(bridgeEnd+reach*dx/d);
      p.z=side*(front+reach*dz/d);
    }
    return true;
  }
  constrainCloth(p:T.Vector3) {
    p.y=Math.max(p.y,this.getWalkHeight(p.x,p.z,p.y)+.07);
    this.solids.resolve(p,.08,.12);
  }
  cameraDistance(o:T.Vector3,d:T.Vector3,length:number) {
    const limit=this.solids.cameraLimit(o,d,length);
    for(let t=.12;t<=limit;t+=.12) {
      const x=o.x+t*d.x,y=o.y+t*d.y,z=o.z+t*d.z;
      if(y<this.surfaceHeight(x,z)+.18 || (abs(z)<1.29 && abs(x)<8.5 && y>arch(x)-.37 && y<arch(x)+.15))
        return t-.12;
    }
    return limit;
  }

  nearby(p:T.Vector3,ray?:T.Ray) { return this.memories.nearby(p,ray); }

  soleContact(x:number,y:number,z:number,kind:'step'|'launch'|'land',strength:number) {
    this.pond.contact(x,y,z,kind,strength);
    if(kind!=='step' && this.light.cure.value<1) this.pulse(this.b.set(x,y,z),kind==='land'?5.4:4.65);
  }
  tapGarden(ray:T.Ray,p:T.Vector3) {
    return this.touch.tap(ray,p) || this.meadow.tap(ray,p) || this.tapWater(ray,p);
  }
  tapWater(ray:T.Ray,p:T.Vector3) {
    if(ray.direction.y>=-.01) return false;
    const q=ray.at(-ray.origin.y/ray.direction.y,this.a);
    if(q.distanceToSquared(p)>196 || abs(q.x)<8.5 && abs(q.z)<1.28 && p.y>1) return false;
    return this.pond.touchWater(q);
  }
  paintWater(p:T.Vector3,contact=false) {
    // Keep one moving tip, leaving overlapping dabs behind it. A long
    // six-skip throw should still have colour at the launch point.
    const t=this.light.clock.value, last=this.lastCast;
    const gap=(p.x-last.x)**2+(p.z-last.z)**2;
    this.wake.trail[footSlots+this.castCursor%castSlots].set(p.x,p.z,t,contact?4.85:3.65);
    if(gap>1.12**2 || t-last.y>.29 || contact) {
      last.set(p.x,t,p.z);
      this.castCursor++;
    }
    if(contact) {
      if(soil(p.x,p.z)>=0) this.meadow.contact(p,1.31);
      this.flash.copy(p);
      this.splashTime=this.light.clock.value;
    }
  }
  dab(p:T.Vector3,radius:number) {
    this.wake.trail[this.next++%(footSlots-1)].set(p.x,p.z,this.light.clock.value,radius);
  }
  pulse(p:T.Vector3,radius=4) {
    this.dab(p,radius);
    this.flash.copy(p);
    this.splashTime=this.light.clock.value;
  }
  vitalityAt(p:T.Vector3,growing=false) {
    const v=this.light.cure.value;
    return v===1 ? v : Math.max(v,this.wake.at(p,this.light.clock.value,growing));
  }
  bloomAt(p:T.Vector3) {
    // Small pollinator dabs must not open the adjacent flower through
    // bilinear filtering. Reject dry cells cheaply, then test the exact root.
    if(this.light.cure.value===1 || this.wake.wetAt(p)===0) return this.light.cure.value;
    return this.vitalityAt(p);
  }
  growthAt(p:T.Vector3) {
    const v=this.light.cure.value;
    return v===1 ? 1 : Math.max(v,this.wake.growthAt(p));
  }
  update(dt:number,time:number,p:T.Vector3,speed:number,visible=true,gliding=false,blocked?:boolean,pauseCast=false) {
    this.light.clock.value=time;
    if(!this.filming && this.light.cure.value<1) {
      for(const id of this.memories.found) this.wake.keep(this.memories.target(id),time);
      for(const id of this.pigments.order) this.wake.keep(this.pigments.sites[id],time);
      if(this.dewTaken) this.wake.keep(this.dew,time,3.1);
    }
    const age=time-this.lastAt;
    if(visible && !this.filming && this.light.cure.value<1 &&
      p.y-this.getWalkHeight(p.x,p.z,p.y)<(gliding?5.2:3.6)) {
      const tip=this.wake.tip;
      const width=gliding?5.1:1.85+2.3*smoothstep(speed,.08,1.2);
      const span=time-tip.z;
      const radius=span>.2 ? width : T.MathUtils.damp(tip.w,width,13,Math.max(0,span));
      tip.set(p.x,p.z,time,radius);
      // Only the historical marks and their glints need a stride interval.
      if(age>.66 || age>=.094 && this.last.distanceToSquared(p)>.14) {
        this.last.copy(p);
        this.lastAt=time;
        this.dab(p,radius);
      }
    }
    this.pigments.draw(dt,time,p);
    this.waterLight.mesh.count=this.ink.mesh.count=0;
    this.lotus.flower.visible=!this.dewTaken && !this.filming;
    if(this.lotus.flower.visible) this.paintDew(time);
    this.glints();
    this.touch.update(dt,time,p,speed,visible,gliding);
    if(this.filming) this.flock(this.light.flight.value);
    if(!pauseCast) this.pond.update(dt,time,p,visible,false,visible && gliding && speed>2 && !!this.skim(p),speed);
    this.easterEggs.update(dt,time,p,visible,this.filming,blocked);
    if(!this.filming && this.light.cure.value<1) this.wake.draw(time);
    this.bloom.update(this,dt);
    this.memories.update(dt,time,this.ink,this.filming);
    this.guide.update(p,time,dt,this.ink);
    const a=this.a,b=this.b;
    const sun=this.light.cure.value;
    this.sun.intensity=1.48+.66*sun;
    this.sky.intensity=1.51+.17*sun;
    this.sky.color.setHex(0xe1e6f5).lerp(this.daylight,sun);
    if(!sun && visible) this.gleam(time);
    for(let i=0;i<222;i++) {
      const f=time*.33+i*2.4;
      a.set(12*sin(i*43)+.5*sin(f),1.75+sin(f)*1.27,16*cos(i*76)+.78*cos(f));
      const sap=this.growthAt(a);
      a.y+=sap*(.35+.42*sin(f*2.));
      b.copy(a); b.y+=.014+.047*sap;b.x+=.056*sap*cos(f*3);
      this.ink.line(a,b,.019+.03*sap,sap<.1 ? 0x8d958b : i%4 ? 0xffedac : 0xffdfdc,
        (.11+.82*sap)*(.5+.5*sin(f*3)));
    }
    for(let i=0;i<39;i++) {
      const f=time*.143+i*2.4;
      a.set(7*sin(54*i)+1.24*sin(f),.41+.31*cos(f),16*cos(i*9)+.51*cos(f));
      b.copy(a); b.x+=1.66+.57*sin(i);
      this.ink.line(a,b,.54,0xc2dedd,(.047-.04*this.growthAt(a))*(.68+.32*sin(f)));
    }
    for(const [x,z,r] of currents) {
      if((p.x-x)**2+(p.z-z)**2>55**2) continue;
      const y=this.surfaceHeight(x,z);
      for(let i=0;i<29;i++) {
        const age=(time*.24+i*.618)%1,u=age*5.8+i*2.4,R=(.25+.24*age)*r;
        a.set(x+R*cos(u),y+.26+age*7,z+R*sin(u));
        b.set(a.x-.31*sin(u),a.y+.16,a.z+.31*cos(u));
        this.ink.line(a,b,.069,i%3?0xffde8b:0xff99b5,.68*sin(PI*age));
      }
    }
    const t=time-this.splashTime;
    if(t>=0 && t<2.4) for(let i=0;i<54;i++) {
      const f=i*2.4+.8*t,r=(1+i%7*.34)*Math.sqrt(t);
      a.copy(this.flash);
      a.x+=r*cos(f);a.z+=r*sin(f);a.y+=.25+abs(sin(i*17))*sin(t*1.31);
      b.copy(a); b.x-=.16*sin(f); b.z+=.16*cos(f);
      this.ink.line(a,b,.06,i%2 ? 0xffc1de : 0x9affce,1-t/2.4);
    }
    this.ink.finish();
    this.waterLight.finish();
  }
  private readonly daylight=new T.Color(0xfffbe5);
  private gleam(time:number) {
    // Glints rise from the opening flowers, stay behind in world space,
    // and taper away with the paint. No moving halo attached to the lens.
    const a=this.a,b=this.b;
    for(let i=0;i<this.wake.trail.length;i++) {
      const q=this.wake.trail[i],age=time-q.z;
      if(age<0 || age>=2.24 || q.w<2) continue;
      const cast=i>=footSlots,span=cast?5:9;
      for(let j=0;j<span;j++) {
        const u=(age-.043*j)/1.64;
        if(u<=0 || u>=1) continue;
        const seed=i*21.43+j*2.4,angle=seed+.29*u;
        const r=q.w*(.29+.19*sin(seed*4.17)+.31*Math.sqrt(u));
        const x=q.x+r*cos(angle),z=q.y+r*sin(angle);
        const y=this.getGroundHeight(x,z);
        const f=sin(PI*u),rise=(.28+.53*cos(seed)**2)*u;
        a.set(x,y+.075+rise,z);
        b.set(x-.058*sin(angle),a.y+.034,z+.058*cos(angle));
        const tint=j%5===1?0xffb3ac:j%3?0xffdf85:0x89ffcd;
        this.ink.line(a,b,.017+.026*f,tint,1.16*f);
        this.ink.line(a,a,.197,tint,.16*f*f);
      }
    }
  }
  private flock(t:number) {
    const wings=this.touch.wings;
    wings.begin();
    if(t>0 && t<5.4) {
      const f=smoothstep(t,0,1)*(1-smoothstep(t,4.3,5.4));
      // A few pollinators break free of the first travelling band of colour.
      for(let i=0;i<5;i++) {
        const a=t*1.6+i*2.4;
        const p=this.a.set(46.2+i*2.12+.66*sin(a)+.54*t,0,-39.2-i*.79+.24*cos(a));
        p.y=this.surfaceHeight(p.x,p.z)+1.22+.41*t+.27*sin(a*1.4);
        wings.butterfly(p,a+.4,t*.72+i,.13*f,i%2?0x96deff:0xffb25e);
      }
      this.light.pane.value.set(47,10.67,-48.546,this.light.clock.value-t+2.84);
    }
    if(t>6.7 && t<13.7) {
      // Three separate elliptical arcs above the water, in world space.
      for(let i=0;i<3;i++) {
        const a=(t-9.7)*.27+i*.08;
        const p=this.a.set(1-48*sin(a)-i*2.8,30+9*cos(2*a)+i*1.2+sin(3*t+i),-41+36*sin(a+.45)+i*2.3);
        const f=smoothstep(t,6.7,7.8)*(1-smoothstep(t,12.4,13.7));
        this.touch.swift(p,a-1.02,.19+.35*sin(a*3),t,i,.62*f);
      }
    }
    if(t>16.5 && t<20.5) {
      const a=t-18;
      const p=this.a.set(-57+6.9*a,.23+1.46*a*a,-40+2.8*sin(a*1.82));
      this.touch.swift(p,1.54-.55*cos(a*1.82),.37*sin(2*a),t,0,.38*smoothstep(t,16.5,17)*(1-smoothstep(t,20,20.5)));
    }
    wings.finish();
  }
  dispose() {
    if(this.disposed) return;
    this.disposed=true;
    this.easterEggs.dispose();
    this.pond.sound=undefined;
    const geo=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
    this.group.traverse(obj=>{
      if(obj instanceof T.InstancedMesh) obj.dispose();
      if(obj instanceof T.Mesh) {
        geo.add(obj.geometry);
        for(const m of [obj.material].flat()) materials.add(m);
      }
    });
    geo.forEach(g=>g.dispose());
    materials.forEach(m=>m.dispose());
    this.basin.dispose();
    this.light.grain.value.dispose();
    this.light.oil.value.dispose();
    this.wake.map.dispose();
    this.wake.previous.value.dispose();
    this.wake.growth.dispose();
    for(const {value} of Object.values(this.finishes)) if(!this.grove.textures.includes(value)) value.dispose();
    this.grove.release();
    this.surfaceHeight=ground;
    this.bucketPads.length=0;
    this.trees.length=0;
    this.meadow.clear();
    this.touch.clear();
    this.detail.clear();
    this.bloom.clear();
    this.guide.dismiss();
    this.group.removeFromParent();
    this.group.clear();
  }
}
