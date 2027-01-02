import * as T from 'three';
import type { MonetWorld } from '../world/MonetWorld';
import { weathering } from './Seasons';
import { gardenLife,gardenGrowth } from '../world/GardenWake';

// Local pigment fields. Keep the buffers owned by the garden even if the
// visitor changes paintings halfway through baking a crown.
export function pigment(size:number,tile=false) {
  const map=new T.DataTexture(new Uint8Array(size*size*4),size,size);
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.generateMipmaps=true;
  if(tile) map.wrapS=map.wrapT=T.RepeatWrapping;
  return map;
}

export function* grindPigments({grain}:MonetWorld['light']) {
  let seed=7489;
  const noise=grain.value.image.data as Uint8Array;
  for(let i=0;i<noise.length;i++) {
    noise[i]=(seed=Math.imul(seed,1664525)+1013904223>>>0)>>>24;
    if((i&16383)===16383) yield;
  }
  grain.value.needsUpdate=true;
}

// The same travelling crest drives the reflection and every member of
// a floating rosette, including its bead of dew. Pigment vitality is a
// separate, longer-lived field and must never generate a physical wave.
const crests=`
  uniform vec4 ripples[8];
  float swell(vec2 p,float now){
    float height=0.;
    for(int i=0;i<8;i++){
      vec4 hit=ripples[i];
      float t=now-hit.z;
      if(t<0. || t>1.55) continue;
      vec2 delta=p-hit.xy;
      float d=dot(delta,delta);
      if(d>18.) continue;
      float crest=sqrt(d)-(.06+t*(1.03+.72*hit.w));
      float envelope=max(0.,1.-abs(crest)*2.1);
      height+=hit.w*cos(15.*crest)*envelope*envelope*(1.-smoothstep(.18,1.55,t));
    }
    return clamp(height,-1.,1.);
  }`;
