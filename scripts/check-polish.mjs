// Additional integration checks for repeat visits and free movement.
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export * as kit from './src/shaders/painterlyShaders';
    export {StarryNightWorld} from './src/world/StarryNightWorld';
    export {MonetWorld} from './src/world/MonetWorld';
    export {ViewInput} from './src/gameplay/ViewInput';
    export {PlayerController} from './src/gameplay/PlayerController';
    export {Restoration} from './src/gameplay/Restoration';
    export {Joinery} from './src/world/GardenJoinery';
    export * from './src/gameplay/Journey';
    export {PerspectiveCamera,Vector3 as V,Ray} from 'three';`},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {kit,StarryNightWorld,MonetWorld,PlayerController,ViewInput,Restoration,Joinery,
  newJourney,loadJourney,saveJourney,clearJourney,PerspectiveCamera,V,Ray}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));

const store=new Map();
globalThis.localStorage={
  setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k),
};
const partial={...newJourney(),startedAt:123,pigments:['tower'],discoveredMemories:['letter'],wellRestored:true};
saveJourney('night',partial,[2,5]);
store.set('ruhua:restored:pond','["bridge","tower","wheat"]');
store.set('ruhua:restored:pond:seals','["letter","letter","invalid","windmill"]');
const pond=loadJourney('pond');
assert(pond.history.paintingRestored);
assert.deepEqual(pond.history.discoveredMemories,['letter','windmill']);
saveJourney('pond',pond.history,[]);
assert.deepEqual(loadJourney('night'),{history:partial,windows:[2,5]});
clearJourney('night');
assert.deepEqual(loadJourney('night').history,newJourney());
assert.deepEqual(loadJourney('pond'),pond);
saveJourney('night',partial,[2,5]);
clearJourney('pond');
assert.deepEqual(loadJourney('pond').history,newJourney());
assert.deepEqual(loadJourney('night').history,partial);
const plate={repair:{value:0}},repair=new Restoration(plate);
repair.resumeCompleted();
assert(repair.done && plate.repair.value===1);
repair.reset();
assert(!repair.home && !repair.done && !repair.progress && !plate.repair.value);
repair.resumeReady();
assert(repair.begin(new V()));
repair.ink.mesh.geometry.dispose();
repair.ink.mesh.material.dispose();
repair.ink.mesh.dispose();
console.log('Independent progress, legacy seals, reset and re-entry OK');

// Check both ends of every chamfered board before landmark batching.
const rail=Joinery.prototype.rail;
let caps=0;
Joinery.prototype.rail=function(...args) {
  rail.apply(this,args);
  for(let i=this.indices.length-36;i<this.indices.length;i+=3) {
    const [a,b,c]=this.indices.slice(i,i+3);
    const pos=k=>new V().fromArray(this.xyz,3*k);
    const N=pos(b).sub(pos(a)).cross(pos(c).sub(pos(a))).normalize();
    for(const k of [a,b,c]) assert(N.dot(new V().fromArray(this.normals,3*k))>.99999,'cap normal');
  }
  caps+=2;
};
globalThis.window={addEventListener(){},removeEventListener(){}};
const night=new StarryNightWorld(kit),garden=new MonetWorld();
Joinery.prototype.rail=rail;
assert(caps>1000);
console.log('Uniform outward cap normals',caps);
const camera=new PerspectiveCamera(59,16/9,.055,460);
const player=new PlayerController(night,camera);
const memories={letter:[.45,14],cobalt:[-26,36.8],windmill:[-2.8,-15.75],paper_house:[3.7,-17.25]};
for(const [id,[x,z]] of Object.entries(memories)) {
  const p=new V(x,night.getGroundHeight(x,z),z);
  const point=night.memories.target(id);
  camera.position.copy(p).add(new V(0,2,3));
  camera.lookAt(point);
  camera.updateMatrixWorld();
  for(let i=0;i<3;i++) {
    const look=point.clone().sub(p).normalize();
    assert.equal(night.getNearbyInteraction(p,look)?.id,id);
    night.interactions.update(p,i,true);
    assert.equal(night.interactions.pick(p,camera,640,360,1280,720)?.id,id);
    assert.equal(night.discoverMemory(id),i===0);
    night.interactions.consumed();
    night.memories.update(3,i*3);
    const target=garden.memories.target(id);
    const origin=target.clone().add(new V(0,1,2));
    const foot=target.clone().add(new V(0,-.6,1));
    assert.equal(garden.nearby(foot)?.id,id);
    assert.equal(garden.nearby(foot,new Ray(origin,target.clone().sub(origin).normalize()))?.id,id);
    garden.memories.touch(id);
    garden.memories.close();
  }
}
assert.equal(garden.memories.found.size,4);
console.log('Three visits by F and click to all eight keepsakes OK');

// Replay a locked cursor recentering across a 1280 px viewport. Test raw
// input, a fast genuine coalesced sweep, then loss of focus mid-frame.
{
  const doc=new EventTarget(),canvas=new EventTarget();
  canvas.ownerDocument=doc;
  canvas.setPointerCapture=()=>{};
  const emit=(target,name,data={})=>target.dispatchEvent(Object.assign(new Event(name),data));
  canvas.requestPointerLock=()=>{doc.pointerLockElement=canvas;emit(doc,'pointerlockchange');};
  doc.exitPointerLock=()=>{doc.pointerLockElement=null;emit(doc,'pointerlockchange');};
  const input=new ViewInput(canvas,()=>player,()=>true,()=>false,()=>assert.fail('lock failed'));
  player.setEnabled(true);
  const event={pointerId:1,pointerType:'mouse',button:0,clientX:100,clientY:70};
  emit(canvas,'pointerdown',event);
  emit(canvas,'pointerup',event);
  const yaw=player.viewYaw,pitch=player.pitch;
  const move=(x,y,samples)=>emit(doc,'pointermove',{...event,movementX:x,movementY:y,getCoalescedEvents:()=>samples});
  move(640,-360);
  input.flush(1/60,player);
  assert.equal(player.viewYaw,yaw);
  assert.equal(player.pitch,pitch);
  move(13,-4);
  input.flush(1/60,player);
  assert.equal(player.viewYaw,yaw+.0026*13);
  assert.equal(player.pitch,pitch-.0026*4*.86);
  const before=player.viewYaw;
  move(200,0,Array(10).fill({movementX:20,movementY:0}));
  input.flush(1/60,player);
  assert(player.viewYaw>before && player.viewYaw-before<.23);
  const stopped=player.viewYaw;
  move(59,0);
  input.release();
  input.flush(1/60,player);
  assert.equal(player.viewYaw,stopped);
}

let lockedFrames=0;
for(const world of [night,garden]) {
  player.bindWorld(world);
  player.setEnabled(true);
  const origin=world.spawnPosition;
  const place=()=>player.teleportTo(origin,origin.clone().add(new V(0,1.42,-6)));
  let fixed;
  const lock=()=>fixed=[player.viewYaw,player.pitch];
  const tick=()=>{
    player.update(1/60,clock+=1/60,world.getEventState());
    if(!fixed) return;
    const [yaw,pitch]=fixed;
    assert.equal(player.viewYaw,yaw);
    assert.equal(player.pitch,pitch);
    assert.equal(camera.rotation.y,-yaw);
    assert.equal(camera.rotation.x,-pitch);
    assert.equal(camera.rotation.z,0);
    lockedFrames++;
  };
  let clock=0;
  place();
  player.key('ArrowRight',true);
  for(let i=0;i<16;i++) tick();
  player.key('ArrowRight',false);
  const released=player.viewYaw;
  tick();
  assert.equal(player.viewYaw,released);
  player.turnView(484,-32);
  const yaw=player.viewYaw,pitch=player.pitch;
  lock();
  for(const key of ['KeyA','KeyD','KeyS','KeyW']) {
    player.key(key,true);
    for(let i=0;i<24;i++) tick();
    player.key(key,false);
    assert.equal(camera.rotation.y,-yaw);
    assert.equal(camera.rotation.x,-pitch);
  }
  player.key('Space',true);
  for(let i=0;i<10;i++) tick();
  assert(!player.isGrounded && !player.gliding);
  for(let i=0;i<35;i++) tick();
  assert(player.gliding);
  for(const key of ['KeyA','KeyD','KeyW','KeyS']) {
    player.key(key,true);
    for(let i=0;i<13;i++) tick();
    player.key(key,false);
  }
  player.key('Space',false);
  for(let i=0;i<85;i++) tick();
  assert(player.isGrounded);
  fixed=undefined;
  if(world===night) {
    const well=world.wellPosition;
    player.teleportTo(well.clone().add(new V(0,0,2.1)),well);
    player.turnView(85,40);
    tick();
    lock();
    const chosen=camera.quaternion.clone();
    assert(player.touch(well,'well',()=>world.restoreWell()));
    for(let i=0;i<110;i++) tick();
    assert(camera.quaternion.angleTo(chosen)<1e-6);
    assert(!world.restoreWell());
    assert.equal(world.wellAge,0);
  }
  place();
  lock();
  player.position.y+=25;
  player.grounded=false;
  player.key('Space',true);
  player.key('KeyW',true);
  const speed=[];
  for(let i=1;i<=60;i++) {
    tick();
    if(i%12===0) speed.push(+player.speed.toFixed(2));
  }
  assert(speed[0]<6 && speed[4]>13 && speed.slice(1).every((v,i)=>v>speed[i]),speed.join(','));
  const trunk=world.solids.items.find(b=>b.trunk && b.high-b.low>4 && Math.abs(b.x)<85 && Math.abs(b.z)<85);
  place();
  const p=player.position;
  p.set(trunk.x,trunk.high+20,trunk.z);
  player.grounded=false;
  let bursts=0;
  for(let i=0;i<200 && !player.isGrounded;i++) {
    const from=p.clone();
    tick();
    if(world.leaves.update(1/60,from,p,true)) bursts++;
  }
  assert(player.isGrounded && p.y<trunk.high-1 && bursts===1,JSON.stringify({trunk,p,bursts}));
  assert(Math.hypot(p.x-trunk.x,p.z-trunk.z)>=trunk.radius+.55);
  assert(world.leaves.mesh.visible);
  for(let i=0;i<36;i++) world.leaves.update(.1,p,p,false);
  assert(!world.leaves.mesh.visible);
  // Walk into the world boundary at a non-zero yaw, then turn away
  // with WASD. Neither collision nor model heading can steer the lens.
  const edge=new V(119,0,110);
  player.teleportTo(edge,new V(129,1.7,110));
  lock();
  player.key('KeyW',true);
  for(let i=0;i<52;i++) tick();
  assert.equal(player.position.x,120);
  player.key('KeyW',false);
  player.key('KeyS',true);
  for(let i=0;i<17;i++) tick();
  player.key('KeyS',false);
  assert(player.position.x<119);
  // A lateral pass behind a tree used to collapse a six-metre boom
  // to the trunk in one tick. Check the rendered camera on EVERY tick.
  const {x,z}=origin;
  world.solids.trunk(x+2,z+2.9,origin.y-5,origin.y+8,.5);
  world.solids.box(x,z+8,origin.y-5,origin.y+8,18,.6);
  place();lock();
  let worst=0,nearest=Infinity;
  player.key('KeyD',true);
  for(let i=0;i<42;i++) {
    const previous=player.clearance;
    tick();
    worst=Math.max(worst,previous-player.clearance);
    nearest=Math.min(nearest,player.clearance);
  }
  player.key('KeyD',false);
  assert(nearest<3 && worst<.78,'lateral boom: '+[nearest,worst]);
  for(let i=0;i<80;i++) tick();
  assert(player.clearance>5.9,'boom did not recover');
  place();lock();
  player.key('KeyS',true);
  for(let i=0;i<110;i++) tick();
  assert(player.position.z-z>6 && player.position.z-z<7.2 && player.speed<.01);
  assert(player.clearance<1);
  player.key('KeyS',false);
  player.key('KeyW',true);
  for(let i=0;i<60;i++) tick();
  player.key('KeyW',false);
  assert(player.clearance>4);
  console.log('Trunk pass, wall and rebound OK',{nearest,worst});
  console.log(world.group.name,'orbit, glide m/s',speed,'trunk descent and leaf retirement OK');
}
console.log('Zero yaw/pitch drift through walk, reversal, leap, glide, contact and collision',{lockedFrames});
player.dispose();
garden.dispose();
night.dispose();
