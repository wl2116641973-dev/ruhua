import * as THREE from 'three';
import { packDepth } from './Painter';
import type { StarryNightWorld } from '../world/StarryNightWorld';
import {starryMantle,type MantleTheme} from '../data/mantle';
import type { Seat } from '../world/InteractionField';

const { sin, cos, sqrt, min, max, abs } = Math;
const { clamp, smoothstep } = THREE.MathUtils;
const step = 1/60;
const yoke=[.165,.206,.238,.254,.251,.244,.236,.23];
const gravity = 14.8; // cloth weight, independent of the controller's jump
const clearance = .06 + 1e-5; // include float32 rounding at ground contact
type Environment = Pick<StarryNightWorld, 'getWalkHeight' | 'constrainCloth'>;
interface JointChain {
  hip: THREE.Object3D;
  knee: THREE.Object3D;
  ankle: THREE.Object3D;
}

type Rig = {
  body: THREE.Object3D;
  torso: THREE.Object3D;
  velocity: THREE.Vector3;
} & ({joints: JointChain[]} | {legs: THREE.Mesh[]; knees: THREE.ShaderMaterial[]});

// Positions live in the translating, yawing frame of the feet. The two
// histories retain inertia when that frame accelerates or changes heading.
class Fabric {
  readonly pinned:number;
  readonly geometry = new THREE.BufferGeometry();
  readonly p: Float32Array;
  readonly previous: Float32Array;
  readonly rest: Float32Array;
  readonly frameStart: Float32Array;
  readonly cut: Float32Array;
  readonly wing: Float32Array;
  readonly links: Float32Array;
  readonly normals: Float32Array;
  readonly side: Float32Array;
  readonly back: Float32Array;

