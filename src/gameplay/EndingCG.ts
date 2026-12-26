import * as THREE from 'three';
import type { StarryNightWorld } from '../world/StarryNightWorld';
import { filmCues, mantleSoak, openFinale, framedScale, paintingGate, type FilmFrame } from './filmCues';
export { filmCues, mantleSoak, openFinale, framedScale, paintingGate, type FilmFrame };

const V=THREE.Vector3;
const {smoothstep,smootherstep,lerp,degToRad}=THREE.MathUtils;
const {atan2,cos,sin,tan,hypot}=Math;
const paintingAspect=4/3;
const {rail:railStart,registered:matchTime,dry:flatTime,end}=filmCues;
const railSpeed=5.7, rise=.17;
type Knot={t:number;eye:THREE.Vector3;angle:THREE.Vector3};

function dolly(z:number) {
  return new V(.39,12.48+rise*(z-57),z);
}

export class EndingCG {
  private readonly keys:Knot[]=[];
  private readonly initialFov:number;
  private readonly angle=new V();
  private time=0;

  constructor(private world:StarryNightWorld,private camera:THREE.PerspectiveCamera) {
    this.initialFov=camera.fov;
    const start=camera.position.clone();
    // An unbroken reverse track. Pass above the well, clear the two bridge
    // parapets, then drift east of the painter before turning to his shoulder.
    // Angles are continuous in YXZ. There is no hidden cut inside the tree.
    const key=(t:number,x:number,y:number,z:number,pitch:number,yaw:number,bank=0)=>{
      this.keys.push({t,eye:new V(x,y,z),angle:new V(pitch,yaw,bank)});
    };
    const ray=camera.getWorldDirection(new V());
    const pitch=atan2(ray.y,hypot(ray.x,ray.z)),yaw=atan2(-ray.x,-ray.z);
    key(0,start.x,start.y,start.z,pitch,yaw,camera.rotation.z);
    key(.3,start.x,start.y,start.z,pitch,yaw,camera.rotation.z);
    key(1.85,-2.25,13.4,-8.8,.139,-.044,.023);
    key(3.65,-1.58,7.56,-2.6,-.076,-.118,.045);
    key(5.05,.24,4.49,4.8,.016,-.087,.014);
    key(6.35,.62,5.36,12.9,.094,-.008,-.032);
    key(7.93,-.23,6.64,23.54,.061,.065,-.049);
    key(9.72,.6,8.47,37.6,.089,.036,.019);
    key(11.28,2.94,11.13,50.55,.133,.33,.037);
    key(12.32,2.07,11.5,53.39,.085,.578,.014);
    key(13.32,1.04,11.64,54.52,.049,.295,-.012);
    key(14.28,.52,11.77,55.45,.008,.114,-.014);
    key(railStart,.39,12.48,57,-.029,.044);
  }

  // Hermite derivatives are in metres/radians per second, not per knot.
  // Adjacent segments have the same velocity, including the join to the rail.
  private curve(t:number,index:number,field:'eye'|'angle',out:THREE.Vector3) {
    const keys=this.keys, a=keys[index], b=keys[index+1];
    const duration=b.t-a.t,u=(t-a.t)/duration;
    const slope=(i:number,k:'x'|'y'|'z')=>{
      if(i===0) return 0;
      if(i===keys.length-1) {
        if(field==='angle') return k==='y' ? -.046 : 0;
        return k==='y' ? rise*railSpeed : k==='z' ? railSpeed : 0;
      }
      const left=(keys[i][field][k]-keys[i-1][field][k])/(keys[i].t-keys[i-1].t);
      const right=(keys[i+1][field][k]-keys[i][field][k])/(keys[i+1].t-keys[i].t);
      return left*right<=0 ? 0 : 2*left*right/(left+right);
    };
    for(const k of ['x','y','z'] as const) {
      out[k]=lerp(a[field][k],b[field][k],u*u*(3-2*u))+
        duration*u*(1-u)*((1-u)*slope(index,k)-u*slope(index+1,k));
    }
  }

  update(dt:number):FilmFrame {
    const next=this.time+Math.max(0,dt);
    const t=this.time=next>=end-1e-9 ? end : next;
    const camera=this.camera;
    const registration=smootherstep(t,railStart,matchTime);
    const compression=smootherstep(t,railStart,flatTime);
    const mount=smootherstep(t,filmCues.frame,27.6);
    camera.fov=lerp(this.initialFov,52,smootherstep(t,.3,3.7))-12*compression;
    const portrait=THREE.MathUtils.clamp(camera.aspect/.914,.44,1);
    const lens=lerp(1,portrait,smootherstep(t,.58,3.65));
    camera.zoom=lerp(lens,paintingGate(camera.aspect).height,registration);
    if(t<railStart) {
      let i=0;
      while(t>this.keys[i+1].t) i++;
      this.curve(t,i,'eye',camera.position);
      this.curve(t,i,'angle',this.angle);
    } else {
      const half=tan(degToRad(camera.fov)*.5);
      // Brake along the hillside to keep the painter's feet in the negative.
      // Carry the incoming velocity at the join, then ease down to the plate.
      // Solve the YXZ pitch and yaw for the spire at canvas pixel (655,535).
      const s=Math.min(t,flatTime)-railStart;
      camera.position.copy(dolly(57+railSpeed*s/Math.sqrt(1+.047*s*s)));
      const diff=this.world.weathervanePosition.clone().sub(camera.position).normalize();
      const x=(2*655/1152-1)*half*paintingAspect, y=(1-2*535/864)*half;
      const pitch=Math.asin(diff.y*hypot(1,x,y)/hypot(1,y))-Math.atan(y);
      const yaw=atan2(-diff.x,-diff.z)+atan2(x,cos(pitch)-y*sin(pitch));
      const start=this.keys.at(-1)!.angle; // match eye velocity and angular velocity
      const delta=yaw-start.y;
      const u=smoothstep(t,railStart,matchTime);
      const ease=(t-railStart)*(1-THREE.MathUtils.clamp((t-railStart)/(matchTime-railStart),0,1))**2;
      this.angle.set(lerp(start.x,pitch,u),
        start.y+atan2(sin(delta),cos(delta))*u-.046*ease,0);
    }
    camera.rotation.set(this.angle.x,this.angle.y,this.angle.z,'YXZ');
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return {time:t,registration,mount,
      melt:THREE.MathUtils.clamp((t-filmCues.firstMark)/(flatTime-filmCues.firstMark),0,1),
      plaque:smoothstep(t,filmCues.title,27.55),done:t===end};
  }
}
