import * as THREE from 'three';

// One depth reconstruction for creases, the illuminated air, and the
// depth-aware upsample. Perspective projection, positive eye-space distance.
const depthGLSL=/* glsl */`
  uniform highp sampler2D uDepth;
  uniform vec4 uLens;
  float eyeDepth(vec2 uv) {
    return uLens.w/(textureLod(uDepth,uv,0.).r*2.-1.+uLens.z);
  }
`;

export const resolveAir=/* glsl */`
  ${depthGLSL}
  uniform sampler2D uAir;
  vec3 nightAir(vec2 uv) {
    float z=eyeDepth(uv);
    vec2 size=vec2(textureSize(uAir,0)),p=uv*size-.5;
    vec2 base=floor(p),f=fract(p);
    vec3 sum=vec3(0.);
    float weight=0.;
    for(int i=0;i<4;i++) {
      vec2 corner=vec2(i%2,i/2);
      vec4 s=texture2D(uAir,(base+corner+.5)/size);
      vec2 k=1.-abs(corner-f);
      float dz=(z-s.a)/(.026+.015*z);
      float w=(.11+k.x*k.y)/(1.+dz*dz);
      sum+=s.rgb*w;
      weight+=w;
    }
    return sum/max(.001,weight);
  }
`;

// R = contact obscurance, G/B = amber and rose glass scattering, A = depth.
// Both passes share a half resolution target. No normal buffer or second
// geometry pass, and no depth attachment is ever sampled while bound.
export class NightAir {
  private readonly target=new THREE.WebGLRenderTarget(1,1,{
    type:THREE.HalfFloatType,depthBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,
  });
  readonly uniforms={
    uDepth:{value:null as THREE.DepthTexture|null},
    uAir:{value:this.target.texture},
    uLens:{value:new THREE.Vector4()},
  };
  private readonly quad:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  private readonly screen=new THREE.Camera();
  private shafts?:THREE.InstancedMesh<THREE.BoxGeometry,THREE.ShaderMaterial>;

