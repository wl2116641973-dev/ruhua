import { type MissingStrokes } from '../art/MissingStrokes';
import { gilt, grainGLSL, pictureLights, plaster, woodwork } from '../shaders/GalleryFinish';
import { threshold } from '../shaders/threshold';
import { starCurrent } from './StarCurrent';
import { SolidField } from './SolidField';
import { Restoration } from '../gameplay/Restoration';
import * as THREE from 'three';
import type { GalleryPlaceholder } from '../types/manifest';

export const enterDuration = 4.8;
export const gardenDuration = 5.2;
export const portalStart = .60;
const centerY = 2.76;
const width = 4.75;
const height = 3.8;
const startingZ = 9.3;
const output = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export interface Exhibit {
  x:number;
  title:string;
  subtitle:string;
  texture:THREE.Texture;
  losses:MissingStrokes;
  palette:readonly {color:number}[];
  light:number;
}

type Display={
  previewAge?:number;
  x:number; light:number; canvas:THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  frame:THREE.InstancedMesh; repair:Restoration; losses:MissingStrokes;
};

export class GalleryScene {
  private readonly displays:Display[]=[];
  private readonly placeholderCenters:number[]=[];
  facingPlaceholder=false;
  private selected=0;
  private readonly tint={value:0};
  private readonly offset={value:0};
  private readonly house={value:0};
  readonly spill={value:0};
  private readonly lamps:{lamp:THREE.Light;level:number}[]=[];
  private readonly absoluteFoot=new THREE.Vector3();
  get index() { return this.selected; }
  get centerX() { return this.displays[this.selected].x; }
  exhibitX(index:number) { return this.displays[index].x; }
  get activeRepair() { return this.displays[this.selected].repair; }
  readonly solids=new SolidField();
  readonly restoration=new Restoration();
  private readonly repair:MissingStrokes['repair'];
  readonly group = new THREE.Group();
  private readonly canvas: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly silhouettes:THREE.Vector4[]=[];
  private readonly paintings: THREE.Group[] = [];
  private readonly corner=new THREE.Vector3();

  // Normalised space above the framed works intersecting a centred caption.
  // Use the same moving groups the gallery just rendered, including side works.
  clearSpaceAboveArt(camera:THREE.Camera,halfWidth:number) {
    let top=1;
    for(let i=0;i<this.paintings.length;i++) {
      const {z:w,w:h}=this.silhouettes[i];
      let left=Infinity,right=-Infinity,edge=1;
      for(let sx=-1;sx<=1;sx+=2) for(let sy=-1;sy<=1;sy+=2) {
        const p=this.corner.set(sx*w,sy*h,.11).applyMatrix4(this.paintings[i].matrixWorld).project(camera);
        if(Math.abs(p.z)>1) continue;
        left=Math.min(left,p.x);
        right=Math.max(right,p.x);
        edge=Math.min(edge,(1-p.y)/2);
      }
      if(left<=halfWidth && right>=-halfWidth) top=Math.min(top,edge);
    }
    return top;
  }
  private readonly ripple = { value: new THREE.Vector2(.52,.44) };
  private readonly petals: THREE.Mesh;
  readonly vista = new THREE.WebGLRenderTarget(1,1,{ depthBuffer:false });
  private readonly heroFrame: THREE.InstancedMesh;
  private readonly labels: THREE.Texture[] = [];
  private readonly dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly portal = { value: 0 };
  private readonly foot={value:new THREE.Vector3()};
  private readonly current=starCurrent(this.portal,this.foot,this.tint);
  private readonly hoverLight = new THREE.PointLight(0xffce6d, 0, 6);
  private hovered = -1;
  private readonly localRay=new THREE.Ray();
  private readonly inverse=new THREE.Matrix4();
  private glow = 0;