  constructor(readonly cols:number, readonly rows:number, readonly scarf:boolean) {
    // The fitted yoke and front placket support the leather harness. Only
    // the skirt below the waist and the free end of the scarf catch wind.
    this.pinned=3*cols*(scarf ? 1 : yoke.length);
    const size=3*cols*rows;
    this.p=new Float32Array(size);
    this.previous=new Float32Array(size);
    this.rest=new Float32Array(size);
    this.frameStart=new Float32Array(size);
    this.normals=new Float32Array(size);
    this.cut=new Float32Array(size);
    this.wing=new Float32Array(size);
    this.side=new Float32Array(cols);
    this.back=new Float32Array(cols);
    const uv=new Float32Array(cols*rows*2);
    const indices:number[]=[], links:number[]=[];
    // Record structural, shear and two-hop bend distances once. Unfolding
    // the pleats releases extra fabric along the wing, but never the scarf.
    const link=(a:number,b:number,k:number)=>{
      const length=(p:Float32Array)=>Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2]);
      const rest=length(this.cut);
      links.push(a,b,rest,scarf ? 0 : length(this.wing)-rest,k);
    };
    for(let row=0;row<rows;row++) for(let col=0;col<cols;col++) {
      const u=col/(cols-1), t=row/(rows-1), j=row*cols+col, i=3*j;
      const a=(2*u-1)*(scarf ? 3.065 : 2.902-.065*cos(6*t));
      const side=this.side[col]=sin(a), back=this.back[col]=cos(a);
      uv[j*2]=u;
      uv[j*2+1]=scarf ? t : 1-t;
      if(scarf) {
        const edge=(2*u-1)*(.046+.009*t)*(1-.26*smoothstep(t,.86,1));
        this.cut[i]=.113+edge+.34*t+.091*sin(6.28*t);
        this.cut[i+1]=.518-.14*edge-.37*t-.053*t*t;
        this.cut[i+2]=.178+.45*t+.036*smoothstep(t,0,.18);
        this.wing[i]=.113+edge+.43*t;
        this.wing[i+1]=.518-.14*edge+.19*t;
        this.wing[i+2]=.178+.67*t;
      } else {
        const pleat=(.019*sin(10*a+.45)+.008*cos(6*a))*(.19+t);
        const hem=max(0,(row-yoke.length+1)/(rows-yoke.length));
        const r=(yoke[row] ?? .23+.112*hem**1.5)+pleat*(.29+.66*hem);
        this.cut[i]=side*r;
        this.cut[i+1]=.532-.79*t+.019*hem*hem*sin(5*a+.6);
        this.cut[i+2]=back*r*(.87+.04*hem)+.027*hem*hem;
        const fan=smoothstep(hem,0,1);
        // Stream the split tails aft. Let the outer corners rise while
        // keeping the spine low enough to clear the palette's lower edge.
        this.wing[i]=this.cut[i]+.23*side*fan;
        this.wing[i+1]=this.cut[i+1]+fan*(.047+.14*side*side);
        this.wing[i+2]=this.cut[i+2]+fan*(.197+.117*back);
      }
      if(!row) continue;
      if(col) indices.push(j-cols-1,j-1,j-cols, j-cols,j-1,j);
      if(i<this.pinned) continue;
      const above=i-cols*3;
      if(col) {
        if(!scarf) link(i,i-3,1);
        link(i,above-3,scarf ? .68 : .32);
        link(i-3,above,scarf ? .68 : .32);
      }
      link(i,above,.94);
      if(row>=2) link(i,above-3*cols,scarf ? .37 : .19);
      if(col>=2) link(i,i-6,.13);
    }
    // Preserve each ribbon cross-section after solving stretch and shear.
    if(scarf) for(let i=9;i<size;i+=6) link(i,i-3,1);
    this.links=new Float32Array(links);
    this.geometry.setIndex(indices);
    this.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    this.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(size),3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal',new THREE.BufferAttribute(this.normals,3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,0),2.5);
  }

  solve(spread:number) {
    const {p,links}=this, pinned=this.pinned;
    for(let i=0;i<links.length;i+=5) {
      const a=links[i], b=links[i+1];
      const dx=p[b]-p[a], dy=p[b+1]-p[a+1], dz=p[b+2]-p[a+2];
      const d=sqrt(dx*dx+dy*dy+dz*dz);
      if(d<1e-7) continue;
      const k=links[i+4]*(1-(links[i+2]+spread*links[i+3])/d)*(b<pinned ? 1 : .5);
      p[a]+=dx*k; p[a+1]+=dy*k; p[a+2]+=dz*k;
      if(b>=pinned) {
        p[b]-=dx*k; p[b+1]-=dy*k; p[b+2]-=dz*k;
      }
    }
  }

  valid() {
    const {p,previous}=this;
    // A stale/non-finite sample must never reach a collision query, even
    // during a render-only frame between two fixed physics steps.
    for(let i=0;i<p.length;i++) {
      if(!(abs(p[i])<4 && abs(previous[i])<4)) return false;
    }
    return true;
  }

  // A position correction is not an impulse. Bound both the prediction
  // and what is retained as velocity for the next Verlet step.
  limitMotion(limit:number,history:Float32Array,velocity=false) {
    const {p,rest}=this;
    for(let i=this.pinned;i<p.length;i+=3) {
      const x=p[i]-history[i], y=p[i+1]-history[i+1], z=p[i+2]-history[i+2];
      const d2=x*x+y*y+z*z;
      if(!Number.isFinite(d2)) {
        for(let j=i;j<i+3;j++) p[j]=this.previous[j]=rest[j];
      } else if(d2>limit*limit) {
        const k=limit/sqrt(d2);
        if(velocity) {
          history[i]=p[i]-k*x; history[i+1]=p[i+1]-k*y; history[i+2]=p[i+2]-k*z;
        } else {
          p[i]=history[i]+k*x; p[i+1]=history[i+1]+k*y; p[i+2]=history[i+2]+k*z;
        }
      }
    }
  }

  limitStrain(spread:number) {
    const {p,links,rest}=this, pinned=this.pinned;
    // Project only overstretched links. A later constraint may move an
    // earlier endpoint, so check the entire mesh again after relaxation.
    for(let pass=0;pass<3;pass++) {
      let changed=false;
      for(let i=0;i<links.length;i+=5) {
        const a=links[i], b=links[i+1], limit=1.18*(links[i+2]+spread*links[i+3]);
        const x=p[b]-p[a], y=p[b+1]-p[a+1], z=p[b+2]-p[a+2];
        const d2=x*x+y*y+z*z;
        if(d2<=limit*limit) continue;
        const k=(1-limit/sqrt(d2))*(b<pinned ? 1 : .5);
        p[a]+=k*x; p[a+1]+=k*y; p[a+2]+=k*z;
        if(b>=pinned) { p[b]-=k*x; p[b+1]-=k*y; p[b+2]-=k*z; }
        changed=true;
      }
      if(!changed) return;
    }
    // A wedged fold may have no feasible collision solution. A common
    // blend towards the posed pattern bounds every edge simultaneously
    // by the triangle inequality, without displacing the neckline.
    let keep=1;
    for(let i=0;i<links.length;i+=5) {
      const a=links[i], b=links[i+1], limit=1.42*(links[i+2]+spread*links[i+3]);
      const d2=(p[b]-p[a])**2+(p[b+1]-p[a+1])**2+(p[b+2]-p[a+2])**2;
      if(d2<=limit*limit) continue;
      const base=Math.hypot(rest[b]-rest[a],rest[b+1]-rest[a+1],rest[b+2]-rest[a+2]);
      keep=min(keep,max(0,(limit-base)/(sqrt(d2)-base)));
    }
    if(keep<1) for(let i=pinned;i<p.length;i++) p[i]=rest[i]+keep*(p[i]-rest[i]);
  }

  publish(alpha:number) {
    // Central differences with one-sided edges, no temporary Vector3s.
    const {cols,normals}=this, stride=cols*3;
    // Render between fixed samples without feeding interpolated positions
    // back into Verlet integration or accumulating drift on fast displays.
    const p=this.geometry.attributes.position.array;
    if(alpha===1) p.set(this.p);
    else for(let i=0;i<p.length;i++) p[i]=this.frameStart[i]+alpha*(this.p[i]-this.frameStart[i]);
    for(let i=0;i<p.length;i+=3) {
      const a=i%stride===0 ? i : i-3, b=(i+3)%stride===0 ? i : i+3;
      const c=i<stride ? i : i-stride, d=i+stride<p.length ? i+stride : i;
      const x=p[d]-p[c], y=p[d+1]-p[c+1], z=p[d+2]-p[c+2];
      const u=p[b]-p[a], v=p[b+1]-p[a+1], w=p[b+2]-p[a+2];
      const nx=y*w-z*v, ny=z*u-x*w, nz=x*v-y*u;
      const length=sqrt(nx*nx+ny*ny+nz*nz);
      // A wall can flatten two adjacent points together. Keep the last
      // valid normal until that fold opens up again.
      if(length<1e-9) {
        if(!normals[i] && !normals[i+1] && !normals[i+2]) normals[i+2]=1;
        continue;
      }
      const inv=1/length;
      normals[i]=nx*inv; normals[i+1]=ny*inv; normals[i+2]=nz*inv;
    }
    this.geometry.attributes.position.needsUpdate=true;
    this.geometry.attributes.normal.needsUpdate=true;
  }
}

