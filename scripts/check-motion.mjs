// Focused regressions for orbiting, free cloth, airborne arms and the six map pins.
// Run from the project root with `node scripts/check-motion.mjs`.
import {build} from 'esbuild';
import assert from 'node:assert/strict';

const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export * as kit from './src/shaders/painterlyShaders';
    export {StarryNightWorld} from './src/world/StarryNightWorld';
    export {MonetWorld} from './src/world/MonetWorld';
    export {BorrowedStar} from './src/gameplay/BorrowedStar';
    export {monetLosses} from './src/data/monet';
    export {starryMantle,gardenMantle} from './src/data/mantle';
    export {PlayerController} from './src/gameplay/PlayerController';
    export {PerspectiveCamera,Vector3 as V} from 'three';`},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {kit,starryMantle,gardenMantle,StarryNightWorld,MonetWorld,monetLosses,BorrowedStar,PlayerController,PerspectiveCamera,V}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
globalThis.window={addEventListener(){},removeEventListener(){}};

// Inspect the dimensions before the architecture is batched. Compare only
// parallel, equally oriented faces with positive overlap on both other axes.
const planes=new Map(), stamp=StarryNightWorld.prototype.stamp;
let blocks=0;
StarryNightWorld.prototype.stamp=function(kind,tint,x,y,z,w,h,d,roll=0,yaw=0) {
  if(!roll && ['masonry','block','step','timber','tile'].includes(kind)) {
    blocks++;
    const k=Math.round(yaw*2/Math.PI),a=yaw-k*Math.PI/2,c=Math.cos(a),s=Math.sin(a);
    const p=[x*c-z*s,y,x*s+z*c],size=k%2?[d,h,w]:[w,h,d];
    for(let i=0;i<3;i++) for(const sign of [-1,1]) {
      const key=[Math.round(a*1e6),i,sign,Math.round((p[i]+sign*size[i]*.5)*1e6)].join('/');
      let list=planes.get(key);
      if(!list) planes.set(key,list=[]);
      for(const other of list) {
        if(other.kind===kind && other.tint===tint) continue;
        const separated=j=>Math.abs(p[j]-other.p[j])>=(size[j]+other.size[j])*.5-1e-5;
        assert(separated((i+1)%3)||separated((i+2)%3),
          `Coplanar ${kind}/${other.kind} at ${x},${y},${z}, axis ${i}`);
      }
      list.push({kind,tint,p,size});
    }
  }
  return stamp.apply(this,arguments);
};
const night=new StarryNightWorld(kit);
StarryNightWorld.prototype.stamp=stamp;
assert(blocks>10000);
planes.clear();
const camera=new PerspectiveCamera(59,1.6,.055,460);
const player=new PlayerController(night,camera);
const feet=player.position,cloth=player.mantle,q=new V();
const {position,uv}=cloth.geometry.attributes;
const highest=(x,z)=>night.getWalkHeight(x,z,Infinity);
feet.set(4.8,highest(4.8,5.05),5.05);
player.focus.copy(feet).y+=1.42;
player.pitch=-.09;
for(let i=0;i<360;i++) {
  player.yaw=i*Math.PI/180;
  player.updateCamera(1/60);
  assert(Math.abs(player.clearance-6.2)<1e-5 && player.body.visible,'lamp pulled camera into traveller');
}
let poses=0,minGap=Infinity;
function checkCloth(world,x,z,yaw) {
  feet.set(x,world.getWalkHeight(x,z,Infinity),z);
  const probe=feet.clone();
  if(!world.resolveHorizontalCollision(probe,.56) || probe.distanceTo(feet)>.001) return false;
  player.body.rotation.y=-yaw;
  player.torso.position.y=.814;
  cloth.pose(1.5*poses++,0,0,0,.22,0,.57,.36,0,.3,0,world.clothContacts,0);
  for(let i=0;i<position.count;i++) {
    if(uv.getY(i)<=0) continue;
    q.fromBufferAttribute(position,i).applyMatrix4(cloth.world);
    const top=world.getWalkHeight(q.x,q.z,Infinity);
    if(top>feet.y+1.32) continue; // overhead structures are not the floor
    const gap=q.y-top;
    assert(gap>.025,`Cape touched a surface at ${x},${z}, vertex ${i}, gap ${gap}`);
    minGap=Math.min(gap,minGap);
  }
  return true;
}
for(const roof of night.roofs) for(const side of [-1,1]) for(const u of [-.56,.043,.305]) {
  const a=roof.halfWidth*u,b=roof.halfDepth*.68*side;
  checkCloth(night,roof.x+a*roof.c+b*roof.s,roof.z-a*roof.s+b*roof.c,
    -Math.atan2(roof.s,roof.c)+(side>0?Math.PI:0));
}
const roofs=poses;
assert(roofs>240);
for(let i=0;i<12;i++) {
  const yaw=i*Math.PI/6;
  assert(checkCloth(night,-70,72.5,yaw));
  assert(checkCloth(night,-17.52,-8.89,yaw));
  assert(checkCloth(night,night.bridgePosition.x,8+.66*i,yaw));
}
for(const b of night.solids.details) if(Math.abs(b.high-b.low-.09)<1e-5)
  checkCloth(night,b.x,b.z,-Math.atan2(b.s,b.c)-Math.PI/2);
const garden=new MonetWorld(true);
for(let x=-7;x<=7;x++) assert(checkCloth(garden,x,0,Math.sign(x)*Math.PI/2));
for(const [world,mask] of [[night,night.losses],[garden,monetLosses()]]) {
  world.pigments.palette.forEach(({at,motif},i)=>{
    const {x,y}=mask.anchor(i,at),{width,height}=mask.texture.image;
    const offset=4*(Math.floor(mask.crop+x*(width-2*mask.crop))+Math.floor(y*height)*width);
    assert(mask.pixels[offset+3]>240 && mask.pixels[offset+1]===i*120,motif+' misses its stroke');
  });
  const theme=world===night ? starryMantle : gardenMantle;
  player.bindWorld(world,theme);
  player.leaveGallery();
  const soak=cloth.material.uniforms.uSoak;
  assert.equal(soak,player.cloak.uniforms.uSoak);
  assert.equal(soak,player.gold.uniforms.uSoak);
  for(let i=0;i<39;i++) {
    player.arrive(1/60,i/60,.62+.01*i,0);
    assert.equal(cloth.material.uniforms.uDye.value,1);
    assert.equal(soak.value,0,'cloth was dyed during descent');
    assert.equal(cloth.material.uniforms.uLily.value,+(world===garden));
  }
  player.teleportTo(world.spawnPosition,world.viewpointLookTarget);
  player.setEnabled(true);
  const step=n=>{ for(let i=0;i<n;i++) player.update(1/60,time+=1/60,world.getEventState()); };
  let time=0;
  for(let i=0;i<10;i++) player.update(1/60,time+=1/60,world.getEventState(),false);
  assert.equal(soak.value,0,'dye ran behind overlay');
  step(10);
  player.key('Space',true);
  step(10);
  const elbows=Object.values(player.elbows);
  for(const arm of elbows) assert(arm.rotation.x>.31,'elbow did not flex on takeoff');
  step(95);
  assert(player.gliding);
  assert(Math.abs(soak.value-115/(60*3.4))<1e-6,'glide interrupted dye');
  assert.equal(cloth.material.uniforms.uDye.value,1);
  assert.equal(cloth.material.uniforms.uSilk.value.getHex(),theme.silk);
  assert.equal(cloth.material.uniforms.uBloom.value.getHex(),theme.bloom);
  const angles=elbows.map(o=>o.rotation.x);
  step(58);
  elbows.forEach((arm,i)=>assert(Math.abs(arm.rotation.x-angles[i])>.02,'glide froze an elbow'));
  player.key('Space',false);
  step(32);
  assert.equal(soak.value,1,'pigment did not settle after 3.4s');
}
// A flight alone must deposit both pigment and plant growth. Keep the
// walker out of the masks so it cannot give either test a false positive.
const source=new V(17,highest(17,46),46),trail=night.lifeTrail;
const star=new BorrowedStar(night,new Proxy({},{get:()=>()=>{}}),{starThrows:0});
camera.rotation.set(-.14,0,0);
camera.updateMatrixWorld();
star.press(camera,source);
for(let i=0;i<32;i++) star.update(1/60,i/60,camera,source);
star.release(camera,source);
for(let i=0;i<130;i++) {
  night.atlas.begin(1/60,i/60,source,true,false,0);
  star.update(1/60,i/60,camera,source);
  trail.update(1/60,source,false,'soil',0,0);
}
assert.equal(star.state,'rest');
assert(source.distanceTo(star.position)>9 && night.atlas.starlight.mesh.layers.isEnabled(2));
assert(trail.flowers.count>6);
for(const t of [.2,.5,.8,1]) {
  q.lerpVectors(source,star.position,t);
  const {width,data}=trail.map.image;
  const cell=n=>Math.floor((.5+n/240)*width);
  const index=2*(cell(q.x)+width*cell(q.z));
  assert(data[index]>210 && trail.growth.image.data[index+1]>100,'missing star trail at '+t);
}
const launch=new V(-.86,.035,9.65);
assert(garden.pond.cast(launch,new V(0,0,-1)));
for(let i=0;i<150;i++) garden.update(1/60,i/60,launch,0,false);
assert.equal(garden.pond.skips,6);
assert(garden.waterLight.mesh.layers.isEnabled(2));
for(const t of [.2,.5,.8,1]) {
  q.lerpVectors(launch,garden.pond.flight,t);
  assert(garden.vitalityAt(q)>.7,'missing water trail at '+t);
}
console.log('Motion and surfaces OK',{blocks,roofs,poses,minGap,pins:6});
