import { type Mesh, Color, NormalBlending, MathUtils, Quaternion, Vector3 as V } from 'three';
import { oilPot } from '../art/OilPot';
import { oils } from '../art/MissingStrokes';
import { Ink } from '../world/WindAtlas';

export const pigments = [
  {id:'bridge', place:'西溪浅滩', name:'钴蓝', color:oils[0].color, motif:'旋涡', at:.33, echo:'旋涡里的蓝，正沿你的脚印流淌。'},
  {id:'wheat', place:'东坡麦田', name:'麦金', color:oils[1].color, motif:'弯月', at:.46, echo:'月牙的金，落在了脚边的花上。'},
  {id:'tower', place:'村后花径', name:'星白', color:oils[2].color, motif:'晨星', at:.25, echo:'晨星的光，跟着你的脚步亮了。'},
] as const;
export type PigmentId=typeof pigments[number]['id'];
export type Pigment={id:PigmentId;place:string;name:string;color:number;motif:string;at:number;echo:string};
export type Sites=Record<PigmentId,V>;
const {sin,cos,hypot,PI}=Math;
const {smoothstep,clamp}=MathUtils;
const up=new V(0,1,0);
const takeoff=.15,arrival=.52;

export class Pigments {
  readonly order:PigmentId[]=[];
  readonly ink=new Ink(true);
  readonly tubes:Mesh[];
  private readonly colours:number[];
  private age=0;
  private readonly a=new V();
  private readonly b=new V();
  private readonly center=new V();
  private readonly palm=new V();
  private receiving=false;
  private readonly spin:number[];
  private readonly tilt=new Quaternion();
  private readonly align=new Quaternion();
  private readonly axis=new V();
  private readonly outside=new V();
  private readonly origin=new V();
  private readonly destination=new V();
  private departed=false;

  // All three sites are reachable on foot. The spire retains its own air column.
  constructor(readonly sites:Sites,readonly lift:V,readonly palette:readonly Pigment[]=pigments,
    create:(i:number,p:Pigment)=>Mesh=(i,p)=>oilPot(i,p.color)) {
    // Keep the original hue while deepening the paint on the collectible.
    this.colours=palette.map(p=>{
      const c=new Color(p.color);
      return c.offsetHSL(0,.19,palette===pigments?0:-.055).getHex();
    });
    this.spin=palette.map(()=>0);
    this.tubes=palette.map((p,i)=>create(i,{...p,color:this.colours[i]}));
    // Tint the halo over the landscape before drawing the opaque vessels.
    this.ink.mesh.material.blending=NormalBlending;
    this.ink.mesh.name='失落的颜料 · 三色笔触';
    this.draw(0,0,sites.bridge);
  }
  resume(order:readonly PigmentId[]) {
    this.order.splice(0,this.order.length,...order);
    this.age=1;
  }
  get full() { return this.order.length===this.palette.length; }
  get next() { return !this.order.includes('wheat') ? 'wheat' : !this.order.includes('bridge') ? 'bridge' : this.full ? undefined : 'tower'; }

  collect(p:V) {
    for(const pigment of this.palette) {
      const {id}=pigment,q=this.sites[id];
      if(this.order.includes(id) || Math.abs(p.y-q.y)>1.45) continue;
      if(hypot(p.x-q.x,p.z-q.z)>1.54) continue;
      this.order.push(id);
      this.age=0;
      this.receiving=this.departed=false;
      return pigment;
    }
  }

  receive(point:V) {
    this.palm.copy(point);
    this.receiving=true;
  }

  // Re-sample the same path for the vessel and every delayed bristle.
  // Lock the outer arc on departure, but keep tracking a running hand.
  private along(out:V,t:number) {
    if(t<=0) return out.copy(this.origin);
    if(t>=1) return out.copy(this.destination);
    const u=t*t*t*(4-3*t),arc=sin(PI*t),phase=5.16*t-.81;
    out.lerpVectors(this.origin,this.destination,u)
      .addScaledVector(this.outside,arc*(.423+.208*cos(phase)));
    out.y+=arc*(.49+.177*sin(phase));
    return out;
  }

