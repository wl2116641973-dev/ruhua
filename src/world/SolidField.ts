import * as THREE from 'three';

const { abs, hypot, min, max } = Math;
const { clamp } = THREE.MathUtils;
type Solid = {
  x:number; z:number; low:number; high:number;
  w:number; d:number; c:number; s:number; radius:number; rise:number;
  topSlope:number; baseSlope:number; walkable:boolean; trunk?:boolean; saltbox?:boolean;
};

export const worldEdge=120;
const cell=8;
const key=(x:number,z:number)=>Math.floor(x/cell)+128*Math.floor(z/cell);
const empty:Solid[]=[];
const localZ=(b:Solid,x:number,z:number)=>clamp((x-b.x)*b.s+(z-b.z)*b.c,-b.d,b.d);
const topAt=(b:Solid,x:number,z:number)=>b.high+(b.topSlope ? b.topSlope*localZ(b,x,z) : 0);
const baseAt=(b:Solid,x:number,z:number)=>b.low+(b.baseSlope ? b.baseSlope*localZ(b,x,z) : 0);
const boot=.135;
const seam=1e-5;
const stepUp=(b:Solid)=>b.rise ? .22 : b.walkable ? .18 : .001;

// Normalized local Z runs from -1 to 1. A saltbox has a higher rear
// eave and a ridge displaced 30% of the half-depth towards it.
export function roofProfile(z:number,saltbox=false) {
  return saltbox ? max(0,1-max((z+.3)/1.3,-(z+.3)*.74/.7)) : max(0,1-abs(z));
}

// A roof is a prism with the ridge along local X. Walls, roofs and circular
// trunks share the same vertical interval for walking and camera queries.
export class SolidField {
  private readonly sweepDir = new THREE.Vector3();
  private readonly sweepStart = new THREE.Vector3();
  private readonly items: Solid[] = [];
  private readonly details:Solid[]=[];
  private readonly cells = new Map<number,Solid[]>();

  private insert(b:Solid) {
    this.items.push(b);
    // The 1 m apron exceeds the largest querying capsule. Even on cell
    // boundaries the walker, cat and eleven scarf links each need one lookup.
    const w=abs(b.c)*b.w+abs(b.s)*b.d+1, d=abs(b.s)*b.w+abs(b.c)*b.d+1;
    for(let i=Math.floor((b.x-w)/cell);i<=Math.floor((b.x+w)/cell);i++) {
      for(let j=Math.floor((b.z-d)/cell);j<=Math.floor((b.z+d)/cell);j++) {
        const index=i+j*128;
        let list=this.cells.get(index);
        if(!list) this.cells.set(index,list=[]);
        list.push(b);
      }
    }
  }

  box(x:number,z:number,low:number,high:number,width:number,depth:number,yaw=0,rise=0,walkable=false,saltbox=false) {
    this.insert({x,z,low,high,w:width/2,d:depth/2,c:Math.cos(yaw),s:Math.sin(yaw),radius:0,rise,saltbox,
      topSlope:0,baseSlope:0,walkable});
  }

  cylinder(x:number,z:number,low:number,high:number,radius:number,walkable=false) {
    this.insert({x,z,low,high,w:radius,d:radius,c:1,s:0,radius,rise:0,topSlope:0,baseSlope:0,walkable});
  }

  trunk(x:number,z:number,low:number,high:number,radius:number) {
    this.insert({x,z,low,high,w:radius,d:radius,c:1,s:0,radius,rise:0,
      topSlope:0,baseSlope:0,walkable:false,trunk:true});
  }

  // The arch soffit and deck have different gradients. Keep both planes,
  // using the very same cross sections as the masonry mesh.
  span(x:number,z0:number,z1:number,width:number,lo0:number,lo1:number,hi0:number,hi1:number) {
    const depth=z1-z0;
    this.insert({x,z:(z0+z1)*.5,w:width*.5,d:depth*.5,c:1,s:0,radius:0,rise:0,
      low:(lo0+lo1)*.5,high:(hi0+hi1)*.5,baseSlope:(lo1-lo0)/depth,topSlope:(hi1-hi0)/depth,
      walkable:true});
  }

