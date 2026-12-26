import * as THREE from 'three';

type Cell={
  minX:number; minY:number; minZ:number;
  maxX:number; maxY:number; maxZ:number;
  matrices:Float32Array;
  colors:Float32Array;
  fields:Float32Array[];
  visible:boolean;
  rx:number; ry:number; rz:number;
};

function boxIntersectsPlanes(
  minX:number,minY:number,minZ:number,maxX:number,maxY:number,maxZ:number,
  planes:THREE.Plane[]
) {
  for(let i=0;i<6;i++) {
    const plane=planes[i], n=plane.normal;
    const x=n.x>0 ? maxX : minX;
    const y=n.y>0 ? maxY : minY;
    const z=n.z>0 ? maxZ : minZ;
    if(n.x*x+n.y*y+n.z*z+plane.constant<0) return false;
  }
  return true;
}

function isIdentityMatrix(m:THREE.Matrix4) {
  const e=m.elements;
  return e[0]===1 && e[5]===1 && e[10]===1 && e[15]===1 &&
    e[1]===0 && e[2]===0 && e[3]===0 && e[4]===0 &&
    e[6]===0 && e[7]===0 && e[8]===0 && e[9]===0 &&
    e[11]===0 && e[12]===0 && e[13]===0 && e[14]===0;
}

// One draw per species or architectural stamp. A single bounding sphere for
// the whole village would send even the houses behind the camera to the GPU.
// Three calls LOD.update before it uploads the child instance attributes, also
// for the gallery portal and the moving finale camera. No per-frame allocations.
export class SceneryBatch extends THREE.LOD {
  // The shadow pass uses the same instance buffer, after the camera LOD pass.
  // Keep casters outside the view if their shadows can reach the camera.
  shadowFrustum?: THREE.Frustum;
  private readonly cells:Cell[]=[];
  private readonly attributes:THREE.InstancedBufferAttribute[]=[];
  private readonly projection=new THREE.Matrix4();
  private readonly frustum=new THREE.Frustum();
  private readonly eye=new THREE.Vector3();
  private readonly reachSq:number;
  private readonly splitSq:number;

  constructor(private readonly mesh:THREE.InstancedMesh,private readonly padding:number,private readonly reach=Infinity,
    private readonly treeLOD?:{far:boolean;split:number},defer=false) {
    super();
    this.reachSq=reach<Infinity ? reach*reach : Infinity;
    this.splitSq=treeLOD ? treeLOD.split*treeLOD.split : 0;
    this.addLevel(mesh,0);
    if(!defer) for(const _ of this.pack()) { /* synchronous visit */ }
  }
  *pack() {
    const {mesh,treeLOD}=this;
    const groups=new Map<number,number[]>();
    const matrix=new THREE.Matrix4(),box=new THREE.Box3();
    const transforms=mesh.instanceMatrix,colors=mesh.instanceColor!;
    // Relief needs the same permutation for root, wind and dry-pose data.
    if(mesh.geometry.hasAttribute('mark')) for(const a of Object.values(mesh.geometry.attributes)){
      if(a instanceof THREE.InstancedBufferAttribute) this.attributes.push(a.setUsage(THREE.DynamicDrawUsage));
    }
    mesh.geometry.computeBoundingBox();
    // Culling uses per-cell bounds below, never a whole-mesh sphere.
    for(let i=0;i<mesh.count;i++) {
      if(!(i%2048)) yield;
      const key=treeLOD ? i : Math.floor(transforms.array[i*16+12]/8)+128*Math.floor(transforms.array[i*16+14]/8);
      let group=groups.get(key);
      if(!group) groups.set(key,group=[]);
      group.push(i);
    }
    let count=0;
    for(const group of groups.values()) {
      count+=group.length;
      if(count>512){yield;count=0;}
      const matrices=new Float32Array(group.length*16),tints=new Float32Array(group.length*3);
      const bounds=new THREE.Box3();
      const fields=this.attributes.map(a=>new Float32Array(group.length*a.itemSize));
      group.forEach((i,j)=>{
        mesh.getMatrixAt(i,matrix);
        matrix.toArray(matrices,j*16);
        tints.set(colors.array.subarray(i*3,i*3+3),j*3);
        this.attributes.forEach(({array,itemSize:s},k)=>fields[k].set(array.subarray(i*s,i*s+s),j*s));
        bounds.union(box.copy(mesh.geometry.boundingBox!).applyMatrix4(matrix));
      });
      bounds.expandByScalar(this.padding);
      // Wood and leaves must switch together, regardless of mesh bounds.
      this.cells.push({
        minX:bounds.min.x,minY:bounds.min.y,minZ:bounds.min.z,
        maxX:bounds.max.x,maxY:bounds.max.y,maxZ:bounds.max.z,
        matrices,colors:tints,fields,visible:true,
        rx:matrices[12],ry:matrices[13],rz:matrices[14],
      });
    }
    transforms.setUsage(THREE.DynamicDrawUsage);
    colors.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;
  }

