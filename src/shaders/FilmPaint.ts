import * as THREE from 'three';

// The field is in plate coordinates, bottom left at the origin. Its doubled
// angle encodes a line (the direction of a cut in the oil) without a ±π seam.
// B stores when the brush reaches this point, A stores relief.
const width=384,height=288;
const {sin,cos,hypot,atan2}=Math;
const {clamp,lerp,smoothstep}=THREE.MathUtils;

export function deposition(x:number,y:number) {
  // Follow the morning star up into the great current. Fold back in the
  // opposite direction along the ridge. The church windows dry last.
  const dx=(x-.358)*1.333,dy=y-.476;
  const river=y+.068*sin(8*x+1.2)+.023*sin(17*x+5*y);
  const wave=hypot(dx,dy)+.055*sin(12*river+6*x);
  const sky=.109+.51*wave+.051*cos(9*x+7*y);
  const land=.587+.285*(1-y*2.05)+.049*sin(x*8+7*y)+.045*x;
  const cypress=1-smoothstep(Math.abs(x-.202-.04*sin(y*6)),.012,.052+.08*(1-y));
  const ground=lerp(land,.55+.29*(1-y),cypress);
  const split=smoothstep(river,.23,.47);
  return clamp(lerp(ground,sky,split)+.015*sin(27*river+5*x),.094,.89);
}

export function brushField(luma:Float32Array) {
  const data=new Uint8Array(width*height*4);
  const xx=new Float32Array(luma.length),xy=new Float32Array(luma.length);
  for(let j=1;j<height-1;j++) for(let i=1;i<width-1;i++) {
    const k=i+width*j;
    const dx=luma[k+1]-luma[k-1],dy=luma[k+width]-luma[k-width];
    xx[k]=dy*dy-dx*dx;
    xy[k]=-2*dx*dy;
  }
  // The triangular 11x11 tensor filter is separable. Keep the horizontal
  // sums in double precision so the last angle quantisation stays stable.
  const rowX=new Float64Array(luma.length),rowY=new Float64Array(luma.length);
  for(let j=1;j<height-1;j++) for(let i=0;i<width;i++) {
    const k=i+j*width;
    for(let h=Math.max(1,i-5);h<=Math.min(width-2,i+5);h++) {
      const n=h+j*width,w=6-Math.abs(h-i);
      rowX[k]+=xx[n]*w; rowY[k]+=xy[n]*w;
    }
  }
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    const k=i+j*width,x=(i+.5)/width,y=(j+.5)/height;
    let a=0,b=0;
    for(let v=Math.max(1,j-5);v<=Math.min(height-2,j+5);v++) {
      const n=i+v*width,w=6-Math.abs(v-j);
      a+=rowX[n]*w; b+=rowY[n]*w;
    }
    const r=127/Math.max(.0001,hypot(a,b));
    data[k*4]=Math.round(128+a*r);
    data[k*4+1]=Math.round(128+b*r);
    data[k*4+2]=Math.round(deposition(x,y)*255);
    const d=i && j ? luma[k]-luma[k-width-1] : 0;
    data[k*4+3]=clamp(128+d*1.6,0,255);
  }
  const map=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

function analyse(art:THREE.Texture) {
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(art.image,0,0,width,height);
  const rgba=ctx.getImageData(0,0,width,height).data;
  canvas.width=canvas.height=0;
  const luma=new Float32Array(width*height);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const k=4*(x+(height-y-1)*width);
    luma[x+y*width]=rgba[k]*.26+rgba[k+1]*.61+rgba[k+2]*.13;
  }
  return brushField(luma);
}

