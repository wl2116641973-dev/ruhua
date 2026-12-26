import * as THREE from 'three';
import { fieldMask, brookLevel, brookZ, brookWidth, wheatMask } from './Vegetation';
import { worldEdge } from './SolidField';

const {sin,cos,PI,floor,min,max}=Math;
const {smoothstep}=THREE.MathUtils;
const interval=1/14;
const N=384, scale=N/(2*worldEdge), lifetime=10, capacity=144;
type Ground='grass'|'soil'|'water'|'tile'|'stone';
const colors=[
  [0xfbb155,0xa69bff,0xfff2be], // petals
  [0xf0b733,0xffdb73,0xf8b550], // ears of wheat
  [0x70b78d,0x9cd578,0xc1d48a], // woodland fronds
  [0x8ce6ec,0x62b6fd,0xc6fff7], // ripples
  [0xffce74,0xffeab5,0xfac375], // flecks of mica
  [0xffefcc,0xc7dcff,0xffbf84], // sparks over slate
  [0x9775ed,0xdeb8f8,0xa3b2ff], // lavender
];
function habitat(x:number,z:number,surface:Ground) {
  if(surface==='water') return 3;
  if(surface==='stone') return 4;
  if(surface==='tile') return 5;
  if(wheatMask(x,z)>.15) return 1;
  if(fieldMask(x,z)>.08 || z< -40) return 6;
  if(x< -21 || z< -10 || Math.abs(z-brookZ(x))<brookWidth(x)+1.6) return 2;
  return 0;
}

// Shared folded petals become paired grains, a fern's alternating leaflets,
// or lavender whorls. Water and stone use only the second strip of vertices.
function corollas() {
  const xyz:number[]=[],uv:number[]=[];
  const point=(a:number,r:number,h:number,part:number,light:number)=>{
    xyz.push(cos(a)*r,h,sin(a)*r);
    uv.push(part,light);
  };
  for(let j=0;j<10;j++) {
    const a=j*PI/5,tip=.122+.016*sin(j*3);
    for(const side of [-1,1]) {
      point(a,0,j,1,.68);
      point(a+side*.33,tip*.72,j,1,side<0 ? .83 : 1.1);
      point(a,tip,j,1,1.46);
    }
    point(a,0,.432,2,1.24);
    point(a,.039,.404,2,.81);
    point(a+PI/5,.039,.404,2,.6);
  }
  for(let j=0;j<3;j++) {
    const a=j*2.4,h=.09+j*.071;
    point(a,0,0,0,.44); point(a,.015,0,0,.51); point(a,0,.41,0,1);
    for(const s of [-1,1]) {
      point(a,0,h,0,.63);
      point(a+.49*s,.09,h+.079,0,s>0 ? .76 : 1.32);
      point(a,.15,h+.145,0,1.15);
    }
  }
  for(let j=0;j<24;j++) {
    const a=j*PI/12,b=a+PI/12;
    for(const [u,r] of [[a,.91],[a,1],[b,1],[b,1],[b,.91],[a,.91]])
      point(u,r,j,3,.78+.2*cos(u*3));
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const m=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
    uniforms:{uNow:{value:0}},
    vertexShader:`
      uniform float uNow;
      varying vec3 tint;
      varying float alpha;
      void main(){
        float age=uNow-instanceMatrix[0].x;
        float turn=instanceMatrix[0].y;
        float kind=instanceMatrix[0].w;
        float bloom=smoothstep(.21,1.1,age)*(1.-smoothstep(4.1,9.3,age));
        float rise=smoothstep(0.,.78,age)*(1.-smoothstep(5.,9.7,age));
        vec3 v=position;
        float r=length(v.xz),j=v.y;
        alpha=rise;
        tint=instanceColor*uv.y;
        bool other=kind>=3. && kind<=5.;
        if(other!=(uv.x>2.5) || age<0. || age>9.8) {
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        if(other){
          float t=clamp(age/(kind==3. ? 3.6 : 2.5),0.,1.);
          alpha=sin(3.14159*t)*.79;
          if(kind==3.) {
            v.xz*=.08+.49*t;
            v.y=.022+.008*cos(j*.6+age);
          } else {
            float a=turn+t*(kind==5. ? 2.4 : 1.);
            v.xz*=kind==5. ? .041 : .026;
            v.x+=.12*t*sin(a);
            v.y=.04+(kind==5. ? .85 : .34)*t+.07*cos(a)*v.z;
            v.y+=v.z*1.8;
            v.z*=.3;
            tint*=1.5;
          }
        } else {
          if(uv.x==1.){
            float h=r/.122;
            v.y=.399+r*mix(.96,.22,bloom);
            v.xz*=.21+.79*bloom;
            if(kind==2.){
              v.y=.092+.031*j+h*(.083-.042*bloom);
              v.xz=vec2((mod(j,2.)-.5)*r*2.62*(1.1-.068*j),v.z*.33)*bloom;
            } else if(kind==1. || kind==6.) {
              v.y=.256+.015*j+h*.062;
              v.xz*=kind==6. ? .35 : .25;
            }
          } else if(uv.x==2.){
            if(kind==0.) tint=vec3(1.3,.59,.062)*uv.y;
            else v.xz*=.47;
          } else {
            tint=uv.y*(kind==1. ? vec3(.48,.29,.034) : vec3(.045,.235,.107));
            if(kind==1.) v.xz*=.37;
          }
          v.xz+=v.y*v.y*vec2(.51*sin(turn+1.9*uNow),.5*cos(turn));
          v.x+=.34*(1.-bloom)*smoothstep(.1,.46,v.y);
          v.y*=1.-.69*(1.-bloom)*smoothstep(.11,.46,v.y);
          v*=rise;
        }
        v.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*v.xz;
        v*=instanceMatrix[0].z;
        gl_Position=projectionMatrix*viewMatrix*vec4(instanceMatrix[3].xyz+v,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float alpha;
      void main(){
        gl_FragColor=vec4(tint,alpha);
        #include <colorspace_fragment>
      }`,
  });
  const flowers=new THREE.InstancedMesh(g,m,capacity*3);
  flowers.frustumCulled=false;
  flowers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flowers.count=0;
  flowers.setColorAt(0,new THREE.Color());
  flowers.name='画师的脚印 · 十秒花期';
  return flowers;
}

