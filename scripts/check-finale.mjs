import { watchDisposal } from './assert-disposal.mjs';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Run with node scripts/check-finale.mjs. Exercise the production scene graph,
// including housing data and camera transforms, without a GL context.
const bundle=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {brushPoint,landings,strokeDuration} from './src/art/MissingStrokes';
    export * as kit from './src/shaders/painterlyShaders';
    export { StarryNightWorld } from './src/world/StarryNightWorld';
    export { GalleryScene } from './src/world/GalleryScene';
    export { Texture, Raycaster } from 'three';
    export { PlayerController } from './src/gameplay/PlayerController';
    export { EndingCG, paintingGate, filmCues, openFinale } from './src/gameplay/EndingCG';
    export { FilmPaint, deposition } from './src/shaders/FilmPaint';
    export { PerspectiveCamera, Vector3 } from 'three';
  `},
  platform:'node',bundle:true,format:'esm',write:false,
});
const {brushPoint,landings,strokeDuration,kit,StarryNightWorld,EndingCG,paintingGate,filmCues,openFinale,
  FilmPaint,deposition,PerspectiveCamera,Vector3,GalleryScene,Texture,Raycaster,PlayerController}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
for(const steps of [0,1,8]) {
  const partial=new StarryNightWorld(kit,undefined,undefined,true);
  const plant=partial.plant();
  for(let i=0;i<steps;i++) plant.next();
  plant.return();
  const verify=watchDisposal(partial.group,[partial.losses.texture,partial.lifeTrail.map,
    partial.lifeTrail.previous.value,partial.lifeTrail.growth,...partial.palette.textures]);
  partial.dispose();partial.dispose();
  verify();
}
const world=new StarryNightWorld(kit);
const camera=new PerspectiveCamera(59,16/9,.055,460);
const events={addEventListener(){}};
globalThis.window=events;
const player=new PlayerController(world,camera);
const gallery=new GalleryScene(new Texture(),[{title:'I',subtitle:''},{title:'II',subtitle:''}],world.losses);
const repair=gallery.restoration,paint=world.pigments;
const plate=world.losses, sky=[...world.materials].find(m=>m.uniforms.uStars);
assert.equal(sky.uniforms.uLoss.value,plate.texture,'dome shares the gallery plate');
assert.equal(gallery.canvas.material.uniforms.uLoss.value,plate.texture);
const inkAt=(x,y)=>4*(1152*Math.round(y)+Math.round(x));
const areas=[0,0,0];
for(let j=0;j<plate.pixels.length;j+=4) if(plate.pixels[j+3]>128) areas[plate.pixels[j+1]/120]++;
assert(areas.every(n=>n>9000 && n<50000),String(areas));
assert.equal(plate.pixels[inkAt(655,535)+3],0,'spire is intact');
for(let i=0;i<3;i++) for(const t of [.17,.36,.56,.78]) {
  const p=brushPoint(i,t,new Vector3()),index=inkAt(p.x,p.y);
  assert.equal(plate.pixels[index+1],120*i);
  assert(plate.pixels[index+3]>230,'broken brush centre');
  assert(Math.abs(plate.pixels[index+2]/255-landings[i]-strokeDuration*t)<.045);
}
const trail=world.lifeTrail;
const spot=(x,z)=>new Vector3(x,world.getGroundHeight(x,z),z);
const start=spot(-7,48),end=spot(-7,30);
const coverage=p=>{
  const {data,width}=trail.map.image;
  return data[2*(Math.floor((p.x/240+.5)*width)+width*Math.floor((p.z/240+.5)*width))];
};
trail.update(.1,start,true,true,0,0);
assert(coverage(start)>240 && coverage(end)===0 && trail.flowers.count>0);
for(let i=0;i<70;i++) trail.update(.1,end,true,true,0,0);
assert(coverage(end)>240 && coverage(start)>0 && coverage(start)<220);
for(let i=0;i<45;i++) trail.update(.1,end,true,true,0,0);
assert.equal(coverage(start),0);
assert(coverage(end)>240);
assert.equal(trail.cure.value,0);
console.log('Three registered strokes, wet trail and tail decay OK',areas);
gallery.group.add(player.group);
player.enterGallery(gallery);
const walk=(code,n)=>{
  player.key(code,true);
  for(let i=0;i<n;i++) player.update(1/60,i/60,world.getEventState());
  player.key(code,false);
};
assert(!gallery.near(player.position));
const yaw=player.viewYaw;
walk('ArrowLeft',15);
assert(player.viewYaw<yaw-.3);
player.enterGallery(gallery);
player.turnView(-player.viewYaw/.0026,0);
walk('KeyA',120);
assert(player.position.x> -3.16,'left bench blocks the visitor');
player.enterGallery(gallery);
walk('KeyW',60);
assert(gallery.near(player.position));
assert(player.body.visible && player.speed>3 && player.position.y===0);
walk('KeyW',120);
assert(player.position.z>.36,'cannot cross the front wall');
assert(gallery.checkHeroHit(new Raycaster(new Vector3(0,2.76,6),new Vector3(0,0,-1)),true));
assert(!repair.begin(player.position));
player.leaveGallery();
assert(player.position.distanceTo(world.spawnPosition)<.1);
assert(!repair.returnWith(paint));
const {windows,plots,panes}=world;
const residual=windows.filter((_,i)=>panes.instanceColor.getX(i)>.04).length;
assert.equal(plots.houses.length,41);
assert.ok(windows.length>200 && residual/windows.length>=.05 && residual/windows.length<=.10);
assert.equal(world.stardust.count,768);
assert.equal(world.stardust.visible,false);
const onsets=new Set(plots.houses.map(h=>world.lightArrival(h.x,h.z)));
assert.equal(onsets.size,plots.houses.length);
let previous;
const observed=new Set();
const church=world.lightArrival(world.bellTowerPosition.x,world.bellTowerPosition.z);
for(const pane of windows) {
  if(onsets.has(pane.arrival) || pane.arrival===church) {
    observed.add(pane.arrival);
    previous=pane.arrival;
  }
  else {
    assert.ok(pane.arrival-previous>=.08 && pane.arrival-previous<=.25);
    previous=pane.arrival;
  }
  assert.ok(pane.arrival+.33<=12.8);
}
assert.deepEqual(observed,new Set([...onsets,church]));
world.restoreWeathervane();

for(let i=0;i<150;i++) world.update(.1,i*.1,world.spawnPosition,0);
assert.equal(world.getEventState().glidingUnlocked,true);
assert.equal(world.windStrength,0);
assert.equal(world.lit,0);
assert.equal(world.update(.1,15,windows[0].pos,0).newlyLitWindows,1);
assert.equal(world.update(.1,15.1,windows[0].pos,0).newlyLitWindows,0);
const discovered=world.update(.1,15.2,windows[0].pos,0).totalLitWindows;
assert.equal(discovered,2);
world.restoreCypress();
world.restoreWell();
assert(!repair.returnWith(paint),'landmarks alone cannot unlock restoration');
for(const id of ['wheat','tower','bridge']) {
  assert(!repair.returnWith(paint));
  assert.equal(paint.collect(paint.sites[id]).id,id);
}
world.update(.1,15.3,world.spawnPosition,0);
assert.deepEqual(trail.palette.toArray(),[1,1,1]);
assert.equal(trail.cure.value,0,'collection cannot heal the sky or valley');
assert(!repair.begin(player.position),'must return first');
assert(repair.returnWith(paint));
assert(!repair.returnWith(paint));
player.enterGallery(gallery,true);
assert(gallery.near(player.position));
for(let i=0;i<130;i++) {repair.update(.1);gallery.update(.1,i*.1);}
assert.equal(gallery.canvas.material.uniforms.uRepair.value,0,'no auto-completion on arrival');
assert(repair.begin(player.position));
assert(!repair.begin(player.position),'single application');
let peak=0;
const children=gallery.group.children.length;
for(let i=0;i<134;i++) {
  repair.update(.05);
  gallery.applyEnterCamera(camera,repair.portal);
  gallery.update(.05,i*.05);
  const batch=repair.ink.mesh;
  peak=Math.max(peak,batch.count);
  assert(batch.count<batch.instanceMatrix.count);
  assert.equal(gallery.group.children.length,children);
  assert.equal(gallery.canvas.material.uniforms.uRepair.value,repair.progress);
  if(i<100) assert.equal(repair.portal,0);
  if(i<131) assert(!repair.done);
  if(repair.portal>0) assert.equal(repair.progress,1);
}
assert(repair.done && !repair.ink.mesh.visible && peak>140);
gallery.group.remove(player.group);
player.leaveGallery();
gallery.dispose();
assert(!gallery.group.children.length);
openFinale(camera);
console.log('Walkable gallery, gated repair and CG handoff OK',{peak,order:paint.order});
const eye=camera.position.clone(),heading=camera.getWorldDirection(new Vector3());
const film=new EndingCG(world,camera);
film.update(0);
assert(camera.position.equals(eye) && camera.getWorldDirection(new Vector3()).distanceTo(heading)<1e-6);
const soak=player.mantle.material.uniforms.uSoak;
assert.equal(soak,player.cloak.uniforms.uSoak);
// Fresh restoration, a gallery replay, and a repeat from the museum must
// expose the same wash, including a skip before the collar is saturated.
for(const initial of [1,0,.43]) {
  soak.value=initial;
  player.stageFinale();
  assert.equal(soak.value,0);
  player.filmPose(.016,200,11.28);
  assert.equal(soak.value,0);
  player.filmPose(.1,201,13.32);
  assert(soak.value>.3 && soak.value<.45);
  player.filmPose(.016,202,filmCues.rail);
  assert(soak.value>.52 && soak.value<.7);
  player.finishFinale();
  assert.equal(soak.value,1);
  assert(!player.arrivalLens);
}
player.stageFinale();
let time=0;
for(const t of [.3,.85,2.5,4.5,7.5,11.1,12.8,15.2,17.6,18.5,19.2,21.2,22.5,24,24.8,25.15,26.6,27.6,28.5]) {
  const shot=film.update(t-time);
  time=t;
  player.filmPose(.1,15+t,shot.time);
  if(t>=filmCues.firstMark) assert.equal(soak.value,1);
  world.filmFrame(camera,shot);
  const state=world.update(.1,t+15,world.spawnPosition,0);
  assert.equal(state.newlyLitWindows,0);
  assert.equal(state.totalLitWindows,discovered);
  if(t===.3) assert.equal(world.getEventState().restorationProgress,0);
  if(t===.85) assert.equal(world.getEventState().vortexRestored,true);
  if(t===2.5) assert.equal(world.windStrength,1);
  const bright=windows.filter(w=>w.glow===1).length;
  if(t===7.5) assert.ok(bright>100 && bright<windows.length);
  if(t>=12.8) assert.equal(bright,windows.length);
  if(t===15.2) assert.equal(camera.fov,52);
  if(t<=17.6) assert.equal(shot.melt,0);
  if(t>17.6 && t<24.8) assert.ok(shot.melt>0 && shot.melt<1);
  if(t>=19.2) {
    for(const aspect of [16/9,4/3,9/16]) {
      camera.aspect=aspect;
      world.filmFrame(camera,film.update(0));
      world.update(0,t+15,world.spawnPosition,0);
      const gate=paintingGate(aspect);
      const verify=(point,x,y)=>{
        const ndc=point.clone().project(camera);
        assert.ok(Math.abs(576*(1+ndc.x/gate.width)-x)<.1);
        assert.ok(Math.abs(432*(1-ndc.y/gate.height)-y)<.1);
      };
      verify(world.weathervanePosition,655,535);
      const tip=new Vector3(1.1*Math.sin(9)+1.32,20.09,.74*Math.cos(11));
      verify(world.tree.localToWorld(tip),228,45);
      const mount=paintingGate(aspect,shot.mount);
      assert(Math.abs(aspect*mount.width/mount.height-4/3)<1e-8);
      if(shot.mount>0) assert(mount.width<1 && mount.height<1);
    }
  }
  if(t>=24.8) {
    assert.equal(camera.fov,40);
    assert.equal(shot.melt,1);
  }
  if(t<=25.15) assert.equal(shot.mount,0);
  if(t>=27.6) assert.equal(shot.mount,1);
  if(t<=26.15) assert.equal(shot.plaque,0);
  if(t>=27.6) assert.equal(shot.plaque,1);
  assert.equal(shot.done,t===28.5);
}
assert.deepEqual(film.update(100),film.update(0),'the last state is idempotent');
// Inspect each frame of the actual move, including the handoff to the dolly.
// Crossing a cut, dropping through the ground or spinning a full turn fails.
const lens=new PerspectiveCamera(59,16/9,.055,460);
openFinale(lens);
const track=new EndingCG(world,lens);
const last=lens.position.clone(),quaternion=lens.quaternion.clone();
let prior=track.update(0);
for(let i=1;i<=60*filmCues.end;i++) {
  const frame=track.update(1/60);
  const eye=lens.position;
  assert(eye.distanceTo(last)<.17,`camera discontinuity at ${frame.time}`);
  assert(quaternion.angleTo(lens.quaternion)<.016,`whip pan at ${frame.time}`);
  assert(eye.y-world.getGroundHeight(eye.x,eye.z)>.78,`clearance at ${frame.time}`);
  for(const key of ['registration','melt','mount','plaque']) {
    assert(frame[key]>=prior[key] && frame[key]-prior[key]<.022,key);
  }
  if(frame.registration===1 && frame.melt<.79) {
    const foot=world.spawnPosition.clone().project(lens);
    assert(foot.y>-.92 && foot.y<-.68,'hold the traveller inside the frame');
  }
  last.copy(eye);quaternion.copy(lens.quaternion);prior=frame;
}
assert(prior.done);
assert(deposition(.358,.476)<deposition(.9,.82));
assert(deposition(.9,.82)<deposition(.54,.09));
console.log('Continuous track, paint front, portrait and landscape framing OK');
world.finishAwakening();
world.filmFrame(camera);
assert.equal(world.lit,discovered);
assert.equal(world.pigments.next,undefined);
assert.equal(world.windStrength,1);
assert.ok(world.tree.position.equals(world.cypressPosition));
const skip=new StarryNightWorld(kit);
skip.finishAwakening();
for(let i=0;i<120;i++) skip.update(.1,i*.1,skip.windows[0].pos,0);
assert.ok(skip.windows.every(w=>w.glow===1 && !w.lit));
assert.equal(skip.lifeTrail.cure.value,1);
assert(!skip.lifeTrail.flowers.visible);
assert.equal(skip.lit,0);
assert.equal(skip.windStrength,1);
assert.ok(skip.getEventState().glidingUnlocked && skip.stardust.visible);
console.log('Finale OK', {residual,windows:windows.length,houses:onsets.size,discovered,
  lastLight:Math.max(...windows.map(w=>w.arrival))+.33});

const shared=world.palette.grove.textures;
assert(shared.every((t,i)=>t===skip.palette.grove.textures[i]));
const verify=watchDisposal(world.group,[trail.map,trail.previous.value,trail.growth,plate.texture,
  ...world.palette.textures,trail.flowers.geometry,...paint.tubes.map(t=>t.geometry)],shared);
const verifySkip=watchDisposal(skip.group,shared);
let releases=0;
for(const resource of [trail.map,plate.texture,trail.flowers.geometry,...paint.tubes.map(t=>t.geometry)])
  resource.addEventListener('dispose',()=>releases++);
world.dispose();
assert.equal(releases,6);
world.dispose();verify();
skip.dispose();skip.dispose();verifySkip();

// Use a synthetic horizontal grain to check the tensor and both instanced
// passes without requiring a browser or sampling a production screenshot.
const scratch={width:0,height:0,getContext(){return {
  drawImage(){},getImageData(x,y,w,h) {
    return {data:Uint8Array.from({length:4*w*h},(_,i)=>Math.floor(i/(4*w))%32*8)};
  },
}}};
globalThis.document={createElement(){return scratch}};
const paintPass=new FilmPaint(new Texture(),{});
delete globalThis.document;
assert.equal(scratch.width+scratch.height,0);
const strokes=paintPass.strokes.geometry;
assert.equal(strokes.instanceCount,27648);
assert(strokes.attributes.aBrush.array.every(Number.isFinite));
assert(strokes.attributes.aInk.array.every(x=>x>=0 && x<=1));
assert(Math.abs(strokes.attributes.aBrush.getZ(1200))>.99);
const resources=[paintPass.map,strokes,paintPass.strokes.material,paintPass.flight.geometry,paintPass.flight.material];
let disposed=0;
for(const r of resources) r.addEventListener('dispose',()=>disposed++);
paintPass.dispose();
assert.equal(disposed,resources.length);
console.log('Instanced marks, brush directions and GPU disposal OK');