export type Finish='contact'|'wood'|'stone'|'reed'|'petal'|'pad'|'pollen'|'vine'|'dew'|'iris'|'rose'|'bamboo'|'dab'|'cluster'|'stem'|'calyx';
export function gardenPaint(garden:MonetWorld,mode:Finish) {
  const floating=mode==='contact'||mode==='calyx'||mode==='pad'||mode==='petal'||mode==='pollen'||mode==='dew';
  const border=mode==='iris'||mode==='rose';
  const rooted=border||mode==='stem'||mode==='cluster';
  const flower=mode==='petal'||mode==='pollen'||border;
  const rootXZ=rooted?'axis.xz':mode==='dew'?'rootXZ':flower?'pivot.xz':'base.xz';
  const inert=mode==='wood'||mode==='stone'||mode==='dab';
  const dipSlots=mode==='pad'||mode==='dew' ? garden.light.frogDip.value.length : 0;
  return new T.ShaderMaterial({
    name:mode,uniforms:garden.light,side:T.DoubleSide,
    transparent:mode==='contact',depthWrite:mode!=='contact',forceSinglePass:true,
    vertexShader:`
      uniform float clock,registration,keepsake;
      ${gardenLife}
      ${gardenGrowth}
      ${rooted?'attribute vec4 axis;':''}
      uniform vec4 visitor,dragWake,pane;
      ${floating ? crests : ''}
      ${mode==='dew' ? 'attribute vec2 rootXZ;' : ''}
      ${dipSlots ? `uniform vec3 frogDip[${dipSlots}];` : ''}
      ${mode==='pad' ? 'attribute float blossom; uniform vec4 dewDance[7];' : ''}
      ${mode==='bamboo' ? 'attribute float rootY;' : ''}
      ${flower ? 'attribute vec2 bloom; attribute vec3 pivot;' : ''}
      varying vec3 dye,local,world;
      varying vec2 coord;
      varying float gloss;
      ${mode==='wood'?'varying float paneGlass;':''}
      void main(){
        vec3 base=instanceMatrix[3].xyz;
        vec3 v=position;
        coord=uv;
        float sap=${inert?'cure':`growth(${rootXZ})`};
        float dry=1.-sap;
        float wind=sin(clock*1.24+base.x*.82+base.z*.43)*(.035+.965*sap);
        float light=1.;
        gloss=0.;
        ${flower ? `
        float age=bloom.x;
        ${mode==='petal'||mode==='pollen'?`
        if(keepsake>0.) age=mix(age,.62+.38*smoothstep(3.2,5.53,keepsake+.084*pivot.x-.146*pivot.z),smoothstep(0.,.72,keepsake));`:''}
        float opening=smoothstep(.134*bloom.y,.58+.134*bloom.y,age);
        ${mode==='pollen' ? `
        v*=smoothstep(.43,.91,age);
        light=.8+.66*opening;
        ` : `
        // Curl the tip over the axis of the bud, retaining the basal hinge.
        // The delay increases from the outer sepals to the innermost whorl.
        float u=position.z;
        float style=.5+.5*sin(base.x*12.+base.z*31.);
        vec3 closed=vec3(position.x*.46,u*(.72+.09*style),
          (.184+.031*style)*sin(3.14159*u)+.039*u*u+.021*(3.-bloom.y));
        vec3 opened=position;
        opened.y+=u*u*(.038*sin(clock*2.2+base.x*3.+base.z)+.177*bloom.y);
        opened.z*=1.+.12*sin(opening*3.14159);
        ${mode==='rose'?'opened.y+=.174*sin(u*3.14159)+.117*sin(6.*position.x)*u;':''}
        ${mode==='iris'?`
        // Iris standards stand tall above the flaring, recurved falls.
        float fall=1.-step(.5,bloom.y);
        opened.y+=mix(.48*u+.17*sin(3.14*u),.37*u-.86*u*u*u,fall);
        opened.x*=.78+.52*style;
        opened.z*=mix(.54,1.15,fall);
        ` : ''}
        v=mix(closed,opened,opening);
        light=(.78+.44*opening)*(.59+.54*uv.y);
        `}
        ` : ''}
        ${mode==='contact'?`
        v.xz*=vec2(1.-.44*dry,1.-.55*dry);
        `:''}
        ${mode==='pad'?`
        if(keepsake>=0.) {
          float front=keepsake-4.26+.11*base.x-.158*base.z;
          light*=mix(1.,.93+.13*smoothstep(-.85,.85,front)+.41*exp(-2.8*front*front),smoothstep(0.,.72,keepsake));
        }
        for(int j=0;j<7;j++){
          vec4 hit=dewDance[j];
          float kick=hit.w*(1.-step(.001,distance(base.xz,hit.xy)))*exp(-4.*abs(hit.z));
          v.y+=kick*.18*sin(21.*hit.z+v.x*2.);
          light+=1.62*kick;
        }
        // Asymmetric curl, folded around the main rib. Both laminae have
        // the same radius function, including at the LOD transition.
        float r=length(v.xz);
        float curl=smoothstep(.33,1.02,r)*dry;
        float crimp=.58+.26*sin(6.283*uv.x*5.+base.x)+.16*cos(uv.x*56.55);
        v.xz*=vec2(1.-.21*dry-.23*curl,1.-.33*dry-.22*curl);
        float twist=.56+.24*sin(base.x*3.21+base.z*2.37);
        v.y+=curl*twist*(.31*crimp+.18*abs(v.z))-.059*dry*r;
        light*=1.-.38*dry;
        light*=1.-blossom*(.26+.48*sap)*(1.-smoothstep(.36,1.09,r));`:''}
        ${mode==='dew'?'v*=smoothstep(.64,.98,sap);':''}
        ${mode==='vine'?`
        float spill=smoothstep(.04,.91,sap);
        float seed=fract(dot(base,vec3(12.61,6.76,8.41)));
        v*=mix(.084+.4*seed,1.,spill);
        v.y-=dry*.74*max(v.z,0.);
        v.x*=.57+.43*spill;`:''}
        ${mode==='reed'?`
        float t=uv.y;
        v.x*=1.-.49*dry*t;
        v.z+=dry*t*t*(.97-.22*t);
        v.y*=1.-.89*dry*smoothstep(.06,1.,t);
        `:''}
        ${mode==='bamboo'?`
        if(length(instanceMatrix[2].xyz)>.19) {
          v.xz*=.31+.69*sap;
          v.y-=dry*.88*v.z;
        }`:''}
        ${mode==='dab' ? 'v*=registration;' : ''}
        ${mode==='cluster' ? `
        float unfurl=smoothstep(.03,.79,sap);
        v.xz*=.37+.63*unfurl;
        v.y+=.46*length(position.xz)*(1.-unfurl);` : ''}
        vec3 p=(instanceMatrix*vec4(v,1.)).xyz;
        ${mode==='petal'||mode==='pollen' ? `
        // As the camera withdraws, condense the flowers into the shorter
        // scumbled touches of the painting, pivoting with their stamens.
        vec3 head=p-pivot;
        float nod=1.-smoothstep(.02,.64,age);
        // Tilt the closed water lily as a single bud. Keep its throat
        // above the water, even in the trough of a footfall ripple.
        head.xz*=1.-.28*nod;
        float azimuth=dot(pivot.xz,vec2(1.37,3.21));
        head.xz+=vec2(cos(azimuth),sin(azimuth))*nod*head.y*.53;
        head.y*=1.-(.48+.11*cos(azimuth))*nod;
        p=pivot+head*(1.-registration*.82);
        light*=1.-.22*registration;
        ` : ''}
        ${mode==='dab' ? 'light=1.17;' : ''}
        vec3 scale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec3 N=normalize(mat3(instanceMatrix)*(normal/(scale*scale)));
        ${mode==='pollen' ? 'p.y-=.108*(1.-smoothstep(.33,.76,age));' : ''}
        ${mode==='reed'||rooted||mode==='vine'||mode==='bamboo'||floating ? `
        vec2 root=${rootXZ};
        vec2 away=root-visitor.xz;
        vec2 late=root-dragWake.xy;
        float contact=visitor.w*(1.-smoothstep(.23,1.55,dot(away,away)));
        float follow=visitor.w*(1.-smoothstep(.16,2.44,dot(late,late)));
        vec2 brush=contact*away*inversesqrt(.06+dot(away,away))+.48*follow*dragWake.zw;
        ` : ''}
        ${mode==='bamboo' ? `
        float height=max(0.,p.y-rootY);
        float flex=smoothstep(0.,1.18,height);
        float reach=1.-smoothstep(.95,2.24,abs(rootY-visitor.y));
        vec2 bow=away*inversesqrt(.005+dot(away,away))*contact+.24*follow*dragWake.zw;
        p.xz+=(.026+.018*dry)*height*height*vec2(sin(base.x*4.),cos(base.z*8.));
        p.y-=.096*height*flex*dry;
        p.xz+=flex*(.061*wind*vec2(1.,.36)+reach*.54*bow);
        p.y-=.052*flex*dot(bow,bow)*reach;
        light=.81+.23*uv.y+.14*contact;
        ` : ''}
        ${mode==='reed' ? `
        float bend=uv.y*uv.y*(1.-smoothstep(.9,1.72,abs(p.y-visitor.y-.69)));
        p.y=max(base.y+.06*uv.y*scale.y,p.y);
        p.xz+=brush*bend*.43*min(1.,scale.y*1.6);
        p.y-=min(.092*dot(brush,brush)*bend,.56*(p.y-base.y));
        p.x+=.108*wind*uv.y*uv.y;light=.52+.64*uv.y+.14*contact;
        ` : ''}
        ${rooted?`
        float along=clamp((p.y-axis.y)/max(.01,axis.w),0.,1.);
        ${mode==='stem'?'':'along=1.;'}
        float turn=dot(axis.xz,vec2(2.31,3.47));
        vec2 side=vec2(cos(turn),sin(turn));
        float knee=along*along;
        float droop=dry*knee;
        // A hooked stem, with the corolla rotating around its attachment.
        ${mode==='stem'?'':`
        vec3 head=p-axis.xyz-vec3(0.,axis.w,0.);
        float theta=1.92*dry;
        float horiz=dot(side,head.xz),up=head.y;
        p.xz+=side*((cos(theta)-1.)*horiz+sin(theta)*up);
        p.y+=(cos(theta)-1.)*up-sin(theta)*horiz;`}
        float nodWind=sin(clock*1.24+axis.x*.82+axis.z*.43)*(.035+.965*sap);
        p.xz+=axis.w*side*(.58*droop+.083*knee*nodWind);
        p.y-=axis.w*droop*(.23+.37*along);
        p.xz+=.23*knee*brush;
        `:''}
        ${mode==='vine' ? `
        float flex=smoothstep(-.03,.68,p.y-visitor.y)*(1.-smoothstep(1.55,2.6,p.y-visitor.y));
        p.xz+=.31*flex*brush;
        p.y-=.063*flex*dot(brush,brush);
        ` : ''}
        ${mode==='vine' ? 'light=.64+.56*sap;p.x+=.012*wind;' : ''}
        ${floating ? `
        float press=1.-smoothstep(.09,1.12,abs(visitor.y));
        float ripple=swell(root,clock);
        vec2 offset=p.xz-root;
        float tilt=clamp(dot(brush,offset)*(.057*press),-.021,.021);
        float rocking=(.009*sin(root.x*2.+clock*1.7+root.y)+.004*sin(root.y*4.1-.87*clock))*(.16+.84*sap);
        p.xz+=brush*(.163*press);
        p.y+=(rocking+tilt+.015*ripple-.009*contact*press)*(1.-registration);
        N.xz-=brush*.057*press;
        ${mode==='dew'?'p.xz-=.028*brush*press;light+=1.2*abs(ripple);':''}
        ${mode==='contact'?`
          p.y=.002;
          coord=position.xz;
          gloss=sap;
          light=1.-smoothstep(15.,27.,distance(cameraPosition,p));
        `:`
          p.y-=.022*(1.-registration);
          ${dipSlots ? `
          // Match both leaf surfaces and their dew bead before the waterline clamp.
          for(int i=0;i<${dipSlots};i++) {
            vec3 hit=frogDip[i];
            vec2 delta=root-hit.xy;
            if(dot(delta,delta)<.000001) p.y+=hit.z;
          }` : ''}
          ${mode==='pad'?'p.y=max(.006,p.y);light+=.14*abs(ripple);':''}
        `}
        ` : ''}
        vec3 sunDir=normalize(vec3(.67,.84,.28));
        float sun=dot(N,sunDir);
        ${mode==='petal'||border||mode==='vine'||mode==='reed'||mode==='pad'?`
        // Petal patches and the radial pad fan have inward winding on top.
        // Keep the sunlit side stable while orbiting the flower. Only
        // the transmitted component varies with the viewing direction.
        vec3 view=normalize(cameraPosition-p);
        N=-N;
        sun=dot(N,sunDir);
        float scatter=pow(max(0.,dot(-view,sunDir)),3.);
        float translucency=(.24+.76*scatter)*smoothstep(-.07,.85,-sun);
        float wrap=smoothstep(-.62,.96,sun);
        light*=.586+.456*wrap+.21*translucency;
        `:''}
        float shade=.92+.14*sin(p.x*2.2+sin(p.z*2.))+.095*sin(p.z*4.+p.y*3.);
        dye=instanceColor*light*shade*(.86+.24*sun);
        ${mode==='petal'||border||mode==='vine'||mode==='reed'||mode==='pad'?`
        dye*=mix(vec3(.69,.72,1.06),vec3(1.08,1.02,.94),wrap);
        dye+=vec3(.41,.154,.057)*translucency*uv.y*sap;
        `:''}
        ${inert||mode==='dew'?'':`
        float luma=dot(dye,vec3(.26,.61,.13));
        dye=mix(vec3(.039,.022,.012)+luma*vec3(.69,.403,.208),dye,sap);`}
        ${mode==='wood' ? `
        paneGlass=abs(scale.x-1.12)<.01 && abs(scale.y-1.78)<.01 ? 1. : 0.;
        if(abs(base.z-pane.z)<.012 && paneGlass>.5){
          float age=clock-pane.w-.128*abs(base.x-pane.x);
          float halo=smoothstep(0.,.26,age)*(1.-smoothstep(.33,2.63,age));
          halo*=1.-smoothstep(0.,8.,length(base.xy-pane.xy));
          dye+=halo*mix(vec3(.51,.19,.08),vec3(1.22,.82,.34),uv.y);
        }
        ` : ''}
        ${mode==='wood'||mode==='pad'||mode==='dew' ? `
        vec3 eye=normalize(cameraPosition-p);
        gloss=pow(max(0.,dot(N,normalize(eye+sunDir))),12.)+.31*pow(max(0.,1.-abs(dot(eye,N))),3.);
        ` : ''}
        ${mode==='pad'?'gloss*=sap;':''}
        ${mode==='contact'?'dye=vec3(light);':''}
        local=position*scale;
        ${mode==='wood' ? `
        if(scale.y>max(scale.x,scale.z)) local=local.yxz;
        else if(scale.z>scale.x) local=local.zyx;
        ` : ''}
        world=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D grain,oil,cedar,mineral;
      ${mode==='pad'?'uniform float keepsake;':''}
      ${mode==='wood'?gardenLife+weathering:'uniform float cure;'}
      varying vec3 dye,local,world;
      varying vec2 coord;
      varying float gloss;
      ${mode==='wood'?'varying float paneGlass;':''}
      void main(){
        vec3 rgb=dye;
        ${mode==='reed'||mode==='bamboo' ? `
        // Fade the strokes closest to the lens first, instead of taking
        // the whole curtain out of the shot when a single leaf passes.
        float range=length(world-cameraPosition);
        if(range<1.52 && smoothstep(.5,1.52,range)<texture2D(grain,world.xy*.38+world.z*.2).r) discard;
        ` : ''}
        ${mode==='contact'?`
        float a=atan(-coord.y,coord.x+.0001);
        float radius=length(coord)/((1.+.029*sin(5.*a)+.017*cos(9.*a))*(1.-.114*cos(a)));
        float near=1.-smoothstep(.83,1.28,radius);
        float slit=smoothstep(.02,.18,abs(a));
        float rim=1.-smoothstep(.008,.045+fwidth(radius),abs(radius-1.058));
        float sun=smoothstep(.12,.93,dot(coord,vec2(.56,-.78)));
        float gleam=rim*slit*sun*gloss*(.53+.46*cos(15.*a));
        rgb=mix(vec3(.003,.021,.034),vec3(.61,.86,.81),gleam);
        float alpha=dye.x*clamp(.69*near*(.61+.39*slit)+.41*gleam,0.,.86);
        ` : mode==='wood' ? `
        // Run fibres along the longest board axis, including upright posts.
        vec2 g=coord;
        vec2 q=vec2(local.x,local.y+local.z)+.023*world.xz;
        q.y+=.009*sin(8.*q.x+world.z)+.003*sin(23.*q.x);
        vec3 woodValue=texture2D(cedar,q*vec2(.51,1.37)).rgb;
        vec2 edge=min(g,1.-g);
        float lip=1.-smoothstep(.006,.043,min(edge.x,edge.y));
        vec3 patina=texture2D(grain,world.xy*vec2(.022,.084)+world.z*.018).rgb;
        rgb*=.61+.46*woodValue.r+.16*woodValue.b+.22*patina.g-.19*lip;
        rgb+=vec3(.16,.2,.16)*gloss*(.28+woodValue.g)+vec3(.05,.056,.039)*smoothstep(.76,.97,woodValue.b);
        rgb+=vec3(.067,.053,.018)*smoothstep(.64,.96,patina.r)*woodValue.r;
        rgb+=vec3(.016,.041,.073)*smoothstep(.63,.91,patina.b);
        if(paneGlass<.5) rgb=weatherWood(rgb,q,life(world.xz),woodValue.b);
        if(paneGlass>.5){
          vec3 ray=reflect(normalize(world-cameraPosition),vec3(0.,0.,1.));
          vec3 trees=texture2D(oil,ray.xy*.48+world.xy*.033).rgb;
          float sky=smoothstep(-.34,.41,ray.y+.48*trees.r-.18);
          rgb+=mix(vec3(.006,.035,.026),vec3(.17,.206,.24),sky)*(.37+.99*trees.g);
        }
        ` : mode==='stone' ? `
        vec2 q=world.xz+world.y*vec2(.31,.87);
        vec4 moss=texture2D(mineral,q*.76);
        vec3 lichen=texture2D(oil,q*.21).rgb;
        rgb*=.33+.98*moss.b+.43*lichen.r+.45*(moss.r-.5);
        float fringe=smoothstep(.5,.79,lichen.g*.57+.52*moss.b+.61*local.y);
        rgb=mix(rgb,vec3(.128,.215,.047)*(.31+1.2*moss.b),.79*fringe);
        ` : mode==='pad' ? `
        float r=clamp(coord.y*1.46,0.,1.);
        float a=coord.x*6.079+.102;
        float lane=13.*a+1.41*r*r;
        float fan=cos(lane);
        float detail=1.-smoothstep(.32,2.61,fwidth(lane));
        float vein=smoothstep(.916,.998,fan)*(1.-smoothstep(.62,.99,r))*detail;
        float crossrib=smoothstep(.965,.997,cos(66.*r-3.2*abs(sin(lane*.5))))*smoothstep(.23,.62,r);
        vec3 dab=texture2D(oil,world.xz*1.28).rgb;
        float rim=smoothstep(.79,.97,coord.y);
        float recess=1.-smoothstep(.41,.99,r);
        float fold=.5+.5*cos(6.*a+1.4*r);
        rgb*=.42+.39*r+.42*dab.g+.32*vein+.1*crossrib*detail+.21*fold;
        rgb*=mix(vec3(1.),vec3(.41,.59,.82),recess);
        rgb+=vec3(.072,.076,.017)*rim*(.22+.78*fold)+vec3(.15,.24,.26)*gloss*dab.b;
        rgb+=vec3(.036,.058,.018)*vein;
        if(keepsake>=0.) {
          float front=keepsake-4.26+.11*world.x-.158*world.z+.29*(dab.g-.5);
          rgb+=smoothstep(0.,.72,keepsake)*vec3(.36,.22,.068)*exp(-2.8*front*front)*(.19+gloss+.53*dab.b);
        }
        ` : mode==='dew' ? 'rgb+=vec3(.65,.69,.62)*gloss;' : `
        float stroke=sin(25.*coord.x+.74*sin(5.*coord.y));
        float ridge=1.-smoothstep(.028,.125,fwidth(coord.x));
        float rake=sin(12.*coord.x+1.8*sin(5.*coord.y));
        rgb*=.95+ridge*(.115*stroke+.061*sin(51.*coord.x)+.167*rake);
        rgb+=dye.gbr*vec3(.092,.047,.117)*ridge*smoothstep(.37,.96,rake);
        ${mode==='vine' || mode==='reed' || mode==='bamboo'?`
        vec3 brush=texture2D(oil,world.xy*.75+world.z*.26).rgb;
        rgb*=.48+.81*brush.g+.49*abs(coord.x-.5);
        rgb+=vec3(.046,.056,.011)*(1.-smoothstep(.015,.07,abs(coord.x-.5)));
        `:''}
        ${mode==='petal'||border ? `
        float u=coord.y;
        float rib=coord.x-.5;
        float vein=cos(88.*rib+1.4*sin(5.*u)+.7*sin(51.*rib));
        float throat=1.-smoothstep(.0,.68,u);
        float turn=smoothstep(.24,.51,abs(rib));
        float silk=texture2D(oil,coord*vec2(.32,.093)+local.xz*.27).g;
        rgb*=.79+.19*silk+.126*smoothstep(.0,.72,u)+.047*vein+.24*abs(rib);
        rgb*=mix(vec3(1.),vec3(.68,.43,.76),throat);
        rgb+=vec3(.076,.049,.082)*turn*(.32+.68*u);
        rgb=mix(rgb,vec3(1.,.912,.792),.159*smoothstep(.62,1.,u));
        rgb+=vec3(.096,.069,.042)*pow(abs(2.*rib),6.)*sin(u*3.14159);
        rgb+=vec3(.078,.024,.011)*throat;
        ` : ''}
        `}
        gl_FragColor=vec4(rgb,${mode==='contact'?'alpha':'1.'});
        #include <colorspace_fragment>
      }`,
  });
}

