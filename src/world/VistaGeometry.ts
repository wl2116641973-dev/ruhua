import * as T from 'three';

const {sin,cos,PI}=Math;
type Point=[number,number,number];
export const enum Finish { Stone, Wood, Leaves, Window, Cypress, Blade, Straw, Tile, Masonry }

// One indexed buffer for the village, including the luminous panes.
// Tree, cypress and meadow stencils use the same vertex format in metres
// relative to the root. Ink selects a finish, never a separate draw.
export class Stencil {
  private xyz:number[]=[];
  private dye:number[]=[];
  private uv:number[]=[];
  private ink:number[]=[];
  private index:number[]=[];
  private c=1;private s=0;
  private x=0;private y=0;private z=0;
  private colour=new T.Color();
  origin(x:number,y:number,z:number,yaw=0) {
    this.x=x;this.y=y;this.z=z;this.c=cos(yaw);this.s=sin(yaw);
  }
  quad(a:Point,b:Point,c:Point,d:Point,colour:number,light=1,finish=Finish.Stone,top=1) {
    const i=this.xyz.length/3;
    this.colour.setHex(colour).multiplyScalar(light);
    for(const p of [a,b,c,d]) {
      this.xyz.push(this.x+p[0]*this.c+p[2]*this.s,this.y+p[1],this.z+p[2]*this.c-p[0]*this.s);
      const v=p===c||p===d?top:1;
      this.dye.push(this.colour.r*v,this.colour.g*v,this.colour.b*v);
      this.ink.push(finish);
    }
    this.uv.push(0,0,1,0,1,1,0,1);
    this.index.push(i,i+1,i+2,i,i+2,i+3);
  }
  // A shear follows the bank at both ends of every span, even on a steep
  // descent. The roof uses the same construction along the short axis.
  block(x:number,y:number,z:number,w:number,h:number,d:number,tone:number,
    rise=0,pitch=0,finish=Finish.Stone) {
    const p=(i:number,j:number,k:number):Point=>
      [x+i*w*.5,y+(j*h+i*rise+k*pitch)*.5,z+k*d*.5];
    const a=p(-1,-1,-1),b=p(1,-1,-1),c=p(1,-1,1),e=p(-1,-1,1);
    const A=p(-1,1,-1),B=p(1,1,-1),C=p(1,1,1),E=p(-1,1,1);
    this.quad(a,b,B,A,tone,.57,finish);
    this.quad(b,c,C,B,tone,.64+.21*this.c,finish);
    this.quad(c,e,E,C,tone,.93,finish);
    this.quad(e,a,A,E,tone,.59-.2*this.c,finish);
    this.quad(A,B,C,E,tone,1.21,finish);
    this.quad(e,c,b,a,tone,.34,finish);
  }
  taper(x:number,y:number,z:number,r:number,h:number,tip:number,tone:number,n=9,
    dx=0,dz=0,finish=Finish.Stone) {
    for(let i=0;i<n;i++) {
      const a=2*PI*i/n,b=2*PI*(i+1)/n;
      this.quad([x+r*cos(a),y,z+r*sin(a)],[x+r*cos(b),y,z+r*sin(b)],
        [x+dx+tip*cos(b),y+h,z+dz+tip*sin(b)],[x+dx+tip*cos(a),y+h,z+dz+tip*sin(a)],
        tone,.72+.23*cos(a-.91)+.065*sin(5*a),finish,1.22);
    }
  }
  geometry() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.dye,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setAttribute('ink',new T.Uint8BufferAttribute(this.ink,1));
    g.setIndex(this.index);
    return g;
  }
}

// Forked, silver-barked trees carry sprays in crossed, tilted planes.
// The high crown of a birch and the low, divided olive use different
// branch angles. Neither faces the camera during an overhead pass.
export function orchard(slender:boolean,night:boolean) {
  const g=new Stencil(),bark=slender?0xe1dbba:night?0x867965:0x876048;
  const foot=slender?.23:night?.16:.22;
  g.taper(0,-.16,0,.108,foot+.16,.059,bark,6,.04,0,Finish.Wood);
  g.taper(.04,foot,0,.065,.51,.012,bark,5,-.11,.07,Finish.Wood);
  for(let i=0;i<10;i++) {
    const angle=i*2.4,t=i/10,r=i===9?.09:(.65-.29*t)*(.87+.17*sin(13*i));
    const x=r*cos(angle),z=r*sin(angle);
    const y=(slender?.37:night?.43:.41)+t*(slender?.52:.46)+.042*sin(8*i);
    g.taper(.038,foot+t*.3,0,.042,y-foot-t*.3,.011,bark,3,x-.038,z,Finish.Wood);
    for(let j=0;j<5;j++) {
      const a=angle+2.4*j,u=.39+.14*cos(j*2.1+angle),h=.165+.04*cos(a*9);
      const X=x+.24*sin(a),Z=z+.21*cos(a),Y=y+.064*cos(j*4.2+i);
      const point=(s:number,v:number):Point=>[X+s*u*cos(a)+v*.28*sin(a),Y+v*h,Z+s*u*sin(a)-v*.28*cos(a)];
      g.quad(point(-1,-1),point(1,-1),point(1,1),point(-1,1),0xffffff,
        (.46+.49*t+.19*sin(a*5.4))*(.94+.18*cos(angle)),Finish.Leaves,1.46);
    }
  }
  return g.geometry();
}