  constructor(geometry:THREE.BufferGeometry) {
    this.quad=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
      uniforms:this.uniforms,depthTest:false,depthWrite:false,
      vertexShader:`
        varying vec2 st;
        void main(){st=position.xy*.5+.5;gl_Position=vec4(position,1.);}
      `,
      fragmentShader:/* glsl */`
        ${depthGLSL}
        varying vec2 st;
        vec3 point(vec2 uv) { return vec3((uv*2.-1.)*uLens.xy,-1.)*eyeDepth(uv); }
        vec3 tangent(vec2 uv,vec3 p,vec2 d) {
          vec3 a=point(uv+d)-p,b=p-point(uv-d);
          return abs(a.z)<abs(b.z) ? a : b;
        }
        void main() {
          // A half-size pixel lies exactly on a depth texel boundary.
          // Centre the whole stencil once so rounding cannot alternate
          // between neighbours and draw bands across a rotating surface.
          vec2 grid=vec2(textureSize(uDepth,0)),pixel=1./grid;
          vec2 uv=(floor(st*grid+.001)+.5)*pixel;
          vec3 p=point(uv);
          float z=-p.z;
          gl_FragColor=vec4(0.,0.,0.,z);
          if(z>44.) return;
          vec3 n=normalize(cross(tangent(uv,p,vec2(pixel.x,0.)),tangent(uv,p,vec2(0.,pixel.y))));
          float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          vec2 dir=vec2(cos(angle),sin(angle));
          vec2 radius=.43/(z*uLens.xy);
          float ao=0.;
          for(int i=0;i<16;i++) {
            dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
            float f=(float(i)+.5)/16.;
            vec2 offset=round(dir*(vec2(1.5)+radius*f*f/pixel))*pixel;
            vec3 d=point(uv+offset)-p;
            float r2=dot(d,d);
            float horizon=max(0.,(dot(n,d)-.004)*inversesqrt(r2+.00001)-.068);
            ao+=horizon*max(0.,1.-r2*1.18)/(1.+2.*r2);
          }
          gl_FragColor.r=min(.86,ao*.235)*(1.-smoothstep(20.,44.,z));
        }
      `,
    }));
    this.quad.frustumCulled=false;
  }

  // Integrate inside a box enclosing each cone. The opaque depth supplies
  // the exit when a bench, wall or traveller cuts across the shaft.
  setSources(sources:THREE.DataTexture,windows:{pos:THREE.Vector3;tall?:boolean}[],
             lamps:{pos:THREE.Vector3;scale:number}[]) {
    this.disposeShafts();
    const geometry=new THREE.BoxGeometry();
    const ids:number[]=[];
    windows.forEach((w,i)=>{if(w.tall) ids.push(i);});
    lamps.forEach((l,i)=>{if(l.scale>.6) ids.push(windows.length+i);});
    const material=new THREE.ShaderMaterial({
      uniforms:{...this.uniforms,uEmitters:{value:sources},uSize:{value:new THREE.Vector2()}},
      side:THREE.BackSide,transparent:true,blending:THREE.CustomBlending,
      blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,depthWrite:false,depthTest:false,
      vertexShader:`
        uniform highp sampler2D uEmitters;
        attribute vec2 aEmitter;
        varying vec3 vExit,vHalf,vCenter;
        varying vec4 vLight;
        varying float vTall;
        void main() {
          vLight=texelFetch(uEmitters,ivec2(int(aEmitter.x),0),0);
          vTall=aEmitter.y;
          vHalf=.5*vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
          vCenter=instanceMatrix[3].xyz;
          vExit=(instanceMatrix*vec4(position,1.)).xyz;
          gl_Position=abs(vLight.w)<.02 ? vec4(2.,2.,2.,1.) : projectionMatrix*viewMatrix*vec4(vExit,1.);
        }
      `,
      fragmentShader:/* glsl */`
        ${depthGLSL}
        varying vec3 vExit,vHalf,vCenter;
        varying vec4 vLight;
        varying float vTall;
        uniform vec2 uSize;
        void main(){
          vec3 ray=normalize(vExit-cameraPosition);
          vec3 side=mix(vec3(-1.),vec3(1.),step(vec3(0.),ray));
          vec3 entry=(vCenter-cameraPosition-side*vHalf)/(side*max(abs(ray),vec3(1.e-5)));
          float start=max(0.,max(max(entry.x,entry.y),entry.z));
          float limit=eyeDepth(gl_FragCoord.xy/uSize)/max(.001,-(viewMatrix*vec4(ray,0.)).z);
          float end=min(limit,length(vExit-cameraPosition));
          if(end<=start) discard;
          float dt=(end-start)/10.;
          float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          vec3 p=cameraPosition-vLight.xyz+(start+jitter*dt)*ray;
          float density=0.;
          for(int i=0;i<10;i++,p+=ray*dt) {
            if(vTall>.5) {
              float t=clamp((p.z+.39)/3.85,0.,1.);
              vec2 q=vec2(p.x-.81*t,p.y+2.05*t)/vec2(.29+.59*t,1.14+.24*t);
              float beam=exp(-2.3*q.x*q.x-.94*q.y*q.y);
              float bars=.74+.26*smoothstep(.025,.19,abs(q.x));
              density+=beam*bars*(1.-smoothstep(.13,1.,t))*smoothstep(0.,.06,t);
            } else {
              float t=clamp(-p.y/(2.*vHalf.y),0.,1.);
              float width=.13+t*1.52;
              density+=exp(-2.9*dot(p.xz,p.xz)/(width*width))*
                (1.-smoothstep(.21,1.,t))*(1.34-.82*t)*smoothstep(0.,.06,t);
            }
          }
          float glow=density*dt*abs(vLight.w)*(1.-smoothstep(26.,49.,start));
          gl_FragColor=vec4(0.,glow*(1.-vTall),glow*vTall,0.);
        }
      `,
    });
    const boxes=new THREE.InstancedMesh(geometry,material,ids.length);
    const index=new THREE.InstancedBufferAttribute(new Float32Array(ids.length*2),2);
    const m=new THREE.Matrix4();
    ids.forEach((id,i)=>{
      const tall=id<windows.length;
      const {x,y,z}=tall ? windows[id].pos : lamps[id-windows.length].pos;
      const height=tall ? 4.8 : 2.75;
      if(tall) m.makeScale(3.2,height,3.85).setPosition(x+.4,y-1,z+1.925);
      else m.makeScale(3.3,height,3.3).setPosition(x,y-.5*height,z);
      boxes.setMatrixAt(i,m);
      index.setXY(i,id,tall ? 1 : 0);
    });
    geometry.setAttribute('aEmitter',index);
    this.shafts=boxes;
  }

  compile(submit:(object:THREE.Object3D,view:THREE.Camera)=>void,view:THREE.Camera) {
    submit(this.quad,this.screen);
    if(this.shafts) submit(this.shafts,view);
  }

  render(renderer:THREE.WebGLRenderer,view:THREE.Camera,target:THREE.WebGLRenderTarget) {
    const e=view.projectionMatrix.elements;
    this.uniforms.uLens.value.set(1/e[0],1/e[5],e[10],e[14]);
    this.uniforms.uDepth.value=target.depthTexture;
    const width=Math.ceil(target.width/2),height=Math.ceil(target.height/2);
    this.target.setSize(width,height);
    renderer.setRenderTarget(this.target);
    renderer.render(this.quad,this.screen);
    if(this.shafts) {
      this.shafts.material.uniforms.uSize.value.set(width,height);
      const clear=renderer.autoClear;
      renderer.autoClear=false;
      try { renderer.render(this.shafts,view); } finally { renderer.autoClear=clear; }
    }
  }

  sleep() { this.target.setSize(1,1); }

  dispose() {
    this.target.dispose();
    this.quad.material.dispose();
    this.disposeShafts();
  }

  private disposeShafts() {
    this.shafts?.dispose();
    this.shafts?.geometry.dispose();
    this.shafts?.material.dispose();
  }
}
