import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

// Exercise production code without a graphics driver or network dependency.
const bundle=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {Box3,Matrix4,Texture,Vector3,Raycaster,PerspectiveCamera,Mesh,InstancedMesh} from 'three';
    export {MissingStrokes} from './src/art/MissingStrokes';
    export {monetLosses,monetPigments,MONET,gardenEcho} from './src/data/monet';
    export {ProceduralAudio} from './src/audio/ProceduralAudio';
    export {gardenCard} from './src/art/MonetCanvas';
    export {GalleryScene} from './src/world/GalleryScene';
    export {MonetWorld} from './src/world/MonetWorld';
    export {MonetPaint} from './src/shaders/MonetPaint';
    export {PlayerController} from './src/gameplay/PlayerController';
    export * from './src/gameplay/MonetCG';
    export {soil,crossings,tea} from './src/world/GardenTerrain';
    export {journal} from './src/world/GardenEstate';
  `},bundle:true,write:false,format:'esm',platform:'node',
});
const {Box3,Matrix4,monetCues:c,monetKnots,Texture,Vector3:V,Raycaster,PerspectiveCamera,Mesh,InstancedMesh,MissingStrokes,monetLosses,
  monetPigments,MONET,gardenEcho,gardenCard,ProceduralAudio,GalleryScene,MonetWorld,MonetPaint,PlayerController,MonetCG,monetGate,openMonet,
  railHeight,arch,railX,waterMark,front,soil,crossings,tea,journal}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const image=await readFile('public/assets/water-lilies-hero.png');
assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[1200,968]);
globalThis.window={addEventListener(){},removeEventListener(){}};
const star=new MissingStrokes(),pond=monetLosses();
const art=new Texture(),night=new Texture();
const room=new GalleryScene(night,[],star,[{x:5.75,texture:art,losses:pond,light:0xbaffde,
  title:MONET.title,subtitle:MONET.artist,palette:monetPigments}]);
const camera=new PerspectiveCamera(59,16/9,.055,460);
const player=new PlayerController(undefined,camera);
player.enterGallery(room);
const forward=new V(0,0,-1);
const ray=x=>new Raycaster(new V(x,2.76,6),forward);
for(const [x,i] of [[0,0],[5.75,1],[0,0],[5.75,1]]) {
  assert.equal(room.focus(new V(x,0,3),forward),i);
  assert(room.checkHeroHit(ray(x),true));
  assert(!room.checkHeroHit(ray(5.75-x)));
  assert(room.near(new V(x,0,3)));
  assert.equal(room.near(new V(x,0,6)),false);
  room.applyEnterCamera(camera,1,new V(x-1,0,3));
  assert(Math.abs(camera.position.x-x)<1e-8);
  room.resetPortal();
}
const areas=[0,0,0];
for(let j=0;j<pond.pixels.length;j+=4) if(pond.pixels[j+3]>128) areas[pond.pixels[j+1]/120]++;
assert(areas.every(n=>n>5500 && n<26000),String(areas));
for(const [i,c] of pond.curves.entries()) for(const f of [.12,.4,.78]) {
  const {x,y}=c.getPointAt(f),j=4*(Math.round(y)*1152+Math.round(x));
  assert.equal(pond.pixels[j+1],i*120);
  assert(pond.pixels[j+3]>245);
}
console.log('Gallery focus, ray hits, portal centres and missing strokes OK',areas);
const world=new MonetWorld(),repair=room.activeRepair;
const post=new MonetPaint({},world,art);
const exposure=post.quad.material.uniforms;
const map=world.light.wakeMap.value;
assert.equal(exposure.wakeMap.value,map);
assert.equal(exposure.cure,world.light.cure);
const sample=(x,z)=>{
  const {width,height,data}=world.light.wakeMap.value.image;
  const pixel=(v,n)=>Math.max(0,Math.min(n-1,Math.floor((.5+v/256)*n)));
  return data[pixel(x,width)+width*pixel(z,height)]/255;
};
// Exercise the real linear-light uniforms on blossom, leaf, sky, pond,
// timber and warm path pigments. The display test also checks actual pixels.
const luma=v=>.24*v.x+.64*v.y+.12*v.z;
const chroma=v=>Math.max(v.x,v.y,v.z)-Math.min(v.x,v.y,v.z);
for(const pigment of [[1,.23,.42],[.16,.51,.1],[.09,.35,.82],[.02,.31,.33],[.43,.21,.06],[.7,.43,.18]]) {
  const cold=new V(...pigment).applyMatrix3(exposure.winter.value);
  const day=new V(...pigment).applyMatrix3(exposure.summer.value);
  const brightness=luma(cold)/luma(day),colour=chroma(cold)/chroma(day);
  // Both bounds matter: no crushed greys and no loss of the wet/dry contrast.
  assert(brightness>.74 && brightness<.93 && colour>.65 && colour<.86,
    JSON.stringify({pigment,brightness,colour}));
}
assert(map.image.data.every(byte=>byte===0));
for(const mesh of world.group.children) {
  if(!mesh.userData.grove && !mesh.userData.planted &&
    !['流云 · 晨光','镜池 · 风纹与倒影','吉维尼 · 花径与诺曼底山丘','画室 · 百叶与玻璃','竹径 · 披叶'].includes(mesh.name))continue;
  assert.equal(mesh.material.uniforms.cure,exposure.cure,mesh.name);
  assert.equal(mesh.material.uniforms.wakeMap.value,map,mesh.name);
}
assert(!world.getEventState().wellRestored);
assert(!world.canGather(world.spawnPosition));
assert(world.canGather(new V(-1.65,.035,11.5)));
world.gatherDew();
assert(world.getEventState().wellRestored && !world.canGather(world.dew));
for(const [x,z,material] of [[0,0,'timber'],[-6.32,7.72,'timber'],[-4.08,7.72,'timber'],
    [8.7,0,'stone'],[.41,10.42,'water'],[crossings[1].x+12,34,'soil'],[crossings[1].x+12,37,'grass'],
    ...crossings.map(({x,z})=>[x,z,'timber'])]) {
  assert.equal(world.groundMaterial(new V(x,world.getGroundHeight(x,z),z)),material,[x,z].join(','));
}
assert.equal(world.groundMaterial(new V(0,.035,0)),'water');
player.bindWorld(world);
player.leaveGallery();
assert(player.position.distanceTo(world.spawnPosition)<.01);
console.log('Garden',world.trees.length,'trees',world.bloom.buds.length,'buds',world.pigments.sites);
// The walking bounds must equal the night world on both axes, independently
// of terrain or mesh extent. Sample raised launch points and all four bays.
for(const sign of [-1,1]) for(const axis of ['x','z']) {
  const p=new V(0,51,0);p[axis]=sign*182;
  assert(world.resolveHorizontalCollision(p,.56));
  assert.equal(p[axis],sign*120);
}
for(const [x,z] of [[61,43],[-68,-40],[0,76],[0,-86]]) assert(soil(x,z)<0,[x,z]);
assert(world.getGroundHeight(-68,61)>18);
assert(world.updraft(new V(-56,12,53))>1);
const terrain=world.group.getObjectByName('吉维尼 · 花径与诺曼底山丘').geometry;
terrain.computeBoundingBox();
assert(terrain.boundingBox.max.x>=200 && terrain.boundingBox.min.z<=-200);
// Each EZ Tree batch contains complete trees. Check the leaf cards, bark
// and the real LOD morph independently, before any visibility compaction.
const grove=world.group.children.filter(m=>m.userData.grove);
const species=new Set(world.trees.map(t=>t.species));
assert(species.size>=5);
assert(world.trees.filter(t=>t.species==='willow' && Math.hypot(t.x,t.z)<22).length>=4);
let cards=0;
for(const kind of species){
  const planted=world.trees.filter(t=>t.species===kind);
  for(const bark of [true,false])for(const far of [true,false]){
    const mesh=grove.find(m=>m.userData.grove.kind===kind && m.userData.grove.bark===bark && m.userData.grove.far===far);
    assert(mesh?.isInstancedMesh && mesh.count===planted.length);
    assert(mesh.geometry.type!=='PlaneGeometry' && mesh.geometry.index.count>(far?300:3000));
    if(!bark && !far)cards+=mesh.geometry.index.count/6*mesh.count;
    if(bark){
      const pos=mesh.geometry.attributes.position;
      const end=mesh.geometry.userData.forks[1];
      for(const tree of planted)for(let i=0;i<end;i++){
        if(pos.getY(i)<0 || pos.getY(i)*mesh.instanceMatrix.array[planted.indexOf(tree)*16+5]>2.04)continue;
        const reach=Math.hypot(pos.getX(i),pos.getZ(i))*tree.width;
        assert(reach<=tree.radius+.003,kind+' trunk outside collider '+reach+' at '+tree.x+','+tree.z);
      }
    }
  }
}
assert(cards>300000);
console.log('EZ Tree',species.size,'species',cards,'sprays');
// Use both ends of the GPU morph, the leaf-tip droop and maximum gust,
// including the lateral deflection from a passing traveller.
function vertex(mesh,k,v) {
  const {position,spray}=mesh.geometry.attributes;
  v.fromBufferAttribute(position,k);
  if(spray && mesh.userData.grove.far){
    v.x+=(v.x-spray.getX(k))*.74;
    v.y+=(v.y-spray.getY(k))*.74;
    v.z+=(v.z-spray.getZ(k))*.74;
  }
  return v;
}
function clearance(mesh) {
  const g=mesh.geometry.attributes.position,m=mesh.instanceMatrix.array;
  const willow=mesh.userData.grove.kind==='willow';
  const [dx,dz]=willow?[.93,.63]:[.23,.19];
  const offsets=[[0,0],[-dx,-dz],[-dx,dz],[dx,-dz],[dx,dz]];
  let min=Infinity,at;
  const vertices=Array.from({length:g.count},(_,k)=>vertex(mesh,k,new V()));
  for(let i=0;i<mesh.count;i++) {
    const o=16*i;
    for(const v of vertices) {
      const x=m[o]*v.x+m[o+8]*v.z+m[o+12];
      const y=m[o+5]*(v.y-(mesh.userData.grove.far?.168:.096))+m[o+13];
      const z=m[o+2]*v.x+m[o+10]*v.z+m[o+14];
      for(const [u,w] of offsets) {
        const gap=y-world.surfaceHeight(x+u,z+w);
        if(gap<min){min=gap;at=[m[o+12],m[o+14],x,y,z];}
      }
    }
  }
  assert(mesh.count>0 && Number.isFinite(min));
  console.log(mesh.name,vertices.length*mesh.count,'vertices, min clearance with wind',min,'at',at.join(','));
  return min>(willow?.1:.45);
}
assert(grove.filter(m=>!m.userData.grove.bark).map(clearance).every(Boolean));
const cane=world.group.getObjectByName('竹径 · 弹性竹节');
const blades=world.group.getObjectByName('竹径 · 披叶');
assert.equal(cane.count,84*9);
assert.equal(blades.count,84*25);
for(let i=0;i<84;i++) {
  const y=cane.geometry.attributes.rootY.getX(i*9);
  for(let k=0;k<25;k++) assert.equal(blades.geometry.attributes.rootY.getX(i*25+k),y);
}
const drops=world.group.getObjectByName('晨露'),pads=world.group.getObjectByName('莲叶 · 卷边与放射脉');
const centres=new Set();
for(let i=0;i<pads.count;i+=2) {
  const e=pads.instanceMatrix.array;
  centres.add([e[16*i+12],e[16*i+14]].join());
}
for(let i=0;i<drops.count;i++) {
  const a=drops.geometry.attributes.rootXZ;
  assert(centres.has([a.getX(i),a.getY(i)].join()));
}
let spacing=Infinity;
for(const [i,a] of world.trees.entries()) {
  for(let j=0;j<i;j++) {
    const b=world.trees[j];
    spacing=Math.min(spacing,Math.hypot(a.x-b.x,a.z-b.z)-1.27*(a.radius+b.radius));
  }
}
console.log('240 x 240 m, minimum root spacing',spacing);
assert(spacing>1);
assert(world.trees.length>400 && world.bloom.buds.length>1000);

// Uncompacted production instance matrices are available before detail.prepare.
// Expand the real transformed vertex bounds by maximum wind displacement,
// then test against the entire camera path, including the near plane.
function checkCorridor() {
  const cam=new PerspectiveCamera(59,16/9,.055,460),track=new MonetCG(cam);
  const path=[],sight=[],hz=120;
  let minimum=Infinity,soffit=Infinity;
  for(let j=0;j<=c.end*hz;j++) {
    const shot=track.update(j?1/hz:0),p=cam.position.clone();
    if(j)assert(world.solids.sweepClear(path[j-1],p,.24),'solid at '+shot.time);
    minimum=Math.min(minimum,p.y-world.surfaceHeight(p.x,p.z));
    if(Math.abs(p.z)<1.54 && Math.abs(p.x)<8.6)
      soffit=Math.min(soffit,arch(Math.abs(p.x)+.24)-.34-p.y);
    path.push(p);
    for(const d of [1,2,3,4,5,6])sight.push(cam.getWorldDirection(new V()).multiplyScalar(d).add(p));
  }
  assert(minimum>.65 && soffit>1.1);
  assert(path[hz*c.studio].distanceTo(new V(54,12,-49))<10);
  assert(path[hz*c.summit].y>=66);
  assert(path[hz*c.pavilion].distanceTo(new V(tea.x,2,tea.z))<11);
  assert(Math.abs(path[hz*c.river].z-crossings[0].z)<1);
  assert(path[hz*c.arch-12].z<0 && path[hz*c.arch+12].z>0);
  assert(path[hz*c.boat].distanceTo(world.boat.position)<5);
  const box=new Box3(),matrix=new Matrix4(),temp=new V();
  const groups={willow:[.93,.63],reed:[.108,0],foliage:[.23,.19],bark:[.071,.03]};
  const gaps={};
  for(const mesh of world.group.children) {
    const name=mesh.material?.name;
    if(!mesh.isInstancedMesh || !groups[name] || !mesh.visible && !mesh.userData.grove)continue;
    const g=mesh.geometry.attributes.position;
    let closest=Infinity,viewGap=Infinity;
    for(let j=0;j<mesh.count;j++) {
      mesh.getMatrixAt(j,matrix);
      const m=matrix.elements;
      // Outside the footprint of the entire shot plus a tree radius.
      if(m[12]>85 || m[12]< -90 || m[14]< -90 || m[14]>39)continue;
      box.makeEmpty();
      for(let k=0;k<g.count;k++)box.expandByPoint(vertex(mesh,k,temp).applyMatrix4(matrix));
      const [dx,dz]=mesh.userData.grove?.kind==="willow"?groups.willow:groups[name];
      box.expandByVector(temp.set(dx,mesh.userData.grove?.bark===false?.42:0,dz));
      const a=box.min,b=box.max;
      for(const p of path) {
        if(p.x<a.x-closest || p.x>b.x+closest || p.z<a.z-closest || p.z>b.z+closest)continue;
        closest=Math.min(closest,box.distanceToPoint(p));
      }
      if(mesh.userData.grove) {
        // A single tree box also encloses the open air below the boughs.
        // Refine any near miss against individual branch and spray boxes.
        const nearby=sight.filter(p=>box.distanceToPoint(p)<1.5);
        if(!nearby.length)continue;
        const part=new Box3(),forks=mesh.geometry.userData.forks;
        for(let f=0,k=0;k<g.count;f++){
          const end=forks?(forks[f+1]??g.count):k+4;
          part.makeEmpty();
          for(;k<end;k++)part.expandByPoint(vertex(mesh,k,temp).applyMatrix4(matrix));
          part.expandByVector(temp.set(dx,forks?0:.42,dz));
          for(const p of nearby)viewGap=Math.min(viewGap,part.distanceToPoint(p));
        }
      }
    }
    assert(viewGap>.24,mesh.name+' sightline '+viewGap);
    assert(closest>.24,mesh.name+' '+closest);
    gaps[name]=Math.min(gaps[name]??Infinity,closest);
  }
  assert.deepEqual(Object.keys(gaps).sort(),Object.keys(groups).sort());
  // A conservative hull box includes oars, the gear on deck and rocking.
  const boat=world.boat.getObjectByName('绿舟 · 搭接船板、弯肋与柳叶桨');
  world.group.updateMatrixWorld(true);
  box.setFromObject(boat,true).expandByScalar(.25);
  for(const p of path)assert(box.distanceToPoint(p)>.35);
  console.log('120 Hz flight clearance (m)',{minimum,soffit,...gaps});
}
checkCorridor();

// Check actual instance attributes, not a detached animation curve.
let bloomClock=110;
for(const kind of ['lily','iris','rose']) {
  const bud=world.bloom.buds.find(b=>b.kind===kind);
  const {attribute,first,count}=bud.bands[0];
  assert.equal(attribute.getX(first),0);
  assert(attribute.getY(first)<attribute.getY(first+count-1));
  const p=bud.point.clone();p.y=world.getGroundHeight(p.x,p.z);
  for(let i=0;i<80;i++) {
    world.update(1/60,bloomClock+i/60,p,2);
    if(i===17) {
      assert(attribute.getX(first)>.22 && attribute.getX(first)<.31);
      assert(attribute.getX(first)<.134*attribute.getY(first+count-1));
    }
  }
  assert.equal(bud.phase,1);
  world.update(.1,bloomClock+11,p,0,false);
  assert(bud.phase>.9 && bud.phase<1);
  for(let j=0;j<26;j++) world.update(.1,bloomClock+11+j*.1,p,0,false);
  assert.equal(bud.phase,0);
  bloomClock+=15;
  for(const q of world.light.trail.value) q.z=-100;
}
world.lastAt=-10;
console.log('Three flower species: closed, tier delay, full opening and slow closing OK');

// Hold a constant diagonal input into each rail from both approaches.
// A strict position reject will stall on the very first contact.
for(const sign of [-1,1]) for(let k=0;k<4;k++) {
  const top=.389-.018*k;
  for(const u of [-.19,0,.19]) for(const z of [-.95,0,.95]) {
    const x=sign*(8.7+.4*k+u);
    assert(top-world.surfaceHeight(x,z)>.028,'exposed ground at stone landing');
    assert(Math.abs(world.getGroundHeight(x,z)-top)<.001);
  }
}
let railRuns=0,minSpeed=Infinity;
for(const {x,z,half} of [{x:0,z:0,half:8.5},...crossings]) {
  for(const dir of [-1,1]) for(const side of [-1,1]) for(const fps of [30,120]) {
    const start=new V(x-dir*(half+1.1),0,z+side*.06);
    player.teleportTo(start,new V(x+dir*half,0,z+side*half*.51));
    player.setEnabled(true);
    player.key('KeyW',true);
    let contacts=0;
    for(let j=0;j<fps*5 && dir*(player.position.x-x)<half+.38;j++) {
      const prev=player.position.x;
      player.update(1/fps,j/fps,world.getEventState());
      const q=player.position,lat=Math.abs(q.z-z);
      if(Math.abs(q.x-x)<half-1) {
        const speed=dir*(q.x-prev)*fps;
        minSpeed=Math.min(minSpeed,speed);
        assert(speed>5 && lat<(z?.74:.53),'rail blocked or breached '+JSON.stringify({q,x,z,dir,side,fps,speed}));
        if(lat>(z?.66:.48)) contacts++;
      }
    }
    player.key('KeyW',false);
    assert(dir*(player.position.x-x)>half+.32 && contacts>fps,JSON.stringify({q:player.position,x,z,dir,side,fps,contacts}));
    railRuns++;
  }
}
console.log('Diagonal crossings',railRuns,'minimum forward m/s',minSpeed);
// The same compact flower buffers drive the shader and the ray picker.
const plots=world.group.children.filter(m=>m.name.endsWith(' · 花径') && m.userData.planted);
assert.equal(plots.length,5);
const planted=plots.map(m=>m.userData.planted);
assert(planted.every(n=>n>7000));
const where=new V(-23,world.surfaceHeight(-23,18),18);
camera.position.set(-23,where.y+2.8,23);camera.lookAt(where);camera.updateMatrixWorld();
world.detail.prepare(camera);
assert(plots.every(m=>m.geometry.instanceCount>0 && m.geometry.instanceCount<m.userData.planted));
const clump=plots.find(m=>m.name.includes('虞美人')).geometry.attributes.anchor;
const shoot=new V().fromBufferAttribute(clump,0);
shoot.y+=clump.getW(0)*.74;
const above=shoot.clone();above.y+=2;
const stems=world.meadow;
world.update(1/60,170,where,0,false);
assert(stems.tap(new Raycaster(above,new V(0,-1,0)).ray,shoot));
assert(world.light.gust.value.some(v=>v.z===170 && v.w>1));
for(const kind of ['step','launch','land']) {
  const n=stems.cursor;
  world.update(.2,171+n*.3,where,3);
  world.soleContact(where.x,where.y,where.z,kind,1);
  assert.equal(stems.cursor,n+1);
}
world.update(.16,world.light.clock.value+.3,where,0);
assert(world.touch.wings.mesh.geometry.drawRange.count>900);
const hits=stems.cursor;
world.pond.stir(new V(6.71,0,5),1.25);
assert(stems.cursor>hits,'water reached the planted shore');
world.update(.1,180,where,0,false);
assert(world.light.gust.value.every(q=>q.z<0));
for(const q of world.light.trail.value)q.z=-100;
world.lastAt=-10;
console.log('Meadow by species',planted,'picking, steps, takeoff, landing, shore and reset OK');

// Direct hits, shallow and broadside contacts. Test the actual key handler,
// velocity damping, vertical sweeps and gait at both ends of all three bridges.
let postRuns=0,straight=0,minEscape=Infinity;
const state=world.getEventState();
const face=(dx,dz)=>player.turnView((Math.atan2(dx,-dz)-player.viewYaw)/.0026,0);
for(const {x,z,half} of [{x:0,z:0,half:8.5},...crossings]) {
  const edge=z?1.34:front,cap=z?half-.26:8.38;
  for(const dir of [-1,1]) for(const side of [-1,1]) {
    const post=new V(x+dir*cap,0,z+side*edge);
    for(const angle of [-72,-44,-16,-3,0,3,16,44,72,90]) for(const fps of [30,120]) {
      const a=angle*Math.PI/180,dx=dir*Math.cos(a),dz=side*Math.sin(a);
      const start=post.clone().addScaledVector(new V(dx,0,dz),1.47);
      player.teleportTo(start,post);
      player.key('KeyW',true);
      let near=Infinity,stalled=0,longest=0;
      for(let i=0;i<Math.ceil(fps*.37);i++) {
        const u=player.position.x,v=player.position.z;
        player.update(1/fps,i/fps,state);
        const q=player.position;
        const moved=Math.hypot(q.x-u,q.z-v);
        near=Math.min(near,Math.hypot(q.x-post.x,q.z-post.z));
        stalled=moved<.01/fps?stalled+1:0;
        longest=Math.max(longest,stalled);
        assert(moved<8.1/fps,'excess lateral correction '+[moved,dir,side,z,angle,fps]);
        if(dir*(q.x-post.x)<0)
          assert(Math.abs(q.z-post.z)>.62,'crossed a rail '+[dir,side,z,angle,fps]);
      }
      const q=player.position;
      const ctx=()=>JSON.stringify({dir,side,z,angle,fps,near,longest,q});
      assert(near<.85 && longest<fps*.08,ctx());
      if(!angle) { assert(dir*(q.x-post.x)<-.15 && Math.abs(q.z-z)<edge-.61,ctx());straight++; }
      // Reverse into open ground without jumping or resetting position.
      const from=q.clone();
      face(dir,side*(q.z-z)*.14);
      for(let i=0;i<Math.ceil(fps*.4);i++) player.update(1/fps,.37+i/fps,state);
      const distance=Math.hypot(q.x-from.x,q.z-from.z);
      minEscape=Math.min(minEscape,distance);
      assert(distance>1.42 && dir*(q.x-post.x)>.72,ctx());
      player.key('KeyW',false);
      postRuns++;
    }
  }
}
console.log('Bridge post stress',postRuns,'direct hits',straight,'min escape m',minEscape);
// Densely sweep the fixed physics substep without skinning the character.
// Drop onto the rail, then exit from inside with the shoulder on the end post.
let dropsTested=0,cornerRuns=0;
function advance(dx,dz,ticks) {
  player.desired.set(dx,0,dz).normalize().multiplyScalar(7.6);
  for(let i=0;i<ticks;i++) player.moveStep(1/120);
}
for(const {x,z,half} of [{x:0,z:0,half:8.5},...crossings]) {
  for(const dir of [-1,1]) for(const side of [-1,1]) {
    const end=x+dir*(z?half-.38:8.32),edge=z+side*(z?1.34:front);
    for(const offset of [-.12,-.01,0,.01,.12]) {
      player.teleportTo(new V(x,0,z),forward);
      player.position.set(end,3.48,edge+offset);
      player.grounded=false;
      advance(0,0,85);
      const q=player.position,from=q.clone();
      advance(dir,0,49);
      assert(player.isGrounded && dir*(q.x-from.x)>2.1,JSON.stringify({end,edge,offset,from,q}));
      dropsTested++;
    }
    for(const angle of [0,.18,.52,.9,1.42]) {
      player.teleportTo(new V(end-dir*.81,0,edge-side*.67),forward);
      advance(dir*Math.cos(angle),side*Math.sin(angle),55);
      assert(dir*(player.position.x-end)>.38,JSON.stringify({end,edge,angle,q:player.position}));
      cornerRuns++;
    }
  }
}
// Aim straight through each thin post or tree, including the centreline
// normal where a pure contact projection has zero tangential velocity.
const obstacles=[];
world.solids.visitFootprints((x,z,w,d,r)=>{
  if(r && Math.max(Math.abs(x),Math.abs(z))<118) obstacles.push([x,z,r]);
});
for(const [x,z,r] of obstacles) {
  for(let i=0;i<8;i++) {
    const dx=Math.cos(i*Math.PI/4),dz=Math.sin(i*Math.PI/4);
    const a=x+dx*(r+.71),b=z+dz*(r+.71);
    player.teleportTo(new V(a,0,b),forward);
    const p=player.position.clone();
    advance(-dx,-dz,21);
    const q=player.position,at=q.clone();
    const gap=Math.hypot(q.x-x,q.z-z);
    assert(gap>r+.559 && Math.hypot(q.x-p.x,q.z-p.z)>.22,JSON.stringify({x,z,r,i,p,q}));
    advance(dx,dz,31);
    assert(Math.hypot(q.x-at.x,q.z-at.z)>.61,JSON.stringify({x,z,r,i,p,at,q}));
    cornerRuns++;
  }
}
for(const side of [-1,1]) for(const end of [-1,1]) for(const width of [1.13,1.4,9.5]) {
  const x=54+width*end,z=-53+side*(width>9?4.455:5.74);
  player.teleportTo(new V(x+end*.6,0,z+side*.6),forward);
  advance(-end,-side,31);
  const p=player.position.clone();
  advance(end,side,43);
  assert(player.position.distanceTo(p)>1.5,JSON.stringify({x,z,p,q:player.position}));
  cornerRuns++;
}
console.log('Rail drops',dropsTested,'corners and post approaches',cornerRuns,'round obstacles',obstacles.length);
player.teleportTo(world.spawnPosition,world.viewpointLookTarget);
const start=new V(0,.035,8),end=new V(-5,.035,-4);
assert.equal(world.vitalityAt(start),0);
world.update(.1,.1,start,3);
assert.equal(world.vitalityAt(start),1);
assert(sample(start.x,start.z)>.99);
for(const {x,z} of [world.spawnPosition,...world.trees,...crossings,tea,...Object.values(world.pigments.sites)])
  if(Math.hypot(x-start.x,z-start.z)>5.5) assert.equal(sample(x,z),0);
world.update(.1,5,end,4);
assert(world.vitalityAt(start)>0 && world.vitalityAt(start)<1);
assert(sample(start.x,start.z)>.25 && sample(start.x,start.z)<.75);
world.update(.1,9,end,0);
assert.equal(world.vitalityAt(start),0);
assert.equal(sample(start.x,start.z),0);
assert.equal(world.vitalityAt(end),1);
for(const [x,z,h,glide] of [[-23,18,2.1,false],[61,43,4.2,true]]) {
  const p=new V(x,world.getGroundHeight(x,z)+h,z);
  world.update(.1,glide?9.7:9.35,p,11,true,glide);
  assert(sample(x,z)>.99 && !sample(x+8,z),'airborne wash');
}
console.log('Garden colour matrices, sleeping distance, walk, jump, glide and fading texture OK');
const skim=new V(2,1,9);
assert.equal(world.skim(skim),'water');
world.update(.1,10,skim,12);
assert(world.vitalityAt(skim)>.98);
world.pulse(start);
assert(world.vitalityAt(start)>.99);
assert(!world.getEventState().vortexRestored);
// Bound translation, velocity changes and the *model quaternion* at
// every frame, including recalls, a stop, an orbit and a forced replan.
let samples=0,maxSpeed=0,maxTurn=0,maxAccel=0;
function followFlight(dt) {
  const guide=world.guide,prev=guide.marker.clone(),rotation=guide.group.quaternion.clone();
  const v=new V(),old=new V();
  return ()=>{
    v.subVectors(guide.marker,prev).multiplyScalar(1/dt);
    const speed=v.length(),turn=rotation.angleTo(guide.group.quaternion)/dt,accel=v.distanceTo(old)/dt;
    assert(speed<=13.01 && turn<5.6 && accel<=53.1,JSON.stringify({samples,speed,turn,accel}));
    samples++;
    maxSpeed=Math.max(speed,maxSpeed);maxTurn=Math.max(turn,maxTurn);maxAccel=Math.max(accel,maxAccel);
    prev.copy(guide.marker);old.copy(v);rotation.copy(guide.group.quaternion);
  };
}
for(const hz of [30,60,120]) {
  const p=world.spawnPosition.clone(),right=new V(1,0,0),guide=world.guide;
  guide.call(p,right,'wheat');
  const frame=followFlight(1/hz);
  let waiting,drift=0;
  for(let i=0;i<hz*7;i++) {
    if(i===3*hz) guide.call(p,right,'tower');
    if(i===4*hz) guide.call(p,right,'tower');
    if(i>=4*hz) p.x+=7/hz;
    if(i===6*hz) p.z+=11;
    world.ink.mesh.count=world.waterLight.mesh.count=0;
    guide.update(p,i/hz,1/hz,world.ink);
    frame();
    if(i===2*hz) {
      waiting=guide.marker.clone();
      const heading=new V(0,0,-1).applyQuaternion(guide.group.quaternion);
      assert(heading.dot(p.clone().sub(waiting).normalize())>.84,'waiting dragonfly should look back');
    }
    if(waiting && i<3*hz) drift=Math.max(drift,waiting.distanceTo(guide.marker));
  }
  assert(drift>.23 && drift<1.35,'stationary orbit '+drift);
  guide.dismiss();
  assert.equal(world.light.guide.value.w,0);
}
// Follow a moving marker with normal input. A guide that goes straight
// through a parapet cannot pass even if the destinations themselves are valid.
for(const goal of ['wheat','bridge','tower']) {
  world.guide.call(player.position,new V(1,0,0),goal);
  const frame=followFlight(1/30);
  const dest=world.pigments.sites[goal];
  player.setEnabled(true);
  for(let i=0;i<620 && player.position.distanceTo(dest)>1.45;i++) {
    world.update(1/30,11+i/30,player.position,player.speed);
    frame();
    const delta=world.guide.marker.clone().sub(player.position);
    player.turnView((Math.atan2(delta.x,-delta.z)-player.viewYaw)/.0026,0);
    player.key('KeyW',i>10);
    player.update(1/30,i/30,world.getEventState());
  }
  player.key('KeyW',false);
  assert(player.position.distanceTo(dest)<1.46,goal+JSON.stringify(player.position));
  world.guide.dismiss();
}
// Exercise the post-collection Q routes on foot, including both levels
// of the bridge, the landing, the journal plinth and the pavilion aisle.
for(const id of ['paper_house','letter','cobalt','windmill']) {
  world.guide.call(player.position,new V(1,0,0),id);
  assert(world.guide.route.path.length>0);
  const frame=followFlight(1/30);
  let arrived=false;
  for(let i=0;i<880;i++) {
    world.guide.update(player.position,i/30,1/30,world.ink);
    frame();
    const delta=world.guide.marker.clone().sub(player.position);
    player.turnView((Math.atan2(delta.x,-delta.z)-player.viewYaw)/.0026,0);
    player.key('KeyW',i>5);
    player.update(1/30,i/30,world.getEventState());
    if(world.nearby(player.position)?.id===id) {arrived=true;break;}
  }
  player.key('KeyW',false);
  assert(arrived,id+JSON.stringify(player.position));
  world.guide.dismiss();
}
console.log('Dragonfly walking routes to three pigments and four keepsakes OK');
console.log('Flight poses (m/s, rad/s, m/s²)',{samples,maxSpeed,maxTurn,maxAccel});
// The four keepsakes are independently pickable, at the southern crossing,
// central boat, Japanese bridge and western pavilion. The bell is above the underpass.
const {memories,pond:life,boat}=world, sounds=[];
life.sound=(kind,n)=>sounds.push([kind,n]);
const spots={letter:[journal.x,journal.z+1.22],cobalt:[-4.08,7.72],windmill:[-.86,0],paper_house:[tea.x,tea.z+1.32]};
assert(!world.nearby(new V(-.86,.035,0)));
let clock=36;
const tick=(p,dt=1/60,speed=0,glide=false)=>world.update(dt,clock+=dt,p,speed,true,glide);
for(const [id,[x,z]] of Object.entries(spots)) {
  const pos=new V(x,world.getGroundHeight(x,z),z);
  player.teleportTo(pos,memories.target(id));
  tick(player.position);
  const target=memories.target(id);
  assert.equal(world.nearby(player.position)?.id,id);
  const origin=player.position.clone();origin.y+=1.45;
  const aim=new Raycaster(origin,target.clone().sub(origin).normalize()).ray;
  assert.equal(world.nearby(player.position,aim)?.id,id);
  aim.direction.set(0,1,0);
  assert(!world.nearby(player.position,aim));
  assert(memories.pieces[id].children.some(m=>m instanceof Mesh && m.geometry.attributes.position.count>300));
  let contact=0;
  assert(player.touch(target,'pond',()=>{contact++;memories.touch(id);}));
  for(let i=0;i<48;i++) player.update(1/60,i/60,world.getEventState());
  assert.equal(contact,1);
  for(const aspect of [16/9,9/16]) {
    const lens=new PerspectiveCamera(59,aspect,.055,460);
    let weight=0;
    memories.touch(id);
    for(let i=0;i<63;i++) {
      tick(player.position);
      lens.position.copy(camera.position);lens.quaternion.copy(camera.quaternion);
      const k=memories.inspect(lens,1/60,{id,turn:.3,fold:0});
      assert(k>=weight && k-weight<.038);
      weight=k;
    }
    const projected=target.clone().project(lens);
    assert(weight===1 && Math.abs(projected.x)<.01 && Math.abs(projected.y-.27)<.01 && projected.z<1,id);
    const eye=lens.position.clone();
    assert.equal(memories.inspect(lens,1/60,{id,turn:0,fold:performance.now()-750}),0);
    assert(eye.equals(lens.position));
  }
}
assert.equal(memories.found.size,4);
assert.equal(new Set(Object.values(MONET.memories).map(m=>m.stamp)).size,4);
const album={discoveredMemories:[...memories.found],starSkips:6,glidedDistance:12,pigments:['tower','bridge','wheat']};
assert.match(gardenEcho(album),/眼镜.*风铃/);
for(const id of memories.found) assert(gardenEcho({...album,discoveredMemories:[id]}).includes(MONET.memories[id].recollection));
const printing=[];
const ctx=new Proxy({fillText:text=>printing.push(text)},{get:(o,key)=>o[key]??(()=>{})});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
try { gardenCard({artwork:{},telemetry:album}); } finally { delete globalThis.document; }
for(const {stamp,recollection} of Object.values(MONET.memories)) {
  assert(printing.includes(stamp));assert(printing.includes(recollection));
}
console.log('Four keepsakes, ray targets, touch, landscape/portrait lenses, seals and echoes OK');

// Walk onto the actual floating hull without teleporting onto its support.
const deck=new V(-4.08,.39,7.72);
player.teleportTo(new V(-6.32,.275,7.72),deck);
player.key('KeyW',true);
let peakRoll=0;
for(let i=0;i<20;i++) {
  player.update(1/60,clock,world.getEventState());
  tick(player.position,1/60,player.speed);
  peakRoll=Math.max(peakRoll,Math.abs(boat.rotation.z));
}
player.key('KeyW',false);
for(let i=0;i<14;i++) {
  player.update(1/60,clock,world.getEventState());tick(player.position);
  peakRoll=Math.max(peakRoll,Math.abs(boat.rotation.z));
}
assert(life.aboard && peakRoll>.034 && player.isGrounded,JSON.stringify(player.position));
assert(Math.abs(player.position.y-world.getWalkHeight(player.position.x,player.position.z,player.position.y))<.02);
assert.equal(memories.pieces.cobalt.parent,boat);
assert(sounds.some(([k])=>k==='board'));
const drop=new V(0,0,8);
assert(world.tapWater(new Raycaster(new V(0,5,8),new V(0,-1,0)).ray,start));
assert(!world.tapWater(new Raycaster(new V(12,5,8),new V(0,-1,0)).ray,start));
tick(start);
assert(life.fish.some(f=>f.chasing) && life.flies.some(f=>f.startle>0));
const shoal=life.fish.filter(f=>f.chasing);
const distance=()=>shoal.reduce((s,f)=>s+f.p.distanceTo(drop),0);
const before=distance();
for(let i=0;i<127;i++) tick(start);
assert(distance()<before);
assert(sounds.some(([k])=>k==='koi'));
for(let i=0;i<45;i++) tick(new V(1,.86,12-i*.16),1/60,10,true);
assert(life.spray.filter(w=>w.age<1).length>=18);
assert(world.ink.mesh.count<world.ink.mesh.instanceMatrix.count);
for(const dt of [1/30,1/120,.093]) {
  const launch=new V(-.86,.035,9.65);
  sounds.length=0;
  assert(life.cast(launch,forward));
  assert(!life.cast(launch,forward));
  let petals=false,open=false;
  for(let i=0;i<Math.ceil(2.6/dt);i++) {
    tick(launch,dt);
    if(life.skips>=2) open ||= world.vitalityAt(new V(-1.24,0,6))>.91;
    petals ||= life.marks.count>170;
    assert(life.marks.count<=life.marks.instanceMatrix.count);
  }
  assert(open && petals && !life.flying && life.skips===6);
  assert.deepEqual(sounds.filter(([k])=>k==='skip').map(([,n])=>n),[0,1,2,3,4,5]);
  assert.equal(sounds.filter(([k])=>k==='bell').length,1);
}
console.log('Boarding, hull response, tap, koi pursuit, startled wings, mist and six skips at three frame rates OK');
life.sound=undefined;
assert(life.cast(start,forward));
for(let i=0;i<180;i++) tick(start);
assert.equal(life.skips,6,'skip physics must not depend on an audio callback');
assert(!life.flying);
const border=world.bloom.buds.find(b=>b.kind==='rose' && b.point.z< -12 && b.point.x>35);
assert(border);
const startBorder=border.point.clone();startBorder.z+=4.3;
startBorder.y=world.getGroundHeight(startBorder.x,startBorder.z);
assert(life.cast(startBorder,forward));
for(let k=0;k<123;k++) tick(startBorder);
assert(border.phase>.9,'R should also water a dry garden border');
let surfaceGap=Infinity,fishSamples=0;
for(let k=0;k<630;k++) {
  if(!(k%70)) life.stir(new V(6.4*Math.sin(k),0,12*Math.cos(k)),1.5);
  life.update([1/30,1/120,.093][k%3],clock+=.046,start,true,false,false);
  // The bell can still be shedding petals. Fish follow those petals, before the flies.
  const firstFish=life.marks.count-life.flies.length*5-life.fish.length*10;
  assert(firstFish>=0);
  const transforms=life.marks.instanceMatrix.array;
  for(let i=0;i<life.fish.length;i++) {
    const {p}=life.fish[i];
    assert(life.clearWater(p.x,p.z),'fish touched hull/shore '+JSON.stringify(p));
    for(let j=0;j<10;j++) {
      const a=16*(firstFish+10*i+j);
      const y=transforms[a+13],radius=Math.hypot(transforms[a+1],transforms[a+5],transforms[a+9]);
      const bed=soil(transforms[a+12],transforms[a+14]);
      surfaceGap=Math.min(surfaceGap,-y-radius);
      assert(y-radius>bed+.02);
      fishSamples++;
    }
  }
}
assert(surfaceGap>.075,String(surfaceGap));
const sheet=world.group.getObjectByName('镜池 · 风纹与倒影');
assert(sheet.material.transparent && sheet.material.depthWrite && sheet.renderOrder<0);
console.log('Koi body / fins: samples and minimum water cover (m)',fishSamples,surfaceGap);
// Use real gait contacts, not a periodic timer tied to the restoration
// trail. The two feet alternate and there is no extra step in mid-air.
const storeSounds=(kind,n,w)=>sounds.push([kind,n,w]);
life.sound=storeSounds;
const updatePlayer=dt=>{
  player.update(dt,clock,world.getEventState());
  tick(player.position,dt,player.speed,player.gliding);
};
for(const fps of [30,120]) {
  const dt=1/fps;
  player.teleportTo(new V(.41,.035,10.42),forward);
  updatePlayer(dt);
  sounds.length=0;
  const cursor=life.dropIndex;
  player.key('Space',true);updatePlayer(dt);player.key('Space',false);
  for(let i=1;i<fps;i++) updatePlayer(dt);
  const wade=sounds.filter(s=>s[0]==='wade');
  assert.equal(wade.length,2);
  assert(wade[0][2]<wade[1][2] && life.dropIndex>cursor+18);
  assert(life.rings.some(r=>r.age<.69 && r.r>1.1));
  const before=life.dropIndex;
  for(let i=0;i<fps;i++) updatePlayer(dt);
  assert.equal(life.dropIndex,before);
  player.teleportTo(new V(-6.2,0,0),new V(7,0,0));
  sounds.length=0;
  player.key('KeyW',true);
  for(let i=0;i<fps;i++) updatePlayer(dt);
  player.key('KeyW',false);
  assert(!sounds.some(s=>s[0]==='wade'));
  assert(sounds.filter(s=>s[0]==='timber').length>=3);
  assert(world.touch.leaves.some(l=>l.color===0xdcaef9 && l.age<1.5));
}
// A stationary rider can move the centre of buoyancy without boarding twice.
sounds.length=0;
for(const sign of [-1,1]) {
  const p=new V(-4.08+sign*.39*Math.cos(.54),.39,7.72-sign*.39*Math.sin(.54));
  for(let i=0;i<51;i++) {
    p.y=world.getGroundHeight(p.x,p.z);
    tick(p,1/30);
    assert(life.aboard && Math.abs(p.y-world.getGroundHeight(p.x,p.z))<.026);
  }
  assert(sign*boat.rotation.z<-.007);
}
assert.equal(sounds.filter(s=>s[0]==='board').length,1);
const touch=world.touch;
const mesh=touch.wings.mesh;
const aimAt=(origin,p)=>new Raycaster(origin,p.clone().sub(origin).normalize()).ray;
const close=new V(1.58,.035,13.22);
clock+=8;
for(let i=0;i<26;i++) world.update(.1,clock+=.1,close,0,false);
tick(close);
const rayFlower=aimAt(new V(1.71,1.46,10.45),new V(1.58,.19,8.13));
assert(!world.tapGarden(rayFlower,new V(40,0,30)));
assert(world.tapGarden(rayFlower,close));
assert.equal(touch.visit.trail.length,3);
assert.equal(new Set(touch.visit.trail).size,3);
const trail=[...touch.visit.trail];
let drew=false,allOpen=false;
for(let i=0;i<216;i++) {
  tick(close,1/30);
  allOpen ||= trail.every(b=>b.phase>.8);
  if(i===24) assert(trail[0].phase>.68 && trail[1].phase===0 && trail[2].phase===0);
  if(i===81) assert(trail[1].phase>.6 && trail[2].phase===0);
  const n=mesh.geometry.drawRange.count;
  drew ||= n>0;
  assert(n<=mesh.geometry.attributes.position.count);
  for(let j=0;j<n;j++) assert(Number.isFinite(mesh.geometry.attributes.position.getY(j)));
}
assert(drew && allOpen && trail[0].phase<trail[2].phase);
assert(sounds.filter(s=>s[0]==='pollen').length>=2);
assert(world.light.ripples.value.length===8 && world.light.ripples.value.some(q=>q.z>clock-5));
const studioY=world.getGroundHeight(54,-46);
sounds.length=0;
const visitor=new V(54,studioY,-43);
for(let i=-3;i<=3;i++) {
  tick(visitor,.1);
  const eye=new V(54,studioY+2.61,-40),point=new V(54+2.61*i,studioY+1.84,-48.546);
  assert(world.tapGarden(aimAt(eye,point),visitor));
  assert.equal(world.light.pane.value.x,point.x);
  assert(!touch.tap(aimAt(eye,point.add(new V(.95,0,0))),visitor));
}
assert.deepEqual(sounds.filter(s=>s[0]==='pane').map(s=>s[1]),[0,1,2,3,4,5,6]);
for(const [i,[x,z]] of [[61,43],[-65,-38],[0,-86],[6,84]].entries()) {
  const p=new V(x,.035,z);
  assert(life.touchWater(p));
  tick(p);
  const school=life.coves[i];
  assert(school.some(f=>f.chasing));
  const fish=school[0];
  const rush=fish.p.clone();rush.y=.53;
  tick(rush,1/30,10,true);
  assert(fish.flee>0 && !fish.chasing);
  for(let j=0;j<114;j++) {
    tick(p,1/30);
    if(j===89) {
      const lure=life.lure.clone();
      life.stir(new V(p.x+8,.14,p.z),.49,true);
      assert(life.lure.equals(lure),'a distant swift displaced the visitor’s lure');
    }
    for(const {p:q} of school) {
      assert(life.clearWater(q.x,q.z));
      assert(q.y<-.15 && soil(q.x,q.z)<-.63);
    }
  }
  assert(fish.flee===0 && school.some(f=>f.chasing));
  assert(life.marks.count<=life.marks.instanceMatrix.count);
}
const island=new V(49,world.getGroundHeight(49,53),53);
let dives=0;
for(let j=0;j<232;j++) {
  const was=touch.swifts[0].dipped;
  tick(island,1/30);
  if(!was && touch.swifts[0].dipped) dives++;
}
assert(dives>=1 && dives<=2);
const caneWalk=new V(8,world.getGroundHeight(8,13),13);
tick(caneWalk,.1,4);
assert(sounds.some(s=>s[0]==='leaves'));
for(let j=0;j<25;j++) tick(new V(-56,21,53),1/30,8,true);
assert(touch.lift>.7 && mesh.geometry.drawRange.count>=138 && sounds.some(s=>s[0]==='lift'));
world.filmFrame(camera,{time:0});
world.update(.01,clock+=.01,island,0,false);
world.filmFrame(camera);
assert(!mesh.visible && mesh.geometry.drawRange.count===0 && world.light.visitor.value.w===0);
assert(world.light.ripples.value.every(r=>r.z<0) && world.light.pane.value.w<0);
life.sound=undefined;
console.log('Heel strikes, jumping, heel/trim, flower relay, seven panes, four shoals, swifts and thermals OK');
const music=new ProceduralAudio(),notes=[];
music.cueTime=()=>1;
music.sample=(path,at,gain,options)=>notes.push({path,at,gain,options});
music.setPhase('exploring',true);
for(let i=0;i<6;i++) music.pondSound('skip',i);
const pitches=notes.filter(n=>n.path.includes('harp')).map(({path,options})=>
  Math.round(12*Math.log2(options.rate))+({c:0,e:4,g:7})[path.at(-6)]);
assert.deepEqual(pitches,[0,2,4,6,8,10]);
for(const event of ['koi','bell','board','wings','grass','soil','stone','wade','timber','leaves','lift','pollen']) music.pondSound(event);
for(let i=0;i<7;i++) music.pondSound('pane',i);
for(const [event,material] of [['timber','wood'],['grass','grass'],['soil','dirt'],['stone','stone']]) {
  const start=notes.length;
  for(let i=0;i<6;i++) music.pondSound(event,i);
  const strikes=notes.slice(start);
  assert.equal(strikes.length,6);
  assert(strikes.every(n=>n.path.startsWith('sfx/footstep_'+material+'_')));
  assert(strikes.every((n,i)=>!i || n.path!==strikes[i-1].path));
}
music.footfall(1,'tile');
assert(notes.some(n=>n.path==='sfx/tile_contact.ogg'));
music.morning(1,.5);
music.playAwakeningSilenceAndBurst();
const startScore=notes.length;
let visibleTime=0;
music.cueTime=()=>visibleTime;
for(let i=0;i<=Math.ceil(c.end*60);i++)music.scoreFilm(visibleTime=i/60);
const played=notes.slice(startScore);
assert(played.length>80);
for(const at of [c.studio,c.rise,c.summit,c.pavilion,c.river,c.skim,c.arch,c.boat,c.registered,c.dry,c.frame,c.title])
  assert(played.some(n=>n.at>=at && n.at-at<.017),'missing sound cue '+at);
music.scoreFilm(c.end);
assert.equal(notes.length,startScore+played.length);
assert(notes.some(n=>n.path.includes('chime')) && !notes.some(n=>n.path.includes('church')));
for(const path of new Set(notes.map(n=>n.path))) {
  assert(/^(piano|sfx)\/[a-zA-Z0-9_.]+$/.test(path));
  assert((await readFile('public/audio/'+path)).length>512);
}
music.dispose();
console.log('Whole-tone attacks and offline morning samples OK');
const paint=world.pigments;
assert.equal(paint.tubes.length,3);
assert(!repair.returnWith(paint));
assert(!repair.begin(player.position));
// Walk up the real deck with the production movement controller.
player.teleportTo(new V(9.5,0,0),new V(0,2,0));
player.setEnabled(true);
player.key('KeyW',true);
for(let i=0;i<70;i++) player.update(1/60,i/60,world.getEventState());
player.key('KeyW',false);
assert(Math.abs(player.position.x)<1.4 && player.position.y>2,JSON.stringify(player.position));
assert(world.nearby(player.position));
assert.equal(world.getWalkHeight(0,0,0),.035);
assert(!paint.collect(new V(.65,.035,0)),'cannot take tube from below deck');
for(const id of ['bridge','wheat','tower']) {
  assert(world.guide.call(start,new V(1,0,0),id));
  world.update(.1,11,start,0);
  assert(world.guide.marker);
  const point=paint.sites[id];
  player.teleportTo(point,world.viewpointLookTarget);
  assert(player.position.distanceTo(point)<.15,JSON.stringify(player.position));
  assert.equal(paint.collect(player.position).id,id);
  assert(!paint.collect(player.position));
  world.guide.dismiss(id);
  assert(!world.guide.marker);
}
assert(paint.full);
assert(!world.getEventState().vortexRestored);
assert(repair.returnWith(paint));
assert(!repair.returnWith(paint));
player.enterGallery(room,true);
assert(room.near(player.position));
repair.update(10);
assert.equal(repair.progress,0);
assert(repair.begin(player.position));
let peak=0;
for(let i=0;i<140;i++) {
  repair.update(.05);room.update(.05,i*.05);
  peak=Math.max(peak,repair.ink.mesh.count);
  assert.equal(pond.repair.value,repair.progress);
  assert.equal(star.repair.value,0);
}
assert(repair.done && peak>120 && !room.restoration.home);
room.select(0);assert(!room.activeRepair.done);
room.select(1);assert(room.activeRepair.done);
console.log('Walking, skim, vitality decay, dragonfly, pigments and manual repair OK');
// Finite differences on both sides of EVERY knot, independently of
// display refresh. Include the opening hold and the landing at rest.
const stateAt=t=>{
  const lens=new PerspectiveCamera(59,9/16,.055,460);
  new MonetCG(lens).update(t);
  return [...lens.position.toArray(),...lens.rotation.toArray().slice(0,3),lens.fov,lens.zoom];
};
for(const t of monetKnots) {
  const h=.0005,[a,b,d,e,f]=[-2,-1,0,1,2].map(i=>stateAt(t+i*h));
  for(let k=0;k<d.length;k++) {
    const left=(a[k]-2*b[k]+d[k])/(h*h),right=(f[k]-2*e[k]+d[k])/(h*h);
    assert(Math.abs(left-right)<.24,'acceleration discontinuity '+[t,k,left,right]);
    assert(Math.abs(2*d[k]-b[k]-e[k])/h<.05,'velocity discontinuity '+[t,k]);
  }
}
for(const [aspect,hz] of [[16/9,30],[1200/968,60],[9/16,120],[21/9,60],[9/21,30]]) {
  const lens=new PerspectiveCamera(59,aspect,.055,460);
  openMonet(lens);
  const track=new MonetCG(lens);
  const eye=lens.position.clone(),q=lens.quaternion.clone();
  let shot=track.update(0);
  assert(eye.distanceTo(lens.position)<1e-9 && q.angleTo(lens.quaternion)<1e-6);
  let speed=0,turn=0;
  for(let i=0;i<=Math.ceil(c.end*hz);i++) {
    const next=track.update(1/hz);
    speed=Math.max(speed,hz*lens.position.distanceTo(eye));
    turn=Math.max(turn,hz*q.angleTo(lens.quaternion));
    for(const k of ['melt','registration','mount','plaque']) assert(next[k]>=shot[k]);
    if(next.registration===1) {
      const gate=monetGate(aspect);
      const px=(x,y,z=front)=>{
        const p=new V(x,y,z).project(lens);
        return [600*(1+p.x/gate.width),484*(1-p.y/gate.height)];
      };
      // Test the actual seeded flower centres as well as the inverse projection.
      const daubs=world.group.getObjectByName('画中水影 · 横笔').instanceMatrix.array;
      for(const [j,x,y] of [[0,123,754],[3,511,728],[5,657,652],[7,820,622],[10,523,544],[13,86,935]]) {
        const k=16*9*j+12;
        const [u,v]=px(daubs[k],daubs[k+1],daubs[k+2]);
        assert(Math.hypot(u-x,v-y)<.01,JSON.stringify({u,v,x,y}));
      }
      for(const [x,y] of [[510,757],[672,758],[859,704],[620,445],[113,913]]) {
        const mark=waterMark(x,y);
        const [u,v]=px(mark.x,mark.y,mark.z);
        assert(Math.hypot(u-x,v-y)<.01);
      }
      assert(Math.abs(px(0,arch(0))[1]-237)<.01);
      assert(Math.abs(px(0,arch(0)+railHeight)[1]-49)<.01);
      for(const at of [95,382,691,975]) {
        const x=railX(at);
        assert(Math.abs(px(x,arch(x)+railHeight)[0]-at)<.01);
      }
      const mounted=monetGate(aspect,next.mount);
      assert(Math.abs(aspect*mounted.width/mounted.height-1200/968)<1e-8);
      assert(mounted.width<=1 && mounted.height<=1);
      if(next.mount>0)assert.equal(next.melt,1);
    } else assert.equal(next.melt,0);
    eye.copy(lens.position);q.copy(lens.quaternion);shot=next;
  }
  assert(speed>22 && speed<26 && turn<1.06);
  assert(shot.done && shot.time===c.end && shot.melt===1 && shot.mount===1 && shot.plaque===1);
}
for(const time of [0,c.rise/2,c.rise,c.end]) {
  world.filmFrame(camera,{time});
  assert.equal(world.vitalityAt(start),world.vitalityAt(end));
  if(!time)assert.equal(world.vitalityAt(start),0);
  else if(time<c.rise)assert(world.vitalityAt(start)>.3 && world.vitalityAt(start)<.7);
  else assert.equal(world.vitalityAt(start),1);
}
world.filmFrame(camera);
world.finishAwakening();
world.update(.1,90,start,0);
assert.equal(world.vitalityAt(end),1);
for(let k=0;k<24;k++) world.update(.1,90+k*.1,start,0,false);
assert(world.bloom.buds.every(b=>b.phase===1));
assert(world.getEventState().vortexRestored);
console.log('Continuous track, four post centres, arch crown and both film orientations OK');
const resources=new Set([...Object.values(world.finishes).map(m=>m.value),post.surface,post.surface.depthTexture,post.mirror,world.light.wakeMap.value,world.light.priorWake.value,world.light.shootMap.value,post.quad.geometry,post.quad.material,world.light.grain.value,world.light.oil.value,map]);
world.group.traverse(o=>{
  if(o instanceof InstancedMesh) resources.add(o);
  if(o instanceof Mesh) { resources.add(o.geometry); resources.add(o.material); }
});
const released=new Set();
for(const r of resources) r.addEventListener('dispose',()=>{assert(!released.has(r),'double disposal');released.add(r)});
player.bindWorld();
player.update(.016,92,world.getEventState());
post.dispose();post.dispose();
world.dispose();world.dispose();
assert.equal(released.size,resources.size);
assert(!world.group.children.length && !world.reflection.value);
assert.equal(touch.tips.size,0);
assert.equal(stems.beds.size,0);
assert.equal(touch.visit.trail.length,0);
assert.equal(life.sound,undefined);
assert.equal(pond.repair.value,1);
const revisit=new MonetWorld();
revisit.pigments.order.push(...paint.order);
revisit.finishAwakening();
assert(revisit.pigments.full && revisit.vitalityAt(end)===1);
revisit.dispose();
player.dispose();room.dispose();star.texture.dispose();pond.texture.dispose();art.dispose();night.dispose();
assert.equal(room.group.children.length,0);
console.log('Free roam, hall return, revisit and disposal OK',released.size);