  private orbit(k:number,color:number,time:number,near:number,scale:number,player:V) {
    const {ink,a,b,center:c}=this;
    const clock=time+this.spin[k];
    const yaw=Math.atan2(player.z-c.z,player.x-c.x);
    for(let i=0;i<16;i++) {
      const f=i/16,angle=2*PI*f;
      let light=.74;
      if(k===0 && this.palette!==pigments) {
        // Broken horizontal glints float up through the haze over Monet's bridge.
        const h=(i*.618+clock*.18)%1,t=i*2.4+.48*clock;
        const r=scale*(.34+.22*sin(i*1.76+h*PI));
        a.set(r*cos(t),scale*(h-.5)*1.19,r*sin(t));
        b.copy(a);
        b.x+=scale*(.064+.08*sin(h*PI));
        b.y+=.023*scale*cos(t);
        light*=.62*sin(PI*h);
      } else if(k===0) {
        // Two intertwined streams wrap the blue slip.
        const h=(Math.floor(i/2)/8+clock*.32)%1,t=h*6.94+PI*(i%2)-clock*1.54;
        const r=scale*(.36+.241*sin(PI*h));
        a.set(r*cos(t),scale*(h-.5)*1.43,r*sin(t));
        b.set(r*cos(t+.357),a.y+.069*scale,r*sin(t+.357));
        light*=sin(PI*h);
      } else if(k===1) {
        const f=(i/16+clock*.207)%1,t=4.58*(f-.5);
        const r=scale*(.61+.079*sin(2.2*clock));
        const side=r*(cos(t)-.26),edge=r*(cos(t+.289)-.26);
        a.set(-sin(yaw)*side,r*sin(t),cos(yaw)*side);
        b.set(-sin(yaw)*edge,r*sin(t+.289),cos(yaw)*edge);
        light*=1.28*sin(PI*f);
      } else {
        const t=angle+.29*clock,flare=.5+.5*cos(3.65*clock-4*angle);
        const r=scale*(.29+.17*flare),len=scale*(.068+.295*flare**2);
        a.set(-sin(yaw)*cos(t),sin(t),cos(yaw)*cos(t));
        b.copy(a).multiplyScalar(r+len);
        a.multiplyScalar(r);
        light*=.47+.57*flare;
      }
      ink.line(a.add(c),b.add(c),(.047+.024*light)*scale,color,light*scale);
    }
    if(near<=0) return;
    const dir=this.axis.subVectors(player,c);
    dir.y+=1.18;
    dir.clampLength(0,1.28);
    for(let i=0;i<4;i++) {
      const h=(i*.25+.72*clock)%1;
      a.copy(c).addScaledVector(dir,h);
      a.y+=.12*sin(h*PI);
      b.copy(a).addScaledVector(dir,.175);
      ink.line(a,b,.028,color,.6*near*sin(PI*h));
    }
  }

  private trail(color:number,t:number) {
    const {ink,a,b}=this;
    for(let i=0;i<16;i++) {
      const lag=.008*(i%5),phase=i*2.4+4*t;
      const life=1-smoothstep(t,1+lag,1.29+lag);
      if(!life) continue;
      for(let j=0;j<=6;j++) {
        const f=j/6,at=t-lag-f*(.221+.012*(i%6));
        const r=(.039+.109*f)*(1-.59*smoothstep(at,.67,1));
        this.along(a,at);
        a.x+=r*cos(phase-f);
        a.y+=r*sin(phase-f);
        a.z+=r*sin(phase*2+f);
        if(j) ink.line(b,a,.048-.028*f,i%5 ? color : 0xffedc4,
          .55*life*(1-.84*f)*smoothstep(at,-.045,.18));
        b.copy(a);
      }
    }
  }

