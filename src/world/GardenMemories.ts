import * as T from 'three';
import { Atelier,Finish as F,loft,patch,tau } from '../gameplay/Atelier';
import { journal } from './GardenEstate';
import { tea } from './GardenTerrain';
import { MONET, gardenTitles } from '../data/monet';
import { arch, front, railHeight } from '../gameplay/MonetCG';
import { memoryIds, type MemoryId } from '../types/manifest';
import type { Ink } from './WindAtlas';

const {sin,cos,PI,abs}=Math;
const {smoothstep,clamp}=T.MathUtils;
const V=T.Vector3;
const brass=0xb98239,cream=0xffefc6,jade=0x276a65;

// Each group is baked in local space so the cup rims, gold leaf and wet
// highlights keep the same pivot as the inspection lens and boat physics.
function* makePiece(id:MemoryId,root:T.Group) {
  const a=new Atelier();
  const thread=(x:number,y:number,z:number,r:number,t:number,c:number,up=false)=>
    a.add(new T.TorusGeometry(r,t,8,48).rotateX(up?0:PI/2).translate(x,y,z),c,F.Brass);
  if(id==='letter') {
    a.box(0,.011,0,.59,.023,.41,.008,0x70382b,F.Hide);
    const ink=0x775846;
    const pageY=(x:number,z:number)=>.033+.018*sin(abs(x)*PI*3.19)+.008*(z+.12)**2;
    for(const s of [-1,1]) {
      for(let i=0;i<4;i++) {
        const page=patch(22,4,(p,u,v)=>{
          const x=s*(.001+.274*(s>0?1-u:u)-i*.0012),z=(v-.5)*(.392-.002*i);
          p.set(x,pageY(x,z)-.0042*(3-i),z);
        },false);
        a.add(page,i===3?cream:0xd7b882,F.Canvas);
      }
      const line=(pts:number[][],c:number,r=.00085)=>a.stroke(pts.map(([x,z])=>[x*s,pageY(x,z)+.001,z,r]),c,F.Canvas,.69,13,5);
      // A little field sketch on both leaves, including the reflection.
      for(const h of [.07,.084,.112]) line([[.026,h+.022],[.086,h-.008],[.173,h-.011],[.242,h+.012]],ink);
      for(let i=0;i<6;i++) {
        const x=.039+i*.037,z=.089+.086*(x-.14)**2-.021*sin(i*.53);
        line([[x,z-.015],[x+.001,z+.026]],ink);
      }
      for(let i=0;i<19;i++) {
        const x=.047+.177*sin(7*i)**2,z=.128+.043*cos(13*i)**2;
        line([[x-.014,z],[x,z-.002],[x+.021,z]],i%3?0x6f8e75:0xa8676c,.0013);
      }
      for(let i=0;i<8;i++) {
        const x=.19+.054*cos(i*4)**2;
        line([[x,-.155],[x+.011,-.067],[x+.006,-.021+.051*sin(i*3)]],i%2?0x587362:ink);
      }
      for(let i=0;i<15;i++) {
        const x=.031+.121*sin(3*i)**2,z=-.061+.083*cos(4*i);
        a.oval(x*s,pageY(x,z)+.001,z,.017,.0013,.004,i%3?0x85a391:0xca8c83,F.Canvas);
      }
      yield;
    }
    // Sculpted 3D vintage round brass spectacles standing naturally on the open sketchbook.
    const specPivot=new V(0,.052,.025);
    const yaw=-.18, tilt=-.16;
    const cy=cos(yaw), sy=sin(yaw), ct=cos(tilt), st=sin(tilt);
    const toSpec=(lx:number,ly:number,lz:number):[number,number,number]=>{
      // Tilt frame slightly back around X, then rotate casually on the page around Y.
      const ty=ly*ct-lz*st, tz=ly*st+lz*ct;
      return [specPivot.x+lx*cy+tz*sy, specPivot.y+ty, specPivot.z-lx*sy+tz*cy];
    };
    const specQuat=new T.Quaternion().setFromEuler(new T.Euler(tilt,yaw,0,'YXZ'));
    const rimR=.066, rimY=.068, rimX=.082;
    for(const s of [-1,1]) {
      // Main brass rim standing upright in 3D, with a fine inner bezel groove.
      const rimGeo=new T.TorusGeometry(rimR,.0042,12,48);
      rimGeo.applyQuaternion(specQuat);
      const [rx,ry,rz]=toSpec(rimX*s,rimY,0);
      a.add(rimGeo.translate(rx,ry,rz),brass,F.Brass);
      const innerGeo=new T.TorusGeometry(rimR-.0032,.0016,8,40);
      innerGeo.applyQuaternion(specQuat);
      a.add(innerGeo.translate(rx,ry,rz),0xe5b864,F.Brass);
      // Convex glass lens standing inside the vertical rim.
      const lensGeo=new T.SphereGeometry(1,28,14).scale(rimR-.003,rimR-.003,.0075);
      const lens=new T.Mesh(lensGeo,
        new T.MeshStandardMaterial({color:0xc2efe8,metalness:.14,roughness:.09,transparent:true,opacity:.34,depthWrite:false}));
      lens.position.set(rx,ry,rz);
      lens.quaternion.copy(specQuat);
      root.add(lens);
      // Specular crescent glint across the upper curved glass.
      a.stroke([
        [...toSpec(rimX*s-.032*s,rimY+.038,.006),.0016],
        [...toSpec(rimX*s-.006*s,rimY+.046,.007),.0024],
        [...toSpec(rimX*s+.024*s,rimY+.039,.006),.0007],
      ],0xf7fff5,F.Oil);
      // 3D endpiece lug & vertical hinge barrel.
      const [hx,hy,hz]=toSpec((rimX+rimR+.007)*s,rimY+.008,-.004);
      a.oval(hx,hy,hz,.0075,.0065,.009,0xe3b256,F.Brass);
      const [bx,by,bz]=toSpec((rimX+rimR+.011)*s,rimY+.008,-.014);
      a.oval(bx,by,bz,.0045,.009,.0045,brass,F.Brass);
      // Delicate 3D nose-pad arm & pearl-ivory pad behind the bridge.
      a.stroke([
        [...toSpec(.022*s,rimY+.003,-.004),.0018],
        [...toSpec(.028*s,rimY-.012,-.017),.0016],
        [...toSpec(.025*s,rimY-.022,-.022),.0014],
      ],brass,F.Brass);
      const [nx,ny,nz]=toSpec(.025*s,rimY-.025,-.024);
      a.oval(nx,ny,nz,.004,.013,.006,0xfff3d4,F.Oil);
      // 3D brass temple arm extending backward in space and curving down onto the page.
      a.stroke([
        [...toSpec((rimX+rimR+.011)*s,rimY+.008,-.014),.0036],
        [...toSpec((rimX+rimR+.013)*s,rimY+.006,-.095),.0034],
        [...toSpec((rimX+rimR+.007)*s,rimY-.005,-.175),.0032],
        [...toSpec((rimX+rimR-.003)*s,rimY-.026,-.212),.0036],
      ],brass,F.Brass);
      // Curved tortoiseshell earpiece resting on the upper sketchbook leaf.
      a.stroke([
        [...toSpec((rimX+rimR+.008)*s,rimY-.003,-.162),.0056],
        [...toSpec((rimX+rimR-.002)*s,rimY-.025,-.206),.0066],
        [...toSpec((rimX+rimR-.010)*s,rimY-.058,-.218),.0052],
        [...toSpec((rimX+rimR-.013)*s,rimY-.070,-.206),.0028],
      ],0x592d20,F.Hide);
    }
    // Arched 3D brass nose bridge joining both upright rims.
    a.stroke([
      [...toSpec(-.019,rimY+.011,0),.0038],
      [...toSpec(-.009,rimY+.026,.004),.0038],
      [...toSpec(0,rimY+.031,.005),.004],
      [...toSpec(.009,rimY+.026,.004),.0038],
      [...toSpec(.019,rimY+.011,0),.0038],
    ],brass,F.Brass);
    a.stroke([[-.036,.031,.149,.012],[-.041,.036,.204,.012],[-.056,.017,.244,.011]],0xb44436,F.Canvas,.18);
  } else if(id==='cobalt') {
    const shape=new T.Shape();
    shape.moveTo(-.331,.02);
    shape.bezierCurveTo(-.423,.204,.142,.321,.307,.118);
    shape.bezierCurveTo(.472,-.089,.205,-.271,-.028,-.216);
    shape.bezierCurveTo(-.103,-.196,-.074,-.114,-.195,-.154);
    shape.bezierCurveTo(-.323,-.198,-.395,-.047,-.331,.02);
    const hole=new T.Path();
    hole.absellipse(-.165,-.005,.049,.033,0,tau,false,-.27);
    shape.holes.push(hole);
    a.add(new T.ExtrudeGeometry(shape,{depth:.025,bevelSize:.005,bevelThickness:.005,bevelSegments:3,curveSegments:23})
      .rotateX(-PI/2).translate(0,.012,0),0xbd834e,F.Walnut);
    const colors=[0xf9de7e,0xe17849,0xc14164,0x7b54ae,0x2259b4,0x40ad9f,0xfff4de];
    for(let i=0;i<7;i++) {
      const theta=i*.494,x=-.278*cos(theta),z=-.168*sin(theta);
      a.add(loft([[.041,.044,.032],[.045,.054,.039],[.054,.046,.036],[.062,.033,.027],[.068,.022,.021],[.075,.014,.012],[.082,.0001,.001]],24,
        (p,u,v)=>{const d=.089*sin(19*u+v*5)+.069*cos(41*u);p.x*=1+d;p.x+=.018*v*v;p.z*=1+d;p.y+=.002*sin(31*u+11*v)})
        .rotateY(-theta).translate(x,0,z),colors[i],F.Oil);
      a.stroke([[x,.07,z,.002],[x+.006,.075,z-.004,.003],[x+.012,.079,z-.002,.0006]],cream,F.Oil);
      if(i===3)yield;
    }
    for(let i=0;i<14;i++) {
      const f=i*.0065;
      a.stroke([[-.092+f,.044,.033+f,.001],[-.035+f,.045,.017+f,.013],[.076+f*.5,.045,-.056+f,.012],[.119+.026*cos(i*4),.044,-.066+f,.001]],
        [0x4574b1,0x82bfc3,0xe0ceba,0xa9c7c2][i%4],F.Oil,.22,13,6,new V(0,0,1));
    }
    const handle=(rows:number[][],c:number,k:F)=>a.add(loft(rows,22).rotateZ(-PI/2).rotateY(-.12).translate(.056,.082,.124),c,k);
    handle([[-.18,.013],[-.14,.014],[.19,.01],[.296,.005],[.302,0]],0x55372a,F.Walnut);
    handle([[-.222,.018],[-.205,.017],[-.17,.016],[-.164,.014]],0xdfa752,F.Brass);
    handle([[-.308,0],[-.29,.012],[-.263,.019],[-.23,.02],[-.219,.017]],0x275799,F.Oil);
    for(let i=0;i<3;i++)handle([[-.221+i*.01,.018],[-.218+i*.01,.018]],0x805532,F.Brass);
  } else if(id==='paper_house') {
    const warp=(p:T.Vector3,u:number)=>{p.y+=.119*p.x*p.x-.052*p.z+.005*sin(3*tau*u);p.x-=.14};
    a.add(loft([[.022,0],[.022,.181],[.023,.267],[.031,.322],[.036,.327],[.041,.316],
      [.036,.251],[.044,.207],[.048,.178],[.116,.165],[.179,.154],[.196,.14],[.204,.121],
      [.196,.099],[.19,.058],[.193,.001]],80,warp),0xe5ac58,F.Straw);
    for(let i=0;i<12;i++) {
      const r=.187+i*.012;
      a.add(loft([[.038,r-.002],[.041,r],[.039,r+.002]],66,warp),i%3?0xf2c571:0x9a5f28,F.Straw);
    }
    a.add(loft([[.058,.181],[.067,.18],[.103,.173],[.117,.17]],72,warp),0x193453,F.Canvas);
    for(const s of [-1,1]) {
      a.stroke([[.016,.094,.082,.01],[.018,.108,.084+s*.055,.025],[.01,.097,.08+s*.076,.011],[.015,.084,.08,.004]],0x32476d,F.Canvas,.52);
    }
    a.oval(.023,.092,.085,.017,.021,.017,0x142e51,F.Canvas);
    yield;
    for(const s of [-1,1]) {
      const x=.284,z=s*.15;
      a.add(loft([[.006,.061],[.008,.086],[.023,.129],[.028,.135],[.031,.131],[.02,.082],[.021,.001]],52).translate(x,0,z),cream,F.Oil);
      thread(x,.03,z,.129,.002,brass);
      a.add(loft([[.022,.041],[.031,.047],[.039,.042],[.049,.052],[.062,.069],[.086,.081],[.132,.086],
        [.157,.093],[.162,.089],[.156,.084],[.11,.079],[.055,.057],[.047,0]],52).translate(x,0,z),0xfff8dc,F.Oil);
      a.stroke([[x+.084,.136,z,.009],[x+.139,.14,z,.011],[x+.136,.102,z,.008],[x+.074,.073,z,.008]],cream,F.Oil,1,26,9);
      thread(x,.134,z,.087,.003,jade);thread(x,.16,z,.091,.0026,brass);
      for(let k=0;k<12;k++) {
        const f=k*tau/12;
        a.oval(x+.085*cos(f),.114,z+.085*sin(f),.006,.013,.006,k%2?jade:0x78aa91,F.Oil,.31);
      }
      a.add(loft([[.149,.084],[.152,.084],[.15,.075],[.15,0]],54).translate(x,0,z),0x964c20,F.Hide);
      a.stroke([[x-.046,.152,z-.031,.001],[x-.026,.153,z-.048,.002],[x+.029,.152,z-.047,.001]],cream,F.Oil);
    }
  } else {
    thread(0,-.032,0,.033,.007,brass,true);
    a.stroke([[0,-.047,0,.004],[.004,-.264,.003,.004],[0,-.414,0,.003]],brass,F.Brass);
    a.add(loft([[-.11,0],[-.091,.053],[-.079,.052],[-.065,.024],[-.064,0]],32),jade,F.Oil);
    thread(0,-.269,0,.163,.006,brass);
    thread(0,-.239,0,.16,.002,cream);
    a.oval(0,-.283,0,.034,.049,.034,0xe1a343,F.Brass);
    const paper=(u:number,t:number)=>[.103*(u-.5)+.012*sin(t*5),-.394-.257*t,.019*sin(t*7)+.023*(u-.5)*cos(4*t)];
    a.add(patch(6,24,(p,u,t)=>{const [x,y,z]=paper(u,t);p.set(x,y,z)},false),0xffead1,F.Canvas);
    for(let i=0;i<6;i++) {
      const [x,y,z]=paper(.53+.17*sin(i*1.67),.24+i*.097);
      a.oval(x,y,z,.009,.017,.004,i%2?jade:0xb083bd,F.Oil,.39*sin(i*3.6));
    }
    yield;
    const glass=new T.Mesh(loft([[-.276,.161],[-.268,.165],[-.249,.158],[-.221,.159],[-.19,.148],
      [-.157,.131],[-.129,.105],[-.101,.061],[-.089,.036],[-.084,.007]],56),
      new T.MeshStandardMaterial({color:0x88ddd9,roughness:.066,transparent:true,opacity:.37,depthWrite:false,side:T.DoubleSide}));
    root.add(glass);
    for(let i=0;i<8;i++) {
      const theta=i*PI/4;
      for(let k=0;k<5;k++) {
        const q=k*tau/5,h=-.211+.017*sin(q),f=theta+.103*cos(q),r=.156-.24*(h+.211);
        a.oval(r*sin(f),h,r*cos(f),.01,.012,.009,i%2?0xc6a7f4:cream,F.Oil,q);
      }
      a.oval(.158*sin(theta),-.211,.158*cos(theta),.009,.009,.009,0xffcd69,F.Brass);
    }
    for(const s of [-1,1]) a.stroke([[s*.032,-.105,-.063,.001],[s*.079,-.146,-.094,.004],[s*.104,-.183,-.108,.001]],0xdefff5,F.Oil);
  }
  a.finish(root,'吉维尼 · '+gardenTitles[id]);
}

