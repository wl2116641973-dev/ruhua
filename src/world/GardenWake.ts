import { DataTexture, LinearFilter, MathUtils, RedFormat, type Vector3, Vector4 } from 'three';

// Half-metre samples with an 8 m margin around the playable garden. A
// single filtered lookup replaces a loop over the whole history per pixel.
const N=512,span=256,scale=N/span,centre=(N-1)/2;
// At full stride, retain every imprint until the last one has faded.
export const footSlots=89,castSlots=40;
const {smoothstep}=MathUtils;
const {max,min,ceil,floor,round}=Math;
const radius=(q:Vector4,age:number)=>
  q.w*(1-(.36-.13*smoothstep(q.w,2,3.5))*(1-smoothstep(age,0,.92)));
const fade=(age:number)=>1-smoothstep(age,2,7.5);
const weight=(d2:number)=>1-smoothstep(d2,.055,1);

export class GardenWake {
  readonly trail=Array.from({length:footSlots+castSlots},()=>new Vector4(0,0,-100,1));
  // A live tip follows the visitor at display rate. Its age stays zero,
  // so it colours the ground without reopening flowers on every frame.
  readonly tip=this.trail[footSlots-1];
  readonly current={value:new DataTexture(new Uint8Array(N*N),N,N,RedFormat)};
  readonly previous={value:new DataTexture(new Uint8Array(N*N),N,N,RedFormat)};
  readonly fraction={value:1};
  get map() { return this.current.value; }
  // Ink registers immediately. The second plane carries only the slower
  // opening of stems and crowns, taking the maximum over overlapping dabs.
  private readonly shoots=new Uint8Array(N*N);
  readonly growth=new DataTexture(this.shoots,N,N,RedFormat);
  private readonly marks=this.trail.slice();
  private readonly roots=new Map<Vector3,Vector4>();
  private empty=true;
  private flush=false;
  keep(p:Vector3,now:number,radius=4.7) {
    let mark=this.roots.get(p);
    if(!mark) {
      mark=new Vector4(p.x,p.z,now,radius);
      this.roots.set(p,mark);
      this.marks.push(mark);
    }
    // A relic on the boat follows its mooring as the hull rocks.
    mark.x=p.x;mark.y=p.z;
  }
  constructor() {
    for(const map of [this.map,this.previous.value]) {
      map.minFilter=map.magFilter=LinearFilter;
      map.needsUpdate=true;
    }
    this.growth.minFilter=this.growth.magFilter=LinearFilter;
    this.growth.needsUpdate=true;
  }
  // Exact root sample also works between an input event and the next draw.
  at(p:Vector3,now:number,growing=false) {
    let life=0;
    for(let i=0;i<this.marks.length;i++) {
      const q=this.marks[i],age=i<this.trail.length ? now-q.z : min(1,max(0,now-q.z));
      if(age<0 || age>=7.5) continue;
      const dx=p.x-q.x,dz=p.z-q.y,d2=dx*dx+dz*dz;
      if(d2>=q.w*q.w) continue;
      const r=radius(q,age);
      life=max(life,weight(d2/(r*r))*fade(age)*(growing?smoothstep(age,0,.73):1));
      if(life===1) break;
    }
    return life;
  }
  // Filter identically to the GPU for the visible tree batches, dust and
  // mist. These callers run after draw, unlike interaction hit testing.
  private sample(p:Vector3,d:Uint8Array) {
    const x=MathUtils.clamp(p.x*scale+centre,0,N-1.001);
    const y=MathUtils.clamp(p.z*scale+centre,0,N-1.001);
    const i=floor(y)*N+floor(x),fx=x-floor(x),fy=y-floor(y);
    return ((1-fy)*(d[i]*(1-fx)+d[i+1]*fx)+fy*(d[i+N]*(1-fx)+d[i+N+1]*fx))/255;
  }
  wetAt(p:Vector3) {
    return MathUtils.lerp(this.sample(p,this.previous.value.image.data as Uint8Array),this.sample(p,this.map.image.data as Uint8Array),this.fraction.value);
  }
  growthAt(p:Vector3) { return this.sample(p,this.shoots); }
  private lastDraw=-Infinity;
  private snapped=false;
  // Alternate the two wet maps so only one is uploaded per tick. The
  // previous frame stays resident through the 1/15 s crossfade.
  draw(now:number,force=false) {
    const interval=1/15,elapsed=now-this.lastDraw;
    const reset=force || elapsed<0 || elapsed>=2*interval;
    if(!reset && elapsed<interval-1e-7) {
      this.fraction.value=this.snapped ? 1 : Math.min(1,elapsed/interval);
      return;
    }
    this.snapped=reset;
    this.lastDraw=reset ? now : this.lastDraw+interval;
    this.fraction.value=reset ? 1 : MathUtils.clamp((now-this.lastDraw)/interval,0,1);
    if(!reset) {
      const prior=this.map;
      this.current.value=this.previous.value;
      this.previous.value=prior;
    }
    const data=this.map.image.data as Uint8Array;
    data.fill(0);
    this.shoots.fill(0);
    let empty=true;
    for(let i=0;i<this.marks.length;i++) {
      const q=this.marks[i],age=i<this.trail.length ? now-q.z : min(1,max(0,now-q.z));
      if(age<0 || age>=7.5) continue;
      empty=false;
      const x=q.x*scale+centre,z=q.y*scale+centre,r=radius(q,age)*scale;
      const opacity=255*fade(age),open=opacity*smoothstep(age,0,.73),inv=1/(r*r);
      const l=max(0,ceil(x-r)),right=min(N-1,floor(x+r)),bottom=min(N-1,floor(z+r));
      for(let j=max(0,ceil(z-r));j<=bottom;j++) {
        const dz=(j-z)*(j-z);
        for(let i=l;i<=right;i++) {
          const k=j*N+i;
          if(data[k]>=opacity && this.shoots[k]>=open) continue;
          const w=weight(((i-x)*(i-x)+dz)*inv);
          data[k]=max(data[k],round(opacity*w));
          this.shoots[k]=max(this.shoots[k],round(open*w));
        }
      }
    }
    // One extra quiet tick flushes the older half of the pair.
    if(!this.empty || !empty || this.flush) this.growth.needsUpdate=this.map.needsUpdate=true;
    this.flush=!this.empty && empty;
    this.empty=empty;
  }
}

// At film entry draw() removes transient marks once. The remaining
// islands stay alive beneath the rising global cure, in both cameras.
export const gardenGrowth=`
  uniform sampler2D shootMap;
  float growth(vec2 root) {
    if(cure>=1.) return 1.;
    return max(cure,texture2D(shootMap,.5+root/${span.toFixed(1)}).r);
  }`;
export const gardenLife=`
  uniform sampler2D wakeMap,priorWake;
  uniform float wakeFraction;
  uniform float cure,flight;
  float life(vec2 root) {
    if(cure>=1.) return 1.;
    vec2 uv=.5+root/${span.toFixed(1)};
    return max(cure,mix(texture2D(priorWake,uv).r,texture2D(wakeMap,uv).r,wakeFraction));
  }`;
