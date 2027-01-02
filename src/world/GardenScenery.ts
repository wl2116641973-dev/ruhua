import { nearClue, pondClues } from '../data/clues';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as flora from './GardenBotany';
import { buildGardenCraft,mooring } from './GardenCraft';
import { gardenPaint,type Finish } from '../shaders/GardenPaint';
import type { MonetWorld } from './MonetWorld';

import { ground,soil,shore,bank,path,studio,tea,bamboo } from './GardenTerrain';
import { waterMark } from '../gameplay/MonetCG';
import { meadow } from './GardenMeadow';
import { grove } from './GardenGrove';
import { gardenBorder } from './GardenStrokes';
import { landscape } from './GardenLandscape';
import { estate } from './GardenEstate';
const {sin,cos,PI,abs,hypot}=Math;

// Yield between deterministic batches. The gallery shares this exact build
// with synchronous callers, including the order of every seeded brush mark.
export function* plantGarden(garden:MonetWorld) {
  let seed=1899;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=(colors:number[])=>colors[Math.floor(rnd()*colors.length)];
  const group=garden.group;
  const root=new T.Object3D(),tint=new T.Color();
  type Batch={mesh:T.InstancedMesh; n:number; mode:Finish};
  const batches:Batch[]=[];
  const stalk=new T.Vector4();
  // Encode each brush mark once. Animated plant parts keep a common axis
  // without uploading any per-frame transforms.
  function batch(name:string,geo:T.BufferGeometry,count:number,mode:Finish='wood',mirror=true,parent=group) {
    const mat=gardenPaint(garden,mode);
    const mesh=new T.InstancedMesh(geo,mat,count);
    mesh.name=name;
    if(mode==='contact') mesh.renderOrder=-9;
    if(mirror) mesh.layers.enable(1);
    parent.add(mesh);
    const b={mesh,n:0,mode};
    batches.push(b);
    return (x:number,y:number,z:number,w:number,h:number,d:number,color:number,rx=0,ry=0,rz=0)=>{
      // Keep the bridge-end brush visible below the trellis. Work after
      // sampling so thinning a pendant never reseeds the rest of the garden.
      if(mode==='vine' && nearClue(pondClues,x,z,1.28)) return;
      root.position.set(x,y,z);
      root.rotation.set(rx,ry,rz,'YXZ');
      root.scale.set(w,h,d);
      root.updateMatrix();
      if(b.n>=count) throw new Error('Garden batch overflow: '+name);
      const axis=geo.getAttribute('axis');
      if(axis) axis.setXYZW(b.n,stalk.x,stalk.y,stalk.z,stalk.w);
      mesh.setMatrixAt(b.n,root.matrix);
      mesh.setColorAt(b.n++,tint.setHex(color));
    };
  }
  const wood=batch('画室 · 百叶与玻璃',new T.BoxGeometry(),890);
  const stone=batch('桥头 · 苔阶',new RoundedBoxGeometry(1,1,1,2,.087),32,'stone');
  const rock=batch('苔岸 · 卵石',flora.boulder(),3850,'stone');
  const peg=batch('桥板 · 铜钉',new T.SphereGeometry(1,9,6),850,'wood',false);
  const flower=batch('紫藤与蔷薇',flora.floret(),5200,'vine');
  const rose=batch('廊下与花窗 · 玫瑰',flora.rosette(),1750,'vine',false);
  const leaf=batch('藤蔓 · 复叶',blade(true),8500,'vine');
  yield* buildGardenCraft(garden,{stone,rock,leaf,flower,rose,peg,rnd,ground});
  yield* estate(garden,wood,stone,leaf,rose,rnd);
  // Independent seed boundary: changes to the joinery must never move the
  // registered flowers, guide routes or the tree collision cylinders.
  seed=1603897021;

  // Break the straight cut where the mooring meets the graded bank.
  for(let i=0;i<74;i++) {
    const z=5.06+(i%37)*.144,x=-5.91+.21*cos(3*i)+.38*sin(i*1.72);
    if(abs(z-7.62)<.96) continue;
    const r=.12+.19*sin(i*2.31)**2;
    rock(x,ground(x,z)-.035,z,r,.098+.29*r,r*.89,i%3?0x768267:0x535e46,0,i*1.26);
  }

  // Curved blades, with a separate lip along the spine.
  function blade(petal=false) {
    const g=new T.PlaneGeometry(1,1,2,4),p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),u=p.getY(i)+.5;
      const w=x*(.018+sin(PI*u)**.63);
      if(petal) p.setXYZ(i,w,.018+u*u*.27+abs(w)*.22,u);
      else p.setXYZ(i,w,u,.31*u*u+.17*abs(x));
    }
    g.computeVertexNormals();
    return g;
  }
  // Cut the sinus all the way to the stem and gently cup the scalloped rim.
  const padGeo=flora.floatingLeaf();
  const shaded=new T.InstancedBufferAttribute(new Float32Array(5000),1);
  padGeo.setAttribute('blossom',shaded);
  const pad=batch('莲叶 · 卷边与放射脉',padGeo,5000,'pad',false);
  // One transparent batch after the water. Use the exact pad transform
  // and root so the displaced meniscus follows the visitor's wake.
  const contact=batch('莲影 · 水际',new T.PlaneGeometry(2.8,2.8).rotateX(-PI/2),2450,'contact',false);
  const petalGeo=flora.petal(),heartGeo=flora.anther();
  const petals=batch('睡莲 · 四重花冠',petalGeo,14148,'petal',false);
  const stamens=batch('花心 · 金蕊',heartGeo,6812,'pollen',false);
  const whorl=garden.bloom.attach(petalGeo,14148),heart=garden.bloom.attach(heartGeo,6812);
  const layer=(k:number)=>k<10 ? 0 : k<18 ? 1 : k<24 ? 2 : 3;
  const calyx=batch('莲托 · 萼片',new T.SphereGeometry(1,8,4),524,'calyx',false);
  const dewGeo=new T.SphereGeometry(1,9,6);
  const dew=batch('晨露',dewGeo,1800,'dew',false);
  const dewRoot=new T.InstancedBufferAttribute(new Float32Array(1800*2),2);
  dewGeo.setAttribute('rootXZ',dewRoot);
  let bead=0;
  const green=[0x568e65,0x9baa6d,0x85ac83,0x57857f,0x95b595,0x467e67,0xb2bb71];
  const tones=[[0xc85882,0xf49aad,0xffdbd8],[0xd2b581,0xfff0d8,0xfffbed],
    [0xb25791,0xe997ca,0xf9cfdd],[0xd49a47,0xffda88,0xffefbd]];
  // Reject overlapping rosettes, including the seven registered flowers.
  const pads=new Map<number,{x:number;z:number;r:number}[]>();
  let padCount=0,flowerCount=0;
  function lily(x:number,z:number,r:number,bloom:boolean) {
    if(padCount>=2450 || soil(x,z)>-.069) return;
    const cell=Math.floor(x)+512*Math.floor(z);
    for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) {
      const near=pads.get(cell+a+512*b);
      if(near?.some(q=>(x-q.x)**2+(z-q.z)**2<((r+q.r)*1.034)**2)) return;
    }
    if(!pads.has(cell)) pads.set(cell,[]);
    pads.get(cell)!.push({x,z,r});
    const hasFlower=bloom && flowerCount<524;
    shaded.setX(2*padCount,+hasFlower);
    shaded.setX(2*padCount+1,+hasFlower);
    padCount++;
    const y=.046+.012*rnd(),a=rnd()*6.28,d=.78+.21*rnd();
    const bucket=pondClues[3];
    if((x-bucket.x)**2+(z-bucket.z)**2<7**2) garden.bucketPads.push(new T.Vector3(x,y,z));
    contact(x,y,z,r,r,r*d,0xffffff,0,a);
    pad(x,y-.007,z,r*1.012,r,r*d*1.018,0x345e4b,0,a);
    pad(x,y,z,r,r,r*d,pick(green),0,a);
    if(rnd()<.47) {
      const s=.008+.018*rnd(),angle=a+2.17;
      dewRoot.setXY(bead++,x,z);
      dew(x+.59*r*cos(angle),y+.028*r+s*.57,z-.59*r*sin(angle),s,s*.73,s,0xbbebde);
    }
    if(!hasFlower) return;
    flowerCount++;
    const bud=garden.bloom.add(x,y,z,'lily');
    whorl(bud,27,layer);
    heart(bud,13,()=>3);
    const tone=tones[Math.floor(rnd()*tones.length)];
    const size=.102+.82*r;
    calyx(x,y+.013,z,size*.19,.046,size*.19,0x76844c);
    for(let k=0;k<27;k++) {
      const tier=layer(k);
      const s=size*(1.01-.164*tier)*(.94+.12*rnd());
      petals(x,y+.016+tier*size*.039,z,s*.59,s,s,tone[Math.min(tier,2)],
        -.037*tier-.094*rnd(),a+k*2.399);
    }
    stamens(x,y+size*.33,z,size*.161,size*.091,size*.161,0xe9a437);
    for(let k=0;k<12;k++) {
      const b=k*2.4,R=size*(.086+.13*rnd());
      stamens(x+R*sin(b),y+size*.435,z+R*cos(b),size*.039,size*(.139+.066*rnd()),size*.045,
        k%2 ? 0xffd34b : 0xffec92,.23,b);
    }
  }
  for(const [x,z] of [[1.42,4.1],[-1.24,6],[2.1,6.25],[4.7,8.7],[-3,12.5],[-.32,3.84],[.69,5.4]]) lily(x,z,.39,true);
  for(const [x,z] of [[1.7,10.1],[-1.08,9.32],[.31,8.44],[1.58,8.13],[2.4,9.26],[60,43],[62,44]]) lily(x,z,.56,true);
  for(let i=0;i<172;i++) {
    if(i%10===0) yield;
    const x=(rnd()-.5)*15,z=rnd()*30-14;
    for(let j=0;j<8;j++) {
      const X=x+(rnd()-.5)*2.85,Z=z+(rnd()-.5)*1.63;
      if(shore(X,Z)>.98 || abs(Z)<1.68 || abs(X)<.7 && Z>1 && Z<5 || mooring(X,Z)) continue;
      lily(X,Z,.139+rnd()*.235,rnd()<.26);
    }
  }
  for(let i=0;i<320;i++) {
    if(i%20===0) yield;
    const side=i%2?1:-1,a=rnd()*6.28;
    const x=side*(50+cos(a)*(14+rnd()*14)),z=side*(48+sin(a)*(10+rnd()*11));
    for(let j=0;j<13;j++) {
      const u=x+5*rnd()-2.5,v=z+3*rnd()-1.5;
      if(bank(u,v)<-1.5) lily(u,v,.24+.35*rnd(),rnd()<.21);
    }
  }
  yield;

  const origin=pondClues[3],distance=(v:T.Vector3)=>(v.x-origin.x)**2+(v.z-origin.z)**2;
  garden.bucketPads.sort((a,b)=>distance(a)-distance(b)).splice(7);
  const bladeMark=batch('水岸 · 芦苇与鸢尾',blade(),26500,'reed');
  // Store the same root and length on every part of a flower. Attribute
  // packing follows the instances through the garden's near/far batches.
  function rooted(geo:T.BufferGeometry,count:number) {
    const axis=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
    geo.setAttribute('axis',axis);
    return geo;
  }
  const irisGeo=rooted(flora.petal(false),12000),iris=batch('鸢尾 · 翼瓣与垂瓣',irisGeo,12000,'iris',false);
  const fans=garden.bloom.attach(irisGeo,12000);
  const roseGeo=rooted(flora.petal(false),12000),rosePetal=batch('花径 · 千叶蔷薇',roseGeo,12000,'rose',false);
  const roseFans=garden.bloom.attach(roseGeo,12000);
  function blossom(x:number,y:number,z:number,tone:number,size:number,rose=false) {
    const bud=garden.bloom.add(x,y,z,rose?'rose':'iris',stalk.w);
    const count=rose?10:6;
    (rose?roseFans:fans)(bud,count,k=>Math.floor(3*k/count));
    for(let k=0;k<count;k++) (rose?rosePetal:iris)(x,y,z,size*(rose?1.13:.86),size,size,
      k%3 || rose?tone:0xffead6,rose?-.12*k:0,k*2.399);
    clusters(x,y+.049,z,.042,.052,.042,0xffd761);
  }
  const stem=batch('花茎与蒲棒',rooted(new T.CylinderGeometry(.86,1,1,6,5),5300),5300,'stem');
  const clusters=batch('绣球 · 聚伞花序',rooted(flora.hydrangea(),8500),8500,'cluster');
  for(let i=0;i<1360;i++) {
    if(i%72===0) yield;
    const angle=rnd()*6.283,d=.924+.48*rnd();
    const z=1+17*d*sin(angle),x=cos(angle)*d*(7.18+1.25*sin(.52*z)+.64*sin(.81*z));
    if(nearClue(pondClues,x,z,1.8) || abs(z)<1.64 || abs(x)<2.65 && z>12 || mooring(x,z) || path(x,z)<.87) continue;
    const y=ground(x,z)-.055,l=.34+1.31*rnd()**2;
    for(let k=0;k<8;k++)
      bladeMark(x,y,z,.038+rnd()*.094,l*(.56+.62*rnd()),l*.47,pick(green),.66*rnd(),6.28*rnd(),.22*rnd());
    if(i%3===0) {
      const tone=pick([0x8876cb,0xb79adb,0xffdc73,0xf3e78b,0x7778ae]);
      stalk.set(x,y,z,l);
      stem(x,y+l*.5,z,.013,l,.014,0x7b973e);
      blossom(x,y+l,z,tone,.19);
    } else if(i%5===0) {
      stalk.set(x,y,z,l*1.12);
      stem(x,y+l*.56,z,.012,l*1.12,.012,0x6f793c);
      stem(x,y+l*1.12,z,.033,.21,.033,0x865738);
    }
    if(i%2===0 && d>1) rock(x,y+.038,z,.18+rnd()*.41,.089+rnd()*.181,.21+rnd()*.22,
      pick([0x65735b,0x82806b,0x464f44,0x636550]),0,rnd()*PI);
  }
  yield;
  for(let j=0;j<96;j++) {
    if(j%12===0) yield;
    const a=j*2.4,x=9.6*cos(a),z=1+18.1*sin(a);
    if(nearClue(pondClues,x,z,2.05)||mooring(x,z)||path(x,z)<.94||abs(z)<1.48) continue;
    const y=ground(x,z),tone=pick([0x879cd2,0xa398ce,0xe1a7c0,0xcbdcf3]);
    for(let k=0;k<26;k++) bladeMark(x,y,z,.24,.39+rnd()*.53,.8,pick(green),rnd()*.68,k*2.4);
    for(let k=0;k<3;k++) {
      const X=x+rnd()*.68-.34,Z=z+rnd()*.68-.34,Y=y+.58+rnd()*.42;
      stalk.set(X,y,Z,Y-y);
      stem(X,(y+Y)*.5,Z,.012,Y-y,.013,0x526f33);
      for(let n=0;n<18;n++) {
        const f=n/18,r=.18*Math.sqrt(1-f*f);
        clusters(X+r*cos(n*2.4),Y+.17*f,Z+r*sin(n*2.4),.082,.073,.083,
          n%4 ? tone : 0xe3d4e4,.83*(1-f),PI/2-n*2.4);
      }
    }
  }
  // A single root height for the segmented culm, its joints and the
  // attached leaves keeps all three together when a walker bends it.
  function canes(name:string,geo:T.BufferGeometry,n:number) {
    const rootY=new T.InstancedBufferAttribute(new Float32Array(n),1);
    geo.setAttribute('rootY',rootY);
    const paint=batch(name,geo,n,'bamboo');
    let i=0;
    return (base:number,...params:Parameters<typeof paint>)=>{
      rootY.setX(i++,base);
      paint(...params);
    };
  }
  const cane=canes('竹径 · 弹性竹节',new T.CylinderGeometry(.78,1,1,10,5),800);
  const frond=canes('竹径 · 披叶',blade(true),2160);
  for(const [x,z] of bamboo) {
    yield;
    for(let k=0;k<14;k++) {
      const X=x+2*rnd()-1,seedZ=z+2*rnd()-1;
      // Shift the entire culm and its leaf fan together, preserving both
      // the seed stream and the joint-to-root correspondence of all 84 plants.
      const Z=nearClue(pondClues,X,seedZ,1.7)?seedZ-1.43:seedZ;
      const Y=ground(X,Z),h=2.36+3.17*rnd();
      cane(Y,X,Y+h*.5,Z,.035,h,.035,pick([0x71853b,0x637438,0x81904a]));
      for(let j=1;j<=8;j++) {
        const y=Y+h*j/8;
        cane(Y,X,y,Z,.044,.038,.044,0xa2ab59);
        if(j>=4) for(let m=0;m<5;m++)
          frond(Y,X,y,Z,.068,.094,.34+.32*rnd(),pick(green),rnd()-.34,rnd()*6.28);
      }
    }
  }
  for(let j=0;j<900;j++) {
    if(j%140===0) yield;
    const a=6.283*rnd(),x=11.6*cos(a)+1.76*rnd()-1,z=1+19.9*sin(a)+1.61*rnd()-.81;
    if(path(x,z)<1.03 && abs(z)>1.5) rock(x,ground(x,z)+.006,z,.039+.12*rnd(),.024,.058,
      pick([0xb9a681,0x99866a,0xe0c496]),0,6*rnd());
  }


  yield* grove(garden);
  function* borders() {
    // Locked seed for the original rose borders and final water marks.
    seed=2593205091;
    // Flower beds echo the bands of warm and cool colour in the canvas.
    for(let j=0;j<735;j++) {
      if(j%26===0) yield;
      const a=j*2.4,side=j%2?1:-1;
      let x=side*(50+cos(a)*(30+6*rnd())),z=side*(48+sin(a)*(21+5*rnd()));
      if(j<104) {
        x=studio.x-10+20*rnd();z=studio.z+7+j%4*2.1;
      } else if(j<221) {
        x=28+60*rnd();z=-10+sin(x*.19)*5+j%5*2;
      } else if(j<281) {
        x=-92+65*rnd();z=37+35*rnd();
      }
      const tone=pick(z<0 ? [0xeb7363,0xe095b7,0xffbe60,0xf9e6b9]:[0x9185ec,0xe982a3,0xc1a0e3,0xffec98]);
      if(path(x,z)<1.35 || bank(x,z)<.18 || hypot(x-tea.x,z-tea.z)<3.8) continue;
      for(let i=0;i<3;i++) {
        const X=x+rnd()*1.8-.9,Z=z+rnd()*1.6-.8,Y=ground(X,Z)-.043,h=.39+.47*rnd();
        if(nearClue(pondClues,X,Z,1.65)) continue;
        for(let k=0;k<6;k++) bladeMark(X,Y,Z,.126,h*(.56+.44*rnd()),.53,pick(green),rnd()*.93,k*2.4);
        if(i===0 || j<221) {
          stalk.set(X,Y,Z,h);
          stem(X,Y+h*.5,Z,.016,h,.016,0x678a46);
          blossom(X,Y+h,Z,tone,.17+.09*rnd(),true);
        }
      }
    }
  }
  yield* borders();
  // Short painted strokes grow into view only during the last dolly.
  // Register on specific, measured rows in the 1200 x 968 museum plate.
  const daub=batch('画中水影 · 横笔',new T.OctahedronGeometry(),1800,'dab',false);
  const banks=[[414,296,799],[445,203,878],[480,218,965],[540,162,1011],
    [639,29,1162],[673,12,1143],[739,58,1104],[774,17,1178],[913,0,482]];
  // White flower centres picked on the full museum plate. Place the
  // loaded centre and each of its surrounding strokes by ray/plane
  // intersection, without translating any flower during the dissolve.
  const highlights=[[123,754],[182,750],[303,740],[511,728],[601,741],[657,652],
    [770,670],[820,622],[882,682],[824,784],[523,544],[793,516],[433,471],[86,935]];
  for(const [u,v] of highlights) {
    for(let k=0;k<9;k++) {
      const a=k*2.4,r=k?4+k*1.41:0;
      const p=waterMark(u+r*cos(a),v+r*sin(a)*.47,.166-.005*k);
      const scale=(14.6-p.z)*.00065;
      daub(p.x,p.y,p.z,scale*(k?7:9),scale*3.5,scale*8,
        [0xfffbd5,0xf9abbd,0xfff7ed,0xfad4af][k%4],.13,a,sin(a)*.68);
    }
  }
  for(const [row,left,right] of banks) {
    yield;
    for(let i=0;i<130;i++) {
      const u=left+(right-left)*rnd(),v=row+14*sin(u*.031)+32*(rnd()-.5);
      const {x,y,z}=waterMark(u,v,.078+.034*rnd());
      if(soil(x,z)>-.03 || mooring(x,z)) continue;
      const w=(14.6-z)*.00065;
      daub(x,y,z,w*(5+16*rnd()),.009+.009*rnd(),w*(5+12*rnd()),
        pick([0x789057,0x8f9d75,0x739b8c,0xbec29a,0x72867a,0x8c88b3,0x8c9671]),0,.21*rnd()-.11);
      if(i%9===0) for(let k=0;k<4;k++)
        daub(x+w*(k-2)*3,y+.025+.003*k,z+.016*k,w*4,.016,w*3,
          pick([0xffe8d2,0xefabb4,0xfff8cc,0xe77e97]),0,0,.83*cos(k));
    }
  }
  yield* landscape(garden);
  // Worn, flush stepping stones. Sample the rendered slope along both local
  // axes so the paths stay passable and the downhill lip stays in the soil.
  const paving=[0xa59d88,0xb2ab90,0xbfb391,0x9b9a83,0xd4bb92];
  function pave(x:number,z:number,angle:number,w:number,d:number) {
    const floor=garden.surfaceHeight,y=floor(x,z);
    if(y<.23 || path(x,z)>1.07 || mooring(x,z))return;
    const u=cos(angle),v=sin(angle);
    const roll=Math.atan((floor(x+w*u,z-w*v)-floor(x-w*u,z+w*v))/(2*w));
    const pitch=Math.atan((floor(x-d*v,z-d*u)-floor(x+d*v,z+d*u))/(2*d));
    rock(x,y-.042,z,w,.089,d,pick(paving),pitch,angle,roll);
  }
  for(let k=0;k<134;k++){
    if(!(k%18))yield;
    const a=k*PI/67;
    if(abs(sin(a))<.15 || rnd()<.24)continue;
    const x=11.6*cos(a),z=1+19.9*sin(a);
    pave(x+.22*sin(k*4),z+.18*cos(k*9),-a,.32+.31*rnd(),.21+.13*rnd());
    pave(x+.83*cos(a),z+.83*sin(a),-a,.13+rnd()*.13,.14);
  }
  for(let k=0;k<56;k++){
    if(!(k%16)) yield;
    const z=-46.76+k*.694,x=studio.x-3*sin((z+47)*.11);
    for(const side of [-1,1]) {
      pave(x+side*(.32+.18*rnd()),z+.21*side,rnd()*.6-.3,.36+.14*rnd(),.32+.081*rnd());
      pave(x+side*(.98+.092*rnd()),z,.31*rnd(),.118,.16+.094*rnd());
    }
  }
  yield* meadow(garden);
  for(const {mesh,n,mode} of batches) {
    mesh.count=n;
    if(mode==='reed'||mode==='stone'||(mode==='wood' && mesh.geometry.type==='BoxGeometry'))
      yield* gardenBorder(garden,mesh,mode);
    yield;
    // Compute the conservative sphere incrementally. Avoid allocating a
    // temporary matrix for every stroke during a single gallery frame.
    const bounds=new T.Box3(),center=new T.Vector3();
    const m=mesh.instanceMatrix.array;
    let margin=0;
    for(let i=0;i<n;i++) {
      const j=16*i;
      bounds.expandByPoint(center.fromArray(m,j+12));
      const size=Math.max(m[j]**2+m[j+1]**2+m[j+2]**2,m[j+4]**2+m[j+5]**2+m[j+6]**2,
        m[j+8]**2+m[j+9]**2+m[j+10]**2);
      margin=Math.max(margin,size);
      if(i%2048===2047) yield;
    }
    mesh.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
    mesh.boundingSphere.radius+=.72+Math.sqrt(margin)*1.72;
    if(n<420) continue;
    yield;
    if(mode==='petal') garden.detail.register(mesh,flora.petal(false),12,71);
    else if(mode==='pad' && mesh.geometry===padGeo) garden.detail.register(mesh,flora.floatingLeaf(false),13,95);
    else if(mode==='pollen') garden.detail.register(mesh,flora.anther(false),10,36);
    else if(mode==='stone') garden.detail.register(mesh,new T.SphereGeometry(1,8,5),14,57);
    else {
      const limits:Partial<Record<Finish,number>>={contact:32,reed:54,bamboo:66,wood:57,stone:64,dew:19,vine:57,stem:67,iris:67,rose:63};
      if(limits[mode]) garden.detail.register(mesh,undefined,28,limits[mode]);
    }
    yield;
  }
}