  constructor(paintingTexture: THREE.Texture, placeholders: GalleryPlaceholder[] = [], losses:MissingStrokes, additions:Exhibit[]=[]) {
    this.repair=losses.repair;
    this.group.name = '静夜展厅';
    this.group.add(this.restoration.ink.mesh,this.current);
    const source = paintingTexture.image;
    const ratio = source?.width && source.height ? source.width / source.height / (width / height) : 1;
    const crop = paintingTexture.repeat.set(Math.min(1,1/ratio), Math.min(1,ratio));
    paintingTexture.offset.set((1-crop.x)/2,(1-crop.y)/2);
    this.group.add(new THREE.HemisphereLight(0xcad8ff, 0x967a61, .86));
    // A single floor pass projects all the pictures, including their independent wet edges.
    const maps:Record<string,THREE.IUniform>={};
    additions.forEach(({texture,losses},i)=>{
      maps['art'+i]={value:texture};
      maps['chip'+i]={value:losses.texture};
      maps['wet'+i]=losses.repair;
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 18.1), new THREE.ShaderMaterial({
      uniforms: { ...maps, uSpill:this.spill,uHouse:this.house,uDawn:this.tint,uAnchor:this.foot,uCenterX:this.offset,uLoss:{value:losses.texture}, uArt: { value: paintingTexture }, uCrop: { value: crop }, uRepair:this.repair },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 w=modelMatrix*vec4(position,1.);
          vWorld=w.xyz;
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      fragmentShader: `
        ${grainGLSL}
        uniform sampler2D uArt,uLoss;
        ${additions.map((_,i)=>`uniform sampler2D art${i},chip${i}; uniform float wet${i};`).join('\n')}
          uniform vec2 uCrop;
        uniform float uRepair,uHouse,uDawn,uCenterX,uSpill;
        uniform vec3 uAnchor;
        varying vec3 vWorld;
        vec3 brushLight(vec2 p,float source,vec3 cool,vec3 warm,float grain,float grit) {
          float z=p.y/6.05;
          float x=p.x-mix(source,-1.06,smoothstep(-.1,1.12,z));
          x+=.24*sin(7.*z+source)+.08*(grit-.5);
          float head=1.22*smoothstep(-.09,.92,uSpill)-z+.055*(grain-.5);
          float wash=smoothstep(-.12,.1,head)*(1.-smoothstep(.12,.84,head));
          float band=x/(1.26-.72*clamp(z,0.,1.));
          float hair=.5+.5*sin(46.*band+3.*grit+1.2*grain);
          float stroke=exp(-3.2*band*band)*(.25+grit*.6+grain*.35);
          float foil=exp(-46.*pow(abs(band+.21+.13*sin(z*9.)),2.))*(.24+.76*hair);
          return (cool*stroke+warm*foil)*wash*(1.-smoothstep(.77,1.,uSpill))*smoothstep(0.,.15,uSpill);
        }
        void main() {
          vec3 ray=vWorld-cameraPosition;
          vec3 mirror=vWorld+vec3(ray.x,-ray.y,ray.z)*(-vWorld.z/min(-.001,ray.z));
          // Compress the diffuse reflection into the narrow strip of visible floor.
          mirror.y*=1.46;
          vec2 st=(mirror.xy-vec2(0.,2.76))/vec2(4.75,3.8)+.5;
          // Satin limestone. Sample a wider cone as the reflected point
          // leaves the wall, keeping the grouting crisp at grazing angles.
          vec2 p=vWorld.xz;
          vec2 tile=p/1.84+.5;
          vec2 distanceToEdge=(.5-abs(fract(tile)-.5))*1.84;
          float footprint=length(fwidth(p));
          float seam=1.-smoothstep(.001,.009+.24*footprint,min(distanceToEdge.x,distanceToEdge.y));
          float slab=speck(floor(tile));
          vec2 bed=p+slab*8.;
          float grit=tooth(bed*4.);
          float grain=tooth(bed*vec2(22.,54.));
          float strata=tooth(bed*vec2(1.6,3.1)+grit*.55);
          float vein=1.-smoothstep(.009,.057+.21*footprint,abs(strata-.5+.076*grain));
          float polish=.64+.28*slab+.14*grit;
          float fresnel=pow(1.-abs(normalize(ray).y),3.);
          float blur=2.75+2.*(1.-polish)+smoothstep(.5,3.6,mirror.y);
          vec2 ripple=vec2(grit-.5,grain-.5)*vec2(.009,.021);
          st+=ripple;
          vec3 rgb=vec3(.016,.026,.034)*(.46+.59*polish+.36*strata+.16*grain+.15*vein);
          float imageWeight=(.59+.98*fresnel)*polish*step(ray.z,0.);
          vec2 mask=1.-smoothstep(vec2(.41),vec2(.57),abs(st-.5));
          st=.5+(st-.5)*uCrop;
          vec3 reflection=2.*textureLod(uArt,st,blur).rgb;
          vec4 chip=texture2D(uLoss,vec2(st.x,1.-st.y));
          reflection=mix(reflection,vec3(0.),chip.a*smoothstep(uRepair-.01,uRepair+.01,chip.b));
          rgb+=reflection*mix(.119,.16,uRepair)*mask.x*mask.y*imageWeight;
          ${additions.map(({x},i)=>`{
            vec2 uv=(mirror.xy-vec2(${x.toFixed(4)},2.76))/vec2(4.75,3.8)+.5;
            uv+=ripple;
            vec2 veil=1.-smoothstep(vec2(.41),vec2(.57),abs(uv-.5));
            vec4 hole=texture2D(chip${i},vec2(uv.x,1.-uv.y));
            vec3 glint=2.*textureLod(art${i},uv,blur).rgb;
            rgb+=glint*mix(.096,.132,wet${i})*veil.x*veil.y*imageWeight*
              (1.-hole.a*smoothstep(wet${i}-.01,wet${i}+.01,hole.b));
            vec2 delta=vWorld.xz-vec2(${x.toFixed(4)},0.);
            rgb+=vec3(.026,.047,.037)*exp(-.19*dot(delta,delta));
          }`).join('\n')}
          float gleam=exp(-.52*min(mirror.x*mirror.x,pow(abs(mirror.x-5.75),2.)));
          if(uSpill>0. && uSpill<1.) {
            rgb+=brushLight(p,0.,vec3(.028,.087,.28),vec3(.56,.32,.07),grain,grit);
            rgb+=brushLight(p,5.75,vec3(.018,.163,.146),vec3(.39,.146,.18),grain,grit);
          }
          rgb+=vec3(.134,.086,.039)*imageWeight*gleam*exp(-1.37*abs(mirror.y-5.37))*(.58+.94*grit);
          rgb*=1.-.5*seam;
          float border=min(abs(abs(vWorld.x)-7.85),abs(abs(vWorld.z-7.)-6.15));
          rgb+=vec3(.16,.094,.032)*(1.-smoothstep(.009,.026,border));
          vec2 seat=max(abs(vec2(abs(vWorld.x)-4.8,vWorld.z-6.4))-vec2(1.52,.38),0.);
          rgb*=1.-.92*exp(-3.6*length(seat));
          rgb+=vec3(.018,.012,.008)*exp(-.21*pow(abs(vWorld.z-9.),2.))*(.6+.83*grit);
          rgb+=vec3(.048,.033,.017)*exp(-.19*dot(vWorld.xz,vWorld.xz));
          if(uHouse>0.){
            vec2 d=vWorld.xz-vec2(uAnchor.x+uCenterX,uAnchor.z);
            float r=length(d);
            vec3 spill=mix(vec3(.082,.29,.8),vec3(.44,.9,.67),uDawn);
            rgb*=1.-.53*uHouse;
            rgb+=uHouse*spill*(.16+.11*grain+.04*cos(21.*r-6.*uAnchor.y))*exp(-1.46*r*r);
          }
          gl_FragColor=vec4(rgb,1.);
          ${output}
        }
      `,
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 5.05;
    this.group.add(floor);
    this.hoverLight.position.set(0, centerY, 2);
    this.group.add(this.hoverLight);
    this.heroFrame = this.frame(0, width, height, true);
    const face = new THREE.ShaderMaterial({
      toneMapped: false,
      uniforms: {
        uLoss:{value:losses.texture}, uArt: { value: paintingTexture }, uCrop: { value: crop }, uVista: { value: this.vista.texture },
        uRippleCenter:this.ripple, uHouse:this.house, uPreview:{value:0},
        uCenter:{value:0},uDawn:{value:0},uPortalOpen: { value: 0 }, uRepair:this.repair, uEnter:this.portal,
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec4 vClip;
        void main() {
          vUv=uv;
          vClip=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_Position=vClip;
        }
      `,
      fragmentShader:threshold,
    });
    this.canvas = new THREE.Mesh(new THREE.PlaneGeometry(width, height), face);
    this.petals = this.createPetals();
    this.paintings[0].add(this.canvas,this.petals);
    this.plaque(0, .34, '星 月 夜', 'VINCENT VAN GOGH     ·     1889', 1.62);
    this.displays.push({x:0,canvas:this.canvas,frame:this.heroFrame,light:0xffce6d,repair:this.restoration,losses});
    for(const item of additions) {
      const {texture,losses,x,light}=item;
      const frame=this.frame(x,width,height,true);
      const repair=new Restoration(losses,item.palette,x);
      this.group.add(repair.ink.mesh);
      const material=new THREE.ShaderMaterial({
        vertexShader:face.vertexShader,fragmentShader:face.fragmentShader,toneMapped:false,
        uniforms:{...face.uniforms,uPreview:{value:0},uArt:{value:texture},uLoss:{value:losses.texture},uRepair:losses.repair,
          uCenter:{value:x},uDawn:{value:1},uCrop:{value:new THREE.Vector2(1,1)},uEnter:{value:0},uPortalOpen:{value:0}},
      });
      const canvas=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material);
      this.paintings.at(-1)!.add(canvas);
      this.displays.push({x,light,canvas,frame,repair,losses});
      this.plaque(x,.34,item.title,item.subtitle,1.97);
    }
    const positions = [-4.68, 4.68].filter(x=>!additions.some(a=>Math.abs(x-a.x)<4));
    placeholders.slice(0, positions.length).forEach((p, i) => {
      const x = positions[i], w = 2.08, h = 2.38;
      this.placeholderCenters.push(x);
      this.frame(x, w, h, false);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.ShaderMaterial({
        uniforms: { uSize: { value: new THREE.Vector2(w,h) } },
        vertexShader: `
          varying vec2 vUv;
          void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
        `,
        fragmentShader: `
          varying vec2 vUv;
          uniform vec2 uSize;
          void main(){
            vec2 p=(vUv-.5)*uSize;
            vec2 edge=uSize*.5-abs(p);
            float recess=smoothstep(.0,.115,min(edge.x,edge.y));
            float pool=exp(-1.7*dot(p-vec2(0.,.52),p-vec2(0.,.52)));
            vec2 thread=floor(p*vec2(69.,83.));
            vec2 fiber=fract(sin(thread)*4351.6)-.5;
            float linen=dot(fiber,1.-smoothstep(vec2(.005),vec2(.021),fwidth(p)));
            vec3 ink=vec3(.008,.012,.02)+vec3(.014,.011,.006)*pool;
            gl_FragColor=vec4(ink*(.44+.56*recess)*(1.+.14*linen),1.);
            ${output}
          }
        `,
      }));
      panel.position.z = -.075;
      this.paintings.at(-1)!.add(panel);
      this.plaque(x, centerY-h/2-.34, p.title, p.subtitle, 1.38, true);
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(44,13),plaster(this.house,this.silhouettes));
    wall.position.set(0,6.5,-.5);
    this.group.add(wall,pictureLights(this.house,this.silhouettes));
    this.buildHall(Math.max(9,...additions.map(d=>Math.abs(d.x)+3.25)));
    this.dust = this.createDust();
    this.group.add(this.dust);
    this.group.traverse(lamp=>{
      if(lamp instanceof THREE.Light && lamp!==this.hoverLight)
        this.lamps.push({lamp,level:lamp.intensity});
    });
  }

  near(p:THREE.Vector3) { return Math.abs(p.x-this.centerX)<=2.84 && p.z<=4.35; }

  // Only plan on a click. The long faces are clear from these eight corners.
  route(start:THREE.Vector3,index:number,radius:number) {
    const goal=new THREE.Vector3(this.exhibitX(index)-1.06,0,3.25);
    const clear=(a:THREE.Vector3,b:THREE.Vector3)=>{
      if(this.solids.sweepClear(a,b,radius)) return true;
      // The conservative sweep squares off the corners. For two legal
      // endpoints outside a seat, the closest approach is either an endpoint
      // or the projection of a corner onto the segment. Check tangency exactly.
      if(!this.solids.sweepClear(a,b,0)) return false;
      const dx=b.x-a.x,dz=b.z-a.z,len2=dx*dx+dz*dz;
      if(!len2) return true;
      let blocked=false;
      this.solids.visitFootprints((x,z,w,d)=>{
        if(blocked) return;
        for(const u of [x-w-a.x,x+w-a.x]) for(const v of [z-d-a.z,z+d-a.z]) {
          const t=(u*dx+v*dz)/len2;
          if(t>0 && t<1 && Math.hypot(u-t*dx,v-t*dz)<radius-1e-6) blocked=true;
        }
      });
      return !blocked;
    };
    if(clear(start,goal)) return [goal];
    const nodes=[start];
    for(const x of [-7.35,-2.25,2.25,7.35])
      for(const z of [5.02,7.78]) nodes.push(new THREE.Vector3(x,0,z));
    const end=nodes.push(goal)-1;
    const cost=nodes.map(()=>Infinity),prev=nodes.map(()=>-1),visited=new Set<number>();
    cost[0]=0;
    // Dijkstra on the visible segments. Never fall back to crossing a seat.
    for(;;) {
      let next=-1;
      for(let i=0;i<nodes.length;i++)
        if(!visited.has(i) && cost[i]<(cost[next]??Infinity)) next=i;
      if(next<0) return;
      if(next===end) break;
      visited.add(next);
      for(let i=1;i<nodes.length;i++) {
        if(visited.has(i)) continue;
        const distance=cost[next]+nodes[next].distanceTo(nodes[i]);
        if(distance<cost[i] && clear(nodes[next],nodes[i])) {
          cost[i]=distance;
          prev[i]=next;
        }
      }
    }
    const path=[];
    for(let i=end;i>0;i=prev[i]) path.unshift(nodes[i]);
    return path;
  }

  focus(p:THREE.Vector3,direction:THREE.Vector3) {
    const gaze=direction.z<-.25 ? p.x-p.z*direction.x/direction.z : p.x;
    let best=Infinity, index=0;
    this.displays.forEach(({x},i)=>{
      const distance=Math.abs(p.x-x);
      const score=distance+(p.z>4.35 ? 1.4 : .2)*Math.min(6,Math.abs(gaze-x))
        +(distance>2.84 && p.z<=4.35 ? 10 : 0);
      if(score<best) { best=score; index=i; }
    });
    this.select(index);
    this.proximity=this.near(p);
    // Retain the nearest playable exhibit for travel and saved progress.
    this.facingPlaceholder=!this.proximity && this.placeholderCenters.some(x=>
      Math.abs(p.x-x)<1.8 && Math.abs(gaze-x)<2.84);
    return index;
  }
  private proximity=false;
  select(index:number) {
    if(index===this.selected || !this.displays[index]) return;
    this.resetPortal();
    this.displays[this.selected].canvas.material.uniforms.uEnter={value:0};
    this.selected=index;
    this.tint.value=index===0 ? 0 : 1;
    const display=this.displays[index];
    display.canvas.material.uniforms.uEnter=this.portal;
    this.offset.value=display.x;
    display.canvas.parent!.add(this.petals);
    this.dust.position.x=this.current.position.x=this.hoverLight.position.x=display.x;
    this.hoverLight.color.setHex(display.light);
    this.glow=0;
    this.ripple.value.set(.52,.44);
  }
  resetPortal() {
    this.portal.value=0;
    const u=this.displays[this.selected].canvas.material.uniforms;
    u.uPortalOpen.value=this.house.value=0;
    for(const {lamp,level} of this.lamps) lamp.intensity=level;
    this.petals.visible=this.current.visible=false;
  }

  // One instanced joinery batch for the panelling, reveals, rails and seats.
  private buildHall(half:number) {
    const walls=0x354053,oak=0xb48058,bronze=0xb98d52,trim=0x697181;
    const room=new THREE.InstancedMesh(new THREE.BoxGeometry(),woodwork(this.house),256);
    room.name='静夜展厅 · 石膏线、胡桃木长凳与黄铜嵌条';
    const m=new THREE.Matrix4(),tint=new THREE.Color();
    let n=0;
    const box=(color:number,x:number,y:number,z:number,w:number,h:number,d:number)=>{
      m.makeScale(w,h,d).setPosition(x,y,z);
      room.setMatrixAt(n,m);
      room.setColorAt(n++,tint.setHex(color));
    };

    box(0x444b5b,0,7.55,7,2*half,.2,15);
    this.solids.box(0,-.48,-1,8,2*half+2,1.26);
    this.solids.box(0,14.4,-1,8,2*half+2,1.12);
    for(const sign of [-1,1]) {
      const x=sign*4.8;
      box(walls,sign*half,3.75,7,.4,7.5,15);
      this.solids.box(sign*half,7,-1,8,.98,16);
      this.solids.box(x,6.4,0,.56,3.36,.96);
      for(const dz of [-.33,-.165,0,.165,.33])
        box(oak,x,.51,6.4+dz,3.36,.092,.154);
      for(const dx of [-1.27,1.27]) {
        box(0x241e21,x+dx,.23,6.4,.13,.46,.75);
        box(bronze,x+dx,.052,6.4,.18,.063,.81);
      }
      box(bronze,x,.422,6.4,3.19,.055,.69);
      for(const z of [.12,3.52,6.92,10.32,13.72]) {
        box(trim,sign*(half-.32),3.43,z,.22,6.86,.29);
        for(const y of [.42,5.94,6.18]) box(bronze,sign*(half-.39),y,z,.3,.067,.44);
      }
      for(const y of [.18,.394,5.88,6.02,6.38,6.53]) {
        const thin=y===.394 || y===6.02;
        box(thin ? bronze : trim,sign*(half-.315),y,6.8,.28,thin ? .025 : .135,14.5);
        if(sign<0) box(thin ? bronze : trim,0,y,-.368,2*half-.4,thin ? .025 : .135,.28);
      }
      for(const dx of [3.05,8.53]) {
        box(trim,sign*dx,3.17,-.399,.16,5.42,.19);
        box(bronze,sign*dx,3.17,-.291,.023,5.42,.029);
      }
      for(const z of [3.1,7.3,11.5]) {
        box(0x1c2130,sign*4.45,7.27,z,8.9,.27,.3);
        box(bronze,sign*4.375,7.118,z,8.75,.035,.095);
      }
      const pool=new THREE.PointLight(0xffdfb1,34,10,2);
      pool.position.set(sign*5.4,4.15,8.7);
      this.group.add(pool);
    }
    for(const {x,z:radius} of this.silhouettes) {
      for(const sign of [-1,1]){
        const pin=x+sign*radius*.235;
        box(bronze,pin,5.49,-.109,.032,.039,.773);
        box(0x493622,pin,5.49,-.458,.135,.16,.082);
      }
      box(0x695030,x,5.457,.236,.738*radius,.102,.209);
      box(bronze,x,5.409,.245,.75*radius,.021,.199);
      box(0x161926,x,7.15,2.1,.25,.58,.32);
      box(bronze,x,6.85,2.1,.27,.045,.34);
    }
    box(walls,0,3.75,14.3,2*half,7.5,.4);
    for(const y of [.18,.394,5.88,6.02,6.38,6.53]) {
      const thin=y===.394 || y===6.02;
      box(thin ? bronze : trim,0,y,13.97,2*half-.4,thin ? .025 : .135,.28);
    }
    for(const x of [-5.8,-3.1,0,3.1,5.8]) {
      for(const side of [-1,1]) box(trim,x+side*1.14,3.14,13.855,.041,4.75,.065);
      for(const y of [.77,5.51]) box(trim,x,y,13.855,2.32,.041,.065);
    }
    room.count=n;
    this.group.add(room);
  }

  private frame(x: number, w: number, h: number, hero: boolean) {
    const spot = new THREE.SpotLight(0xffe7bf, hero ? 93 : 23, 10, hero ? .70 : .48, .87, 2);
    spot.position.set(x, 6.9, 2.1);
    spot.target.position.set(x, centerY+.48, -.4);
    this.group.add(spot, spot.target);
    const s = hero ? 1 : .49;
    const rails: [number,number,number,number][] = [
      [.115, .236, -.126, 0x381f13], [.018,.036,.042,0xfde19b],
      [.068,.056,.016,0x92612b], [.116,.031,.052,0xe0ad5a],
      [.16,.052,.009,0x5f361c], [.208,.059,.061,0xce944b],
    ];
    this.silhouettes.push(new THREE.Vector4(x,centerY,w/2+.237*s,h/2+.237*s));
    const border = new THREE.InstancedMesh(new THREE.BoxGeometry(),gilt(this.house,hero),rails.length*4);
    const item = new THREE.Object3D();
    let index = 0;
    for (const [d, thickness, z, color] of rails) {
      for (const sign of [-1,1]) {
        for (const side of [true,false]) {
          item.position.set(side ? sign*(w/2+d*s) : 0, side ? 0 : sign*(h/2+d*s), z*s);
          item.scale.set(side ? thickness*s : w+(2*d+thickness)*s,
            side ? h+(2*d-thickness)*s : thickness*s, (z<0 ? .31 : .095)*s);
          item.updateMatrix();
          border.setMatrixAt(index,item.matrix);
          border.setColorAt(index++,new THREE.Color(color).multiplyScalar(hero ? 1 : .33));
        }
      }
    }
    const painting = new THREE.Group();
    painting.position.set(x,centerY,0);
    painting.add(border);
    this.paintings.push(painting);
    this.group.add(painting);
    return border;
  }

  private plaque(x: number, y: number, title: string, subtitle: string, w: number, muted = false): void {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 160;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const lacquer=ctx.createLinearGradient(0,0,0,160);
    lacquer.addColorStop(0,'#423930'); lacquer.addColorStop(.27,'#29262a'); lacquer.addColorStop(1,'#17181f');
    ctx.fillStyle=lacquer;
    ctx.fillRect(0,0,c.width,c.height);
    ctx.strokeStyle=muted?'#55462b':'#9d7951';
    ctx.lineWidth=3;
    ctx.strokeRect(4,4,c.width-8,c.height-8);
    ctx.textAlign = 'center';
    ctx.fillStyle = muted ? '#a18a5e' : '#e8d5ad';
    ctx.font = '54px "Songti SC", SimSun, serif';
    ctx.fillText(title,384,67);
    ctx.fillStyle = muted ? '#827353' : '#b4a58d';
    ctx.font = '29px Georgia, serif';
    ctx.fillText(subtitle,384,126);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    this.labels.push(map);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w,w*160/768),new THREE.MeshBasicMaterial({ map }));
    plate.position.set(x,y,muted ? -.36 : -.19);
    this.group.add(plate);
  }

  private createPetals() {
    // One instanced draw. Release time follows the expanding wave across the painting.
    const strip = new THREE.PlaneGeometry(1,1,12,2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(strip.index);
    geo.setAttribute('position',strip.attributes.position);
    geo.setAttribute('uv',strip.attributes.uv);
    geo.instanceCount = 112;
    const seeds = new Float32Array(geo.instanceCount*4);
    let seed = 1889;
    for (let i=0;i<seeds.length;i++) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      seeds[i] = seed/4294967296;
    }
    geo.setAttribute('aSeed',new THREE.InstancedBufferAttribute(seeds,4));
    const material = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
      uniforms:{uEnter:this.portal,uRippleCenter:this.ripple,uDawn:this.tint},
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uEnter,uDawn;
        uniform vec2 uRippleCenter;
        varying vec2 vUv;
        varying float vFade,vSeed,vLight;
        void main(){
          vec2 origin=(aSeed.xy-.5)*vec2(4.48,3.56);
          vec2 touch=(uRippleCenter-.5)*vec2(4.75,3.8);
          float start=.014+min(.25,length(origin-touch)*.102)+.082*aSeed.z;
          float t=max(0.,(uEnter-start)/(1.-start));
          float angle=t*(2.7+2.4*aSeed.z)*(1.-.89*uDawn);
          float c=cos(angle),s=sin(angle);
          vec2 center=mix(touch,vec2(0.),smoothstep(0.,.54,t));
          vec2 p=center+mat2(c,s,-s,c)*(origin-touch)*(1.-.62*t);
          p+=t*vec2(.54*sin(aSeed.z*31.+t*5.),.72*cos(aSeed.w*32.+t*4.));
          float z=.04+t*(.7+5.2*aSeed.w)+t*t*1.36;
          if(uDawn>.5) {
            p=origin+vec2(t*(1.6+.83*aSeed.z)-.43*sin(t*8.+aSeed.w*6.),
              1.28*t+.41*sin(t*7.+aSeed.w*13.)) * smoothstep(0.,.24,t);
            z*=.80;
          }
          float spin=atan(origin.y-touch.y,origin.x-touch.x)+1.57+angle+t*3.*aSeed.w;
          float roll=aSeed.w*21.+t*(4.+aSeed.z*5.);
          float x=position.x*2., bow=1.-x*x;
          float y=(.36*position.y+.23)*bow+.052*sin(x*5.+roll);
          if(uDawn>.5){
            // Cup the petal across the midrib. Retain its pale, turned tip
            // even while the leaf rolls edge-on in the breeze.
            y=(position.y*.99+.15)*pow(max(0.,bow),.72)+.21*x*x+.08*x;
            spin=.52*sin(roll)+aSeed.x*6.28+t*3.;
          }
          vec2 stroke=vec2(x,y*cos(roll));
          float size=(.041+.115*aSeed.z)*smoothstep(.0,.09,t);
          p+=size*mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*stroke;
          vec4 eye=modelViewMatrix*vec4(p,z+size*y*sin(roll),1.);
          gl_Position=projectionMatrix*eye;
          vUv=uv;
          vSeed=aSeed.z;
          vLight=.68+.44*abs(cos(roll));
          vFade=smoothstep(0.,.04,t)*smoothstep(.75,2.21,-eye.z)*(1.-smoothstep(.69,.93,uEnter));
        }
      `,
      fragmentShader: `
        uniform float uDawn;
        varying vec2 vUv;
        varying float vFade,vSeed,vLight;
        void main(){
          vec3 paint=vSeed<.25 ? vec3(.025,.27,.94) : vSeed<.5 ? vec3(1.,.59,.042) :
                     vSeed<.75 ? vec3(.053,.084,.64) : vec3(1.,.87,.59);
          if(uDawn>.5){
            vec3 base=vSeed<.25 ? vec3(.027,.32,.138) : vSeed<.83 ? vec3(.87,.21,.39) : vec3(.65,.59,.84);
            paint=mix(base,vec3(1.,.96,.85),smoothstep(.04,.94,vUv.x)*.86);
          }
          float fiber=.5+.5*sin(vUv.y*36.+sin(8.*vUv.x+vSeed*19.));
          float rim=smoothstep(.70,.99,vUv.y);
          float vein=1.-smoothstep(.01,.072,abs(vUv.y-.5));
          vec3 ink=paint*(.81+.23*fiber)*vLight+vec3(.48,.38,.22)*(rim+.38*vein*uDawn);
          gl_FragColor=vec4(ink,vFade*(.81+.19*fiber));
          ${output}
        }
      `,
    });
    const mesh=new THREE.Mesh(geo,material);
    mesh.frustumCulled=false;
    mesh.visible=false;
    return mesh;
  }

  private createDust(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const geo = new THREE.BufferGeometry();
    const data = new Float32Array(1080*3);
    let seed = 917;
    for (let i=0;i<data.length;i++) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      data[i] = seed/4294967296;
    }
    // Each vertex is a seed, not an animated CPU particle.
    geo.setAttribute('position',new THREE.BufferAttribute(data,3));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime:{value:0}, uGlow:{value:0}, uEnter:this.portal, uDawn:this.tint },
      vertexShader: `
        uniform float uTime,uGlow,uEnter,uDawn;
        varying float vAlpha,vAngle,vBokeh;
        varying vec3 vInk;
        void main(){
          float a=6.283*position.x+uTime*(.12+.08*position.z);
          vec2 p=vec2(cos(a),sin(a));
          p/=max(abs(p.x),abs(p.y));
          p*=vec2(2.46,1.98)+.26*position.y+.07*sin(a*7.+uTime);
          float burst=smoothstep(.07,.72,uEnter);
          vec2 field=(position.xy-.5)*vec2(6.1,4.8);
          field.y+=.38*sin(4.*field.x+a+uEnter*9.);
          float spin=(1.-uDawn)*uEnter*2.;
          field=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*field;
          p=mix(p,field,burst);
          float z=.22+position.z*.29+burst*(-.62+6.9*position.z);
          vec4 eye=modelViewMatrix*vec4(p+vec2(0.,2.76),z,1.);
          gl_Position=projectionMatrix*eye;
          float bokeh=step(.90,position.z)*burst;
          gl_PointSize=clamp((1.5+2.*position.y+burst+18.*bokeh)*7./max(.2,-eye.z),1.,84.);
          vAngle=mod(a+position.z*19.,6.283);
          vAlpha=max(uGlow*.46,burst*.32)*(1.-smoothstep(.62,.94,uEnter))*(.48+.48*sin(a*12.+uTime*2.))*mix(step(.68,position.z),1.,burst);
          vAlpha*=smoothstep(.45,1.5,-eye.z)*(1.-.47*bokeh);
          vInk=mix(vec3(1.,.63,.18),vec3(.07,.32,1.),burst*step(.48,position.y));
          vInk=mix(vInk,mix(vec3(1.,.68,.56),vec3(.41,.87,.62),position.y),uDawn);
          vBokeh=bokeh;
        }
      `,
      fragmentShader: `
        varying float vAlpha,vAngle,vBokeh;
        varying vec3 vInk;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          float c=cos(vAngle),s=sin(vAngle);
          p=mat2(c,s,-s,c)*p;
          float glow=1.-smoothstep(.13,1.,length(p*vec2(1.,2.5)));
          glow=mix(glow,.54*(1.-smoothstep(.32,.97,length(p))),vBokeh);
          gl_FragColor=vec4(vInk,vAlpha*glow);
          ${output}
        }
      `,
    });
    const points = new THREE.Points(geo,material);
    points.frustumCulled = false;
    return points;
  }

