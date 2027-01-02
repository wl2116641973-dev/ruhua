import * as T from 'three';
import { patch, tau } from '../gameplay/Atelier';
import { arch,front,railHeight,railX } from '../gameplay/MonetCG';
import type { MonetWorld } from './MonetWorld';
import { Coat, Joinery, finial, sides, sin,cos,PI,abs } from './GardenJoinery';

export type Mark=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,rx?:number,ry?:number,rz?:number)=>void;
type Tools={rose:Mark,stone:Mark,leaf:Mark,flower:Mark,peg:Mark,rock:Mark,rnd:()=>number,
  ground:(x:number,z:number)=>number};
export const barque={x:-4.08,z:7.72,yaw:.54};
// Stagger the short boarding planks along the angled gunwale. The last few
// centimetres overlap its feathered support, leaving the rest of the hull free.
export const boardingPlanks=[-4.96,-4.90,-4.82,-4.72,-4.61].map((end,i)=>({
  start:-5.11,end,z:barque.z+(i-2)*.2,halfWidth:.1
}));
export const mooring=(x:number,z:number)=>x< -2.4 && x> -7.9 && z>5.35 && z<10.1;

export function* buildGardenCraft(garden:MonetWorld,{stone,leaf,flower,rose,peg,rock,rnd,ground}:Tools) {
  const j=new Joinery(garden);
  const boards=[0x799784,0x88a298,0x94aea2,0x658780,0x89a498];
  const pick=(colors:number[])=>colors[Math.floor(rnd()*colors.length)];
  const slope=(x:number)=>Math.atan(-.061*x);
  // Lock the handrail centre line and deck to the same measured parabola.
  const rail=(h:number,z:number,w:number,d:number,c:number)=>
    j.rail(t=>{const x=17*t-8.5;return [x,arch(x)+h,z,0,slope(x)]},68,w,d,c);
  rail(-.13,0,.074,2.42,0x253f41);
  for(const face of sides) {
    const z=face*front;
    rail(-.174,z,.27,.21,0x37716e);
    rail(-.291,z,.068,.244,0x2d484f);
    rail(-.028,z,.075,.239,0x92b5a5);
    rail(-.227,z+face*.111,.023,.019,0x7c9e88);
    rail(.49*railHeight,z,.113,.112,0x5c978e);
    rail(.49*railHeight+.045,z,.022,.126,0x9bbdb3);
    rail(railHeight-.044,z,.148,.15,0x508f8c);
    rail(railHeight-.105,z,.023,.164,0x315d62);
    rail(railHeight+.032,z,.026,.174,0xb3cdbb);
    rail(-.24,z*.62,.143,.157,0x384b48);
  }
  for(let i=0;i<68;i++) {
    const x=-8.375+i*.25,a=slope(x),y=arch(x)+.006*(rnd()-.5);
    const span=2.425+.041*rnd();
    j.rail(t=>[x+.058*sin(a),y-.058*cos(a),(.5-t)*span,PI/2,0,a],1,.116,.241/cos(a),pick(boards),Coat.Timber,.009);
    for(const sign of sides) {
      for(const dx of [-.068,.068]) {
        const z=sign*(.887+.018*sin(i));
        peg(x+dx,y+dx*Math.tan(a)+.004,z,.016,.006,.016,0x3d4b42);
        peg(x+dx,y+dx*Math.tan(a)+.008,z,.009,.005,.009,0xe1b678);
      }
    }
    if(i%4===0) {
      j.board(x,y-.236,0,2.68,.134,.153,0x365b5b,PI/2);
      for(const sign of sides) {
        j.board(x,y-.224,1.347*sign,.11,.086,.043,0x86a696,0,a);
        peg(x,y-.224,sign*1.376,.023,.021,.014,0xcb965b);
      }
    }
  }
  yield;
  const anchors=[-8.32,-6.51,...[95,382,691,975].map(x=>railX(x)),5.77,8.32];
  for(const x of anchors) for(const sign of sides) {
    const y=arch(x),z=sign*front;
    j.board(x,y+railHeight/2,z,railHeight,.15,.174,0x5c9691,0,PI/2,Coat.Paint,.022);
    j.board(x,y+.044,z,.267,.135,.281,0x91afa6);
    j.board(x,y+.134,z,.208,.048,.222,0x446c6d);
    j.board(x,y+railHeight-.029,z,.204,.071,.216,0xabc9b5);
    finial(j,x,y+railHeight,z,abs(x)>5?1.15:.74);
    for(const face of sides) {
      for(const dx of sides) j.board(x+dx*.048,y+railHeight*.53,z+.088*face,railHeight-.26,.012,.009,0x96bbb0,0,PI/2);
      for(const h of [.23,railHeight*.49,railHeight-.113]) {
        j.board(x,y+h,z+.089*face,.114,.081,.024,0x334e45);
        peg(x,y+h,z+.105*face,.034,.034,.011,0x827246);
        peg(x,y+h,z+.117*face,.021,.021,.012,0xf1cb80);
        j.board(x,y+h,z+.129*face,.027,.004,.003,0x665331,0,x*.55);
      }
    }
  }
  yield;
  for(const [center,span,sign] of [[-6.3,2,1],[-3.85,.77,1],[4.91,1.57,1],
    [7.02,1,1],[-5.4,2,-1],[3.35,1.26,-1],[6.2,1.56,-1]]) {
    yield;
    const tendril=(x:number,n:number)=>[x,arch(x)+railHeight+.122*sin(6*x+n)-.034,sign*(front+.128*cos(6*x+n)),n?.009:.022];
    for(const n of [0,1.6]) j.stroke(Array.from({length:36},(_,i)=>tendril(center+span*(i/17.5-1),n)),n?0x819453:0x675234,Coat.Timber,Math.ceil(span*42));
    for(let k=0;k<span*28;k++) {
      const [x,y,z]=tendril(center-span+k*.071,0);
      for(let n=0;n<4;n++)
        leaf(x,y,z,.082,.14,.16+.1*rnd(),pick([0x567832,0x88a947,0x42684d,0xabb85f]),rnd()-.4,rnd()*tau,rnd()-.5);
      if(k%3!==0 || rnd()<.18) continue;
      const drop=.27+.64*rnd()**2,Z=sign*(front+.184),tilt=.146*(rnd()-.5);
      j.stroke([[x,y,z,.011],[x-.026,y+.047,Z,.008],[x,y-drop*.46,Z+.024,.006],[x+tilt,y-drop,Z,.002]],0x657643,Coat.Timber,9,5);
      for(let i=0;i<30;i++) {
        const f=i/30,a=i*2.4,r=(1-f)*.086+.01;
        flower(x+tilt*f*f+cos(a)*r,y-drop*f,Z+r*sin(a)+.024*sin(f*PI),r*.54+.018,.039+.027*(1-f),r*.5+.017,
          pick(f<.45?[0x7253ac,0x9474d0,0xb999dd]:[0xc8b2e4,0xf1ddff,0x9881cf]),-.64,a);
      }
    }
  }
  for(const sign of sides) {
    for(const face of sides) {
      const x=sign*8.35,z=face*front;
      stone(x,.21,z,.79,.51,.64,0x616856);
      stone(x,.453,z,.68,.103,.57,0x929579);
      for(let i=0;i<26;i++) rock(x+.74*(rnd()-.5),.498,z+.56*(rnd()-.5),.064+rnd()*.082,.019+.049*rnd(),.078,pick([0x6b803c,0x9eae59,0x4b692d]));
    }
    if(sign===1) {
      stone(8.94,.247,-front,.76,.494,.633,0x767963);
      stone(8.94,.517,-front,.795,.066,.654,0xa6a688);
    }
    for(let k=0;k<4;k++) {
      const x=sign*(8.7+.4*k),y=.389-.018*k;
      stone(x,y-.103,0,.391,.206,1.91,k%2?0x97947e:0x81846f);
      garden.solids.box(x,0,y-.21,y,.4,1.91,0,0,true);
    }
  }
  yield* j.frame('太鼓桥 · 弯梁与铜饰');
  yield;
  yield* buildBarque(garden);
  const dock=new Joinery(garden);
  for(let i=0;i<10;i++) {
    const x=-5.23-.252*i;
    dock.board(x,.222,7.62,1.74+.065*rnd(),.105,.24,pick([0x8e7953,0x927f61,0x827758]),PI/2,0,Coat.Timber);
    for(const sign of sides) peg(x,.278,7.62+sign*.64,.019,.008,.019,0x4a493e);
  }
  for(const {start,end,z,halfWidth} of boardingPlanks)
    dock.board((start+end)/2,.235,z,end-start,.08,2*halfWidth-.006,0x927f61,0,0,Coat.Timber);
  for(const z of [6.86,8.38]) {
    dock.board(-6.35,.131,z,2.51,.13,.13,0x4d4631,0,0,Coat.Timber);
    for(const x of [-5.32,-6.95]) {
      dock.turn(x,0,z,[[-.31,.099],[.06,.092],[.34,.083],[.51,.087],[.531,.08],[.532,0]],0x716040,Coat.Timber);
      dock.stroke(Array.from({length:40},(_,i)=>[x+.091*cos(.67*i),.348+.0036*i,z+.091*sin(.67*i),.016]),0xd2b577,Coat.Timber,52,6);
    }
  }
  dock.stroke([[-5.32,.431,6.86,.021],[-5.19,.34,6.66,.021],[-5.066,.409,6.17,.021],[-5.05,.562,6.12,.021]],0xc2a16c,Coat.Timber,22);
  yield* dock.frame('系舟 · 缆绳与栈桥');
  yield;
  const gate=new Joinery(garden);
  for(let j=0;j<4;j++) {
    const z=-9.3+j*1.53,x=11.88,y=ground(x,z);
    for(const s of sides) {
      const a=x+s*1.24;
      gate.board(a,y+1.18,z,3.35,.115,.115,0x536b48,0,PI/2);
      garden.solids.cylinder(a,z,ground(a,z),y+2.78,.089);
      for(let k=0;k<3;k++) gate.board(a,y+1.24+k*.62,z,1.68,.074,.064,0x758564,PI/2);
      gate.stroke(Array.from({length:33},(_,i)=>[a+.095*sin(i*.68),y+i*.09,z+.096*cos(i*.68),.031-i*.00055]),0x665538,Coat.Timber,44);
      for(let k=0;k<28;k++) leaf(a+.09*sin(k),y+.1*k,z+.09*cos(k),.126,.19,.23,0x78914d,.28,k*2.4);
    }
    for(const offset of [0,.189]) gate.stroke(Array.from({length:17},(_,i)=>[x+1.24*cos(i*PI/16),y+2.79+(.72+offset)*sin(i*PI/16),z,.051-.117*offset]),0x6e805b,Coat.Paint,36,8);
    for(let k=0;k<18;k++) {
      const a=(k+.5)*PI/18,X=x+1.24*cos(a),Y=y+2.79+.72*sin(a);
      if(k%3===0) gate.board(X,Y,z,1.67,.061,.075,0x657e52,PI/2);
      for(let n=0;n<9;n++) {
        const Z=z+rnd()-.5;
        leaf(X,Y,Z,.145,.24,.31,pick([0x497043,0x789246,0x48814c]),-.6,rnd()*tau);
        if(rnd()>.67) rose(X,Y+.091,Z,.129,.123,.13,pick([0xc76470,0xe5a29d,0xf3c7bd]),.58+rnd(),rnd()*tau);
      }
    }
    yield;
  }
  yield* gate.frame('蔷薇廊 · 双拱');
}

