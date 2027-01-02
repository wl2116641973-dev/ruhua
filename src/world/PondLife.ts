import * as T from 'three';
import { arch,front,railHeight } from '../gameplay/MonetCG';
import { pondMarks,Part } from './WaterFauna';
import { barque,boardingPlanks } from './GardenCraft';
import { bellX } from './GardenMemories';
import { bank,shore,soil } from './GardenTerrain';
import type { MonetWorld } from './MonetWorld';

const {sin,cos,abs,PI,hypot}=Math;
const {clamp,smoothstep,damp}=T.MathUtils;
const V=T.Vector3;
const C=cos(barque.yaw),S=sin(barque.yaw);
const ivory=0xfff5ca,mint=0x8fffdf,rose=0xff9fc3;
export type PondSound='skip'|'bell'|'koi'|'board'|'drop'|'wings'|'timber'|'wade'|'grass'|'soil'|'stone'|'leaves'|'pane'|'pollen'|'lift';
const bays=[[61,43],[-65,-38],[0,-86],[6,84]];
function carp(x:number,z:number,i:number) {
  return {p:new V(x,-.21,z),angle:i*1.3,tail:i,speed:.5,chasing:false,flee:0};
}

// The top of the landing is 24 cm above water. Feather the last few
// centimetres at the gunwale to stay below the controller's step limit.
export function boatHeight(boat:T.Group,x:number,z:number) {
  const dx=x-barque.x,dz=z-barque.z;
  if(abs(dx)>1.7 || abs(dz)>2.1) return 0;
  const u=C*dx-S*dz,v=S*dx+C*dz;
  const edge=.66*(1-.97*(v/1.96)**2)-abs(u);
  if(edge<-.065 || abs(v)>1.86) return 0;
  return .393+boat.position.y+u*boat.rotation.z-v*boat.rotation.x-.137*(1-smoothstep(edge,-.065,.096));
}
export function landing(x:number,z:number) {
  if(abs(x+6.364)<1.26 && abs(z-7.62)<.87) return true;
  if(abs(z-barque.z)>.5 || x>=barque.x) return false;
  return boardingPlanks.some(p=>x>=p.start && x<=p.end && abs(z-p.z)<=p.halfWidth+1e-6);
}

export class PondLife {
  readonly fish=Array.from({length:12},(_,i)=>carp(2.24*sin(i*2.31),10.4*cos(i*1.24)+1,i));
  readonly coves=bays.map(([x,z])=>Array.from({length:5},(_,i)=>carp(x+1.4*sin(i*2.4),z+1.4*cos(i*2.4),i)));
  readonly flies=Array.from({length:10},(_,i)=>({
    p:new V(4*sin(i*4),.4,11*cos(i*2.14)+1),startle:0,
  }));
  private readonly marks=pondMarks(352);
  private readonly brush=new T.Object3D();
  private readonly dye=new T.Color();
  private readonly a=new V();
  private readonly b=new V();
  private readonly lure=new V();
  private readonly rings=Array.from({length:16},()=>({p:new V(),age:8,r:0,lotus:false}));
  private ringIndex=0;
  private readonly drops=Array.from({length:72},()=>({p:new V(),v:new V(),age:9}));
  private dropIndex=0;
  private readonly foot=new V();
  private lastStrike=-10;
  private heel=0;
  private trim=0;
  private load=0;
  private still=0;
  private nextWake=0;
  private readonly spray=Array.from({length:42},()=>({p:new V(),age:4,x:0,z:0}));
  private sprayIndex=0;
  private lastMist=0;
  private readonly lastFoot=new V();
  readonly flight=new V();
  private readonly velocity=new V();
  private readonly trail=Array.from({length:18},()=>new V());
  private trailCount=0;
  private duration=0;
  private fishDelay=0;
  private catchTime=0;
  private rock=10;
  private petalAge=9;
  private petalX=0;
  private petalZ=0;
  private rang=false;
  private showered=false;
  private pursuit=0;
  private bellDelay=0;
  aboard=false;
  skips=0;
  flying=false;
  sound?:(event:PondSound,step:number,weight?:number)=>void;