  private upload(a:THREE.InstancedBufferAttribute,count:number) {
    a.clearUpdateRanges();
    a.addUpdateRange(0,count*a.itemSize);
    a.needsUpdate=true;
  }

  override update(camera:THREE.Camera) {
    // Shadow passes reuse the primary camera's packed instance buffer.
    if((camera as THREE.OrthographicCamera).isOrthographicCamera) return;
    const identity=isIdentityMatrix(this.matrixWorld);
    this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!identity) this.projection.multiply(this.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.projection);
    const hasReach=this.reachSq<Infinity;
    const lod=this.treeLOD;
    let ex=0,ey=0,ez=0;
    if(hasReach || lod) {
      if(identity) {
        const ce=camera.matrixWorld.elements;
        ex=ce[12]; ey=ce[13]; ez=ce[14];
      } else {
        this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.projection.copy(this.matrixWorld).invert());
        ex=this.eye.x; ey=this.eye.y; ez=this.eye.z;
      }
    }
    const planes=this.frustum.planes;
    const castShadow=this.mesh.castShadow;
    const shadowPlanes=castShadow && this.shadowFrustum ? this.shadowFrustum.planes : undefined;
    const reachSq=this.reachSq;
    const splitSq=this.splitSq;
    const lodFar=lod ? lod.far : false;
    const cells=this.cells;
    let changed=false;
    for(let ci=0;ci<cells.length;ci++) {
      const cell=cells[ci];
      let visible=false;
      if(!lod || (((cell.rx-ex)**2+(cell.ry-ey)**2+(cell.rz-ez)**2)>=splitSq)===lodFar) {
        let inRange=true;
        if(hasReach) {
          const dx=ex<cell.minX ? cell.minX-ex : ex>cell.maxX ? ex-cell.maxX : 0;
          const dy=ey<cell.minY ? cell.minY-ey : ey>cell.maxY ? ey-cell.maxY : 0;
          const dz=ez<cell.minZ ? cell.minZ-ez : ez>cell.maxZ ? ez-cell.maxZ : 0;
          inRange=dx*dx+dy*dy+dz*dz<reachSq;
        }
        if(inRange && boxIntersectsPlanes(cell.minX,cell.minY,cell.minZ,cell.maxX,cell.maxY,cell.maxZ,planes)) {
          visible=true;
        } else if(shadowPlanes && boxIntersectsPlanes(cell.minX,cell.minY,cell.minZ,cell.maxX,cell.maxY,cell.maxZ,shadowPlanes)) {
          visible=true;
        }
      }
      if(visible!==cell.visible) {
        changed=true;
        cell.visible=visible;
      }
    }
    if(!changed) return;
    const {instanceMatrix,instanceColor}=this.mesh;
    const matArr=instanceMatrix.array as Float32Array;
    const colArr=instanceColor!.array as Float32Array;
    const attrs=this.attributes;
    let count=0;
    for(let ci=0;ci<cells.length;ci++) {
      const cell=cells[ci];
      if(!cell.visible) continue;
      matArr.set(cell.matrices,count*16);
      colArr.set(cell.colors,count*3);
      for(let i=0;i<attrs.length;i++){
        const a=attrs[i];
        (a.array as Float32Array).set(cell.fields[i],count*a.itemSize);
      }
      count+=cell.colors.length/3;
    }
    this.mesh.visible=count>0;
    this.mesh.count=count;
    if(count) {
      for(let i=0;i<attrs.length;i++) this.upload(attrs[i],count);
      this.upload(instanceMatrix,count);
      this.upload(instanceColor!,count);
    }
  }
}

// Only for static transforms with RGB instance colours. Moving objects and
// batches with per-instance gameplay state must retain their original indices.
export function sceneryBatch(mesh:THREE.InstancedMesh,padding=0,minCount=100,reach=Infinity) {
  return mesh.count>=minCount && mesh.instanceColor ? new SceneryBatch(mesh,padding,reach) : mesh;
}
