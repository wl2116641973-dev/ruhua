import { nearClue, nightClues } from '../data/clues';
import { nightGrove,type TreeSite } from './NightGrove';
import type { ImpastoPalette } from '../shaders/impasto';
import { vitality } from '../shaders/Vitality';
import * as THREE from 'three';
import { SceneryBatch, sceneryBatch } from './SceneryBatch';
import { shadowVertex, shadowFragment } from './Moonlight';
import type { VillagePlots } from './VillageArchitecture';
import type { SolidField } from './SolidField';
import type { WalkingEffects } from './WalkingEffects';

type Height = (x:number,z:number)=>number;
const { sin,cos,PI,abs }=Math;
const { smoothstep }=THREE.MathUtils;

// World-space contours shared by terrain, vegetation, walls and stream mesh.
// A small straight reach gives the arch a natural seat on both banks.
export const bridge={x:.45,z:12,halfLength:6.5,halfWidth:2.28};
export const brookZ=(x:number)=>bridge.z+smoothstep(abs(x-bridge.x),2.5,11)*
  (2.28*sin(x*.12)+1.32*sin(x*.205)+.8*sin(x*.048));
export const brookLevel=(x:number)=>.12+smoothstep(abs(x),31,124)*(5.5+.012*x);
export const brookWidth=(x:number)=>3.17+smoothstep(abs(x),4,23)*(.64*sin(x*.26)+.43*cos(x*.10));
export const terraceZ=(x:number)=>21.8+2.4*sin(x*.085)+.062*(x-56)+1.2*cos(x*.149);
export const terracePitch=11.6;

// Follow the far edge of the village and rejoin the old east-west road.
// The trail, its flower banks and the small lights all use this contour.
export const woodlandTrailZ=(x:number)=>-52+2.25*sin(x*.16)+1.38*cos(x*.29)+
  smoothstep(abs(x),39,69)*(36+.14*x);
export const orchardLaneX=(z:number)=>-52+3.4*sin(.108*z)+1.6*cos(.234*z);
export function woodlandTrailDistance(x:number,z:number) {
  const north=abs(x)<72 && z< -3 ? abs(z-woodlandTrailZ(x)) : Infinity;
  const west=z> -39 && z<60 && x< -38 ? abs(x-orchardLaneX(z)) : Infinity;
  return Math.min(north,west);
}
export const fieldRow=(x:number,z:number)=>(z-terraceZ(x))/terracePitch;
export function fieldMask(x:number,z:number) {
  if(x<23 || x>115 || z<14 || z>112) return 0;
  const row=fieldRow(x,z);
  return smoothstep(x,26,41)*(1-smoothstep(x,93,113))*smoothstep(row,-.42,.45)*
    (1-smoothstep(row,6.6,7.35))*smoothstep(z-brookZ(x),4.3,9);
}
export function wheatMask(x:number,z:number) {
  const field=fieldMask(x,z);
  if(!field) return 0;
  const v=fieldRow(x,z), u=v-Math.floor(v);
  const lane=abs(x-67-3.3*sin(z*.077));
  const orchard=(Math.floor(v)===2 || Math.floor(v)===5);
  return field*smoothstep(lane,1.4,2.9)*smoothstep(u,.075,.17)*(1-smoothstep(u,.89,.975))*
    (orchard ? smoothstep(x,74,79) : 1.);
}

// The vane releases a short local pulse. The final sky wind reaches each
// terrace in turn, with the same travel time along its curved contour.
const gustShader=/* glsl */ `
  ${vitality}
  uniform float uWindFront,uWake;
  uniform vec3 uBend,uStarWave;
  // Project the root onto the path swept by the last few footfalls. At the
  // tail of the wake the stem swings back through vertical, then settles.
  vec3 partStems(vec3 delta,vec2 axis){
    float run=length(uBend.xy);
    vec2 back=uBend.xy/max(.001,run);
    float along=dot(delta.xz,back);
    float t=clamp(along/max(.01,run),0.,1.);
    vec2 off=delta.xz-t*uBend.xy;
    float touch=(1.-smoothstep(.09,1.02,length(off)))*(1.-smoothstep(.16,.97,abs(delta.y)));
    // Use the planted yaw to split even stems directly under the boot.
    vec2 side=vec2(-back.y,back.x);
    float moving=smoothstep(.03,.42,run);
    vec2 bias=mix(axis,side*(dot(axis,side)<0.?-1.:1.),moving);
    vec2 dir=off+.12*bias*(1.-smoothstep(.0,.24,length(off)));
    float pull=touch*(.58+.16*uBend.z)*cos(2.75*t)*(1.-smoothstep(.24,1.,t));
    vec2 lean=dir*inversesqrt(.009+dot(dir,dir))*pull;
    return vec3(lean,-.36*dot(lean,lean));
  }
  float passingWind(vec2 xz,float arrival) {
    float radius=length(xz-vec2(4.,-22.));
    float d=radius-uWindFront;
    float local=(1.-smoothstep(12.,31.,radius))*(1.-smoothstep(1.,11.,abs(d)))*cos(.23*d);
    float age=uWake-arrival;
    if(uStarWave.z<10.) {
      float ring=abs(distance(xz,uStarWave.xy)-uStarWave.z);
      local+=1.76*(1.-smoothstep(.04,1.41,ring))*(1.-smoothstep(5.,10.,uStarWave.z));
    }
    return local+smoothstep(-.1,.08,age)*(1.-smoothstep(.08,.48,age));
  }
`;
function generator(seed:number) {
  return () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
}

// The two index ranges share every vertex. Distant strips keep their silhouettes
// but skip the centre folds, filament tips and secondary bends. No duplicate draws.
function* addBatch(parent:THREE.Group,mesh:THREE.InstancedMesh,padding=0,minCount=100,reach=Infinity) {
  if(mesh.count>=minCount && mesh.instanceColor) {
    const batch=new SceneryBatch(mesh,padding,reach,undefined,true);
    yield* batch.pack();
    parent.add(batch);
  } else {
    parent.add(mesh);
  }
}

function detailRanges(g:THREE.BufferGeometry,near:number[],far:number[]) {
  g.setIndex(near.concat(far));
  g.setDrawRange(0,near.length);
  return (mesh:THREE.InstancedMesh,x:number,z:number,halfX:number,halfZ:number,reach:number)=>{
    mesh.onBeforeRender=(_renderer,_scene,camera)=>{
      const dx=Math.max(0,abs(camera.position.x-x)-halfX);
      const dz=Math.max(0,abs(camera.position.z-z)-halfZ);
      if(dx*dx+dz*dz<reach*reach) g.setDrawRange(0,near.length);
      else g.setDrawRange(near.length,far.length);
    };
  };
}

