import {MathUtils} from 'three';

// Ease into a keyboard turn and stop promptly. Angles are radians per frame.
export class KeyboardLook {
  private pan=0;
  private tilt=0;
  yaw=0;
  pitch=0;

  reset() { this.pan=this.tilt=this.yaw=this.pitch=0; }

  update(keys:Set<string>,dt:number) {
    const x=+keys.has('ArrowRight')-+keys.has('ArrowLeft');
    const y=+keys.has('ArrowDown')-+keys.has('ArrowUp');
    // A released axis must stay at the player's chosen angle, even if
    // the other key is still down or the mouse has just taken over.
    if(!x || this.pan*x<0) this.pan=0;
    if(!y || this.tilt*y<0) this.tilt=0;
    const panRate=15,tiltRate=15;
    const pan=MathUtils.damp(this.pan,x*2.15,panRate,dt);
    const tilt=MathUtils.damp(this.tilt,y*1.36,tiltRate,dt);
    // Integrate the exponential response so a short turn has the same
    // travel on a slow frame as on several high-refresh frames.
    this.yaw=x*2.15*dt+(this.pan-pan)/panRate;
    this.pitch=y*1.36*dt+(this.tilt-tilt)/tiltRate;
    this.pan=Math.abs(pan)<.003 ? 0 : pan;
    this.tilt=Math.abs(tilt)<.003 ? 0 : tilt;
    return !!(this.yaw || this.pitch);
  }
}

interface View {
  turnView(dx:number,dy:number,touch:boolean):void;
  zoomBy(delta:number):void;
}

// A drag and a click are mutually exclusive. Only a deliberate mouse click
// in the landscape can request lock. Closing a panel never recaptures it.
export class ViewInput {
  private drag?:{id:number;x:number;y:number;moved:boolean;view?:View};
  private wanted=false;
  private pending?:View;
  private dx=0;
  private dy=0;

  // Consume only the current frame's motion. Never integrate a spike over
  // later frames, or carry one from a modal/previous scene into gameplay.
  flush(dt:number,view:View|undefined) {
    if(view && view===this.pending) {
      const length=Math.hypot(this.dx,this.dy);
      const budget=MathUtils.clamp(dt*5200,34,126);
      const gain=length>budget ? budget/length : 1;
      if(length) view.turnView(this.dx*gain,this.dy*gain,false);
    }
    this.clearMotion();
  }

  private clearMotion() {
    this.dx=this.dy=0;
    this.pending=undefined;
  }

  private motion(target:View,x:number,y:number,relative=true) {
    // Pointer Lock may report a cursor warp to the screen centre as one
    // enormous relative sample. Real high-rate sweeps have many small ones.
    if(!Number.isFinite(x+y) || relative && (Math.abs(x)>144 || Math.abs(y)>144)) return;
    this.pending=target;
    this.dx+=x;
    this.dy+=y;
  }

  // isPhoto is optional and additive: photo mode accepts a short click/tap
  // even when the ordinary look rig is temporarily unavailable.
  constructor(private canvas:HTMLCanvasElement,view:()=>View|undefined,
    canLock:()=>boolean,tap:(x:number,y:number)=>boolean,unavailable:()=>void,
    private isPhoto:()=>boolean=()=>false) {
    const doc=canvas.ownerDocument;
    const failed=()=>{
      if(!this.wanted) return;
      this.wanted=false;
      unavailable();
    };
    doc.addEventListener('pointerlockerror',failed);
    doc.addEventListener('pointerlockchange',()=>{
      this.drag=undefined;
      this.clearMotion();
      if(!this.locked) this.wanted=false;
      else if(!this.wanted || !canLock() || doc.hidden) this.release();
    });
    doc.addEventListener('pointermove',e=>{
      if(!this.locked || !this.wanted || !canLock() || doc.hidden || e.pointerType!=='mouse') return;
      const target=view();
      if(!target) return;
      const samples=e.getCoalescedEvents?.();
      if(samples?.length) {
        for(const sample of samples) this.motion(target,sample.movementX,sample.movementY);
      } else this.motion(target,e.movementX,e.movementY);
    });
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('pointerdown',e=>{
      const target=view(),photo=this.isPhoto();
      if((!target && !photo) || this.locked || this.drag || (e.button!==0 && e.button!==2)) return;
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,view:target};
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove',e=>{
      const d=this.drag;
      if(!d || d.id!==e.pointerId || this.locked || d.view!==view()) return;
      if(!(e.buttons&3)) {this.drag=undefined;return;}
      const dx=e.clientX-d.x,dy=e.clientY-d.y,touch=e.pointerType==='touch';
      if(!d.moved && Math.hypot(dx,dy)<(touch ? 7 : 3)) return;
      d.x=e.clientX;
      d.y=e.clientY;
      d.moved=true;
      if(!d.view) return;
      if(touch) d.view.turnView(dx,dy,true);
      else this.motion(d.view,dx,dy,false);
    });
    canvas.addEventListener('pointerup',e=>{
      if(this.locked) {
        if(this.wanted && canLock() && e.button===0) tap(innerWidth/2,innerHeight/2);
        return;
      }
      const d=this.drag;
      if(!d || d.id!==e.pointerId) return;
      this.drag=undefined;
      const photo=this.isPhoto();
      if(d.moved || e.button!==0) return;
      if(!photo && (!d.view || d.view!==view())) return;
      if(tap(e.clientX,e.clientY) || photo || e.pointerType!=='mouse' || e.altKey || !canLock() || this.wanted) return;
      this.wanted=true;
      try {
        // Some browsers return void and signal failure only via pointerlockerror.
        canvas.requestPointerLock({unadjustedMovement:true})?.catch(error=>{
          if(error?.name!=='NotSupportedError' || !this.wanted || !canLock()) return failed();
          return canvas.requestPointerLock();
        }).catch(failed);
      } catch { failed(); }
    });
    const cancel=(e:PointerEvent)=>{ if(this.drag?.id===e.pointerId) this.drag=undefined; };
    canvas.addEventListener('lostpointercapture',cancel);
    canvas.addEventListener('pointercancel',cancel);
    canvas.addEventListener('wheel',e=>{
      const target=view();
      if(!target) return;
      e.preventDefault();
      const pixels=e.deltaY*(e.deltaMode===1 ? 16 : e.deltaMode===2 ? canvas.clientHeight : 1);
      target.zoomBy(MathUtils.clamp(pixels,-240,240)*.006);
    },{passive:false});
    window.addEventListener('blur',()=>this.release());
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden) this.release();});
  }

  private get locked() {return this.canvas.ownerDocument.pointerLockElement===this.canvas;}
  get active() {return this.wanted || this.locked;}

  release() {
    const id=this.drag?.id;
    this.drag=undefined;
    if(id!==undefined && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    this.clearMotion();
    this.wanted=false;
    if(this.locked) this.canvas.ownerDocument.exitPointerLock();
  }
}
