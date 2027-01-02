import * as T from 'three';
import type { StarryNightWorld } from './StarryNightWorld';
import type { MonetWorld } from './MonetWorld';
import { soil } from './GardenTerrain';
import { PigmentBrush } from './PigmentBrush';
import type { Dabs } from './ClueResonance';

const isMonetWorld=(w:MonetWorld|StarryNightWorld):w is MonetWorld=>'dewTaken' in w;

const V=T.Vector3,{sin,cos,PI,abs}=Math,tau=2*PI;
const {smoothstep:e,clamp}=T.MathUtils;
const gilt=0xffc755,white=0xfff1c3,blue=0x71c7ff,jade=0x63f4d1;
const up=new V(0,1,0);
export const playTime=3.08;

// The easel is fixed at contact. Walking around a memory reveals its folds,
// and turning the camera never rotates the train or the water underneath it.
export class ClueWonder {
  readonly brush=new PigmentBrush('拾光 · 旧物回声');
  private readonly origin=new V();
  private readonly visitor=new V();
  private readonly aim=new V();
  private shore=0;
  private panes:{i:number;pos:T.Vector3}[]=[];
  private vane=false;
  private t=0;
  private k=0;
  private variant=0;
  private offset=0;
  private readonly opening=new V();
  constructor(private world:MonetWorld|StarryNightWorld,private d:Dabs) {}
  start(id:string,base:T.Vector3,p:T.Vector3,camera:T.Camera) {
    this.stop();
    this.vane=id==='vane';
    this.origin.copy(base);
    this.variant=(this.variant+2.4)%tau;
    const yaw=Math.atan2(camera.matrixWorld.elements[8],camera.matrixWorld.elements[10]);
    const m=this.brush.mesh;
    m.name='拾光 · '+id;
    // A solid miniature above the skyline needs its own depth in the
    // garden's distance haze pass. Leave translucent splashes unoccluding.
    m.material.depthWrite=id==='ticket'||id==='petition'||id==='receipt';
    m.rotation.y=yaw;m.position.copy(base);m.updateMatrixWorld();
    this.visitor.copy(m.worldToLocal(p.clone()));
    this.offset=(this.visitor.x>0?-1:1)*.78*(1-e(abs(this.visitor.x),.12,.83));
    const world=this.world;
    if(isMonetWorld(world)) {
      if(id==='petition') {
        // The prop stands on dry ground. Carry the keel past the actual
        // waterline before beginning the settling bounce and wake.
        this.shore=0;
        while(this.shore<1 && soil(base.x-.4*this.shore,base.z-4.8*this.shore)>-.04) this.shore+=.025;
        this.aim.copy(m.worldToLocal(new V(base.x-.4,.054,base.z-4.8)));
      }
      if(id==='brush') this.aim.copy(m.worldToLocal(new V(4,1.38,0)));
    } else if(id==='key') {
      this.panes=world.keyLights(base);
      // A wall can hide the entire right shutter in the church alley.
      // Test the jambs and lintel once, before the miniature unfolds.
      const head=p.clone().addScaledVector(up,1.5).project(camera);
      let best=-Infinity;
      for(const z of [0,.65,1.22]) for(const x of [0,-.8,.8,-1.49,1.49,-2,2]) {
        let score=-Math.hypot(x,z);
        for(const [a,b] of [[-.66,.73],[.66,.73],[0,1.56],[-.66,1.67],[.66,1.67],[0,2.29]]) {
          const v=m.localToWorld(new V(x+a,b,z)),ray=v.clone().sub(camera.position),len=ray.length();
          if(world.cameraDistance(camera.position,ray.normalize(),len)<len-.14) score-=9;
          v.project(camera);
          if(Math.abs(v.x)>.93 || Math.abs(v.y)>.92 || Math.abs(v.z)>1) score-=7;
          if(Math.abs(v.x-head.x)<.12 && v.y<head.y+.14) score-=4;
        }
        if(score>best) {best=score;this.opening.set(x,0,z);}
      }
    }
  }
  stop() {
    this.brush.mesh.visible=false;
    const world=this.world;
    if(isMonetWorld(world)) {
      for(const drop of world.light.dewDance.value) drop.set(0,0,0,0);
    } else {
      for(const pane of this.panes) world.warmPane(pane.i,0);
      this.panes.length=0;
      if(this.vane) world.answerVane(0);
      this.vane=false;
    }
  }
  private readonly point=new V();
  private glow(p:T.Vector3,r:number,c:number,k:number,h=r,a=0) {
    const v=this.point.copy(p).applyMatrix4(this.brush.mesh.matrixWorld);
    this.d.dab(v.x,v.y,v.z,r,h,a,c,k);
  }
  private glint(p:T.Vector3,r:number,c:number,k:number) {
    this.glow(p,r*3,c,k*.48);
    this.glow(p,r*.29,white,k*1.9,r*2);
    this.glow(p,r*1.37,c,k*1.75,r*.23);
  }
  private floor(p:T.Vector3) {
    const v=this.point.copy(p).applyMatrix4(this.brush.mesh.matrixWorld);
    return this.world.getWalkHeight(v.x,v.z,v.y)-this.origin.y;
  }
  draw(id:string,age:number,reduced:boolean) {
    const g=this.brush;
    g.begin();
    this.k=e(age,0,.36)*(1-e(age,playTime-.63,playTime));
    this.t=reduced?1.56:age;
    switch(id) {
      case 'bars': this.window(false);break;
      case 'key': this.window(true);break;
      case 'wheat': this.wind(false);break;
      case 'vane': this.wind(true);break;
      case 'watch': this.dial();break;
      case 'receipt': this.swallows();break;
      case 'ticket': this.train();break;
      case 'petition': this.boat();break;
      case 'brush': this.paint();break;
      case 'bucket': this.dew();break;
      case 'tar': this.mirror();break;
      case 'stove': this.spring();break;
    }
    g.finish();
  }

