import * as T from 'three';

// A single depth-tested pass. Leave the alpha channel as inverse emissive
// coverage for the night bloom pass. The whole rig inherits the tree's sway.
export function cypressLight(tips:T.Vector3[],age:T.IUniform,registration:T.IUniform){
  const geo=new T.PlaneGeometry(1,1);
  const material=new T.ShaderMaterial({
    uniforms:{age,registration},transparent:true,depthWrite:false,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    vertexShader:`
      uniform float age,registration;
      varying vec2 st;
      varying vec3 tint;
      varying float power;
      void main(){
        float i=float(gl_InstanceID);
        vec3 seed=instanceMatrix[3].xyz;
        vec3 p=seed;
        float size=1.;
        float flash=smoothstep(3.74,4.22,age)*(1.-smoothstep(4.22,5.92,age));
        float phase=age*2.4+5.1*i;
        tint=vec3(1.,.61,.12);
        st=position.xy*2.;
        if(i<13.){
          float lead=i<.5?1.:.36;
          power=smoothstep(-.29,.18,age-p.y*.204)*(.8+.16*sin(phase)+flash);
          size=lead*(4.6+.48*sin(phase)+4.1*flash);
          p.y+=.08;
        }else if(i<173.){
          // Two broken spirals, led by incandescent paint and trailing sparks.
          float t=seed.x;
          float a=t*17.467+seed.z*.62+seed.y*3.14159;
          float radius=3.55-2.95*t+.51*sin(3.14159*t)+.39*seed.z;
          p=vec3(sin(a)*radius+t*(1.1*sin(9.*t)+1.32),
            .57+20.*t+seed.z*.35,cos(a)*radius+.69*t*cos(11.*t));
          float behind=age-4.22*t;
          power=smoothstep(-.24,.08,behind)*(1.-smoothstep(.07,1.53,behind));
          size=(.35+.68*seed.z)*(.92+.27*sin(phase));
          if(seed.y>.5)tint=vec3(.29,1.,.68);
        }else{
          float wave=age-3.94;
          float t=fract(max(0.,wave)*(.13+.14*seed.x)+seed.y);
          float a=i*2.39996+t*3.2;
          float radius=(.18+sqrt(t)*(1.3+seed.z*3.2))*(1.+.47*flash);
          p=vec3(1.77+sin(a)*radius,19.62+t*(2.6+4.8*seed.x),cos(a)*radius);
          power=smoothstep(.0,.56,wave)*sin(t*3.14159)*(.64+.32*sin(phase));
          size=(.19+.39*seed.z)*(1.+flash);
          if(i>336.){
            // Concentric, staggered expanding ripples above the topmost bud.
            t=(wave-step(386.,i)*.38)*.61;
            float ring=clamp(t,0.,1.);
            a=i*.125664+ring*.74;
            p=vec3(1.77+sin(a)*5.3*ring,20.17+1.92*ring+.12*sin(a*6.),cos(a)*5.3*ring);
            power=sin(3.14159*ring);
            size=.32+.28*seed.z;
          }
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        power*=1.-smoothstep(.0,.48,registration);
        power*=smoothstep(.32,1.25,-eye.z);
        eye.xy+=position.xy*size*step(.002,power);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying vec3 tint;
      varying float power;
      void main(){
        float d=length(st);
        vec2 ray=abs(st);
        float star=exp(-12.*sqrt(ray.x*ray.y)-2.6*d);
        float core=exp(-94.*d*d);
        float halo=exp(-5.2*d);
        float light=(.63*halo+core+1.8*star)*(1.-smoothstep(.71,1.,d));
        gl_FragColor=vec4(tint*1.68+vec3(.38,.55,1.)*core,min(1.,power*light));
      }`
  });
  const mesh=new T.InstancedMesh(geo,material,437);
  const m=new T.Matrix4(),fract=(x:number)=>x-Math.floor(x);
  for(let i=0;i<mesh.count;i++){
    const p=tips[i];
    if(p)m.makeTranslation(p.x,p.y,p.z);
    else m.makeTranslation(i<173?Math.floor((i-13)/2)/79:fract(i*.618034),
      i<173?i%2:fract(i*i*.754877),fract(i*i*.23113));
    mesh.setMatrixAt(i,m);
  }
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,13,0),16);
  mesh.name='枝梢 · 星尘与光轮';
  return mesh;
}
