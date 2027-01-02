// Headless simulation of the same character, map, star and air fields used by main.ts.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export * as kit from './src/shaders/painterlyShaders';
    export {ReturnPortal} from './src/world/ReturnPortal';
    export {StarryNightWorld} from './src/world/StarryNightWorld';
    export {PlayerController} from './src/gameplay/PlayerController';
    export {BorrowedStar} from './src/gameplay/BorrowedStar';
    export {Vector3 as V,PerspectiveCamera,Ray} from 'three';
    export {brookLevel,brookZ,wheatMask} from './src/world/Vegetation';`},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {kit,ReturnPortal,StarryNightWorld,PlayerController,BorrowedStar,V,PerspectiveCamera,Ray,brookLevel,brookZ,wheatMask}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const w=new StarryNightWorld(kit),atlas=w.atlas;
assert.equal(w.groundMaterial(w.bridgePosition),'stone');
assert.equal(w.groundMaterial(w.spawnPosition),'soil');
assert.equal(w.groundMaterial(new V(14,w.getGroundHeight(14,52),52)),'grass');
for(const garden of [false,true]) {
  const origin=w.spawnPosition,gate=new ReturnPortal(w.group,origin,garden);
  assert(!gate.update(2,origin,true));
  assert(!gate.update(.1,origin.clone().add(new V(3,0,0)),true));
  assert(!gate.update(.1,origin.clone().add(new V(1.56,0,0)),true));
  assert(gate.update(.1,origin.clone().add(new V(1.54,0,0)),true));
  assert(!gate.update(.1,origin.clone().add(new V(0,1,0)),true));
  assert(!gate.update(.1,origin,false));
  assert(gate.update(.1,origin,true));
  let disposed=0;
  const panel=gate.frame.children[0];
  for(const resource of [panel.geometry,panel.material]) resource.addEventListener('dispose',()=>disposed++);
  gate.dispose();
  assert.equal(disposed,2);
  assert.equal(gate.frame.parent,null);
}
const camera=new PerspectiveCamera(59,16/9,.055,460);
const events={addEventListener(){}};
globalThis.window=events;
const p=new PlayerController(w,camera);
let elapsed=0;
const step=(n=1,dt=1/60)=>{
  for(let i=0;i<n;i++){
    p.update(dt,elapsed+=dt,w.getEventState());
    assert(Number.isFinite(p.position.length()));
  }
};
const place=(x,z)=>{
  p.teleportTo(new V(x,0,z),new V(x,w.getGroundHeight(x,z)+1.42,z-6));
  p.setEnabled(true);
  step(4);
};
place(0,52);
const steps=[];
w.stepSound=surface=>steps.push(surface);
w.soleContact(0,p.position.y,52,'step',1);
assert.deepEqual(steps,['soil']);
w.stepSound=undefined;
const base=p.position.y;
p.key('Space',true);step(2);p.key('Space',false);
let jump=0;
for(let i=0;i<65;i++){step();jump=Math.max(jump,p.position.y-base);}
assert(Math.abs(jump-1.25)<.01 && p.isGrounded);
// Reach the spire before visiting any other location.
p.moveStick(.08,.05);
step(60);
assert(p.speed<.01);
place(0,52);
p.key('KeyW',true);
step(25);
assert(Math.abs(p.speed-7.6)<.1);
p.key('KeyW',false);
step(25);
assert(p.speed<.01);
const paint=w.pigments;
for(const tube of paint.tubes) {
  const part=tube.geometry.attributes.finish;
  const finishes=new Set();
  for(let j=0;j<part.count;j++)finishes.add(part.getZ(j));
  assert.deepEqual([...finishes],[0,1,2],'metal, printed sleeve and oil are distinct');
  assert.equal(tube.parent,w.group);
}
assert.equal(w.getEventState().glidingUnlocked,true);
assert.equal(w.getNearbyInteraction(w.viewpointPosition),null);
assert(!paint.collect(w.bridgePosition),'bridge deck is a different layer');
const approaches={
  tower(){
    place(17.8,-22);
    p.key('KeyA',true);
    step(180);
    assert(p.isGrounded && w.getNearbyInteraction(p.position)?.id==='weathervane');
    assert.equal(w.getNearbyInteraction(p.position)?.label,'唤回夜风');
    assert(!paint.collect(p.position),'tower terrace is below the pigment');
    p.key('KeyA',false);
    step(12);
    p.key('Space',true);
    step(185);
    assert(p.gliding && p.position.distanceTo(w.spireLift)<1.6,'hover beside the vane');
    assert(!paint.collect(p.position),'the spire is a scenic lookout');
    p.key('Space',false);
    step(120);
    assert(p.isGrounded);
    const white=paint.sites.tower;
    place(white.x+4,white.z);
    p.key('KeyA',true);
    step(34);
    assert(p.isGrounded);
    assert.equal(paint.collect(p.position)?.id,'tower');
  },
  bridge(){
    const blue=paint.sites.bridge;
    place(blue.x+5,blue.z);
    p.key('KeyA',true);
    step(40);
    assert.equal(w.groundMaterial(p.position),'water');
    assert.equal(paint.collect(p.position)?.id,'bridge');
  },
  wheat(){
    const field=paint.sites.wheat;
    place(field.x-7,field.z);
    p.key('KeyD',true);
    step(57);
    assert(wheatMask(p.position.x,p.position.z)>.9);
    assert.equal(paint.collect(p.position)?.id,'wheat');
  },
};
const ids=Object.keys(approaches);
let orders=0;
for(const first of ids) for(const second of ids) if(first!==second) {
  paint.order.length=0;
  const order=[first,second,ids.find(k=>k!==first && k!==second)];
  for(const [index,id] of order.entries()){
    assert(!paint.full && !paint.order.includes(paint.next));
    approaches[id]();
    assert.deepEqual(paint.order,order.slice(0,index+1));
    assert(!paint.collect(p.position),'duplicate');
  }
  assert(paint.full && paint.next===undefined);
  orders++;
}
assert.equal(orders,6);
assert(w.restoreWeathervane(),'no collection requires any of the optional interactions');
console.log('East ramp and updraft, woodland, ford, upper wheat OK',{orders});
const flown=p.glidedDistance;
// No camera key can move the traveller or spend altitude while sightseeing.
place(17,57);
const start=p.position.clone();
p.key('ArrowRight',true);
p.key('ArrowDown',true);
step(30);
assert(p.yaw>.8 && p.pitch>.5);
assert(p.position.distanceTo(start)<.001);
p.key('Space',true);
step(120);
assert(p.gliding && p.speed===0 && p.position.y>start.y+1.2);
assert.equal(p.glidedDistance,flown);
const hover=p.position.clone(),right=p.yaw;
p.key('ArrowDown',false);
p.key('ArrowRight',false);
p.key('ArrowUp',true);
p.key('ArrowLeft',true);
step(120);
assert(p.pitch<-.4 && p.yaw<right-3);
assert(p.position.distanceTo(hover)<.001);
p.key('Space',false);
step(60);
assert(p.isGrounded);
for(const [code,x,z] of [['KeyW',0,-1],['KeyA',-1,0],['KeyS',0,1],['KeyD',1,0]]){
  place(17,57);
  p.position.y+=12;
  p.grounded=false;
  p.key('Space',true);
  step(30);
  const from=p.position.clone();
  p.key(code,true);step(28);
  const offset=p.position.clone().sub(from);
  assert(offset.x*x+offset.z*z>4 && p.speed>13);
  p.key(code,false);step();
  assert(p.speed>0 && p.speed<14);
  step(40);
  const stop=p.position.clone();
  assert.equal(p.speed,0);
  step(90);
  assert(p.position.distanceTo(stop)<.01);
}
console.log('Hover and WASD OK',hover.toArray());
const stream=atlas.lanes[1][15];
atlas.sample(stream);
assert.equal(atlas.boost,1);
assert.equal(w.skim(new V(9,brookLevel(9)+.73,brookZ(9))),'water');
assert(!w.skim(w.bridgePosition));
const roof=w.roofs[0];
assert.equal(w.skim(new V(roof.x,roof.y+roof.rise+.46,roof.z)),'tile');
// Natural wind paths and the traveller's wake still share the star batch.
atlas.begin(1/60,elapsed,stream,true,true,16);
atlas.ink.finish();
assert(atlas.ink.mesh.count>0);
assert(atlas.lift>0);
place(17,57);
p.position.y+=30;
p.grounded=false;
p.key('Space',true);
p.key('KeyW',true);
p.pitch=.69;step(70);
const dive=p.position.y,speed=p.speed;
p.pitch=-.43;step(42);
console.log('Dive',speed,'pull-up',p.position.y-dive);
assert(speed>19 && p.position.y>dive+.7);
const audio=new Proxy({},{get:()=>()=>{}});
const record={starThrows:0,starSkips:0};
const star=new BorrowedStar(w,audio,record);
const origin=new V(8,brookLevel(8),brookZ(8));
camera.rotation.set(-.21,-Math.PI/2,0,'YXZ');
camera.updateMatrixWorld();
star.press(camera,origin);
const drawStar=(n=1)=>{
  for(let i=0;i<n;i++) {
    atlas.begin(1/60,elapsed,origin,true,false,0);
    star.update(1/60,elapsed+=1/60,camera,origin);
    atlas.ink.finish();
  }
};
drawStar(12);star.release(camera,origin);
drawStar(37);
console.log('Water',record,star.state,star.position.toArray());
assert(record.starSkips>0 && star.away);
star.press(camera,origin);
drawStar(80);
assert.equal(star.state,'home');
const meadow=new V(17,w.getGroundHeight(17,43),43);
assert.equal(w.starContact(meadow,meadow,true),'meadow');
w.starImpact(meadow);
assert.equal(w.steps.starWave.z,0);
const pane=w.windows.find(win=>!win.tall);
const outside=pane.pos.clone().add(new V(Math.sin(pane.yaw),0,Math.cos(pane.yaw)));
const inside=pane.pos.clone().lerp(outside,-.69);
assert.equal(w.starContact(outside,inside,true),'window');
const hit=w.update(.1,elapsed,p.position,0);
assert.equal(hit.newlyLitWindows,1);
assert.equal(w.update(.1,elapsed,p.position,0).newlyLitWindows,0);
assert.equal(w.starContact(outside,w.bellDust,true),'bell');
assert(w.chimeWave() && !w.chimeWave());
for(let i=0;i<30;i++) w.update(.1,elapsed+=.1,p.position,0);
assert(w.panes.material.uniforms.uBellWave.value.w>28);
assert.equal(w.lit,1,'a passing bell wave must not count as a discovery');
assert(pane.glow>0);
for(let i=0;i<80;i++) w.update(.1,elapsed+=.1,p.position,0);
assert.equal(pane.glow,0,'an abandoned window fades with the trail');
assert.equal(w.lit,1,'a faded window is still remembered');
const cat=w.catPosition.clone().add(new V(.61,.6,0));
assert.equal(w.starContact(cat,cat,true),'cat');
const before=w.catPosition.y;
w.updateCat(p.position,.32,elapsed);
assert(w.catPosition.y>before+.15);
for(let i=0;i<80;i++) w.updateCat(p.position,1/60,elapsed+=1/60);
assert(w.canPet());
const greeting=new Ray(outside,inside.clone().sub(outside).normalize());
assert(!w.tapWindow(greeting),'a faded pane stays quiet');
assert.equal(w.starContact(outside,inside,true),'window');
for(let i=0;i<7;i++) assert.equal(w.update(.1,elapsed+=.1,p.position,0).newlyLitWindows,0);
assert(w.tapWindow(greeting),'lit window answers from the street');
assert.equal(w.panes.material.uniforms.uVisitor.value.y,0);
assert(!w.tapWindow(new Ray(inside,greeting.direction.clone().negate())),'no knock through wall');
const lamp=w.lamps.find(l=>l.scale===1);
const ember=lamp.ember;
assert.equal(w.starContact(lamp.pos,lamp.pos,false),'lamp');
w.life.lights(.1,w.spawnPosition,true);
assert.equal(lamp.ember,ember,'an aiming preview must not ignite a street');
assert.equal(w.starContact(lamp.pos,lamp.pos,true),'lamp');
for(let i=0;i<20;i++) w.life.lights(.1,w.spawnPosition,true);
assert(lamp.ember>.9 && w.lamps.filter(l=>l.ember>.8).length>4);
for(let i=0;i<145;i++) w.life.lights(.1,w.spawnPosition,true);
assert.equal(lamp.ember,ember);
assert(w.life.lights(.1,lamp.pos,true)>=0);
assert.equal(w.life.lights(.1,lamp.pos,true),-1);
assert(lamp.ember>ember);
const eye=w.viewpointPosition.clone().add(new V(0,2,0));
const tap=(x,y)=>w.tapNight(new Ray(eye,new V(x,y,-1).normalize()));
assert.equal(tap(.49,.405),'moon');
assert.equal(tap(-.214,.118),9);
assert.equal(tap(.95,-.1),undefined);
let gathered=0;
const insects=()=>{
  atlas.ink.mesh.count=0;
  if(w.life.draw(atlas.ink,.1,elapsed+=.1,eye,meadow,true)) gathered++;
};
insects();
assert(atlas.ink.mesh.count>0);
for(let i=0;i<40;i++) insects();
assert.equal(gathered,1);
assert.equal(atlas.ink.mesh.count,64);
for(let i=0;i<25;i++) {
  atlas.ink.mesh.count=0;
  w.life.draw(atlas.ink,.1,elapsed+=.1,eye,p.position,false);
}
assert.equal(atlas.ink.mesh.count,0);
assert.equal(w.lit,1);
console.log('Interactions OK',w.lit,'windows, lamp relay, moon, star notes, meadow swarm');
assert(w.restoreWell());
assert.equal(w.getEventState().wellRestored,true);
assert(w.restoreCypress());
assert.equal(w.getNearbyInteraction(w.viewpointPosition),null,'optional landmarks never launch the old ending');
w.dispose();
