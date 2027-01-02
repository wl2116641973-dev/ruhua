import { distantRelief } from '../shaders/VistaPaint';
import * as T from 'three';
import { cypressLight } from './CypressLight';
import { SceneryBatch } from './SceneryBatch';
import { paintSurface,trunkMarks } from './SurfaceStrokes';
import { StrokeBatch } from './StrokeBatch';
import { vitality } from '../shaders/Vitality';
import { bridge } from './Vegetation';
import { roofProfile } from './SolidField';
import type { LivingTrail } from './LivingTrail';

const {sin,cos,PI}=Math;
const V=T.Vector3;
type Roof={saltbox:boolean;x:number;y:number;z:number;halfWidth:number;halfDepth:number;rise:number;c:number;s:number};
const slate=[0x0e1e46,0x23385f,0x33528b,0x254474,0x152947,0x496497,0x192c51];
const rim=[0x315383,0x5c87b5,0x244675,0x4075a0,0x768a9d];
const tree=[0x092132,0x123640,0x15454b,0x0b232c,0x226057,0x234a38,0x3a6643,0x142941];
const leaf=[0x456f58,0x568a73,0x639788,0x4c7347,0x849956];

export class NightRelief {
  private stone=new StrokeBatch(27189);
  private flames=new StrokeBatch(31889);

  private thicket=new StrokeBatch(98724);
  private offsets:number[]=[];
  private surfaces=new StrokeBatch(4867);
  private clock={value:0};
  private age={value:-1};
  private tips:T.Vector3[]=[];
  private stars?:T.InstancedMesh;

  update(time:number,age:number) {
    this.clock.value=time;
    this.age.value=age;
    if(this.stars)this.stars.visible=age>=0;
  }

  // Interpolate the very same four tongues used by flameGeometry. Wind
  // is expressed in the local X column, including each tree's rotation.
  *cypress(g:T.BufferGeometry,m:T.Matrix4){
    const batch=this.thicket,r=batch.random,{position,spine,uv}=g.attributes;
    const p=new V(),q=new V(),a=new V(),b=new V(),dir=new V(),n=new V(),dry=new V();
    const root=new V().setFromMatrixPosition(m),wind=new V().setFromMatrixColumn(m,0);
    const height=m.elements[5];
    const ring=(k:number,f:number,out:T.Vector3)=>
      out.fromBufferAttribute(position,k).lerp(q.fromBufferAttribute(position,k+1),f);
    for(let lobe=0;lobe<4;lobe++){
      yield;
      const count=Math.round((lobe?27:52)*height);
      for(let i=0;i<count;i++){
        const t=.022+.962*r(),row=Math.floor(t*12),col=Math.floor(r()*10),u=r(),v=t*12-row;
        const k=(13*lobe+row)*11+col;
        ring(k,u,a);ring(k+11,u,b);
        p.copy(a).lerp(b,v);
        const x=T.MathUtils.lerp(spine.getX(k),spine.getX(k+11),v);
        const z=T.MathUtils.lerp(spine.getY(k),spine.getY(k+11),v);
        const h=Math.max(0,p.y),f=T.MathUtils.smoothstep(h,0,.38);
        const rib=.18+.043*sin((uv.getX(k)+u*.1)*37.699+t*21)+.27*Math.exp(-15*h);
        dry.set(f*x+rib*(p.x-x)+h*h*.13*sin(root.x*.31+root.z*.57),
          p.y-h*(.17+.066*sin(3*h)),f*z+rib*(p.z-z)).applyMatrix4(m);
        n.set(p.x-x,0,p.z-z).transformDirection(m);
        dir.subVectors(b.applyMatrix4(m),a.applyMatrix4(m)).normalize();
        dir.applyAxisAngle(n,.24*sin(t*10+lobe)+.38*(r()-.5)).addScaledVector(n,.05+.19*r());
        const size=(.69+.58*r())*(1-.65*t**5)*Math.min(1.25,.62+.044*height);
        p.applyMatrix4(m).addScaledVector(n,.044*size);
        const colours=r()<.1+.24*t+.08*n.x?leaf:tree;
        batch.dab(p,dir,n,size*(.67+.71*r()),size*(.118+.147*r()),.139*size,
          colours[Math.floor(r()*colours.length)],root.x,root.z,wind.x*h*h,wind.z*h*h);
        dry.sub(p);
        this.offsets.push(dry.x,dry.y,dry.z,0);
      }
    }
  }