// Shared by both cloth simulations and the fitted collar. The dye is
// independent of Verlet resets, landing, teleports and wing deployment.
export class ClothDye {
  // uDye blends portal lighting. Pigment follows visible play time on
  // arrival and the camera track during the Starry Night finale.
  readonly amount={value:0};
  readonly soak={value:0};
  private returnFrom=0;
  readonly lily={value:0};
  readonly uniforms={
    uDye:this.amount,uLily:this.lily,uSoak:this.soak,
    uShade:{value:new THREE.Color()},uSilk:{value:new THREE.Color()},
    uBloom:{value:new THREE.Color()},uHalo:{value:new THREE.Color()},
    uThread:{value:new THREE.Color()},uRibbon:{value:new THREE.Color()},
  };

  constructor() {this.select(starryMantle);}

  select(theme:MantleTheme) {
    this.lily.value=+(theme.motif==='lily');
    const u=this.uniforms;
    u.uShade.value.setHex(theme.shade);
    u.uSilk.value.setHex(theme.silk);
    u.uBloom.value.setHex(theme.bloom);
    u.uHalo.value.setHex(theme.halo);
    u.uThread.value.setHex(theme.thread);
    u.uRibbon.value.setHex(theme.ribbon);
  }

  advance(dt:number) {
    if(this.soak.value<1 && dt>0) this.soak.value=min(1,this.soak.value+dt/3.4);
  }

  enterHall(returned:boolean) {
    if(!returned) this.soak.value=0;
    this.returnFrom=this.soak.value;
  }

  rinse(p:number) {
    // Preserve a partially dyed hem on an immediate turn back.
    this.soak.value=this.returnFrom*smoothstep(p,.018,.398);
  }

  bind(material:THREE.ShaderMaterial) {
    Object.assign(material.uniforms,this.uniforms);
  }
}

