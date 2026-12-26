import * as T from 'three';
import { boughWind } from '../shaders/GrovePaint';
import type { GardenTree } from './GardenGrove';
import { soil } from './GardenTerrain';
import { gardenGrowth,gardenLife } from './GardenWake';
import type { MonetWorld } from './MonetWorld';
import { paintSurfaceSteps,trunkMarks } from './SurfaceStrokes';
import { StrokeBatch } from './StrokeBatch';

const V=T.Vector3;
const tones={
  willow:[0x488568,0x81b866,0xbcd34e,0x9dc275,0x5e9782,0xe1db82],
  blossom:[0xf38ead,0xffd8ca,0xc979a1,0xffc0ce,0xffedcf,0xab8bb0],
  wood:[0x659f93,0x589793,0x95b455,0xabc97d,0x8abb92,0xbdd7a3],
};
const pools=[0x5b9fa9,0x75c4c1,0x7998bb,0x538d88,0xb7d7d4,0x7584b6,0xa09ec6];
const light=[0xffdf97,0xffefc9,0xf5b5b8,0xfff5c4,0xffcca1];

// Use the retained spray centres from the coarse crown. Every selected
// twig therefore exists on both sides of the tree LOD switch.
export class GardenStrokes {
  private leaves=new StrokeBatch(189903);
  private local:number[]=[];

  trunk(tree:GardenTree,m:T.Matrix4,g:T.BufferGeometry){
    if(Math.max(Math.abs(tree.x),Math.abs(tree.z))>127)return;
    trunkMarks(g,m,this.leaves,true,(p,axis,n,local,size,colour)=>{
      this.leaves.dab(p,axis,n,.63*size,.116*size,.066*size,colour,tree.x,tree.z,+(tree.species==='willow'),-1);
      this.local.push(local.x,local.y,local.z,m.elements[5]);
    });
  }

  crown(tree:GardenTree,matrix:T.Matrix4,spray:T.BufferAttribute|T.InterleavedBufferAttribute) {
    const {x,z,species,size}=tree;
    const batch=this.leaves,rand=batch.random;
    const willow=species==='willow',flower=species==='blossom';
    const colours=willow?tones.willow:flower?tones.blossom:tones.wood;
    const near=Math.hypot(x,z)<26;
    const count=near?(willow?805:flower?580:196):willow?210:flower?44:22;
    const p=new V(),local=new V(),axis=new V(),normal=new V();
    for(let i=0;i<count;i++){
      const k=4*Math.floor(rand()*spray.count/4);
      local.fromBufferAttribute(spray,k);
      p.copy(local).applyMatrix4(matrix);
      if(p.y<tree.base+1.15)continue;
      const sun=Math.abs(spray.getW(k));
      normal.set(p.x-x,.08*tree.height,p.z-z).normalize();
      const slant=rand()-.5;
      if(willow) axis.set(.49*slant,-1,.42*slant);
      else axis.set(normal.z,.28+slant*1.3,-normal.x);
      p.addScaledVector(normal,(flower?.121:.149)*size*rand());
      const scale=size*(near?1:1.32)*(.65+.73*rand());
      const length=scale*(willow?.51:flower?.293:.41);
      const width=scale*(willow?.148:flower?.173:.209);
      const tone=colours[Math.floor(rand()*colours.length)];
      const hue=new T.Color(tone).multiplyScalar(.65+.52*sun);
      batch.dab(p,axis,normal,length,width,width*.65,hue,x,z,+willow,rand());
      this.local.push(local.x,local.y,local.z,matrix.elements[5]);
    }
  }

