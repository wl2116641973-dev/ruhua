import * as T from 'three';
import { weathering,leafSeason } from '../shaders/Seasons';
import { vitality } from '../shaders/Vitality';
import type { ImpastoPalette } from '../shaders/impasto';
import { shadowFragment,shadowVertex } from './Moonlight';
import { wood,crown } from './GroveGeometry';
import { models } from './GroveModels';
import { SceneryBatch } from './SceneryBatch';

// A short, spreading EZ Tree fork carries silver foliage in the terraces.
// All forms use the original site's height and radius, including the olive.
const forms={
  blossom:{label:'梯田银橄榄',map:'ash',tones:[0x8aac77,0x8ba873,0x70a692],width:1.36},
  ash:{label:'山坡白蜡',map:'ash',tones:[0x417974,0x4b8979,0x598468],width:1.29},
  oak:{label:'林缘夏栎',map:'oak',tones:[0x397360,0x246461,0x416f52],width:1.36},
  poplar:{label:'村边银杨',map:'aspen',tones:[0x4f8364,0x487c72,0x699261],width:1.03},
} as const;
type Form=keyof typeof forms;
export type TreeSite={form:Form;matrix:T.Matrix4};
const split=36;

function paint(texture:T.Texture,leaves=false) {
  const material=new T.ShaderMaterial({
    lights:true,side:leaves?T.DoubleSide:T.FrontSide,
    defines:leaves?{CANOPY:1,SPRAY:1}:{CANOPY:1},
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),uTime:{value:0},uRestoration:{value:0},
      uWake:{value:-1},uInk:{value:texture},uSplit:{value:split}},
    vertexShader:`
      ${vitality}
      ${leafSeason}
      ${shadowVertex}
      uniform float uTime,uRestoration,uSplit;
      varying vec2 brush;
      varying vec3 dye,world;
      varying float light,life;
      #ifdef SPRAY
        attribute vec4 spray;
      #endif
      void main(){
        brush=uv;
        vec3 root=instanceMatrix[3].xyz;
        life=lifeAt(root,uRestoration);
        float phase=dot(root.xz,vec2(.37,.53))+uTime*1.18;
        vec3 p=position;
        vec3 n=normalize(mat3(instanceMatrix)*(normal/vec3(
          dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),
          dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),
          dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz))));
        float moon=dot(n,vec3(.61,.67,-.424));
        #ifdef SPRAY
          // Close the finer shoots and fan out the survivors around their
          // own centres. Both meshes share these anchors and the same wind.
          float lod=smoothstep(.58*uSplit,uSplit,distance(root,cameraPosition));
          float span=mix(1.,spray.w<0.?0.:1.76,lod);
          float breadth=unfurlSpray(spray.xyz,life);
          span*=breadth;
          p=spray.xyz+(position-spray.xyz)*span*vec3(.53+.47*breadth,1.,.53+.47*breadth);
          float tremor=sin(phase*2.1+spray.x*7.+spray.z*5.);
          p.x+=uv.y*span*.018*tremor*life;
          p.y-=uv.y*span*(.069*(1.-life)+.004*life*tremor);
          float sky=abs(spray.w);
          light=clamp(.63*sky+.38*moon+.17*uv.y,.0,1.);
          dye=instanceColor*(.22+.84*light)+vec3(.009,.025,.065)*(1.-sky);
          dye+=vec3(.15,.114,.025)*light*light*life;
        #else
          light=max(0.,moon);
          dye=instanceColor*(.47+.75*light);
        #endif
        float flex=max(p.y,0.);
        p.x+=flex*flex*(.074*life*sin(phase+.8*p.y)+.082*(1.-life)*sin(root.z));
        float droop=(1.-life)*smoothstep(.27,.87,flex);
        p.y-=droop*(.041+.067*length(p.xz));
        p.xz*=1.-.14*droop;
        world=(instanceMatrix*vec4(p,1.)).xyz;
        projectMoon(world,n);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${shadowFragment}
      ${weathering}
      uniform sampler2D uInk;
      uniform float uWake;
      varying vec2 brush;
      varying vec3 dye,world;
      varying float light,life;
      void main(){
        float dist=distance(cameraPosition,world);
        vec3 rgb=dye;
        #ifdef SPRAY
          vec4 leaf=texture2D(uInk,brush,-.42);
          if(leaf.a<mix(.41,.16,smoothstep(9.,73.,dist)) || dist<.35)discard;
          float ink=clamp(leaf.g/max(.33,leaf.a),.12,.89);
          float sweep=brush.x*47.+3.*sin(brush.y*9.+brush.x*5.);
          float rim=smoothstep(.57,.98,sin(sweep))*(1.-smoothstep(8.,28.,dist));
          rgb*=.39+1.36*ink+.19*rim;
          rgb+=vec3(.086,.137,.16)*rim*light;
          rgb+=vec3(.12,.083,.012)*smoothstep(.71,.91,ink)*light*smoothstep(.9,2.5,uWake);
        #else
          // Twist paired cobalt and ochre knife strokes around each fork.
          float a=brush.x*6.2831853;
          float vein=a*13.+1.41*sin(3.*a+brush.y*4.)+.51*sin(7.*a-brush.y*12.);
          float relief=sin(vein)+.48*cos(vein*2.+.68);
          float fine=1.-smoothstep(.65,3.1,fwidth(vein));
          vec3 bark=texture2D(uInk,brush*vec2(1.,.72)).rgb;
          float cut=smoothstep(.13,.59,bark.g);
          rgb*=.44+1.16*cut+.28*relief*fine;
          rgb+=vec3(.012,.036,.056)*cut*(.45+light);
          rgb+=mix(vec3(.012,.039,.075),vec3(.12,.076,.025),light)*fine*smoothstep(.46,.98,relief);
          rgb=weatherWood(rgb,brush.yx*vec2(.8,2.),life,cut)*(.52+.48*life);
        #endif
        rgb=mix(vec3(.009,.015,.036)+rgb*vec3(.65,.66,.74),rgb,life);
        rgb*=mix(vec3(.37,.51,.77),vec3(1.),moonVisibility());
        vec3 air=mix(vec3(.014,.049,.139),vec3(.06,.163,.323),smoothstep(22.,100.,dist));
        rgb=mix(rgb,air,.67*(1.-exp(-.014*max(0.,dist-5.))));
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`,
  });
  // The built-in shadow depth pass must cut out leaf gaps too.
  if(leaves) Object.assign(material,{map:texture,alphaTest:.31});
  return material;
}