export class TravelerCloth {
  private readonly cape=new Fabric(36,16,false);
  private readonly ribbon=new Fabric(2,16,true);
  readonly cloakGeometry=this.cape.geometry;
  readonly scarfGeometry=this.ribbon.geometry;
  private readonly point=new THREE.Vector3();
  private readonly end=new THREE.Vector3();
  private readonly start=new THREE.Vector3();
  // Each capsule stores start, axis, reciprocal squared length and radius.
  private readonly capsules:Float32Array;
  private readonly packInverse=new THREE.Matrix4();
  private readonly jointMatrix=new THREE.Matrix4();
  private readonly panel=new THREE.Triangle();
  private readonly lastPosition=new THREE.Vector3();
  private readonly lastVelocity=new THREE.Vector3();
  private readonly impulse=new THREE.Vector3();
  private yaw=0;
  private remainder=0;
  private pendingReset=true;
  private impact=0;
  private launchAge=1;
  private crosswind=0;
  private age=1;

  constructor(private readonly world:Environment, private readonly rig:Rig) {
    this.capsules=new Float32Array(('joints' in rig ? 10 : 8)*8);
    // A short central capsule between the knees keeps the slit from snagging.
    this.capsule(7,new THREE.Matrix4(),.17,.59,0,.168);
  }

  reset() {
    this.pendingReset=true;
    this.remainder=0;
    this.age=this.launchAge=1;
  }

  // The cloth lives in body space. Shift only the teleport detector when
  // the infinite aisle is aligned with the room for the final tracking shot.
  shiftOrigin(dz:number) { this.lastPosition.z+=dz; }

  launch() {this.launchAge=0;}

  land(strength:number) {
    this.launchAge=1;
    this.age=0;
    this.impact=strength;
  }

  private capsule(id:number, matrix:THREE.Matrix4, y0:number, y1:number, z1:number, radius:number) {
    const a=this.start.set(0,y0,0).applyMatrix4(matrix);
    const axis=this.end.set(0,y1,z1).applyMatrix4(matrix).sub(a);
    const i=id*8, c=this.capsules;
    a.toArray(c,i);
    axis.toArray(c,i+3);
    c[i+6]=1/max(1e-8,axis.lengthSq());
    c[i+7]=radius;
  }

  // Guide the centre back below the box before letting it fan out.
  // Work in the moving torso frame to keep the hem clear even while banking.
  private underCase(f:Fabric,seated:boolean) {
    const m=this.rig.torso.matrix.elements,{p,previous}=f;
    for(let i=f.pinned;i<p.length;i+=3) {
      const x=p[i]-m[12],y=p[i+1]-m[13],z=p[i+2]-m[14];
      const u=x*m[0]+y*m[1]+z*m[2],v=x*m[4]+y*m[5]+z*m[6],w=x*m[8]+y*m[9]+z*m[10];
      if(w<.19) continue;
      // Leave a lining allowance under the new mantle. The back of the
      // coat unfurls below the leather pad, then behind the hip bones.
      const cover=1-smoothstep(abs(u),.275,.42);
      const drop=seated ? 0 : cover*max(0,v+.177)*smoothstep(w,.207,.394);
      const depth=.192+.105*smoothstep(drop-v,.11,.186)+.115*smoothstep(drop-v,.185,.294);
      const tuck=max(0,w-depth);
      for(let k=0;k<3;k++) {
        const delta=drop*m[4+k]+tuck*m[8+k];
        p[i+k]-=delta;
        previous[i+k]-=delta;
      }
    }
  }

  // The fitted rows are pinned to the torso, so underCase's free-hem
  // constraint cannot protect them from a tilting harness. Move both
  // Verlet samples by the same amount to avoid kicking the lining.
  private clearHarness(f:Fabric,pack:THREE.Object3D) {
    const frame=this.jointMatrix.multiplyMatrices(this.rig.torso.matrix,pack.matrix);
    const inv=this.packInverse.copy(frame).invert(),m=frame.elements;
    const {p,previous}=f,q=this.point;
    for(let i=0;i<p.length;i+=3) {
      q.fromArray(p,i).applyMatrix4(inv);
      if(q.z<-.15 || q.y<-.52) continue;
      const tuck=q.z-packDepth(q.x,q.y)+.009;
      if(tuck<=0) continue;
      for(let j=0;j<3;j++) {
        const delta=tuck*m[8+j];
        p[i+j]-=delta;
        previous[i+j]-=delta;
      }
    }
  }

