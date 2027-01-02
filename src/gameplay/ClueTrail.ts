import { LetterLight,letterDuration } from '../ui/LetterLight';
import { ClueWonder,playTime } from '../world/ClueWonder';
import * as T from 'three';
import type { JourneyTelemetry } from '../types/manifest';
import type { StarryNightWorld } from '../world/StarryNightWorld';
import type { MonetWorld } from '../world/MonetWorld';
import type { ProceduralAudio } from '../audio/ProceduralAudio';
import { ClueSounds } from '../audio/ClueSounds';
import type { ClueBook } from '../ui/ClueBook';
import { nightClues,pondClues } from '../data/clues';
import { makeClue } from '../world/ClueObjects';
import { ClueResonance,ClueStroke,Dabs,duration,beats,gateTime,filmGate,shotTime } from '../world/ClueResonance';

const {sin,cos,PI}=Math;
const {smoothstep}=T.MathUtils;
type World=StarryNightWorld|MonetWorld;
const isMonetWorld=(w:World):w is MonetWorld=>'dewTaken' in w;
const all=63;
// The route is chosen by the last pickup. Keep the story chronological even
// when the camera visits the six sites in a different order.
const nightLines=[
  '天还没亮，梵高隔着铁栏看星星。',
  '画具锁在楼下，他先记住了这片夜空。',
  '窗外只有麦田，看不见村庄。',
  '他把荷兰老家的屋顶，画进了这片星空。',
  '他嫌这幅画没画好。百年后，我们还在看。'
];
const gardenLines=[
  '莫奈坐火车路过，一眼就看中了这里。',
  '村民担心，睡莲会让河水有毒。',
  '他把小桥漆成柳绿色，衬着水面的光。',
  '清早，园丁划船去洗净每一片荷叶。',
  '有人铺路挡灰，守夜护花，才有这一池静水。'
];
const captionStart=.55,captionLength=3.62;
const tones:Record<string,number>={
  bars:0x84ccff,key:0xffd065,wheat:0xffcf54,vane:0xd5eaff,watch:0xffbe60,receipt:0xebce99,
  ticket:0xf8fcff,petition:0x81c5ca,brush:0x4affb1,bucket:0xc3fce0,tar:0xb7a692,stove:0xff7933
};

// The default canvas is non-preserved. A second draw of even an unchanged
// post pass can re-quantize thin specular edges. While F can complete the
// set, retain the *presented* RGBA8 pixels on the GPU for the zero tick.
// No CPU readback, interpolation, colour conversion or second viewpoint.
class PickupFrame {
  private texture?:T.FramebufferTexture;
  private readonly material=new T.ShaderMaterial({
    uniforms:{image:{value:null}},depthTest:false,depthWrite:false,blending:T.NoBlending,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform sampler2D image; void main(){gl_FragColor=texelFetch(image,ivec2(gl_FragCoord.xy),0);}'
  });
  private readonly quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);
  constructor() {this.quad.frustumCulled=false;}
  capture(renderer:T.WebGLRenderer) {
    const {width,height}=renderer.domElement;
    if(!width || !height) return this.release();
    if(this.texture?.image.width!==width || this.texture.image.height!==height) {
      this.release();
      this.texture=new T.FramebufferTexture(width,height);
      this.material.uniforms.image.value=this.texture;
    }
    renderer.copyFramebufferToTexture(this.texture);
  }
  present(renderer:T.WebGLRenderer,view:T.PerspectiveCamera) {
    const {width,height}=renderer.domElement;
    if(!this.texture || this.texture.image.width!==width || this.texture.image.height!==height) return false;
    renderer.render(this.quad,view);
    return true;
  }
  release() {
    this.texture?.dispose();
    this.texture=undefined;
    this.material.uniforms.image.value=null;
  }
  dispose() {
    this.release();
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}