type Species='tuft'|'heath'|'iris'|'grass'|'daisy'|'lavender'|'rosemary'|'reed'|'waterleaf';
// Radial distance, height, half-width, pigment, longitudinal fold, rolled margin.
type Row=[number,number,number,number,number?,number?];
function plant(species:Species) {
  const xyz:number[]=[], uv:number[]=[], color:number[]=[], near:number[]=[], far:number[]=[];
  const ink=new THREE.Color();
  let corollaStart=Infinity;
  // Positive v takes the blossom tint, negative v is foliage. Rocks and the
  // floating rosettes are pinned to their own datum, independent of the wind.
  function ribbon(a:number,rows:Row[],bloom=false,fold=false,ox=0,oz=0,small=false) {
    // Give even two-point stems a knee, so the head can hang below it.
    if(rows.length===2 && rows[1][1]-rows[0][1]>.29) {
      const [a,b]=rows;
      rows=[a,...[.28,.49,.68,.84].map((u):Row=>[
        a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u,b[3]]),b];
    }
    const first=xyz.length/3, n=fold ? 3 : 2, ca=cos(a),sa=sin(a);
    const quad=(dst:number[],p:number,q:number,w:number)=>dst.push(p,q,q+w,p,q+w,p+w);
    rows.forEach(([r,y,w,c,cup=0,lip=0],i)=>{
      const base=xyz.length/3;
      for(let j=0;j<n;j++) {
        const side=2*j/(n-1)-1,edge=abs(side),d=r+edge*cup;
        xyz.push(ox+ca*d-sa*side*w,y+lip*edge,oz+sa*d+ca*side*w);
        uv.push(side,species==='waterleaf' ? -3 : (bloom ? 1 : -1)*(.01+.99*i/(rows.length-1)));
        ink.setHex(c).multiplyScalar(j===0 ? .88 : side===0 ? 1.18 : .69);
        color.push(ink.r,ink.g,ink.b);
      }
      if(i) for(let j=0;j<n-1;j++) quad(near,base-n+j,base+j,1);
    });
    if(small) return;
    let prev=first;
    for(let i=1;i<rows.length;i++) {
      if(i!==rows.length-1 && i%2===0 && rows.length>3) continue;
      quad(far,prev,first+i*n,n-1);
      prev=first+i*n;
    }
  }
  function pebble(x:number,z:number,r:number,moss:boolean) {
    const start=xyz.length/3;
    for(let i=0;i<7;i++) {
      const a=i*2*PI/7,rad=r*(.94+.12*sin(4*a));
      for(let j=0;j<2;j++) {
        const k=j ? .68 : 1;
        xyz.push(x+k*rad*cos(a),r*(j ? .46+.13*cos(3*a) : -.5),z+k*.72*rad*sin(a));
        uv.push(0,-3);
        ink.setHex(!j ? 0x192a3e : moss && i<5 ? 0x628359 : 0x7a879b).multiplyScalar(.7+.26*cos(a));
        color.push(ink.r,ink.g,ink.b);
      }
      const b=start+i*2,c=start+(i+1)%7*2;
      near.push(b,b+1,c,c,b+1,c+1);
      if(i>0 && i<6) near.push(start+1,b+1,c+1);
    }
  }
  if(species==='tuft') {
    // Four asymmetric strokes of short grass share the root's growth age.
    for(let i=0;i<4;i++) {
      const a=2.4*i,h=.139+.085*sin(i*7.2+.38),r=.106+.051*cos(3.*i+.7);
      ribbon(a,[[0,-.059,.026,0x0b2237],[.43*r,.62*h,.021,0x3a7a6b],
        [r,h,.001,i===2?0xcbad59:0x8fb58a]]);
    }
  } else if(species==='heath') {
    // Broad, broken dabs hold the colour of a whole flower bank at roof
    // height. Only the near index range resolves the fine outer leaves.
    for(let i=0;i<8;i++) {
      const a=2.4*i,d=.24+.095*sin(7*a),h=.24+.09*cos(3*a);
      ribbon(a,[[0,-.08,.054,0x112d35],[d*.46,h*.72,.062,0x387063],
        [d,h,.003,0x86a572]],false,false,0,0,i>4);
    }
    for(let i=0;i<4;i++) {
      const a=2.4*i,d=.18+.11*sin(3*a),h=.48+.105*cos(7*a);
      ribbon(a,[[0,-.055,.018,0x153d3b],[d,h-.14,.012,0x82a982]]);
      ribbon(a,[[d,h-.15,.018,0x674d98],[d+.025,h-.09,.047,0xd9c7ff],
        [d+.068,h+.06,.007,0xfff6ec]],true);
    }
  } else if(species==='iris' || species==='grass') {
    const iris=species==='iris';
    for(let i=0;i<(iris ? 5 : 7);i++) {
      const a=i*2.4,h=(iris ? .49 : .285)+.135*sin(i*4+.4),w=iris ? .039 : .017+.005*cos(a);
      const d=(iris ? .185 : .161)+.082*cos(a+.7);
      ribbon(a,[[0,-.054,w*.56,0x082632],[d*.16,h*.46,w,0x17483e,w*.35],
        [d*.48,h*.86,w*.68,0x377566,w*.3],[d,h,.0006,i%2 ? 0x8dbb96 : 0x79bbc1]],false,iris);
    }
    if(iris) {
      for(let i=0;i<2;i++) ribbon(i*PI/2,[[0,-.03,.013,0x1d473e],[0,.65,.009,0x9bb968]]);
      corollaStart=xyz.length/3;
      for(let i=0;i<3;i++) {
        const a=i*2*PI/3;
        ribbon(a,[[0,.62,.012,0x4d205e],[.069,.703,.059,0x9674d9,-.012,.016],
          [.134,.678,.086,0xe0c9ff,-.021,.012],[.174,.611,.091,0xc3b0f4,-.032,.009],
          [.158,.559,.058,0xe5d8ff,-.017,-.013],[.12,.562,.013,0xfff9ff,-.008,.007]],true,true);
        const tip=.831+.032*sin(a);
        ribbon(a+1.046,[[0,.62,.019,0x502a85],[.053,.716,.061,0xa294e7,-.026],
          [.062,.786,.064,0xe6d9ff,-.035,-.012],[.023,tip,.036,0xfff8ff,-.021,.01],
          [.046,tip+.009,.011,0xeeecff,0,-.011]],true,true);
        // The curved gold beard sits on the upper surface of each fall.
        ribbon(a,[[.017,.649,.005,0xd97325],[.066,.715,.016,0xffb935],
          [.106,.703,.013,0xffde65],[.141,.68,.001,0xfff8bd]],false,true);
      }
    }
  } else if(species==='daisy') {
    for(let i=0;i<4;i++) ribbon(i*2.4,[[0,-.03,.012,0x102e31],[.055,.124,.029,0x50955f],
      [.146,.161+.046*cos(i),.001,0xa1bd72]]);
    const h=.364;
    for(let j=0;j<2;j++) ribbon(j*PI/2,[[0,-.036,.008,0x31564a],[0,h,.005,0xb4b976]]);
    corollaStart=xyz.length/3;
    for(let j=0;j<10;j++) {
      const a=j*.2*PI,tilt=.032*sin(a)+.013*cos(4*a);
      ribbon(a,[[.014,h,.008,0xf2be72],[.066,h+.017+tilt*.6,.02,0xfff9db],
        [.097+.009*sin(j*8),h+tilt,.009,0xfffdee]],true);
    }
    for(let i=0;i<4;i++) ribbon(i*PI/4,[[-.033,h,.013,0xdf7524],[0,h+.031,.024,0xffe07c],
      [.033,h,.013,0xf2ac37]],false,false,0,0,i>1);
  } else if(species==='lavender' || species==='reed') {
    const reed=species==='reed';
    for(let i=0;i<6;i++) {
      const a=i*2.4,d=.14+.07*cos(a),h=(reed ? .54 : .26)+.126*sin(a);
      ribbon(a,[[0,-.06,.015,0x183233],[d*.19,h*.82,.026,reed ? 0x6c9355 : 0x578875],
        [d,h,.001,reed ? 0xb3bd6d : 0xa2c0a0]]);
    }
    for(let i=0;i<3;i++) {
      const a=i*2.4,d=.089+.062*cos(a),h=(reed ? .94 : .535)+.129*sin(2*i);
      ribbon(a,[[0,-.06,.011,0x243e3e],[d*.22,.59*h,.009,0x6c905e],[d,h,.005,0xbbba71]]);
      if(reed) {
        ribbon(a,[[d,h-.02,.007,0x826046],[d+.044,h+.076,.031,0xba8554,.012],
          [d+.107,h+.151,.024,0xdeb179,.016],[d+.172,h+.193,.001,0xfbe3b0]],true,true);
        for(let j=0;j<4;j++) ribbon(a,[[d+.024*j,h+.038*j,.007,0xb48a5e],
          [d+.073+.026*j,h+.107+.035*j,.001,0xffdfa6]],true,false,0,(j%2-.5)*.022,true);
      } else {
        // Whorls overlap the stalk, tapering from indigo calyces to lilac buds.
        const whorls:Row[]=[[d,h-.031,.008,0x372964]];
        for(let j=0;j<5;j++) {
          const r=d+.011*j,y=h+j*.036,width=.026-.0026*j;
          whorls.push([r,y,width,j>=3 ? 0xaf94fa : 0x7665de,-.009],
            [r+.005,y+.015,width*.69,0x6353bc,.006]);
          const dir=a+j*2.4+i,dy=.012*cos(3*j+i);
          ribbon(dir,[[0,y-.017,.006,0x413681],[width,y+.008+dy,width*.68,0xad95ff],
            [width*1.36,y+.029+dy,.005,0xf3cfff]],true,false,r*cos(a),r*sin(a),true);
        }
        whorls.push([d+.059,h+.193,.002,0xeadbff]);
        ribbon(a,whorls,true,true);
      }
    }
    if(reed) {
      pebble(.127,-.12,.13,false);
      pebble(-.086,.095,.074,false);
    }
  } else if(species==='rosemary') {
    pebble(-.148,.068,.228,true);
    pebble(.135,-.136,.15,true);
    for(let i=0;i<12;i++) {
      const a=i*2.4,h=.23+.096*cos(a*3),d=.225+.103*sin(a*4);
      ribbon(a,[[0,-.075,.042,0x0c2933],[d*.45,h*.69,.072,0x235445,.029],
        [d*.81,h,.046,i%3 ? 0x528258 : 0x377164,.036],[d,h*.91,.001,0x91a875]],false,true);
      for(let j=0;j<2;j++) ribbon(a+.56*(j ? 1 : -1),[[.025,h*.44,.016,0x1c4a3e],
        [.108,h*.97,.028,0x48866a],[.158,h+.062,.001,0xa5be85]],false,false,d*.48*cos(a),d*.48*sin(a),true);
    }
  } else {
    for(let i=0;i<6;i++) {
      const a=i*2.4,d=.141+.05*sin(a),y=.002*i;
      ribbon(a,[[0,y,.004,0x1f534b],[d*.59,y+.004,.052,0x4f9165,0,.006],
        [d,y+.014,.014,0x9db970]],false,true);
    }
  }
  const geom=new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geom.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  const height={tuft:.22,iris:.78,grass:.34,daisy:.396,lavender:.705,reed:1.11,heath:.55,waterleaf:1,rosemary:.32}[species];
  geom.setAttribute('span',new THREE.Float32BufferAttribute(new Float32Array(xyz.length/3).fill(height),1));
  const swivel=new Float32Array(xyz.length/3);
  swivel.fill(species==='iris'?.64:.364,corollaStart);
  geom.setAttribute('swivel',new THREE.BufferAttribute(swivel,1));
  const range=detailRanges(geom,near,far);
  return {geom,range,nearCount:near.length};
}

