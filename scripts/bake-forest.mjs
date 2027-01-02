// Rebuild the static tree meshes with node scripts/bake-forest.mjs.
// EZ Tree 1.1.0 loads every demo PBR texture at import. The geometry-only
// baker has no DOM. Only the selected original images ship with the game.
import * as T from 'three';
import { writeFileSync,copyFileSync } from 'node:fs';
const load=T.TextureLoader.prototype.load;
T.TextureLoader.prototype.load=()=>new T.Texture();
const {Tree,TreePreset}=await import('@dgreenheck/ez-tree');
T.TextureLoader.prototype.load=load;
const base='node_modules/@dgreenheck/ez-tree/',out='public/textures/ez-tree/';
copyFileSync(base+'LICENSE',out+'LICENSE.txt');
for(const name of ['ash','oak','aspen']) copyFileSync(base+'src/lib/assets/leaves/'+name+'_color.png',out+name+'.png');
for(const name of ['birch','willow','oak']) copyFileSync(base+'src/lib/assets/bark/'+name+'_color_1k.jpg',out+name+'.jpg');
const {sin,cos,hypot,min,max,round,PI}=Math;
const V=T.Vector3;
// Sizes in metres before individual variation. Form the weeping habit at
// the last fork, retaining EZ Tree's branch origins, taper and leaf frames.
const forms={
  willow:{preset:'Ash Medium',seed:819,height:8.5,spread:4.68,foot:.32,skirt:1.24,
    children:[10,5,3],angle:[59,51,38],length:[25,23,9,22],start:[.71,.21,.09],leaves:[7,5.82,21]},
  oak:{preset:'Oak Medium',seed:35729,height:9.4,spread:4.86,foot:.39,skirt:2.81,
    children:[8,4,3],angle:[57,54,36],length:[30,15,11,7],start:[.48,.15,.18],leaves:[6,5.18,53]},
  poplar:{preset:'Aspen Large',seed:30631,height:12.6,spread:2.35,foot:.216,skirt:3.02,
    children:[18,6],angle:[31,47],length:[61,16,11],start:[.27,.19],leaves:[7,6.3,32]},
  blossom:{preset:'Oak Small',seed:7069,height:5.95,spread:3.75,foot:.21,skirt:2.12,
    children:[7,5,3],angle:[62,47,52],length:[20,14,9,5],start:[.61,.13,.19],leaves:[7,4.01,45]},
  ash:{preset:'Ash Medium',seed:36330,height:10.65,spread:4.05,foot:.28,skirt:3.36,
    children:[8,5,3],angle:[41,61,51],length:[41,22,11,7],start:[.39,.27,.08],leaves:[6,6.47,45]},
};
class GroveTree extends Tree {
  rings=[];
  pendants=[];
  generateLeaves(sections){
    if(this.weeping)this.pendants.push(sections);
    super.generateLeaves(sections);
  }
  // Use another set of EZ Tree sprays at the arch of each drooping fork
  // and narrow the sprays at the tips to give willow its trailing habit.
  dressWillow() {
    const leaf=this.leaves.verts;
    for(let i=0;i<leaf.length;i+=12) {
      const anchor=new V().fromArray(leaf,i+3).lerp(new V().fromArray(leaf,i+6),.5);
      const tip=new V().fromArray(leaf,i).lerp(new V().fromArray(leaf,i+9),.5);
      const span=tip.distanceTo(anchor);
      const tail=tip.y<anchor.y;
      if(!tail)continue;
      const delta=tip.clone().sub(anchor).lerp(new V(0,-span*1.75,0),.69);
      for(let j=0;j<4;j++){
        const p=new V().fromArray(leaf,i+j*3);
        const end=j===0||j===3;
        p.sub(end?tip:anchor).multiplyScalar(.58).add(anchor);
        if(end)p.add(delta);
        p.toArray(leaf,i+j*3);
      }
    }
    for(const sections of this.pendants){
      const root=sections[0];
      for(let i=0;i<3;i++){
        const turn=this.rng.random(2*Math.PI);
        this.generateLeaf(root.origin,new T.Euler(.7+i*.49,turn,.15,'YXZ'));
      }
    }
  }
  generateBranch(b){
    if(this.weeping && b.level===3) {
      const dir=new V(0,1,0).applyEuler(b.orientation);
      const strength=.42+.46*this.rng.random();
      const q=new T.Quaternion().setFromUnitVectors(dir,new V(0,-1,0));
      q.slerp(new T.Quaternion(),1-strength);
      b.orientation.setFromQuaternion(q.multiply(new T.Quaternion().setFromEuler(b.orientation)));
      b.length*=.65+this.rng.random()*.72;
      b.sectionCount=5;
      // Bend the successive internodes progressively towards gravity.
      this.options.branch.force.direction.y=-1;
      this.options.branch.force.strength=.026;
      this.options.leaves.start=0;
      b.radius*=.58;
    }
    this.rings.push([b.level,b.sectionCount,b.segmentCount]);
    super.generateBranch(b);
  }
}
function bake(name,f){
  const t=new GroveTree(),cfg=structuredClone(TreePreset[f.preset]),b=cfg.branch;
  cfg.seed=f.seed;
  for(const k of ['children','length'])Object.assign(b[k],f[k]);
  for(const k of ['angle','start'])f[k].forEach((x,i)=>b[k][i+1]=x);
  Object.assign(b.sections,[10,6,3,2]);
  Object.assign(b.segments,[12,7,4,3]);
  Object.assign(b.gnarliness,[.012,.128,.115,.073]);
  Object.assign(b.radius,[f.foot*f.length[0]/(f.height*.58),.68,.62,.54]);
  b.taper[0]=.68;
  b.force.strength=name==='ash'?.015:name==='poplar'?.019:.003;
  if(name==='willow'){t.weeping=true;b.gnarliness[3]=.026;b.force.strength=.003;}
  if(name==='poplar'){b.gnarliness[0]=.009;b.gnarliness[1]=.061;b.gnarliness[2]=.081;}
  const [count,size,angle]=f.leaves;
  Object.assign(cfg.leaves,{billboard:'single',angle,count,size,sizeVariance:.39});
  t.loadFromJson(cfg);
  if(t.weeping)t.dressWillow();
  const verts=t.branches.verts,leaves=t.leaves.verts;
  // Fit a native crown to the walking scale. Use the same transform for
  // wood and foliage to preserve attachment, including the weeping tips.
  let r=0,top=0,low=Infinity;
  for(let i=0;i<leaves.length;i+=3){
    r=max(r,hypot(leaves[i],leaves[i+2]));top=max(top,leaves[i+1]);low=min(low,leaves[i+1]);
  }
  const width=f.spread/r,dy=(f.height-f.skirt)/(top-low);
  const lift=f.skirt-low*dy;
  const start=f.start[0]*f.length[0],trunkEnd=start*dy+lift;
  const positions=[],card=[],stride=2048;
  // Introduce a shallow, shared bend through the first fork. All parts
  // above it inherit the same offset, preserving the leaf attachments.
  const lean=name==='poplar'?.08:name==='willow'?.36:name==='blossom'?.25:.31;
  function add(out,x,y,z){
    const u=T.MathUtils.clamp(y/trunkEnd,0,1);
    x+=lean*(.91*u*u-.39*sin(PI*u*1.66));
    z+=lean*(.68*u+.33*sin(2*PI*u));
    const v=[x,y,z].map(c=>round(c*stride));
    if(v.some(x=>!Number.isFinite(x)||Math.abs(x)>32767))throw Error(name+' invalid vertex');
    out.push(...v);
  }
  let j=0;
  for(const [level,sections,segments] of t.rings){
    for(let h=0;h<=sections;h++){
      const center=new V();
      for(let k=0;k<segments;k++)center.add(new V().fromArray(verts,j+3*k));
      center.divideScalar(segments);
  
      for(let k=0;k<=segments;k++,j+=3){
        let x=verts[j]*width,z=verts[j+2]*width,Y=verts[j+1]*dy+lift;
        if(!level){
          const u=h/sections, a=k/segments*2*Math.PI;
          const collar=(1-u)**15;
          const reach=f.foot*(1-b.taper[0]*u)*(1+collar*(.68+.35*cos(5*a)+.17*sin(7*a))+.055*cos(4*a+3*u)+.05*sin(7*a-5*u));
          const taper=1-T.MathUtils.smoothstep(u,0,f.start[0]);
          const local=reach/(b.radius[0]*(1-b.taper[0]*u));
          const rad=T.MathUtils.lerp(width,local,taper);
          x=center.x*width+(verts[j]-center.x)*rad;
          z=center.z*width+(verts[j+2]-center.z)*rad;
          if(center.y<start) Y=center.y/start*trunkEnd+(verts[j+1]-center.y)*dy;
          if(!h)Y=-.65;
        }
        add(positions,x,Y,z);
      }
    }
  }
  const centers=[];
  for(let i=0;i<leaves.length;i+=12){
    const center=new V();
    for(let k=0;k<12;k+=3)center.add(new V().fromArray(leaves,i+k));
    center.multiplyScalar(.25);
    centers.push([center.x*width,center.y*dy+lift,center.z*width]);
    for(let k=0;k<12;k+=3)add(card,leaves[i+k]*width,leaves[i+k+1]*dy+lift,leaves[i+k+2]*width);
  }
  // Store one local sky visibility value per spray. Weight neighbouring
  // sprays above it most strongly and retain gaps between forks.
  const occlusion=centers.map(([x,y,z])=>{
    let shade=0;
    for(const [a,b,c] of centers)if(b>y) {
      const d=(x-a)**2+(z-c)**2+.21*(y-b)**2;
      if(d<2.8)shade+=(1-d/2.8)**2;
    }
    return Math.exp(-.023*shade);
  });
  const pack=a=>Buffer.from(new Int16Array(a).buffer).toString('base64');
  const rings=Buffer.from(t.rings.flat()).toString('base64');
  const light=Buffer.from(occlusion.map(x=>round(x*255))).toString('base64');
  console.log(name,'branches',t.rings.length,'sprays',centers.length,'height',f.height,'first fork',trunkEnd.toFixed(2),
    'mean sky',(occlusion.reduce((a,b)=>a+b)/centers.length).toFixed(2),'scale',width.toFixed(2),dy.toFixed(2));
  return {height:f.height,foot:f.foot,spread:f.spread,rings,wood:pack(positions),leaves:pack(card),light};
}
const models=Object.fromEntries(Object.entries(forms).map(([name,f])=>[name,bake(name,f)]));
writeFileSync('src/world/GroveModels.ts','// Baked by scripts/bake-forest.mjs from EZ Tree (MIT), see public/textures/ez-tree/LICENSE.txt.\nexport const models='+JSON.stringify(models,null,2)+';\n');