// Visit-scoped, unlike the two cached worlds. Only the six discovery bits and
// the completion receipt travel with each painting's existing journey save.
export class ClueTrail {
  private readonly props;
  private readonly clues;
  private readonly sounds:ClueSounds;
  private readonly group=new T.Group();
  private readonly dust=new Dabs(512);
  private readonly stroke:ClueStroke;
  private readonly eye=new T.Vector3();
  private readonly dir=new T.Vector3();
  private readonly garden:boolean;
  private readonly reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly wonder:ClueWonder;
  private readonly scene:ClueResonance;
  private t=0;
  private near=-1;
  private readonly focus=new Float32Array(6);
  private touched=-1;
  private age=99;
  private quiet=0;
  private wait=0;
  private film=-1;
  private reply=-1;
  private readonly screen=document.createElement('div');
  private readonly caption=document.createElement('div');
  private line=-1;
  private readonly light=new LetterLight();
  private readonly pickup=new PickupFrame();
  private entryCount=0;
  private entryFade=1;
  private target=-1;
  private flight=0;
  private arrived=false;
  private glinted=false;
  private paused=false;
  private readonly pin=new T.Vector3();
  private readonly right=new T.Vector3();
  private readonly ray=new T.Vector3();
  get tracing() {return this.target;}
  get selected() {return this.clues[this.target];}
  get marker() {return this.target>=0 && !this.paused ? this.pin : undefined;}
  get atTarget() {return this.target>=0 && this.near===this.target;}
  distance(p:T.Vector3) {return this.target<0?0:p.distanceTo(this.props[this.target].root.position);}

  nearest(p:T.Vector3) {
    let best=Infinity,index=-1;
    for(let i=0;i<this.props.length;i++) {
      if(this.history.clueMask>>i&1) continue;
      const d=p.distanceToSquared(this.props[i].root.position);
      if(d<best) {best=d;index=i;}
    }
    return index;
  }
  // The normal orbit can deliberately enter translucent leaves. Ease it
  // clear as the walker approaches the only remaining pickup, before F.
  canopyLimit(f:T.Vector3,dir:T.Vector3,length:number) {
    const left=all^this.history.clueMask;
    if(!left || (left&(left-1))) return length;
    const o=this.props[Math.log2(left)].root.position;
    const blend=1-smoothstep(Math.hypot(o.x-f.x,o.z-f.z),4,10);
    if(!blend) return length;
    const leaves=this.world.leaves;
    for(let d=length;d>.2;d-=.12) {
      const y=f.y+d*dir.y;
      if(leaves.crownTop(f.x+d*dir.x,f.z+d*dir.z,.28,y+.28)<y-.28)
        return T.MathUtils.lerp(length,d,blend);
    }
    // A low branch may leave only the inner end of the boom free.
    const clear=leaves.crownTop(f.x,f.z,.14,f.y+.14)<f.y-.14;
    return clear?length*(1-blend):length;
  }
  private call(p:T.Vector3) {
    const pos=this.props[this.target].root.position;
    return this.world.guide.call(p,this.right.setFromMatrixColumn(this.camera.matrixWorld,0),pos);
  }
  seek(p:T.Vector3,i:number) {
    if(this.locked || !this.history.cluesUnlocked || !this.props[i] || this.history.clueMask>>i&1) return;
    this.stop();
    this.target=i;
    this.flight=0;
    this.paused=this.arrived=this.glinted=false;
    this.quiet=2.4;
    this.book.hideHook();
    this.pin.copy(this.props[i].root.position).y+=this.props[i].height;
    this.occlusion=this.inkStrength=0;
    if(!this.call(p)) { this.stop();return; }
    this.pin.copy(this.world.guide.marker??p);
  }
  private endSeeking(clearDust=true) {
    if(this.target>=0) {
      this.target=-1;
      this.world.guide.dismiss();
      if(clearDust) this.dust.mesh.count=0;
      this.stroke.mesh.visible=false;
    }
    this.onSeekingClear?.();
  }
  stop() { this.endSeeking(); }

