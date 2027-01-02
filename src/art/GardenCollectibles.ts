import * as T from 'three';
import { vividDepth } from '../shaders/Vivid';
import type { Pigment } from '../gameplay/Pigments';

// Cast tin, lacquer and wet paint are shaded in the destination colour space
// with their own key light. An overcast sky cannot turn the labels grey.
export function paintTube(_i:number,p:Pigment) {
  function finish(color:number,oil=false,label=false) {
    return new T.ShaderMaterial({
      uniforms:{uLandscape:{value:null},base:{value:new T.Color(color)},oil:{value:+oil},label:{value:+label}},
      vertexShader:`
        varying vec3 n,eye;
        varying vec2 st;
        void main(){
          vec4 v=modelViewMatrix*vec4(position,1.);
          st=uv;
          n=normalMatrix*normal;
          eye=-v.xyz;
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        ${vividDepth}
        varying vec3 n,eye;
        varying vec2 st;
        uniform vec3 base;
        uniform float oil,label;
        void main(){
          if(occluded()) discard;
          vec3 N=normalize(n),V=normalize(eye),L=normalize(vec3(-.58,.63,.66));
          float sun=max(dot(N,L),0.);
          float rim=pow(1.-clamp(dot(N,V),0.,1.),3.);
          vec3 halfLight=L+V;
        float glint=pow(clamp(dot(N,halfLight)/max(length(halfLight),1.e-5),0.,1.),40.);
          float grain=sin(137.*st.x+sin(38.*st.y))*sin(169.*st.y+st.x*19.);
          vec3 col=base*(mix(.4+.71*sun,.77+.5*sun,oil)+.042*grain);
          if(label>.5){
            // A small water-lily seal stamped on the coloured paper.
            vec2 p=vec2((fract(st.x*4.)-.5)*.83,st.y-.5);
            float circle=length(p);
            vec3 foil=vec3(.99,.716,.258);
            if(circle<.19) col*=.44;
            float line=abs(circle-.19)-.007;
            p.y+=.089;
            for(int i=-2;i<=2;i++){
              float a=float(i)*.579;
              vec2 b=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
              float leaf=abs(b.x)-.036*sin(16.*clamp(b.y,0.,.196));
              line=min(line,max(leaf,abs(b.y-.098)-.098));
            }
            col=mix(col,foil,1.-smoothstep(-.006,.009,line));
          }
          float streak=pow(max(0.,dot(N,normalize(vec3(-.43,.12,.9)))),34.);
          col+=vec3(1.,.94,.78)*(.53*glint+.16*rim+streak*mix(.25,.069,label));
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`
    });
  }
  const shell=new T.Mesh(new T.CylinderGeometry(.167,.167,.69,32,18),finish(0xffefd1));
  shell.name='吉维尼 · '+p.name;
  const pos=shell.geometry.attributes.position;
  for(let j=0;j<pos.count;j++) {
    const x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j);
    const f=T.MathUtils.smoothstep(y,.12,.34);
    pos.setXYZ(j,x*(1+.37*f),y,z*(1-.91*f)+.005*Math.sin(39*y+15*x));
  }
  shell.geometry.computeVertexNormals();
  const lacquer=finish(p.color,true),brass=finish(0xe7b75d);
  function trim(y:number,r:number,h:number,m:T.ShaderMaterial) {
    const band=new T.Mesh(new T.CylinderGeometry(r,r,h,32),m);
    band.position.y=y;
    shell.add(band);
    return band;
  }
  trim(-.049,.174,.33,finish(p.color,true,true));
  for(const y of [-.226,.13,-.342]) trim(y,.175,.018,brass);
  for(const y of [-.184,.086]) trim(y,.175,.007,brass);
  trim(-.376,.122,.068,brass);
  trim(-.442,.084,.088,finish(0x493046));
  trim(-.478,.086,.023,brass);
  trim(.344,.239,.056,brass).scale.z=.155;
  const drop=new T.Mesh(new T.SphereGeometry(.076,24,16),lacquer);
  drop.position.y=-.552;
  drop.scale.y=1.48;
  shell.add(drop);
  shell.traverse(o=>o.layers.set(2));
  return shell;
}

