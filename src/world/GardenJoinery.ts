import * as T from 'three';
import { gardenJoinery } from './GardenStrokes';
import { arch,front,railHeight } from '../gameplay/MonetCG';
import { gardenLife } from './GardenWake';
import { weathering } from '../shaders/Seasons';
import { loft, patch, sweep } from '../gameplay/Atelier';
import { studio,ground } from './GardenTerrain';
import type { MonetWorld } from './MonetWorld';

export const {sin,cos,PI,abs,hypot}=Math;
export const sides=[-1,1];
export enum Coat { Paint, Timber, Bronze, Stone, Plaster, Slate, Tile, Enamel }
const V=T.Vector3;

// Tangent-space derivatives orient the relief on sloping shingles, curving
// rails and moving hull planks. All finishes in a landmark share one draw.
function lacquer(garden:MonetWorld) {
  const wallTop=ground(studio.x,studio.z)+5.82;
  return new T.ShaderMaterial({
    uniforms:garden.light,vertexColors:true,side:T.DoubleSide,
    vertexShader:`
      attribute float finish;
      varying vec3 tint,n,p;
      varying vec2 st;
      flat out int kind;
      void main(){
        p=(modelMatrix*vec4(position,1.)).xyz;
        n=mat3(modelMatrix)*normal;
        tint=color;
        st=uv;
        kind=int(finish+.5);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      ${gardenLife}
      ${weathering}
      uniform sampler2D cedar,mineral,oil;
      uniform float keepsake;
      varying vec3 tint,n,p;
      varying vec2 st;
      flat in int kind;
      void main(){
        vec3 N=normalize(n),V=normalize(cameraPosition-p);
        if(dot(N,V)<0.) N=-N;
        vec3 L=normalize(vec3(.68,.91,.43));
        vec2 q=kind<3 ? st : vec2(p.x+.68*p.z,p.y+.74*p.z)*.63;
        vec4 g=kind<3?texture2D(cedar,q):texture2D(mineral,q);
        vec3 dab=texture2D(oil,p.xy*.093+p.z*vec2(.081,.057)).rgb;
        vec3 u=cross(dFdy(p),N),v=cross(N,dFdx(p));
        vec3 T=u*dFdx(q).x+v*dFdy(q).x,B=u*dFdx(q).y+v*dFdy(q).y;
        float inv=inversesqrt(max(1.e-15,max(dot(T,T),dot(B,B))));
        float relief=kind==1?.97:kind==3?.8:kind==2?.06:.38;
        N=normalize(N+relief*inv*(T*(g.x*2.-1.)+B*(g.y*2.-1.)));
        float l=dot(L,N),h=clamp(dot(N,normalize(L+V)),0.,1.);
        float edge=pow(1.-clamp(abs(dot(N,V)),0.,1.),3.);
        float patina=(g.b-.5)*(kind==1?1.2:kind==4?.37:.72)+.39*(dab.g-.49);
        vec3 c=tint*(1.+patina)*mix(vec3(.39,.46,.56),vec3(1.13,1.06,.95),smoothstep(-.64,.94,l));
        float sheen=kind==2?.79:kind==0?.16:kind==7?.28:kind==1?.074:.021;
        c+=sheen*(pow(h,13.+51.*(1.-g.a))+.48*edge)*(1.28-.78*g.a)*vec3(.99,.88,.71);
        if(kind<=1) {
          float sap=life(p.xz);
          vec3 oilLight=vec3(.23,.176,.099)*(.23+.77*g.b)*(edge*.6+pow(h,23.));
          c=weatherWood(c*(1.+.12*(1.-cure))+oilLight*(1.-cure),q,sap,g.b);
          // Soft pockets beside the stringers and beneath the rail. Follow
          // the same arch as the joinery, including the sloping abutments.
          if(abs(p.x)<8.65 && abs(p.z)<1.45) {
            // The same shaft crosses the original green rail and its reflection.
            if(keepsake>=0.) {
              float front=keepsake-4.26+.11*p.x-.158*p.z;
              c+=smoothstep(0.,.72,keepsake)*vec3(.27,.21,.077)*exp(-1.61*front*front)*(.31+dab.g)*smoothstep(-.5,.72,l);
              // The last emerald stroke follows the real wood and its mirror.
              float brush=keepsake-9.32+.042*p.x+.051*(dab.g-.5);
              c+=vec3(.036,.63,.35)*exp(-26.*brush*brush)*(.35+dab.g);
            }
            float deck=p.y-(${arch(0).toFixed(5)}-.0305*p.x*p.x);
            float joint=abs(abs(p.z)-${front.toFixed(4)});
            float pocket=exp(-11.*abs(deck-.052)-8.*joint);
            float cap=exp(-11.*abs(deck-${(railHeight-.124).toFixed(4)})-7.*joint);
            float shade=.39*pocket+.26*cap+.41*(1.-smoothstep(-.31,-.048,deck));
            c*=1.-vec3(1.,.91,.67)*shade;
            c*=mix(vec3(.63,.764,1.08),vec3(1.25,1.11,.87),smoothstep(-.21,.91,l));
          }
        }
        if(kind==2)c+=tint*(.47*pow(h,5.)+.22*edge);
        if(kind==3)c=mix(c,vec3(.105,.176,.038)*(.6+dab.g),.7*smoothstep(.6,.87,g.b+.21*dab.r-.13*p.y));
        // Indirect shade from the deck returns, canopy and eaves.
        if(kind==1 && abs(p.x)<8.6 && abs(p.z)<1.2 && p.y>.36)
          c*=.99-.34*smoothstep(.82,1.18,abs(p.z));
        if(kind==4 && p.x>${(studio.x-11).toFixed(1)}) c*=1.-.28*smoothstep(-.62,0.,p.y-${wallTop.toFixed(3)});
        if(kind==5 || kind==6){
          vec2 tile=st;
          float row=floor(tile.y);
          vec2 f=fract(tile+vec2(.5*mod(row,2.),0.));
          float aa=clamp(fwidth(tile.x),.009,.23);
          float seam=smoothstep(.0,.026+aa,min(f.x,1.-f.x));
          float lap=smoothstep(0.,.069+aa,f.y);
          float piece=fract(sin(dot(vec2(floor(tile.x+.5*mod(row,2.)),row),vec2(4.1,51.7)))*231.47);
          c*=mix(1.,(.84+.37*piece)*(.52+.48*seam)*(.41+.59*lap)+.19*pow(f.y,6.),1.-smoothstep(.25,.95,fwidth(st.x)));
        }
        vec2 strokes=(p.xy+vec2(.41,.69)*p.z+.044*dab.rg)*vec2(2.4,7.8);
        float focus=1.-smoothstep(.18,1.1,length(fwidth(strokes)));
        strokes.x+=.62*sin(17.*floor(strokes.y));
        vec2 uv=fract(strokes)-.5;
        uv.y+=.17*uv.x*uv.x;
        float touch=focus*(1.-smoothstep(.064,.255,dot(uv,uv)));
        c*=1.+touch*(.62*(dab.g-.47)+.14*cos(uv.y*16.));
        c+=touch*vec3(.063,.048,.032)*smoothstep(.13,.36,uv.y);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
}

// Vertices are packed once per landmark so the camera can cull the house,
// tea pavilion and each crossing independently, including in reflections.
export class Joinery {
  private xyz:number[]=[];
  private normals:number[]=[];
  private rgb:number[]=[];
  private uv:number[]=[];
  private coat:number[]=[];
  private indices:number[]=[];
  private tint=new T.Color();
  constructor(private garden:MonetWorld) {}
  add(g:T.BufferGeometry,c:number,kind=Coat.Paint,us=1,vs=1) {
    const start=this.xyz.length/3,col=this.tint.setHex(c);
    const {position:p,normal:n,uv}=g.attributes;
    for(let i=0;i<p.count;i++) {
      this.xyz.push(p.getX(i),p.getY(i),p.getZ(i));
      this.normals.push(n.getX(i),n.getY(i),n.getZ(i));
      this.rgb.push(col.r,col.g,col.b);
      this.uv.push(uv.getX(i)*us,uv.getY(i)*vs);
      this.coat.push(kind);
    }
    const ix=g.index;
    for(let i=0;i<(ix?.count??p.count);i++) this.indices.push(start+(ix?ix.getX(i):i));
    g.dispose();
  }
  // Rail cross-section with four small chamfers. Duplicate corners for
  // crisp planes and keep the grain continuous along the whole length.
  rail(point:(t:number)=>number[],steps:number,h:number,d:number,c:number,kind=Coat.Paint,r=.012) {
    const a=h*.5,b=d*.5;
    r=Math.min(r,.42*a,.42*b);
    const corners=[[a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r],[-a+r,-b],[a-r,-b],[a,-b+r],[a,b-r]];
    const col=this.tint.setHex(c),start=this.xyz.length/3;
    let length=0,prev=point(0);
    for(let j=0;j<=steps;j++) {
      const p=point(j/steps),[x,y,z,yaw=0,slope=0,roll=0]=p;
      length+=hypot(x-prev[0],y-prev[1],z-prev[2]);prev=p;
      const cr=cos(roll),sr=sin(roll),u=cos(yaw),v=sin(yaw),l=cos(slope),m=sin(slope);
      for(let i=0;i<8;i++) {
        const A=corners[i],B=corners[(i+1)%8],ny=B[1]-A[1],nz=A[0]-B[0],f=1/hypot(ny,nz);
        const dy=cr*ny+sr*nz,dz=cr*nz-sr*ny;
        for(const [a,b] of [A,B]) {
          const Y=cr*a+sr*b,Z=cr*b-sr*a;
          this.xyz.push(x+v*Z-u*m*Y,y+l*Y,z+u*Z+v*m*Y);
          this.normals.push((v*dz-u*m*dy)*f,l*dy*f,(u*dz+v*m*dy)*f);
          this.rgb.push(col.r,col.g,col.b);
          this.uv.push(length*.49+x*.027,Y+Z+z*.37);
          this.coat.push(kind);
        }
        const k=start+16*j+2*i;
        if(j) this.indices.push(k-16,k-15,k+1,k-16,k+1,k);
      }
    }
    // End grain has its own normal and UV plane. Sharing the bevel's
    // vertices interpolates opposing normals across the whole gable wall.
    for(const sign of sides) {
      const [, , ,yaw=0,slope=0]=point(sign<0?0:1);
      const cap=this.xyz.length/3,base=start+(sign<0?0:16*steps);
      const axis=sign*cos(slope);
      for(let i=0;i<8;i++) {
        const k=3*(base+2*i);
        this.xyz.push(this.xyz[k],this.xyz[k+1],this.xyz[k+2]);
        this.normals.push(axis*cos(yaw),sign*sin(slope),-axis*sin(yaw));
        this.rgb.push(col.r,col.g,col.b);
        this.uv.push(corners[i][0]*.49,corners[i][1]*.49*sign);
        this.coat.push(kind);
      }
      for(let i=1;i<7;i++) this.indices.push(cap,cap+i+(sign<0?1:0),cap+i+(sign<0?0:1));
    }
  }
  board(x:number,y:number,z:number,w:number,h:number,d:number,c:number,yaw=0,slope=0,kind=Coat.Paint,r=.012) {
    this.rail(t=>{
      const q=(t-.5)*w*cos(slope);
      return [x+cos(yaw)*q,y+(t-.5)*w*sin(slope),z-sin(yaw)*q,yaw,slope];
    },1,h,d,c,kind,r);
  }
  turn(x:number,y:number,z:number,profile:number[][],c:number,kind=Coat.Bronze,n=16) {
    this.add(loft(profile,n).translate(x,y,z),c,kind);
  }
  stroke(points:number[][],c:number,kind=Coat.Timber,n=12,width=7,flat=1) {
    this.add(sweep(points,flat,n,width),c,kind,.29,1.1);
  }
  *frame(name:string,parent:T.Group=this.garden.group,mirror=true) {
    const g=new T.BufferGeometry();
    for(const [key,data,n] of [['position',this.xyz,3],['normal',this.normals,3],
      ['color',this.rgb,3],['uv',this.uv,2]] as const) g.setAttribute(key,new T.Float32BufferAttribute(data,n));
    g.setAttribute('finish',new T.Uint8BufferAttribute(this.coat,1));
    g.setIndex(this.indices);
    const mesh=new T.Mesh(g,lacquer(this.garden));
    mesh.name=name;
    if(mirror) mesh.layers.enable(1);
    parent.add(mesh);
    yield;
    yield* gardenJoinery(this.garden,parent,g,name,mirror);
    return mesh;
  }
}

export function finial(j:Joinery,x:number,y:number,z:number,r=1) {
  const top=(rows:number[][],c:number,k:Coat)=>j.turn(x,y,z,rows.map(([h,w])=>[r*h,r*w]),c,k,16);
  top([[-.07,.092],[-.046,.113],[-.024,.118],[0,.096],[.017,.071],[.046,.058]],0x446e64,Coat.Paint);
  top([[.015,.079],[.031,.085],[.044,.064],[.048,.042],[.074,.057],[.105,.05],[.15,0]],0xc39755,Coat.Bronze);
}

export function eave(j:Joinery,x:number,y:number,z:number,side:number,w:number) {
  j.add(patch(12,14,(p,u,v)=>{
    const f=v*4.94;
    p.set(x+(u-.5)*w,y+8.4-f*.512,z+side*f);
  },false),0x455264,Coat.Slate,w/.29,14);
  for(let row=1;row<=14;row++) {
    const d=row*4.94/14;
    j.board(x,y+8.4-d*.512,z+side*d,w,.048,.073,row%2?0x495a69:0x566573);
  }
  for(let k=0;k<41;k++) {
    const u=x+(k-20)*.48;
    j.board(u,y+5.81,z+side*4.6,.68,.126,.105,0xdcc6a3,-side*PI/2,-.43);
  }
}
