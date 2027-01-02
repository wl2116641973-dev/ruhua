import type { WebGLRenderTarget,WebGLRenderer } from 'three';

export function supportsHDR(renderer:WebGLRenderer) {
  return renderer.extensions?.has('EXT_color_buffer_float') ||
    renderer.extensions?.has('EXT_color_buffer_half_float');
}

// r172 releases an attached depth texture when destroying an initialized
// framebuffer. Detach first so even a never-rendered target releases it once.
export function disposeSceneTarget(target:WebGLRenderTarget) {
  const depth=target.depthTexture;
  target.depthTexture=null;
  depth?.dispose();
  target.dispose();
}

// Resolve the linear scene inside the final pass, before the canvas weave
// and registration. No extra full-size attachment. Use perceptual contrast
// for the edge test and blend along the edge, never across a flat wash.
export const fxaa=/* glsl */`
  uniform bool uFXAA;
  float fxLuma(vec3 c) {
    float y=max(0.,dot(c,vec3(.299,.587,.114)));
    return sqrt(y/(1.+y));
  }
  vec3 resolveScene(sampler2D tex,vec2 uv) {
    vec3 base=texture2D(tex,uv).rgb;
    if(!uFXAA) return base;
    vec2 px=1./vec2(textureSize(tex,0));
    float nw=fxLuma(texture2D(tex,uv+vec2(-px.x, px.y)).rgb);
    float ne=fxLuma(texture2D(tex,uv+px).rgb);
    float sw=fxLuma(texture2D(tex,uv-px).rgb);
    float se=fxLuma(texture2D(tex,uv+vec2( px.x,-px.y)).rgb);
    float mid=fxLuma(base);
    float lo=min(mid,min(min(nw,ne),min(sw,se)));
    float hi=max(mid,max(max(nw,ne),max(sw,se)));
    if(hi-lo<max(.036,hi*.145)) return base;
    vec2 dir=vec2(sw+se-nw-ne,sw+nw-se-ne);
    float bias=max(.008,(nw+ne+sw+se)*.03125);
    dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+bias),-5.,5.)*px;
    vec3 a=.5*(texture2D(tex,uv-dir/6.).rgb+texture2D(tex,uv+dir/6.).rgb);
    vec3 b=.5*a+.25*(texture2D(tex,uv-dir*.5).rgb+texture2D(tex,uv+dir*.5).rgb);
    float l=fxLuma(b);
    return mix(base,(l<lo || l>hi)?a:b,.78);
  }
`;
