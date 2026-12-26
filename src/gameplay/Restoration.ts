import { type MissingStrokes, brushPoint, landings, strokeDuration } from '../art/MissingStrokes';
import { MathUtils, NormalBlending, Vector3 as V } from 'three';
import { pigments, type Pigments } from './Pigments';
import { Ink } from '../world/WindAtlas';

const {clamp,smoothstep,lerp}=MathUtils;
const flight=.245,paintSeconds=4.6;
export type BrushStroke={reach:number;load:number;throw:number;roll:number;side:number;height:number};

// The arm and every bristle share the reveal clock. Only the departure
// changes speed. On the canvas, follow the plate's original arc length.
export class Restoration {
  readonly ink=new Ink();
  readonly stroke:BrushStroke={reach:0,load:0,throw:0,roll:0,side:0,height:0};
  private readonly origins=landings.map(()=>new V());
  private readonly spark=new V();
  private readonly point=new V();
  private readonly a=new V();
  private readonly b=new V();
  constructor(private plate?:MissingStrokes,private palette:readonly {color:number}[]=pigments,
    readonly offset=0) {
    this.ink.mesh.position.x=offset;
    // Additive blending turns overlapping gold and cobalt strokes white.
    this.ink.mesh.material.blending=NormalBlending;
  }
  private elapsed=-1;
  private returned=false;
  get home() { return this.returned; }
  get progress() { return clamp(this.elapsed/paintSeconds,0,1); }
  // Start the intake of breath as the last pigment settles. The frame
  // stays closed for the full three strokes and their half-second hold.
  get passage() { return MathUtils.clamp((this.elapsed-4.35)/2.3,0,1); }
  get portal() { return MathUtils.smootherstep(this.elapsed,5.1,6.65); }
  get done() { return this.portal===1; }

  reset() {
    this.returned=false;
    this.elapsed=-1;
    this.ink.mesh.count=0;
    this.ink.mesh.visible=false;
    if(this.plate) this.plate.repair.value=0;
  }
  resumeReady() { this.returned=true; }
  resumeCompleted() {
    this.returned=true;
    this.elapsed=6.65;
    if(this.plate) this.plate.repair.value=1;
  }

  returnWith(paint:Pigments) {
    if(!paint.full || this.returned) return false;
    this.returned=true;
    return true;
  }
  begin(player:V) {
    if(!this.home || this.elapsed>=0) return false;
    for(const origin of this.origins) origin.set(player.x+.29-this.offset,player.y+1.31,player.z-.46);
    this.elapsed=0;
    return true;
  }
  update(dt:number,palm?:V) {
    if(this.elapsed<0 || this.done) return;
    this.elapsed+=dt;
    const ink=this.ink;
    ink.mesh.count=0;
    const stroke=this.stroke;
    stroke.reach=stroke.load=stroke.throw=stroke.roll=stroke.side=stroke.height=0;
    this.palette.forEach(({color},i)=>{
      const age=this.elapsed/paintSeconds-landings[i];
      const beat=(age+flight)*paintSeconds;
      const origin=this.origins[i];
      if(beat>=-.18 && beat<.62) {
        const target=this.plate ? this.plate.curves[i].getPointAt(0,this.point) : brushPoint(i,0,this.point);
        stroke.load=smoothstep(beat,-.18,-.026)*(1-smoothstep(beat,-.026,.125));
        stroke.throw=smoothstep(beat,-.019,.171)*(1-smoothstep(beat,.207,.59));
        stroke.roll=smoothstep(beat,.046,.193)*(1-smoothstep(beat,.239,.596));
        stroke.reach=smoothstep(beat,-.18,.103)*(1-smoothstep(beat,.308,.62));
        stroke.side=clamp((target.x-576)/436,-1,1);
        stroke.height=clamp((432-target.y)/348,-1,1);
        // The paint turns in the moving palm before flying independently.
        if(palm && beat<.18) {
          origin.copy(palm);
          origin.x-=this.offset;
          origin.y-=.098;
        }
      }
      if(age < -flight || age>strokeDuration+.105) return;
      const impact=smoothstep(age,-.017,0)*(1-smoothstep(age,0,.043));
      for(let j=0;j<96;j++) {
        const f=j/96,local=age-f*.105;
        const phase=clamp(1+local/flight,0,1);
        const t=.22*phase*phase+.78*smoothstep(phase,.18,1);
        const u=MathUtils.clamp(local/strokeDuration,0,1);
        const dot=this.plate ? this.plate.curves[i].getPointAt(u,this.point) : brushPoint(i,u,this.point);
        const x=4.75*(dot.x-576)/(1152-2*(this.plate?.crop??36)),y=2.76+3.8*(432-dot.y)/864;
        const arc=Math.sin(t*Math.PI),angle=phase*3.4+t*4.1+i*2.094;
        const coil=.107*Math.sin(Math.PI*phase)*(1-t);
        const p=this.a.set(
          lerp(origin.x,x,t)+arc*(.76*Math.cos(angle)+x*.41)+coil*Math.cos(angle),
          lerp(origin.y,y,t)+arc*(.89+.42*Math.sin(angle))+coil*Math.sin(angle),
          lerp(origin.z,.05,t)+arc*.38);
        const opacity=smoothstep(phase,0,.103)*(1-f)*(1-smoothstep(local,strokeDuration-.035,strokeDuration+.025));
        const width=1+.79*impact*(1-f)**4;
        if(j===0) {
          ink.line(p,p,.25*width,color,opacity*.77);
          if(age>=0 && age<.076) {
            const u=age/.076,spread=1-(1-u)**3;
            for(let n=0;n<13;n++) {
              const angle=n*2.4+i,r=(.146+.199*(n%4)/3)*spread;
              this.b.set(x+r*Math.cos(angle),y+r*Math.sin(angle)-.164*u*u,.081+.176*u);
              this.spark.copy(this.b).lerp(p,.186*(1-u));
              ink.line(this.spark,this.b,.044*(1-.62*u),n%3 ? color : 0xffefc4,.84*(1-u));
            }
          }
        } else ink.line(this.b,p,(.026+.078*(1-f))*(.59+.41*arc)*width,color,opacity*(.44+.55*arc));
        this.b.copy(p);
      }
    });
    ink.finish();
  }
}
