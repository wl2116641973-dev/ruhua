import {BufferGeometry, Float32BufferAttribute, Vector3 as V, Color, Mesh, Group, Matrix4, Quaternion, MathUtils} from 'three';
import {Atelier, Finish} from './Atelier';

// The cage is authored in mm. Order around a section: back of hand
// (radial to ulnar), little-finger edge, palm, thumb edge. Finger roots
// share their web vertices; the thumb branches from a hole in the palm.
type Pose='relaxed'|'brush'|'board';
type Loop=number[];
const skin=0xf0a675;
const {cos,sin,PI}=Math;
const vec=(a:number[])=>new V(a[0],a[1],a[2]);
const blend=(a:V,b:V,t:number)=>a.clone().lerp(b,t);
const mean=(p:V[])=>p.reduce((a,b)=>a.add(b),new V()).divideScalar(p.length);

class Cage {
  points:V[]=[];
  faces:Loop[]=[];
  warmth:number[]=[];
  bend:number[]=[];
  uv:number[][]=[];
  add(p:V,w=0,u=1,v=0,bend=0) {this.bend.push(bend);this.uv.push([u,v]);this.warmth.push(w);return this.points.push(p)-1;}
  bridge(a:Loop,b:Loop,hole=-1) {
    for(let i=0;i<a.length;i++){
      if(hole>=0 && (i===hole||i===hole+1))continue;
      const j=(i+1)%a.length;
      this.faces.push([a[i],a[j],b[j],b[i]]);
    }
  }
  // Catmull-Clark, with cubic boundary rules on the cuff opening.
  divide(border:Loop) {
    const P=this.points,F=this.faces,n=P.length;
    const links:Map<number,number>[]=P.map(()=>new Map());
    const around:number[][]=P.map(()=>[]);
    const next:Loop[]=[];
    const average=(ids:Loop)=>this.add(mean(ids.map(i=>P[i])),ids.reduce((v,i)=>v+this.warmth[i],0)/ids.length,
      ids.reduce((v,i)=>v+this.uv[i][0],0)/ids.length,ids.reduce((v,i)=>v+this.uv[i][1],0)/ids.length,
      ids.reduce((v,i)=>v+this.bend[i],0)/ids.length);
    for(const f of F) {
      const mid=average(f);
      const edges=f.map((i,k)=>{
        const j=f[(k+1)%f.length];
        around[i].push(mid);
        let e=links[i].get(j);
        if(e===undefined) {
          e=average([i,j]);links[i].set(j,e);links[j].set(i,e);
          around[e]=[mid];
        } else {
          P[e].multiplyScalar(.5).addScaledVector(P[mid],.25).addScaledVector(P[around[e][0]],.25);
          around[e].push(mid);
        }
        return e;
      });
      f.forEach((i,k)=>next.push([i,edges[k],mid,edges[(k+f.length-1)%f.length]]));
    }
    const smooth:V[]=[];
    for(let i=0;i<n;i++){
      const peers=[...links[i].keys()],m=peers.length;
      const ends=peers.filter(j=>around[links[i].get(j)!].length===1);
      if(!m) {smooth.push(P[i]);continue;}
      smooth.push(ends.length ? blend(P[i],mean(ends.map(j=>P[j])),.25) :
        P[i].clone().multiplyScalar(m-2).add(mean(peers.map(j=>P[j]))).add(mean(around[i].map(j=>P[j]))).divideScalar(m));
    }
    for(let i=0;i<n;i++) P[i]=smooth[i];
    this.faces=next;
    return border.flatMap((i,k)=>[i,links[i].get(border[(k+1)%border.length])!]);
  }
  geometry(reverse:boolean) {
    const g=new BufferGeometry(),ix:number[]=[];
    for(const [a,b,c,d] of this.faces) ix.push(a,b,c,a,c,d);
    g.setIndex(reverse?ix.reverse():ix);
    g.setAttribute('position',new Float32BufferAttribute(this.points.flatMap(p=>p.clone().multiplyScalar(.001).toArray()),3));
    g.setAttribute('uv',new Float32BufferAttribute(this.uv.flat(),2));
    g.computeVertexNormals();
    return g;
  }
}