  // Project each whole ribbon section over the rounded top of the case.
  // Translate both histories equally to preserve width without adding speed.
  private clearCase(f:Fabric) {
    const m=this.rig.torso.matrix.elements, {p,previous}=f;
    for(let i=f.pinned;i<p.length;i+=6) {
      let push=0;
      for(let j=i;j<i+6;j+=3) {
        const x=p[j]-m[12],y=p[j+1]-m[13],z=p[j+2]-m[14];
        const u=x*m[0]+y*m[1]+z*m[2],v=x*m[4]+y*m[5]+z*m[6];
        const depth=x*m[8]+y*m[9]+z*m[10];
        if(v>.49 || v<-.21 || u>.37 || u<-.39) continue;
        const over=.19+.34*(1-smoothstep(v,.235,.49));
        const side=smoothstep(abs(u),.306,.37);
        push=max(push,(over-depth)*(1-side));
      }
      if(push>0) for(let j=i;j<i+6;j++) {
        const shift=push*m[8+(j-i)%3];
        p[j]+=shift;
        previous[j]+=shift;
      }
    }
  }

  private prepareRig() {
    const {torso}=this.rig;
    torso.updateMatrix();
    this.capsule(0,torso.matrix,-.145,.22,0,.216);
    this.capsule(1,torso.matrix,.31,.368,0,.254);
    this.capsule(2,torso.matrix,.659,.706,0,.201);
    for(let j=0;j<2;j++) {
      if('joints' in this.rig) {
        const {hip,knee,ankle}=this.rig.joints[j];
        hip.updateMatrix();
        knee.updateMatrix();
        ankle.updateMatrix();
        // Body-local products are inverse(bodyWorld) * jointWorld, in the
        // same frame as both Verlet histories. Include hip roll and boot pitch.
        this.capsule(3+2*j,hip.matrix,0,knee.position.y,0,.132);
        const m=this.jointMatrix.multiplyMatrices(hip.matrix,knee.matrix);
        this.capsule(4+2*j,m,0,ankle.position.y,0,.127);
        this.capsule(8+j,m.multiply(ankle.matrix),-.044,-.062,-.14,.112);
        continue;
      }
      // Keep the original single-mesh constructor contract for legacy rigs.
      const leg=this.rig.legs[j], knee=this.rig.knees[j].uniforms.uKnee.value;
      leg.updateMatrix();
      this.capsule(3+2*j,leg.matrix,0,-.321,0,.122);
      this.capsule(4+2*j,leg.matrix,-.321,-.321-.34*cos(knee),-.34*sin(knee),.127);
    }
  }

  private collide(f:Fabric,finish=false) {
    const {body}=this.rig;
    const p=f.p, c=this.capsules;
    for(let i=f.pinned;i<p.length;i+=3) {
      let x=p[i], y=p[i+1], z=p[i+2];
      let retries=0;
      if(abs(x)>.72 || abs(z)>1.1) continue;
      for(let j=0;j<c.length;j+=8) {
        const dx=x-c[j], dy=y-c[j+1], dz=z-c[j+2], r=c[j+7];
        if(abs(dx)>r+abs(c[j+3]) || abs(dy)>r+abs(c[j+4]) || abs(dz)>r+abs(c[j+5])) continue;
        const t=clamp((dx*c[j+3]+dy*c[j+4]+dz*c[j+5])*c[j+6],0,1);
        const u=dx-t*c[j+3], v=dy-t*c[j+4], w=dz-t*c[j+5];
        const d2=u*u+v*v+w*w;
        if(d2>=r*r-1e-8) continue;
        if(finish) {
          // A point wedged between overlapping capsules can oscillate if
          // projected along opposing normals. Escape horizontally so the
          // floor contact survives, testing all capsules again after moving.
          const d=sqrt(x*x+z*z);
          const push=max(.012,r-sqrt(d2)+.001);
          if(d<1e-5) z+=push;
          else { x+=push*x/d; z+=push*z/d; }
          if(++retries>=8) break;
          j=-8;
          continue;
        }
        if(d2<1e-12) { z+=r; continue; }
        const k=r/sqrt(d2)-1;
        x+=u*k; y+=v*k; z+=w*k;
      }
      if(finish && (x!==p[i] || z!==p[i+2])) {
        const o=body.position, s=sin(body.rotation.y), co=cos(body.rotation.y);
        const h=this.world.getWalkHeight(o.x+co*x+s*z,o.z-s*x+co*z,o.y)+clearance;
        if(o.y+y<h) y+=min(.09,h-o.y-y);
      }
      p[i]=x; p[i+1]=y; p[i+2]=z;
    }
  }

