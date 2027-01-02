import { disposeSceneTarget,fxaa,supportsHDR } from './SceneResolve';
import { isSmooth } from '../graphicsQuality';
import { skyLoss } from './SkyLoss';
import { tilledFields,distantRelief } from './VistaPaint';
import { weathering } from './Seasons';
import { vitality } from './Vitality';
import { trailGrade, type LivingTrail } from '../world/LivingTrail';
import { crossingVertex, crossingFragment } from './crossing';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Moonlight, shadowVertex, shadowFragment } from '../world/Moonlight';
import { NightAir, resolveAir } from './NightAir';
import { FilmPaint, transfer } from './FilmPaint';
import { impastoVertex, impastoFragment } from './impasto';
import { paintingGate, type FilmFrame } from '../gameplay/filmCues';
export { createTravelerMaterial } from './travelerShader';

// All palettes enter GLSL in linear RGB. Three handles the final display transform,
// including when the scene is rendered into a linear post-processing target.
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

// A tapered knife stroke with a raised edge and a groove in its wake.
// The derivatives fade the bristle cuts independently of the broad body.
const knife=/* glsl */`
  vec2 knifeStroke(vec2 p){
    vec2 span=fwidth(p);
    p.x+=hash21(vec2(floor(p.y),9.31));
    vec2 id=floor(p),q=fract(p)*2.-1.;
    float seed=hash21(id+.371);
    q.y+=(seed-.5)*(.42*q.x*q.x+.32*q.x);
    float cut=q.y+.57-.43*q.x*q.x;
    float shape=1.-smoothstep(.44,1.,q.x*q.x+.92*q.y*q.y);
    float curl=sin(13.*q.y+2.3*q.x+51.*seed)*(1.-smoothstep(.026,.13,span.y));
    float lip=exp(-31.*cut*cut)-.78*exp(-18.*(cut-.41)*(cut-.41));
    float keep=1.-smoothstep(.18,.74,max(span.x,span.y));
    return vec2(seed-.44,lip+.24*curl)*shape*keep;
  }
`;

interface SurfaceOptions {
  baseColor: THREE.ColorRepresentation;
  shadowColor: THREE.ColorRepresentation;
  highlightColor?: THREE.ColorRepresentation;
  brushScale?: number;
  emissiveColor?: THREE.ColorRepresentation;
  emissiveStrength?: number;
}