// MCP, PIP, DIP and pulp centres. Take the weight on the pads, leaving
// the outer fingers progressively more relaxed. The board's face is +Z.
const poses={
  relaxed:[
    [[3,34,-250],[0,36,-282],[-8,36,-302],[-16,35,-315]],
    [[5,10,-254],[1,11,-289],[-10,11,-310],[-21,10,-320]],
    [[3,-14,-251],[-1,-14,-283],[-14,-14,-301],[-26,-13,-309]],
    [[-2,-35,-241],[-6,-37,-266],[-18,-37,-280],[-29,-36,-286]],
    [[-35,38,-204],[-43,53,-224],[-47,55,-243],[-48,51,-254]]],
  // +Y runs towards the nib. Keep index and middle pads opposed to
  // the thumb while the two shorter fingers curl clear of the wood.
  brush:[
    [[57,81,-28],[30,94,-33],[9,91,-27],[0,81,-18.8]],
    [[35,65,-39],[5,65,-40],[-13,59,-25],[-18.3,55,-6]],
    [[16,43,-42],[-10,36,-37],[-23,34,-20],[-20,30,-2]],
    [[5,20,-37],[-13,12,-31],[-23,9,-17],[-21,7,-4]],
    [[75,53,23],[51,58,28],[27,65,26],[6,67,21]]],
  board:[
    [[-211,-159,-40],[-206,-128,-34],[-201,-107,-26],[-197,-93,-20.45]],
    [[-188,-163,-43],[-180,-129,-35],[-173,-108,-26],[-169,-92,-20.82]],
    [[-166,-171,-44],[-155,-141,-35],[-147,-122,-27],[-142,-108,-20.17]],
    [[-147,-184,-43],[-136,-160,-34],[-130,-144,-27],[-126,-133,-18.88]],
    [[-241,-201,-22],[-248,-184,-5],[-241,-168,25.5],[-209,-160,25.9]]]
};
const profiles={
  relaxed:{wrist:[0,0,-171],width:[0,1,0],normal:[1,0,0]},
  brush:{wrist:[79,10,0],width:[.69,.72,0],normal:[.23,-.22,-1]},
  board:{wrist:[-218,-233,-69],width:[-.88,.47,0],normal:[.08,.15,-1]}
};
const blush=new Color(0xe88967);
const radius=[11.45,11.9,11.1,9.5,14.7];