export const bellX=-.86;
const poses:Record<MemoryId,[number,number,number,number]>={
  // azimuth, elevation, framing span, height of focus relative to base
  letter:[.34,.76,1.02,.088],cobalt:[.27,.92,1.14,.062],
  windmill:[PI-.24,.14,1.31,-.332],paper_house:[.4,.7,1.52,.108],
};

export class GardenMemories {
  readonly pieces={letter:new T.Group(),cobalt:new T.Group(),windmill:new T.Group(),paper_house:new T.Group()};
  readonly found=new Set<MemoryId>();
  private readonly targets={letter:new V(),cobalt:new V(),windmill:new V(),paper_house:new V()};
  private readonly lens=new T.PerspectiveCamera();
  private readonly a=new V();
  private age=0;
  private turn=0;
  private study?:MemoryId;
  private stirring=0;
  private readonly b=new V();
  private swing=9;
  *plant(group:T.Group,boat:T.Group) {
    const {letter,cobalt,windmill,paper_house}=this.pieces;
    letter.position.set(journal.x,.99,journal.z);
    cobalt.position.set(-.012,.419,-1.05);
    paper_house.position.set(tea.x,1.14,tea.z);
    windmill.position.set(bellX,arch(bellX)+railHeight-.074,front-.254);
    const vine=new Atelier();
    vine.stroke([[0,.02,.19,.016],[0,.047,-.065,.014],[0,-.012,-.132,.012],[0,.009,-.162,.008]],brass,F.Brass);
    for(const side of [-1,1]) {
      const x=side*.369;
      vine.stroke([[0,.064,.113,.014],[x*.52,.098,.108,.018],[x,.02,.046,.011],[x,-.336,.025,.002]],0x537047,F.Walnut);
      for(let i=0;i<10;i++) {
        const f=i*.098;
        vine.stroke([[x*f,.082,.113,.006],[x*f+.035,.132,.119,.044],[x*f+.098,.155,.081,.001]],
          i%2?0x85a65e:0x427f57,F.Canvas,.34,7,5);
      }
      for(let i=0;i<24;i++) {
        const f=i/24,r=.049*(1-f)+.009;
        vine.add(loft([[-r*.93,.001],[0,r],[r*.7,r*.61],[r,.002]],10).rotateZ(.36*sin(i))
          .translate(x+r*sin(i*2.4),-.33*f,.042+r*cos(i*2.4)),i%2?0xc7a2e6:0x8f68c8,F.Canvas);
      }
    }
    const hook=vine.finish(group,'风铃 · 紫藤铜钩');
    hook.position.copy(windmill.position).z+=.144;
    group.add(letter,paper_house,windmill);
    boat.add(cobalt);
    for(const id of memoryIds) {
      this.pieces[id].name=gardenTitles[id];
      yield* makePiece(id,this.pieces[id]);
      yield;
    }
    this.locate();
  }
  private locate() {
    for(const id of memoryIds) {
      const q=this.targets[id].set(0,poses[id][3],0);
      this.pieces[id].localToWorld(q);
    }
  }
  target(id:MemoryId) { return this.targets[id]; }
  private focused?:MemoryId;
  nearby(p:T.Vector3,ray?:T.Ray) {
    let best=Infinity,hit;
    for(const id of memoryIds) {
      const point=this.targets[id],d=(p.x-point.x)**2+(p.z-point.z)**2;
      const dy=point.y-p.y;
      const held=id===this.focused;
      if(d>(held ? 2.56 : 2.4)**2 || dy<-.5 || dy>1.67) continue;
      const score=ray ? ray.distanceSqToPoint(point) : d-(held ? .4 : 0);
      if(score>=best || ray && score>.245) continue;
      best=score;
      hit={id,point,label:MONET.memories[id].prompt};
    }
    if(!ray) this.focused=hit?.id;
    return hit;
  }
  touch(id:MemoryId) {
    this.focused=undefined;
    this.age=this.turn=0;
    this.stirring=1;
    this.study=id;
    this.found.add(id);
    if(id==='windmill') this.ring();
  }
  ring() { this.swing=0; }
  update(dt:number,time:number,ink:Ink,film=false) {
    this.age+=dt;
    this.swing+=dt;
    this.pieces.windmill.rotation.z=.063*sin(time*2.3)+.52*sin(this.swing*10)*Math.exp(-1.36*this.swing);
    this.locate();
    if(this.study && this.study!=='windmill') this.highlights(this.study,ink,time);
    this.stirring*=Math.exp(-dt*1.9);
    if(film) return;
    for(const id of memoryIds) {
      const glow=this.found.has(id) ? .39 : 1;
      const p=this.targets[id],a=this.a.copy(p);
      a.y+=.23+.045*sin(3*time+p.x);
      ink.line(a,a,.44,0xffcf72,glow*(.48+.22*sin(4*time+p.z)));
      ink.line(a,a,.087,0xfff7ca,glow);
    }
  }
  // Local glints follow the real miniatures, even as the hull rolls.
  // Turning the inspection lens catches the next daub or stirs the tea.
  private highlights(id:Exclude<MemoryId,'windmill'>,ink:Ink,time:number) {
    const matrix=this.pieces[id].matrixWorld,a=this.a,b=this.b;
    const view=this.turn+.19*sin(time*1.45);
    const glow=.32+.57*this.stirring;
    if(id==='paper_house') {
      for(let s=-1;s<=1;s+=2) {
        const phase=(time*.56+s*.19+10)%1,r=.011+.063*phase;
        for(let i=0;i<16;i++) {
          const u=i*PI/8,v=u+.34;
          a.set(.284+r*cos(u),.164,.15*s+r*sin(u)).applyMatrix4(matrix);
          b.set(.284+r*cos(v),.164,.15*s+r*sin(v)).applyMatrix4(matrix);
          ink.line(a,b,.0036,cream,(.21+.59*this.stirring)*sin(phase*PI)*(.57+.43*cos(u-view)));
        }
        const angle=view+s*1.98;
        a.set(.284+.087*cos(angle),.162,.15*s+.087*sin(angle)).applyMatrix4(matrix);
        ink.line(a,a,.024,cream,glow);
      }
    } else if(id==='letter') {
      for(let s=-1;s<=1;s+=2) {
        const x=s*.093+.043*sin(view*2+s*.5);
        a.set(x-.016,.068,-.029).applyMatrix4(matrix);
        b.set(x+.016,.068,-.063).applyMatrix4(matrix);
        ink.line(a,b,.009,0xf4ffee,glow);
        ink.line(b,b,.025,cream,.41*glow);
      }
    } else {
      for(let i=0;i<7;i++) {
        const angle=i*.494,f=.5+.5*cos(angle*2-2*view-time*1.61);
        a.set(-.2585*cos(angle)-.006,.075,-.156*sin(angle)).applyMatrix4(matrix);
        ink.line(a,a,.026,cream,f**5*glow);
      }
    }
  }
  close() { this.study=undefined; }
  // The controller reconstructs the walking view each frame. Blend only
  // the rendered pose so inspecting a keepsake never changes the orbit.
  inspect(camera:T.PerspectiveCamera,dt:number,view:{id?:MemoryId;turn:number;fold:number;open?:number}) {
    if(!view.id) return 0;
    const id=view.id,p=this.target(id),lens=this.lens;
    const k=view.open ?? T.MathUtils.smootherstep(this.age,0,.92)*(view.fold ? 1-smoothstep(performance.now()-view.fold,0,530):1);
    this.stirring=Math.max(this.stirring,smoothstep(abs(view.turn-this.turn),.02,.38));
    this.turn=T.MathUtils.damp(this.turn,view.turn,9,dt);
    const [heading,pitch,span]=poses[id];
    const yaw=heading+(id==='windmill'?clamp(this.turn,-.8,.8):
      id==='letter'?clamp(this.turn,-.67,1.5):this.turn);
    const tangent=Math.tan(camera.fov*PI/360);
    const r=span/(2*tangent*Math.min(1,camera.aspect*1.12));
    lens.position.set(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)).multiplyScalar(r).add(p);
    lens.lookAt(p);
    lens.rotateX(-Math.atan(.27*tangent));
    camera.position.lerp(lens.position,k);
    camera.quaternion.slerp(lens.quaternion,k);
    camera.updateMatrixWorld();
    return k;
  }
}
