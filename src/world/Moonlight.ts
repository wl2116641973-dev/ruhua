import * as THREE from 'three';
import { SceneryBatch } from './SceneryBatch';
import { moonDirectionVec as moon, shadowVertex, shadowFragment } from '../shaders/moonShadow';
export { shadowVertex, shadowFragment };

const span=48;
const resolution=2048;
const across=new THREE.Vector3(moon.z,0,-moon.x).normalize();
const up=new THREE.Vector3().crossVectors(moon,across);

// Track the eye (including the portal and moving film camera) on a fixed
// light-space texel grid. No crawling penumbra when the traveller walks.
export class Moonlight {
  private readonly light=new THREE.DirectionalLight(0xb4deff,1);
  private readonly focus=new THREE.Vector3();
  private readonly ahead=new THREE.Vector3();
  // Own the opaque depth variants for this visit instead of leaving them
  // in WebGLShadowMap's renderer-wide fallback material. Tree variants
  // share the live uniforms and are released with this moon.
  private readonly depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  private readonly casters:THREE.Mesh[]=[];
  private readonly silhouettes=new Map<THREE.ShaderMaterial,THREE.ShaderMaterial>();

  // Reuse the actual crown vertex program for the moon map. A withered
  // branch must not keep the shadow of a full, windblown spray of leaves.
  private treeDepth(source:THREE.ShaderMaterial) {
    let material=this.silhouettes.get(source);
    if(material) return material;
    material=new THREE.ShaderMaterial({
      uniforms:source.uniforms,defines:source.defines,vertexColors:source.vertexColors,
      vertexShader:source.vertexShader,
      fragmentShader:`
        #include <packing>
        #ifdef SPRAY
          varying vec2 brush;
          uniform sampler2D uInk;
        #endif
        void main() {
          #ifdef SPRAY
            if(texture2D(uInk,brush).a<.31) discard;
          #endif
          gl_FragColor=packDepthToRGBA(gl_FragCoord.z);
        }`,
    });
    this.silhouettes.set(source,material);
    return material;
  }

  constructor(scene:THREE.Scene) {
    const light=this.light,shadow=light.shadow;
    light.name='月光';
    light.castShadow=true;
    shadow.mapSize.setScalar(resolution);
    shadow.bias=-.00017;
    shadow.normalBias=.021;
    shadow.camera=new THREE.OrthographicCamera(-span/2,span/2,span/2,-span/2,.5,112);
    scene.add(light,light.target);
    scene.traverse(obj=>{
      if(obj instanceof THREE.Mesh && obj.castShadow && !obj.customDepthMaterial &&
        !Array.isArray(obj.material) && !obj.material.displacementMap) {
        const m=obj.material;
        if(m instanceof THREE.ShaderMaterial && (m.defines?.CANOPY || m.defines?.HERO_CYPRESS))
          obj.customDepthMaterial=this.treeDepth(m);
        else if(!m.alphaTest) obj.customDepthMaterial=this.depth;
        else return;
        this.casters.push(obj);
      }
      if(obj instanceof SceneryBatch) obj.shadowFrustum=shadow.getFrustum();
    });
  }

  follow(view:THREE.Camera) {
    view.getWorldDirection(this.ahead);
    const p=view.getWorldPosition(this.focus).addScaledVector(this.ahead,6.5);
    const light=this.light,step=span/resolution;
    for(const axis of [across,up,moon]) {
      const value=p.dot(axis);
      p.addScaledVector(axis,Math.round(value/step)*step-value);
    }
    light.position.copy(p).addScaledVector(moon,58);
    light.target.position.copy(p);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    // LOD.update runs before WebGLShadowMap.render. Supply its current
    // frustum now, including the first frame after a teleport.
    light.shadow.updateMatrices(light);
  }

  dispose() {
    for(const obj of this.casters) obj.customDepthMaterial=undefined;
    for(const m of this.silhouettes.values()) m.dispose();
    this.silhouettes.clear();
    this.casters.length=0;
    this.depth.dispose();
    this.light.removeFromParent();
    this.light.target.removeFromParent();
    this.light.dispose();
  }
}
