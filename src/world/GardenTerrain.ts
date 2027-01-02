import { MathUtils } from 'three';
import { countryside } from './VistaTerrain';
import { worldEdge } from './SolidField';

const {sin,cos,abs,hypot,max,min}=Math;
const {smoothstep,lerp}=MathUtils;
export const shore=(x:number,z:number)=>hypot(x/(7.18+1.25*sin(.52*z)+.64*sin(.81*z)),(z-1)/17);
export const stream=(z:number)=>(9*sin(.074*z)+4*sin(.17*z))*smoothstep(abs(z),16,29);
export const crossings=[-32,34].map(z=>({z,x:stream(z),half:11}));
export const bamboo=[[8,-4],[-8,-11],[8,13],[-13,3],[6,-16],[14,3]];
export const tea={x:-64,z:-57};
export const studio={x:54,z:-53};
export const overlooks=[
  {x:49,z:-77,h:17,r:37},{x:-68,z:61,h:21,r:43},
  {x:98,z:12,h:14,r:32},{x:-93,z:-45,h:12,r:28},
];
export const currents=[
  [-7,6,4,.66],[0,23,8,1.18],[24,38,10,1.14],[-31,-40,11,1.2],
  [-56,53,13,1.1],[49,-69,11,1.12],[76,14,10,1.16],[-8,87,13,1.04],
];
export function thermal(x:number,z:number,y:number) {
  let strength=0;
  for(const [u,v,r,power] of currents) {
    const d=(x-u)**2+(z-v)**2;
    if(d<r*r) strength=max(strength,power*(1-smoothstep(d,.04*r*r,r*r)));
  }
  return strength*(1-smoothstep(y,23,36));
}

// A long central stream feeds two broad arms. Negative distance is water.
// The islands, planting, paths, collision samples and shore shading all
// use this field, including at the join with the registered pool.
export function bank(x:number,z:number) {
  const wave=1.25*sin(x*.24+z*.09)+.83*cos(z*.34-x*.18);
  const channel=abs(x-stream(z))-5.2-1.2*sin(.13*z);
  const east=hypot((x-50)*.69,z-48)-21+wave;
  const west=hypot((x+49)*.71,(z+48)*1.04)-21-wave;
  const north=hypot(x*.65,z+86)-15.5+wave;
  const south=hypot(x*.81,z-84)-17.5-wave;
  const streamBed=max(channel,abs(z)-91,12-abs(z));
  const arm=max(abs(abs(z)-47-3.4*sin(.18*abs(x)))-4.7,abs(x)-31,-Math.sign(z)*x-6);
  const islands=min(hypot(x-44,z-53)-6.8,hypot(x+50,z+43)-5.1,hypot(x+5,z-88)-5);
  return max(min(streamBed,east,west,north,south,arm),-islands);
}

function nativePool(x:number,z:number) {
  const r=shore(x,z);
  const height=-.135+smoothstep(r,.86,1.24)*(.48+.12*sin(x)*cos(z*.73))+
    smoothstep(r,1.32,2.8)*(1+.53*sin(.53*x+z*.21)+.37*sin(.72*z));
  const paved=smoothstep(abs(x),7.9,8.36)*(1-smoothstep(abs(x),10.39,11.64))*
    (1-smoothstep(abs(z),1.34,2.04));
  return lerp(height-.68*(1-smoothstep(r,.77,.97)),.291,paved);
}
function outer(x:number,z:number) {
  const edge=max(abs(x),abs(z)),d=bank(x,z);
  const ripples=.53*sin(.18*x+.09*z)+.26*cos(.31*z-.12*x)+.17*sin(.53*x+.25*z);
  let hills=0;
  for(const hill of overlooks) hills+=hill.h*(1-smoothstep(hypot(x-hill.x,z-hill.z),1,hill.r));
  const foothills=2.3+1.1*sin(x*.062+.031*z)+1.06*cos(z*.092-.034*x);
  const rim=smoothstep(edge,95,137)*(9+4*sin(x*.12+z*.063)+2*cos(z*.21))+
    smoothstep(edge,129,178)*(20+9*sin(.065*z-.078*x)+8*sin(.16*x+.08*z));
  const base=-.84+1.34*smoothstep(d,-3.2,1.65)+smoothstep(d,1,16)*(foothills+ripples+hills)+rim;
  return edge>121 ? countryside(x,z,base,false) : base;
}
const studioY=outer(studio.x,studio.z);
export function soil(x:number,z:number) {
  const t=smoothstep(hypot(x,z*.85),13,23);
  if(!t) return nativePool(x,z);
  let y=outer(x,z);
  if(t<1) {
    const estuary=smoothstep(abs(z),14,19)*(1-smoothstep(abs(x-stream(z)),1.5,5.2));
    y=lerp(nativePool(x,z),y,max(t,estuary));
  }
  // Grade the aprons and the house plot, leaving the channel bed intact.
  for(const b of crossings) {
    const dx=abs(x-b.x),dz=abs(z-b.z);
    if(dx<18 && dz<7) {
      const blend=(1-smoothstep(dx,13.4,18))*(1-smoothstep(dz,3.56,7));
      y=lerp(y,Math.min(y,.42),blend);
      y=lerp(y,.445,smoothstep(dx,6,9)*blend);
    }
  }
  const plot=max(abs(x-studio.x)*.68,abs(z-studio.z));
  if(plot<13) y=lerp(studioY,y,smoothstep(plot,7.8,13));
  const table=hypot(x-tea.x,z-tea.z);
  if(table<7) y=lerp(.5,y,smoothstep(table,4,7));
  return y;
}
export const ground=(x:number,z:number)=>max(.035,soil(x,z));

export function path(x:number,z:number) {
  const ring=abs(hypot(x/11.6,(z-1)/19.9)-1-.034*sin(z*.79+x*.22))*12;
  const radial=abs(z-2.4*sin(.105*x)*smoothstep(abs(x),12,30))+max(0,8.6-abs(x));
  const lake=abs(hypot((abs(x)-50)*.73,z-(x>0?48:-48))-25.4+1.2*sin(.17*z-.08*x));
  const valley=abs(abs(x-stream(z)*.56)-15-2.1*cos(z*.15));
  const house=abs(x-studio.x+3*sin((z+47)*.11))+max(-48-z,z,0);
  return min(ring,radial,abs(z-7.62)+max(x+6,-12-x,0),valley,lake,house,
    abs(z-34)+max(abs(x)-47,0),abs(z+32)+max(abs(x)-47,0),
    abs(hypot(x,z)-99+5*sin(.046*x+.074*z)));
}

export function clearPlot(x:number,z:number,pad=0) {
  return abs(x)<worldEdge-1 && abs(z)<worldEdge-1 &&
    !crossings.some(b=>abs(z-b.z)<3+pad && abs(x-b.x)<13+pad) &&
    !(abs(x-studio.x)<12+pad && abs(z-studio.z)<10+pad) &&
    hypot(x-tea.x,z-tea.z)>4+pad && hypot(x+68,z+40)>4+pad &&
    !currents.some(([u,v,r])=>(x-u)**2+(z-v)**2<(r*.8+pad)**2);
}
