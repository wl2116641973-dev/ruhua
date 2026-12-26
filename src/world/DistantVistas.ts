import * as T from 'three';
import { vistaPaint,type VistaLight } from '../shaders/VistaPaint';
import { SceneryBatch,sceneryBatch } from './SceneryBatch';
import { Stencil,orchard,cypress,roadside } from './VistaGeometry';
import { farm,steeple,mill,span,hayrick } from './VistaVillage';
import { edge,type Height } from './VistaTerrain';
import { brookZ,brookWidth } from './Vegetation';
import { worldEdge } from './SolidField';

const {sin,cos,PI,max,min,abs,floor}=Math;
type Stamp=[number,number,number,number,number,number,number,number];
type Plot={x:number;z:number;r:number};
type Options={
  parent:T.Group;
  ground:T.BufferGeometry[];
  height:Height;
  light:VistaLight;
  night:boolean;
  roots?:{x:number;z:number;size:number}[];
};

// A separate deterministic layout. Nothing is added to the walkable
// world's solids, collectibles, lamp count, or random number streams.
export function* outskirts({parent,ground,height,light,night,roots}:Options) {
  let seed=night?18890617:18990523;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=(palette:number[])=>palette[floor(rnd()*palette.length)];
  const plots=new Map<number,Plot[]>();
  const cell=(x:number,z:number)=>floor(x/12)+128*floor(z/12);
  const clear=(x:number,z:number,r:number)=>{
    if(edge(x,z)<worldEdge+r+.8 || edge(x,z)>(night?235:261))return false;
    if(night && abs(x)<139 && abs(z-brookZ(x))<brookWidth(x)+r+.3)return false;
    const key=cell(x,z);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++) {
      const row=plots.get(key+i+j*128);
      if(row)for(const p of row)if((x-p.x)**2+(z-p.z)**2<(r+p.r)**2)return false;
    }
    return true;
  };
  const occupy=(x:number,z:number,r:number)=>{
    const key=cell(x,z);
    let list=plots.get(key);
    if(!list)plots.set(key,list=[]);
    list.push({x,z,r});
  };
  for(const p of roots??[])if(edge(p.x,p.z)>113)occupy(p.x,p.z,1.9*p.size);

  // Rasterise root and eave shadows once. Both copies of every tile
  // edge read the same value. This CPU scratch map never reaches WebGL.
  const size=1088,shade=new Uint8Array(size*size);
  function shadow(x:number,z:number,r:number,amount=.71) {
    for(let i=Math.ceil(2*(x-r));i<=2*(x+r);i++)for(let j=Math.ceil(2*(z-r));j<=2*(z+r);j++){
      const w=1-((i*.5-x)**2+(j*.5-z)**2)/(r*r);
      if(w<=0)continue;
      const k=(j+size/2)*size+i+size/2;
      shade[k]=max(shade[k],255*w*w*amount);
    }
  }
  const towns=new Stencil(),broad:Stamp[]=[],upright:Stamp[]=[],tufts:Stamp[]=[];
  const point=(side:number,u:number,v:number):[number,number]=>
    side===0?[u,-v]:side===1?[v,u]:side===2?[-u,v]:[-v,-u];
  // Find a shelf with a good view. Rank the actual footprint, not
  // just the normal at one vertex. Thick foundations meet the low side.
  function shelf(x:number,z:number,r:number,range:number,tall=false) {
    let best=-Infinity,result;
    for(let j=0;j<26;j++) {
      const a=x+(rnd()-.5)*range,b=z+(rnd()-.5)*range;
      if(!clear(a,b,r))continue;
      const h=height(a,b);
      let low=h,high=h;
      for(let m=0;m<8;m++) {
        const y=height(a+r*.83*cos(m*PI/4),b+r*.83*sin(m*PI/4));
        low=min(low,y);high=max(high,y);
      }
      const score=(tall?.68:.12)*h-(high-low);
      if(score>best && high-low<3.4){best=score;result={x:a,z:b,y:high*.49+low*.51}}
    }
    return result;
  }
  for(let k=0;k<4;k++) {
    const head=-k*PI*.5;
    for(let i=0;i<6;i++) {
      const centre=-153+i*60+21*rnd();
      const depth=150+23*rnd()+(i%2)*28;
      const [x,z]=point(k,centre,depth);
      const landmark=i===1+(k%2)*2 || i===5 && k%2===0;
      if(landmark) {
        const p=shelf(x,z,4.2,29,true);
        if(p) {
          occupy(p.x,p.z,5.3);shadow(p.x,p.z,5.1);
          towns.origin(p.x,p.y,p.z,head+.44*rnd()-.22);
          if(night)mill(towns,.32+.73*rnd());else steeple(towns);
        }
      }
      for(let j=0;j<(landmark?10:i%2?7:4);j++) {
        const a=j*2.4,d=5+13*rnd();
        const scale=.78+.39*rnd(),r=scale*3.94;
        const p=shelf(x+cos(a)*d,z+sin(a)*d,r,15);
        if(!p)continue;
        occupy(p.x,p.z,r);shadow(p.x,p.z,r*1.5,.85);
        towns.origin(p.x,p.y,p.z,head+.95*rnd()-.48);
        farm(towns,night,scale,rnd);
      }
      yield;
    }
    if(!night)for(let i=0;i<14;i++) {
      const a=rnd()*275-137,b=134+49*rnd();
      for(let j=0;j<2+3*rnd();j++) {
        const [x,z]=point(k,a+4*j,b+5*rnd()),r=.75+.55*rnd();
        if(!clear(x,z,1.52*r))continue;
        occupy(x,z,1.4*r);shadow(x,z,r*3.34,.88);
        towns.origin(x,height(x,z),z,rnd()*6.28);
        hayrick(towns,r);
      }
    }
    // Broken lengths of coping and split rails fold round the hill.
    // Stagger adjacent fields and leave gates at the lanes.
    for(let i=0;i<22;i++) {
      const u=-145+i%7*43+18*rnd(),v=126+floor(i/7)*18+8*rnd(),slope=(rnd()-.5)*.59;
      const wood=!night && rnd()<.58,step=wood?2.16:1.83,phase=rnd()*6.28;
      const path=(t:number)=>point(k,u+t,v+t*slope+2.7*sin(t*.17+phase));
      const count=8+floor(13*rnd());
      let rail=false;
      for(let j=0;j<=count;j++){
        const [x,z]=path(j*step),[a,b]=path((j+1)*step);
        if(j===count || !clear(x,z,.43)||!clear(a,b,.43)||j===7&&i%3===0) {
          if(rail) {
            towns.origin(x,height(x,z),z,head);
            towns.block(0,.41,0,.165,1.96,.18,0x84522c);
          }
          rail=false;
          continue;
        }
        rail=wood;
        span(towns,height,x,z,a,b,wood,night,rnd);
        shadow(x,z,1.7,.56);
      }
      if(i%5===0)yield;
    }
  }
  const material=vistaPaint(light,night);
  const houses=new T.Mesh(towns.geometry(),material);
  houses.name=night?'普罗旺斯 · 亮窗、石垣与风车':'诺曼底 · 红瓦、钟楼、麦垛与篱笆';
  parent.add(houses);
  yield;
  const oaks=[0x2a644e,0x4a804d,0x3a7958,0x427646,0x38775f];
  const ash=[0x9eb840,0x94ad4b,0xb7bc49,0x809556];
  const flower=[0xffaec2,0xf38297,0xffc9ca,0xec90a7];
  const birch=[0x96c975,0xabcc8a,0x79bb84];
  const olive=[0x678f69,0x76a083,0x698c79,0x92a375,0x56977e];
  const blue=[0x0b2f35,0x0d3533,0x1c4437,0x133438];
  function plant(x:number,z:number,kind:number,scale:number) {
    const spire=kind===3;
    const w=(spire?night?1.23:1.84:night?2.38:2.83)*scale;
    const h=(spire?night?10.4:11.2:night?5.1:kind===2?5.9:8.2)*scale;
    const r=w*(night?.77:.69);
    if(!clear(x,z,r))return;
    occupy(x,z,r);
    const y=height(x,z);
    const colour=pick(night?spire?blue:olive:[oaks,ash,flower,birch][kind]);
    (spire?upright:broad).push([x,y-.14,z,w,h,w*(.8+.37*rnd()),rnd()*6.28,colour]);
    shadow(x,z,w*1.69);
    shadow(x-.24*h,z+(night?.16:-.16)*h,w*1.91,.46);
  }
  for(let side=0;side<4;side++) {
    // Uneven hedgerows of pearly birch or dark cypress. A staggered
    // second rank of olive trees leaves sightlines through the terraces.
    for(let i=0;i<19;i++) {
      const u=rnd()*338-169,v=134+rnd()*78,phase=rnd()*PI*2,step=3.12+rnd();
      for(let j=0;j<5+floor(9*rnd());j++) {
        const [x,z]=point(side,u+j*step,v+3*sin(j*.46+phase)+rnd());
        plant(x,z,3,.66+.59*rnd());
      }
    }
    if(night)for(let i=0;i<12;i++) {
      const u=(i%4)*78-164+rnd()*29,v=131+floor(i/4)*31+7*rnd(),a=6*rnd();
      for(let row=0;row<4;row++)for(let j=0;j<11;j++) {
        const [x,z]=point(side,u+j*5.39+rnd(),v+row*6.32+3.9*sin(j*.44+a)+rnd());
        plant(x,z,0,.73+.44*rnd());
      }
    }
    for(let i=0;i<(night?88:168);i++) {
      const u=rnd()*438-219,v=131+rnd()*109;
      const kind=night?0:pick([0,1,0,2,0,3,1,2]);
      for(let j=0;j<14;j++) {
        const a=j*2.4,r=13*rnd();
        const [x,z]=point(side,u+r*cos(a),v+.68*r*sin(a)+2*cos(.13*u));
        plant(x,z,rnd()<.78?kind:floor(4*rnd()),.57+.72*rnd());
      }
      if(i%16===0)yield;
    }
    // Low sprays pick up the colours of the bands baked into the ground.
    for(let i=0;i<213;i++) {
      const u=rnd()*274-137,v=121+29*rnd(),phase=6*rnd();
      const base=pick(night?[0xffc442,0xe79b36,0xada7ed,0xefcf5b]:[0xff5051,0xffcc36,0xf8edd1,0x8863ef,0xf684a2]);
      for(let j=0;j<21;j++) {
        const [x,z]=point(side,u+j*.53+rnd(),v+1.9*sin(phase+j*.25)+2*rnd());
        if(!clear(x,z,.16))continue;
        const s=.4+.47*rnd();
        tufts.push([x,height(x,z),z,s,s*(.71+.57*rnd()),s,rnd()*6.28,base]);
      }
      if(i%24===0)yield;
    }
  }
  // A last blue-green copse breaks the outline of distant ploughed
  // fields. Keep the village sites and the ridgeline on separate seeds.
  if(!night)for(let side=0;side<4;side++) {
    for(let i=0;i<58;i++) {
      const u=rnd()*504-252,v=231+19*rnd();
      for(let j=0;j<10;j++) {
        const [x,z]=point(side,u+2.94*j,v+3.46*sin(j*.61)+4*rnd());
        plant(x,z,i%4===0?3:0,.62+.58*rnd());
      }
      if(i%20===0)yield;
    }
  }
  // Feather the last few metres of walkable grass into the exterior.
  // Only low blades cross the boundary. Keep the brook and its banks free.
  seed=night?18890726:18990317;
  const verge:Stamp[]=[],greens=night?[0x4e805f,0x3f7471,0x6e8866,0x768658,0x4f7286]:
    [0x597737,0x7b9d43,0x739950,0xb7b34b,0x5b9055];
  for(let side=0;side<4;side++) {
    for(let i=0;i<9200;i++) {
      if(i%540===0)yield;
      const u=rnd()*280-140,v=(night?110:117)+(night?27:21)*rnd();
      const [x,z]=point(side,u,v);
      if(night && abs(z-brookZ(x))<brookWidth(x)+.55)continue;
      const drift=.37*sin(.84*u+.46*v)+.24*sin(.58*v-.14*u)+.32*cos(.41*u+.19*v);
      const w=.54+.49*rnd(),h=(.22+.23*rnd())*(1+.54*drift);
      if(drift<-.43 && rnd()<.67)continue;
      verge.push([x,height(x,z)-.027,z,w,h,w,.64*sin(u)+rnd()*2.7,pick(greens)]);
    }
  }
  const transform=new T.Object3D(),colour=new T.Color();
  function* batch(name:string,rows:Stamp[],geometry:T.BufferGeometry,reach:number) {
    const mesh=new T.InstancedMesh(geometry,material,0);
    mesh.instanceMatrix=new T.InstancedBufferAttribute(new Float32Array(rows.length*16),16);
    mesh.count=rows.length;
    mesh.name=name;
    for(let i=0;i<rows.length;i++){
      const [x,y,z,w,h,d,a,tone]=rows[i];
      transform.position.set(x,y,z);
      transform.scale.set(w,h,d);
      transform.rotation.y=a;
      transform.updateMatrix();
      if(rows===verge || rows===tufts) {
        // Shear the feet onto the slope while keeping the shoots upright.
        const dx=height(x+.5,z)-height(x-.5,z),dz=height(x,z+.5)-height(x,z-.5);
        const m=transform.matrix.elements;
        m[1]=dx*m[0]+dz*m[2];
        m[9]=dx*m[8]+dz*m[10];
      }
      mesh.setMatrixAt(i,transform.matrix);
      mesh.setColorAt(i,colour.setHex(tone));
      if(i%1024===0)yield;
    }
    const packed=new SceneryBatch(mesh,.24,reach,undefined,true);
    yield* packed.pack();
    parent.add(packed);
    yield;
  }
  yield* batch(night?'银叶橄榄园':'栎林 · 白蜡与海棠',broad,orchard(false,night),230);
  yield* batch(night?'远坡 · 火焰柏列':'林缘 · 白桦',upright,night?cypress():orchard(true,false),230);
  yield* batch(night?'梯田 · 麦浪':'坡地 · 野花带',tufts,roadside(night),55);
  yield* batch(night?'山风 · 青灰草坡':'近坡 · 车前草',verge,roadside(night,true),36);
  for(const g of ground) {
    const {position:p,color:c}=g.attributes;
    for(let i=0;i<p.count;i++) {
      if(i%12288===0)yield;
      const x=p.getX(i),z=p.getZ(i);
      if(edge(x,z)<116)continue;
      const value=shade[(Math.round(2*z)+size/2)*size+Math.round(2*x)+size/2]/255;
      if(value)c.setXYZ(i,c.getX(i)*(1-value),c.getY(i)*(1-value),c.getZ(i)*(1-.79*value));
    }
    c.needsUpdate=true;
  }
}