  hoverPainting(index=-1) { this.hovered=index; }

  // Test the whole gilt silhouette in local space. Avoid raycasting 24
  // rails per frame, even as the camera moves under a stationary pointer.
  paintingAt(raycaster:THREE.Raycaster) {
    for(let i=0;i<this.displays.length;i++) {
      const group=this.paintings[i];
      group.updateWorldMatrix(true,false);
      const {origin,direction}=this.localRay.copy(raycaster.ray).applyMatrix4(this.inverse.copy(group.matrixWorld).invert());
      if(direction.z>=0 || origin.z<=0) continue;
      const t=-origin.z/direction.z,{z:w,w:h}=this.silhouettes[i];
      if(Math.abs(origin.x+t*direction.x)<=w && Math.abs(origin.y+t*direction.y)<=h) return i;
    }
    return -1;
  }

  checkHeroHit(raycaster: THREE.Raycaster, activate = false): boolean {
    return this.hitDisplay(raycaster,this.displays[this.selected],activate);
  }

  private hitDisplay(raycaster:THREE.Raycaster,{canvas,frame}:Display,activate:boolean) {
    canvas.updateWorldMatrix(true,false);
    frame.updateWorldMatrix(true,false);
    const uv = raycaster.intersectObject(canvas,false)[0]?.uv;
    if (activate && uv) this.ripple.value.copy(uv);
    return !!uv || raycaster.intersectObject(frame,false).length > 0;
  }

