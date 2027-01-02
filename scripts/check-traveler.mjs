// Pose continuity at 60 Hz, independent of GPU timing and world generation.
import {build} from 'esbuild';
import assert from 'node:assert/strict';

const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {PlayerController} from './src/gameplay/PlayerController';
    export {gardenMantle} from './src/data/mantle';
    export {Vector3 as V,PerspectiveCamera} from 'three';`},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {PlayerController,gardenMantle,V,PerspectiveCamera}=await import(
  'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
globalThis.window={addEventListener(){},removeEventListener(){}};
let wet=false;
const world={spawnPosition:new V(),viewpointLookTarget:new V(0,1.42,-5),
  cameraDistance:(_p,_d,r)=>r, getWalkHeight:()=>0,getGroundHeight:()=>0,groundMaterial:()=>wet?'water':'grass',
  resolveHorizontalCollision:()=>true,maxFootHeight:()=>Infinity,constrainCloth(){},updraft:()=>0};
const p=new PlayerController(world,new PerspectiveCamera(59,1.6,.055,460));
const state={restorationProgress:0,glidingUnlocked:false};
let time=0;
const motion=p.performance;
const tip=()=>p.elbows.right.localToWorld(new V(-.009,.027,-.317));
const joints=[p.sleeve,p.leftArm,p.elbows.right,p.elbows.left,p.torso,p.headdress,p.pack];
const step=(count,limit=.49)=>{
  for(let frame=0;frame<count;frame++) {
    const previous=joints.map(j=>j.quaternion.clone());
    p.update(1/60,time+=1/60,state);
    joints.forEach((joint,i)=>{
      const delta=joint.quaternion.angleTo(previous[i]);
      assert(delta<limit,`discontinuous joint ${i} at ${time.toFixed(3)}s, angle ${delta}`);
      assert.equal(joint.scale.z,1,'arm or case changed length');
    });
  }
};
const place=()=>{
  p.teleportTo(world.spawnPosition,world.viewpointLookTarget);
  p.setEnabled(true);
  step(1,4);
};
place();
const seen=new Set();
for(let i=0;i<25*60;i++) {
  step(1);
  if(motion.cue) seen.add(motion.cue);
  if(motion.brim>.99) {
    const v=p.headdress.worldToLocal(tip());
    assert(Math.hypot(v.x,v.z)>.315 && Math.abs(v.y-.122)<.061,'fingers missed brim');
  }
}
assert.deepEqual([...seen],['brim','study','breeze','strap']);
place();
step(189);
assert(motion.brim>.98);
p.key('KeyW',true);
step(1);
assert(p.speed>.1 && motion.brim>.9);
step(19);
assert(!motion.brim && p.speed>7);
p.key('KeyW',false);
p.key('KeyD',true);
step(12);
assert(p.bank<-.41 && p.viewYaw===0);
p.key('KeyD',false);
step(8);
assert(p.brake>.4);
step(55);
assert(p.brake<.02 && p.gait<.001);
place();
let hits=0;
for(const id of ['cobalt','well','dew','cypress','weathervane']) {
  const high=id==='cypress'||id==='weathervane';
  const point=new V(0,high ? 2 : id==='cobalt' ? .15 : .7,-.74);
  const before=hits;
  assert(p.touch(point,id,()=>hits++));
  step(19);
  assert.equal(hits,before);
  if(id==='cobalt') assert(tip().y<.345 && p.torso.position.y<.51);
  if(high) assert(tip().y>1.5);
  step(1);
  assert.equal(hits,before+1);
  p.key('KeyW',true);
  step(2);
  assert(p.speed>0,'recovery prevented movement');
  p.key('KeyW',false);
  step(55);
  assert(!p.interacting && hits===before+1);
}
place();
p.starGesture('aim');
step(51);
assert(p.raisedPalm(new V()).y>1.5 && !p.interacting);
p.starGesture('release');
step(9);
assert(motion.cast>.9 && tip().z<-.45);
step(56);
p.starGesture('recall');
step(60);
p.collectPigment();
step(22);
assert(p.receivingPaint && tip().y>1.25);
p.bindWorld(world,gardenMantle);
place();
assert(!p.receivingPaint);
p.castDew();
step(24);
assert(motion.scoop>.99 && tip().y>1.42);
step(43);
p.moveStick(0,-.54);
const clearance=()=>{
  let height=0;
  for(let i=0;i<100;i++) {
    step(1);
    if(i>=40) height=Math.max(height,p.legs[1].ankle.getWorldPosition(new V()).y);
  }
  return height;
};
const dry=clearance();
wet=true;
const water=clearance();
assert(water>dry+.035);
p.dispose();
console.log('Traveller poses OK',{frames:Math.round(time*60),idle:[...seen],contacts:hits,dry,water});