  private window(door:boolean) {
    const {t,k,brush:g}=this;
    const a=e(t,.1,.75),r=.67;
    const latch=clamp((t-.41)/.06,0,1);
    const shake=door?.022*sin(2*tau*latch)*sin(PI*latch):0;
    const open=(delay:number)=>{
      const u=t-delay;
      return 1.46*e(u,.47,1.09)+PI/45*(e(u,1.03,1.16)-e(u,1.16,1.4));
    };
    const frame=(x:number,y:number,z=0)=>new V(x*a+shake,y+.53,z).addScaledVector(
      door?this.opening:this.point.set(this.offset*.54,0,0),a);
    const light=door?gilt:blue;
    const melt=door?0:e(t,1.62,2.68);
    const crown=(x:number)=>1.07+Math.sqrt(Math.max(0,r*r-x*x));
    for(let j=0;j<28;j++) {
      const u=-r+2*r*j/28,v=u+2*r/28;
      const pane=(x:number,y:number)=>frame(x,y,-.03);
      g.quad(pane(u,0),pane(v,0),pane(v,crown(v)),pane(u,crown(u)),light,k*(door?.18+.24*sin(open(.04)):.11)*(1-melt));
    }
    for(const s of [-1,1]) {
      g.line(frame(s*r,1.07*melt),frame(s*r,1.07),.039,light,k*(1-melt));
      if(door) {
        const turn=open(s>0?.08:0);
        const edge=(x:number,y:number)=>frame(s*(r-x*r*cos(turn)),y,x*r*sin(turn));
        g.quad(edge(0,0),edge(1,0),edge(1,1.07),edge(0,1.07),0x774838,k*.85);
        for(const h of [0,.57,1.07]) g.line(edge(0,h),edge(1,h),.034,gilt,k);
        g.line(edge(1,0),edge(1,1.07),.048,white,k);
      }
    }
    for(let i=0;i<3;i++) g.stroke(u=>frame((r+.025*i)*cos(PI*u),1.07+(r+.024*i)*sin(PI*u),.014*i),
      i?.016:.052,i===1?white:light,k*(1-melt),32);
    if(!door) {
      for(let j=-2;j<=2;j++) {
        const x=.213*j,h=crown(x),start=1.61+.083*[0,2,4,3,1][j+2];
        const flow=e(t,start,start+.77),tip=frame(x+.026*sin(PI*flow*j),h*(1-flow));
        g.line(frame(x,0),tip,.038,0x829eda,k*(1-flow));
        this.glint(tip,.14,white,k*(1-flow));
      }
      const meteor=(u:number)=>frame(-1.61+3.34*u,1.78-.68*u-.34*u*u,-.11);
      const sweep=clamp((t-.4)/1.37,0,1);
      for(let j=0;j<4;j++) g.stroke(u=>{
        const p=meteor(sweep-(1-u)*.39);p.y+=j*.033*(1-u);return p;
      },.054-j*.009,j%2?gilt:blue,k*e(sweep,0,.21)*(1-e(t,1.77,2.12)));
      this.glint(meteor(sweep),.49,white,k*(1-e(t,1.7,2.05)));
      for(let j=0;j<73;j++) {
        const u=(j*.618)%1,m=e(t,1.48+.72*u,2.98);
        this.glow(frame((j%5-2)*.213+m*sin(j),u*1.48+m*1.65,.14*cos(j)),.075,j%3?blue:gilt,k*m*3,.19,j);
      }
    } else {
      this.glow(frame(0,.72),1.77,gilt,k*.52,2.82);
      g.stroke(u=>new V(0,.79,0).lerp(frame(0,.44),u).addScaledVector(up,.31*sin(PI*u)),
        .036,gilt,k*(1-e(t,.66,1.56)));
      for(let j=0;j<8;j++) {
        const u=e(t,.5+j*.091,2.64+j*.055),angle=j*2.4+u*4.8;
        const p=frame(1.68*u*cos(angle),.56+u*1.51+.24*sin(angle),.17+u*(.47+.67*sin(angle)));
        for(const side of [-1,1]) {
          const w=side*(.081+.055*cos(19*t+j));
          g.fold(p,p.clone().add(new V(w,.137,.026)),p.clone().add(new V(w*.88,-.04,.066)),j%2?gilt:white,k*u*2);
          this.glow(p,.39,gilt,.57*k*u);
        }
      }
      const world=this.world;
      if(!isMonetWorld(world)) this.panes.forEach(({i,pos:p},j)=>{
        const flash=k*e(t,.73+j*.15,1+j*.15);
        world.warmPane(i,flash);
        this.d.dab(p.x,p.y,p.z,3.46,4.12,0,gilt,flash*1.64);
      });
    }
  }