// R is wetness, G is wetness × altitude. Reconstructing the height prevents
// a path on a bridge painting the stream below, or flight painting the ground.
export class LivingTrail {
  readonly flowers=corollas();
  // Ping-pong the two RG planes, keeping the previous one on the GPU.
  // Only the new wetness / weighted-altitude pair needs an upload.
  readonly current={value:new THREE.DataTexture(new Uint8Array(N*N*2),N,N,THREE.RGFormat)};
  readonly previous={value:new THREE.DataTexture(new Uint8Array(N*N*2),N,N,THREE.RGFormat)};
  get map() { return this.current.value; }
  readonly hand=new THREE.Vector4(0,0,0,0);
  readonly palette=new THREE.Vector3();
  readonly cure={value:0};
  // Interpolate two growth samples in the vertex shader between trail uploads.
  private readonly sap=new Uint8Array(N*N*2);
  readonly growth=new THREE.DataTexture(this.sap,N,N,THREE.RGFormat);
  readonly fraction={value:0};
  // Independent rings keep a long cast from evicting the walking trail.
  private readonly samples=new Float32Array(capacity*8).fill(-100);
  // Rooted islands never consume a footprint slot. The supplied positions
  // belong to this visit, so rebuilding the world also clears the islands.
  readonly roots:THREE.Vector3[]=[];
  private readonly lastStar=new THREE.Vector3(999,999,999);
  private starCursor=0;
  private starTime=-10;
  private lightTime=-10;
  readonly light=new THREE.Vector4(0,0,0,0);
  private readonly matrix=new THREE.Matrix4();
  private readonly color=new THREE.Color();
  private now=0;
  private untilSample=0;
  private cursor=0;
  private flower=0;
  private readonly prev=new THREE.Vector3(999,999,999);
  private count=0;
  constructor(private readonly groundHeight:(x:number,z:number)=>number) {
    for(const map of [this.map,this.previous.value]) {
      map.minFilter=map.magFilter=THREE.LinearFilter;
      map.needsUpdate=true;
    }
    this.growth.minFilter=this.growth.magFilter=THREE.LinearFilter;
    this.growth.needsUpdate=true;
  }

  bind(m:THREE.ShaderMaterial) {
    m.uniforms.uGrowth={value:this.growth};
    m.uniforms.uFraction=this.fraction;
  }

  // Match the filtered root sample used by the vegetation shader.
  lifeAt(p:THREE.Vector3) {
    if(this.cure.value===1) return 1;
    const x=THREE.MathUtils.clamp(p.x*scale+(N-1)/2,0,N-1.001);
    const z=THREE.MathUtils.clamp(p.z*scale+(N-1)/2,0,N-1.001);
    const i=2*(floor(x)+N*floor(z)),u=x-floor(x),v=z-floor(z);
    const s=this.sap,t=this.fraction.value;
    const sample=(k:number)=>s[k]+t*(s[k+1]-s[k]);
    const age=(1-v)*((1-u)*sample(i)+u*sample(i+2))+v*((1-u)*sample(i+2*N)+u*sample(i+2*N+2));
    return max(this.cure.value,smoothstep(age/255,.01,.93));
  }

