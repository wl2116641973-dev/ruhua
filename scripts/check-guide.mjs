// Run with node scripts/check-guide.mjs. Construct the actual village and
// collision field without a browser, a dev server, or generated fixtures.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bundle=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export { LostTrail } from './src/gameplay/Pigments';
    export * as shaders from './src/shaders/painterlyShaders';
    export { StarryNightWorld } from './src/world/StarryNightWorld';
    export { SolidField } from './src/world/SolidField';
    export { GameUI } from './src/ui/GameUI';
    export { Vector3 as V, Vector4, PerspectiveCamera } from 'three';
  `},
  platform:'node',bundle:true,format:'esm',write:false,
});
const {LostTrail,shaders,StarryNightWorld,SolidField,GameUI,V,Vector4,PerspectiveCamera}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const field=new SolidField();
field.box(8,0,0,3,.015,2,.52);
field.cylinder(0,0,0,4,.09);
field.box(4,0,2,2.1,3,2,0,1.6);
assert(!field.sweepClear(new V(6,1,0),new V(10,1,0),.47),'thin rotated wall');
assert(!field.sweepClear(new V(-1,1,.55),new V(1,1,.55),.47),'grazing cylinder');
assert(!field.sweepClear(new V(4,3.8,-2),new V(4,3.8,2),.47),'roof ridge');
assert(field.sweepClear(new V(4,4.3,-2),new V(4,4.3,2),.47),'above ridge');

const w=new StarryNightWorld(shaders),g=w.guide,n=g.nav;
const right=new V(1,0,0);
const ground=(x,z)=>new V(x,w.terrainHeight(x,z),z);
const deck=w.bridgePosition.clone(),under=ground(deck.x,deck.z);
assert(!n.clear(under,deck),'bridge layers must be separated');
const starts=[w.spawnPosition,deck,under,ground(-11.6,-5),ground(-1,-6.8),ground(17.8,-22),
  new V(6.52,w.bellTowerPosition.y+6.78,-22),ground(-8,29),ground(-12,42),ground(-26,36),
  w.viewpointPosition,ground(1,-15),w.pigments.sites.bridge,w.spireLift,w.pigments.sites.wheat,w.pigments.sites.tower];
for(const {x,z} of w.plots.houses) {
  const y=w.getWalkHeight(x,z,Infinity);
  if(y>w.terrainHeight(x,z)+1) starts.push(new V(x,y,z));
}
const trail=new LostTrail();
const loop=(i)=>new V(3*Math.cos(i*.1),4,36+3*Math.sin(i*.1));
for(let i=0;i<900;i++) assert(!trail.update(.1,loop(0),w.pigments),'idle');
let hints=0;
for(let i=1;i<=160;i++) if(trail.update(.05,loop(i),w.pigments)) hints++;
assert.equal(hints,1,'one soft Q prompt after a single loop, then cooldown');
const turning=new LostTrail();
let turns=0;
const stand=w.spawnPosition.clone();
for(let i=0;i<40;i++) {
  stand.z-=.25;
  assert(!turning.update(.05,stand,w.pigments,0));
}
for(let i=0;i<160;i++) if(turning.update(.05,stand,w.pigments,i*.105)) turns++;
assert.equal(turns,1,'in-place turn, no repeated prompts');
const away=new LostTrail();
for(let i=0;i<=350;i++) if(away.update(.1,new V(-55-i*.25,4,62),w.pigments)) hints++;
assert.equal(hints,2,'prolonged wandering');
const progress=new LostTrail();
for(let i=0;i<=450;i++)
  assert(!progress.update(.1,new V(-110+i*.23,4,62),w.pigments),'making progress');
const goals=['bridge','wheat','tower'];
for(const goal of goals) {
  const site=w.pigments.sites[goal],actual=site.clone();
  assert(w.solids.resolve(actual,.42,1.83) && actual.distanceTo(site)<1e-5,'blocked collection point');
  for(const other of goals) if(goal!==other)
    assert(site.distanceTo(w.pigments.sites[other])>78,'sites too close');
}
let routes=0,sweeps=0,frames=0,samples=0;
const probe=new V();
function check(a,b) {
  assert(n.clear(a,b),'blocked edge '+a.toArray()+' -> '+b.toArray());
  // Cross-check the continuous test with the independent character contact
  // resolver. The centre may never need depenetration, even between ticks.
  const count=Math.max(1,Math.ceil(a.distanceTo(b)/.12));
  for(let j=1;j<=count;j++) {
    probe.lerpVectors(a,b,j/count);
    const {x,y,z}=probe;
    probe.y-=.47;
    assert(probe.y>w.terrainHeight(x,z));
    assert(w.solids.resolve(probe,.47,.94) && Math.hypot(x-probe.x,z-probe.z)<1e-6,
      'overlap at '+[x,y,z]);
    samples++;
  }
  sweeps++;
}
for(const start of starts) {
  const spawn=n.beside(start,right);
  assert(spawn,'no summon point at '+start.toArray());
  for(const goal of goals) {
    const path=n.route(spawn,goal);
    assert(path?.length,'no route from '+start.toArray()+' to '+goal);
    path.forEach((p,i)=>check(i ? path[i-1] : spawn,p));
    assert(path.at(-1).distanceTo(n.nodes.get(goal))<1e-5);
    const feet=path.at(-1).clone(); feet.y-=1.84;
    assert(feet.distanceTo(w.pigments.sites[goal])<1e-4,'spirit must arrive at the actual pigment');
    if(start===w.spawnPosition && goal==='tower')
      for(const key of ['deck','street','east','church','wood','wall'])
        assert(path.some(p=>p.distanceTo(n.nodes.get(key))<1e-5),'missed '+key);
    routes++;
  }
}
for(const [i,start] of starts.entries()) {
  const end=starts[(i+5)%starts.length],a=n.beside(start,right),b=n.beside(end,right);
  const path=n.recall(a,b);
  assert(path?.length,'recall failed '+i+' '+a.toArray()+' -> '+b.toArray());
  path.forEach((p,i)=>check(i ? path[i-1] : a,p));
  assert(path.at(-1).distanceTo(b)<1e-5);
  routes++;
}
const player=new V();
function tick(dt=.05) {
  const prev=g.position.clone();
  g.update(dt,player);
  check(prev,g.position);
  frames++;
}
function finish() {
  g.dismiss();
  for(let i=0;i<16;i++) tick();
  assert.equal(g.state,undefined);
  assert.equal(g.marker,undefined);
}
for(const [i,start] of starts.entries()) for(const goal of goals) {
  player.copy(start);
  assert(g.call(player,right,goal));
  for(let j=0;j<12;j++) tick();
  assert.equal(g.state,'summon');
  tick();
  assert.equal(g.state,'lead');
  for(let j=0;j<1600 && g.state!=='arrive';j++) {
    if(g.state==='wait') player.copy(g.position).y-=1.84;
    tick(j%2 ? .1 : 1/60);
  }
  assert.equal(g.state,'arrive','failed to arrive '+goal+' from '+i+' at '+g.position.toArray());
  const center=g.position.clone();
  for(let j=0;j<160;j++) tick();
  assert.equal(g.state,'arrive');
  assert(g.position.distanceTo(center)>.1,'missing orbit');
  finish();
}
player.copy(w.spawnPosition);
assert(g.call(player,right,'bridge'));
for(let j=0;j<70;j++) tick();
assert.equal(g.state,'wait');
player.z+=2;
for(let j=0;j<2400;j++) tick();
assert.equal(g.state,'wait','timed out');
assert(g.call(player,right,'bridge'));
assert.equal(g.state,'recall');
for(let j=0;j<250 && g.state==='recall';j++) tick();
assert.equal(g.state,'wait');
assert(Math.hypot(player.x-g.position.x,player.z-g.position.z)<1);
for(let j=0;j<70;j++) tick();
player.x+=15;
tick();
assert.equal(g.state,'recall','detour');
finish();

// Add an unexpected obstacle after planning and verify recovery from the
// last clear point. A direct shortcut would hit the new cylinder.
player.copy(w.spawnPosition);
g.call(player,right,'bridge');
for(let j=0;j<14;j++) tick();
const block=g.path[5];
w.solids.cylinder(block.x,block.z,block.y-3,block.y+3,.43);
let retried=false;
for(let j=0;j<500 && g.state!=='wait';j++) { tick();retried ||= g.retry>0; }
assert(retried && g.state==='wait');
g.dismiss('bridge');
assert.equal(g.state,'dismiss');
finish();

const camera=new PerspectiveCamera(60,16/9,.05,460);
globalThis.innerWidth=1280;
globalThis.innerHeight=720;
const ui={clip:new Vector4(),bearing:{style:{}}};
for(const [point,hidden] of [[new V(0,0,-5),true],[new V(9,0,-2),false],[new V(0,0,2),false],
  [new V(1,0,0),false],[new V(0,5,-1),false],[undefined,true]]) {
  GameUI.prototype.pointSpirit.call(ui,camera,point);
  assert.equal(ui.bearing.hidden,hidden);
  if(!hidden) assert(!/NaN|Infinity/.test(ui.bearing.style.transform));
}
assert.equal(g.paint.group.children.length,3);
for(const mesh of g.paint.group.children) assert(mesh.material.forceSinglePass);
for(const file of ['piano/E4.mp3','piano/G4.mp3','piano/D5.mp3','sfx/star_chime_single.mp3'])
  assert(readFileSync('public/audio/'+file).length>1000);
console.log({starts:starts.length,routes,sweeps,samples,frames,collisions:0});
console.log('PASS: loop, spin, stalled progress, cooldown, summon, lead, wait (120 s), recall, arrive, dismiss, replan, edge indicator');
w.dispose();
