import * as THREE from 'three';
import { vitality } from './Vitality';
import { weathering } from './Seasons';

// Numeric IDs are also compiled into GLSL. Mixed props store these in UV.x.
export const enum Finish {
  Mixed=0, Stone=1, Tile=2, Oak=3, Paving=4, Pantiles=5, UprightOak=6, Gable=7, Spire=8, Bronze=9,
}

// Per world, shared by every stamp, the bridge and all sixteen ground tiles.
// Keep the same material graph in the headless collision and story tests.
export class ImpastoPalette {
  private readonly textures:THREE.Texture[]=[];
  private readonly uniforms:Record<string,THREE.IUniform>={uLightGrid:{value:null},uEmitters:{value:null},uContact:{value:null}};
  private energies!:Float32Array;
  private sources!:THREE.DataTexture;
  private windowCount=0;

  readonly ready:Promise<void>;
  readonly bark:THREE.Texture;
  readonly leaves:Record<'ash'|'oak'|'aspen',THREE.Texture>;

  constructor() {
    const manager=new THREE.LoadingManager();
    this.ready=typeof document==='undefined' ? Promise.resolve() :
      new Promise<void>(resolve=>{ manager.onLoad=resolve; });
    const loader=new THREE.TextureLoader(manager);
    const leaf=(name:string)=>{
      const texture=typeof document==='undefined' ? new THREE.Texture() : loader.load('./textures/ez-tree/'+name+'.png');
      this.textures.push(texture);
      return texture;
    };
    this.bark=typeof document==='undefined' ? new THREE.Texture() : loader.load('./textures/ez-tree/oak.jpg');
    this.bark.wrapS=this.bark.wrapT=THREE.RepeatWrapping;
    this.textures.push(this.bark);
    this.leaves={ash:leaf('ash'),oak:leaf('oak'),aspen:leaf('aspen')};
    for(const [name,file] of Object.entries({Stone:'stone_wall',Clay:'roof_tiles',Oak:'aged_wood',Paving:'cobblestone'})) {
      for(const normal of [false,true]) {
        const url='./textures/'+file+(normal ? '_normal.png' : '.jpg');
        const map=typeof document==='undefined' ? new THREE.Texture() : loader.load(url);
        map.name=file+(normal ? '_normal' : '');
        map.wrapS=map.wrapT=THREE.RepeatWrapping;
        map.anisotropy=4;
        if(!normal) map.colorSpace=THREE.SRGBColorSpace;
        this.textures.push(map);
        this.uniforms['u'+name+(normal ? 'N' : '')]={value:map};
      }
    }
  }

  *upload(renderer:THREE.WebGLRenderer) {
    for(const texture of this.textures) {
      if(texture.image) renderer.initTexture(texture);
      yield;
    }
  }

  apply(material:THREE.ShaderMaterial,finish:Finish) {
    material.defines.IMPASTO=finish;
    Object.assign(material.uniforms,this.uniforms);
  }

