// The plate and its relief must leave the same three holes open.
export const skyLoss=/* glsl */`
      uniform sampler2D uLoss;
      uniform float uRepair;
      // Project the identical brush plate around each landmark's own ray.
      // The sky is camera-relative, so looking away never drags a hole along.
      vec4 lossAt(vec2 slope,vec2 centre,vec2 pixel,float extent,float channel) {
        vec2 src=pixel+(slope-centre)*vec2(extent,-extent);
        vec4 m=texture2D(uLoss,src/vec2(1152.,864.));
        m.a*=1.-smoothstep(.16,.29,abs(m.g-channel));
        return m;
      }
      float missingPigment(vec2 p) {
        vec4 m=lossAt(p,vec2(-.085,.23),vec2(582.,276.),1010.,0.);
        vec4 gold=lossAt(p,vec2(.49,.405),vec2(1043.,150.),738.,.47);
        vec4 white=lossAt(p,vec2(-.214,.118),vec2(413.,453.),820.,.94);
        if(gold.a>m.a) m=gold;
        if(white.a>m.a) m=white;
        return m.a*smoothstep(uRepair-.009,uRepair+.008,m.b);
      }`;
