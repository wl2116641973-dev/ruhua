import { nearClue, pondClues } from '../data/clues';
import { GardenStrokes } from './GardenStrokes';
import * as T from 'three';
import { MonetCG,monetCues } from '../gameplay/MonetCG';
import { grovePaint } from '../shaders/GrovePaint';
import { wood,crown } from './GroveGeometry';
import { models } from './GroveModels';
import type { MonetWorld } from './MonetWorld';
import { bank,clearPlot,path,soil } from './GardenTerrain';

type Species=keyof typeof models;
export type GardenTree={x:number;z:number;size:number;radius:number;species:Species;
  base:number;height:number;angle:number;width:number;colour:number};
const {sin,cos,abs,hypot,PI}=Math;
const species={
  willow:{label:'垂柳',wood:'willowWood',leaf:'ashLeaf',tones:[0x94ba58,0x8eae50,0x6fad72,0xb1c865]},
  oak:{label:'夏栎',wood:'oakWood',leaf:'oakLeaf',tones:[0x58864e,0x398565,0x638d4a,0x4e8965]},
  poplar:{label:'银杨',wood:'birchWood',leaf:'aspenLeaf',tones:[0x9dbd76,0x8db88b,0x7db68e,0xb0c979]},
  blossom:{label:'春海棠',wood:'oakWood',leaf:'aspenLeaf',tones:[0xfaabae,0xe98da8,0xffcab2,0xf5b3cd]},
  ash:{label:'白蜡',wood:'willowWood',leaf:'ashLeaf',tones:[0xd8bb57,0x86a444,0xa4bc54,0xacc75c]},
} as const;
function* plantSpecies(garden:MonetWorld,kind:Species,paint:GardenStrokes) {
  const trees=garden.trees.filter(t=>t.species===kind);
  if(!trees.length)return;
  const model=models[kind],form=species[kind],maps=garden.finishes;
  const woodPaint=grovePaint(garden,maps[form.wood].value,true,kind==='willow',false);
  const leafPaint=grovePaint(garden,maps[form.leaf].value,false,kind==='willow',kind==='blossom');
  const placement=new T.Object3D();
  const rows=trees.map(t=>{
    placement.position.set(t.x,t.base,t.z);
    placement.scale.set(t.width,t.height/model.height,t.width);
    placement.rotation.y=t.angle;
    placement.updateMatrix();
    const sphere=new T.Sphere(new T.Vector3(t.x,t.base+t.height*.5,t.z),
      hypot(t.height*.56,model.spread*t.width)+1.4);
    return {tree:t,matrix:placement.matrix.clone(),sphere,colour:new T.Color(t.colour)};
  });
  const count=trees.length;
  const trunkColour=new T.Color(kind==='poplar'?0xbabcae:kind==='willow'?0x776347:0x856650);
  const reflected=new T.Sphere();
  for(const far of [false,true]) {
    const season=new T.InstancedBufferAttribute(new Float32Array(count*2),2).setUsage(T.DynamicDrawUsage);
    const batch=(geo:T.BufferGeometry,bark:boolean)=>{
      geo.setAttribute('season',season);
      const mesh=new T.InstancedMesh(geo,bark?woodPaint:leafPaint,count);
      mesh.name=form.label+(bark?' · 枝干':' · 叶簇')+(far?' · 远景':'');
      mesh.userData.grove={kind,far,bark};
      mesh.layers.enable(1);
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
      for(let i=0;i<count;i++){
        mesh.setMatrixAt(i,rows[i].matrix);
        mesh.setColorAt(i,bark?trunkColour:rows[i].colour);
      }
      mesh.visible=!far;
      garden.group.add(mesh);
      return mesh;
    };
    const trunk=batch(wood(model,far),true);
    yield;
    const leaves=batch(crown(model,far),false);
    yield;
    if(far) {
      const spray=leaves.geometry.getAttribute('spray');
      for(let i=0;i<rows.length;i++){
        paint.trunk(rows[i].tree,rows[i].matrix,trunk.geometry);
        paint.crown(rows[i].tree,rows[i].matrix,spray);
        if(i%64===63)yield;
      }
    }
    if(kind==='willow' && !far) {
      const p=leaves.geometry.getAttribute('position'),tip=new T.Vector3();
      let rowIdx=0;
      for(const row of rows) {
        if(!(rowIdx++%4)) yield;
        for(let i=0;i<p.count;i+=4) {
          if(p.getY(i)>2.5)continue;
          tip.fromBufferAttribute(p,i).applyMatrix4(row.matrix);
          if(tip.y<soil(tip.x,tip.z)+2.42)garden.touch.tip(tip.x,tip.y,tip.z);
        }
      }
    }
    // The reflection uses the same eye distance, morph and animation phase.
    // Pack matrices only when the set of visible trees changes.
    const active=new Int32Array(count).fill(-1);
    const root=new T.Vector3();
    garden.detail.cover((eye,frustum)=>{
      let n=0,dirty=false,seasonDirty=false;
      for(let i=0;i<count;i++){
        const {sphere,matrix,tree,colour}=rows[i],d=eye.distanceTo(sphere.center);
        const split=39+tree.size*6;
        if((d>=split)!==far || d>180+sphere.radius)continue;
        if(!frustum.intersectsSphere(sphere)){
          reflected.copy(sphere);reflected.center.y*=-1;
          if(!frustum.intersectsSphere(reflected))continue;
        }
        if(active[n]!==i){
          active[n]=i;dirty=true;
          trunk.setMatrixAt(n,matrix);leaves.setMatrixAt(n,matrix);
          leaves.setColorAt(n,colour);
        }
        const life=Math.fround(garden.growthAt(root.set(tree.x,tree.base,tree.z)));
        const lod=far?1:Math.fround(T.MathUtils.smoothstep(d,split*.58,split));
        if(season.getX(n)!==life || season.getY(n)!==lod) {
          season.setXY(n,life,lod);
          seasonDirty=true;
        }
        n++;
      }
      trunk.visible=leaves.visible=!!n;
      trunk.count=leaves.count=n;
      if(!n)return;
      if(seasonDirty) season.needsUpdate=true;
      if(dirty)trunk.instanceMatrix.needsUpdate=leaves.instanceMatrix.needsUpdate=leaves.instanceColor!.needsUpdate=true;
    });
  }
}

