import * as T from 'three';

const {abs,sin,cos,max,PI}=Math;
const {smoothstep,lerp}=T.MathUtils;
export type Height=(x:number,z:number)=>number;
export const edge=(x:number,z:number)=>max(abs(x),abs(z));

// Broad, low saddles between the near bank and the second watershed.
// Keep the real triangulation, camera clearance and all plots inside the
// walking boundary untouched. Break the square outline with oblique folds.
export function countryside(x:number,z:number,base:number,night:boolean) {
  const r=edge(x,z),join=night?136:121;
  if(r<=join)return base;
  const valley=sin(.057*x+.032*z+1.3*sin(.046*z));
  const fold=cos(.071*z-.041*x+.83*sin(.058*x));
  const u=r+6*valley+4*fold;
  const rise=smoothstep(u,151,209),back=smoothstep(u,203,257);
  let y=night ? 9+6*smoothstep(z,-28,55)+10*rise+9*back :
    11.2+11.4*rise+14*back;
  y+=valley*(4.1+2*rise)+fold*(3.7+2*back)+2.3*sin(.095*x+.082*z)
    +1.28*cos(.13*z-.084*x)+.49*sin(.24*x-.14*z);
  if(night) {
    const terraces=.14*x+.28*z+.81*sin(.086*x-.05*z);
    const row=terraces-Math.floor(terraces);
    y+=.92*(smoothstep(row,.38,.57)-row);
    // Roll the back of each spur down behind the limestone, so the
    // final open edge can never peek through a notch during a glide.
    y=lerp(y,4,smoothstep(r,212,259));
  }
  return lerp(base,y,smoothstep(r,join,join+17));
}

// Four strips meet on identical corner diagonals. The first row fans out
// to every half-metre vertex on the original 272 m terrain, including the
// stream bed. The remaining grid is about 2 m per sample.
export function* provence(ground:Height,terrain:T.ShaderMaterial) {
  const xyz:number[]=[],tint:number[]=[],index:number[]=[];
  const green=new T.Color(0x397056),tone=new T.Color();
  const radius=136,steps=136;
  const vertex=(x:number,z:number)=>{
    const y=countryside(x,z,ground(x,z),true);
    xyz.push(x,y,z);
    tone.setHex(0x143859).lerp(green,.46+.21*sin(.19*x+.08*z)+.26*cos(.33*z-.17*x));
    tint.push(tone.r,tone.g,tone.b);
  };
  for(let k=0;k<4;k++) {
    const c=[1,0,-1,0][k],s=[0,1,0,-1][k];
    let prev=0;
    for(let v=radius;v<=264;v+=2) {
      if(!(v%8)) yield;
      const n=v===radius?steps*4:steps,start=xyz.length/3;
      for(let i=0;i<=n;i++) {
        const u=(2*i/n-1)*v;
        vertex(u*c+v*s,u*s-v*c);
        if(!i || v===radius)continue;
        const a=start+i-1,span=v===radius+2?4:1,b=prev+(i-1)*span;
        for(let j=0;j<span;j++)index.push(a,b+j,b+j+1);
        index.push(a,b+span,a+1);
      }
      prev=start;
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(tint,3));
  geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(xyz.length/3*2),2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,terrain);
  mesh.name='圣雷米 · 石砌梯田与远谷';
  // Invert the same triangle fan for the feet of olive trees and walls.
  // Analytic sampling on a ledge can put a small crown above the soil.
  const p=geo.attributes.position;
  const height:Height=(x,z)=>{
    const v=edge(x,z);
    if(v<=radius)return ground(x,z);
    const side=z===-v?0:x===v?1:z===v?2:3;
    const u=side===0?x:side===1?z:side===2?-x:-z;
    const row=Math.floor((v-radius)*.5),inner=radius+2*row,f=(v-inner)*.5;
    const col=Math.min(steps-1,Math.floor((u/v+1)*steps*.5));
    const start=side*p.count/4;
    const a=start+4*steps+1+row*(steps+1)+col;
    const span=row===0?4:1,b=row===0?start+col*span:a-steps-1;
    const along=(u+v)*steps*.5-v*col;
    const cut=inner*(1-f);
    if(along<cut) {
      const offset=along*span/cut,j=Math.floor(offset);
      return lerp(lerp(p.getY(b+j),p.getY(b+j+1),offset-j),p.getY(a),f);
    }
    return lerp(p.getY(b+span),lerp(p.getY(a),p.getY(a+1),(along-cut)/((inner+2)*f||1)),f);
  };
  return {mesh,height};
}

// The original three projected contours belong to the registered shot.
// During free flight their pigments instead follow tilted limestone beds,
// with a different profile and parallax for each outcrop.
export function escarpment(layer:number,material:T.ShaderMaterial) {
  const steps=608,rings=14,geo=new T.PlaneGeometry(1,1,steps,rings);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++) {
    const t=1-Math.floor(i/(steps+1))/rings;
    const a=i%(steps+1)*2*PI/steps;
    const u=a+.17*layer+.025*sin(9*a+layer);
    const c=cos(a),s=sin(a);
    const radius=(202+26*layer+29*t+5*cos(7*u)+3*sin(25*u+3*t))/max(abs(c),abs(s));
    const crest=32+10.5*layer+5.8*sin(11*u)+4.2*cos(19*u)+3.6*sin(6*u)
      +2.9*abs(sin(39*u))+1.36*cos(71*u)+.77*sin(121*u+layer);
    const ledge=sin(35*u+3*t)+.45*sin(83*u-t*4);
    const y=lerp(2,crest,t)+t*(1.9*ledge+.73*sin(26*t+ledge));
    p.setXYZ(i,radius*s,y,-radius*c);
  }
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,material);
  mesh.name='阿尔皮勒 · 月白岩层 '+(layer+1);
  return mesh;
}