  grove(g:T.BufferGeometry,m:T.Matrix4,leaves:boolean,olive:boolean){
    const batch=this.thicket,r=batch.random,root=new V().setFromMatrixPosition(m);
    const h=m.elements[5],x=m.elements[0],z=m.elements[2];
    const wind=new T.Vector2();
    const follow=(local:T.Vector3,bark:boolean)=>{
      const flex=Math.max(0,local.y),fall=T.MathUtils.smoothstep(flex,.27,.87);
      this.offsets.push(flex,fall,fall*(.041+.067*Math.hypot(local.x,local.z))*h,bark?1:2);
      wind.set(x*flex*flex,z*flex*flex);
    };
    if(!leaves){
      trunkMarks(g,m,batch,false,(p,axis,n,local,s,tone)=>{
        follow(local,true);
        batch.dab(p,axis,n,.81*s,.105*s,.078*s,tone,root.x,root.z,wind.x,wind.y);
      });
      return;
    }
    const spray=g.getAttribute('spray'),local=new V(),p=new V(),axis=new V(),out=new V();
    const tones=olive?[0x538877,0x71a38c,0x647c61,0x93a967,0xabc079,0x457675]:
      [0x345973,0x4c897f,0x609170,0x477276,0x317278,0x789746];
    const tint=new T.Color(),count=olive?239:Math.min(187,Math.ceil(15*h));
    for(let i=0;i<count;i++){
      const k=4*Math.floor(r()*spray.count/4);
      local.fromBufferAttribute(spray,k);
      p.copy(local).applyMatrix4(m);
      out.subVectors(p,root);out.y-=h*.46;out.normalize();
      axis.set(out.z,.39+.84*r(),-out.x).applyAxisAngle(out,.77*(r()-.5));
      const s=(.65+.76*r())*(olive?.94:1.09);
      p.addScaledVector(out,.12+.31*r());
      tint.setHex(tones[i%tones.length]).multiplyScalar(.39+.8*Math.abs(spray.getW(k)));
      follow(local,false);
      batch.dab(p,axis,out,s*.68,s*.278,s*.159,tint,root.x,root.z,wind.x,wind.y);
    }
  }

  facade(shape:string,g:T.BufferGeometry,m:T.Matrix4,tint:T.Color){
    const wood=['timber','louver','oakDoor','reveal','windowBox'].includes(shape);
    if(!wood && !['masonry','step','block','octagon','arcade','roof','saltbox','tile','lancet'].includes(shape))return;
    const trim=g.hasAttribute('color');
    const broad=shape==='masonry' && Math.abs(m.determinant())>2;
    paintSurface(this.surfaces,g,m,trim?null:tint,wood?8:broad?9:shape==='step'?10:4,
      false,wood,trim?.48:wood?.75:broad?1.24:1,shape==='block'?.008:broad?.029:Infinity);
  }

  *verge(path:(z:number)=>number,y:(x:number,z:number)=>number){
    const b=this.surfaces,r=b.random,p=new V(),dir=new V(),normal=new V();
    const meadow=[0x27616a,0x365b78,0x253961,0x426b65,0x647e59,0x526f93];
    const iris=[0x8961ce,0x5745a5,0x7072dc,0x939fee];
    for(let i=0;i<8900;i++){
      if(!(i%320)) yield;
      const z=r()*75+2,edge=i<3600,side=r()>.5?1:-1;
      const x=edge?path(z)+side*(1.19+2.7*r()**2):r()*86-43;
      if(z<6 || (z<20 && Math.abs(x-path(z))<3.4))continue;
      const h=y(x,z),dx=(y(x+.15,z)-y(x-.15,z))/.3,dz=(y(x,z+.15)-y(x,z-.15))/.3;
      normal.set(-dx,1,-dz).normalize();
      const flower=edge && z>20 && Math.abs(x-path(z))>1.83 && r()<.24;
      const u=edge?(path(z+.2)-path(z-.2))/.4+.66*(r()-.5):sin(z*.31+x*.16);
      dir.set(u,dx*u+dz+(flower?2.8:r()*.46),1);
      const tones=flower?iris:meadow;
      b.dab(p.set(x,h+(flower?.145:.008),z),dir,normal,.24+.47*r(),.061+.095*r(),.058,
        tones[Math.floor(r()*tones.length)],0,0,0,1);
    }
  }

