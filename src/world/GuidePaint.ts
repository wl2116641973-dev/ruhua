import { vividDepth } from '../shaders/Vivid';
import * as T from 'three';
import type { GuideSpiritConfig } from '../types/manifest';

const V=T.Vector3,{sin,cos,PI}=Math;
const count=40;
const shared=`
  uniform float time, form, flight, span, beat;
  uniform vec3 cream, cobalt, gold;
  varying vec2 st;
`;

// One loft for the breast, small head and beak, then three overlapping
// primaries. Each primary has a curled, raised leading edge.
function starling() {
  const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
  function sheet(id:number,n:number,m:number,shape:(u:number,v:number)=>number[]) {
    for(let i=0;i<=n;i++) for(let j=0;j<=m;j++) {
      const u=i/n,v=j/m;
      vertices.push(...shape(u,v));
      uv.push(u,2*id+v);
      if(i && j) {
        const k=vertices.length/3-1;
        indices.push(k-m-2,k-1,k,k-m-2,k,k-m-1);
      }
    }
  }
  sheet(0,28,24,(u,v)=>{
    const r=.117*Math.pow(sin(PI*u),.78)*(.69+.62*u);
    return [r*cos(v*2*PI),.075*u+.92*r*sin(v*2*PI),-.25+.421*u];
  });
  sheet(1,16,18,(u,v)=>{
    const r=.091*sin(PI*u);
    return [r*cos(v*2*PI),.088+r*sin(v*2*PI),.118-.096*cos(PI*u)];
  });
  sheet(2,5,9,(u,v)=>[.039*cos(v*PI*2)*(1-u),.085+.029*sin(v*PI*2)*(1-u),.189+.11*u]);
  for(const side of [-1,1]) {
    sheet(3,8,8,(u,v)=>[side*(.074+.011*sin(PI*u)*cos(v*2*PI)),.112+.016*sin(PI*u)*sin(v*2*PI),.16-.016*cos(PI*u)]);
    for(let i=0;i<3;i++) sheet(4+i,32,9,(u,v)=>{
      const w=sin(PI*u)**.78;
      return [side*(.044+(.438-.061*i)*u+.05*w),
        .027+.118*w+.17*u*u-.048*i*u+.032*w*sin(v*PI),
        .093-.086*i-.34*u*u+.034*w+.213*w*(v-.5)];
    });
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  return geo;
}

export class GuidePaint {
  readonly group=new T.Group();
  readonly core:T.Mesh;
  private readonly wings:T.Mesh;
  private readonly trail:T.Mesh;
  private readonly time={value:0};
  private readonly form={value:0};
  private readonly flight={value:0};
  private readonly beat={value:0};
  private readonly span={value:1};
  private readonly history=Array.from({length:count+1},()=>new V());
  private readonly last=new V();

  constructor(config:GuideSpiritConfig) {
    this.group.name=config.name;
    this.group.visible=false;
    const uniforms={uLandscape:{value:null},time:this.time,form:this.form,flight:this.flight,span:this.span,beat:this.beat,
      cream:{value:new T.Color(config.coreColor)},cobalt:{value:new T.Color(0x2451b4)},
      gold:{value:new T.Color(config.trailColor)}};
    const material=(vertexShader:string,fragmentShader:string)=>new T.ShaderMaterial({
      uniforms,vertexShader:shared+vertexShader,fragmentShader:shared+vividDepth+fragmentShader+`
        void main(){
          if(occluded()) discard;
          paint();
          #include <colorspace_fragment>
        }`,
      transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    });
    this.core=new T.Mesh(new T.PlaneGeometry(1.06,1.06),material(`
      void main(){
        st=uv*2.-1.;
        vec4 eye=modelViewMatrix*vec4(0.,0.,0.,1.);
        eye.xy+=position.xy*clamp(-eye.z*.057,1.,1.64);
        gl_Position=projectionMatrix*eye;
      }`,`
      void paint(){
        vec2 p=st/max(form,.01)-vec2(.044*sin(time*2.2),.035*cos(time*3.1));
        float r=length(p),a=atan(p.y,p.x+.0001);
        float brush=sin(3.*a+41.*r-time*2.7+.51*sin(7.*a+time));
        float edge=.105+.024*brush+.193*pow(abs(cos(2.*a+.16)),10.);
        float star=1.-smoothstep(.42*edge,edge+.051,r);
        float honey=exp(-12.*r*r)*(.26+.071*brush);
        gl_FragColor=vec4(mix(gold,cream*1.89,star),form*min(1.,star+honey));
      }`));
    this.wings=new T.Mesh(starling(),material(`
      void main(){
        st=uv;
        vec3 p=position;
        if(uv.y>=8.) {
          float f=sin(beat-uv.x*1.57-.12*uv.y);
          float tilt=.41*f-.17*flight;
          p.xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*vec2(abs(p.x),p.y);
          p.x*=sign(position.x)*span;
          p.z-=.21*(1.-span)*uv.x;
        }
        float size=clamp(-modelViewMatrix[3].z*.057,1.,1.6);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p*form*size,1.);
      }`,`
      void paint(){
        float u=st.x,v=mod(st.y,2.);
        float ridge=.14*sin(44.*v+7.*u)+.093*cos(87.*v-4.*u);
        vec3 pigment=mix(cobalt*.45,cobalt*1.94+cream*.27,v);
        if(st.y<4.) pigment=mix(gold,cream, .67+.32*sin(6.28*v));
        else if(st.y<6.) pigment=gold;
        else if(st.y<8.) pigment=vec3(.008,.021,.06);
        else pigment=mix(pigment,gold*1.4,smoothstep(.75,.92,v)+.36*pow(u,4.));
        gl_FragColor=vec4(pigment*(1.+ridge),form);
      }`));
    const geo=new T.BufferGeometry(),uv=[],faces=[];
    for(let j=0;j<2;j++) for(let i=0;i<=count;i++) {
      const n=uv.length/2;
      uv.push(i/count,2*j,i/count,2*j+1);
      if(i) faces.push(n-2,n-1,n,n,n-1,n+1);
    }
    geo.setAttribute('position',new T.BufferAttribute(new Float32Array(uv.length*1.5),3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(faces);
    this.trail=new T.Mesh(geo,material(`
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,`
      void paint(){
        float u=st.x,v=mod(st.y,2.);
        float dry=sin(61.*v+7.*u)+.53*cos(151.*v+13.*u)+.25*sin(113.*u-9.*time);
        float bristle=smoothstep(-1.,.26,dry+.84-1.87*u*u);
        vec3 dye=mix(cobalt*1.5,gold,smoothstep(.31,.94,v));
        if(st.y>1.) dye=mix(gold,cream,v);
        gl_FragColor=vec4(dye*(1.09+.18*dry),form*(1.-u*u)*bristle);
      }`));
    this.trail.frustumCulled=false;
    this.trail.renderOrder=4;this.wings.renderOrder=5;this.core.renderOrder=6;
    this.group.add(this.trail,this.wings,this.core);
    for(const child of this.group.children) child.layers.set(2);
  }
  reset(p:T.Vector3) {
    this.last.copy(p);
    for(const h of this.history) h.copy(p);
    this.group.visible=true;
  }
  update(dt:number,p:T.Vector3,facing:T.Vector3,flying:boolean,form:number,room=1) {
    const time=this.time.value+=dt;
    this.form.value=form;
    const flight=this.flight.value=T.MathUtils.damp(this.flight.value,+flying,6,dt);
    this.beat.value=(this.beat.value+dt*(8+2*flight))%(PI*2);
    this.span.value=.49+.51*T.MathUtils.smoothstep(room,.05,.88);
    this.core.position.copy(p).y+=.043;
    this.wings.position.copy(p);
    const yaw=Math.atan2(facing.x-p.x,facing.z-p.z)-this.wings.rotation.y;
    this.wings.rotation.y+=Math.atan2(sin(yaw),cos(yaw))*(1-Math.exp(-8*dt));
    this.wings.rotation.z=.11*sin(3.1*time)+.12*sin(yaw);
    const attr=this.trail.geometry.attributes.position;
    const n=Math.max(1,Math.ceil(dt*120));
    for(let j=1;j<=n;j++) {
      this.history[0].lerpVectors(this.last,p,j/n);
      for(let i=count;i>0;i--) this.history[i].lerp(this.history[i-1],Math.min(1,dt*120/n));
    }
    this.last.copy(p);
    const a=this.wings.rotation.y;
    for(let j=0;j<2;j++) for(let i=0;i<=count;i++) {
      const u=i/count,h=this.history[i],s=j?1:-1;
      const drift=(.18+.46*(1-flight))*u+.09;
      const wave=sin(u*6-time*4.2+s*.76);
      const spread=s*(.018+.182*u+.076*u*wave)*this.span.value;
      const w=(j?.044:.058)*(1-u**1.7)*(.72+.27*sin(8*u+time))*form;
      for(let side=0;side<2;side++) {
        const l=spread+(side?1:-1)*w;
        attr.setXYZ(2*(j*(count+1)+i)+side,h.x+cos(a)*l-drift*sin(a),
          h.y+.127*wave*u-.32*u*(1-flight)+(side?1:-1)*w*.73,h.z-sin(a)*l-drift*cos(a));
      }
    }
    attr.needsUpdate=true;
  }
}