  // onSeekingClear is an optional additive hook so the HUD can drop the
  // seeking ring and aria-pressed state whenever guidance ends, including
  // the sixth pickup that opens the final letter without calling stop().
  constructor(private root:HTMLElement,private world:World,private audio:ProceduralAudio,private book:ClueBook,
    private history:JourneyTelemetry,private other:JourneyTelemetry,
    private save:()=>void,private release:()=>void,private camera:T.Camera,
    private onSeekingClear?:()=>void) {
    this.garden=isMonetWorld(world);
    this.stroke=new ClueStroke(this.garden);
    this.sounds=new ClueSounds(audio);
    this.clues=this.garden?pondClues:nightClues;
    const floor=(x:number,z:number)=>world.getWalkHeight(x,z,world.getGroundHeight(x,z));
    this.props=this.clues.map(c=>makeClue(c,this.garden,floor,isMonetWorld(world)?undefined:world.weathervanePosition));
    this.group.name='画外线索';
    this.group.add(...this.props.map(p=>p.root),this.dust.mesh,this.stroke.mesh);
    world.group.add(this.group);
    this.wonder=new ClueWonder(world,this.dust);
    this.group.add(this.wonder.brush.mesh);
    this.scene=new ClueResonance(world,this.props.map(({root,height},i)=>({
      id:this.clues[i].id,point:root.position,height
    })),this.group);
    this.screen.className='cb-scope';
    this.caption.className='cb-subtitle';
    const skip=document.createElement('button');
    skip.className='tactile';
    skip.dataset.do='skip-echo';
    skip.textContent='跳过动画';
    this.screen.append(this.caption,skip);
  }
  prewarm(renderer:T.WebGLRenderer,scene:T.Scene) {
    // Draw into a tiny linear target. A compile alone neither uploads hidden
    // buffers nor prepares the colour-space variant used by the landscape.
    const previous=renderer.getRenderTarget(),target=new T.WebGLRenderTarget(2,2);
    const state=new Map<T.Object3D,[boolean,boolean]>();
    try {
      renderer.setRenderTarget(target);
      this.group.traverse(o=>{
        state.set(o,[o.visible,o.frustumCulled]);
        o.visible=true;o.frustumCulled=false;
      });
      renderer.compile(this.group,this.camera,scene);
      renderer.render(this.group,this.camera);
    } finally {
      for(const [o,[show,cull]] of state) { o.visible=show;o.frustumCulled=cull; }
      renderer.setRenderTarget(previous);
      target.dispose();
    }
  }
  get heldView() { return this.scene.active && !this.filming ? this.scene.lens : undefined; }
  resize(aspect:number) { this.scene.resize(aspect,this.reduced); }
  private get both() {return this.other.cluesUnlocked && this.other.clueLetterRead && this.other.clueMask===all && this.history.clueMask===all;}
  get pending() {return this.history.clueMask===all && !this.history.clueLetterRead;}
  get locked() {return this.film>=0 || this.reply>=0;}
  get filming() {return this.film>=0;}

  private acknowledge() {
    this.history.clueLetterRead=true;
    this.save();
  }
  private resetFilm() {
    this.screen.remove();
    this.light.reset();
    this.scene.reset();
    this.root.classList.remove('resonating');
  }
  finishStory(unfolded:boolean) {
    if(unfolded && this.pending) {
      if(this.both) {
        // Keep the held panorama, blur and music level across both pages.
        this.beginReply();
        return true;
      }
      this.acknowledge();
    }
    // A replay has no pending receipt but owns the same lens and overlay.
    if(this.screen.isConnected) this.resetFilm();
    return false;
  }
  private beginReply() {
    this.reply=0;
    this.root.classList.add('resonating');
    this.light.begin(this.screen,true);
    this.sounds.play('reply');
  }
  replay(reply=false) {
    if(this.locked || this.history.clueMask!==all || (reply && (!this.both || this.pending))) return false;
    this.resetFilm();
    if(this.touched>=0) {
      this.props[this.touched].animate(playTime,0);
      this.touched=-1;
      this.wonder.stop();
    }
    this.stop();
    this.begin(reply);
    return true;
  }
  // Project the source onto camera right, so turning round reverses the cue.
  private pan(p:T.Vector3,i:number) {
    const offset=this.dir.subVectors(this.props[i].root.position,p);
    return T.MathUtils.clamp(offset.dot(this.eye.setFromMatrixColumn(this.camera.matrixWorld,0))/
      Math.max(2.8,offset.length()),-.78,.78);
  }
  get prompt() { return this.near<0 ? '' : `${this.history.clueMask>>this.near&1?'再看':'细看'}「${this.clues[this.near].name}」`; }
  private clearSight(p:T.Vector3,i:number) {
    const q=this.props[i].root.position;
    this.eye.copy(p).y+=1.38;
    this.dir.copy(q).y+=Math.max(.39,this.props[i].height);
    this.dir.sub(this.eye);
    const length=this.dir.length();
    return this.world.cameraDistance(this.eye,this.dir.normalize(),length)>=length-.14;
  }
  private reachable(p:T.Vector3,i:number) {
    const q=this.props[i].root.position;
    const slope=this.garden?Math.min(1.86,1.25+.27*Math.hypot(q.x-p.x,q.z-p.z)):1.25;
    return Math.abs(p.y-q.y)<=slope && p.distanceToSquared(q)<=(i===this.near?3.52:3.35)**2 && this.clearSight(p,i);
  }
  take(p:T.Vector3) {
    const i=this.near;
    if(i<0 || this.locked || this.book.reading || this.book.host.hidden || !this.reachable(p,i)) return;
    if(this.touched>=0) this.props[this.touched].animate(2,0);
    this.touched=i;
    this.age=this.wait=0;
    this.quiet=2.6;
    const replay=!!(this.history.clueMask>>i&1);
    this.history.clueMask|=1<<i;
    if(this.pending) this.endSeeking(false);
    else if(i===this.target) this.stop();
    const {root,height}=this.props[i];
    if(!replay) this.save();
    this.wonder.start(this.clues[i].id,root.position,p,this.camera);
    this.book.reveal(i,p,root.position,height);
    if(this.pending) this.begin();
    else if(isMonetWorld(this.world)) this.world.dab(root.position,4.8);
    this.sounds.play(this.clues[i].id,this.pan(p,i)*.68);
    this.near=-1;
  }

