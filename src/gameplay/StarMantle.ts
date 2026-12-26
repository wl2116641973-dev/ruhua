import * as THREE from 'three';
import { packDepth } from './Painter';
import type { ClothDye } from './TravelerCloth';
import type { ClothContacts } from '../world/SolidField';
import { createTravelerMaterial } from '../shaders/travelerShader';

const { sin, cos, PI, max, min } = Math;
const { smoothstep, lerp, clamp } = THREE.MathUtils;
const columns=52, rows=36, collar=12;

// Both panels share one draw call. Negative rows wrap over the shoulder
// from the brooch to the gathered seam. The free cloth starts at row zero.
export class StarMantle extends THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial> {
  readonly clasp=new THREE.Group();
  readonly leftClasp=new THREE.Group();
  private readonly lift=[0,0];
  private readonly tuck=[0,0];
  private readonly world=new THREE.Matrix4();
  private readonly local=new THREE.Matrix4();
  private readonly packLocal=new THREE.Matrix4();
  private readonly probe=new THREE.Vector3();
  private readonly rise=new Float32Array(2*(columns+1)*(rows+collar+1));
  private readonly relief=new Float32Array(this.rise.length);
  private readonly yoke=new Float32Array(2*(collar+1)*(columns+1));

  constructor(dye:ClothDye) {
    const g=new THREE.BufferGeometry();
    super(g,createTravelerMaterial('mantle'));
    dye.bind(this.material);
    this.name='画卷斗篷 · 分襟双翼';
    this.clasp.position.set(0,.372,-.02);
    this.leftClasp.position.copy(this.clasp.position);
    this.add(this.clasp,this.leftClasp);
    const size=2*(columns+1)*(rows+collar+1);
    const uv=new THREE.BufferAttribute(new Float32Array(2*size),2);
    const p=new THREE.BufferAttribute(new Float32Array(3*size),3);
    const n=new THREE.BufferAttribute(new Float32Array(3*size),3);
    const panel=new Int8Array(size);
    const indices:number[]=[];
    let i=0;
    for(const side of [-1,1]) for(let row=-collar;row<=rows;row++) {
      for(let col=0;col<=columns;col++,i++) {
        const u=col/columns;
        panel[i]=side;
        uv.setXY(i,u,row<0 ? .38*row/collar : row/rows);
        if(row<=0) {
          const v=1+row/collar, arch=sin(PI*v);
          p.setXYZ(i,side*(.197+.138*u+.012*(1-v)+.015*arch-.054*u*(1-v)),
            .411-.029*u+.096*arch-.02*(1-v)+.026*(1-v)*(2*u-1)**2+.004*sin(14*u)*arch,
            -.161+.305*v+.022*u*(1-v)-.036*u*v);
        }
        if(row<=0 && side>0) {
          const j=2*((row+collar)*(columns+1)+col);
          this.yoke[j]=p.getY(i)-.372;
          this.yoke[j+1]=p.getZ(i)+.02;
        }
        if(col && row>-collar) {
          const j=i-columns-1;
          if(side>0) indices.push(j-1,j,i,i,i-1,j-1);
          else indices.push(j-1,i,j,i,j-1,i-1);
        }
      }
    }
    g.setAttribute('uv',uv);
    g.setAttribute('panel',new THREE.BufferAttribute(panel,1));
    g.setAttribute('position',p.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal',n.setUsage(THREE.DynamicDrawUsage));
    g.setIndex(indices);
    g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,0,.45),2.8);
  }

  reset() { this.rise.fill(0); this.tuck.fill(0); }

  // Work in torso space so neither a fast yaw nor a reset can pull the
  // pleats across the case. Delay the unfolding at the tips and let them
  // trail the shoulder on a turn. Only the free edge takes the full gust.
  pose(time:number,spread:number,air:number,speed:number,turn:number,thermal:number,
    stride:number,gait:number,seated:number,landing:number,reach:number,
    contacts?:ClothContacts,dt=0,leftReach=0,brake=0,crosswind=0,pack?:THREE.Object3D,dive=0,pullUp=0,catchAir=0) {
    // Airborne limbs and a fluttering hem do not deploy either wing.
    const flight=clamp(spread,0,1);
    turn=clamp(turn,-1.35,1.35);
    thermal=clamp(thermal,0,1);
    crosswind=clamp(crosswind,-1,1);
    this.material.uniforms.uSpread.value=flight;
    const p=this.geometry.attributes.position as THREE.BufferAttribute;
    const pos=p.array as Float32Array;
    const normAttr=this.geometry.attributes.normal as THREE.BufferAttribute;
    const norm=normAttr.array as Float32Array;
    // Both clasps are attached to the leading row. Ease each panel
    // independently over its sleeve without rotating the back seam.
    for(let panel=0;panel<2;panel++) {
      const angle=1.48*(panel ? reach : leftReach);
      if(this.lift[panel]===angle) continue;
      this.lift[panel]=angle;
      (panel ? this.clasp : this.leftClasp).rotation.x=angle;
      const start=panel*(columns+1)*(rows+collar+1);
      for(let row=0;row<collar;row++) {
        const a=angle*(1-row/collar), c=cos(a), s=sin(a);
        for(let col=0;col<=columns;col++) {
          const j=row*(columns+1)+col, y=this.yoke[2*j], z=this.yoke[2*j+1];
          const o=(start+j)*3;
          pos[o+1]=.372+c*y-s*z;
          pos[o+2]=-.02+s*y+c*z;
        }
      }
    }
    const breeze=smoothstep(speed,0,9), rush=smoothstep(speed,5,22);
    const beat=sin(stride*2*PI)*gait;
    let i=0;
    for(const side of [-1,1]) {
      i+=(collar+1)*(columns+1);
      for(let row=1;row<=rows;row++) {
        const t=row/rows, free=t*t;
        const open=flight*(1-.29*t*(1-flight));
        // A curved return path lets the free edge trail the shoulders,
        // then sweep down and forward as the last pleat closes.
        const billow=4*open*(1-open)*free;
        const gust=sin(3.6*time-5*t+.57*side)+.37*sin(6.1*time-8*t);
        const sway=.056*sin(time*1.85-3*t)+.057*beat-.113*turn+.113*crosswind;
        const outer=.335+.225*t+.085*breeze*t+.032*t*gust;
        const span=.335+1.615*t-.265*free*dive+.047*t*catchAir;
        const pressure=pullUp+.61*catchAir-.36*dive;
        const arch=sin(PI*t);
        const vent=.052*smoothstep(t,.81,1);
        for(let col=0;col<=columns;col++,i++) {
          const u=col/columns, s=sin(PI*u);
          const seam=.411-.029*u;
          const crest=sin(15.71*u+.6*t+.28*t*gust)+.34*sin(31.42*u-1.2*t);
          const wave=sin(4.8*time-6.9*t+3*u+side*.5);
          const edge=free*(.033*gust+.025*wave+.02*side*beat+.052*landing+.071*brake);
          // The inside corners come together below the palette, leaving
          // a long centre vent. The outside corners lift clear of the hands.
          const hangX=outer+free*(side*sway+.014*crest);
          const hangY=seam-t*(1.006-.187*u*u-.112*breeze)+edge+.047*free*s
            +.019*free*crest;
          const hangZ=.144-.036*u+.39*t+.09*t*s+.265*free*breeze+.045*free*air
            +(.058*crest+.043*gust)*t+.057*free*side*beat-.224*brake*free;
          // The leading edge bows into the wind. A scalloped bias cut
          // along the trailing edge reads as feathers at full extension.
          const tip=free*free;
          const arc=arch*(.025+.39*u)+pressure*(.154*arch*s+.128*t*u);
          const bank=side*turn*.094*u;
          const wingY=seam+t*(-.995+1.215*u*u+bank+(.075*thermal+.045*rush)*u)
            +arc+.21*s*t-.23*free*u+.085*gust*free*u+tip*(.066*sin(4*PI*u)**2-.057*s)+edge+.031*t*crest;
          const wingZ=.144-.036*u+t*(.99-.56*u+.175*rush)
            +t*(.085*wave-.036*crest)+.18*arch*s+.36*free*u-.095*arch*u+.319*dive*free*u-.119*pressure*t*u;

          let y=lerp(hangY,wingY,open)+billow*u*(.105-.16*(1-open));
          let z=lerp(hangZ,wingZ,open)+.18*billow*u;
          // Gather the train in folds above the seat and beside the box.
          y=lerp(y,max(y,-.084+.026*crest+.076*t),seated);
          const inner=.197-.19*smoothstep(-y,.048,.238)+vent;
          let x=lerp(inner,lerp(hangX,span,open),u);
          x+=side*free*sway*(1-u)*(1-open)*smoothstep(-y,.22,.49);
          x=lerp(x,min(x,.388+.017*crest),seated);
          z=lerp(z,min(z,.287+.024*crest+.053*t),seated);
          // Route the shoulder behind the sleeves but in front of the
          // brush shafts. Release the folds only outside the wooden box.
          const pass=smoothstep(x,.286,.667);
          const skirt=.221+.121*smoothstep(-y,.083,.176)+.126*smoothstep(-y,.17,.28);
          const gather=smoothstep(.34-y,0,.21)*(1-smoothstep(x,.37,.56));
          z=max(z,gather*skirt);
          z=min(z,skirt+.85*pass+.93*smoothstep(-y,.218,.55));
          if(side<0) {
            const brush=.362+.59*max(0,y-.27);
            z=min(z,.244+.9*smoothstep(x,brush,brush+.42)+smoothstep(.244-y,0,.26));
          }
          const o=i*3;
          pos[o]=side*x;
          pos[o+1]=y;
          pos[o+2]=z;
        }
      }
    }
    if(contacts && seated<.05) this.drape(contacts,dt,flight);
    else this.rise.fill(0);
    if(pack) this.clearPack(pack);
    p.needsUpdate=true;
    this.computeGridNormals(pos,norm);
    normAttr.needsUpdate=true;
  }

  // Direct Float32Array structured-grid normal accumulation matching the exact
  // area-weighted triangle normals of both panels with zero Vector3/attribute
  // call overhead.
  private computeGridNormals(pos:Float32Array,norm:Float32Array) {
    norm.fill(0);
    const rowCount=rows+collar+1, stride=columns+1, panelVerts=rowCount*stride;
    for(let panel=0;panel<2;panel++) {
      const base=panel*panelVerts, sign=panel ? 1 : -1;
      for(let r=1;r<rowCount;r++) {
        const prevRow=base+(r-1)*stride, curRow=base+r*stride;
        for(let c=1;c<=columns;c++) {
          const iA=(prevRow+c-1)*3, iB=(prevRow+c)*3, iC=(curRow+c)*3, iD=(curRow+c-1)*3;
          const ax=pos[iA], ay=pos[iA+1], az=pos[iA+2];
          const bx=pos[iB], by=pos[iB+1], bz=pos[iB+2];
          const cx=pos[iC], cy=pos[iC+1], cz=pos[iC+2];
          const dx=pos[iD], dy=pos[iD+1], dz=pos[iD+2];
          // Tri 1: (A,B,C) for panel=1, (A,C,B) for panel=0 -> sign * ((B-A) x (C-A))
          const abx=bx-ax, aby=by-ay, abz=bz-az;
          const acx=cx-ax, acy=cy-ay, acz=cz-az;
          const n1x=(aby*acz-abz*acy)*sign;
          const n1y=(abz*acx-abx*acz)*sign;
          const n1z=(abx*acy-aby*acx)*sign;
          norm[iA]+=n1x; norm[iA+1]+=n1y; norm[iA+2]+=n1z;
          norm[iB]+=n1x; norm[iB+1]+=n1y; norm[iB+2]+=n1z;
          norm[iC]+=n1x; norm[iC+1]+=n1y; norm[iC+2]+=n1z;
          // Tri 2: (C,D,A) for panel=1, (C,A,D) for panel=0 -> sign * ((D-C) x (A-C))
          const cdx=dx-cx, cdy=dy-cy, cdz=dz-cz;
          const cax=-acx, cay=-acy, caz=-acz;
          const n2x=(cdy*caz-cdz*cay)*sign;
          const n2y=(cdz*cax-cdx*caz)*sign;
          const n2z=(cdx*cay-cdy*cax)*sign;
          norm[iC]+=n2x; norm[iC+1]+=n2y; norm[iC+2]+=n2z;
          norm[iD]+=n2x; norm[iD+1]+=n2y; norm[iD+2]+=n2z;
          norm[iA]+=n2x; norm[iA+1]+=n2y; norm[iA+2]+=n2z;
        }
      }
    }
    for(let o=0;o<norm.length;o+=3) {
      const nx=norm[o], ny=norm[o+1], nz=norm[o+2];
      const lenSq=nx*nx+ny*ny+nz*nz;
      if(lenSq>1e-20) {
        const inv=1/Math.sqrt(lenSq);
        norm[o]=nx*inv;
        norm[o+1]=ny*inv;
        norm[o+2]=nz*inv;
      } else {
        norm[o]=0;
        norm[o+1]=1;
        norm[o+2]=0;
      }
    }
  }

  // The case swings relative to the torso. Constrain the final mesh in
  // its own moving frame, after contact and lift have displaced the pleats.
  // Follow the leather pad, walnut box, projecting palette and brush fan.
  private clearPack(pack:THREE.Object3D) {
    pack.updateMatrix();
    const inv=this.packLocal.copy(pack.matrix).invert(),q=this.probe;
    const p=this.geometry.attributes.position as THREE.BufferAttribute;
    const pos=p.array as Float32Array;
    for(let i=0,o=0;i<p.count;i++,o+=3) {
      const px=pos[o], pz=pos[o+2];
      if(Math.abs(px)>.75 || pz<.14) continue;
      q.set(px,pos[o+1],pz).applyMatrix4(inv);
      const depth=packDepth(q.x,q.y);
      if(q.z<=depth) continue;
      q.z=depth;
      q.applyMatrix4(pack.matrix);
      pos[o]=q.x;
      pos[o+1]=q.y;
      pos[o+2]=q.z;
    }
  }

  // Pose and render use the same mesh. Solve in world coordinates after
  // banking, then carry the correction back into the moving torso frame.
  private drape(contacts:ClothContacts,dt:number,flight:number) {
    const torso=this.parent!,body=torso.parent!;
    body.updateMatrix();
    torso.updateMatrix();
    this.world.multiplyMatrices(body.matrix,torso.matrix);
    this.local.copy(this.world).invert();
    contacts.begin(body.position,1.23+1.43*flight);
    const p=this.geometry.attributes.position as THREE.BufferAttribute;
    const pos=p.array as Float32Array;
    const q=this.probe,width=columns+1;
    const release=dt>0 && Number.isFinite(dt) ? Math.exp(-Math.min(dt,.25)*13) : 0;
    const m=this.local.elements, lift=this.rise;
    for(let side=0;side<2;side++) {
      const start=(side*(rows+collar+1)+collar+1)*width,end=start+rows*width;
      // Let the elbow follow the tip. Keep the shoulder anchored and
      // ease the panel back out as soon as the obstacle passes behind.
      const sign=side ? 1 : -1;
      let target=0;
      if(flight>0) {
        const eo=(end-1)*3;
        const endX=pos[eo];
        q.set(endX,pos[eo+1],pos[eo+2]).applyMatrix4(this.world);
        contacts.foldWing(q);
        q.applyMatrix4(this.local);
        target=max(0,sign*(endX-q.x));
      }
      const tuck=this.tuck[side]=max(target,this.tuck[side]*release);
      let touched=false;
      for(let i=start;i<end;i++) {
        const o=i*3;
        q.set(pos[o],pos[o+1],pos[o+2]);
        if(tuck>.001) {
          const reach=smoothstep(sign*q.x,.34,1.95);
          q.x-=sign*min(.84*tuck*reach,max(0,sign*q.x-.35));
          q.z+=.23*tuck*reach;
          q.y-=.24*tuck*reach;
        }
        q.applyMatrix4(this.world);
        if(flight>0) contacts.foldWing(q);
        const x=q.x,y=q.y,z=q.z;
        contacts.project(q);
        let dy=q.y-y;
        if(flight>0 || x!==q.x || z!==q.z) {
          // Fold the width against the wall, leaving the collar attached.
          q.y=y;
          q.applyMatrix4(this.local);
          pos[o]=q.x;
          pos[o+1]=q.y;
          pos[o+2]=q.z;
        }
        dy=max(dy,lift[i]*release);
        if(dy<.0003) dy=0;
        this.relief[i]=dy;
        if(dy) touched=true;
      }
      if(!touched) {lift.fill(0,start,end);continue;}
      // A stair nose or ridge can land between two particles. Spread
      // support up the pleat and across adjacent seams before publishing.
      const r=this.relief;
      for(let i=end-1;i>=start;i--) {
        if(i+width<end) r[i]=max(r[i],r[i+width]-.022);
        if(i%width<columns) r[i]=max(r[i],r[i+1]-.027);
      }
      for(let i=start;i<end;i++) {
        if(i%width) r[i]=max(r[i],r[i-1]-.027);
        if(i>=start+width) r[i]=max(r[i],r[i-width]-.033);
        const dy=lift[i]=r[i];
        if(!dy) continue;
        const o=i*3;
        let x=pos[o]+dy*m[4],y=pos[o+1]+dy*m[5],z=pos[o+2]+dy*m[6];
        // Keep a continuous join below the paint box. Widen the train
        // progressively across the fold instead of snapping the inner
        // edge sideways as a vertex crosses the lip of the palette.
        const gather=smoothstep(dy,0,.1)*smoothstep(y,-.36,-.17)*smoothstep(z,.165,.27)*
          (1-smoothstep(z,.477,.625))*(1-smoothstep(Math.abs(x),.26,.52));
        if(gather>0) {
          x+=((side ? 1 : -1)*.319-.66*x)*gather;
          q.set(x,y,z).applyMatrix4(this.world);
          contacts.project(q);
          q.applyMatrix4(this.local);
          x=q.x;y=q.y;z=q.z;
        }
        pos[o]=x;
        pos[o+1]=y;
        pos[o+2]=z;
      }
    }
  }
}