function sculpt(a:Atelier,pose:Pose) {
  const cage=new Cage(),left=pose==='board',sign=left?-1:1;
  const {wrist,width,normal}=profiles[pose];
  const O=vec(wrist),W=vec(width).normalize(),N=vec(normal).normalize();
  const D=new V().crossVectors(W,N).multiplyScalar(sign).normalize();
  const digits=poses[pose].map(path=>path.map(vec));
  const roots=digits.slice(0,4).map(p=>p[0]);
  const palm=(t:number,w:number,d:number)=>{
    const loop:Loop=[];
    for(let i=0;i<20;i++){
      const j=i<10?i:18-i;
      const h=Math.min(1,Math.max(0,j/8)),s=i===19||i===9?0:i<9?1:-1;
      const angle=(i-4)*PI/10;
      const p=O.clone().addScaledVector(W,-w*sin(angle)).addScaledVector(N,d*cos(angle));
      const u=h*4-.5,k=Math.max(0,Math.min(2,Math.floor(u)));
      const end=blend(roots[k],roots[k+1],u-k);
      const pad=s<0 ? 1+.36*Math.exp(-((h-.17)**2)/.05)+.15*h : 1;
      const q=blend(p,end,t).addScaledVector(N,t*d*s*pad*(.83+.17*sin(PI*h)));
      if(s>0&&j%2) q.addScaledVector(N,2.8*t);
      if(pose==='brush')q.z-=6*sin(t*PI);
      if(pose==='board')q.z+=7*sin(t*PI);
      loop.push(cage.add(q,s>0?.2*t:.08,1,0,Math.max(0,1-t/.43)));
    }
    return loop;
  };
  const rows=[palm(0,36,30),palm(.18,39,32),palm(.43,44,29),palm(.64,48,23),palm(.94,49,15)];
  for(let i=0;i<4;i++)cage.bridge(rows[i],rows[i+1],i===1||i===2?16:-1);
  const end=rows[4],seams=[end[19],...([2,4,6].map(j=>cage.add(mean([cage.points[end[j]],cage.points[end[18-j]]]),.6))),end[9]];
  const thumb=[rows[3][16],rows[2][16],rows[1][16],rows[1][17],rows[1][18],rows[2][18],rows[3][18],rows[3][17]];
  for(let i=0;i<5;i++){
    const j=2*i,isThumb=i===4,r=radius[i]*(pose==='brush'&&!isThumb?.92:1),path=digits[i];
    let last=isThumb?thumb:[end[j],end[j+1],end[j+2],seams[i+1],end[16-j],end[17-j],end[18-j],seams[i]];
    const [base,pip,dip,tip]=path;
    let side=isThumb?D.clone():W.clone();
    let station=0;
    const ring=(center:V,dir:V,size:number,depth:number,warm:number)=>{
      station++;
      dir.normalize();
      side.addScaledVector(dir,-side.dot(dir)).normalize();
      const back=new V().crossVectors(dir,side).multiplyScalar(sign);
      const loop:Loop=[];
      for(let k=0;k<8;k++) {
        const theta=(k-1)*PI/4;
        const c=cos(theta),s=-sin(theta);
        const p=center.clone().addScaledVector(side,s*r*size*1.108)
          .addScaledVector(back,c*r*depth*(c<0?1.16:1.05));
        // Opposed thumbs turn the nail outwards, away from the contact pad.
        const dorsal=!isThumb ? c : pose==='brush' ? -.64*c-.768*s :
          left ? .22*c-.975*s : -.9*s+.435*c;
        loop.push(cage.add(p,warm,1-dorsal,station));
      }
      cage.bridge(last,loop);last=loop;
    };
    const a1=pip.clone().sub(base).normalize(),a2=dip.clone().sub(pip).normalize(),a3=tip.clone().sub(dip).normalize();
    if(isThumb){
      const center=mean(thumb.map(k=>cage.points[k]));
      side.copy(cage.points[thumb[7]]).sub(cage.points[thumb[3]]).normalize();
      
      const first=thumb.map(k=>cage.add(cage.points[k].clone().sub(center).multiplyScalar(.87).add(base),.12));
      cage.bridge(last,first);last=first;
    }
    ring(blend(base,pip,isThumb?.5:.43),a1,1.02,1.08,.12);
    ring(blend(base,pip,.7),a1,.96,.97,.18);
    ring(pip,blend(a1,a2,.5),1.015,1.06,.67);
    ring(blend(pip,dip,.35),a2,.915,.94,.27);
    ring(blend(pip,dip,.74),a2,.86,.88,.15);
    ring(dip,blend(a2,a3,.5),.915,.925,.56);
    ring(blend(dip,tip,.32),a3,.845,.88,.36);
    ring(blend(dip,tip,.5),a3,.85,.89,.37);
    ring(tip,a3,.84,.87,.54);
    ring(tip.clone().addScaledVector(a3,r*.49),a3,.735,.72,.6);
    ring(tip.clone().addScaledVector(a3,r*.71),a3,.54,.53,.54);
    ring(tip.clone().addScaledVector(a3,r*.86),a3,.29,.27,.52);
    const cap=cage.add(tip.clone().addScaledVector(a3,r*.91),.5,1,13);
    for(let k=0;k<8;k+=2)cage.faces.push([last[k],last[k+1],last[(k+2)%8],cap]);
  }
  let edge=rows[0];
  if(pose==='relaxed'){
    let next=edge;
    for(const [z,w,d] of [[-136,41,38],[-95,51,49],[-54,59,57],[-14,63,62],[17,60,57],[41,45,42],[55,17,15]]){
      const loop=Array.from({length:20},(_,i)=>{
        const t=(i-4)*PI/10;
        return cage.add(new V(d*cos(t),-w*sin(t),z));
      });
      cage.bridge(loop,next);next=loop;
    }
    edge=next;
  }
  edge=cage.divide(cage.divide(edge));
  const g=cage.geometry(left);
  // Soft colour accents at joints, peach nail beds, ochre in the webs.
  let id=0;
  a.add(g,skin,Finish.Hand,(c,p)=>{
    const heat=cage.warmth[id++];
    c.lerp(blush,heat*.73);
    if(pose==='relaxed') c.multiplyScalar(1-.46*MathUtils.smoothstep(p.z,-.06,.035));
  });
  return {edge,weights:cage.bend,origin:O.multiplyScalar(.001),D,left};
}