  // The half-metre terrain vertices cannot resolve chair feet. Bake a
  // dedicated 3.125 cm contact field for the square before batching props.
  // The shade remains under the seat even when the wood leaves the frame.
  *groundContact(benches:{matrix:THREE.Matrix4}[],posts:{matrix:THREE.Matrix4}[],
                walls:number[][],well:THREE.Vector3) {
    const size=1536,scale=size/48;
    const data=new Uint8Array(size*size);
    const spot=(x:number,z:number,r:number,opacity:number)=>{
      const u=(x+24)*scale-.5,v=(z+31)*scale-.5,reach=r*scale;
      for(let j=Math.max(0,Math.ceil(v-reach));j<=Math.min(size-1,v+reach);j++) {
        for(let i=Math.max(0,Math.ceil(u-reach));i<=Math.min(size-1,u+reach);i++) {
          const k=Math.max(0,1-((i-u)**2+(j-v)**2)/(reach*reach));
          data[i+j*size]=Math.max(data[i+j*size],Math.round(opacity*255*k*k));
        }
      }
    };
    const p=new THREE.Vector3();
    let step=0;
    for(const {matrix} of benches) {
      if(!(step++%4)) yield;
      for(let i=-6;i<=6;i++) {
        p.set(i*.173,0,-.037).applyMatrix4(matrix);
        spot(p.x,p.z,.813,.58);
        p.set(i*.173,0,.12).applyMatrix4(matrix);
        spot(p.x,p.z,.64,.68);
      }
      for(const x of [-.918,.918]) for(const z of [-.267,.267]) {
        p.set(x,0,z).applyMatrix4(matrix);
        spot(p.x,p.z,.338,.78);
        spot(p.x,p.z,.19,.98);
      }
    }
    yield;
    step=0;
    for(const {matrix} of posts) {
      if(!(step++%16)) yield;
      p.set(0,-2.393,-.53).applyMatrix4(matrix);
      spot(p.x,p.z,.655,.92);
      spot(p.x,p.z,.414,1);
    }
    yield;
    step=0;
    for(const [x,z,yaw] of walls) {
      if(!(step++%16)) yield;
      for(let i=-3;i<=3;i++) {
        spot(x+i*.18*Math.cos(yaw),z-i*.18*Math.sin(yaw),.787,.86);
      }
    }
    yield;
    for(let i=0;i<48;i++) {
      spot(well.x+1.08*Math.sin(i*Math.PI/24),well.z+1.08*Math.cos(i*Math.PI/24),.674,.84);
    }
    const map=new THREE.DataTexture(data,size,size,THREE.RedFormat);
    map.generateMipmaps=true;
    map.magFilter=THREE.LinearFilter;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.needsUpdate=true;
    this.textures.push(map);
    this.uniforms.uContact.value=map;
  }

  // Up to eight nearby emitters per cell. The second source row describes
  // aperture direction and type. Lighting a window never re-bakes the grid.
  placeLights(windows:{pos:THREE.Vector3;yaw:number;tall?:boolean}[],lamps:{pos:THREE.Vector3;scale:number}[]) {
    const width=224,height=160,count=windows.length+lamps.length;
    const cells=new Float32Array(width*height*8), ranks=new Float32Array(cells.length);
    const lights=new Float32Array(count*8);
    this.energies=lights;
    const add=(i:number,x:number,y:number,z:number,r:number)=>{
      lights.set([x,y,z,0],i*4);
      for(let v=Math.floor(z-r);v<=z+r;v++) for(let u=Math.floor(x-r);u<=x+r;u++) {
        if(u< -width/2 || u>=width/2 || v< -height/2 || v>=height/2) continue;
        const score=1-((u+.5-x)**2+(v+.5-z)**2)/(r+.71)**2;
        const start=8*((v+height/2)*width+u+width/2);
        for(let j=start;j<start+8;j++) if(score>ranks[j]) {
          for(let k=start+7;k>j;k--) { cells[k]=cells[k-1]; ranks[k]=ranks[k-1]; }
          cells[j]=i+1;
          ranks[j]=score;
          break;
        }
      }
    };
    this.windowCount=windows.length;
    windows.forEach(({pos,yaw,tall},i)=>{
      const dx=Math.sin(yaw),dz=Math.cos(yaw);
      add(i,pos.x+.39*dx,pos.y,pos.z+.39*dz,tall ? 5.2 : 3.4);
      lights.set([dx,dz,tall ? 1 : 0,0],(count+i)*4);
    });
    lamps.forEach(({pos,scale},i)=>add(i+windows.length,pos.x,pos.y,pos.z,scale<.6 ? 3.4 : 6.3));
    const grid=new THREE.DataTexture(cells,width*2,height,THREE.RGBAFormat,THREE.FloatType);
    this.sources=new THREE.DataTexture(lights,count,2,THREE.RGBAFormat,THREE.FloatType);
    this.textures.push(grid,this.sources);
    grid.needsUpdate=this.sources.needsUpdate=true;
    this.uniforms.uLightGrid.value=grid;
    this.uniforms.uEmitters.value=this.sources;
  }

  get emitters() { return this.sources; }

