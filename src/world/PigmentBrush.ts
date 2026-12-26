import * as T from 'three';

const {sin,cos,PI}=Math;
const V=T.Vector3;
// The busiest bundle is 75 trails × 19 quads. Keep one dynamic allocation
// per brush and only transfer vertices touched in this frame.
const capacity=12000;

// A reusable sheet of triangles, not a screen overlay. The two edges of
// every loaded brush carry different amounts of pigment and catch the light.
export class PigmentBrush {
  private readonly pos=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  private readonly colour=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  private readonly hue=new T.Color();
  private n=0;
  readonly mesh=new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({
    transparent:true,forceSinglePass:true,side:T.DoubleSide,depthWrite:false,
    vertexShader:`
      attribute vec4 paint;
      varying vec4 dye;
      varying vec3 place;
      void main(){
        place=position;
        dye=paint;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(place,1.);
      }`,
    fragmentShader:`
      varying vec4 dye;
      varying vec3 place;
      void main(){
        float ridge=sin(219.*place.y+57.*place.x+5.*sin(26.*place.z+place.y*18.));
        float grain=fract(sin(dot(floor(place*310.),vec3(12.9898,78.233,5.31)))*43758.545);
        gl_FragColor=vec4(dye.rgb*(.96+.08*ridge+.12*grain),dye.a);
        #include <colorspace_fragment>
      }`
  }));
  constructor(name:string) {
    this.mesh.name=name;
    this.mesh.geometry.setDrawRange(0,0);
    this.mesh.geometry.setAttribute('position',this.pos);
    this.mesh.geometry.setAttribute('paint',this.colour);
    this.mesh.frustumCulled=this.mesh.visible=false;
    this.mesh.renderOrder=4;
  }
  begin() {this.n=0;}
  finish() {
    this.mesh.visible=this.n>0;
    this.mesh.geometry.setDrawRange(0,this.n);
    for(const a of [this.pos,this.colour]) {
      a.clearUpdateRanges();
      if(this.n) {a.addUpdateRange(0,this.n*a.itemSize);a.needsUpdate=true;}
    }
  }
  private point(p:T.Vector3,k:number,a:number) {
    const c=this.hue;
    this.pos.setXYZ(this.n,p.x,p.y,p.z);
    this.colour.setXYZW(this.n++,c.r*k,c.g*k,c.b*k,a);
  }
  fold(a:T.Vector3,b:T.Vector3,c:T.Vector3,colour:number,alpha:number,light=1) {
    if(alpha<=.002) return;
    this.hue.setHex(colour);
    this.point(a,light*.58,alpha);this.point(b,light*1.49,alpha);this.point(c,light,alpha);
  }
  quad(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3,colour:number,alpha:number,light=1) {
    this.fold(a,b,c,colour,alpha,light);
    this.fold(c,d,a,colour,alpha,light*.94);
  }
  // A taper is defined in metres. Bias toward the camera only for strokes
  // viewed end-on (e.g. train spokes), never disable terrain depth testing.
  stroke(path:(t:number)=>T.Vector3,width:number,colour:number,alpha:number,
    steps=24,across=new V(0,0,1),taper=.91) {
    if(alpha<=.002 || width<=0) return;
    let p=path(0),q=path(1/steps),a=p,b=p;
    const side=new V();
    for(let i=0;i<=steps;i++) {
      const u=i/steps;
      const w=width*(1-taper+taper*Math.pow(Math.max(0,sin(PI*u)),.63))*(.92+.08*sin(31*u));
      side.subVectors(q,p).cross(across).normalize().multiplyScalar(w*.5);
      const l=p.clone().add(side),r=p.clone().sub(side);
      if(i) this.quad(a,b,r,l,colour,alpha,1.36);
      a=l;b=r;
      if(i<steps) {
        if(i+1===steps) { const end=q; q=end.clone().multiplyScalar(2).sub(p);p=end; }
        else { p=q;q=path((i+2)/steps); }
      }
    }
  }
  line(a:T.Vector3,b:T.Vector3,w:number,c:number,k:number) {
    this.stroke(t=>new V().lerpVectors(a,b,t),w,c,k,3,undefined,.28);
  }
  // Faceted pearl. The bright upper facets read even against white water.
  pearl(o:T.Vector3,r:number,c:number,k:number,stretch=1) {
    if(k<=.002) return;
    const top=o.clone(),bottom=o.clone();
    top.y+=r*stretch;bottom.y-=r*stretch;
    let a=o.clone();a.x+=r;
    for(let i=1;i<=9;i++) {
      const t=2*PI*i/9,b=new V(o.x+r*cos(t),o.y,o.z+r*sin(t));
      this.fold(a,b,top,c,k,1.32+.6*sin(t));
      this.fold(b,a,bottom,c,k,.57+.21*cos(t));
      a=b;
    }
  }
  bloom(o:T.Vector3,r:number,open:number,k:number) {
    for(let i=0;i<16;i++) {
      const t=i*2.4,a=(.22+open*(i<9?1.11:.64)),s=r*(i<9?1:.76);
      const petal=(u:number,v:number)=>{
        const d=s*u*sin(a)+.19*s*u*u,w=s*v*.24;
        return new V(o.x+d*cos(t)-w*sin(t),o.y+s*(u*cos(a)+u*u*.28+.09*Math.abs(v)),o.z+d*sin(t)+w*cos(t));
      };
      const tip=petal(1,0),rib=petal(.56,0);
      for(const sign of [-1,1]) {
        const edge=petal(.55,sign);
        this.fold(o,rib,edge,0xe16c8a,k*.82);
        this.fold(rib,tip,edge,i%3?0xffc3cc:0xffedc5,k*.91,1.4);
      }
    }
    this.pearl(o.clone().add(new V(0,r*.39,0)),r*.19,0xffb635,k);
  }
}