function* buildBarque(garden:MonetWorld) {
  const j=new Joinery(garden);
  const width=(u:number)=>.644*(1-.97*u*u);
  const point=(s:number,u:number,v:number)=>[s*width(u)*(.63+.38*v),-.077+.48*v+.157*u*u,1.96*u];
  // Bevelled, overlapping strakes travel from stem to stern. Inner returns
  // overhang each rib. Both gunwales follow the sheer, even at the tips.
  for(const s of sides) {
    for(let k=0;k<6;k++) {
      const sections=[[0,-.013],[0,.024],[.09,.031],[.96,.018],[1,.009],[1,-.014]];
      j.add(patch(44,5,(p,t,f)=>{
        const [e,lip]=sections[Math.round(f*5)],u=2*t-1;
        const [x,y,z]=point(s,u,(k+e)/6);
        p.set(x+lip*s,y,z);
      },false),[0x133d37,0x195441,0x216849,0x297852,0x3b885a,0x489462][k],Coat.Timber,2,.112);
    }
    for(const [v,r,col] of [[1,.038,0xe8c790],[.89,.01,0x154b3e],[.26,.014,0xceac64]]) {
      j.stroke(Array.from({length:23},(_,k)=>{const [x,y,z]=point(s,k/11-1,v);return [x+.024*s,y,z,r]}),col,Coat.Paint,48,10);
    }
    for(let k=0;k<6;k++) {
      const u=(k+.5)/6;
      j.board(s*.372*u,.075,0,3.59*Math.sqrt(1-u*.92),.053,.061,k%2?0xa17649:0x886241,PI/2,0,Coat.Timber);
    }
    for(const u of [-.8,-.6,-.4,-.2,0,.2,.4,.6,.8]) {
      const p=point(s,u,.98);
      j.stroke([[0,.104,p[2],.026],[p[0]*.62,.108+.08*u*u,p[2],.028],[p[0]*.701,.16+.14*u*u,p[2],.034],[p[0]*.91,p[1],p[2],.025]],0xb69766,Coat.Timber,11,7);
      j.turn(p[0]*.91,p[1],p[2],[[0,.021],[.009,.019],[.013,0]],0xf1c684);
    }
    yield;
  }
  j.add(patch(10,40,(p,t,v)=>{const u=2*v-1;p.set((2*t-1)*width(u)*.78,.041+.13*u*u+.035*(2*t-1)**2,1.96*u)},false),0x675235,Coat.Timber);
  for(const z of [-1.05,-.14,.9]) {
    const w=1.79*width((abs(z)+.132)/1.96),y=z===-1.05?.384:.345;
    if(z===-1.05) {
      j.add(patch(10,12,(p,t,f)=>{
        const v=z+.488*(f-.5);
        p.set((2*t-1)*width(v/1.96)*.925,y+.032,v);
      },false),0xc5a575,Coat.Timber);
      j.board(0,y-.002,z,w,.06,.465,0xb8936a,0,0,Coat.Timber);
    } else j.board(0,y,z,w,.063,.285,0xc5a575,0,0,Coat.Timber);
    for(const s of sides) j.turn(s*w*.4,y+.03,z,[[0,.021],[.008,.019],[.009,0]],0x9b773a);
  }
  for(const s of sides) {
    j.stroke([[0,-.04,1.87*s,.041],[0,.294,1.961*s,.047],[0,.58,1.96*s,.046]],0x86694a,Coat.Timber,10,9);
    j.turn(0,.575,1.96*s,[[0,.056],[.027,.055],[.043,.039],[.048,.001]],0xceab68);
  }
  const oar=(z:number)=>.126-.131*z;
  j.stroke([[oar(-.768),.415,-.768,.009],[oar(-.74),.415,-.74,.041],[oar(-.606),.411,-.606,.036],[oar(-.56),.407,-.56,.023],[oar(.98),.402,.98,.027],[oar(1.57),.397,1.57,.011]],0xe4bc7f,Coat.Timber,26,12);
  j.add(patch(16,21,(p,u,t)=>{
    const z=1.02+t*.69;
    p.set(oar(z)+(.022+.086*sin(PI*t**1.5)**.56)*cos(u*tau),.396+.018*sin(t*tau)+.016*sin(u*tau),z);
  }),0xb68c58,Coat.Timber);
  j.stroke(Array.from({length:65},(_,i)=>[.18+(.136-i*.0014)*cos(.493*i),.124+.001*i,.452+(.136-i*.0014)*sin(.493*i),.014]),0xd2bf8d,Coat.Timber,86);
  yield* j.frame('绿舟 · 搭接船板、弯肋与柳叶桨',garden.boat);
}