export const pondSurface=`
  uniform sampler2D reflection,grain,oil,basin;
  ${crests}
  uniform float clock,registration,keepsake;
  ${gardenLife}
  varying vec4 clip;
  varying vec3 w;
  void main(){
    vec2 p=w.xz;
    float wet=life(p);
    vec2 uv=vec2(.5)+.5*clip.xy/clip.w*vec2(1.,-1.);
    float t=clock;
    float flow=.035+.965*wet;
    // Low frequency currents turn two independent layers of broken colour.
    vec3 current=texture2D(grain,p*.005+vec2(.00019*t,-.00014*t)).rgb-.5;
    vec2 q=p+current.rg*.38;
    q.y+=flow*(.038*sin(4.7*p.x+1.35*t+current.b*3.)+.025*sin(7.*p.y-t));
    vec3 wash=texture2D(grain,q*vec2(.018,.062)+vec2(.002,-.003)*t).rgb;
    vec3 tip=texture2D(grain,(q+.063*wash.rg)*vec2(.046,.192)+vec2(-.003,.007)*t).rgb;
    float wave=sin(19.*q.y+4.*wash.b+1.5*t)+.47*sin(38.*q.y+2.*q.x-t+3.*tip.r);
    float ring=swell(p,clock);
    vec2 slope=(vec2(.006,.012)*wave+.019*(wash.rg-.5)+.012*(tip.rg-.5))*flow;
    slope.y+=.024*ring;
    vec2 mirror=clamp(uv+slope,.002,.998);
    vec3 grove=texture2D(reflection,mirror).rgb;
    grove=mix(grove,texture2D(reflection,clamp(mirror+.007*(tip.gb-.5),.002,.998)).rgb,.34);
    // Match the irregular spacing in GardenLandscape, including the
    // outer arms of the river. The optical path grows at grazing angles.
    vec2 u=abs(p);
    vec2 grid=min(u,23.25)/.375+clamp(u-23.25,0.,97.)+.5*max(u-120.25,0.);
    vec2 bedUV=.5+sign(p)*grid/vec2(textureSize(basin,0));
    float depth=texture2D(basin,bedUV).r;
    vec3 normal=normalize(vec3(-slope.x*4.7,1.,-slope.y*4.7));
    vec3 view=normalize(cameraPosition-w);
    float cosine=clamp(abs(dot(normal,view)),0.,1.);
    float fresnel=.025+.975*pow(1.-cosine,4.);
    float path=1.-exp(-2.08*depth/(.57+.46*cosine));
    float patchLight=smoothstep(.18,.92,wash.g+.46*current.b);
    vec3 shallow=mix(vec3(.065,.161,.112),vec3(.266,.375,.172),patchLight);
    vec3 deep=mix(vec3(.011,.054,.108),vec3(.063,.227,.221),patchLight);
    vec3 pond=mix(shallow,deep,path);
    vec3 rgb=mix(pond,grove*vec3(.75,.92,1.09),.26+.52*fresnel);
    // Broad periwinkle sky streaks and dashes of celadon on reflected leaves.
    vec3 broken=texture2D(oil,q*vec2(.105,.51)+wash.gb*.023).rgb;
    vec3 scumble=texture2D(oil,q*vec2(.43,1.25)+.041*tip.gb).rgb;
    float sky=smoothstep(.42,.78,broken.b+.32*wash.b);
    rgb=mix(rgb,vec3(.228,.347,.64),sky*(.19+.35*fresnel));
    rgb+=vec3(.27,.38,.19)*smoothstep(.67,.97,broken.g+.17*tip.r);
    float drag=smoothstep(.42,.89,tip.b+.21*wave);
    rgb=mix(rgb,mix(vec3(.39,.31,.51),vec3(.79,.45,.51),wash.b),
      drag*(.09+.26*smoothstep(.38,.84,wash.b)));
    // Short touches on the sunward lip of a wave, staggered and tapered.
    vec2 mark=(q+.026*(tip.rb-.5))*vec2(2.67,12.8);
    vec2 pixel=fwidth(mark);
    mark.x+=.63*sin(73.*floor(mark.y));
    vec2 brush=fract(mark)-.5;
    brush.y+=.22*brush.x*brush.x;
    float chip=1.-smoothstep(.018,.19,dot(brush*vec2(.91,1.86),brush*vec2(.91,1.86)));
    chip*=1.-smoothstep(.26,.85,max(pixel.x,pixel.y));
    chip*=smoothstep(.41,.79,tip.b+.25*wave);
    rgb+=mix(vec3(.133,.166,.284),vec3(.58,.411,.164),smoothstep(.37,.74,wash.r))*chip*wet;
    float glint=smoothstep(.89,1.4,wave)*smoothstep(.53,.92,tip.g+.32*current.r);
    float caustic=1.-smoothstep(.01,.12,abs(wash.r+.22*tip.b-.59));
    rgb+=vec3(1.,.814,.48)*wet*(.74*glint+.036*caustic+.34*max(0.,ring));
    float wake=wet*(1.-cure);
    float gold=smoothstep(.45,.83,broken.r+.24*wave);
    float skip=smoothstep(.28,.71,.54*wash.g+.56*scumble.r+.16*current.b);
    // Broken patches of reflected wisteria, peach and blue shadow.
    float lilac=smoothstep(.45,.77,scumble.b+.31*wash.b+.25*current.r);
    rgb=mix(rgb,vec3(.286,.192,.433),lilac*(.095+.38*drag)*wet);
    rgb*=.81+.37*scumble.g;
    rgb+=wake*mix(vec3(.013,.152,.096),vec3(.537,.28,.077),gold)*(.108+.74*drag*skip+abs(ring));
    float filament=smoothstep(.81,.95,tip.g+.31*wave)*smoothstep(.42,.76,broken.r);
    rgb+=vec3(.98,.702,.32)*wake*filament*skip;
    rgb+=vec3(.19,.24,.267)*wet*skip*max(0.,wave-.57)*fresnel;
    rgb=mix(vec3(.77,.87,1.)*dot(rgb,vec3(.24,.64,.12)),rgb,.92+.08*wet);
    rgb+=vec3(.1,.061,.092)*drag*patchLight;
    float under=(1.-smoothstep(.18,2.53,abs(p.y+.54)))*(1.-smoothstep(7.,10.,abs(p.x)));
    float foot=length(vec2(abs(p.x)-8.18,p.y));
    float shade=max(.46*under,.79*(1.-smoothstep(.54,2.37,foot)));
    // A mat of still silt breaks up reflections. Never multiply clock
    // by wetness: changing the field would fast-forward the wave phase.
    vec3 silt=texture2D(oil,p*vec2(.16,.36)+.08*current.rg).rgb;
    float film=smoothstep(.31,.67,silt.g+.39*current.b);
    vec3 still=mix(vec3(.038,.057,.072),vec3(.147,.143,.079),film);
    still+=vec3(.086,.072,.031)*smoothstep(.67,.78,silt.b+.16*film);
    still=mix(still,grove*vec3(.58,.64,.63),.18+.28*fresnel);
    rgb=mix(still*.83,rgb,.039+.961*wet);
    rgb*=1.-vec3(1.,.89,.67)*shade;
    rgb*=.49+.51*smoothstep(.0,.22,depth);
    float density=mix(.953,.31+.39*path+.21*fresnel+.072*abs(wave)+.21*glint,wet);
    if(keepsake>=0.){
      float front=keepsake-4.26+.11*p.x-.158*p.y;
      float pathLight=exp(-.43*pow(abs(p.x-1.3-.22*p.y+1.71*current.g),2.));
      float flare=pathLight*(.59+.29*sin(1.65*clock+q.y))+.81*exp(-1.67*front*front);
      float fleck=smoothstep(.48,.92,tip.r+.16*wave+.34*wash.g);
      rgb+=smoothstep(0.,.72,keepsake)*vec3(.89,.55,.16)*flare*(.13+fleck*fleck*1.61)*(1.-shade);
    }
    gl_FragColor=vec4(rgb,min(1.,density));
    #include <colorspace_fragment>
  }`;