// The grip is rigid in tool space. Loft a living forearm to its exact
// subdivided boundary instead of burying two spherical caps in each other.
export function* dressHands(a:Atelier,left:Group,right:Group,board:Mesh,brush:Mesh) {
  sculpt(a,'relaxed');
  const free=a.finish(right,'前臂 · 放松的手');
  const mirror=free.clone();
  mirror.geometry=free.geometry.clone();
  left.add(mirror);
  yield;
  const holdBoard=makeGrip(a,left,board,'board');
  yield;
  return [holdBoard,makeGrip(a,right,brush,'brush')];
}

// All three poses use the same face ordering through the wrist. Interpolate
// phalanges in a palm-aligned frame, then roll the palm as a whole. This
// keeps the hand from collapsing if a gesture starts with the palm up.
function handOff(free:Mesh,held:Mesh,origin:V,pose:'board'|'brush',D:V,weights:number[]) {
  const geometry=free.geometry,rest=geometry.attributes.position.clone();
  const normals=geometry.attributes.normal.clone();
  const target=held.geometry.attributes.position.clone();
  const from=geometry.index!.array,to=held.geometry.index!.array;
  const map=new Int32Array(rest.count).fill(-1);
  for(let j=0;j<to.length;j++)map[from[j]]=to[pose==='board'?to.length-1-j:j];
  const normal=vec(profiles[pose].normal).normalize();
  const width=vec(profiles[pose].width).normalize();
  normal.addScaledVector(width,-width.dot(normal)).normalize();
  const palm=new Matrix4().makeBasis(normal,width,D.clone().negate());
  const inv=palm.clone().invert(),m=new Matrix4(),rot=new Quaternion(),identity=new Quaternion();
  const pos=geometry.attributes.position,p=new V(),q=new V();
  const twist=new Quaternion(),swing=new Quaternion(),ring=new Quaternion();
  let dirty=false;
  return (weight:number,toolInArm:Matrix4)=>{
    if(!weight){
      if(dirty) {
        pos.array.set(rest.array);geometry.attributes.normal.array.set(normals.array);
        pos.needsUpdate=geometry.attributes.normal.needsUpdate=true;
        dirty=false;
      }
      return;
    }
    dirty=true;
    rot.setFromRotationMatrix(m.multiplyMatrices(toolInArm,palm)).normalize();
    rot.slerp(identity,1-weight);
    // Let pronation unwind along the entire forearm. Distribute flexion
    // around the joint, not across one row of vertices at the wrist seam.
    twist.set(0,0,rot.z,rot.w).normalize();
    swing.copy(rot).multiply(ring.copy(twist).invert());
    // The tool is hidden during release. Let the fingers open without
    // carrying the full relative rotation of the retreating tool.
    if(pose==='brush')swing.rotateTowards(identity,Math.max(0,swing.angleTo(identity)-.32));
    // Limit rotation across the short wrist crease during a cancelled dip.
    // Carry the remaining swing along the forearm to avoid folding the skin.
    const bend=pose==='brush'?Math.min(.34,.28/Math.max(.01,swing.angleTo(identity))):.34;
    for(let i=0;i<map.length;i++){
      p.fromBufferAttribute(rest,i);
      const travel=MathUtils.smoothstep(-p.z,.025,.171);
      const reach=p.z+.171;
      if(map[i]>=0){
        q.fromBufferAttribute(target,map[i]).sub(origin).applyMatrix4(inv);
        p.z=reach;
        p.lerp(q,weight).applyQuaternion(twist);
        p.applyQuaternion(ring.identity().slerp(swing,1-bend*weights[map[i]]));
        p.z-=.171+.056*weight;
      } else {
        p.z=0;
        p.applyQuaternion(ring.identity().slerp(twist,travel));
        p.applyQuaternion(ring.identity().slerp(swing,(1-bend)*(1-MathUtils.smoothstep(reach,0,.085))));
        p.z+=reach-.171-.056*weight*travel;
      }
      pos.setXYZ(i,p.x,p.y,p.z);
    }
    pos.needsUpdate=true;
    geometry.computeVertexNormals();
  };
}

