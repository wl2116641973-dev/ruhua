import { ClueEchoes,type Site } from './ClueEchoes';
import type { MonetWorld } from './MonetWorld';
import type { StarryNightWorld } from './StarryNightWorld';
import * as T from 'three';

const isMonetWorld=(w:MonetWorld|StarryNightWorld):w is MonetWorld=>'dewTaken' in w;
const V=T.Vector3;
const {sin,cos,PI}=Math;
const vertexShader=`
  varying vec2 st;
  void main(){
    st=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

// The travelling pigment and the final image have a common simulation clock.
// Each stroke is a tapering bundle with an irregular, dry-brushed trailing edge.
function wash(fragmentShader:string,additive=true) {
  return new T.ShaderMaterial({
    vertexShader,fragmentShader:'varying vec2 st; uniform float age; uniform vec3 hue;\n'+fragmentShader,
    uniforms:{age:{value:0},hue:{value:new T.Color()}},
    blending:additive?T.AdditiveBlending:T.NormalBlending,
    transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true
  });
}
// Small tapered dabs, with a soft pigment halo. Per-instance colour is in
// scene-linear space and fades to zero before the instance is recycled.
export class Dabs {
  readonly mesh:T.InstancedMesh;
  private readonly matrix=new T.Matrix4();
  private readonly colour=new T.Color();
  constructor(count:number) {
    this.mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`
        varying vec2 p; varying vec3 light;
        void main(){
          vec4 q=modelViewMatrix*instanceMatrix[3];
          q.xy+=mat2(instanceMatrix)*position.xy;
          p=uv*2.-1.;light=instanceColor;
          gl_Position=projectionMatrix*q;
        }`,
      fragmentShader:`
        varying vec2 p; varying vec3 light;
        void main(){
          float d=dot(p,p);
          float grain=exp(-6.*d)+.75*exp(-28.*d);
          gl_FragColor=vec4(light,grain);
        }`
    }),count);
    this.mesh.frustumCulled=false;
    this.mesh.count=0;
    this.mesh.setColorAt(0,this.colour);
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
    this.mesh.renderOrder=6;
  }
  dab(x:number,y:number,z:number,w:number,h:number,a:number,c:number,power:number) {
    if(power<=0 || this.mesh.count>=this.mesh.instanceMatrix.count) return;
    const i=this.mesh.count++,m=this.matrix;
    m.set(w*cos(a),-h*sin(a),0,x,w*sin(a),h*cos(a),0,y,0,0,1,z,0,0,0,1);
    this.mesh.setMatrixAt(i,m);
    this.mesh.setColorAt(i,this.colour.setHex(c).multiplyScalar(power));
  }
  flush() {
    this.mesh.visible=!!this.mesh.count;
    if(this.mesh.visible) this.mesh.instanceMatrix.needsUpdate=this.mesh.instanceColor!.needsUpdate=true;
  }
}

// One strip of dry paint, in the scene's depth pass like the nearby motes.
// Lift it off the shoulder so the traveller never hides the entire trail
// when walking straight ahead. The front edge tapers into the light.
export class ClueStroke {
  private readonly brush=wash(`
    uniform float opacity;
    void main(){
      float u=st.x, v=2.*st.y-1.;
      float wave=.5+.5*cos(9.*u-4.3*age);
      float pressure=sin(3.141593*u);
      float edge=v+.09*sin(13.*u-age)+.033*sin(41.*u+.7*age);
      float grain=sin(91.*edge+5.*u)+.64*cos(39.*edge-8.*u)+.43*sin(67.*u+25.*edge);
      float ink=1.-smoothstep(.20,.64,abs(edge)/(.15+pressure)+.095*grain);
      float split=1.-smoothstep(.02,.12,abs(edge-.68*pressure));
      float streak=pow(wave,5.);
      vec3 pigment=mix(.27*hue,hue*(1.1+.29*grain),smoothstep(-.35,.07,edge));
      pigment+=vec3(1.,.94,.73)*streak*(.82+.48*grain);
      float a=pressure*(.42+.53*wave)*opacity;
      gl_FragColor=vec4(pigment,a*max(ink,split*.86));
    }`,false);
  readonly mesh=new T.Mesh(new T.PlaneGeometry(1,1,46,1),this.brush);
  private readonly point=new V();
  private readonly previous=new V();
  private readonly tangent=new V();
  private readonly normal=new V();
  constructor(garden:boolean) {
    this.brush.uniforms.hue.value.setHex(garden?0xabffdf:0xffce61);
    this.brush.uniforms.opacity={value:0};
    const positions=this.mesh.geometry.attributes.position;
    if(positions instanceof T.BufferAttribute) positions.setUsage(T.DynamicDrawUsage);
    this.mesh.name='寻踪 · 飞白';
    this.mesh.visible=this.mesh.frustumCulled=false;
    this.mesh.renderOrder=5;
  }
  draw(eye:T.Vector3,p:T.Vector3,to:T.Vector3,t:number,opacity:number) {
    const dx=to.x-p.x,dz=to.z-p.z,length=Math.hypot(dx,dz);
    this.mesh.visible=length>.7 && opacity>.01;
    if(!this.mesh.visible) return;
    const scale=Math.min(1,2.15/length),a=this.mesh.geometry.attributes.position;
    this.brush.uniforms.age.value=t;
    this.brush.uniforms.opacity.value=opacity;
    for(let j=0;j<=46;j++) {
      const u=j/46,w=sin(PI*u),spread=w*.054*sin(6.3*u-1.58*t);
      const q=this.point.lerpVectors(p,to,u*scale);
      q.y+=.36*(1-u*scale)+.12*w;
      q.x-=dz*spread/length;
      q.z+=dx*spread/length;
      if(!j) this.previous.copy(p);
      this.tangent.subVectors(q,this.previous);
      this.normal.subVectors(eye,q).cross(this.tangent).normalize().multiplyScalar(.108);
      this.previous.copy(q);
      const n=this.normal;
      a.setXYZ(j,q.x+n.x,q.y+n.y,q.z+n.z);
      a.setXYZ(j+47,q.x-n.x,q.y-n.y,q.z-n.z);
    }
    a.needsUpdate=true;
  }
}


export const duration=18.8;
const {degToRad,smootherstep:e,clamp,lerp}=T.MathUtils;
const {atan2,hypot,abs,max,min}=Math;
export const gateTime=.72;
const gate=2.35;
type World=MonetWorld|StarryNightWorld;

export function filmGate(aspect:number) {
  const height=min(.82,aspect/gate);
  return {height,width:height*gate/aspect};
}

const tau=PI*2;
const nearAngle=(a:number,ref:number)=>ref+atan2(sin(a-ref),cos(a-ref));
const forward=(a:number)=>new V(-sin(a),0,-cos(a));
const yawOf=(v:T.Vector3)=>atan2(-v.x,-v.z);
const up=new V(0,1,0);

// Quintic Hermite spans share *both* derivatives, in seconds. Sharpening
// a corner changes its two adjacent spans together. The endpoint jets
// vanish so even the stationary 1.5 s at the end belongs to the spline.
class Rail {
  private readonly v:T.Vector3[]=[];
  private readonly a:T.Vector3[]=[];
  constructor(private times:number[],readonly points:T.Vector3[]) {
    points.forEach((p,i)=>{
      const v=new V(),a=new V();
      if(i && i+1<points.length) {
        const l=times[i]-times[i-1],r=times[i+1]-times[i];
        const before=p.clone().sub(points[i-1]).divideScalar(l);
        const after=points[i+1].clone().sub(p).divideScalar(r);
        v.lerpVectors(before,after,l/(l+r));
        a.subVectors(after,before).multiplyScalar(2/(l+r));
      }
      this.v.push(v);this.a.push(a);
    });
  }
  tangent(i:number,v:T.Vector3,a=new V()) {this.v[i]=v;this.a[i]=a;}
  at(t:number,out=new V()) {
    const tt=this.times;
    let i=0;
    while(i<tt.length-2 && t>tt[i+1]) i++;
    const h=tt[i+1]-tt[i],u=clamp((t-tt[i])/h,0,1),s=1-u;
    return out.lerpVectors(this.points[i],this.points[i+1],e(u,0,1))
      .addScaledVector(this.v[i],h*u*s**3*(1+3*u))
      .addScaledVector(this.v[i+1],-h*s*u**3*(1+3*s))
      .addScaledVector(this.a[i],.5*h*h*u*u*s**3)
      .addScaledVector(this.a[i+1],.5*h*h*s*s*u**3);
  }
}

// Score the *camera* legs, including the setback behind each subject.
// A short route between props can still send the camera backwards, or
// require a hairpin on the way to the final view. Compare the 5! orders
// against gentle curves in unwrapped yaw and reject fast pans up front.
const setbacks=[0,23,31,27,31,25,0];
function itinerary(sites:Site[],first:number,yaw:number,garden:boolean) {
  const finish=garden?0:degToRad(1.6);
  const sweep=nearAngle(finish,yaw)-yaw;
  const end=new V(0,0,garden?22:62);
  const story=garden?[0,1,5,4,3,2]:[0,1,3,2,4,5];
  let cost=Infinity,order:number[]=[],pan:number[]=[],arrival=finish;
  const path=[first];
  type Curve={angles:number[];axes:T.Vector3[];offset:T.Vector3[];base:number;finish:number};
  const curves:Curve[]=[];
  // A small amount of steering at either end prevents the first or
  // last leg from having to absorb an entire change in direction.
  for(const turn of [sweep,sweep+tau,sweep-tau]) {
    if(abs(turn)>tau+2.28) continue;
    for(const lead of [-.53,0,.53]) for(const tail of [-.42,0,.42]) {
      for(let i=-3;i<=3;i++) for(let k=-2;k<=2;k++) {
        const angles=setbacks.map((_,j)=>{
          const f=j/6;
          return yaw+turn*f+lerp(lead,tail,f)+.7*i*sin(PI*f)+.45*k*sin(tau*f);
        });
        const rates=angles.slice(1).map((v,j)=>v-angles[j]);
        const peak=max(...rates.map(abs));
        // Allow up to a quarter turn per leg. Tighter limits sometimes
        // force a long reverse leg when starting at the north canal.
        if(peak>PI/2) continue;
        const change=rates.reduce((sum,v,j)=>sum+(v-(rates[j-1]??0))**2,0)
          +(rates[5]+tail)**2+4*tail**2+2*lead**2;
        const offset=angles.map((a,j)=>forward(a).multiplyScalar(-setbacks[j]));
        const axes=rates.map((v,j)=>forward(angles[j]+v*.5));
        curves.push({angles,axes,offset,base:12*change+3*abs(turn)+13*peak,finish:yaw+turn});
      }
    }
  }
  function visit(mask:number) {
    if(path.length<6) {
      for(const i of story) if(!(mask>>i&1)) {
        path.push(i);visit(mask|1<<i);path.pop();
      }
      return;
    }
    const points=path.map(i=>sites[i].point);
    points.push(end);
    for(const {axes,offset,angles,base,finish} of curves) {
      let score=base,tx=0,tz=0;
      for(let j=1;j<=6;j++) {
        const dx=points[j].x+offset[j].x-points[j-1].x-offset[j-1].x;
        const dz=points[j].z+offset[j].z-points[j-1].z-offset[j-1].z;
        const d=max(.01,hypot(dx,dz));
        const dot=(dx*axes[j-1].x+dz*axes[j-1].z)/d;
        score+=.35*d+.007*max(0,d-116)**2+13*(1-dot)+1220*max(0,.24-dot)**2;
        if(j>1) score+=26*(1-(dx*tx+dz*tz)/d)**2;
        if(score>=cost) break;
        tx=dx/d;tz=dz/d;
      }
      if(score<cost) {cost=score;order=path.slice();pan=angles;arrival=finish;}
    }
  }
  visit(1<<first);
  return {cost,order,pan,arrival};
}

const times=[0,1.12,1.78,2.96,4.18,5.4,6.62,7.84,9.24,10];
export const beats=[.54,2.52,3.74,4.96,6.18,7.40,8.56];
// Reparameterize the original rail, echoes, light sweep and score together.
// A positive, smooth periodic rate slows for each crest without a hard stop.
// Subtract the initial sine explicitly so the pickup still samples exactly 0.
export function shotTime(seconds:number) {
  const t=seconds/1.72,omega=tau/1.22,offset=-1.78*omega;
  return t-.34*(sin(omega*t+offset)-sin(offset))/omega;
}
const heights=[1.24,1,1.96,1.52,1.35,1.44];
function envelope(w:World,p:T.Vector3,pad:number,upTo=Infinity) {
  const {x,z}=p;
  return max(w.getWalkHeight(x,z,Infinity),w.getGroundHeight(x,z),w.solids.roofHeight(x,z,pad),
    w.leaves.crownTop(x,z,pad,upTo));
}

// Choose a launch column while still below the branches. Prefer a small
// sideways push past the visitor's shoulder. A clipped boom can be right
// against masonry, in which case retreat along the already clear boom.
function launch(w:World,eye:T.Vector3,p:T.Vector3,visitor:T.Vector3,pan:number) {
  const diff=eye.clone().sub(p).setY(0),distance=diff.length();
  const angle=distance<.8?pan:nearAngle(atan2(diff.x,diff.z),pan);
  const base=lerp(pan,angle,e(distance,.8,3.4));
  const r=clamp(.69*distance,3.22,4.88);
  const pivot=visitor.clone().addScaledVector(up,1.42);
  const sides:{cost:number;eye:T.Vector3}[]=[];
  const test=(q:T.Vector3)=>{
    const d=q.clone().sub(eye),len=d.length();
    const aim=nearAngle(yawOf(p.clone().sub(q)),pan);
    const lateral=abs((visitor.x-p.x)*cos(aim)-(visitor.z-p.z)*sin(aim));
    let cost=abs(aim-pan)*1.45+abs(hypot(q.x-p.x,q.z-p.z)-r)+len*.15+
      3.1*max(0,1-lateral)+8*max(0,abs(aim-pan)-.96);
    if(len && w.cameraDistance(eye,d.normalize(),len)<len-.04) cost+=100;
    if(!w.solids.sweepClear(eye,q,.095)) cost+=100;
    const probe=new V();
    for(let i=1;i<=12;i++) {
      probe.lerpVectors(eye,q,i/12);
      if(w.leaves.crownTop(probe.x,probe.z,.18,probe.y+.14)>probe.y-.18) {cost+=40;break;}
    }
    if(envelope(w,q,.45)>q.y-.22) cost+=160;
    const side=+(aim>pan);
    if(!sides[side] || cost<sides[side].cost) sides[side]={cost,eye:q};
  };
  for(const radius of [r,r*.72,1.52,.94]) for(const delta of [.25,-.25,0,.55,-.55,1,-1,1.6,-1.6,2.35,-2.35,PI]) {
    const q=p.clone().addScaledVector(forward(base+delta),-radius);
    q.y=max(w.getGroundHeight(q.x,q.z)+1.38,p.y+2.94,lerp(eye.y,p.y+2.7,.65));
    test(q);
  }
  for(const u of [0,.3,.6,.85,1]) test(eye.clone().lerp(pivot,u));
  sides.sort((a,b)=>a.cost-b.cost);
  return sides.filter(s=>s.cost<=sides[0].cost+1.6);
}

class Flight {
  readonly order:number[];
  private readonly track:Rail;
  private readonly look:Rail;
  private readonly angle=new V();
  constructor(w:World,sites:Site[],first:number,visitor:T.Vector3,private origin:T.PerspectiveCamera) {
    const garden=isMonetWorld(w);
    const rot=new T.Euler().setFromQuaternion(origin.quaternion,'YXZ');
    const p=sites[first].point,eye=origin.position;
    // The moving brush clears the parapet and ends over the deck.
    // Frame the whole stroke, from its stone rest to the painted rail.
    const brush=sites[first].id==='brush';
    const subject=brush?p.clone().lerp(new V(4,1.38,0),.47).addScaledVector(up,.84)
      :p.clone().addScaledVector(up,garden?(first===0?1.93:1.1):heights[first]);
    const candidates=launch(w,eye,p,visitor,rot.y).map(({cost,eye:column})=>{
      // Slide out from beneath the willow before climbing over the rail.
      // Preserve the low, collision-tested approach as an extra spline knot.
      const close=column.clone();
      if(brush) close.y=max(close.y,p.y+6.58);
      const aim=subject.clone().sub(close);
      const yaw=rot.y+clamp(nearAngle(yawOf(aim),rot.y)-rot.y,-1.16,1.16);
      const pitch=clamp(atan2(aim.y,hypot(aim.x,aim.z)),brush?-1.34:-.86,-.21);
      const route=itinerary(sites,first,yaw,garden);
      return {close,column,yaw,pitch,...route,score:route.cost+cost*14};
    });
    const {close,column,yaw,pitch,order,pan,arrival}=candidates.sort((a,b)=>a.score-b.score)[0];
    const entry=pan[0]-yaw;
    this.order=order;
    const end=garden?new V(0,5.18,16.7):new V(0,15.35,56);
    const landing=garden?new V(0,22,22):new V(0,32,62);
    const crane=close.clone().addScaledVector(up,8.2);
    const path=[eye.clone(),close,crane];
    // A spline in spherical coordinates keeps the focus vector away from
    // zero, even for a player facing directly away from the next site.
    const view=[new V(rot.y,rot.x,origin.fov),new V(yaw,pitch,52),
      new V(pan[0],-.88,61)];
    for(let j=1;j<=5;j++) {
      const current=sites[order[j]].point;
      const previous=sites[order[j-1]].point;
      const next=j===5?end:sites[order[j+1]].point;
      const range=[61,68,74,67,57][j-1];
      const tilt=atan2(range,setbacks[j]);
      const center=current.clone().multiplyScalar(.88).addScaledVector(previous,.06).addScaledVector(next,.06);
      const q=center.addScaledVector(forward(pan[j]),-setbacks[j]);
      q.y=current.y+range+7;
      path.push(q);
      view.push(new V(pan[j],-tilt,[65,62,64,63,59][j-1]));
    }
    path.push(landing,end);
    view.push(new V(pan[6],garden?-.78:-.34,garden?53:62),
      new V(arrival,degToRad(garden?-15.9:6.8),garden?48:61.5));
    // Fit the whole curve before exposing a frame. Lift supporting knots,
    // never clamp an individual frame to the ground (which creates a kink).
    const fit=()=>{
      const low=+(close.y-column.y>.5);
      const rail=low?new Rail([0,.69,...times.slice(1)],[path[0],column,...path.slice(1)])
        :new Rail(times,path);
      rail.tangent(1,new V(0,.94,0),new V(0,5,0));
      if(low) rail.tangent(2,new V(0,9,0),new V(0,-14,0));
      rail.tangent(2+low,new V(0,31,0),new V(0,67,0));
      rail.tangent(8+low,new V(0,garden?-37:-34,garden?-11:-12),new V(0,6,6));
      return rail;
    };
    let rail=fit();
    const sample=new V();
    for(let pass=0;pass<4;pass++) {
      const lift=path.map(()=>0);
      for(let i=2;i<9;i++) for(let j=0;j<180;j++) {
        const u=j/180;
        rail.at(lerp(times[i],times[i+1],u),sample);
        const need=envelope(w,sample,.76)+(i===8?1.1:5)-sample.y;
        if(need<=0) continue;
        const k=min(8,i+Math.round(u));
        lift[k]=max(lift[k],need*2.1);
      }
      if(!lift.some(Boolean)) break;
      lift.forEach((dy,i)=>path[i].y+=dy);
      rail=fit();
    }
    this.track=rail;
    // A steeper column beside a willow or gable needs a deeper tilt.
    // Match the rising thread instead of looking past it into empty land.
    const down=view[2].y=clamp(atan2(p.y+3.4-crane.y,hypot(close.x-p.x,close.z-p.z)),-1.36,-.88);
    const rate=(down-pitch)/.66;
    this.look=new Rail(times,view);
    this.look.tangent(1,new V((yaw-rot.y)*.55+.64*entry,rate*.94,0));
    this.look.tangent(2,new V(.75*entry+.36*(pan[1]-pan[0]),rate*.49,6));
    this.look.tangent(8,new V(.21*(pan[6]-pan[5])+.71*(arrival-pan[6]),garden?.58:.82,0));
    // Check the actual tangents too. At a bend, ease the optical axis
    // towards the direction of travel by adjusting its two shared knots,
    // without introducing per-frame steering or breaking continuity.
    const slew=view.map(v=>v.x);
    const axis=new V(),velocity=new V(),before=new V();
    for(let pass=0;pass<4;pass++) for(let i=2;i<8;i++) {
      for(let j=1;j<=18;j++) {
        const u=j/18,t=lerp(times[i],times[i+1],u);
        if(t>8.5) break;
        const d=rail.at(t+.002,velocity).sub(rail.at(t-.002,before)).setY(0);
        if(d.lengthSq()<.0004) continue;
        const pan=this.look.at(t,axis).x;
        const delta=nearAngle(yawOf(d),pan)-pan;
        const error=delta-clamp(delta,-1.49,1.49);
        if(!error) continue;
        const weight=e(u,0,1);
        for(const k of [i,i+1]) {
          const limit=k===2 || k===8?.22:.48;
          view[k].x=clamp(view[k].x+error*(k===i?1-weight:weight),slew[k]-limit,slew[k]+limit);
        }
      }
    }
  }
  // Between sites, curl the tip back into the field of view. The soft
  // limit is in metres at the bead's depth. It leaves the actual anchors
  // untouched and only bends the airborne thread, never the lens.
  guide(t:number,q:T.Vector3) {
    if(t<1.25 || t>9.9) return q;
    const eye=this.track.at(t),a=this.look.at(t,this.angle);
    const right=new V(cos(a.x),0,-sin(a.x));
    const direction=forward(a.x).multiplyScalar(cos(a.y)).setY(sin(a.y));
    const vertical=right.clone().cross(direction);
    const ray=q.clone().sub(eye);
    const z=max(1,ray.dot(direction)),w=e(t,1.25,1.75)*(1-e(t,9.3,9.9));
    const bend=(axis:T.Vector3,limit:number)=>{
      const d=ray.dot(axis),u=max(0,abs(d)/(limit*z)-.6);
      q.addScaledVector(axis,Math.sign(d)*w*limit*z*(.4*Math.tanh(2.5*u)-u));
    };
    bend(right,.68);bend(vertical,.285);
    return q;
  }
  frame(t:number,lens:T.PerspectiveCamera,aspect:number) {
    if(!t) {lens.copy(this.origin,false);return;}
    this.track.at(t,lens.position);
    const a=this.look.at(t,this.angle);
    lens.rotation.set(a.y,a.x,this.origin.rotation.z*(1-e(t,0,1.12)),'YXZ');
    lens.aspect=aspect;
    lens.fov=a.z;
    lens.zoom=lerp(this.origin.zoom,filmGate(aspect).height*gate*9/16,e(t,0,1.12));
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
  }
}

// No render target or second pass. On pickup the frame clock is still
// exactly zero, including when the previous RAF took a long time.
export class ClueResonance {
  readonly lens=new T.PerspectiveCamera();
  private readonly echoes:ClueEchoes;
  private flight?:Flight;
  private silk?:Rail;
  private first=0;
  private reduced=false;
  active=false;

  constructor(private readonly world:World,private sites:Site[],group:T.Group) {
    this.echoes=new ClueEchoes(world,new Dabs(768),group);
  }

  start(original:T.PerspectiveCamera,first:number,visitor:T.Vector3,reduced:boolean) {
    this.lens.copy(original,false);
    this.first=first;
    this.reduced=reduced;
    this.active=true;
    if(reduced) return;
    const flight=this.flight=new Flight(this.world,this.sites,first,visitor,original.clone(false));
    const o=this.sites[first];
    const points=flight.order.map((i,j)=>{
      const site=this.sites[i];
      return site.point.clone().addScaledVector(up,j?10:4.6);
    });
    points.unshift(o.point.clone().addScaledVector(up,o.height+.21),o.point.clone().addScaledVector(up,2.03));
    points.push(...(isMonetWorld(this.world) ? [new V(0,4,2),new V(-1,.87,6)] :
      [new V(0,22,-13),new V(15,34,-36)]));
    this.silk=new Rail(times,points);
    this.silk.tangent(1,new V(0,1.5,0));
    this.silk.tangent(2,new V(0,16,0),new V(0,39,0));
    for(let j=3;j<=7;j++) {
      const v=points[j+1].clone().sub(points[j-1]).multiplyScalar(.28);
      v.y=0;
      this.silk.tangent(j,v,new V(0,62,0));
    }
  }
  private readonly leader=(t:number)=>{
    const q=this.silk!.at(t);
    const f=sin(PI*e(t,0,1.85));
    q.x+=.68*f*sin(5*t);q.z+=.67*f*cos(5*t);
    return this.flight!.guide(t,q);
  };

  get flecks() {return this.echoes.flecks;}
  frame(t:number,aspect:number) {
    const {lens,flight,world,echoes}=this;
    if(isMonetWorld(world)) world.light.keepsake.value=t;
    else world.keepsake.value=t;
    if(!t) return lens;
    // Reduced motion retains the picked-up view with its live environment.
    if(flight) flight.frame(t,lens,aspect);
    else if(aspect!==lens.aspect) {lens.aspect=aspect;lens.updateProjectionMatrix();}
    if(flight) {
      echoes.begin(lens);
      for(let i=0;i<6;i++) echoes.echo(this.sites[flight.order[i]],t-beats[i],t,i===0,lens);
      echoes.thread(t,this.leader,lens);
      echoes.coda(this.sites,t);
      echoes.finish();
    }
    return lens;
  }
  resize(aspect:number,reduced=this.reduced) {
    const safe=Number.isFinite(aspect) && aspect>0 ? aspect : 1;
    this.reduced=reduced;
    const lens=this.lens;
    lens.aspect=safe;
    // Reduced motion keeps the visitor's original lens instead of the
    // fly-through gate. The held film frame uses the final gate zoom.
    if(!reduced) lens.zoom=filmGate(safe).height*gate*9/16;
    lens.updateProjectionMatrix();
  }
  reset() {
    if(!this.active) return;
    this.active=false;
    this.flight=this.silk=undefined;
    this.echoes.reset();
    if(isMonetWorld(this.world)) this.world.light.keepsake.value=-1;
    else this.world.keepsake.value=-1;
  }
}