  update(dt:number,p:T.Vector3,enabled:boolean,available:boolean) {
    this.t+=dt;
    this.age+=dt;
    this.quiet-=dt;
    if(this.touched>=0) {
      const {animate}=this.props[this.touched];
      this.book.settle(this.age,p);
      if(this.age>=playTime && this.age-dt<playTime) {
        animate(playTime,0);
        this.wonder.stop();
      }
    }
    this.dust.mesh.count=0;
    let nearest=-1,best=Infinity;
    if(available && enabled && !this.pending) for(let i=0;i<this.props.length;i++) {
      if(this.touched===i && this.age<playTime) continue;
      const d=p.distanceToSquared(this.props[i].root.position);
      if(d<best && this.reachable(p,i)) { nearest=i; best=d; }
    }
    this.near=nearest;
    // Use the actual pickup winner, including its sight line and slope test.
    if(this.atTarget && !this.glinted) {
      this.glinted=true;
      this.book.glint(this.target);
    }
    for(let i=0;i<this.props.length;i++) {
      const {root,animate,height}=this.props[i],pos=root.position,d=p.distanceTo(pos);
      const found=!!(this.history.clueMask>>i&1);
      const touched=i===this.touched;
      root.visible=d<42 || touched && this.age<playTime;
      if(!root.visible) {this.focus[i]=0; continue;}
      if(touched && this.age<playTime) {
        const k=smoothstep(this.age,0,.73)*(1-smoothstep(this.age,2.19,playTime));
        animate(this.reduced?0:this.age,this.reduced?0:k);
        this.wonder.draw(this.clues[i].id,this.age,this.reduced);
      }
      if(found || d>=15 || !enabled) {this.focus[i]=0; continue;}
      const focus=this.focus[i]=T.MathUtils.damp(this.focus[i],+(nearest===i),9,dt);
      const breath=this.reduced ? .8 : .73+.19*sin(2.1*this.t+i);
      const strength=(1-smoothstep(d,3,15))*(breath+.24*focus);
      if(this.target<0 && available && nearest<0 && this.quiet<=0 && d<6.7 && d>3.35) {
        this.sounds.play('near',this.pan(p,i));
        this.quiet=6.5;
      }
      if(d<12 && this.clearSight(p,i)) {
        const wash=(1-smoothstep(d,7,12))*breath*(height<.4?.46:.26);
        this.dust.dab(pos.x,pos.y+.075,pos.z,1.24,.23,0,tones[this.clues[i].id],wash);
        this.dust.dab(pos.x,pos.y+.09,pos.z,.52,.14,0,0xffe6ae,wash);
      }
      this.dust.dab(pos.x,pos.y+height*.75,pos.z,.97,.85,0,tones[this.clues[i].id],strength*.19);
      for(let j=0;j<12;j++) {
        const v=((this.reduced?0:this.t*.24)+j*.618)%1,a=j*2.4+(this.reduced?0:this.t*.36);
        const radius=.31-.09*focus;
        this.dust.dab(pos.x+radius*sin(a),pos.y+.13+(height+.49)*v,pos.z+.8*radius*cos(a),
          .038,.116,.43*sin(a),j%3?tones[this.clues[i].id]:0xffdf96,strength*sin(v*PI));
      }
    }
    if(this.target>=0) {
      if(this.paused===enabled) {
        this.paused=!enabled;
        if(enabled) this.call(p);
        else {
          this.world.guide.dismiss();
          this.stroke.mesh.visible=false;
        }
      }
      if(enabled) this.trace(dt,p);
    }
    this.dust.flush();
    if(!this.pending || !enabled) return;
    this.wait+=dt;
    if(this.wait>=1.8) this.begin();
  }

