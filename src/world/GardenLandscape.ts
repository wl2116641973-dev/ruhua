import * as T from 'three';
import { outskirts } from './DistantVistas';
import { tilledFields,valleyAir } from '../shaders/VistaPaint';
import { soil,path } from './GardenTerrain';
import type { MonetWorld } from './MonetWorld';

const {abs,sin,cos,PI}=Math;
const {smoothstep}=T.MathUtils;

// A shared irregular grid has identical seam vertices in the foreground,
// meadow and distant hills. No skirts, overlapping planes or LOD cracks.
export function* landscape(garden:MonetWorld) {
  const coords=[0];
  for(let v=0;v<264;) {
    v+=v<23 ? .375 : v<120 ? 1 : 2;
    coords.push(v);
  }
  coords.unshift(...coords.slice(1).reverse().map(v=>-v));
  const n=coords.length,xyz=new Float32Array(n*n*3),colors=new Float32Array(n*n*3);
  const gravelWeight=new Float32Array(n*n);
  // Retain the submerged part of this same grid for water absorption.
  // One R8 sample per terrain vertex; no extra camera or depth pass.
  const depth=new Uint8Array(n*n);
  const indices=new Uint32Array((n-1)*(n-1)*6);
  const bed=new T.Color(0x123e49);
  const c=new T.Color(),grass=new T.Color(0xb6bc62),gravel=new T.Color(0xe1ba83);
  let j=0;
  for(let row=0;row<n;row++) {
    if(!(row%2)) yield;
    const z=coords[row];
    for(let col=0;col<n;col++) {
      const x=coords[col],y=soil(x,z),i=row*n+col;
      xyz[i*3]=x;xyz[i*3+1]=y;xyz[i*3+2]=z;
      depth[i]=Math.round(255*Math.max(0,Math.min(1,-y)));
      const lane=path(x,z);
      const noise=.5+.5*sin(x*1.21+z*.78)*cos(z*1.38-x*.76);
      const hue=.42+.14*sin(x*.91+z*.52)+.21*cos(z*.36-x*.22)+.21*noise;
      gravelWeight[i]=(1-smoothstep(lane+.24*noise,.65,1.71))*
        (1-smoothstep(Math.max(abs(x),abs(z)),120,137));
      c.setHex(0x185950).lerp(grass,hue*.89);
      if(lane<1.85) c.lerp(gravel,(1-smoothstep(lane+.24*noise,.65,1.71))*(.89+.1*noise));
      if(y<.24) c.lerp(bed,1-smoothstep(y,-.48,.24));
      c.toArray(colors,i*3);
      if(row && col) {
        indices[j++]=i-n-1;indices[j++]=i-1;indices[j++]=i-n;
        indices[j++]=i-n;indices[j++]=i-1;indices[j++]=i;
      }
    }
  }
  garden.basin.image={data:depth,width:n,height:n};
  garden.basin.minFilter=garden.basin.magFilter=T.LinearFilter;
  garden.basin.needsUpdate=true;
  // Stamp shadows into the same vertex buffer, so the contact stays put
  // on slopes and under a flying camera without a transparent ground decal.
  let stamp=0;
  for(const tree of garden.trees) {
    if(!(stamp++%24)) yield;
    const {x,z,size}=tree;
    const radius=size*4.5;
    const l=coords.findIndex(v=>v>x-radius*1.65),k=coords.findIndex(v=>v>z-radius*1.4);
    for(let a=k;coords[a]<z+radius;a++) for(let b=l;coords[b]<x+radius;b++) {
      const dx=(coords[b]-x)/size,dz=(coords[a]-z)/size;
      const d=(dx+2.2)**2+(dz+1.2)**2;
      const shadow=(.64+.36*smoothstep(d,1,19))*(.44+.56*smoothstep(dx*dx+dz*dz,0,2.5));
      const i=3*(a*n+b);
      colors[i]*=shadow;colors[i+1]*=shadow;colors[i+2]*=.28+.72*shadow;
    }
  }
  yield;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  geo.setAttribute('lane',new T.BufferAttribute(gravelWeight,1));
  geo.setIndex(new T.BufferAttribute(indices,1));
  // The CPU uses the triangle drawn by the renderer. This also keeps
  // hundreds of cape contact queries off the analytic landscape function.
  const centre=(n-1)/2;
  const index=(x:number)=>centre+Math.floor(Math.sign(x)*(abs(x)<23.25?abs(x)/.375:
    abs(x)<120.25 ? 62+abs(x)-23.25 : 159+(abs(x)-120.25)/2));
  garden.surfaceHeight=(x,z)=>{
    const i=index(x),k=index(z),a=3*(i+k*n)+1;
    const u=(x-coords[i])/(coords[i+1]-coords[i]),v=(z-coords[k])/(coords[k+1]-coords[k]);
    const l=xyz[a],r=xyz[a+3],b=xyz[a+3*n],d=xyz[a+3*n+3];
    return Math.max(.035,u+v<=1 ? l+(r-l)*u+(b-l)*v : d+(b-d)*(1-u)+(r-d)*(1-v));
  };
  const normals=new Float32Array(xyz.length);
  for(let row=0;row<n;row++) {
    if(row%20===0) yield;
    for(let col=0;col<n;col++) {
      const i=(row*n+col)*3;
      const u=Math.min(col+1,n-1),l=Math.max(0,col-1),b=Math.min(row+1,n-1),t=Math.max(0,row-1);
      const dx=(xyz[3*(row*n+l)+1]-xyz[3*(row*n+u)+1])/(coords[u]-coords[l]);
      const dz=(xyz[3*(t*n+col)+1]-xyz[3*(b*n+col)+1])/(coords[b]-coords[t]);
      const q=1/Math.sqrt(1+dx*dx+dz*dz);
      normals[i]=q*dx;normals[i+1]=q;normals[i+2]=q*dz;
    }
  }
  geo.setAttribute('normal',new T.BufferAttribute(normals,3));
  geo.boundingSphere=new T.Sphere(new T.Vector3(),382);
  yield;
  const earth=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:garden.light,vertexColors:true,
    vertexShader:`
      attribute float lane;
      varying float road;
      varying vec3 tint,p;
      void main(){
        road=lane;
        tint=color*(.43+.69*max(0.,dot(normal,normalize(vec3(.62,1.,.38)))));
        p=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D oil,grain,mineral;
      uniform float clock,cure;
      ${tilledFields}
      ${valleyAir}
      varying float road;
      varying vec3 tint,p;
      void main(){
        // The long diagonal scumble stays locked to the slope. Preserve
        // the blue-green interstices between warm strokes of sunlit moss.
        vec2 uv=p.xz+p.y*vec2(.17,.29);
        vec3 coat=texture2D(oil,uv*.039).rgb;
        vec3 mark=texture2D(oil,mat2(.28,.23,-.12,.32)*uv+coat.rb*.031).rgb;
        vec3 fleck=texture2D(oil,uv*vec2(.63,1.09)).rgb;
        float brush=dot(vec3(mark.g,coat.g,fleck.r),vec3(1.23,.69,.67));
        vec3 green=tint*(.27+.64*brush*brush);
        green*=mix(vec3(.54,.73,1.2),vec3(1.32,1.08,.61),mark.r);
        green+=vec3(.033,.057,.094)*max(0.,1.-brush*.71);
        green+=vec3(.15,.12,.013)*smoothstep(.63,.88,fleck.r+.14*mark.g);
        vec3 stone=texture2D(mineral,uv*vec2(.48,.7)+.044*coat.rg).rgb;
        float grit=smoothstep(.53,.87,stone.b+.35*fleck.r);
        vec3 lane=tint*(.46+.69*stone.b+.53*mark.g+.42*(stone.x-.5));
        lane+=mix(vec3(.009,.021,.048),vec3(.15,.106,.064),grit);
        // Beyond the relief geometry, carry the exact same colour bands
        // onto the hillside so a low flight never reveals a bare far shore.
        float band=sin(p.x*.29+p.z*.48+1.42*sin(p.z*.26))+.68*cos(p.x*.58-p.z*.32);
        vec3 drift=mix(vec3(.21,.16,.67),vec3(.93,.71,.38),smoothstep(-.51,-.24,band));
        drift=mix(drift,vec3(.81,.081,.163),smoothstep(.29,.48,band));
        float distant=smoothstep(25.,42.,distance(cameraPosition,p));
        green=mix(green,drift,distant*.67*smoothstep(.49,.72,mark.r+.24*coat.r+.19*fleck.g));
        vec3 rgb=mix(green,lane,smoothstep(.05,.94,road+.59*(mark.r-.42)));
        rgb=mix(tint,rgb,smoothstep(-.1,.25,p.y));
        if(max(abs(p.x),abs(p.z))>112.) {
          float sun=clamp(dot(tint,vec3(.74,1.83,.21)),.23,1.2);
          rgb=pasture(rgb,p,(fleck.r-.21)*1.34+.62*mark.r,sun,false);
          rgb=valley(p,rgb,clock,cure,false);
        }
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`,
  }));
  earth.name='吉维尼 · 花径与诺曼底山丘';
  garden.group.add(earth);
  yield* outskirts({
    parent:garden.group,ground:[geo],height:garden.surfaceHeight,night:false,roots:garden.trees,
    light:{clock:garden.light.clock,cure:garden.light.cure,spray:garden.finishes.oakLeaf},
  });
  // Place the dome at the eye in both the primary and mirrored cameras.
  const sky=new T.Mesh(new T.SphereGeometry(350,36,20),new T.ShaderMaterial({
    uniforms:garden.light,side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader:`
      uniform sampler2D oil,grain;
      uniform float clock,cure;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec2 p=d.xz/(.32+max(0.,d.y))+vec2(clock*.003,clock*.0007);
        float sun=max(0.,dot(d,normalize(vec3(.62,.56,.39))));
        vec3 tint=mix(vec3(.99,.82,.59),vec3(.073,.37,.77),smoothstep(-.09,.65,d.y));
        float haze=texture2D(grain,p*.027).r;
        float wisps=texture2D(oil,p*vec2(.32,.57)+.023*haze).g;
        float cloud=smoothstep(.41,.84,.58*haze+.42*wisps);
        tint=mix(tint,vec3(1.,.936,.839),cloud*.94);
        tint+=vec3(1.,.78,.46)*(.52*pow(sun,18.)+.95*pow(sun,310.));
        // The first cloud bank barely moves. As the painting opens, the
        // sun eats through the ragged lower edge before the zenith clears.
        vec2 cloudUV=d.xz/(.38+max(0.,d.y))+vec2(clock*.00035,0.);
        vec3 scud=texture2D(oil,cloudUV*vec2(.45,.86)).rgb;
        float billow=texture2D(grain,cloudUV*.022+.008*scud.rb).g;
        float ridge=.53*billow+.47*scud.b-.32*d.y;
        vec3 overcast=mix(vec3(.31,.502,.68),vec3(.786,.77,.811),smoothstep(.08,.69,ridge));
        overcast+=vec3(.135,.077,.046)*smoothstep(.43,.77,scud.r)*(.57+.43*sun);
        overcast=mix(overcast,tint,.23);
        tint=mix(overcast,tint,smoothstep(.14+.31*ridge,.95+.04*ridge,cure));
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.name='流云 · 晨光';
  sky.layers.enable(1);
  sky.frustumCulled=false;
  sky.renderOrder=8;
  garden.group.add(sky);
}