export function createPainterlySurfaceMaterial(o: SurfaceOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights:true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      uBase: { value: new THREE.Color(o.baseColor) },
      uShade: { value: new THREE.Color(o.shadowColor) },
      uLight: { value: o.highlightColor === undefined
        ? new THREE.Color(o.baseColor).multiplyScalar(1.55) : new THREE.Color(o.highlightColor) },
      uScale: { value: o.brushScale ?? 1 },
      uFootlight: { value: new THREE.Vector3(0,-100,0) },
      uPaws: { value: Array.from({length:4},()=>new THREE.Vector3()) },
      uKitten: { value: new THREE.Vector4(0,-100,0,0) },
      uEmission: { value: new THREE.Color(o.emissiveColor ?? 0) },
      uEmissiveStrength: { value: o.emissiveStrength ?? 0 },
      uTime: { value: 0 }, uRestoration: { value: 0 }, uWake: { value: -1 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      varying vec3 vWorld, vNormalW, vTint;
      varying vec2 vBrush;
      #if defined(RIDGE) || defined(HERO_CYPRESS)
        uniform float uRegister;
      #endif
      ${shadowVertex}
      ${impastoVertex}
      #ifdef FOLIAGE
        #ifdef HERO_CYPRESS
          attribute vec3 bare;
        #else
          attribute vec2 spine;
        #endif
        varying float vSap;
      #endif
      #if defined(LINEN) || defined(FOLIAGE) || defined(BOUQUET)
        ${vitality}
        uniform float uTime,uWake,uRestoration;
      #endif
      #if defined(RIDGE) || defined(TERRAIN)
        ${distantRelief}
      #endif
      #ifdef RIDGE
        uniform float uProvince;
        uniform vec2 uGate;
        uniform float uLayer;
      #endif
      void main() {
        vBrush=uv;
        #ifdef IMPASTO
          grainFrame();
        #endif
        vec4 p = vec4(position,1.);
        #ifdef LINEN
          vBrush=vec2(0.);
          float fall=1.-uv.y;
          float phase=dot(instanceMatrix[3].xz,vec2(.93,.37));
          float gust=lifeAt(instanceMatrix[3].xyz,uRestoration)*(.63+.37*smoothstep(.85,2.5,uWake));
          float wave=1.83*uTime+phase-2.8*fall+.63*uv.x;
          float billow=gust*fall*(.064+.041*sin(wave)+.016*sin(2.6*wave+uv.x*6.));
          p.z+=billow;
          p.x+=.037*fall*gust*sin(wave*.78);
          p.y+=1.7*billow*billow;
        #endif
        #ifdef BOUQUET
          float opening=lifeAt(instanceMatrix[3].xyz,uRestoration);
          p.xz*=.44+.56*opening;
          p.y*=.36+.64*opening;
          p.x+=max(0.,position.y)*(.39*(1.-opening)+opening*.06*sin(uTime*2.+instanceMatrix[3].x));
        #endif
        #ifdef FOLIAGE
          // Collapse each flame onto its own twisted axis. The bottom
          // collar stays fixed where the player can touch the trunk.
          #ifdef HERO_CYPRESS
            vec3 root=modelMatrix[3].xyz;
            float height=20.;
          #else
            vec3 root=instanceMatrix[3].xyz;
            float height=1.;
          #endif
          vSap=lifeAt(root,uRestoration);
          float branch=max(0.,position.y/height);
          float dry=1.-vSap;
          #ifdef HERO_CYPRESS
            p.xyz=mix(bare,p.xyz,vSap);
          #else
            float rib=.18+.043*sin(uv.x*37.699+uv.y*21.)+.27*exp(-15.*branch);
            vec2 fork=spine*smoothstep(.0,.38,branch);
            p.xz=mix(fork+rib*(p.xz-spine),p.xz,vSap);
            float lean=sin(dot(root.xz,vec2(.31,.57)));
            p.x+=branch*branch*(.13*dry*lean+.072*vSap*sin(uTime*1.35+root.z));
            p.y-=dry*branch*(.17+.066*sin(3.*branch));
          #endif
        #endif
        #ifdef HERO_CYPRESS
          // Broaden only the lower forks into the painted silhouette. The
          // apex is registered separately, and the collision trunk stays put.
          float foot=uRegister*(1.-smoothstep(.0,16.5,position.y));
          p.x+=foot*(2.55+.81*p.x);
        #endif
        vec3 n = normal;
        vTint = vec3(1.);
        #ifdef USE_INSTANCING
          p = instanceMatrix*p;
          mat3 m = mat3(instanceMatrix);
          n = m*(n/max(vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])),vec3(.00001)));
        #endif
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
        #ifdef USE_COLOR
          vTint *= color.rgb;
        #endif
        vWorld = (modelMatrix*p).xyz;
        #ifdef RIDGE
          vWorld.y-=uProvince*distantDrop(vWorld.xz);
        #elif defined(TERRAIN)
          vWorld.y-=distantDrop(vWorld.xz);
        #endif
        vNormalW = inverseTransformDirection(normalMatrix*n,viewMatrix);
        projectMoon(vWorld,vNormalW);
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
        #ifdef RIDGE
          // Trace the dark contour of the Alpilles in the 1152 x 864 plate.
          // Each lower ridge keeps a small amount of its own relief.
          if(uRegister>0. && gl_Position.w>0.) {
            float x=(.5+.5*gl_Position.x/(gl_Position.w*uGate.x))*1152.;
            float crest=627.+23.*sin(.016*x)-35.*smoothstep(420.,730.,x)
              -70.*smoothstep(585.,807.,x)+31.*smoothstep(763.,862.,x)
              -117.*smoothstep(875.,1110.,x)+11.*sin(.043*x);
            float y=(1.-2.*(crest+(1.-vBrush.y)*155.+(2.-uLayer)*31.)/864.)*uGate.y;
            gl_Position.y=mix(gl_Position.y,gl_Position.w*y,uRegister*smoothstep(.06,.8,vBrush.y));
          }
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      ${bristles}
      ${shadowFragment}
      varying vec3 vWorld, vNormalW, vTint;
      varying vec2 vBrush;
      uniform vec3 uBase, uShade, uLight, uEmission, uFootlight;
      uniform vec4 uKitten;
      uniform vec3 uPaws[4];
      uniform float uScale, uEmissiveStrength, uRestoration, uTime, uWake,uLightRadius;
      #ifdef RIDGE
        uniform float uProvince,uLayer;
      #elif defined(TERRAIN)
        uniform float uProvince;
      #endif
      #ifdef FOLIAGE
        varying float vSap;
        ${weathering}
      #endif
      ${knife}
      ${impastoFragment}
      #ifdef TERRAIN
        ${tilledFields}
      #endif
      void main() {
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(cameraPosition-vWorld);
        vec3 w = vWorld*uScale;
        #if defined(IMPASTO) && !defined(TERRAIN)
          float grain=.5;
          vec2 d=vec2(0.);
        #else
        vec2 p = vec2(w.x+.32*w.z,w.z-.26*w.x);
        #ifdef USE_INSTANCING
          if (abs(n.y)<.82) {
            float along=abs(n.x)>.74 ? w.z : w.x;
            p=vec2(along,w.y-.18*along);
          }
        #else
          if (abs(n.y)<.52) p=vec2(w.x+.48*w.z,w.y+.19*w.z-.16*w.x);
        #endif
        // Cross two staggered, short brush passes in object-scale coordinates.
        // Attenuate each lip as it becomes sub-pixel to keep walking shimmer low.
        float tooth = noise2(p*3.6);
        float grain = noise2(p*1.1)*.56+.44*tooth;
        float footprint=length(fwidth(p));
        float detail=1.-smoothstep(.038,.16,footprint);
        #ifdef ARCHITECTURE
          // Fade between two fixed pitches to keep the strokes anchored to the masonry.
          float fine=1.-smoothstep(.031,.096,footprint);
          detail=1.-smoothstep(.085,.31,footprint);
          vec2 under=daubs((p+vec2(.064,.132)*tooth+.097*grain)*vec2(2.36,5.6));
          vec2 over=daubs((mat2(.86,-.51,.51,.86)*p+grain*.061)*vec2(5.1,12.8))*fine;
        #else
          vec2 under=daubs((p+vec2(.022,.047)*tooth)*vec2(5.7,13.3));
          vec2 over=daubs((mat2(.86,-.51,.51,.86)*p+grain*.046)*vec2(8.,19.));
        #endif
        vec2 d=(under+.64*over)*detail;
        #endif
        vec3 local=uBase*vTint;
        #ifdef LINEN
          if(!gl_FrontFacing) n=-n;
          vec2 hem=min(vTile,1.-vTile)*vec2(.67,1.);
          float border=min(hem.x,hem.y);
          float stitch=1.-smoothstep(.004,.009,abs(border-.026));
          float braid=1.-smoothstep(.009,.015,abs(vTile.y-.137));
          float diamond=abs(fract(vTile.x*7.)-.5)+abs(vTile.y-.085)*11.;
          float motif=1.-smoothstep(.26,.41,diamond);
          vec3 yarn=vTint.g>.58 ? vec3(.14,.071,.039) : vec3(.99,.71,.32);
          float focus=1.-smoothstep(.012,.059,length(fwidth(vTile)));
          local=mix(local,yarn,focus*max(stitch,max(braid,motif)));
          local*=.86+.17*sin(vTile.x*37.+vTile.y*3.)+.16*noise2(vTile*vec2(64.,101.));
        #endif
        #ifdef IMPASTO
          #ifdef TERRAIN
            float coverage=smoothstep(.0,.92,-vBrush.y);
          #else
            float coverage=1.;
          #endif
          local=pigmentLayer(n,local,coverage);
          #ifdef TERRAIN
            // Sweep along the hill instead of printing a texture in camera space.
            vec2 field=vWorld.xz;
            field.y+=.36*sin(.78*field.x+.56*field.y)+.16*grain;
            vec2 cut=knifeStroke(field*vec2(1.84,6.1));
            cut+=.59*knifeStroke((field+vec2(.09,.12*tooth))*vec2(3.85,10.9));
            cut*=1.-coverage;
            n=normalize(n+vec3(.19*cut.x,0.,.41*cut.y));
            local*=.84+.39*grain+.53*cut.x+.22*cut.y;
          #endif
        #endif
        vec3 moon=moonDirection;
        float facing=max(0.,dot(n,moon));
        float direct=moonVisibility();
        float light=.19+.81*facing*direct;
        float sky=.5+.5*n.y;
        vec3 ambient=mix(uShade*.19,local*vec3(.24,.33,.59),.89)*(.49+.62*sky);
        vec3 moonlit=local*vec3(.57,.86,1.19)+vec3(.009,.021,.046);
        vec3 paint=ambient+moonlit*(.045+.955*facing)*direct;
        #ifdef LINEN
          paint+=local*vec3(.19,.21,.26)*(.57+.43*abs(n.z));
        #endif
        #if defined(RIDGE)
          paint=local*vec3(.69,.82,1.04);
        #elif defined(FOLIAGE)
          paint+=local*vec3(.13,.21,.18);
        #endif
        paint*=.95+.14*(grain-.5)+.32*d.x;
        paint+=uLight*(.14*local+.008)*(.44+d.y)*light;
        #if defined(ARCHITECTURE) && !defined(IMPASTO)
          paint*=1.+.42*d.x+.21*(grain-.5);
          float relief=(under.y-.44*over.y)*detail;
          paint+=vec3(.018,.026,.038)*max(0.,d.y)*(.4+.6*light);
          paint*=1.+.22*relief*(1.-abs(n.y));
        #endif
        #ifdef TERRAIN
          // A warm upper edge and a blue deposit in each trough.
          float load=max(0.,cut.x+.35*cut.y);
          paint+=mix(vec3(.016,.056,.097),vec3(.119,.096,.039),smoothstep(.37,.72,grain))*
            load*(.29+.71*direct);
          paint*=1.-.16*max(0.,-cut.y);
          vec3 kitten=vWorld-uKitten.xyz;
          vec2 axis=vec2(sin(uKitten.w),cos(uKitten.w));
          vec2 contact=vec2(dot(kitten.xz,axis)*1.78,dot(kitten.xz,vec2(-axis.y,axis.x))*3.09);
          // The path coverage sits in UV.x so the stone grain fades into the verge.
          vec2 stria=daubs(vec2(w.x+.28*w.z,w.z+.06*grain)*vec2(2.8,8.3));
          paint*=1.+vBrush.x*(.23*(tooth-.5)+detail*(.39*stria.x+.14*stria.y));
          if(vBrush.y>.001) {
            float breeze=sin(.24*w.x+.38*w.z-uTime*1.61)*smoothstep(1.2,2.5,uWake);
            paint+=vBrush.y*(.46+.32*breeze+.49*stria.x+.4*stria.y)*vec3(.23,.13,.024);
          }
        #endif
        #if defined(TERRAIN) || defined(ARCHITECTURE)
          float road=length((vWorld.xz-vec2(.45,5.5))*vec2(1.32,1.));
          float age=uWake-2.96-8.58*pow(max(0.,road)/max(1.e-5,uLightRadius),1.24);
          float warmth=max(smoothstep(-.28,.45,age),smoothstep(11.8,12.8,uWake));
          paint*=mix(vec3(.74,.84,.99),vec3(1.13,1.09,1.07),warmth);
          paint+=vec3(.24,.143,.042)*exp(-5.2*age*age)*(.3+.7*light)*(.7+.5*d.x);
        #endif
        #ifdef IMPASTO
          paint+=vec3(.073,.122,.203)*coverage*glint(n,v,moon)*direct;
          #ifndef TERRAIN
            // Thin broken impasto rides across the mineral normal without
            // erasing the mortar beds or changing the relief of the timber.
            vec2 course=vec2(vWorld.x+.72*vWorld.z,vWorld.y+.36*vWorld.z);
            vec2 stroke=knifeStroke((course+.048*n.xy)*vec2(3.4,12.));
            vec2 sweep=daubs((course+.073*n.xy)*vec2(2.12,6.9))*
              (1.-smoothstep(.05,.25,length(fwidth(course))));
            paint*=1.+.41*stroke.x+.23*stroke.y+.49*sweep.x+.26*sweep.y;
            paint+=vec3(.022,.051,.092)*max(0.,sweep.y+.38*sweep.x)*(.4+.6*facing);
            paint+=vec3(.045,.061,.074)*max(0.,stroke.y)*facing*direct;
          #endif
          float wet=0.;
          #if defined(TERRAIN) || IMPASTO == 4 || IMPASTO == 0
            wet=coverage*smoothstep(.62,.97,vNormalW.y);
            #if IMPASTO == 0
              wet*=1.-step(.2,abs(vBrush.x-4.));
            #endif
            if(wet>.001) {
              float film=noise2(vWorld.xz*vec2(.74,1.08))+.27*noise2(vWorld.xz*3.1);
              wet*=.12+.88*smoothstep(.39,.89,film);
              float fresnel=pow(1.-clamp(dot(n,v),0.,1.),3.);
              vec3 r=reflect(-v,n);
              float skySpark=pow(max(0.,dot(r,normalize(vec3(.49,.405,-1.)))),16.);
              paint*=1.-.29*wet;
              paint+=vec3(.052,.147,.33)*wet*direct*(.042+.58*fresnel+skySpark*(.31+1.58*fresnel));
            }
          #endif
          paint+=nearLights(n,v,local,wet);
          #if IMPASTO == 0
            if(abs(vBrush.x-9.)<.25) {
              vec3 r=reflect(-v,n);
              float mottling=noise2(vWorld.xy*31.+vWorld.z*14.);
              float oxide=smoothstep(.51,.92,noise2(vWorld.xy*8.1+vWorld.z*6.)+.18*mottling);
              vec3 metal=mix(local,vec3(.032,.124,.132),.76*oxide);
              vec3 key=normalize(vec3(-.47,.56,.83));
              float sheen=pow(max(0.,dot(r,key)),12.)+.46*pow(max(0.,dot(r,key)),3.);
              float bounce=pow(max(0.,dot(r,normalize(vec3(.62,-.26,.72)))),7.);
              float rim=pow(max(0.,1.-abs(dot(n,v))),2.);
              float patina=.76+.34*mottling+.09*sin(vWorld.y*259.+mottling*1.9);
              paint=metal*(.16+.69*max(0.,dot(key,n))+vec3(1.46,1.06,.67)*sheen+
                vec3(.81,.31,.07)*bounce)*patina;
              paint+=vec3(.126,.241,.34)*rim*(.25+.75*max(0.,n.x));
              paint*=.42+.58*smoothstep(-.94,.032,n.y);
            }
          #endif
        #endif
        float rim=pow(1.-clamp(abs(dot(v,n)),0.,1.),3.);
        #ifdef FOLIAGE
          // Lean the strokes along the cambers of individual crown lobes.
          float angle=6.2831853*vBrush.x;
          float t=max(0.,vBrush.y);
          float spiral=vBrush.x+.006*sin(7.*angle+8.*t)+.021*sin(11.*t+3.*angle)+.051*t;
          vec2 branch=vec2(t*20.+.32*sin(14.*angle),spiral*74.);
          vec2 leaf=daubs(branch)+.73*daubs(branch*vec2(1.22,1.49)+.33);
          float near=1.-smoothstep(.85,2.6,length(fwidth(branch)));
          float accent=max(0.,leaf.x+.27*leaf.y);
          paint*=.76+.23*t+near*(.71*leaf.x+.18*leaf.y);
          paint+=vec3(.59,.35,.058)*rim*(.21+accent)*smoothstep(.9,2.5,uWake);
          paint+=mix(vec3(.014,.047,.071),vec3(.091,.153,.064),t)*
             (accent*near+.38*rim)*(.49+light);
          #ifdef HERO_CYPRESS
            // Follow the rising flutes with broken, blue-green knife edges.
            // Stay inside the silhouette and leave the registered apex fixed.
            float curl=angle*9.+4.*sin(4.6*t)+6.*t;
            float crest=smoothstep(.42,.98,sin(curl+.43*grain));
            float cut=crest*near*(.27+.62*leaf.y+.36*accent);
            paint+=mix(vec3(.012,.065,.11),vec3(.17,.16,.046),light)*cut;
          #endif
          vec2 fibre=vec2(vBrush.y*8.,vBrush.x*3.);
          vec3 wood=vec3(.16,.087,.036)*(.55+.55*light);
          vec3 desiccated=weatherWood(wood,fibre,0.,grain);
          paint+=vSap*(1.-uRestoration)*vec3(.037,.118,.058)*(.37+accent+rim);
          paint=mix(desiccated*(.38+.38*light),paint,smoothstep(.0,.91,vSap));
          if(vBrush.y<0.) {
            float flute=angle*11.+1.57*sin(angle*3.+vBrush.y*6.)+.56*grain;
            float seam=smoothstep(.51,.98,cos(flute));
            float moss=smoothstep(.47,.87,grain+.18*sin(angle*5.))*(1.-smoothstep(.06,.49,-vBrush.y));
            paint*=.79+.14*seam+.22*grain;
            paint+=vec3(.044,.032,.019)*seam*(.28+.72*light)+vec3(.019,.054,.024)*moss;
          }
        #endif
        #ifdef RIDGE
          vec2 crest=vec2(vBrush.x*360.,vBrush.y*32.+.37*sin(180.*vBrush.x));
          vec2 rock=daubs(crest)+.62*daubs(crest*vec2(1.41,1.32)+.34);
          // Break the flat blue silhouette into overlapping, moonlit folds.
          // The low veil stays below the crest even in the registered finale.
          float fold=noise2(vWorld.xz*.092+vec2(1.9,3.6)*vBrush.y);
          float veil=1.-smoothstep(.26,.86,vBrush.y+.16*fold);
          float stratum=sin(vBrush.y*39.+fold*4.+1.4*sin(29.*PI*vBrush.x*2.));
          paint*=.68+.23*vBrush.y+.52*rock.x+.28*fold+.064*stratum;
          paint=mix(paint,vec3(.063,.154,.32),veil*(.31+.13*fold));
          paint+=vec3(.04,.093,.169)*(.35*rock.y+smoothstep(.945,.998,vBrush.y));
          if(uProvince>.5) {
            float t=vBrush.y;
            float face=sin(crest.x*2.57+t*7.+fold*3.)+.48*sin(crest.x*6.3-t*8.);
            face+=.36*sin(crest.x*13.32+fold*8.5+t*3.75);
            float cracks=noise2(vec2(crest.x*1.47+t*5.,t*5.1+.43*face));
            float ledge=smoothstep(.16,1.,face+.48*cracks)*smoothstep(.35,.98,t);
            float lip=smoothstep(.89,.99,t+.055*face);
            paint*=.79+.24*cracks+.115*face;
            paint+=vec3(.083,.152,.213)*(.44*ledge+.66*lip)*(.66+.34*stratum);
            vec2 facets=daubs(vec2(crest.x*2.3+fold*3.,crest.y*2.8+face));
            paint+=vec3(.044,.093,.133)*(facets.x+.53*facets.y)*(.5+.5*t);
            paint=mix(paint,vec3(.081,.177,.332),.11*uLayer+.52*veil);
          }
        #endif
        paint+=vec3(.045,.121,.24)*rim*(.18+.82*direct)*(.24+.76*facing)*(.82+.34*uRestoration);
        paint+=uEmission*uEmissiveStrength;
        vec3 offset=vWorld-uFootlight;
        float r2=dot(offset.xz,offset.xz);
        vec3 pool=vec3(.092,.041,.007)*exp(-.75*r2)+vec3(.34,.171,.028)*exp(-2.8*r2);
        paint+=pool*exp(-3.7*offset.y*offset.y)*max(n.y,0.)*(1.+.065*sin(uTime*2.5)+.32*d.x);
        #ifdef TERRAIN
          if(dot(kitten,kitten)<1.44) {
            paint*=1.-.69*exp(-1.91*dot(contact,contact)-18.*kitten.y*kitten.y);
            for(int i=0;i<4;i++){
              vec3 paw=vWorld-uPaws[i];
              paint*=1.-.84*exp(-165.*dot(paw,paw));
            }
          }
          if(uProvince>.5 && max(abs(vWorld.x),abs(vWorld.z))>72.) {
            float sun=clamp(.29+5.5*vTint.g,.29,1.)*(.46+.59*light);
            vec3 field=pasture(paint,vWorld,(grain-.19)*.85+.39*tooth,sun,true);
            // Blue strokes in the hollow below the distant olives. Leave
            // the paving, brook and registered tableau in their own paint.
            float slope=smoothstep(78.,117.,max(abs(vWorld.x),abs(vWorld.z)));
            paint=mix(paint,field,(.47+.53*slope)*(1.-vBrush.x));
          }
          vec2 drag=daubs((p+vec2(.2,.34)*grain)*vec2(1.67,4.38));
          paint*=1.+(.49*drag.x+.21*drag.y)*(1.-smoothstep(.04,.29,footprint));
          float contactShade=texture2D(uContact,(vWorld.xz+vec2(24.,31.))/48.).r;
          paint*=1.-contactShade*vec3(.97,.95,.88);
        #endif
        float dist=distance(vWorld,cameraPosition);
        float depth=1.-exp(-.0117*max(0.,dist-7.));
        vec3 air=mix(vec3(.011,.031,.11),vec3(.079,.196,.401),smoothstep(29.,103.,dist));
        #ifdef RIDGE
          depth*=.42;
        #else
          depth*=.79-.21*smoothstep(4.,18.,vWorld.y);
          #if defined(TERRAIN) || defined(FOLIAGE) || defined(ARCHITECTURE)
            // Thin, slowly shifting bands of cooler air collect in hollows.
            float low=smoothstep(24.,68.,dist)*(1.-smoothstep(1.,9.,vWorld.y));
            float veil=.5+.27*sin(.116*vWorld.x+.085*vWorld.z+.087*uTime)
                         +.23*sin(.32*vWorld.y-.079*vWorld.x+.057*uTime);
            air+=vec3(.027,.054,.083)*low*veil;
          #endif
        #endif
        gl_FragColor=vec4(mix(paint,air,depth),1.);
        ${output}
      }
    `,
  });
}

export function createBrushstrokeInstancedMaterial(
  options: { opacity?: number; additive?: boolean; swayStrength?: number } = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uOpacity: { value: options.opacity ?? 1 }, uSway: { value: options.swayStrength ?? .36 },
      uTime: { value: 0 }, uRestoration: { value: 0 }, uWake: { value: -1 }, uWindStrength: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3() }, uPlayerSpeed: { value: 0 },
      uTrail: { value: new THREE.Vector3() },
      uMode: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #if defined(FIREFLY) || defined(HERO_CYPRESS)
        ${vitality}
      #endif
      attribute vec3 aColor;
      attribute vec4 aFlow;
      attribute float aScale;
      uniform float uTime,uRestoration,uWindStrength,uPlayerSpeed,uSway,uMode,uWake;
      uniform vec3 uPlayerPos,uTrail;
      varying vec2 vUV;
      varying vec3 vColor;
      varying float vAlpha,vSeed;
      void main(){
        vec4 world = modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        vec2 size = vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz))*aScale;
        vec2 dir = normalize(aFlow.xy+vec2(.00001,0.));
        float phase = aFlow.w + aFlow.z*uTime;
        float angle = 0.;
        vSeed = aFlow.w;
        vUV = uv*2.-1.;
        vColor = aColor;
        vAlpha = 1.;
        if (uMode == 6.) {
          float phase2=phase*.41;
          float flicker=.5+.5*cos(phase*1.36);
          float core=step(1.05,size.x);
          world.xyz+=uSway*vec3(.28*sin(phase2),.29*sin(phase2*1.6),.31*cos(phase2));
          angle=.17*sin(phase2);
          vAlpha=mix(.24+.59*flicker*flicker,.88,core);
          size*=.87+.21*flicker;
          vColor*=1.+.31*flicker;
        } else if (uMode == 5.) {
          float fall=fract(aFlow.w*3.73-uTime*aFlow.z*.049);
          float nearHill=step(28.,world.z);
          world.y+=fall*mix(31.,12.,nearHill);
          world.x+=2.7*sin(phase*.61)+1.4*cos(phase*.93);
          world.z+=.86*cos(phase*.55);
          float flash=pow(.5+.5*cos(phase*3.2),7.);
          angle=phase*.43+.85*sin(phase);
          size*=.78+.68*flash;
          vColor*=1.16+flash*1.7;
          vAlpha=smoothstep(2.5,4.35,uWake)*smoothstep(0.,.13,fall)*
            (1.-smoothstep(.8,1.,fall))*(.49+.51*flash);
        } else {
          vec3 delta = world.xyz-uPlayerPos;
          float t = clamp(dot(delta,uTrail)/max(.01,dot(uTrail,uTrail)),0.,1.);
          vec3 off = delta-uTrail*t;
          float dist = length(off);
          float push = (1.-smoothstep(.18,2.25,dist))*clamp(uPlayerSpeed*.21,0.,1.);
          float wave = sin(1.28*world.x+.64*world.z-2.6*uTime+.24*aFlow.w);
          if (uMode == 2.) {
            float swell = sin(.39*world.x+.83*world.z-1.9*uTime+.65*sin(world.z*.49));
            float gust = .64*swell+.32*wave+.14*sin(phase);
            angle = uSway*uWindStrength*gust-.62*push*sign(off.x);
            vColor *= .51+.55*smoothstep(.07,.8,uv.x);
            vColor *= .85+.21*gust*uWindStrength;
            vColor += vec3(.24,.147,.023)*smoothstep(.18,.97,gust)*uWindStrength;
            world.xz += .54*push*off.xz/max(dist,.13);
            world.y += push*(.21+.14*sin(8.*dist-7.*uTime));
            vColor += vec3(.74,.42,.038)*push;
          } else {
            angle = uSway*(sin(phase)+wave*uWindStrength)+push*.24;
            world.xyz += uSway*vec3(.39*sin(phase),.33*cos(phase),.14*sin(phase*.6));
            world.xz += .22*push*off.xz/max(dist,.13);
            if (uMode == 4.) vAlpha=.68+.3*sin(phase*1.52);
          }
        }
        #ifdef HERO_CYPRESS
          float sap=lifeAt(modelMatrix[3].xyz,uRestoration);
          vAlpha*=sap*sap;
          world.y-=instanceMatrix[3].y*.19*(1.-sap);
        #endif
        #ifdef FIREFLY
          float sap=lifeAt(instanceMatrix[3].xyz,uRestoration);
          float drift=fract(uTime*.32+aFlow.w);
          float halo=sin(3.14159*drift);
          vAlpha*=sap*halo*halo;
          world.y+=sap*(1.63*drift-.31);
          world.xz+=sap*.32*vec2(cos(phase),sin(phase));
          vColor*=1.+1.7*sap;
        #endif
        dir = mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*dir;
        vec2 offset = mat2(dir,vec2(-dir.y,dir.x))*(position.xy*size);
        vec4 eye = viewMatrix*world;
        if (uMode == 2.) {
          // Pivot around the stalk base in world space. Only the tip sways.
          vec2 rooted = offset+dir*size.x*.5;
          eye.xyz += viewMatrix[1].xyz*rooted.y;
          eye.x += rooted.x;
        } else {
          eye.xy += offset;
          vAlpha *= smoothstep(1.2, 3.6, -eye.z);
        }
        gl_Position = projectionMatrix*eye;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity,uMode;
      varying vec2 vUV;
      varying vec3 vColor;
      varying float vAlpha,vSeed;
      void main(){
        vec2 p = vUV;
        if(uMode==6.) {
          float d=dot(p,p);
          float glow=exp(-5.*d);
          float needle=exp(-22.*(abs(p.x)+abs(p.y)+22.*abs(p.x*p.y)));
          float flare=exp(-7.*(abs(p.x)+abs(p.y)+13.*abs(p.x*p.y)));
          float alpha=(.16*glow+.43*exp(-33.*d)+.84*flare+.63*needle)*(1.-smoothstep(.6,1.,d));
          vec3 dye=mix(vColor,vec3(1.,.93,.76),.67*glow);
          gl_FragColor=vec4(dye,alpha*uOpacity*vAlpha);
          ${output}
          return;
        }
        p.y += .21*sin(vSeed)*p.x*p.x;
        if (uMode == 2.) {
          p.y += .19*(p.x*p.x-.4);
          p.y *= 1.25+.51*abs(p.x-.28);
        }
        float groove = sin(p.y*22.+sin(p.x*4.+vSeed)*.52)*(1.-smoothstep(.045,.18,fwidth(p.y)));
        float edge = dot(p,p)+.053*groove;
        float alpha = (1.-smoothstep(.61,1.,edge))*uOpacity*vAlpha;
        if (uMode == 4.) alpha*=.29*exp(-3.*edge)+.84*exp(-21.*edge);
        float ridge = 1.-smoothstep(.0,.34,abs(p.y-.32));
        vec3 paint = vColor*(.9+.27*ridge+.13*groove-.21*p.y)+vec3(.061,.048,.022)*ridge;
        gl_FragColor = vec4(paint,alpha);
        ${output}
      }
    `,
  });
}

