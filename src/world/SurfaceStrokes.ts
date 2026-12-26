import * as T from 'three';
import type { StrokeBatch } from './StrokeBatch';

const V=T.Vector3,up=new V(0,1,0);
const a=new V(),b=new V(),c=new V(),n=new V(),axis=new V(),p=new V(),scratch=new V();
const tone=new T.Color(),sun=new V(.54,.78,.32);
const ivory=new T.Color(0xffedb0),lilac=new T.Color(0x8971ba),turquoise=new T.Color(0x83c9bc);
const cool=new T.Color(0x4169a3),warm=new T.Color(0xb69168);

// Scatter by transformed face area, including bevels and bent planks.
// Long structural edges guide the brush. Broad faces take a second,
// slanted pass across the grain. Coordinates remain local to moving props.
export function paintSurface(batch:StrokeBatch,g:T.BufferGeometry,m:T.Matrix4,
  tint:T.Color|null,density:number,garden:boolean,wood=false,scale=1,clearance=Infinity) {
  for(const _ of paintSurfaceSteps(batch,g,m,tint,density,garden,wood,scale,clearance)) { /* synchronous */ }
}

export function* paintSurfaceSteps(batch:StrokeBatch,g:T.BufferGeometry,m:T.Matrix4,
  tint:T.Color|null,density:number,garden:boolean,wood=false,scale=1,clearance=Infinity) {
  const {position,color,finish}=g.attributes,ix=g.index,rand=batch.random;
  const count=ix?.count??position.count;
  let dabs=0;
  for(let i=0;i<count;i+=3){
    if(dabs>=160) { dabs=0; yield; }
    const k=ix?ix.getX(i):i;
    a.fromBufferAttribute(position,k).applyMatrix4(m);
    b.fromBufferAttribute(position,ix?ix.getX(i+1):i+1).applyMatrix4(m).sub(a);
    c.fromBufferAttribute(position,ix?ix.getX(i+2):i+2).applyMatrix4(m).sub(a);
    n.crossVectors(b,c);
    const area=n.length()*.5;
    if(area<1e-7)continue;
    n.multiplyScalar(.5/area);
    if(n.y<-.75 && !garden)continue;
    const slender=wood || (finish && finish.getX(k)<=1);
    const amount=Math.floor(area*density*(slender?1.37:1)+rand());
    if(!amount)continue;
    const light=.5+.5*n.dot(sun);
    scratch.subVectors(b,c);
    // Prefer the longer leg of right triangles, not the diagonal.
    const B=b.lengthSq(),C=c.lengthSq(),D=scratch.lengthSq();
    const middle=B>=C ? (B<D?b:C>D?c:scratch) : (C<D?c:B>D?b:scratch);
    axis.copy(middle).normalize();
    if(!slender && Math.abs(n.y)<.8)axis.crossVectors(up,n).normalize();
    const reach=Math.min(scale,Math.sqrt(Math.max(B,C,D))*(garden?3:2.4));
    for(let j=0;j<amount;j++){
      let u=rand(),v=rand();
      if(u+v>1){u=1-u;v=1-v}
      const size=reach*(.63+.64*rand()),hue=rand();
      p.copy(a).addScaledVector(b,u).addScaledVector(c,v);
      scratch.copy(axis).applyAxisAngle(n,(rand()-.5)*(slender?.32:.68)+.14*Math.sin(3*p.x+2*p.z+p.y));
      if(tint)tone.copy(tint);else tone.fromBufferAttribute(color,k);
      if(garden){
        tone.lerp(hue<.28?ivory:hue<.51?lilac:turquoise,.12+.27*rand())
          .multiplyScalar((.68+.53*light)*(.66+.81*rand()));
      }else{
        tone.lerp(hue<(wood?.56:.16)?warm:cool,wood?.10+.23*rand():.25+.41*rand())
          .multiplyScalar((.26+.48*light)*(.41+1.14*rand()));
      }
      const w=(slender?.058:.112)*size*(.66+rand()*.71);
      // A window backing can sit just 10 mm behind the painted glass.
      // Cap only the normal excursion, preserving the length of the stroke.
      const depth=Math.min(w*.54,clearance);
      batch.dab(p.addScaledVector(n,depth*.24),scratch,n,(slender?.33:.45)*size,w,depth,tone);
      dabs++;
    }
  }
}

// Sample the continuous lower rings of the actual EZ Tree trunk. Only
// the main fork is shared reliably between the two levels of detail.
export function trunkMarks(g:T.BufferGeometry,m:T.Matrix4,batch:StrokeBatch,garden:boolean,
  mark:(p:T.Vector3,axis:T.Vector3,n:T.Vector3,local:T.Vector3,size:number,tone:T.Color)=>void){
  const {position,uv}=g.attributes,rand=batch.random;
  let stride=1;
  while(stride<position.count && uv.getY(stride)===0)stride++;
  const rows=Math.floor(g.userData.forks[1]/stride)-1;
  const local=new V(),normalMatrix=new T.Matrix3().getNormalMatrix(m);
  for(let i=0;i<(garden?56:38);i++){
    const k=Math.floor(rand()*rows*.72)*stride+Math.floor(rand()*(stride-1));
    a.fromBufferAttribute(position,k);
    b.fromBufferAttribute(position,k+stride);
    c.fromBufferAttribute(position,k+1);
    const u=rand(),v=rand();
    local.copy(a).lerp(b,u).lerp(c.lerp(scratch.fromBufferAttribute(position,k+stride+1),u),v);
    p.copy(local).applyMatrix4(m);
    n.fromBufferAttribute(g.attributes.normal,k).applyNormalMatrix(normalMatrix);
    axis.subVectors(b,a).transformDirection(m).applyAxisAngle(n,.41*(rand()-.5));
    const size=.51+rand()*.67;
    tone.setHex((garden?[0x734961,0xa87353,0x677748,0xc59459,0x544558]:
      [0x253661,0x65495b,0x273457,0x4d5876,0x826956])[i%5]);
    mark(p.addScaledVector(n,.015),axis,n,local,size,tone);
  }
}
