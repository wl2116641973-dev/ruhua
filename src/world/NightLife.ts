import {MathUtils, Vector3 as V, type Ray, type InstancedBufferAttribute} from 'three';
import type {Ink} from './WindAtlas';

const {sin,cos,PI,abs}=Math;
const {smoothstep,damp}=MathUtils;
const honey=0xffc251,pearl=0xfff5ba,blue=0x81caff;
export type Lamp={pos:V;scale:number;arrival:number;ember:number};

// Interaction light lives in the existing lamp buffer. A passing visitor
// warms a pool of stone without committing a single story window.
export class NightLife {
  private readonly sources;
  private readonly waves=Array.from({length:6},()=>({x:0,y:0,r:0,age:4,moon:false}));
  private readonly motes=Array.from({length:32},()=>new V());
  private readonly a=new V();
  private readonly b=new V();
  private readonly c=new V();
  private readonly center=new V();
  private index=0;
  private rest=0;
  private scatter=4;
  private lastLamp=-4;
  private clock=0;

  constructor(private stars:Float32Array,lamps:Lamp[],private ignition:InstancedBufferAttribute) {
    this.sources=lamps.map(lamp=>({lamp,base:lamp.ember,age:10,delay:0,near:false}));
  }

  tap(ray:Ray) {
    const d=ray.direction;
    if(d.z>=-.56 || d.y<=0) return;
    const x=-d.x/d.z,y=-d.y/d.z,stars=this.stars;
    let best=Infinity,hit=-1;
    for(let i=0;i<stars.length;i+=3) {
      const dist=Math.hypot(x-stars[i],y-stars[i+1]);
      if(dist<Math.max(.047,stars[i+2]*1.34) && dist<best) {hit=i;best=dist;}
    }
    if(hit<0) return;
    const wave=this.waves[this.index++%this.waves.length];
    wave.x=stars[hit];wave.y=stars[hit+1];wave.r=stars[hit+2];
    wave.moon=hit===stars.length-3;
    wave.age=0;
    return wave.moon ? 'moon' as const : hit/3;
  }

  hitLamp(p:V,commit:boolean) {
    for(const source of this.sources) {
      const {lamp}=source;
      if(lamp.scale<.6 || p.distanceToSquared(lamp.pos)>.86**2) continue;
      if(commit) {
        for(const other of this.sources) {
          const distance=other.lamp.pos.distanceTo(lamp.pos);
          if(distance>24) continue;
          other.delay=distance/13;
          other.age=0;
        }
      }
      return true;
    }
    return false;
  }

  lights(dt:number,p:V,active:boolean) {
    let note=-1;
    this.clock+=dt;
    for(let i=0;i<this.sources.length;i++) {
      const s=this.sources[i],l=s.lamp;
      const d=l.pos.distanceToSquared(p);
      const near=active && l.scale>=.6 && d<(s.near ? 24 : 17);
      if(near && !s.near && this.clock-this.lastLamp>.55) {
        note=i%7;
        this.lastLamp=this.clock;
      }
      s.near=near;
      if(!active) s.age=10;
      const t=(s.age+=dt)-s.delay;
      const pulse=t<0 ? 0 : smoothstep(t,0,.22)*(1-smoothstep(t,2.15,4.8));
      const goal=Math.max(s.base,near ? .84 : 0,pulse);
      if(goal===l.ember) continue;
      const value=active ? damp(l.ember,goal,goal>l.ember ? 9 : 1.28,dt) : s.base;
      l.ember=abs(value-goal)<.002 ? goal : value;
      this.ignition.setY(i,l.ember);
      this.ignition.needsUpdate=true;
    }
    return note;
  }

  // Use the sky shader's exact direction space so a chime stays pinned to
  // its star as the camera translates, rotates or changes field of view.
  private sky(ink:Ink,eye:V,dt:number) {
    for(const w of this.waves) {
      if(w.age>=2.45) continue;
      const t=(w.age+=dt)/2.45;
      const alpha=(1-smoothstep(t,.12,1))*smoothstep(t,0,.04);
      const c=this.center.set(w.x,w.y,-1).multiplyScalar(84).add(eye);
      for(let i=0;i<80;i++) {
        const r=84*(w.r*(.8+i%2*.23)+.135*(1-(1-t)**3));
        const a=i*PI/20+t*1.75;
        this.a.set(r*cos(a),r*sin(a),0).add(c);
        this.b.set(r*cos(a+.118),r*sin(a+.118),0).add(c);
        ink.line(this.a,this.b,.14+.085*sin(i*2.4),i%3 ? honey : blue,alpha);
      }
      // A broken, curving meteor falls from the moon.
      if(w.moon) for(let i=0;i<72;i++) {
        const u=t-i*.0036;
        if(u<0) break;
        this.b.set(-u*68,-u*(6+26*u),u*8).add(c);
        if(i) ink.line(this.a,this.b,.25*(1-i/79),i%4 ? pearl : blue,alpha*(1-i/73));
        else ink.line(this.b,this.b,1.32,pearl,alpha);
        this.a.copy(this.b);
      }
    }
  }

  draw(ink:Ink,dt:number,time:number,eye:V,p:V,quiet:boolean) {
    this.sky(ink,eye,dt);
    if(quiet) {
      if(!this.rest) for(let i=0;i<this.motes.length;i++) {
        this.motes[i].set(3.6*cos(i*2.4),.44+.27*sin(i),3.6*sin(i*2.4)).add(p);
      }
      this.rest+=dt;
      this.scatter=0;
    } else this.scatter+=dt;
    if(this.scatter>1.8) {this.rest=0;return false;}
    if(this.rest<.68) {if(!quiet) this.rest=0;return false;}
    const k=smoothstep(this.rest,.68,2.85);
    const glow=k*(1-smoothstep(this.scatter,.35,1.8));
    for(let i=0;i<this.motes.length;i++) {
      const a=i*2.4+time*(.97+.31*sin(i)),m=this.motes[i];
      const r=1.1+.47*sin(time*1.86+i);
      if(quiet) {
        this.c.set(r*cos(a),1.21+.56*sin(a*1.62+i)+.25*sin(time*3+i),r*sin(a)).add(p);
        m.lerp(this.c,1-Math.exp(-dt*(1.72+.6*sin(i))));
      } else {
        m.x+=dt*1.7*cos(i*2.4);m.y+=dt*(1.64+.7*sin(i));m.z+=dt*1.7*sin(i*2.4);
      }
      const v=glow*(.71+.27*sin(time*4.18+i*9.4));
      ink.line(m,m,.19,i%4 ? honey : blue,.51*v);
      ink.line(m,m,.055,pearl,v*1.72);
    }
    return quiet && this.rest>=2.3 && this.rest-dt<2.3;
  }
}