function makeGrip(a:Atelier,joint:Group,tool:Mesh,pose:'board'|'brush') {
  const {edge,weights,origin,D,left}=sculpt(a,pose);
  const hand=a.finish(tool,left?'托板 · 掌弓与拇指':'握笔 · 虎口');
  const transfer=handOff(joint.children[0] as Mesh,hand,origin,pose,D,weights);
  const geo=new BufferGeometry(),n=edge.length;
  const sections=[
    [0,0],[.012,.033],[.029,.035],[.055,.039],[.085,.045],[.122,.052],
    [.162,.059],[.20,.062],[.224,.063],[.246,.06],[.265,.05],[.28,.034],[.288,.017],[.29,.001]
  ];
  const uv:number[]=[],ix:number[]=[];
  sections.forEach((_,j)=>{
    for(let i=0;i<n;i++){
      uv.push(i/n,j/sections.length);
      if(!j)continue;
      const k=j*n+i,l=j*n+(i+1)%n;
      ix.push(k,l,l-n,k,l-n,k-n);
    }
  });
  geo.setAttribute('position',new Float32BufferAttribute(new Float32Array(uv.length/2*3),3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setIndex(left?ix.reverse():ix);
  a.add(geo,skin,Finish.Skin,(c,p,u,v)=>c.multiplyScalar(1-.48*MathUtils.smoothstep(v,.41,.83)));
  const arm=a.finish(joint,'写生 · 前臂与腕骨');
  arm.visible=arm.matrixAutoUpdate=false;
  const out=arm.geometry.attributes.position,base=hand.geometry.attributes;
  const along=new V(),offset=new V(),q=new Quaternion(),shift=new V(),local=new Matrix4(),localToolInverse=new Matrix4(),tangent=new V();
  // Split wrist flexion across both sides of the crease. The tool-space
  // pads stay fixed. Rest positions prevent cumulative drift on long stops.
  const flex: {k:number;rest:V;normal:V;weight:number}[]=[];

  for(let k=0;k<base.position.count;k++){
    const rest=new V().fromBufferAttribute(base.position,k).sub(origin);
    const weight=weights[k];
    if(weight>0)
      flex.push({k,rest,weight,normal:new V().fromBufferAttribute(base.normal,k)});
  }
  const turn=new Quaternion(),identity=new Quaternion();
  const rot=new Quaternion();
  arm.frustumCulled=false;
  return (weight:number)=>{
    if(weight<=.28){transfer(0,arm.matrix);return;}
    const upper=joint.parent!;
    upper.updateMatrix();joint.updateMatrix();tool.updateMatrix();
    local.multiplyMatrices(upper.matrix,joint.matrix);
    arm.matrix.copy(local).invert().multiply(tool.matrix);
    if(weight<=.999){
      transfer(MathUtils.smoothstep(weight,.28,1),arm.matrix);
      return;
    }
    arm.matrixWorldNeedsUpdate=true;
    along.setFromMatrixPosition(local.premultiply(localToolInverse.copy(tool.matrix).invert())).sub(origin).normalize();
    q.setFromUnitVectors(tangent.copy(D).negate(),along);
    const bend=Math.min(.35,.34/Math.max(.01,q.angleTo(identity)));
    for(const {k,rest,normal,weight} of flex){
      turn.identity().slerp(q,weight*bend);
      offset.copy(rest).applyQuaternion(turn).add(origin);
      base.position.setXYZ(k,offset.x,offset.y,offset.z);
      offset.copy(normal).applyQuaternion(turn);
      base.normal.setXYZ(k,offset.x,offset.y,offset.z);
    }
    base.position.needsUpdate=base.normal.needsUpdate=true;
    for(let j=0;j<sections.length;j++){
      const [dist,rad]=sections[j],w=MathUtils.smoothstep(dist,0,.09);
      rot.identity().slerp(q,(1-bend)*w);
      // Ease from the palm tangent into the ulna, retaining the elbow anchor.
      const arc=.48*(1-MathUtils.smoothstep(dist,0,.09));
      shift.copy(along).lerp(tangent,arc).normalize().multiplyScalar(dist).add(origin);
      for(let i=0;i<n;i++){
        offset.fromBufferAttribute(base.position,edge[i]).sub(origin).applyQuaternion(rot);
        if(j)offset.setLength(MathUtils.lerp(offset.length(),rad,Math.min(1,dist/.05)));
        offset.add(shift);
        out.setXYZ(j*n+i,offset.x,offset.y,offset.z);
      }
    }
    out.needsUpdate=true;
    arm.geometry.computeVertexNormals();
    const normals=arm.geometry.attributes.normal;
    edge.forEach((k,i)=>{
      offset.fromBufferAttribute(base.normal,k);
      normals.setXYZ(i,offset.x,offset.y,offset.z);
    });
  };
}
