// The gallery and the landscape use linear light. The last sample must come
// from exactly the same pixel as the first frame rendered outside the hall.
export const threshold = /* glsl */`
  uniform sampler2D uArt,uVista,uLoss;
  uniform vec2 uCrop,uRippleCenter;
  uniform float uCenter,uDawn,uPortalOpen,uRepair,uEnter,uHouse,uPreview;
  varying vec2 vUv;
  varying vec4 vClip;
  const vec2 aspect=vec2(1.25,1.);
  const vec3 yellow=vec3(1.,.60,.083), ice=vec3(.27,.71,1.);
  const vec3 pearl=vec3(1.,.94,.71), rose=vec3(1.,.48,.59);

  // Estimate paint height from the local pigment load. Use the footprint
  // of the hanging canvas, so ridges recede into the weave across the hall.
  float loadAt(vec2 st){
    vec3 c=texture2D(uArt,st).rgb;
    return sqrt(dot(c,vec3(.31,.55,.14))+.016);
  }
  vec3 varnished(vec2 st,vec2 uv,vec3 c){
    vec2 pitch=max(1./vec2(textureSize(uArt,0)),.84*fwidth(st));
    vec2 relief=vec2(loadAt(st+vec2(pitch.x,0.))-loadAt(st-vec2(pitch.x,0.)),
                     loadAt(st+vec2(0.,pitch.y))-loadAt(st-vec2(0.,pitch.y)));
    vec2 yarn=uv*vec2(538.,447.)*6.283185;
    vec2 visible=1.-smoothstep(vec2(1.35),vec2(3.45),fwidth(yarn));
    relief+=.039*cos(yarn)*visible;
    vec3 n=normalize(vec3(-relief*mix(1.45,.89,uDawn),1.));
    vec3 l=normalize(vec3((.31-uv.x)*.76,1.45-uv.y,.68));
    vec3 v=normalize(cameraPosition-vec3(uCenter+(uv.x-.5)*4.75,2.76+(uv.y-.5)*3.8,0.));
    vec3 h=normalize(l+v);
    float wax=pow(max(0.,dot(h,n)),34.)*(.044+.056*length(relief));
    float raking=dot(n,l)-l.z;
    float pool=exp(-dot(uv-vec2(.43,.89),uv-vec2(.43,.89))*2.8);
    vec2 edge=min(uv,1.-uv)*aspect;
    float shade=1.-.63*exp(-min(edge.x,edge.y)*89.);
    vec3 paint=c*(.84+.27*pool+.83*raking)+vec3(1.,.91,.73)*(wax+.046*max(0.,raking));
    // Rake the existing impasto once, without another texture fetch or pass.
    if(uPreview>0.){
      vec2 q=(uv-mix(vec2(.48,.68),vec2(.54,.24),uDawn))*aspect;
      float a=uPreview;
      float pulse=smoothstep(0.,.27,a)*(1.-smoothstep(.55,1.,a));
      float r=length(q*vec2(1.,1.+1.9*uDawn));
      float phase=uDawn>.5 ? r*51.-a*17.+.56*sin(q.x*62.) :
        atan(q.y,q.x+.000001)*2.+r*32.-a*7.;
      float crest=smoothstep(.48,1.,sin(phase));
      vec3 tint=mix(mix(ice,pearl,c.r),mix(vec3(.39,.98,.87),rose,c.r),uDawn);
      paint+=tint*pulse*crest*exp(-7.*r*r)*(.048+.31*length(relief)+.09*c.g);
    }
    return mix(paint*shade,c,smoothstep(.0,.18,uEnter));
  }

  // Use the same displaced coordinate for the oil and the missing strokes.
  vec3 canvasAt(vec2 coord){
    vec2 st=.5+(coord-.5)*uCrop;
    vec3 color=texture2D(uArt,st).rgb;
    color=varnished(st,coord,color);
    if(uRepair<1.){
      vec4 chip=texture2D(uLoss,vec2(st.x,1.-st.y));
      float edge=chip.b-uRepair;
      float mask=chip.a*(1.-smoothstep(.035,.38,uEnter));
      float gap=mask*smoothstep(-.009,.008,edge);
      vec3 base=mix(vec3(.007,.012,.026),vec3(.017,.014,.024),uDawn);
      color=mix(color,base*(.61+.79*chip.r),gap);
      color*=1.+.16*mask*(1.-smoothstep(0.,.018,abs(edge)));
    }
    return color;
  }
  float ridge(float x,float width){
    float a=x*width;
    return 1./(1.+a*a);
  }

  // A tight inner eddy combs the sky into several asymmetric bands.
  // Adjacent grooves have different rake, length and exposure.
  vec3 night(vec2 q,float p,float t,vec2 screen){
    float r=length(q);
    vec2 radial=q/max(.001,r);
    float theta=atan(q.y,q.x+.000001);
    float awake=smoothstep(.0,.20,p);
    float wet=awake*(1.-smoothstep(.32,.94,t));
    float reach=smoothstep(-.06,.15,1.98*p-r);
    float front=r-1.63*p;
    float curl=wet*reach*exp(-5.9*r*r);
    float a=theta+8.3*r-6.4*p+.34*sin(3.*theta+12.*r-4.*p);
    float groove=2.*a+8.*r+.51*sin(theta*3.+16.*r+2.*p);
    float ribs=sin(9.*groove+1.35*sin(4.*a+30.*r));
    float impasto=.54+.26*ribs+.2*sin(19.*groove+2.*ribs);
    float spiral=.5+.5*cos(groove);
    float twist=curl*(.24+1.55*smoothstep(.12,.65,p)+.18*spiral+.021*ribs);
    float c=cos(twist),s=sin(twist);
    vec2 src=vUv+(mat2(c,-s,s,c)*q-q+radial*.016*wet*ridge(front,26.))/aspect;
    vec3 col=canvasAt(src);
    float band=smoothstep(.37,.96,spiral);
    float k=wet*reach*(1.-smoothstep(.23,.62,r));
    vec3 pigment=mix(vec3(.004,.027,.123),vec3(.026,.22,.62),.16+.79*band);
    col=mix(col,pigment*(.72+.52*impasto),k*(.54+.25*impasto));
    float gold=smoothstep(-.24,.41,cos(a+4.*r));
    vec3 crest=mix(ice,yellow,gold);
    col*=1.-k*(.28+.31*gold);
    col+=yellow*k*gold*.48*smoothstep(.96,1.,spiral)*(.65+impasto);
    col+=crest*(.14+.86*impasto)*k*(.23*band+.74*smoothstep(.94,1.,spiral));
    col+=wet*ridge(front,61.)*(.22+.36*impasto)*ice;
    float pulse=smoothstep(.44,.59,p)*(1.-smoothstep(.60,.71,p));
    col+=mix(yellow,pearl,pulse)*(.28*curl+2.*pulse)*exp(-18.*r);
    if(t>0.){
      float lip=r-(.006+.60*t)+.041*sin(groove)*sin(t*3.14159)+.003*ribs;
      float through=smoothstep(0.,.08,t)*(1.-smoothstep(-.037,.029,lip));
      float wetEdge=ridge(lip,22.);
      vec2 tangent=vec2(q.y,-q.x);
      vec2 uv=screen+(1.-t)*(.33*tangent+.14*radial*wetEdge);
      vec3 beyond=texture2D(uVista,uv).rgb;
      // The sky holds a last wash of Prussian blue while the opening
      // passes the lens. Let the unrestored landscape take over gradually.
      float sky=smoothstep(.28,.63,screen.y)*(1.-smoothstep(.46,.91,t));
      beyond+=sky*vec3(.005,.035,.15)*(1.-min(1.,beyond.r*2.));
      beyond*=1.+sky*vec3(.06,.18,.29);
      col=mix(col,beyond,through);
      col+=mix(yellow,ice,spiral)*(.21*wetEdge+ridge(lip,111.)*(.26+impasto))*(1.-t)*smoothstep(0.,.09,t);
    }
    return col;
  }

  // Oblique wavefronts, seen at grazing incidence. Two echoes from the
  // waterline interrupt the first reflection and break it into short dabs.
  vec3 pond(vec2 q,float p,float t,vec2 screen){
    float swell=smoothstep(0.,.12,p)*(1.-smoothstep(.32,.98,t));
    vec2 elliptic=vec2(q.x,q.y*1.63);
    float r=length(elliptic);
    vec2 dir=elliptic/max(.001,r);
    float echo=length(elliptic-vec2(.24,.15));
    float train=1.52*p-r;
    float advance=smoothstep(-.04,.09,train);
    float brush=sin(q.x*47.+sin(83.*q.y+7.*p))+sin(91.*q.x-31.*q.y-14.*p);
    float wave=r*56.-p*84.+.19*brush;
    float crossWave=echo*46.-p*76.+.19*brush;
    float ripple=sin(wave)+.43*sin(1.67*wave+.54)+.46*sin(crossWave)*smoothstep(.14,.34,p);
    float weight=swell*advance*(.53+.47*exp(-3.6*abs(train)));
    vec2 bend=weight*(vec2(dir.x*.009,dir.y*.022)*ripple+vec2(.001,.0026)*brush);
    vec3 col=canvasAt(vUv+bend);
    float slit=sin(247.*q.y+5.*sin(36.*q.x+13.*p)+.78*brush+6.*ripple);
    float gleam=smoothstep(.70,1.,cos(wave))*(.37+.32*slit+.19*brush);
    float pause=smoothstep(.39,.58,p)*(1.-smoothstep(.60,.79,p));
    col=mix(col,col*vec3(.63,.82,1.)+vec3(.015,.088,.138),weight);
    col*=1.+weight*(.24*ripple-.24*smoothstep(.52,.96,sin(wave)));
    col+=weight*(mix(rose,pearl,.52+.48*dir.y)*max(0.,gleam)*.73+
      vec3(.35,.79,.69)*(.31*ridge(train,34.)+.16*smoothstep(.88,1.,cos(crossWave))));
    col+=pearl*swell*(.32+.82*pause)*exp(-8.*r)*(.65+.35*slit);
    if(t>0.){
      vec2 edge=q*vec2(.82,1.72-.62*t);
      float lip=length(edge)-.63*t+.006*brush+.012*ripple;
      float through=smoothstep(.0,.11,t)*(1.-smoothstep(-.056,.048,lip));
      float sheen=ridge(lip,19.);
      vec2 uv=screen+(1.-t)*(bend*(.13+1.6*sheen)+vec2(0.,-.046*sheen));
      vec3 beyond=texture2D(uVista,uv).rgb;
      float ray=sin(screen.x*18.-screen.y*8.+.42*sin(screen.y*9.));
      beyond+=vec3(.15,.13,.074)*smoothstep(.28,.96,screen.y)*
        (1.-smoothstep(.37,.89,t))*(.76+.24*ray);
      col=mix(col,beyond,through);
      col+=(mix(rose,pearl,.58+.4*slit)*(.38*sheen+.58*ridge(lip,91.))+
        vec3(.19,.51,.45)*ridge(lip-.056,65.)*.45)*(1.-t)*smoothstep(0.,.09,t);
    }
    return col;
  }
  void main(){
    float p=uEnter,t=uPortalOpen;
    vec2 screen=.5+.5*vClip.xy/vClip.w;
    vec3 rgb;
    if(p<=0.) rgb=canvasAt(vUv)*(1.-.63*uHouse);
    else if(t>=.91) rgb=texture2D(uVista,screen).rgb;
    else {
      vec2 focus=mix(uRippleCenter,vec2(.5),smoothstep(.025,.36,p));
      vec2 q=(vUv-focus)*aspect;
      if(uDawn>.5) rgb=pond(q,p,t,screen);
      else rgb=night(q,p,t,screen);
      if(t>.77) rgb=mix(rgb,texture2D(uVista,screen).rgb,smoothstep(.77,.91,t));
    }
    gl_FragColor=vec4(rgb,1.);
    #include <colorspace_fragment>
  }
`;
