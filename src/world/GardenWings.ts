import * as T from 'three';

const {sin,cos,PI}=Math;
const {smoothstep,euclideanModulo,lerp}=T.MathUtils;

// Alternate two and three strokes. Hold the fans open for half a beat
// between the last downstroke and its recovery, including across wrap.
function wingPhase(beats:number) {
  const cycle=euclideanModulo(beats,6);
  const run=cycle<2.5?cycle:cycle-2.5;
  const last=cycle<2.5?1:2;
  return run<last ? run%1 : run-last-T.MathUtils.clamp(run-last-.38,0,.5);
}
const cream=0xfff4c5,indigo=0x26344b;

// One small stream of coloured triangles for the two hinged wings, split
// tails and falling leaves. The two faces stay visible through a bank.
export class GardenWings {
  // Twelve startled butterflies plus the pollinator, swifts and petals.
  private readonly xyz=new T.BufferAttribute(new Float32Array(16384*3),3).setUsage(T.DynamicDrawUsage);
  private readonly dye=new T.BufferAttribute(new Float32Array(16384*3),3).setUsage(T.DynamicDrawUsage);
  private readonly rgb=new T.Color();
  private readonly frame=new T.Object3D();
  private readonly local=new T.Vector3();
  private readonly pivot=new T.Vector3();
  readonly mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
  private n=0;
  constructor() {
    this.mesh.name='花间 · 粉蝶、雨燕与飞叶';
    this.mesh.frustumCulled=false;
    const g=this.mesh.geometry;
    g.setAttribute('position',this.xyz);
    g.setAttribute('color',this.dye);
    g.setDrawRange(0,0);
  }
  begin() { this.n=0; }
  finish() {
    const g=this.mesh.geometry;
    g.setDrawRange(0,this.n);
    this.mesh.visible=this.n>0;
    if(!this.n) return;
    for(const attr of [this.xyz,this.dye]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,this.n*3);
      attr.needsUpdate=true;
    }
  }
  private point(x:number,y:number,z:number,c:number) {
    const p=this.local.set(x,y,z).applyMatrix4(this.frame.matrix);
    const v=this.rgb.setHex(c);
    this.xyz.setXYZ(this.n,p.x,p.y,p.z);
    this.dye.setXYZ(this.n++,v.r,v.g,v.b);
  }
  private pose(p:T.Vector3,yaw:number,bank:number,pitch:number,s:number,side=1) {
    const frame=this.frame;
    frame.position.copy(p);
    frame.rotation.set(pitch,yaw,bank,'YXZ');
    frame.scale.set(s*side,s,s);
    frame.updateMatrix();
  }
  leaf(p:T.Vector3,yaw:number,roll:number,s:number,col:number,pitch=.8*sin(yaw)) {
    if(this.n+6>this.xyz.count) return;
    this.pose(p,yaw,roll,pitch,s);
    for(let i=-1;i<=1;i+=2) {
      this.point(0,0,-1,col);this.point(.42*i,.14,.21,col);this.point(0,.32,1,col);
    }
  }
  butterfly(p:T.Vector3,yaw:number,t:number,s:number,tone:number,rest=0) {
    // Reserve whole animals so an overloaded meadow never cuts a wing.
    if(this.n+2*(2*22*9+6)>this.xyz.count) return;
    const beats=t*5.3,breath=euclideanModulo(t*.45,1);
    const folded=.68+.74*(smoothstep(breath,0,.41)-smoothstep(breath,.53,1));
    const lift=.018*s*(1-rest)*sin(PI*Math.min(1,wingPhase(beats)/.38));
    const pivot=this.pivot.copy(p);
    pivot.y+=lift;
    const rim=tone===0xffb25e?0x8d412f:0x46548a;
    for(let side=-1;side<=1;side+=2) {
      // Two cupped fans sweep through the same shoulder. Each scallop
      // has a fine dark vein and a paler crescent short of the margin.
      for(const rear of [0,1]) {
        const phase=beats-rear*.24/(2*PI),u=wingPhase(phase);
        const press=u<.38?smoothstep(u,0,.38):1-smoothstep(u,.38,1);
        const beat=lerp(1.34-1.38*press,folded,rest);
        const flex=(1-rest)*(u<.38?.17:-.11)*sin(PI*(u<.38?u/.38:(u-.38)/.62));
        this.pose(pivot,yaw,beat*side+.15*cos(t*5)*(1-rest),-.13,s,side);
        const root=rear?-.12:.16;
        const outline=(i:number,f:number,c:number)=>{
          const a=i/22*Math.PI*2;
          const span=(rear?.364:.513)*(1+.037*cos(7*a));
          const x=f*span*(1-cos(a));
          const z=root+f*((rear?-.21:.138)*(1-cos(a))+(rear?.284:.345)*sin(a));
          this.point(x,.09*sin(x*3.1)+.061*f*f*sin(a)+flex*x*x*x,z,c);
        };
        for(let k=0;k<22;k++) {
          this.point(0,0,root,cream);outline(k,.86,k%4?tone:rim);outline(k+1,.86,tone);
          outline(k,.86,tone);outline(k+1,.86,k%4===0?cream:tone);outline(k,1,rim);
          outline(k,1,rim);outline(k+1,1,rim);outline(k+1,.86,tone);
        }
      }
      this.pose(pivot,yaw,0,0,s);
      this.point(0,.043,.31,indigo);this.point(side*.071,0,.16,rim);this.point(0,0,-.43,indigo);
      this.point(0,.043,.31,indigo);this.point(side*.14,.18,.53,rim);this.point(0,.04,.25,indigo);
    }
  }
  swift(p:T.Vector3,yaw:number,bank:number,phase:number,scale:number,drive:number,tuck:number) {
    if(this.n+2*(17*6+10*5*6+6)>this.xyz.count) return;
    this.pose(p,yaw,bank,.06,scale);
    for(let i=-1;i<=1;i+=2) {
      const feather=(t:number,rear:boolean,c:number)=>{
        const angle=.12+.54*drive*(.46+.54*t)*sin(phase-1.15*t);
        const span=t*(1-.23*tuck*t);
        const arch=.091*sin(Math.PI*t);
        const front=.123+.221*sin(3.17*t)-.387*t**3;
        const chord=(.28+.22*t)*(1-t**3);
        this.point(i*(.057+span*1.063*cos(angle)),.043+span*sin(angle)+arch-(rear?.057:0),front-.31*tuck*t*t-(rear?chord:0),c);
      };
      for(let k=0;k<17;k++) {
        const u=k/17,v=(k+1)/17,c=k%2?0x3d5373:0x354866;
        feather(u,false,c);feather(v,false,c);feather(u,true,indigo);
        feather(u,true,indigo);feather(v,false,c);feather(v,true,k%2?0x536985:indigo);
      }
      const body=(t:number,d:number,c:number)=>{
        const r=.125*sin(Math.PI*t)**.58*(.49+t);
        this.point(i*r*sin(d),.024+r*cos(d),-.493+.976*t,c);
      };
      for(let k=0;k<10;k++) for(let m=0;m<5;m++) {
        const u=k*.1,v=(k+1)*.1,d=m*Math.PI/5,e=d+Math.PI/5;
        const c=m<3?indigo:k>6?cream:0x8b9eb4;
        body(u,d,c);body(u,e,c);body(v,d,c);
        body(v,d,c);body(u,e,c);body(v,e,c);
      }
      this.point(.062*i,.041,-.26,indigo);this.point(.224*i,.088,-.821,indigo);this.point(0,.034,-.467,0x526789);
      this.point(.051*i,.016,.421,indigo);this.point(0,.009,.575,0x121e39);this.point(0,.058,.411,indigo);
    }
  }
}
