import * as THREE from 'three';
import { brookLevel } from './Vegetation';

const {sin,cos,abs,hypot}=Math;
const {smoothstep,clamp}=THREE.MathUtils;
const V=THREE.Vector3;
export type Bloom='iris'|'daisy'|'lavender'|'wheat';
type Kind=Bloom|'spark'|'droplet'|'glint'|'mote'|'firefly';
const ink:Record<Kind,number>={
  iris:0xab8aff,lavender:0xceafff,daisy:0xfff4cf,wheat:0xffbc4e,
  spark:0xffcf61,droplet:0x87deff,glint:0xffe3a1,mote:0xd4bd93,firefly:0xffcd63,
};
const pigments=Object.fromEntries(Object.entries(ink).map(([k,v])=>[k,new THREE.Color(v)])) as Record<Kind,THREE.Color>;
const cell=(x:number,z:number)=>Math.floor(x)+512*Math.floor(z);
const particle=()=>({origin:new V(),velocity:new V(),age:0,life:0,kind:'spark' as Kind,size:0,spin:0});

function layer(max:number,vertexShader:string,fragmentShader:string) {
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.CustomBlending,
    blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor,
    vertexShader,fragmentShader,
  }),max);
  mesh.count=0;
  mesh.visible=mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0,pigments.spark);
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

function finish(mesh:THREE.InstancedMesh) {
  mesh.visible=mesh.count>0;
  if(mesh.visible) mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=true;
}

// One brush atlas in shader space. Matrix columns carry scale, roll and
// cross-section, leaving the last column in world coordinates for depth.
function brushLayer() {
  return layer(160,`
    varying vec2 q;
    varying vec3 ink;
    varying vec2 fade;
    void main(){
      vec4 style=instanceMatrix[0];
      vec2 p=position.xy*style.xy;
      vec2 offset=mat2(style.z,style.w,-style.w,style.z)*p;
      vec4 eye=modelViewMatrix*instanceMatrix[3];
      // Loose petals cross the chase camera a moment after the runner.
      // Let them shrink and dissolve before they fill the foreground.
      fade=instanceMatrix[1].xy;
      float depth=mix(1.,smoothstep(.95,4.3,-eye.z),instanceMatrix[1].z);
      eye.xy+=offset*mix(.24,1.,depth);
      fade.x*=depth;
      q=position.xy;
      ink=instanceColor;
      gl_Position=projectionMatrix*eye;
    }`,`
    varying vec2 q;
    varying vec3 ink;
    varying vec2 fade;
    void main(){
      float r=dot(q,q);
      float star=exp(-6.*r)*.59+1.-smoothstep(.04,.13,r);
      float stroke=1.-smoothstep(.63,1.,r+.18*sin(8.*q.y)*q.x);
      float a=mix(stroke,star,fade.y);
      vec3 tint=ink*(.82+.25*q.x+.17*q.y+.19*cos(8.*q.x));
      gl_FragColor=vec4(mix(tint,ink*(1.1+2.2*star),fade.y),min(1.,a)*fade.x);
    }`);
}

