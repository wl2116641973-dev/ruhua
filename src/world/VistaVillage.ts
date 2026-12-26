import { Finish,Stencil } from './VistaGeometry';
import type { Height } from './VistaTerrain';

const {sin,cos,PI,hypot}=Math;

export function farm(g:Stencil,night:boolean,size:number,rnd:()=>number) {
  const w=size*(4.8+1.7*rnd()),d=size*(3.6+.69*rnd());
  const upper=night && w>5.82 && d>3.92;
  const h=size*(2.55+.85*rnd())+(upper?1.93:0),rise=d*(night?.27+.091*sin(3*w):.53);
  const tile=(night?[0x934c42,0x834438,0x9f6545]:[0xbd5135,0xa7462b,0xd16d44,0x944338])[Math.floor(rnd()*(night?3:4))];
  const wall=night?0x98877a:rnd()<.6?0xffe4ac:0xf8d7bb;
  const trim=night?0x302d42:0x644532,shutter=night?0x304157:0x437673;
  g.block(0,h*.5-1.35,0,w,h+2.7,d,wall);
  g.block(0,-1.34,0,w+.13,3.12,d+.13,night?0x625755:0xa28b72,0,0,Finish.Masonry);
  for(const side of [-1,1]) {
    const x=w*.5*side;
    g.quad([x,h,-d*.5],[x,h,d*.5],[x,h+rise,0],[x,h+rise,0],wall,.73);
    g.block(0,h+rise*.5,side*d*.25,w+.48,.21,d*.5+.4,tile,0,-side*(rise+.8*rise/d),Finish.Tile);
    g.block(0,h-.16,side*(d*.5+.016),w+.21,.14,.095,trim);
    const door=side*(.07*w);
    g.block(door,.99,side*(d*.5+.02),.95,1.98,.085,trim);
    g.block(door,2.07,side*(d*.5+.135),1.28,.125,.37,trim);
    for(let i=0;i<3;i++)g.block(door,-1.57-.13*i,side*(d*.5+.16+.29*i),
      1.28+.17*i,3.31-.26*i,.35,night?0x806d60:0xc8af8b,0,0,Finish.Masonry);
    for(const sign of [-1,1]) {
      const u=sign*w*.31,v=side*(d*.5+.044);
      const lit=night && rnd()<.72;
      g.block(u,1.54,v,.89,1.16,.12,shutter);
      g.block(u,1.54,v+.072*side,.58,.86,.05,lit?(rnd()<.5?0xffb735:0xffdc73):0x2b3b49,0,0,
        lit?Finish.Window:Finish.Stone);
      g.block(u,1.02,v,.98,.085,.27,wall);
      for(const s of [-1,1])g.block(u+s*.51,1.54,v,.24,1.07,.083,shutter);
      if(upper) {
        const open=sign*side>0;
        g.block(u,3.65,v,1.01,1.24,.14,shutter);
        g.block(u,3.65,v+.08*side,.59,.91,.057,open?0xffac42:0x2d3645,0,0,open?Finish.Window:Finish.Stone);
        g.block(u,3.14,v,.97,.11,.27,wall);
      }
      if(lit) {
        g.block(u,1.63,v+side*.11,.64,.05,.045,trim);
        g.block(u,1.54,v+side*.11,.043,.89,.044,trim);
      }
    }
    const lit=night && rnd()<.58;
    g.block(x+side*.031,h*.91,0,.085,.84,.53,lit?0xffc451:shutter,0,0,lit?Finish.Window:Finish.Stone);
  }
  if(night && !upper && sin(w*8)>-.14) {
    const x=(w+1.35)*.5;
    g.block(x,-.15,0,1.62,4.29,d*.81,0x817672);
    g.block(x,2.06,0,1.94,.19,d*.93,tile,-.68,0,Finish.Tile);
    g.block(x,1.16,d*.41,.53,.76,.11,0x343243);
  }
  g.block(0,h+rise+.06,0,w+.59,.19,.32,tile);
  const chimney=w*(rnd()<.5?.29:-.29);
  g.block(chimney,h+rise,.34,.51,1.77,.47,night?0x98604a:0xb36f4a);
  g.block(chimney,h+rise+.89,.34,.64,.17,.61,trim);
  if(!night && rnd()>.38)for(const sign of [-1,1]) {
    const z=sign*d*.32;
    g.block(-chimney*.45,h+.48,z,1.07,1.15,.81,wall);
    g.block(-chimney*.45,h+.58,z+.43*sign,.48,.63,.09,shutter);
    g.block(-chimney*.45,h+1.13,z,1.3,.15,1.04,tile,0,-sign*.34);
  }
}

