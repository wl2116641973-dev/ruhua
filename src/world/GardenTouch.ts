import * as T from 'three';
import type { MonetWorld } from './MonetWorld';
import type { Blossom } from './GardenBloom';
import { bamboo,ground,soil,studio } from './GardenTerrain';
import { GardenWings } from './GardenWings';
import { arch,front,railHeight } from '../gameplay/MonetCG';

const V=T.Vector3;
const {sin,cos,abs,PI,hypot}=Math;
const {damp,clamp,smoothstep}=T.MathUtils;
const gold=0xffd981,lavender=0xdcaef9;
const islets=[[44,53,56,52],[-50,-43,-54,-33],[-5,88,5,87]];
const glassY=ground(studio.x,studio.z);

// All motion is on the garden clock. No DOM listeners, timeouts or private
// animation loops survive the return to the gallery.
export class GardenTouch {
  readonly wings=new GardenWings();
  private readonly tips=new Map<number,T.Vector3[]>();
  private readonly a=new V();
  private readonly b=new V();
  private readonly last=new V();
  private readonly leaves=Array.from({length:42},()=>({p:new V(),age:10,color:0,phase:0}));
  private cursor=0;
  private leafDelay=0;
  private bridgeDelay=0;
  private quiet=0;
  private lift=0;
  private windSong=false;
  private readonly swifts=islets.map(()=>({alarm:0,dipped:false}));
  private readonly visit={p:new V(),from:new V(),trail:[] as Blossom[],index:0,age:0,span:0,yaw:0,clicked:false};
  private waiting=0;
  private playing=false;
  private lastKey=-10;
  constructor(private garden:MonetWorld) {
    garden.group.add(this.wings.mesh);
  }
  private key(x:number,z:number) { return Math.floor(x/2)+256*Math.floor(z/2); }
  tip(x:number,y:number,z:number) {
    const k=this.key(x,z);
    let list=this.tips.get(k);
    if(!list) this.tips.set(k,list=[]);
    list.push(new V(x,y,z));
  }
  plant() {
    for(const b of this.garden.bloom.buds) if(b.kind!=='lily') this.tip(b.point.x,b.point.y,b.point.z);
  }
  clear() {
    this.tips.clear();
    this.visit.trail.length=0;
  }

