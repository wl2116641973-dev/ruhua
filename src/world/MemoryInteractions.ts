import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STARRY_NIGHT_MANIFEST as manifest } from '../data/starryNightManifest';
import { memoryIds, type MemoryId, type InteractivePrompt } from '../types/manifest';
import type { SolidField } from './SolidField';
import type { HouseSpec } from './VillageArchitecture';
import { bridge } from './Vegetation';

const V = THREE.Vector3;
const { smoothstep } = THREE.MathUtils;
const { sin, cos, PI } = Math;
const paper='#ffefc7', gold='#ecad48', ink='#493450';
const box=(w:number,h:number,d:number)=>new THREE.BoxGeometry(w,h,d);
const lathe=(top:number,base:number,h:number,n=12)=>new THREE.CylinderGeometry(top,base,h,n);

// Bake the still pieces of each miniature into one draw, keeping the moving
// parts on their own pivots. Shade each facet so creases read in moonlight.
function carving(parent:THREE.Group, parts:[THREE.BufferGeometry,string][]) {
  const pieces=parts.map(([shape,pigment])=>{
    const g=shape.index ? shape.toNonIndexed() : shape;
    if(g!==shape) shape.dispose();
    g.computeVertexNormals();
    const normal=g.getAttribute('normal'), color=new THREE.Color(pigment);
    const tint=new THREE.BufferAttribute(new Float32Array(normal.count*3),3);
    for(let i=0;i<normal.count;i++) {
      const light=.7+.25*normal.getY(i)+.19*normal.getZ(i)-.11*normal.getX(i);
      tint.setXYZ(i,color.r*light,color.g*light,color.b*light);
    }
    g.setAttribute('color',tint);
    return g;
  });
  const mesh=new THREE.Mesh(mergeGeometries(pieces),new THREE.MeshBasicMaterial({vertexColors:true}));
  // The same carving is visible from a few centimetres away. Keep grain
  // in model space as the viewer turns the miniature in their hands.
  mesh.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 detail;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n detail=position;');
    shader.fragmentShader='varying vec3 detail;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float light=dot(diffuseColor.rgb,vec3(.23,.68,.09));
      float wood=1.-smoothstep(.27,.67,light);
      vec2 fibre=detail.xy+detail.z*vec2(.82,.06);
      float curl=sin(14.*fibre.y+81.*fibre.x)+.41*cos(37.*fibre.y);
      float thread=810.*fibre.x+3.6*curl+6.*sin(24.*fibre.y+11.*fibre.x);
      float grain=sin(thread)+.51*sin(thread*2.32+1.8*curl)+.22*cos(thread*4.7);
      float paper=fract(sin(dot(floor(fibre*1420.),vec2(42.71,17.31)))*21743.)-.5;
      float close=1.-smoothstep(.003,.014,length(fwidth(detail)));
      diffuseColor.rgb*=1.+close*(.105*wood*grain+.089*paper+.037*curl);
      diffuseColor.rgb*=.76+.24*smoothstep(.0,.095,detail.y);
    `);
  };
  pieces.forEach(g=>g.dispose());
  parent.add(mesh);
  return mesh;
}

const planeVertex=`
  varying vec2 p;
  void main(){
    p=uv*2.-1.;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

function halo(parent:THREE.Group,color:string,size:number) {
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(size,size),new THREE.ShaderMaterial({
    uniforms:{ink:{value:new THREE.Color(color)},strength:{value:1},time:{value:0}},
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=uv*2.-1.;
        vec4 origin=modelViewMatrix*vec4(0.,0.,0.,1.);
        gl_Position=projectionMatrix*(origin+vec4(position.xy,0.,0.));
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform vec3 ink;
      uniform float strength,time;
      void main(){
        float light=.52*exp(-6.*dot(p,p));
        for(int i=0;i<8;i++){
          float f=float(i), a=2.4*f+time*.47;
          vec2 q=p-vec2(.49*cos(a),.56*sin(a)+.13*sin(f+time));
          light+=(.58+.4*sin(f*5.+time*2.))*exp(-34.*length(q*vec2(1.36,.73)));
        }
        gl_FragColor=vec4(ink,light*strength);
      }`,
  }));
  parent.add(mesh);
  return mesh;
}

// Project the two silhouettes onto the plaster strip above the courtyard door.
function projection(parent:THREE.Group) {
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2.88,1.07),new THREE.ShaderMaterial({
    uniforms:{amount:{value:0},angle:{value:0}},
    vertexShader:planeVertex,transparent:true,depthWrite:false,
    fragmentShader:`
      varying vec2 p;
      uniform float amount,angle;
      void main(){
        vec2 a=vec2(p.x*2.69,p.y);
        vec2 b=a+vec2(.57,-.04);
        float c=cos(angle),s=sin(angle);
        vec2 v=abs(mat2(c,-s,s,c)*b);
        float blade=max(min(v.x,v.y)-.078,max(v.x,v.y)-.79);
        float tower=max(abs(b.x)-.18+.105*b.y,b.y-.22);
        float church=max(abs(a.x-1.)-max(.03,.17-.20*a.y),a.y-.79);
        float roof=max(abs(a.x-1.4)*.37-.29,a.y+.57);
        float shape=min(min(blade,tower),min(church,roof));
        float soft=1.-smoothstep(-.026,.06,shape);
        gl_FragColor=vec4(.004,.008,.035,amount*soft*smoothstep(-1.,-.7,p.y));
      }`,
  }));
  parent.add(mesh);
  return mesh;
}

type Memory = {
  root: THREE.Group;
  study?:THREE.Group;
  scenery?:THREE.Group;
  opening?:number;
  target: THREE.Vector3;
  glow: ReturnType<typeof halo>;
  age: number;
  animate:(age:number,open:number)=>void;
};

export class MemoryInteractions {
  readonly group=new THREE.Group();
  private readonly pieces:Record<MemoryId,Memory>;
  private readonly eye=new V();
  private readonly shadow:ReturnType<typeof projection>;
  private readonly warm:ReturnType<typeof halo>;
  morningLight=0;
  private readonly lens=new THREE.PerspectiveCamera(31,1,.01,14);
  private readonly subject=new V();
  private readonly veil=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,
    uniforms:{opacity:{value:0},aspect:{value:1}},
    vertexShader:`
      varying vec2 st;
      void main(){st=position.xy;gl_Position=vec4(st,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 st;
      uniform float opacity,aspect;
      void main(){
        vec2 p=(st-vec2(0.,.28))*vec2(aspect,1.);
        float light=exp(-3.2*dot(p,p));
        float haze=sin(5.*st.x+sin(st.y*7.))*.5+.5;
        vec3 color=mix(vec3(.002,.006,.019),vec3(.045,.089,.16),light+.06*haze);
        float shade=exp(-dot(p*vec2(2.3,17.)+vec2(0.,8.7),p*vec2(2.3,17.)+vec2(0.,8.7)));
        gl_FragColor=vec4(color*(1.-.73*shade),opacity*(.94-.08*light));
        #include <colorspace_fragment>
      }`
  }));

  constructor(private solids:SolidField,private ground:(x:number,z:number)=>number,
    asylum:THREE.Vector3,court:HouseSpec,window:THREE.Vector3) {
    this.group.name='遗落在画里的记忆';
    this.shadow=projection(this.group);
    this.shadow.rotation.y=court.yaw;
    this.shadow.position.set(court.x+.205*court.s,court.y+2.76,court.z+.205*court.c);
    this.shadow.visible=false;
    this.warm=halo(this.group,'#ffba52',3);
    this.warm.position.copy(window).z+=.14;
    this.warm.visible=false;
    this.pieces={
      letter:this.letter(), cobalt:this.cobalt(asylum),
      windmill:this.windmill(court), paper_house:this.house(),
    };
    for(const id of memoryIds) this.pieces[id].root.name=manifest.memories[id].stamp;
  }

  private place(x:number,y:number,z:number,yaw:number,height:number,color:string):Memory {
    const root=new THREE.Group();
    this.group.add(root);
    root.position.set(x,y,z);
    root.rotation.y=yaw;
    const glow=halo(root,color,1.34);
    glow.position.y=height;
    return {root,glow,age:-1,target:new V(x,y+height,z),animate:()=>{}};
  }

  private letter() {
    const x=bridge.x-bridge.halfWidth+.24,z=bridge.z+1.92;
    const m=this.place(x,this.ground(x,z)+.793,z,1.43,.13,'#ffdf86');
    carving(m.root,[
      [box(.63,.026,.344),paper],
      [box(.55,.008,.008).translate(0,.016,.126),'#bc8846'],
      [box(.55,.008,.008).translate(0,.016,-.126),'#bc8846'],
    ]);
    const flap=new THREE.Group();
    m.root.add(flap);
    flap.position.set(0,.02,-.16);
    carving(flap,[
      [lathe(.31,.31,.013,3).scale(1.12,1,.63).translate(0,0,.1),'#f5d795'],
      [lathe(.066,.058,.021).translate(0,.018,.218),'#b64334'],
      [lathe(.039,.039,.01,5).translate(0,.033,.218),gold],
    ]);
    const sheet=new THREE.Group();
    sheet.position.set(0,.022,-.129);
    m.root.add(sheet);
    carving(sheet,[
      [box(.505,.004,.293).translate(0,0,.146),paper],
      ...Array.from({length:5},(_,j)=>[box(.31+.057*sin(j),.003,.003)
        .translate(-.03,.003,.091+.028*j),'#775d49'] as [THREE.BufferGeometry,string]),
    ]);
    m.animate=(_,t)=>{
      flap.rotation.x=-2.68*smoothstep(t,0,.61);
      sheet.rotation.x=-.96*smoothstep(t,.32,1);
    };
    return m;
  }

  private cobalt(at:THREE.Vector3) {
    const x=at.x,z=at.z-.48;
    const m=this.place(x,this.ground(x,z)+.106,z,-.46,.12,'#65bbff');
    const tube=new THREE.Group();
    m.root.add(tube);
    tube.rotation.z=.19;
    carving(tube,[
      [lathe(.146,.116,.189,24),'#b47038'],
      [lathe(.148,.139,.073,24).translate(0,.021,0),paper],
      [lathe(.151,.145,.036,24).translate(0,.091,0),'#87442a'],
      [lathe(.134,.134,.017,24).translate(0,.109,0),'#4a6ea8'],
      [lathe(.031,.041,.185,9).rotateZ(-.27).translate(.044,.114,.092),'#37547d'],
    ]);
    const drop=halo(m.root,'#347fff',.66);
    drop.visible=false;
    const bead=new THREE.Mesh(new THREE.SphereGeometry(.054,10,8),new THREE.MeshBasicMaterial({color:'#62caff'}));
    drop.add(bead);
    const frame=new THREE.Group();
    this.group.add(frame);
    frame.position.copy(at).z-=1.402;
    carving(frame,[-1,1].flatMap(side=>[
      [box(.044,1.52,.024).translate(side*1.12,1.03,0),'#69aaff'],
      [box(2.29,.047,.028).translate(0,1.03+side*.75,0),'#80bcff'],
    ] as [THREE.BufferGeometry,string][]));
    // A strip of distant hills appears between the bars, with only Venus
    // above it. The vertical bars in the existing wall stay in front.
    const horizon=new THREE.Mesh(new THREE.PlaneGeometry(2.16,1.38),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,vertexShader:planeVertex,uniforms:{strength:{value:0}},
      fragmentShader:`
        varying vec2 p;
        uniform float strength;
        void main(){
          float ridge=-.38+.16*sin(5.*p.x)+.06*sin(12.*p.x);
          vec3 sky=mix(vec3(.045,.22,.48),vec3(.01,.038,.185),smoothstep(-.5,1.,p.y));
          vec2 star=(p-vec2(-.47,.38))*vec2(1.56,1.);
          sky+=vec3(1.,.86,.48)*(.5*exp(-22.*dot(star,star))+1.-smoothstep(.05,.087,length(star)));
          sky=mix(vec3(.016,.055,.17),sky,smoothstep(ridge-.025,ridge+.025,p.y));
          gl_FragColor=vec4(sky,strength);
        }`,
    }));
    horizon.position.set(0,1.01,-.101);
    frame.add(horizon);
    m.study=frame;
    frame.visible=false;
    m.animate=(age,t)=>{
      tube.position.y=.34*sin(t*PI);
      // The keepsake remains on the sill for the next visit.
      tube.scale.setScalar(1-.52*sin(t*PI));
      const f=smoothstep(age,.14,3.22);
      drop.visible=f<1;
      drop.position.set(-.31+.29*sin(f*PI*3),.08+1.56*f,-.81*f);
      drop.scale.setScalar(.14+sin(f*PI));
      frame.visible=true;
      horizon.material.uniforms.strength.value=smoothstep(age,.45,2.1);
      frame.scale.x=.01+.99*smoothstep(age,.24,1.95);
    };
    return m;
  }

  private windmill(court:HouseSpec) {
    // Perch on the flower box lip by the open gate, facing the cat lane.
    const u=1.48,v=2.58;
    const m=this.place(court.x+u*court.c+v*court.s,court.y+.98,court.z-u*court.s+v*court.c,
      court.yaw-.22,.42,'#ffc77c');
    carving(m.root,[
      [lathe(.14,.195,.43,8).translate(0,.211,0),'#bc7140'],
      [lathe(.017,.202,.198,8).translate(0,.521,0),'#734443'],
      [lathe(.203,.203,.046,8).translate(0,.023,0),gold],
      [box(.085,.17,.052).translate(0,.112,.173),ink],
      [box(.066,.146,.014).translate(0,.117,.204),'#99522a'],
      [lathe(.014,.028,.059).translate(0,.641,0),gold],
      [lathe(.21,.213,.018,16).translate(0,.049,0),'#613521'],
      [lathe(.198,.195,.016,8).translate(0,.422,0),'#edb76f'],
      ...Array.from({length:8},(_,i)=>[box(.009,.35,.014).rotateX(-.119)
        .translate(.059,.229,.151).rotateY(i*PI/4),'#854321'] as [THREE.BufferGeometry,string]),
      ...[-1,1].flatMap(s=>[
        [box(.056,.072,.01).translate(0,.26,.163).rotateY(s*PI/4),'#53352a'],
        [box(.043,.059,.008).translate(0,.26,.17).rotateY(s*PI/4),'#ffce72'],
        [box(.005,.065,.009).translate(0,.26,.175).rotateY(s*PI/4),'#613522'],
      ] as [THREE.BufferGeometry,string][]),
    ]);
    const rotor=new THREE.Group();
    rotor.position.set(0,.418,.21);
    m.root.add(rotor);
    const blades:[THREE.BufferGeometry,string][]=[];
    for(let i=0;i<4;i++) {
      const a=i*PI/2;
      blades.push([box(.019,.356,.022).translate(0,.173,0).rotateZ(a),'#613521'],
        [box(.011,.252,.016).translate(.087,.218,.001).rotateZ(a),'#a1602d'],
        [box(.069,.208,.007).translate(.044,.235,-.007).rotateZ(a),'#ffe5ab']);
      for(let k=0;k<7;k++) blades.push([box(.087,.008,.009).translate(.043,.106+k*.039,.006).rotateZ(a),
        k%2 ? '#ac6832' : '#b87638']);
    }
    blades.push([lathe(.046,.052,.086,20).rotateX(PI/2),'#8a4b27'],
      [lathe(.032,.034,.013,16).rotateX(PI/2).translate(0,0,.047),gold],
      [box(.021,.005,.004).rotateZ(.6).translate(0,0,.055),ink]);
    carving(rotor,blades);
    rotor.rotation.z=.58;
    m.animate=(age,t)=>{
      rotor.rotation.z=.58-(1.12*age+.13*sin(age*1.6))*t;
      this.shadow.visible=age<10;
      this.shadow.material.uniforms.angle.value=rotor.rotation.z;
      this.shadow.material.uniforms.amount.value=.69*t*(1-smoothstep(age,6,10));
    };
    return m;
  }

  private house() {
    const x=3.21,z=-18.53;
    const m=this.place(x+.43,this.ground(x,z)+.514,z+.076,-.24,.22,'#ffce77');
    // The folded cottage alone writes an emissive mask in the memory set.
    Object.assign(m.glow.material,{
      blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneFactor,
      blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor,
    });
    const folds=new THREE.Group();
    m.root.add(folds);
    // Folded walls, two hinged roof panels and a door swinging on its jamb.
    // An inner layer of warm paper shows through the cut window openings.
    carving(folds,[
      [box(.456,.279,.307).translate(0,.14,0),paper],
      [box(.247,.247,.299).rotateZ(PI/4).translate(0,.272,0),'#f2d7a1'],
      [box(.112,.198,.008).translate(.093,.101,.157),'#ffc262'],
      [box(.139,.006,.012).translate(.092,.201,.163),'#bb7448'],
      [box(.14,.017,.056).translate(.092,.007,.18),'#d9a56e'],
      [lathe(.028,.028,.009,20).rotateX(PI/2).translate(0,.331,.154),'#a55932'],
      [lathe(.021,.021,.01,20).rotateX(PI/2).translate(0,.331,.16),'#ffdd89'],
      [box(.004,.042,.009).translate(0,.33,.165),'#944724'],
      [box(.042,.004,.009).translate(0,.33,.165),'#944724'],
      [box(.104,.106,.008).translate(-.093,.166,.157),'#ffc971'],
      [box(.124,.01,.024).translate(-.093,.108,.164),'#a34e25'],
      [box(.005,.106,.012).translate(-.093,.167,.163),'#7a3924'],
      [box(.108,.006,.012).translate(-.093,.165,.163),'#7a3924'],
      ...[-1,1].flatMap(s=>[
        [box(.006,.202,.01).translate(.093+s*.059,.104,.163),'#a25431'],
        [box(.28,.003,.003).rotateZ(s*.88).translate(s*.12,.124,.156),'#e2bf8b'],
        [box(.016,.095,.087).translate(.227*s,.157,.024),'#915534'],
        [box(.018,.079,.072).translate(.228*s,.157,.024),'#ffcc72'],
        [box(.02,.005,.075).translate(.23*s,.157,.024),'#875637'],
        [box(.021,.081,.005).translate(.23*s,.157,.024),'#875637'],
        [box(.009,.28,.314).translate(.222*s,.14,0),'#ccb27d'],
        [box(.278,.008,.005).rotateZ(-s*.75).translate(.101*s,.364,.154),'#aa7843'],
        [box(.01,.111,.014).translate(-.093+s*.056,.166,.16),'#ad7446'],
      ] as [THREE.BufferGeometry,string][]),
    ]);
    const door=new THREE.Group();
    door.position.set(.146,0,.165);
    folds.add(door);
    carving(door,[
      [box(.109,.2,.011).translate(-.054,.099,0),'#933e2c'],
      [box(.085,.15,.009).translate(-.055,.108,.005),'#c36536'],
      [new THREE.SphereGeometry(.009,8,6).translate(-.09,.082,.012),gold],
    ]);
    const eaves=[-1,1].map(s=>{
      const panel=new THREE.Group();
      folds.add(panel);
      panel.position.y=.451;
      carving(panel,[
        [box(.331,.018,.404).translate(s*.164,0,0),s>0 ? '#cb5735' : '#e17b42'],
        [box(.012,.023,.41).translate(s*.328,-.002,0),'#ffce7d'],
        ...Array.from({length:5},(_,i)=>[box(.32,.002,.004)
          .translate(s*.162,.01,i*.075-.15),'#ed9f58'] as [THREE.BufferGeometry,string]),
      ]);
      return panel;
    });
    const candle=halo(folds,'#ffb44f',.45);
    candle.position.set(-.091,.162,.182);
    // Ink creases unfold past the paper eaves into a briefly visible skyline.
    const outline=new THREE.Group();
    m.root.add(outline);
    m.scenery=outline;
    const roofs=[[-1.22,.24],[-.89,.51],[-.61,.29],[-.33,.61],[-.12,.42],
      [.04,1.06],[.16,.46],[.46,.33],[.69,.53],[.92,.29],[1.18,.35]];
    const strokes:[THREE.BufferGeometry,string][]=[];
    for(let i=1;i<roofs.length;i++) {
      const [a,b]=roofs[i-1], [c,d]=roofs[i];
      strokes.push([box(Math.hypot(c-a,d-b),.012,.01).rotateZ(Math.atan2(d-b,c-a))
        .translate((a+c)/2,(b+d)/2,-.22),paper]);
    }
    const line=carving(outline,strokes);
    line.material.transparent=true;
    line.material.depthWrite=false;
    outline.visible=false;
    const fold=(t:number)=>{
      folds.scale.y=.56+.44*t;
      eaves.forEach((panel,i)=>panel.rotation.z=(i ? -1 : 1)*(.96-.259*t));
      door.rotation.y=1.36*smoothstep(t,.24,1);
      candle.material.uniforms.strength.value=t*(1.13+.11*sin(m.age*3.7));
      candle.material.uniforms.time.value=m.age;
    };
    fold(0);
    m.animate=(age,t)=>{
      fold(t);
      outline.visible=age<4;
      outline.scale.x=.16+.84*t;
      outline.position.y=.28*t;
      line.material.opacity=t*(1-smoothstep(age,1.6,4));
      this.warm.visible=age<6;
      this.warm.material.uniforms.strength.value=1.54*t*(1-smoothstep(age,2,6));
      m.glow.material.uniforms.strength.value=.44+1.3*t*(1-smoothstep(age,2,5));
    };
    return m;
  }

  setOpening(id:MemoryId|undefined,open:number) {
    if(id==='letter' || id==='paper_house') this.pieces[id].opening=open;
  }

  // Use the actual animated miniature, preserving materials, pose and timing.
  // Rendering directly to the same framebuffer avoids textures or a second GL context.
  inspect(renderer:THREE.WebGLRenderer,aspect:number,view:{id?:MemoryId;turn:number;fold:number;open:number}) {
    const id=view.id;
    if(!id || id==='letter') return;
    const m=this.pieces[id],object=m.study??m.root,cam=this.lens;
    const windmill=id==='windmill', window=id==='cobalt';
    const open=view.open;
    if(open<.001) return;
    const angle=(window ? .08 : -.34)+view.turn;
    const yaw=object.rotation.y+(window ? THREE.MathUtils.clamp(angle,-.56,.56) : angle);
    const pivot=this.subject.copy(object.position);
    pivot.y+=window ? 1.03 : windmill ? .39 : .21;
    const distance=(windmill ? 2.92 : window ? 5.6 : 2.06)*
      Math.max(1,(window ? .93 : .66)/aspect)/Math.max(.001,open);
    cam.aspect=aspect;
    cam.far=distance*1.08+8;
    cam.position.set(sin(yaw),window ? .015 : .22+.06*cos(m.age*.74),cos(yaw)).multiplyScalar(distance).add(pivot);
    cam.lookAt(pivot);
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[9]=-.28;
    this.veil.material.uniforms.opacity.value=open;
    this.veil.material.uniforms.aspect.value=aspect;
    this.veil.frustumCulled=false;
    const clear=renderer.autoClear,glow=m.glow.visible,scenery=m.scenery?.visible;
    if(m.scenery) m.scenery.visible=false;
    try {
      renderer.autoClear=false;
      renderer.render(this.veil,cam);
      renderer.clearDepth();
      m.glow.visible=false;
      renderer.render(object,cam);
    } finally {
      renderer.autoClear=clear;
      if(m.scenery) m.scenery.visible=!!scenery;
      m.glow.visible=glow;
    }
  }

  dispose() {
    this.veil.geometry.dispose();
    this.veil.material.dispose();
  }

  // Discovery query for the cat route. Repeat visits use InteractionField.
  nearby(feet:THREE.Vector3):InteractivePrompt|null {
    for(const id of memoryIds) {
      const m=this.pieces[id];
      if(m.age>=0) continue;
      const distance=Math.hypot(feet.x-m.target.x,feet.z-m.target.z);
      if(distance>2.35 || Math.abs(feet.y-this.ground(m.target.x,m.target.z))>.69) continue;
      this.eye.copy(feet).y+=1.42;
      if(!this.solids.sweepClear(this.eye,m.target,.025)) continue;
      return {id,distance,keyHint:'F',label:manifest.memories[id].prompt,worldPosition:m.target.clone()};
    }
    return null;
  }

  touch(id:MemoryId) {
    const m=this.pieces[id];
    const first=m.age<0;
    // Letter folding uses the inspection playhead. Preserve the glow of
    // dawn on rereads instead of darkening the entire sky again.
    if(first || id!=='letter') m.age=0;
    return first;
  }

  target(id:MemoryId) { return this.pieces[id].target; }
  discovered(id:MemoryId) { return this.pieces[id].age>=0; }

  update(dt:number,time:number) {
    for(const id of memoryIds) {
      const m=this.pieces[id], u=m.glow.material.uniforms;
      u.time.value=time;
      u.strength.value=.86+.21*sin(time*2.4);
      if(m.age<0) continue;
      m.age+=dt;
      u.strength.value*=1-smoothstep(m.age,.42,2.4);
      m.glow.visible=id==='paper_house' || m.age<2.4;
      m.animate(m.age,m.opening ?? smoothstep(m.age,0,1.15));
    }
    this.morningLight=smoothstep(this.pieces.letter.age,0,1.24)*(.81+.19*sin(time*2.13));
  }
}