  // Free cloth also touches caps and rails too small for a walking
  // surface. Keep them out of player navigation, camera and guide sweeps.
  clothBox(x:number,z:number,low:number,high:number,w:number,d:number,yaw=0,rise=0) {
    this.details.push({x,z,low,high,w:w/2,d:d/2,c:Math.cos(yaw),s:Math.sin(yaw),
      radius:0,rise,topSlope:0,baseSlope:0,walkable:true});
  }

  // Read-only footprints for the garden's walking guide. Cloth-only details
  // and small walkable steps must not cut holes into the route map.
  visitFootprints(visit:(x:number,z:number,w:number,d:number,radius:number)=>void) {
    for(const b of this.items) {
      if(!b.walkable) visit(b.x,b.z,abs(b.c)*b.w+abs(b.s)*b.d,abs(b.s)*b.w+abs(b.c)*b.d,b.radius);
    }
  }

  // Gather once per pose, not once per vertex. The complete spread is
  // just over two metres from the spine. Clip in the horizontal plane
  // against tall obstacles, and drape over supporting surfaces.
  gatherCloth(o:THREE.Vector3,reach:number,out:Solid[],margin=0) {
    out.length=0;
    const gather=(b:Solid)=>{
      if(b.high+b.rise+abs(b.topSlope)*b.d<o.y-.25-margin || b.low-abs(b.baseSlope)*b.d>o.y+2.2+margin) return;
      const x=o.x-b.x,z=o.z-b.z;
      if(abs(x*b.c-z*b.s)<b.w+reach && abs(x*b.s+z*b.c)<b.d+reach) out.push(b);
    };
    if(reach<=1) (this.cells.get(key(o.x,o.z)) ?? empty).forEach(gather);
    else this.items.forEach(gather);
    this.details.forEach(gather);
  }

  // Include non-walkable walls, towers, roof ridges and trunk caps.
  roofHeight(x:number,z:number,pad=.28) {
    let top=-Infinity;
    for(const b of this.cells.get(key(x,z))??empty) {
      const dx=x-b.x,dz=z-b.z;
      if(b.radius ? dx*dx+dz*dz>(b.radius+pad)**2 :
        abs(dx*b.c-dz*b.s)>b.w+pad || abs(dx*b.s+dz*b.c)>b.d+pad) continue;
      top=max(top,topAt(b,x,z)+b.rise+abs(b.topSlope)*pad);
    }
    return top;
  }

  support(x:number,z:number,feetY:number,ground:number) {
    for(const b of this.cells.get(key(x,z)) ?? empty) {
      if(!b.walkable && !b.rise) continue;
      const dx=x-b.x,dz=z-b.z;
      const zLocal=dx*b.s+dz*b.c, v=abs(zLocal);
      // Only the actual footprint can carry weight. The body's horizontal
      // collision radius must not extend a roof or bridge into empty air.
      if(b.radius ? dx*dx+dz*dz>(b.radius+seam)**2 :
        (abs(dx*b.c-dz*b.s)>b.w+seam || v>b.d+seam)) continue;
      const y=b.rise ? b.high+b.rise*roofProfile(zLocal/b.d,b.saltbox) : topAt(b,x,z);
      if(feetY>=y-stepUp(b)) ground=max(ground,y);
    }
    return ground;
  }

