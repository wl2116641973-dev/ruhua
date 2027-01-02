import * as T from 'three';
import { arch,front,railHeight } from '../gameplay/MonetCG';
import { stream } from './GardenTerrain';
import type { MonetWorld } from './MonetWorld';
import type { StarryNightWorld } from './StarryNightWorld';
import { PigmentBrush } from './PigmentBrush';
import type { Dabs } from './ClueResonance';
import { rooster } from './ClueObjects';

const V=T.Vector3,{sin,cos,PI,abs,max}=Math;
const {smoothstep:s,clamp}=T.MathUtils;
const tau=2*PI, gold=0xffbe43,ivory=0xfff5cf,blue=0x80cbff,jade=0x42ffbd,ice=0xd6ffff;
const up=new V(0,1,0);
export type Site={id:string;point:T.Vector3;height:number};
type World=MonetWorld|StarryNightWorld;
const isMonetWorld=(w:World):w is MonetWorld=>'dewTaken' in w;

// All echoes are in landscape space. The high-altitude drawings use the
// film's image plane as a brush basis, but stay attached to their own
// roots and are depth tested even where the path crosses the steeple.
export class ClueEchoes {
  private readonly paint=new PigmentBrush('画外 · 六处回响');
  private readonly right=new V();
  private readonly rise=new V();
  private readonly normal=new V();
  private readonly bird=new T.Mesh(rooster().translate(.08,-.86,0),
    new T.MeshBasicMaterial({color:0xffce72,transparent:true,depthWrite:false,side:T.DoubleSide}));
  private readonly panes;
  private readonly garden:boolean;
  constructor(private world:World,private d:Dabs,group:T.Group) {
    this.garden=isMonetWorld(world);
    this.panes=isMonetWorld(world)?[]:world.keyLights(world.bellTowerPosition,96);
    if(this.garden) this.paint.mesh.layers.enable(1);
    this.bird.visible=false;
    this.bird.renderOrder=5;
    group.add(this.paint.mesh,this.bird,d.mesh);
  }
  reset() {
    this.bird.visible=this.paint.mesh.visible=this.d.mesh.visible=false;
    if(!isMonetWorld(this.world)) {
      this.world.answerVane(0);
      for(const {i} of this.panes) this.world.warmPane(i,0);
    }
  }

  private halo(q:T.Vector3,size:number,col:number,k:number,aspect=1,angle=0) {
    this.d.dab(q.x,q.y,q.z,size,size*aspect,angle,col,k);
  }
  private star(q:T.Vector3,size:number,col:number,k:number) {
    this.halo(q,size*2.25,col,k*.34);
    this.halo(q,size,col,k*1.5,.09);
    this.halo(q,size*.11,ivory,k*1.8,13);
    this.halo(q,size*.37,ivory,k*2);
  }
  private stroke(path:(u:number)=>T.Vector3,w:number,c:number,k:number,steps=30) {
    this.paint.stroke(path,w,c,k,steps,this.normal,.78);
  }

  begin(lens:T.PerspectiveCamera) {
    this.normal.setFromMatrixColumn(lens.matrixWorld,2);
    this.right.setFromMatrixColumn(lens.matrixWorld,0);
    this.rise.setFromMatrixColumn(lens.matrixWorld,1);
    this.bird.visible=false;
    this.d.mesh.count=0;
    this.paint.begin();
  }
  finish() {this.paint.finish();this.d.flush();}