  private bloom(p:THREE.Vector3,surface:Ground|boolean,previous:THREE.Vector3) {
    const kind=habitat(p.x,p.z,typeof surface==='boolean' ? surface ? 'soil' : 'stone' : surface);
    if(previous.distanceToSquared(p)>.29) {
      // At first contact there is no stride direction yet. Let the first
      // three blooms flank the landing instead of growing behind the cape.
      const landing=previous===this.prev && this.flower===0;
      const angle=landing ? 0 : Math.atan2(p.z-previous.z,p.x-previous.x)+PI/2;
      previous.copy(p);
      for(let j=0;j<3;j++) {
        const i=this.flower++,t=i*2.39996,r=(i%2 ? 1 : -1)*(.27+.91*(.5+.5*sin(7.57*i)));
        const offset=kind>=3 && kind<=5 ? r*.4 : landing ? [-.91,.94,-1.26][j] : r;
        const x=p.x+offset*cos(angle),z=p.z+offset*sin(angle);
        const y=kind===3 ? brookLevel(x)+.027 : kind===5 ? p.y : this.groundHeight(x,z);
        if(kind!==3 && Math.abs(p.y-y)>.53) continue;
        const k=i%this.flowers.instanceMatrix.count;
        this.matrix.setPosition(x,y-.016,z);
        const e=this.matrix.elements;
        e[0]=this.now+.11*j; e[1]=t; e[2]=(kind===1 ? 2.1 : 1.18)+.38*cos(i*1.75); e[3]=kind;
        this.flowers.setMatrixAt(k,this.matrix);
        this.flowers.setColorAt(k,this.color.setHex(colors[kind][i%3]));
        this.flowers.count=max(this.flowers.count,k+1);
      }
      this.flowers.instanceMatrix.needsUpdate=true;
      if(this.flowers.instanceColor) this.flowers.instanceColor.needsUpdate=true;
    }
  }

  paintStar(p:THREE.Vector3,surface:Ground,impact:boolean) {
    if(this.cure.value>=1) return;
    this.lightTime=this.now;
    this.light.set(p.x,p.y,p.z,1);
    if(!impact && this.now-this.starTime<.36 && this.lastStar.distanceToSquared(p)<.81) return;
    this.starTime=this.now;
    const slot=4*(capacity+this.starCursor++%capacity);
    this.samples.set([p.x,p.y,p.z,this.now],slot);
    this.bloom(p,surface,this.lastStar);
  }

  update(dt:number,p:THREE.Vector3,ground:boolean,surface:Ground|boolean,paint:number,completion:number,glideHeight?:number) {
    this.cure.value=completion;
    this.flowers.visible=completion<1;
    if(completion>=1) return;
    this.now+=dt;
    this.light.w=1-smoothstep(this.now-this.lightTime,.08,.56);
    this.flowers.material.uniforms.uNow.value=this.now;
    if(this.count!==paint) {this.count=paint;this.hand.w=1;}
    this.hand.set(p.x,p.y,p.z,max(0,this.hand.w-dt*.49));
    this.untilSample-=dt;
    if(this.untilSample>0) {
      this.fraction.value=1-this.untilSample/interval;
      return;
    }
    // Carry the unused fraction into the next interval. Resetting to zero
    // on a late frame used to lose time at 30, 60 and 120 Hz alike.
    const delta=interval*(1+floor(-this.untilSample/interval));
    this.untilSample+=delta;
    this.fraction.value=1-this.untilSample/interval;
    const a=this.samples,slot=(this.cursor++%capacity)*4;
    a[slot]=p.x; a[slot+1]=glideHeight??p.y; a[slot+2]=p.z; a[slot+3]=ground || glideHeight!==undefined ? this.now : -100;
    if(ground) this.bloom(p,surface,this.prev);
    const prior=this.current.value;
    this.current.value=this.previous.value;
    this.previous.value=prior;
    const data=this.map.image.data as Uint8Array;
    data.fill(0);
    for(let j=-4*this.roots.length;j<a.length;j+=4) {
      const root=j<0 ? this.roots[-j/4-1] : undefined;
      const age=root ? 1 : this.now-a[j+3];
      if(age>=lifetime) continue;
      const k=1-smoothstep(age,4,lifetime);
      const cx=N/2+(root?.x??a[j])*scale,cz=N/2+(root?.z??a[j+2])*scale;
      const r=(root ? 5.6 : 3.65+.22*paint+.5*smoothstep(age,0,.9))*scale*(.52+.48*k);
      const alt=((root?.y??a[j+1])+8)/64;
      for(let v=max(0,floor(cz-r));v<=min(N-1,cz+r);v++) for(let u=max(0,floor(cx-r));u<=min(N-1,cx+r);u++) {
        const d=((u+.5-cx)**2+(v+.5-cz)**2)/(r*r);
        const weight=floor(255*k*(1-smoothstep(d,.095,1))),index=(v*N+u)*2;
        if(weight>data[index]) {data[index]=weight;data[index+1]=weight*alt+.5;}
      }
    }
    const sap=this.sap,step=255*delta;
    for(let i=0;i<sap.length;i+=2) {
      const old=sap[i+1],wet=data[i];
      if(!wet && !old && !sap[i]) continue;
      sap[i]=old;
      sap[i+1]=Math.round(old+max(-step*.48,min(step*1.11,wet-old)));
    }
    this.growth.needsUpdate=this.map.needsUpdate=true;
  }
}

