import { PerspectiveCamera, Vector3 } from 'three';
import type { ProceduralAudio } from '../audio/ProceduralAudio';
import type { JourneyTelemetry } from '../types/manifest';
import type { StarryNightWorld } from '../world/StarryNightWorld';
import type { PlayerController } from './PlayerController';
import type { MonetWorld } from '../world/MonetWorld';
import { dewHint, dewName } from '../data/monet';
import { BorrowedStar } from './BorrowedStar';

// One owner per throw. A keyup cannot release a pointer's aim (or vice
// versa), even if an overlay opens while the button is captured.
export class RoamTools {
  private readonly star?:BorrowedStar;
  private readonly button:HTMLButtonElement;
  private readonly label:HTMLElement;
  private owner?:number|'key';
  private lastX=0;
  private lastY=0;
  private touchedWind=false;
  private dewCharge=0;
  private get ready() {return !document.hidden && this.available();}
  get busy() {return this.owner!==undefined;}

  constructor(root:HTMLElement,private world:StarryNightWorld|MonetWorld,private camera:PerspectiveCamera,
    private player:PlayerController,private audio:ProceduralAudio,private telemetry:JourneyTelemetry,
    private available:()=>boolean,private hint:(text:string)=>void,private changed?:()=>void) {
    if(!('pond' in world)) this.star=new BorrowedStar(world,audio,telemetry,out=>this.player.raisedPalm(out),changed);
    const b=this.button=root.querySelector('.borrow')!;
    this.label=b.querySelector('span')!;
    b.onpointerdown=e=>{
      if(e.button!==0) return;
      e.preventDefault();
      this.press(e.pointerId);
      if(this.owner!==e.pointerId) return;
      this.lastX=e.clientX;this.lastY=e.clientY;
      b.setPointerCapture(e.pointerId);
    };
    b.onpointermove=e=>{
      if(this.owner!==e.pointerId) return;
      this.player.turnView(e.clientX-this.lastX,e.clientY-this.lastY,e.pointerType==='touch');
      this.lastX=e.clientX;this.lastY=e.clientY;
    };
    b.onpointerup=e=>this.release(e.pointerId);
    b.onpointercancel=b.onlostpointercapture=e=>{ if(this.owner===e.pointerId) this.cancel(); };
    // Enter/Space and assistive activation have no preceding pointerdown.
    b.onclick=e=>{
      if(e.detail || this.busy) return;
      this.press();
      this.release();
    };
    window.addEventListener('blur',this.onBlur);
  }
  private onBlur=()=>this.cancel();
  dispose() {
    window.removeEventListener('blur',this.onBlur);
    this.cancel();
    const b=this.button;
    b.onpointerdown=b.onpointermove=b.onpointerup=b.onpointercancel=b.onlostpointercapture=b.onclick=null;
  }
  private finish() {
    const id=this.owner,b=this.button;
    this.owner=undefined;
    if(typeof id==='number' && b.hasPointerCapture(id)) b.releasePointerCapture(id);
    this.dewCharge=0;
    b.classList.remove('charging','charged');
    b.style.removeProperty('--charge');
    this.sync();
  }
  private sync() {
    const star=this.star;
    const text=this.busy ? '松开抛出' : !star ? dewName :
      star.away ? '收回星星' : star.state==='return' ? '飞回中' : '抛星星';
    if(this.label.textContent!==text) this.label.textContent=text;
    if(!this.busy) return;
    const amount=star?.charge??this.dewCharge;
    this.button.classList.toggle('charged',amount===1);
    this.button.style.setProperty('--charge',amount.toFixed(3));
  }
  cancel() {
    if(!this.busy) return;
    this.player.starGesture('cancel');
    this.star?.cancel();
    this.finish();
  }
  phase(roaming:boolean) {
    this.cancel();
    this.star?.reset();
    this.sync();
    if('pond' in this.world) return;
    this.world.watchStar();
    this.world.atlas.group.visible=roaming;
    this.world.atlas.starlight.mesh.visible=false;
  }
  press(source:number|'key'='key') {
    if(!this.ready || this.busy) return;
    if('pond' in this.world) {
      if(!this.world.dewTaken) {this.hint(dewHint);return;}
      if(!this.world.pond.canCast) return;
    } else {
      if(!this.world.getEventState().wellRestored) return;
      const star=this.star!,recalling=star.away;
      star.press(this.camera,this.player.position);
      if(recalling) this.player.starGesture('recall');
      if(star.state!=='aim') { this.sync();return; }
    }
    this.player.sketch.cancel();
    this.owner=source;
    this.player.starGesture('aim');
    this.button.classList.add('charging');
    this.sync();
  }
  release(source:number|'key'='key') {
    if(source!==this.owner) return;
    if(!this.ready) return this.cancel();
    if('pond' in this.world) {
      this.player.starGesture('cancel');
      const direction=this.camera.getWorldDirection(this.aim);
      if(this.world.pond.cast(this.player.position,direction,this.dewCharge)) {
        this.player.castDew();
        this.telemetry.starThrows++;
        this.changed?.();
      }
    } else {
      this.player.starGesture('release');
      this.star!.release(this.camera,this.player.position);
    }
    this.finish();
  }
  private readonly aim=new Vector3();
  update(dt:number,time:number,paused=false) {
    if(paused) return;
    const p=this.player,w=this.world,active=this.ready;
    if(!active && this.busy) this.cancel();
    if('pond' in w) {
      if(this.busy && this.dewCharge<1) {
        this.dewCharge=Math.min(1,this.dewCharge+dt/.95);
        this.sync();
      }
      return;
    }
    const atlas=w.atlas,state=w.getEventState(),star=this.star!;
    atlas.begin(dt,time,p.position,state.glidingUnlocked,p.gliding,p.speed);
    if(p.gliding) atlas.ink.swirl(p.position,w.updraft(p.position),dt,0x77caff);
    if(state.wellRestored) {
      if(active || star.state!=='home') star.update(dt,time,this.camera,p.position);
      w.watchStar(star.state==='home' ? undefined : star.position);
      this.sync();
    }
    if(p.skimmed) {
      this.telemetry.skimCount++;
      this.changed?.();
      atlas.pulse(p.position,2.3);
      this.audio.playStardustChime(p.skimmed==='water' ? 5 : 3);
      if(p.skimmed==='water') { w.starImpact(p.position,true);this.audio.playSplash(.39); }
    }
    if(p.gliding && p.flyingInWind && !this.touchedWind) this.audio.playStardustChime(7);
    this.touchedWind=p.gliding && p.flyingInWind;
    if(w.life.draw(atlas.ink,dt,time,this.camera.position,p.position,
      p.isGrounded && p.speed<.15 && w.inMeadow(p.position.x,p.position.z) && active)) {
      this.audio.playStardustChime(5);
    }
    atlas.ink.finish();
    atlas.starlight.finish();
  }
}
