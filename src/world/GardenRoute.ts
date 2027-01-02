import { RouteFrontier } from './RouteFrontier';
import { Vector3 as V } from 'three';
import { arch } from '../gameplay/MonetCG';
import type { PigmentId } from '../gameplay/Pigments';
import { isMemoryId,type MemoryId } from '../types/manifest';
import { crossings,ground,tea } from './GardenTerrain';
import type { MonetWorld } from './MonetWorld';
import { worldEdge } from './SolidField';

const {abs,hypot,round,ceil,max,min}=Math;
const step=.75,half=worldEdge/step,width=2*half+1;
const cell=(x:number,z:number)=>round(x/step)+half+width*(round(z/step)+half);
const gap=(a:V,b:V)=>hypot(a.x-b.x,a.z-b.z);
// A point is a visit-local destination, never an id in the journey save.
export type GardenGoal=PigmentId|MemoryId|V;
const bridges=[{x:0,z:0,half:8.5},...crossings];

// A ground graph is shared by every recall. Rails and short spans are
// closed to cross traffic. Their centre lines are separate upper layers.
export class GardenRoute {
  private mask=new Uint8Array(width*width);
  private parent=new Int32Array(width*width);
  private cost=new Float64Array(width*width);
  private path:V[]=[];
  private index=0;
  private last=new V();
  constructor(private world:MonetWorld) {}
  prepare() {
    const block=(x:number,z:number,w:number,d:number,r:number)=>{
      for(let i=max(-half,Math.floor((x-w-1.5)/step));i<=min(half,ceil((x+w+1.5)/step));i++)
        for(let j=max(-half,Math.floor((z-d-1.5)/step));j<=min(half,ceil((z+d+1.5)/step));j++) {
          const dx=abs(i*step-x),dz=abs(j*step-z);
          if(r ? dx*dx+dz*dz<(r+1.28)**2 : dx<w+1.14 && dz<d+1.14)
            this.mask[i+half+width*(j+half)]=1;
        }
    };
    this.world.solids.visitFootprints(block);
    for(const b of bridges) block(b.x,b.z,b.half,1.41,0);
  }
  private point(i:number) {return new V((i%width-half)*step,0,(Math.floor(i/width)-half)*step);}
  private nearest(p:V) {
    const index=cell(p.x,p.z);
    if(!this.mask[index]) return index;
    let best=index,d=Infinity;
    for(let k=1;k<=20;k++) {
      for(let i=-k;i<=k;i++) for(let j=-k;j<=k;j++) {
        if(abs(i)!==k && abs(j)!==k) continue;
        const q=index+i+width*j;
        if(this.mask[q]!==0) continue;
        const distance=gap(this.point(q),p);
        if(distance<d) { d=distance;best=q; }
      }
      if(d<k*step) break;
    }
    return best;
  }
  clear(a:V,b:V) {
    const steps=ceil(gap(a,b)/.31);
    for(let j=1;j<steps;j++) {
      if(this.mask[cell(a.x+(b.x-a.x)*j/steps,a.z+(b.z-a.z)*j/steps)]) return false;
    }
    return true;
  }
  private connect(p:V,dest:V) {
    const from=this.nearest(p),end=this.nearest(dest),prev=this.parent,mask=this.mask,cost=this.cost;
    const open=new RouteFrontier<{i:number;g:number;f:number}>();
    prev.fill(-1);
    cost.fill(Infinity);
    prev[from]=from;
    cost[from]=0;
    open.push({i:from,g:0,f:0});
    const ex=end%width,ez=Math.floor(end/width);
    while(open.nodes.length) {
      const {i,g}=open.pop();
      if(i===end) break;
      if(g>cost[i]) continue;
      const x=i%width,z=Math.floor(i/width);
      for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++) {
        if((!dx&&!dz) || x+dx<0 || x+dx>=width || z+dz<0 || z+dz>=width) continue;
        const k=i+dx+width*dz;
        // Do not pass diagonally between the inflated corners of two trunks.
        if(mask[k] || mask[i+dx] || mask[i+width*dz]) continue;
        const turn=prev[i]!==i && k-i!==i-prev[i] ? .28 : 0;
        const edge=(mask[k-1] || mask[k+1] || mask[k-width] || mask[k+width]) ? .21 : 0;
        const next=g+(dx && dz ? Math.SQRT2 : 1)+turn+edge;
        if(next>=cost[k]) continue;
        cost[k]=next;
        prev[k]=i;
        open.push({i:k,g:next,f:next+hypot(x+dx-ex,z+dz-ez)});
      }
    }
    if(prev[end]<0) return false;
    const route:V[]=[dest.clone()];
    for(let k=end;k!==from;k=prev[k]) route.push(this.point(k));
    if(this.mask[cell(p.x,p.z)]) route.push(this.point(from));
    let start=p;
    for(let i=route.length-1;i>=0;) {
      let j=i;
      while(j>0 && this.clear(start,route[j-1])) j--;
      this.path.push(start=route[j]);
      i=j-1;
    }
    return true;
  }
  private destination(goal:GardenGoal) {
    if(goal instanceof V) return goal;
    if(!isMemoryId(goal)) return this.world.pigments.sites[goal];
    const target=this.world.memories.target(goal).clone();
    if(goal==='windmill') target.z=0;
    if(goal==='letter' || goal==='paper_house') target.z+=1.36;
    if(goal==='cobalt') target.copy(this.world.boat.position);
    return target;
  }
  private start=new V();
  get bend() { return this.index<this.path.length-1 ? this.path[this.index] : undefined; }
  clearPath() { this.index=this.path.length=0; }
  plan(pos:V,goal:GardenGoal) {
    this.start.copy(pos);
    this.index=this.path.length=0;
    this.last.copy(pos);
    const dest=this.destination(goal);
    let p=pos;
    for(const b of bridges) {
      if(abs(pos.x-b.x)>b.half+.35 || abs(pos.z-b.z)>1.48) continue;
      if(b.z===0 && pos.y<arch(pos.x)-.22) {
        this.path.push(p=new V(0,0,pos.z<0?-3.3:3.3));
      } else if((goal==='bridge'||goal==='windmill') && !b.z) {
        this.path.push(dest.clone());return;
      } else {
        this.path.push(p=new V(b.x+(dest.x<b.x?-1:1)*(b.half+2),0,b.z));
      }
      break;
    }
    // The pergola pillars are closer together than two inflated grid
    // cells. Cross its south opening precisely along the central aisle.
    const porch=new V(tea.x,0,tea.z+4.8);
    if(hypot(pos.x-tea.x,pos.z-tea.z)<3.38) {
      if(goal==='paper_house') {this.path.push(dest);return;}
      const side=pos.z<tea.z?-1:1;
      this.path.push(new V(tea.x,0,tea.z+side*1.55));
      this.path.push(p=new V(tea.x,0,tea.z+side*4.8));
    }
    if(goal==='paper_house') {
      if(this.connect(p,porch)) this.path.push(dest);
    } else if(goal==='bridge' || goal==='windmill') {
      const bank=new V(p.x<0?-10.5:10.5,0,0);
      if(this.connect(p,bank)) this.path.push(dest.clone());
    } else this.connect(p,dest);
  }
  lead(p:V,goal:GardenGoal,out:V) {
    const to=this.path[this.index],from=this.index?this.path[this.index-1]:this.start;
    // A walker can turn away or glide past a bend while Q is active.
    // Rejoin from the current bank instead of steering back through a trunk.
    let deviation=Infinity;
    if(to) {
      const x=to.x-from.x,z=to.z-from.z;
      const t=max(0,min(1,((p.x-from.x)*x+(p.z-from.z)*z)/max(.01,x*x+z*z)));
      deviation=hypot(p.x-from.x-t*x,p.z-from.z-t*z);
    }
    if(deviation>3.5 || gap(p,this.last)>9) this.plan(p,goal);
    this.last.copy(p);
    while(this.index<this.path.length-1) {
      const at=this.path[this.index],after=this.path[this.index+1];
      const beyond=(p.x-at.x)*(after.x-at.x)+(p.z-at.z)*(after.z-at.z)>0;
      if(gap(p,at)>1.12 && !(beyond && gap(p,at)<2.4 && this.clear(p,after))) break;
      this.index++;
    }
    const aim=this.path[this.index];
    if(!aim) return out.copy(p);
    const distance=gap(p,aim);
    out.copy(p).lerp(aim,min(1,5.4/max(.01,distance)));
    // Let the insect round the bend before the walker reaches it. Only
    // borrow a short piece of the next edge so the chord stays in the
    // inflated clearance of a tree, bridge abutment or pergola pillar.
    const next=this.path[this.index+1];
    if(next && distance<4.6) {
      const f=(4.6-distance)/4.6;
      const reach=2.45*f*f*(3-2*f);
      const corner=out.clone();
      let fraction=min(1,reach/max(.01,gap(aim,next)));
      for(let i=0;i<5;i++,fraction*=.5) {
        out.lerpVectors(corner,next,fraction);
        if(this.clear(p,out)) break;
        out.copy(corner);
      }
    }
    const under=abs(out.z)<1.48 && abs(out.x)<8.5 && abs(p.z)<1.48 && p.y<arch(p.x)-.22;
    out.y=under ? ground(out.x,out.z) : this.world.getGroundHeight(out.x,out.z);
    return out;
  }
}