  // A leading bead carries three unevenly loaded strands. The colours
  // separate at the tail, leaving flecks on opposite sides of the stroke.
  thread(t:number,point:(time:number)=>T.Vector3,lens:T.PerspectiveCamera) {
    const k=s(t,.08,.6)*(1-s(t,9.36,10));
    if(!k) return;
    const col=this.garden?jade:gold,edge=this.garden?ice:blue;
    const head=point(t),scale=clamp(lens.position.distanceTo(head)*.022,.093,2.2);
    const spine=Array.from({length:40},(_,j)=>point(max(0,t-(1-j/39)*(.42+.33*s(t,1,3)))));
    const curve=(u:number,i:number)=>{
      const v=1-u,q=spine[Math.round(u*39)].clone();
      return q.addScaledVector(this.right,(i*.49+.37*sin(u*9-t*5))*scale*v)
        .addScaledVector(this.rise,scale*v*(.61*sin(8*u-3*t+i)+.51*i));
    };
    for(const i of [-1,0,1]) this.stroke(u=>curve(u,i),scale*(i?.23:.51),i?edge:col,k*(i?.7:.94),39);
    this.stroke(u=>curve(u,0),scale*.11,ivory,k,39);
    for(let j=0;j<58;j++) {
      const u=(j*.618+t*.8)%1,q=curve(u,0);
      q.addScaledVector(this.right,cos(j*43)*scale*(1-u)*2)
        .addScaledVector(this.rise,sin(j*27)*scale*(1-u)*2.1);
      this.halo(q,scale*(.31+.54*u),j%3?col:edge,k*sin(PI*u)*1.47,.55,j);
    }
    this.star(head,scale*4.3,col,k);
    this.paint.pearl(head,scale*.38,ivory,k);
  }

