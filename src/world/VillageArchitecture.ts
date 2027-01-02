import * as THREE from 'three';
import type { CraftShape } from './StreetCraft';
import type { SolidField } from './SolidField';

type Kind='A'|'B'|'C'|'D'|'E'|'F';
export type VillageShape=CraftShape|'ridge'|'louver'|'masonry'|'timber'|'step'|'tile'|'block'|'ball'|'spire'|'roof'|'tube'|'octagon'|'arcade'|'saltbox'|'pantiles'|'linen'|'bouquet'|'ivy'|'dormer';
export interface HouseSpec {
  id:number; kind:Kind; x:number; y:number; z:number; w:number; h:number; yaw:number; rise:number;
  c:number; s:number; shadows:{x:number;z:number;w:number;d:number;shade:number}[];
}
type Site=[Kind,number,number,number,number,number,number];
// The fronts of 0 and 3 face the cat lane. Set 7 back from the nave's north-west corner.
const sites:Site[]=[
  ['E',-8,-5,5.6,3.5,1.68,1.96], ['F',7,-6,5.8,3.25,-.16,1.75], ['B',-17,-9,6.3,4.3,-.23,2.1],
  ['F',-7,-15,5,3.35,1.64,1.62], ['B',10,-13,6,4.5,.12,1.85], ['C',19,-9,5.4,3.9,-.26,1.96],
  ['B',-12,-24,5.8,4.6,.29,2.33], ['E',-5,-31,6,4.1,-.15,1.87], ['A',14,-30,6.1,4.25,.22,2.04],
  ['A',-24,-17,6.6,4.4,.39,2.3], ['C',-17,-18,5.4,3.1,-.27,2.1], ['B',27,-13,6.3,4.5,-.22,2.3],
  ['E',22,-24,5.7,3.5,-.4,1.74], ['F',31,-26,6.1,3.9,.18,2.1], ['B',-25,-30,6.8,4.7,.51,2.1],
  ['E',-18,-33,5.3,4.1,-.13,1.8], ['C',6,-34,6.5,4.3,.34,2.4], ['D',22,-36,5.6,4.8,-.33,2.6],
  ['F',-33,-24,6.2,4.5,.14,2.4], ['E',-32,-11,5.8,3.7,-.3,1.96], ['A',34,-4,5.9,4.4,-.65,2.3],
  ['A',-15,1,5.8,3.45,-.31,1.75], ['E',17,1,5.4,3.38,.4,2.17], ['F',-24,-2,6.7,3.6,.24,2.4],
  ['A',-41,-17,6.4,3.3,.24,1.75], ['B',-41,-27,5.8,4.26,-.36,2.16], ['D',-33,-43,6.6,3.75,.29,1.94],
  ['C',-20,-44,5.4,3.17,.41,1.84], ['F',-10,-39,5.8,3.86,-.19,1.71], ['A',1,-44,6.1,3.65,.24,1.98],
  ['E',13,-42,5.6,3.38,-.39,1.78], ['B',35,-38,5.45,4.12,.31,1.94], ['A',42,-24,6.5,3.78,-.36,2.05],
  ['C',44,-11,5.6,3.51,.48,1.7], ['F',54,-6,5.42,3.31,-.24,1.85], ['E',59,-16,6.16,3.89,-.41,1.95],
  ['A',83,4,6.25,3.7,-.21,1.94], ['D',92,1,5.69,3.21,.62,1.82], ['A',-74,57,6.38,3.26,.25,1.9],
  ['E',-84,64,6.16,3.38,-.29,1.82], ['F',-71,68,5.5,3.49,.47,1.96],
];
const {sin,cos,abs,PI}=Math;
const {smoothstep}=THREE.MathUtils;
const key=(x:number,z:number)=>Math.floor(x/8)+128*Math.floor(z/8);

export function generateHouses(height:(x:number,z:number)=>number):HouseSpec[] {
  return sites.map(([kind,x,z,w,h,yaw,rise],id)=>({
    kind,id,x,z,w,h,yaw,rise,y:height(x,z),c:cos(yaw),s:sin(yaw),shadows:[],
  }));
}

// Use the full plot to keep grass and trees out of open courtyards, but only
// project the actual walls, wings and porches into the terrain's vertex colour.
export class VillagePlots {
  readonly houses:HouseSpec[];
  private readonly cells=new Map<number,HouseSpec[]>();
  constructor(height:(x:number,z:number)=>number) {
    this.houses=generateHouses(height);
    for(const lot of this.houses) {
      const center=key(lot.x,lot.z);
      for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
        const id=center+i+j*128;
        const lots=this.cells.get(id) ?? [];
        lots.push(lot);
        this.cells.set(id,lots);
      }
    }
  }

  private edge(lot:HouseSpec,x:number,z:number) {
    const dx=x-lot.x,dz=z-lot.z;
    return Math.max(abs(dx*lot.c-dz*lot.s)-lot.w/2,abs(dx*lot.s+dz*lot.c)-2.62);
  }

  level(x:number,z:number,ground:number) {
    const lots=this.cells.get(key(x,z));
    if(!lots) return ground;
    let weight=0,delta=0;
    for(const lot of lots) {
      const edge=this.edge(lot,x,z);
      if(edge>=2.95) continue;
      if(edge<=.28) return lot.y;
      const blend=1-smoothstep(edge,.28,2.95);
      weight+=blend;
      delta+=blend*(lot.y-ground);
    }
    return ground+delta/Math.max(1,weight);
  }

  clear(x:number,z:number,r:number) {
    return !this.cells.get(key(x,z))?.some(lot=>this.edge(lot,x,z)<r+(lot.kind==='B' ? 1.14 : .5));
  }

  light(x:number,z:number) {
    const lots=this.cells.get(key(x,z));
    if(!lots) return 1;
    let light=1;
    for(const lot of lots) {
      const dx=x-lot.x+.32,dz=z-lot.z+.24;
      const u=dx*lot.c-dz*lot.s,v=dx*lot.s+dz*lot.c;
      for(const box of lot.shadows) {
        const edge=Math.max(abs(u-box.x)-box.w*.5,abs(v-box.z)-box.d*.5);
        light=Math.min(light,1-box.shade*(1-smoothstep(edge,-.29,1.22)));
      }
    }
    return light;
  }
}