  private wind(vane:boolean) {
    const {t,k,brush:g}=this;
    for(let j=0;j<10;j++) {
      const s=j*2.4+t*2.36;
      const path=(u:number)=>{
        const a=s+u*2.05,r=vane?.67+.78*u+.32*sin(s):.14+e(t-.11*(j%3),0,2.67)*3.93;
        const p=new V(r*sin(a),vane?.43+1.38*u+.28*sin(s):0,r*cos(a));
        if(!vane) p.y=this.floor(p)+.12+.08*sin(a*7+t);
        return p;
      };
      g.stroke(path,vane?.061:.095,j%3?vane?blue:gilt:white,k*.8,32,up);
      this.glint(path(.84),.17,white,k);
    }
    for(let j=0;j<118;j++) {
      const u=(t*.53+j*.618)%1,a=j*2.4+this.variant+u*(vane?5.4:1.1);
      const r=.27+u*(vane?1.32:2.58),p=new V(r*cos(a),.22+2.17*u+.18*sin(a*3),r*sin(a));
      const col=j%3?vane?blue:gilt:white;
      this.glow(p,.071,col,k*sin(PI*u)*1.7,vane?.13:.31,.64*cos(a));
      if(!vane && j%2===0) g.line(p,p.clone().add(new V(.058,.15,.02)),.026,col,k*sin(PI*u));
    }
    if(vane && !isMonetWorld(this.world)) {
      this.world.answerVane(k*e(t,.91,1.47));
      const q=this.world.weathervanePosition;
      this.d.dab(q.x,q.y,q.z,12,12,0,gilt,2.2*k*e(t,.91,1.47));
      this.d.dab(q.x,q.y,q.z,21,.93,0,white,2*k*e(t,1.12,1.55));
    } else {
      this.glow(new V(0,.62,0),5.4,gilt,.54*k,2.27);
      // The awns open in pairs along the crest of the wave, then lift
      // into two unequal wings with a fine central filament.
      for(let i=0;i<13;i++) {
        const u=e(t,.22+.062*i,2.62+.028*i),a=i*2.4+u*1.69+this.variant;
        const p=new V((.29+1.95*u)*cos(a),.73+1.67*u+.31*sin(3*a),u*sin(a));
        const shine=e(u,0,.19)*k,beat=sin(t*16+i);
        for(const side of [-1,1]) {
          const span=side*(.106+.077*beat);
          const tip=p.clone().add(new V(span,.183-.037*beat,.061*cos(a)));
          const wing=p.clone().add(new V(.86*span,.029,.11*sin(a)+.092));
          const tail=p.clone().add(new V(.46*span,-.093,.041));
          g.fold(p,wing,tip,i%2?white:gilt,shine,1.81);
          g.fold(p,tail,wing,0xff942d,shine);
          g.line(p,tip,.015,0xffed96,shine);
        }
        this.glow(p,.56,gilt,shine*.69);
      }
    }
  }

