import * as THREE from 'three';
import { STARRY_NIGHT_MANIFEST as manifest } from '../data/starryNightManifest';
import { memoryIds, type InteractivePrompt, type WorldEventState } from '../types/manifest';
import type { SolidField } from './SolidField';
import type { MemoryInteractions } from './MemoryInteractions';

const V=THREE.Vector3;
const {sin,cos,abs,hypot}=Math;
const {smoothstep}=THREE.MathUtils;

export interface Seat {
  center:THREE.Vector3;
  front:THREE.Vector3;
  stand:THREE.Vector3;
  armClearance:number;
  scaleY:number;
  depth:number;
  yaw:number;
}

export function makeSeat(x:number,y:number,z:number,yaw:number,width:number,scaleY:number,depth:number):Seat {
  const center=new V(x,y,z),front=new V(sin(yaw),0,cos(yaw));
  return {center,front,stand:center.clone().addScaledVector(front,.92),armClearance:.84*width,
    scaleY,depth,yaw:yaw+Math.PI};
}

export interface Target extends InteractivePrompt {
  seat?:Seat;
  base:THREE.Vector3;
  reach:number;
  height:number;
  available:()=>boolean;
  light:THREE.Vector3;
  visited:()=>boolean;
}

interface Landmarks {
  wellPosition:THREE.Vector3;
  cypressPosition:THREE.Vector3;
  weathervanePosition:THREE.Vector3;
  bellTowerPosition:THREE.Vector3;
  catPosition:THREE.Vector3;
  ropePosition:THREE.Vector3;
  getGroundHeight(x:number,z:number):number;
  canPet():boolean;
  canRing():boolean;
}

// Each marker belongs to its physical contact, even on a shared seat. The
// summit marker is anchored at the terrace, but the glance follows the vane.
export class InteractionField {
  readonly targets:Target[]=[];
  readonly lights:THREE.InstancedMesh;
  private readonly eye=new V();
  private readonly aim=new V();
  private readonly check=new V();
  private readonly probe=new V();
  private readonly matrix=new THREE.Matrix4();
  private readonly tint=new THREE.Color();
  private last?:Target;

  constructor(private readonly solids:SolidField,private readonly world:Landmarks,state:WorldEventState,
    memories:MemoryInteractions,seats:Seat[],terrace:number) {
    const add=(id:string,label:string,base:THREE.Vector3,reach:number,height:number,
      available:()=>boolean,point=base.clone(),seat?:Seat,visited=()=>false)=>{
      const marker:Target={id,label,base,worldPosition:point,distance:0,reach,height,available,
        keyHint:'F',light:new V(),visited,seat};
      this.targets.push(marker);
      return marker;
    };
    const {wellPosition:well,cypressPosition:tree,bellTowerPosition:tower}=world;
    add('well','唤醒星光',well,3.26,1.58,()=>true,well.clone(),undefined,()=>state.wellRestored).worldPosition.y+=1.91;
    add('cypress','点亮枝梢',tree,4.37,1.64,()=>true,tree.clone(),undefined,()=>state.cypressRestored).worldPosition.y+=1.91;
    add('weathervane','唤回夜风',new V(tower.x,tower.y+terrace,tower.z),3.72,1.39,
      ()=>true,world.weathervanePosition,undefined,()=>state.weathervaneRestored);
    for(const id of memoryIds) {
      const p=memories.target(id),floor=world.getGroundHeight(p.x,p.z);
      add(id,manifest.memories[id].prompt,new V(p.x,floor,p.z),2.35,p.y-floor+.47,
        ()=>true,p,undefined,()=>memories.discovered(id));
    }
    add('cat','摸小猫',world.catPosition,2.6,1.23,()=>world.canPet());
    const rope=world.ropePosition;
    add('bell','拉钟绳',new V(rope.x,tower.y,rope.z),1.95,1.75,()=>world.canRing(),rope);
    const paper=memories.target('paper_house');
    for(const seat of seats) {
      const {center,stand,front}=seat;
      const shared=center.distanceToSquared(paper)<1.4;
      // Keep the finished paper cottage on the east end of the oak slats.
      if(shared) {
        center.x-=.34;
        stand.x-=.34;
        seat.armClearance-=.34;
      }
      stand.y=world.getGroundHeight(stand.x,stand.z);
      const point=center.clone().addScaledVector(front,.18);
      point.y+=.76;
      add('bench','坐长椅',center,2.28,1.31,()=>!shared || memories.discovered('paper_house'),point,seat);
    }
    const light=this.lights=new THREE.InstancedMesh(new THREE.PlaneGeometry(.53,.53),
      new THREE.ShaderMaterial({
        transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
        vertexShader:`
          varying vec2 p;
          varying vec3 v;
          void main(){
            v=instanceColor;
            p=uv*2.-1.;
            vec4 eye=modelViewMatrix*instanceMatrix[3];
            eye.xy+=position.xy*(.73+.54*v.y);
            gl_Position=projectionMatrix*eye;
          }`,
        fragmentShader:`
          varying vec2 p;
          varying vec3 v;
          void main(){
            vec2 q=abs(p);
            float d=q.x*1.37+q.y;
            float width=max(fwidth(d),.026);
            float edge=1.-smoothstep(.019,.019+width,abs(d-.43));
            float rays=1.-smoothstep(.39,.39+width,sqrt(q.x*1.28)+sqrt(q.y));
            float halo=exp(-5.9*dot(p,p));
            float ring=1.-smoothstep(.012,.012+width,abs(length(p)-.68-.07*v.z));
            float l=.21*halo+.72*edge+1.22*rays+.32*ring*v.y;
            gl_FragColor=vec4(mix(vec3(.36,.72,1.),vec3(1.,.74,.31),v.y),v.x*l);
          }`,
      }),this.targets.length);
    light.name='夜行 · 微光星标';
    light.frustumCulled=false;
    light.visible=false;
    light.count=0;
    light.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    light.setColorAt(0,this.tint);
    light.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }

