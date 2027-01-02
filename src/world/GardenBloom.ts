import { BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, MathUtils, Vector3 } from 'three';
import type { MonetWorld } from './MonetWorld';

type Band={attribute:InstancedBufferAttribute; first:number; count:number};
export type Blossom={point:Vector3; phase:number; height:number; bands:Band[]; kind:'lily'|'iris'|'rose'};

// A flower has one persistent clock. Repeated footfalls or R contacts
// extend the bloom without restarting the outer petals mid-animation.
export class GardenBloom {
  readonly buds:Blossom[]=[];
  private changed=new Set<InstancedBufferAttribute>();

  add(x:number,y:number,z:number,kind:Blossom['kind'],height=0) {
    const bud:Blossom={point:new Vector3(x,y,z),phase:0,bands:[],kind,height};
    this.buds.push(bud);
    return bud;
  }
  attach(geo:BufferGeometry,capacity:number) {
    const attribute=new InstancedBufferAttribute(new Float32Array(2*capacity),2);
    attribute.setUsage(DynamicDrawUsage);
    geo.setAttribute('bloom',attribute);
    const pivot=new InstancedBufferAttribute(new Float32Array(3*capacity),3);
    geo.setAttribute('pivot',pivot);
    let first=0;
    return (bud:Blossom,count:number,tier:(i:number)=>number)=>{
      bud.bands.push({attribute,first,count});
      for(let i=0;i<count;i++) {
        attribute.setY(first+i,tier(i));
        pivot.setXYZ(first+i,bud.point.x,bud.point.y,bud.point.z);
      }
      first+=count;
    };
  }
  update(garden:MonetWorld,dt:number) {
    this.changed.clear();
    for(const bud of this.buds) {
      const goal=MathUtils.smoothstep(garden.bloomAt(bud.point),.055,.72);
      if(goal===bud.phase) continue;
      const next=MathUtils.clamp(goal,bud.phase-dt*.43,bud.phase+dt*.88);
      if(bud.phase===next) continue;
      bud.phase=next;
      for(const {attribute,first,count} of bud.bands) {
        this.changed.add(attribute);
        for(let k=first;k<first+count;k++) attribute.setX(k,next);
      }
    }
    for(const attr of this.changed) attr.needsUpdate=true;
  }
  clear() {
    this.buds.length=0;

    this.changed.clear();
  }
}
