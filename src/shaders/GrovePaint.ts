import * as T from 'three';
import { weathering,leafSeason } from './Seasons';
import type { MonetWorld } from '../world/MonetWorld';

// Geometry and the paint on its tips must move together, including in the mirror.
export const boughWind=/* glsl */`
  uniform float clock;
  uniform vec4 visitor,dragWake;
  vec2 boughWind(vec3 p,vec3 local,float phase,float h,float life,bool willow) {
    vec2 start=p.xz;
    float flex=smoothstep(1.9,7.3,h);
    float breeze=sin(phase+h*.43);
    p.xz+=flex*vec2(.071*breeze,.03*cos(phase))*(.17+.83*life);
    if(willow) {
      float fall=(1.-smoothstep(1.,6.3,local.y))*smoothstep(.43,1.52,length(local.xz));
      float sway=phase+.73*local.y+.31*local.x;
      p.xz+=fall*vec2(.31*sin(sway)+.078*sin(2.1*sway),.14*cos(sway))*(.18+.82*life);
      vec2 away=p.xz-visitor.xz;
      float touch=visitor.w*(1.-smoothstep(.12,1.34,dot(away,away)));
      p.xz+=.28*touch*fall*(away*inversesqrt(.05+dot(away,away))+.24*dragWake.zw);
    }
    return p.xz-start;
  }`;

export function grovePaint(garden:MonetWorld,map:T.Texture,wood:boolean,willow:boolean,flower:boolean) {
  return new T.ShaderMaterial({
    name:wood?'bark':willow?'willow':'foliage',
    uniforms:{...garden.light,botanical:{value:map}},
    side:wood?T.FrontSide:T.DoubleSide,
    vertexShader:`
      ${boughWind}
      attribute vec2 season;
      ${leafSeason}
      varying vec3 world,dye;
      varying vec2 st;
      varying float life;
      ${wood?'':'attribute vec4 spray;'}
      void main(){
        st=uv;
        vec3 origin=instanceMatrix[3].xyz;
        vec3 local=position;
        life=season.x;
        float phase=clock*1.15+origin.x*.69+origin.z*.47;
        ${wood?`
          vec3 n=normalize(mat3(instanceMatrix)*normal);
          float sun=dot(n,vec3(.61,.71,.35));
          dye=instanceColor*(.78+.39*sun)*(.63+.37*smoothstep(-.14,1.5,position.y));
        `:`
          // Keep the very same sprays at the LOD boundary. The survivors
          // expand as the finer shoots close around their centres.
          float span=mix(1.,spray.w<0.?0.:1.74,season.y);
          float breadth=unfurlSpray(spray.xyz,life);
          span*=breadth;
          vec3 offset=position-spray.xyz;
          offset.xz*=.58+.42*breadth;
          local=spray.xyz+offset*span;
          float angle=phase+spray.x*.83+spray.z*1.21;
          float tip=uv.y*span;
          local.y-=tip*(.26*(1.-life)+.013*life*sin(2.5*angle));
          float sky=abs(spray.w);
          vec3 n=normalize(mat3(instanceMatrix)*normal);
          float sun=dot(n,vec3(.61,.71,.35));
          float back=max(0.,dot(normalize(cameraPosition-origin),vec3(-.61,-.71,-.35)));
          float transmitted=back*max(0.,-sun)*life*uv.y;
          float lum=.19+.83*sky+.46*sun+.19*back+.17*uv.y;
          dye=instanceColor*max(.22,lum);
          dye+=vec3(.017,.045,.078)*(1.-sky);
          dye+=vec3(.142,.094,.018)*sky*(.45+.55*uv.y)+vec3(.43,.218,.049)*transmitted;
          local.x+=tip*(.002+.035*life)*sin(2.3*angle+spray.y);
        `}
        // Only the boughs above the solid collar bend. Both bark and
        // foliage pass through the same continuous branch deformation.
        float wilt=(1.-life)*smoothstep(1.9,5.6,local.y);
        local.y-=wilt*(.18+.15*length(local.xz));
        local.xz*=1.-.086*wilt;
        vec3 p=(instanceMatrix*vec4(local,1.)).xyz;
        p.xz+=boughWind(p,local,phase,position.y,life,${willow});
        world=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D botanical,oil;
      ${weathering}
      varying vec3 world,dye;
      varying vec2 st;
      varying float life;
      void main() {
        ${wood?`
          vec3 bark=texture2D(botanical,st).rgb;
          vec3 paint=texture2D(oil,world.xy*.35+world.z*.13).rgb;
          vec3 rgb=dye*pow(bark*1.98,vec3(1.78))*(.65+.57*paint.g);
          rgb+=vec3(.027,.034,.068)*smoothstep(.27,.76,paint.b);
          rgb*=mix(vec3(.58,.77,1.14),vec3(1.14,1.05,.89),smoothstep(.16,.72,paint.r));
          rgb=mix(rgb,vec3(.089,.156,.046)*(.53+bark.g),smoothstep(.65,.88,paint.g)*.48);
          rgb=weatherWood(rgb,st.yx*vec2(.74,2.),life,bark.g);
        `:`
          vec4 leaf=texture2D(botanical,st,-.48);
          float range=distance(cameraPosition,world);
          // Lower the threshold on small mip levels, where a texel
          // averages the alpha of many narrow leaves with the sky.
          float cut=mix(.43,.18,smoothstep(12.,80.,range));
          if(leaf.a<cut+.09*(1.-life) || range<.43)discard;
          vec3 dab=texture2D(oil,(world.xy+world.z*vec2(.57,.38))*.183).rgb;
          float ink=clamp(leaf.g/max(.35,leaf.a),.15,.91);
          float gold=smoothstep(.46,.78,dab.r);
          vec3 rgb=dye*(.27+1.53*ink)*(.72+.66*dab.g);
          rgb*=mix(vec3(.71,.92,1.21),vec3(1.32,1.12,.72),gold);
          rgb+=vec3(.075,.057,.012)*gold*life;
          ${flower?`
            float petal=smoothstep(.45,.79,ink+.14*dab.g);
            rgb=mix(rgb,vec3(1.14,.82,.72),.37*petal*life);
            rgb=mix(rgb,vec3(.092,.146,.059),.71*(1.-smoothstep(.16,.26,ink)));
            // Five petals nest in the bright lobes of the aspen sprays.
            // Fade the fine centres out before they become subpixel.
            if(range<19.){
              vec2 cell=st*7.;
              vec2 uv=fract(cell)-.5;
              float a=atan(uv.y,uv.x)+dot(floor(cell),vec2(2.4,3.1));
              float size=length(uv);
              float face=1.-smoothstep(.29,.38,size-.072*cos(a*5.));
              vec3 tint=mix(vec3(.81,.22,.26),vec3(1.22,.92,.89),smoothstep(.05,.31,size));
              tint+=vec3(.44,.55,.047)*(1.-smoothstep(.045,.09,size));
              rgb=mix(rgb,tint*(.57+.53*dab.g),face*life*.84*(1.-smoothstep(7.,19.,range)));
            }
          `:''}
        `}
        // Include the bark and blossom cards in the reflected silhouette.
        float grey=dot(rgb,vec3(.27,.64,.09));
        ${wood?'':'rgb=mix(grey*vec3(.58,.39,.17)+vec3(.041,.017,.005),rgb,life);'}
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`,
  });
}
