import * as THREE from 'three';

const {sin,cos}=Math;

// A tapered body, forked tail and two independently hinged flight feathers.
// Each instance's red channel is wing phase, green is its fading silhouette.
function silhouette() {
  const positions:number[]=[],colors:number[]=[];
  const wing=(s:number)=>{
    const p=[
      [0,.038,.228],[.063*s,0,-.04],[0,.032,-.28],[.107*s,0,-.35],
      [.26*s,.035,-.026],[.51*s,.057,-.19],[.39*s,.051,-.235],
      [.19*s,0,-.14],[.04*s,0,.083],[0,-.054,.07],[0,.043,.16],
    ];
    for(const index of [0,1,10,10,1,2,2,1,3,8,4,1,1,4,7,7,4,6,4,5,6,0,9,1,9,2,1]) {
      positions.push(...p[index]);
      const gold=index===5 || index===0 || index===4;
      if(gold) colors.push(1.7,1.03,.31);
      else if(index===7 || index===6 || index===10) colors.push(.21,.42,.91);
      else colors.push(.018,.052,.19);
    }
  };
  wing(1);wing(-1);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return g;
}

export class StarFlock {
  readonly mesh=new THREE.InstancedMesh(silhouette(),new THREE.ShaderMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec4 pigment;
      void main(){
        vec3 p=position;
        float phase=instanceColor.r;
        float elbow=max(0.,abs(p.x)-.065);
        float angle=sin(phase)*1.02+.24;
        float tip=max(0.,abs(p.x)-.26);
        p.x+=sign(p.x)*(elbow*(cos(angle)-1.)-.22*tip*abs(cos(phase)));
        p.y+=elbow*sin(angle)-tip*.79*cos(phase);
        pigment=vec4(color*(.94+.24*cos(phase)),instanceColor.g);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec4 pigment;
      void main(){gl_FragColor=pigment;}
    `,
  }),15);
  private readonly birds=Array.from({length:15},()=>({p:new THREE.Vector3(),age:10,seed:0}));
  private readonly dummy=new THREE.Object3D();
  private readonly color=new THREE.Color();
  private cursor=0;

  constructor() {
    this.mesh.name='蓝金星雀';
    this.mesh.visible=this.mesh.frustumCulled=false;
    this.mesh.count=0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0,this.color);
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }

  lift(x:number,y:number,z:number,c:number,s:number,count:number) {
    for(let i=0;i<count;i++) {
      const bird=this.birds[this.cursor++%this.birds.length];
      const offset=(i-(count-1)*.5)*.62;
      bird.p.set(x+offset*c,y+.23,z-offset*s);
      bird.seed=this.cursor*2.4;
      bird.age=-i*.083;
    }
  }

  update(dt:number) {
    const m=this.mesh,o=this.dummy;
    m.count=0;
    for(let i=0;i<this.birds.length;i++) {
      const b=this.birds[i];
      if(b.age>=6.7) continue;
      const t=b.age+=dt;
      if(t<0) continue;
      const speed=.82+.17*sin(b.seed),a=b.seed+t*speed,r=2.93+t*.51;
      o.position.set(b.p.x+r*sin(a)-2.93*sin(b.seed),b.p.y+t*2.33+.28*sin(t*3+b.seed),
        b.p.z+r*cos(a)-2.93*cos(b.seed)-t*1.12);
      o.rotation.set(-.49,Math.atan2(.51*sin(a)+speed*r*cos(a),.51*cos(a)-speed*r*sin(a)-1.12),
        .29+.19*sin(a),'YXZ');
      o.scale.setScalar(.71+.13*cos(b.seed));
      o.updateMatrix();
      m.setMatrixAt(m.count,o.matrix);
      m.setColorAt(m.count++,this.color.setRGB(24*t+2.8*sin(t*2)+b.seed,1-THREE.MathUtils.smoothstep(t,4.1,6.7),0));
    }
    m.visible=m.count>0;
    if(m.visible) m.instanceMatrix.needsUpdate=m.instanceColor!.needsUpdate=true;
  }
}
