import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const {smoothstep}=T.MathUtils;
const {sin,cos,abs}=Math;

// Mint's kitten is a single continuous mesh. Blend the joints in bind space
// so UV seams move together and the original markings follow each limb.
export class Kitten {
  private mesh?:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  private rest!:Float32Array;
  private weights!:Float32Array;
  private closed=false;
  private posedOnce=false;
  private lastPoseTime=-Infinity;
  private blink={value:0};
  readonly contacts=Array.from({length:4},()=>new T.Vector3());
  private feet=Array.from({length:4},()=>new T.Vector2());
  constructor(private root:T.Group,private head:T.Group,private ground:(x:number,z:number)=>number) {}

  async load() {
    if(typeof document==='undefined') return;
    const {scene}=await new GLTFLoader().loadAsync('./models/kitten.glb');
    const source=scene.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    const {geometry:g,material}=source;
    const map=material.map!;
    // GLTFLoader can share an ImageBitmap across the metallic/roughness maps.
    const textures=new Set(Object.values(material).filter(v=>v instanceof T.Texture));
    const images=new Set([...textures].map(t=>t.image));
    for(const t of textures) if(this.closed || t!==map) t.dispose();
    for(const image of images) if(this.closed || image!==map.image) image.close?.();
    material.dispose();
    if(this.closed){g.dispose();return;}
    const pos=g.getAttribute('position');
    const rest=this.rest=new Float32Array(pos.array);
    const weights=this.weights=new Float32Array(rest.length);
    for(let i=0;i<rest.length;i+=3) {
      const y=rest[i+1],z=rest[i+2];
      weights[i]=smoothstep(y+.64*(z-.48),-.068,.31);
      weights[i+1]=smoothstep(-z+.39*y,.49,.73);
      weights[i+2]=1-smoothstep(y,-.68,-.15);
    }
    g.setAttribute('bindPoint',new T.BufferAttribute(rest,3));
    g.boundingSphere=new T.Sphere(new T.Vector3(0,.46,0),1.15);
    (pos as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
    const coat=new T.ShaderMaterial({
      uniforms:{fur:{value:map},blink:this.blink},
      vertexShader:`
        attribute vec3 bindPoint;
        varying vec2 st;
        varying vec3 bindPos,view;
        void main(){
          st=uv; bindPos=bindPoint;
          view=(modelViewMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*vec4(view,1.);
        }`,
      fragmentShader:`
        uniform sampler2D fur;
        uniform float blink;
        varying vec2 st;
        varying vec3 bindPos,view;
        void main(){
          vec3 c=texture2D(fur,st).rgb;
          float l=dot(c,vec3(.3,.59,.11));
          float white=smoothstep(.48,.88,l);
          vec3 ginger=vec3(1.98,.83,.37);
          vec3 paint=mix(c,l*mix(ginger,vec3(1.14,1.,.86),white),.8);
          vec2 eye=vec2(abs(bindPos.x)-.108,bindPos.y-.435);
          float lid=1.-smoothstep(.88,1.22,length(eye/vec2(.084,.079)));
          float lash=1.-smoothstep(.003,.011,abs(eye.y-.33*eye.x+.01-3.*eye.x*eye.x));
          paint=mix(paint,mix(vec3(.47,.218,.087),vec3(.042,.016,.019),lash),
                    blink*lid*smoothstep(.722,.78,bindPos.z));
          vec3 n=normalize(cross(dFdx(view),dFdy(view)));
          float edge=pow(1.-max(0.,dot(n,normalize(-view))),3.);
          float key=dot(n,normalize(vec3(-.48,.81,.52)));
          paint*=mix(vec3(.5,.58,.79),vec3(1.23,1.14,1.),smoothstep(-.63,.78,key));
          gl_FragColor=vec4(paint+edge*vec3(.17,.24,.38),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh=new T.Mesh(g,coat);
    this.mesh.name='月下橘猫';
    this.root.add(this.mesh);
    this.pose(0,0,0,0,0,0,0);
  }

  pose(time:number,awake:number,stretch:number,pace:number,foot:number,blink:number,joy:number,air=0,distSq=0,interacting=false) {
    if(!this.mesh) return;
    this.blink.value=1-blink;
    if(!interacting && this.posedOnce) {
      if(distSq>34*34) return;
      if(distSq>18*18 && Math.abs(time-this.lastPoseTime)<1/15) return;
    }
    this.posedOnce=true;
    this.lastPoseTime=time;
    const sleep=1-awake, bounce=.028*abs(sin(foot))*pace;
    const rest=this.rest,w=this.weights,pos=this.mesh.geometry.getAttribute('position') as T.BufferAttribute;
    const out=pos.array as Float32Array;
    const root=this.root.position,sy=sin(this.root.rotation.y),cy=cos(this.root.rotation.y);

    const sway=(.25*awake+.18*pace)*sin(time*2.65)+.18*joy*sin(6*time);
    const breath=.009*sin(time*2.26);
    this.head.updateMatrix();
    const hm=this.head.matrix.elements;
    const m0=hm[0],m1=hm[1],m2=hm[2],m4=hm[4],m5=hm[5],m6=hm[6],m8=hm[8],m9=hm[9],m10=hm[10],m12=hm[12],m13=hm[13],m14=hm[14];
    for(let j=0;j<4;j++){
      const phase=foot+(j===0 || j===3 ? Math.PI : 0)+.27*(j%2);
      this.feet[j].set(-cos(phase)*.133*pace+(j%2 ? .24 : -.04)*stretch+.088*sleep,
        Math.max(0,sin(phase))*.092*pace+(j%2 ? .31*air : 0));
      const x=(j<2 ? -.104 : .104)*(1+.09*sleep),z=(j%2 ? .215 : -.245)+this.feet[j].x;
      const wx=root.x+cy*x+sy*z,wz=root.z+cy*z-sy*x;
      this.contacts[j].set(wx,this.ground(wx,wz)+air+this.feet[j].y,wz);
    }
    const rx=root.x,ry=root.y,rz=root.z;
    const scaleX=.552*(1+.09*sleep);
    const bodyBase=bounce+breath-.247*sleep;
    const tailSway=sway+.19*sleep;
    const tailZ=.038*sleep;
    const tailYBase=-.11*sleep+.06*joy;
    const tailClock=time*2.4;
    for(let i=0;i<rest.length;i+=3){
      const x=rest[i],y=rest[i+1],z=rest[i+2];
      const head=w[i],tail=w[i+1],leg=w[i+2];
      const footPose=this.feet[(x>0 ? 2 : 0)+(z>0 ? 1 : 0)];
      const h=(y+.833701)*.552;
      let X=x*scaleX+tail*tailSway;
      let Z=z*.552+leg*footPose.x+tail*tailZ;
      let Y=h+(1-leg)*(bodyBase-.29*z*stretch)
        +tail*(.046*sin(tailClock+3*y)+tailYBase);
      if(head>0){
        const lx=x*.552,ly=(y-.396)*.552,lz=(z-.58)*.552;
        const qx=m0*lx+m4*ly+m8*lz+m12;
        const qy=m1*lx+m5*ly+m9*lz+m13;
        const qz=m2*lx+m6*ly+m10*lz+m14;
        X+=(qx-X)*head; Y+=(qy-Y)*head; Z+=(qz-Z)*head;
      }
      if(leg>0){
        const floor=this.ground(rx+cy*X+sy*Z,rz+cy*Z-sy*X)-ry+air;
        Y=Math.max(floor,Y+(floor+footPose.y)*leg);
      }
      out[i]=X;
      out[i+1]=Y;
      out[i+2]=Z;
    }
    pos.needsUpdate=true;
  }

  dispose(){
    this.closed=true;
    if(!this.mesh) return;
    const {geometry,material}=this.mesh;
    this.mesh.removeFromParent();
    const map=material.uniforms.fur.value as T.Texture;
    map.image.close?.();
    map.dispose();
    material.dispose();
    geometry.dispose();
    this.mesh=undefined;
  }
}