  // Continuous space around a guide and the coat below it. The walking
  // resolver tapers its radius at ankle height, so it cannot measure this
  // clearance (a kerb can alternate between full and zero displacement).
  flightMargin(p:THREE.Vector3,feet:number) {
    let reach=2.01;
    const r=reach-1; // cells already include a one-metre apron
    for(let i=Math.floor((p.x-r)/cell);i<=Math.floor((p.x+r)/cell);i++)
      for(let j=Math.floor((p.z-r)/cell);j<=Math.floor((p.z+r)/cell);j++)
        for(const b of this.cells.get(i+j*128)??empty) {
          const top=topAt(b,p.x,p.z)+b.rise;
          if(top<=feet-(b.walkable?-.18:.24) || baseAt(b,p.x,p.z)>p.y+.56) continue;
          const x=p.x-b.x,z=p.z-b.z;
          if(abs(x)>b.w+b.d+reach || abs(z)>b.w+b.d+reach) continue;
          const d=b.radius ? hypot(x,z)-b.radius :
            hypot(max(0,abs(x*b.c-z*b.s)-b.w),max(0,abs(x*b.s+z*b.c)-b.d));
          reach=min(reach,d);
          if(reach<=.56) return 0;
        }
    return reach-.56;
  }

  ceiling(p:THREE.Vector3,radius:number,height:number) {
    let ceiling=Infinity;
    for (const b of this.cells.get(key(p.x,p.z)) ?? empty) {
      const base=baseAt(b,p.x,p.z);
      if (base<p.y+height-.001 || base>=ceiling) continue;
      const dx=p.x-b.x, dz=p.z-b.z;
      if (abs(dx)>b.w+b.d+radius || abs(dz)>b.w+b.d+radius) continue;
      const u=max(0,abs(dx*b.c-dz*b.s)-b.w);
      const v=max(0,abs(dx*b.s+dz*b.c)-b.d);
      const dist=b.radius ? hypot(dx,dz)-b.radius : hypot(u,v);
      if (dist<radius-.00001) ceiling=base;
    }
    return ceiling;
  }

  resolve(p:THREE.Vector3, bodyRadius:number, height=1.83) {
    // Recheck neighboring walls at corners. Push along the contact normal only,
    // retaining the tangential part of a movement step.
    for (let pass=0;pass<40;pass++) {
      let moved=false;
      const startX=p.x,startZ=p.z;
      p.x=clamp(p.x,-worldEdge,worldEdge);
      p.z=clamp(p.z,-worldEdge,worldEdge);
      for (const b of this.cells.get(key(p.x,p.z)) ?? empty) {
        const dx=p.x-b.x, dz=p.z-b.z;
        if (abs(dx)>b.w+b.d+bodyRadius || abs(dz)>b.w+b.d+bodyRadius) continue;
        // Extend the top tangent under the capsule. Clamping it at the
        // next slab would turn an uphill join into an invisible kerb.
        const top=b.rise ? b.high+b.rise*roofProfile(clamp((dx*b.s+dz*b.c)/b.d,-1,1),b.saltbox) : b.high+b.topSlope*dz;
        const contact=top-(height>1.8 ? stepUp(b) : .001);
        if (p.y>=contact ||
            p.y+height<=baseAt(b,p.x,p.z)+.00001) continue;
        // A small cloth probe caught just below a sloping surface should
        // leave through the top, never travel the width of the whole prism.
        if(height<=.15 && (b.rise || b.walkable) && p.y>=baseAt(b,p.x,p.z) &&
          p.y>=top-(b.rise ? .65 : .32) &&
          (b.radius ? dx*dx+dz*dz<=b.radius*b.radius :
            abs(dx*b.c-dz*b.s)<=b.w && abs(dx*b.s+dz*b.c)<=b.d)) {
          p.y=top+.06;
          moved=true;
          continue;
        }
        // The boots are narrower than the cloak. Ease contact out to the
        // hem as the player steps down from the well rim or a balcony.
        const radius=height>1.8 ? min(bodyRadius,boot+(contact-p.y)*1.14) : bodyRadius;
        if (b.radius) {
          // Gradually slide even a centreline descent off the narrow tip.
          const taper=b.trunk ? min(1,(contact-p.y)/(1.35+b.radius)) : 1;
          const dist=hypot(dx,dz), reach=(b.radius+radius)*taper;
          if (dist>=reach-1e-6) continue;
          p.x+=dist ? dx*(reach/dist-1) : reach;
          if (dist) p.z+=dz*(reach/dist-1);
        } else {
          const u=dx*b.c-dz*b.s, v=dx*b.s+dz*b.c;
          if (abs(u)>=b.w+radius || abs(v)>=b.d+radius) continue;
          let du=u-clamp(u,-b.w,b.w), dv=v-clamp(v,-b.d,b.d);
          const dist=hypot(du,dv);
          if (dist>=radius-1e-6) continue;
          if (dist>1e-6) {
            du*=radius/dist-1;
            dv*=radius/dist-1;
          } else if (b.w-abs(u)<b.d-abs(v)) {
            du=(u>=0 ? 1 : -1)*(b.w+radius)-u;
          } else {
            dv=(v>=0 ? 1 : -1)*(b.d+radius)-v;
          }
          p.x+=du*b.c+dv*b.s;
          p.z+=-du*b.s+dv*b.c;
        }
        moved=true;
      }
      if (!moved) return true;
      // Opposing parallel faces can cancel each other exactly. A blocked
      // sweep then keeps the last valid contact instead of jittering.
      if(pass>1 && abs(p.x-startX)+abs(p.z-startZ)<1e-9) break;
    }
    p.x=clamp(p.x,-worldEdge,worldEdge);
    p.z=clamp(p.z,-worldEdge,worldEdge);
    return false;
  }

