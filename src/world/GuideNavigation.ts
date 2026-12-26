import { RouteFrontier } from './RouteFrontier';
import { Vector3 as V } from 'three';
import type { PigmentId, Sites } from '../gameplay/Pigments';
import { SolidField, worldEdge } from './SolidField';
import { bridge, brookZ, woodlandTrailZ, terraceZ, terracePitch } from './Vegetation';

export type GuideGoal = PigmentId;
type Height = (x:number,z:number)=>number;
type SearchNode = { p:V; g:number; f:number; previous?:SearchNode };
const grid=.75, radius=.32+.15, hover=1.84;
const {abs,min,max,ceil,floor,hypot}=Math;
const horizontal=(a:V,b:V)=>hypot(a.x-b.x,a.z-b.z);
const onDeck=(p:V)=>abs(p.x-bridge.x)<=bridge.halfWidth && abs(p.z-bridge.z)<=bridge.halfLength;

export class GuideNavigation {
  private readonly nodes=new Map<string,V>();
  private readonly links=new Map<string,string[]>();
  private readonly elevations=new Map<number,number>();
  private readonly foot=new V();

  constructor(private solids:SolidField, private terrain:Height, private ground:Height,
    viewpoint:V, terraceY:number, sites:Sites) {
    // Only the middle of the bridge belongs to the upper layer. Both
    // abutments are flush with the terrain, so A* can enter from either bank.
    const lane: [string,number,number,number?][]=[
      ['viewpoint',viewpoint.x,viewpoint.z],['hill',.3,57],['path',-.6,49],
      ['bend',-3.2,41],['fork',-2.3,33],['bank',.6,25],
      ['south',bridge.x,18.5],['deck',bridge.x,12],['north',bridge.x,5.5],
      ['street',.85,-1],['square',1.4,-8],['alley',1.6,-15.9],
      ['east',8.6,-16.5],['turn',17.8,-16.7],['foot',17.8,-22],
      ['ramp',12.6,-22],['crest',7.48,-22],['lift',7.48,-22,terraceY+.66-hover],
      ['terrace',6.52,-22,terraceY],
    ];
    const branch=(from:string|undefined,sites:typeof lane)=>{
      for(const [id,x,z,y] of sites) {
        this.nodes.set(id,new V(x,(y??ground(x,z))+hover,z));
        this.links.set(id,from ? [from] : []);
        if(from) this.links.get(from)!.push(id);
        from=id;
      }
    };
    branch(undefined,lane);
    // Follow the water from the west arch, then turn up the orchard ford.
    branch('north',[['shore',-5,8],['brook',-7,brookZ(-7)],['reeds',-21,brookZ(-21)],
      ['willow',-35,brookZ(-35)],['bridge',sites.bridge.x,sites.bridge.z,sites.bridge.y]]);
    branch('fork',[['field',22,31],['orchard',46,terraceZ(46)+2.5*terracePitch],
      ['furrow',64,terraceZ(64)+3.42*terracePitch],['wheat',sites.wheat.x,sites.wheat.z,sites.wheat.y]]);
    branch('turn',[['church',20,-28],['wood',18,-41],['wall',20,woodlandTrailZ(20)],
      ['tower',sites.tower.x,sites.tower.z,sites.tower.y]]);
  }