// Reserve the real dolly path, including its forward sightline near the
// studio and pavilion. The flight test separately checks the final meshes.
function corridor(){
  const cam=new T.PerspectiveCamera(59,16/9,.055,460),cg=new MonetCG(cam);
  const samples:T.Vector3[]=[];
  for(let i=0;i<=monetCues.registered*20;i++) {
    cg.update(i?1/20:0);
    if(cam.position.y>41)continue;
    samples.push(cam.position.clone());
    for(const t of [2,4,6])samples.push(cam.getWorldDirection(new T.Vector3()).multiplyScalar(t).add(cam.position));
  }
  return samples;
}
export function* grove(garden:MonetWorld) {
  let seed=189901;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const picks:Species[]=['oak','ash','oak','poplar','ash','oak','poplar','blossom'];
  const track=corridor();
  function plant(kind:Species,x:number,z:number,size:number) {
    const base=soil(x,z);
    if(base<.2 || hypot(x+68,z-61)<12 || (x> -68 && x< -39 && abs(z-61+(x+68)*.37)<6.1))return;
    if(garden.trees.some(t=>(x-t.x)**2+(z-t.z)**2<(1.58*(size+t.size))**2))return;
    const model=models[kind],form=species[kind];
    const width=size*(.91+.19*rnd()),height=size*model.height*(.94+.14*rnd());
    // Cover the flared collar and the bent spine through shoulder height.
    // Use a single circular obstacle so the existing slide solver cannot
    // catch the traveller in the seam between consecutive trunk sections.
    const radius=Math.max(model.foot*1.74,kind==='blossom'?.46:0)*width,angle=rnd()*PI*2;
    const reach=width*model.spread;
    if(nearClue(pondClues,x,z,1.45+reach)) return;
    const margin=kind==='willow'?.96:.58;
    const slopeLimit=kind==='willow'?2.84:kind==='blossom'?1.23:1.93;
    // Protect the lens and the space directly in front of it. A sloping
    // bank must not swallow a low spray, even at the far LOD's full span.
    for(const p of track){
      if(p.y>base+height+1.25)continue;
      const r=p.y<base+(kind==='willow'?1:slopeLimit)*size-.6?radius+1:reach+margin+1.13;
      if((p.x-x)**2+(p.z-z)**2<r*r)return;
    }
    for(let j=0;j<20;j++) {
      const a=j*PI*.1;
      const rim=reach+margin;
      if(soil(x+rim*sin(a),z+rim*cos(a))>base+slopeLimit*size-.16 ||
        soil(x+.58*rim*sin(a),z+.58*rim*cos(a))>base+slopeLimit*size-.16 ||
        soil(x+model.foot*width*1.77*sin(a),z+model.foot*width*1.77*cos(a))<base-.52*size)return;
    }
    const colour=form.tones[Math.floor(rnd()*form.tones.length)];
    garden.trees.push({species:kind,x,z,size,radius,base,height,angle,width,colour});
    if(abs(x)<122 && abs(z)<122) {
      garden.solids.trunk(x,z,base-size,base+Math.max(2.5,.49*height),radius);
      garden.leaves.add(x,z,base+slopeLimit*size,base+height,reach);
    }
  }
  // Set the dark masses behind the two bridgeheads, then lace pale shoots
  // and flowering trees into their margins. Keep an open central inlet.
  const banks:[Species,number,number,number][]=[
    ['willow',-10.5,-6.8,1.19],['willow',10.6,5.5,1.22],['willow',-10.5,12,1.17],
    ['willow',8.3,-10.8,1.15],['willow',-8.7,-15,1.01],['willow',10.2,18,1.08],
    ['oak',-15.7,-9.6,1.49],['oak',14.6,-5.9,1.36],['oak',-15,6.4,1.24],
    ['ash',-12.2,-16,1.19],['ash',15.3,11.2,1.32],['ash',-16,17,1.17],
    ['poplar',-18.2,-14,1.36],['poplar',-20,-9,1.06],['poplar',18.1,6.3,1.32],
    ['poplar',13,-15.4,1.19],['poplar',-19.5,11,1.14],
    ['blossom',-10.1,4.1,1.04],['blossom',10.7,-4.6,.94],['blossom',10.5,12.1,1.07],
    ['blossom',-14.2,12.7,1.04],['blossom',-12.8,-11.7,.9],
    ['willow',-71,-33.5,1.25],['willow',-70,-61,1.16],['willow',-57,-59,1.16],
    ['willow',43,53,1.13],['willow',67,63,1.3],['willow',43,27,1.21],
  ];
  for(const row of banks)plant(...row);
  yield;
  // A broken poplar avenue, mixed orchard and drifts of young trees.
  for(let i=0;i<16;i++) {
    plant(i%4===2?'ash':'poplar',-29+sin(i*.48)*4,12+i*5.62,1.02+.36*rnd());
    if(i<4 || i>9)plant('poplar',32+i*3.82,-29+3.6*sin(i*.5),1.08+.31*rnd());
    for(let j=0;j<4;j++){
      const x=29+i*4.82+1.65*rnd(),z=-19+j*5.27+1.83*rnd();
      if(path(x,z)>1.46)plant((i+j*3)%5?'blossom':j%2?'oak':'ash',x,z,.81+.37*rnd());
    }
    yield;
  }
  for(let i=0;i<1380;i++) {
    if(i%12===0)yield;
    const x=230*rnd()-115,z=230*rnd()-115;
    if(hypot(x,z)<19 || path(x,z)<1.93 || bank(x,z)<1 || !clearPlot(x,z,2))continue;
    const kind=picks[Math.floor(rnd()*picks.length)];
    const s=.94+1.03*rnd();
    plant(kind,x,z,s);
    if(i%3===0) {
      const a=rnd()*2*PI,u=x+5.6*sin(a),v=z+5.6*cos(a);
      if(hypot(u,v)>18 && path(u,v)>1.85 && bank(u,v)>1 && clearPlot(u,v,2))
        plant(kind==='oak'?'ash':kind==='poplar'?'oak':'blossom',u,v,.84+.4*rnd());
    }
  }
  for(let k=0;k<2;k++)for(let i=0;i<128;i++){
    if(!(i%10))yield;
    const a=i*PI/64+.018*k,r=(125+12*k+5*rnd())/Math.max(abs(sin(a)),abs(cos(a)));
    plant(picks[i%7],r*cos(a),r*sin(a),1.21+1.04*rnd());
  }
  const paint=new GardenStrokes();
  for(const key of Object.keys(species) as Species[])yield* plantSpecies(garden,key,paint);
  yield* paint.mount(garden);
}
