import {Mesh,PlaneGeometry,ShaderMaterial,Texture} from 'three';
import {surfaceZ,sheetWidth,sheetHeight,SketchPlan,passes} from './SketchPlan';

export function makePaper(source:Texture,plan:SketchPlan) {
  const material=new ShaderMaterial({
    uniforms:{foliage:{value:0},source:{value:source},marks:{value:plan.paths},styles:{value:plan.styles},
      progress:{value:0},cursor:{value:0},glint:{value:-1},unfold:{value:0}},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform float uPresence,cursor,glint,foliage,unfold;
      uniform vec4 marks[${passes[3]}],styles[${passes[3]}];
      uniform sampler2D source;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      // Drag adjacent colours along the tangent of the actual stroke.
      // The small offset varies per bristle and stays fixed on the page.
      vec3 dragColour(vec2 p,vec2 tangent,float size,float grain) {
        vec2 across=vec2(-tangent.y,tangent.x);
        float hair=dot(p*vec2(1.,.686),across)/size;
        float strand=hash(vec2(floor(hair*10.),.41))-.5;
        vec2 q=p+size*(tangent*strand*.57+across*(.12*strand+.07*(grain-.5)));
        vec2 d=tangent*size;
        vec3 middle=texture2D(source,q).rgb;
        vec3 ends=texture2D(source,q+d).rgb+texture2D(source,q-d).rgb;
        return (.5*middle+.25*ends)*(.98+.21*strand+.05*sin(47.*hair));
      }
      void main(){
        if(uPresence<1. && hash(gl_FragCoord.xy)>uPresence) discard;
        vec2 p=st;
        if(p.x>unfold) discard;
        float grain=hash(floor(p*vec2(512.,370.)));
        float tooth=.5+.5*sin(p.y*737.+sin(p.x*42.));
        vec3 linen=vec3(.92,.817,.63)*(.94+.055*grain+.025*tooth);
        float drawing=0.,groundMask=0.,bodyMask=0.,detail=0.,light=0.,wet=0.;
        vec2 largeDir=vec2(.8,.6),smallDir=largeDir;
        vec2 q=p+.003*vec2(sin(p.y*95.),sin(p.x*71.))+.004*(grain-.5);
        vec2 scale=vec2(1.,.6862745);
        for(int i=0;i<${passes[3]};i++){
          float age=cursor-float(i);
          if(age<=0.) break;
          vec4 m=marks[i],brush=styles[i];
          vec2 u=(m.zw-m.xy)*scale,d=(q-m.xy)*scale;
          float len=max(.0001,length(u));
          vec2 axis=u/len;
          float along=dot(axis,d);
          float t=clamp(along/len,0.,min(age,1.));
          float crossDist=dot(d,vec2(-axis.y,axis.x))-4.*brush.y*t*(1.-t);
          float hair=crossDist/brush.x;
          float comb=sin(hair*56.+brush.w+1.8*t)+.53*sin(hair*117.+brush.w);
          float pressure=brush.z+.11*sin(3.14159*t)+.054*comb+.07*grain;
          float r=length(vec2((along-t*len)*1.27,crossDist))/brush.x;
          float paint=1.-smoothstep(pressure-.21,pressure+.055,r);
          paint*=.974+.016*comb;
          if(i<2) drawing=max(drawing,paint);
          else if(i<8) {if(paint>groundMask){groundMask=paint;largeDir=axis;}}
          else if(i<22) {if(paint>bodyMask){bodyMask=paint;smallDir=axis;}}
          else if(i<30) detail=max(detail,paint);
          else light=max(light,paint);
          if(glint==float(i)) wet=paint*(1.-smoothstep(.0,.075,abs(along-len*age)));
        }
        float border=smoothstep(.012,.038,min(min(p.x,1.-p.x),.69*min(p.y,1.-p.y))+.011*(grain-.5));
        vec3 ground=dragColour(p,largeDir,.047,grain);
        vec3 body=dragColour(p,smallDir,.016,grain);
        vec3 fine=dragColour(p,smallDir,.006,grain);
        vec3 c=mix(linen,vec3(.32,.148,.059),drawing*border*.74);
        vec3 wash=ground*.91+.09*linen;
        c=mix(c,wash,groundMask*border);
        vec3 oil=mix(mix(body,fine,.54),texture2D(source,p).rgb,.28+.18*foliage);
        oil=mix(vec3(dot(oil,vec3(.21,.72,.07))),oil,1.21);
        oil*=1.06+.05*tooth+.075*grain;
        c=mix(c,oil,smoothstep(.02,.87,bodyMask)*border);
        vec3 focus=texture2D(source,p).rgb;
        c=mix(c,mix(oil,focus,.72)*1.22-.012,detail*border);
        c=mix(c,max(oil,focus*1.94+vec3(.14,.097,.034)),light*border);
        c+=wet*border*vec3(.056,.042,.023)*tooth;
        gl_FragColor=vec4(max(c,vec3(.003)),1.);
        #include <colorspace_fragment>
      }`
  });
  const sheet=new Mesh(new PlaneGeometry(sheetWidth,sheetHeight),material);
  sheet.position.z=surfaceZ;
  return sheet;
}