// Folded petals with a pale centre, saturated backs and a hairline of gold.
// The flower remains rooted in the pool as the bead breathes above it.
export function morningDew() {
  const flower=new T.Group();
  flower.name='粉莲 · 掬荷露';
  const xyz:number[]=[],col:number[]=[],index:number[]=[],uv:number[]=[];
  const ivory=new T.Color(0xfff8e5),blush=new T.Color(),gold=new T.Color(0xffcf68);
  for(let i=0;i<21;i++) {
    const inner=i>=12,a=i*2.39996,first=xyz.length/3;
    const tip=new T.Color(inner?0xffb6ce:0xff719b);
    for(let j=0;j<=10;j++) for(let k=-3;k<=3;k++) {
      const u=j/10,v=k/3;
      uv.push(u,v);
      const w=(inner?.108:.145)*Math.sin(Math.PI*u)**.74*v;
      const r=.025+u*(inner?.315:.58)+.025*Math.sin(i*12)*u;
      const h=.072+u*(inner?.22:.061)+u*u*(.097+.035*Math.sin(i))+.36*w*v;
      xyz.push(r*Math.cos(a)-w*Math.sin(a),h,r*Math.sin(a)+w*Math.cos(a));
      blush.copy(gold).lerp(ivory,Math.min(1,u*3.5)).lerp(tip,u*.88+.11*v*v);
      blush.multiplyScalar(.64+.34*u+.16*v+.08*Math.sin(a));
      col.push(blush.r,blush.g,blush.b);
      const n=first+j*7+k+3;
      if(j && k>-3) index.push(n-8,n-1,n,n-8,n,n-7);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  const petals=new T.Mesh(geo,new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,uniforms:{uLandscape:{value:null}},
    vertexShader:`
      varying vec3 tint;
      varying vec2 petal;
      void main(){petal=uv;tint=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      ${vividDepth}
      varying vec3 tint;
      varying vec2 petal;
      void main(){
        if(occluded()) discard;
        float edge=smoothstep(.84,1.,abs(petal.y));
        float veins=sin(petal.y*31.+sin(6.*petal.x))*sin(petal.y*16.+petal.x);
        vec3 c=tint*(.84+.086*veins+.17*petal.x);
        c+=vec3(.31,.18,.075)*edge;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  petals.position.y=-.74;
  const bead=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{uLandscape:{value:null},time:{value:0}},
    vertexShader:`
      varying vec2 q;
      uniform float time;
      void main(){
        vec4 v=modelViewMatrix*vec4(0.,0.,0.,1.);
        q=position.xy*3.4;
        v.xy+=position.xy*clamp(-v.z*.037,1.,1.72);
        v.y+=.054*sin(time*2.)+.063;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      ${vividDepth}
      varying vec2 q;
      uniform float time;
      float shine(vec2 d){
        vec2 a=abs(d);
        return exp(-10.*length(a)-185.*a.x*a.y);
      }
      void main(){
        if(occluded()) discard;
        // Tangent from the crown to the round belly, tapered at its tip.
        vec2 p=vec2(q.x,q.y+.29);
        float y=clamp((p.y-.31)/1.15,0.,1.);
        float d=p.y<.31 ? length(p)-.68 : abs(p.x)-.605*pow(max(0.,1.-y),1.31);
        d=max(d,p.y-1.46);
        float aa=max(.002,fwidth(d));
        float mask=1.-smoothstep(-aa,aa,d);
        float rim=1.-smoothstep(.016,.083,-d);
        vec3 c=mix(vec3(.014,.073,.239),vec3(.016,.77,.83),smoothstep(-.5,.47,-p.y+.23*p.x));
        c=mix(c,vec3(.35,1.,.94),smoothstep(.24,1.57,p.y));
        c+=vec3(.24,.61,.46)*exp(-33.*pow(abs(length(p-vec2(.12,.086))-.51),2.));
        c=mix(c,vec3(.79,1.,.96),rim);
        c=mix(c,vec3(.006,.175,.26),smoothstep(-.027,0.,d)*.81);
        vec2 spot=(p-vec2(-.296,.18))*vec2(1.27,.72);
        spot.x-=.47*spot.y;
        c+=vec3(1.3)*(1.-smoothstep(.078,.126,length(spot)));
        c+=vec3(.9,.98,1.)*(1.-smoothstep(.021,.06,length(p-vec2(-.173,.392))));
        float flare=shine((p-vec2(.41,-.33))*vec2(.65,.46))*(.69+.31*sin(3.*time));
        float glint=shine((q-vec2(-.58,.59+.055*sin(2.*time)))*vec2(.81,.54));
        float halo=.35*exp(-3.8*max(0.,d))*max(0.,1.-dot(q,q)*.32);
        vec3 rgb=mix(vec3(.15,.91,.88),c,mask);
        rgb=mix(rgb,vec3(1.,.978,.79),min(1.,3.*(flare+glint)));
        gl_FragColor=vec4(rgb,max(mask,min(1.,halo+3.*(flare+glint))));
        #include <colorspace_fragment>
      }`
  }));
  bead.frustumCulled=false;
  flower.add(petals,bead);
  flower.traverse(o=>o.layers.set(2));
  return {flower,clock:bead.material.uniforms.time};
}
