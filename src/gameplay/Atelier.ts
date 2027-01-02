import type {ClothDye} from './TravelerCloth';
import { crossingVertex, crossingFragment } from '../shaders/crossing';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const {sin,cos,PI}=Math;
const V=THREE.Vector3;
export const tau=2*PI;
export enum Finish { Canvas, Skin, Curl, Straw, Brass, Hide, Walnut, Oil, Eyes, Iris, Ribbon, Enamel, Hand }
type Surface=(p:THREE.Vector3,u:number,v:number)=>void;
type Tint=(c:THREE.Color,p:THREE.Vector3,u:number,v:number)=>void;

// Parametric patches are indexed, including the tapered sweeps. Keep the UV
// split at the back of each ring but share its normal across the paint seam.
export function patch(cols:number,rows:number,surface:Surface,wrap=true) {
  const width=cols+1, size=width*(rows+1), p=new V();
  const pos=new Float32Array(3*size), uv=new Float32Array(2*size), index:number[]=[];
  for(let y=0;y<=rows;y++) for(let x=0;x<=cols;x++) {
    const i=y*width+x,u=x/cols,v=y/rows;
    surface(p,u,v);
    p.toArray(pos,i*3);
    uv[2*i]=u; uv[2*i+1]=v;
    if(x && y) index.push(i-width-1,i-width,i, i-width-1,i,i-1);
  }
  const g=new THREE.BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  g.computeVertexNormals();
  if(wrap) {
    const n=g.attributes.normal;
    for(let i=0;i<size;i+=width) {
      const j=i+cols;
      p.set(n.getX(i)+n.getX(j),n.getY(i)+n.getY(j),n.getZ(i)+n.getZ(j)).normalize();
      n.setXYZ(i,p.x,p.y,p.z); n.setXYZ(j,p.x,p.y,p.z);
    }
  }
  return g;
}

// Each section gives height, half width, half depth and optional z/x offsets.
export function loft(sections:number[][],cols=36,deform?:Surface) {
  return patch(cols,sections.length-1,(p,u,v)=>{
    const [y,w,d=w,z=0,x=0]=sections[Math.round(v*(sections.length-1))];
    p.set(x+w*sin(u*tau),y,z+d*cos(u*tau));
    deform?.(p,u,v);
  });
}

// Transport the cross section along the stroke without twisting at inflections.
// The fourth coordinate is the local radius. Flattening makes a ribbon or lock.
export function sweep(points:number[][],flat=1,segments=12,sides=8,axis?:THREE.Vector3) {
  const path=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new V(x,y,z)));
  const tangent=new V(),centre=new V(),normal=new V(),binormal=new V();
  let radius=0;
  return patch(sides,segments,(p,u,v)=>{
    if(u===0) {
      path.getPoint(v,centre);
      path.getTangent(v,tangent);
      if(v===0) normal.copy(axis ?? (Math.abs(tangent.x)<.85 ? new V(1,0,0) : new V(0,1,0)));
      normal.addScaledVector(tangent,-normal.dot(tangent)).normalize();
      binormal.crossVectors(tangent,normal);
      const k=v*(points.length-1),i=Math.min(points.length-2,Math.floor(k));
      radius=THREE.MathUtils.lerp(points[i][3],points[i+1][3],k-i);
    }
    p.copy(centre).addScaledVector(normal,cos(u*tau)*radius).addScaledVector(binormal,sin(u*tau)*radius*flat);
  });
}

