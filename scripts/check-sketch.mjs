// Repeatable at 60 Hz, including aborts in the middle of the hand-off.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {PlayerController} from './src/gameplay/PlayerController';
    export {Vector3 as V,PerspectiveCamera} from 'three';`},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {PlayerController,PerspectiveCamera,V}=await import(
  'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
globalThis.window={addEventListener(){},removeEventListener(){}};
const origin=new V(0,0,5);
const world={spawnPosition:origin,viewpointLookTarget:new V(0,1.42,-5),
  cameraDistance:(_p,_d,r)=>r,getWalkHeight:()=>0,getGroundHeight:()=>0,
  resolveHorizontalCollision:()=>true,maxFootHeight:()=>Infinity,constrainCloth(){},updraft:()=>0};
const camera=new PerspectiveCamera(59,1.6,.055,460);
const p=new PlayerController(world,camera);
const scene={},previous={},seen=[];
let target=previous,time=0;
const renderer={
  getRenderTarget:()=>target,setRenderTarget:t=>target=t,
  render(s,c) {
    assert.equal(s,scene);
    assert(!p.group.visible);
    assert.equal(target.width,160);
    assert.equal(target.height,110);
    seen.push(c.getWorldDirection(new V()).setY(0).normalize());
  }
};
const joints=[p.sleeve,p.leftArm,p.elbows.left,p.elbows.right];
const step=n=>{
  for(let i=0;i<n;i++){
    const old=joints.map(j=>j.quaternion.clone());
    p.update(1/60,time+=1/60,{restorationProgress:0,glidingUnlocked:false});
    joints.forEach((j,k)=>assert(old[k].angleTo(j.quaternion)<.49,'arm continuity'));
    p.sketchView(renderer,scene,camera);
    assert.equal(target,previous);
    assert(p.group.visible);
  }
};
const progress=()=>p.sketch.paper.material.uniforms.progress.value;
function place(look) {
  p.teleportTo(origin,look);
  p.setEnabled(true);
  p.update(1/60,time+=1/60,{restorationProgress:0});
}
place(world.viewpointLookTarget);
step(318);
assert(!seen.length && !p.sketch.active);
p.turnView(780,0);
step(24);
assert(seen.length===1 && seen[0].z<-.999 && p.sketch.active);
step(146);
assert.equal(progress(),0);
step(153);
assert(progress()>0 && progress()<6);
p.setPhoto(true);
p.sketch.detail=true;
assert.notEqual(p.sketchView(renderer,scene,camera),camera);
p.zoomBy(-10);
step(300);
assert(!p.sketch.detail && camera.zoom>2);
p.setPhoto(false);
step(974);
assert.equal(progress(),24);
assert.equal(seen.length,1);
assert.equal(camera.zoom,1);
p.key('KeyW',true);
step(1);
assert(p.speed>.1);
step(23);
assert(!p.sketch.active && !progress());
for(const age of [.33,.68,1.24,2.23,4.18,7.92]){
  place(new V(10,1.42,5));
  step(Math.round(60*(5.45+age)));
  assert(seen.at(-1).x>.999);
  if(age<1) p.key('KeyD',true);
  else if(age<2) p.key('Space',true);
  else if(age<3) p.castDew();
  else p.touch(new V(.74,.7,5),'well',()=>{});
  step(25);
  assert(!p.sketch.active && !progress());
}
assert.equal(seen.length,7);
p.dispose();
console.log('Sketch OK: 7 stops, 7 exposures, 24 marks, orbit independent, all interruptions cleared.');