  // At a dead-on contact the residual has no tangential sign. Choose
  // the nearer end of a short face, but never steer along a long facade
  // when the player has intentionally stopped against its middle.
  cornerDirection(p:THREE.Vector3,tx:number,tz:number,r:number) {
    let nearest=.11,sign=0;
    for(const b of this.cells.get(key(p.x,p.z)) ?? empty) {
      if(p.y>=topAt(b,p.x,p.z)+b.rise-stepUp(b) || p.y+1.83<=b.low) continue;
      const x=p.x-b.x,z=p.z-b.z;
      const u=x*b.c-z*b.s,v=x*b.s+z*b.c;
      const gap=b.radius ? hypot(x,z)-b.radius-r :
        hypot(max(0,abs(u)-b.w),max(0,abs(v)-b.d))-r;
      if(gap>=nearest) continue;
      const across=abs(tx*b.c-tz*b.s)>abs(tx*b.s+tz*b.c);
      if(!b.radius && (across ? b.w-abs(u) : b.d-abs(v))>1.36) continue;
      nearest=gap;
      sign=x*tx+z*tz< -1e-5 ? -1 : 1;
    }
    return sign;
  }

  cameraLimit(origin:THREE.Vector3,dir:THREE.Vector3,length:number) {
    return this.clipSolids(this.items,origin,dir,length,.19,false,true);
  }

  // Clip the whole segment, including both end caps. Each subsegment and
  // its radius fit the midpoint cell's one-metre apron, even across seams.
  sweepClear(a:THREE.Vector3,b:THREE.Vector3,radius:number) {
    const dir=this.sweepDir.subVectors(b,a);
    const count=Math.max(1,Math.ceil(max(abs(dir.x),abs(dir.z))));
    dir.divideScalar(count);
    const start=this.sweepStart.copy(a);
    for(let i=0;i<count;i++) {
      const list=radius>.5 ? this.items :
        this.cells.get(key(start.x+dir.x*.5,start.z+dir.z*.5)) ?? empty;
      if(this.clipSolids(list,start,dir,1,radius,true)<=1) return false;
      start.add(dir);
    }
    return true;
  }