function waterLayer() {
  return layer(10,`
    varying vec2 q;
    varying vec3 style;
    void main(){
      q=position.xy;
      style=instanceColor;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,`
    varying vec2 q;
    varying vec3 style;
    void main(){
      float t=style.x;
      float radius=t*(1.63-.72*t);
      float angle=atan(q.y,q.x);
      float d=length(q)+.007*sin(angle*7.+style.z)+.004*sin(angle*17.-t*4.);
      float bristle=.68+.23*sin(12.*angle+d*6.)+.09*cos(39.*angle+style.z);
      float edge=max(.009,fwidth(d));
      vec3 ring=abs(vec3(d-radius)+vec3(0.,.137,.263));
      vec3 a=1.-smoothstep(vec3(.006),vec3(.016+edge),ring);
      float light=dot(a,vec3(1.,.65,.41))*bristle;
      vec3 sky=mix(vec3(.27,.77,1.62),vec3(2.,1.54,.63),smoothstep(.73,.95,bristle));
      gl_FragColor=vec4(sky,light*style.y*smoothstep(.01,.09,d)*(1.-smoothstep(.22,1.,t)));
    }`);
}

// Reuse fixed pools for every step. Plants are indexed as the town is built,
// before the scenery LOD repacks the visible instance buffers.
export class WalkingEffects {
  readonly brushes=brushLayer();
  readonly rings=waterLayer();
  readonly bend=new V();
  private readonly patches=new Map<number,{x:number;y:number;z:number;kind:Bloom}[]>();
  private readonly pool=Array.from({length:160},particle);
  private readonly waves=Array.from({length:10},()=>({p:new V(),age:2,scale:1,angle:0}));
  private readonly matrix=new THREE.Matrix4();
  private readonly color=new THREE.Color();
  private cursor=0;
  private ring=0;
  private travel=0;
  private flash=0;
  private water=false;
  private flies=0;
  private dx=0;
  private dz=0;
  private foot=1;
  splash=0;

  constructor() {
    this.brushes.name='花雨 · 流萤与星屑';
    this.rings.name='映月溪 · 足下三重水纹';
  }

  readonly plant=(x:number,y:number,z:number,kind:Bloom)=>{
    const key=cell(x,z);
    let list=this.patches.get(key);
    if(!list) this.patches.set(key,list=[]);
    list.push({x,y,z,kind});
  };

  private closest(p:THREE.Vector3) {
    let distance=.94*.94,kind:Bloom|undefined;
    const k=cell(p.x,p.z);
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      const here=this.patches.get(k+i+512*j);
      if(!here) continue;
      for(let l=0;l<here.length;l++) {
        const s=here[l],d=(s.x-p.x)**2+(s.z-p.z)**2+2*(s.y-p.y)**2;
        if(d<distance) {distance=d;kind=s.kind;}
      }
    }
    return kind;
  }

  private emit(kind:Kind,x:number,y:number,z:number,vx:number,vy:number,vz:number,size:number,life:number) {
    const f=this.pool[this.cursor++%this.pool.length];
    f.origin.set(x,y,z);
    f.velocity.set(vx,vy,vz);
    f.life=life;
    f.age=0;
    f.kind=kind;
    f.size=size;
    f.spin=this.cursor*2.39996;
  }

  dust(p:THREE.Vector3,count:number,bright:boolean,fall=false) {
    for(let i=0;i<count;i++) {
      const a=2.4*i,r=fall ? .32+.39*(i*.371%1) : .22;
      const lift=sin(i*19.47),drift=cos(i*7.81);
      this.emit(bright ? 'spark' : 'mote',p.x+r*cos(a),p.y+(fall ? .24 : .41)+.21*lift,p.z+r*sin(a),
        .24*cos(a)+.13*lift,fall ? -.22-.85*abs(drift) : .41+.34*abs(sin(a)),.24*sin(a),
        bright ? .058+.041*abs(drift) : .025,1.16+(i%7)*.23);
    }
  }

  readonly starWave=new THREE.Vector3(0,0,20);

  starImpact(p:THREE.Vector3,water:boolean) {
    if(water) this.ripple(p,.9,false);
    else {
      this.starWave.set(p.x,p.z,0);
      this.dust(p,17,true);
    }
  }

  private ripple(p:THREE.Vector3,power:number,land:boolean) {
    const w=this.waves[this.ring++%this.waves.length];
    const x=p.x+this.foot*.12*this.dz,z=p.z-this.foot*.12*this.dx;
    w.p.set(x,brookLevel(x)+.014,z);
    w.scale=.82+.45*power+(land ? .56 : 0);
    w.angle=this.ring*2.4;
    w.age=0;
    this.splash=land ? 1 : .24+.38*power;
    const n=land ? 19 : 4+Math.round(5*power);
    for(let i=0;i<n;i++) {
      const a=i*2.4+w.angle,s=.45+.75*abs(sin(4*a));
      this.emit(i%4 ? 'droplet' : 'glint',x,w.p.y,z,s*cos(a),(.95+abs(cos(5*a)))*(land ? 1.73 : 1),
        s*sin(a),.024+.024*s,.47);
    }
  }

  private scatter(p:THREE.Vector3,kind:Bloom,power:number) {
    const n=Math.round(2+power*4);
    for(let i=0;i<n;i++) {
      const a=i*2.4+this.cursor*.56,x=cos(a),z=sin(a);
      this.emit(kind,p.x+.25*x,p.y+.39+.16*sin(3*a),p.z+.25*z,x*(.59+.47*power),
        .65+power*(.54+.56*abs(x)),z*(.59+.47*power),.031+.025*abs(z),1.02+.41*abs(x));
    }
    if(this.flies>0) return;
    this.flies=.89;
    for(let i=0;i<(power>.76 ? 3 : 2);i++) {
      const a=i*2.4+this.cursor;
      this.emit('firefly',p.x+.39*cos(a),p.y+.43,p.z+.39*sin(a),.4*cos(a),
        .52+.27*abs(cos(a)),.4*sin(a),.078,2.5+.35*i);
    }
  }

  step(dt:number,p:THREE.Vector3,previous:THREE.Vector3,speed:number,wet:boolean,ground:boolean,land:number) {
    this.splash=0;
    if(this.starWave.z<20) this.starWave.z+=dt*6;
    this.flies=Math.max(0,this.flies-dt);
    const dx=p.x-previous.x,dz=p.z-previous.z,d=hypot(dx,dz);
    const moving=ground && speed>.22 && d>0 && d<1.8;
    const power=clamp(speed/7.6,0,1);
    const turn=moving && this.flash>0 && power>.22 && this.dx*dx+this.dz*dz<.58*d;
    if(moving) {
      this.dx=dx/d;
      this.dz=dz/d;
      this.travel+=d;
    }
    this.flash=Math.max(0,this.flash-dt);
    if(ground && (land || (moving && (this.travel>=.67+.85*power || this.water!==wet || turn || !this.flash)))) {
      this.travel=0;
      this.foot=-this.foot;
      this.flash=.36;
      if(wet) this.ripple(p,power,land>0);
      else {
        const flower=this.closest(p);
        if(flower) this.scatter(p,flower,Math.max(power,land,turn ? .85 : 0));
      }
    }
    this.water=ground && wet;
    const k=1-Math.exp(-dt*8);
    this.bend.x+=k*((moving ? -this.dx*power*2.8 : 0)-this.bend.x);
    this.bend.y+=k*((moving ? -this.dz*power*2.8 : 0)-this.bend.y);
    this.bend.z=Math.max(this.bend.z*Math.exp(-dt*5),land);
    this.draw(dt);
  }

  private draw(dt:number) {
    const m=this.matrix,e=m.elements,b=this.brushes,r=this.rings;
    b.count=r.count=0;
    for(let i=0;i<this.waves.length;i++) {
      const w=this.waves[i];
      if(w.age>=1) continue;
      w.age=Math.min(1,w.age+dt*.85);
      const a=w.scale,slope=(brookLevel(w.p.x+a)-brookLevel(w.p.x-a))*.5;
      m.set(a,0,0,w.p.x, slope,0,1,w.p.y, 0,-a,0,w.p.z, 0,0,0,1);
      r.setMatrixAt(r.count,m);
      r.setColorAt(r.count++,this.color.setRGB(w.age,.83,w.angle));
    }
    m.identity();
    for(let i=0;i<this.pool.length;i++) {
      const f=this.pool[i];
      if(f.age>=f.life) continue;
      const a=f.age+=dt,t=a/f.life,phase=f.spin+a*5.6;
      const drop=f.kind==='droplet' || f.kind==='glint';
      const fly=f.kind==='firefly',star=fly || f.kind==='spark' || drop;
      const drag=drop ? a : a/(1+.48*a);
      const x=f.origin.x+f.velocity.x*drag+(drop ? 0 : .16*(sin(phase)-sin(f.spin)));
      const z=f.origin.z+f.velocity.z*drag+(drop ? 0 : .16*(cos(phase)-cos(f.spin)));
      const y=f.origin.y+f.velocity.y*a-(drop ? 5.8 : star || f.kind==='mote' ? 0 : 1.09)*a*a;
      if(drop && y<f.origin.y) { f.age=f.life;continue; }
      const roll=star ? 0 : phase+.48*sin(phase);
      const size=f.size*(fly ? 1+.31*sin(phase*1.78) : 1);
      e[0]=size*(star ? 1 : f.kind==='wheat' ? .27 : .27+.44*abs(sin(phase)));
      e[1]=size*(f.kind==='droplet' ? 1.54 : 1);
      e[2]=cos(roll);e[3]=sin(roll);
      e[4]=smoothstep(t,0,.08)*(1-smoothstep(t,.47,1));
      e[5]=+star;
      e[6]=+(fly || (!star && f.kind!=='mote'));
      m.setPosition(x,y,z);
      b.setMatrixAt(b.count,m);
      b.setColorAt(b.count++,pigments[f.kind]);
    }
    finish(r);
    finish(b);
  }
}
