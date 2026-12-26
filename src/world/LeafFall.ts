import * as T from 'three';

type Crown={x:number;z:number;low:number;high:number;radius:number};
const key=(x:number,z:number)=>Math.floor(x/8)+128*Math.floor(z/8);
const {sin,cos}=Math;
const {smoothstep}=T.MathUtils;

// Non-solid foliage lives outside all walk, camera and guide queries.
// The owning world's normal traversal disposes the batch and its material.
export class LeafFall {
  private cells=new Map<number,Crown[]>();
  private current?:Crown;
  private cooldown=0;
  private cursor=0;
  private pose=new T.Object3D();
  private pool=Array.from({length:48},()=>({x:0,y:0,z:0,t:4,phase:0,life:0}));
  readonly mesh:T.InstancedMesh;

  constructor(parent:T.Group,night:boolean) {
    const g=new T.BufferGeometry();
    // Folded along the midrib, with a pointed tip and a short stem.
    g.setAttribute('position',new T.Float32BufferAttribute([
      0,0,-.62, -.23,0,-.09, 0,.105,0, .23,0,-.09,
      -.16,0,.26, .16,0,.26, 0,0,.46, -.022,0,.63, .022,0,.63,
    ],3));
    g.setIndex([0,1,2,0,2,3,1,4,2,2,5,3,4,6,2,2,6,5,2,7,8]);
    const mesh=this.mesh=new T.InstancedMesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}),this.pool.length);
    const palette=night?[0x75ac94,0x9ac381,0x518c83,0xd8b672]:[0x80aa50,0x598b57,0xc1cd73,0xe7c571];
    const tint=new T.Color();
    for(let i=0;i<this.pool.length;i++) mesh.setColorAt(i,tint.setHex(palette[i%4]));
    mesh.name='穿林 · 落叶';
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.visible=mesh.frustumCulled=false;
    mesh.count=0;
    parent.add(mesh);
  }

  add(x:number,z:number,low:number,high:number,radius:number) {
    const tree={x,z,low,high,radius};
    for(let i=Math.floor((x-radius)/8);i<=Math.floor((x+radius)/8);i++)
      for(let j=Math.floor((z-radius)/8);j<=Math.floor((z+radius)/8);j++) {
        const k=i+128*j;
        let list=this.cells.get(k);
        if(!list) this.cells.set(k,list=[]);
        list.push(tree);
      }
  }

  // The camera crane needs the entire crown, including the low overhang.
  crownTop(x:number,z:number,pad=.35,upTo=Infinity) {
    let top=-Infinity;
    for(let i=Math.floor((x-pad)/8);i<=Math.floor((x+pad)/8);i++)
      for(let j=Math.floor((z-pad)/8);j<=Math.floor((z+pad)/8);j++)
        for(const c of this.cells.get(i+128*j)??[]) {
          if(c.low>upTo) continue;
          if((c.x-x)**2+(c.z-z)**2<(c.radius+pad)**2) top=Math.max(top,c.high);
        }
    return top;
  }

  private at(x:number,y:number,z:number) {
    const list=this.cells.get(key(x,z));
    if(!list) return;
    for(const tree of list) {
      if(y<tree.low || y>tree.high) continue;
      const u=(y-tree.low)/(tree.high-tree.low);
      const r=tree.radius*(1-.7*smoothstep(u,.55,1));
      if((tree.x-x)**2+(tree.z-z)**2<r*r) return tree;
    }
  }

  update(dt:number,from:T.Vector3,to:T.Vector3,airborne:boolean) {
    this.cooldown=Math.max(0,this.cooldown-dt);
    let burst=false;
    if(!airborne || this.current && to.y>this.current.high) this.current=undefined;
    if(airborne && to.y<from.y-.0001) {
      // A terminal-speed descent can cover several metres on one slow frame.
      const n=Math.max(1,Math.ceil(from.distanceTo(to)/.42));
      for(let j=1;j<=n;j++) {
        const f=j/n,x=from.x+(to.x-from.x)*f,y=from.y+(to.y-from.y)*f,z=from.z+(to.z-from.z)*f;
        const crown=this.at(x,y,z);
        if(crown && crown!==this.current && !this.cooldown) {
          this.cooldown=.65;
          burst=true;
          for(let i=0;i<22;i++) {
            const a=this.pool[this.cursor++%this.pool.length],phase=i*2.4+Math.random()*.6;
            a.phase=phase;
            a.x=x+.36*sin(phase);
            a.z=z+.36*cos(phase);
            a.y=y+.8-Math.random()*1.36;
            a.life=1.65+Math.random()*1.24;
            a.t=0;
          }
        }
        this.current=crown;
      }
    }
    const m=this.mesh,p=this.pose;
    if(!burst && !m.visible) return false;
    m.count=0;
    for(const leaf of this.pool) {
      const t=leaf.t+=dt;
      if(t>=leaf.life) continue;
      const a=leaf.phase,wave=t*4.3+a,reach=1.16*(1-Math.exp(-t*2.6));
      p.position.set(leaf.x+reach*sin(a)+.34*t+.22*sin(wave),
        leaf.y-t*(.86+.24*t)+.115*sin(wave*1.5),leaf.z+reach*cos(a)+.25*cos(wave));
      p.rotation.set(.74*sin(wave),a+2.1*t,.94*cos(wave*1.5));
      p.scale.setScalar((.18+.065*sin(a*3))*smoothstep(t,0,.084)*(1-smoothstep(t,leaf.life-.53,leaf.life)));
      p.updateMatrix();
      m.setMatrixAt(m.count++,p.matrix);
    }
    m.visible=m.count>0;
    if(m.visible) m.instanceMatrix.needsUpdate=true;
    return burst;
  }
}