// Pigment variation is locked to the object's UVs. Filter the high-frequency
// ridges separately so they dissolve at the ordinary roaming camera distance.
function pigment() {
  return new THREE.ShaderMaterial({
    uniforms:{uPassage:{value:0},uPresence:{value:1},uGaze:{value:new THREE.Vector2()},uSquint:{value:0}},
    vertexColors:true,side:THREE.DoubleSide,
    vertexShader:`
      ${crossingVertex}
      attribute float finish;
      uniform float uSquint;
      varying vec3 n,v,paint,local;
      varying vec2 st;
      flat out int kind;
      void main(){
        vec3 posed=position;
        // The eye patch's origin is at lid height. Close the left eye
        // for comparative measurement while preserving the ordinary blink.
        if((finish==${Finish.Iris}. || finish==${Finish.Eyes}.) && posed.x<0.) posed.y*=1.-.965*uSquint;
        vec4 p=modelViewMatrix*vec4(posed,1.);
        n=normalMatrix*normal;
        v=-p.xyz;
        local=position;
        st=uv;
        kind=int(finish+.5);
        paint=color;
        gl_Position=projectionMatrix*enterCanvas(position,p);
      }`,
    fragmentShader:`
      varying vec3 n,v,paint,local;
      varying vec2 st;
      ${crossingFragment}
      flat in int kind;
      uniform float uDye,uLily,uSoak;
      uniform vec2 uGaze;
      uniform vec3 uRibbon,uSilk;
      float stroke(float t){return sin(t)*(1.-smoothstep(.95,3.8,fwidth(t)));}
      void main(){
        clipTraveler();
        vec3 N=normalize(n),V=normalize(v);
        vec3 source=mix(vec3(.76,.84,-.53),vec3(.73,1.,.29),uLily);
        vec3 L=normalize(mix(vec3(-.48,.76,.58),mat3(viewMatrix)*source,uDye));
        vec3 H=normalize(V+L);
        float light=smoothstep(-.52,.92,dot(N,L));
        float edge=pow(1.-clamp(abs(dot(N,V)),0.,1.),3.);
        float h=max(0.,dot(N,H));
        float broad=stroke(st.x*50.265+1.7*sin(st.y*6.));
        float fine=stroke(st.x*188.496+2.5*sin(st.y*8.+broad));
        float value=1.+.051*broad+.043*fine;
        vec3 sheen=vec3(0.);
        float rim=.72;
        if(kind==${Finish.Skin} || kind==${Finish.Hand}){
          value=1.+.014*broad;
          sheen=vec3(.085,.032,.012)*(1.-light)+vec3(.08,.046,.028)*pow(h,15.);
          rim=.48;
        }else if(kind==${Finish.Curl}){
          float strand=stroke(81.6814*st.x+1.9*st.y+.57*broad);
          value=(.94+.15*broad+.12*strand+.09*fine)*(.76+.31*smoothstep(0.,.65,st.y));
          sheen=vec3(.18,.067,.016)*pow(h,8.)*(1.+.48*strand);
          rim=.47;
        }else if(kind==${Finish.Straw}){
          float row=st.y*251.327;
          float fiber=stroke(st.x*578.053+1.3*sin(row*.5));
          float plait=stroke(st.x*295.+1.65*sin(row*.52)+.77*broad);
          value=.83+.077*broad+.132*fiber+.157*stroke(row+.34*fiber)+.087*fine+.105*plait;
          sheen=vec3(.103,.063,.018)*pow(h,10.);
        }else if(kind==${Finish.Brass}){
          value=.91+.11*broad;
          sheen=vec3(1.,.77,.39)*(.34*pow(h,8.)+.86*pow(h,44.)+.29*edge);
        }else if(kind==${Finish.Hide}){
          sheen=vec3(.113,.067,.046)*pow(h,14.);
          rim=.36;
        }else if(kind==${Finish.Walnut}){
          float grain=local.y*396.+3.*sin(local.x*23.+local.y*44.)+2.*sin(local.x*10.);
          value=.84+.12*stroke(grain)+.077*stroke(2.3*grain)+.116*stroke(grain*.34);
          sheen=vec3(.19,.105,.046)*pow(h,18.);
          rim=.36;
        }else if(kind==${Finish.Oil}){
          sheen=vec3(.59,.48,.34)*pow(h,23.);
          value=1.+.13*broad+.11*fine;
        }else if(kind==${Finish.Eyes}){
          rim=.04;
          value=1.24;
        }
        vec3 fabric=paint;
        if(kind==${Finish.Hand}){
          // Section 3/6 mark the knuckles. Round the warm nail bed into the
          // fingertip and fade its edge to subpixel coverage at orbit distance.
          float lateral=max(0.,st.x);
          float bed=pow(lateral/.222,1.45)+pow(abs((st.y-9.08)/1.48),3.2);
          float aa=clamp(fwidth(bed),.095,1.2);
          float nail=1.-smoothstep(1.-aa,1.+aa,bed);
          float cuticle=1.-smoothstep(.06,.35+aa,abs(bed-1.1));
          float arc=st.y+.88*lateral;
          float fold=min(abs(arc-3.07),abs(arc-6.05));
          float wrinkle=(1.-smoothstep(0.,.16+fwidth(st.y),fold))*(1.-smoothstep(.16,.7,lateral));
          fabric*=1.-.115*cuticle-.105*wrinkle;
          fabric=mix(fabric,mix(vec3(.95,.407,.295),vec3(1.,.72,.49),smoothstep(9.85,10.28,arc)),nail);
          sheen+=nail*vec3(.23,.163,.132)*pow(h,35.);
          value=1.+.012*stroke(340.*local.x+217.*local.y+95.*local.z);
        }
        if(kind==${Finish.Ribbon}) fabric=mix(paint,uRibbon*(.26+paint.r),smoothstep(.1,.91,uSoak));
        if(kind==${Finish.Enamel}) fabric=mix(paint,uSilk*.55,smoothstep(.61,1.,uSoak));
        vec3 fill=mix(vec3(.26,.295,.39),mix(vec3(.24,.32,.57),vec3(.36,.34,.51),uLily),uDye);
        vec3 sun=mix(vec3(1.07,.976,.86),mix(vec3(.89,1.,1.19),vec3(1.08,1.01,.87),uLily),uDye);
        vec3 dye=fabric*value*mix(fill,sun,light);
        float facing=max(0.,dot(N,L));
        dye+=mix(vec3(.62,.379,.134),mix(vec3(.24,.49,.92),vec3(.91,.668,.313),uLily),uDye)*
          edge*(.08+.41*facing);
        dye+=sheen+rim*edge*(fabric*.32+vec3(.042,.081,.15))*(.71+.45*N.y);
        if(kind==${Finish.Iris}){
          vec2 irisUV=st-uGaze;
          float r=length(irisUV),aa=clamp(.54*fwidth(r),.018,.26);
          vec3 iris=mix(vec3(.078,.267,.268),vec3(.012,.036,.067),smoothstep(-.78,.42,st.y));
          iris*=1.+.16*stroke(atan(irisUV.y,irisUV.x)*29.);
          iris=mix(iris,vec3(.009,.013,.029),smoothstep(.77-aa,.97+aa,r));
          iris=mix(iris,vec3(.005,.006,.018),1.-smoothstep(.51-aa,.51+aa,r));
          dye=mix(iris,paint*(.88-.43*smoothstep(.32,1.,st.y)),smoothstep(.99-aa,.99+aa,r));
          dye+=vec3(1.,.93,.72)*(1.-smoothstep(.16-aa,.21+aa,length(irisUV-vec2(.28,.33))));
          dye+=vec3(.33,.58,.61)*(1.-smoothstep(.04,.13+aa,length(irisUV+vec2(.39,.45))));
        }
        gl_FragColor=vec4(wetPigment(dye,edge),1.);
        #include <colorspace_fragment>
      }`
  });
}

