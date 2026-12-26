import { PerspectiveCamera } from 'three';
import type { ProceduralAudio } from '../audio/ProceduralAudio';
import type { JourneyTelemetry } from '../types/manifest';
import type { StarryNightWorld } from '../world/StarryNightWorld';
import type { PlayerController } from './PlayerController';
import { BorrowedStar } from './BorrowedStar';

// Update both ambient strokes and the full-colour foreground light.
export class RoamTools {
  private readonly star:BorrowedStar;
  private readonly starButton:HTMLButtonElement;
  private starPointer?:number;
  private pointerClick=false;
  private pointerTimer=0;
  private lastX=0;
  private lastY=0;
  private touchedWind=false;
  private get hidden() {return typeof document!=='undefined' && document.hidden;}
  get busy() {return this.star.state==='aim';}

  constructor(root:HTMLElement,private world:StarryNightWorld,private camera:PerspectiveCamera,
    private player:PlayerController,private audio:ProceduralAudio,private telemetry:JourneyTelemetry,
    private available:()=>boolean) {
    this.star=new BorrowedStar(world,audio,telemetry,out=>this.player.raisedPalm(out));
    this.starButton=root.querySelector('.borrow')!;
    this.starButton.onpointerdown=e=>{
      if(e.button!==0 || this.starPointer!==undefined || this.hidden) return;
      this.markPointerClick();
      this.starPointer=e.pointerId;
      this.lastX=e.clientX;this.lastY=e.clientY;
      this.starButton.setPointerCapture(e.pointerId);
      this.press();
    };
    this.starButton.onpointermove=e=>{
      if(this.starPointer!==e.pointerId || this.star.state!=='aim') return;
      this.player.turnView(e.clientX-this.lastX,e.clientY-this.lastY,e.pointerType==='touch');
      this.lastX=e.clientX;this.lastY=e.clientY;
    };
    this.starButton.onpointerup=e=>{
      if(this.starPointer===e.pointerId) {
        this.release();
        this.schedulePointerReset();
      }
    };
    this.starButton.onlostpointercapture=e=>{
      if(this.starPointer===e.pointerId) {this.cancel();}
    };
    // Native button activation via Enter/Space emits click with detail 0.
    // Pointer/touch charging still arrives through pointerdown/up; ignore the
    // synthetic click that follows so a throw never fires twice.
    this.starButton.onclick=e=>{
      if(this.pointerClick || e.detail>0) {
        this.clearPointerClick();
        return;
      }
      if(this.hidden) return;
      this.press();
      if(this.busy) this.release();
    };
    window.addEventListener('blur',this.onBlur);
    if(typeof document!=='undefined') document.addEventListener('visibilitychange',this.onVisibility);
  }
  private onBlur=()=>this.cancel();
  private onVisibility=()=>{if(this.hidden) this.cancel();};
  private markPointerClick() {
    if(this.pointerTimer) clearTimeout(this.pointerTimer);
    this.pointerTimer=0;
    this.pointerClick=true;
  }
  private schedulePointerReset() {
    if(this.pointerTimer) clearTimeout(this.pointerTimer);
    this.pointerTimer=setTimeout(()=>{
      this.pointerTimer=0;
      this.pointerClick=false;
    },0);
  }
  private clearPointerClick() {
    if(this.pointerTimer) clearTimeout(this.pointerTimer);
    this.pointerTimer=0;
    this.pointerClick=false;
  }
  dispose() {
    window.removeEventListener('blur',this.onBlur);
    if(typeof document!=='undefined') document.removeEventListener('visibilitychange',this.onVisibility);
    this.clearPointerClick();
    this.cancel();
    const b=this.starButton;
    b.onpointerdown=b.onpointermove=b.onpointerup=b.onlostpointercapture=b.onclick=null;
  }
  cancel() {
    this.player.starGesture('cancel');
    this.star.cancel();
    this.starPointer=undefined;
    this.clearPointerClick();
    this.starButton.classList?.remove('charging');
    this.starButton.style?.removeProperty('--charge');
  }
  phase(roaming:boolean) {
    this.cancel();
    this.star.reset();
    this.world.watchStar();
    this.world.atlas.group.visible=roaming;
    this.world.atlas.starlight.mesh.visible=false;
  }
  press() {
    if(this.hidden || !this.available() || this.busy || !this.world.getEventState().wellRestored) return;
    const recalling=this.star.away;
    this.star.press(this.camera,this.player.position);
    if(this.star.state==='aim') this.player.starGesture('aim');
    else if(recalling) this.player.starGesture('recall');
  }
  release() {
    this.starPointer=undefined;
    if(this.hidden) this.cancel();
    else if(!this.available()) this.cancel();
    else if(this.busy) {
      this.player.starGesture('release');
      this.star.release(this.camera,this.player.position);
    }
  }
  update(dt:number,time:number) {
    const p=this.player,w=this.world,atlas=w.atlas;
    const state=w.getEventState(),active=this.available();
    if(!active && this.busy) this.cancel();
    atlas.begin(dt,time,p.position,state.glidingUnlocked,p.gliding,p.speed);
    if(p.gliding) atlas.ink.swirl(p.position,w.updraft(p.position),dt,0x77caff);
    if(state.wellRestored) {
      if(active || this.star.state!=='home') this.star.update(dt,time,this.camera,p.position);
      w.watchStar(this.star.state==='home' ? undefined : this.star.position);
      const text=this.star.away ? '收回星星' : this.star.state==='return' ? '飞回中' :
        this.star.state==='aim' ? '松开抛出' : '抛星星';
      const label=this.starButton.querySelector('span')!;
      if(label.textContent!==text) label.textContent=text;
      if(this.star.state==='aim') this.starButton.style.setProperty('--charge',this.star.charge.toFixed(2));
      this.starButton.classList.toggle('charging',this.star.state==='aim');
    }
    if(p.skimmed) {
      this.telemetry.skimCount++;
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
