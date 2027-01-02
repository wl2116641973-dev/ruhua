import * as THREE from 'three';

// One indexed draw, three scales of paint. Each family has a wet, broad
// underpainting, offset hairs and detached dabs on the very same flow line.
export function starCurrent(progress:{value:number},foot:{value:THREE.Vector3},dawn:{value:number}) {
  const geo=new THREE.BufferGeometry();
  const positions:number[]=[],seeds:number[]=[],indices:number[]=[];
  let state=1889;
  const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  for(let i=0;i<498;i++) {
    const segments=i<18 ? 88 : 1;
    const a=rand(),b=rand(),c=rand();
    for(let j=0;j<=segments;j++) {
      const k=positions.length/3,x=j/segments-.5;
      positions.push(x,.5,0,x,-.5,0);
      seeds.push(i,a,b,c,i,a,b,c);
      if(j) indices.push(k-2,k-1,k,k-1,k+1,k);
    }
  }
  geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('seed',new THREE.Float32BufferAttribute(seeds,4));
  const mesh=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{progress,foot,dawn},
    vertexShader:`
      uniform float progress,dawn;
      uniform vec3 foot;
      attribute vec4 seed;
      varying vec2 brush;
      varying vec4 ink;
      varying float kind;
      const float tau=6.2831853;

      vec3 stream(float u,float lane,float jitter) {
        float t=progress;
        float coil=smoothstep(.26,.94,u);
        float peel=smoothstep(.42,.68,t);
        float a=tau*(lane/3.+u*1.27-.94*t)+.28*sin(7.*u-6.*t);
        float r=(.96+.56*sin(3.14*u)+jitter)*(.94+.12*sin(10.*u+lane));
        vec3 hand=foot+vec3(0.,.20,0.);
        vec3 center=vec3(0.,2.76,.13);
        vec3 p=mix(hand,center,coil);
        if(dawn<.5) {
          // A helix rises underneath the cape, then opens into the painted sky.
          p.y+=(1.-coil)*u*2.08;
          p+=r*vec3(cos(a),(.22+.63*coil)*sin(a),(.93-.90*coil)*sin(a));
        } else {
          // Three wakes break at different heights and drift across the frame.
          float tide=tau*(.27*lane+u*.98-.51*t);
          p.y+=.17*lane+.24*sin(tide+.9)+.24*jitter;
          p.y+=.29*sin(5.*u+7.*t)+.59*coil*sin(tide);
          p.x+=r*1.32*cos(tide);
          p.z+=r*.81*(1.-coil)*sin(tide);
        }
        // Detached strokes bank past the lens as the view opens below them.
        float flight=tau*(lane/3.+.71*u-.74*t)+.18*jitter;
        vec2 orbit=vec2(cos(flight),sin(flight));
        float open=smoothstep(.56,.93,t);
        vec3 turn=center+vec3(orbit*vec2(1.,1.-.38*dawn)*(.10+1.35*u+.95*open+jitter*.48),.38*u+.5*open);
        p=mix(p,turn,peel);
        p.z=max(.05,p.z+.28*(1.-coil)*(1.-peel));
        return (modelViewMatrix*vec4(p,1.)).xyz;
      }
      void main(){
        float t=progress,x=position.x+.5;
        float lane=mod(seed.x,3.);
        bool ribbon=seed.x<18.;
        bool wide=seed.x<3.;
        // A few low sheets of vapour share the index buffer with the
        // sparkles. Keep the air behind the silhouette, not over the face.
        if(seed.x>=480.){
          kind=4.;
          brush=position.xy*2.;
          float fade=smoothstep(.08,.38,t)*(1.-smoothstep(.5,.79,t));
          vec3 fog=vec3((seed.y-.56)*5.7+.91*t,1.13+seed.z*1.76+.26*sin(seed.w*6.+6.*t),.16+.86*seed.w);
          vec4 view=modelViewMatrix*vec4(fog,1.);
          view.xy+=position.xy*vec2(2.1+1.7*seed.w,.58+.64*seed.z)*(fade*dawn);
          ink=vec4(.92,1.,.88,.112*fade*dawn);
          gl_Position=projectionMatrix*view;
          return;
        }
        bool spark=seed.x>=416.;
        kind=spark ? 3. : wide ? 0. : ribbon ? 1. : 2.;
        float lead=smoothstep(.015,.24,t);
        float chase=smoothstep(.30,.61,t);
        float shift=.035*lane*(1.-chase);
        float u=mix(1.-lead,1.,x);
        u=mix(u,.32*x+.68*u,chase);
        float jitter=(seed.z-.5)*(wide?.03:ribbon?.24:.99);
        float f=fract(seed.y-t*(.84+.16*seed.w)+1.12*chase);
        if(!ribbon) u=f+.014*position.x*(.25+seed.w);
        vec3 eye=stream(u,lane,jitter);
        float live=smoothstep(.0+shift,.15+shift,t)*(1.-smoothstep(.49,.73,t));
        float alpha=live;
        if(!ribbon){
          alpha=smoothstep(.035,.18,t)*(1.-smoothstep(.71,.94,t));
          alpha*=smoothstep(1.-lead-.08,1.-lead+.12,f)*sin(3.14159*f);
        }
        if(spark){
          eye=stream(f,lane,jitter);
          eye.xy+=position.xy*(.085+.24*seed.w);
          alpha*=.64+.36*cos(seed.z*178.+t*26.);
        }else{
          vec2 tangent=stream(u+.001,lane,jitter).xy-eye.xy;
          vec2 n=normalize(vec2(-tangent.y,tangent.x)+vec2(.000001));
          float w=wide ? .124 : ribbon ? .006+.013*seed.w : .004+.015*seed.z;
          if(ribbon) w*=sin(3.14159*x)*(.85+.22*sin(23.*x+6.*t+lane));
          eye.xy+=position.y*2.*w*n;
        }
        vec3 dye=lane<.5 ? vec3(1.,.68,.15) : lane<1.5 ? vec3(.12,.48,.98) : vec3(.64,.91,1.);
        if(dawn>.5) dye=lane<.5 ? vec3(1.,.75,.82) : lane<1.5 ? vec3(.56,.95,.81) : vec3(1.,.94,.72);
        if(!wide) dye=mix(dye,vec3(1.,.99,.82),seed.z*.46);
        if(spark) dye=mix(dye,vec3(1.,.99,.9),.76);
        alpha*=smoothstep(.32,1.04,-eye.z);
        brush=position.xy*2.;
        ink=vec4(dye,alpha);
        gl_Position=projectionMatrix*vec4(eye,1.);
      }
    `,
    fragmentShader:`
      varying vec2 brush;
      varying vec4 ink;
      varying float kind;
      uniform float dawn;
      void main(){
        vec2 d=abs(brush);
        float a;
        vec3 c=ink.rgb;
        if(kind>3.5){
          float plume=brush.y+.16*sin(4.*brush.x+6.*brush.y);
          a=(1.-smoothstep(.04,1.,d.x))*(1.-smoothstep(.0,.83,abs(plume)));
        }else if(kind>2.5){
          float star=1.-smoothstep(.64,1.,sqrt(d.x)+sqrt(d.y*.81));
          float fleck=1.-smoothstep(.04,.22,length(d*vec2(.5,1.6)));
          a=mix(star,fleck,dawn)+.32*exp(-5.*length(d));
        }else {
          float fiber=.5+.5*sin(brush.y*38.+2.*sin(brush.x*14.));
          float tip=1.-d.x*d.x;
          if(kind<.5){
            // Broken dry margins around a single loaded bristle.
            a=tip*(1.-smoothstep(.28,1.,d.y))*(.25+.26*fiber);
            a*=1.-.52*dawn;
            c=mix(c*.38,c,smoothstep(-.84,.5,brush.y));
          } else if(kind<1.5){
            a=tip*(1.-smoothstep(.0,.88,d.y))*(.84+.16*fiber);
          } else a=tip*(1.-smoothstep(.32,.94,d.y))*(.76+.24*fiber);
        }
        gl_FragColor=vec4(c,ink.a*a);
      }
    `,
  }));
  mesh.frustumCulled=false;
  mesh.visible=false;
  mesh.name='追随画家的三道星流与水痕';
  return mesh;
}
