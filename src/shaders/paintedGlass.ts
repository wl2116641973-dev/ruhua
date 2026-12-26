import * as THREE from 'three';

// The glass is behind the carved reveal. Project the view through a second
// plane inside the house, so curtains and candlelight shift behind the bars.
export function paintedGlass() {
  return new THREE.ShaderMaterial({
    uniforms:{uVisitor:{value:new THREE.Vector2(-1,10)},uBellWave:{value:new THREE.Vector4(0,0,0,-1)}},
    vertexShader:/* glsl */ `
      varying vec3 facing;
      varying vec2 st;
      varying float seed,power,tall,visitor;
      uniform vec2 uVisitor;
      uniform vec4 uBellWave;
      void main() {
        vec4 world=instanceMatrix*vec4(position,1.);
        st=uv*2.-1.;
        seed=fract(float(gl_InstanceID)*.618034);
        power=instanceColor.r;
        visitor=float(gl_InstanceID)==uVisitor.x ? uVisitor.y : -1.;
        if(uBellWave.w>=0.) {
          float arrival=uBellWave.w-distance(instanceMatrix[3].xyz,uBellWave.xyz);
          float gleam=smoothstep(-1.9,0.,arrival)*(1.-smoothstep(.4,8.,arrival));
          power=max(power,gleam*(1.-smoothstep(23.,28.,uBellWave.w-arrival)));
        }
        tall=step(1.5,instanceMatrix[1].y);
        vec3 eye=cameraPosition-world.xyz;
        facing=vec3(dot(eye,normalize(instanceMatrix[0].xyz)),eye.y,dot(eye,instanceMatrix[2].xyz));
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:/* glsl */ `
      varying vec3 facing;
      varying vec2 st;
      varying float seed,power,tall,visitor;
      float line(float dist,float width,float aa) {
        return 1.-smoothstep(width-aa,width+aa,abs(dist));
      }
      void main() {
        vec3 eye=normalize(facing);
        vec2 parallax=eye.xy/max(.33,eye.z);
        vec2 p=st-parallax*vec2(.34,.21);
        float border=max(abs(st.x),abs(st.y));
        float reflection=st.x-.54*st.y+.61*parallax.x+.24*parallax.y;
        float streak=exp(-34.*pow(abs(reflection-.42),2.))+.63*exp(-112.*pow(abs(reflection-.69),2.));
        float ripple=sin(st.x*17.+st.y*7.+seed*34.)*sin(24.*st.y-4.*st.x);
        float fresnel=pow(1.-max(0.,eye.z),3.);
        vec3 sky=vec3(.041,.136,.31)*(.07+.28*streak+.058*ripple+.54*fresnel);
        float lamp=exp(-1.55*dot(p-vec2(seed-.5,-.28),p-vec2(seed-.5,-.28)));
        float folds=sin(p.x*39.+1.8*sin(p.y*3.+seed))*.09+.85;
        float hem=smoothstep(.53,.68,abs(p.x)+.16*p.y*p.y+.065*p.y);
        float blind=hem*(.39+.31*folds);
        vec3 shade=mix(vec3(.007,.018,.049),vec3(.018,.041,.098),.5+.5*st.y);
        vec3 color=mix(vec3(1.29,.39,.056),vec3(1.79,.87,.218),.23+seed*.69);
        color=color*(.74+.21*folds-.12*st.y)+vec3(1.7,1.09,.49)*lamp;
        color*=mix(vec3(1.),vec3(.56,.33,.25)*folds,blind);
        float leading=0.;
        if(tall>.5) {
          // Cobalt borders, honey-coloured lozenges and a six-petal roundel.
          vec2 g=st*vec2(1.,3.42);
          float cap=length(vec2(g.x,max(g.y-2.42,0.)));
          border=max(cap,-st.y);
          float aa=clamp(.66*fwidth(g.y),.006,.18);
          vec2 cell=vec2(g.x+g.y,g.x-g.y)*1.17;
          vec2 diamond=abs(fract(cell+.5)-.5);
          float seam=line(min(diamond.x,diamond.y),.036,aa);
          float jewel=fract(dot(floor(cell),vec2(.31,.57))+.63*seed);
          vec3 honey=mix(vec3(1.58,.45,.066),vec3(2.88,1.76,.54),jewel);
          vec3 glass=mix(vec3(.098,.33,.97),vec3(.47,1.17,1.63),jewel);
          float band=smoothstep(.68,.73,cap);
          color=mix(honey,glass,band);
          leading=max(.77*seam,line(cap-.709,.03,aa));
          vec2 rose=g-vec2(0.,1.87);
          float r=length(rose),a=atan(rose.y,rose.x+.0001);
          float petal=.45+.115*cos(6.*a);
          float disk=1.-smoothstep(.73-aa,.73+aa,r);
          vec3 flower=mix(vec3(.099,.42,1.4),vec3(2.6,.84,.164),1.-smoothstep(petal-aa,petal+aa,r));
          flower=mix(flower,vec3(3.6,2.5,1.23),1.-smoothstep(.19-aa,.19+aa,r));
          color=mix(color,flower,disk);
          leading=mix(leading,max(line(r-petal,.037,aa),line(r-.20,.038,aa)),disk);
          leading=max(leading,line(r-.73,.038,aa));
          color*=(.83+.52*lamp+.12*ripple);
          shade+=color*.014;
        }
        // A passer-by pauses behind the curtain and raises a hand in the lamplight.
        if(visitor>=0. && visitor<3.6 && tall<.5) {
          float t=smoothstep(.08,1.44,visitor)+smoothstep(2.31,3.56,visitor);
          vec2 q=p-vec2((t-1.)*1.91+.16,.14+.048*sin(visitor*7.2));
          float head=length(q*vec2(.83,1.))-.25;
          float shoulders=length(vec2(q.x*.74,max(q.y+.67,0.)))-.39;
          float wave=smoothstep(1.09,1.61,visitor)*(1.-smoothstep(2.25,2.74,visitor));
          vec2 elbow=vec2(-.37,-.62);
          vec2 arm=vec2(-.16+.146*sin(visitor*15.)*wave,.79*wave+.015);
          float along=clamp(dot(q-elbow,arm)/dot(arm,arm),0.,1.);
          float sleeve=length(q-elbow-along*arm)-(.093+.042*smoothstep(.75,1.,along));
          float silhouette=1.-smoothstep(-.038,.071,min(sleeve,min(head,shoulders)));
          color*=1.-.88*silhouette;
        }
        float light=power*(1.-.87*leading);
        vec3 glass=mix(shade*(1.-.79*leading),color,light)+sky*(1.-.79*power);
        glass*=1.-.8*smoothstep(.80,1.02,border);
        glass*=1.-.35*smoothstep(.12,.88,st.y);
        if(border>1.) discard;
        gl_FragColor=vec4(glass,1.-light);
        #include <colorspace_fragment>
      }`,
  });
}
