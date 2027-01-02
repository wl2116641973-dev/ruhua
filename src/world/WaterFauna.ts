import * as T from 'three';
import { loft, patch, sweep, tau } from '../gameplay/Atelier';

export enum Part { Petal, Koi, Tail, Fin, Eye, Whisker, Dorsal, Dragonfly, Wing }
const {sin,cos,PI}=Math;

// The long axis runs from -Z to +Z. Each instance carries its anatomical
// role and the animal's unwrapped tail phase, on the same clock as steering.
export function pondMarks(count:number) {
  const g=new T.SphereGeometry(1,16,22).rotateX(PI/2);
  g.setAttribute('organ',new T.InstancedBufferAttribute(new Float32Array(2*count),2).setUsage(T.DynamicDrawUsage));
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      attribute vec2 organ;
      varying vec3 pigment,q;
      flat out int kind;
      void main(){
        kind=int(organ.x+.5);
        pigment=instanceColor;
        q=position;
        vec3 p=q;
        float u=.5-.5*q.z;
        if(kind==1){
          p.xy*=vec2(.76+.44*q.z,.94+.26*q.z);
          p.x+=.47*sin(organ.y-4.9*u)*u*u;
        }else if(kind==2 || kind==3){
          p.x*=.34+1.07*u;
          p.y+=.23*sin(14.*q.x)+.41*u*u;
          p.z+=.33*q.x*q.x;
        }else if(kind==5){
          p.x+=sin(u*4.)*2.63;
        }else if(kind==6){
          p.y-=.52*u;
          p.z-=.33*p.y;
        }else if(kind==7){
          p.xy*=(.54+.31*q.z+.58*smoothstep(.44,.74,q.z));
          p.y+=.62*u*u;
        }else if(kind==8){
          p.z*=.92+.31*q.x;
          p.y+=.26*q.x*q.x;
        }else if(kind==0){
          p.y+=.48*q.x*q.x;
        }
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 pigment,q;
      flat in int kind;
      void main(){
        vec3 rgb=pigment;
        float light=.68+.31*q.y+.14*q.x;
        float wave=.017*sin(23.*q.x+11.*q.z)+.011*sin(27.*q.z);
        if(kind==1){
          vec2 p=q.xz;
          float cap=length((p-vec2(.08,.56))*vec2(.44,1.))-.258;
          float saddle=length((p+vec2(.26,.058))*vec2(.39,1.))-.217;
          float spot=length((p-vec2(.34,-.43))*vec2(.48,1.))-.157;
          float patchy=min(cap,min(saddle,spot))+.045*sin(12.*p.x+4.*p.y)+wave;
          float scales=sin(66.*p.y+1.64*cos(21.*p.x));
          rgb=mix(vec3(.98,.885,.638),pigment,1.-smoothstep(-.035,.014,patchy));
          rgb*=light*(.96+.072*scales);
          rgb+=.31*vec3(1.,.89,.67)*pow(max(0.,q.y+.072*q.x),8.);
        }else if(kind==4){
          rgb=mix(vec3(.012,.016,.034),vec3(.92,.59,.16),smoothstep(.39,.64,length(q.xz)));
          rgb+=vec3(.91)*smoothstep(.79,.94,q.y+.28*q.x);
        }else if(kind==2 || kind==3 || kind==6){
          rgb=mix(pigment,vec3(.98,.818,.58),.53+.31*q.z+.14*sin(24.*q.x+3.*q.z));
        }else if(kind==7){
          rgb*=.87+.23*sin(48.*q.z)+.39*q.y;
          rgb+=vec3(.048,.39,.37)*smoothstep(.44,.75,q.z);
        }else if(kind==8){
          float rib=sin(37.*q.x+2.*cos(5.*q.z));
          rgb*=.69+.21*rib+.13*cos(18.*q.z);
          rgb+=vec3(.41,.51,.59)*smoothstep(.77,.95,abs(q.z));
          if(rib<.38 && abs(q.z)<.66 && fract(dot(gl_FragCoord.xy,vec2(.5,.25)))>.52) discard;
        }else rgb*=light;
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`
  });
  return new T.InstancedMesh(g,mat,count);
}

export function gossamer(group:T.Group) {
  const gold=new T.MeshStandardMaterial({color:0xd49a3b,metalness:.42,roughness:.28});
  const body=new T.Mesh(loft([[-.47,.003],[-.45,.018],[-.27,.017],[-.18,.024],[-.14,.023],
    [-.11,.037],[-.066,.049],[0,.043],[.028,.032],[.041,0]],24).rotateX(-PI/2),gold);
  group.add(body);
  const band=new T.MeshStandardMaterial({color:0x104f54,metalness:.19,roughness:.17});
  for(let i=0;i<9;i++) {
    const g=new T.TorusGeometry(.022-i*.00059,.0038,6,16);
    const ring=new T.Mesh(g,band);
    ring.position.z=.16+i*.034;
    group.add(ring);
  }
  const gauze=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec2 st;varying float iridescence;
      void main(){
        st=uv;
        vec4 p=modelViewMatrix*vec4(position,1.);
        iridescence=abs(dot(normalize(normalMatrix*normal),normalize(p.xyz)));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 st;varying float iridescence;
      void main(){
        float rib=abs(sin(51.*st.x+st.y*2.6+sin(14.*st.y)));
        vec3 shell=mix(vec3(.15,.83,.66),vec3(.56,.53,1.),.5+.5*sin(13.*iridescence+st.x*5.));
        float vein=1.-smoothstep(.03,.16,rib);
        gl_FragColor=vec4(shell+.56*vein+.25*iridescence,.36+.31*vein+.21*iridescence);
        #include <colorspace_fragment>
      }`
  });
  const vein=new T.MeshBasicMaterial({color:0x73bfab});
  const wings:T.Mesh[]=[];
  for(const side of [-1,1]) {
    const eye=new T.Mesh(new T.SphereGeometry(.043,18,12),band);
    eye.position.set(.032*side,.021,-.027);
    group.add(eye);
    for(const rear of [0,1]) {
      const shape=(u:number,v:number)=>[side*(.012+.551*u),.047*sin(u*PI)-.012*v*v,
        (.057+.021*rear)*v*sin(PI*u)**.57+.026*sin(u*PI*1.41)];
      const wing=new T.Mesh(patch(24,6,(p,u,v)=>{const [x,y,z]=shape(u,2*v-1);p.set(x,y,z)},false),gauze);
      for(const offset of [-1,-.36,.92]) {
        wing.add(new T.Mesh(sweep(Array.from({length:11},(_,k)=>[...shape(k/10,offset),.0026-.00015*k]),1,16,5),vein));
      }
      const echo=new T.Mesh(wing.geometry,new T.MeshBasicMaterial({color:0xc0fff0,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide}));
      echo.name='薄翅余影';
      wing.add(echo);
      wing.position.z=.046+.13*rear;
      wing.rotation.y=side*(rear?-.48:.28);
      wings.push(wing);
      group.add(wing);
    }
  }
  return wings;
}

