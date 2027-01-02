// Real landscapes, collision shapes and final render buffers, without a GPU.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export * as kit from './src/shaders/painterlyShaders';
    export {StarryNightWorld} from './src/world/StarryNightWorld';
    export {MonetWorld} from './src/world/MonetWorld';
    export {PlayerController} from './src/gameplay/PlayerController';
    export {SolidField} from './src/world/SolidField';
    export {gardenMantle,starryMantle} from './src/data/mantle';
    export {PerspectiveCamera,Vector3 as V,Triangle,Box3} from 'three';`},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {kit,StarryNightWorld,MonetWorld,PlayerController,SolidField,gardenMantle,starryMantle,
  PerspectiveCamera,V,Triangle,Box3}=await import(
    'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
globalThis.window={addEventListener(){},removeEventListener(){}};
const p=new PlayerController(undefined,new PerspectiveCamera(59,1.6,.055,460));
const mesh=p.mantle.geometry, pos=mesh.attributes.position;
const palette=new Box3(new V(-.21,-.301,.107),new V(.321,.135,.161));
const caseBody=new Box3(new V(-.24,-.158,-.063),new V(.24,.158,.102));
const leather=new Box3(new V(-.126,-.097,-.118),new V(.158,.147,-.031));
const triangle=new Triangle(),local=Array.from({length:pos.count},()=>new V());
const lining=p.cloth.cloakGeometry;
let frames=0,contacts=0,triangles=0,clock=0;
function checkPack(){
  // Test triangles, not just sampled points. A wide pleat can cut a corner
  // of the moving palette even with all three vertices outside its bounds.
  const inv=p.pack.matrix.clone().invert();
  checkPanels(mesh,inv);
  checkPanels(lining,inv.multiply(p.torso.matrix.clone().invert()));
}
function checkPanels(geometry,inv){
  const face=geometry.index.array,buffer=geometry.attributes.position;
  for(let i=0;i<buffer.count;i++) local[i].fromBufferAttribute(buffer,i).applyMatrix4(inv);
  for(let i=0;i<face.length;i+=3){
    const a=local[face[i]],b=local[face[i+1]],c=local[face[i+2]];
    if(Math.min(a.x,b.x,c.x)>.33 || Math.max(a.x,b.x,c.x)<-.25 ||
       Math.min(a.y,b.y,c.y)>.16 || Math.max(a.y,b.y,c.y)<-.31) continue;
    triangle.set(a,b,c);
    triangles++;
    assert(!caseBody.intersectsTriangle(triangle) && !palette.intersectsTriangle(triangle) &&
      !leather.intersectsTriangle(triangle),'pack intersection on '+(geometry===mesh?'wing':'lining')+' at '+face[i]+' frame '+frames);
  }
}
function folded(){
  assert(!p.gliding && p.spread===0 && p.cloak.uniforms.uSpread.value===0 &&
    p.mantle.material.uniforms.uSpread.value===0,'stale wing at '+p.position.toArray());
  for(let i=0;i<pos.count;i++) assert(Math.abs(pos.getX(i))<1.24,'folded span '+i);
}
function step(n=1,dt=1/30,closed=false) {
  for(let j=0;j<n;j++){
    const previous=p.spread;
    p.update(dt,clock+=dt,p.world.getEventState());
    frames++;
    const {x,y,z}=p.position;
    assert(Number.isFinite(x+y+z));
    if(closed){
      assert(!p.gliding && p.spread<=previous,'wing reopened');
      if(j===n-1) folded();
    }
    if(!p.spread) folded();
    assert.equal(p.mantle.material.uniforms.uSpread.value,p.spread);
    assert.equal(p.cloak.uniforms.uSpread.value,p.spread);
    if(p.gliding){
      assert(!p.isGrounded);
      assert(p.spread>0 && p.spread<=1);
      assert.equal(p.mantle.material.uniforms.uSpread.value,p.spread);
    }
    if(p.spread) checkPack();
  }
}
function checkReturn(){
  assert(!p.gliding && p.spread>.98);
  let last=p.spread,span=Infinity,n=0;
  while(p.spread && n<28){
    step(1,1/60);
    const width=pos.array.reduce((m,x,i)=>i%3?m:Math.max(m,Math.abs(x)),0);
    assert(width<=span+.025 && span-width<.19 || n===0,'discontinuous wing '+[n,width,span]);
    assert(p.spread<=last && last-p.spread<.07);
    if(!n) assert(p.spread>.96);
    last=p.spread;span=width;n++;
  }
  assert(n>=18 && n<=27,'fold took '+n+' frames');
  folded();
}
function place(x,z,yaw=0){
  p.setEnabled(true);
  p.teleportTo(new V(x,0,z),new V(x+6*Math.sin(yaw),p.world.getGroundHeight(x,z)+1.42,z-6*Math.cos(yaw)));
  step(1,1/60,true);
}
function drop(x,z,y){
  place(x,z);
  p.position.set(x,y,z);
  p.grounded=false;
  p.key('Space',true);
}
for(const garden of [true,false]){
  const w=garden ? new MonetWorld() : new StarryNightWorld(kit);
  p.bindWorld(w,garden ? gardenMantle : starryMantle);
  const trees=w.solids.items.filter(b=>b.trunk && Math.abs(b.x)<90 && Math.abs(b.z)<90 && b.high-b.low>3);
  assert(trees.length>20);
  for(let i=0;i<12;i++){
    const b=trees[Math.floor(i*trees.length/12)],a=.73*i;
    const x=b.x+Math.cos(a)*(b.radius+.58),z=b.z+Math.sin(a)*(b.radius+.58);
    const dt=[1/60,1/30,.05,.1][i%4];
    place(x,z,a);
    p.key('Space',true);
    step(Math.ceil(.86/dt),dt);
    assert(p.gliding && p.spread>.98,'held jump at tree '+i);
    p.key('Space',false);
    step(Math.ceil(1.1/dt),dt,true);
    assert(p.isGrounded);
    drop(b.x,b.z,b.high+.06);
    p.key('Space',false);
    let last=p.position.y;
    for(let j=0;j<Math.ceil(2/dt) && !p.isGrounded;j++){
      step(1,dt,true);
      assert(p.position.y<=last+.01,'trunk bounce');
      last=p.position.y;
    }
    assert(p.isGrounded && p.position.y<b.high,'trunk trapped boots '+i);
    assert(Math.hypot(p.position.x-b.x,p.position.z-b.z)>b.radius+.48);
    contacts++;
  }
  const sites=garden ? [[-6,15],[8.55,5.5],[9.25,5.5],[-7,5],[0,10],[0,0],[8.35,0],[-8.3,1.2],
    [10.4,0],[46,-72],[-63,55],[50,50],[0,34]] :
    [[.45,12],[.45,5.5],[.45,18.5],[2.65,12],[9,12],[15,-22],[9,-22],
    [-70,72.5],[17,57],[4.8,5.05],[-17.52,-8.89]];
  for(const [x,z] of sites){
    place(x,z);
    p.key('Space',true);
    step(27);
    assert(p.gliding && p.spread>.98,'jump at '+[x,z]);
    p.key('Space',false);
    step(35,1/30,true);
    assert(p.isGrounded);
    p.position.y+=.44;
    p.grounded=false;
    p.key('Space',true);
    step(2);
    assert(p.gliding,'low catch');
    p.key('Space',false);
    step(12,1/30,true);
    assert(p.isGrounded);
    contacts++;
  }
  const x=garden ? 0 : 17,z=garden ? 9 : 57;
  // Keep thrust and Space held all the way to the water / hillside.
  drop(x,z,w.getGroundHeight(x,z)+3.8);
  p.pitch=.65;
  p.key('KeyW',true);
  while(!p.isGrounded && p.position.y>-10) {
    step(1,1/60);
    assert(p.isGrounded || p.gliding);
    if(p.isGrounded) break;
    assert(p.glideAge<3);
  }
  assert(p.isGrounded && !p.gliding && p.spread>0);
  if(garden) assert.equal(w.groundMaterial(p.position),'water');
  checkReturn();
  const startHigh=()=>{
    drop(x,z,w.getGroundHeight(x,z)+30);
    p.key('KeyW',true);
    step(22,1/30);
    assert(p.gliding && p.spread>.98);
    checkPack();
  };
  startHigh();
  for(let i=0;i<40;i++){
    p.turnView(i%8<4 ? 105 : -105,0);
    step(1,1/60);
    assert(p.gliding);
    checkPack();
  }
  p.key('Space',false);
  checkReturn();
  step(70,1/30,true);
  assert(p.isGrounded);
  startHigh();
  p.moveStick(.14,0);
  p.key('KeyW',false);
  step(1,1/60);
  assert(p.gliding);
  startHigh();
  p.update(.016,clock+=.016,w.getEventState(),false);
  p.key("Space",false);
  checkReturn();
  startHigh();
  p.setEnabled(false);
  checkReturn();
  startHigh();
  p.resetInput();
  checkReturn();
  if(garden) {
    // Giverny poppy bed, ordinary launch directly from the planted grass.
    place(-23,18,1);
    assert.equal(w.groundMaterial(p.position),'grass');
    const flowers=p.position.clone();
    p.key('Space',true);
    step(39,1/60);
    p.key('KeyW',true);
    step(15,1/60);
    assert(p.gliding && p.spread>.98 && p.position.y>flowers.y+1 &&
      Math.hypot(p.position.x-flowers.x,p.position.z-flowers.z)>1,'flower bed launch');
    const b=trees.find(t=>t.x===10.6 && t.z===5.5);
    // Cross the willow head-on with forward input held. Contact must
    // leave either tangential travel or a continuing descent.
    place(b.x,b.z+4.4);
    p.key('Space',true);
    step(49,1/60);
    const takeoff=p.position.clone();
    p.key('KeyW',true);
    for(let j=0;j<45;j++){
      const previous=p.position.clone();
      step(1,1/60);
      assert(p.gliding && p.spread>.95);
      assert(p.position.distanceTo(previous)>.001,'stalled at willow');
      assert(Math.hypot(p.position.x-b.x,p.position.z-b.z)>=b.radius+.55);
    }
    assert(takeoff.z-p.position.z>2.8);

    // Every vertex on the near side of one tangent implies every
    // triangle is outside the entire trunk, including long edge segments.
    for(const side of [-1,1]){
      place(b.x-side*3.45,b.z);
      p.key('Space',true);
      step(52,1/60);
      const q=new V();
      let last=2;
      for(let j=0;j<=110;j++){
        p.position.x=b.x-side*(3.45-.035*Math.min(j,110-j));
        step(1,1/60);
        assert(p.gliding && p.spread>.98);
        p.mantle.updateWorldMatrix(true,false);
        let near=0,far=0;
        for(let i=0;i<pos.count;i++){
          q.fromBufferAttribute(pos,i).applyMatrix4(p.mantle.matrixWorld);
          const span=side*(q.x-p.position.x);
          near=Math.max(near,span);
          far=Math.max(far,-span);
          assert(side*(b.x-q.x)>b.radius,'willow penetration');
        }
        assert(far>1.76 && Math.abs(last-near)<.13,'independent smooth fold '+[near,last,far]);
        if(j===55) assert(near<.8);
        if(j===110) assert(near>1.8);
        last=near;
      }
    }
  }
  // A wall can stop a moving traveller even when the velocity command
  // remains full. Keep pushing after impact and check every frame.
  const wallY=w.getGroundHeight(x,z)+18;
  w.solids.box(x,z-10,wallY-12,wallY+12,22,.35);
  drop(x,z,wallY);
  p.key('KeyW',true);
  step(32,1/60);
  assert(p.gliding);
  step(38,1/60);
  assert(p.gliding && p.spread>.98);
  p.key('Space',false);
  step(105,1/60,true);
  assert(p.isGrounded);
  startHigh();
  p.enterGallery({centerX:0,solids:new SolidField()});
  folded();
  p.key('Space',true);
  step(35,1/30,true);
  p.leaveGallery();
  folded();
  p.bindWorld();
  w.dispose();
  console.log(garden?'Monet':'Starry Night',{frames,contacts,triangles});
}
p.dispose();