export type FlowKind='thermal'|'well'|'tree'|'ring'|'descent';

// Camera-facing strips sweep along real 3D curves. The centreline remains in
// world space so roofs, branches, the arch and the walker occlude the light.
export function createFlowMaterial(kind:FlowKind) {
  const mode={thermal:0,well:2,tree:3,ring:4,descent:5}[kind];
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    blending:THREE.AdditiveBlending,
    uniforms:{uTime:{value:0},uRestoration:{value:0},uAge:{value:-1},uKind:{value:mode},
      uWindFront:{value:-20},uCinema:{value:0}},
    vertexShader:/* glsl */ `
      attribute vec2 sizeSeed;
      uniform float uKind,uAge,uTime,uWindFront,uCinema;
      varying vec2 line;
      varying float seed, fade;
      void main(){
        float t=uv.x;
        vec3 p=position;
        vec3 tangent=normal;
        float age=max(0.,uAge);
        seed=sizeSeed.y;
        line=uv;
        fade=1.;
        if(uKind<.5){
          float a=age*.46+.13*sin(7.*t+age);
          mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
          p.xz=spin*p.xz;
          tangent.xz=spin*tangent.xz;
          float radius=distance(modelMatrix[3].xz,vec2(4.,-22.));
          fade=smoothstep(radius-6.,radius+9.,uWindFront);
          float far=distance(cameraPosition,modelMatrix[3].xyz);
          fade*=smoothstep(.01,.23,t)*(1.-smoothstep(.62,1.,t))*.52;
          fade*=(1.-smoothstep(13.,34.,far))*(1.-uCinema);
        }else if(uKind<3.5){
          float progress=uKind<2.5 ? (age-.48)/5.45 : age/4.22;
          float wake=progress-t;
          fade=smoothstep(-.03,.016,wake)*(1.-smoothstep(.02,.31,wake));
          fade*=smoothstep(.0,.04,t)*(1.-smoothstep(.88,1.,t));
        }else if(uKind>4.5){
          // The source follows the same sky ray as the gold eye during the
          // dive, while the lower half stays planted in the hillside.
          vec3 start=cameraPosition+vec3(-6.8,18.4,-80.);
          p=mix(start,p,smoothstep(0.,.43,t));
          float lag=age*.74-t;
          fade=smoothstep(-.02,.065,lag)*(1.-smoothstep(.09,.47,lag));
          fade*=smoothstep(0.,.09,t)*(1.-smoothstep(.81,1.,t));
          p.y+=.23*sin(27.*t-age*5.+seed);
        }else{
          float k=1.-exp(-age*1.93);
          p*=.14+1.11*k;
          p.y+=1.74*age;
          fade=smoothstep(0.,.19,age)*(1.-smoothstep(.27,1.91,age));
        }
        vec4 view=modelViewMatrix*vec4(p,1.);
        vec3 axis=mat3(modelViewMatrix)*tangent;
        vec2 side=normalize(vec2(-axis.y,axis.x)+vec2(.00001));
        view.xy+=side*uv.y*sizeSeed.x;
        gl_Position=projectionMatrix*view;
      }
    `,
    fragmentShader:/* glsl */ `
      varying vec2 line;
      varying float seed,fade;
      uniform float uKind,uAge;
      void main(){
        float t=line.x;
        float v=line.y;
        float phase=t*47.-uAge*4.1+seed*3.;
        float w=v+.084*sin(phase);
        float ridge=exp(-22.*w*w);
        float veil=(1.-smoothstep(.04,.99,abs(v)))*(.35+.09*sin(phase*.41+w*22.));
        float fleck=pow(max(0.,cos(phase*2.1+sin(t*49.))),16.)*exp(-54.*v*v);
        float pulse=.56+.38*cos(phase*.64)+.06*sin(phase*3.3);
        vec3 tint=mix(vec3(.085,.54,1.),vec3(.47,.96,1.),pulse);
        if(uKind==3. || mod(seed,3.)>1.5) tint=mix(vec3(1.,.51,.086),vec3(1.,.89,.38),pulse);
        tint+=fleck*vec3(.66,.63,.27);
        gl_FragColor=vec4(tint,fade*(veil+ridge*(.32+.38*pulse)+fleck*.71));
        ${output}
      }
    `,
  });
}