  window(i:number,energy:number) {
    this.energies[i*4+3]=energy;
    this.sources.needsUpdate=true;
  }

  lamps(lamps:{arrival:number;scale:number;ember:number}[],wake:number) {
    const data=this.energies;
    let dirty=false;
    lamps.forEach(({arrival,scale,ember},i)=>{
      const level=THREE.MathUtils.lerp(ember,1,THREE.MathUtils.smoothstep(wake-arrival,0,.26));
      // Negative energy distinguishes tall street lamps with a wider pool.
      const value=Math.fround(level*(scale<.6 ? 1.35 : -1.75));
      const offset=(i+this.windowCount)*4+3;
      if(data[offset]!==value) { dirty=true; data[offset]=value; }
    });
    if(dirty) this.sources.needsUpdate=true;
  }

  dispose() { this.textures.forEach(t=>t.dispose()); }
}

export const impastoVertex=/* glsl */`
#ifdef IMPASTO
  varying vec3 vAcross;
  varying vec2 vTile;
  void grainFrame() {
    vAcross=vec3(1.,0.,0.);
    vTile=uv;
    #ifdef USE_INSTANCING
      vec3 across=instanceMatrix[0].xyz;
      vec3 depth=instanceMatrix[2].xyz;
      vAcross=normalize(vec3(depth.z,0.,-depth.x));
      #if IMPASTO == 5
        // The sheet has nineteen flutes, the source image ten channels.
        vTile=vec2(uv.x*.1,uv.y*length(vec2(length(depth),length(instanceMatrix[1].xyz)))/2.28);
      #elif IMPASTO == 3
        vTile.x=length(instanceMatrix[1].xyz)>max(length(across),length(depth)) ? 6. : 3.;
        if(length(depth)>max(length(across),length(instanceMatrix[1].xyz))) vAcross=normalize(depth);
      #endif
    #endif
  }
#endif
`;

