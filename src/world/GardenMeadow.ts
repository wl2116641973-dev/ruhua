import * as T from 'three';
import type { MonetWorld } from './MonetWorld';
import { crossings, path, studio, tea } from './GardenTerrain';
import { mooring } from './GardenCraft';
import { journal } from './GardenEstate';
import { pondClues, nearClue } from '../data/clues';
import { gardenLife,gardenGrowth } from './GardenWake';

const {sin,cos,PI,abs,max,min,hypot}=Math;
const {smoothstep}=T.MathUtils;
const species=['野燕麦与羊茅','虞美人','白滨菊与金鸡菊','蓝紫羽扇豆','宿根玉簪'] as const;
const grass=0,poppy=1,daisy=2,lupin=3,hosta=4;
const tile=6;
type Cell={sphere:T.Sphere; rows:Float32Array[]; level:number};

// A vertex carries a painted value, the proportion of petal pigment and a
// distance from its hinge. Each flower is one mesh from root to anther.
function specimen(kind:number,fine:boolean) {
  const xyz:number[]=[],paint:number[]=[],indices:number[]=[];
  const c=new T.Color();
  const node=(x:number,y:number,z:number,col:number,light:number,dye=0,fold=0)=>{
    const n=xyz.length/3;
    xyz.push(x,y,z);
    c.setHex(col).multiplyScalar(light);
    paint.push(c.r,c.g,c.b,dye,fold);
    return n;
  };
  const quad=(a:number,b:number,c:number,d:number)=>indices.push(a,b,c,b,d,c);
  const tall=kind===lupin;
  const stem=(t:number)=>.063*t*t;
  if(kind!==grass && kind!==hosta) {
    // Two perpendicular ribbons meet at the same bent stalk.
    for(let j=0;j<(fine?2:1);j++) {
      for(let i=0;i<=(fine?3:1);i++) {
        const u=fine?i/3:i,y=u*(tall?.96:.74),w=(tall?.018:.009)*(1.25-.46*u);
        const x=stem(u),l=.39+.65*u;
        const n=node(x-w*(1-j),y,-w*j,0x427442,l);
        node(x+w*(1-j),y,w*j,0x9fb348,l);
        if(i)quad(n-2,n-1,n,n+1);
      }
    }
  }
  // Arched leaves with a deep cool underside, a ridge and a sunlit edge.
  const tuft=kind===grass,broad=kind===hosta;
  const count=tuft?(fine?15:7):broad?(fine?11:6):fine?6:2;
  for(let k=0;k<count;k++) {
    const angle=k*2.4+sin(k*16)*.18,u=cos(angle),v=sin(angle);
    const b=cos(k*42.3)*.5+.5;
    const y=tuft||broad?0:k*.081;
    const h=tuft?.18+.31*b:broad?.32+.29*b:.19+.11*b;
    const length=tuft?.23+.22*(1-b):broad?.41+.25*(1-b):.28-.023*k;
    const width=tuft?.018+.02*b:broad?.119+.05*b:.038+.021*b;
    const root=tuft?.068:0;
    const ink=tuft||broad?0xffffff:k%2?0x749b49:0x3e8059,blend=tuft||broad?1:0;
    const point=(t:number,off:number,light:number,crease=0)=>{
      const r=root+length*t*(.49+.51*t),d=off*width;
      const lift=h*(t+(broad?1.73:tuft?.53:1.12)*t*(1-t));
      return node(stem(y)+u*r-v*d,y+lift+crease,v*r+u*d,ink,light,blend);
    };
    const n=point(0,0,.21);
    if(!fine) {
      point(.36,-1,.49);point(.44,1,.73);point(1,0,1.2);
      quad(n,n+1,n+2,n+3);
    } else if(broad) {
      for(let j=1;j<=4;j++) {
        const t=j*.2,w=sin(PI*t)**.7*(1+.084*cos(3*j+k));
        const i=point(t,-w,.29+t*.46);point(t,0,.57+t*.54,.048*w);point(t,w,.45+t*.59);
        if(j===1)indices.push(n,i,i+1,n,i+1,i+2);
        else {quad(i-3,i-2,i,i+1);quad(i-2,i-1,i+1,i+2);}
      }
      const end=point(1,0,1.26);
      indices.push(end-3,end-2,end,end-2,end-1,end);
    } else {
      point(.29,-.86,.43);point(.37,.89,.69);point(.71,-.59,.8);
      point(.75,.48,1.1);point(1,0,1.36);
      quad(n,n+1,n+2,n+3);quad(n+2,n+3,n+4,n+5);
    }
  }
  if(tuft && fine) {
    // Split sprays of tiny wood-sorrel between the taller tufts. A negative
    // hinge marks all vertices on a spray, including the little flower stalk.
    for(let j=0;j<4;j++) {
      const a=j*1.67,x=cos(a)*.27,z=sin(a)*.26,y=.21+.074*cos(j*7);
      const n=node(x*.41,0,z*.41,0x235444,.48,0,-1);
      node(x-.009,y,z,0x8ea646,.61,0,-1);
      node(x+.009,y,z,0x779753,.72,0,-1);
      indices.push(n,n+1,n+2);
      const core=node(x,y,z,0xffda60,1.3,0,-1);
      for(let k=0;k<5;k++){
        const u=cos(k*PI*.4),v=sin(k*PI*.4),w=.044;
        const i=node(x+w*u-.022*v,y+.017+.01*u,z+w*v+.022*u,0xfffcdf,1.07,0,-1);
        node(x+w*u+.022*v,y+.02,z+w*v-.022*u,0xd6e5ff,1.14,0,-1);
        indices.push(core,i,i+1);
      }
    }
  }
  if(tall) {
    // A tapered raceme of overlapping cupped florets with pale standards.
    for(let i=0;i<(fine?39:19);i++) {
      const t=i/(fine?38:18),a=i*2.4,w=(1.1-.63*t)*(fine?.053:.073);
      const x=stem(.57+.43*t),y=.51+.53*t;
      const tip=(d:number,h:number,s:number,l:number,col=0xffffff,dye=1)=>
        node(x+w*(d*cos(a)-s*sin(a)),y+h*w,w*(d*sin(a)+s*cos(a)),col,l,dye,d*w);
      const n=tip(0,0,0,.34);
      tip(1.34,.25,-1,.62+.31*t);tip(1.5,.39,1,.83+.39*t);
      if(fine) {
        tip(1.89,.35,.03,.83,0xffedec,.48);
        tip(1.61,1.08,-.84,.94+.35*t);
        tip(1.63,1.24,.71,1.02+.37*t);
        tip(1.46,1.55,-.13,1.08+.45*t,0xfff6ec,.91-.57*t);
        tip(.64,.84,0,.63+.44*t);
        quad(n,n+1,n+2,n+3);
        indices.push(n+1,n+3,n+4,n+3,n+5,n+4,n+3,n+2,n+5,n+4,n+5,n+6,
          n+1,n+4,n+7,n+2,n+7,n+5,n+4,n+6,n+7,n+6,n+5,n+7);
      } else {
        tip(1.76,1.45,.12,1.1+.51*t,0xfff6ec,1-.35*t);
        quad(n,n+1,n+2,n+3);
      }
    }
  }
  if(kind===poppy || kind===daisy) {
    const silk=kind===poppy,n=silk?6:13;
    // Different inclinations per stem are supplied by the instance rotation.
    const head=(a:number,r:number,w:number,h:number,l:number,fold:number,color=0xffffff,dye=1)=>{
      const x=r*cos(a)-w*sin(a),z=r*sin(a)+w*cos(a);
      return node(.063+x,.74+h-.37*x+.14*z,z,color,l,dye,fold);
    };
    for(let k=0;k<n;k++) {
      const a=k*PI*2/n,l=.96+.13*sin(16*k),r=(silk?.188:.153)*l;
      const w=silk?.103:.029,h=silk?.082+.029*cos(k*2):.015+.023*sin(4*k);
      const i=head(a,.009,0,0,.35,0);
      if(!fine) {
        head(a,r*.78,-w,h*.51,.95,r*.7);
        head(a,r*.78,w,h*.67,1.13,r*.7);
        head(a,r,0,h,1.27,r);
        quad(i,i+1,i+2,i+3);
      } else if(silk) {
        // Unequal, rolled margins. Four radial folds connect a dark
        // crimson throat to a broken highlight along each petal lip.
        for(let j=1;j<=4;j++)for(let m=-2;m<=2;m++){
          const t=j*.25,s=m*.5,u=t*(1-.136*s*s);
          const d=r*u,b=w*s*sin(t*2.06);
          const y=h*u*u+.013*sin(t*PI)+.029*t*s*s+.009*sin(6*s+3*k)*t*t;
          const f=(.38+.91*t+.12*s+.09*cos(3*m+k));
          const next=head(a,d,b,y,f,d,0xffc7aa,j===4?.86:1);
          if(m===-2)continue;
          if(j===1)indices.push(i,next-1,next);
          else quad(next-6,next-5,next-1,next);
        }
      } else {
        for(let j=1;j<=3;j++){
          const t=j/3,d=r*t,b=w*(j===1?.55:j===2?1:silk?.89:.53);
          const y=h*t*t+.019*sin(t*PI),f=t*.72+.56;
          const m=head(a,d,-b,y+.18*b,.79*f,d);
          head(a,d*1.06,0,y,f,d);head(a,d,b,y+.28*b,1.12*f,d);
          if(j===1)indices.push(i,m,m+1,i,m+1,m+2);
          else {quad(m-3,m-2,m,m+1);quad(m-2,m-1,m+1,m+2);}
        }
      }
    }
    const disc=head(0,0,0,.046,1,0,silk?0x57463b:0xffce44,0),segments=fine?14:7;
    for(let j=0;j<=segments;j++) {
      const a=2*PI*j/segments;
      const edge=head(a,.048,0,.017,1,0,silk?0x391d39:0xe78b21,0);
      if(j)indices.push(disc,edge-1,edge);
    }
    if(fine) for(let j=0;j<15;j++) {
      const a=j*2.4,r=silk?.046:.036*abs(sin(j*7));
      const m=head(a,r-.009,-.005,.024,.74,0,0x9e5835,0);
      head(a,r+.011,.005,.032,1,0,0xffc838,0);
      head(a,r,.005,.052,1,0,0xffef81,0);
      indices.push(m,m+1,m+2);
    }
  }
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  const pigments=new T.InterleavedBuffer(new Float32Array(paint),5);
  geo.setAttribute('tint',new T.InterleavedBufferAttribute(pigments,4,0));
  geo.setAttribute('hinge',new T.InterleavedBufferAttribute(pigments,1,4));
  geo.setIndex(indices);
  return geo;
}


