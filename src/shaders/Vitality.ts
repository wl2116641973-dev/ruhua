import { worldEdge } from '../world/SolidField';

// All foliage samples at its root. A single blade cannot straddle two ages.
export const vitality=/* glsl */`
  uniform sampler2D uGrowth;
  uniform float uFraction;
  float lifeAt(vec3 root,float restored){
    if(restored>=1.) return 1.;
    vec2 ages=texture2D(uGrowth,clamp(.5+root.xz/${(worldEdge*2).toFixed(1)},0.,1.)).rg;
    return max(restored,smoothstep(.01,.93,mix(ages.r,ages.g,uFraction)));
  }
`;