  // The rendered ground is a mesh with 0.5 m spacing. Bound every triangle
  // touched by the swept volume by the maximum of its vertex heights.
  clear(a:V,b:V) {
    if(!Number.isFinite(a.x+a.y+a.z+b.x+b.y+b.z) ||
      max(abs(a.x),abs(a.z),abs(b.x),abs(b.z))>worldEdge || !this.solids.sweepClear(a,b,radius)) return false;
    const n=max(1,ceil(a.distanceTo(b)/.4));
    let x=a.x,y=a.y,z=a.z;
    for(let i=1;i<=n;i++) {
      const u=a.x+(b.x-a.x)*i/n, v=a.z+(b.z-a.z)*i/n, h=a.y+(b.y-a.y)*i/n;
      const low=min(y,h)-radius;
      for(let j=floor((min(x,u)-radius)*2);j<=ceil((max(x,u)+radius)*2);j++)
        for(let k=floor((min(z,v)-radius)*2);k<=ceil((max(z,v)+radius)*2);k++) {
          const key=j+1024*k;
          let top=this.elevations.get(key);
          if(top===undefined) {
            top=this.terrain(j*.5,k*.5);
            this.elevations.set(key,top);
          }
          if(top>=low) return false;
        }
      x=u; y=h; z=v;
    }
    return true;
  }

  // Additional radius available to the coat at a route sample. Resolve on
  // the foot plane, ignoring contact with the supporting ground itself.
  margin(p:V) {
    const q=this.foot;
    for(const extra of [1.45,.82,.44,.21,.08]) {
      q.copy(p).y-=hover;
      if(this.solids.resolve(q,.56+extra) && hypot(q.x-p.x,q.z-p.z)<.001) return extra;
    }
    return 0;
  }

  flightMargin(p:V) {
    return this.solids.flightMargin(p,p.y-hover);
  }

  private floorPoint(x:number,z:number) {
    return new V(x,this.terrain(x,z)+hover,z);
  }

  canHover(p:V) {
    const support=this.solids.support(p.x,p.z,p.y-1.3,this.terrain(p.x,p.z));
    return abs(p.y-support-hover)<.2;
  }

  // A second probe keeps walking routes on the player's side of low walls.
  walkable(a:V,b:V,visitor=false) {
    if(!this.clear(a,b)) return false;
    // A tiny spirit fits between the church stool and the lamp. The coat
    // does not. On old-object routes check the actual walker at each step.
    if(visitor) {
      const n=Math.max(1,ceil(horizontal(a,b)/.34));
      for(let i=1;i<=n;i++) {
        const q=this.foot.lerpVectors(a,b,i/n);
        q.y-=hover;
        const x=q.x,z=q.z;
        if(!this.solids.resolve(q,.56) || hypot(q.x-x,q.z-z)>.001) return false;
      }
    }
    return this.solids.sweepClear(new V(a.x,a.y-1.08,a.z),new V(b.x,b.y-1.08,b.z),.38);
  }

  // Drape each chord over its own layer. Never round corners after validation.
  private line(a:V,b:V,deck=false,visitor=false) {
    const n=max(1,ceil(horizontal(a,b)/.5)), path:V[]=[];
    let last=a;
    for(let i=1;i<=n;i++) {
      const p=new V().lerpVectors(a,b,i/n);
      if(i<n) p.y=(deck ? this.ground : this.terrain)(p.x,p.z)+hover;
      if(!(deck ? this.clear(last,p) : this.walkable(last,p,visitor))) return null;
      path.push(p);
      last=p;
    }
    return path;
  }

