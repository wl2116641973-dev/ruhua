import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { ProceduralAudio } from '../audio/ProceduralAudio';
import type { JourneyTelemetry } from '../types/manifest';
import type { StarryNightWorld } from '../world/StarryNightWorld';

const V=Vector3, {clamp,smoothstep}=MathUtils;
const honey=0xffc358,white=0xfff7cd;
type State='home'|'aim'|'flight'|'rest'|'return';
const gravity=15;

export class BorrowedStar {
  state:State='home';
  readonly position=new V();
  private readonly hand=new V();
  private readonly velocity=new V();
  private readonly previous=new V();
  private readonly point=new V();
  private readonly side=new V();
  private readonly trail=Array.from({length:17},()=>new V());
  private trailSize=0;
  private age=0;
  private skips=0;
  private journey=0;
  private charged=false;
  get charge() {return this.state==='aim' ? clamp(this.age/.95,0,1) : 0;}
  get away() {return this.state==='flight' || this.state==='rest';}

  constructor(private world:StarryNightWorld,private audio:ProceduralAudio,
    private telemetry:JourneyTelemetry,private palm?:(out:Vector3)=>Vector3,private changed?:()=>void) {}

  reset() {
    this.state='home';
    this.trailSize=this.age=0;
  }

  press(camera:PerspectiveCamera,player:Vector3) {
    if(this.away) {this.recall();return;}
    if(this.state!=='home') return;
    this.state='aim';
    this.age=this.skips=this.trailSize=0;
    this.charged=false;
    this.aim(camera,player);
    this.audio.playStardustChime(1);
  }
  cancel() {if(this.state==='aim') this.reset();}
  release(camera:PerspectiveCamera,player:Vector3) {
    if(this.state!=='aim') return;
    this.aim(camera,player);
    this.state='flight';
    this.age=0;
    this.telemetry.starThrows++;
    this.changed?.();
    this.audio.playBrushStroke(1.4);
  }
  private aim(camera:PerspectiveCamera,player:Vector3) {
    this.hand.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(.66).add(player);
    this.hand.y+=1.53;
    if(this.state!=='aim') return;
    // Retain the camera-right resting light on a quick tap. As the arm
    // opens, attach both the preview and the launch to the cupped palm.
    if(this.palm) this.hand.lerp(this.palm(this.point),smoothstep(this.age,.065,.42));
    this.position.copy(this.hand);
    camera.getWorldDirection(this.velocity).multiplyScalar(8+this.charge*17);
    this.velocity.y+=2.15+this.charge*2;
  }
  private recall() {
    if(this.state==='rest') this.trailSize=0;
    this.previous.copy(this.position);
    this.side.subVectors(this.hand,this.position);
    const length=this.side.length();
    this.journey=clamp(length/34,.36,1.14);
    this.side.set(-this.side.z,0,this.side.x).normalize().multiplyScalar(Math.min(3,length*.21));
    this.side.y=Math.min(5,.72+.19*length);
    this.state='return';
    this.age=0;
    this.audio.playStardustChime(4);
  }
  private preview() {
    const ink=this.world.atlas.ink;
    this.previous.copy(this.position);
    for(let i=1;i<=44;i++){
      const t=i*.064;
      const p=this.point.copy(this.position).addScaledVector(this.velocity,t);
      p.y-=gravity*t*t*.5;
      const hit=this.world.starContact(this.previous,p,false);
      ink.line(p,p,hit ? .32 : .075+.07*t,hit ? honey : white,hit ? 1.4 : .83);
      if(hit) break;
      this.previous.copy(p);
    }
  }
  private fly(dt:number) {
    const p=this.position,v=this.velocity;
    const n=Math.max(1,Math.ceil(dt*90)),h=dt/n;
    for(let i=0;i<n;i++){
      this.previous.copy(p);
      p.addScaledVector(v,h);
      p.y-=gravity*h*h*.5;
      v.y-=gravity*h;
      const hit=this.world.starContact(this.previous,p,true);
      if(!hit) { this.world.paintStar(p); continue; }
      this.changed?.();
      const water=hit==='water';
      if(!water && hit!=='cat') p.copy(this.previous);
      this.world.atlas.pulse(p,hit==='meadow' ? 8 : 2.1);
      this.world.paintStar(p,true);
      this.world.starImpact(p,water);
      if(water) {
        this.telemetry.starSkips++;
        this.audio.playSplash(.52);
        this.audio.playStardustChime(2+this.skips*2);
        if(++this.skips<=4 && Math.hypot(v.x,v.z)>3.1) {
          p.y+=.085;
          v.multiplyScalar(.83);
          v.y=2.26-.25*this.skips;
          continue;
        }
      } else if(hit==='cat') {
        this.telemetry.catCaughtStar=true;
        this.audio.playCatBell();
        this.audio.playCatPurr();
        this.recall();
        return;
      } else if(hit==='bell' && this.world.chimeWave()) {
        this.telemetry.starBell=true;
        this.audio.playBellChime(this.world.getEventState().vortexRestored);
      } else if(hit==='lamp') {
        this.telemetry.lampChains++;
        this.audio.playWindowLight();
      } else if(hit==='meadow') {
        this.telemetry.starMeadow=true;
        this.audio.playCypressBreath();
      } else this.audio.playStardustChime(hit==='window' ? 7 : 3);
      this.state='rest';
      this.age=0;
      break;
    }
    if(this.state==='flight' && (this.age>4 || p.distanceToSquared(this.hand)>65*65)) this.recall();
  }
  update(dt:number,time:number,camera:PerspectiveCamera,player:Vector3) {
    this.age+=dt;
    this.aim(camera,player);
    const p=this.position,ink=this.world.atlas.starlight;
    if(this.state==='home') {
      p.copy(this.hand).y+=.06*Math.sin(time*2.6);
      ink.line(p,p,.17,honey,.67);
      return;
    }
    if(this.state==='aim') {
      if(this.charge===1 && !this.charged) {this.charged=true;this.audio.playStardustChime(6);}
      this.preview();
    } else if(this.state==='flight') this.fly(dt);
    else if(this.state==='return') {
      const t=smoothstep(this.age,0,this.journey);
      p.lerpVectors(this.previous,this.hand,t).addScaledVector(this.side,Math.sin(Math.PI*t));
      if(t===1) {this.reset();this.audio.playStardustChime(8);}
      this.world.paintStar(p);
    } else {
      this.world.paintStar(p);
      if(this.age>4.2) this.recall();
    }
    const n=Math.min(this.trail.length-1,this.trailSize++);
    for(let i=n;i>0;i--) this.trail[i].copy(this.trail[i-1]);
    this.trail[0].copy(p);
    if(this.state==='flight' || this.state==='return') {
      for(let i=1;i<=n;i++) ink.line(this.trail[i-1],this.trail[i],.137*(1-i/18),i%4 ? honey : white,.82*(1-i/18));
    }
    // Keep the fingers readable beneath the halo at full charge.
    const size=(this.state==='aim' ? .115+.083*this.charge : .17)+.012*Math.sin(time*7);
    ink.line(p,p,size*4.3,honey,.44);
    ink.line(p,p,size*1.56,white,1.64);
    for(let i=0;i<8;i++){
      const a=i*2.4+time*3;
      this.point.set(Math.cos(a),Math.sin(a+i),Math.sin(a)).multiplyScalar(size*1.36).add(p);
      ink.line(this.point,this.point,.051,honey,1);
    }
  }
}