  echo(site:Site,age:number,t:number,first:boolean,lens:T.PerspectiveCamera) {
    if(age<0) return;
    const o=site.point,id=site.id,g=this.paint;
    const garden=this.garden;
    const colour=garden?jade:gold;
    const lift=s(age,0,.47),after=s(age,.62,1.65);
    const k=lift*(1-after),q=o.clone().addScaledVector(up,site.height);
    const scale=first?s(t,1.23,1.78)*Math.min(1,lens.position.distanceTo(o)*.018):1;
    // The signature miniature is already playing at the first site.
    // Its large echo unfurls only when the lens has cleared the visitor.
    const alpha=first?s(t,1.31,1.78)*(1-s(t,2.04,2.54)):k;
    const gleam=lift*(.16+.84*(1-after))*(first?s(t,1.14,1.95):1);
    this.star(q,first?6.8*scale:6.8,colour,gleam);
    if(id==='key' && !isMonetWorld(this.world)) {
      for(const {i,pos} of this.panes) {
        const warm=s(age-.013*pos.distanceTo(o),.02,.53);
        this.world.warmPane(i,warm*(1.32-.83*after));
        this.halo(pos,6,gold,warm*(1.23-.92*after),1.45);
      }
    }
    if(id==='vane' && !isMonetWorld(this.world)) this.world.answerVane(s(age,.32,.8));
    if(alpha<=.002) return;
    const a=first?t-1.26:age,open=s(a,0,.48);
    const r=scale*(.65+.35*open);
    const v=(x:number,y:number,z=0)=>o.clone().addScaledVector(up,9*r)
      .addScaledVector(this.right,x*r).addScaledVector(this.rise,y*r).addScaledVector(this.normal,z*r);
    const line=(x:number,y:number,u:number,b:number,w:number,c:number,k=alpha)=>
      this.stroke(f=>v(x+(u-x)*f,y+(b-y)*f),w*r,c,k,6);
    const ring=(x:number,y:number,w:number,h:number,width:number,c:number,k=alpha)=>
      this.stroke(f=>v(x+w*cos(f*tau),y+h*sin(f*tau)),width*r,c,k,52);
    const sparkle=(x:number,y:number,w:number,c=ivory)=>this.star(v(x,y),w*r,c,alpha);
    const archway=(x:number)=>2+Math.sqrt(max(0,49-x*x));
    switch(id) {
      case 'bars':
        for(let j=0;j<26;j++) {
          const x=j*14/26-7,h=x+14/26;
          g.quad(v(x,-8),v(h,-8),v(h,archway(h)),v(x,archway(x)),0x254b9f,.54*alpha);
        }
        for(const sign of [-1,1]) line(7*sign,-8,7*sign,2,.48,gold);
        for(const x of [-3.6,0,3.6]) line(x,-8,x,archway(x),.34,blue);
        for(const y of [-8,2]) line(-7.6,y,7.6,y,.56,ivory);
        for(const radius of [7,7.5])
          this.stroke(u=>v(radius*cos(u*PI),2+radius*sin(u*PI)),.44*r,radius===7?gold:blue,alpha);
        for(let j=0;j<9;j++) sparkle(5.6*sin(7*j),5.9*cos(5*j),j%3?3.4:6.8,gold);
        sparkle(0,8.9,9);
        break;
      case 'key':
        ring(-5,3,4.5,4.5,.95,gold);ring(-5,3,3.64,3.64,.32,ivory);
        line(-2,.1,9,-8,.95,gold);
        line(-2,.34,9,-7.76,.29,ivory);
        for(const x of [4.8,7,8.5]) line(x,1.6-.74*x,x-1.9,-1.1-.74*x,1,gold);
        for(let j=0;j<28;j++) {
          const f=(j*.618+t*.48)%1;
          sparkle(-5+f*17*sin(j*3),3+f*12*cos(j*3),1+2*sin(PI*f),gold);
        }
        sparkle(-5,3,9);sparkle(9,-8,5);
        break;
      case 'vane': {
        if(isMonetWorld(this.world)) break;
        const spire=this.world.weathervanePosition;
        this.bird.position.copy(v(0,1.7));
        this.bird.quaternion.copy(lens.quaternion);
        this.bird.scale.setScalar(17*r);
        this.bird.visible=true;this.bird.material.opacity=alpha;
        line(-9,-2,9,-2,.47,ivory);line(0,-6,0,1,.42,gold);
        g.fold(v(9,-2),v(6.8,-.6),v(6.8,-3.4),ivory,alpha);
        for(let j=0;j<5;j++) {
          const angle=t*2+j*1.8;
          const wind=(u:number)=>v((10+j*.78)*cos(angle+u*4.8),(.44*j+4.68)*sin(angle+u*4.8)+j-2,2*sin(u*5));
          this.stroke(wind,.43*r,j%2?ice:blue,alpha);this.star(wind(.97),3,blue,alpha);
        }
        const echo=alpha*s(a,.18,.6);
        this.stroke(u=>v(0,0).lerp(spire,u).addScaledVector(up,11*sin(PI*u)),.54,blue,echo,46);
        for(const radius of [4,7,9]) this.stroke(u=>spire.clone().add(new V(radius*cos(tau*u),1.4*sin(tau*u+radius+t),radius*sin(tau*u))),.5,ice,echo,36);
        this.star(spire,13,ice,echo);
        break;
      }
      case 'wheat':
        for(let j=0;j<8;j++) {
          const wave=(f:number)=>v(41*(f-.5),j*1.69-6+2.6*sin(f*6.2-t*3+j*.43),j*.45-3);
          this.stroke(wave,(j%3?.68:1.48)*r,j%3?gold:ivory,alpha*.76,42);
          for(let i=0;i<15;i++) this.halo(wave((i/15+t*.34)%1),2.9*r,gold,alpha,.22,.58);
        }
        for(const x of [-6,0,6]) {
          const sway=2.1*sin(3*t+x*.11);
          const stem=(f:number)=>v(x+f*f*sway,f*16-8,2);
          this.stroke(stem,.4*r,ivory,alpha);
          for(let i=0;i<9;i++) {
            const f=.48+.052*i,side=i%2?1:-1;
            const tip=stem(f).addScaledVector(this.right,1.56*r*side).addScaledVector(this.rise,2.32*r);
            g.fold(stem(f),stem(f+.1),tip,gold,alpha,1.94);
            this.star(tip,2*r,gold,alpha);
          }
        }
        break;
      case 'watch':
        for(let j=0;j<13;j++) {
          const x=o.x+(13+j*1.6)*r;
          this.halo(new V(x,o.y+(8+j*.39)*r,o.z),41*r,0xff7926,alpha*.23,.23,.12);
        }
        ring(0,0,8,8,.61,gold);ring(0,0,7.2,7.2,.24,ivory);ring(0,9.4,1.36,1.36,.5,gold);
        for(let i=0;i<12;i++) {
          const u=i*PI/6;
          line(5.9*sin(u),5.9*cos(u),7.1*sin(u),7.1*cos(u),.55,ivory);
        }
        line(0,0,5.6*sin(tau*open),5.6*cos(tau*open),.44,ice);
        line(0,0,3.4,-2.6,.59,ivory);
        for(let i=0;i<6;i++) line(-23,-4+i*.84,23,-3+i*.7,.6,0xff9843,alpha*.53);
        sparkle(0,0,10,gold);sparkle(8,0,6);
        break;
      case 'receipt':
        for(let j=0;j<9;j++) {
          const f=.22+.83*a,x=(j-4)*3.5*f;
          const y=-5+f*(8+5*cos(j*4)),w=(j===4?4.8:2.7)*r;
          const center=v(x,y,j*.64-2);
          for(const side of [-1,1]) {
            const wing=center.clone().addScaledVector(this.right,side*w).addScaledVector(this.rise,w*(.56+.43*sin(9*t+j)));
            const fold=center.clone().addScaledVector(this.right,side*.58*w).addScaledVector(this.rise,-.15*w);
            const tail=center.clone().addScaledVector(this.rise,-.76*w);
            g.fold(center,wing,fold,ivory,alpha,1.55);
            g.fold(center,fold,tail,side>0?gold:blue,alpha);
            this.star(wing,1.32*w,gold,alpha);
          }
          this.stroke(u=>center.clone().addScaledVector(this.rise,-u*7).addScaledVector(this.right,sin(u*4+t)),.27*r,gold,alpha*.72,16);
        }
        break;
      case 'ticket':
        for(const y of [-4,-5.5]) line(-20,y,18,y,.44,ivory);
        for(let i=-9;i<9;i++) line(i*1.9,-3.46,i*1.9,-6,.34,gold);
        for(let i=0;i<27;i++) {
          const u=i/27,x=19*a-2-u*27,y=-1+u*(10+1.5*cos(i*3));
          this.halo(v(x,y),r*(4+7*u),ice,alpha*(.67-.48*u));
          this.stroke(f=>v(x+(1+2*u)*cos(f*5+i),y+(1+2*u)*sin(f*5+i)),r*(1.56-.68*u),0xf4ffff,alpha*(1-u*.78),16);
        }
        sparkle(19*a-2,-3,8,gold);
        break;
      case 'petition':
        for(let j=-4;j<=4;j++) {
          const vein=(u:number)=>{
            const z=o.z+u*58*s(a,-.15,1.1);
            const x=stream(z)+j*.73+.69*sin(u*12+t*4+j*.39);
            return new V(x,.82+1.8*(1-u)+.49*cos(u*8+j),z);
          };
          this.stroke(vein,j%2?.48:.89,j%3?jade:ice,alpha,56);
          for(let i=0;i<8;i++) this.star(vein((i*.125+t*.74)%1),2.46,ice,.45*alpha);
        }
        g.fold(v(-7,2),v(7,2),v(-3,-3),ivory,alpha);
        g.fold(v(7,2),v(3,-3),v(-3,-3),0xecac51,alpha);
        g.fold(v(-3,1),v(0,6),v(3,1),ice,alpha);
        line(-8,-3.3,9,-3.3,.5,ice);
        break;
      case 'stove':
        for(let j=0;j<12;j++) {
          const f=.15+s(a,.024*j,.46+.024*j);
          const center=v(j?14*cos(j*2.4):0,j?8*sin(j*2.4):0,.51*j);
          const size=(j?2.6:6.8)*r*f;
          for(let i=0;i<9;i++) {
            const leaf=(angle:number,d:number)=>center.clone().addScaledVector(this.right,size*d*cos(angle)).addScaledVector(this.rise,size*d*sin(angle));
            const theta=i*tau/9+t*.33;
            g.quad(center,leaf(theta-.31,.77),leaf(theta,1),leaf(theta+.31,.77),j%2?0xff9153:0xffce48,alpha,1.6);
          }
          this.star(center,1.6*size,ivory,alpha);
        }
        for(let i=0;i<48;i++) {
          const u=(i*.618+t*.72)%1;
          this.halo(v(11*sin(i*17+u),20*u-6),2*r,gold,alpha*sin(PI*u),.32,1.1);
        }
        break;
      case 'tar':
        for(let i=0;i<46;i++) {
          const f=i*tau/46,h=(i+1)*tau/46;
          const edge=(u:number)=>v(14*cos(u),7*sin(u),sin(u)*1.76);
          g.fold(v(0,0),edge(f),edge(h),i<23?0x97ffee:0x2b8aaa,alpha*.76);
          const dust=v((12+12*a)*cos(f),(6+10*a)*sin(f));
          this.halo(dust,12*r,0xd5aa78,alpha*(1-open)*.47);
        }
        for(let i=0;i<4;i++) ring(0,0,14-i,7-.45*i,.37,i%2?ice:jade);
        for(let i=0;i<18;i++) {
          const x=9*cos(i*6.9),y=4*sin(8*i);
          line(x-2.1,y,x+2.1,y+.24,.38,ivory);
        }
        sparkle(-5,2,11);sparkle(7,-2,8);
        break;
      case 'bucket':
        for(let j=0;j<6;j++) {
          const cx=10*cos(j*2.4),cy=6*sin(j*2.4),h=2.5+2.5*sin(t*5+j);
          const center=v(cx,cy),leaf=(u:number)=>v(cx+5.4*cos(u),cy+3.57*sin(u));
          for(let i=0;i<22;i++) {
            const angle=i*.26+j;
            g.fold(center,leaf(angle),leaf(angle+.26),i%2?0x008e71:0x50cf68,alpha);
            if(i%4===0) this.stroke(f=>center.clone().lerp(leaf(angle),f),.19*r,ice,alpha*.76,4);
          }
          const pearl=v(cx,cy+h,2);
          g.pearl(pearl,1.47*r,0x55ffd8,alpha,1.3);
          this.star(pearl,5*r,ice,alpha);
          ring(cx,cy,2+h*.38,1+h*.17,.23,ice,alpha*.81);
        }
        break;
      case 'brush':
        // Follow the actual parabolic deck and both rails. Layer 1 draws
        // the same moving bristles from the water reflection camera.
        for(let j=-6;j<=6;j++) {
          const ribbon=(u:number)=>{
            const x=8.42-16.84*s(a,-.12,.61)*u;
            const y=arch(x)+railHeight+.16+.18*sin(7*u+t*4+j);
            return new V(x,y,(j<0?-front:front)+.12*j);
          };
          this.stroke(ribbon,.18,j%3?jade:ice,alpha,38);
          this.star(ribbon(1),3.8,jade,alpha*.67);
        }
        for(let i=0;i<6;i++) {
          const sweep=(u:number)=>new V(14-28*u,2.3+(5+i*.65)*sin(PI*u),.66*i+2.6*sin(PI*u*2+a));
          this.stroke(sweep,.51,i%2?jade:0x00865b,alpha*.88);
          this.star(sweep((i*.14+a)%1),4.7,ice,alpha);
        }
        break;
    }
  }

  // Six flecks find new resting places in the final composition: stars
  // above the village or beads caught in the reflection under the bridge.
  readonly flecks=Array.from({length:6},()=>new V());
  coda(sites:Site[],t:number) {
    sites.forEach(({point},i)=>{
      const u=s(t,8.07+.073*i,9.56+.064*i);
      if(!u) return;
      const dest=this.garden ? new V(-4.9+i*1.92,.41+.27*sin(i*4),5+2.2*cos(4*i))
        : new V(-28+i*11,23+8*sin(i*4),-16-12*cos(i));
      const q=this.flecks[i].copy(point).lerp(dest,u);
      q.y+=sin(PI*u)*18;
      const size=this.garden?1.6:5.9;
      this.star(q,size,this.garden?jade:gold,u*(.78+.21*sin(3*t+i)));
      if(this.garden) this.halo(q,size,ivory,u*.65,.22);
    });
  }
}
