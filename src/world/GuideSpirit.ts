import { MathUtils, Vector3 as V, Vector4, type Camera } from 'three';
import type { GuideSpiritConfig } from '../types/manifest';
import { GuideNavigation, type GuideGoal } from './GuideNavigation';
import { GuidePaint } from './GuidePaint';

type Phase='summon'|'lead'|'wait'|'recall'|'arrive'|'dismiss';
const distance=(p:V,q:V)=>Math.hypot(p.x-q.x,p.z-q.z);

export class GuideSpirit {
  readonly paint:GuidePaint;
  readonly position=new V();
  private readonly anchor=new V();
  private readonly companion=new V();
  private readonly right=new V(1,0,0);
  private readonly candidate=new V();
  private readonly frameStart=new V();
  private readonly direction=new V();
  private camera?:Camera;
  private readonly clip=new Vector4();
  private leadRange=12;
  private speed=0;
  private readonly meeting=new V();
  private path:V[]=[];
  private index=0;
  private walker=-1;
  private age=0;
  // Cumulative replans for diagnostics. Never used as a motion timer.
  private retry=0;
  private residual=0;
  private readonly simulated=new V();
  private readonly previous=new V();
  private readonly rendered=new V();
  private limits:number[]=[];
  private clearance:number[]=[];
  private progress=0;
  private room=0;
  private readonly cue=new V();
  private readonly incoming=new V(0,0,1);
  private remaining=0;
  private readonly accent=new V();
  private goal:GuideGoal|V='bridge';
  private phase:Phase='dismiss';

  constructor(config:GuideSpiritConfig,private nav:GuideNavigation) {
    this.paint=new GuidePaint(config);
  }

  watch(camera:Camera) { this.camera=camera; }

