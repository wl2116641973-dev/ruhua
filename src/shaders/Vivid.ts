// The foreground is drawn in the destination colour space after grading.
// Read the existing landscape depth so light cannot shine through a wall.
export const vividDepth=/* glsl */`
  uniform highp sampler2D uLandscape;
  bool occluded(){
    return gl_FragCoord.z>texelFetch(uLandscape,ivec2(gl_FragCoord.xy),0).r+.000001;
  }
`;