  private occlusion=0;
  private inkStrength=0;
  private readonly bend=new T.Vector3();
  private trace(dt:number,p:T.Vector3) {
    const i=this.target,{root,height}=this.props[i],pos=root.position,d=p.distanceTo(pos);
    const time=this.flight+=dt, t=this.reduced?0:this.t;
    const foil=this.garden?0xbdffe2:0xffd675,ink=this.garden?0xffdfa0:0x94caff;
    const paint=this.dust,guide=this.world.guide;
    if(time>=.4 && time-dt<.4) this.sounds.play('answer',this.pan(p,i),i);
    if(this.atTarget && !this.arrived && time>.95) {
      this.arrived=true;
      this.sounds.play('near',this.pan(p,i));
    }
    const bend=guide.stepFrom(p);
    const close=this.atTarget || (!bend && d<6 && this.clearSight(p,i));
    const gather=close ? 1-smoothstep(d,3.3,6) : 0;
    this.occlusion=T.MathUtils.clamp(this.occlusion+dt*(bend?1:-1),0,.24);
    if(bend && this.inkStrength<.01) this.bend.copy(bend);
    // Both the HUD and the dry brush borrow this one rate-limited endpoint.
    const aim=bend??guide.marker??pos;
    const dx=this.ray.subVectors(aim,this.pin);
    this.pin.add(dx.clampLength(0,dt*13.4));
    if(bend) this.bend.copy(this.pin);
    const show=this.occlusion>.13 && !close && this.bend.distanceTo(p)<5.6;
    this.inkStrength=T.MathUtils.damp(this.inkStrength,show?.84:0,12,dt);
    this.stroke.draw(this.camera.position,p,this.bend,t,this.inkStrength);
    // The echo opens at the actual object, then settles into a broken
    // orbit just above its base. Both remain depth-tested by the landscape.
    const echo=this.reduced?1:T.MathUtils.clamp((time-.4)/1.36,0,1);
    const bloom=sin(PI*echo);
    if(bloom>.001 || close) {
      const y=pos.y+Math.max(.19,height*.56);
      const r=.5+.12*sin(2*t)+bloom*Math.min(3,d*.065);
      paint.dab(pos.x,y,pos.z,2.6,2,0,foil,(.26+.11*sin(2*t))*gather+.34*bloom);
      for(let j=0;j<56;j++) {
        const a=j*PI/28+t*.41,k=.56+.44*sin(a*3-t*2);
        const x=pos.x+r*cos(a),z=pos.z+r*sin(a);
        paint.dab(x,y+.105*sin(a*2+t)+.12*cos(a),z,.18+.26*bloom,.095,.19*cos(a),
          j%4?foil:ink,k*(.86*gather+.48*bloom));
      }
    }
  }

  private titles(t:number,seconds:number,aspect:number) {
    const {screen,caption}=this;
    const close=T.MathUtils.smootherstep(t,0,gateTime);
    const {width,height}=filmGate(aspect);
    screen.style.setProperty('--bar',50*(1-height)*close+'%');
    screen.style.setProperty('--side',50*(1-width)*close+'%');
    screen.style.setProperty('--iris',String(close));
    const lines=this.garden?gardenLines:nightLines;
    const age=seconds-captionStart,index=Math.floor(age/captionLength);
    if(index!==this.line) {
      this.line=index;
      caption.textContent=lines[index]??'';
    }
    const local=age-index*captionLength;
    caption.style.opacity=lines[index]?String(smoothstep(local,0,.18)*
      (1-smoothstep(local,captionLength-.2,captionLength))):'0';
    let phrase=-1;
    while(phrase+1<beats.length && t>=beats[phrase+1]) phrase++;
    if(phrase>=0) this.sounds.score(this.garden,phrase);
  }

