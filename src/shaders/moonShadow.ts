import * as THREE from 'three';

export const moonDirectionVec = new THREE.Vector3(.76, .84, -.53).normalize();

export const shadowVertex = /* glsl */ `
  #include <shadowmap_pars_vertex>
  const vec3 moonDirection=vec3(${moonDirectionVec.toArray().join(',')});
  void projectMoon(vec3 world, vec3 normalW) {
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 p=world+normalW*directionalLightShadows[0].shadowNormalBias;
      vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4(p,1.);
    #endif
  }
`;

export const shadowFragment = /* glsl */ `
  #include <common>
  #include <packing>
  #include <shadowmap_pars_fragment>
  const vec3 moonDirection=vec3(${moonDirectionVec.toArray().join(',')});
  float moonVisibility() {
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec4 pos=vDirectionalShadowCoord[0];
      float edge=max(abs(pos.x-.5),abs(pos.y-.5));
      if(edge>=.5) return 1.;
      DirectionalLightShadow s=directionalLightShadows[0];
      float light=getShadow(directionalShadowMap[0],s.shadowMapSize,s.shadowIntensity,
                            s.shadowBias,s.shadowRadius,pos);
      return mix(light,1.,smoothstep(.39,.5,edge));
    #else
      return 1.;
    #endif
  }
`;
