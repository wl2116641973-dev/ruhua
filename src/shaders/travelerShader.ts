import * as THREE from 'three';
import { crossingVertex, crossingFragment } from './crossing';
import { shadowVertex, shadowFragment } from './moonShadow';

const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const bristles = /* glsl */ `
float hash21(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x),
             mix(hash21(i+vec2(0,1)), hash21(i+1.), f.x), f.y);
}
// Stagger each row of dabs, cut back the ends and catch the light on one lip.
vec2 daubs(vec2 p) {
  p.x += hash21(vec2(floor(p.y), 1.3));
  vec2 cell = floor(p), q = fract(p)*2.-1.;
  float seed = hash21(cell);
  q.y += q.x*q.x*(seed-.5)*.62;
  float ink = 1.-smoothstep(.38, 1.09, dot(q,q));
  float lip = 1.-smoothstep(.04,.32,abs(q.y+.41));
  return vec2((seed-.46)*ink, ink*(lip+.19*sin(19.*q.y+seed*7.)));
}
`;

export function createTravelerMaterial(surface: 'mantle' | 'silk' | 'ink' | 'gold' | 'leg' | 'leather' | 'brass') {
  return new THREE.ShaderMaterial({
    defines: { [surface.toUpperCase()]: 1 },
    side: THREE.DoubleSide,lights:true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      uTime: { value: 0 }, uRestoration: { value: 0 },
      uPassage:{value:0},uPresence:{value:1}, uSpread: { value: 0 }, uKnee: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalEye,vEye;
      ${shadowVertex}
      ${crossingVertex}
      #ifdef MANTLE
        attribute float panel;
        varying float vPanel;
      #endif
      #ifdef LEG
        uniform float uKnee;
      #endif
      void main(){
        vUv=uv;
        #ifdef MANTLE
          vPanel=panel;
        #endif
        vec3 p=position;
        vec3 n=normal;
        #ifdef LEG
          // Older callers can still supply a continuous trouser mesh.
          // The joint rig leaves uKnee at zero in both shadow and colour passes.
          if(uKnee!=0.) {
            float angle=uKnee*smoothstep(.225,.42,-p.y);
            mat2 bend=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
            vec2 pivot=vec2(-.321,0.);
            p.yz=pivot+bend*(p.yz-pivot);
            n.yz=bend*n.yz;
          }
        #endif
        vNormalEye=normalMatrix*n;
        projectMoon((modelMatrix*vec4(p,1.)).xyz,normalize(vNormalEye*mat3(viewMatrix)));
        vEye=(modelViewMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*enterCanvas(p,vec4(vEye,1.));
      }
    `,
    fragmentShader: /* glsl */ `
      ${bristles}
      ${shadowFragment}
      ${crossingFragment}
      varying vec2 vUv;
      varying vec3 vNormalEye,vEye;
      uniform float uTime,uRestoration,uSpread;
      uniform float uDye,uLily;
      uniform vec3 uShade,uSilk,uBloom,uHalo,uThread,uRibbon;
      uniform float uSoak;
      #ifdef MANTLE
        varying float vPanel;
      #endif
      #if defined(MANTLE) || defined(SILK)
      // Warp, weft and slubs stay in material space. Filter each yarn
      // independently as the fabric folds away from the eye.
      vec3 linen(vec2 st,float value,float nap,float hem,float cord) {
        vec2 yarn=st*vec2(96.,144.);
        vec2 resolved=1.-smoothstep(vec2(.16),vec2(.54),fwidth(yarn));
        vec2 weave=cos(6.283185*yarn+nap*.85)*resolved;
        float slub=noise2(st*vec2(117.,9.))-.5;
        float thread=.041*weave.x+.028*weave.y+.116*slub+.091*(nap-.5);
        vec3 pearl=mix(vec3(.314,.292,.316),vec3(.824,.741,.605),smoothstep(.04,.86,value));
        pearl+=vec3(.079,.119,.17)*smoothstep(.45,1.,value);
        pearl*=1.+thread-.23*hem;
        // A narrow satin return catches the light inside the turned edge.
        return mix(pearl,vec3(1.,.874,.64)*(.84+.36*value),cord*.84);
      }
      // The damp wash runs ahead of the denser pigment. Embroidery
      // comes up last. Intermediate fronts are independent of frame rate.
      vec3 stain(vec2 st,float height,float nap,vec3 white,vec3 ground,vec3 embroidered) {
        if(uSoak<=0.) return white;
        if(uSoak>=1.) return embroidered;
        float pool=noise2(st*vec2(3.7,5.1)+.32);
        float bleed=noise2(st*vec2(10.,13.)+pool*1.69);
        float wick=noise2(st*vec2(49.,16.)+bleed*.93);
        float path=height+.29*(pool-.5)+.144*(bleed-.5)+.068*(wick-.5)+.036*(nap-.5);
        float d=1.24*uSoak-.105-clamp(path,0.,1.);
        float wet=smoothstep(-.098,-.004,d);
        float pigment=smoothstep(-.044,.046,d);
        float pattern=smoothstep(.018,.129,d);
        vec3 wash=mix(white,mix(uHalo,ground,.43),.54*wet);
        vec3 colour=mix(wash,mix(ground,embroidered,pattern),pigment);
        float meniscus=1.-smoothstep(.003,.027,abs(d+.009));
        float grit=smoothstep(.56,.88,wick*.62+nap*.38);
        colour*=1.-.23*(1.-smoothstep(.002,.037,abs(d-.029)));
        float dust=1.-smoothstep(.008,.075,abs(d-.034));
        float glint=smoothstep(.79,.95,noise2(st*vec2(86.,112.)));
        colour+=uThread*(meniscus*(.34+.87*grit)+dust*glint*1.34)+uHalo*(wet-pigment)*.21;
        return colour;
      }
      #endif
      void main(){
        clipTraveler();
        vec3 n=normalize(vNormalEye);
        vec3 ink=vec3(.009,.016,.037);
        float shine=0.;
        float emission=0.;
        #ifdef INK
          float placket=abs(vUv.x-.5);
          float thread=cos(138.23*vUv.x+.9*sin(11.*vUv.y));
          ink=mix(vec3(.013,.026,.057),vec3(.036,.126,.169),clamp(n.y+.54,0.,1.));
          ink*=.93+.062*thread+.18*noise2(vUv*vec2(80.,10.));
          ink*=.72+.28*smoothstep(.012,.017,placket);
          ink+=vec3(.079,.064,.042)*(1.-smoothstep(.0004,.002,abs(placket-.016)));
        #endif
        #ifdef LEG
          float light=clamp(.48+.39*n.y+.28*n.x,0.,1.);
          float fold=sin(56.55*vUv.x+1.5*sin(5.*vUv.y));
          ink=mix(vec3(.012,.018,.058),vec3(.061,.101,.174),light);
          ink*=.86+.09*fold+.22*noise2(vUv*vec2(32.,5.));
        #endif
        #if defined(LEATHER) || defined(BRASS)
          float light=clamp(.44+.44*n.y+.24*n.x,0.,1.);
          float polish=max(0.,dot(n,normalize(vec3(.48,.74,.46)-normalize(vEye))));
          #ifdef BRASS
            ink=mix(vec3(.126,.047,.01),vec3(.76,.434,.103),light);
            ink+=vec3(.84,.61,.3)*pow(polish,16.);
          #else
            ink=mix(vec3(.015,.008,.016),vec3(.115,.047,.025),light);
            ink+=vec3(.117,.079,.054)*pow(polish,10.);
          #endif
          ink*=.92+.16*noise2(vUv*vec2(87.,13.));
        #endif
        #ifdef SILK
          if(!gl_FrontFacing) n=-n;
          float a=vUv.x*6.2831853, t=1.-vUv.y;
          float phase=10.*a+.37*sin(a*3.+t*2.)+.36*t*sin(5.4*t-3.4*uTime+3.*a);
          vec2 field=vec2(vUv.x+.0038*sin(5.*t+3.*a)+.002*sin(phase),t);
          float fleck=noise2(field*vec2(94.,6.));
          vec2 mark=daubs(field.yx*vec2(4.8,76.))+.56*daubs(field.yx*vec2(8.,133.)+.36);
          float groove=1.-smoothstep(-.84,.18,sin(phase)+.19*cos(2.*phase+.6));
          float light=.52+.28*dot(n,vec3(.61,.57,.49))+.17*sin(phase)+.26*(fleck-.5);
          ink=mix(uShade,uSilk,smoothstep(.07,.94,light));
          ink*=.9+.24*fleck+.37*mark.x+.13*mark.y-.23*groove;
          // Narrow indigo facing, gold couching and a travelling line of
          // constellations. The curling hem follows the actual cloth UVs.
          float border=min(vUv.x,1.-vUv.x);
          float edging=min(border*2.13,vUv.y);
          float welt=1.-smoothstep(.044,.052,edging);
          ink*=mix(vec3(.75,.83,1.02),vec3(.15,.23,.42),welt);
          ink*=.81+.19*smoothstep(.05,.31,t);
          vec3 ground=ink;
          vec3 flax=uThread*(.62+.34*light);
          float aa=min(.018,.63*fwidth(edging));
          float piping=1.-smoothstep(.002,.004+aa,abs(edging-.036));
          float stitch=1.-smoothstep(.0008,.002+aa,abs(edging-.013));
          float gold=piping+.67*stitch;
          vec2 sky=vec2(vUv.x*13.,vUv.y-.113);
          float wave=.018*sin(sky.x*6.283);
          float filigree=1.-smoothstep(.001,.0035+aa,abs(sky.y-wave));
          vec2 spark=abs(vec2((fract(sky.x+.5)-.5)*.156,sky.y));
          float star=1.-smoothstep(.84,1.03+aa*32.,sqrt(spark.x/.019)+sqrt(spark.y/.029));
          float dusk=smoothstep(.009,.04,border)*(1.-smoothstep(.006,.024,aa));
          gold+=dusk*(.38*filigree+star);
          ink=mix(ink,flax,clamp(gold,0.,1.));
          vec2 dab=field*vec2(92.,28.);
          float speck=hash21(floor(dab));
          float splatter=smoothstep(.962,.998,speck)*(1.-smoothstep(.045,.28,length(fract(dab)-.5)));
          ink=mix(ink,mix(vec3(.91,.53,.09),vec3(.76,.875,.82),step(.64,fleck)),
            splatter*.79*smoothstep(.15,.26,vUv.y)*smoothstep(.05,.12,border));
          vec2 st=vUv*vec2(2.,1.);
          vec3 white=linen(st,light-.15*groove,fleck,welt,clamp(piping+stitch,0.,1.));
          ink=stain(st,.17+.79*vUv.y,fleck,white,ground,ink);
        #endif
        #ifdef MANTLE
          if(!gl_FrontFacing) n=-n;
          float u=vUv.x,t=vUv.y;
          float fall=max(t,0.);
          float light=clamp(.49+.42*dot(n,vec3(-.45,.67,.53)),0.,1.);
          float fold=sin(15.71*u+.64*t)+.32*sin(31.42*u-t);
          vec2 field=vec2(t,u+.021*sin(t*5.+u*8.));
          vec2 mark=daubs(field*vec2(7.,51.))+.57*daubs(field*vec2(13.,111.)+.2);
          float nap=noise2(field*vec2(12.,67.));
          float value=clamp(light*.63+.18*fold+.12*nap+.22*fall,0.,1.);
          ink=mix(uShade,uSilk,value)*(.89+.18*nap+.34*mark.x+.14*mark.y);
          vec3 ground=ink;
          // A whirl of broken blue and ochre strokes around the pole star.
          // All distances are on the cloth, including the turned-back facing.
          vec2 q=vec2((u-.54)*(.66+.96*uSpread),t-.743);
          q.x+=q.y*(.29+.72*uSpread);
          q.y-=q.x*.45*uSpread;
          float r=length(q);
          float angle=atan(q.y,q.x+.00001);
          float swirl=angle+22.*r;
          float brush=sin(4.*swirl+1.3*sin(2.*swirl)+.53*nap);
          float halo=1.-smoothstep(.075,.257,r);
          float rays=.5+.5*sin(47.*angle+132.*r);
          float arc=smoothstep(-.53,.67,brush)*(.45+.55*rays);
          ink+=uHalo*.59*halo*(.43+arc)*(.52+.71*uSpread);
          float line=1.-smoothstep(.0,.32+fwidth(sin(swirl+.72)),abs(sin(swirl+.72)));
          float ring=halo*line*smoothstep(.05,.125,r)*(.43+.57*nap);
          vec2 star=abs(q);
          float a=abs(star.x-star.y)*.707;
          float b=(star.x+star.y)*.707;
          float ray=min(sqrt(star.x/.06)+sqrt(star.y/.071),sqrt(a/.044)+sqrt(b/.044));
          float sun=1.-smoothstep(.89,1.05+min(.24,fwidth(ray)),ray);
          float glow=exp(-31.*r);
          ink+=uBloom*glow*(.46+uSpread);
          // A double woven selvedge and a chain of tiny stars at the hem.
          float seam=min(min(u,1.-u)*(.42+.8*fall*uSpread),min(1.-t,t+.38));
          float aa=clamp(.53*fwidth(seam),.0005,.012);
          float facing=1.-smoothstep(.039,.043+aa,seam);
          ink=mix(ink,vec3(.009,.015,.048),.83*facing);
          float braid=1.-smoothstep(.002,.004+aa,abs(seam-.032));
          float cord=1.-smoothstep(.003,.006+aa,abs(seam-.007));
          float curve=t-.921+.016*sin(31.416*u);
          float chain=(1.-smoothstep(.0007,.0024+aa,abs(curve)))*smoothstep(.052,.12,seam);
          vec2 beads=abs(vec2((fract(5.*u)-.5)*.21,t-.921));
          float bead=1.-smoothstep(.88,1.1+20.*aa,sqrt(beads.x/.022)+sqrt(beads.y/.028));
          vec2 cell=vec2(u*9.,t*12.);
          float seed=hash21(floor(cell));
          vec2 pin=abs(fract(cell)-.5);
          float stars=smoothstep(.74,.98,seed)*(1.-smoothstep(.42,.7,sqrt(pin.x)+sqrt(pin.y)))
            *smoothstep(.09,.17,seam)*smoothstep(.19,.29,r);
          float gold=clamp(.79*braid+cord+.52*chain+bead+sun+ring+stars,0.,1.);
          vec3 thread=uThread*(.72+.29*light+.15*nap);
          ink+=uBloom*(.3+.39*uSpread)*ring;
          ink=mix(ink,thread,gold);
          ink+=vec3(1.,.78,.29)*(sun+.63*stars+.38*bead)*(.21+.66*uSpread);
          // On the water the woven star opens into a lily. Attach the
          // petals to the actual folds so they travel back with the hem.
          if(uLily>.5){
            // Celadon pleats, a wisteria wash along the outer edge and
            // broken arcs of reflected pink drawn into the unfurling wing.
            float veil=.63*t+.35*u+.068*sin(11.*u+4.*t)+.056*mark.y;
            float violet=smoothstep(.61,.92,veil);
            float ripple=.5+.5*sin(61.*veil+3.*nap-1.34*uTime);
            vec3 satin=mix(uShade,uSilk,.1+.9*value);
            satin=mix(satin,uHalo*(.67+.49*value),violet*.89);
            satin*=.83+.27*nap+.36*mark.x+.14*mark.y;
            float fringe=smoothstep(.79,.98,veil+.043*ripple);
            satin=mix(satin,uBloom*(.76+.38*value),fringe*.78);
            ground=satin;
            float rings=.5+.5*sin(89.*r+3.*angle+2.*mark.y-2.2*uTime);
            satin+=mix(uHalo,uBloom,rings)*halo*(.13+.37*rings);
            satin+=uSpread*(.09+.26*ripple)*mix(uSilk,uHalo,violet);
            // Two interleaved whorls, pale tips, pink veins and a gold heart.
            float bloom=angle+.17*nap+.04*sin(uTime*2.);
            float lobe=.5+.5*cos(7.*bloom);
            float inner=.5+.5*cos(5.*bloom+1.23);
            float reach=.092+.112*lobe+.018*uSpread+.008*nap;
            float petals=1.-smoothstep(reach-.012,reach+.01,r);
            float crown=1.-smoothstep(.049+.072*inner,.07+.072*inner,r);
            vec3 cream=vec3(1.,.863,.812);
            vec3 petal=mix(uBloom,cream,smoothstep(.06,.215,r)*(.5+.5*lobe));
            satin=mix(satin,petal*(.84+.29*nap+.16*arc),petals);
            satin=mix(satin,mix(uBloom,cream,.25+.63*inner),crown);
            satin=mix(satin,uThread,1.-smoothstep(.019,.047,r));
            satin+=uThread*glow*(.66+.42*uSpread);
            satin=mix(satin,uShade*.69,facing*.81);
            float trim=clamp(.8*braid+cord+.52*chain+bead+stars,0.,1.);
            satin=mix(satin,uThread*(.86+.33*light),trim);
            ink=satin;
            gold=trim;
          }
          vec2 st=vec2(u*vPanel,t);
          float edging=clamp(braid+cord+.52*chain,0.,1.);
          vec3 white=linen(st,value,nap,facing,edging);
          // Slow across the wide, visible tails, then wick quickly up
          // the narrow panels beside the paint box and over the shoulders.
          float height=.93*(1.-fall)+.154*sin(3.14159*fall)-.16*min(t,0.);
          ink=stain(st,height+.038*fold,nap,white,ground,ink);
          shine=.34*mix(edging,gold,smoothstep(.85,1.,uSoak));
        #endif
        #ifdef GOLD
          vec3 facing=gl_FrontFacing ? n : -n;
          float fold=sin(13.*vUv.y-2.4*uTime+.79*sin(vUv.x*5.));
          float light=clamp(.43+.41*dot(facing,vec3(.54,.71,.45))+.15*fold,0.,1.);
          vec2 silk=vec2(vUv.y,vUv.x+.023*fold);
          vec2 mark=daubs(silk*vec2(11.,8.));
          float fiber=sin(31.*silk.y+1.2*sin(9.*silk.x))*(1.-smoothstep(.045,.19,fwidth(vUv.x)));
          float trim=smoothstep(.33,.49,abs(vUv.x-.5));
          ink=mix(vec3(.36,.018,.011),vec3(.96,.112,.024),smoothstep(.03,.94,light));
          ink=mix(ink,uRibbon*(.42+.91*light),smoothstep(.1,.91,uSoak));
          ink*=.94+.066*fiber+.21*mark.x+.105*mark.y;
          float stripe=min(abs(abs(vUv.x-.5)-.412),abs(vUv.y-.94));
          ink+=vec3(.34,.197,.061)*(1.-smoothstep(.008,.018+fwidth(stripe),stripe));
          ink+=vec3(.16,.08,.026)*trim*(.61+.54*light);
          shine=.19+.36*light+.18*trim;
        #else
          float rim=pow(1.-clamp(abs(dot(n,normalize(vEye))),0.,1.),2.6);
          #ifdef SILK
            rim*=.52-.27*uSpread;
          #endif
          float moon=smoothstep(-.64,.78,dot(n,vec3(.64,.77,0.)));
          #ifdef SILK
            ink+=mix(vec3(.024,.083,.169),vec3(.41,.49,.53),moon)*rim;
          #else
            ink+=mix(vec3(.038,.082,.14),vec3(.65,.51,.27),moon)*rim*(.32+.13*uRestoration);
          #endif
        #endif
        float direct=moonVisibility();
        vec3 key=mat3(viewMatrix)*moonDirection;
        float edgeLight=pow(1.-clamp(abs(dot(n,normalize(vEye))),0.,1.),2.1);
        ink*=mix(vec3(.61,.67,.84),vec3(1.),direct);
        #if defined(SILK) || defined(MANTLE) || defined(GOLD)
          vec3 lightDir=normalize(mix(vec3(-.43,.87,.26),
            mat3(viewMatrix)*mix(moonDirection,vec3(.73,1.,.29),uLily),uDye));
          vec3 sheenTint=mix(vec3(.78,.54,.25),mix(vec3(.23,.49,.89),vec3(.99,.7,.42),uLily),uDye);
          float relief=smoothstep(-.53,.88,dot(n,lightDir));
          float napLight=pow(max(0.,dot(n,normalize(lightDir-normalize(vEye)))),9.);
          ink*=mix(vec3(.52,.59,.79),vec3(1.07,1.04,1.),relief);
          ink+=sheenTint*(.057*napLight+.51*edgeLight*relief)*direct;
        #else
          ink+=vec3(.14,.35,.72)*edgeLight*max(0.,dot(n,key))*direct;
        #endif
        gl_FragColor=vec4(wetPigment(ink,edgeLight)*(1.+.07*shine),1.-emission);
        ${output}
      }
    `,
  });
}