  // Sample the actual deformed rings before the tree is merged. Store the
  // vector back to the bare fork, so halfway-open foliage never floats.
  flame(geometry:T.BufferGeometry,rows:number,segments:number,leader:boolean) {
    const batch=this.flames,rand=batch.random;
    const {position,bare,normal}=geometry.attributes;
    this.tips.push(new V().fromBufferAttribute(position,0));
    const p=new V(),axis=new V(),out=new V(),dry=new V(),stride=segments+1;
    for(let j=0;j<(leader?1160:340);j++){
      const row=1+Math.floor(rand()*(rows-1)),k=row*stride+Math.floor(rand()*segments);
      p.fromBufferAttribute(position,k);
      axis.fromBufferAttribute(position,k-stride).sub(dry.fromBufferAttribute(position,k+stride)).normalize();
      out.fromBufferAttribute(normal,k);
      const tip=1-row/rows;
      const highlight=rand()<.09+.18*tip && out.x+out.z>.3;
      const colours=highlight?leaf:tree;
      const weight=(.54+.58*rand())*(1-.51*tip**6);
      p.addScaledVector(axis,(rand()-.5)*.33).addScaledVector(out,.038*weight);
      dry.fromBufferAttribute(bare,k).sub(p);
      axis.addScaledVector(out,.035+.29*rand());
      batch.dab(p,axis,out,(.57+.94*rand())*weight,(.103+.23*rand())*weight,.141*weight,
        colours[Math.floor(rand()*colours.length)],dry.x,dry.y,dry.z,rand());
    }
  }

  roofs(roofs:Roof[]){
    const batch=this.stone,rand=batch.random;
    const p=new V(),dir=new V(),normal=new V();
    for(const {x,y,z,halfWidth:w,halfDepth:d,rise,c,s,saltbox} of roofs){
      const peak=saltbox?-.3:0,across=new V(c,0,-s);
      for(const side of [-1,1]){
        const slope=rise*(1-roofProfile(side,saltbox))/(d*Math.abs(side-peak));
        normal.set(side*s*slope,1,side*c*slope).normalize();
        // Loaded horizontal passes along ridge and fascia, shorter pulls
        // down the tiled pitches. Account for the raised coping at each end.
        const count=Math.ceil(16*w+5*d*w);
        for(let i=0;i<count;i++){
          const crest=i<count*.22,eave=i>=count*.22 && i<count*.46,gable=i>count*.83;
          const u=gable?(i%2?1:-1)*(w-.03):(rand()*2-1)*w;
          const t=crest?peak:eave?side:peak+(.08+.84*rand())*(side-peak);
          const h=y+rise*roofProfile(t,saltbox);
          p.set(x+u*c+t*d*s,h,z-u*s+t*d*c);
          if(crest || eave){
            dir.set(c,.23*(rand()-.47),-s);
            p.y+=(crest?.117:.056)+.049*(rand()-.5);
          }else{
            dir.set(side*s,-slope,side*c).normalize().addScaledVector(across,.34*(rand()-.5));
            p.addScaledVector(normal,gable?.123:.071);
          }
          const tones=(crest||gable||eave) && rand()<.46?rim:slate;
          batch.dab(p,dir,normal,.24+.46*rand(),.073+.143*rand(),.064+.073*rand(),
            tones[Math.floor(rand()*tones.length)],0,0,0,rand());
        }
      }
    }
  }