export function createRippleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms:{uAge:{value:-1}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 radial;
      void main(){
        radial=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:/* glsl */ `
      varying vec2 radial;
      uniform float uAge;
      void main(){
        float r=length(radial);
        vec3 light=vec3(0.);
        for(int i=0;i<5;i++){
          float t=clamp((uAge-float(i)*.245)/1.39,0.,1.);
          float wave=r-(1.-pow(1.-t,1.64));
          float fade=smoothstep(.0,.094,t)*(1.-smoothstep(.59,1.,t));
          vec3 ink=mod(float(i),2.)==0. ? vec3(1.,.66,.11) : vec3(.16,.71,1.);
          light+=ink*fade*(.92*exp(-abs(wave)*58.)+.25*exp(-abs(wave)*12.));
        }
        gl_FragColor=vec4(light,1.);
        ${output}
      }`,
  });
}

// Each tuft follows the projected tangent of a moving column. Two wisps
// inside it roll up at different speeds and soften as the smoke cools.
export function createSmokeMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:/* glsl */ `
      varying vec2 q;
      varying vec4 plume;
      varying float warmth;
      void main(){
        vec4 centre=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
        vec3 tangent=mat3(modelViewMatrix)*instanceMatrix[2].xyz;
        vec2 axis=tangent.xy+centre.xy*tangent.z/max(.1,-centre.z);
        axis/=sqrt(dot(axis,axis)+.001);
        vec4 shape=instanceMatrix[0];
        centre.xy+=mat2(vec2(axis.y,-axis.x),axis)*position.xy*shape.xy;
        gl_Position=projectionMatrix*centre;
        q=uv*2.-1.;
        plume=vec4(instanceMatrix[1].xyz,shape.z*smoothstep(.38,1.9,-centre.z));
        warmth=shape.w;
      }`,
    fragmentShader:/* glsl */ `
      ${bristles}
      varying vec2 q;
      varying vec4 plume;
      varying float warmth;
      void main(){
        float t=plume.x,clock=plume.y,phase=plume.z+9.*t-.68*clock;
        vec2 p=vec2(q.x+.21*sin(2.5*q.y+phase),q.y);
        vec2 flow=vec2(p.x,p.y-.25*clock);
        float curl=noise2(flow*2.1+phase*.48);
        float vapor=noise2(flow*4.5+vec2(curl,.44*clock));
        float fall=dot(p,p)+.34*(curl-.5)+.16*(vapor-.5);
        float body=1.-smoothstep(.013,.88,fall);
        float edge=exp(-23.*pow(abs(p.x-.44+.29*curl),2.));
        float filament=sin(27.*p.x+8.*curl+3.*p.y+phase);
        vec3 tint=mix(vec3(.19,.28,.4),vec3(.79,.8,.76),.42+.23*curl+.22*edge+.054*filament);
        tint+=vec3(.24,.115,.034)*(1.-t)*warmth;
        gl_FragColor=vec4(tint,plume.w*body*(.41+.47*vapor+.26*edge+.063*filament));
        ${output}
      }`,
  });
}