  // At the hem a triangle can span an entire knee while all three
  // particles clear it. Sweep a short chain of overlapping spheres along
  // each bone, rejecting distant triangles before the closest-point test.
  private clearPanels() {
    const {p,geometry}=this.cape, index=geometry.index!.array;
    const panel=this.panel, c=this.capsules, centre=this.start, offset=this.end;
    for(let j=3;j<10;j++) {
      if(j===7) continue;
      const k=j*8, count=j<7 ? 5 : 2;
      const x=c[k],y=c[k+1],z=c[k+2],dx=c[k+3],dy=c[k+4],dz=c[k+5];
      const radius=j>7 ? .11 : j%2 ? .115 : .104;
      const x0=x+min(0,dx)-radius, x1=x+max(0,dx)+radius;
      const y0=y+min(0,dy)-radius, y1=y+max(0,dy)+radius;
      const z0=z+min(0,dz)-radius, z1=z+max(0,dz)+radius;
      for(let i=0;i<index.length;i+=3) {
        const a=index[i]*3,b=index[i+1]*3,d=index[i+2]*3;
        if(min(a,b,d)<this.cape.pinned) continue;
        if(min(p[a+1],p[b+1],p[d+1])>y1 || max(p[a+1],p[b+1],p[d+1])<y0 ||
           min(p[a],p[b],p[d])>x1 || max(p[a],p[b],p[d])<x0 ||
           min(p[a+2],p[b+2],p[d+2])>z1 || max(p[a+2],p[b+2],p[d+2])<z0) continue;
        panel.a.fromArray(p,a);
        panel.b.fromArray(p,b);
        panel.c.fromArray(p,d);
        for(let n=0;n<=count;n++) {
          const t=n/count;
          centre.set(x+t*dx,y+t*dy,z+t*dz);
          panel.closestPointToPoint(centre,offset).sub(centre);
          const r2=offset.lengthSq();
          if(r2>=radius*radius || r2<1e-12) continue;
          offset.multiplyScalar((radius+.002)/sqrt(r2)-1);
          panel.a.add(offset).toArray(p,a);
          panel.b.add(offset).toArray(p,b);
          panel.c.add(offset).toArray(p,d);
        }
      }
    }
  }

  private surroundings(f:Fabric,body:THREE.Object3D) {
    const p=f.p, prev=f.previous, q=this.point;
    let contact=false;
    const origin=body.position, s=sin(body.rotation.y), c=cos(body.rotation.y);
    for(let i=f.pinned;i<p.length;i+=3) {
      const x=p[i], y=p[i+1], z=p[i+2];
      const wx=origin.x+c*x+s*z, wz=origin.z-s*x+c*z;
      const wy=origin.y+y;
      // Resolve the local roof/deck vertically before asking the wall
      // solver. Reject distant exits from deeply overlapping solids.
      const floor=this.world.getWalkHeight(wx,wz,max(origin.y,wy))+clearance;
      q.set(wx,max(wy,min(wy+.12,floor)),wz);
      if(x*x+z*z>.45*.45 || y<.62) this.world.constrainCloth(q);
      const dx=q.x-wx,dz=q.z-wz;
      if(dx*dx+dz*dz>.14*.14) q.y=min(wy+.12,floor);
      else if(dx || dz) {
        contact=true;
        prev[i]=p[i]=x+c*dx-s*dz;
        prev[i+2]=p[i+2]=z+s*dx+c*dz;
      }
      if(q.y>wy) {
        contact=true;
        prev[i+1]=p[i+1]=y+min(.12,q.y-wy);
      }
    }
    return contact;
  }