  // Choose real flower heads in the clicked ray, with the nearer flower
  // occluding a farther one. A click through the deck never reaches a lily.
  tap(ray:T.Ray,visitor:T.Vector3) {
    const {origin,direction}=ray,t=this.garden.light.clock.value;
    const side=Math.sign(origin.z-studio.z);
    if(abs(visitor.x-studio.x)<20 && abs(visitor.z-studio.z)<19 && direction.z*side<-.01) {
      const z=studio.z+side*4.454,d=(z-origin.z)/direction.z;
      const p=ray.at(d,this.a);
      const col=Math.round((p.x-studio.x)/2.61),x=studio.x+2.61*col;
      const y=glassY+(p.y-glassY>3.01?4.31:1.71);
      if(d>0 && p.distanceToSquared(visitor)<196 && abs(col)<=3 && abs(p.x-x)<.58 && abs(p.y-y)<.9 &&
         this.garden.solids.sweepClear(origin,this.b.copy(p).addScaledVector(direction,-.04),.003)) {
        if(t-this.lastKey>.095) {
          this.lastKey=t;
          this.garden.light.pane.value.set(x,y,z,t);
          this.garden.pond.sound?.('pane',col+3);
          if(side>0) this.shed(this.b.set(x,glassY+1.27,z+.42),5,0xffad91);
        }
        return true;
      }
    }
    let best:Blossom|undefined,near=Infinity;
    for(const bud of this.garden.bloom.buds) {
      const p=bud.point;
      if(p.distanceToSquared(visitor)>11**2) continue;
      const lily=bud.kind==='lily';
      const head=this.a.copy(p);
      head.y+=lily?.16:.09;
      if(!lily) {
        // Follow the hooked stem while its flower is still below the
        // standing hit target. Its planted point stays fixed for watering.
        const wilt=(1-this.garden.vitalityAt(p,true))*bud.height;
        const angle=2.31*p.x+3.47*p.z;
        head.x+=.58*wilt*cos(angle);
        head.z+=.58*wilt*sin(angle);
        head.y-=.6*wilt;
      }
      const u=this.b.subVectors(head,origin).dot(direction);
      if(u<0 || u>near || ray.distanceSqToPoint(head)>(lily?.295:.21)**2) continue;
      near=u;best=bud;
    }
    if(!best || this.garden.cameraDistance(origin,direction,Math.max(0,near-.58))<near-.69) return false;
    if(best.kind==='lily') this.garden.pond.touchWater(best.point,true);
    this.follow(best,true);
    return true;
  }
  // Each visit opens a different flower. The second and third are picked
  // by distance from the last landing, never by index in the seed list.
  private follow(bud:Blossom,clicked:boolean) {
    const v=this.visit;
    v.trail.length=0;
    v.trail.push(bud);
    for(let i=1;i<3;i++) {
      const prev=v.trail[i-1].point;
      let next:Blossom|undefined,best=20;
      for(const target of this.garden.bloom.buds) {
        if(target.kind!==bud.kind || v.trail.some(b=>b.point.distanceToSquared(target.point)<1.4)) continue;
        const d=target.point.distanceToSquared(prev);
        if(d>=best || abs(target.point.y-prev.y)>1.8) continue;
        if(abs(prev.x)<9 && target.point.z*prev.z<0) continue;
        if(!this.garden.solids.sweepClear(prev,target.point,.065)) continue;
        best=d;next=target;
      }
      if(!next) break;
      v.trail.push(next);
    }
    v.clicked=clicked;
    v.index=0;v.span=0;v.age=0;v.yaw=0;
    v.p.copy(bud.point);
    v.from.copy(v.p);
    this.playing=true;
    this.arrive();
  }
  private arrive() {
    const v=this.visit,bud=v.trail[v.index],p=bud.point;
    // Leave a little pollen on the departure flower. It stays fully
    // open until the next landing, then folds before the last blossom.
    if(v.index>0) this.garden.dab(v.trail[v.index-1].point,1.12);
    this.garden.dab(p,1.12);
    if(bud.kind==='lily' && v.index>0) this.garden.pond.stir(p,.53,true);
    if(v.clicked && (v.index>0 || bud.kind!=='lily'))
      this.garden.pond.sound?.('pollen',v.index*2+(bud.kind==='rose'?1:0),1-.17*v.index);
  }
  private pollinate(dt:number,time:number,p:T.Vector3,speed:number) {
    this.waiting-=dt;
    if(!this.playing && this.quiet>1.5 && this.waiting<=0) {
      this.waiting=1.6;
      let near:Blossom|undefined,best=16;
      for(const bud of this.garden.bloom.buds) {
        const d=p.distanceToSquared(bud.point);
        if(d>.81 && d<best && bud.phase>.22) { near=bud;best=d; }
      }
      if(near) this.follow(near,false);
    }
    if(!this.playing) return;
    const v=this.visit;
    if(v.p.distanceToSquared(p)>21**2) {
      this.playing=false;v.trail.length=0;return;
    }
    v.age+=dt;
    const last=v.index===v.trail.length-1;
    const hold=last ? 2.43 : .83;
    if(v.age>=v.span+hold) {
      if(last) {
        this.playing=false;this.waiting=5.2;v.trail.length=0;return;
      }
      v.age-=v.span+hold;
      v.from.copy(v.trail[v.index++].point);
      v.span=.66+.24*v.from.distanceTo(v.trail[v.index].point);
    }
    const goal=v.trail[v.index].point;
    const u=v.span?smoothstep(v.age,0,v.span):1;
    if(v.span && v.age>=v.span && v.age-dt<v.span && p.distanceToSquared(goal)<17**2) this.arrive();
    const arc=sin(PI*u),angle=Math.atan2(goal.x-v.from.x,goal.z-v.from.z);
    const running=smoothstep(speed,1.2,5.5)*(1-smoothstep(goal.distanceToSquared(p),.4,6.25));
    const perch=smoothstep(v.age-v.span,0,.56)*(1-smoothstep(v.age-v.span,hold-.32,hold));
    const q=v.p.lerpVectors(v.from,goal,u);
    const curve=v.index===2?-1:1;
    const side=curve*arc*(.43+.18*sin(6*u));
    const slope=curve*(PI*cos(PI*u)*(.43+.18*sin(6*u))+arc*1.08*cos(6*u));
    const heading=angle+Math.atan2(slope,goal.distanceTo(v.from)+.01)*arc;
    const turn=heading-v.yaw;
    v.yaw+=Math.atan2(sin(turn),cos(turn))*(1-Math.exp(-10*dt));
    q.x+=cos(angle)*side+.057*sin(4*time)*(1-perch);
    q.z-=sin(angle)*side+.047*cos(4*time)*(1-perch);
    q.y+=.57-.235*perch+arc*(1.02-.31*u+.09*sin(9*u))+.043*sin(time*6)*(1-perch)+running*.78;
    q.y=Math.max(q.y,this.garden.surfaceHeight(q.x,q.z)+.31);
    const life=smoothstep(v.index?1:v.age,0,.28)*(last?1-smoothstep(v.age-v.span,1.88,hold):1);
    const color=v.trail[0].kind==='lily'?0xffb25e:0x96deff;
    this.wings.butterfly(q,v.yaw+.24*sin(time*3)*(1-perch),time,.169*life,color,perch);
    const ink=this.garden.ink;
    ink.line(q,q,.21,color,.21*life);
    for(let i=0;i<9;i++) {
      const f=(time*.91+i*.618)%1,a=this.a.copy(q);
      a.x+=f*.22*cos(i*9);a.y-=f*.32;a.z+=f*.22*sin(i*9);
      ink.line(a,a,.022,gold,.73*life*sin(PI*f));
    }
  }
  private shed(p:T.Vector3,count:number,color:number) {
    for(let i=0;i<count;i++) {
      const k=this.cursor++,leaf=this.leaves[k%this.leaves.length];
      leaf.p.copy(p);
      leaf.phase=k*2.4;
      leaf.age=-.053*i;leaf.color=color;
    }
  }
  wisteria(p:T.Vector3,power:number) {
    if(this.bridgeDelay>0 || abs(p.x)<2.9 || abs(p.x)>8) return;
    const side=p.x>0 ? (p.x<4?-1:1) : (p.x< -5?-1:1);
    this.shed(this.a.set(p.x,arch(p.x)+railHeight-.09,side*(front+.31)),Math.ceil(4*power),lavender);
    this.bridgeDelay=.35;
  }
  private pass(dt:number,p:T.Vector3,speed:number) {
    this.leafDelay-=dt;
    this.bridgeDelay-=dt;
    if(speed<.58 || this.leafDelay>0) return;
    const cell=this.key(p.x,p.z);
    let nearest:T.Vector3|undefined,best=1.1;
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      const tips=this.tips.get(cell+i+256*j);
      if(!tips) continue;
      for(const tip of tips) {
        const d=(tip.x-p.x)**2+(tip.z-p.z)**2;
        if(d<best && tip.y>p.y+.11 && tip.y<p.y+2.05) { best=d;nearest=tip; }
      }
    }
    let cane=false;
    for(const [x,z] of bamboo) if((p.x-x)**2+(p.z-z)**2<2.56 && abs(p.y-ground(x,z))<1.9) {
      nearest=this.a.set(x,ground(x,z)+2.47,z);cane=true;break;
    }
    if(!nearest) return;
    this.leafDelay=cane?.72:.5;
    this.shed(nearest,cane?6:3,cane?0xcfdb6e:0xacd77b);
    this.garden.pond.sound?.('leaves',+cane,.36+.6*smoothstep(speed,0,6));
  }
  private fall(dt:number) {
    for(const leaf of this.leaves) {
      const t=leaf.age+=dt;
      if(t<0 || t>3.6) continue;
      const f=leaf.phase,a=this.a.copy(leaf.p);
      // Integrate a sin² descent rate. At the end of each traverse both
      // the lateral speed and sink rate vanish while the blade rolls over.
      const w=3.46+.51*cos(f),swing=w*t;
      const slide=.43*(cos(swing)-1),drift=t-sin(2*swing)/(2*w);
      const axis=f+.42*sin(f),turn=swing/PI;
      const flip=Math.floor(turn)+.5*(smoothstep(turn%1,0,.16)+smoothstep(turn%1,.84,1)-1);
      a.x+=.26*drift+slide*cos(axis);
      a.z-=slide*sin(axis);
      a.z+=leaf.color===lavender?Math.sign(leaf.p.z)*(.27*drift+.15):.16*drift;
      a.y-=drift*(1.06+.19*sin(f))+.055*drift*drift;
      const water=soil(a.x,a.z)<-.03;
      const floor=water?.04:this.garden.surfaceHeight(a.x,a.z);
      if(a.y<=floor+.012) {
        if(water && leaf.color===lavender) this.garden.pond.ring(a,.38);
        leaf.age=10;continue;
      }
      const s=.093*smoothstep(t,0,.12)*(1-smoothstep(t,2.8,3.6))*smoothstep(a.y-floor,0,.19);
      this.wings.leaf(a,axis+.24*sin(swing),PI*flip+.58*sin(swing),s,leaf.color,.27*cos(swing));
      if(leaf.color!==lavender) this.garden.ink.line(a,a,.042,0xeaffde,.53*(1-t/3.6));
    }
  }

  // The three strokes share a single envelope, fading into a shallow V.
  swift(p:T.Vector3,yaw:number,bank:number,time:number,id:number,scale:number) {
    const beat=T.MathUtils.euclideanModulo(time*(3.94+.12*id)+id*1.73,5);
    const tuck=1-smoothstep(p.y,.25,1.07);
    const drive=smoothstep(beat,0,.23)*(1-smoothstep(beat,2.78,3))*(1-tuck);
    this.wings.swift(p,yaw,bank*(1-.62*tuck),beat*2*PI,scale,drive,tuck);
  }
  private flight(dt:number,time:number,p:T.Vector3,speed:number,glide:boolean) {
    // The swifts fish on the open side of each island. The low pass
    // touches the surface once per circuit, even at a 30 Hz cadence.
    for(let k=0;k<islets.length;k++) {
      const [x,z,u,v]=islets[k],bird=this.swifts[k];
      const d=(p.x-x)**2+(p.z-z)**2;
      if(d>36**2) continue;
      const near=1-smoothstep(d,9,144);
      bird.alarm=damp(bird.alarm,near*smoothstep(speed,1.8,5.4),speed>2?6:1.35,dt);
      const circle=.91*time+2.4*k,r=3.26+.62*near;
      const low=1-cos(circle),alert=bird.alarm;
      const q=this.a.set(u+r*sin(circle),.146+low*.89+alert*2.6,v+r*cos(circle));
      q.y=Math.max(q.y,this.garden.surfaceHeight(q.x,q.z)+.105);
      const dipping=q.y<.18 && soil(q.x,q.z)<-.06;
      if(dipping && !bird.dipped) this.garden.pond.stir(q,.49,true);
      bird.dipped=dipping;
      this.swift(q,circle+PI/2,-.31,time,k,.36);
      if(q.y<.6) this.garden.ink.line(q,q,.13,0xcdfbe8,.43*(1-smoothstep(q.y,.14,.57)));
    }
    const thermal=glide?this.garden.updraft(p):0;
    this.lift=damp(this.lift,clamp(thermal,0,1),thermal>.35?3:1.54,dt);
    if(this.lift>.62 && !this.windSong) { this.windSong=true;this.garden.pond.sound?.('lift',0); }
    if(this.lift<.1) this.windSong=false;
    if(this.lift<.015) return;
    if(glide) this.garden.ink.swirl(p,this.lift,dt,0xffadc9);
    // Only above the crowns: a pair of swifts banks on the same column,
    // opening the formation as lift falls away near the top.
    const high=smoothstep(p.y-this.garden.surfaceHeight(p.x,p.z),8,13);
    if(high>0) for(let i=-1;i<=1;i+=2) {
      const phase=1.86*time+i*1.56,r=2.63+2.24*(1-this.lift);
      const q=this.a.set(p.x+r*sin(phase),p.y+1.61+.51*i+.34*sin(time*2+i),p.z+r*cos(phase));
      const s=.39*high*smoothstep(this.lift,.1,.55);
      this.swift(q,phase+PI/2,-.43,time,i+4,s);
    }
    for(let i=0;i<23;i++) {
      const f=(.61*time+i*.618)%1,yaw=f*4.4+i*2.4,r=1.53+.48*sin(i*9+f*2);
      const q=this.a.set(p.x+r*sin(yaw),p.y-.37+f*3.37,p.z+r*cos(yaw));
      const w=sin(PI*f)*Math.sqrt(this.lift)*smoothstep(q.y-this.garden.surfaceHeight(q.x,q.z),0,.55);
      this.wings.leaf(q,yaw,3*f,.184*w,i%3?gold:0xffadb8);
      this.b.set(q.x-.22*cos(yaw),q.y-.16,q.z+.22*sin(yaw));
      this.garden.ink.line(q,this.b,.064,gold,.91*w);
    }
  }
  update(dt:number,time:number,p:T.Vector3,speed:number,visible:boolean,glide:boolean) {
    const {visitor,dragWake}=this.garden.light;
    const wake=dragWake.value,v=visitor.value;
    this.wings.begin();
    if(!visible) {
      this.garden.meadow.reset();
      this.garden.light.pane.value.w=-100;
      v.w=this.lift=this.quiet=0;
      this.windSong=this.playing=false;
      this.visit.trail.length=0;
      for(const leaf of this.leaves) leaf.age=10;
      this.wings.finish();return;
    }
    if(!v.w || p.distanceToSquared(this.last)>9) {
      wake.set(p.x,p.z,0,0);
      this.last.copy(p);
      this.quiet=0;
    }
    const stride=this.b.subVectors(p,this.last);
    stride.y=0;
    stride.multiplyScalar(1/Math.max(.001,stride.length(),dt*6));
    wake.set(damp(wake.x,p.x,6,dt),damp(wake.y,p.z,6,dt),
      damp(wake.z,stride.x,9,dt),damp(wake.w,stride.z,9,dt));
    v.set(p.x,p.y,p.z,damp(v.w,1,9,dt));
    this.last.copy(p);
    this.quiet=speed<.24 && !glide?this.quiet+dt:0;
    this.pass(dt,p,speed);
    this.pollinate(dt,time,p,speed);
    this.fall(dt);
    this.flight(dt,time,p,speed,glide);
    this.garden.meadow.update(time,dt);
    this.wings.finish();
  }
}
