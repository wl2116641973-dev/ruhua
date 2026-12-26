import * as THREE from 'three';
import { SceneryBatch } from './SceneryBatch';
import { bridge, brookWidth, brookZ, orchardLaneX, terraceZ, terracePitch, woodlandTrailZ } from './Vegetation';

const {sin,cos,abs,PI}=Math;
type Root={x:number;z:number;r:number;olive:boolean};
type Stamp={matrix:THREE.Matrix4};

// A single folded blade. Short and nearly flat it reads as a shed petal.
// Stretch the spine up and fan several out to make a clump of wild grass.
function blade() {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([
    0,0,0, -.47,.39,.34, 0,.52,.36, .5,.35,.32,
    -.34,.68,.74, .04,.88,.76, .4,.63,.71, .14,.79,1,
  ],3));
  g.setIndex([0,1,2,0,2,3,1,4,2,2,4,5,2,5,6,2,6,3,4,7,5,5,7,6]);
  g.setAttribute('color',new THREE.Float32BufferAttribute([
    .36,.34,.44, .82,.79,.79, 1.09,1.06,1., .63,.64,.74,
    .99,.96,.89, 1.33,1.25,1.13, .78,.78,.87, 1.29,1.22,1.08,
  ],3));
  g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(16),2));
  g.computeVertexNormals();
  return g;
}

export function* makeVerge(material:THREE.ShaderMaterial,tiles:THREE.PlaneGeometry[],pathX:(z:number)=>number,
                          roots:Root[],benches:Stamp[],boxes:Stamp[]) {
  // Upper bounds for each planting pass. Occluded water and bridge samples
  // are skipped, and the culler uploads only the visible cells.
  const capacity=320*9+roots.length*7*9+390*11+420*5+benches.length*18+boxes.length*6+280*5;
  const mesh=new THREE.InstancedMesh(blade(),material,capacity);
  mesh.name='路肩 · 鸢尾落瓣、橄榄叶与野草';
  mesh.receiveShadow=true;
  mesh.count=0;
  let seed=41881;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=(colors:number[])=>colors[Math.floor(random()*colors.length)];
  const iris=[0x8471da,0x9181ee,0xbfa6ed,0xc0a4fc,0xd6ad54];
  const leaf=[0x897348,0xae7038,0x97854c,0xc99147,0x8b9657,0x708159];
  const petals=[0xffba87,0xc38187,0xd6a593,0xebbc66,0xad90d2];
  const herbs=[0x48765b,0x568773,0x46765e,0x728944,0x3b7372];
  const tint=new THREE.Color(),matrix=new THREE.Matrix4(),p=new THREE.Vector3();
  // Interpolate the actual rendered triangles, including the diagonal on
  // graded slopes. Flat petals would otherwise hover or sink at tile edges.
  const stamp=(x:number,z:number,yaw:number,w:number,h:number,d:number,ink:number)=>{
    if(abs(z-brookZ(x))<brookWidth(x)+.08 ||
       (abs(x-bridge.x)<bridge.halfWidth+.34 && abs(z-bridge.z)<bridge.halfLength+.1)) return;
    const tx=Math.floor(x/68),tz=Math.floor(z/68);
    const pos=tiles[(tz+2)*4+tx+2].attributes.position;
    const u=(x-tx*68)*2,v=(z-tz*68)*2;
    const a=Math.floor(u),b=Math.floor(v),i=b*137+a;
    const du=u-a,dv=v-b,lower=du+dv>1;
    const x0=lower ? i+137 : i,z0=lower ? i+1 : i;
    const sx=pos.getY(x0+1)-pos.getY(x0),sz=pos.getY(z0+137)-pos.getY(z0);
    const y=lower ? pos.getY(i+138)+sx*(du-1)+sz*(dv-1) : pos.getY(i)+sx*du+sz*dv;
    const c=cos(yaw),s=sin(yaw);
    matrix.set(w*c,0,d*s,x,
      2*w*(sx*c-sz*s),h,2*d*(sx*s+sz*c),y+(h>.04 ? -.009 : .006),
      -w*s,0,d*c,z, 0,0,0,1);
    mesh.setMatrixAt(mesh.count,matrix);
    mesh.setColorAt(mesh.count++,tint.setHex(ink));
  };
  const drift=(x:number,z:number,r:number,count:number,palette:number[],size=1)=>{
    const wind=random()*2*PI;
    for(let j=0;j<count;j++) {
      const a=random()*2*PI,b=random()*r,scale=(.65+.68*random())*size;
      stamp(x+b*cos(a),z+.71*b*sin(a),wind+random()*4,.06*scale,.018*scale,
        (.086+.068*random())*scale,pick(palette));
    }
  };
  const tuft=(x:number,z:number,size:number)=>{
    const wind=.72*sin(x+z*.5),ink=pick(herbs);
    for(let j=0;j<5;j++) {
      const a=wind+j*2.4,s=size*(.61+.54*random());
      stamp(x+.036*cos(a),z+.036*sin(a),a,.045*s,(.09+.14*random())*s,.16*s,ink);
    }
  };
  for(let i=0;i<320;i++) {
    if(!(i%64)) yield;
    const z=19+random()*51,side=i%2 ? 1 : -1;
    const x=pathX(z)+side*(1.28+.82*random()+.16*sin(z*2.4));
    tuft(x,z,.46+random()*.69);
    if(i%3===0) drift(x-side*random()*.94,z,.47,4,iris);
  }
  let rootIdx=0;
  for(const {x,z,r,olive} of roots) {
    if(!(rootIdx++%32)) yield;
    for(let i=0;i<7;i++) {
      const a=random()*2*PI,b=r+.16+random()*1.89;
      const u=x+b*sin(a),v=z+b*cos(a);
      drift(u,v,.94,4,leaf,olive ? .8 : 1.13);
      tuft(u,v,.82+random()*.99);
    }
  }
  for(let i=0;i<390;i++) {
    if(!(i%64)) yield;
    const side=i%2 ? 1 : -1,t=random()*132-66,d=side*(.83+random()*1.05);
    const x=i%3 ? t : orchardLaneX(t)+d,z=i%3 ? woodlandTrailZ(t)+d : t;
    tuft(x,z,.58+random()*.94);
    if(i%4===0) drift(x,z,.75,6,leaf);
  }
  for(let i=0;i<420;i++) {
    if(!(i%96)) yield;
    const x=31+random()*74,z=terraceZ(x)+(i%7)*terracePitch;
    tuft(x,z+(i%2 ? 1 : -1)*(.36+.52*random()),1.15);
  }
  for(const {matrix} of benches) for(const side of [-1,1]) {
    p.set(.94*side,0,.19).applyMatrix4(matrix);
    drift(p.x,p.z,.83,9,leaf);
  }
  yield;
  for(const {matrix} of boxes) {
    p.set(.47*random()-.24,0,.39).applyMatrix4(matrix);
    drift(p.x,p.z,.54,6,petals,.76);
  }
  // Damp sedges between reed beds, including the bare ends of the vault.
  for(let i=0;i<280;i++) {
    if(!(i%64)) yield;
    const x=bridge.x+(i%2 ? 1 : -1)*(2.45+44*random()**2);
    const z=brookZ(x)+(i%4<2 ? 1 : -1)*(brookWidth(x)+.12+.54*random());
    tuft(x,z,.57+1.28*random());
  }
  if(mesh.count>=1 && mesh.instanceColor) {
    const batch=new SceneryBatch(mesh,.06,26,undefined,true);
    yield* batch.pack();
    return batch;
  }
  return mesh;
}
