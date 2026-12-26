import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Drive the same world entry points used by the controller and projectiles.
// No renderer, network, save slot or frozen 'test' shader uniforms required.
const bundle=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {Vector3,PerspectiveCamera} from 'three';
    export {StarryNightWorld} from './src/world/StarryNightWorld';
    export {MonetWorld} from './src/world/MonetWorld';
    export {memoryIds} from './src/types/manifest';
    export * as kit from './src/shaders/painterlyShaders';
  `},bundle:true,write:false,format:'esm',platform:'node',
});
const {Vector3:V,PerspectiveCamera,StarryNightWorld,MonetWorld,memoryIds,kit}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

for(const garden of [false,true]) {
  const world=garden ? new MonetWorld() : new StarryNightWorld(kit);
  const sample=p=>garden ? world.growthAt(p) : world.lifeTrail.lifeAt(p);
  const ground=(x,z)=>new V(x,world.getGroundHeight(x,z),z);
  const start=garden?ground(1.58,8.13):ground(17,46);
  const away=ground(91,-86),test=ground(26,21);
  let time=0;
  const advance=(n,p=away,flight=false)=>{
    for(let i=0;i<n;i++){
      time+=.1;
      if(garden) world.update(.1,time,p,flight?9:0,p!==away,flight);
      else world.update(.1,time,p,flight?9:0,p!==away,!flight,0,false,flight);
    }
  };
  const sequence=[];
  advance(1);
  assert.equal(sample(start),0);
  advance(4,start);
  assert(sample(start)>.01 && sample(start)<.97);
  advance(12,start);
  assert(sample(start)>.98);
  advance(15);
  assert(sample(start)>.98,'no afterglow');
  for(let i=0;i<24;i++) {
    advance(5);
    sequence.push(sample(start));
  }
  assert(sequence.some(v=>v>.1 && v<.9));
  assert(sequence.every((v,i)=>!i || v<=sequence[i-1]+.005));
  assert.equal(sequence.at(-1),0);
  advance(12,start.clone().add(new V(0,2.1,0)),true);
  assert(sample(start)>.98,'low glide missed the roots');
  if(garden) world.paintWater(test,true);
  else world.paintStar(test,true);
  advance(14);
  assert(sample(test)>.98,'projectile did not reach the growth field');

  // The same discovery calls are used at save re-entry. Saturate both
  // footprint buffers far away, then outwait even the slowest decay.
  for(const id of memoryIds) {
    if(garden) world.memories.found.add(id);
    else world.discoverMemory(id);
  }
  world.pigments.resume(['wheat']);
  if(garden) world.dewTaken=true;
  else world.resumeLandmarks(true,true,true);
  for(let i=0;i<160;i++) {
    if(garden) {world.dab(away,2);world.paintWater(away,true)}
    else world.paintStar(away,true);
    advance(1);
  }
  advance(116);
  const islands=memoryIds.map(id=>world.memories.target(id));
  islands.push(world.pigments.sites.wheat,...(garden?[world.dew]:[world.cypressPosition,world.wellPosition]));
  for(const p of islands) assert(sample(p)>.97,'forgotten island '+p.toArray());
  assert.equal(sample(test),0);
  assert.equal(sample(start),0);
  if(garden) {
    world.filmFrame(new PerspectiveCamera(),{time:0});
    for(const p of islands) assert(sample(p)>.97,'island went dark on the first frame');
    world.filmFrame(new PerspectiveCamera());
  }
  world.finishAwakening();
  advance(120);
  assert.equal(sample(test),1);
  assert.equal(sample(start),1);
  assert.equal(world.getEventState().vortexRestored,true);
  console.log(world.group.name,'walk / glide / cast / decay / permanent roots / finale OK',
    sequence.map(v=>v.toFixed(2)).join(' '));
  world.dispose();
}
