import * as T from 'three';

type Field={source:T.InstancedBufferAttribute; out:T.InstancedBufferAttribute};
type Cell={sphere:T.Sphere; ids:number[]; active:boolean};

// Keep the seeded planting order for interactions and the bloom clocks. Pack
// visible cells into one instanced draw per species only when the set changes.
// The primary view and its reflection always use the same level of detail.
export class GardenDetail {
  private frustum=new T.Frustum();
  private matrix=new T.Matrix4();
  private reflected=new T.Sphere();
  private batches:((camera:T.Vector3)=>void)[]=[];

  cover(update:(eye:T.Vector3,frustum:T.Frustum)=>void) {
    this.batches.push(eye=>update(eye,this.frustum));
  }

  register(mesh:T.InstancedMesh,far?:T.BufferGeometry,split=28,limit=160) {
    const source=mesh.instanceMatrix,m=source.array;
    const grid=new Map<number,Cell>(),size=split<=14?5:split<35?9:18;
    for(let i=0;i<mesh.count;i++) {
      const k=i*16,x=m[k+12],y=m[k+13],z=m[k+14],key=Math.floor(x/size)*1024+Math.floor(z/size);
      let cell=grid.get(key);
      if(!cell) {
        cell={sphere:new T.Sphere(new T.Vector3(x,y,z),0),ids:[],active:false};
        grid.set(key,cell);
      }
      cell.ids.push(i);
      cell.sphere.expandByPoint(this.reflected.center.set(x,y,z));
    }
    const mode=(mesh.material as T.ShaderMaterial).name;
    const margin=mode==='bamboo'?4:2;
    for(const cell of grid.values()) cell.sphere.radius+=margin;
    const attrs=[source,mesh.instanceColor!,...Object.values(mesh.geometry.attributes)
      .filter((a):a is T.InstancedBufferAttribute=>a instanceof T.InstancedBufferAttribute)];
    const make=(out:T.InstancedMesh,near:boolean)=>{
      const fields:Field[]=attrs.map(source=>({source,out:new T.InstancedBufferAttribute(
        new Float32Array(source.array.length),source.itemSize).setUsage(T.DynamicDrawUsage)}));
      out.instanceMatrix=fields[0].out;
      out.instanceColor=fields[1].out;
      for(const f of fields.slice(2)) {
        const name=Object.keys(mesh.geometry.attributes).find(k=>mesh.geometry.attributes[k]===f.source)!;
        out.geometry.setAttribute(name,f.out);
      }
      const cells=Array.from(grid.values(),c=>({...c})),ids=new Uint32Array(mesh.count);
      for(const f of fields) f.out.array.set(f.source.array);
      let first=true,bloomVersion=-1;
      const bloom=fields.find(f=>f.source.usage===T.DynamicDrawUsage);
      this.batches.push(camera=>{
        let dirty=first;
        first=false;
        for(const cell of cells) {
          const sphere=cell.sphere;
          const distance=camera.distanceToSquared(sphere.center);
          let active=distance<(limit+sphere.radius)**2 && (!far || near===(distance<split*split));
          if(active && !this.frustum.intersectsSphere(sphere)) {
            if(out.layers.isEnabled(1)) {
              this.reflected.copy(sphere);
              this.reflected.center.y*=-1;
              active=this.frustum.intersectsSphere(this.reflected);
            } else active=false;
          }
          if(active!==cell.active) {dirty=true;cell.active=active}
        }
        if(dirty) {
          let n=0;
          for(const c of cells) if(c.active) {ids.set(c.ids,n);n+=c.ids.length}
          out.count=n;
          out.visible=!!n;
        }
        if(!out.count || (!dirty && (!bloom || bloom.source.version===bloomVersion))) return;
        for(const field of fields) {
          if(!dirty && field!==bloom) continue;
          const src=field.source.array,dst=field.out.array,s=field.source.itemSize;
          for(let i=0,j=0;i<out.count;i++) {
            const start=ids[i]*s;
            for(let d=0;d<s;d++) dst[j++]=src[start+d];
          }
          field.out.clearUpdateRanges();
          field.out.addUpdateRange(0,out.count*s);
          field.out.needsUpdate=true;
        }
        if(bloom) bloomVersion=bloom.source.version;
      });
    };
    if(far) {
      // make() installs the packed matrix buffer before the first draw.
      const distant=new T.InstancedMesh(far,mesh.material,0);
      distant.count=mesh.count;
      distant.name=mesh.name+' · 远景';
      distant.layers.mask=mesh.layers.mask;
      distant.visible=false;
      distant.boundingSphere=mesh.boundingSphere;
      mesh.parent!.add(distant);
      make(distant,false);
    }
    make(mesh,true);
  }
  prepare(camera:T.PerspectiveCamera) {
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const batch of this.batches) batch(camera.position);
  }
  clear() {this.batches.length=0}
}
