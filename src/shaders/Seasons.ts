// Coordinates follow the grain, including on the curved bridge and moving
// hull. Filter the narrow fissures before they become subpixel in a reflection.
export const weathering=/* glsl */`
  vec3 weatherWood(vec3 fresh,vec2 grainUV,float life,float pigment) {
    vec2 q=grainUV*vec2(2.8,8.3);
    q.y+=.145*sin(q.x*2.1+.52*sin(q.y))+.049*sin(q.x*8.7+q.y);
    float aa=clamp(fwidth(q.y)+.73*fwidth(q.x),.018,.46);
    if(life>.999) return fresh;
    // Stagger split ends across fibres; only a tapered cut uses the cell
    // seed. The flaking stain itself remains continuous across every seam.
    q.x+=.39*sin(floor(q.y)*4.67);
    vec2 cell=floor(q),d=fract(q)-.5;
    float seed=fract(52.982*fract(dot(cell,vec2(.06711,.00584))));
    float cut=d.y+.063*sin(q.x*21.+seed*31.)+.024*sin(q.x*57.+q.y*9.);
    float taper=1.-smoothstep(.16,.49,abs(d.x+.09*sin(43.*seed)));
    float slit=(1.-smoothstep(.021,.049+aa,abs(cut)))*taper*step(.26,seed);
    float lip=(1.-smoothstep(.01,.043+aa,abs(cut+.078)))*taper;
    float along=grainUV.x*2.8;
    float stain=.49*pigment+.12*sin(q.y*.94+sin(along))+.12*cos(.91*along+.46*q.y)+.133;
    stain+=.067*sin(along*5.7+q.y*3.)+.051*cos(q.y*7.4-.63*along);
    float peel=smoothstep(.31,.57,stain+.054*cos(q.y*9.));
    float moss=1.-smoothstep(.03,.21,stain);
    float grey=dot(fresh,vec3(.27,.62,.11));
    vec3 dry=mix(vec3(.131,.081,.056),vec3(.415,.346,.251),peel)*(.32+1.4*grey+.54*pigment);
    dry=mix(dry,vec3(.051,.075,.026)*(.44+pigment),moss);
    dry=mix(vec3(.084,.071,.054)+grey*.46,dry,1.-smoothstep(.14,.46,aa));
    dry=(dry+vec3(.23,.19,.12)*lip*(1.-aa*2.))*(1.-.92*slit*(1.-aa*2.));
    return mix(dry,fresh,smoothstep(.03,.98,life+.14*(pigment-.5)*life*(1.-life)));
  }`;

// The same stable choice of surviving leaf clusters is made at both LODs.
// Roll around the petiole first, then lift the whole shoot with the branch.
export const leafSeason=/* glsl */`
  float unfurlSpray(vec3 centre,float sap) {
    float seed=fract(dot(centre,vec3(23.27,17.13,31.7)));
    float bud=.096+.51*smoothstep(.47,1.,seed);
    return mix(bud,1.,smoothstep(.18*seed,.77+.22*seed,sap));
  }`;