  private bloom(color:number,u:number) {
    const {ink,a,b,center:c}=this;
    const out=1-(1-u)**3,fade=1-smoothstep(u,.17,1);
    for(let i=0;i<16;i++) {
      const t=2*PI*i/16+.39*out,r=out*(.49+.063*sin(5*t));
      const h=.147*out*sin(t)+.113*u;
      a.set(c.x+r*cos(t),c.y+h,c.z+r*sin(t));
      b.set(c.x+.62*r*cos(t-.21),c.y+h-.027,c.z+.62*r*sin(t-.21));
      ink.line(a,b,.093-.046*out,color,fade*.95);
      a.y+=u*(.245+.25*sin(2.4*i)**2);
      b.copy(a); b.y+=.063*fade;
      ink.line(a,b,.039,i%3 ? color : 0xfff7d8,fade);
    }
  }

  draw(dt:number,time:number,player:V) {
    const ink=this.ink,a=this.a,b=this.b,c=this.center;
    ink.mesh.count=0;
    this.age+=dt;
    for(let k=0;k<this.palette.length;k++) {
      const {id}=this.palette[k],color=this.colours[k],tube=this.tubes[k];
      const taken=this.order.includes(id);
      tube.visible=!taken || (id===this.order.at(-1) && this.age<.72);
      if(!tube.visible) continue;
      const q=this.sites[id],age=taken ? this.age : 0;
      const distance=player.distanceTo(q),near=1-smoothstep(distance,1.5,8.5);
      this.spin[k]+=dt*.59*near;
      const t=(age-takeoff)/(arrival-takeoff);
      const swell=smoothstep(age,.061,takeoff),sink=smoothstep(age,0,.061)*(1-swell);
      const melt=smoothstep(age,arrival,.72);
      const travel=smoothstep(t,0,1);
      c.copy(q);
      c.y+=(id==='wheat' ? 1.81 : 1.37)+.079*sin(time*1.87+k)-.12*sink+.193*swell;
      tube.rotation.set(.18+.055*sin(time*1.3+k),time*.27+k*2.63+this.spin[k]+travel*5.7,
        .09*cos(time*1.7+k),'YXZ');
      this.axis.set(player.z-q.z,0,q.x-player.x).normalize();
      if(this.axis.lengthSq()) tube.quaternion.premultiply(this.tilt.setFromAxisAngle(this.axis,
        near*(.19+.027*sin(3*time))*(1-travel)));
      let stretch=0;
      if(taken && age>=takeoff) {
        if(this.receiving) this.destination.copy(this.palm);
        else this.destination.copy(player).y+=1.51;
        if(!this.departed) {
          this.departed=true;
          this.origin.copy(c);
          this.outside.subVectors(this.destination,player).setY(0);
          if(this.outside.lengthSq()<.001) this.outside.set(1,0,0);
          this.outside.normalize();
        }
        this.along(c,t);
        if(t<1) {
          const tangent=this.along(this.axis,t+.013).sub(this.along(b,t-.013));
          const speed=clamp(tangent.length()/.074,0,1)*smoothstep(t,0,.28)*(1-smoothstep(t,.86,1));
          stretch=.197*speed;
          if(speed) {
            tangent.normalize();
            // Tilt the spinning vessel about its own current axis. Blending
            // absolute rotations would unwind the spin at a half-turn.
            this.align.setFromUnitVectors(b.copy(up).applyQuaternion(tube.quaternion),tangent);
            tube.quaternion.premultiply(this.tilt.identity().slerp(this.align,.84*speed));
          }
        }
        this.trail(color,t);
        if(age>=arrival) this.bloom(color,(age-arrival)/(.72-arrival));
      } else {
        this.orbit(k,color,time,near*(1-swell),1-.93*smoothstep(age,0,takeoff),player);
      }
      const size=(1.19-.112*sink+.19*swell-.79*travel)*(1-melt);
      tube.position.copy(c);
      tube.scale.set(1-stretch*.43,1+stretch,1-stretch*.43).multiplyScalar(size);
      if(this.palette===pigments && id==='tower' && !taken) {
        const q=this.lift;
        // Nearby flecks turn with the lift. Fade before they merge into
        // a single bright vertical streak beside the distant steeple.
        const presence=1-MathUtils.smoothstep(player.distanceToSquared(q),14*14,26*26);
        if(presence) for(let i=0;i<48;i++) {
          const h=(i*.618+time*.251)%1,t=i*2.4+h*5.7;
          const radius=.76+.34*sin(4*h+i*.41);
          a.set(q.x+radius*cos(t),q.y-8.1+9*h,q.z+radius*sin(t));
          b.set(a.x-.16*sin(t),a.y+.19,a.z+.16*cos(t));
          ink.line(a,b,.052,i%3 ? color : 0x8ddaff,.68*presence*sin(h*Math.PI));
        }
      }
      // The same depth-tested brush as the tube halo. No screen-space marker.
      const far=taken ? 0 : smoothstep(distance,10,32)*(1-smoothstep(distance,68,98));
      if(far>0) {
        const h=2.2+far*3.1,light=far*(.82+.13*sin(1.5*time+k));
        a.copy(c);a.y+=.26;
        b.copy(a);b.y+=h;
        ink.line(a,b,.32,color,.18*light);
        ink.line(a,b,.094,0xffedbd,.32*light);
        b.y-=.18+.14*sin(time+k);
        ink.line(b,b,.52,0xffefce,.58*light);
      }
      const mist=this.palette!==pigments && id==='bridge';
      const radius=(1.55-.72*swell+.397*travel)*(1-melt);
      const opacity=(.39+.17*swell)*(1-melt);
      if(mist) ink.line(c,c,radius*1.24,0xbbead9,opacity*.22);
      ink.line(c,c,radius,color,opacity*(mist ? .54 : 1));
    }
    ink.finish();
  }
}