  private clipSolids(list:Solid[],origin:THREE.Vector3,dir:THREE.Vector3,length:number,pad:number,sweep=false,orbit=false) {
    let limit=length;
    for (const b of list) {
      // A lamp post or a narrow upright passing between eye and subject
      // must not retract the entire camera boom. Keep its solid for every
      // physical sweep, including throws, the guide and the traveller.
      if(orbit && (b.radius ? b.radius<=.36 : max(b.w,b.d)<.36)) continue;
      const dx=origin.x-b.x,dz=origin.z-b.z;
      if (abs(dx)>limit*abs(dir.x)+b.w+b.d+pad || abs(dz)>limit*abs(dir.z)+b.w+b.d+pad) continue;
      // Clip the boom against the expanded solid, including both sloped
      // planes of a gable. A near-parallel ray needs no reciprocal.
      let near=0,far=limit;
      function clip(a:number,speed:number) {
        if (speed>1e-8) far=min(far,-a/speed);
        else if (speed< -1e-8) near=max(near,-a/speed);
        else if (a>0) far=-1;
      }
      // Include the vertical cap and the change of height across its entire
      // horizontal radius, even at the end of a sloping bridge slice.
      const offset=(slope:number)=>sweep ? pad*(1+abs(slope)) : pad;
      clip(b.low-origin.y-offset(b.baseSlope)+b.baseSlope*dz,b.baseSlope*dir.z-dir.y);
      clip(origin.y-b.high-b.rise-offset(b.topSlope)-b.topSlope*dz,dir.y-b.topSlope*dir.z);
      if (near>far) continue;
      if (b.radius) {
        const a=dir.x*dir.x+dir.z*dir.z;
        const dot=dx*dir.x+dz*dir.z;
        const c=dx*dx+dz*dz-(b.radius+pad)**2;
        const disc=dot*dot-a*c;
        if (disc<0 || (a===0 && c>0)) continue;
        if (a>0) {
          near=max(near,(-dot-Math.sqrt(disc))/a);
          far=min(far,(-dot+Math.sqrt(disc))/a);
        }
      } else {
        const x=dx*b.c-dz*b.s, z=dx*b.s+dz*b.c;
        const vx=dir.x*b.c-dir.z*b.s, vz=dir.x*b.s+dir.z*b.c;
        clip(x-b.w-pad,vx);
        clip(-x-b.w-pad,-vx);
        clip(z-b.d-pad,vz);
        clip(-z-b.d-pad,-vz);
        if (b.rise) {
          const slope=b.rise/b.d, top=origin.y-b.high-b.rise;
          const peak=b.saltbox ? -.3*b.d : 0;
          const front=b.saltbox ? slope/1.3 : slope, back=b.saltbox ? slope*.74/.7 : slope;
          clip(top-offset(front)+(z-peak)*front,dir.y+vz*front);
          clip(top-offset(back)-(z-peak)*back,dir.y-vz*back);
        }
      }
      if (near<=far) {
        if(sweep) return near;
        limit=near;
      }
    }
    return sweep ? Infinity : limit;
  }
}


// A cloth probe is allowed to slide over a riser even when a boot could not
// step up onto it. The underside remains open beneath either bridge.
export class ClothContacts {
  private readonly nearby:Solid[]=[];
  private readonly origin=new THREE.Vector3();
  constructor(private field:SolidField,private ground:(x:number,z:number,y:number)=>number) {}
  begin(origin:THREE.Vector3,reach:number) {
    this.origin.copy(origin);
    this.field.gatherCloth(origin,reach,this.nearby);
  }