export function steeple(g:Stencil) {
  const limestone=0xffe6b7,slate=0x465266;
  g.block(0,3.1,0,3.26,11.6,3.26,limestone);
  for(const h of [5.72,8.51,8.96])g.block(0,h,0,3.6,.21,3.6,0xbfa785);
  for(const s of [-1,1])for(const x of [-.42,.42]){
    g.block(x,7.28,s*1.643,.52,1.49,.11,slate);
    g.block(s*1.643,7.28,x,.11,1.49,.52,slate);
  }
  g.taper(0,9,0,2.55,1.27,1.38,slate,8);
  g.taper(0,10.22,0,1.41,4.19,.04,slate,8);
  g.block(0,14.65,0,.082,1.36,.082,0x77542a);
  g.block(0,14.92,0,.84,.084,.082,0x77542a);
}

export function mill(g:Stencil,angle:number) {
  g.taper(0,-2,0,2.65,9.2,1.74,0xb4a492,12);
  g.taper(0,7.16,0,2.06,2.4,0,0x834336,12);
  g.block(0,6.52,1.85,.59,.54,1.85,0x453c47);
  g.block(0,1,2.33,1.2,2.19,.48,0x302737);
  g.block(0,4.25,-1.97,.53,.84,.29,0xffc468,0,0,Finish.Window);
  for(let i=0;i<4;i++) {
    const c=cos(angle+i*PI/2),s=sin(angle+i*PI/2);
    const point=(t:number,w:number,z:number):[number,number,number]=>[c*t-s*w,6.53+s*t+c*w,z];
    const wing=(a:number,b:number,l:number,r:number,z:number,tone:number)=>
      g.quad(point(a,l,z),point(b,l,z),point(b,r,z),point(a,r,z),tone);
    wing(.15,5.48,-.13,.11,2.82,0x261f31);
    wing(1.23,5.25,.1,.96,2.74,0xb6a579);
    wing(1.18,5.36,.93,1.03,2.8,0x332a36);
    for(let j=0;j<7;j++)wing(1.24+j*.65,1.31+j*.65,.02,1.01,2.8,0x44343f);
  }
}

export function hayrick(g:Stencil,r:number) {
  const h=r*(1.12+.24*sin(13*r));
  g.taper(0,-1.9,0,r*1.57,h+1.9,1.34*r,0xb06932,12,0,0,Finish.Straw);
  g.taper(0,h,0,r*1.49,.54*r,1.21*r,0xd6933d,12,.08,0,Finish.Straw);
  g.taper(.08,h+.53*r,0,r*1.22,.91*r,.41*r,0xffc25c,12,.17,.09,Finish.Straw);
  g.taper(.25,h+1.44*r,.09,.42*r,.21,.015,0xf5b349,12,0,0,Finish.Straw);
}

export function span(g:Stencil,height:Height,x:number,z:number,u:number,v:number,
    wood:boolean,night:boolean,rnd:()=>number) {
  const y=height(x,z),b=height(u,v),length=hypot(u-x,v-z);
  g.origin((x+u)*.5,(y+b)*.5,(z+v)*.5,Math.atan2(z-v,u-x));
  if(wood) {
    g.block(-length*.5,.41+(y-b)*.5,0,.165,1.96,.18,0x84522c);
    for(const h of [.59,1.11])g.block(0,h,0,length+.12,.128,.105,0xac7140,b-y);
  } else {
    const h=.71+.32*rnd();
    g.block(0,h*.5-.66,0,length+.045,h+1.32,.57,night?0x766f77:0xb0987e,b-y,0,Finish.Masonry);
    g.block(0,h,0,length+.04,.18,.68,night?0xaaa28e:0xe2c7a3,b-y,0,Finish.Masonry);
  }
}
