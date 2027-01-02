import { disposeSceneTarget,fxaa,supportsHDR } from './SceneResolve';
import { isSmooth } from '../graphicsQuality';
import * as T from 'three';
import { monetGate } from '../gameplay/MonetCG';
import type { FilmFrame } from '../gameplay/EndingCG';
import type { MonetWorld } from '../world/MonetWorld';
import { gardenLife } from '../world/GardenWake';

// Linear base pigments. The dry glaze also covers the sky and mist,
// so it is applied separately after all layers have been composited.
const winter=new T.Matrix3().set(
  .967,-.033,-.006,
  -.011,.962,-.005,
  -.009,-.027,.994,
);
const summer=new T.Matrix3().set(
  1.31,-.103,-.017,
  -.039,1.214,-.017,
  -.039,-.103,1.219,
);

// One linear landscape exposure, one half-resolution inverted view and one
// lens pass. The last pass stays alive for the museum and its DOM hotspots.
export class MonetPaint {
  readonly surface:T.WebGLRenderTarget;
  readonly mirror=new T.WebGLRenderTarget(1,1);
  private readonly vivid:T.Object3D[];
  private readonly reflection=new T.PerspectiveCamera();
  private readonly size=new T.Vector2();
  private readonly clearings=Array.from({length:9},()=>new T.Vector4());
  private readonly screen=new T.Camera();
  private readonly quad:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  constructor(private renderer:T.WebGLRenderer,private garden:MonetWorld,art:T.Texture,extraVivid:T.Object3D[]=[]) {
    this.surface=new T.WebGLRenderTarget(1,1,{
      type:supportsHDR(renderer) ? T.HalfFloatType : T.UnsignedByteType,
    });
    garden.reflection.value=this.mirror.texture;
    this.surface.depthTexture=new T.DepthTexture(1,1);
    this.vivid=[garden.pigments.ink.mesh,...garden.pigments.tubes,garden.lotus.flower,garden.waterLight.mesh,...extraVivid];
    for(const item of this.vivid) item.traverse(child=>{
      if(child instanceof T.Mesh || child instanceof T.Points) child.material.uniforms.uLandscape.value=this.surface.depthTexture;
    });
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{uFXAA:{value:true},clearings:{value:this.clearings},art:{value:art},live:{value:this.surface.texture},depthMap:{value:this.surface.depthTexture},
        winter:{value:winter},summer:{value:summer},
        inv:{value:new T.Matrix4()},center:{value:new T.Vector2(.5,.5)},gate:{value:new T.Vector2(1,1)},
        size:{value:this.size},mount:{value:0},melt:{value:0},...garden.light},
      depthTest:false,depthWrite:false,
      vertexShader:`
        varying vec2 st;
        void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`
        ${fxaa}
        uniform sampler2D art,live,grain,oil;
        uniform highp sampler2D depthMap;
        uniform vec4 clearings[9];
        // Closest approach of the depth-clipped viewing ray to a shaft
        // projected onto the pond along the morning sun. No ray march.
        float shaft(vec3 eye,vec3 endPoint,vec2 foot,float radius){
          vec2 slope=vec2(.73,.29);
          vec2 origin=eye.xz-eye.y*slope-foot;
          vec3 delta=endPoint-eye;
          vec2 dir=delta.xz-delta.y*slope;
          float u=clamp(-dot(origin,dir)/max(.001,dot(dir,dir)),0.,1.);
          vec2 off=origin+u*dir;
          float y=eye.y+delta.y*u;
          float width=radius*clamp(1.1-.054*y,.3,1.2);
          float falloff=dot(off,off)/(width*width);
          return exp(-2.3*falloff)*smoothstep(0.,2.6,length(delta)*u)*
            (1.-smoothstep(6.,13.,y))*smoothstep(-.44,.17,y);
        }
        // Finite bundles of sunlight. Project onto the plane normal to
        // the trunk axes and stop at the first visible surface. The narrow
        // slits share the broad shaft's closest approach calculation.
        float woodLight(vec3 point,float time) {
          vec3 delta=point-cameraPosition;
          vec2 slope=vec2(.73,.29);
          vec2 ray=delta.xz-delta.y*slope;
          float f=1./max(.001,dot(ray,ray));
          float dist=length(delta);
          float sum=0.;
          for(int i=0;i<9;i++){
            vec4 gap=clearings[i];
            if(gap.w<.002)continue;
            vec2 origin=cameraPosition.xz-gap.xy-(cameraPosition.y-gap.z)*slope;
            float t=clamp(-dot(origin,ray)*f,0.,1.);
            vec2 diff=origin+ray*t;
            float h=cameraPosition.y+delta.y*t-gap.z;
            float width=clamp(1.67-.087*h,.52,1.78);
            float r=dot(diff,diff)/(width*width);
            float band=dot(diff,vec2(.78,.62))/(.5+.5*width)+.09*sin(time*.53+gap.x);
            float mist=smoothstep(-.39,1.3,h)*(1.-smoothstep(5.,12.,h));
            float slits=.48+.48*exp(-32.*band*band)+.61*exp(-120.*(band-.68)*(band-.68));
            sum+=gap.w*exp(-.96*r)*slits*mist*smoothstep(1.1,4.,dist*t);
          }
          return sum;
        }
        uniform mat4 inv;
        uniform float mount,melt,clock,keepsake;
        uniform mat3 winter,summer;
        uniform vec4 visitor,guide;
        uniform vec2 gate,center,size;
        varying vec2 st;
        ${gardenLife}
        float hash(vec2 p) {
          vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        // Blue slate in the shadows, old linen where the light catches.
        // Compress the whites of dormant flowers and water without losing
        // the difference between successive strokes in the half-tones.
        vec3 dryGlaze(vec3 colour,float grainRelief) {
          float y=dot(colour,vec3(.24,.64,.12));
          vec3 paper=mix(vec3(.53,.694,.988),vec3(1.16,1.015,.829),smoothstep(.073,.66,y));
          float value=.74*y/(1.+.32*y);
          vec3 faded=paper*value+vec3(.011,.009,.015)+.104*(colour-y);
          return faded*(1.+.054*grainRelief);
        }
        // Signed distance in canvas heights, also valid for portrait letterboxing.
        float margin(vec2 uv) {
          vec2 d=(abs(uv-.5)-.5)*vec2(1200./968.,1.);
          return max(d.x,d.y);
        }
        vec3 velvet() {
          vec2 p=st-vec2(.38,.74);
          return vec3(.009,.019,.027)*(.56+.72*exp(-4.*dot(p,p)));
        }
        // A shadow occupies the reveal outside the canvas. Nothing from the
        // far edge of the plate is mirrored or dragged across the side panels.
        vec3 exhibition(vec2 uv) {
          vec2 d=(abs(uv-.5)-.5)*gate*size;
          float s=max(d.x,d.y);
          vec3 plate=texture2D(art,clamp(uv,0.,1.)).rgb;
          if(s<-.6) return plate;
          float space=.5*min(size.x*(1.-gate.x),size.y*(1.-gate.y));
          float rim=max(.01,min(min(size.x,size.y)*.019,space-.7));
          float r=s/rim;
          vec3 wall=velvet()*(1.-.78*exp(-.52*abs(r-1.)));
          float edge=smoothstep(-.6,.6,s);
          if(r>1.08 || mount==0.) return mix(plate,wall,edge);
          // Mitred, stepped ogee with a beaded sight edge. The travelling
          // specular highlight vanishes before the still museum exposure.
          float side=d.x>d.y ? sign(uv.x-.5)*.53 : sign(uv.y-.5);
          float along=d.x>d.y ? st.y*size.y : st.x*size.x;
          float bead=cos(14.*along/rim);
          float face=.32+.21*side+.19*sin(16.*r-.72);
          face+=.12*bead*exp(-120.*(r-.22)*(r-.22));
          face+=.77*exp(-610.*(r-.09)*(r-.09))+.62*exp(-270.*(r-.74)*(r-.74));
          face+=.38*exp(-650.*(r-.92)*(r-.92));
          float line=uv.x-.42*uv.y+1.-2.47*mount;
          float flash=exp(-27.*line*line);
          float leaf=.89+.054*sin(uv.x*14.+uv.y*11.)+.18*hash(gl_FragCoord.xy);
          vec3 gold=vec3(1.,.565,.162)*max(.04,face)*leaf+face*face*vec3(.24,.25,.16);
          gold+=vec3(1.,.77,.37)*flash*(.21+face);
          vec3 trim=mix(gold,wall,smoothstep(-.52,.52,s-rim));
          return mix(plate,mix(wall,trim,mount),edge);
        }
        // Fetch the current exposure at the centre of each daub. The live
        // target is linear and has no mip chain. A wide, sparse footprint
        // quiets ripples and fine railings under the first coat.
        vec3 gardenInk(vec2 uv,vec2 reach) {
          vec2 q=center+(uv-.5)*gate;
          vec2 d=reach*gate/vec2(1200.,968.);
          vec3 c=textureLod(live,q,0.).rgb*.4;
          c+=.15*(textureLod(live,q+d,0.).rgb+textureLod(live,q-d,0.).rgb+
                  textureLod(live,q+vec2(d.x,-d.y),0.).rgb+textureLod(live,q-vec2(d.x,-d.y),0.).rgb);
          // Broken lilac shadows and a warm veil of morning light.
          c=c*(1.21+.21*c)/(1.+.47*c);
          return c*vec3(.89,.92,.81)+vec3(.061,.062,.048);
        }
        // Each elliptical daub has a dark load of colour at its heel, a
        // raised illuminated lip and streaks of separate bristle filaments.
        // Sample in plate pixels so a phone and a wide display see the same
        // marks and the same order. The underpainting is never UV-warped.
        vec3 stroke(vec3 base,vec2 p,vec2 span,float vertical,float age,float seed,float source) {
          vec2 q=mix(p,p.yx,vertical);
          q.x+=2.4*sin(q.y*.056+q.x*.013+seed);
          vec2 lattice=q/span+seed;
          lattice.x+=hash(vec2(floor(lattice.y),seed));
          vec2 id=floor(lattice);
          float rnd=hash(id),varnish=hash(id+21.);
          vec2 f=fract(lattice)-.5;
          vec2 axis=f;
          axis.y+=f.x*(rnd-.5)*.82+.016*sin(f.x*13.+varnish*31.);
          float ridge=sin(64.*axis.y+varnish*7.+sin(22.*axis.y+axis.x*4.));
          float d=length(axis*vec2(1.97,2.36))+.051*ridge;
          float t=age-.124*rnd-.029*axis.x-.053*d;
          float mask=(1.-smoothstep(.77,1.06,d))*smoothstep(-.026,.023,t);
          vec2 centre=p-mix(f*span,(f*span).yx,vertical);
          vec2 at=centre/vec2(1200.,968.);
          vec3 colour=textureLod(art,clamp(at,0.,1.),1.27).rgb;
          if(source<1.) colour=mix(gardenInk(at,mix(span,span.yx,vertical)*.23),colour,source);
          float lip=exp(-122.*(d-.73)*(d-.73));
          float light=.35+.65*smoothstep(-.1,.32,axis.y-.32*axis.x);
          colour*=.81+.41*varnish+.081*ridge-.24*lip;
          colour+=vec3(1.,.86,.56)*light*(.26*lip+.041*max(0.,ridge));
          return mix(base,colour,mask);
        }
        vec3 deposit(vec3 rgb,vec2 uv) {
          float over=margin(uv);
          vec2 p=uv*vec2(1200.,968.);
          vec3 pigment=texture2D(oil,uv*1.86).rgb;
          // One continuous stroke lattice. Break up the join well inside
          // the canvas, never stretching its last texel into the wings.
          float seam=over+.046*(pigment.g-.5)+.012*sin(uv.x*25.+uv.y*32.);
          float source=1.-smoothstep(-.144,-.008,seam);
          vec2 scan=clamp(uv,0.,1.);
          vec3 plate=texture2D(art,scan).rgb;
          vec3 bed=textureLod(art,scan,3.25).rgb;
          if(source<1.) bed=mix(gardenInk(uv,vec2(7.,4.)),bed,source);
          // Water pools first at two flower beds and a distant glint.
          // Sweep along the parabola of the bridge, then comb the willow.
          float water=min(length((uv-vec2(.55,.232))*vec2(.64,1.37)),
                          .09+length((uv-vec2(.23,.46))*vec2(.66,1.75)));
          water=min(water,.154+length((uv-vec2(.79,.49))*vec2(.72,1.43)));
          float bow=uv.y+.34*(uv.x-.5)*(uv.x-.5);
          float rail=.32+.31*uv.x+.64*abs(bow-.819);
          float first=min(water,rail);
          first+=.061*(pigment.g-.47)+.021*sin(49.*uv.y+7.*uv.x);
          first-=.054*smoothstep(.23,.66,plate.r+plate.b*.31);
          // Bring the banks in with the pond even on a tall phone.
          // Do not continue the bridge parabola off into the corners.
          float bank=.105+.067*sin(uv.y*10.+uv.x*4.)+.056*(pigment.r-.5);
          float age=melt-mix(bank,min(.46,first),source);
          float vertical=step(.51,uv.y)*step(uv.x,.212+.052*sin(uv.y*18.));
          vec3 wet=mix(rgb,bed,.88*smoothstep(-.094,.154,age));
          wet=stroke(wet,p,vec2(35.,12.),vertical,age+.025,6.,source);
          wet=stroke(wet,p,vec2(17.,6.4),vertical,age-.047,14.,source);
          wet=stroke(wet,p,vec2(9.6,3.6),vertical,age-.113,32.,source);
          float ridge=clamp((pigment.g-pigment.r)*2.2+.35,0.,1.);
          wet+=vec3(.17,.118,.057)*ridge*exp(-127.*(age-.09)*(age-.09));
          wet*=1.+.23*(pigment.g-.47)+.083*(hash(gl_FragCoord.xy)-.5);
          // Keep the painted extensions until the scan has settled. The
          // final dissolve uses exactly the same antialiased edge as hang().
          vec3 paint=mix(wet,plate,source*smoothstep(.175,.385,age));
          float curtain=smoothstep(.785,.999,melt+.048*smoothstep(0.,.46,over));
          if(curtain>0.) paint=mix(paint,exhibition(uv),curtain);
          return paint;
        }
        // Opposite depth taps cancel on a sloped plane. Fade discontinuities
        // beyond a few centimetres, keeping contact shade off the sky.
        float contactTap(vec2 q,float centre,float radius){
          float z=texture2D(depthMap,q).x*2.-1.;
          float depth=1./(dot(vec3(inv[0].w,inv[1].w,inv[2].w),vec3(q*2.-1.,z))+inv[3].w);
          float d=(centre-depth)/radius;
          return clamp(2.4*d,-.37,1.)*(1.-smoothstep(.86,3.4,abs(d)));
        }
        float contact(float centre){
          float occlusion=0.;
          for(int i=0;i<5;i++){
            float angle=float(i)*2.39996;
            float span=2.2+float(i)*2.7;
            vec2 stepUV=vec2(cos(angle),sin(angle))*span/size;
            float radius=centre*(span+1.)/size.y;
            occlusion+=contactTap(st+stepUV,centre,radius)+contactTap(st-stepUV,centre,radius);
          }
          return clamp((occlusion-.53)*.104,0.,.51)*(1.-smoothstep(23.,55.,centre));
        }
        void main(){
          vec2 uv=.5+(st-center)/gate;
          vec3 rgb;
          if(melt>=1.) rgb=exhibition(uv);
          else {
            float depth=texture2D(depthMap,st).x;
            bool sky=depth>=1.;
            vec4 w=inv*vec4(st*2.-1.,depth*2.-1.,1.);
            vec3 point=w.xyz/w.w;
            float cinema=smoothstep(0.,1.8,flight);
            float high=max(cinema,smoothstep(0.,.72,keepsake))*smoothstep(10.,48.,cameraPosition.y);
            vec2 dab=texture2D(grain,st*size/vec2(622.,351.)).rg-.5;
            vec2 stepUV=vec2(1.29+dab.r,.92*dab.g)/size;
            vec3 raw=resolveScene(live,st);
            rgb=.78*raw+.11*(texture2D(live,st+stepUV).rgb+texture2D(live,st-stepUV).rgb);
            float dist=length(point-cameraPosition);
            if(dist<58.) rgb*=1.-vec3(.98,1.,.71)*contact(1./w.w);
            vec3 endPoint=mix(cameraPosition,point,min(1.,48./max(dist,.001)));
            float low=1.-smoothstep(.4,4.8,abs(point.y));
            float bank=texture2D(grain,endPoint.xz*.0027+vec2(clock*.00014,0.)).r;
            // Leaf shadows run along the same light direction on petals,
            // shutters, skin and gravel. Move the small penumbra in the wind.
            vec2 ground=point.xz-point.y*vec2(.73,.29);
            vec3 canopy=texture2D(grain,ground*.00157).rgb;
            vec2 leaves=ground*.047+.041*canopy.gb+(.001+.0026*cure)*sin(clock*.92+ground.yx);
            vec3 dabble=texture2D(oil,leaves,1.35).rgb;
            // Break the edge of the wash into irregular strokes pinned
            // to the garden. A gliding traveller keeps their own colour.
            float wake=cure;
            if(!sky && cure<1. && flight>=0.) wake=life(point.xz);
            if(!sky && flight<0. && cure<1.) {
              vec2 broken=(canopy.gb-.5)*.54+(dabble.rg-.5)*.66;
              float wet=life(point.xz+broken);
              vec3 coat=point-visitor.xyz;
              coat.y-=clamp(coat.y,.12,1.75);
              float cloak=visitor.w*(1.-smoothstep(.49,1.96,dot(coat,coat)));
              vec3 moth=point-guide.xyz;
              float wing=guide.w*(1.-smoothstep(.35,.95,dot(moth,moth)));
              wake=max(max(cloak,wing),smoothstep(.11,.87,wet));
            }
            float mist=mix(.000197,.000071,wake)*(1.-.63*high);
            float fog=1.-exp(-mist*dist*dist);
            fog+=low*(1.-fog)*smoothstep(4.,27.,dist)*(.041+.125*bank)*(1.-.94*wake);
            float gap=smoothstep(.27,.77,.66*canopy.r+.29*dabble.r+.17*dabble.g);
            float shade=(1.-smoothstep(32.,64.,dist))*smoothstep(.01,.35,point.y);
            vec3 skyLight=mix(vec3(.42,.57,.86),vec3(1.65,1.41,1.04),gap);
            rgb*=mix(vec3(1.),skyLight,shade*(.32+.42*wake));
            rgb+=vec3(.12,.073,.016)*shade*gap*gap*dabble.g*wake;
            // Cut the broad wash into areas of sun and violet penumbra.
            // Both are projected along the garden light, even while moving.
            vec3 fleck=texture2D(oil,ground*vec2(.17,.29)+.034*canopy.gb).rgb;
            float sunPatch=smoothstep(.24,.77,.43*dabble.r+.49*canopy.b+.27*fleck.g);
            float close=(1.-smoothstep(19.,49.,dist))*(1.-cinema);
            vec3 filterLight=mix(vec3(.56,.633,.94),vec3(1.21,1.09,.904),sunPatch);
            rgb*=mix(vec3(1.),filterLight,close*(.82-.29*wake));
            rgb*=1.+close*.12*(fleck.g-.47);
            vec3 pale=winter*rgb+vec3(.014,.019,.025);
            vec3 liveColour=summer*rgb;
            // Increase pigment separation under fresh strokes only. Keep
            // the final daylight palette and the film exposure unchanged.
            float mid=dot(liveColour,vec3(.24,.64,.12));
            liveColour=max(vec3(0.),liveColour+.136*(liveColour-mid)*(1.-cure));
            float wetEdge=4.*wake*(1.-wake)*(1.-cure);
            float gild=smoothstep(.41,.81,dabble.r*.62+canopy.b*.38);
            liveColour+=vec3(.059,.04,.017)*(.13+gild)*(1.-cure);
            liveColour+=vec3(.017,.013,.059)*(1.-sunPatch)*close;
            rgb=mix(pale,liveColour,wake);
            rgb+=wetEdge*(.21+.79*gild)*mix(vec3(.024,.117,.093),vec3(.26,.146,.023),dabble.g);
            vec3 cold=mix(vec3(.46,.625,.685),vec3(.78,.711,.757),bank);
            vec3 air=mix(cold,vec3(.66,.747,.777),cure);
            float horizon=smoothstep(149.,230.,dist);
            // Retain the ochre paths and blue inlets even at the apex.
            air=mix(air,vec3(.48,.64,.79),.66*high);
            rgb=mix(rgb,air,fog*(.67+.33*horizon-.25*high*(1.-horizon)));
            if(sky) rgb=mix(air,raw,smoothstep(-.06,.22,normalize(point-cameraPosition).y));
            float drift=.17*sin(clock*.39);
            float rays=.54*shaft(cameraPosition,endPoint,vec2(-3.68+drift,5.8),1.31)
                      +.69*shaft(cameraPosition,endPoint,vec2(-2.73+drift,5.57),.24)
                      +.41*shaft(cameraPosition,endPoint,vec2(-4.32+drift,5.9),.41)
                      +.78*shaft(cameraPosition,endPoint,vec2(2.49,-2.45),1.43)
                      +.62*shaft(cameraPosition,endPoint,vec2(1.06,-2.24),.35)
                      +.48*shaft(cameraPosition,endPoint,vec2(.38,11.2),.77);
            float sun=wake>.001 ? woodLight(endPoint,clock) : 0.;
            rgb+=vec3(1.,.784,.407)*(.78+.36*bank)*wake*(rays*.195+.214*sun);
            // Grade the resolved view once, including reflected paint,
            // distant foliage, depth-free clouds and transparent strokes.
            rgb=mix(dryGlaze(rgb,dab.g),rgb,wake);
            // The dry garden has a low pearl sky. Keep the pool still
            // and the foreground in shadow, with a soft light behind the trees.
            vec3 sight=normalize(point-cameraPosition);
            float sunGap=pow(max(0.,dot(sight,normalize(vec3(.48,.29,-1.)))),6.);
            float distant=smoothstep(12.,76.,dist);
            float diffused=(.36+.64*sunGap)*distant*(1.-wake);
            vec3 haze=mix(vec3(.136,.174,.28),vec3(.916,.682,.409),sunGap);
            rgb=mix(rgb,haze,diffused*.39);
            rgb+=vec3(.17,.11,.066)*sunGap*distant*(1.-wake);
            rgb*=1.-close*(1.-wake)*.21;
            // Layers of pearl haze behind the bridge keep the waking
            // foliage distinct from the nearest sunlit sprays.
            float veil=smoothstep(13.,48.,dist)*(1.-smoothstep(58.,112.,dist));
            float morning=veil*wake*(1.-cinema)*(.093+.17*sunGap);
            rgb=mix(rgb,mix(vec3(.43,.56,.82),vec3(1.,.793,.542),sunGap),morning);
            rgb*=1.-close*wake*(.18-.15*sunPatch)*(1.-cinema);
            rgb+=vec3(.018,.012,.03)*smoothstep(5.,24.,dist)*(1.-distant)*(1.-wake);
            // Cool shadows and warm, rolled-off highlights keep the veins
            // legible even where a white flower catches a shaft of light.
            if(cinema>0.) {
              vec3 dir=normalize(point-cameraPosition);
              float key=pow(max(0.,dot(dir,normalize(vec3(.72,.32,.48)))),9.);
              float noon=smoothstep(8.,32.,dist);
              float glow=key*(.19+.36*noon)*(.53+.47*bank);
              // Warm, moving windows of light against blue-shadowed grass.
              float cloud=smoothstep(.34,.69,texture2D(grain,ground*.00041+.0007*clock).r);
              float path=high*cloud*(1.-smoothstep(130.,197.,dist));
              vec3 lit=rgb*mix(vec3(.94,.98,1.056),vec3(1.27,1.15,.96),path);
              lit+=vec3(.78,.51,.18)*glow;
              float grey=dot(lit,vec3(.23,.68,.09));
              rgb=mix(rgb,mix(vec3(grey),lit,1.09)*(1.12+.05*high)-.038,cinema*cure);
            }
            if(keepsake>0.) {
              vec3 ungraded=rgb;
              float sweep=keepsake-4.26+.11*ground.x-.158*ground.y;
              float dawn=exp(-1.31*sweep*sweep);
              float pool=pow(max(0.,dot(sight,normalize(vec3(.36,.18,-1.)))),16.);
              float glow=.73+.16*sin(1.52*clock)+.47*dawn;
              rgb*=mix(vec3(.84,.92,1.06),vec3(1.2,1.05,.91),gap*.76+.24*dawn);
              rgb+=vec3(1.,.62,.21)*glow*(.18*pool*smoothstep(4.,29.,dist)+.33*rays+.17*sun);
              float value=dot(rgb,vec3(.23,.68,.09));
              rgb=mix(ungraded,mix(vec3(value),rgb,1.055)*1.075-.026,smoothstep(0.,.72,keepsake));
            }
            rgb=max(vec3(0.),rgb-.013);
            rgb=rgb*(1.12+.19*rgb)/(1.+.41*rgb);
            vec3 shoulder=max(vec3(0.),rgb-.64);
            rgb=min(rgb,vec3(.64))+.36*shoulder/(.36+shoulder);
            rgb*=1.+.045*dab.r+.031*(hash(gl_FragCoord.xy)-.5);
            rgb*=1.-.414*dot(st-.5,st-.5);
            if(melt>0.) rgb=mix(rgb,deposit(rgb,uv),smoothstep(0.,.066,melt));
          }
          gl_FragColor=vec4(rgb,1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.quad.frustumCulled=false;
  }

  film(art:T.Texture,aspect:number,shot?:FilmFrame) {
    const u=this.quad.material.uniforms;
    const gate=monetGate(aspect,shot?.mount);
    u.art.value=art;
    u.gate.value.set(gate.width,gate.height);
    u.center.value.set(.5,.5);
    u.melt.value=shot?.melt??0;
    u.mount.value=shot?.mount??0;
  }
  hang(rect:T.Vector4) {
    const u=this.quad.material.uniforms;
    u.gate.value.set(rect.z,rect.w);
    u.center.value.set(rect.x,rect.y);
    u.mount.value=u.melt.value=1;
    this.renderer.getDrawingBufferSize(this.size);
    this.renderer.render(this.quad,this.screen);
  }
  private sizeTargets() {
    const {x,y}=this.size;
    this.surface.setSize(x,y);
    const scale=isSmooth(this.renderer) ? .225 : .45;
    this.mirror.setSize(Math.ceil(x*scale),Math.ceil(y*scale));
  }

  // Stepped only before a gallery draw. No render target or borrowed visitor
  // survives a yield, even if the visitor immediately chooses the other work.
  *prime(view:T.PerspectiveCamera,visitor:T.Group,vista:T.WebGLRenderTarget) {
    const {renderer,garden}=this;
    const stage=new T.Scene();
    stage.background=new T.Color(0xeaf5d6);
    stage.add(garden.group);
    const lens=view.clone();
    lens.position.copy(garden.spawnPosition).add(new T.Vector3(0,3,5));
    lens.lookAt(garden.viewpointLookTarget);
    const linear=(draw:()=>void)=>{
      const previous=renderer.getRenderTarget();
      try { renderer.setRenderTarget(vista); draw(); }
      finally { renderer.setRenderTarget(previous); }
    };
    // A material's currentProgram changes every time the hall draws the
    // traveller. Track the actual linked programs across those changes.
    const gl=renderer.getContext();
    const parallel=gl.getExtension('KHR_parallel_shader_compile');
    const existing=new Set(renderer.info.programs);
    const host=visitor.parent;
    linear(()=>renderer.compile(visitor,lens,stage));
    if(host instanceof T.Scene) renderer.compile(visitor,view,host);
    yield;
    {
      const previous=renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(null);
        renderer.compile(this.quad,this.screen);
      } finally { renderer.setRenderTarget(previous); }
    }
    yield;
    linear(()=>renderer.compile(this.quad,this.screen));
    yield;
    yield* garden.plant();
    // Upload each mip chain before the first full draw. Compile in small
    // groups, retaining the target scene's lights for both camera layers.
    renderer.initTexture(garden.light.grain.value);
    yield;
    renderer.initTexture(garden.light.wakeMap.value);
    renderer.initTexture(garden.light.priorWake.value);
    yield;
    renderer.initTexture(garden.light.shootMap.value);
    yield;
    if(garden.light.oil.value.image) renderer.initTexture(garden.light.oil.value);
    yield;
    for(const {value} of Object.values(garden.finishes)) {
      if(value.image) renderer.initTexture(value);
      yield;
    }
    this.reflection.layers.set(1);
    const children=garden.group.children.filter(mesh=>!(mesh instanceof T.Light));
    // Submitting several unrelated programs in one frame can stall the
    // hall's next draw on D3D11 even with parallel linking enabled.
    for(const mesh of children) {
      linear(()=>{
        renderer.compile(mesh,lens,stage);
        if(mesh.layers.test(this.reflection.layers)) {
          renderer.compile(mesh,this.reflection,stage);
        } else {
          mesh.traverse(child=>{
            if(child!==mesh && (child instanceof T.Mesh || child instanceof T.Points || child instanceof T.Line) &&
               child.layers.test(this.reflection.layers)) {
              renderer.compile(child,this.reflection,stage);
            }
          });
        }
      });
      yield;
    }
    // Compile unlit layer-2 vivid overlays for both screen (sRGB) and linear
    // portal targets so render() and primeView_screen never trigger sync links.
    const unlit=new T.Scene();
    for(const item of this.vivid) {
      const layers=lens.layers.mask,previous=renderer.getRenderTarget();
      try {
        lens.layers.set(2);
        renderer.setRenderTarget(null);
        renderer.compile(item,lens,unlit);
        renderer.setRenderTarget(vista);
        renderer.compile(item,lens,unlit);
      } finally {
        lens.layers.mask=layers;
        renderer.setRenderTarget(previous);
      }
      yield;
    }
    renderer.getDrawingBufferSize(this.size);
    this.sizeTargets();
    renderer.initRenderTarget(this.mirror);
    yield;
    renderer.initRenderTarget(this.surface);
    yield;
    // Linking is only part of first use. Three also queries the active
    // attributes and uniforms lazily. Drain ready programs round-robin.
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

    // Exercise the real buffers and depth attachment offscreen.
    garden.update(0,0,garden.spawnPosition,0,false);
    // First draw also uploads the large canopy and flower buffers. Do
    // those in small passes, retaining lights and restoring visibility
    // before yielding so cancellation cannot leave half a garden.
    garden.detail.prepare(lens);
    const batch=children.filter(mesh=>mesh.visible);
    for(let i=0;i<batch.length;i+=2) {
      try {
        for(let j=0;j<batch.length;j++) batch[j].visible=j>=i && j<i+2;
        linear(()=>renderer.render(stage,lens));
      } finally {
        for(const mesh of batch) mesh.visible=true;
      }
      yield;
    }
    const parent=visitor.parent;
    stage.add(visitor);
    try { linear(()=>this.render(stage,lens)); }
    finally {
      visitor.removeFromParent();
      parent?.add(visitor);
    }
    yield;
    // The screen variant was compiled above. Never overwrite the visible aisle.
    garden.group.removeFromParent();
  }

  render(scene:T.Scene,view:T.PerspectiveCamera) {
    const renderer=this.renderer,previous=renderer.getRenderTarget();
    const u=this.quad.material.uniforms;
    if(previous) this.size.set(previous.width,previous.height);
    else renderer.getDrawingBufferSize(this.size);
    u.uFXAA.value=!isSmooth(renderer);
    if(u.melt.value<1) {
      this.sizeTargets();
      this.garden.detail.prepare(view);
      // A regular lattice is jittered in world space. A cell reaches zero
      // intensity before its slot is recycled, including while gliding.
      const eye=view.position;
      const x=Math.round(eye.x/14),z=Math.round(eye.z/14);
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        const a=(x+i)*14,b=(z+j)*14;
        const u=a+3.8*Math.sin(a*.91+b*1.43+1.4),v=b+3.4*Math.sin(a*.71-b*.37+2.9);
        const h=this.garden.surfaceHeight(u,v);
        const d=Math.hypot(eye.x-u,eye.z-v);
        const fade=1-T.MathUtils.smoothstep(d,11,17);
        this.clearings[(j+1)*3+i+1].set(u,v,h,h>.15?fade:0);
      }
      const camera=this.reflection.copy(view);
      camera.position.y*=-1;
      camera.rotation.x*=-1;
      camera.rotation.z*=-1;
      camera.layers.set(1);
      camera.updateMatrixWorld();
      try {
        renderer.setRenderTarget(this.mirror);
        renderer.render(scene,camera);
        renderer.setRenderTarget(this.surface);
        renderer.render(scene,view);
        u.inv.value.multiplyMatrices(view.matrixWorld,view.projectionMatrixInverse);
      } finally { renderer.setRenderTarget(previous); }
    }
    this.screen.position.copy(view.position);
    this.screen.updateMatrixWorld();
    renderer.render(this.quad,this.screen);
    if(!u.melt.value) {
      const layers=view.layers.mask,clear=renderer.autoClear;
      try {
        view.layers.set(2);
        renderer.autoClear=false;
        for(const item of this.vivid) if(item.visible) renderer.render(item,view);
      } finally {
        view.layers.mask=layers;
        renderer.autoClear=clear;
      }
    }
  }
  sleep() {
    this.surface.setSize(1,1);
    this.mirror.setSize(1,1);
  }
  private disposed=false;
  dispose() {
    if(this.disposed) return;
    this.disposed=true;
    this.garden.reflection.value=null;
    for(const item of this.vivid) item.traverse(child=>{
      if(child instanceof T.Mesh || child instanceof T.Points) child.material.uniforms.uLandscape.value=null;
    });
    disposeSceneTarget(this.surface);
    this.mirror.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