// A single, shared sloping sheet of half-round clay tiles. Narrow channels
// let the darker roof underneath show through between the courses.
export function pantileGeometry() {
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  const channels=19,segments=5;
  for(let i=0;i<channels;i++) {
    const start=positions.length/3;
    for(let edge=0;edge<=1;edge++) for(let j=0;j<=segments;j++) {
      const phase=j/segments;
      positions.push((i+.06+.88*phase)/channels-.5,
        .5-edge+.039*sin(phase*PI)+.006,edge-.5);
      uv.push(i+phase,1-edge);
      if(edge===0 && j<segments) {
        const a=start+j,b=a+segments+1;
        indices.push(a,b,a+1,b,b+1,a+1);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Two pegs at x = ±.3 hold the cloth to the line. The border and
// embroidered bands use the unbent UVs, so they stay sewn to the pleats.
export function linenGeometry() {
  const g=new THREE.PlaneGeometry(1,1,20,12);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),fall=.5-p.getY(i);
    const pleat=16*x+1.3*fall+.32*cos(21*x-3*fall);
    const sag=.024*(1-fall)*cos(PI*x/.6)**2;
    p.setXYZ(i,x*(.97+.03*fall),-fall-sag+.012*fall*sin(13*x),
      (.019*sin(pleat)+.009*cos(29*x+fall*2))*Math.sqrt(fall)+.043*fall);
  }
  g.computeVertexNormals();
  return g;
}

// A single indexed posy for pots, balcony rails and window boxes. The fan
// faces the street. Its front runners spill over the lip of the terracotta.
export function bouquetGeometry() {
  const xyz:number[]=[],colors:number[]=[],indices:number[]=[];
  const pigment=new THREE.Color();
  function vertex(x:number,y:number,z:number,tint:number) {
    xyz.push(x,y,z);
    pigment.setHex(tint);
    colors.push(pigment.r,pigment.g,pigment.b);
    return xyz.length/3-1;
  }
  function leaf(x:number,y:number,z:number,dx:number,dy:number,dz:number,w:number,hue:number) {
    const i=vertex(x,y,z,0x173b3c),angle=Math.atan2(dy,dx);
    const u=x+dx*.52,v=y+dy*.52,t=z+dz*.52;
    vertex(u-w*sin(angle),v+w*cos(angle),t,hue);
    vertex(u,v,t+.034,0x699357);
    vertex(u+w*sin(angle),v-w*cos(angle),t,0x296653);
    vertex(x+dx,y+dy,z+dz,0x86ac73);
    indices.push(i,i+1,i+2,i,i+2,i+3,i+1,i+4,i+2,i+2,i+4,i+3);
  }
  for(let j=0;j<8;j++) {
    const a=j*2.4;
    leaf(0,-.047,0,.196*sin(a),.086+.072*cos(4*a),.152*cos(a),.061,0x407c48);
  }
  for(let j=0;j<2;j++) {
    const x=.083*(2*j-1);
    leaf(x,.067,.061,.035,-.093,.135,.047,0x397554);
    for(let k=0;k<3+j;k++) {
      const dx=.025*sin(2.7*k+1.6*j);
      leaf(x+.015+dx,-.011-.055*k,.193+dx,(k%2 ? 1 : -1)*(.076+dx),
        -.098-.017*sin(j+k),.038,.033+.007*cos(k),0x32815e);
    }
  }
  for(let j=0;j<3;j++) {
    const x=.119*(j-1),y=.16+.047*cos(2.31*j),z=.073+.061*sin(4*j);
    leaf(0,-.003,0,x,y,z,.012,0x376342);
    for(let k=0;k<5;k++) {
      const a=k*.4*PI+.43*j,dx=.064*cos(a),dy=.064*sin(a);
      const i=vertex(x,y,z,0xffac41),hue=[0xf3659b,0xac95ff,0xffedb0][j];
      vertex(x+.6*dx-.351*dy,y+.54*dy+.309*dx,z+.011-.22*dy,hue);
      vertex(x+.96*dx-.21*dy,y+.89*dy+.18*dx,z+.022-.4*dy,0xffe7da);
      vertex(x+.96*dx+.209*dy,y+.89*dy-.18*dx,z+.031-.4*dy,0xfff0e4);
      vertex(x+.6*dx+.351*dy,y+.54*dy-.309*dx,z+.014-.22*dy,hue);
      indices.push(i,i+1,i+2,i,i+2,i+3,i,i+3,i+4);
    }
    const i=vertex(x-.018,y,z+.021,0xfba425);
    vertex(x-.01,y-.016,z+.028,0xffb83a);
    vertex(x+.01,y-.016,z+.028,0xffc449);
    vertex(x+.018,y,z+.023,0xffc350);
    vertex(x+.01,y+.016,z+.019,0xffe67b);
    vertex(x-.01,y+.016,z+.019,0xffffaa);
    indices.push(i,i+1,i+2,i,i+2,i+3,i,i+3,i+4,i,i+4,i+5);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

interface Builders {
  solids:SolidField;
  stamp:(shape:VillageShape,color:string,x:number,y:number,z:number,w:number,h:number,d:number,
    roll?:number,yaw?:number)=>void;
  pane:(pos:THREE.Vector3,yaw:number,scale?:number)=>void;
  sconce:(pos:THREE.Vector3)=>void;
  smoke:(pos:THREE.Vector3)=>void;
}

const ink='#14213b',stone='#505f7a',limestone='#73788a',wood='#624042',umber='#392937';
const teal='#276067',gold='#edb860',clay='#934b40',slate='#243451';
const sides=[-1,1];

// The arch is cut through the full depth. Its underside is also sampled for
// the overhead collision strips, leaving headroom between the two piers.
const archWidth=3.16, spring=1.91, archRise=.91, lintel=3.14;
export function arcadeGeometry() {
  const half=archWidth/2;
  const shape=new THREE.Shape();
  shape.moveTo(-half,lintel);
  shape.lineTo(-half,spring);
  shape.absellipse(0,spring,half,archRise,PI,0,true,0);
  shape.lineTo(half,lintel);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false,curveSegments:18}).translate(0,0,-.5);
}

export function buildHouse(lot:HouseSpec,{stamp,solids,pane,smoke,sconce}:Builders) {
  const {x,y,z,w,h,yaw,rise,c,s,id,kind}=lot;
  const wall=['#3a4968','#2f3f5e','#45536e','#303e5c','#354766'][id%5];
  const tile=['#4a2c38','#1f3054','#52343a','#1a2a4a','#3d3046'][id%5];
  const paint=['#397673','#405578','#28686a','#30557d','#528477'][id%5];
  const posy=['#ffead3','#dddcff','#fff7ed','#ffc7df'][id%4];
  const point=(u:number,v:number,t:number)=>new THREE.Vector3(x+c*u+s*t,y+v,z-s*u+c*t);
  function put(shape:VillageShape,color:string,u:number,v:number,t:number,
    width:number,height:number,depth:number,angle=0,roll=0) {
    stamp(shape,color,x+c*u+s*t,y+v,z-s*u+c*t,width,height,depth,roll,yaw+angle);
  }
  function block(color:string,u:number,v:number,t:number,width:number,height:number,depth:number,angle=0,roll=0) {
    put('block',color,u,v,t,width,height,depth,angle,roll);
  }
  function masonry(color:string,u:number,v:number,t:number,width:number,height:number,depth:number,angle=0,roll=0) {
    put('masonry',color,u,v,t,width,height,depth,angle,roll);
  }
  function timber(color:string,u:number,v:number,t:number,width:number,height:number,depth:number,angle=0,roll=0) {
    put('timber',color,u,v,t,width,height,depth,angle,roll);
  }
  function box(u:number,t:number,low:number,high:number,width:number,depth:number,walk=false,angle=0) {
    solids.box(x+c*u+s*t,z-s*u+c*t,y+low,y+high,width,depth,yaw+angle,0,walk);
  }
  function shadow(u:number,t:number,width:number,depth:number,shade=.66) {
    lot.shadows.push({x:u,z:t,w:width,d:depth,shade});
  }
  function shell(u:number,t:number,width:number,depth:number,top:number,base=-.58) {
    masonry(wall,u,(top+base)/2,t,width,top-base,depth);
    box(u,t,base,top-.045,width+.075,depth+.075);
    if(base<0) {
      shadow(u,t,width,depth);
      masonry('#353d53',u,.128,t,width+.125,.51,depth+.125);
      masonry('#777585',u,.383,t,width+.196,.093,depth+.196);
      const count=Math.ceil(width/.73);
      for(const side of sides) for(let i=0;i<count;i++) {
        const len=width/count;
        masonry([stone,'#5b6277','#615c6a'][(id+2*i)%3],u+(i+.5-count/2)*len,
          .148,t+side*(depth/2+.052),len-.014,.37,.065+.013*sin(i+id));
      }
    }
    for(const sign of sides) {
      if(base<0) {
        const stones=Math.ceil(depth/.74),returnWall=kind==='A' && width<3;
        for(let i=0;i<stones;i++) {
          const len=depth/stones;
          masonry(i%2 ? stone : '#69687a',u+sign*(width/2+.051),.145,t+(i+.5-stones/2)*len,
            .081,returnWall ? .343 : .369,len-.014);
        }
      }
      // Break up the exposed gable ends. The side towards the centre of the
      // village has a glazed casement, the other a pair of closed shutters.
      if(width>3 && top>2.4 && (kind!=='D' || sign>0)) {
        const lit=sign===(x<0 || kind==='D' ? 1 : -1) && id<35;
        const end=u+sign*width/2,face=end+sign*.136;
        const mid=base>0 ? base+1.17 : Math.min(1.72,top*.52);
        const at=t+.12*sin(id);
        block(slate,end+sign*.03,mid,at,.066,1.078,.857);
        masonry(limestone,end+sign*.104,mid-.512,at,.316,.111,1.015);
        masonry(stone,end+sign*.071,mid+.511,at,.155,.129,.973);
        if(lit) {
          pane(point(end+sign*.072,mid,at),yaw+sign*PI/2,.83);
          put('reveal','#ffffff',end+sign*.072,mid,at,.83,.83,.79,sign*PI/2);
          timber(umber,face+sign*.057,mid,at,.041,.873,.044);
          timber(umber,face+sign*.057,mid+.061,at,.041,.043,.642);
          for(const dir of sides) {
            timber(paint,face,mid,at+dir*.529,.108,.967,.242,sign*dir*.24);
            for(const row of [-.309,.309]) timber(teal,face+sign*.062,mid+row,at+dir*.529,
              .041,.063,.262,sign*dir*.24);
          }
        } else {
          for(const dir of sides) {
            timber(paint,face,mid,at+dir*.18,.073,.87,.334);
            for(const row of [-.31,.31]) timber(umber,face+sign*.05,mid+row,at+dir*.18,.034,.069,.325);
          }
        }
        if((id+sign)%3!==0) {
          const dir=sign*PI/2;
          put('windowBox','#ffffff',end+sign*.205,mid-.619,at,.81,.91,.84,dir);
          for(let i=-1;i<=1;i++) put('bouquet',posy,end+sign*.218,mid-.481,at+i*.269,
            .808,.86+.15*cos(id+i),.87,dir);
        }
      }
      const start=Math.max(.411,base),courses=Math.round((top-start)/.334),dy=(top-start)/courses;
      for(const end of sides) for(let i=0;i<courses;i++) {
        const dx=i%2 ? .273 : .417,dz=i%2 ? .403 : .262;
        masonry(['#5b647a','#73768a','#62687c','#596078'][(i+id)%4],
          u+sign*(width/2-dx/2+.068),start+dy*(i+.5),t+end*(depth/2-dz/2+.068),
          dx,dy-.02,dz);
      }
    }
  }
  function roof(u:number,t:number,width:number,depth:number,top:number,pitch:number,turn=false,asym=false) {
    const angle=turn ? PI/2 : 0;
    put(asym ? 'saltbox' : 'roof',tile,u,top+pitch/2,t,width+.5,pitch,depth+.52,angle);
    const peak=asym ? -.15*(depth+.52) : 0;
    put('ridge','#775663',u,top+pitch+.028,t+peak,width+.61,.186,.214,angle);
    const rafters=Math.ceil(width/.49);
    for(let i=0;i<rafters;i++) {
      const a=(i+.5-rafters/2)*width/rafters;
      for(const sign of sides) {
        const e=sign*(depth/2+.134);
        timber(i%3 ? umber : '#50303a',u+cos(angle)*a+sin(angle)*e,
          top-.138+(asym && sign<0 ? .26*pitch : 0),t-sin(angle)*a+cos(angle)*e,.114,.157,.386,angle);
      }
    }
    for(const sign of sides) {
      const v=top+(asym && sign<0 ? .26*pitch : 0);
      const e=sign*(depth*.5+.18);
      const lip=sign*(depth*.5+.26),run=abs(lip-peak);
      const mid=(peak+lip)/2,drop=top+pitch-v;
      put('pantiles',tile,u+sin(angle)*mid,v+drop/2,t+cos(angle)*mid,
        width+.47,drop,run,angle+(sign<0 ? PI : 0));
      // Roll the coping along the actual run, also on the turned annex
      // and on the shorter, high side of the saltbox.
      for(const end of sides) {
        const a=end*(width/2+.207);
        masonry('#79788a',u+cos(angle)*a+sin(angle)*mid,v+drop*.5+.058,t-sin(angle)*a+cos(angle)*mid,
          Math.hypot(run,drop)+.154,.139,.163,angle-PI/2,-sign*Math.atan2(drop,run));
      }
      timber(ink,u+sin(angle)*e,v-.04,t+cos(angle)*e,width+.51,.155,.21,angle);
      timber('#495475',u+sin(angle)*e,v+.055,t+cos(angle)*e,width+.54,.047,.23,angle);
    }
  }
  function hearth(u:number,t:number,top:number) {
    masonry('#574655',u,top-.76,t,.45,1.5,.49);
    masonry('#805653',u,top-.31,t,.51,.086,.55);
    block(ink,u,top-.167,t,.575,.105,.604);
    masonry(limestone,u,top-.052,t,.644,.111,.671);
    const count=id%3===0 ? 2 : 1;
    for(let i=0;i<count;i++) {
      const a=u+(i-(count-1)*.5)*.283;
      put('tube',clay,a,top+.117,t,.208,.247,.208);
      put('tube','#bf7655',a,top+.24,t,.263,.079,.263);
      put('tube',ink,a,top+.281,t,.177,.012,.177);
    }
    if((id*.61803398875)%1<.58) smoke(point(u,top+.278,t));
    box(u,t,top-1.5,top,.57,.59,true);
  }
  function dormer(u:number,top:number,t:number) {
    // The gable above the main roof also carries the overhanging tiles.
    masonry(wall,u,top+.666,t-.52,1.09,.951,1.04);
    put('dormer',stone,u,top+1.319,t-.52,1.12,.366,1.12,PI/2);
    for(const side of sides) {
      put('tile',tile,u+side*.304,top+1.31,t-.49,.79,.118,1.39,0,-side*.57);
      masonry(limestone,u+side*.304,top+1.293,t+.19,.775,.083,.091,0,-side*.57);
    }
    block(ink,u,top+.769,t+.028,.644,.786,.081);
    masonry(limestone,u,top+.373,t+.071,.791,.088,.26);
    pane(point(u,top+.774,t+.078),yaw,.71);
    put('reveal','#ffffff',u,top+.774,t+.078,.71,.71,.66);
    timber(umber,u,top+.774,t+.143,.039,.73,.046);
    timber(umber,u,top+.811,t+.143,.54,.043,.046);
  }
  function door(u:number,t:number,base=0) {
    block(ink,u,base+.946,t+.045,1.084,1.916,.135);
    put('oakDoor','#ffffff',u,base,t+.124,1,1,1);
    for(const side of sides) {
      masonry(stone,u+side*.543,base+.924,t+.082,.161,1.89,.253);
      masonry(limestone,u+side*.543,base+1.835,t+.103,.221,.126,.279);
    }
    for(let i=-4;i<=4;i++) {
      const a=i*.129;
      masonry(i===0 ? '#9a8f80' : i%2 ? limestone : '#62697b',
        u+.993*sin(a),base+1.002+1.121*cos(a),t+.127,.135,i===0 ? .239 : .173,.252,0,-a);
    }
    // House 3 carries the windmill's moving shadow on the plaster over its door.
    if(id!==3) {
      for(const side of sides) timber(umber,u+.508*side,base+2.219,t+.197,.081,.105,.428);
      timber(wood,u,base+2.317,t+.211,1.457,.119,.535);
      timber('#996052',u,base+2.29,t+.477,1.524,.103,.085);
    }
    const lampSide=(kind==='C' || (kind==='A' && u>0)) ? -1 : 1;
    const a=u+lampSide*.764,b=base+1.677;
    put('sconce','#ffffff',a,b,t+.313,.515,.515,.515);
    sconce(point(a,b,t+.313));
    if(!base) {
      put('step',stone,u,.026,t+.265,1.32,.11,.52);
      for(let i=-1;i<=1;i++) put('step',limestone,u+.44*i,.093,t+.286,.429,.041,.49);
      box(u,t+.265,-.04,.111,1.32,.52,true);
    }
  }
  function windowAt(u:number,v:number,t:number,sign=1,shutters=sign>0) {
    block(ink,u,v,t+sign*.007,.92,1.24,.034);
    timber(ink,u,v,t+sign*.192,.047,1.03,.046);
    timber(ink,u,v+.113,t+sign*.192,.73,.053,.046);
    timber('#886050',u-.012,v,t+sign*.216,.014,.998,.011);
    for(const side of sides) timber(umber,u+side*.378,v,t+sign*.143,.071,1.087,.108);
    masonry('#64697b',u,v+.57,t+sign*.098,1.013,.132,.206);
    masonry('#424559',u,v-.632,t+sign*.117,.958,.141,.241);
    masonry('#989293',u,v-.547,t+sign*.181,1.073,.087,.401);
    pane(point(u,v,t+sign*.034),yaw+(sign>0 ? 0 : PI));
    put('reveal','#ffffff',u,v,t+sign*.034,1,1,1,sign>0 ? 0 : PI);
    if(shutters) for(const side of sides) {
      // Hinge each leaf at its inner edge. The slats and rails follow the
      // panel when the closed side of the house faces the lane.
      const angle=-side*sign*(.28+.14*cos(id+side*3+v));
      const a=u+.59*side,b=t+sign*.169;
      timber('#193948',a,v,b,.344,1.157,.084,angle);
      for(let i=-3;i<=3;i++) {
        put('louver',i%3 ? paint : teal,a+.062*sin(angle)*sign,v+.137*i,b+.062*cos(angle)*sign,
          .289,.091,.057,angle+(sign<0 ? PI : 0));
      }
      for(const dir of sides) {
        timber(paint,a+.049*sin(angle)*sign,v+.517*dir,b+.049*cos(angle)*sign,.349,.08,.059,angle);
        timber(paint,a+.15*dir*cos(angle)+.054*sin(angle)*sign,v,
          b-.15*dir*sin(angle)+.054*cos(angle)*sign,.037,.98,.076,angle);
      }
    }
  }
  function flowers(u:number,v:number,t:number,sign=1) {
    put('windowBox','#ffffff',u,v,t,1,1,1,sign===1 ? 0 : PI);
    for(let i=-1;i<=1;i++) {
      // Leave the little mill and the swept circle of its sails free.
      if(id===3 && t>2 && u>0 && i<=0) continue;
      put('bouquet',posy,u+i*.344,v+.133,t+.023*sign,1,1+.234*sin(id+i*8),1,
        (sign===1 ? 0 : PI)+.17*cos(id+i),.19*sin(id*3+i*2));
    }
  }
  function rear(t:number,width=w,u=0) {
    for(const sign of sides) windowAt(u+sign*width*.25,1.52,t,-1,width>=5.28);
    if(width>=4.7) {
      windowAt(u,1.52,t,-1);
      if(id%3!==1) flowers(u,.825,t-.304,-1);
    }
  }
  function vessel(u:number,t:number,barrel=false) {
    put(barrel ? 'barrel' : 'pot','#ffffff',u,0,t,1,1,1);
    if(!barrel) put('bouquet',posy,u,.333,t,1.06,1.173,.95,.3);
  }
  function hangingSign(u:number,t:number,b:number) {
    block(ink,u,b+.072,t+.025,.119,.42,.124);
    block(ink,u,b+.192,t+.419,.066,.067,.886);
    put('ball',gold,u,b+.191,t+.887,.091,.091,.091);
    for(const side of sides) block(ink,u,b+.062,t+.521+side*.179,.021,.248,.026);
    timber(umber,u,b-.247,t+.521,.106,.448,.63);
    // Gilded wheat for the communal ovens, olive boughs on ivy cottages.
    // Work in the sign plane so the two faces read from either end of the lane.
    const oven=kind==='C';
    for(const side of sides) {
      timber(oven ? '#713d42' : '#1d585b',u+side*.058,b-.247,t+.521,.023,.381,.561);
      const face=u+side*.072;
      const emblem=(shape:'block'|'ball'|'ivy',ink:string,x:number,y:number,w:number,h:number,angle=0)=>{
        put(shape,ink,face,b-.247+y,t+.521-side*x,w,h,.015,side*PI/2,angle);
      };
      for(const sign of sides) {
        emblem('block','#bb8746',0,sign*.167,.518,.012);
        emblem('block','#bb8746',sign*.253,0,.012,.334);
        emblem('ivy',gold,sign*.213,0,.042,.074);
      }
      if(oven) {
        for(let j=-1;j<=1;j++) {
          const x=.102*j;
          emblem('block',gold,.65*x,-.047,.012,.179,-.42*j);
          for(const sign of sides) for(let k=0;k<3;k++)
            emblem('ivy','#ffe294',x+sign*.022,.014+.039*k-.035*abs(j),.034,.073,-sign*.64);
          emblem('ivy',gold,x,.124-.035*abs(j),.029,.052);
        }
      } else {
        emblem('block','#dbaf62',0,0,.363,.014,.46);
        for(let i=-2;i<=2;i++) {
          const x=i*.058,y=.49*x;
          emblem('ivy',i%2 ? '#ffda78' : '#aaca86',x,y+.039,.04,.089,.21);
          emblem('ivy','#d7bd66',x+.023,y-.025,.091,.039,-.24);
        }
        for(const x of [-.081,.035,.134]) emblem('ball','#f5914a',x,x*.48-.057,.034,.041);
      }
    }
  }
  function cascade(u:number,v:number,t:number,count:number) {
    for(let j=0;j<count;j++) {
      const a=u+.058*sin(j*1.57+id),b=v-.119*j;
      block('#234739',a,b,t,.036,.165,.051,0,.42*cos(j*1.57+id));
      for(const side of sides) put('ivy',j%2 ? '#31745a' : '#3e8553',
        a+side*.066,b-.052,t+.048,.208,.101,.082,0,-side*.61);
      if(j%5===1) put('bouquet',posy,a,b-.078,t+.049,.46,.5,.48);
    }
  }

  switch(kind) {
    case 'A': {
      const side=id%2 ? -1 : 1, wing=side*(w/2-1.07), top=h*.74;
      shell(0,-.99,w,2.52,h);
      roof(0,-.99,w,2.52,h,rise*.79);
      // Set the return back slightly so the two runs of quoins never share a face.
      shell(wing,1.29,2.096,2.3,top);
      roof(wing,1.19,2.66,2.14,top,1.05,true);
      hearth(-side*w*.28,-1.26,h+rise*.79+.53);
      door(-side*.54,.27);
      rear(-2.25);
      windowAt(wing,1.34,2.44);
      flowers(wing,.674,2.744);
      windowAt(-side*(w/2-.91),1.46,.27);
      // Open lean-to with cut log ends facing the court.
      const shed=-side*(w/2-.79);
      timber(wood,shed,1.19,1.01,1.48,.12,.96);
      for(const a of sides) timber(umber,shed+a*.614,.59,1.35,.09,1.18,.09);
      for(let j=0;j<3;j++) for(let i=0;i<5-j;i++) {
        const dx=shed+(i-2+j*.5)*.23;
        timber(wood,dx,.16+.209*j,1.04,.217,.21,.73);
        put('ball','#a46c50',dx,.16+.209*j,1.416,.21,.2,.054);
      }
      box(shed,1.01,-.13,1.25,1.45,.96,true);
      shadow(shed,1.01,1.43,.96,.37);
      const jar=wing-side*1.32;
      put('pot','#ffffff',jar,0,1.98,1.23,1.91,1.23);
      put('bouquet',posy,jar,.668,1.98,1.27,1.51,1.08);
      box(jar,1.98,0,.66,.44,.44,true);
      break;
    }
    case 'B': {
      const floor=2.24,top=Math.max(h,4.64),span=w-.49;
      shell(0,-.77,w,3.06,floor);
      shell(.19,-.57,span,3.12,top,floor-.05);
      roof(.19,-.57,span,3.12,top,rise*.76);
      hearth(-w*.23,-.81,top+rise*.76+.51);
      if(id%3!==1 || id===4) dormer(.47,top,.886);
      rear(-2.3);
      for(const side of sides) {
        windowAt(-.6+side*span*.203,floor+1.22,.99);
        windowAt(.19+side*span*.28,floor+1.24,-2.13,-1);
      }
      door(w/2-.835,.99,floor);
      // The stairs end at the balcony door. The risers clear the 18 cm step-up limit.
      const run=w-1.55, tread=run/14, end=w/2-1.55;
      for(let i=0;i<14;i++) {
        const a=-w/2+(i+.5)*tread, b=floor*(i+1)/14;
        masonry(i%2 ? stone : '#46536b',a,b/2-.144,1.66,tread-.003,b+.112,1.36);
        // Leave a 2 mm bedding overlap under the cap, never a second
        // visible top face. The final slab meets the landing at its edge.
        put('step',limestone,a-.008,b-.045,1.66,tread+.016,.09,1.4);
        box(a,1.66,-.2,b,tread,1.36,true);
      }
      timber(wood,end+.775,floor-.097,1.69,1.55,.194,1.5);
      box(end+.775,1.69,floor-.194,floor,1.55,1.5,true);
      for(const a of [end+.25,w/2-.14]) {
        timber(umber,a,1.05,2.29,.16,2.1,.16);
        box(a,2.29,-.08,2.1,.16,.16);
      }
      for(let i=0;i<=5;i++) timber(wood,end+.3*i,floor+.417,2.41,.075,.86,.084);
      timber('#946555',end+.76,floor+.89,2.41,1.62,.097,.138);
      box(end+.76,2.41,floor,floor+.94,1.62,.14,true);
      for(let i=0;i<5;i++) timber(wood,w/2-.04,floor+.42,1.21+i*.272,.074,.86,.085);
      timber(wood,w/2-.04,floor+.89,1.72,.126,.12,1.47);
      box(w/2-.04,1.72,floor,floor+.94,.126,1.47,true);
      for(const u of [end+.014,end+1.508]) {
        timber(wood,u,floor+1.28,2.404,.049,.841,.049);
        put('ball',gold,u,floor+1.704,2.404,.066,.069,.066);
      }
      timber(umber,end+.77,floor+1.61,2.412,1.57,.017,.02);
      for(let i=0;i<3;i++) {
        const a=end+.28+.47*i;
        const dyes=['#cc7970','#efdaa6','#599fa7','#af8fbe'];
        put('linen',dyes[(i+id)%4],a,floor+1.61,2.424,.393,.548+.081*sin(id+i),1);
        for(const sign of sides) timber('#d69b59',a+.115*sign,floor+1.613,2.431,.023,.081,.036,0,.09*sign);
      }
      cascade(end+.26,floor+.93,2.519,9);
      cascade(w/2-.161,floor+.92,2.519,5);
      vessel(end+.73,1.948,true);
      shadow(0,1.64,w,1.51,.45);
      break;
    }
    case 'C': {
      shell(0,-.965,w,2.63,3.38);
      roof(0,-.965,w,2.63,3.38,1.38);
      rear(-2.28);
      door(-.48,.35);
      windowAt(1.04,1.48,.35);
      hearth(-w*.27,-1.22,5.26);
      dormer(.426,3.38,.183);
      const center=-.58,face=2.15;
      for(const side of sides) {
        const a=center+side*(archWidth/2+.206);
        masonry(stone,a,spring/2-.12,face,.414,spring+.24,.51);
        for(const b of [.19,spring-.09]) masonry(limestone,a,b,face,.53,.17,.59);
        box(a,face,-.24,spring,.5,.56);
        shadow(a,face,.5,.56,.54);
      }
      put('arcade',wall,center,0,face,1,1,.51);
      for(let i=0;i<16;i++) {
        const angle=(i+.5)*PI/16,rx=archWidth*.5+.11,ry=archRise+.11;
        const a=rx*cos(angle),b=ry*sin(angle);
        const roll=Math.atan2(-ry*cos(angle),rx*sin(angle));
        masonry(i%2 ? limestone : stone,center+a,spring+b,face+.274,
          Math.hypot(rx*sin(angle),ry*cos(angle))*.19,.236,.125,0,roll);
        const edge=Math.max(abs(i-8),abs(i-7))/8;
        box(center+archWidth*((i+.5)/16-.5),face,spring+archRise*Math.sqrt(1-edge*edge),
          lintel,archWidth/16,.56);
      }
      block(slate,center,3.06,1.39,4.14,.16,2.23);
      box(center,1.39,2.98,3.14,4.14,2.23,true);
      roof(center,1.39,4.14,2.23,3.14,.54);
      shadow(center,1.39,4,2.2,.32);
      hangingSign(center-archWidth/2-.133,face+.292,2.586);
      vessel(center-archWidth/2-.185,face+.466);
      const kiln=w/2-.67;
      put('tube',stone,kiln,.38,1.32,1.36,.9,1.36);
      put('ball','#79535a',kiln,.86,1.32,1.45,1.55,1.45);
      for(let i=0;i<12;i++) {
        const a=PI*i/6;
        masonry(i%2 ? stone : limestone,kiln+.665*sin(a),.76,1.32+.665*cos(a),.344,.19,.143,a);
      }
      put('ball',ink,kiln,1.044,1.983,.63,.54,.163);
      put('ball','#cf6234',kiln,.978,2.047,.417,.24,.064);
      vessel(kiln+.37,2.129,true);
      const p=point(kiln,0,1.32);
      solids.cylinder(p.x,p.z,y-.1,y+1.61,.72,true);
      shadow(kiln,1.32,1.38,1.38,.56);
      timber(wood,kiln,2.45,.57,.85,.99,.14);
      block(gold,kiln,2.4,.652,.032,.64,.03);
      for(const side of sides) for(let i=0;i<3;i++)
        put('ball',gold,kiln+side*.091,2.365+.135*i,.663,.096,.213,.043,0,-side*.72);
      break;
    }
    case 'D': {
      const a=-w/2+1.37,t=-.34,top=4.34,r=1.35;
      const p=point(a,0,t);
      put('octagon',wall,a,top/2-.22,t,2*r,top+.44,2*r,PI/8);
      for(const v of [.19,3.12,top-.14]) put('octagon',stone,a,v,t,2.87,.19,2.87,PI/8);
      solids.cylinder(p.x,p.z,y-.44,y+top,r);
      shadow(a,t,2.62,2.62);
      for(let i=0;i<8;i++) {
        const angle=i*PI/4;
        for(const v of [3.47,3.88]) {
          const u=a+1.254*sin(angle),b=t+1.254*cos(angle);
          block(ink,u,v,b,.19,.232,.061,angle);
          masonry(stone,u,v-.14,b,.31,.056,.224,angle);
        }
      }
      put('spire',tile,a,top+.714,t,3.19,1.5,3.19,PI/8);
      put('ball',gold,a,top+1.47,t,.177,.188,.177);
      for(let i=0;i<6;i++) solids.cylinder(p.x,p.z,y+top+i*.245,y+top+(i+1)*.245,1.51-.244*i,true);
      const width=w-2.29;
      shell(1.145,.26,width,3.49,2.79);
      roof(1.145,.26,width,3.49,2.79,1.05);
      door(.49,2.005);
      windowAt(1.935,1.39,2.005);
      flowers(1.935,.738,2.314);
      rear(-1.485,width,1.145);
      hearth(w/2-.66,-.034,4.24);
      break;
    }
    case 'E': {
      const top=Math.min(h,3.62),front=2.03;
      shell(0,0,w,front*2,top);
      roof(0,0,w,front*2,top,rise,false,true);
      hearth(w*.264,-.84,top+rise+.49);
      rear(-front);
      door(0,front);
      if(id%2===0) hangingSign(-w*.36,front,2.939);
      vessel(w/2-.266,front+.351);
      put('step',stone,0,.187,0,w+.28,.41,4.38);
      box(0,0,-.08,.392,w+.28,4.38,true);
      for(const side of sides) {
        windowAt(side*w*.29,1.55,front,1,true);
        flowers(side*w*.29,.884,front+.32);
        const count=side===1 ? 17 : 28;
        for(let j=0;j<count;j++) {
          const q=j/27, v=.37+Math.min(1,q*1.4)*(top-.59);
          const u=side*(w/2-.108-.117*sin(j*.74)-Math.max(0,q-.68)*w*1.08);
          block('#253f43',u,v,front+.128,.055,.245,.059,0,.34*cos(j*.74));
          if(j%7===4) put('bouquet',posy,u,v,front+.211,.56,.579,.53);
          for(const dir of sides) put('ivy',['#286050','#45784a','#20504b'][(j+id)%3],
            u+dir*.115,v+.063*cos(j*2),front+.16,.296,.156,.139,0,dir*.56+sin(j)*.36);
        }
      }
      break;
    }
    case 'F': {
      const front=.18,top=Math.min(h,3.64);
      shell(0,-1.07,w,2.5,top);
      roof(0,-1.07,w,2.5,top,rise*.74);
      hearth(-w*.29,-1.33,top+rise*.74+.52);
      rear(-2.32);
      door(.12,front);
      const opening=1.34,edge=w/2-.135,len=w/2-opening;
      for(const side of sides) {
        const u=side*w*.29,a=side*(opening+len/2);
        windowAt(u,1.58,front);
        flowers(u,.977,front+.31);
        masonry(stone,side*edge,.26,1.36,.232,.87,2.34);
        masonry(limestone,side*edge,.726,1.36,.33,.111,2.39);
        masonry(stone,a-side*.126,.26,2.41,len-.252,.87,.28);
        masonry(limestone,a-side*.162,.726,2.41,len-.284,.111,.34);
        box(side*edge,1.34,-.18,.78,.32,2.4,true);
        box(a,2.41,-.18,.78,len,.34,true);
        shadow(side*edge,1.34,.34,2.4,.35);
        shadow(a,2.41,len,.34,.35);
        flowers(a,.866,2.41);
      }
      if(id!==3) {
        cascade(-w/2+.264,top-.291,front+.18,9);
        vessel(-w/2+.481,front+.499);
      }
      // Swing one leaf inwards. Even at the tip the opening exceeds 2 m.
      const angle=1.07, a=-opening+.56*cos(angle),b=2.41-.56*sin(angle);
      for(let i=-3;i<=3;i++) timber(i%2 ? wood : '#805440',a+.156*i*cos(angle),.492,
        b-.156*i*sin(angle),.14,.944-.032*abs(i),.089,angle);
      for(const v of [.24,.74]) timber(umber,a,v,b,1.12,.093,.114,angle);
      box(a,b,0,.96,1.12,.12,true,angle);
      const seat=w/2-.73;
      put('bench','#ffffff',seat,0,1.34,.613,.96,.77,-PI/2);
      box(seat,1.34,-.078,.52,.476,1.39,true);
      box(seat+.22,1.34,.52,.936,.083,1.39,true);
      break;
    }
  }
}
