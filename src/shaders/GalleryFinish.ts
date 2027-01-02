import * as T from 'three';

// Material coordinates are metres, including on the long instanced rails.
// Each finish uses the same noise lattice without fetching an external map.
export const grainGLSL=/* glsl */`
  float speck(vec2 p) {
    vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float tooth(vec2 p) {
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(speck(i),speck(i+vec2(1,0)),f.x),
               mix(speck(i+vec2(0,1)),speck(i+1.),f.x),f.y);
  }
  float thread(float a) {
    return sin(a)*(1.-smoothstep(1.1,3.6,fwidth(a)));
  }
`;

type Dimmer=T.IUniform<number>;

export function plaster(house:Dimmer,frames:T.Vector4[]) {
  // Each vector is the centre and outside half-extent of an actual frame.
  return new T.ShaderMaterial({
    uniforms:{house,frames:{value:frames}},
    vertexShader:`
      varying vec2 pos;
      void main(){
        pos=(modelMatrix*vec4(position,1.)).xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${grainGLSL}
      varying vec2 pos;
      uniform vec4 frames[${frames.length}];
      uniform float house;
      void main(){
        vec2 p=pos;
        float pool=0.,shade=1.;
        for(int i=0;i<${frames.length};i++) {
          vec4 frame=frames[i];
          vec2 q=p-frame.xy;
          float size=frame.z;
          float run=6.87-p.y;
          float r=max(.3,.72+.39*run)*mix(.69,1.,step(2.,size));
          vec2 ellipse=vec2(q.x/r,(p.y-4.16)/2.6);
          pool+=mix(.38,1.,step(2.,size))*exp(-1.35*dot(ellipse,ellipse))*(1.-smoothstep(6.12,6.94,p.y));
          vec2 gap=abs(q+vec2(-.015,.117))-frame.zw;
          float d=max(gap.x,gap.y);
          shade*=.29+.71*smoothstep(-.083,.29,d);
        }
        float lime=tooth(p*4.)-.5;
        float scuff=tooth(p*21.+.54*lime)-.5;
        float nap=(tooth(p*72.)-.5)*(1.-smoothstep(.008,.024,length(fwidth(p))));
        vec3 wall=vec3(.005,.013,.022)+vec3(.011,.019,.024)*smoothstep(.18,5.4,p.y);
        wall+=vec3(.24,.145,.066)*pool;
        wall*=1.-.74*smoothstep(5.92,7.45,p.y);
        wall*=1.+.09*lime+.127*scuff+.32*nap;
        float dado=min(abs(p.y-.39),abs(5.91-p.y));
        float pier=min(abs(abs(p.x)-3.05),abs(abs(p.x)-8.19));
        shade*=1.-.58*exp(-8.*dado);
        shade*=1.-.53*exp(-9.*pier)*(1.-smoothstep(5.73,6.,p.y));
        gl_FragColor=vec4(wall*shade*(1.-.82*house),1.);
        #include <colorspace_fragment>
      }`,
  });
}