// Sample by distance, so an idle camera, a paused letter and frame-rate
// changes cannot accumulate turns. Measure progress against every open site.
export class LostTrail {
  private readonly last=new V();
  private readonly origin=new V();
  private readonly best=new Map<PigmentId,number>();
  private heading?:number;
  private turn=0;
  private distance=0;
  private stalled=0;
  private segment=0;
  private cooldown=0;
  private yaw?:number;
  private spin=0;
  reset() {
    this.best.clear();
    this.stalled=this.segment=this.distance=this.turn=0;
    this.heading=undefined;
    this.spin=0;
    this.yaw=undefined;
  }
  private suggest() {
    this.reset();
    this.cooldown=85;
    return true;
  }
  update(dt:number,p:V,paint:Pigments,yaw=0) {
    this.cooldown=Math.max(0,this.cooldown-dt);
    if(paint.full) return false;
    // Yaw is continuous in the controller. Two sustained turns count, while
    // looking left then right cancels out and a stop lets the signal decay.
    this.spin=this.spin*Math.exp(-.064*dt)+yaw-(this.yaw??yaw);
    this.yaw=yaw;
    if(!this.best.size) {
      this.last.copy(p);
      this.origin.copy(p);
      for(const {id} of pigments) if(!paint.order.includes(id)) this.best.set(id,p.distanceTo(paint.sites[id]));
      return false;
    }
    this.segment+=dt;
    const dx=p.x-this.last.x,dz=p.z-this.last.z,d=hypot(dx,dz);
    if(d<.55) return !this.cooldown && Math.abs(this.spin)>8.6 && this.suggest();
    this.spin=0;
    const angle=Math.atan2(dx,dz);
    if(this.heading!==undefined) {
      const da=angle-this.heading;
      this.turn+=Math.abs(Math.atan2(sin(da),cos(da)));
    }
    this.heading=angle;
    this.distance+=d;
    this.stalled+=Math.min(this.segment,.5);
    this.segment=0;
    this.last.copy(p);
    for(const [id,best] of this.best) {
      const gap=p.distanceTo(paint.sites[id]);
      if(gap<best-2) { this.best.set(id,gap); this.stalled=0; }
    }
    const displacement=p.distanceTo(this.origin);
    const looping=this.distance>=8 && this.turn>5.55 && displacement<this.distance*.35;
    if(displacement>15 || this.distance>80) {
      this.origin.copy(p);
      this.turn=this.distance=0;
    }
    if(this.cooldown || (!looping && this.stalled<32)) return false;
    return this.suggest();
  }
}