  // A moving camera can briefly lose the star at a bend. Ease the leash
  // over several frames, with separate distances for waiting and restarting.
  private visibleRange(dt:number) {
    // In the narrow lanes keep the light within a few steps of the visitor.
    if(this.goal instanceof V) { this.leadRange=6.6;return; }
    const cam=this.camera;
    let visible=0;
    if(cam) {
      const v=this.clip.set(this.position.x,this.position.y,this.position.z,1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
      if(v.w>0 && Math.abs(v.z)<v.w)
        visible=1-MathUtils.smoothstep(Math.max(Math.abs(v.x),Math.abs(v.y))/v.w,.84,1.04);
    }
    this.leadRange=MathUtils.damp(this.leadRange,12+13*visible,3.2,dt);
  }

  get state() { return this.paint.group.visible ? this.phase : undefined; }
  get marker() { return this.state && this.phase!=='dismiss' ? this.position : undefined; }
  // On a steep descent the walker can pass the star. Keep the cursor on
  // the same route, but let the star catch up instead of waiting behind.
  private locate(player:V) {
    let nearest=Infinity,index=-1;
    for(let i=Math.min(this.index+30,this.path.length-1);i>=0 && i>=this.index-100;i--) {
      const at=this.path[i],d=distance(at,player);
      if(d<nearest) {nearest=d;index=i;}
    }
    return index;
  }
  private get overtaken() { return this.walker>=this.index; }

  // Point to the last clear bend if the star has rounded a corner.
  stepFrom(player:V) {
    const index=this.walker;
    if(index<0 || index>=this.path.length-1) return;
    const eye=this.candidate.copy(player);
    eye.y+=1.84;
    if(this.nav.walkable(eye,this.position,true)) return;
    for(let i=Math.min(this.index,index+16,this.path.length-1);i>index;i--) {
      const v=this.path[i];
      if(distance(player,v)<=3.6 && this.nav.walkable(eye,v,true)) return this.cue.copy(v);
    }
  }

  private enter(next:Phase) {
    if(next==='recall' || next==='summon') this.walker=-1;
    this.phase=next;
    this.age=0;
    this.anchor.copy(this.position);
  }

  call(player:V,right:V,goal:GuideGoal|V) {
    this.right.copy(right).setY(0).normalize();
    if(this.marker && !(goal instanceof V)) {
      this.goal=goal;
      this.plan(player,true);
      return true;
    }
    const start=this.nav.beside(player,this.right);
    if(!start) return false;
    this.goal=goal;
    this.path=[];
    this.index=0;
    this.position.copy(start);
    this.simulated.copy(start);this.previous.copy(start);
    this.residual=this.retry=this.progress=0;
    this.accent.set(0,0,0);
    this.room=this.nav.margin(start);
    this.speed=0;
    this.paint.reset(start);
    this.enter('summon');
    this.paint.update(0,start,player,false,0,this.room);
    return true;
  }

  dismiss(completed?:GuideGoal) {
    if(this.goal instanceof V && !completed) {
      // The cached world may stop ticking on this frame.
      this.paint.group.visible=false;
      this.path=[];
      this.walker=-1;
      this.goal='bridge';
      this.leadRange=12;
      return;
    }
    if(this.marker && (!completed || completed===this.goal)) this.enter('dismiss');
  }

  private plan(player:V,recall:boolean) {
    this.enter(recall ? 'recall' : 'lead');
    this.companion.copy(player);
    this.index=0;
    this.walker=-1;
    const destination=recall && this.nav.beside(player,this.right);
    this.path=(recall ? destination && this.nav.recall(this.position,destination,this.goal instanceof V) :
      this.nav.route(this.position,this.goal)) || [];
    if(destination) this.meeting.copy(destination);
    this.progress=0;
    this.remaining=this.path.reduce((sum,v,i)=>sum+v.distanceTo(i?this.path[i-1]:this.position),0);
    // Three-point curvature and a backward braking pass. The local bound
    // is reached before the bend, even when a tick straddles two segments.
    const path=this.path;
    // Retract before reaching a doorway. Shrinking only at contact can
    // snap a rendered wing by the full offset while the centre glides on.
    this.clearance=this.goal instanceof V ? path.map(p=>this.nav.flightMargin(p)) : [];
    for(let i=this.clearance.length-2;i>=0;i--) {
      this.clearance[i]=Math.min(this.clearance[i],this.clearance[i+1]+.24*path[i].distanceTo(path[i+1]));
    }
    this.limits=new Array(path.length).fill(12);
    if(path.length && this.goal instanceof V) this.limits[path.length-1]=.48;
    for(let i=path.length-2;i>=0;i--) {
      const a=i?path[i-1]:this.position,b=path[i],c=path[i+1];
      const x=b.clone().sub(a),y=c.clone().sub(b),ab=x.length(),bc=y.length();
      const curvature=2*x.cross(y).length()/Math.max(1e-6,ab*bc*a.distanceTo(c));
      this.limits[i]=Math.min(12,Math.sqrt(19/Math.max(.001,curvature)),Math.sqrt(this.limits[i+1]**2+48*bc));
    }
    if(!path.length) this.pause(player);
  }

  private pause(player:V) {
    this.enter('wait');
    this.companion.copy(player);
  }

  private fly(dt:number,player:V) {
    const recall=this.phase==='recall';
    if(recall && this.age>.65 && distance(this.meeting,player)>3.6) {
      this.plan(player,true);
      return;
    }
    const gap=distance(player,this.position);
    if(!recall && !this.overtaken && gap>=this.leadRange && this.nav.canHover(this.position)) {
      this.pause(player);
      return;
    }

    const ease=MathUtils.smoothstep(gap,this.leadRange*.58,this.leadRange);
    const pace=recall || this.overtaken ? 11.7 : this.goal instanceof V ? 11*(1-.82*ease) :
      (8.9+.35*Math.sin(this.age*1.37))*(1-.78*ease);
    const limit=this.limits[this.index];
    const vmax=Math.sqrt(limit*limit+48*this.position.distanceTo(this.path[this.index]));
    this.speed=Math.min(vmax,MathUtils.damp(this.speed,Math.min(pace,vmax),5.4,dt));
    let budget=dt*this.speed;
    while(budget>0 && this.index<this.path.length) {
      const next=this.path[this.index], length=this.position.distanceTo(next);
      const step=Math.min(length,budget);
      const p=this.candidate.lerpVectors(this.position,next,length ? step/length : 1);
      if(!this.nav.clear(this.position,p)) {
        this.retry++;
        this.plan(player,recall);
        return;
      }
      if(!this.nav.clear(this.frameStart,p)) return;
      this.progress+=step;
      this.remaining-=step;
      if(length>1e-6) this.incoming.subVectors(next,this.position).normalize();
      this.position.copy(p);
      budget-=step;
      if(step===length) this.index++;
      if(this.index===this.path.length) {
        if(recall) {
          if(distance(player,this.position)>3.6) this.plan(player,true);
          else { this.path=[]; this.pause(player); }
        } else this.enter('arrive');
        return;
      }
      if(!recall && !this.overtaken && distance(player,this.position)>=this.leadRange && this.nav.canHover(this.position)) {
        this.pause(player);
        return;
      }
    }
  }

  private advance(dt:number,player:V) {
    if(!this.state) return;
    this.age+=dt;
    this.visibleRange(dt);
    if(this.goal instanceof V && this.phase!=='recall') this.walker=this.locate(player);
    const gap=distance(this.position,player);
    if(this.phase==='dismiss' && this.age>=.72) {
      this.paint.group.visible=false;
      this.path=[];
      return;
    }
    if(this.phase==='summon' && this.age>=.65-1e-8) this.plan(player,gap>this.leadRange);
    else if(this.phase==='lead' || this.phase==='recall') this.fly(dt,player);
    else if(this.phase==='wait' || this.phase==='arrive') {
      // A stationary player can lag behind indefinitely. Only a new detour
      // or a second call asks the spirit to leave its perch and come back.
      if(gap>this.leadRange+1 && distance(this.companion,player)>(this.goal instanceof V?3:8)) this.plan(player,true);
      else if(this.phase==='wait' && this.age>.22 && (this.overtaken || gap<=this.leadRange*.74)) {
        if(this.path.length && this.nav.clear(this.position,this.path[this.index])) {
          this.enter('lead');
        } else this.plan(player,false);
      }
    }
    const flying=this.phase==='lead' || this.phase==='recall';
    if(!flying) {
      this.speed=MathUtils.damp(this.speed,0,7,dt);
      const t=this.age,p=this.candidate.copy(this.anchor);
      if(this.phase==='arrive' && this.goal instanceof V) {
        const a=1.67*t,r=Math.min(.29,.33*this.room);
        p.addScaledVector(this.incoming,r*Math.sin(a));
        p.x+=this.incoming.z*r*(1-Math.cos(a));
        p.z-=this.incoming.x*r*(1-Math.cos(a));
      } else if(this.phase==='arrive') {
        const angle=t*1.7;
        const r=Math.min(.35,.7*this.room)*MathUtils.smoothstep(t,0,1.4);
        p.x+=r*Math.cos(angle);
        p.z+=r*Math.sin(angle);
      }
      const lift=this.phase==='summon' && this.goal instanceof V?0:Math.min(.145,.42*this.room);
      p.y+=lift*Math.sin(t*2.9)*MathUtils.smoothstep(t,0,.59);
      if(this.goal instanceof V) p.sub(this.anchor).clampLength(0,.7*this.room).add(this.anchor);
      if(this.nav.clear(this.position,p) && this.nav.clear(this.frameStart,p)) this.position.copy(p);
    }
  }

  update(dt:number,player:V) {
    if(!this.state) return;
    const h=1/120;
    this.frameStart.copy(this.position);
    this.position.copy(this.simulated);
    this.residual+=dt;
    while(this.residual>=h-1e-9 && this.state) {
      this.previous.copy(this.position);
      this.advance(h,player);
      this.residual-=h;
    }
    this.simulated.copy(this.position);
    this.position.lerpVectors(this.previous,this.simulated,Math.max(0,this.residual/h));
    if(!this.nav.clear(this.frameStart,this.position)) this.position.copy(this.simulated);
    if(!this.state) return;
    const flying=this.phase==='lead'||this.phase==='recall';
    const headroom=flying && this.clearance[this.index]!==undefined ?
      this.clearance[this.index]+.24*this.position.distanceTo(this.path[this.index]) : Infinity;
    const free=this.goal instanceof V ? this.nav.flightMargin(this.position) : this.nav.margin(this.position);
    this.room=Math.min(free,headroom,this.room+dt*1.75);
    const form=this.phase==='summon' ? MathUtils.smoothstep(this.age,0,.65) :
      this.phase==='dismiss' ? 1-MathUtils.smoothstep(this.age,0,.72) : 1;
    this.direction.copy(flying ? this.path[this.index+2]??this.path[this.index]??player : player);
    const q=this.rendered.copy(this.position);
    if(flying && this.goal instanceof V) {
      const a=.85*this.progress;
      const r=Math.min(.26,.7*this.room)*MathUtils.smoothstep(this.room,.32,1.34)*
        MathUtils.smoothstep(this.speed,2.4,6.8)*
        MathUtils.smoothstep(Math.min(this.progress,this.remaining),0,2);
      const len=Math.max(.1,distance(q,this.direction));
      q.x+=r*Math.sin(a)*(this.direction.z-this.position.z)/len;
      q.z-=r*Math.sin(a)*(this.direction.x-this.position.x)/len;
      q.y+=r*Math.cos(a)*.62;
    }
    this.accent.lerp(q.sub(this.position),1-Math.exp(-13*dt)).clampLength(0,.7*this.room);
    q.copy(this.position).add(this.accent);
    if(!this.nav.clear(this.position,q) || !this.nav.clear(this.paint.core.position,q)) q.copy(this.position);
    this.paint.update(dt,q,this.direction,flying,form,this.room);
  }
}
