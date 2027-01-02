import * as T from 'three';
import type { PlateRasters } from '../art/plates.worker';
import { Corridor, beat, cruise } from '../world/Corridor';
import type { PlayerController } from './PlayerController';

const {lerp,smoothstep,smootherstep}=T.MathUtils;
const {sin,cos}=Math;
export const minimumWalk=6*beat+.36;
export const sampleRate=60;
const bufferAspect=16/9;

// Integral of a smoothstep velocity. Distances, foot contacts and framing
// are independent of the display rate, even across a delayed warm-up.
function ramp(t:number,start:number,end:number) {
  if(t<=start) return 0;
  if(t>=end) return t-(start+end)*.5;
  const x=(t-start)/(end-start);
  return (end-start)*x*x*x*(1-.5*x);
}
function track(t:number) {
  const run=ramp(t,.34,1.04);
  return cruise*run+.028*sin(1.8*run)+.007*sin(6.5*run);
}
function stop(s:number,quick:boolean) {
  // The skip first checks the stride, then pushes off on the other foot.
  return quick ? s-.36*ramp(s,0,.13)+1.02*ramp(s,.13,.4)-1.66*ramp(s,.43,.92)
    : s-ramp(s,.41,.90);
}

export class GalleryWalk {
  private readonly corridor:Corridor;
  private readonly lens:T.PerspectiveCamera;
  private readonly foot:T.Vector3;
  private readonly mark=new T.Vector3();
  private travel=0;
  private time=0;
  private exit?:{at:number;duration:number;quick:boolean;from:number};
  private accelerate?:{at:number;duration:number};
  dawn=0;
  get spillProgress() {
    if(!this.exit) return 0;
    const {at,duration}=this.accelerate??this.exit;
    return T.MathUtils.clamp(1-(at+duration-this.time)/.8,0,1);
  }

  constructor(private readonly player:PlayerController,private readonly target:T.PerspectiveCamera,
    studies?:PlateRasters['studies'],private readonly sound?:(kind:'step'|'light',index:number)=>void) {
    this.foot=player.position.clone();
    this.lens=target.clone();
    this.corridor=new Corridor(studies);
    player.setEnabled(false);
  }

  // Bind the end of the infinite track to the actual spawn only once both
  // worlds are ready. A skip during an existing reveal keeps its current pose.
  depart(quick:boolean) {
    if(!this.exit) {
      this.exit={at:this.time,duration:quick?.8:2.36,quick,from:this.travel};
    } else if(quick && !this.exit.quick && !this.accelerate) {
      const left=(1-this.dawn)*this.exit.duration;
      if(left>.8) this.accelerate={at:this.time,duration:.8};
    }
  }

  private readonly light=(index:number)=>this.sound?.('light',index);

  pose(time:number) {
    const dt=time-this.time;
    this.time=time;
    const {foot,exit,accelerate,lens,target}=this;
    let travel=track(time),z=foot.z+18-travel;
    if(exit) {
      const {at,duration,quick,from}=exit;
      let u=Math.min(1,(time-at)/duration);
      if(accelerate) {
        const s=smootherstep(time,accelerate.at,accelerate.at+accelerate.duration);
        u=lerp(u,1,s);
      }
      this.dawn=u;
      const stretch=duration*cruise;
      const walked=stop(u,quick);
      travel=from+stretch*walked;
      z=foot.z+stretch*(stop(1,quick)-walked);
    }
    const u=this.dawn;
    const blend=smootherstep(u,.04,.96);
    const check=exit?.quick ? smoothstep(u,0,.14)*(1-smoothstep(u,.14,.36)) : 0;
    const gather=smoothstep(time,.08,.35)*(1-smoothstep(time,.35,.79))+.74*check;
    const aspect=target.aspect;
    this.mark.set(foot.x,0,z);
    const look=this.corridor.update(this.mark,time,travel,u,aspect,this.light);
    const hit=this.player.walkAisle(z,Math.max(0,travel-this.travel),dt,time,look,gather,u);
    this.travel=travel;
    if(hit) {
      this.corridor.land(hit.side,hit.ahead,travel,time);
      this.sound?.('step',hit.side);
    }
    // Frame the hat below the canvas centres and leave room for the mirror.
    // During a glance the eye moves in a shallow arc around the opposite shoulder.
    const arc=.038*sin(time*1.31)+.012*sin(4.03*travel);
    const dolly=4.92-.37*smootherstep(time,0,3.38)+.085*sin(.92*time)+.13*check;
    const push=.10*look+arc;
    const height=1.39+.052*cos(.83*time)+.037*look*look+.008*sin(8.06*travel);
    lens.position.set(lerp(foot.x+push,target.position.x,blend),lerp(height,target.position.y,blend),
      z+lerp(dolly,target.position.z-foot.z,blend));
    lens.rotation.set(-.063+.009*sin(time*.78),-.048*look-.16*arc,.005*look,'YXZ');
    lens.quaternion.slerp(target.quaternion,blend);
    lens.aspect=aspect;
    const width=1.002+.009*sin(.91*time);
    // Both buffered aspect ratios use the same centre crop as object-fit:cover.
    const portrait=Math.min(1, (414/896)/aspect);
    const halfFov=width*Math.max(Math.min(1/bufferAspect,1/aspect),.94*portrait);
    lens.fov=lerp(T.MathUtils.radToDeg(2*Math.atan(halfFov)),target.fov,blend);
    lens.updateProjectionMatrix();
  }

  prepare(renderer:T.WebGLRenderer) {
    return this.corridor.prepare(renderer,this.player.group,this.lens);
  }

  draw(renderer:T.WebGLRenderer,hall:T.Scene) {
    this.corridor.render(renderer,hall,this.player.group,this.lens);
  }

  dispose() {
    this.corridor.dispose();
    this.player.endAisle();
    this.player.setEnabled(true);
  }
}