  approach() {
    this.displays[this.selected].previewAge??=0;
  }

  update(dt: number, elapsed: number): void {
    for(let i=0;i<this.displays.length;i++) {
      const d=this.displays[i];
      const hover=(d.frame.material as THREE.ShaderMaterial).uniforms.hover;
      hover.value=THREE.MathUtils.damp(hover.value,+(i===this.hovered),14,dt);
      d.losses.repair.value=d.repair.progress;
      if(d.previewAge!==undefined && d.previewAge<1) {
        d.previewAge=Math.min(1,d.previewAge+dt/1.85);
        d.canvas.material.uniforms.uPreview.value=d.previewAge<1 ? d.previewAge : 0;
      }
    }
    this.paintings.forEach((painting,i) => {
      // Side frames share a phase and mirror their yaw and roll about the hero.
      const t = i ? elapsed*.765+2.1 : elapsed*.72;
      const side = i===this.selected ? 0 : Math.sign(painting.position.x);
      const weight = i!==this.selected ? 1 : (1-THREE.MathUtils.smoothstep(this.portal.value,0,.65))*(1-THREE.MathUtils.smoothstep(this.activeRepair.progress,0,.2));
      painting.position.y = centerY + weight*.022*Math.sin(t);
      painting.rotation.set(.002*weight*Math.cos(t),.004*side*Math.sin(t*.73),.003*side*Math.cos(t*.81));
    });
    this.glow = THREE.MathUtils.damp(this.glow, this.hovered===this.selected || this.portal.value>0 ? 1 : this.proximity ? .58 : 0, 6, dt);
    const shade=this.house.value;
    for(const {lamp,level} of this.lamps) lamp.intensity=level*(1-.81*shade);
    this.hoverLight.intensity = this.glow * 6+shade*(this.selected ? 20 : 12);
    this.dust.visible = this.glow>.002 || this.portal.value>0;
    this.dust.material.uniforms.uTime.value = elapsed;
    this.dust.material.uniforms.uGlow.value = this.glow;
  }