export function bristleGeometry(map:THREE.DataTexture) {
  const data=map.image.data as Uint8Array;
  const g=new THREE.InstancedBufferGeometry();
  // Two triangles per mark. Curvature, taper, grooves and the split tip
  // live in the fragment stage, so the flat part needs no tessellation.
  g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const count=width*height/4;
  const brush=new THREE.InstancedBufferAttribute(new Float32Array(count*4),4);
  const ink=new THREE.InstancedBufferAttribute(new Float32Array(count*4),4);
  let seed=188906;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for(let n=0;n<count;n++) {
    const i=n%(width/2),j=Math.floor(n/(width/2));
    const x=(i+random())*2/width,y=(j+random())*2/height;
    const k=4*(Math.floor(x*width)+width*Math.floor(y*height));
    const theta=.5*atan2(data[k+1]-128,data[k]-128);
    // Orient tangents consistently around the two eyes of the current.
    let tx=cos(theta),ty=sin(theta);
    const small=x>.606 && x<.81 && y<.64;
    const dx=x-(small ? .683 : .51),dy=y-(small ? .528 : .673);
    if((ty*dx*1.333-tx*dy)*(small ? -1 : 1)>0) { tx=-tx; ty=-ty; }
    brush.setXYZW(n,x,y,tx,ty);
    ink.setXYZW(n,data[k+2]/255,random(),random(),random());
  }
  g.setAttribute('aBrush',brush);
  g.setAttribute('aInk',ink);
  g.instanceCount=count;
  return g;
}

// All depth samples come from the current camera, before the projection
// collapses. z is reconstructed in metres for both HDR and LDR renderers.
const depth=/* glsl */`
  uniform vec2 uFilmLens;
  float filmDepth(vec2 p) {
    return uFilmLens.y/(textureLod(uDepth,p,0.).r*2.-1.+uFilmLens.x);
  }
  float foreground(float z) { return 1.-smoothstep(28.,175.,z); }
`;