  *mount(garden:MonetWorld) {
    yield;
    const mesh=this.leaves.bake('柳梢、春海棠与林间天光',{
      uniforms:garden.light,
      declarations:`
        uniform float cure,registration;
        attribute vec4 shoot;
        ${gardenGrowth}
        ${boughWind}`,
      vertex:`
        float sap=growth(mark.xy);
        float phase=clock*1.15+mark.x*.69+mark.y*.47;
        float wilt=(1.-sap)*smoothstep(1.9,5.6,shoot.y);
        float drop=wilt*(.18+.15*length(shoot.xz));
        centre.y-=drop*shoot.w;
        centre.xz=mix(centre.xz,mark.xy,.086*wilt);
        vec3 local=shoot.xyz;
        local.y-=drop;
        local.xz*=1.-.086*wilt;
        centre.xz+=boughWind(centre,local,phase,shoot.y,sap,mark.z>.5);
        bool bark=mark.w<0.;
        load=(bark?.62+.38*sap:smoothstep(.13+.53*mark.w,.97,sap))*(1.-smoothstep(.08,.8,registration));
        if(bark){
          load*=1.-smoothstep(16.,29.,distance(centre,cameraPosition));
          pigment*=.46+.54*sap;
        }
        float depth=smoothstep(21.,85.,distance(centre,cameraPosition));
        pigment=mix(pigment,vec3(.39,.59,.53),depth*.63);
        load*=1.-smoothstep(77.,104.,distance(centre,cameraPosition));
      `,
    });
    mesh.geometry.setAttribute('shoot',new T.InstancedBufferAttribute(new Float32Array(this.local),4));
    mesh.layers.enable(1);
    mesh.frustumCulled=false;
    garden.group.add(mesh);
    yield;
    garden.detail.register(mesh,undefined,28,105);
  }
}

// Keep the hull in boat space. All other joinery can be culled together
// with its reflection by the same camera grid used for the flowers.
function mountPaint(garden:MonetWorld,parent:T.Group,batch:StrokeBatch,name:string,mirror:boolean){
  const mesh=batch.bake(name+' · 碎色',{
    uniforms:garden.light,
    declarations:`uniform float registration,clock; ${gardenLife} ${gardenGrowth}`,
    vertex:`
      vec3 p=(modelMatrix*vec4(centre,1.)).xyz;
      float d=distance(cameraPosition,p);
      float sap=life(p.xz);
      load=(1.-smoothstep(15.,26.,d))*(1.-smoothstep(.02,.68,registration));
      if(mark.w>.5){
        sap=growth(mark.xy);
        centre.x+=.023*sin(clock*1.4+mark.x*.71+mark.y)*sap;
        load*=smoothstep(.52,.94,sap);
      }else load*=.54+.46*sap;
      pigment=mix(dot(pigment,vec3(.25,.62,.13))*vec3(.64,.51,.43),pigment,sap);
    `,
  });
  if(mirror)mesh.layers.enable(1);
  parent.add(mesh);
  if(parent===garden.group){
    mesh.frustumCulled=false;
    garden.detail.register(mesh,undefined,14,27);
  }
}

export function* gardenJoinery(garden:MonetWorld,parent:T.Group,g:T.BufferGeometry,name:string,mirror:boolean){
  const b=new StrokeBatch(8231+g.attributes.position.count),boat=parent===garden.boat;
  yield* paintSurfaceSteps(b,g,new T.Matrix4(),null,boat?78:18,true,false,boat?.56:.89);
  yield;
  mountPaint(garden,parent,b,name,mirror);
}