export function* populateMeadow(parent:THREE.Group,height:Height,pathX:(z:number)=>number,
  clear:(x:number,z:number,r:number)=>boolean,steps:WalkingEffects) {
  const random=generator(1889);
  const material=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,vertexColors:true,lights:true,
    uniforms:{ ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      uTime:{value:0}, uRestoration:{value:0}, uWindStrength:{value:0}, uWalker:{value:new THREE.Vector3()},
      uWindFront:{value:-20},uWake:{value:-1},uBend:{value:steps.bend},uStarWave:{value:steps.starWave} },
    vertexShader:`
      ${gustShader}
      ${shadowVertex}
      varying vec3 pigment;
      varying float transmitted;
      varying vec2 brush;
      attribute float span,swivel;
      uniform float uTime,uRestoration,uWindStrength;
      uniform vec3 uWalker;
      void main() {
        vec3 base=instanceMatrix[3].xyz;
        float life=lifeAt(base,uRestoration);
        float t=swivel>0. ? swivel : uv.y< -2. ? 0. : max(position.y,0.);
        float q=t/span;
        float range=distance(cameraPosition,base);
        float wilt=(1.-life)*(.93+.07*sin(dot(base.xz,vec2(1.75,2.29))));
        float fold=wilt*smoothstep(.06,.92,q);
        vec3 stem=position;
        if(swivel>0.) {
          // Rotate the entire closed corolla, stamens and golden beard
          // around the same neck. This also fixes the wind lever arm.
          stem.y-=swivel;
          stem.xz*=1.-.65*wilt;
          stem.y=mix(stem.y,.54*stem.y+.49*length(position.xz),wilt);
          float nod=2.16*wilt;
          stem.xy=mat2(cos(nod),-sin(nod),sin(nod),cos(nod))*stem.xy;
          stem.y+=swivel;
        } else if(uv.y>0.) {
          stem.xz-=.49*fold*position.xz*uv.y;
          stem.y-=wilt*min(.13*t,.081)*uv.y;
        } else if(t>0.) {
          stem.xz+=position.xz*.28*wilt;
          stem.y-=min(.41*t,.074)*wilt*smoothstep(.02,.16,length(position.xz));
        }
        stem.xz+=t*vec2(.67,.21)*wilt*min(.96,q*1.08);
        stem.y-=t*fold*.71;
        if(t>0.) stem.y=max(.081*t,stem.y);
        if(span<.25) stem*=1.-smoothstep(19.,31.,range);
        vec3 world=(instanceMatrix*vec4(stem,1.)).xyz;
        float gust=sin(dot(base.xz,vec2(.76,.42))-uTime*1.54)+.32*sin(base.z*1.3+uTime*2.2);
        float arrival=1.19+.012*base.z+.005*abs(base.x);
        float front=passingWind(base.xz,arrival);
        float wind=max(.61*life,uWindStrength*smoothstep(arrival-.08,arrival+.27,uWake));
        // Fix the root and curve the tip independently of the camera.
        vec3 brushBend=partStems(base-uWalker,normalize(instanceMatrix[0].xz));
        float flex=t*min(1.,q)*length(instanceMatrix[1].xyz)*(.14+.86*life);
        world+=flex*brushBend.xzy;
        t*=.14+.86*life;
        world.xz+=t*t*vec2(.95,.27)*gust*(.006+.21*wind);
        world.xz+=t*t*front*vec2(.42,.26);
        world.y-=t*t*.17*front;
        brush=uv;
        pigment=color*(uv.y>0. ? instanceColor : vec3(.69,.82,1.05));
        vec3 straw=vec3(.68,.425,.18)*dot(pigment,vec3(.28,.63,.09));
        straw+=vec3(.064,.038,.015)*smoothstep(.41,1.,abs(uv.x))*min(1.,q);
        pigment=mix(straw+vec3(.025,.014,.006),pigment*vec3(1.13,1.07,1.),life);
        pigment*=.81+.16*sin(base.x*4.1+base.z)+.13*gust*wind+.19*wind;
        pigment+=max(front,0.)*t*vec3(.18,.28,.44);
        vec3 delta=world-uWalker;
        float bounce=1.-smoothstep(.24,2.8,length(delta));
        float tip=uv.y>0. ? .92 : smoothstep(.035,.37,t);
        float sunward=max(0.,dot(normalize(world-cameraPosition),moonDirection));
        transmitted=(.76*bounce+.51*sunward*life)*tip;
        pigment*=mix(vec3(.49,.58,.78),vec3(1.02,1.,.97),smoothstep(.0,.36,t+.17*tip));
        pigment+=vec3(.019,.06,.108)*tip*life*sunward;
        pigment+=vec3(.39,.184,.033)*transmitted*(.48+.52*color.r);
        if(span<.25) pigment*=mix(vec3(.54,.72,.84),vec3(1.04,1.,.82),life);
        pigment=mix(pigment,vec3(.022,.064,.17),smoothstep(18.,80.,range)*.68);
        projectMoon(world,vec3(0.,1.,0.));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${shadowFragment}
      varying vec3 pigment;
      varying float transmitted;
      varying vec2 brush;
      void main() {
        float grain=sin(brush.x*(15.+6.*brush.y)+brush.y*3.);
        float line=1.-smoothstep(.02,.16,abs(brush.x+.18));
        float detail=1.-smoothstep(.12,.6,fwidth(brush.x));
        vec3 rgb=pigment*(1.+detail*(line*.32+grain*.105));
        float rim=smoothstep(.68,.98,abs(brush.x))*detail;
        rgb+=vec3(.31,.153,.038)*transmitted*(.25+.75*rim);
        if(brush.y>0.) {
          float curl=smoothstep(.18,.96,brush.y);
          rgb+=vec3(.112,.085,.19)*curl*(rim+.56*curl)*(.28+.72*transmitted);
        }
        gl_FragColor=vec4(rgb*mix(vec3(.32,.41,.61),vec3(1.),moonVisibility()),1.);
        #include <colorspace_fragment>
      }`,
  });
  const dummy=new THREE.Object3D(), tint=new THREE.Color();
  const tufts:THREE.InstancedMesh[]=[];
  const irisPalette=['#6b4fd4','#9a7df2','#6651cf','#5149b7','#8263ef','#5951dd','#d9c8ff','#7977ff'];
  for (const flower of [true,false]) {
    const {geom,range}=plant(flower ? 'iris' : 'grass');
    // Split into strips for frustum culling. Seeds stay fixed for every visit.
    for(let strip=0;strip<8;strip++) {
      yield;
      const count=flower ? 360 : 810;
      const mesh=new THREE.InstancedMesh(geom,material,count);
      mesh.name=flower ? '鸢尾花' : '月下草簇';
      let placed=0;
      for(let i=0;i<count;i++) {
        const z=2+strip*9.5+random()*9.5, side=i%2 ? 1 : -1;
        const verge=random()<(flower ? .044 : .15);
        const woodland=!flower && side<0 && (i%3===0 || i%5===0);
        const spread=woodland ? 44 : !flower && i%3===0 ? 34 : i%7 ? 6 : 21;
        const offset=verge ? 1.15+.4*random() :
          1.55+random()**1.8*spread+.17*(1+sin(z*1.6+side));
        const x=pathX(z)+side*offset;
        const scale=verge ? .42+random()*.26 : (.59+random()*.71)*(flower ? .82 : 1.14);
        dummy.position.set(x,height(x,z)-.01,z);
        dummy.rotation.set(0,random()*PI*2,(random()-.5)*.31);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        tint.set(irisPalette[Math.floor(random()*irisPalette.length)]);
        // Consume the same seed sequence on both sides of the new river.
        if(!clear(x,z,flower ? .35 : .21) || abs(z-brookZ(x))<brookWidth(x)+.42 ||
          (abs(z-bridge.z)<bridge.halfLength+.55 && abs(x-bridge.x)<bridge.halfWidth+.28)) continue;
        if(flower) steps.plant(x,dummy.position.y,z,'iris');
        mesh.setMatrixAt(placed,dummy.matrix);
        mesh.setColorAt(placed++,tint);
      }
      mesh.count=placed;
      range(mesh,0,6.75+strip*9.5,flower ? 8 : 13,4.75,flower ? 20 : 14);
      tufts.push(mesh);
      yield* addBatch(parent,mesh,1.25);
    }
  }
  // Keep scatter independent of the iris placement, contact triggers
  // and collision map. Skip the path, the bridge and both banks.
  const scatter=generator(7219),{geom}=plant('tuft');
  const grass=new THREE.InstancedMesh(geom,material,9800);
  grass.name='坡地 · 短草';
  let count=0;
  for(let i=0;i<grass.count;i++) {
    if(!(i%1024)) yield;
    const z=6+66*scatter(),offset=(scatter()-.5)*49,x=pathX(z)+offset;
    if(abs(offset)<1.64 || abs(z-brookZ(x))<brookWidth(x)+.59) continue;
    const tuft=.53+.23*sin(x*.94+z*.41)+.18*cos(z*1.56-.39*x)+.14*sin(x*2.93+z);
    if(tuft<.18 || !clear(x,z,.17)) continue;
    dummy.position.set(x,height(x,z)-.008,z);
    dummy.rotation.set(0,scatter()*2*PI,.19*sin(x+z));
    dummy.scale.setScalar((.71+.63*scatter())*(.36+.96*tuft));
    dummy.updateMatrix();
    grass.setMatrixAt(count,dummy.matrix);
    grass.setColorAt(count++,tint.setHex(0xffffff));
  }
  grass.count=count;
  tufts.push(grass);
  yield* addBatch(parent,grass,.58,100,32);
  return {material,tufts};
}