// The paint leaves the moving brush, loops over the rooftops and is caught
// in the morning star. Both ends follow live projections during the pullback.
function makeFlight(time:THREE.IUniform) {
  const g=new THREE.InstancedBufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const count=g.instanceCount=1320;
  const grain=new THREE.InstancedBufferAttribute(new Float32Array(count*3),3);
  for(let i=0;i<count;i++) grain.setXYZ(i,i/count,(i*.618033989)%1,(i*.754877666)%1);
  g.setAttribute('aGrain',grain);
  const material=new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:false,transparent:true,blending:THREE.AdditiveBlending,
    uniforms:{uFilmTime:time,uEnds:{value:new THREE.Vector4()},uAspect:{value:1}},
    vertexShader:/* glsl */`
      uniform vec4 uEnds;
      uniform float uAspect,uFilmTime;
      attribute vec3 aGrain;
      varying vec2 p;
      varying vec4 color;
      vec2 path(float t,vec2 shape) {
        float wave=sin(t*3.14159);
        vec2 wind=vec2(-.40*sin(6.28318*t+.8),.154+.104*cos(4.*t));
        return mix(uEnds.xy,uEnds.zw,t)+wave*wind/shape;
      }
      void main() {
        vec2 shape=vec2(uAspect,1.);
        float grain=aGrain.y,seed=aGrain.z,lane=aGrain.x;
        float lead=1.-step(.003,lane);
        float raw=(uFilmTime-12.75-1.71*lane)/4.91;
        float t=smoothstep(.0,1.,raw);
        vec2 q=path(t,shape);
        vec2 tan=normalize((path(t+.001,shape)-path(t-.001,shape))*shape);
        vec2 norm=vec2(-tan.y,tan.x);
        float phase=grain*6.283+15.*t+lane*3.;
        float spray=.009+lane*lane*.135;
        float arch=sin(3.14159*t);
        q+=arch*(norm*(.018*sin(phase+19.*t)+spray*cos(phase)*seed)+tan*spray*(grain-.5))/shape;
        float glow=.5+.5*cos(seed*104.+uFilmTime*4.7);
        float width=.002+.005*glow+.005*seed*seed;
        vec2 size=mix(vec2(width*1.81,width),vec2(.083),lead);
        p=position.xy;
        q+=(tan*p.x*size.x+norm*p.y*size.y)/shape;
        gl_Position=vec4(q,0.,1.);
        float weight=smoothstep(0.,.12,raw)*(1.-smoothstep(.83,1.,raw));
        vec3 gold=mix(vec3(1.,.234,.009),vec3(1.,.68,.18),glow);
        color=vec4(mix(gold,vec3(.23,.59,1.),step(.84,grain)),weight*(.11+.32*glow)*(1.-.72*lane));
      }`,
    fragmentShader:/* glsl */`
      varying vec2 p;
      varying vec4 color;
      void main() {
        float d=dot(p,p);
        float core=exp(-18.*d)+.24*exp(-4.5*d);
        gl_FragColor=vec4(color.rgb,core*color.a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.Mesh(g,material);
  mesh.frustumCulled=false;
  return mesh;
}

export class FilmPaint {
  readonly map:THREE.DataTexture;
  readonly strokes:THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  readonly flight:ReturnType<typeof makeFlight>;
  private readonly venus=new THREE.Vector3();

  constructor(art:THREE.Texture,u:Record<string,THREE.IUniform>) {
    this.map=analyse(art);
    this.flight=makeFlight(u.uFilmTime);
    const material=new THREE.ShaderMaterial({
      uniforms:{uGate:u.uGate,uMelt:u.uMelt,uScene:u.uScene,uPainting:u.uPainting,
        uDepth:u.uDepth,uFilmLens:u.uFilmLens},
      transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:/* glsl */`
        attribute vec4 aBrush,aInk;
        uniform highp sampler2D uDepth;
        uniform sampler2D uScene,uPainting;
        uniform float uMelt;
        uniform vec2 uGate;
        varying vec4 pigment;
        varying vec4 edge;
        ${depth}
        void main(){
          vec2 st=aBrush.xy;
          vec2 origin=.5+uGate*(st-.5);
          float z=filmDepth(origin);
          float nearEye=foreground(z);
          float age=uMelt-aInk.x-.036*nearEye-.067*(aInk.y-.5);
          if(age<-.112 || age>.155) {gl_Position=vec4(2.,2.,2.,1.);return;}
          float t=smoothstep(-.112,.155,age);
          float lift=4.*t*(1.-t);
          vec2 axis=aBrush.zw,normal=vec2(-axis.y,axis.x);
          float leaf=step(.93,aInk.w);
          float len=(7.+15.*aInk.z)*(1.+.47*lift)*(1.-.83*leaf);
          float halfWidth=(2.2+3.8*aInk.w)*(.6+.62*lift)*(1.-.67*leaf);
          vec2 q=position.xy;
          // Pull a wet shaving toward the lens, carry it along the measured
          // tangent, then press it onto the same point in the flat canvas.
          vec2 offset=axis*(len*q.x+lift*(1.-t)*(23.+74.*aInk.y));
          offset+=normal*(q.y*halfWidth+lift*(aInk.z-.5)*(13.+leaf*187.));
          offset+=vec2(0.,leaf*lift*52.);
          float distanceToEye=mix(z,55.,t);
          float w=distanceToEye*(1.-lift*(.021+.023*nearEye+.093*leaf));
          vec2 xy=(origin*2.-1.)*distanceToEye+2.*uGate*offset/vec2(1152.,864.)*distanceToEye;
          gl_Position=vec4(xy,0.,w);
          vec3 oil=textureLod(uPainting,st,1.15).rgb;
          vec3 live=textureLod(uScene,origin,0.).rgb;
          vec3 hue=mix(live,oil,smoothstep(.04,.64,t));
          float light=smoothstep(.915,.99,aInk.y);
          vec3 enamel=mix(vec3(.095,.36,.96),vec3(1.,.51,.055),step(.53,aInk.z));
          hue=mix(hue,enamel,light*.64);
          hue+=vec3(.043,.092,.133)*lift*aInk.z;
          hue=mix(hue,vec3(1.75,1.12,.34),leaf);
          float cover=smoothstep(-.112,-.02,age)*(1.-smoothstep(.032,.155,age));
          pigment=vec4(hue,cover*(1.-smoothstep(.93,1.,uMelt)));
          edge=vec4(q,aInk.y,aInk.z);
        }
      `,
      fragmentShader:/* glsl */`
        varying vec4 pigment;
        varying vec4 edge;
        void main(){
          float x=edge.x;
          float y=edge.y+(edge.z-.5)*x*x*1.16+.056*sin(5.*x+edge.w*31.);
          float groove=sin(16.*y+1.42*x+edge.w*77.);
          float cut=abs(y)+.95*x*x+.115*groove;
          float alpha=(1.-smoothstep(.46,.996,cut))*pigment.a;
          float lip=1.-smoothstep(.02,.23,abs(y+.38));
          vec3 rgb=pigment.rgb*(.81+.16*groove+.22*edge.w+.44*lip);
          rgb+=vec3(.21,.175,.11)*lip*(.3+.7*edge.w);
          gl_FragColor=vec4(rgb,alpha*.92);
          #include <colorspace_fragment>
        }
      `,
    });
    this.strokes=new THREE.Mesh(bristleGeometry(this.map),material);
    this.strokes.frustumCulled=false;
  }

  follow(camera:THREE.PerspectiveCamera,tip:THREE.Vector3,registration:number,gate:THREE.Vector2) {
    tip.project(camera);
    const mark=this.venus.set(-.214,.118,-1).add(camera.position).project(camera);
    const u=this.flight.material.uniforms;
    u.uAspect.value=camera.aspect;
    u.uEnds.value.set(tip.x,tip.y,lerp(mark.x,(2*413/1152-1)*gate.x,registration),
      lerp(mark.y,(1-2*453/864)*gate.y,registration));
  }

  dispose() {
    this.map.dispose();
    this.flight.material.dispose();
    this.flight.geometry.dispose();
    this.strokes.material.dispose();
    this.strokes.geometry.dispose();
  }
}

export const transfer=/* glsl */`
  uniform sampler2D uFlow;
  uniform float uMount;
  uniform vec4 uEcho;
  uniform vec2 uFilmSize,uCenter;
  ${depth}

  vec3 varnish(vec2 uv) {
    vec2 over=abs(uv-.5)-.5;
    float d=max(over.x,over.y);
    vec3 color=texture2D(uPainting,clamp(uv,0.,1.)).rgb;
    if(d<-.02 || (uMount==1. && d<0.)) return color;
    // Keep the true uncropped plate. In the overscan only, a few streaks
    // of peripheral colour recede into the velvet of the exhibition wall.
    vec2 p=uv*vec2(1.333,1.);
    p.y+=.065*sin(7.*p.x+3.*p.y)+.013*cos(21.*p.x-6.*p.y);
    vec2 marks=daubs(p*vec2(9.,68.))+.55*daubs(p*vec2(23.,133.));
    float textureGrain=noise2(p*vec2(6.,31.))+.84*marks.x+.15*marks.y;
    vec2 sampleAt=clamp(uv,.018,.982);
    float drag=clamp(d+.02,0.,.14);
    float side=smoothstep(-.15,.15,uv.x-.5)*2.-1.;
    sampleAt+=drag*vec2(.58*(textureGrain-.5)-side*.32,.57*(textureGrain-.5));
    sampleAt.y-=drag*side*(.52*sin(11.*uv.y)+.13*cos(29.*uv.y));
    vec3 lap=textureLod(uPainting,clamp(sampleAt,.015,.985),1.33).rgb;
    vec2 wall=(vTex-vec2(.31,.93))*vec2(1.44,1.);
    float pool=exp(-2.6*dot(wall,wall));
    vec2 dust=vTex*uFilmSize/132.;
    vec2 mote=fract(dust)-.1-.8*vec2(hash21(floor(dust)+1.2),hash21(floor(dust)-.31));
    float spark=exp(-7900.*dot(mote,mote))*smoothstep(.45,.98,hash21(floor(dust)));
    vec3 velvet=mix(vec3(.002,.005,.014),vec3(.015,.052,.084),pool*(.9+.16*textureGrain));
    velvet+=vec3(.21,.142,.063)*spark;
    float weight=1.-smoothstep(-.02,.19,d);
    vec3 dusk=mix(vec3(.011,.031,.064),vec3(.025,.098,.264),smoothstep(.12,.89,uv.y));
    vec3 oil=mix(dusk*(.53+1.26*textureGrain),lap*(.76+.45*textureGrain),weight);
    vec3 shade=mix(oil,velvet,uMount);
    float feather=smoothstep(-.02,-.009,d);
    return mix(color,shade,mix(feather,step(0.,d),uMount));
  }

  float lamp(vec2 diff) {
    return exp(-dot(diff,diff));
  }

  // Work in the original canvas coordinates even when the page is resized.
  vec3 illuminate(vec3 rgb,vec2 uv) {
    vec2 p=vec2(uv.x,1.-uv.y);
    vec2 star=(p-vec2(.3585,.5243))*vec2(18.,13.5);
    float glow=uEcho.x*(.62*lamp(star)+.43*lamp(.49*star));
    // Let the gold paint catch the light, preserving the blue roof lines.
    float ochre=smoothstep(.035,.38,rgb.r+.29*rgb.g-.25*rgb.b);
    glow+=uEcho.y*(lamp((p-vec2(.49,.82))*vec2(21.,18.))
      +lamp((p-vec2(.59,.78))*vec2(22.,16.))
      +lamp((p-vec2(.69,.84))*vec2(17.,13.))
      +lamp((p-vec2(.37,.85))*vec2(21.,19.)))*(.062+.63*ochre);
    glow+=uEcho.w*.6*lamp((p-vec2(.57,.72))*vec2(30.,10.));
    vec2 q=mat2(.993,.122,-.122,.993)*(p-.5);
    float bars=min(abs(fract(q.x*5.)-.5),5.*abs(q.y+.14));
    rgb*=1.-.38*uEcho.z*(1.-smoothstep(.027,.093,bars));
    return rgb+(1.-rgb)*vec3(1.,.61,.19)*glow;
  }

  // The moulding shares its sub-pixel edge with the painting. Compute the
  // mitres and a raking highlight in screen space in the existing lens pass.
  vec3 mountedPlate() {
    vec2 uv=.5+(vTex-uCenter)/uGate;
    vec3 rgb=varnish(uv);
    if(uMount==0.) return rgb;
    vec2 screen=uFilmSize;
    vec2 edge=(abs(uv-.5)-.5)*uGate*screen;
    float rim=clamp(.0154*min(screen.x,screen.y),7.,24.);
    float d=max(edge.x,edge.y)/rim;
    if(d<0. && dot(uEcho,uEcho)>0.) rgb=illuminate(rgb,uv);
    float shadow=exp(-.48*max(0.,d-1.))*smoothstep(.88,1.1,d);
    float inset=exp(5.*min(0.,d))*(1.-step(0.,d));
    rgb*=1.-uMount*(.58*shadow+.44*inset);
    if(d<-.12 || d>1.28) return rgb;
    float line=1./rim;
    float top=edge.x>edge.y ? .56-.31*sign(uv.x-.5) : step(.5,uv.y);
    float glint=.73+.21*sin(6.7*uv.x+2.1*uv.y)+.36*top;
    float height=.072+.28*smoothstep(.36,.94,d);
    height+=.82*exp(-pow(abs(d-.13)*12.,2.))+.44*exp(-pow(abs(d-.33)*18.,2.));
    height+=.79*exp(-pow(abs(d-.91)*16.,2.))+.14*exp(-pow(abs(d-1.09)*22.,2.));
    height*=glint*(.94+.12*texture2D(uLinen,gl_FragCoord.xy/128.).r);
    vec3 gold=vec3(.92,.48,.126)*height+vec3(.11,.17,.26)*height*height;
    float coverage=smoothstep(-line,0.,d)*(1.-smoothstep(1.1,1.1+line,d));
    return mix(rgb,gold,coverage*uMount);
  }

  vec3 layPaint(vec3 live) {
    vec2 uv=.5+(vTex-.5)/uGate;
    vec2 excess=abs(uv-.5)-.5;
    vec2 folded=clamp(uv,.002,.998);
    folded+=min(.066,max(0.,max(excess.x,excess.y)))*clamp(2.*(.5-uv),-1.,1.);
    vec4 field=texture2D(uFlow,folded);
    vec2 axial=field.rg*255.-128.;
    float angle=.5*atan(axial.y,axial.x+.0001);
    vec2 direction=vec2(cos(angle),sin(angle));
    float nearEye=foreground(filmDepth(vTex));
    float age=uMelt-field.b-.036*nearEye;
    float margin=max(excess.x,excess.y);
    age=mix(age,uMelt-.837,smoothstep(.01,.32,margin));
    if(age<-.14) return live;
    vec2 texel=direction/vec2(1152.,864.);
    float touch=smoothstep(-.14,.0,age);
    float settle=1.-smoothstep(.93,1.,uMelt);
    float pressure=touch*(1.-smoothstep(.014,.16,age))*settle;
    float ripple=sin(9.*uv.x+14.*uv.y+24.*age);
    vec2 pitch=uv*vec2(1152.,864.);
    float scuff=texture2D(uLinen,pitch/vec2(917.,529.)).r-.5;
    vec2 shear=texel*pressure*(8.*ripple+scuff*17.);
    if(age<.037) {
      vec3 streak=texture2D(uScene,vTex-uGate*shear).rgb;
      vec3 comb=texture2D(uScene,vTex-uGate*(shear+texel*6.)).rgb;
      live=mix(live,.68*streak+.32*comb,touch*.83);
    }
    vec3 dry=varnish(uv);
    float relief=field.a-.5;
    vec3 pigment=dry;
    if(age<.16 && margin<0.) {
      vec3 wet=texture2D(uPainting,uv+shear).rgb;
      pigment=mix(dry,wet,pressure);
    }
    // A narrow bristle edge passes each pixel once. No global crossfade:
    // wet and dry regions can be metres apart in the same frame.
    float edge=age+.048*scuff+.032*relief;
    vec3 rgb=mix(live,pigment,smoothstep(-.007,.007,edge));
    float ridge=max(0.,relief+.31*scuff);
    rgb*=1.+pressure*(.25+.81*relief+.29*scuff);
    rgb+=vec3(.56,.44,.25)*ridge*pressure;
    float light=exp(-900.*edge*edge)*(.25+.75*max(0.,ripple));
    rgb+=vec3(.19,.12,.035)*light*(.56+ridge)*settle;
    return rgb;
  }

  vec3 exposeFilm(vec3 rgb) {
    float k=smoothstep(.3,1.6,uFilmTime);
    float value=dot(rgb,vec3(.24,.66,.1));
    vec3 deep=mix(vec3(.60,.73,1.03),vec3(1.15,1.055,.93),smoothstep(.012,.46,value));
    vec3 printColor=rgb*deep;
    printColor+=vec3(.002,.005,.012)*(1.-smoothstep(.04,.29,value));
    printColor+=vec3(.058,.023,.004)*smoothstep(.03,.36,rgb.r-rgb.b);
    return mix(rgb,printColor,k*.78);
  }
`;