  constructor(private garden:MonetWorld) {
    this.marks.name='池上 · 红白锦鲤、薄翅与落藤';
    this.marks.frustumCulled=false;
    this.marks.count=0;
    this.marks.setColorAt(0,this.dye);
    this.marks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.marks.instanceColor!.setUsage(T.DynamicDrawUsage);
    garden.group.add(this.marks);
  }
  private mark(x:number,y:number,z:number,w:number,h:number,d:number,c:number,yaw:number,roll=0,role=Part.Petal,phase=0) {
    const ob=this.brush,m=this.marks;
    ob.position.set(x,y,z);
    ob.scale.set(w,h,d);
    ob.rotation.set(0,yaw,roll,'YXZ');
    ob.updateMatrix();
    m.geometry.attributes.organ.setXY(m.count,role,phase);
    m.setMatrixAt(m.count,ob.matrix);
    m.setColorAt(m.count++,this.dye.setHex(c));
  }
  ring(p:T.Vector3,r:number) {
    const wave=this.rings[this.ringIndex++%this.rings.length];
    wave.p.copy(p);
    wave.r=r;
    wave.lotus=false;
    wave.age=0;
    const ripples=this.garden.light.ripples.value;
    ripples[(this.ringIndex-1)%ripples.length].set(p.x,p.z,this.garden.light.clock.value,r);
    return wave;
  }
  private splash(p:T.Vector3,power:number) {
    for(let i=0;i<Math.ceil(4+power*8);i++) {
      const a=this.dropIndex*2.4,d=.52+power*(1.24+.54*sin(a*4));
      const drop=this.drops[this.dropIndex++%this.drops.length];
      const rim=.1+.17*power;
      drop.p.set(p.x+rim*cos(a),.041,p.z+rim*sin(a));
      drop.age=0;
      drop.v.set(d*cos(a),(.84+1.62*power)*(.82+.18*sin(a*13)),d*sin(a));
    }
  }
  contact(x:number,y:number,z:number,kind:'step'|'launch'|'land',force:number) {
    const t=this.garden.light.clock.value;
    if(kind==='step' && t>=this.lastStrike && t-this.lastStrike<.105) return;
    const p=this.foot.set(x,this.garden.getWalkHeight(x,z,y),z);
    if(abs(p.y-y)>.24) return;
    this.lastStrike=t;
    const power=kind==='land' ? .42+.8*force : kind==='launch' ? .48 : .22+.39*force;
    const weight=kind==='land' ? .82+.54*force : kind==='launch' ? .6 : .48+.48*force;
    const archway=abs(x)<=8.5 && abs(z)<=1.24 && p.y>=arch(x)-.15;
    const ground=this.garden.groundMaterial(p);
    if(ground==='timber') {
      const note=archway ? 3+Math.floor(5*(1-abs(x)/8.5)) : this.aboard ? 0 : 2;
      this.sound?.('timber',note,weight);
      if(archway) this.garden.touch.wisteria(p,power);
      return;
    }
    if(ground==='soil' || ground==='grass') this.garden.meadow.contact(p,kind==='step'?.31+.34*force:kind==='launch'?.84:power);
    if(ground!=='water') { this.sound?.(ground,0,weight);return; }
    this.stir(p,.31+.77*power);
    this.splash(p,power);
    this.sound?.('wade',0,power);
    if(kind==='land') this.ring(p,.53);
  }
  stir(p:T.Vector3,strength:number,ambient=false) {
    const wave=this.ring(p,strength);
    if(!ambient) this.garden.meadow.contact(p,strength,true);
    // A distant bird can startle wings, but shouldn't steal fish already
    // responding to a visitor's tap or gathering around quiet feet.
    const available=ambient ? this.pursuit<=0 && this.still<.55 : strength>=1 || this.pursuit<.55;
    if(available) {
      this.lure.copy(p);
      this.pursuit=strength>=1 ? 3.3 : 1.46;
    }
    for(const fly of this.flies) {
      const d=hypot(fly.p.x-p.x,fly.p.z-p.z);
      if(d<3+strength*2.1) fly.startle=Math.max(fly.startle,1-d*.072);
    }
    return wave;
  }
  touchWater(p:T.Vector3,flower=false) {
    if(soil(p.x,p.z)>=0 || landing(p.x,p.z) || boatHeight(this.garden.boat,p.x,p.z)>0) return false;
    // A flower gets its own smaller dab on landing. Keep the wider
    // wash for clicks in open water so it doesn't pre-open the relay.
    if(!flower) this.garden.dab(p,3.45);
    this.still=0;
    this.stir(p,1.1);
    this.splash(p,.71);
    this.sound?.('drop',0);
    return true;
  }
  private petals(x:number,z:number) {
    this.petalAge=0;
    this.petalX=x;
    this.petalZ=z<0?-front:front;
  }
  chime() {
    const p=this.garden.memories.target('windmill');
    this.garden.memories.ring();
    this.petals(bellX,front);
    this.stir(p,1.8);
    this.bellDelay=.69;
    this.sound?.('bell',0);
  }
  get canCast() { return !this.flying && this.catchTime<=0; }
  cast(p:T.Vector3,direction:T.Vector3,charge=0) {
    if(!this.canCast || hypot(direction.x,direction.z)<.001) return false;
    const v=this.velocity.set(direction.x,0,direction.z).normalize();
    const q=this.flight.copy(p);
    q.y+=1.25;
    // Find the first reachable sheet of open water, including throws
    // over the parapet or from the far bank.
    // Preserve the tap trajectory. Holding reaches farther across open water.
    const reach=Math.max(0,(charge-.12)/.88);
    let span=2.92+reach*2.4;
    while(span<15 && soil(p.x+v.x*span,p.z+v.z*span)>=0) span+=.35;
    // On a dry walk let the same brush arc water the flower borders.
    const dry=span>=15;
    if(dry) span=9.6+reach*3;
    const target=dry ? this.garden.surfaceHeight(p.x+v.x*span,p.z+v.z*span)+.06 : .047;
    this.duration=Math.max(.39,span/10,Math.sqrt(Math.max(0,q.y-target+.047)/9));
    v.multiplyScalar(span/this.duration);
    v.y=(target-q.y)/this.duration+10*this.duration;
    this.skips=this.trailCount=0;
    this.showered=this.rang=false;
    this.flying=true;
    this.sound?.('wings',0);
    return true;
  }
  private skip(dt:number) {
    const p=this.flight,v=this.velocity,ink=this.garden.waterLight;
    // Fixed maximum arc length between contacts. Keep leftover time on
    // impact so crest height and the musical rhythm survive slow frames.
    let left=dt;
    while(left>1e-7 && this.flying) {
      const h=Math.min(1/90,left,this.duration);
      left-=h;
      this.duration-=h;
      p.addScaledVector(v,h);
      p.y-=10*h*h;
      v.y-=20*h;
      if(abs(p.z)<1.94 && abs(p.x)<7.8 && !this.showered) {
        this.showered=true;
        this.petals(abs(p.x)<2.8 ? bellX:p.x,p.z);
      }
      if(!this.rang && hypot(p.x-bellX,p.z-front)<1.65) {
        this.rang=true;
        this.chime();
      }
      const floor=this.garden.surfaceHeight(p.x,p.z);
      if(this.duration>1e-7 && (floor<=.035 || p.y>floor+.032)) {
        this.garden.paintWater(p);
        continue;
      }
      p.y=Math.max(.047,floor+.012);
      this.garden.paintWater(p,true);
      if(soil(p.x,p.z)>=0) { this.flying=false; break; }
      const ripple=this.stir(p,1.45-.09*this.skips);
      this.splash(p,.83-this.skips*.095);
      this.sound?.('skip',this.skips);
      this.skips++;
      if(this.skips===6) {
        ripple.lotus=true;
        this.flying=false;
        break;
      }
      this.duration=.367*.856**(this.skips-1);
      v.multiplyScalar(.961);
      v.y=10*this.duration;
    }
    if(!this.flying) this.catchTime=.21;
    else {
      ink.line(p,p,.39,mint,1.4);
      ink.line(p,p,.135,ivory,2.4);
    }
  }
  // A full tail beat stays inside a 60 cm horizontal envelope. Check
  // the rotated hull, landing and the actual bathymetry, including the
  // steepest part of the west bank, before advancing the centre.
  clearWater(x:number,z:number) {
    const dx=x-barque.x,dz=z-barque.z;
    if(abs(C*dx-S*dz)<1.33 && abs(S*dx+C*dz)<2.65) return false;
    if(abs(x+6.364)<1.94 && abs(z-7.62)<1.55) return false;
    if(abs(x)>12 || abs(z)>20) {
      // The plotted islands and the flat pavilion apron interrupt the
      // analytic waterline. Keep the entire tail beat in the deep zone.
      if(bank(x,z)>-3.15 || hypot(x+64,z+57)<7.8) return false;
      return soil(x,z)<-.65;
    }
    if(shore(x,z)>.78) return false;
    for(let i=0;i<8;i++) {
      const a=i*PI/4;
      if(soil(x+.69*cos(a),z+.69*sin(a))>-.41) return false;
    }
    return true;
  }
  private shoal(dt:number,time:number,school:typeof this.fish,visitor:T.Vector3,rush:boolean,bay=-1) {
    const ink=this.garden.ink;
    for(let i=0;i<school.length;i++) {
      const f=school[i],p=f.p,t=time*.29+i*2.31;
      const d=hypot(p.x-this.lure.x,p.z-this.lure.z);
      const dx=p.x-visitor.x,dz=p.z-visitor.z;
      f.flee=rush && dx*dx+dz*dz<3.7 ? .61 : Math.max(0,f.flee-dt);
      const chase=f.chasing=!f.flee && this.pursuit>0 && d<(this.pursuit>1.5?8:4.5);
      // Approach different points around the light and give passing
      // neighbours room to turn without stacking their silhouettes.
      const orbit=.69+.39*(i%4);
      let x=chase ? this.lure.x+orbit*sin(t*3) : 4*sin(t);
      let z=chase ? this.lure.z+orbit*cos(t*3) : 1+9*cos(i*1.24)+2.1*cos(t);
      if(f.flee) { x=p.x+dx*2;z=p.z+dz*2; }
      else if(bay>=0 && !chase) { x=bays[bay][0]+3.7*sin(t);z=bays[bay][1]+3.4*cos(t*1.4); }
      for(const other of school) {
        if(other===f) continue;
        const dx=p.x-other.p.x,dz=p.z-other.p.z,r2=dx*dx+dz*dz;
        if(r2>.98) continue;
        const force=1.46*(.98-r2)/(.032+r2);
        x+=dx*force;z+=dz*force;
      }
      let angle=Math.atan2(x-p.x,z-p.z);
      const ahead=.53+.29*f.speed;
      const clear=(a:number)=>this.clearWater(p.x+ahead*sin(a),p.z+ahead*cos(a));
      if(!clear(angle)) {
        const sign=sin(angle-f.angle)<0?1:-1;
        for(let k=1;k<=12;k++) {
          const candidate=angle+sign*(k%2?1:-1)*Math.ceil(k/2)*PI/6;
          if(clear(candidate)) { angle=candidate;break; }
        }
      }
      const turn=Math.atan2(sin(angle-f.angle),cos(angle-f.angle));
      f.angle+=clamp(turn,-dt*4.3,dt*4.3);
      const energy=chase || f.flee ? 1 : this.garden.vitalityAt(p,true);
      f.speed=damp(f.speed,(f.flee?3.35:chase?Math.min(2.94,.5+d*.8):(.57+.23*sin(t))*(.26+.74*energy))*(1-.63*smoothstep(abs(turn),.5,2)),5,dt);
      f.tail+=dt*(1.4+4.2*energy+f.speed*3.5);
      const a=f.angle,c=cos(a),s=sin(a),size=.78+.29*sin(i*43)**2;
      let nx=p.x+s*dt*f.speed,nz=p.z+c*dt*f.speed;
      // Project an advancing nose out of the neighbour's lane; the
      // steering force alone cannot turn a fast fish in one short frame.
      for(const other of school) {
        if(other===f) continue;
        const dx=nx-other.p.x,dz=nz-other.p.z,r2=dx*dx+dz*dz;
        if(r2>=.59*.59 || r2<1e-8) continue;
        const d=Math.sqrt(r2),push=Math.min(dt*2.1,.59-d)/d;
        nx+=dx*push;nz+=dz*push;
      }
      if(this.clearWater(nx,nz)) { p.x=nx;p.z=nz; }
      else f.speed*=.5;
      p.y=-.224+.052*sin(2.4*t)+.014*cos(f.tail*.3);
      if(chase && d<1.34 && this.fishDelay<=0 && (this.still<2.3 || this.pursuit>1.25)) {
        this.fishDelay=.71;
        this.ring(p,.46);
        this.sound?.('koi',i);
      }
      const y=p.y,wag=.55*sin(f.tail),scarlet=i%3?0xe34c32:0xf08032;
      this.mark(p.x,y,p.z,.136*size,.067,.349*size,scarlet,a,0,Part.Koi,f.tail);
      this.mark(p.x,y+.044,p.z,.009,.03,.133*size,scarlet,a,0,Part.Dorsal);
      const sway=.057*size*sin(f.tail-4.9),tx=p.x-s*.287*size+c*sway,tz=p.z-c*.287*size-s*sway;
      for(const side of [-1,1]) {
        const fin=a+wag*.79+side*.38;
        this.mark(tx-.1*size*sin(fin),y,tz-.1*size*cos(fin),.046*size,.012,.145*size,scarlet,fin,0,Part.Tail);
        this.mark(p.x+size*(.128*c*side+.034*s),y,p.z+size*(.034*c-.128*s*side),
          .051*size,.009,.107*size,0xe2935c,a-side*.68,side*.21*sin(f.tail),Part.Fin);
        this.mark(p.x+size*(.224*s+.084*c*side),y+.035,p.z+size*(.224*c-.084*s*side),
          .015,.013,.016,0x363635,a,0,Part.Eye);
        this.mark(p.x+size*(.313*s+.054*c*side),y-.018,p.z+size*(.313*c-.054*s*side),
          .003,.003,.052*size,0xbf874c,a-side*.86,0,Part.Whisker);
      }
      if(chase) ink.line(p,p,.38,0xffae6e,.25);
    }
  }
  private wings(dt:number,time:number,visitor:T.Vector3,visible:boolean) {
    const ink=this.garden.ink;
    for(let i=0;i<this.flies.length;i++) {
      const fly=this.flies[i],p=fly.p,t=.82*time+i*4,alarm=fly.startle;
      const lift=sin(PI*alarm),sap=this.garden.vitalityAt(p,true);
      fly.startle=Math.max(0,alarm-dt*.51);
      const x=3.75*sin(i*4)+1.46*cos(t)+lift*sin(2*t)*1.81;
      const z=1+11*cos(i*2.14)+1.32*sin(t)+lift*cos(2*t)*1.67;
      const dx=p.x-visitor.x,dz=p.z-visitor.z;
      const near=visible && abs(p.y-visitor.y-.86)<1.21 ? 1-smoothstep(dx*dx+dz*dz,.45,2.61) : 0;
      const avoid=near*2.16/Math.max(.14,hypot(dx,dz));
      const tx=x+dx*avoid,tz=z+dz*avoid;
      const a=Math.atan2(tx-p.x,tz-p.z);
      p.x=damp(p.x,tx,4,dt); p.z=damp(p.z,tz,4,dt);
      const ceiling=abs(p.z)<1.65 && abs(p.x)<8.5 ? arch(p.x)-.56 : 3;
      p.y=Math.min(ceiling,damp(p.y,.18+sap*(.29+.23*sin(t*3))+lift*1.96+near*.81,9,dt));
      if(boatHeight(this.garden.boat,p.x,p.z)>0) p.y=Math.max(.71,p.y);
      this.mark(p.x,p.y,p.z,.028,.029,.21,i%2?0x138989:0xb36239,a,0,Part.Dragonfly);
      for(const side of [-1,1]) for(let j=0;j<2;j++) {
        const beat=(.14+.51*Math.max(lift,near,sap))*sin(42*time+i+j*.76);
        const u=.126*side*cos(beat),v=.065-j*.088;
        this.mark(p.x+u*cos(a)+v*sin(a),p.y+.126*sin(beat),p.z-u*sin(a)+v*cos(a),
          .159,.008,.039,j?0x95e8e0:ivory,a+side*(j?.42:-.23),side*beat,Part.Wing);
      }
      ink.line(p,p,.28,0x9dfff7,.046+.39*sap+.34*lift);
    }
  }
  private blossom(p:T.Vector3,age:number) {
    const ink=this.garden.waterLight,open=smoothstep(age,0,.54);
    const glow=smoothstep(age,0,.18)*(1-smoothstep(age,.46,1.17));
    const radius=.14+.93*open+.21*age;
    const a=this.a,b=this.b;
    a.set(p.x,.053,p.z);
    ink.line(a,a,.21,ivory,.9*glow);
    for(let i=0;i<6;i++) {
      const angle=i*PI/3+.17*age,x=cos(angle),z=sin(angle);
      a.set(p.x,.053,p.z);
      for(let j=1;j<=18;j++) {
        const t=j*PI/9,h=.5-.5*cos(t),u=radius*h;
        const v=radius*(.12+.15*open)*sin(t)*(.61+.39*h);
        b.set(p.x+x*u-z*v,.053,p.z+z*u+x*v);
        ink.line(a,b,.039+.027*h,h>.74?ivory:rose,glow*(.28+.55*h));
        a.copy(b);
      }
    }
  }
  private wake(dt:number,p:T.Vector3,glide:boolean) {
    const ink=this.garden.ink;
    this.lastMist-=dt;
    if(glide && this.lastMist<=0) {
      this.lastMist=.029;
      const dx=p.x-this.lastFoot.x,dz=p.z-this.lastFoot.z,d=hypot(dx,dz);
      if(d>.001 && d<2.5) {
        const w=this.spray[this.sprayIndex++%this.spray.length];
        w.p.copy(p);w.age=0;w.x=dz/d;w.z=-dx/d;
      }
    }
    this.lastFoot.copy(p);
    for(let i=0;i<this.spray.length;i++) {
      const w=this.spray[i],age=w.age+=dt;
      if(age>1.16) continue;
      for(let side=-1;side<=1;side+=2) {
        const l=side*(.43+age*1.58+.09*sin(i*20)),a=this.a,b=this.b;
        a.set(w.p.x+w.x*l,.049+.04*sin(i*7),w.p.z+w.z*l);
        b.copy(a);b.x+=.31*w.z;b.z-=.31*w.x;
        ink.line(a,b,.135,i%3?mint:rose,.71*(1-age/1.16));
        a.y+=age*(.39+.32*cos(i));b.y=a.y+.09;
        ink.line(a,b,.27+age*.3,0xd6f7ff,.19*(1-age/1.16));
      }
    }
    for(const drop of this.drops) {
      const t=drop.age+=dt;
      if(t>.68) continue;
      const {x,y,z}=drop.v,a=this.a.copy(drop.p).addScaledVector(drop.v,t);
      a.y-=4.9*t*t;
      if(a.y<.034) { drop.age=9;continue; }
      this.b.set(a.x-.023*x,a.y-.023*(y-9.8*t),a.z-.023*z);
      ink.line(a,this.b,.041,ivory,.96*smoothstep(a.y,.032,.12));
    }
    for(const wave of this.rings) {
      const age=wave.age+=dt;
      if(age>1.17) continue;
      if(wave.lotus) this.blossom(wave.p,age);
      const r=.06+age*(1.03+.72*wave.r);
      for(let i=0;i<22;i++) {
        const f=i*PI/11,t=f+.26,a=this.a,b=this.b;
        a.set(wave.p.x+r*sin(f),.045,wave.p.z+r*cos(f));
        b.set(wave.p.x+r*sin(t),.045,wave.p.z+r*cos(t));
        ink.line(a,b,.026+age*.021,i%4?mint:ivory,(.44+.27*sin(3*f+age*4))*Math.min(1,wave.r)*(1-age/1.17));
      }
    }
  }
  // A hidden traveller can still have a cast in flight. Only the cut
  // to the film retires the transient marks.
  settle() {
    this.flying=false;
    this.catchTime=this.pursuit=this.still=0;
    this.petalAge=9;
    for(const drop of this.drops) drop.age=9;
    for(const w of this.spray) w.age=4;
    for(const w of this.rings) w.age=8;
    for(const r of this.garden.light.ripples.value) r.z=-100;
  }
  update(dt:number,time:number,p:T.Vector3,visible:boolean,step:boolean,glide:boolean,speed=0) {
    this.marks.count=0;
    this.catchTime-=dt;
    this.rock+=dt;
    this.bellDelay-=dt;
    const boat=this.garden.boat,deck=boatHeight(boat,p.x,p.z);
    const on=visible && deck>0 && abs(p.y-deck)<.13;
    if(on!==this.aboard) {
      this.aboard=on;
      this.rock=0;
      if(on) {
        this.stir(boat.position,1.49);
        this.sound?.('board',0);
      } else this.ring(boat.position,1.09);
    }
    const sway=Math.exp(-1.46*this.rock)*sin(7.35*this.rock);
    const dx=p.x-barque.x,dz=p.z-barque.z;
    this.heel=damp(this.heel,on?clamp(C*dx-S*dz,-.55,.55):0,5.3,dt);
    this.trim=damp(this.trim,on?clamp(S*dx+C*dz,-1.45,1.45):0,4.6,dt);
    this.load=damp(this.load,+on,6,dt);
    boat.position.y=.012*sin(time*1.6)-.042*sway-.018*this.load;
    boat.rotation.set(.009*sin(time*1.96)+.042*sway+.017*this.trim,barque.yaw,.016*sin(time*1.41)+.084*sway-.081*this.heel,'YXZ');
    this.nextWake-=dt;
    if(glide && this.nextWake<=0) {
      this.nextWake=.19;
      this.ring(p,.45+.52*(1-smoothstep(p.y,.18,1.27)));
    }
    const quiet=visible && speed<.23 && p.y<.14 && this.garden.groundMaterial(p)==='water';
    this.still=quiet?this.still+dt:0;
    if(this.still>1.28 && this.pursuit<=0) {
      this.lure.copy(p);
      this.pursuit=1.25;
    }
    if(step) this.stir(p,.69);
    if(this.flying) this.skip(dt);
    const ink=this.garden.ink;
    if(this.flying || this.catchTime>0) {
      const fade=this.flying?1:this.catchTime/.21;
      for(let i=this.trailCount;i>0;i--) {
        const a=this.trail[i-1],b=i===1?this.flight:this.trail[i-2];
        this.garden.waterLight.line(a,b,.097,i%4?mint:rose,fade*(1-i/19));
        if(i<this.trail.length) this.trail[i].copy(a);
      }
      this.trail[0].copy(this.flight);
      this.trailCount=Math.min(this.trail.length,this.trailCount+1);
    }
    const age=this.petalAge+=dt;
    if(age<3.7) {
      const target=this.garden.memories.target('windmill');
      if(this.bellDelay>0) {
        const f=1-this.bellDelay/.69;
        this.a.copy(target).y*=smoothstep(f,0,.68);
        this.a.x+=.31*sin(2*PI*f);
        ink.line(this.a,this.a,.41,ivory,1.3*sin(PI*f));
      }
      for(let i=0;i<42;i++) {
        const t=age-.016*i;
        if(t<0 || t>2.97) continue;
        const x=this.petalX+1.14*sin(i*24),z=this.petalZ;
        const y=arch(x)+railHeight-.42*cos(i)**2-t*(1.32+.17*sin(i*4));
        this.mark(x+.36*t+.24*sin(t*4+i),Math.max(.049,y),z+Math.sign(z)*(.26*t+.21+.18*cos(i+t*5)),
          .068,.014,.037,i%3?0xc19be8:0xffd6f7,i+t*2.4,t*6+i);
      }
    }
    this.pursuit-=dt;
    this.fishDelay-=dt;
    const rush=visible && (glide || speed>4.7) && p.y<1.27;
    for(let k=0;k<bays.length;k++) {
      const [x,z]=bays[k];
      if(visible && (x-p.x)**2+(z-p.z)**2<32**2) this.shoal(dt,time,this.coves[k],p,rush,k);
      else for(const fish of this.coves[k]) { fish.chasing=false;fish.flee=0; }
    }
    this.shoal(dt,time,this.fish,p,rush);
    this.wings(dt,time,p,visible);
    this.wake(dt,p,glide);
    this.marks.geometry.attributes.organ.needsUpdate=true;
    this.marks.instanceMatrix.needsUpdate=true;
    this.marks.instanceColor!.needsUpdate=true;
  }
}
