import * as THREE from 'three';

const capacity=6, lifetime=.68;

// One instance per toe-off. Two split brush hairs share the same sweep,
// followed by seven loose flecks. The third coordinate selects the strand.
function brush() {
  const geometry=new THREE.InstancedBufferGeometry();
  const vertices:number[]=[],indices:number[]=[];
  for(let strand=0;strand<9;strand++) {
    const segments=strand<2 ? 22 : 1;
    for(let i=0;i<=segments;i++) {
      const k=vertices.length/3;
      vertices.push(i/segments,-1,strand,i/segments,1,strand);
      if(i) indices.push(k-2,k,k+1,k-2,k+1,k-1);
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.instanceCount=0;
  return geometry;
}

function moonInk() {
  return new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    // The HDR pass reads inverse emissive coverage from destination alpha.
    blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor,
    vertexShader: `
      attribute vec4 origin, motion;
      varying vec2 q;
      varying vec3 ink;
      varying float opacity, fleck;
      void main(){
        float age=origin.w, power=motion.z, seed=abs(motion.w), strand=position.z;
        vec3 back=vec3(motion.x,0.,motion.y);
        vec3 outwards=sign(motion.w)*vec3(back.z,0.,-back.x);
        float u=position.x, v=position.y;
        float reach=.56+.44*power;
        float lift=.54+.25*seed;
        vec3 gold=vec3(1.86,1.14,.38), blue=vec3(.26,.62,1.26);
        vec4 eye;
        fleck=step(1.5,strand);
        if(fleck<.5){
          // Unroll sideways through the grass, then hook up into the air.
          // The heel of the stroke catches up with the tip as it evaporates.
          float t=clamp(age/(.42+.07*seed)-.052*strand,0.,1.);
          float head=1.-pow(1.-t,4.);
          float s=mix(.86*t*t,head,u);
          float arc=2.65*s;
          float width=.41+.21*seed+.15*t;
          vec3 lateral=outwards*(width+.073*strand);
          // A little forward momentum keeps the root close to the boot.
          float carry=.22+.76*power*head;
          vec3 depth=back*(.65+carry+.39*seed-.26*strand);
          vec3 p=origin.xyz+reach*(lateral*sin(arc*.92)+depth*s-back*carry);
          p.y+=.071+reach*(lift*(1.-cos(arc))*.54+.27*t+.062*strand*s);
          vec3 tangent=lateral*(2.438*cos(arc*.92))+depth;
          tangent.y=lift*1.431*sin(arc)+.062*strand;
          eye=modelViewMatrix*vec4(p,1.);
          vec3 d=mat3(modelViewMatrix)*tangent;
          vec2 projected=d.xy-eye.xy*(d.z/min(-.01,eye.z));
          vec2 across=vec2(-projected.y,projected.x);
          float radius=mix(.074,.039,strand)*reach*(1.-.41*t);
          // Fade and narrow a strand seen end-on before its edges fold over.
          float facing=length(across)/length(d);
          eye.xy+=v*radius*across/max(.34,length(across));
          q=vec2(u,v);
          float warm=(1.-strand)*(1.-smoothstep(.32,.98,t+.48*u));
          ink=mix(blue,gold,warm);
          opacity=smoothstep(.06,.42,facing)*(.28+.43*power)*(1.-.35*strand)*smoothstep(0.,.12,t)*(1.-smoothstep(.21,1.,t));
        }else{
          float a=fract(strand*.618+seed), b=fract(strand*.293+seed*.51);
          float t=clamp((age-.076*b)/(.37+.22*a),0.,1.);
          float drift=t*(2.-t);
          float angle=6.283*fract(strand*.427+seed)+3.7*t;
          vec3 p=origin.xyz+reach*(back*((.29+1.29*b)*drift-.14-.32*power*t)+outwards*
            (.08+(.23+.74*a)*drift+.14*sin(angle)));
          p.y+=.065+reach*(t*(.86+.79*fract(a+b))-.42*t*t+.074*sin(angle));
          eye=modelViewMatrix*vec4(p,1.);
          q=vec2(2.*u-1.,v);
          vec2 axis=vec2(cos(angle),sin(angle));
          float size=(.036+.044*b)*(.71+.29*power)*(1.-.39*t);
          eye.xy+=mat2(axis,vec2(-axis.y,axis.x))*(q*vec2(.77,1.24))*size;
          ink=mix(gold,blue,smoothstep(.52,.91,a+.25*t));
          opacity=(.46+.52*power)*smoothstep(0.,.16,t)*(1.-smoothstep(.29,1.,t))*(.84+.16*cos(angle*3.));
        }
        opacity*=smoothstep(1.,3.4,-eye.z);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 q;
      varying vec3 ink;
      varying float opacity, fleck;
      void main(){
        if(fleck>.5){
          float r=dot(q,q);
          float core=1.-smoothstep(.015,.15,r);
          gl_FragColor=vec4(ink*(.68+.96*core),opacity*(.75*core+.24*exp(-5.*r)));
        }else{
          float x=q.x, y=q.y+.065*sin(8.*x);
          float taper=4.*x*(1.-x);
          float edge=abs(y)/max(.04,taper);
          float bristle=.74+.19*sin(16.*y+3.*x)+.07*sin(32.*y-8.*x);
          float paint=(1.-smoothstep(.08,.56,edge))*bristle;
          float glow=.18*exp(-4.*edge*edge);
          gl_FragColor=vec4(ink*(.62+.65*paint),opacity*taper*(paint+glow));
        }
      }`,
  });
}

export class MeadowWake extends THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial> {
  // xyz + age in seconds, then backward x/z, run intensity and signed seed.
  private readonly origin=new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  private readonly motion=new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  private seed=0;

  constructor() {
    super(brush(),moonInk());
    this.name='草尖 · 流月';
    this.frustumCulled=this.visible=false;
    this.geometry.setAttribute('origin',this.origin.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('motion',this.motion.setUsage(THREE.DynamicDrawUsage));
  }

  lift(x:number,y:number,z:number,heading:number,side:number,speed:number) {
    const i=this.geometry.instanceCount;
    if(i===capacity) return;
    this.seed=(this.seed+.618034)%1;
    this.origin.setXYZW(i,x,y,z,0);
    this.motion.setXYZW(i,Math.sin(heading),Math.cos(heading),THREE.MathUtils.smoothstep(speed,1.3,7.6),side*this.seed);
    this.geometry.instanceCount++;
    this.motion.needsUpdate=true;
  }

  advance(dt:number) {
    let n=0;
    for(let i=0;i<this.geometry.instanceCount;i++) {
      const age=this.origin.getW(i)+dt;
      if(age>=lifetime) continue;
      if(n!==i) {
        this.origin.copyAt(n,this.origin,i);
        this.motion.copyAt(n,this.motion,i);
        this.motion.needsUpdate=true;
      }
      this.origin.setW(n++,age);
    }
    this.geometry.instanceCount=n;
    this.visible=n>0;
    if(this.visible) this.origin.needsUpdate=true;
  }

  reset() {
    this.geometry.instanceCount=0;
    this.visible=false;
  }
}