  spire(base:T.Vector3,height:number,radius:number) {
    const rand=this.stone.random;
    for(let i=0;i<680;i++){
      const angle=Math.floor(rand()*8)*PI/4;
      const t=.064+rand()*.901,edge=(rand()*2-1)*sin(PI/8),size=1-.68*t;
      const x=radius*(sin(angle)*cos(PI/8)+edge*cos(angle));
      const z=radius*(cos(angle)*cos(PI/8)-edge*sin(angle));
      const p=new V(x*(1-t),height*t,z*(1-t)).add(base);
      const n=new V(sin(angle),radius*cos(PI/8)/height,cos(angle)).normalize();
      const dir=new V(-x+.91*(rand()-.5),height,-z+.91*(rand()-.5));
      const tones=Math.abs(edge)>.32 && rand()<.54?rim:slate;
      this.stone.dab(p.addScaledVector(n,.024),dir,n,size*(.56+rand()*1.1),size*(.117+.22*rand()),
        size*.142,tones[Math.floor(rand()*tones.length)],0,0,0,rand());
    }
  }

  parapet(deck:(z:number)=>number,arch:(z:number)=>number) {
    const rand=this.stone.random,{x,z,halfLength:l,halfWidth:r}=bridge;
    for(const side of [-1,1])for(let i=0;i<260;i++){
      const cap=i%2===0,f=cap?deck:arch,u=z+(rand()*2-1)*(cap?l:4.77);
      const p=new V(x+side*(r+(cap?rand()*.36-.33:.098)),f(u)+(cap?.775:.32*rand()),u);
      const n=cap?new V(0,1,0):new V(side,0,0);
      const dir=new V(.14*(rand()-.5),(f(u+.02)-f(u-.02))/.04,1);
      const tones=cap?[0x968d86,0x817a77,0xbdab8e,0x627698]:rim;
      this.stone.dab(p,dir,n,.15+.35*rand(),.048+.097*rand(),.047,
        tones[Math.floor(rand()*tones.length)],0,0,0,rand());
    }
  }

  ridge(geo:T.PlaneGeometry){
    const rand=this.stone.random,attr=geo.attributes.position;
    const a=new V(),b=new V(),p=new V(),normal=new V();
    for(let i=0;i<geo.parameters.widthSegments;i++){
      a.fromBufferAttribute(attr,i);b.fromBufferAttribute(attr,i+1).sub(a);
      normal.set(-a.x,0,-a.z).normalize();
      for(let j=0;j<2;j++){
        p.copy(a).addScaledVector(b,rand());
        p.y-=j*1.37;
        const tones=j?slate:rim;
        this.stone.dab(p,b,normal,2.3+rand()*4.1,.69+1.38*rand(),.77,
          tones[Math.floor(rand()*tones.length)],0,0,0,rand());
      }
    }
  }