// Outer bands use the same plant axes and colours with a shorter index
// stream. A blade and its flowers share one root-space wind and wake.
function petals(garden:MonetWorld,fine:boolean) {
  return new T.ShaderMaterial({
    uniforms:garden.light,side:T.DoubleSide,
    vertexShader:`
      attribute vec4 anchor, pigment, tint;
      attribute float hinge;
      uniform float clock;
      ${gardenLife}
      ${gardenGrowth}
      uniform vec4 visitor,dragWake,gust[6];
      varying vec3 colour;
      varying vec2 brushUV;
      void main(){
        vec3 p=position;
        float height=max(0.,p.y);
        vec3 root=anchor.xyz;
        float sap=growth(root.xz);
        float unfurl=smoothstep(.035,.86,sap);
        vec2 delta=root.xz-visitor.xz;
        float a=pigment.a;
        float d=distance(cameraPosition,root);
        float light=.86+.13*sin(1.47*root.x+.7*root.z)+.16*cos(root.z*2.12-root.x*.7);
        float phase=dot(root.xz,vec2(.88,.41))-clock*2.11;
        float wind=sin(phase)+.41*sin(phase*1.9+root.z*1.43)+.28*cos(clock*4.1+a);
        vec2 bend=vec2(wind*.129,.049*sin(phase+root.z))*(.017+.983*unfurl);
        float glow=0.,press=0.;
        if(flight>=0. && flight<6.4) {
          float crest=flight*.96-.26*(root.x-45.)+.065*(root.z+38.)-.49;
          float wave=exp(-2.3*crest*crest)*smoothstep(0.,.55,flight)*(1.-smoothstep(4.9,6.4,flight));
          bend+=vec2(.19,-.11)*wave;
          glow+=wave*(.7+.3*sin(phase));
        }
        ${fine?`
        vec2 late=root.xz-dragWake.xy;
        float close=visitor.w*(1.-smoothstep(.56,1.82,abs(visitor.y-root.y)));
        float touch=close*(1.-smoothstep(.04,1.41,dot(delta,delta)));
        float wake=close*(1.-smoothstep(.07,2.23,dot(late,late)));
        bend+=touch*delta*inversesqrt(.019+dot(delta,delta))*1.09+.56*wake*dragWake.zw;
        press=.64*touch+.24*wake;
        glow+=.32*wake;
        for(int i=0;i<6;i++){
          vec4 hit=gust[i];
          float age=clock-hit.z;
          if(age<0. || age>2.6) continue;
          vec2 away=root.xz-hit.xy;
          float r=length(away);
          float t=age-r*.21;
          float influence=hit.w*(1.-smoothstep(.08,.72+3.15*hit.w,r));
          float life=influence*smoothstep(-.08,.13,t)*(1.-smoothstep(.27,2.1,t));
          float recoil=life*cos(9.*t)*(1.-smoothstep(.08,1.02,t));
          bend+=away*(recoil*.83/(.045+r));
          press+=.24*max(0.,recoil);
          glow=max(glow,life);
        }
        `:''}
        if(hinge<-.5){
          p*=smoothstep(-.18,.37,sin(a*4.13-root.x))*(1.-smoothstep(8.,13.,d))*(.12+.88*unfurl);
        } else if(hinge>0. || (tint.w==0. && p.y>.72)){
          float rest=.22+.13*sin(a*7.1+root.x*.53);
          float open=mix(rest,1.06,clamp(glow*.35+unfurl,0.,1.));
          p.xz=vec2(.063,0.)+(p.xz-vec2(.063,0.))*open;
          p.y-=max(0.,hinge)*(1.-open)*.46;
        }
        float wilt=(1.-unfurl)*height;
        p.xz*=1.-.32*wilt;
        p.y-=wilt*(.29+.44*smoothstep(.1,.9,height));
        p.x+=wilt*(.24+.39*height+.11*sin(a*3.));
        vec2 v=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
        float opacity=(1.-smoothstep(33.,44.,d))*smoothstep(.28,1.05,d);
        float weight=height*height*(.24+.76*unfurl);
        vec3 world=root+vec3(v.x+bend.x*weight,p.y-min(.77,press)*weight,v.y+bend.y*weight)*anchor.w*opacity;
        colour=tint.rgb*mix(vec3(1.),pigment.rgb,tint.w)*light;
        colour=mix(dot(colour,vec3(.29,.64,.07))*vec3(.77,.48,.23),colour,unfurl);
        colour*=.84+.16*unfurl+.16*wind*(.024+.976*unfurl)+.26*height+.54*glow;
        colour+=vec3(.021,.018,.048)*(1.-light*.8)+vec3(.34,.17,.037)*glow*height;
        brushUV=world.xz*.54+world.y*vec2(.17,.42);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform sampler2D oil;
      varying vec3 colour;
      varying vec2 brushUV;
      void main(){
        vec3 paint=texture2D(oil,brushUV).rgb;
        vec3 c=colour*(.55+.93*paint.g+.27*(paint.r-paint.b));
        c+=vec3(.085,.052,.014)*smoothstep(.62,.93,paint.r);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function* meadow(world:MonetWorld) {
  // Independent seed. Neither a revised flower bed nor a new footpath can
  // displace a tree, memory, lily or other registered part of the painting.
  let seed=1877;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=(palette:number[])=>palette[Math.floor(random()*palette.length)];
  const reds=[0xec384a,0xfc5850,0xdc2351,0xff886a,0xfc577b,0xfd9055];
  const pinks=[0xe5578c,0xff8aad,0xffb1bf,0xd63980,0xffede2];
  const creams=[0xfff4da,0xfffefd,0xfffedd,0xffdc54,0xffbd39];
  const purples=[0x6654e3,0xa884ff,0x7261d4,0x817fff,0xcbb4ff];
  const blues=[0x73abfd,0x706ce3,0x4865d2,0x91a0fc];
  const cool=[0x387555,0x549052,0x4e895e,0x397965,0x799c43];
  const sun=[0x749639,0x8dac46,0xb5b942,0xc8c55d,0x7eaa5c];
  const cells:Cell[]=[],colour=new T.Color();
  const total=species.map(()=>0);
  const range=120/tile,steps=11;
  for(let iz=-range;iz<range;iz++) for(let ix=-range;ix<range;ix++){
    if(!(ix%2))yield;
    const rows=species.map(()=>[] as number[]);
    let low=Infinity,high=-Infinity;
    for(let j=0;j<steps*steps;j++){
      const x=tile*(ix+(j%steps+random())/steps),z=tile*(iz+(Math.floor(j/steps)+random())/steps);
      const y=world.surfaceHeight(x,z);
      if(y<.089 || abs(x)<10.58 && abs(z)<1.59 || mooring(x,z) ||
        (abs(z-studio.z)<4.8 && abs(x-studio.x)<9.62) ||
        (abs(x-studio.x)<1.57 && abs(z-studio.z)<6.36) ||
        (x-tea.x)**2+(z-tea.z)**2<13.8 || (x-journal.x)**2+(z-journal.z)**2<.79 ||
        crossings.some(b=>abs(z-b.z)<1.57 && abs(x-b.x)<11.17)) continue;
      const lane=path(x,z),border=smoothstep(lane+random()*.47,.79,1.64);
      if(border<.01) continue;
      // Use the rendered terrain under both edges of a tuft. A central
      // difference alone misses the crest of a steep bank.
      const reach=.16;
      const dx=max(abs(world.surfaceHeight(x+reach,z)-y),abs(world.surfaceHeight(x-reach,z)-y));
      const dz=max(abs(world.surfaceHeight(x,z+reach)-y),abs(world.surfaceHeight(x,z-reach)-y));
      const steep=dx*dx+dz*dz>(.7*reach)**2;
      if(!steep) {low=min(low,y);high=max(high,y);}
      // Sweeping bands with smaller pockets of a second species. Increase
      // the vertical rhythm between orchard rows and along gravel edges.
      const band=sin(x*.29+z*.48+1.42*sin(z*.26))+.68*cos(x*.58-z*.32);
      const island=cos(x*.73+z*.34)+.73*sin(z*.83-x*.28)+.34*cos(x*2.13+z*1.4);
      const bed=abs(z+45)<3.29 && abs(x-54)<11;
      const verge=1-smoothstep(lane,1.6,3.6);
      const patch=.53+.47*sin(.41*x+.31*z+.86*cos(x*.45));
      const light=.73+.34*patch+.24*random();
      const plant=(kind:number,h:number,tone:number)=>{
        // Draw both randoms even on the narrow bare patch under an artefact.
        // The surrounding meadow, picking cells and later seeds stay stable.
        const size=h*(.75+.48*random())*border,yaw=random()*PI*2;
        if(steep || nearClue(pondClues,x,z,1.55)) return;
        colour.setHex(tone).multiplyScalar(light);
        rows[kind].push(x,y-.026,z,size,colour.r,colour.g,colour.b,yaw);
        total[kind]++;
      };
      plant(grass,.78+.27*patch+.11*island,pick(random()<patch?sun:cool));
      if((island<-.92 && random()<.5) || (bed && random()<.23) || (y<.22 && random()<.32)) {
        plant(hosta,.68+random()*.51,pick(cool));
      }
      if(!bed && random()>.44+.19*island+.25*verge+.13*patch) continue;
      const drift=band+.43*(random()-.5);
      if(drift<-.35) plant(lupin,.94+.24*patch,pick(island>.2?purples:blues));
      else if(drift>.37) plant(poppy,.69+.44*patch,pick(z>0||x>28?pinks:reds));
      else plant(daisy,.49+.26*patch,pick(creams));
    }
    if(!rows[0].length) continue;
    const centre=new T.Vector3((ix+.5)*tile,(low+high)/2,(iz+.5)*tile);
    const data=rows.map(r=>new Float32Array(r));
    world.meadow.add(ix,iz,data);
    cells.push({sphere:new T.Sphere(centre,hypot(tile*.7072,(high-low)/2)+1.72),rows:data,level:0});
  }
  // Pack only visible 6 m cells. Each copy transfers eight floats per plant
  // with one contiguous set per cell. Nothing moves on the CPU in a still view.
  const batches:{mesh:T.Mesh<T.InstancedBufferGeometry>;buffer:T.InstancedInterleavedBuffer;kind:number;level:number}[]=[];
  for(const level of [1,2]){
    const material=petals(world,level===1);
    for(const [kind,name] of species.entries()){
      yield;
      const geo=specimen(kind,level===1);
      const capacity=(level===1?8:18)**2*steps*steps;
      const buffer=new T.InstancedInterleavedBuffer(new Float32Array(8*capacity),8).setUsage(T.DynamicDrawUsage);
      geo.setAttribute('anchor',new T.InterleavedBufferAttribute(buffer,4,0));
      geo.setAttribute('pigment',new T.InterleavedBufferAttribute(buffer,4,4));
      geo.instanceCount=0;
      const mesh=new T.Mesh(geo,material);
      mesh.name=name+(level===1?' · 花径':' · 远坡');
      mesh.userData.planted=total[kind];
      mesh.frustumCulled=false;
      world.group.add(mesh);
      batches.push({mesh,buffer,kind,level});
    }
  }
  const active:Cell[]=[];
  world.detail.cover((eye,frustum)=>{
    let dirty=false;
    active.length=0;
    for(const cell of cells) {
      const d=cell.sphere.center.distanceToSquared(eye);
      const level=d>49**2 || !frustum.intersectsSphere(cell.sphere)?0:d<13**2?1:2;
      if(level!==cell.level)dirty=true;
      cell.level=level;
      if(level)active.push(cell);
    }
    if(!dirty)return;
    for(const {mesh,kind,level,buffer} of batches){
      let j=0;
      for(const c of active)if(c.level===level){
        const src=c.rows[kind];
        buffer.array.set(src,j);j+=src.length;
      }
      mesh.geometry.instanceCount=j/8;
      mesh.visible=j>0;
      if(!j)continue;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0,j);
      buffer.needsUpdate=true;
    }
  });
}

// Retain the compact per-cell planting buffers for picking and foot contact.
// An impulse starts among the actual flowers, even in a sparse clearing.
export class MeadowTouch {
  private beds=new Map<number,Float32Array[]>();
  private cursor=0;
  private readonly origin=Array.from({length:6},()=>new T.Vector3());
  private readonly dyes=new Array<number>(6);
  private readonly a=new T.Vector3();
  private readonly b=new T.Vector3();
  private readonly head=new T.Vector3();
  private readonly colour=new T.Color();
  private nectar=0;
  constructor(private garden:MonetWorld) {}
  add(ix:number,iz:number,rows:Float32Array[]) { this.beds.set(ix+iz*64,rows); }
  clear() { this.beds.clear();this.reset(); }
  reset() {
    for(const v of this.garden.light.gust.value)v.z=-100;
    this.nectar=0;
  }
  private find(x:number,z:number,range:number,ray?:T.Ray,visitor?:T.Vector3) {
    const l=Math.floor((x-range)/tile),r=Math.floor((x+range)/tile);
    const t=Math.floor((z-range)/tile),b=Math.floor((z+range)/tile);
    let best=ray?Infinity:range*range,found=false;
    for(let i=l;i<=r;i++) for(let j=t;j<=b;j++){
      const bed=this.beds.get(i+64*j);
      if(!bed)continue;
      for(let kind=poppy;kind<=lupin;kind++){
        const row=bed[kind];
        for(let k=0;k<row.length;k+=8){
          if(row[k+3]<.27)continue;
          const p=this.a.set(row[k],row[k+1]+row[k+3]*(kind===lupin?.81:.74),row[k+2]);
          let d=(p.x-x)**2+(p.z-z)**2;
          if(ray){
            if(p.distanceToSquared(visitor!)>10**2 || ray.distanceSqToPoint(p)>(.07+row[k+3]*.15)**2)continue;
            d=p.distanceToSquared(ray.origin);
          }
          if(d>=best)continue;
          this.head.copy(p);this.colour.fromArray(row,k+4);
          best=d;found=true;
        }
      }
    }
    return found;
  }
  tap(ray:T.Ray,visitor:T.Vector3) {
    if(!this.find(visitor.x,visitor.z,10,ray,visitor))return false;
    const p=this.head,d=ray.origin.distanceTo(p);
    if(this.garden.cameraDistance(ray.origin,ray.direction,d)<d-.35)return false;
    this.garden.dab(p,3.3);
    this.garden.pond.sound?.('pollen',this.cursor%5,.79);
    this.impulse(p.x,p.z,1.24,true);
    return true;
  }
  contact(p:T.Vector3,power:number,water=false) {
    if(!water && abs(this.garden.surfaceHeight(p.x,p.z)-p.y)>.28)return;
    if(!this.find(p.x,p.z,water?3.7:power>.8?2.47:1.57))return;
    this.impulse(p.x,p.z,power,false);
  }
  private impulse(x:number,z:number,power:number,tap:boolean) {
    const {gust,clock}=this.garden.light;
    const i=this.cursor++%gust.value.length;
    gust.value[i].set(x,z,clock.value,power);
    this.origin[i].copy(this.head);
    this.dyes[i]=this.colour.getHex();
    if(!tap && this.nectar<=0){
      this.nectar=power>.85?.45:1.18;
      this.garden.pond.sound?.('leaves',0,.24+.27*power);
    }
  }
  update(time:number,dt:number) {
    this.nectar-=dt;
    const {ink,touch,light}=this.garden;
    for(let i=0;i<this.origin.length;i++){
      const hit=light.gust.value[i],seed=this.origin[i],power=hit.w;
      const age=time-hit.z-.125*hypot(hit.x-seed.x,hit.y-seed.z);
      if(age<0 || age>2.64)continue;
      const strength=min(1,power),a=this.a,b=this.b;
      for(let j=0;j<5+power*9;j++) {
        const phase=2.4*j+1.3*i,t=age-.026*j;
        if(t<0)continue;
        const silk=j%3===0;
        const spread=(.13+strength*(.52+.45*sin(phase*7)**2))*t;
        a.set(seed.x+spread*cos(phase)+.26*t*t,seed.y,seed.z+spread*sin(phase)+.15*sin(t*6+phase));
        a.y+=silk?.78*t+.13*sin(phase+5*t):t*(1.26+.89*strength+.35*sin(phase))-1.29*t*t;
        const gap=a.y-this.garden.surfaceHeight(a.x,a.z);
        if(gap<=0)continue;
        const fade=smoothstep(t,0,.14)*(1-smoothstep(t,1.15,2.15))*smoothstep(gap,0,.24);
        if(silk){
          b.set(a.x+.035,a.y+.068,a.z+.024);
          ink.line(a,b,.041,0xfffad9,fade*.93);
          ink.line(b,b,.119,0xffdc81,fade*.36);
        } else {
          touch.wings.leaf(a,phase+t*3.45,cos(5*t+phase),(.047+.032*power)*fade,j%4?this.dyes[i]:0xffebca);
          ink.line(a,a,.091,0xffbb6f,fade*.38);
        }
      }
      if(power<.8 && i%3!==0)continue;
      const n=power>.86?2:1;
      for(let k=0;k<n;k++){
        const t=age-.19*k;
        if(t<0)continue;
        const yaw=i*3.883+k*2.9+t*1.77;
        const r=.37+t*.86;
        a.set(seed.x+r*sin(yaw),seed.y+.31+1.07*sin(t*1.14)+.13*sin(9*t),seed.z+r*cos(yaw));
        a.y=max(a.y,this.garden.surfaceHeight(a.x,a.z)+.28);
        const scale=smoothstep(t,0,.22)*(1-smoothstep(t,1.73,2.38));
        if(scale>0)touch.wings.butterfly(a,yaw+1.35,time+i+k*.46,.133*scale,(i+k)%2?0xffb25e:0x9be8ff);
      }
    }
  }
}