// Reuse the landscape depth, including roofs and trees. The mask stays fixed
// to the valley when the player turns around. No extra geometry pass.
export const trailGrade=/* glsl */`
  uniform sampler2D uTrailMap,uPriorTrail;
  uniform float uTrailFraction;
  uniform mat4 uUnproject;
  uniform vec4 uHand,uCast;
  uniform float uCure;
  uniform vec3 uFound;
  vec3 pigmentLife(vec3 rgb,vec2 uv,float weave) {
    if(uCure>=1.) return rgb;
    float depth=textureLod(uDepth,uv,0.).r;
    float wet=0.,rim=0.,pulse=0.,distanceToEye=460.;
    if(depth<1.) {
      vec4 v=uUnproject*vec4(uv*2.-1.,depth*2.-1.,1.);
      vec3 w=v.xyz/v.w;
      distanceToEye=1./v.w;
      vec3 offset=w-uHand.xyz;
      float gap=length(offset*vec3(1.,.83,1.));
      vec2 coord=.5+w.xz/${(worldEdge*2).toFixed(1)};
      vec2 mark=mix(texture2D(uPriorTrail,coord).rg,texture2D(uTrailMap,coord).rg,uTrailFraction);
      float height=mark.g*64./max(.001,mark.r)-8.;
      // Pigment climbs upwards into crowns, while retaining the hard
      // separation below a bridge or a high roof.
      float rise=w.y-height;
      float stain=mark.x*(1.-smoothstep(1.7,4.1,abs(rise)));
      float canopy=smoothstep(1.65,4.1,rise)*(1.-smoothstep(13.,23.,rise));
      stain+=.73*canopy*mark.x;
      float bleed=noise2(w.xz*vec2(1.4,2.7)+w.y*.6)-.5;
      float amount=max(stain,1.-smoothstep(1.9,4.65,gap));
      float lightGap=length((w-uCast.xyz)*vec3(1.,.83,1.));
      amount=max(amount,uCast.w*(1.-smoothstep(1.9,4.65,lightGap)));
      pulse=uHand.w*(1.-smoothstep(0.,1.1,abs(gap-7.*(1.-uHand.w))));
      amount=max(amount,pulse);
      wet=smoothstep(.035,.88,amount*(1.+.65*bleed+.13*weave));
      rim=4.*wet*(1.-wet);
    }
    float l=dot(rgb,vec3(.25,.64,.11));
    // Cool indigo underpainting across the valley and the sky. Let the
    // bright cores of the stars keep their gold above the dim currents.
    // The ground stays desiccated. Keep the darkest values at the
    // viewer's feet and let only the distant slopes gather blue air.
    float haze=smoothstep(36.,113.,distanceToEye);
    vec3 ash=vec3(.002,.003,.009)+l*vec3(.242,.271,.384)+rgb*vec3(.344,.392,.507);
    ash*=.79+.29*smoothstep(.012,.19,l);
    ash+=vec3(.006,.018,.044)*haze;
    // A faint warm stain remains in the dry timber and shuttered glass.
    ash+=vec3(.254,.111,.014)*max(0.,rgb.r-rgb.b);
    if(depth>=1.) {
      float lit=smoothstep(.18,.49,l);
      vec3 ultramarine=rgb*vec3(.72,.93,1.16)+vec3(.0,.006,.017);
      ash=mix(ash,ultramarine,.28+.27*lit);
      ash=mix(ash,rgb*vec3(1.07,.937,.71),.9*smoothstep(.009,.16,rgb.r-rgb.b));
    }
    vec3 live=max(vec3(0.),rgb*1.46-l*.218);
    vec3 dye=vec3(.035,.128,.21)+uFound.x*vec3(.013,.13,.31)
      +uFound.y*vec3(.27,.142,.013)+uFound.z*vec3(.19,.17,.13);
    live+=dye*(.067+.09*weave);
    vec3 result=mix(ash,live,wet)+dye*(rim*.27+pulse*.76);
    if(depth>=1.) result*=smoothstep(.0005,.013,l);
    return mix(result,rgb,uCure);
  }
`;