  *mount(parent:T.Group,cypress:T.Group,trail:LivingTrail,registration:T.IUniform,province:T.IUniform) {
    const uniforms={uRestoration:trail.cure,uRegister:registration};
    const declarations=vitality+'uniform float uRestoration,uRegister;';
    this.stars=cypressLight(this.tips,this.age,registration);
    this.stars.visible=false;
    cypress.add(this.stars);
    const foliage=this.flames.bake('火焰柏 · 枝尖与叶脊',{
      uniforms:{...uniforms,uAge:this.age},declarations:declarations+'uniform float uAge;',vertex:`
        float sap=lifeAt(modelMatrix[3].xyz,uRestoration);
        centre+=mark.xyz*(1.-sap);
        load=smoothstep(.14+.43*mark.w,.95,sap)*(1.-smoothstep(.0,.52,uRegister));
        pigment*=.54+.46*sap;
        float h=clamp(centre.y*.05,0.,1.);
        float a=atan(centre.x-h*1.32,centre.z);
        float curl=.5+.5*cos(a-17.467*h);
        float t=uAge-4.22*h+.34*curl-.28*mark.w;
        float live=smoothstep(-.14,.2,t);
        float crest=live*(1.-smoothstep(.2,1.42,t));
        float pulse=.77+.23*sin(uAge*2.7+17.*h+5.*a);
        float spark=smoothstep(.58,.92,mark.w+.21*curl+.1*h);
        float after=live*(.19+.81*h*h)*(.65+.35*pulse);
        vec3 mint=vec3(.039,.43,.198);
        vec3 gold=vec3(1.84,.794,.073);
        pigment+=mix(mint,gold,spark)*(after*(.45+.86*spark)+crest*(.84+.93*curl));
        load*=1.+.27*crest+.097*after;
      `,
    });
    yield;
    const tiles=this.stone.bake('屋瓦、石拱与阿尔皮勒山脊',{
      uniforms:{...uniforms,uProvince:province},declarations:declarations+distantRelief+'uniform float uProvince;',vertex:`
        centre.y-=distantDrop(centre.xz);
        float sap=lifeAt(centre,uRestoration);
        float dist=distance(centre,cameraPosition);
        load=(.39+.61*sap)*(1.-smoothstep(.0,.65,uRegister));
        if(max(abs(centre.x),abs(centre.z))>136.) load*=uProvince;
        pigment*=mix(vec3(.37,.42,.56),vec3(1.),sap);
        pigment=mix(pigment,vec3(.069,.15,.33),.6*smoothstep(29.,129.,dist));
      `,
    });
    yield;
    const wood=this.thicket.bake('坡地火焰柏、银橄榄与林木', {
      uniforms:{...uniforms,uTime:this.clock},declarations:declarations+`
        attribute vec4 follow;
        uniform float uTime;`,
      vertex:`
        float sap=lifeAt(vec3(mark.x,0.,mark.y),uRestoration);
        float dry=1.-sap;
        if(follow.w<.5){
          centre+=dry*follow.xyz;
          centre.xz+=mark.zw*.072*sap*sin(uTime*1.35+mark.y);
          load=smoothstep(.2,.94,sap);
        }else{
          float flex=follow.x;
          float phase=dot(mark.xy,vec2(.37,.53))+uTime*1.18;
          centre.xz+=mark.zw*(.074*sap*sin(phase+.8*flex)+.082*dry*sin(mark.y));
          centre.xz=mix(centre.xz,mark.xy,.14*dry*follow.y);
          centre.y-=dry*follow.z;
          load=follow.w>1.5?smoothstep(.32,.93,sap):.66+.34*sap;
        }
        float d=distance(centre,cameraPosition);
        load*=(1.-smoothstep(29.,46.,d))*(1.-smoothstep(.0,.62,uRegister));
        pigment=mix(pigment*mix(vec3(.5,.43,.49),vec3(1.),sap),vec3(.058,.137,.259),.56*smoothstep(10.,58.,d));
      `
    });
    wood.geometry.setAttribute('follow',new T.InstancedBufferAttribute(new Float32Array(this.offsets),4));
    this.offsets=[];
    yield;
    const walls=this.surfaces.bake('青石墙、门窗与鸢尾花径',{
      uniforms,declarations,vertex:`
        float sap=lifeAt(centre,uRestoration);
        float d=distance(centre,cameraPosition);
        load=(1.-smoothstep(18.,30.,d))*(1.-smoothstep(.0,.62,uRegister));
        load*=mix(.65+.35*sap,smoothstep(.09,.9,sap),mark.w);
        pigment*=mix(vec3(.35,.4,.6),vec3(1.),sap);
      `
    });
    trail.bind(wood.material);
    trail.bind(walls.material);
    for(const [mesh,padding,reach] of [[wood,2.4,47],[walls,.35,31]] as const) {
      const batch=new SceneryBatch(mesh,padding,reach,undefined,true);
      yield* batch.pack();
      parent.add(batch);
    }
    trail.bind(tiles.material);
    trail.bind(foliage.material);
    parent.add(tiles);
    cypress.add(foliage);
  }
}
