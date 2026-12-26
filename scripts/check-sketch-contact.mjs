// Run from the project root. Optional argument: a JSON capture of SketchPlan.
// Mesh vertices in plate space plus conservative chest/hat bounds, in metres.
// This supplements check-sketch (controller, cancellation and camera behaviour).
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {planSketch} from './src/gameplay/SketchPlan';export {PlayerController} from './src/gameplay/PlayerController';
    export {Vector3 as V,PerspectiveCamera} from 'three';`},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {planSketch,PlayerController,PerspectiveCamera,V}=await import(
  'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
globalThis.window={addEventListener(){},removeEventListener(){}};
const origin=new V(0,0,5);
const world={spawnPosition:origin,viewpointLookTarget:new V(0,1.42,-5),
  cameraDistance:(_p,_d,r)=>r,getWalkHeight:()=>0,getGroundHeight:()=>0,
  resolveHorizontalCollision:()=>true,maxFootHeight:()=>Infinity,constrainCloth(){},updraft:()=>0};
const camera=new PerspectiveCamera(59,1.6,.055,460);
const p=new PlayerController(world,camera);


const s=p.sketch,{board,brush}=s,l=p.elbows.left,r=p.elbows.right;
const a=p.leftArm,b=p.sleeve;
const planfile=process.argv[2];
if(planfile){
 const ref=JSON.parse(readFileSync(planfile));
 s.plan=planSketch();
 for(let i=0;i<s.plan.paths.length;i++){
   s.plan.paths[i].copy(ref.paths[i]);
   s.plan.styles[i].copy(ref.styles[i]);
   s.plan.timing[i]=ref.timing[i];
 }
 s.plan.wells=ref.wells;
}
const apply=(v,obj)=>v.applyQuaternion(obj.quaternion).add(obj.position);
const inv=(v,obj)=>v.sub(obj.position).applyQuaternion(obj.quaternion.clone().invert());
const act=(v,arm,elbow)=>apply(apply(v,elbow),arm);
const wp=(arm,elbow)=>act(new V(0,0,-.227),arm,elbow);
p.teleportTo(origin,world.viewpointLookTarget);p.setEnabled(true);
const worst={},tally={};
const contacts=new Set();
const elbowMin=new V(Infinity,Infinity,Infinity),elbowMax=elbowMin.clone().negate();
let maxTipError=0;
const dorsal=new V(),palm=new V();
const pt=new V();
function check(key,val){
 if(!worst[key]||worst[key][0]>val)worst[key]=[+val.toFixed(6),+s.age.toFixed(3),+s.retract.toFixed(3)];
 assert(Number.isFinite(val),key);
 if(val<-.001)tally[key]=(tally[key]||0)+1;
}
// Measure the rendered mesh, including the open hand during hand-off.
// The subdivision cage retains 20 vertices per loop, from wrist to MCPs.
let uninterruptedBend=0,drawingBend=0,maxBend=0,peakTime=0,peakRetract=0;
function wristAngle(){
 const held=brush.visible;
 const pos=(held?brush:r).children[0].geometry.attributes.position;
 function center(start){
   const v=new V();
   for(let i=start;i<start+20;i++)v.add(pt.fromBufferAttribute(pos,i));
   v.multiplyScalar(1/20);
   return held?apply(v,brush):act(v,b,r);
 }
 const wrist=center(0),knuckles=center(80),elbow=apply(r.position.clone(),b);
 const angle=knuckles.sub(wrist).angleTo(wrist.sub(elbow))*180/Math.PI;
 assert(angle<=20, `right wrist bent ${angle} degrees at ${s.age}, retract ${s.retract}`);
 if(!s.retract)uninterruptedBend=Math.max(uninterruptedBend,angle);
 if(held && s.paper.material.uniforms.glint.value>=0){
   drawingBend=Math.max(drawingBend,angle);
   elbowMin.min(elbow);elbowMax.max(elbow);
 }
 if(angle>maxBend){maxBend=angle;peakTime=s.age;peakRetract=s.retract;}
}
function probe(grid=false){
 wristAngle();
 if(!board.visible)return;
 const L=apply(new V(-.218,-.233,-.069),board),R=apply(new V(.079,.01,0),brush);
 check('l-wrist',-L.distanceTo(wp(a,l)));check('r-wrist',-R.distanceTo(wp(b,r)));
 check('l-reach',.544-L.distanceTo(a.position));check('r-reach',.544-R.distanceTo(b.position));

 p.torso.updateMatrixWorld(true);
 const invBoard=board.matrixWorld.clone().invert();
 const invBrush=brush.matrixWorld.clone().invert();

 for(const [name,obj] of [['leftArm',l.children[1]],['rightArm',r.children[1]],['sleeveL',a.children[0]],['sleeveR',b.children[0]],['handL',board.children[0]],['handR',brush.children[0]],['brush',brush],['mantle',p.mantle],['scarf',p.torso.children.find(c=>c.name.startsWith('丝巾'))]]){
   const mat=invBoard.clone().multiply(obj.matrixWorld),pos=obj.geometry.attributes.position;
   let near=Infinity,torso=Infinity,hat=Infinity,shaft=Infinity;
   if(['rightArm','sleeveR','handR','handL','leftArm'].includes(name)){
    const bm=invBrush.clone().multiply(obj.matrixWorld);
    for(let i=0;i<pos.count;i++){
     const v=pt.fromBufferAttribute(pos,i).applyMatrix4(bm);
     shaft=Math.min(shaft,Math.max(Math.hypot(v.x,v.z)-.0095,Math.abs(v.y)-.19));
    }
    check('shaft'+name,shaft);
   }
   for(let i=0;i<pos.count;i++){
     const v=pt.fromBufferAttribute(pos,i).applyMatrix4(mat);
     const d=Math.max(Math.abs(v.x)-.227,Math.abs(v.y+.012)-.1775,Math.abs(v.z-.00125)-.01175);
     near=Math.min(near,d);
     if(['brush','handR','rightArm','leftArm','handL'].includes(name)){
      apply(v,board);
      const rad=Math.sqrt(v.x*v.x+v.z*v.z);
      torso=Math.min(torso,rad-(v.y<.03?.254:.231));
      hat=Math.min(hat,Math.max(rad-.398,.629-v.y));
     }
   }
   if(name==='brush')assert(near>=-1e-7,'bristles below paper at '+s.age);
   check(name,near);
   if(torso!==Infinity){check(name+'Chest',torso);check(name+'Hat',hat);}
 }
 const tip=inv(apply(new V(0,.19,0),brush),board);
 const u=s.paper.material.uniforms;
 if(u.glint.value>=0){
   contacts.add(u.glint.value);
   const error=tip.distanceTo(s.plan.point(u.glint.value,u.cursor.value-u.glint.value,new V()));
   maxTipError=Math.max(maxTipError,error);
   check('tip',-error);
 }
 if(u.glint.value>=0 || grid){
   // Opposite midpoints on the fourth 20-vertex palm loop in PainterHands.
   // Subdivision retains the cage indices. Test the drawn hand in torso space.
   const hand=brush.children[0].geometry.attributes.position;
   dorsal.fromBufferAttribute(hand,64).sub(palm.fromBufferAttribute(hand,74)).normalize().applyQuaternion(brush.quaternion);
   assert(dorsal.y>.65 && dorsal.z<0,'palm turned towards viewer at '+s.age);

 }
}
function frame(){
 a.rotation.set(-1.52,.035,-.151,'ZXY');b.rotation.set(-1.52,-.035,.151,'ZXY');l.rotation.set(.127,0,0);r.rotation.set(.127,0,0);p.headdress.rotation.set(-.067,0,0);
 s.update(1/60,true);s.pose(p.performance,a,b,l,r,p.headdress);
 probe();
}
frame();s.waiting=5.45;for(let i=0;i<60*33;i++){
 frame();
 if(i%31===0){
 const state=[s.waiting,s.age,s.retract,s.weight],pose=s.lastPose.map(q=>q.clone());
 s.cancel();for(let j=0;j<20;j++)frame();
 [s.waiting,s.age,s.retract,s.weight]=state;
 s.lastPose.forEach((q,i)=>q.copy(pose[i]));
 }
}
console.log('Elbow travel by axis (mm)',elbowMax.sub(elbowMin).multiplyScalar(1000).toArray());
console.log('Max uninterrupted bend (degrees)',uninterruptedBend);
console.log('Max drawing bend (degrees)',drawingBend);
console.log('Max wrist bend (degrees)',maxBend,'at',peakTime,'retract',peakRetract);
console.log('60 Hz, 33 s, interruptions every 31 frames',worst,tally);
assert.deepEqual(tally,{});
assert.equal(contacts.size,s.plan.paths.length);
console.log('Maximum tip error (mm)',(maxTipError*1000).toFixed(3));
assert(maxTipError<=1e-9);
assert(Math.abs(worst.handL[0])<.0001);
// Exercise extremes that a particular exposure might not use.
for(const k in worst)delete worst[k];for(const k in tally)delete tally[k];
s.mark=()=>{s.point.copy(test);s.paper.material.uniforms.glint.value=-1;};
const test=new V();
for(let i=0;i<=20;i++)for(let j=0;j<=14;j++){
  test.set((i-10)*.0186,(j-7)*.0172,.013);
  s.waiting=5.45+5.2;
  for(let k=0;k<4;k++){s.update(1/60,true);s.pose(p.performance,a,b,l,r,p.headdress);}
  probe(true);
}
console.log('315 paper samples',worst,tally);
assert.deepEqual(tally,{});
p.dispose();

// Moving a bright subject must move the accents even if the rest is flat.
for(const x of [33,123]){
  const pixels=new Uint8Array(160*110*4);
  for(let i=x-3;i<x+4;i++) for(let j=50;j<57;j++)pixels.fill(255,(j*160+i)*4,(j*160+i+1)*4);
  const planned=planSketch(pixels);
  const accent=planned.paths.slice(-6).some(path=>Math.abs((path.x+path.z)*80-x)<6);
  assert(accent,'the bright subject did not attract a highlight');
  assert(planned.paths.every(m=>Math.abs(m.x-m.z)<.6 && Math.abs(m.y-m.w)<.8));
}
console.log('Sketch contact, tip alignment and content response OK');