export function* nightGrove(parent:T.Group,sites:TreeSite[],palette:ImpastoPalette,materials:Set<T.ShaderMaterial>,relief:import('./NightRelief').NightRelief) {
  const bark=paint(palette.bark),tint=new T.Color();
  materials.add(bark);
  for(const kind of Object.keys(forms) as Form[]){
    const rows=sites.filter(site=>site.form===kind);
    if(!rows.length)continue;
    const form=forms[kind],model=models[kind],leaf=paint(palette.leaves[form.map],true);
    materials.add(leaf);
    const width=form.width/model.spread,height=1/model.height;
    for(const far of [false,true])for(const leaves of [false,true]){
      const g=leaves?crown(model,far):wood(model,far);
      g.scale(width,height,width);
      if(leaves) {
        const sprays=g.getAttribute('spray');
        for(let j=0;j<sprays.count;j++)sprays.setXYZ(j,sprays.getX(j)*width,sprays.getY(j)*height,sprays.getZ(j)*width);
      }
      const mesh=new T.InstancedMesh(g,leaves?leaf:bark,rows.length);
      mesh.name=form.label+(leaves?' · 叶簇':' · 枝干')+(far?' · 远景':'');
      mesh.castShadow=mesh.receiveShadow=true;
      for(let i=0;i<rows.length;i++){
        if(!(i%4)) yield;
        const {matrix}=rows[i];
        if(far) relief.grove(g,matrix,leaves,kind==='blossom');
        mesh.setMatrixAt(i,matrix);
        mesh.setColorAt(i,tint.setHex(leaves?form.tones[i%3]:kind==='poplar'?0x736878:0x543e45));
      }
      const batch=new SceneryBatch(mesh,1.4,Infinity,{far,split},true);
      yield* batch.pack();
      parent.add(batch);
    }
  }
}