export class Atelier {
  private readonly parts:THREE.BufferGeometry[]=[];
  private readonly material=pigment();

  constructor(dye?:ClothDye) {dye?.bind(this.material);}

  add(g:THREE.BufferGeometry,hex:number,kind=Finish.Canvas,tint?:Tint) {
    const piece=g.index ? g : mergeVertices(g,1e-6);
    if(piece!==g) g.dispose();
    const {position,uv}=piece.attributes,count=position.count;
    const colors=new Float32Array(count*3),base=new THREE.Color(hex),c=new THREE.Color(),p=new V();
    for(let i=0;i<count;i++) {
      c.copy(base);
      if(tint) tint(c,p.fromBufferAttribute(position,i),uv.getX(i),uv.getY(i));
      c.toArray(colors,3*i);
    }
    piece.setAttribute('color',new THREE.BufferAttribute(colors,3));
    piece.setAttribute('finish',new THREE.BufferAttribute(new Uint8Array(count).fill(kind),1));
    this.parts.push(piece);
  }

  stroke(points:number[][],color:number,kind=Finish.Canvas,flat=1,segments=12,sides=8,axis?:THREE.Vector3) {
    this.add(sweep(points,flat,segments,sides,axis),color,kind);
  }

  oval(x:number,y:number,z:number,w:number,h:number,d:number,color:number,kind=Finish.Canvas,roll=0) {
    this.add(new THREE.SphereGeometry(1,16,10).scale(w,h,d).rotateZ(roll).translate(x,y,z),color,kind);
  }

  box(x:number,y:number,z:number,w:number,h:number,d:number,r:number,color:number,kind:Finish) {
    this.add(new RoundedBoxGeometry(w,h,d,1,r).translate(x,y,z),color,kind);
  }

  finish(parent:THREE.Object3D,name:string) {
    const mesh=new THREE.Mesh(mergeGeometries(this.parts),this.material);
    this.parts.forEach(g=>g.dispose());
    this.parts.length=0;
    mesh.name=name;
    parent.add(mesh);
    return mesh;
  }
}