  private connect(a:V,b:V,spacing=grid,visitor=false):V[]|null {
    const direct=this.line(a,b,false,visitor);
    if(direct) return direct;
    const open=new RouteFrontier<SearchNode>(), best=new Map<number,number>(),closed=new Set<number>();
    const start={p:a,g:0,f:a.distanceTo(b)};
    open.push(start);
    const key=(x:number,z:number)=>Math.round((x-a.x)/spacing)+2048*Math.round((z-a.z)/spacing);
    best.set(0,0);
    while(open.nodes.length && best.size<12000) {
      const node=open.pop(), p=node.p;
      const current=key(p.x,p.z);
      if(closed.has(current)) continue;
      closed.add(current);
      if(horizontal(p,b)<1.6) {
        const end=this.line(p,b,false,visitor);
        if(end) {
          const path:V[]=[];
          for(let at=node;at.previous;at=at.previous) path.push(at.p);
          return path.reverse().concat(end);
        }
      }
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) {
        if(!x && !z) continue;
        const u=p.x+x*spacing,v=p.z+z*spacing,index=key(u,v);
        const known=best.get(index)??Infinity;
        if(closed.has(index) || node.g+spacing>=known) continue;
        const q=this.floorPoint(u,v);
        let g=node.g+p.distanceTo(q);
        if(visitor && g<known) {
          const prev=node.previous?.p;
          const turn=prev?1-((p.x-prev.x)*x+(p.z-prev.z)*z)/(max(.001,horizontal(prev,p))*hypot(x,z)):0;
          g+=.49*turn+.092*spacing/(.19+this.margin(q));
        }
        if(g>=known || !this.walkable(p,q,visitor)) continue;
        best.set(index,g);
        open.push({p:q,g,f:g+1.22*q.distanceTo(b),previous:node});
      }
    }
    // A rotated courtyard gate can fall between all eight grid neighbours.
    // Refine only when the initial component is tiny, never relax the sweep.
    return spacing===grid && best.size<96 ? this.connect(a,b,grid/2,visitor) : null;
  }

  // Start beside the scroll. A tight arcade or a wall at the player's shoulder
  // can force a small lateral offset, but never spawn on the far side of a wall.
  beside(player:V,right:V) {
    const origin=player.clone();
    origin.y+=1.52;
    for(const r of [.62,0,1.1,1.65,2.2]) for(let i=0;i<(r ? 12 : 1);i++) {
      const angle=Math.atan2(right.z,right.x)+i*Math.PI/6;
      const x=player.x+r*Math.cos(angle), z=player.z+r*Math.sin(angle);
      const y=this.solids.support(x,z,player.y+.25,this.terrain(x,z));
      const p=new V(x,max(player.y,y)+hover,z);
      if(this.walkable(p,p,true) && this.solids.sweepClear(origin,p,.08)) return p;
    }
    return null;
  }

  // Leave a roof by tracing its slope to a clear eave, then descend outside
  // the footprint. The reverse connector is used when recalling to a roof.
  private exit(p:V,toward:V,offset=0):V[]|null {
    const base=this.floorPoint(p.x,p.z);
    if(p.y-base.y<.42 && this.clear(p,base)) return [base];
    const terrace=this.nodes.get('terrace')!, lift=this.nodes.get('lift')!,crest=this.nodes.get('crest')!;
    if(horizontal(p,terrace)<2 && p.y>=crest.y-.2 && this.clear(p,lift) && this.clear(lift,crest))
      return [lift,crest];
    if(onDeck(p) && p.y>=this.ground(p.x,p.z)+1.4) {
      const mid=new V(bridge.x,this.ground(bridge.x,p.z)+hover,p.z);
      const bank=this.nodes.get(toward.z<bridge.z ? 'north' : 'south')!;
      const path=this.line(mid,bank,true);
      if(path && this.clear(p,mid)) return [mid,...path];
    }
    for(let i=0;i<24;i++) {
      const angle=offset+Math.atan2(toward.z-p.z,toward.x-p.x)+Math.ceil(i/2)*(i%2 ? 1 : -1)*Math.PI/12;
      const path:V[]=[];
      let prev=p;
      for(let j=1;j<=20;j++) {
        const x=p.x+.45*j*Math.cos(angle), z=p.z+.45*j*Math.sin(angle);
        const low=this.floorPoint(x,z);
        const support=this.solids.support(x,z,prev.y-hover+.45,low.y-hover);
        const next=new V(x,max(prev.y-.44,support+hover),z);
        if(!this.clear(prev,next)) break;
        path.push(next);
        if(this.walkable(low,low) && this.clear(next,low)) {
          // Start the descent as soon as the eave allows. Keep a vertical
          // final leg only where a diagonal would clip the wall below.
          for(let j=1;j<=4;j++) {
            const edge=next.clone().lerp(low,1-j*.2);
            if(this.clear(prev,edge)) { path[path.length-1]=edge;break; }
          }
          return [...path,low];
        }
        prev=next;
      }
    }
    return null;
  }

  private passable(from:V,path:V[]) {
    return path.every((p,i)=>this.walkable(i?path[i-1]:from,p,true));
  }

  recall(from:V,to:V,visitor=false):V[]|null {
    if(from.distanceTo(to)<1.5 && (visitor?this.walkable(from,to,true):this.clear(from,to))) return [to];
    if(onDeck(from) && onDeck(to) && from.y>this.ground(from.x,from.z)+1.4 &&
      to.y>this.ground(to.x,to.z)+1.4) {
      const onBridge=this.line(from,to,true);
      if(onBridge && (!visitor || this.passable(from,onBridge))) return onBridge;
    }
    for(const offset of [0,Math.PI]) {
      const a=this.exit(from,to,offset),b=this.exit(to,from,offset);
      if(!a || !b) return null;
      const start=a.at(-1)!,end=b.at(-1)!;
      // Search outwards from a confined destination. A search in the
      // opposite direction floods the whole square outside the church.
      const reverse=visitor && this.margin(end)<this.margin(start);
      const middle=reverse ? this.connect(end,start,grid,true) : this.connect(start,end,grid,visitor);
      if(middle) {
        if(reverse) { middle.pop();middle.reverse();middle.push(end); }
        const route=[...a,...middle,...b.reverse(),to];
        if(!visitor || this.passable(from,route)) return route;
      }
      if(a.length===1 && b.length===1) break;
    }
    return null;
  }

  // Simplification is conservative on slopes. The destination of every
  // accepted chord and every sample of a fillet must still fit the coat.
  private polish(start:V,raw:V[]) {
    const points=[start,...raw.filter((p,i)=>p.distanceTo(i?raw[i-1]:start)>.0001)];
    if(points.length<2) return raw;
    const anchors=[start];
    for(let i=0;i<points.length-1;) {
      let j=min(points.length-1,i+24);
      const a=points[i];
      while(j>i+1) {
        const b=points[j];
        // Prefer an open sightline over a tangent grazing the jamb.
        const mid=new V().lerpVectors(a,b,.5);
        if(this.margin(mid)>.08 && this.line(a,b,false,true)) break;
        j--;
      }
      anchors.push(points[j]);
      i=j;
    }
    const path:V[]=[];
    let tail=start;
    const chord=(b:V)=>{
      const segment=this.line(tail,b,false,true);
      if(!segment) return false;
      path.push(...segment);tail=b;
      return true;
    };
    for(let i=1;i<anchors.length-1;i++) {
      const a=anchors[i-1],b=anchors[i],c=anchors[i+1];
      let radius=min(3.6,.46*horizontal(a,b),.46*horizontal(b,c));
      let rounded=false;
      for(;radius>.055;radius*=.5) {
        const left=b.clone().lerp(a,radius/horizontal(a,b)),right=b.clone().lerp(c,radius/horizontal(b,c));
        const arc:V[]=[];
        const n=max(8,ceil(2*radius/.15));
        for(let j=0;j<=n;j++) {
          const t=j/n;
          const v=left.clone().lerp(b,t).lerp(b.clone().lerp(right,t),t);
          const p=this.floorPoint(v.x,v.z);
          if(j && !this.walkable(arc[j-1],p,true)) break;
          arc.push(p);
        }
        if(arc.length===n+1 && this.line(arc[n],c,false,true) && chord(arc[0])) {
          path.push(...arc.slice(1));tail=arc[n];rounded=true;break;
        }
      }
      if(!rounded && !chord(b)) return raw;
    }
    if(!chord(anchors.at(-1)!)) return raw;
    // Roll a smooth upper envelope over the next ridge. Limit the lift
    // under arches and recheck both neighbouring edges before accepting.
    const original=path.map(p=>p.y);
    for(let i=1;i<path.length-1;i++) {
      const p=path[i].clone();
      for(let j=max(0,i-10);j<=min(path.length-1,i+10);j++) {
        const d=horizontal(p,path[j]);
        p.y=max(p.y,original[j]-.22*d*d);
      }
      if(this.walkable(path[i-1],p,true) && this.walkable(p,path[i+1],true)) path[i]=p;
    }
    // Small step discontinuities also occur inside a chord at terrace
    // seams. Subdivide only the remaining kinks, keeping the exact ends
    // and never accepting an unverified shortcut between adjacent fillets.
    let samples=[start,...path];
    for(let pass=0;pass<4;pass++) {
      const next=[start];
      for(let i=1;i<samples.length-1;i++) {
        const a=samples[i-1],b=samples[i],c=samples[i+1];
        const last=next[next.length-1];
        if(b.clone().sub(a).angleTo(c.clone().sub(b))>.108) {
          const l=b.clone().lerp(a,.29),r=b.clone().lerp(c,.29);
          if(this.walkable(last,l,true) && this.walkable(l,r,true) && this.walkable(r,c,true)) {
            next.push(l,r);
            continue;
          }
        }
        next.push(b);
      }
      next.push(samples.at(-1)!);
      if(next.length===samples.length) break;
      samples=next;
    }
    return samples.slice(1);
  }

  route(from:V,goal:GuideGoal|V,offset=0):V[]|null {
    // Old objects stand on the walking surface. Use the same roof exits,
    // swept clearances and terrain graph as a recall, without a pigment id.
    if(goal instanceof V) {
      const to=new V(goal.x,goal.y+hover,goal.z);
      const path=this.recall(from,to,true);
      if(!path) return null;
      const smooth=this.polish(from,path);
      return this.passable(from,smooth) ? smooth : path;
    }
    const target=this.nodes.get(goal)!;
    if(from.distanceTo(target)<1.6 && this.clear(from,target)) return [target];
    const path=this.exit(from,target,offset);
    if(!path) return null;
    const start=path.at(-1)!;
    // Root the tree at the requested landmark. Join at the nearest reachable
    // junction, reserving the upper terrace for the jump from the east ramp.
    const parent=new Map<string,string>(),queue:string[]=[goal];
    for(const id of queue) for(const next of this.links.get(id)!) {
      if(next===goal || parent.has(next)) continue;
      parent.set(next,id);
      queue.push(next);
    }
    const onRamp=abs(start.z+22)<1.65 && start.x>=7 && start.x<=18;
    const distance=(id:string)=>this.nodes.get(id)!.distanceTo(start);
    const choices=queue.filter(id=>!['deck','terrace','lift'].includes(id) &&
      (onRamp || !['ramp','crest'].includes(id))).sort((a,b)=>distance(a)-distance(b));
    for(let join of choices.slice(0,5)) {
      const next=parent.get(join);
      if(next && !['deck','lift','terrace'].includes(next) && distance(next)<this.nodes.get(join)!.distanceTo(this.nodes.get(next)!))
        join=next;
      const entry=this.connect(start,this.nodes.get(join)!);
      if(!entry) continue;
      const result=path.concat(entry);
      while(join!==goal) {
        const next=parent.get(join)!;
        const a=this.nodes.get(join)!,b=this.nodes.get(next)!;
        const leg=join==='deck'||next==='deck' ? this.line(a,b,true) :
          join==='lift'||next==='lift' ? (this.clear(a,b) ? [b] : null) : this.connect(a,b);
        if(!leg) return null;
        result.push(...leg);
        join=next;
      }
      return result;
    }
    // Another eave may lead to the lane when the first drops into a closed yard.
    if(!offset && path.length>1) return this.route(from,goal,Math.PI);
    return null;
  }
}
