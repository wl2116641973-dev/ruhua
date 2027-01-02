import * as T from 'three';
import { StrokeBatch } from './StrokeBatch';
import { skyLoss } from '../shaders/SkyLoss';

const {sin,cos,PI}=Math;
const tau=2*PI;

// Coordinates in the forward projection are ray slopes, just like the
// sky plate and the chimes. The peripheral sky uses unit sphere tangents.
export function nightSkyStrokes(sky:T.ShaderMaterial) {
  const batch=new StrokeBatch(188911),rand=batch.random;
  const p=new T.Vector3(),axis=new T.Vector3(),front=new T.Vector3(0,0,1);
  const stars=sky.uniforms.uStars.value as Float32Array;
  const pick=(tones:number[])=>tones[Math.floor(rand()*tones.length)];
  const blue=[0x163176,0x2557a1,0x295795,0x457cc0,0x6aa3d5,0x94bed2];
  const surf=[0x76bad9,0xa6daee,0xfff6c7,0xd4edee,0x8cbee9];
  const pearl=[0x74b4cd,0xb6d3ce,0x82accc,0xf1d880,0x6d9bc6];
  const gold=[0xffcc44,0xfff4a3,0xffde60,0xffffd0,0xfcb641];
  const indigo=[0x101e54,0x122d67,0x1a468c,0x275aa2];

  for(let i=0;i<9600;i++){
    const a=rand()*tau,h=rand()*1.54;
    const v=h+.055*sin(6*a+4*h)+.022*cos(13*a-h*6);
    p.set(sin(a)*cos(v),sin(v),-cos(a)*cos(v));
    axis.set(cos(a),.33*cos(6*a+4*h)-.29*sin(13*a-h*6),sin(a));
    if(p.z<-.52 && v<.61) continue;
    batch.dab(p,axis,front.copy(p).negate(),.014+.043*rand(),.003+.007*rand(),.002,
      pick(sin(h*54)+rand()>.97?blue:indigo),0,0,0,rand());
  }
  front.set(0,0,1);
  // Sheaves of short slashes carried down the sloping stream.
  const bend=(x:number)=>.208+.146*Math.exp(-20*(x+.156)**2)-.095*Math.exp(-33*(x-.133)**2)
    +.041*sin(9*x-.5)-.013*sin(20*x);
  for(let i=0;i<5000;i++){
    const x=2.6*rand()-1.3,lane=.28*(rand()-.5);
    if(x>-.29 && x<.33)continue;
    const y=bend(x)+lane;
    let clear=true;
    for(let j=0;j<stars.length;j+=3)
      if(Math.hypot(x-stars[j],y-stars[j+1])<stars[j+2]*2.25+.024) clear=false;
    if(!clear)continue;
    axis.set(1,(bend(x+.005)-bend(x-.005))*100+.19*(rand()-.5),0);
    batch.dab(p.set(x,y,-1),axis,front,.013+rand()*.038,.003+.005*rand(),.003,
      pick(Math.abs(lane)<.014?surf:sin(150*lane)>.15?blue:indigo),1,0,0,rand());
  }
  // Resolve the two arms into offset tracks. The GPU integrates travel
  // along each spiral, preserving its identity when its phase wraps.
  axis.set(1,0,0);
  for(const spin of [1,-1]){
    const big=spin>0;
    for(let i=0;i<(big?3750:2100);i++){
      const arm=i%2,band=rand()-.5;
      const crest=Math.abs(band+.08*sin(arm+band*17))+(arm?.028:0);
      const tones=crest<.121?surf:crest<.24 || rand()<.59?blue:indigo;
      batch.dab(p.set(big?-.085:.157,big?.23:.18,-1),axis,front,
        .012+rand()*.033,.003+.007*rand(),.003,pick(tones),
        spin*2,rand(),PI*arm+.785+band*2.57,rand());
    }
  }
  // Ochre, butter, a cool separation line and a broken outer aureole.
  for(let i=0;i<stars.length;i+=3){
    const moon=i===stars.length-3,r=stars[i+2];
    const rows=moon?10:r>.05?8:r>.03?7:5;
    const step=moon?.119:r>.05?.172:r>.03?.215:.239;
    p.set(stars[i],stars[i+1],-1);
    for(let row=0;row<rows;row++){
      const radius=r*((moon?.87:.57)+row*step);
      const n=Math.round(tau*radius/(r*step*1.69+.002)),phase=rand();
      for(let k=0;k<n;k++){
        const a=tau*(k+phase+.5*(rand()-.5))/n;
        if(row>=rows-2 && rand()<.29)continue;
        const pigment=row===rows-1?blue:row>=rows-3?pearl:
          row===2 && rand()<.73?pearl:gold;
        const width=r*step*(.54+.87*rand());
        batch.dab(p,axis,front,tau*radius/n*(.81+.67*rand()),width,.31*width,
          pick(pigment),3,radius+r*step*.49*(rand()-.5),a,rand());
      }
    }
  }
  const mesh=batch.bake('圣雷米 · 钴蓝星流与铬黄光轮',{
    dome:true,uniforms:{...sky.uniforms,uAwake:{value:0}},
    declarations:/* glsl */`
      uniform float uOrbitTime,uAwake,uRegister,uKeepsake;
      varying vec3 ray;
      mat3 turn(float a){
        float c=cos(a),s=sin(a);
        return mat3(c,s,0.,-s,c,0.,0.,0.,1.);
      }`,
    vertex:/* glsl */`
      float t=uOrbitTime,seed=mark.w;
      float wake=smoothstep(seed*.81-.16,seed*.81+.19,uAwake);
      load=(.046+.954*wake)*(1.-smoothstep(0.,.42,uRegister));
      pigment*=mix(vec3(.25,.32,.48),vec3(1.),uAwake);
      if(mark.x==3.){
        float angle=mark.z+t*(.046+.013*sin(131.*mark.y));
        float r=mark.y*(1.+.021*sin(3.*angle+centre.x*31.)+.012*sin(7.*angle));
        vec2 offset=r*vec2(cos(angle),sin(angle));
        if(centre.x>.48 && centre.x<.5)
          load*=smoothstep(.063,.094,length(offset-vec2(.033,.019)));
        centre.xy+=offset;
        basis=turn(angle+1.571+.34*(seed-.5))*basis;
      }else if(abs(mark.x)==2.){
        float spin=sign(mark.x);
        float u=fract(mark.y-t*(.039+.009*seed));
        float r=(sqrt(1.+3.*u)-1.)*(spin>0.?.246:.188);
        float tide=.46*sin(16.*r-.77*t)+.13*cos(27.*r-.46*t);
        float a=mark.z-spin*(16.*r+.5*tide)+.09*sin(21.*r+mark.z);
        centre.xy+=r*vec2(cos(a),sin(a));
        basis=turn(a-spin*atan(16.*r)+.25*(seed-.5))*basis;
        load*=mix(.53,1.,smoothstep(.0,.11,r))*smoothstep(.001,.047,u)*(1.-smoothstep(.61,.99,u));
        // Let the adjacent eye and the morning star keep their own edges.
        vec2 other=spin>0.?vec2(.157,.18):vec2(-.085,.23);
        load*=smoothstep(.093,.144,distance(centre.xy,other));
        load*=smoothstep(.107,.139,distance(centre.xy,vec2(-.214,.118)));
        load*=smoothstep(.041,.062,distance(centre.xy,vec2(-.274,.309)));
        load*=smoothstep(.062,.082,distance(centre.xy,vec2(.277,.298)));
        load*=smoothstep(.072,.099,distance(centre.xy,vec2(.044,.453)));
      }else{
        centre+=basis[0]*(.39*sin(t*.59+39.*seed));
        load*=mark.x==0.?.86:1.;
      }
      if(uKeepsake>=0. && uKeepsake<3.8) {
        vec3 d=normalize(centre);
        float east=dot(d,normalize(vec3(.86,.11,-.51)));
        float dawn=smoothstep(.05,2.82,uKeepsake)*(1.-smoothstep(3.18,3.75,uKeepsake));
        float amber=dawn*smoothstep(.64,.98,east)*(1.-smoothstep(.06,.39,d.y));
        pigment+=vec3(.87,.37,.14)*amber;
      }
      ray=centre+basis*position*load;
    `,
    fragment:/* glsl */`
      varying vec3 ray;
      uniform float uRestoration;
      ${skyLoss}
      void reserveCanvas(){
        if(uRestoration<1. && uRepair<1. && ray.z<-.5 &&
           missingPigment(ray.xy/-ray.z)*(1.-uRestoration)>.45) discard;
      }`,
  });
  mesh.renderOrder=101;
  return mesh;
}