  private integrate(f:Fabric,time:number,spread:number,wind:number,grace:number,
    thermal:number,turn:number) {
    const m=this.rig.torso.matrix.elements, vy=this.rig.velocity.y;
    const {x:dx,y:dy,z:dz}=this.impulse;
    const {p,previous,cut,wing,cols,rows,scarf,side,back}=f;
    const fall=smoothstep(-vy,1.5,8.5)*(1-spread);
    const air=wind*(1-spread)*(1-.6*fall);
    const apex=vy!==0 ? (1-smoothstep(abs(vy),0,3.8))*(1-spread) : 0;
    const trail=(scarf ? .018 : .012)*air+.008*grace+.005*fall;
    const launch=this.launchAge<.05 ? .013*cos(this.launchAge*Math.PI/.1) : 0;
    const drag=(scarf ? .916 : .884)-.08*fall;
    const s=sin(turn), c=cos(turn);
    for(let row=0;row<rows;row++) {
      const t=row/(rows-1);
      const area=scarf ? t*t : max(0,(row-yoke.length+1)/(rows-yoke.length))**2;
      const phase=3.7*time-6.4*t;
      const gust=sin(phase)+.39*sin(1.87*phase);
      // The loose ribbon catches up after the hat and the heavier case.
      const pulse=(this.age-(scarf ? .085+.072*t : .185*t))/.165;
      const wave=pulse>0 && pulse<1 ? this.impact*sin(pulse*2*Math.PI)*(1-pulse) : 0;
      const spring=scarf ? .019 : .082-.051*t+.148*spread;
      const inertia=t*(2-t);
      for(let col=0;col<cols;col++) {
        const i=3*(row*cols+col);
        const x=cut[i]+spread*(wing[i]-cut[i]);
        const y=cut[i+1]+spread*(wing[i+1]-cut[i+1]);
        const z=cut[i+2]+spread*(wing[i+2]-cut[i+2]);
        const rx=m[0]*x+m[4]*y+m[8]*z+m[12];
        const ry=m[1]*x+m[5]*y+m[9]*z+m[13];
        const rz=m[2]*x+m[6]*y+m[10]*z+m[14];
        f.rest[i]=rx; f.rest[i+1]=ry; f.rest[i+2]=rz;
        if(this.pendingReset || i<f.pinned) {
          previous[i]=p[i]=rx; previous[i+1]=p[i+1]=ry; previous[i+2]=p[i+2]=rz;
          continue;
        }
        // Verlet prediction. Rotate both time samples, so changing heading
        // sweeps the train sideways without injecting a second spin next step.
        const px=c*p[i]-s*p[i+2], py=p[i+1], pz=s*p[i]+c*p[i+2];
        const vx=px-(c*previous[i]-s*previous[i+2]);
        const vz=pz-(s*previous[i]+c*previous[i+2]);
        const vertical=py-previous[i+1];
        previous[i]=px; previous[i+1]=py; previous[i+2]=pz;
        const flutter=scarf ? gust : sin(phase+col*1.04);
        const pressure=(fall*(1+.14*flutter)+.68*wave)*area;
        // Projected area shrinks as the train levels out in the upflow.
        const exposure=1-.49*smoothstep(py-ry,.24,.76);
        const flare=pressure*(scarf ? 0 : .014);
        const lift=(scarf ? .017 : .0225)*exposure*pressure+area*(.008*air+.012*grace+.004*apex+
          .009*thermal*spread+(.001+.002*(air+spread+fall))*flutter);
        p[i]=px+drag*vx+dx*inertia+spring*(rx-px)+side[col]*flare+
          area*(scarf ? .0036 : .0013)*(gust+2.2*this.crosswind);
        p[i+1]=py+drag*vertical+dy*inertia+spring*(ry-py)+lift-gravity*step*step-area*launch;
        p[i+2]=pz+drag*vz+dz*inertia+spring*(rz-pz)+back[col]*flare+trail*t;
      }
    }
  }

  // During a sit the traveller deliberately enters the walker's collision
  // capsule around the bench. Constrain cloth against the curved slats in
  // bench coordinates instead. Cancel only the velocity along the normal.
  private drape(f:Fabric,seat:Seat) {
    const {p,previous}=f,o=this.rig.body.position;
    const offset=(o.x-seat.center.x)*seat.front.x+(o.z-seat.center.z)*seat.front.z;
    const floor=seat.center.y-o.y,depth=seat.depth;
    for(let i=f.pinned;i<p.length;i+=3) {
      const h=(p[i+1]-floor)/seat.scaleY;
      const front=offset-p[i+2];
      if(front<.59*depth && h<1.06 && abs(p[i])>seat.armClearance) {
        p[i]=previous[i]=clamp(p[i],-seat.armClearance,seat.armClearance);
      }
      if(front>depth*.43 || h>1.15) continue;
      const back=offset+depth*(.152+.24*max(0,h-.61));
      if(p[i+2]>back) p[i+2]=previous[i+2]=back;
      const lip=floor+.563*seat.scaleY;
      if(p[i+1]<lip) {
        if(front>.31*depth) {
          p[i+2]=previous[i+2]=offset-.431*depth;
        } else p[i+1]=previous[i+1]=lip;
      }
    }
  }

