// All parts of the rig share this world-space wet edge, including the
// detached scarf and both mantle panels. x is the selected frame, y its tint.
export const crossingVertex=/* glsl */`
  uniform float uPassage;
  uniform vec2 uExhibit;
  varying vec2 vCurl;
  varying float vWet;
  vec4 enterCanvas(vec3 localPoint,vec4 eye) {
    vWet=0.;
    vCurl=vec2(0.);
    if(uPassage>.33) {
      vec3 w=(modelMatrix*vec4(localPoint,1.)).xyz;
      vec2 pivot=vec2(uExhibit.x,2.76);
      vec2 q=w.xy-pivot;
      vCurl=q;
      // Fingers in front of the canvas take the colour first. The two
      // hem tips are last. Complete the fold before the world handoff.
      float delay=clamp(.020*w.z-.021*q.y,-.019,.056);
      float age=uPassage-delay;
      vWet=smoothstep(.356,.536,age);
      float fold=smoothstep(.18,1.,vWet);
      float turn=fold*mix(1.84,-.25,uExhibit.y);
      float c=cos(turn),s=sin(turn);
      q=mat2(c,s,-s,c)*q;
      if(uExhibit.y>.5) {
        q.x+=fold*(.38+.1*sin(vCurl.y*12.));
        q.y*=1.-.74*fold;
      }
      w.xy=pivot+q*(1.-smoothstep(.13,1.,fold));
      w.z=mix(w.z,.086+.024*w.z,fold);
      eye=viewMatrix*vec4(w,1.);
    }
    return eye;
  }
`;
export const crossingFragment=/* glsl */`
  varying float vWet;
  varying vec2 vCurl;
  uniform vec2 uExhibit;
  uniform float uPassage,uPresence;
  uniform vec2 uAisle;
  void clipTraveler() {
    if(uPresence<1. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))>=uPresence) discard;
  }
  vec3 wetPigment(vec3 pigment,float rim) {
    if(uAisle.x>0.) {
      vec3 rimLight=mix(vec3(.39,.63,.91),vec3(1.,.68,.29),.44-.41*uAisle.y);
      pigment=mix(pigment,pigment*vec3(.51,.56,.68)+rimLight*rim*.58,uAisle.x);
    }
    if(uPassage<=0.) return pigment;
    vec3 cyan=mix(vec3(.055,.38,.98),vec3(.097,.68,.48),uExhibit.y);
    vec3 sun=mix(vec3(1.,.54,.056),vec3(1.,.47,.62),uExhibit.y);
    float backlight=smoothstep(.04,.32,uPassage);
    pigment+=mix(cyan,sun,.39)*rim*backlight*.37;
    if(vWet<=0.) return pigment;
    float strand=mix(length(vCurl)*81.,vCurl.y*109.,uExhibit.y)+3.*sin(vCurl.x*9.+vCurl.y*8.);
    float fibre=sin(strand+1.5*sin(1.8*strand+vCurl.x*28.));
    float edge=smoothstep(.04,.78,vWet);
    float tint=.52+.46*sin(13.*vCurl.y+7.*vCurl.x+fibre);
    vec3 light=mix(cyan,sun,tint);
    float glint=.69+.26*fibre+.57*rim;
    float vein=1.-smoothstep(.0,.19,abs(vWet-.54+.06*fibre));
    return mix(pigment,light*glint,edge)+vec3(1.,.85,.56)*(.48*vein+edge*(.15+.76*rim+.09*fibre));
  }
`;