  private begin(reply=false) {
    this.release();
    this.audio.setLetterQuiet(true);
    this.line=-1;
    this.caption.textContent='';
    this.caption.style.opacity='0';
    this.screen.style.removeProperty('--iris');
    this.sounds.resetScore();
    this.root.append(this.screen);
    if(reply) {
      this.beginReply();
      return;
    }
    this.film=0;
    this.root.classList.add('resonating');
    this.book.hideHook();
    this.entryCount=this.dust.mesh.count;
    this.entryFade=1;
  }
  get takingOver() { return this.filming && !this.scene.active; }
  presentPickup(renderer:T.WebGLRenderer,view:T.PerspectiveCamera) {
    return this.film===0 && this.pickup.present(renderer,view);
  }
  rememberPickup(renderer:T.WebGLRenderer) {
    if(!this.locked && this.near>=0 && (all^this.history.clueMask)===(1<<this.near))
      this.pickup.capture(renderer);
    else this.pickup.release();
  }
  skip() {
    if(!this.locked) return false;
    this.sounds.fade();
    // A replay can return straight to its origin. First discoveries still
    // open the letter so the player can acknowledge it and unlock Paris.
    if(!this.pending) {
      this.film=this.reply=-1;
      this.resetFilm();
      return true;
    }
    if(this.filming) this.film=duration+letterDuration;
    else this.reply=letterDuration;
    return false;
  }
  private opening(t:number) {
    // Keep exactly the discovery motes on frame zero. Fade those instances
    // in place as the miniature grows over the actual object.
    if(t<=0 || this.touched<0) return;
    const {animate}=this.props[this.touched];
    const age=playTime*Math.min(1,t/1.92);
    const fade=1-smoothstep(t,0,.48);
    const mesh=this.dust.mesh;
    if(this.entryCount) {
      const colors=mesh.instanceColor!;
      for(let i=0;i<this.entryCount*3;i++) colors.array[i]*=fade/this.entryFade;
      this.entryFade=fade;
      if(!fade) {this.entryCount=0;this.stop();}
    }
    mesh.count=this.entryCount;
    if(age<playTime) {
      const k=smoothstep(age,0,.73)*(1-smoothstep(age,2.19,playTime));
      animate(this.reduced?0:age,this.reduced?0:k);
      this.wonder.draw(this.clues[this.touched].id,age,this.reduced);
    } else {
      animate(playTime,0);
      this.wonder.stop();
      this.touched=-1;
      this.stop();
    }
    this.dust.flush();
  }
  view(dt:number,camera:T.PerspectiveCamera,visitor:T.Vector3) {
    if(this.reply>=0) {
      this.reply+=dt;
      const lens=this.scene.active ? this.scene.lens : camera;
      if(!this.reduced) this.light.draw(this.reply,this.garden,true,this.scene.flecks,lens);
      if(this.reply>=(this.reduced ? .3 : letterDuration)) {
        this.reply=-1;
        if(this.pending) this.acknowledge();
        this.unfold('reply');
      }
      return lens;
    }
    if(this.film<0) return camera;
    if(!this.scene.active) {
      let first=this.touched;
      // A restored all-six save has no live pickup. Re-enter from the
      // nearest real site without pretending a new discovery was made.
      if(first<0) {
        first=this.props.reduce((best,p,i)=>visitor.distanceToSquared(p.root.position)<
          visitor.distanceToSquared(this.props[best].root.position)?i:best,0);
      }
      this.scene.start(camera,first,visitor,this.reduced);
    } else this.film+=dt;
    const end=this.reduced?3.24:duration;
    const seconds=Math.min(this.film,end);
    const t=this.reduced?seconds:shotTime(seconds);
    this.opening(t);
    if(this.film<end) this.titles(this.reduced?Math.min(t,1.9):t,seconds,camera.aspect);
    const lens=this.scene.frame(t,camera.aspect);
    if(this.film>=end) {
      this.caption.style.opacity='0';
      if(!this.light.layer.isConnected) this.light.begin(this.screen,false);
      if(!this.reduced) this.light.draw(this.film-end,this.garden,false,this.scene.flecks,lens);
      if(this.reduced || this.film>=end+letterDuration) {
        this.film=-1;
        this.unfold('story');
      }
    }
    return lens;
  }

  private unfold(page:'story'|'reply') {
    this.root.classList.remove('resonating');
    this.light.develop();
    this.book.show(page,true,+this.garden);
  }

  dispose() {
    this.stop();
    if(this.locked) this.audio.setLetterQuiet(false);
    this.resetFilm();
    this.wonder.stop();
    this.pickup.dispose();
    this.sounds.dispose();
    this.group.removeFromParent();
    const materials=new Set<T.Material>();
    this.group.traverse(o=>{
      if(o instanceof T.InstancedMesh) o.dispose();
      if(o instanceof T.Mesh) {o.geometry.dispose();materials.add(o.material);}
    });
    materials.forEach(m=>m.dispose());
    this.group.clear();
  }
}