  private lastSpread=0;
  update(dt:number,time:number,wind:number,spread:number,grace:number,thermal:number,seat?:Seat,crosswind=0,pack?:THREE.Object3D) {
    this.crosswind=crosswind;
    const {body,velocity}=this.rig;
    // A real teleport jumps much farther than one frame of locomotion. Let
    // the detector scale with frame time and body velocity so a long skip
    // or tab return does not look like a teleport, while a live 95–100 ms
    // hitch keeps the Verlet history continuous.
    if(!Number.isFinite(dt) || dt<0) {
      this.reset();
      dt=0;
    }
    const speed=velocity.length();
    const cutoff=Math.max(2.2,((Number.isFinite(speed) ? speed : 0)+6)*dt+1.0);
    if(body.position.distanceToSquared(this.lastPosition)>cutoff*cutoff) {
      this.reset();
      dt=0;
    }
    // The main loop caps long frames at 100 ms, including tab resumes.
    dt=Math.min(dt,.1);
    this.lastPosition.copy(body.position);
    if(!this.cape.valid() || !this.ribbon.valid()) this.reset();
    this.remainder+=dt;
    const reset=this.pendingReset;
    const count=reset ? 0 : min(3,Math.floor(this.remainder/step+1e-7));
    this.remainder=reset ? 0 : max(0,this.remainder-count*step)%step;
    // Publish the solved silhouette at 60 Hz (including timer jitter).
    // Only faster refresh rates need the previous fixed state in between.
    const alpha=dt>=step*.9 || reset ? 1 : this.remainder/step;
    if(!count && !reset) {
      this.cape.publish(alpha);
      this.ribbon.publish(alpha);
      return;
    }
    this.cape.frameStart.set(this.cape.p);
    this.ribbon.frameStart.set(this.ribbon.p);
    this.prepareRig();
    const n=max(1,count), yaw=body.rotation.y, s=sin(yaw), c=cos(yaw);
    const delta=yaw-this.yaw;
    const turn=clamp(Math.atan2(sin(delta),cos(delta))*.56/n,-.19,.19);
    const vx=this.lastVelocity.x-velocity.x, vz=this.lastVelocity.z-velocity.z;
    // Distribute the frame's velocity change across catch-up steps.
    // Vertical inertia is independent of the movement keys.
    this.impulse.set(.49*clamp(c*vx-s*vz,-4,4),.67*clamp(this.lastVelocity.y-velocity.y,-11,2),
      .49*clamp(s*vx+c*vz,-4,4)).multiplyScalar(step/n);
    // Catch-up steps follow the moving cut instead of pulling the lining
    // to the final span in the first solver iteration.
    const previousSpread=reset ? spread : this.lastSpread;
    this.lastSpread=spread;
    for(let k=0;k<n;k++) {
      const span=previousSpread+(spread-previousSpread)*(k+1)/n;
      for(let j=0;j<2;j++) {
        const f=j ? this.ribbon : this.cape;
        this.integrate(f,time-(n-1-k)*step,span,wind,grace,thermal,turn);
        if(count) f.limitMotion(.115,f.previous);
        for(let pass=0;pass<(count ? 4 : 0);pass++) {
          f.solve(span);
          if(pass===1 || pass===3) this.collide(f);
        }
        if(!count) this.collide(f);
        if(k===n-1) {
          if(!f.scarf && 'joints' in this.rig) this.clearPanels();
          const contact=!seat && this.surroundings(f,body);
          if(seat) this.drape(f,seat);
          // Relax folds against the surface before the final strain pass.
          // Settle a fresh pattern on steep slopes before its first frame.
          const relax=reset && contact ? 4 : contact || (f.scarf && count) ? 1 : 0;
          for(let pass=0;pass<relax;pass++) {
            f.solve(span);
            this.collide(f);
            if(seat) this.drape(f,seat);
            else this.surroundings(f,body);
          }
          this.collide(f,true);
          if(seat) this.drape(f,seat);
          if(!reset) f.limitMotion(.18*n,f.frameStart);
          f.limitStrain(spread);
          if(!f.scarf) this.underCase(f,!!seat);
          else if(!seat) this.clearCase(f);
          // Strain limiting and the backpack tuck can move the final hem
          // back through a sloped support. Contact is the last constraint.
          if(!seat && contact) {
            this.collide(f,true);
            this.surroundings(f,body);
          }
          if(pack && !f.scarf) this.clearHarness(f,pack);
          if(reset) {
            f.previous.set(f.p);
            f.frameStart.set(f.p);
          }
        }
        f.limitMotion(.078,f.previous,true);
        if(k===n-1) f.publish(alpha);
      }
      if(count) {
        this.age+=step;
        this.launchAge+=step;
      }
    }
    if(count || reset) {
      this.yaw=yaw;
      this.lastVelocity.copy(velocity);
      this.pendingReset=false;
    }
  }
}

