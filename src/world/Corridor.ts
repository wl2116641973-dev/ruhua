import { isSmooth } from '../graphicsQuality';
import * as T from 'three';
import { study } from '../art/CorridorArt';
import type { PlateRasters } from '../art/plates.worker';

const {smoothstep,smootherstep,lerp}=T.MathUtils;
export const beat=2.86;
// Preserve the physical spacing of the pictures. Slow the gait, the gaze
// and the gold-to-oil envelope together, without slowing the cloth solver.
const tempo=1.72/beat;
export const cruise=1.62*tempo;
const sideOf=(index:number)=>index%2 ? 1 : -1;
const order=[0,5,2,1,3,4];

// Paint, brass and the last airborne flecks share the same local coordinates.
// The gold hairline travels around the rebate before the linen takes light.
function exhibit(map:T.Texture) {
  return new T.ShaderMaterial({
    uniforms:{art:{value:map},age:{value:0},fade:{value:0},gain:{value:1}},
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=(uv-.5)*1.55;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D art;
      uniform float age,fade,gain;
      varying vec2 st;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec2 q=abs(st);
        float d=max(q.x,q.y)-.5;
        float aa=max(fwidth(d),.001);
        float grain=hash(floor(st*vec2(333.,615.)));
        float light=smoothstep(.25,1.23,age);
        float foil=smoothstep(.0,.16,age)*(1.-smoothstep(.23,.74,age));
        float a=atan(st.y,st.x+.00001);
        float fire=pow(.5+.5*cos(a-6.5*age+1.),8.);
        float wavy=.5+.24*sin(14.*st.x+9.*st.y)+.18*sin(37.*st.y-4.*st.x)+.08*grain;
        float haze=1.-smoothstep(.0,1.,fade*(1.42-.42*wavy));
        float gilt=1.-smoothstep(.001,.0023+aa,abs(d-.011));
        float slip=1.-smoothstep(.0007,.0018+aa,abs(d-.025));
        float face=1.-smoothstep(-aa,aa,d);
        float band=smoothstep(-aa,aa,d)*(1.-smoothstep(.026,.027+aa,d));
        vec3 oil=texture2D(art,st+.5).rgb;
        float pool=1.28-.53*dot(st,st)-.2*abs(st.y-.18);
        vec3 honey=vec3(1.,.59,.21);
        vec3 brass=honey*(.11+.53*gilt+.39*slip+.15*cos(d*553.))*(.64+.27*grain+.23*sin(a*4.+.6));
        vec2 outside=max(q-.525,0.);
        float spill=exp(-15.*length(outside)-28.*max(0.,-d));
        vec3 col=light*(oil*face*pool+brass*band+.019*honey*spill);
        col+=honey*(.32+1.2*fire)*foil*(gilt+.035*spill);
        col+=honey*.3*gilt*light*fire;
        float veil=gain*haze*smoothstep(.0,.08,age);
        // Fade in display space as well as radiance, so even the last frame
        // of the dissolve is free of rectangular black borders.
        float cover=max(max(face*smoothstep(.25,.57,age),band),min(1.,spill*2.3));
        gl_FragColor=vec4(col*veil,veil*cover);
        #include <colorspace_fragment>
      }`
  });
}

// A screen ray hits the polished path at y=0. The reflected camera sees the
// actual posed rig and oils. Only the indirect light is softened by the stone.
function obsidian(mirror:T.Texture) {
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{
      mirror:{value:mirror},inverseLens:{value:new T.Matrix4()},basis:{value:new T.Matrix3()},
      origin:{value:new T.Vector3()},prints:{value:[new T.Vector3(0,0,9),new T.Vector3(0,0,9)]},
      travel:{value:0},time:{value:0},dawn:{value:0},aspect:{value:1}
    },
    vertexShader:`
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D mirror;
      uniform mat4 inverseLens;
      uniform mat3 basis;
      uniform vec3 origin,prints[2];
      uniform float travel,time,dawn,aspect;
      varying vec2 st;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 a=floor(p),b=fract(p);
        b=b*b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),
                   mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
      }
      float sq(float x){return x*x;}
      void main(){
        vec3 ray=basis*(inverseLens*vec4(st*2.-1.,.5,1.)).xyz;
        vec2 v=(st-.5)*vec2(aspect,1.);
        vec3 amber=vec3(1.,.61,.26);
        float breath=noise(v*4.+vec2(.056*time,0.));
        float mist=exp(-4.2*sq(v.x)-16.*sq(v.y+.04))*(.52+.48*breath);
        vec3 col=vec3(.0006,.001,.0025)+vec3(.012,.022,.039)*mist;
        col+=amber*.009*exp(-18.*sq(v.x)-85.*sq(ray.y));
        if(ray.y<-.0001){
          vec3 w=cameraPosition+ray*(cameraPosition.y/-ray.y);
          vec2 p=w.xz-origin.xz;
          float depth=length(w-cameraPosition);
          float fog=1.-smoothstep(6.,23.,depth);
          float lane=abs(p.x);
          float stone=1.-smoothstep(2.34,3.6,lane);
          vec2 bed=vec2(p.x,p.y-travel);
          float grain=hash(floor(bed*vec2(109.,311.)));
          float streak=noise(bed*vec2(4.,46.));
          float polish=noise(bed*vec2(2.7,7.));
          vec2 uv=vec2(st.x,1.-st.y)+vec2(grain-.5,streak-.5)*vec2(.002,.005);
          vec2 dv=vec2(.0015/aspect,.0035)*(.5+polish);
          vec3 r=texture2D(mirror,uv).rgb*.36;
          r+=.22*(texture2D(mirror,uv+dv).rgb+texture2D(mirror,uv-dv).rgb);
          r+=.10*(texture2D(mirror,uv+dv*3.).rgb+texture2D(mirror,uv-dv*3.).rgb);
          float seams=abs(fract(bed.y*.56+.35)-.5);
          float joint=1.-smoothstep(.0,.005+min(.02,fwidth(seams)),seams);
          vec3 floorLight=vec3(.005,.008,.014)*(.48+.34*polish+.18*grain);
          floorLight+=vec3(.011,.017,.027)*exp(-.55*lane*lane)*(.3+.7*streak);
          floorLight+=r*(.14+.18*polish+.06*grain)*(.68+.32*smoothstep(.02,.32,st.y));
          floorLight*=1.-.36*joint;
          float edge=abs(lane-2.14);
          float rail=exp(-9.*edge)*.05+.33*(1.-smoothstep(.001,.009+min(.04,fwidth(lane)),edge));
          rail+=.11*(1.-smoothstep(.001,.009+min(.04,fwidth(lane)),abs(lane-2.21)));
          floorLight+=amber*rail*(.23+.58*polish)*(.5+.5*streak);
          for(int i=0;i<2;i++){
            float t=prints[i].z;
            float dist=length((p-prints[i].xy)*vec2(1.,.78));
            float ring=exp(-sq((dist-.08-.41*t)/(.015+.045*t)));
            floorLight+=amber*(.24*exp(-13.*dist*dist)+.083*ring)*(1.-smoothstep(.0,.86,t));
          }
          col=mix(col,floorLight,stone*fog);
        }
        // The skylight leads the reveal. The floor yields last, at the feet.
        float x=v.x/(.11+.39*(1.-st.y));
        float strata=noise(vec2(13.*x+time*.07,st.y));
        float shafts=exp(-sq(x))*smoothstep(.0,.97,st.y)*(.73+.46*strata);
        float veil=abs(st.x-.5)*1.12+.24*max(0.,.62-st.y)+.11*(breath-.5);
        float open=smoothstep(.10,.96,dawn)*1.56-.06;
        float opacity=1.-smoothstep(veil,veil+.69,open);
        float glow=smoothstep(0.,.36,dawn)*(1.-smoothstep(.38,.94,dawn));
        col+=vec3(1.,.68,.37)*glow*(.47*shafts*(.66+.34*breath)+.066*mist);
        col+=vec3((hash(gl_FragCoord.xy)-.5)*.00032);
        gl_FragColor=vec4(max(col,vec3(0.)),opacity);
        #include <colorspace_fragment>
      }`
  });
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),material);
  plane.frustumCulled=false;
  return plane;
}

export class Corridor {
  readonly stage=new T.Scene();
  private readonly reflection=new T.WebGLRenderTarget(1,1,{colorSpace:T.SRGBColorSpace});
  private readonly virtual=new T.PerspectiveCamera();
  private readonly ground=obsidian(this.reflection.texture);
  private readonly quad=new T.PlaneGeometry(1,1);
  private readonly works:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>[]=[];
  private readonly dust:T.Points<T.BufferGeometry,T.ShaderMaterial>;
  private sounded=-1;

  constructor(studies?:PlateRasters['studies']) {
    for(const id of order) {
      const panel=new T.Mesh(this.quad,exhibit(study(id,studies?.[id])));
      this.stage.add(panel);
      this.works.push(panel);
    }
    const sparks=new T.BufferGeometry();
    const coords=Float32Array.from({length:3*240},(_,i)=>i%3===0?9*Math.sin(i*47):
      i%3===1?.12+(i*191%431)/74:(i*71%401)*.043);
    sparks.setAttribute('position',new T.BufferAttribute(coords,3));
    this.dust=new T.Points(sparks,new T.ShaderMaterial({
      uniforms:{time:{value:0},travel:{value:0},alpha:{value:1},size:{value:1}},
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`
        uniform float time,travel,alpha,size;
        varying float life;
        void main(){
          vec3 p=position;
          p.z=mod(p.z+travel,17.)-14.;
          p.xy+=.13*vec2(sin(time*.57+p.z),cos(time*.68+position.x));
          life=alpha*smoothstep(-14.,-6.,p.z)*(1.-smoothstep(-1.,3.,p.z))*(.6+.4*sin(1.7*time+position.z));
          vec4 eye=modelViewMatrix*vec4(p,1.);
          gl_PointSize=clamp(size*(.019+.012*sin(position.y*35.))/-eye.z,1.,6.);
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`
        varying float life;
        void main(){
          float r=length(gl_PointCoord-.5);
          gl_FragColor=vec4(1.,.79,.46,life*(1.-smoothstep(.03,.5,r))*.76);
        }`
    }));
    this.dust.frustumCulled=false;
    this.stage.add(this.dust);
  }

  // Each slot is reused only in the dark. At most two canvases are lit.
  update(foot:T.Vector3,time:number,travel:number,dawn:number,aspect:number,chime:(i:number)=>void) {
    const u=this.ground.material.uniforms;
    u.time.value=time;u.travel.value=travel;u.dawn.value=dawn;u.aspect.value=aspect;
    u.origin.value.copy(foot);
    const narrow=1-smoothstep(aspect,.76,1.55);
    const fade=1-smootherstep(dawn,.03,.57);
    const current=Math.floor((time-.06)/beat);
    let look=0;
    for(let i=0;i<this.works.length;i++){
      const panel=this.works[i];
      panel.visible=false;
      const index=current-T.MathUtils.euclideanModulo(current-i,this.works.length);
      const elapsed=time-.06-index*beat;
      if(index<0 || elapsed>=2*beat || !fade) continue;
      const age=elapsed*tempo;
      const side=sideOf(index);
      if(age>=.25 && index>this.sounded && dawn<.26) {this.sounded=index;chime(index);}
      const a=panel.material.uniforms;
      a.age.value=age;
      a.fade.value=smootherstep(elapsed,1.92/tempo,2*beat);
      a.gain.value=fade;
      const lift=smootherstep(age,0,1.52);
      const height=lerp(2.84,1.82,narrow);
      // Once anchored, a work has zero velocity along the path. Only the
      // first painting is closer to accommodate the preparatory half step.
      const along=index*beat*cruise+(index ? 3.54 : 3.67)+.76*narrow;
      panel.position.set(foot.x+side*lerp(3.06,1.55,narrow),2.01+.7*narrow-.1*(1-lift)+.026*Math.sin(age*2),
        foot.z+travel-along);
      panel.rotation.y=-side*(.68+.14*(1-lift)+.17*a.fade.value);
      panel.scale.set(1.15*height*1.55,height*1.55,1);
      panel.visible=true;
      look+=side*smootherstep(age,1.05,1.99)*(1-smootherstep(age,2.15,2.94));
    }
    const d=this.dust.material.uniforms;
    d.time.value=time;d.travel.value=travel;d.alpha.value=1-smoothstep(dawn,.26,.86);
    this.dust.position.copy(foot);
    return look*fade;
  }

  private readonly contacts=[new T.Vector3(0,0,-9),new T.Vector3(0,0,-9)];
  land(side:number,ahead:number,travel:number,time:number) {
    this.contacts[Number(side>0)].set(side*.11,ahead-travel,time);
  }

  private sizeMirror(renderer:T.WebGLRenderer,lens:T.PerspectiveCamera) {
    const smooth=isSmooth(renderer);
    const height=Math.max(1,Math.min(smooth?210:420,Math.ceil(renderer.domElement.height*(smooth ? .25 : .50))));
    const aspect=Number.isFinite(lens.aspect) && lens.aspect>0 ? lens.aspect : 1;
    this.reflection.setSize(Math.max(1,Math.ceil(height*aspect)),height);
    return height;
  }

  *prepare(renderer:T.WebGLRenderer,actor:T.Group,lens:T.PerspectiveCamera) {
    // Keep the two stage variants separate from the hall's lights. Poll
    // their actual programs because the hall borrows the same materials.
    const gl=renderer.getContext(),parallel=gl.getExtension('KHR_parallel_shader_compile');
    // Allocate the mirror before submitting shaders. Its first framebuffer
    // check can otherwise flush the pending stage links on ANGLE.
    this.sizeMirror(renderer,lens);
    renderer.initRenderTarget(this.reflection);
    yield;
    const before=new Set(renderer.info.programs);
    for(const pass of ['ground','stage','reflection']) {
      const parent=actor.parent,prior=renderer.getRenderTarget();
      this.stage.add(actor);
      try {
        if(pass==='reflection') renderer.setRenderTarget(this.reflection);
        if(pass==='ground') renderer.compile(this.ground,lens,this.stage);
        else renderer.compile(this.stage,lens);
      } finally {
        renderer.setRenderTarget(prior);
        actor.removeFromParent();
        parent?.add(actor);
      }
      yield;
    }
    const programs=renderer.info.programs?.filter(p=>!before.has(p))??[];
    for(const p of programs) {
      while(parallel && !gl.isContextLost() && p.usedTimes>0 &&
        !gl.getProgramParameter(p.program,parallel.COMPLETION_STATUS_KHR)) yield 'link' as const;
      if(p.usedTimes>0 && !gl.isContextLost()) p.getUniforms();
      yield;
    }
  }

  render(renderer:T.WebGLRenderer,hall:T.Scene,actor:T.Group,lens:T.PerspectiveCamera) {
    const {stage,reflection,virtual,ground}=this;
    const u=ground.material.uniforms;
    if(u.dawn.value>=1) {renderer.render(hall,lens);return;}
    const height=this.sizeMirror(renderer,lens);
    // The floor samples the upper part of the virtual view only. Leave a
    // generous guard band for the tilted lens and the blurred outer taps.
    const cut=u.dawn.value>0?0:Math.floor(height*.32);
    reflection.scissor.set(0,cut,reflection.width,height-cut);
    reflection.scissorTest=true;
    this.dust.material.uniforms.size.value=renderer.domElement.height;
    lens.updateMatrixWorld();
    u.inverseLens.value.copy(lens.projectionMatrixInverse);
    u.basis.value.setFromMatrix4(lens.matrixWorld);
    this.contacts.forEach((v,i)=>u.prints.value[i].set(v.x,v.y+u.travel.value,u.time.value-v.z));
    const clear=renderer.autoClear,prior=renderer.getRenderTarget();
    stage.add(actor);
    try {
      virtual.copy(lens,false);
      virtual.position.y*=-1;
      virtual.rotation.x*=-1;
      virtual.rotation.z*=-1;
      renderer.setRenderTarget(reflection);
      renderer.render(stage,virtual);
      renderer.setRenderTarget(prior);
      if(u.dawn.value>0) {
        renderer.render(hall,lens);
        renderer.autoClear=false;
        renderer.clearDepth();
      }
      renderer.render(ground,lens);
      renderer.autoClear=false;
      renderer.render(stage,lens);
    } finally {
      renderer.autoClear=clear;
      renderer.setRenderTarget(prior);
      hall.add(actor);
    }
  }

  dispose() {
    this.reflection.dispose();
    this.ground.material.dispose();
    this.ground.geometry.dispose();
    this.dust.material.dispose();
    this.dust.geometry.dispose();
    this.quad.dispose();
    for(const panel of this.works) {
      panel.material.uniforms.art.value.dispose();
      panel.material.dispose();
    }
    this.stage.clear();
  }
}