// A sheaf is one indexed mesh. Its dark, long lower strokes hold the mass of
// the crop together from the air. Split, bent seed heads catch the moon nearby.
export function* populateWheat(parent:THREE.Group,height:Height,steps:WalkingEffects) {
  const rng=generator(62189), xyz:number[]=[], uv:number[]=[], indices:number[]=[], far:number[]=[];
  for(let i=0;i<7;i++) {
    const yaw=i*2.4, x=cos(yaw)*(.09+.24*rng()), z=sin(yaw)*(.08+.24*rng());
    const h=.67+.39*rng(), angle=yaw+.43, seed=rng();
    const start=xyz.length/3;
    const rows=[[0,-.09,.041],[.008,.34,.018],[.015,.54,.014],[.035,.72,.014],
      [.054,.79,.036],[.09,.86,.046],[.129,.94,.032],[.16,1,.003]];
    for(let k=0;k<rows.length;k++) {
      const [bend,y,width]=rows[k], base=xyz.length/3;
      for(const side of [-1,1]) {
        xyz.push(x+bend+cos(angle)*side*width,y*h,z+.5*bend+sin(angle)*side*width);
        uv.push(side,y+seed*.025);
      }
      if(k) indices.push(base-2,base-1,base,base,base-1,base+1);
      if(k===2 || k===5 || k===7) {
        const prev=k===2 ? start : k===5 ? start+4 : start+10;
        far.push(prev,prev+1,base,base,prev+1,base+1);
      }
    }
    for(const side of [-1,0,1]) {
      const base=xyz.length/3,dx=cos(angle),dz=sin(angle);
      const bx=x+.127+.025*side*dx,bz=z+.063+.025*side*dz;
      xyz.push(bx-.006*dx,h*.931,bz-.006*dz,bx+.006*dx,h*.931,bz+.006*dz,
        x+.207+.069*side*dx,h*(1.156-.057*abs(side)),z+.101+.069*side*dz);
      uv.push(-1,.931,1,.931,0,1.13);
      indices.push(base,base+1,base+2);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const range=detailRanges(g,indices,far);
  const m=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms:{uTime:{value:0},uRestoration:{value:0},uWalker:{value:new THREE.Vector3()},
      uWindStrength:{value:0},uWindFront:{value:-20},uWake:{value:-1},uBend:{value:steps.bend},uStarWave:{value:steps.starWave}},
    vertexShader:/* glsl */ `
      ${gustShader}
      uniform float uTime,uRestoration,uWindStrength;
      uniform vec3 uWalker;
      varying vec3 gold;
      varying vec2 stroke;
      void main(){
        vec3 root=instanceMatrix[3].xyz;
        vec3 w=(instanceMatrix*vec4(position,1.)).xyz;
        vec3 away=root-uWalker;
        vec3 brush=partStems(away,normalize(instanceMatrix[0].xz));
        float tip=max(0.,uv.y);
        float life=lifeAt(root,uRestoration);
        float fold=(1.-life)*smoothstep(.19,1.13,tip);
        vec2 slump=normalize(instanceMatrix[0].xz);
        w.xz-=.36*fold*(w.xz-root.xz);
        w.xz+=slump*fold*(.46+.18*tip);
        w.y-=max(0.,w.y-root.y)*fold*.8;
        brush*=.12+.88*life;
        float gust=sin(dot(w.xz,vec2(.43,.76))-.91*sin(w.x*.69)-uTime*2.16);
        float wave=sin(dot(root.xz,vec2(.24,.38))-uTime*1.61);
        float start=21.8+2.4*sin(root.x*.085)+.062*(root.x-56.)+1.2*cos(root.x*.149);
        float row=clamp(floor((root.z-start)/${terracePitch.toFixed(1)}),0.,6.);
        float arrival=1.17+row*.164+.0025*(root.x-30.);
        float crosswind=passingWind(root.xz,arrival);
        float wind=max(.63*life,uWindStrength*smoothstep(arrival-.08,arrival+.24,uWake));
        float bend=.055+.003*gust+wind*(.21+.19*wave+.087*gust)+.34*crosswind;
        w.xz+=(vec2(.96,.31)*bend+brush.xy)*tip*tip;
        w.y-=tip*tip*(.36*bend*bend-brush.z);
        float head=smoothstep(.67,.82,tip);
        gold=instanceColor*(.29+.34*tip+.57*head)*(.69+(.12*gust+.18*wave)*wind);
        gold+=vec3(.45,.32,.082)*head*(-2.7*brush.z+.52*wind+.41*max(wave,0.)*wind);
        float glint=smoothstep(.33,.97,wave*.78+.26*gust);
        gold+=vec3(.41,.39,.21)*head*(smoothstep(.96,1.12,tip)+glint*(.09*life+.53*wind));
        gold+=vec3(.26,.31,.24)*max(crosswind,0.)*tip;
        gold*=mix(vec3(.43,.29,.24),vec3(1.),life);
        gold=mix(gold,vec3(.036,.085,.19),.8*smoothstep(18.,105.,distance(cameraPosition,w)));
        stroke=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }
    `,
    fragmentShader:/* glsl */ `
      varying vec3 gold;
      varying vec2 stroke;
      void main(){
        // Near-lens stalks used to fill the entire frame when looking up.
        float depth=1./gl_FragCoord.w;
        if(depth<1.45 && smoothstep(.43,1.45,depth)<fract(dot(floor(gl_FragCoord.xy),vec2(.75488,.56984)))) discard;
        float awn=sin(stroke.y*126.-abs(stroke.x)*2.5)*(1.-smoothstep(.004,.022,fwidth(stroke.y)));
        gl_FragColor=vec4(gold*(.93+.19*stroke.x+.15*awn),1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const dummy=new THREE.Object3D(), tint=new THREE.Color();
  const palette=['#db9337','#ffcf5c','#efad3a','#ce7724','#f8de80','#e4aa42'];
  for(let row=0;row<7;row++) for(let half=0;half<2;half++) {
    yield;
    const buffer=new THREE.InstancedMesh(g,m,1450);
    let n=0;
    for(let i=0;i<1450;i++) {
      const x=30+(half+rng())*40, z=terraceZ(x)+(row+rng())*terracePitch;
      const density=wheatMask(x,z);
      if(rng()>density || nearClue(nightClues,x,z,1.6)) continue;
      dummy.position.set(x,height(x,z)-.017,z);
      dummy.rotation.y=rng()*PI*2;
      dummy.scale.set(1.16,.72+.44*rng(),1.16);
      dummy.updateMatrix();
      steps.plant(x,dummy.position.y,z,'wheat');
      buffer.setMatrixAt(n,dummy.matrix);
      buffer.setColorAt(n++,tint.set(palette[Math.floor(rng()*palette.length)]));
    }
    buffer.name='山谷金麦 · '+(row+1);
    buffer.count=n;
    const center=50+half*40;
    range(buffer,center,terraceZ(center)+(row+.5)*terracePitch,20,11,20);
    if(n) parent.add(sceneryBatch(buffer,1.42));
  }
  return m;
}

// Keep the lesser cypresses in the same hand-shaped family as the hero.
function flameGeometry() {
  const xyz:number[]=[], uv:number[]=[], colors:number[]=[], indices:number[]=[], spine:number[]=[];
  const shadow=new THREE.Color('#071833'),mid=new THREE.Color('#174139');
  const high=new THREE.Color('#577345'),ink=new THREE.Color();
  function lobe(sides:number,rows:number,sample:(a:number,t:number)=>[number,number,number]) {
    const start=xyz.length/3;
    for(let row=0;row<=rows;row++) for(let j=0;j<=sides;j++) {
      const t=row/rows, u=j/sides, a=u*PI*2;
      const [x,y,z]=sample(a,t);
      const [ox,,oz]=sample(a+PI,t);
      spine.push(.5*(x+ox),.5*(z+oz));
      xyz.push(x,y,z);
      uv.push(u,t);
      const light=.5+.32*cos(3*a+5*t)+.18*sin(7*a-11*t);
      ink.copy(shadow).lerp(mid,.2+.38*t+.39*light).lerp(high,t*t*(.18+.72*light));
      colors.push(ink.r,ink.g,ink.b);
      if(row===rows || j===sides) continue;
      const k=start+row*(sides+1)+j, next=k+sides+1;
      indices.push(k,k+1,next,next,k+1,next+1);
    }
  }
  // Unequal tongues turn away from one another before pinching to a fork.
  for(const [angle,top,width,reach] of [[0,1,.79,.19],[.56,.79,.51,.94],[2.69,.66,.52,.86],[4.48,.88,.45,.82]]) {
    lobe(10,12,(a,t)=>{
      const twist=angle+.79*t+.46*sin(7*t+angle);
      const bend=reach*(.35+.79*t)+.24*t*sin(11*t+angle);
      const rib=1+.19*sin(4*a+11*t+angle)+.11*cos(3*a-9*t);
      const r=width*(((1-t)**.82)*(.74+.81*sin(PI*t))+.003)*rib;
      return [bend*cos(twist)+.31*t*sin(9*t)+r*sin(a),-.057+(top+.057)*t,
        bend*sin(twist)+.22*t*cos(11*t)+r*cos(a)];
    });
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('spine',new THREE.Float32BufferAttribute(spine,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export type WoodlandRoots={x:number;z:number;r:number;olive:boolean}[];
export function* populateWoodland(parent:THREE.Group,height:Height,solids:SolidField,leaves:import('./LeafFall').LeafFall,
  material:THREE.ShaderMaterial,
  palette:ImpastoPalette,materials:Set<THREE.ShaderMaterial>,
  clear:(x:number,z:number,r:number)=>boolean,relief:import('./NightRelief').NightRelief) {
  const random=generator(971);
  // x, z, total height, horizontal scale. Keep the lane and the hero cypress clear.
  const flames=[
    [-9.8,43,9.6,1.02],[-12.8,48,11.7,1.22],[-12,39,8.3,1.13],
    [16,19,10,1.26],[20.5,20,13,1.2],[24.5,17,9,1.05],[30,43,15,1.55],[35,46,13,1.1],
    [-6,8,7,.72],[-9,10,8.9,.97],[13,3,6,.82],[29,4,9,.98],
    [-18,5,8.6,1.14],[-22,9,11,1.06],[-29,7,7.2,.89],[-34,3,9,.91],
    [-19,54,12.8,1.26],[-16,59,9,1.04],[-23,62,13,1.28],[22,53,10.4,.99],
    [26,51,13.2,1.44],[31,37,9.7,.98],[36,33,12.2,1.29],[34,12,8.9,1.05],
    [24,-3,6.7,.72],[37,-17,12.1,1.28],[31,-35,8.6,.93],[-30,-37,9.6,1.06],
    [-38,-8,11.4,1.35],[-36,-4,8.5,.87],
  ];
  const grove:number[][]=[];
  const placed=flames.slice();
  for(let attempt=0;attempt<1800 && grove.length<150;attempt++) {
    // Reserve attempts for the distant tree line even if the left slope fills up.
    const left=grove.length<78 && attempt<600;
    const x=left ? -15-random()*45 : (attempt%2 ? 1 : -1)*(42+random()*35);
    const z=left ? 6+random()*65 : random()*137-70;
    const h=8.1+random()*6.8, radius=1.92+random()*1.49;
    if (Math.hypot(x+26,z-35)<8 || Math.hypot(x+12,z-29)<7 ||
        placed.some(([tx,tz,,tr])=>Math.hypot(x-tx,z-tz)<.67+.69*(tr+radius))) continue;
    const tree=[x,z,h,radius];
    grove.push(tree);
    placed.push(tree);
  }
  // Generate the outskirts separately so changing their density cannot
  // reshuffle the silhouette of the old hillside.
  const rim=generator(42071);
  const outskirts:number[][][]=Array.from({length:5},()=>[]);
  for(let i=0;i<1900 && placed.length<545;i++) {
    const x=(rim()-.5)*237,z=(rim()-.5)*237;
    if(Math.max(abs(x),abs(z))<74 && (abs(x)>39 || z> -44)) continue;
    if(abs(x)<10 && z>62 || !clear(x,z,3) || abs(z-brookZ(x))<6 || fieldMask(x,z)>.005) continue;
    const r=1.55+rim()*1.68;
    if(placed.some(([xx,zz,,rr])=>Math.hypot(xx-x,zz-z)<1.2+.8*(r+rr))) continue;
    const backdrop=z< -43 && abs(x)<.44*(58-z);
    if(backdrop && (height(x,z)>1.45 || i%5!==0)) continue;
    const tree=[x,z,backdrop ? 7.81 : (abs(z)>86 || abs(x)>90 ? 8.4 : 7.6)+rim()*4.8,r];
    outskirts[z< -50 ? 0 : x< -65 ? 1 : x>65 ? 2 : x<0 ? 3 : 4].push(tree);
    placed.push(tree);
  }
  const olives:number[][]=[];
  for(const row of [2,5]) for(let i=0;i<6;i++) {
    const x=35.7+6.42*i+(rim()-.5)*1.32, z=terraceZ(x)+(row+.52)*terracePitch+rim()-.5;
    if(abs(x-67-3.3*sin(z*.077))>3 && clear(x,z,2.5)) olives.push([x,z,5.15+rim()*1.19,2.02+rim()*.49]);
  }
  for(let i=0;i<15;i++) {
    const z=17.5+i*6.65, x=111.2+2.7*sin(i*.73);
    olives.push([x,z,5.1+rim()*1.31,2.11+rim()*.43]);
  }
  material.vertexColors=true;
  material.defines={FOLIAGE:1,CANOPY:1};
  const dummy=new THREE.Object3D(), tint=new THREE.Color();
  const roots:WoodlandRoots=[];
  const sites:TreeSite[]=[];
  const mesh=new THREE.InstancedMesh(flameGeometry(),material,flames.length);
  mesh.name='坡地火焰柏';
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.count=0;
  for(const trees of [flames,grove,...outskirts,olives]) {
    const cypress=trees===flames, olive=trees===olives;
    for(let i=0;i<trees.length;i++){
      if(!(i%6)) yield;
      const [x,z,h,r]=trees[i];
      const y=height(x,z);
      dummy.rotation.y=random()*PI*2;
      dummy.position.set(x,y,z);
      dummy.scale.set(r,h,r*(.78+.22*random()));
      if(nearClue(nightClues,x,z,1.4+r)) continue;
      if(!olive && (abs(z-brookZ(x))<brookWidth(x)+1.25 || fieldMask(x,z)>.04 ||
        !clear(x,z,cypress ? r*1.16 : r*1.12))) continue;
      dummy.updateMatrix();
      if(cypress) {
        yield* relief.cypress(mesh.geometry,dummy.matrix);
        mesh.setMatrixAt(mesh.count,dummy.matrix);
        mesh.setColorAt(mesh.count++,tint.set(['#c9e4f3','#a5d3f6','#e2efd9','#8abfd9'][i%4]));
      } else {
        // Keep the distant painted silhouette. Mix silver forks into the
        // broadest sites and alternate tall spires with open ash crowns.
        const mixed=abs(x)<78 && z> -43 && z<76 && abs(x)>15;
        const form=olive || (mixed && h/r<3.85 && i%2===0) ? 'blossom' :
          h/r>(mixed ? 4.85 : 5.2) ? 'poplar' : i%(mixed ? 2 : 3) ? 'oak' : 'ash';
        sites.push({form,matrix:dummy.matrix.clone()});
      }
      const split=y+h*(cypress ? .43 : olive ? .45 : .36);
      const radius=r*(cypress ? .46 : olive ? .26 : .226);
      if(cypress || olive || trees===grove) roots.push({x,z,r:radius,olive});
      solids.trunk(x,z,y-1.6,split,radius);
      leaves.add(x,z,y+h*(cypress ? .18 : .29),y+h,r*(cypress ? .86 : 1.16));
    }
  }
  parent.add(mesh);
  yield* nightGrove(parent,sites,palette,materials,relief);
  return roots;
}

// Sample the terrain along each plant's local axes after its random yaw.
function alignToSlope(stem:THREE.Object3D,height:Height,yaw:number,lean:number,weight:number) {
  const {x,z}=stem.position,u=.19*cos(yaw),v=.19*sin(yaw);
  const slope=(dx:number,dz:number)=>Math.atan2(height(x+dx,z+dz)-height(x-dx,z-dz),.38);
  stem.rotation.set(-weight*slope(v,u),yaw,weight*slope(u,-v)+lean*.43,'YXZ');
}

// Plant against the *finished* scene. The village plot reserve includes empty
// patios, so hand-placed beds use the actual wall and stair volumes instead.
export function* populateGardens(parent:THREE.Group,material:THREE.ShaderMaterial,
  height:Height,pathX:(z:number)=>number,plots:VillagePlots,solids:SolidField,
  roots:WoodlandRoots,walls:number[][],keepClear:THREE.Vector3[],steps:WalkingEffects) {
  const random=generator(18530330), dummy=new THREE.Object3D(),tint=new THREE.Color();
  const root=new THREE.Vector3(),tip=new THREE.Vector3();
  const occupied=new Map<number,number[][]>();
  const cell=(x:number,z:number)=>Math.floor(x*2)+1024*Math.floor(z*2);
  function free(x:number,z:number,r:number,garden:boolean) {
    if(abs(x-pathX(z))<1.33+r || (z<1 && z> -20.8 && x> -4.85 && x<3.65) ||
      (abs(z+22)<3.5 && x>3 && x<18) || (abs(x)<80 && abs(z+16+3.1*sin(x*.168)-.14*x)<1.21+r) ||
      (fieldMask(x,z)>.02 && abs(x-67-3.3*sin(z*.077))<1.6+r) ||
      (abs(x-bridge.x)<bridge.halfWidth+r+.24 && abs(z-bridge.z)<bridge.halfLength+.47) ||
      keepClear.some(p=>(x-p.x)**2+(z-p.z)**2<(1.64+r)**2)) return false;
    if(!garden && !plots.clear(x,z,r)) return false;
    const key=cell(x,z);
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      if(occupied.get(key+i+j*1024)?.some(([a,b,d])=>(x-a)**2+(z-b)**2<(r+d)**2)) return false;
    }
    const y=height(x,z);
    root.set(x,y+.12,z);
    tip.set(x,y+.46,z);
    if(!solids.sweepClear(root,tip,r)) return false;
    const list=occupied.get(key) ?? [];
    list.push([x,z,r]);
    occupied.set(key,list);
    return true;
  }

  function bed(species:Species,name:string,capacity:number,palette:number[]) {
    const {geom,range,nearCount}=plant(species);
    const mesh=new THREE.InstancedMesh(geom,material,capacity);
    mesh.name=name;
    mesh.count=0;
    if(species==='lavender') range(mesh,71,58,42,55,21);
    if(species==='heath') {
      // The middle of the village and the finale never need the extra leaves.
      mesh.onBeforeRender=(_r,_s,camera)=>{
        const {x,z}=camera.position;
        const near=abs(x)>31 || z< -26;
        geom.setDrawRange(near ? 0 : nearCount,near ? nearCount : geom.index!.count-nearCount);
      };
    }
    if(species==='reed' || species==='waterleaf') range(mesh,0,12,123,8,20);
    const place=(x:number,z:number,scale:number,garden=false)=>{
      if(mesh.count>=capacity) return;
      const floating=species==='waterleaf';
      const bank=abs(z-brookZ(x))-brookWidth(x);
      if(!floating && species!=='reed' && bank<.32) return;
      const radius=species==='rosemary' ? .21 : species==='reed' ? .14 : .086;
      if(!free(x,z,radius*scale,garden)) return;
      const yaw=random()*PI*2;
      dummy.position.set(x,floating ? brookLevel(x)+.018 : height(x,z)-.012,z);
      if(species==='daisy' || species==='lavender') steps.plant(x,dummy.position.y,z,species);
      const lean=floating ? 0 : (random()-.5)*.23;
      if(species==='rosemary' || species==='reed') alignToSlope(dummy,height,yaw,lean,.61);
      else dummy.rotation.set(0,yaw,lean,'YXZ');
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count,dummy.matrix);
      mesh.setColorAt(mesh.count++,tint.setHex(palette[Math.floor(random()*palette.length)]));
    };
    return {mesh,place,capacity};
  }
  const daisies=bed('daisy','星夜洋甘菊',1160,[0xfff8df,0xffe8bd,0xfff7ed,0xedefef]);
  const lavender=bed('lavender','梯田薰衣草',980,[0x9d9eff,0xe3caff,0x859cff,0xbeb3ff]);
  const shrub=bed('rosemary','迷迭香与苔石',436,[0xffffff]);
  const reeds=bed('reed','溪畔芦花与卵石',315,[0xefdfb4,0xfff2ce,0xf4c781]);
  const pads=bed('waterleaf','映月溪浮叶',96,[0xffffff]);
  const pick=<T>(list:T[])=>list[Math.floor(random()*list.length)];
  const sides=[-1,1];

  // Use the actual footprints including the wing, kiln and courtyard walls.
  let houseIdx=0;
  for(const house of plots.houses) {
    if(!(houseIdx++%6)) yield;
    for(const box of house.shadows) {
      if(box.shade<.34 || house.id===3) continue;
      for(const side of sides) {
        const end=pick(sides);
        for(let i=0;i<7;i++) {
          const u=box.x+side*(box.w*.5+.24+random()*.33);
          const t=box.z+end*(box.d*.5-random()*Math.min(box.d,1.45));
          const x=house.x+house.c*u+house.s*t,z=house.z-house.s*u+house.c*t;
          if(i===0) shrub.place(x,z,.81+random()*.53,true);
          else daisies.place(x,z,.54+random()*.46,true);
        }
      }
    }
    if(house.kind==='F' && house.id!==3) for(let i=0;i<16;i++) {
      const u=-(house.w/2-.48-random()*.32),t=.64+random()*1.29;
      daisies.place(house.x+house.c*u+house.s*t,house.z-house.s*u+house.c*t,.63+random()*.25,true);
    }
  }
  yield;
  // Unequal drifts on the two banks leave the painted moon path unobstructed.
  for(const side of sides) for(const end of sides) {
    for(let j=0;j<70;j++) {
      const x=bridge.x+side*(2.78+random()*2.36);
      const z=bridge.z+end*(3.69+random()*3.22);
      if(j<17) shrub.place(x,z,.81+random()*.52);
      else daisies.place(x,z,.69+random()*.57);
    }
  }
  yield;
  let wallIdx=0;
  for(const [x,z,a] of walls) {
    if(!(wallIdx++%24)) yield;
    const east=x>30 && z>14,side=pick(sides);
    const offset=.52+random()*.26;
    if(!east || random()<.27)
      shrub.place(x+side*sin(a)*offset,z+side*cos(a)*offset,.8+random()*.51,true);
    if(!east) for(let i=0;i<10;i++) {
      const d=random()-.5,depth=.43+random()*.46;
      daisies.place(x+side*sin(a)*depth+cos(a)*d,z+side*cos(a)*depth-sin(a)*d,.7+random()*.58,true);
    }
  }
  yield;
  const olives=roots.filter(tree=>tree.olive);
  // Reserve a share for the steep contours, away from the built features.
  const slopeShare=Math.min(shrub.capacity,shrub.mesh.count+48);
  for(let i=0;i<400 && shrub.mesh.count<slopeShare;i++) {
    if(!(i%64)) yield;
    const x=-7-random()*29,z=17+random()*40;
    if(abs(height(x,z+.55)-height(x,z-.55))>.23)
      shrub.place(x,z,.65+random()*.84);
  }
  let treeIdx=0;
  for(const {x,z,r,olive} of [...olives,...roots.filter(tree=>!tree.olive)]) {
    if(!(treeIdx++%64)) yield;
    for(let i=0;i<(olive ? 2 : 1);i++) {
      const a=random()*PI*2,d=r+.23+random()*.22;
      shrub.place(x+d*cos(a),z+d*sin(a),.74+random()*.71);
    }
  }
  yield;


  const terrace=walls.filter(([x,z])=>x>30 && z>14);
  for(let i=0;i<500 && lavender.mesh.count<lavender.capacity;i++) {
    if(!(i%48)) yield;
    const [x,z,a]=pick(terrace),tree=pick(olives),orchard=i%3===0;
    const s=pick(sides),angle=random()*2*PI;
    const cluster=6+Math.floor(random()*6);
    for(let j=0;j<cluster;j++) {
      const d=(random()-.5)*2.93,v=s*(.47+random()*.55);
      const u=orchard ? tree.x+1.46*cos(angle)+d*.67 : x+d*cos(a)+v*sin(a);
      const t=orchard ? tree.z+1.46*sin(angle)+v*.67 : z-d*sin(a)+v*cos(a);
      if(wheatMask(u,t)<.16) lavender.place(u,t,.71+random()*.62);
    }
  }
  yield;
  for(let i=0;i<400 && daisies.mesh.count<daisies.capacity;i++) {
    if(!(i%48)) yield;
    const z=2+random()*72,side=pick(sides),offset=1.58+random()**1.7*2.5;
    for(let j=0;j<4+i%9;j++) {
      const t=z+(random()-.5)*1.96;
      daisies.place(pathX(t)+side*(offset+.83*(random()-.5)),t,.56+random()*.77);
    }
  }
  yield;
  for(let i=0;i<200 && reeds.mesh.count<reeds.capacity;i++) {
    if(!(i%48)) yield;
    const side=pick(sides),center=pick(sides)*(3+random()**1.7*111);
    for(let j=0;j<6;j++) {
      const x=center+(random()-.5)*2.12,z=brookZ(x)+side*brookWidth(x);
      reeds.place(x,z+side*(random()*.49-.13),.62+.57*random());
      if(j<2) pads.place(x,z-side*(.52+random()*.82),.53+random()*.65);
    }
  }
  yield;
  const heath=bed('heath','林下薰衣草与野花',4800,[0xc8b0ff,0x8f86fc,0xa7afff,0xffe6ad,0xdeccff]);
  const bank=(x:number,z:number,scale:number)=>{
    if(woodlandTrailDistance(x,z)<1.28 || fieldMask(x,z)>.01 || abs(z-brookZ(x))<brookWidth(x)+.45) return;
    heath.place(x,z,scale);
  };
  // Broken rows of lavender, separated by irregular glades and the path.
  for(let i=0;i<195;i++) {
    if(!(i%16)) yield;
    const west=i%4===0;
    const x=west ? -70+random()*33 : -78+random()*156;
    const z=west ? random()*60 : abs(x)>32 ? -65+random()*70 : -33-random()*35;
    const angle=random()*PI,s=sin(angle),c=cos(angle);
    for(let j=0;j<21;j++) {
      const u=random()*7-3.5,v=1.1*sin(u*.65)+random()*2.2-1.1;
      bank(x+c*u+s*v,z-s*u+c*v,.66+random()*.86);
    }
  }
  for(let i=0;i<1600;i++) {
    if(!(i%192)) yield;
    const sign=i%2 ? 1 : -1,offset=sign*(1.37+random()**1.8*2.06);
    const x=random()*139-69,z=random()*94-36;
    if(i%3) bank(x,woodlandTrailZ(x)+offset,.67+random()*.75);
    else bank(orchardLaneX(z)+offset,z,.65+random()*.8);
  }
  yield;
  // Small contour-following islands. Keep the centre of the film corridor
  // open and leave the existing beds and their random sequence untouched.
  const scrub=bed('rosemary','坡缘迷迭香与苔石',240,[0xffffff]);
  const blades=bed('grass','坡缘银绿草丛',920,[0xffffff]);
  const irises=bed('iris','坡缘蓝紫鸢尾',270,[0x7565d4,0x8781e5,0xb0a5ee]);
  const islands:number[][]=[];
  for(let i=0;i<750 && islands.length<104;i++) {
    if(!(i%64)) yield;
    const x=(i%2 ? 1 : -1)*(10+random()*54),z=random()*96-42;
    if((abs(x)<20 && z>0) || fieldMask(x,z)>.005 || woodlandTrailDistance(x,z)<4 ||
      abs(z-brookZ(x))<brookWidth(x)+3 || islands.some(([u,v])=>(x-u)**2+(z-v)**2<49)) continue;
    const village=abs(x)<36 && z<5;
    const before=scrub.mesh.count;
    scrub.place(x,z,1.05+.65*random(),village);
    if(scrub.mesh.count===before) continue;
    islands.push([x,z]);
    const angle=Math.atan2(height(x+1,z)-height(x-1,z),height(x,z-1)-height(x,z+1));
    const c=cos(angle),s=sin(angle),bloom=random()<.56;
    const count=6+Math.floor(random()*6);
    for(let j=0;j<count;j++) {
      const u=(random()-.5)*4.6,v=.12*u*u+random()*1.35-.68;
      const a=x+c*u-s*v,b=z+s*u+c*v;
      if(fieldMask(a,b)>.01 || woodlandTrailDistance(a,b)<1.45) continue;
      if(j===0) scrub.place(a,b,.76+.41*random(),village);
      else if(bloom && j<5) irises.place(a,b,.57+.42*random(),village);
      else blades.place(a,b,.73+.71*random(),village);
    }
  }
  for(const {mesh} of [scrub,blades,irises]) yield* addBatch(parent,mesh,1.56,1,54);
  // Beyond the tree line the terrain tint carries the violet banks.
  yield* addBatch(parent,heath.mesh,1.56,100,74);
  for(const {mesh} of [daisies,lavender,shrub,reeds,pads]) yield* addBatch(parent,mesh,1.56);
  return shrub.mesh;
}

// Open pasture and woodland floor across the entire walkable playfield
// (worldEdge = 120). Stratified contour-following drifts ensure no walkable
// hillside or grove stays bare, while sceneryBatch culls distant chunks.
export function* populateSlopes(parent:THREE.Group,material:THREE.ShaderMaterial,
  height:Height,pathX:(z:number)=>number,plots:VillagePlots,solids:SolidField,
  roots:WoodlandRoots,keepClear:THREE.Vector3[],steps:WalkingEffects) {
  const random=generator(18891889),dummy=new THREE.Object3D(),tint=new THREE.Color();
  const foot=new THREE.Vector3(),tip=new THREE.Vector3();
  const occupied=new Map<number,number[][]>();
  const cell=(x:number,z:number)=>Math.floor(x*1.5)+1024*Math.floor(z*1.5);
  function allowed(x:number,z:number,r:number) {
    if(x<-119.2 || x>119.2 || z<-119.2 || z>119.2) return false;
    if(abs(x-pathX(z))<1.38+r || (z<1 && z>-20.8 && x>-4.85 && x<3.65) ||
      (abs(z+22)<3.5 && x>3 && x<18) || (abs(x)<86 && abs(z+16+3.1*sin(x*.168)-.14*x)<1.26+r) ||
      (abs(x-bridge.x)<bridge.halfWidth+r+.24 && abs(z-bridge.z)<bridge.halfLength+.5) ||
      wheatMask(x,z)>.09 || woodlandTrailDistance(x,z)<1.28+r ||
      abs(z-brookZ(x))<brookWidth(x)+r+.36 ||
      keepClear.some(p=>(x-p.x)**2+(z-p.z)**2<(1.64+r)**2) || !plots.clear(x,z,r)) return false;
    const key=cell(x,z);
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++)
      if(occupied.get(key+i+j*1024)?.some(([a,b,d])=>(x-a)**2+(z-b)**2<(r+d)**2)) return false;
    const y=height(x,z);
    foot.set(x,y+.13,z);
    tip.set(x,y+.48,z);
    return solids.sweepClear(foot,tip,r);
  }
  function claim(x:number,z:number,r:number) {
    const key=cell(x,z),list=occupied.get(key) ?? [];
    list.push([x,z,r]);
    occupied.set(key,list);
  }
  let stepCounter=0;
  function bed(species:Species,name:string,capacity:number,radius:number,palette:number[]) {
    const {geom,nearCount}=plant(species);
    const mesh=new THREE.InstancedMesh(geom,material,capacity);
    mesh.name=name;
    mesh.count=0;
    // Keep full near-detail geometry whenever the visitor is walking anywhere
    // on the ground; switch to the lighter far index slice only for high aerials.
    mesh.onBeforeRender=(_r,_s,camera)=>{
      const far=camera.position.y>24;
      geom.setDrawRange(far ? nearCount : 0,far ? geom.index!.count-nearCount : nearCount);
    };
    const place=(x:number,z:number,scale:number,color?:number)=>{
      if(mesh.count>=capacity) return false;
      const r=radius*scale;
      if(!allowed(x,z,r)) return false;
      claim(x,z,r);
      dummy.position.set(x,height(x,z)-.012,z);
      const yaw=random()*PI*2,lean=(random()-.5)*.18;
      // The steeper hillsides need both stone bases to follow the grade.
      if(species==='rosemary') alignToSlope(dummy,height,yaw,lean,.9);
      else dummy.rotation.set(0,yaw,lean,'XYZ');
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count,dummy.matrix);
      mesh.setColorAt(mesh.count++,tint.setHex(color ?? palette[Math.floor(random()*palette.length)]));
      if((species==='daisy' || species==='lavender' || species==='iris') && (++stepCounter%2===0))
        steps.plant(x,dummy.position.y,z,species);
      return true;
    };
    return {mesh,place,capacity};
  }
  const daisies=bed('daisy','坡地野雏菊',4400,.1,[0xfff8df,0xffe9bd,0xffe08f,0xfff6ea,0xeef0ff,0xf5dcff]);
  const irises=bed('iris','坡地蓝紫鸢尾',3400,.105,[0x6b5ddb,0x9380ee,0x5d51c4,0xb3a1ff,0xd8c6ff,0x7c74e8]);
  const lavender=bed('lavender','坡地蓝紫薰衣草',4400,.09,[0x8794ff,0xb9a8ff,0x7286ef,0xd7c4ff,0x9c9eff]);
  const golden=bed('lavender','坡地金穗野花',2000,.09,[0xf2c15a,0xffd577,0xe6ad49,0xffe4a4,0xf7cf79]);
  const heath=bed('heath','坡地野花草甸',11500,.11,[0x9084ea,0xc1b0ff,0x7f97f5,0xffdf9e,0xe6d7ff,0xffcc78]);
  const grass=bed('grass','坡地银绿野草',14500,.085,[0xffffff]);
  const rocks=bed('rosemary','坡地苔石与野迷迭香',1650,.235,[0xffffff]);
  type Kind='heath'|'daisy'|'iris'|'lavender'|'golden'|'grass';
  const ranges:Record<Kind,[number,number]>={
    heath:[.82,1.46],daisy:[.82,1.28],iris:[.76,1.22],
    lavender:[.84,1.36],golden:[.86,1.38],grass:[.88,1.44],
  };
  const sow=(kind:Kind,x:number,z:number,scale:number,color?:number)=>{
    if(kind==='heath') return heath.place(x,z,scale,color);
    if(kind==='daisy') return daisies.place(x,z,scale,color);
    if(kind==='iris') return irises.place(x,z,scale,color);
    if(kind==='lavender') return lavender.place(x,z,scale,color);
    if(kind==='golden') return golden.place(x,z,scale,color);
    return grass.place(x,z,scale,color);
  };
  const companion=(kind:Kind):Kind=>kind==='heath' ? (random()<.5?'grass':'daisy') :
    kind==='daisy' ? (random()<.55?'grass':'golden') :
    kind==='iris' ? (random()<.55?'grass':'heath') :
    kind==='lavender' ? (random()<.5?'heath':'grass') :
    kind==='golden' ? (random()<.55?'daisy':'lavender') : (random()<.6?'heath':'daisy');
  const regionKind=(x:number,z:number):Kind=>{
    const n1=sin(x*.048+z*.036)+.55*cos(x*.029-z*.052);
    const n2=cos(x*.041-z*.034)+.5*sin(x*.063+z*.027);
    if(n1>.78) return n2>0 ? 'lavender' : 'iris';
    if(n1<-.72) return n2>.2 ? 'golden' : 'daisy';
    if(n2>.55) return 'heath';
    if(n2<-.55) return 'grass';
    return random()<.55 ? 'heath' : 'grass';
  };
  const drift=(x:number,z:number,kind:Kind,len:number,wide:number,count:number,s0:number,s1:number)=>{
    const gx=height(x+1.2,z)-height(x-1.2,z),gz=height(x,z+1.2)-height(x,z-1.2);
    const angle=Math.atan2(gx,-gz)+(random()-.5)*.45;
    const c=cos(angle),s=sin(angle),sway=random()*PI*2;
    let placed=0;
    for(let i=0;i<count*3 && placed<count;i++) {
      const u=(random()*2-1)*len,taper=1-.48*(abs(u)/len)**1.6;
      const v=(random()*2-1)*wide*taper+.34*sin(u*1.12+sway);
      const px=x+c*u-s*v,pz=z+s*u+c*v;
      const k=random()<.34 ? companion(kind) : kind;
      if(sow(k,px,pz,s0+(s1-s0)*random()**1.3)) placed++;
    }
    return placed;
  };
  const band=(x:number,z:number,kind:Kind,len:number,wide:number,count:number)=>{
    const [lo,hi]=ranges[kind];
    return drift(x,z,kind,len,wide,count,lo+(hi-lo)*.14,hi);
  };
  const rockCluster=(x:number,z:number,count:number,spread:number,min=.88,max=1.68)=>{
    for(let i=0;i<count;i++)
      rocks.place(x+(random()-.5)*spread,z+(random()-.5)*spread,min+random()*(max-min));
  };
  // 1. Focal crag west of the path and the spawn ridge.
  const cragX=-23,cragZ=27;
  for(let c=0;c<7;c++) {
    const a=random()*PI*2,r=2.2+random()*13.5;
    rockCluster(cragX+cos(a)*r,cragZ+sin(a)*r,3+Math.floor(random()*3),2.5,1,1.78);
  }
  for(let i=0;i<36;i++) {
    const a=(i/36)*PI*2+(random()-.5)*.36,r=3+random()*19;
    const x=cragX+cos(a)*r,z=cragZ+sin(a)*r;
    if(!allowed(x,z,.35)) continue;
    const south=sin(a)>.02;
    const kind:Kind=south ? (i%3===0?'golden':i%3===1?'daisy':'lavender') :
      i%4===0?'iris':i%4===1?'heath':i%4===2?'lavender':'grass';
    band(x,z,kind,2.9+random()*2.8,.8+random()*.68,8+Math.floor(random()*5));
  }
  for(let i=0;i<28;i++) {
    const z=42+random()*27,side=i%2 ? 1 : -1,off=2.05+random()**1.3*8.4;
    const x=pathX(z)+side*off;
    const kind:Kind=i%3===0?'daisy':i%3===1?'lavender':i%3===2?'heath':'iris';
    band(x,z,kind,1.8+random()*2.3,.6+random()*.55,6+Math.floor(random()*4));
  }
  // 2. Under-tree shade rings for EVERY tree in the walkable world (including
  // all outer woodland groves out to worldEdge = 120) so no tree sits on bare soil.
  let rootIdx=0;
  for(const tree of roots) {
    if(!(rootIdx++%24)) yield;
    if(abs(tree.x)>118 || abs(tree.z)>118) continue;
    const kind:Kind=tree.olive ? (random()<.5?'iris':random()<.5?'daisy':'lavender') : regionKind(tree.x,tree.z);
    const start=random()*PI*2,count=tree.olive ? 10 : 8;
    for(let j=0;j<count;j++) {
      const a=start+(j/count)*PI*2+(random()-.5)*.72,d=tree.r+.85+random()*2.75;
      const px=tree.x+cos(a)*d,pz=tree.z+sin(a)*d;
      if(j===0 && random()<.42) { rocks.place(px,pz,.88+random()*.72); continue; }
      const k=j%3===0 ? 'grass' : random()<.26 ? companion(kind) : kind;
      const [lo,hi]=ranges[k];
      sow(k,px,pz,lo+(hi-lo)*random());
    }
  }
  // 3. Stratified full-map grid pass across [-117, 117] x [-117, 117] (step 6.5 m).
  // Guarantees every walkable slope, hollow and grove floor has layered Van Gogh
  // grass strokes, regional wildflowers, and occasional mossy limestone outcrops.
  const step=6.5;
  for(let gz=-117;gz<=117;gz+=step) {
    yield;
    for(let gx=-117;gx<=117;gx+=step) {
      const cx=gx+(random()-.5)*step*.82,cz=gz+(random()-.5)*step*.82;
      if(!allowed(cx,cz,.32)) continue;
      const primary=regionKind(cx,cz);
      const outer=Math.max(abs(cx),abs(cz))>68;
      // Contour-following grass + flower drift filling the cell organically.
      band(cx,cz,primary,2.6+random()*2.4,.95+random()*.85,outer ? 8+Math.floor(random()*5) : 6+Math.floor(random()*4));
      // Secondary grass tuft weaving through the wildflowers.
      if(primary!=='grass') band(cx+(random()-.5)*2.6,cz+(random()-.5)*2.6,'grass',2.2+random()*2,.85+random()*.75,outer ? 6+Math.floor(random()*4) : 4+Math.floor(random()*3));
      // Mossy limestone & wild rosemary outcrop on ~26% of open hillside cells.
      if(random()<(outer ? .30 : .20))
        rockCluster(cx+(random()-.5)*3.4,cz+(random()-.5)*3.4,1+Math.floor(random()*3),2.2,.86,1.64);
    }
  }
  // 4. Extra bridging tufts across the outer half-ring ([-118, 118]) to knit
  // adjacent drifts into a continuous painterly carpet.
  for(let i=0;i<6800;i++) {
    if(!(i%256)) yield;
    const x=(random()*2-1)*118,z=(random()*2-1)*118;
    const p=random();
    const kind:Kind=p<.36?'grass':p<.64?'heath':p<.76?'lavender':p<.86?'daisy':p<.94?'iris':'golden';
    const [lo,hi]=ranges[kind];
    sow(kind,x,z,lo+(hi-lo)*random());
  }
  for(const {mesh} of [daisies,irises,lavender,golden,heath,grass])
    yield* addBatch(parent,mesh,1.56,1,76);
  yield* addBatch(parent,rocks.mesh,1.56,1,94);
}
