import * as T from 'three';

// In the village the lowest star is only a few degrees above the
// original painted skyline. Ease down the *entire* far valley on that
// sightline, so the moon and both eddies stay readable from the bridge.
// Ground, trees and houses use the same displacement, zero at the seam.
export const distantRelief=/* glsl */`
  float distantDrop(vec2 q) {
    float rim=max(abs(q.x),abs(q.y));
    float approach=max(length(cameraPosition.xz),cameraPosition.y*2.1);
    return 28.*smoothstep(136.,263.,rim)*(1.-smoothstep(61.,117.,approach));
  }
`;

// One warp across the playfield seam. Keep furrows in world metres and
// filter the narrowest marks before they can shimmer on the far slopes.
export const tilledFields=/* glsl */`
  vec3 pasture(vec3 paint,vec3 p,float scuff,float sun,bool night) {
    vec2 q=p.xz;
    float edge=max(abs(q.x),abs(q.y));
    float span=night?smoothstep(72.,126.,edge):smoothstep(112.,128.,edge);
    float parcel=sin(q.x*.093+q.y*.047)+cos(q.y*.122-q.x*.034)+.48*sin(.2*q.x-.15*q.y);
    float row=.33*q.x+.64*q.y+1.75*sin(.086*q.x-.05*q.y)+.45*sin(q.x*.31)+.24*p.y;
    float line=row*6.4;
    scuff=clamp(scuff,.0,1.);
    float grain=.5+.5*sin(line+1.43*scuff)*(1.-smoothstep(.76,3.,fwidth(line)));
    float hedge=smoothstep(.78,1.02,cos(.67*row+.36*scuff));
    float wheat=smoothstep(.24,1.04,parcel+.31*scuff);
    float flowers=smoothstep(-.74,-.19,-parcel+.27*scuff);
    float glint=smoothstep(.55,.93,scuff+.21*grain);
    vec3 crop=mix(night?vec3(.033,.105,.098):vec3(.125,.302,.064),
                  night?vec3(.38,.227,.049):vec3(.76,.51,.114),wheat);
    crop*=.39+.69*grain+.52*scuff;
    if(night)crop*=.83+.21*sin(row*1.48+.72*scuff);
    crop+=glint*mix(night?vec3(.051,.119,.16):vec3(.28,.32,.041),
                    night?vec3(.31,.21,.04):vec3(.31,.24,.115),wheat);
    vec3 bloom=mix(night?vec3(.13,.103,.36):vec3(.31,.19,.83),
                   night?vec3(.54,.405,.116):vec3(1.1,.83,.39),smoothstep(-.48,.04,parcel));
    if(!night)bloom=mix(bloom,vec3(1.08,.068,.106),smoothstep(.41,.7,sin(row*.32+.16*q.x)));
    crop=mix(crop,bloom,flowers*smoothstep(.31,.79,scuff+.16*grain)*(.3+.69*hedge));
    crop*=1.-.39*hedge;
    if(!night) {
      float sunlit=smoothstep(.22,.79,scuff+.17*grain);
      vec3 petal=mix(vec3(.46,.31,.74),vec3(1.,.74,.35),smoothstep(.1,.67,cos(row*.33)));
      crop+=petal*sunlit*(.29+.47*hedge)*(1.-.68*wheat);
    }
    if(night) {
      // Short, bright knife marks on the shoulders of long cobalt waves.
      float curl=sin(q.x*.81+q.y*.37+row*.32);
      float comb=sin(19.*row+4.*curl+1.8*scuff);
      float dash=smoothstep(.61,.97,comb)*smoothstep(.31,.89,scuff+.14*curl);
      crop+=mix(vec3(.071,.18,.21),vec3(.44,.35,.047),wheat)*dash;
    }
    return mix(paint,crop*sun,span*(.48+.32*wheat+.14*hedge));
  }
`;

export const valleyAir=/* glsl */`
  vec3 valley(vec3 p,vec3 rgb,float time,float life,bool night) {
    float d=distance(p,cameraPosition);
    float bank=.52+.23*sin(.095*p.x+.081*p.z+.09*time)+.25*cos(.133*p.z-.021*p.x-.12*time);
    float low=1.-smoothstep(9.,28.,p.y+2.6*sin(.22*p.y+.026*p.x)-6.*bank);
    float mist=smoothstep(12.,74.,d)*low*(.33+.67*bank);
    if(night) {
      vec3 air=mix(vec3(.012,.038,.117),vec3(.052,.131,.29),smoothstep(22.,124.,d));
      rgb=mix(rgb,air,.65*(1.-exp(-.012*max(0.,d-5.))));
      return mix(rgb,vec3(.15,.315,.472),mist*.42);
    }
    return mix(rgb,vec3(.69,.754,.824),mist*(.31-.14*life));
  }
`;