// The moon and morning star use the same sky-ray slopes as the dome. Break
// the reflection into moving, horizontal knife marks rather than a flat decal.
export function createBrookMaterial() {
  return new THREE.ShaderMaterial({
    uniforms:{uTime:{value:0},uRestoration:{value:0},uWake:{value:-1},uBrookClock:{value:0},uMorning:{value:0}},
    side:THREE.DoubleSide,
    vertexShader:/* glsl */ `
      varying vec3 point;
      varying vec2 bank;
      void main(){
        bank=uv;
        point=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }
    `,
    fragmentShader:/* glsl */ `
      ${bristles}
      ${knife}
      ${vitality}
      uniform float uTime,uRestoration,uWake,uBrookClock,uMorning;
      varying vec3 point;
      varying vec2 bank;
      uniform sampler2D uEmitters;
      uniform int uFirstPier;
      uniform vec4 uBridge;

      // Reflect into the nearest vertical face of the stone arch. The face
      // profile follows deckY/archY; there is no reflected scene pass.
      vec3 bridgeEcho(vec3 water,vec3 ray,float chop,float lip,float dawn) {
        vec2 p=point.xz-uBridge.xy;
        float reach=1.-smoothstep(11.,19.,abs(p.x));
        if(reach<=0.) return water;
        float side=sign(p.x);
        float gap=abs(p.x)-uBridge.z;
        float toward=-side*ray.x;
        if(gap>0. && toward>.015) {
          float distanceToFace=gap/toward;
          vec2 hit=vec2(p.y,point.y)+distanceToFace*ray.zy;
          hit+=vec2(.17*chop,.46*chop+.074*lip)*min(2.,distanceToFace);
          float t=hit.x/uBridge.w;
          float deck=1.895+1.097*t+1.61*(1.-t*t)+.77;
          float arch=-.38+3.09*sqrt(max(0.,1.-hit.x*hit.x/(4.82*4.82)));
          float edge=min(hit.y-arch,deck-hit.y);
          float stone=smoothstep(-.13,.09,edge)*(1.-smoothstep(.94,1.,abs(t)));
          float trim=1.-smoothstep(.11,.39,abs(edge-.15));
          vec3 wash=vec3(.008,.016,.049)+vec3(.035,.056,.093)*(trim+.31*lip+.23*chop);
          water=mix(water,wash*(.81+.63*dawn),.79*stone*reach*smoothstep(.015,.18,toward));
        }
        // Reflected rays spread further along the view than across it.
        // Each post shares its live intensity with the iron lantern above.
        vec2 along=ray.xz/max(.001,length(ray.xz));
        vec2 across=vec2(-along.y,along.x);
        float gold=0.;
        for(int i=0;i<4;i++) {
          vec4 source=texelFetch(uEmitters,ivec2(uFirstPier+i,0),0);
          vec3 delta=source.xyz-point;
          float run=dot(delta.xz,along);
          float lateral=dot(delta.xz,across)+chop*.57;
          float vertical=run*ray.y-delta.y*length(ray.xz)+chop*1.39;
          float band=lateral*lateral*4.2+vertical*vertical*.39;
          float glint=exp(-band)*(.29+.64*lip)+exp(-band*5.5)*(.36+lip);
          gold+=glint*max(0.,-source.w)*smoothstep(.1,1.4,run);
        }
        return water+vec3(1.,.49,.117)*gold*reach*(.15+.55*ray.y);
      }
      float glitter(vec2 ray,vec2 star,float size) {
        vec2 gap=(ray-star)*vec2(.96,.51)/size;
        return exp(-dot(gap,gap));
      }
      void main(){
        float time=uBrookClock;
        float age=uWake-2.66-.009*abs(bank.x-.45);
        float sap=lifeAt(point,uRestoration);
        float dawn=max(smoothstep(0.,.39,age),sap*(1.-smoothstep(-.01,.25,uWake)));
        vec2 p=vec2(bank.x,bank.y*3.);
        float curl=noise2(vec2(.72*p.x+time,.94*p.y-time*.27));
        float tide=.043*sin(3.5*p.x+time*4.)+.17*curl+.062*sin(p.x+5.*p.y+time);
        float ripple=sin(5.*p.x+8.*p.y+uTime*3.);
        vec2 flow=vec2(p.x+time,p.y+tide+.044*ripple*sap*(1.-uRestoration));
        // Wind shears each strand before it catches a reflection. Break
        // the long axis too, otherwise looking upstream reveals a grid.
        float eddyFlow=noise2(point.xz*vec2(4.1,3.6)+vec2(.48*time,0.));
        flow+=vec2(.17,.093)*(eddyFlow-.5)+vec2(.11*tide,.05*(curl-.5));
        float footprint=length(fwidth(flow));
        float fine=1.-smoothstep(.035,.165,footprint);
        vec2 impasto=daubs(flow*vec2(2.62,5.1))*(1.-smoothstep(.09,.36,footprint))
          +.51*fine*daubs((flow+vec2(time*.47,.011))*vec2(4.7,10.3));
        vec3 blue=mix(vec3(.002,.016,.062),vec3(.009,.106,.244),.15+.64*curl+.25*impasto.x);
        blue+=vec3(.038,.124,.228)*max(0.,impasto.x+.32*impasto.y);
        vec3 r=normalize(point-cameraPosition)*vec3(1.,-1.,1.);
        float north=smoothstep(.23,.63,-r.z);
        vec2 ray=r.xy/max(.28,-r.z)+vec2(.031*(curl-.5),.102*impasto.x+.033*sin(flow.y*34.));
        vec2 moon=(ray-vec2(.49,.405))*vec2(1.,.88);
        float disc=1.-smoothstep(.076,.092,length(moon));
        float crescent=disc*smoothstep(.063,.075,length(moon-vec2(.034,.019)));
        float halo=glitter(ray,vec2(.49,.405),.13)+glitter(ray,vec2(-.214,.118),.075);
        float stars=glitter(ray,vec2(-.553,.424),.062)+glitter(ray,vec2(.044,.453),.056)
          +glitter(ray,vec2(.277,.298),.05)+glitter(ray,vec2(-.223,.493),.04);
        float gleam=north*(crescent+.52*halo+.67*stars)*(.57+.75*impasto.y+.35*impasto.x);
        float broken=smoothstep(.64,.92,impasto.x+.39*impasto.y)*(.31+.21*sin(time*3.+p.x))*fine;
        // Short cross-current strokes break the long streamwise ribbons.
        vec2 cut=vec2(p.y+.17*curl,p.x+.32*time+.48*tide+.17*p.y)+vec2(.17,.12)*(eddyFlow-.5);
        float swirl=noise2(cut*vec2(3.1,2.4));
        vec2 crossDab=daubs((cut+vec2(.18,.089)*swirl)*vec2(3.7,6.8))*fine;
        float chop=.75*crossDab.x+.54*impasto.x+.38*(curl-.5);
        float facet=max(0.,crossDab.y+.36*crossDab.x);
        blue+=vec3(.029,.091,.164)*facet*smoothstep(.49,.84,swirl+.23*impasto.x);
        blue*=mix(vec3(.28,.32,.5),vec3(1.05,1.29,1.32),dawn);
        vec2 cell=flow*vec2(2.8,6.2);
        cell.x+=hash21(vec2(floor(cell.y),3.17));
        float seed=hash21(floor(cell));
        vec2 flake=fract(cell)-.5;
        float glint=exp(-dot(flake*vec2(4.,8.),flake*vec2(4.,8.)))*
          smoothstep(.99-.24*dawn,1.,seed)*(.62+.38*cos(4.7*time+171.*seed));
        // Reflect the sky across a rippled normal. Cross-flow marks
        // carry the cool fill, leaving gaps between pools of lamplight.
        vec2 strokes=knifeStroke((cut+vec2(.23*swirl,.061*curl))*vec2(3.3,5.9));
        float rippleSlope=.047*strokes.y+.138*crossDab.x+.22*(eddyFlow-.5);
        float grazing=clamp(1.-r.y+rippleSlope*dawn,0.,1.);
        float fresnel=.046+.954*pow(grazing,4.);
        float shoal=smoothstep(.39,.97,abs(bank.y)+.14*swirl);
        vec3 bed=mix(vec3(.002,.013,.046),vec3(.025,.104,.119),shoal);
        bed*=.54+.63*curl+.31*strokes.x;
        vec3 reflected=blue+vec3(.035,.108,.197)*fresnel*(.71+.62*strokes.y);
        blue=mix(bed,reflected,.32+.56*fresnel+.15*dawn);
        float cutLight=smoothstep(.21,.84,swirl+.33*strokes.x+.19*strokes.y);
        blue+=vec3(.026,.093,.136)*max(0.,strokes.y)*dawn*smoothstep(.39,.83,eddyFlow);
        broken*=dawn*cutLight;
        gleam=dawn*(gleam*(.37+.88*cutLight)+.147*max(0.,impasto.y)*cutLight);
        blue+=vec3(1.,.73,.21)*(gleam+.29*broken)+vec3(.31,.68,1.)*broken;
        blue=bridgeEcho(blue,r,chop,facet,dawn);
        // The letter leaves a painted reflection beside the parapet, even
        // before the awakening and when looking straight down from the deck.
        vec2 echo=vec2(point.x+4.65,point.z-11.8)+vec2(.14*tide,.085*impasto.x);
        float spark=length(echo*vec2(.88,1.18));
        float letter=uMorning*(.62*exp(-spark*spark)+1.24*(1.-smoothstep(.25,.48,spark)))
          *(.83+.48*impasto.y+.18*sin(33.*echo.y+uTime*1.8));
        blue+=vec3(1.,.73,.21)*letter;
        blue+=mix(vec3(.28,.63,1.),vec3(1.,.79,.36),step(.77,seed))*glint*(.07+1.13*dawn);
        blue+=vec3(.19,.39,.54)*exp(-16.*(age-.28)*(age-.28))*(.52+impasto.x);
        float lip=smoothstep(.73,.96,abs(bank.y)+.04*curl);
        float rim=abs(bank.y)-.83+.036*curl+.017*impasto.x;
        float eddy=(1.-smoothstep(.002,.016,abs(rim)))*fine;
        blue=mix(blue,vec3(.037,.146,.184)+impasto.y*.072,lip*.52);
        blue+=vec3(.14,.36,.41)*eddy*smoothstep(.28,.69,curl)*(.26+.45*dawn);
        blue*=.36+.64*smoothstep(1.46,4.85,abs(point.x-.45));
        blue*=1.-.51*smoothstep(.69,.99,abs(bank.y));
        blue*=.47+.53*dawn;
        gl_FragColor=vec4(blue,1.);
        ${output}
      }
    `,
  });
}

