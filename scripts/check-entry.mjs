import { watchDisposal } from './assert-disposal.mjs';
// Deterministic coverage for each exhibit, in both directions. GPU frame
// timings are measured separately in the production WebGL build.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {GameUI} from './src/ui/GameUI';
    export {starryMantle,gardenMantle} from './src/data/mantle';
    export {GalleryScene,enterDuration,gardenDuration,portalStart} from './src/world/GalleryScene';
    export {MissingStrokes} from './src/art/MissingStrokes';
    export {monetLosses,monetPigments} from './src/data/monet';
    export {PlayerController} from './src/gameplay/PlayerController';
    export {ProceduralAudio} from './src/audio/ProceduralAudio';
    export {PerspectiveCamera,Vector3 as V,Texture} from 'three';`},
  bundle:true,write:false,format:'esm',platform:'node'
});
const {GameUI,starryMantle,gardenMantle,GalleryScene,enterDuration,gardenDuration,portalStart,MissingStrokes,monetLosses,monetPigments,
  PlayerController,ProceduralAudio,PerspectiveCamera,V,Texture}=await import(
    'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
globalThis.window={addEventListener(){},removeEventListener(){}};
// Use the production cue clock with a minimal HUD. Never replace a visible
// sentence, or play obsolete controls after a new action or a scene change.
const ui=Object.create(GameUI.prototype);
const classes=new Set();
Object.assign(ui,{messages:[],messageTime:0,messageGap:0,storyIndex:-1,overlay:{inert:true},
  root:{querySelector:()=>({hidden:true})},
  message:{textContent:'',classList:{remove:k=>classes.delete(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k)}}});
const advance=seconds=>{for(let i=0;i<seconds*60;i++)ui.update(1/60);};
ui.say('第一句。第二句。\n第三句。',9);
assert.equal(ui.message.textContent,'第一句。');
advance(3.4);
assert(!classes.has('show') && ui.message.textContent==='第一句。');
advance(.6);
assert(classes.has('show') && ui.message.textContent==='第二句。');
ui.say('掬一捧晨露。');
advance(.4);
assert(!classes.has('show') && ui.message.textContent==='第二句。');
advance(.6);
assert(classes.has('show') && ui.message.textContent==='掬一捧晨露。');
ui.say('');
advance(12);
assert(!classes.has('show') && !ui.message.textContent && !ui.messages.length);
const night=new MissingStrokes(),pond=monetLosses();
const art=new Texture(),water=new Texture();
const gallery=new GalleryScene(art,[],night,[{x:5.75,texture:water,
  title:'睡莲与日本桥',subtitle:'1899',losses:pond,palette:monetPigments,light:0xa8ffdc}]);
const camera=new PerspectiveCamera(51,16/9,.055,460);
const player=new PlayerController(undefined,camera);
const music=new ProceduralAudio();
let frames=0,seconds=0;
const notes=[];
music.cueTime=()=>seconds;
music.sample=(path,at)=>notes.push({path,at});
const terminal=new V(),start=new V(),last=new V();
let hallFrames=0;
for(const index of [0,1]) {
  gallery.select(index);
  player.enterGallery(gallery);
  player.dye.select(index ? gardenMantle : starryMantle);
  const {viewYaw,pitch}=player;
  for(const key of ['KeyW','KeyD','KeyA','KeyS']) {
    player.key(key,true);
    for(let i=0;i<120;i++) {
      player.update(1/60,++hallFrames/60,{restorationProgress:0,glidingUnlocked:false});
      gallery.focus(player.position,camera.getWorldDirection(terminal));
      assert.equal(player.viewYaw,viewYaw);
      assert.equal(player.pitch,pitch);
      assert.equal(camera.rotation.y,-viewYaw);
      assert.equal(camera.rotation.x,-pitch);
      assert.equal(player.dye.amount.value,0);
    }
    player.key(key,false);
  }
  gallery.select(index);
  const duration=index ? gardenDuration : enterDuration;
  for(const [aspect,x,z] of [[16/9,-1.06,3.25],[390/844,2.84,.72],[21/9,-2.84,4.35]]) {
    camera.aspect=aspect;
    camera.fov=Math.max(51,360/Math.PI*Math.atan(.375/aspect));
    camera.updateProjectionMatrix();
    start.set(gallery.centerX+x,0,z);
    for(const back of [false,true]) {
      // Return immediately during a wash on narrow screens.
      if(back) player.dye.advance(aspect<1 ? 1.36 : 3.4);
      player.enterGallery(gallery,true);
      player.setEnabled(false);
      let lastDye=+back;
      let lastSoak=player.dye.soak.value;
      for(let frame=0;frame<=100;frame++) {
        const p=back ? 1-frame/100 : frame/100;
        const dt=duration/100;
        const foot=gallery.applyEnterCamera(camera,p,start);
        gallery.update(dt,frame*dt);
        assert(camera.matrixWorld.elements.every(Number.isFinite));
        if(frame>0) assert(foot.distanceTo(last)<.25);
        if(p===0) assert(foot.distanceTo(start)<1e-7);
        if(p===1) {
          assert(Math.abs(camera.position.x-gallery.centerX)<1e-7);
          assert(camera.position.z>camera.near);
          for(const sx of [-1,1]) for(const sy of [-1,1]) {
            terminal.set(gallery.centerX+sx*2.375,2.76+sy*1.90,0).project(camera);
            assert(sx*terminal.x>=1 && sy*terminal.y>=1);
          }
        }
        if(p<=portalStart) {
          player.galleryPose(dt,frame*dt,0,foot,p,back);
          assert.equal(player.exhibit.value.x,gallery.centerX);
          assert.equal(player.exhibit.value.y,index);
          const dye=player.dye.amount.value;
          const soak=player.dye.soak.value;
          if(!back || !p) assert.equal(soak,0,'gallery pigment leak');
          assert(soak<=lastSoak && lastSoak-soak<.05,'abrupt rinse or re-dye');
          lastSoak=soak;
          assert.equal(player.dye.lily.value,index);
          assert.equal(player.mantle.material.uniforms.uDye,player.cloak.uniforms.uDye);
          assert.equal(player.gold.uniforms.uDye,player.dye.amount);
          assert(back ? dye<=lastDye : dye>=lastDye);
          assert(Math.abs(dye-lastDye)<.06);
          if(!p) assert.equal(dye,0);
          if(p>=.34) assert.equal(dye,1);
          lastDye=dye;
          if(p>=.34 && p<=.42) assert(player.spread>.49 && !player.shadow.visible);
          if(frame%9===0) assert(player.mantle.geometry.attributes.position.array.every(Number.isFinite));
        }
        last.copy(foot);
        frames++;
      }
      gallery.resetPortal();
      assert(!gallery.current.visible && !gallery.petals.visible && !gallery.house.value);
    }
  }
  const take=async()=>{
    notes.length=0;seconds=0;
    music.setPhase('entering',!!index);
    music.beginPassage();
    for(let i=0;i<=100;i++) {
      seconds=i*duration/100;
      music.scorePassage(i/100);
    }
    assert(notes.some(n=>n.at>=.6*duration && n.at<.68*duration));
    assert(notes.some(n=>n.at>.90*duration));
    assert.equal(notes.some(n=>n.path.includes('church')),!index);
    assert.equal(notes.some(n=>n.path.includes('water_drop')),!!index);
    for(const name of new Set(notes.map(n=>n.path))) assert((await readFile('public/audio/'+name)).length>512);
    return notes.slice();
  };
  assert.deepEqual(await take(),await take());
}
const verify=watchDisposal(gallery.group,[gallery.vista,...gallery.labels],
  [gallery.vista.texture,night.texture,pond.texture,art,water]);
gallery.dispose();gallery.dispose();
verify();
art.dispose();water.dispose();
player.dispose();music.dispose();night.texture.dispose();pond.texture.dispose();
console.log('Two paintings, both directions, three aspect ratios, replayed scores and disposal OK',{frames,hallFrames});