export type VistaLight={
  clock:T.IUniform<number>;
  cure:T.IUniform<number>;
  spray:T.IUniform<T.Texture>;
};

export function vistaPaint(light:VistaLight,night:boolean) {
  return new T.ShaderMaterial({
    vertexColors:true,side:T.DoubleSide,
    uniforms:{...light},
    defines:night?{NIGHT:1}:{},
    vertexShader:`
      ${distantRelief}
      attribute float ink;
      uniform float clock,cure;
      varying vec3 w,tone;
      varying vec2 brush;
      varying float kind;
      void main(){
        brush=uv;
        kind=ink;
        tone=color;
        w=position;
        #ifdef USE_INSTANCING
          vec3 root=instanceMatrix[3].xyz;
          if(ink!=1. && ink!=5.)tone*=instanceColor;
          w=(instanceMatrix*vec4(w,1.)).xyz;
          float wave=sin(root.x*.46+root.z*.39+clock*1.31);
          w.x+=(.25+.75*cure)*wave*(ink==5. || ink==0. ? .091 : .042)*max(0.,position.y);
        #endif
        #ifdef NIGHT
          w.y-=distantDrop(w.xz);
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:`
      uniform float clock,cure;
      uniform sampler2D spray;
      varying vec3 w,tone;
      varying vec2 brush;
      varying float kind;
      ${valleyAir}
      void main(){
        vec3 rgb=tone;
        float d=distance(w,cameraPosition);
        vec2 p=vec2(w.x+.68*w.z,w.y-.27*w.z);
        float comb=sin(p.y*31.+4.*sin(p.x*4.+p.y*7.));
        float stroke=sin(13.*p.x+2.7*sin(p.y*6.))*.55+.45*comb;
        float near=1.-smoothstep(34.,104.,d);
        if(kind>1.5 && kind<2.5) {
          vec4 leaf=texture2D(spray,brush,-.39);
          if(leaf.a<mix(.145,.43,near)) discard;
          float cut=clamp(leaf.g/max(.4,leaf.a),.13,.91);
          rgb*=.52+1.04*cut+.23*stroke*near;
          #ifdef NIGHT
            rgb+=vec3(.055,.103,.104)*smoothstep(.42,.93,cut)*brush.y;
          #else
            rgb+=vec3(.125,.097,.018)*smoothstep(.46,.81,cut)*brush.y*cure;
          #endif
        } else if(kind>3.5 && kind<4.5) {
          float groove=sin(p.x*15.+2.3*sin(1.64*w.y+w.z)+.71*stroke);
          groove=.72*groove+.28*sin(w.y*6.41+5.*groove);
          rgb*=.86+.46*groove;
          rgb+=vec3(.024,.074,.058)*smoothstep(.58,.96,groove);
        } else if(kind>7.5) {
          float row=w.y*3.8+.059*stroke;
          vec2 tile=vec2(1.49*(w.x+w.z)+.45*floor(row)+.067*stroke,row);
          vec2 gap=abs(fract(tile)-.5);
          float joint=smoothstep(.41,.5,max(gap.x,gap.y));
          float block=sin(dot(floor(tile),vec2(37.7,5.31)));
          rgb*=.97+near*(.21*block+.16*stroke-.42*joint);
          rgb=mix(rgb,rgb*vec3(.46,.79,.34),near*.44*smoothstep(.35,.84,stroke));
        } else if(kind>5.5) {
          float cut=kind<6.5?sin(83.*p.x+7.*p.y):sin(27.*w.y+stroke*.62);
          rgb*=.92+near*(.17*cut+.18*stroke);
        } else rgb*=.95+.22*stroke*near;
        #ifdef NIGHT
          rgb*=vec3(.60,.75,1.)*(.84+.16*cure);
          rgb+=vec3(.003,.01,.031);
          rgb=valley(w,rgb,clock,cure,true);
          if(kind>2.5 && kind<3.5) {
            float phase=w.x*.61+w.z*.87;
            float glow=.95+.13*sin(clock*2.7+phase)+.07*cos(clock*5.+phase*.44);
            rgb=tone*(.72+1.67*glow)*(1.-.78*smoothstep(32.,171.,d));
            gl_FragColor=vec4(rgb,0.);
          } else gl_FragColor=vec4(rgb,1.);
        #else
          rgb*=mix(vec3(.91,.96,1.),vec3(1.08,1.04,.95),cure);
          gl_FragColor=vec4(valley(w,rgb,clock,cure,false),1.);
        #endif
        #include <colorspace_fragment>
      }`,
  });
}