  prime(renderer:THREE.WebGLRenderer,hall:THREE.Scene,camera:THREE.Camera) {
    // Exercise the actual gallery shaders before the visible frame. The ink
    // attributes need a nonzero draw count for ANGLE to link this variant.
    this.dust.visible=this.petals.visible=this.current.visible=true;
    for(const {repair} of this.displays) {
      repair.ink.mesh.visible=true;
      repair.ink.mesh.count=1;
    }
    // Draw the wet branch and all particle attributes before first input.
    // Keep the viewport's render target out of the sampler feedback loop.
    this.portal.value=.43;
    try { renderer.render(hall,camera); }
    finally {
      this.portal.value=0;
      for(const {repair} of this.displays) {
        repair.ink.mesh.count=0;
        repair.ink.mesh.visible=false;
      }
      this.dust.visible=this.petals.visible=this.current.visible=false;
    }
  }

  applyEnterCamera(camera: THREE.PerspectiveCamera, progress: number,origin?:THREE.Vector3) {
    const p = this.portal.value = THREE.MathUtils.clamp(progress,0,1);
    const { smoothstep } = THREE.MathUtils;
    const u = this.displays[this.selected].canvas.material.uniforms;
    const morning=this.selected!==0;
    const {lerp,smootherstep}=THREE.MathUtils;
    this.house.value=smoothstep(p,0,.29)*(1-smoothstep(p,.73,.96));
    u.uPortalOpen.value=smoothstep(p,portalStart,.965);
    this.petals.visible=p>0 && p<.93;
    this.current.visible=p>0 && p<.94;

    // Keep the hand clear when starting flush with the frame. The first
    // drift leaves a pocket of negative space above the leading shoulder.
    const lift=smootherstep(p,.105,.48), drift=smootherstep(p,.14,.57);
    const arc=Math.sin(Math.PI*drift);
    const x=origin ? origin.x-this.centerX : -1.06, z=origin?.z ?? 3.25;
    const side=x>.25 ? -1 : 1;
    const retreat=Math.max(0,1.65-z)*smoothstep(p,0,.21);
    const pull=smootherstep(p,.195,.565);
    this.foot.value.set(x*(1-drift)-side*arc*(morning ? .29 : .45),
      1.86*lift+arc*(morning ? .08 : .21),lerp(z+retreat,.67,pull));

    // The nocturne banks around the right shoulder. In the garden the
    // lens skims level, then rises to see the ripples from above.
    const narrow=1-smoothstep(camera.aspect,.62,1.38);
    const tan=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5));
    const endZ=Math.min(.74,.91/(tan*Math.max(1,camera.aspect)));
    const start=Math.max(7.05,z+4.82)+narrow*2.08;
    const inhale=smootherstep(p,0,.14)*(1-smootherstep(p,.14,.31));
    const advance=smoothstep(p,.14,.58);
    // Accelerate through the surface, then coast into the landscape.
    const dive=.64*smootherstep(p,.43,.965)+.36*smootherstep(p,.46,.66);
    const sweep=Math.sin(Math.PI*smootherstep(p,.0,.74));
    const rise=morning ? .47 : -.22+.59*smoothstep(p,.20,.4);
    const parallax=(morning ? -1.15 : 1.76-1.32*smoothstep(p,.18,.46))*side*sweep*(1-.83*narrow);
    const lean=(1-advance)*x*(.36+.41*narrow);
    camera.position.set(lean+parallax,1.71+1.05*lift+rise*sweep,
      lerp(lerp(start,4.62+narrow*1.56,advance),endZ,dive)+.28*inhale);
    camera.lookAt((.43+.4*narrow)*this.foot.value.x,1.80+.96*lift+.181*inhale,-.08);
    camera.rotateZ(side*sweep*(morning ? .023 : -.089));
    camera.position.x+=this.centerX;
    camera.updateMatrixWorld();
    this.absoluteFoot.copy(this.foot.value).x+=this.centerX;
    return this.absoluteFoot;
  }

  getGalleryCameraPose(): { position: THREE.Vector3; lookAt: THREE.Vector3 } {
    return { position: new THREE.Vector3(0,centerY-.18,startingZ), lookAt: new THREE.Vector3(0,centerY,-2) };
  }

  private disposed=false;
  dispose(): void {
    if(this.disposed) return;
    this.disposed=true;
    this.vista.dispose();
    const geometry=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    this.group.traverse(obj => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        geometry.add(obj.geometry);
        if(Array.isArray(obj.material)) obj.material.forEach(m=>materials.add(m));
        else materials.add(obj.material);
      }
    });
    geometry.forEach(g=>g.dispose());
    materials.forEach(m=>m.dispose());
    this.labels.forEach(texture => texture.dispose());
    this.lamps.length=this.labels.length=0;
    this.group.removeFromParent();
    this.group.clear();
  }
}