  // Compress the approaching panel against a common tangent. A shared
  // half-space keeps triangle interiors clear even at glancing angles.
  foldWing(p:THREE.Vector3) {
    const o=this.origin;
    for(const b of this.nearby) {
      if(b.high+b.rise+abs(b.topSlope)*b.d<o.y+.83 || b.low>p.y+.15 ||
        topAt(b,p.x,p.z)+b.rise+.15<p.y) continue;
      const x=b.x-o.x,z=b.z-o.z;
      const u=x*b.c-z*b.s,v=x*b.s+z*b.c;
      const a=b.radius ? u : u-clamp(u,-b.w,b.w);
      const d=b.radius ? v : v-clamp(v,-b.d,b.d);
      const distance=hypot(a,d),gap=distance-b.radius;
      if(gap<.32) continue;
      const nx=(a*b.c+d*b.s)/distance,nz=(d*b.c-a*b.s)/distance;
      const reach=(p.x-o.x)*nx+(p.z-o.z)*nz;
      const bend=min(.52,(gap-.31)*.65);
      const excess=reach-(gap-.085-bend);
      if(excess<=0) continue;
      const fold=excess*excess/(bend+excess);
      p.x-=nx*fold;
      p.z-=nz*fold;
      p.y-=min(.32,fold*.32);
    }
  }

  project(p:THREE.Vector3) {
    const o=this.origin;
    let floor=-Infinity;
    // Keep the whole span on the near side of a wall, even when a wing
    // tip has already swung completely through a thin fence or railing.
    for(const b of this.nearby) {
      // An adjoining roof above the shoulders is an overhang. Gather
      // the cloth against its edge instead of pulling it through the eave.
      if(b.rise ? b.high<o.y+.32 || b.low>o.y+1.4 :
        b.high+abs(b.topSlope)*b.d<o.y+.83 || b.low>p.y+.09 || topAt(b,p.x,p.z)+.08<p.y) continue;
      const dx=o.x-b.x,dz=o.z-b.z, vx=p.x-o.x,vz=p.z-o.z;
      let near=0;
      if(b.radius) {
        const a=vx*vx+vz*vz,d=dx*vx+dz*vz;
        const disc=d*d-a*(dx*dx+dz*dz-(b.radius+.068)**2);
        if(disc<0 || a<1e-9 || d>=0) continue;
        near=(-d-Math.sqrt(disc))/a;
      } else {
        const u=dx*b.c-dz*b.s,v=dx*b.s+dz*b.c;
        const du=vx*b.c-vz*b.s,dv=vx*b.s+vz*b.c;
        const w=b.w+.065,h=b.d+.065;
        if(abs(du)<1e-8 && abs(u)>w || abs(dv)<1e-8 && abs(v)>h) continue;
        const a=abs(du)<1e-8 ? -Infinity : (-Math.sign(du)*w-u)/du;
        const c=abs(dv)<1e-8 ? -Infinity : (-Math.sign(dv)*h-v)/dv;
        near=max(a,c);
        if(abs(u+near*du)>w+.0001 || abs(v+near*dv)>h+.0001) continue;
      }
      if(near>0 && near<1) {
        // Leave room for the back and round the approaching fold.
        const k=max(near,min(1,.29/Math.max(.001,Math.hypot(vx,vz))));
        p.x=o.x+k*vx;
        p.z=o.z+k*vz;
      }
    }
    for(const b of this.nearby) {
      const dx=p.x-b.x,dz=p.z-b.z,u=abs(dx*b.c-dz*b.s),v=dx*b.s+dz*b.c;
      const edge=b.radius ? hypot(dx,dz)-b.radius : max(u-b.w,abs(v)-b.d);
      if(edge>.165 || p.y<baseAt(b,p.x,p.z)-.06 && o.y<b.low-.08) continue;
      if(b.rise && b.high>o.y+.32 && edge>.01) continue;
      const h=b.rise ? b.high+b.rise*roofProfile(clamp(v/b.d,-1,1),b.saltbox) : topAt(b,p.x,p.z);
      if(!b.rise && h>o.y+.83 && p.y<h-.24) continue;
      // Cover pantiles, end copings, the lip and the raised ridge. Feather
      // the apron, keeping full clearance across a triangle at a sharp edge.
      const margin=b.rise ? .164 : .065;
      floor=max(floor,h+margin-7*max(0,edge-.046));
    }
    p.y=max(p.y,floor,this.ground(p.x,p.z,o.y)+.079);
  }
}
