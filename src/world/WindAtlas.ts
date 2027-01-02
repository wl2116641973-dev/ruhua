import * as THREE from 'three';
import { vividDepth } from '../shaders/Vivid';

const {sin,cos,PI,abs}=Math;
const {smoothstep}=THREE.MathUtils;
const V=THREE.Vector3;
const blue=0x63bcff, ivory=0xffedb4, gold=0xffb845;

// Batch the ambient strokes separately from lights drawn after grading.
// The two endpoints live in the matrix columns. Extrude in eye space so
// a stroke can turn towards the camera without a twisting ribbon normal.
export class Ink {
  readonly mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 brush;
      varying vec4 pigment;
      void main(){
        vec4 a=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
        vec4 b=modelViewMatrix*vec4(instanceMatrix[0].xyz,1.);
        vec2 dir=b.xy-a.xy;
        vec2 v=length(dir)<.0001 ? vec2(1.,0.) : normalize(dir);
        float r=instanceMatrix[1].x;
        vec4 p=mix(a,b,uv.x);
        p.xy+=r*(position.x*v+position.y*vec2(-v.y,v.x));
        brush=position.xy;
        pigment=vec4(instanceColor,instanceMatrix[1].y*smoothstep(.28,1.8,-p.z));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      #ifdef LUMINOUS
        ${vividDepth}
      #endif
      varying vec2 brush;
      varying vec4 pigment;
      void main(){
        #ifdef LUMINOUS
          if(occluded()) discard;
        #endif
        float d=dot(brush,brush);
        float grain=.83+.17*cos(brush.y*23.+sin(brush.x*4.));
        gl_FragColor=vec4(pigment.rgb,pigment.a*grain*(exp(-3.8*d)+.63*exp(-21.*d))*(1.-smoothstep(.5,1.,d)));
        #include <colorspace_fragment>
      }`
  }),1500);
  private m=new THREE.Matrix4();
  private color=new THREE.Color();

  constructor(luminous=false){
    const m=this.mesh;
    if(luminous) {
      m.layers.set(2);
      m.material.depthTest=false;
      m.material.uniforms.uLandscape={value:null};
      m.material.defines={LUMINOUS:1};
      m.visible=false;
    }
    m.name='夜风与晨星 · 流彩';
    m.frustumCulled=false;
    m.count=0;
    m.setColorAt(0,this.color);
    m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  line(a:THREE.Vector3,b:THREE.Vector3,width:number,color:number,alpha:number) {
    const m=this.mesh;
    if(alpha<.003 || m.count>=m.instanceMatrix.count) return;
    const e=this.m.elements;
    e[0]=b.x;e[1]=b.y;e[2]=b.z;e[4]=width;e[5]=alpha;
    this.m.setPosition(a);
    m.setMatrixAt(m.count,this.m);
    m.setColorAt(m.count++,this.color.setHex(color));
  }
  private readonly tail=new V();
  private readonly head=new V();
  private curlTime=0;
  // Two rising, broken ribbons. Integrate the phase so changing lift never
  // teleports a stroke between turns of the helix.
  swirl(p:THREE.Vector3,lift:number,dt:number,tint:number) {
    if(lift<.01) return;
    const phase=this.curlTime=(this.curlTime+dt*(.29+.26*lift))%1;
    for(let arm=0;arm<2;arm++) for(let j=0;j<30;j++) {
      const t=(phase+j/30+arm*.07)%1;
      const angle=arm*PI+t*5.7,brush=sin(PI*t);
      const r=1.24+.52*t+.38*(1-lift)+.08*sin(angle*3);
      const a=this.tail,b=this.head;
      a.set(p.x+r*cos(angle),p.y-.43+3.55*t,p.z+r*sin(angle));
      b.set(p.x+r*cos(angle+.21),a.y+.13,p.z+r*sin(angle+.21));
      const weight=lift*brush*(.62+.38*cos(j*.91));
      this.line(a,b,.042+.049*weight,arm?tint:ivory,.68*weight);
    }
  }
  finish(){
    const m=this.mesh;
    m.visible=m.count>0;
    if(!m.visible) return;
    for(const attr of [m.instanceMatrix,m.instanceColor!]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,m.count*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
}

export class WindAtlas {
  readonly group=new THREE.Group();
  readonly ink=new Ink();
  readonly starlight=new Ink(true);
  private readonly lanes:THREE.Vector3[][]=[];
  private readonly a=new V();
  private readonly b=new V();
  private readonly c=new V();
  private readonly rings=Array.from({length:5},()=>({p:new V(),age:10,radius:0}));
  private ring=0;
  private readonly wake=Array.from({length:18},()=>new V());
  private flying=0;
  boost=0;
  lift=0;

  constructor() {
    this.group.add(this.ink.mesh,this.starlight.mesh);
  }
  // Invisible streamlines for the boost and its local wind flecks.
  current(path:THREE.Vector3[]) {
    this.lanes.push(path.filter((_,i)=>i%4===0));
  }

  sample(p:THREE.Vector3) {
    this.boost=0;
    const radius=3.6;
    for(const path of this.lanes){
      let best=radius*radius;
      for(let i=0;i<path.length;i++){
        const q=path[i];
        if(abs(q.z-p.z)>radius) continue;
        const d=p.distanceToSquared(q);
        if(d<best) best=d;
      }
      this.boost=Math.max(this.boost,1-smoothstep(Math.sqrt(best),radius*.39,radius));
    }
    this.lift=this.boost*.29;
  }
  pulse(p:THREE.Vector3,radius:number) {
    const r=this.rings[this.ring++%this.rings.length];
    r.p.copy(p);r.age=0;r.radius=radius;
  }
  // Rebuild instances, never geometry or materials.
  begin(dt:number,time:number,p:THREE.Vector3,wind:boolean,flying:boolean,speed:number) {
    this.starlight.mesh.count=this.ink.mesh.count=0;
    // Never join samples or draw the high-altitude origin, even when
    // viewed directly along a lane.
    if(wind && flying) for(const path of this.lanes) {
      for(let i=6;i<path.length;i++) {
        const a=path[i],d=a.distanceToSquared(p);
        if(d>18*18) continue;
        const phase=time*1.31+i*2.4;
        const glow=(1-smoothstep(d,25,324))*(.5+.5*sin(phase));
        this.a.copy(a);
        this.a.x+=.83*cos(phase*.73);
        this.a.y+=.54*sin(phase*.61);
        this.b.copy(this.a);
        this.b.y+=.051;
        this.b.x+=.092*cos(phase);
        this.ink.line(this.a,this.b,.069,i%3 ? blue : ivory,.57*glow);
      }
    }
    for(const ring of this.rings) {
      if(ring.age>=1) continue;
      const t=ring.age=Math.min(1,ring.age+dt/(ring.radius>10 ? 2.8 : 1.1));
      for(let i=0;i<=68;i++){
        const a=i*PI/34,r=ring.radius*t;
        this.b.set(ring.p.x+r*cos(a),ring.p.y+.23+t*.68,ring.p.z+r*sin(a));
        if(i) this.ink.line(this.a,this.b,.106+.019*r,gold,(1-t)*.84);
        this.a.copy(this.b);
      }
    }
    if(flying && speed>14.5){
      const n=Math.min(this.wake.length-1,this.flying++);
      for(let i=n;i>0;i--) this.wake[i].copy(this.wake[i-1]);
      this.wake[0].copy(p).y+=1.22;
      for(let i=1;i<=n;i++){
        const a=this.wake[i-1],b=this.wake[i];
        this.c.subVectors(a,b);this.c.y=0;this.c.normalize();
        for(const s of [-1,1]){
          this.a.set(s*this.c.z*.77,.14*sin(i*.7),-s*this.c.x*.77);
          this.b.copy(this.a).add(b);this.a.add(a);
          this.ink.line(this.a,this.b,.085,i%4 ? blue : ivory,(1-i/18)*smoothstep(speed,14.5,21));
        }
      }
    } else this.flying=0;
  }
}