export function* gardenBorder(garden:MonetWorld,mesh:T.InstancedMesh,mode:string){
  const batch=new StrokeBatch(mesh.count+902),rand=batch.random;
  const m=new T.Matrix4(),colour=new T.Color(),p=new V(),dir=new V(),normal=new V();
  const reed=mode==='reed',stone=mode==='stone';
  const {position}=mesh.geometry.attributes;
  const bankTones=[0x77795f,0x97a16c,0x536d66,0x716987,0xab9472];
  const basis=new T.Matrix3();
  for(let i=0;i<mesh.count;i++){
    if(!(i%256)) yield;
    mesh.getMatrixAt(i,m);
    mesh.getColorAt(i,colour);
    const scale=new V().setFromMatrixScale(m);
    if(reed){
      if(i%3)continue;
      const root=new V().setFromMatrixPosition(m);
      p.fromBufferAttribute(position,7).applyMatrix4(m);
      dir.fromBufferAttribute(position,4).applyMatrix4(m).sub(root);
      normal.set(0,0,1).transformDirection(m);
      colour.lerp(new T.Color(i%2?0xb9ce64:0x69a89c),.54);
      batch.dab(p,dir,normal,scale.y*.59,.057+.031*rand(),.037,colour,root.x,root.z,0,1);
    }else if(stone && mesh.geometry.index && mesh.geometry.attributes.position.count<200){
      // Keep the near facets of the bank stones. Fade out before the
      // boulders switch to their simplified round silhouettes.
      basis.getNormalMatrix(m);
      for(let j=0;j<Math.min(19,Math.ceil(scale.x*28));j++){
        const k=Math.floor(rand()*position.count);
        if(position.getY(k)<.2)continue;
        p.fromBufferAttribute(position,k).applyMatrix4(m);
        normal.fromBufferAttribute(position,k).applyNormalMatrix(basis);
        dir.set(1,.08,rand()-.5).projectOnPlane(normal);
        const size=Math.min(.33,scale.x)*(.44+.59*rand());
        batch.dab(p,dir,normal,size,size*.36,size*.18,bankTones[(i+j)%bankTones.length]);
      }
    }else{
      if(!stone && Math.abs(scale.x-1.12)<.01 && Math.abs(scale.y-1.78)<.01)continue;
      yield* paintSurfaceSteps(batch,mesh.geometry,m,colour,stone?12:9,true,!stone,stone?.74:.52);
    }
  }
  yield;
  mountPaint(garden,garden.group,batch,mesh.name,mesh.layers.isEnabled(1));
}

// Place flecks on the positive side of the water plane. They write depth
// before the transparent mirror, beneath the pads and the boat.
export function* brokenReflections(garden:MonetWorld) {
  const batch=new StrokeBatch(41999),rand=batch.random;
  const p=new V(),axis=new V(),normal=new V(0,1,0);
  for(let i=0;i<3600;i++){
    if(!(i%360)) yield;
    const central=i<1510;
    const x=(rand()-.5)*(central?15:146),z=(rand()-.5)*(central?32:191);
    if(soil(x,z)>-.055)continue;
    const warm=rand()<.31;
    const n=2+Math.floor(rand()*4);
    for(let j=0;j<n;j++){
      p.set(x+(j-n*.5)*.17,.0038+.001*rand(),z+.047*j+.049*rand());
      axis.set(1,0,.24*(rand()-.5));
      const palette=warm && j%2===0?light:pools;
      const width=.035+.125*rand();
      batch.dab(p,axis,normal,.109+rand()*.36,width,.0046,
        palette[Math.floor(rand()*palette.length)],rand(),rand(),rand(),rand());
    }
  }
  yield;
  const mesh=batch.bake('睡莲间 · 碎色水光',{
    uniforms:garden.light,
    declarations:`uniform float clock,registration; ${gardenLife}`,
    vertex:`
      float wet=life(centre.xz);
      float phase=clock*(.68+.62*mark.z)+17.*centre.z+mark.y*3.;
      float wave=.5+.5*sin(phase);
      load=wet*(.44+.86*wave)*(1.-smoothstep(.0,.73,registration));
      centre.x+=.058*sin(phase*.71);
      pigment*=.52+.69*wave;
      float view=abs(cameraPosition.y)/max(.01,distance(centre,cameraPosition));
      load*=smoothstep(.023,.094,view)*(1.-smoothstep(16.,32.,distance(centre,cameraPosition)));
    `,
  });
  mesh.frustumCulled=false;
  garden.group.add(mesh);
  garden.detail.register(mesh,undefined,28,33);
}