  private dial() {
    const {t,k,brush:g}=this;
    const rim=e(t,0,.51)+.05*(e(t,.51,.62)-e(t,.62,.83));
    const r=.79*rim,p=(a:number,d:number,x=0,y=0)=>new V(
      this.offset*.81+sin(a)*(d*r+y)+cos(a)*x,1.44+cos(a)*(d*r+y)-sin(a)*x,.035*cos(a));
    for(const d of [.71,1,1.04]) g.stroke(u=>p(tau*u,d),d===1?.027:.012,d<1?blue:gilt,k,80,undefined,0);
    for(let i=0;i<60;i++) {
      const a=i*tau/60;
      g.line(p(a,.61),p(a,i%5?.646:.7),.012,white,k*.87);
      if(i%5) continue;
      const numeral=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][i/5];
      [...numeral].forEach((letter,j)=>{
        const x=(j-(numeral.length-1)*.5)*.052,v=(x0:number,y:number)=>p(a,.853,x+x0,y);
        if(letter==='I') g.line(v(0,-.06),v(0,.06),.016,white,k);
        else for(const sign of [-1,1]) g.line(v(sign*.024,.06),v(letter==='V'?0:-sign*.024,-.06),.015,white,k);
      });
      this.glint(p(a,1.04),.094,white,k);
    }
    const hand=(travel:number,delay:number)=>{
      const time=t-delay,settle=Math.max(0,time-1.82);
      const windup=tau/120*e(time,.46,.66);
      const sweep=e(time,.66,1.82)**1.5;
      const click=.129*sin(55*settle)*Math.exp(-14*settle);
      return -(travel+windup)*(1-sweep)+click;
    };
    for(const [a,d] of [[hand(tau,0),.67],[PI*2/3+hand(.66,.09),.44]]) {
      g.line(p(a,-.08),p(a,d),.034,gilt,k);
      this.glint(p(a,d),.17,white,k);
    }
    const dawn=k*e(t,1,2.1),o=this.origin;
    this.d.dab(o.x+29,o.y+6,o.z,41,17,0,0xff9071,.88*dawn);
    this.d.dab(o.x+28,o.y+8,o.z,.76,9,0,white,2*dawn);
    this.glow(p(0,0),2.09,0xff9263,.35*dawn);
    this.glint(p(2*PI/3,1.04),.45,white,dawn);
    for(let j=0;j<85;j++) {
      const u=(t*.45+j*.618)%1,a=2.4*j+.54*u;
      const q=p(a,1+u*.93);q.y+=.62*u;
      this.glow(q,.047+.037*sin(a)**2,j%4?gilt:0xff9270,dawn*1.93*sin(PI*u),.142,-a);
    }
  }

  private swallows() {
    const {t,k,brush:g}=this;
    for(let j=0;j<3;j++) {
      const u=clamp((t-.18*j)/2.52,0,1);
      const fly=(f:number)=>{
        const a=tau*f+this.variant+j*1.85,r=1.49+.33*j;
        const lift=e(f,0,.3),out=e(f,.73,1);
        return new V(lift*(this.visitor.x*.71+r*cos(a))+out*1.7,.41+1.53*lift+3*out+.21*sin(2*a)+j*.19,
          lift*(this.visitor.z*.63+r*sin(a))-out*3.65);
      };
      const o=fly(u),h=.008,prev=fly(u-h),next=fly(u+h);
      const f=next.clone().sub(prev).normalize(),s=new V(f.z,0,-f.x).normalize();
      // Signed normal acceleration from the path, in metres per second².
      const lateral=next.add(prev).addScaledVector(o,-2).dot(s)/(h*2.52)**2;
      const bank=clamp(-.62*Math.atan2(lateral,9.81),-35*PI/180,35*PI/180)*e(u,.05,.18);
      s.applyAxisAngle(f,bank);
      const normal=new V().crossVectors(f,s);
      const v=(x:number,y:number,z:number)=>o.clone().addScaledVector(f,z).addScaledVector(s,x).addScaledVector(normal,y);
      const power=k*e(u,0,.09);
      const beat=(t*(4.15+.14*j)+j*1.38)%4.6;
      const flap=sin(tau*beat)*e(beat,0,.15)*(1-e(beat,2.77,3));
      for(const side of [-1,1]) {
        const wing=v(side*(.43-.045*flap**2),.115+.217*flap,-.19),beak=v(0,.046,.26),tail=v(side*.045,.066,-.31);
        g.fold(beak,wing,o,j===1?0xffca71:white,power,1.66);
        g.fold(o,wing,tail,j===2?blue:0xe9a452,power);
        g.fold(beak,v(0,-.11,0),tail,0xf9d4a9,power);
      }
      g.stroke(h=>fly(Math.max(0,u-.17*(1-h))),.042,j===1?blue:gilt,power*.74);
      for(let l=0;l<25;l++) this.glow(fly(Math.max(0,u-.012*l)).addScaledVector(up,.06*sin(l)-l*.008),.074,white,power*(1-l/25));
    }
  }

  private train() {
    const {t,k,brush:g}=this;
    const run=(time:number)=>-1.55+time*1.21+.84*(1-Math.exp(-2.4*Math.max(0,time)));
    const rail=(x:number,y=0,z=0)=>new V(x,1.81+1.3*y-.049*x*x,.15*sin(x)+z);
    for(const z of [-.16,.16]) g.stroke(u=>rail(u*5-2.5,0,z),.029,gilt,k);
    for(let i=-11;i<=11;i++) g.line(rail(i*.21,-.02,-.2),rail(i*.21,.012,.2),.026,white,k*.74);
    const lead=run(t),hull=0x123c53;
    for(let j=2;j>=0;j--) {
      const x=lead-j*.965,col=j?0x882e1c:hull;
      const axle=rail(x),forward=new V(1,-.098*x,.15*cos(x)).normalize();
      const side=new V().crossVectors(forward,up).normalize();
      side.applyAxisAngle(forward,.055*sin(x));
      const roof=new V().crossVectors(side,forward);
      // Each axle hits the same joint at the same track coordinate.
      const joint=.013*Math.max(0,cos(tau*x/.42))**4;
      const v=(a:number,b:number,z=.16)=>axle.clone().addScaledVector(forward,a)
        .addScaledVector(roof,1.3*b+joint).addScaledVector(side,z);
      const panel=(l:number,b:number,r:number,h:number,c:number,z=.16)=>{
        g.quad(v(l,b,z),v(r,b,z),v(r,h,z),v(l,h,z),c,k,c===white?1.32:.69);
        g.line(v(l,h,z),v(r,h,z),.024,gilt,k);
        g.quad(v(l,h,z),v(r,h,z),v(r,h,-z),v(l,h,-z),c,k,1.44);
        g.quad(v(r,b,z),v(r,b,-z),v(r,h,-z),v(r,h,z),c,k,.68);
      };
      panel(-.46,.14,.46,.215,gilt);
      g.line(v(-.48,.18,.177),v(.48,.18,.177),.017,white,k);
      panel(-.392,.215,j?.39:-.081,.66,col);
      panel(-.43,.663,j?.425:-.05,.715,hull,.18);
      for(let n=0;n<(j?4:1);n++) panel(-.336+.18*n,.381,-.214+.18*n,.601,white,.17);
      if(!j) {
        panel(-.086,.23,.383,.473,hull);
        panel(.21,.467,.296,.728,hull,.064);
        panel(.168,.691,.338,.776,col,.102);
        g.fold(v(.37,.097),v(.536,.066),v(.36,.28),0xdf642b,k);
        g.line(v(.26,.28,.171),v(.26,.47,.171),.024,gilt,k);
        g.line(v(.03,.28,.171),v(.03,.47,.171),.024,gilt,k);
        this.glint(v(.392,.39),.34,white,k);
        this.glow(v(.64,.38),.94,gilt,.69*k,.38);
      }
      for(const a of [-.26,.246]) {
        const wheel=(u:number,r=.116)=>v(a+cos(u)*r,.127+sin(u)*r,.187);
        g.stroke(f=>wheel(f*tau),.067,0x23324a,k,19,undefined,0);
        g.stroke(f=>wheel(f*tau),.027,gilt,k,19,undefined,0);
        g.pearl(wheel(0,0),.041,white,k);
        for(let i=0;i<3;i++) g.line(wheel(i*PI/3-lead/.116),wheel(i*PI/3-lead/.116+PI),.021,gilt,k);
      }
    }
    for(let j=0;j<60;j++) {
      const u=(j*.618+t*.74)%1,born=t-u/.74;
      const pulse=Math.max(0,cos((born-.33)*tau/.68))**4;
      const p=rail(run(born)+.26+.18*u*sin(j),.76+u*(.87+.46*pulse+.13*cos(j)),u*.22*sin(j*2));
      const s=(.113+.29*u)*(.78+.59*pulse)*e(born,-.18,.04);
      this.glow(p,s*3.6,0xfff6e6,.23*k*(1-u),s*2.85);
      const spark=rail(lead-3.18*u,.12+.13*sin(j*5+t*8),.28);
      this.glow(spark,.14,gilt,k*(1-u)*2.38,.064,j);
      if(j%4===0) {
        // Roll the steam back over the carriages in overlapping white curls.
        const curl=(a:number)=>new V(p.x+s*.93*cos(a),p.y+s*.66*sin(a),p.z+.067*cos(a*2));
        const power=k*(1-u)*.74;
        for(let l=0;l<14;l++) g.fold(p,curl(l*tau/14),curl((l+1)*tau/14),0xfffaf1,power,1.24);
        g.stroke(v=>curl(.07+v*3.74),s*.29,0xfffffa,power,14);
      }
    }
  }
  private boat() {
    const {t,k,brush:g}=this;
    const hull=e(t,.05,.62),sail=e(t,.46,1.01);
    const launch=.46,contact=1.43,reach=Math.min(.92,this.shore+.17);
    const u=reach*e(t,launch,contact+.09)+(1-reach)*e(t,1,2.96);
    const wet=e(t,contact,contact+.19),afloat=Math.max(0,t-contact);
    const o=new V().lerp(this.aim,u);
    const drop=clamp((t-.85)/(contact-.85),0,1);
    o.y=T.MathUtils.lerp(.93,this.aim.y,drop*drop)-.082*sin(afloat*16)*Math.exp(-5*afloat)+.019*wet*sin(6*afloat);
    const wakeLength=Math.max(0,u-this.shore);
    const v=(x:number,y:number,z:number)=>new V(o.x+x,o.y+y+.06*x*sin(5*t)*wet,o.z+z);
    for(const sign of [-1,1]) {
      const width=(.46-.22*hull)*sign;
      const l=v(-.79,.42*hull,0),r=v(.69,.42*hull,0),a=v(-.36,0,width),b=v(.36,0,width);
      g.fold(l,b,a,0xfff0cd,k);g.fold(l,r,b,0xffd892,k);
      g.fold(v(-.37,.31*hull,0),v(0,.31*hull+.45*sail,(.21-.174*sail)*sign),
        v(.37,.31*hull,0),0xffffed,k*hull,1.7);
      g.line(l,b,.014,0xa65f40,k);
      g.stroke(s=>{
        const p=o.clone().addScaledVector(this.aim,-wakeLength*s*.9);
        p.x+=sign*(.13+s*.62+.05*sin(18*s+t));p.y=this.aim.y;return p;
      },.075,jade,k*wet,31,up);
    }
    this.glow(o,1.83,white,k*.65);
    for(let j=0;j<3;j++) {
      const f=(t*.93+j/3)%1;
      const wake=(s:number)=>new V(o.x+cos(s*tau)*(.51+.74*f),this.aim.y,o.z+sin(s*tau)*(.22+.33*f));
      g.stroke(wake,.047,j%2?jade:0x1b586f,k*wet*(1-f),42,up);
    }
    for(let j=0;j<33;j++) {
      const p=o.clone().addScaledVector(this.aim,-wakeLength*j/39);
      p.x+=.46*sin(j);p.y=this.aim.y+.07*(1+cos(4*j+t));
      this.glow(p,.18,j%2?jade:0xff8899,k*wet,.08,j);
    }
  }
  private paint() {
    const {t,k,brush:g}=this;
    const u=e(t,.16,1.87),dir=this.aim.clone().setY(0).normalize(),side=new V(dir.z,0,-dir.x);
    const stroke=(s:number)=>{
      const p=new V().lerp(this.aim,s);p.y+=.94+1.47*sin(PI*s);return p;
    };
    for(let j=-8;j<=8;j++) {
      const col=j===-8?0xffdab1:j%4===0?0xb6ffc3:j%3?0x16b978:0x036957;
      g.stroke(f=>{
        const s=f*u*(.963+.037*cos(j*82));
        const p=stroke(s).addScaledVector(side,j*.013);
        p.y+=.039*j*sin(PI*f)+.023*sin(f*14+j);return p;
      },j%3?.102:.052,col,k*.94,41,side);
    }
    this.glow(stroke(u),.95,jade,k);
    for(let j=0;j<34;j++) {
      const f=j*.618%1,a=j*2.4+t*3.74;
      const p=stroke(f*u).addScaledVector(side,.55*cos(a));
      p.y-=.45+.87*sin(a*.44)+.43*t;
      const l=new V(.19*sin(a),.094,.15*cos(a)),v=new V(.038*cos(a),-.038,-.038*sin(a));
      g.fold(p.clone().sub(l),p.clone().add(l),p.clone().add(v),j%2?0xa8db52:jade,k);
      this.glow(p,.26,jade,k*.7);
    }
  }
  private dew() {
    const {t,k,brush:g,world}=this;
    if(!isMonetWorld(world)) return;
    world.bucketPads.forEach((leaf,i)=>{
      const age=t-.067*i,u=clamp(age/1.66,0,1),q=g.mesh.worldToLocal(leaf.clone());
      const tip=new V(0,.45,0).lerp(q,u),h=1.12+.39*cos(i*4);
      const bounce=clamp((age-1.66)*1.8,0,1);
      tip.y+=4*h*u*(1-u)+1.64*bounce*(1-bounce);
      tip.x+=.16*bounce*cos(i);
      const vel=u<1 ? new V(q.x,q.y-.45+4*h*(1-2*u),q.z).divideScalar(1.66)
        : new V(.16*cos(i),1.64*(1-2*bounce),0).multiplyScalar(1.8);
      const strike=1-e(abs(age-1.66),0,.095),settle=e(bounce,.84,1);
      const lastContact=1-e(abs(age-1.66-1/1.8),0,.12);
      const stretch=1+Math.min(.62,.14*vel.length())*(1-strike)*(1-settle)-.39*strike-.22*lastContact;
      const r=.128+.042*sin(i*2),width=r/Math.sqrt(stretch);
      tip.y+=r*stretch;
      const axis=vel.clone().normalize();
      if(axis.y<0) axis.negate();
      axis.lerp(up,Math.max(strike,settle)).normalize();
      const side=new V().crossVectors(axis,new V(0,0,1)).normalize();
      const across=new V().crossVectors(side,axis);
      const top=tip.clone().addScaledVector(axis,r*stretch),bottom=tip.clone().addScaledVector(axis,-r*stretch);
      let prev=tip.clone().addScaledVector(side,width);
      for(let j=1;j<=9;j++) {
        const a=tau*j/9,rim=tip.clone().addScaledVector(side,width*cos(a)).addScaledVector(across,width*sin(a));
        g.fold(prev,rim,top,0x67d9ff,.69*k,1.32+.6*sin(a));
        g.fold(rim,prev,bottom,0x67d9ff,.69*k,.57+.21*cos(a));
        prev=rim;
      }
      this.glint(tip.clone().add(new V(.025,.044,.067)),.147,white,k);
      for(let j=0;j<7;j++) this.glow(tip.clone().addScaledVector(vel,-.016*j),.097,jade,k*(1-j/7)*(1-strike)*(1-settle));
      const pulse=e(u,.86,1)*k;
      world.light.dewDance.value[i].set(leaf.x,leaf.z,t-.067*i-1.66,pulse);
      this.glow(q,1.06,white,pulse,.71);
    });
    if(!world.bucketPads.length) return;
    const base=g.mesh.worldToLocal((world.bucketPads[3]??world.bucketPads[0]).clone());
    const rise=e(t,.89,1.87);
    [0xf1736d,0xffc346,0xfaff83,0x75ffb2,0x74cfff,0xbd87ee].forEach((c,i)=>{
      g.stroke(u=>new V(base.x+(1.05-.043*i)*cos(PI*u),base.y+.1+rise*(1.27-.043*i)*sin(PI*u),base.z+.16*sin(PI*u)),
        .067,c,k*rise*.89,38);
    });
  }
  private mirror() {
    const {t,k,brush:g}=this,wet=e(t,.4,1.38);
    const pond=(u:number,r:number)=>{
      const a=u*tau,d=r*(1+.08*sin(5*a)+.052*cos(9*a));
      const p=new V(1.86*d*cos(a)+this.offset*wet,0,1.29*d*sin(a)+.47);
      // Let the puddle curl up like blown glass. The reflected petals stay
      // attached to the same curved surface while their twins drift down.
      const lift=e(t,.53,1.65)*(1-e(t,2.19,2.94));
      p.y=this.floor(p)+.067+lift*(1.26-.68*p.z+.041*sin(8*r-5*t));
      return p;
    };
    for(let j=0;j<56;j++) {
      const u=j/56,v=u+1/56;
      for(let n=0;n<6;n++) {
        const a=n/6*wet,b=(n+1)/6*wet;
        g.quad(pond(u,a),pond(u,b),pond(v,b),pond(v,a),n<4?0x579ca9:0x245977,.89*k*wet);
      }
      this.glow(pond(u,wet),.47,0xbafffd,k*wet*.89,.105);
      if(j%9===0) this.glint(pond(u,wet),.143,white,k*wet);
      const dust=pond(u,.69);dust.y+=.84*abs(sin(j))*t;
      this.glow(dust,.87,0xd1ab7a,k*(1-wet)*.22);
    }
    for(let l=0;l<4;l++) {
      const u=(t*.76+.25*l)%1;
      for(let j=0;j<3;j++) g.stroke(s=>pond((j+.89*s)/3+.06*t,.12+.87*u),.036,
        j===1?0xaadfdc:0xfff3c4,k*wet*(1-u),28,up);
    }
    for(let j=0;j<19;j++) {
      const p=pond(j*.618,.41+.43*abs(sin(j)));
      const height=Math.max(.018,1.93-t*.91+.72*sin(2*j));
      const petal=(h:number,a:number)=>{
        const q=p.clone();q.y+=h;
        const tip=q.clone().add(new V(.17*cos(j),.036*sin(j),.113*sin(j)));
        g.fold(q,tip,q.clone().lerp(tip,.53).add(new V(.053*sin(j),.029,-.069*cos(j))),0xffc4d2,a*k);
      };
      petal(height,wet);petal(.008,wet*.63);
      if(j%4===0) {
        for(let l=0;l<7;l++){
          const a=l*tau/7+.1*sin(4*t);
          const tip=p.clone().add(new V(.29*cos(a),.046-.15*sin(a),.21*sin(a)));
          g.stroke(u=>p.clone().lerp(tip,u),.143,l%3?0xff98af:0xffefd4,k*wet*.97,7,up);
        }
      }
      if(j%3===0) {
        this.glow(p,.71,0xffafca,.41*k*wet,.24);
        g.stroke(s=>pond(j*.618+.1*s,.33+.06*sin(j+t)),.021,white,k*wet,12,up);
      }
    }
  }
  private spring() {
    const {t,k,brush:g}=this;
    for(let j=0;j<5;j++) {
      const a=j*2.4+.2,p=new V(cos(a)*(.84+.23*sin(j)),0,sin(a)*.87);
      p.y=this.floor(p)+.29+.55*e(t,.46,1.97)+.13*sin(2*t+j);
      const s=e(t,.48+.18*j,1.56+.18*j);
      g.bloom(p,.412+.067*sin(j),s,k*e(t,.29,.88));
      this.glow(p,1.52,0xff9460,.68*k);
    }
    for(let i=0;i<3;i++) {
      const a=this.variant+2.4*i+2.7*t,drift=e(t,.16+.24*i,2.12);
      const heart=new V(.81*drift*cos(a),.58+drift*(1.29+.25*sin(a*2)),.27+.57*drift*sin(a));
      g.pearl(heart,.093,i===1?0xff8f2a:0xffb738,k,1.35);
      const flame=(s:number)=>heart.clone().add(new V(.069*sin(8*s+t*7+i)*s,s*(.31+.067*sin(13*t+i)),.05*s*cos(i)));
      this.glint(heart,.241,white,k);
      g.stroke(flame,.114-.029*i,i?gilt:0xf15c1e,k,14);
      this.glow(flame(.3),1.43,0xff791e,k);
    }
    for(let j=0;j<55;j++) {
      const u=(j*.618+t*.41)%1,a=j*2.4+u*3.7;
      const p=new V(u*.93*cos(a),.58+u*1.95,.21+u*sin(a));
      this.glow(p,.127,j%3?0xff6f2a:gilt,1.67*k*sin(PI*u),.17);
    }
  }
}
