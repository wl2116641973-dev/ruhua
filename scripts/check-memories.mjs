import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export * as kit from './src/shaders/painterlyShaders';
    export { StarryNightWorld } from './src/world/StarryNightWorld';
    export { STARRY_NIGHT_MANIFEST as manifest, memoryLines } from './src/data/starryNightManifest';
    export { memoryIds } from './src/types/manifest';
    export { Vector3 } from 'three';
  `},
  platform:'node',bundle:true,format:'esm',write:false,
});
const {kit,StarryNightWorld,manifest,memoryLines,memoryIds,Vector3}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const world=new StarryNightWorld(kit);
const {memories}=world;
const at=(x,z)=>new Vector3(x,world.getGroundHeight(x,z),z);
const feet={
  letter:at(.45,14),cobalt:at(-26,36.8),windmill:at(-2.8,-15.75),paper_house:at(3.7,-17.25),
};
for(const id of memoryIds) {
  const p=feet[id];
  assert.equal(world.getNearbyInteraction(p)?.id,id);
  assert.equal(world.getNearbyInteraction(p)?.label,manifest.memories[id].prompt);
  assert.equal(memories.nearby(p.clone().add(new Vector3(0,3,0))),null);
}
assert.equal(memories.nearby(new Vector3(.45,.12,14)),null);
assert.equal(memories.nearby(at(-26,33.35)),null);
assert.equal(memories.nearby(at(3.7,-19.4)),null);
assert.equal(world.getNearbyInteraction(new Vector3(4,world.bellTowerPosition.y+6.78,-20))?.id,'weathervane');
let directed=false;
const follower=at(1.2,-1);
for(let i=0;i<960;i++) {
  world.updateCat(follower,1/60,i/60);
  const p=world.cat.position;
  directed ||= memories.nearby(p)?.id==='windmill';
  follower.copy(p).z+=1.8;
}
assert.ok(directed,'cat crosses windmill interaction zone');
assert.equal(world.catMood,'perch');
const order=['paper_house','windmill','letter','cobalt'];
for(const id of order) {
  assert.ok(world.discoverMemory(id));
  assert.ok(!world.discoverMemory(id));
  assert.equal(memories.nearby(feet[id]),null);
}
world.update(1.6,1.6,world.spawnPosition,0);
assert.ok(memories.morningLight>0 && world.houseWindow.glow===1 && world.lit===0);
assert.equal(world.pigments.next,'wheat');
const combinations=new Set();
for(let mask=0;mask<16;mask++) {
  const found=order.filter((_,i)=>mask & (1<<i));
  const lines=memoryLines(manifest,{discoveredMemories:found});
  assert.equal(lines.length,mask===15 ? 2 : 1);
  let last=-1;
  for(const id of found) {
    const index=lines[0].indexOf(manifest.memories[id].recollection);
    assert.ok(index>last);
    last=index;
  }
  combinations.add(lines[0]);
}
assert.equal(combinations.size,16);
const story=manifest.monologue.flatMap(a=>a.lines);
const seconds=story.reduce((sum,line)=>sum+line.seconds,0);
assert.deepEqual(manifest.monologue.map(a=>a.lines.length),[3,5,6,6]);
assert.equal(story[7].cue,'star');
assert.equal(story[13].cue,'village');
assert.equal(story[13].seconds,4.2);
assert.equal(story[19].seconds,4);
assert.ok(seconds>=45 && seconds<=50);
console.log('Memories OK',{order,combinations:combinations.size,lines:story.length,seconds});
world.dispose();
