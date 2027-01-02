import * as T from 'three';

export class ReturnPortal {
  private readonly frame=new T.Group();
  private readonly veil:T.ShaderMaterial;
  private age=0;
  private armed=false;

  constructor(parent:T.Group,spawn:T.Vector3,garden:boolean) {
    this.frame.position.copy(spawn);
    this.frame.name=garden?'归画 · 莲影':'归画 · 星涡';
    this.veil=new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{time:{value:0},garden:{value:+garden},
        gold:{value:new T.Color(garden?0xffddc8:0xffcf59)},
        ink:{value:new T.Color(garden?0x62ead4:0x5686ff)}},
      vertexShader:`varying vec2 q;
        void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 q;
        uniform float time,garden;
        uniform vec3 gold,ink;
        void main(){
          float a=atan(q.y,abs(q.x)<1.e-6 ? 1.e-6 : q.x), r=length(q);
          float w=a*3.+r*16.-time*1.6;
          float edge=r+.018*sin(w)+garden*.036*cos(a*8.+.4*sin(time));
          float rim=exp(-abs(edge-.765)*95.)+.6*exp(-abs(edge-.82)*140.);
          float halo=exp(-abs(edge-.78)*13.);
          float stroke=pow(.5+.5*cos(w+.45*sin(7.*a-time)),6.);
          float glint=pow(.5+.5*cos(19.*a-time),14.)*halo;
          float alpha=rim+halo*.53+glint+.19*stroke+.09;
          gl_FragColor=vec4(mix(ink,gold,clamp(rim+glint+.26*stroke,0.,1.)),
            min(1.,alpha)*(1.-smoothstep(.85,1.,r))*smoothstep(0.,1.2,time));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const panel=new T.Mesh(new T.PlaneGeometry(3.35,4.25),this.veil);
    panel.position.y=1.59;
    this.frame.add(panel);
    parent.add(this.frame);
  }

  hide() {
    this.frame.visible=false;
    this.age=0;
    this.armed=false;
    this.veil.uniforms.time.value=0;
    this.frame.scale.setScalar(.7);
  }

  update(dt:number,p:T.Vector3,walking:boolean) {
    this.frame.visible=true;
    this.age+=dt;
    this.veil.uniforms.time.value=this.age;
    this.frame.scale.setScalar(.7+.3*T.MathUtils.smoothstep(this.age,0,1.2));
    const {x,y,z}=this.frame.position;
    const d=Math.hypot(p.x-x,p.z-z);
    // Loading a full save puts the player inside the gate. Require a fresh approach.
    if(d>1.85) this.armed=true;
    if(d>1.6) this.frame.rotation.y=Math.atan2(p.x-x,p.z-z);
    return walking && this.armed && d<1.55 && Math.abs(p.y-y)<.65;
  }

  dispose() {
    this.frame.removeFromParent();
    for(const child of this.frame.children) if(child instanceof T.Mesh) child.geometry.dispose();
    this.frame.clear();
    this.veil.dispose();
  }
}