export const impastoFragment=/* glsl */`
#ifdef IMPASTO
  varying vec3 vAcross;
  varying vec2 vTile;
  #if IMPASTO == 0 || IMPASTO == 3
    ${vitality}
    ${weathering}
  #endif
  uniform sampler2D uStone,uStoneN,uClay,uClayN,uOak,uOakN,uPaving,uPavingN;
  uniform highp sampler2D uLightGrid,uEmitters;
  #ifdef TERRAIN
    uniform sampler2D uContact;
  #endif

  // Project world distances, rotating only the axes of each facade. The
  // sampled slopes live in the same frame as the diffuse pigment. Remove
  // the component along the geometric normal before adding the relief.
  void projection(sampler2D pigment,sampler2D relief,vec3 p,vec3 axis,
                  vec3 dx,vec3 dy,out vec3 rgb,out vec3 slope) {
    vec3 weight=axis*axis;
    weight*=weight;
    weight*=weight;
    weight/=dot(weight,vec3(1.));
    rgb=vec3(0.);
    slope=vec3(0.);
    if(weight.x>.002) {
      rgb+=weight.x*textureGrad(pigment,p.zy,dx.zy,dy.zy).rgb;
      slope.zy+=weight.x*(textureGrad(relief,p.zy,dx.zy,dy.zy).xy*2.-1.);
    }
    if(weight.y>.002) {
      rgb+=weight.y*textureGrad(pigment,p.xz,dx.xz,dy.xz).rgb;
      slope.xz+=weight.y*(textureGrad(relief,p.xz,dx.xz,dy.xz).xy*2.-1.);
    }
    if(weight.z>.002) {
      rgb+=weight.z*textureGrad(pigment,p.xy,dx.xy,dy.xy).rgb;
      slope.xy+=weight.z*(textureGrad(relief,p.xy,dx.xy,dy.xy).xy*2.-1.);
    }
  }

  vec3 pigmentLayer(inout vec3 n,vec3 tint,float coverage) {
    vec3 up=vec3(0.,1.,0.);
    mat3 frame=mat3(vAcross,up,cross(vAcross,up));
    float kind=float(IMPASTO);
    #if IMPASTO == 8
      // An octagonal roof gets one downhill axis per facet, even on the
      // steep church spire. Preserve the same pitch on the tapering sides.
      kind=2.;
      if(abs(n.y)<.999) {
        vec3 tangent=normalize(cross(up,n));
        frame=mat3(tangent,cross(n,tangent),n);
      }
    #elif IMPASTO == 7
      bool gable=abs(n.y)<.01;
      kind=gable ? 1. : 2.;
      if(gable) tint=mix(tint,vec3(.065,.088,.149),.84);
    #elif IMPASTO == 3
      kind=floor(vTile.x+.5);
    #elif IMPASTO == 0
      kind=floor(vBrush.x+.5);
    #endif
    vec3 rgb,slope;
    #if IMPASTO == 5
      rgb=texture2D(uClay,vTile).rgb;
      vec2 ridge=texture2D(uClayN,vTile).xy*2.-1.;
      slope=ridge.x*vAcross+ridge.y*normalize(cross(n,vAcross));
      kind=2.;
    #else
      #if IMPASTO == 7
        // Resolve the pitch in metres along the fall line. The vertical
        // end walls of the very same prism still take the masonry paint.
        if(!gable && n.y>0.) frame=mat3(vAcross,normalize(cross(n,vAcross)),n);
      #endif
      vec3 p=vWorld*frame;
      vec3 axis=n*frame;
      bool upright=kind==6.;
      if(upright) {
        p=p.yxz;
        axis=axis.yxz;
        kind=3.;
      }
      p*=kind==3. ? vec3(.61,.93,.93) : vec3(kind==4. ? .263 : .425);
      vec3 dx=dFdx(p),dy=dFdy(p);
      if(kind==0. || kind==9. || coverage<=.001) return tint;
      if(kind==1.) projection(uStone,uStoneN,p,axis,dx,dy,rgb,slope);
      else if(kind==2.) projection(uClay,uClayN,p,axis,dx,dy,rgb,slope);
      else if(kind==3.) projection(uOak,uOakN,p,axis,dx,dy,rgb,slope);
      else projection(uPaving,uPavingN,p,axis,dx,dy,rgb,slope);
      if(upright) slope=slope.yxz;
      slope=frame*slope;
    #endif
    n=normalize(n+.94*coverage*(slope-n*dot(n,slope)));
    // Keep house-to-house underpainting, including the cool blue shutters.
    vec3 balance=kind==1. ? vec3(9.8,9.5,11.2) : kind==2. ? vec3(11.,17.,17.) :
                 kind==3. ? vec3(5.,9.,18.) : vec3(9.2,7.,5.2);
    vec3 colour=tint*(.28+.72*rgb*balance);
    #if IMPASTO == 0 || IMPASTO == 3
      if(kind==3.) {
        float sap=lifeAt(vWorld,uRestoration);
        vec2 grainUV=vec2(p.x,p.y+p.z);
        float sheen=pow(max(0.,dot(n,normalize(normalize(cameraPosition-vWorld)+moonDirection))),14.);
        vec3 fresh=colour+vec3(.26,.146,.053)*sheen*(1.-uRestoration);
        colour=weatherWood(fresh,grainUV,sap,clamp(rgb.g*6.,.06,.92));
      }
    #endif
    if(kind==4.) {
      // Cool joint pigment sits below the rough, rain-polished stone crowns.
      float cavity=1.-smoothstep(.24,.72,dot(rgb*balance,vec3(.26,.58,.16)));
      colour*=1.-.49*cavity;
      colour*=vec3(.78,.82,.91);
    }
    return mix(tint,colour,coverage);
  }

  float glint(vec3 n,vec3 eye,vec3 light) {
    float k=max(0.,dot(n,normalize(light+eye)));
    k*=k; k*=k; k*=k; k*=k;
    return k*k;
  }

  // A damp stone has a broad diffuse footprint and a broken, narrower
  // reflection towards the eye. The painted normal breaks up both lobes.
  vec3 amber(vec3 delta,float strength,float radius,vec3 n,vec3 eye,vec3 albedo,float wet) {
    float r2=dot(delta,delta);
    float fade=max(0.,1.-r2/(radius*radius));
    vec3 l=delta*inversesqrt(r2+.0001);
    float diffuse=max(0.,dot(n,l));
    float pool=fade*fade*strength/(.66+.57*r2);
    vec3 light=(albedo*(.33+3.26*diffuse)+.18*glint(n,eye,l)*diffuse)*pool;
    if(wet>.001 && delta.y>0.) {
      vec3 halfRay=normalize(l+eye);
      float gloss=max(0.,dot(n,halfRay));
      float spark=pow(gloss,87.)+pow(gloss,22.)*.38;
      float front=max(0.,dot(n,eye));
      float fresnel=1.-front*.78;
      vec2 transverse=vec2(eye.z,-eye.x);
      float streak=dot(delta.xz,transverse)+1.84*dot(n.xz,transverse);
      float path=exp(-3.46*streak*streak)*smoothstep(-.5,1.3,-dot(delta.xz,eye.xz));
      float lip=.38+.62*smoothstep(.01,.19,length(n.xz));
      light+=wet*(.62*pool+strength*fade*fade*(3.46*spark*fresnel/(1.+.155*r2)+.43*path*lip));
    }
    return vec3(1.,.424,.093)*light;
  }

  vec3 nearLights(vec3 n,vec3 eye,vec3 albedo,float wet) {
    vec3 result=vec3(0.);
    vec3 foot=uFootlight+vec3(0.,.61,0.)-vWorld;
    if(dot(foot,foot)<6.25) result+=amber(foot,.54,2.5,n,eye,albedo,wet*.36);
    ivec2 dims=textureSize(uLightGrid,0);
    dims.x/=2;
    ivec2 cell=ivec2(floor(vWorld.xz))+dims/2;
    if(all(greaterThanEqual(cell,ivec2(0))) && all(lessThan(cell,dims))) {
      cell.x*=2;
      vec4 keys=texelFetch(uLightGrid,cell,0);
      for(int i=0;i<8;i++) {
        if(i==4) keys=texelFetch(uLightGrid,cell+ivec2(1,0),0);
        int id=int(keys.x)-1;
        keys=keys.yzwx;
        if(id<0) break;
        vec4 source=texelFetch(uEmitters,ivec2(id,0),0);
        if(source.w!=0.) {
          bool lamp=source.w<0.;
          vec3 aperture=texelFetch(uEmitters,ivec2(id,1),0).xyz;
          vec3 delta=source.xyz-vWorld;
          float reach=lamp ? 6.3 : mix(3.4,5.2,aperture.z);
          float front=1.-smoothstep(.42,.95,dot(delta.xz,aperture.xy));
          result+=amber(delta,abs(source.w)*front*(lamp ? 1.66 : 1.07),reach,n,eye,albedo,wet);
          if(aperture.z>.5 && delta.z<0.) {
            // Project each lancet through the same slope as the air shaft.
            // Stone relief softens the leading where the beam hits the road.
            vec2 q=vec2(-delta.x+.21*delta.z,-delta.y-.534*delta.z);
            q+=n.xz*.088;
            float t=-delta.z/4.6;
            q/=vec2(.397+.296*t,1.31+.17*t);
            float mask=(1.-smoothstep(.54,1.12,abs(q.x)))*(1.-smoothstep(.66,1.04,abs(q.y)));
            float bar=.51+.49*smoothstep(.0,.17,abs(q.x));
            float split=cos((q.x+3.4*q.y)*6.9)*cos((q.x-3.4*q.y)*6.9);
            vec3 light=mix(vec3(1.,.43,.061),vec3(.14,.32,.83),smoothstep(.42,.87,abs(q.x)));
            result+=light*mask*bar*(.4+.15*split)*source.w*max(0.,n.y)*
              (1.-smoothstep(.56,1.,t))*(.51+.66*wet);
          }
        }
      }
    }
    return result;
  }
#endif
`;