  private aimAt(t:Target,p:THREE.Vector3,d:number) {
    const a=this.aim.copy(t.base);
    // End just outside a solid trunk or tower instead of ray-testing through it.
    const radius=t.id==='cypress' ? 3.05 : t.id==='weathervane' ? 1.98 : 0;
    if(radius) a.lerp(p,Math.min(1,radius/Math.max(.001,d)));
    a.y=t.base.y+t.height;
    return a;
  }

  private canWalkTo(p:THREE.Vector3,end:THREE.Vector3) {
    // Side approaches can clear the armrest at eye level and still cut a
    // corner with the hips. Sample the same capsule used by normal walking.
    const count=Math.ceil(p.distanceTo(end)/.09),q=this.probe;
    for(let i=1;i<=count;i++) {
      q.lerpVectors(p,end,i/count);
      const {x,z}=q;
      q.y=this.world.getGroundHeight(x,z);
      if(!this.solids.resolve(q,.56) || abs(q.x-x)+abs(q.z-z)>.001) return false;
    }
    return true;
  }

  nearby(p:THREE.Vector3,look?:THREE.Vector3,only?:Target) {
    this.eye.copy(p).y+=1.42;
    let best:Target|undefined,score=Infinity;
    for(const t of this.targets) {
      if(only && only!==t) continue;
      const dx=t.base.x-p.x,dz=t.base.z-p.z,dy=abs(t.base.y-p.y);
      const r2=dx*dx+dz*dz;
      // A little room to step back, but never bypass a wall, height
      // limit, approach check or an unavailable action.
      const reach=t.reach+(this.last===t ? .16 : 0);
      if(r2>reach*reach || dy>(t.id==='cypress' ? 1.65 : t.id==='well' ? 1.02 : .69)
        || !t.available()) continue;
      const d=Math.sqrt(r2);
      const seat=t.seat;
      if(seat) {
        // Approach from the open side. Test the walk to the staging point
        // below arm height too, so an adjoining courtyard wall blocks F.
        if(-dx*seat.front.x-dz*seat.front.z<.42 || dy>.32) continue;
        if(!this.canWalkTo(p,seat.stand)) continue;
      }
      if(t.id==='cat') {
        t.worldPosition.copy(t.base).y+=.64;
        this.check.copy(t.base).y+=.44;
        this.aim.copy(t.base).lerp(p,Math.max(0,1-.95/Math.max(.95,d))).y+=.44;
        if(!this.solids.sweepClear(this.check,this.aim,.394)) continue;
      }
      if(t.id==='bell') {
        this.aim.copy(t.base);
        this.aim.z+=.62;
        if(!this.canWalkTo(p,this.aim)) continue;
      }
      const end=t.id==='cypress' || t.id==='weathervane' ?
        this.aimAt(t,p,d) : t.worldPosition;
      if(!this.solids.sweepClear(this.eye,end,.025)) continue;
      const facing=look ? (dx*look.x+dz*look.z)/Math.max(.001,d*hypot(look.x,look.z)) : 0;
      const value=d/t.reach+.32*dy-.36*facing-(look && t===this.last ? .085 : 0)
        -(t.id==='paper_house' && !t.visited() ? .26 : 0);
      if(value>=score) continue;
      best=t;
      score=value;
      t.distance=d;
    }
    if(look || (only && best)) this.last=best;
    return best ?? null;
  }

  pick(p:THREE.Vector3,camera:THREE.PerspectiveCamera,x:number,y:number,width:number,height:number) {
    if(!this.lights.visible) return;
    let nearest=Infinity,hit:Target|undefined;
    for(const t of this.targets) {
      if(t.base.distanceToSquared(p)>100 || !t.available()) continue;
      let gap=Infinity;
      // A click on the miniature itself works as well as its floating glint.
      for(const point of [t.light,t.worldPosition]) {
        const v=this.probe.copy(point).project(camera);
        if(abs(v.z)>1) continue;
        const pixels=hypot((1+v.x)*width*.5-x,(1-v.y)*height*.5-y);
        if(pixels<=Math.max(32,height*.45/Math.max(1,camera.position.distanceTo(point)))) gap=Math.min(gap,pixels);
      }
      if(gap>=nearest) continue;
      // Reuse the same reach, bench approach and occlusion checks as F.
      if(!this.nearby(p,undefined,t)) continue;
      hit=t;
      nearest=gap;
    }
    return hit;
  }

  consumed() {
    this.last=undefined;
  }

  update(p:THREE.Vector3,time:number,show:boolean) {
    const mesh=this.lights;
    mesh.count=0;
    if(!show) this.last=undefined;
    for(let i=0;i<this.targets.length;i++) {
      const t=this.targets[i];
      if(!t.height) continue;
      const r2=t.base.distanceToSquared(p);
      if(!show || r2>=100 || !t.available()) continue;
      const pulse=sin(time*2.17+i*1.83),focus=t===this.last ? 1 : 0;
      const a=t.light.copy(this.aimAt(t,p,hypot(t.base.x-p.x,t.base.z-p.z)));
      a.y+=.039*pulse;
      const alpha=(.52+.11*pulse+.27*focus)*(1-smoothstep(r2,32,100))*(t.visited() ? .48 : 1);
      mesh.setMatrixAt(mesh.count,this.matrix.setPosition(a));
      mesh.setColorAt(mesh.count++,this.tint.setRGB(alpha,focus,.5+.5*pulse));
    }
    mesh.visible=mesh.count>0;
    if(mesh.visible) mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=true;
  }
}
