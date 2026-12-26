import * as T from 'three';
import type { models } from './GroveModels';

type Model=typeof models[keyof typeof models];
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const coords=(s:string)=>new Int16Array(bytes(s).buffer);
const at=(v:Int16Array,i:number)=>new T.Vector3(v[i],v[i+1],v[i+2]).multiplyScalar(1/2048);

// The baked ring order is EZ Tree's breadth-first branch order. Distant
// trees retain the exact spine and bifurcations of their detailed versions.
export function wood(m:Model,far:boolean) {
  const rings=bytes(m.rings),v=coords(m.wood);
  const xyz:number[]=[],uv:number[]=[],indices:number[]=[],forks:number[]=[];
  for(let i=0,p=0;i<rings.length;i+=3) {
    const level=rings[i],n=rings[i+1],s=rings[i+2],start=p;
    p+=3*(n+1)*(s+1);
    if(far && level>=3)continue;
    forks.push(xyz.length/3);
    const step=far ? level>=2?n:2 : 1;
    const sides=far?Math.max(3,Math.floor(s/2)):s;
    let prev=0;
    for(let j=0;j<=n;j+=step) {
      const row=xyz.length/3;
      for(let k=0;k<=sides;k++) {
        const point=at(v,start+3*(j*(s+1)+Math.round(k*s/sides)));
        xyz.push(point.x,point.y,point.z);
        uv.push(k/sides,j*(level?.21:.34));
        if(!j || !k)continue;
        const a=prev+k-1,b=row+k-1;
        indices.push(a,b,a+1,a+1,b,b+1);
      }
      prev=row;
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.userData.forks=forks;
  return g;
}

export function crown(m:Model,far:boolean) {
  const v=coords(m.leaves),light=bytes(m.light);
  const xyz:number[]=[],uv:number[]=[],index:number[]=[],normals:number[]=[],spray:number[]=[];
  for(let i=0;i<light.length;i++) {
    // Sample across shoots, not entire boughs. Offset by a prime number
    // so that the reduction never follows the terminal leaf pattern.
    const keep=(i*37%101)<27;
    if(far && !keep)continue;
    const start=xyz.length/3;
    const centre=new T.Vector3();
    for(let k=0;k<12;k+=3)centre.add(at(v,i*12+k));
    centre.multiplyScalar(.25);
    const normal=centre.clone();
    normal.y-=.55*m.height;
    normal.normalize();
    for(let k=0;k<12;k+=3) {
      const p=at(v,i*12+k);
      xyz.push(p.x,p.y,p.z);
      normals.push(normal.x,normal.y,normal.z);
      spray.push(centre.x,centre.y,centre.z,(keep?1:-1)*(.004+light[i]/256));
    }
    uv.push(0,1,0,0,1,0,1,1);
    index.push(start,start+1,start+2,start,start+2,start+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('spray',new T.Float32BufferAttribute(spray,4));
  g.setIndex(index);
  return g;
}