export function cypress() {
  const g=new Stencil();
  g.taper(0,-.14,0,.15,.44,.1,0x554537,5,0,0,Finish.Wood);
  // Nested flame silhouettes, with a bent leader and two shorter spires.
  for(let k=0;k<3;k++) {
    const h=[1,.71,.58][k],r=[.94,.54,.49][k],x=[0,.49,-.56][k];
    const point=(i:number,j:number):Point=>{
      const a=i*PI/4,t=j/7;
      const w=r*(.34+sin(t*PI)**.62)*(1.-t**1.9)*(.87+.13*cos(a*3+t*8));
      return [x+.18*sin(7*t+3*k)+w*cos(a),.055+h*.945*t,.07*sin(11*t)+w*sin(a)];
    };
    for(let i=0;i<8;i++)for(let j=0;j<7;j++)
      g.quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),
        0xffffff,.67+.29*cos(i*PI/4)+.22*sin(i*9+j*.72)+.051*j,Finish.Cypress);
  }
  return g.geometry();
}

export function roadside(night:boolean,grass=false) {
  const g=new Stencil();
  const n=grass?19:night?15:8;
  for(let i=0;i<n;i++) {
    const a=i*2.4,r=.12+.46*(i/n)**.5,x=r*cos(a),z=r*sin(a);
    const h=.38+.61*cos(i*3.8)**2;
    const w=grass?.035+.017*sin(a*3):.023,dx=w*cos(a+.6),dz=w*sin(a+.6);
    const u=x+(night?.13:.04)+cos(a)*(grass?.23:.17),v=z+sin(a)*(grass?.26:.2);
    const foot:Point=[x-dx,-.62,z-dz],heel:Point=[x+dx,-.62,z+dz];
    if(grass) {
      const X=.68*x+.32*u,Z=.68*z+.32*v;
      const left:Point=[X-dx,h*.53,Z-dz],right:Point=[X+dx,h*.53,Z+dz];
      g.quad(foot,heel,right,left,0xffffff,.26+.13*sin(5*a),Finish.Stone,2.4);
      g.quad(left,right,[u+.012,h,v],[u,h,v],0xffffff,.68+.3*sin(5*a),Finish.Stone,1.67);
      continue;
    }
    g.quad(foot,heel,[u+.012,h,v],[u-.012,h,v],night?0xb09553:0x638143,.48,Finish.Blade,2.1);
    if(night) {
      // Wheat awns bend in the same direction as the stems.
      g.quad([u-.019,h-.02,v],[u+.023,h-.025,v],[u+.105,h+.14,v+.034],
        [u+.051,h+.21,v-.02],0xffffff,.52+.17*cos(a),Finish.Stone,2.35);
    } else {
      for(let j=0;j<5;j++){
        const b=a+j*PI*.4,X=.121*cos(b),Z=.121*sin(b),t=h+.052+.025*sin(6*b);
        g.quad([u-.03*Z,h,v+.03*X],[u+.02*Z,h,v-.02*X],
          [u+X+.63*Z,t,v+Z-.63*X],[u+X-.63*Z,t+.028,v+Z+.63*X],
          0xffffff,.58+.21*cos(b),Finish.Stone,2.3);
      }
      g.quad([u-.041,h+.027,v],[u,h+.018,v-.044],[u+.043,h+.021,v],[u,h+.032,v+.044],
        0xffc554,1.32,Finish.Blade);
    }
    for(const s of [-1,1]) {
      const X=x+.13*cos(a)*s,Z=z+.14*sin(a)*s;
      g.quad(foot,heel,[X+.16*s,h*.49,Z],[X+.07*s,h*.41,Z-.11],
        night?0x978343:0x678339,.37+.15*s,Finish.Blade,1.85);
    }
  }
  return g.geometry();
}