// The six stepped mouldings share one draw. gl_InstanceID identifies the
// course and the axis of the woodwork regardless of the hanging angle.
export function gilt(house:Dimmer,hero:boolean) {
  return new T.ShaderMaterial({
    uniforms:{house,hover:{value:0},scale:{value:hero?1:.49}},
    vertexShader:`
      varying vec3 point,face,base;
      varying vec2 cut;
      flat out int course;
      void main(){
        vec4 p=instanceMatrix*vec4(position,1.);
        bool upright=gl_InstanceID%2==0;
        float signSide=sign(upright?instanceMatrix[3].x:instanceMatrix[3].y);
        cut=upright ? vec2(p.y,position.x*signSide) : vec2(p.x,position.y*signSide);
        course=gl_InstanceID/4;
        point=p.xyz;
        face=normal;
        base=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:`
      ${grainGLSL}
      varying vec3 point,face,base;
      varying vec2 cut;
      flat in int course;
      uniform float house,scale,hover;
      void main(){
        float along=cut.x/scale,t=cut.y+.5;
        float broad=tooth(point.xy*6.7);
        float pit=tooth(point.xy*81.);
        float warm=clamp(.62+.154*point.y+.16*broad,.24,1.);
        float light=exp(-.36*point.x*point.x)*smoothstep(-1.4,2.31,point.y);
        float glint=.5+.5*sin(5.6*along+point.x+1.57*broad);
        // A burnished sight edge, pearl string and chased laurel on the
        // outer ogee. Fade the small cuts before they collapse to a pixel.
        float beat=thread(along*86.);
        float leaf=thread(53.*along-5.5*abs(t-.49)+.61*beat);
        float roll=sin(3.14159*t);
        float ridge=smoothstep(.09,.28,t)*(1.-smoothstep(.58,.98,t));
        float tool=course==2 ? beat : course==5 ? leaf : 0.;
        float edge=1.-smoothstep(.02,.15+min(.28,fwidth(t)),min(t,1.-t));
        float relief=.25+.55*roll+.24*ridge+.36*tool*roll-.16*edge;
        float peak=exp(-68.*pow(abs(t-.31+.072*tool),2.));
        if(course==0) { relief=.31;peak=0.; }
        if(course==4) relief*=.56+.26*beat;
        float angle=.39+.61*max(0.,dot(face,vec3(-.38,.76,.67)));
        float leafLight=max(.04,relief)*angle*(.56+warm+.44*light)*(.73+.38*pit+.12*broad);
        vec3 rgb=base*leafLight;
        float polish=(.12+.42*light+.32*glint+.16*warm)*peak*(.42+.82*pit);
        rgb+=vec3(1.,.709,.32)*polish*max(0.,face.z)*smoothstep(.038,.36,base.r)*scale;
        rgb+=vec3(.065,.051,.033)*max(0.,face.y);
        // Pick up light on the gilding itself, without tinting the artwork.
        rgb+=hover*vec3(.42,.24,.075)*(.14+.45*peak+.22*ridge)*max(0.,face.z);
        rgb*=1.-.71*house;
        gl_FragColor=vec4(rgb/(1.+.49*rgb),1.);
        #include <colorspace_fragment>
      }`,
  });
}

// Narrow diffusion glass under each picture light. The halo is depth
// tested in room space, so walking behind a column masks it naturally.
export function pictureLights(house:Dimmer,frames:T.Vector4[]) {
  const lens=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    uniforms:{house},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform float house;
      void main(){
        float t=max(0.,abs(st.x)-.196);
        float d=length(vec2(t*1.7,st.y));
        float slit=1.-smoothstep(.008,.022+min(.014,fwidth(d)),d);
        float glow=exp(-19.*d);
        float beam=exp(-9.*abs(st.y)-36.*t*t)*smoothstep(.02,.11,-st.y);
        float power=(.81*slit+.27*glow+.085*beam)*(1.-.95*house);
        gl_FragColor=vec4(1.,.793,.482,power);
        #include <colorspace_fragment>
      }`,
  }),frames.length);
  lens.name='画灯 · 磨砂玻璃';
  const matrix=new T.Matrix4();
  frames.forEach(({x,z},i)=>lens.setMatrixAt(i,matrix.makeScale(1.75*z,1.54,1).setPosition(x,5.391,.344)));
  return lens;
}

export function woodwork(house:Dimmer) {
  const paint=new T.MeshPhongMaterial({specular:0x43392b,shininess:29});
  paint.onBeforeCompile=shader=>{
    shader.uniforms.uDim=house;
    shader.vertexShader=`
      varying vec3 place,board;
      varying vec2 bevel;
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        place=(instanceMatrix*vec4(position,1.)).xyz;
        board=instanceMatrix[3].xyz;
        bevel=uv;
      `);
    shader.fragmentShader=`
      ${grainGLSL}
      uniform float uDim;
      varying vec3 place,board;
      varying vec2 bevel;
      `+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 q=place.xy+place.z*vec2(.31,1.);
        vec2 d=min(bevel,1.-bevel);
        float lip=1.-smoothstep(.012,.089,min(d.x,d.y));
        float fibre=tooth(q*27.);
        float light=1.-.79*uDim;
        if(abs(board.y-.51)<.001 && abs(board.z-6.4)<.45) {
          vec2 p=place.xz+vec2(0.,board.z*4.57+place.y);
          float warp=tooth(p*vec2(1.2,7.));
          float rings=thread(217.*p.y+7.*warp+2.*sin(3.*p.x));
          float ray=tooth(p*vec2(4.,112.)+warp*1.46);
          outgoingLight*=vec3(.69,.58,.52)*(.52+.51*ray+.26*warp+.132*rings+.26*fibre);
          outgoingLight+=vec3(.075,.041,.017)*lip*light;
        }else{
          float brass=step(.27,diffuseColor.r);
          outgoingLight*=mix(vec3(.67,1.04,1.13),vec3(1.08,.96,.77),brass)*(.82+.22*fibre);
          float wash=.53+.47*cos(2.43*place.x+place.z*.84);
          outgoingLight+=(vec3(.009,.016,.02)+brass*vec3(.146,.075,.019))*
            (.42+wash+.35*lip)*light*smoothstep(.02,.92,place.y);
        }
        float ledge=exp(-11.*abs(place.y-5.99))*(1.-smoothstep(-.25,.69,place.z));
        outgoingLight+=vec3(.203,.11,.038)*ledge*light*(.34+.66*fibre);
        outgoingLight=outgoingLight/(1.+.83*outgoingLight);
        #include <opaque_fragment>
      `);
  };
  return paint;
}