export function createStarrySkyMaterial(): THREE.ShaderMaterial {
  // Ray slopes and angular sizes, in paint order. Keeping the loop bound
  // uniform prevents drivers from inlining twelve copies of the oil shader.
  const stars=new Float32Array([
    -.553,.424,.04,  -.223,.493,.027,  .044,.453,.041,  .25,.507,.022,
    -.723,.238,.039, -.274,.309,.019,  .277,.298,.032,  .692,.219,.037,
    -.528,.114,.021, -.214,.118,.061,  .391,.124,.023,  .49,.405,.083,
  ]);
  // Star centres and apparent radii in the source image, in sky-array order.
  const plate=new Float32Array([
    124,39,22, 268,28,13, 398,34,19, 705,71,21,
    53,385,15, 275,150,20, 818,201,20, 478,54,16,
    155,410,18, 413,453,34, 378,278,14, 1043,150,61,
  ]);
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uKeepsake:{value:-1}, uTime: { value: 0 }, uRestoration: { value: 0 }, uOrbitTime: { value: -1 }, uGuide:{value:0},uWake:{value:-1},
      uGate:{value:new THREE.Vector2(1,1)},uRegister:{value:0},
      uSkyPulse:{value:0},uMorning:{value:0},uStars:{value:stars},uPlate:{value:plate},uStarCount:{value:stars.length/3} },
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      varying vec3 vClip;
      void main() {
        vRay = position;
        gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z = gl_Position.w;
        vClip=gl_Position.xyw;
      }
    `,
    fragmentShader: /* glsl */ `
      ${bristles}
      ${knife}
      varying vec3 vRay;
      varying vec3 vClip;
      uniform vec2 uGate;
      uniform int uStarCount;
      ${skyLoss}
      uniform vec3 uStars[${stars.length/3}],uPlate[${stars.length/3}];
      uniform float uTime,uRestoration,uOrbitTime,uGuide,uRegister,uWake,uMorning,uSkyPulse,uKeepsake;
      // Angular units on the painted sky. The village and trees occlude
      // the entire trail, including the diffuse edge of its short tail.
      float meteor(vec2 p,vec2 origin,float age) {
        float life=smoothstep(0.,.19,age)*(1.-smoothstep(.36,.86,age));
        vec2 d=p-origin+vec2(.35,.172)*age;
        vec2 v=vec2(dot(d,vec2(.898,.441)),dot(d,vec2(-.441,.898)));
        float width=max(.00073,.62*fwidth(v.y));
        float tail=smoothstep(-.002,.001,v.x)*exp(-28.*max(0.,v.x));
        return life*(tail*exp(-abs(v.y)/width)+.85*exp(-284.*length(d)));
      }
      // Work in the local tangent frame, so each stroke has a short, raised
      // edge. Two overlapping passes break up repeated rows of brush marks.
      float oil(vec2 uv) {
        vec2 a=daubs(uv);
        vec2 b=daubs(uv*vec2(1.43,1.31)+vec2(.77,.42));
        vec2 ridge=knifeStroke(uv*vec2(.78,.85)+.36);
        return .69*a.x+.21*a.y+.47*b.x+.13*b.y+.28*ridge.x+.21*ridge.y;
      }
      // Cross-fade equivalent angles at atan's branch cut. The dabs themselves
      // are irregular, so their coordinates cannot simply wrap at a full turn.
      float orbitalOil(vec2 uv,float angle,vec2 pitch) {
        float paint=oil(uv);
        if(angle< -2.58) paint=mix(paint,oil(uv+6.2831853*pitch),smoothstep(2.58,3.11,-angle));
        return paint;
      }
      vec3 skyGrain(vec2 q) {
        float tide=noise2(q*vec2(4.,6.));
        float y=q.y+.046*sin(q.x*6.+q.y*4.)+.023*cos(13.*q.x-q.y*6.)+.026*tide;
        // Vary the speed across the current, keeping the outer sky slow.
        float t=uOrbitTime;
        float sweep=.0085*t+.004*sin(9.*y-.71*t)+.002*sin(17.*y-1.14*t);
        y+=.0032*sin(6.*q.x+5.*q.y-.66*t)+.0016*cos(13.*q.x+.39*t);
        vec2 field=vec2(q.x-sweep,y+.0028*sin(42.*q.x+17.*y));
        return vec3(tide,oil(field*vec2(28.,128.)),noise2(field*vec2(14.,47.)));
      }
      vec3 currentColor(float h) {
        vec3 pigment=mix(vec3(.012,.037,.177),vec3(.045,.251,.521),smoothstep(.04,.42,h));
        pigment=mix(pigment,vec3(.36,.66,.89),smoothstep(.41,.73,h));
        return mix(pigment,vec3(.935,.932,.825),smoothstep(.74,1.05,h));
      }
      vec3 star(vec3 canvas,vec2 p,float size,float seed,bool moon,float fade,inout float emission) {
        p/=size;
        float d=length(p);
        if(d>2.85) return canvas;
        float a=atan(p.y,d<1.e-6 ? 1.e-6 : p.x);
        float polar=moon ? smoothstep(.25,.85,d) : smoothstep(.06,.39,d);
        float wobble=polar*(.032*sin(a*3.+seed)+.018*sin(a*7.+d*2.+seed));
        float ring=d+wobble;
        float shimmer=.22*sin(.67*uOrbitTime+seed)-uOrbitTime*(moon ? .28 : .17);
        float pitch=moon ? 7. : 3.7;
        float stroke=polar*orbitalOil(vec2(a*pitch+seed+shimmer,ring*(moon ? 11. : 5.8)),a,vec2(pitch,0.));
        float band=.46+.19*cos(ring*(moon ? 27. : 17.)+seed)+stroke*.81;
        vec3 outer=mix(vec3(.028,.112,.27),vec3(.22,.484,.673),smoothstep(.07,.64,band));
        outer=mix(outer,vec3(.93,.731,.32),smoothstep(.6,.96,band));
        vec3 inner=mix(vec3(.685,.293,.022),vec3(1.,.863,.254),smoothstep(.14,.77,band));
        inner=mix(inner,vec3(1.,.98,.69),smoothstep(.7,1.07,band));
        float heat=1.-smoothstep(.53,1.74,ring-stroke*.42);
        vec3 paint=mix(outer,inner,heat);
        float core=1.-smoothstep(.54,.71,ring+.07*stroke);
        if(moon) {
          // Let the moving sky show through the hollow. Cartesian strokes carry
          // the texture through the centre where angular coordinates collapse.
          float scumble=oil((p+vec2(.09*p.y,-.14*p.x))*vec2(3.8,10.));
          float hollow=length(p-vec2(.40,.227))+.48*wobble+.044*scumble+.023*stroke;
          float lip=smoothstep(.66,1.04,hollow);
          float openSide=smoothstep(.14,.85,p.x+.46*p.y);
          float disc=1.-smoothstep(.915,1.066,ring+.043*stroke);
          vec3 cobalt=mix(canvas,vec3(.026,.126,.356),.27+.08*scumble);
          vec3 azure=mix(vec3(.038,.193,.418),vec3(.34,.696,.854),smoothstep(.09,.65,band));
          vec3 halo=mix(azure,vec3(1.,.854,.44),smoothstep(.57,.98,band));
          halo=mix(halo,vec3(1.,.72,.136),.78*heat);
          vec3 cream=mix(vec3(1.,.723,.11),vec3(1.,.986,.64),
            smoothstep(.04,.94,.53+.75*stroke+.41*scumble+.14*cos(19.*ring)));
          halo=mix(halo,azure,.57*openSide);
          paint=mix(cobalt,mix(halo,cream,disc),lip);
          paint=mix(paint,canvas,.49*openSide*(1.-smoothstep(1.,1.85,hollow)));
          paint+=vec3(.17,.102,.022)*exp(-abs(ring-1.04)*11.)*lip;
          emission=max(emission,fade*lip*disc);
          return mix(canvas,paint,fade*(1.-smoothstep(1.24,2.76,ring-.28*stroke)));
        }
        float rank=smoothstep(.018,.046,size);
        float morning=smoothstep(.046,.06,size);
        // Keep ochre between the radiating flecks, including inside
        // the emissive core, where a flat white disc loses its texture.
        float ray=.5+.5*cos(15.*a+8.*d+seed+stroke*2.);
        vec3 nucleus=mix(vec3(.91,.491,.077),vec3(1.22,1.03,.516),
          clamp(.57+.64*stroke+.22*ray-.21*d,0.,1.));
        paint=mix(paint,nucleus+vec3(.34,.24,.18)*(1.-smoothstep(.07,.53,d)),core);
        paint*=.76+.24*rank+.18*morning;
        float aura=1.-smoothstep(.9+.29*rank,1.93+.58*rank+.3*morning,ring-stroke*.23);
        emission=max(emission,fade*max(core,.47*heat));
        return mix(canvas,paint,fade*aura*mix(.53+.38*rank+.09*morning,.98,core));
      }
      vec3 curl(vec3 sky,vec2 p,float spin,float t,float radius,float fade) {
        float r=length(p);
        float a=atan(p.y,r<1.e-6 ? 1.e-6 : p.x);
        // Carry pigment tangent to each spiral. A slower travelling wave
        // bends the ridge while the centres and missing strokes stay fixed.
        float tide=.46*sin(16.*r-.77*t)+.13*cos(27.*r-.46*t);
        float phase=2.*a+spin*(r*32.+tide)+.07*sin(5.*a+r*21.);
        float drift=spin*(.94*t+.24*sin(t*.87-19.*r));
        float ridge=.5+.5*sin(phase);
        vec2 track=vec2(4.7*a+drift,phase*3.34+.16*sin(15.*r-.81*t));
        float mark=orbitalOil(track,a,vec2(4.7,6.68));
        float strand=.5+.5*sin(phase*5.+.65*sin(phase*2.)+r*17.-.62*t);
        float h=.21+.39*ridge+.21*strand+.71*mark;
        float weight=(1.-smoothstep(radius*.37,radius,r+.017*mark))*fade;
        return mix(sky,currentColor(h),weight*(.5+.5*ridge));
      }
      void main(){
        vec3 dir=normalize(vRay);
        vec2 canvasUV=.5*vClip.xy/(vClip.z*uGate);
        if(uRegister>0.) {
          // Pin the celestial layer to the same negative as the spire,
          // independently of the changing focal length of the ground lens.
          vec2 uv=canvasUV;
          // Both eyes share a canvas-space transform. The
          // compact corrections vanish before reaching a neighbouring eye.
          vec2 mapped=vec2(1.28*uv.x-.033,.141+.84*uv.y);
          vec2 first=vec2(582./1152.-.5,.5-276./864.);
          vec2 second=vec2(795./1152.-.5,.5-410./864.);
          vec2 pitch=vec2(1.28,.84), bias=vec2(-.033,.141);
          mapped+=(vec2(-.085,.23)-first*pitch-bias)*(1.-smoothstep(.0,.205,distance(uv,first)));
          mapped+=(vec2(.157,.18)-second*pitch-bias)*(1.-smoothstep(.0,.187,distance(uv,second)));
          dir=normalize(mix(dir,normalize(vec3(mapped,-1.)),uRegister));
        }
        float r=uRestoration;
        float t=uOrbitTime<0. ? uTime*r : uOrbitTime;
        vec2 p=dir.xy/max(.38,-dir.z);
        float front=smoothstep(.38,.66,-dir.z);
        vec2 q=vec2(atan(dir.x,dot(dir.xz,dir.xz)<1.e-12 ? 1.e-6 : -dir.z),asin(clamp(dir.y,-1.,1.)));
        vec3 grain=skyGrain(q);
        if(q.x< -2.58) grain=mix(grain,skyGrain(q+vec2(6.2831853,0.)),smoothstep(2.58,3.11,-q.x));
        float tide=grain.x, strokes=grain.y, under=grain.z;
        float h=clamp(.26+.32*under+.24*tide+.62*strokes-.49*dir.y,0.,1.);
        vec3 sky=mix(vec3(.003,.009,.057),vec3(.013,.073,.29),smoothstep(.09,.56,h));
        sky=mix(sky,vec3(.136,.348,.58),smoothstep(.5,.91,h));
        sky+=vec3(.075,.115,.07)*(1.-smoothstep(.03,.19,dir.y));
        float emission=0.;
        if(front>0.) {
          vec2 a=p-vec2(-.085,.23);
          vec2 b=p-vec2(.157,.18);
          // The high current tumbles over the first eye into a second,
          // counter-rotating eddy. A thinner wake runs east below the moon.
          float bend=.208+.146*exp(-20.*pow(abs(p.x+.156),2.))
                    -.095*exp(-33.*pow(abs(p.x-.133),2.));
          float lane=p.y-bend-.041*sin(9.*p.x-.5)-.013*sin(20.*p.x+1.3*tide);
          float stream=front*(1.-smoothstep(.032,.149+.022*tide,abs(lane)));
          if(stream>.001) {
            float swell=.0035*sin(8.*p.x-.81*t)+.0017*cos(18.*p.x-1.2*t);
            vec2 silk=vec2(p.x-.029*t+.005*sin(lane*58.-t),lane+.005*under+swell);
            float track=oil(silk*vec2(23.,156.));
            float band=.21+.49*noise2(silk*vec2(6.,83.))+.73*track+.107*sin(silk.y*142.+.37*sin(9.*p.x-.83*t));
            band+=.114*exp(-248.*lane*lane);
            float weight=1.-.28*smoothstep(.12,.42,p.x);
            sky=mix(sky,currentColor(band),stream*weight);
          }
          if(length(a)<.34) sky=curl(sky,a,1.,t,.32,front);
          if(length(b)<.27) sky=curl(sky,b,-1.,t,.245,front);
          // Before the bell, the current rests under a translucent blue glaze.
          // Let the two eddies breathe as the three echoes return.
          float veil=front*(1.-r)*(1.-smoothstep(.045,.285,min(length(a),length(b))));
          sky=mix(sky,vec3(.021,.064,.22)+sky*vec3(.38,.46,.59),veil*(.87-.33*uGuide-.32*uSkyPulse));
          float annulus=sin(86.*length(a)-t*4.+2.7*tide);
          sky+=vec3(.057,.14,.16)*veil*uSkyPulse*smoothstep(.23,.96,annulus);
          float breath=.5+.5*sin(uTime*1.42-length(a)*37.);
          sky+=veil*uGuide*vec3(.32,.21,.069)*breath*exp(-13.*length(a));
          float iris=smoothstep(.3,.85,uWake)*(1.-smoothstep(1.,2.75,uWake));
          float core=length(a);
          sky=mix(sky,vec3(1.,.52,.047),iris*exp(-265.*core*core));
          sky+=vec3(1.,.48,.047)*iris*(.42*exp(-13.*core)+1.22*exp(-1340.*core*core));
          sky+=vec3(1.,.78,.44)*iris*(1.-smoothstep(.006,.029,core));
          sky+=vec3(.86,.77,.37)*iris*exp(-128.*abs(core-.079*iris));
          // Leave deep ultramarine between the raised tracks.
          sky*=mix(vec3(1.),vec3(.47,.59,.74),front*(1.-uRegister));
          // Eleven stars and one crescent share their ray slopes with the night chimes.
          for(int i=0;i<uStarCount;i++) {
            vec3 s=uStars[i];
            vec2 offset=p-s.xy;
            if(uRegister>0.) {
              vec3 mark=uPlate[i];
              vec2 target=(.5+canvasUV)*vec2(1152.,864.)-vec2(mark.x,864.-mark.y);
              offset=mix(offset,target/864.,uRegister);
              s.z=mix(s.z,mark.z/864.,uRegister);
            }
            sky=star(sky,offset,s.z,float(i+1),i==uStarCount-1,front,emission);
            if(i==9) sky+=vec3(.5,.39,.19)*uMorning*exp(-165.*dot(offset,offset));
          }
          emission*=smoothstep(.59,1.,sky.r);
          sky*=mix(vec3(.43,.51,.67),vec3(1.),max(r,max(uRegister,.52*uSkyPulse)));
          if(r<1. && uRepair<1.) {
            float hole=missingPigment(p)*front*(1.-r);
            sky*=mix(.85,1.,r);
            // Unpainted strokes reveal a quiet indigo ground. Retain the
            // original mask, grain and silhouette without cutting to black.
            vec3 ground=vec3(.016,.041,.102)*(.75+.31*under+.22*strokes);
            sky=mix(sky,ground,hole);
            emission*=1.-hole;
          }
        }
        if(uKeepsake>=0. && uKeepsake<3.8) {
          float morning=smoothstep(.05,2.82,uKeepsake)*(1.-smoothstep(3.18,3.75,uKeepsake));
          vec2 east=(q-vec2(1.04,.098))*vec2(1.45,6.4);
          float glimmer=exp(-dot(east,east))*(.72+.38*strokes+.22*under);
          sky+=vec3(1.16,.434,.096)*glimmer*morning;
          sky+=vec3(.52,.34,.124)*morning*exp(-3.8*dot(east,east));
        }
        if(uKeepsake>7. && uKeepsake<9. && front>0.) {
          float fall=meteor(p,vec2(.62,.306),uKeepsake-7.13)
                    +meteor(p,vec2(-.378,.375),uKeepsake-7.53)
                    +meteor(p,vec2(.924,.44),uKeepsake-8.08);
          sky+=vec3(1.,.868,.516)*1.67*fall*front;
        }
        // Raking light across the tangents of the resolved current.
        // Vary the reflected warmth with the pigment, independently of bloom.
        float height=sqrt(max(.0,dot(sky,vec3(.23,.61,.16))));
        float knifeEdge=clamp(dot(vec2(dFdx(height),dFdy(height)),vec2(-.72,1.4)),-.26,.26);
        sky*=1.+.91*knifeEdge;
        sky+=vec3(.118,.153,.139)*max(0.,knifeEdge);
        gl_FragColor = vec4(max(vec3(0.),sky)*(1.+.29*emission),1.-emission);
        ${output}
      }
    `,
  });
}

// The portal and the main view share one linear pipeline. The gallery,
// subtitles and the final registered painting bypass the lens effects.
export function createPainterlyPostProcess(renderer: THREE.WebGLRenderer,trail:LivingTrail,vivid:THREE.Object3D[]=[],keepsake={value:-1}) {
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  let moon:Moonlight | undefined;
  let paint:FilmPaint | undefined;
  const size = new THREE.Vector2();
  const hdr=supportsHDR(renderer);
  let disposed=false;
  const target = new THREE.WebGLRenderTarget(1,1,{
    type:hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthBuffer:true, depthTexture:new THREE.DepthTexture(1,1),
    stencilBuffer:false, minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false,
  });
  for(const object of vivid) object.traverse(child=>{
    if(child instanceof THREE.Mesh || child instanceof THREE.Points) child.material.uniforms.uLandscape.value=target.depthTexture;
  });
  const bloom=hdr ? new UnrealBloomPass(new THREE.Vector2(64,64),.245,.48,.47) : null;
  if(bloom) {
    // Alpha stores inverse emissive coverage. Selecting by brightness alone
    // also blooms the hat, iris petals, water and every moonlit paving stone.
    bloom.materialHighPassFilter.fragmentShader=`
      uniform sampler2D tDiffuse;
      uniform float luminosityThreshold;
      varying vec2 vUv;
      void main() {
        vec4 tap=texture2D(tDiffuse,vUv);
        float light=dot(tap.rgb,vec3(.36,.54,.1));
        float mask=clamp(1.-tap.a,0.,1.)*smoothstep(luminosityThreshold,.96,light);
        gl_FragColor=vec4(min(tap.rgb,vec3(3.))*mask,1.);
      }
    `;
    bloom.bloomTintColors.forEach((c,i)=>c.set(1.,.94-i*.033,.88-i*.048));
  }
  // Store a 16^3 palette LUT as an atlas of blue slices. Sampling each slice
  // bilinearly and interpolating between neighbours avoids banding in the sky.
  const n=16, data=new Uint8Array(n*n*n*4);
  for (let b=0;b<n;b++) for (let g=0;g<n;g++) for (let r=0;r<n;r++) {
    const index=4*((g*n+b)*n+r);
    const x=r/(n-1), y=g/(n-1), z=b/(n-1);
    const shadow=(1-y)*(1-x), light=x*y;
    data[index]=Math.round(255*Math.min(1,x*(.955+.066*y)+.012*light));
    data[index+1]=Math.round(255*Math.min(1,y*.98+.018*z+.024*light));
    data[index+2]=Math.round(255*Math.min(1,z*(1.033-.077*light)+.006*shadow));
    data[index+3]=255;
  }
  const lut=new THREE.DataTexture(data,n*n,n,THREE.RGBAFormat);
  lut.minFilter=lut.magFilter=THREE.LinearFilter;
  lut.needsUpdate=true;
  // Filtered noise keeps the two thread pitches below the display's Nyquist limit.
  const fibers=new Uint8Array(128*128);
  let seed=1889;
  for (let i=0;i<fibers.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    fibers[i]=seed>>>24;
  }
  const linen=new THREE.DataTexture(fibers,128,128,THREE.RedFormat);
  linen.wrapS=linen.wrapT=THREE.RepeatWrapping;
  linen.minFilter=linen.magFilter=THREE.LinearFilter;
  linen.needsUpdate=true;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const air=new NightAir(geometry);
  const material=new THREE.ShaderMaterial({
    defines:hdr ? {HDR_AIR:1} : {},
    uniforms:{ uFXAA:{value:true},...air.uniforms,uTrailMap:trail.current,uPriorTrail:trail.previous,uTrailFraction:trail.fraction,
      uHand:{value:trail.hand},uCast:{value:trail.light},uFound:{value:trail.palette},
      uKeepsake:keepsake,uCure:trail.cure,uUnproject:{value:new THREE.Matrix4()},uScene:{value:target.texture}, uPalette:{value:lut},
      uLinen:{value:linen}, uTap:{value:new THREE.Vector2()},
      uPainting:{value:null as THREE.Texture|null},uMelt:{value:0},uFilmTime:{value:0},
      uFlow:{value:null as THREE.Texture|null},uMount:{value:0},uFilmLens:{value:new THREE.Vector2()},uFilmSize:{value:size},
      uGate:{value:new THREE.Vector2(1,1)},uCenter:{value:new THREE.Vector2(.5,.5)},
      uEcho:{value:new THREE.Vector4(0,0,0,0)} },
    depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader: /* glsl */ `
      varying vec2 vTex;
      void main(){ vTex=position.xy*.5+.5; gl_Position=vec4(position,1.); }
    `,
    fragmentShader: /* glsl */ `
      ${bristles}
      ${fxaa}
      uniform sampler2D uScene,uPalette,uLinen,uPainting;
      #ifdef HDR_AIR
        ${resolveAir}
      #else
        uniform highp sampler2D uDepth;
      #endif
      ${trailGrade}
      uniform vec2 uTap,uGate;
      uniform float uMelt,uFilmTime,uKeepsake;
      varying vec2 vTex;
      ${transfer}
      void main(){
        if(uMelt>=1.) {
          gl_FragColor=vec4(mountedPlate(),1.);
          #include <colorspace_fragment>
          return;
        }
        vec3 scene=max(vec3(0.),resolveScene(uScene,vTex));
        #ifdef HDR_AIR
          vec3 air=nightAir(vTex);
          scene*=1.-vec3(1.05,.985,.75)*air.r;
          scene+=vec3(.138,.062,.012)*air.g+vec3(.23,.089,.019)*air.b;
        #endif
        // Keep cobalt in the shadow toe, then compress bright amber gradually.
        scene*=mix(vec3(.83,.924,1.035),vec3(1.09,1.022,.988),
          smoothstep(.012,.28,dot(scene,vec3(.29,.61,.1))));
        vec3 knee=max(scene-.58,vec3(0.));
        scene=min(scene,vec3(.58))+.42*(1.-exp(-knee/.42));
        vec3 p=clamp(scene,0.,1.)*15.;
        float b=floor(p.b);
        vec2 st=(p.rg+.5+vec2(16.*b,0.))/vec2(256.,16.);
        vec3 rgb=mix(texture2D(uPalette,st).rgb,
                     texture2D(uPalette,st+vec2(.0625,0.)).rgb,fract(p.b));
        vec2 q=gl_FragCoord.xy/128.;
        vec2 warp=mat2(.963,.269,-.269,.963)*q;
        vec2 weft=mat2(.817,-.576,.576,.817)*q;
        float weave=texture2D(uLinen,warp*vec2(.064,.44)).r-.5;
        weave+=.66*(texture2D(uLinen,weft*vec2(.27,.038)).r-.5);
        vec2 edge=2.*vTex-1.;
        float vignette=1.-.291*smoothstep(.18,2.03,dot(edge,edge));
        rgb=pigmentLife(rgb,vTex,weave);
        if(uKeepsake>0.) {
          vec3 ungraded=rgb;
          // Deepen the valley but protect the dark strokes of the cypress.
          float value=dot(rgb,vec3(.25,.66,.09));
          vec3 night=mix(vec3(.72,.79,.92),vec3(1.1,1.04,1.),smoothstep(.016,.38,value));
          rgb*=night;
          rgb+=vec3(.035,.012,.002)*smoothstep(.15,.48,rgb.r)*(1.-smoothstep(.37,.9,rgb.b));
          rgb=mix(ungraded,rgb,smoothstep(0.,.72,uKeepsake));
        }
        // Soft shoulder after the local pigment boost, retaining detail
        // in the hat and flowers as well as the HDR stars.
        vec3 hot=max(rgb-.72,vec3(0.));
        rgb=min(rgb,vec3(.72))+.28*hot/(.28+hot);
        rgb*=(1.+weave*.043)*vignette;
        if(uFilmTime>0.) rgb=exposeFilm(rgb);
        if(uMelt>0.) rgb=layPaint(rgb);
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const triangle=new THREE.Mesh(geometry,material);
  triangle.frustumCulled=false;
  const camera=new THREE.Camera();
  return {
    material,
    air,
    // A tiny linear pass uploads attributes outside the arrival frustum.
    // Never borrow the full-size depth, bloom or film targets for a probe.
    *sweep(scene:THREE.Scene,spawn:THREE.PerspectiveCamera) {
      const gl=renderer.getContext() as WebGL2RenderingContext;
      const tile=new THREE.WebGLRenderTarget(32,18);
      const viewport=new THREE.Vector4(),scissor=new THREE.Vector4();
      try {
        for(const yaw of [60,-60,180]) {
          // Never queue new uploads behind the previous warm draw. A zero
          // timeout polls the GPU without forcing a synchronous readback.
          const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
          if(fence) {
            try {
              do { yield; } while(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED);
            } finally { gl.deleteSync(fence); }
          }
          const probe=spawn.clone(false);
          probe.fov=65;
          probe.aspect=Math.max(spawn.aspect,16/9);
          probe.zoom=1;
          probe.rotation.y+=THREE.MathUtils.degToRad(yaw);
          probe.updateProjectionMatrix();
          probe.updateMatrixWorld();
          const previous=renderer.getRenderTarget(),clear=renderer.autoClear;
          const shadows=renderer.shadowMap.autoUpdate,test=renderer.getScissorTest();
          renderer.getViewport(viewport);
          renderer.getScissor(scissor);
          try {
            renderer.shadowMap.autoUpdate=false;
            renderer.autoClear=true;
            renderer.setRenderTarget(tile);
            renderer.render(scene,probe);
          } finally {
            renderer.autoClear=clear;
            renderer.shadowMap.autoUpdate=shadows;
            renderer.setViewport(viewport);
            renderer.setScissor(scissor);
            renderer.setScissorTest(test);
            renderer.setRenderTarget(previous);
          }
          yield;
        }
      } finally { tile.dispose(); }
    },
    *prepare(scene:THREE.Scene,view:THREE.Camera,visitor:THREE.Group) {
      const parent=visitor.parent;
      scene.add(visitor);
      try {
        moon?.dispose();
        moon=new Moonlight(scene);
        moon.follow(view);
      } finally {
        visitor.removeFromParent();
        parent?.add(visitor);
      }
      const gl=renderer.getContext(),parallel=gl.getExtension('KHR_parallel_shader_compile');
      const existing=new Set(renderer.info.programs);
      // The hall draws between submissions. Compile against the real moon
      // and linear colour space, restoring the caller's target at every yield.
      // Screen-space, atmosphere and ungraded overlays draw without scene
      // lights. A lit compile would leave a second, synchronous link at first use.
      const unlit=new THREE.Scene();
      const compile=(mesh:THREE.Object3D,eye:THREE.Camera,lighting=scene)=>{
        const previous=renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(target);
          renderer.compile(mesh,eye,lighting);
        } finally { renderer.setRenderTarget(previous); }
      };
      const objects:THREE.Object3D[]=[];
      scene.traverse(o=>{ if(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line) objects.push(o); });
      for(const mesh of objects) {
        compile(mesh,view);
        // Upload decoded GLTF bitmaps before the first depth and bloom
        // passes. A lazy upload there can drain the entire draw queue.
        if(mesh instanceof THREE.Mesh && mesh.material instanceof THREE.ShaderMaterial && typeof ImageBitmap!=='undefined') {
          for(const {value} of Object.values(mesh.material.uniforms)) {
            if(value instanceof THREE.Texture && value.image instanceof ImageBitmap)
              renderer.initTexture(value);
          }
        }
        yield;
      }
      // Link the variants normally created by the first shadow and bloom
      // passes while the visitor is still walking. Never submit a shadow draw
      // or borrow a live material across a yield.
      // WebGLShadowMap.renderObject runs inside renderer.render(scene, view)
      // while currentRenderState is still `scene` (so lights/shadowsArray match
      // `scene`), so compile every shadow depth variant against `scene`.
      const casters:THREE.Mesh[]=[];
      const collectCaster=(o:THREE.Object3D)=>{
        if(o instanceof THREE.Mesh && o.castShadow) casters.push(o);
      };
      for(const mesh of objects) collectCaster(mesh);
      visitor.traverse(collectCaster);
      const depth=new Set<string>();
      for(const mesh of casters) {
        if(Array.isArray(mesh.material)) continue;
        const source=mesh.material;
        const targetSide=source.side===THREE.DoubleSide ? THREE.DoubleSide :
          source.side===THREE.BackSide ? THREE.FrontSide : THREE.BackSide;
        const inst=mesh instanceof THREE.InstancedMesh;
        const instColor=inst && !!mesh.instanceColor;
        if(mesh.customDepthMaterial) {
          const m=mesh.customDepthMaterial;
          const key=`c|${m.uuid}|${inst}|${instColor}|${targetSide}|${m.vertexColors}`;
          if(depth.has(key)) continue;
          depth.add(key);
          const side=m.side;
          try {
            m.side=targetSide;
            mesh.material=m;
            compile(mesh,view,scene);
          } finally {mesh.material=source;m.side=side;}
          yield;
        } else {
          const alphaTest=source.alphaTest ?? 0;
          const map=('map' in source ? (source as THREE.MeshBasicMaterial).map : null) ?? null;
          const alphaMap=('alphaMap' in source ? (source as THREE.MeshBasicMaterial).alphaMap : null) ?? null;
          const displacementMap=('displacementMap' in source ? (source as THREE.MeshStandardMaterial).displacementMap : null) ?? null;
          const key=`d|${inst}|${instColor}|${targetSide}|${alphaTest>0}|${!!map}|${!!alphaMap}|${!!displacementMap}`;
          if(depth.has(key)) continue;
          depth.add(key);
          const m=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
          m.side=targetSide;
          m.alphaTest=alphaTest;
          m.map=map;
          m.alphaMap=alphaMap;
          m.displacementMap=displacementMap;
          if('displacementScale' in source) m.displacementScale=(source as THREE.MeshStandardMaterial).displacementScale;
          if('displacementBias' in source) m.displacementBias=(source as THREE.MeshStandardMaterial).displacementBias;
          try {
            mesh.material=m;
            compile(mesh,view,scene);
          } finally {
            mesh.material=source;
            m.dispose();
          }
          yield;
        }
      }
      if(bloom) {
        air.compile((item,eye)=>compile(item,eye,unlit),view);
        yield;
        for(const material of [bloom.materialHighPassFilter,...bloom.separableBlurMaterials,bloom.compositeMaterial,bloom.blendMaterial]) {
          compile(new THREE.Mesh(geometry,material),camera,unlit);
          yield;
        }
      }
      compile(visitor,view);
      // Three caches the last requested program on each material. Put the
      // already linked screen variant back before the next mirror pass can
      // synchronously query the still-linking moonlit brush/hat program.
      const host=visitor.parent;
      if(host instanceof THREE.Scene) renderer.compile(visitor,view,host);
      yield;
      for(const item of vivid) {
        const layers=view.layers.mask,previous=renderer.getRenderTarget();
        try {
          view.layers.set(2);
          renderer.setRenderTarget(null);
          renderer.compile(item,view,unlit);
          renderer.setRenderTarget(target);
          renderer.compile(item,view,unlit);
        } finally {
          view.layers.mask=layers;
          renderer.setRenderTarget(previous);
        }
        yield;
      }
      compile(triangle,camera,unlit);
      {
        const previous=renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(null);
          renderer.compile(triangle,camera,unlit);
        } finally { renderer.setRenderTarget(previous); }
      }
      yield;
      // Round-robin parallel link drain: reflect every completed program
      // within a tight per-frame budget and yield 'link' only when no
      // remaining pending program has finished linking yet.
      const pending=new Set((renderer.info.programs??[]).filter(p=>!existing.has(p) && p.usedTimes>0));
      let polls=0;
      while(pending.size && !gl.isContextLost()) {
        let readyAny=false;
        const sliceEnd=performance.now()+2.5;
        for(const program of pending) {
          if(program.usedTimes<=0) { pending.delete(program); continue; }
          if(parallel && polls<600 && !gl.getProgramParameter(program.program,parallel.COMPLETION_STATUS_KHR)) continue;
          pending.delete(program);
          program.getUniforms();
          readyAny=true;
          if(performance.now()>=sliceEnd) break;
        }
        if(!pending.size) break;
        if(readyAny) yield;
        else { polls++; yield 'link' as const; }
      }
    },
    prepareFilm(art:THREE.Texture) {
      if(paint) return;
      paint=new FilmPaint(art,material.uniforms);
      material.uniforms.uFlow.value=paint.map;
      renderer.initTexture(paint.map);
      renderer.compile(paint.strokes,camera);
      renderer.compile(paint.flight,camera);
    },
    flight(view:THREE.PerspectiveCamera,tip:THREE.Vector3,shot:FilmFrame) {
      paint?.follow(view,tip,shot.registration,material.uniforms.uGate.value);
    },
    finishFilm() {
      paint?.dispose();
      paint=undefined;
      material.uniforms.uFlow.value=null;
    },
    film(art:THREE.Texture,aspect:number,shot?:FilmFrame) {
      const u=material.uniforms, gate=paintingGate(aspect,shot?.mount);
      u.uCenter.value.set(.5,.5);
      u.uEcho.value.set(0,0,0,0);
      u.uMount.value=shot?.mount ?? 0;
      u.uPainting.value=art;
      u.uGate.value.set(gate.width,gate.height);
      u.uMelt.value=shot?.melt ?? 0;
      u.uFilmTime.value=shot?.time ?? 0;
    },
    // Keep the exact last exposure through the move into the museum. Once
    // settled only an illumination cue or layout change needs a redraw.
    hang(rect:THREE.Vector4,light:THREE.Vector4) {
      renderer.getDrawingBufferSize(size);
      const u=material.uniforms;
      u.uMelt.value=u.uMount.value=1;
      u.uCenter.value.set(rect.x,rect.y);
      u.uEcho.value.copy(light);
      u.uGate.value.set(rect.z,rect.w);
      renderer.render(triangle,camera);
    },
    render(scene: THREE.Scene,view: THREE.Camera) {
      const previous=renderer.getRenderTarget();
      if (previous) size.set(previous.width,previous.height);
      else renderer.getDrawingBufferSize(size);
      material.uniforms.uFXAA.value=!isSmooth(renderer);
      // During the flat hold the depth target is only a dormant sampler.
      // Resize it together with its depth attachment on the next scene draw.
      if(material.uniforms.uMelt.value<1 && (target.width!==size.x || target.height!==size.y)) {
        target.setSize(size.x,size.y);
        bloom?.setSize(size.x,size.y);
      }
      const radius=THREE.MathUtils.clamp(Math.min(size.x,size.y)*.0038,1.55,4.2);
      material.uniforms.uTap.value.set(radius/size.x,radius/size.y);
      if(material.uniforms.uMelt.value<1) {
        moon?.follow(view);
        renderer.setRenderTarget(target);
        try {
          if (!renderer.autoClear) renderer.clear();
          renderer.render(scene,view);
          material.uniforms.uUnproject.value.multiplyMatrices(view.matrixWorld,view.projectionMatrixInverse);
          material.uniforms.uDepth.value=target.depthTexture;
          const e=view.projectionMatrix.elements;
          material.uniforms.uFilmLens.value.set(e[10],e[14]);
          if(bloom) {
            air.render(renderer,view,target);
            if(!isSmooth(renderer)) bloom.render(renderer,target,target,0,false);
          }
        } finally {
          renderer.setRenderTarget(previous);
        }
      }
      renderer.render(triangle,camera);
      if(paint && material.uniforms.uFilmTime.value>=12.5 && material.uniforms.uMelt.value<1) {
        const clear=renderer.autoClear;
        renderer.autoClear=false;
        try {
          if(material.uniforms.uMelt.value>0) renderer.render(paint.strokes,camera);
          if(material.uniforms.uFilmTime.value<19.5) renderer.render(paint.flight,camera);
        } finally { renderer.autoClear=clear; }
      }
      // The guide and the three wet oils bypass the sickness grade and LUT.
      // Keep the exact camera and dimensions, also inside the gallery portal.
      if(material.uniforms.uMelt.value===0 && vivid.some(item=>item.visible)) {
        const layers=view.layers.mask,clear=renderer.autoClear;
        try {
          view.layers.set(2);
          renderer.autoClear=false;
          for(const item of vivid) if(item.visible) renderer.render(item,view);
        } finally {
          view.layers.mask=layers;
          renderer.autoClear=clear;
        }
      }
    },
    sleep() {
      target.setSize(1,1);
      bloom?.setSize(1,1);
      air.sleep();
    },
    dispose() {
      if(disposed) return;
      disposed=true;
      for(const object of vivid) object.traverse(child=>{
        if(child instanceof THREE.Mesh || child instanceof THREE.Points) child.material.uniforms.uLandscape.value=null;
      });
      moon?.dispose();
      this.finishFilm();
      air.dispose();
      bloom?.materialHighPassFilter.dispose();
      bloom?.dispose();
      geometry.dispose();
      material.dispose();
      lut.dispose();
      linen.dispose();
      disposeSceneTarget(target);
    },
  };
}
