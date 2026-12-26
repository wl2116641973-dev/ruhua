import * as THREE from 'three';
import { oils } from './MissingStrokes';
import { vividDepth } from '../shaders/Vivid';

const {sin,cos,PI}=Math;
const V=THREE.Vector3;

// A wheel-thrown faience pot. The irregular lip, two lugs, linen cord,
// paint, and boar-bristle brush share one indexed mesh per colour.
function vessel(index:number) {
  const xyz:number[]=[],st:number[]=[],faces:number[]=[];
  const sides=48;
  let last=-1;
  function ring(part:number,v:number,point:(a:number)=>THREE.Vector3) {
    const row=xyz.length/3;
    for(let i=0;i<=sides;i++) {
      const u=i/sides,p=point(2*PI*u);
      xyz.push(p.x,p.y,p.z);
      // z describes the pot finish (terracotta, slip or wet oil).
      // w selects the wooden shaft, ferrule and bristles of the tool.
      st.push(u,v,part<=2 ? part : 0,Math.max(0,part-2));
      if(i && last!==-1) faces.push(last+i-1,last+i,row+i,row+i,row+i-1,last+i-1);
    }
    last=row;
  }
  function body(part:number,profile:number[][]) {
    last=-1;
    for(const [y,r] of profile) ring(part,y,a=>{
      const ripple=1+.013*cos(3*a+y*7+index)+.009*sin(5*a+3*y);
      return new V(r*ripple*sin(a),y+.005*sin(4*a+index),r*ripple*cos(a));
    });
  }
  body(0,[[-.36,0],[-.36,.214],[-.347,.235],[-.312,.235],[-.285,.25],[-.25,.299]]);
  body(1,[[-.25,.299],[-.2,.327],[-.12,.346],[-.03,.35],[.06,.337],[.115,.314],[.159,.273]]);
  body(0,[[.159,.273],[.173,.253],[.218,.25],[.232,.277],[.251,.285],[.277,.281],
    [.289,.265],[.285,.232],[.252,.219],[.142,.216]]);
  function sweep(part:number,points:THREE.Vector3[],radius:(t:number)=>number,steps=24) {
    last=-1;
    const path=new THREE.CatmullRomCurve3(points),frame=path.computeFrenetFrames(steps,false);
    for(let j=0;j<=steps;j++) {
      const t=j/steps,p=path.getPointAt(t),r=radius(t);
      ring(part,t,a=>p.clone().addScaledVector(frame.normals[j],r*cos(a))
        .addScaledVector(frame.binormals[j],r*sin(a)));
    }
  }
  for(const s of [-1,1]) sweep(0,[new V(s*.258,.137,0),new V(s*.408,.159,0),
    new V(s*.444,.036,0),new V(s*.33,-.086,0)],t=>.031+.011*cos(t*2*PI),12);
  // A narrow bead of oil hangs just over the rolled rim.
  last=-1;
  for(let j=0;j<=18;j++) {
    const t=j/18;
    ring(2,t,a=>{
      const r=.235*(1-t),ridge=.016*sin(5*a+13*t)+.007*cos(13*a+21*t);
      return new V(r*sin(a)+.066*t*t,.278+r*ridge+.107*t**3+.022*sin(t*PI*2)+ridge*t*(1-t),
        r*cos(a)-.054*t*t);
    });
  }
  for(const [a,l] of [[.47,.17],[.89,.064],[3.42,.226]]) {
    const drip=(r:number,y:number)=>new V(r*sin(a),y,r*cos(a));
    const end=.164-l;
    const radius=(y:number)=>.355-.111*THREE.MathUtils.clamp((y+.032)/.24,0,1)**2;
    sweep(2,[drip(.181,.278),drip(.254,.298),drip(.286,.269),drip(.265,.208),
      drip(.278,.154),drip(radius(end+.036),end+.036),drip(radius(end),end),drip(radius(end),end-.012)],
      t=>.012+.006*cos(7*t)-.017*Math.pow(t,30),18);
  }
  const axis=new V(-.42,.86,.19).normalize(),across=new V(.89,.45,0).normalize();
  const broad=new V().crossVectors(axis,across).normalize();
  function brush(part:number,profile:number[][]) {
    last=-1;
    for(const [y,w,d] of profile) ring(part,y,a=>new V(-.065,.19,.045).addScaledVector(axis,y)
      .addScaledVector(across,w*cos(a)).addScaledVector(broad,d*sin(a)));
  }
  brush(3,[[0,.018,.018],[.34,.023,.023],[.407,.037,.028]]);
  brush(4,[[.403,.039,.03],[.423,.04,.03],[.486,.047,.018],[.502,.047,.018]]);
  brush(5,[[.5,.047,.017],[.552,.053,.019],[.602,.051,.014]]);
  brush(2,[[.599,.052,.015],[.635,.048,.014],[.657,.027,.006],[.661,0,0]]);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('finish',new THREE.Float32BufferAttribute(st,4));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

export function oilPot(i:number,color:number=oils[i].color) {
  const material=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms:{uOil:{value:new THREE.Color(color)},uLandscape:{value:null}},
    vertexShader:`
      attribute vec4 finish;
      varying vec3 surface,n,eye;
      void main(){
        surface=vec3(finish.xy,finish.w>0. ? 2.+finish.w : finish.z);
        vec4 p=modelViewMatrix*vec4(position,1.);
        n=normalMatrix*normal;
        eye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform vec3 uOil;
      ${vividDepth}
      varying vec3 surface,n,eye;
      void main(){
        if(occluded()) discard;
        vec3 N=normalize(n),V=normalize(eye);
        if(dot(N,V)<0.) N=-N;
        vec3 L=normalize(vec3(-.52,.68,.55)),R=reflect(-V,N);
        float sun=max(dot(N,L),0.);
        float rim=pow(max(0.,1.-dot(N,V)),3.);
        float glint=pow(max(0.,dot(R,L)),32.);
        float u=surface.x,y=surface.y;
        float grain=sin(u*137.+sin(y*46.))*sin(y*343.+sin(31.*u));
        vec3 umber=vec3(.24,.069,.024),honey=vec3(.66,.322,.084);
        vec3 col=mix(umber,honey,.52+.14*sin(y*201.+sin(u*55.)));
        if(surface.z<.5) {
          if(y>.17 && y<.226) col=mix(umber,honey,.53+.29*sin(680.*y+u*161.));
        } else if(surface.z<1.5) {
          // Cobalt slip, hand-painted ochre lines and a wreath of leaves.
          float h=(y+.25)/.409;
          vec2 p=vec2(fract(u*12.)-.5,h-.5);
          float a=6.283*p.x;
          float vine=abs(p.y-.094*sin(a));
          vec2 leaf=vec2(p.x+.12,p.y-.13-.53*p.x)*vec2(4.6,10.);
          float stroke=min(vine*43.,length(leaf));
          float edge=abs(p.y);
          vec3 slip=uOil*.58;
          col=mix(uOil*1.23,vec3(1.,.86,.52),1.-smoothstep(.82,1.11,stroke));
          if(edge>.27) col=edge<.30 || edge>.44 ? honey : slip;
          if(abs(p.x-.24)<.046 && abs(p.y+.16)<.06) col=umber;
        } else if(surface.z<2.5) {
          col=uOil*(.9+.13*sun+.032*grain)+vec3(.94,.92,.74)*(.39*glint+.07*rim);
        } else if(surface.z<3.5) col=umber*(1.+.24*sin(u*58.+y*8.));
        else if(surface.z<4.5) col=mix(umber,honey,.54+.34*sin(471.*y));
        else col=vec3(.93,.72,.43)*(.87+.12*sin(115.*u));
        if(abs(surface.z-1.)<.1) col=col*(.84+.29*sun+.048*grain)+.21*glint+.085*rim;
        else if(abs(surface.z-2.)>.1) col=col*(.52+.54*sun+.047*grain)+.16*glint+.085*rim;
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.Mesh(vessel(i),material);
  mesh.name=['钴蓝','麦金','星白'][i]+' · 陶彩盏';
  mesh.layers.set(2);
  return mesh;
}
