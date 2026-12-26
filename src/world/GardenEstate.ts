import { patch } from '../gameplay/Atelier';
import { crossings,ground,studio,tea } from './GardenTerrain';
import type { MonetWorld } from './MonetWorld';
import type { Mark } from './GardenCraft';
import { Coat, Joinery, finial, eave, sides, sin, cos, PI } from './GardenJoinery';

export const journal={x:crossings[1].x-12.45,z:crossings[1].z-2.76};
export function* estate(garden:MonetWorld,wood:Mark,stone:Mark,leaf:Mark,flower:Mark,rnd:()=>number) {
  for(const {x,z,half} of crossings) {
    const j=new Joinery(garden);
    garden.solids.box(x,z,-.92,.52,2*half,2.82,0,0,true);
    for(let i=0;i<88;i++) {
      j.board(x-half+.125+i*.25,.463+.004*rnd(),z,2.82+.04*rnd(),.11,.24,i%3?0xa59471:0x917e62,PI/2,0,Coat.Timber);
    }
    j.board(x,.36,z,half*2,.12,2.8,0x403d37);
    for(const side of sides) {
      const edge=z+side*1.34;
      garden.solids.box(x,edge,.38,1.57,2*half-.52,.17);
      for(const h of [.64,1.04,1.49]) j.board(x,h,edge,half*2-.46,.093,.119,0x487668);
      j.board(x,1.55,edge,half*2-.47,.039,.152,0xb2c1a1);
      j.board(x,.34,edge,half*2,.16,.16,0x486258);
      for(let i=0;i<=12;i++) {
        const u=x+(i-6)*1.77;
        j.board(u,.61,edge,2.08,.14,.141,0x486960,0,PI/2);
        for(const h of [.52,1.51]) j.board(u,h,edge,.205,.073,.18,0x92ac90);
        finial(j,u,1.65,edge,.95);
        if(i<12) {
          j.rail(t=>[u+1.77*t,.71+.245*sin(PI*t),edge,0,Math.atan(.435*cos(PI*t))],12,.062,.07,0x75967a);
          for(const d of sides) j.board(u+.885+d*.23,.843,edge,.562,.052,.073,0x5a8270,0,d*.64);
        }
        if(i%2===0) for(let k=0;k<18;k++) {
          const dx=.55*(rnd()-.5);
          leaf(u+dx,1.54,edge,.16,.19,.34,0x758c44,.46,rnd()*6.28);
          if(k%3===0) flower(u+dx,1.57+rnd()*.11,edge+.063*side,.068,.078,.083,0xffb79c);
        }
      }
      yield;
    }
    yield* j.frame(z>0?'南岸木桥 · 柳拱':'北岸木桥 · 柳拱');
  }
  const j=new Joinery(garden);
  for(const [x,z,h] of [[journal.x,journal.z,.99],[tea.x,tea.z,1.14]]) {
    const y=ground(x,z),s=h-y;
    garden.solids.box(x,z,y-.25,h,1.08,.74);
    j.turn(x,y,z,[[-.08,.383],[.012,.381],[.062,.352],[.086,.257],[.125,.252],
      [.16,.172],[s*.54,.126],[s-.183,.177],[s-.137,.247],[s-.112,.258],[s-.11,.001]],0xb79f7e,Coat.Stone,24);
    for(const k of [-.15,-.117]) j.turn(x,h+k,z,[[0,.238],[.016,.255],[.025,.214]],0xc69148);
    j.board(x,h-.098,z,1.008,.064,.697,0x63776c,0,0,Coat.Paint,.022);
    j.board(x,h-.04,z,1.08,.08,.74,0xf1d9ae,0,0,Coat.Plaster,.021);
    for(const d of sides) {
      j.board(x,h-.049,z+.371*d,1.042,.013,.007,0xc4914a,0,0,Coat.Bronze);
      j.board(x+.541*d,h-.049,z,.698,.013,.007,0xc4914a,PI/2,0,Coat.Bronze);
    }
  }
  yield;
  const green=0x366861,cream=0xe6d4ac;
  j.turn(tea.x,0,tea.z,[[.405,3.53],[.462,3.63],[.503,3.56],[.506,.01]],0xc4ae8a,Coat.Stone,32);
  for(const r of [1.64,2.63,2.78,3.42]) j.turn(tea.x,0,tea.z,[[.509,r],[.509,r+.036]],0x516e62,Coat.Stone,48);
  const roof=(u:number,v:number,a:number)=>{
    const h=PI/8,t=(u*2-1)*sin(h),r=3.97*v;
    return [tea.x+r*(sin(a)*cos(h)+cos(a)*t),4.39+2.07*(1-v)**2+.42*(2*u-1)**4*v**3,
      tea.z+r*(cos(a)*cos(h)-sin(a)*t)];
  };
  for(let i=0;i<8;i++) {
    const a=i*PI/4,b=a+PI/8,u=sin(b),v=cos(b),x=tea.x+3*u,z=tea.z+3*v;
    garden.solids.cylinder(x,z,.39,4.38,.134);
    j.turn(x,0,z,[[.45,.258],[.55,.258],[.61,.23],[.64,.196],[.74,.172],[.78,.196],[.8,.01]],0x908974,Coat.Stone);
    j.turn(x,0,z,[[.77,.143],[.86,.127],[1,.119],[3.79,.102],[3.92,.14],[4.31,.165]],cream,Coat.Paint);
    for(const h of [.81,3.71,3.92,4.09]) {
      j.turn(x,h,z,[[0,.138],[.034,.165],[.073,.16],[.087,.126]],green,Coat.Paint);
      j.turn(x,h+.035,z,[[0,.167],[.015,.169]],0xc8a05a);
    }
    const X=tea.x+2.77*sin(a),Z=tea.z+2.77*cos(a);
    for(const [h,t,d,c] of [[4.21,.21,.19,green],[4.103,.052,.213,cream],[4.342,.057,.257,0x9c6c43]])
      j.board(X,h,Z,2.46,t,d,c,a);
    for(const s of sides) {
      const p=(d:number,h:number,r:number)=>[X+s*cos(a)*d,h,Z-s*sin(a)*d,r];
      j.stroke([p(1.12,3.22,.083),p(1.01,3.58,.074),p(.68,3.94,.062),p(.25,4.13,.051)],green,Coat.Paint,17);
      j.stroke([p(1.06,3.64,.031),p(.91,3.89,.044),p(.98,4.02,.043),p(1.09,3.96,.021)],0xc1914e,Coat.Bronze);
    }
    j.add(patch(12,16,(p,t,r)=>{const [x,y,z]=roof(t,r,a);p.set(x,y,z)},false),0x30615e,Coat.Tile,10,15);
    for(const t of [0,.2,.4,.6,.8]) {
      j.stroke(Array.from({length:12},(_,n)=>[...roof(t,n/11,a),t===0?.084:.032]),t===0?0x6e9685:0x52897d,Coat.Paint,18,8);
    }
    for(const [off,r,c] of [[0,.08,green],[-.074,.043,0xc6a262],[-.129,.057,0x593c30]]) {
      const pts=Array.from({length:11},(_,n)=>{const [x,y,z]=roof(n/10,1,a);return [x,y+off,z,r]});
      j.stroke(pts,c,Coat.Paint,17);
    }
    for(let k=0;k<11;k++) {
      const [x,y,z]=roof((k+.5)/11,.956,a);
      j.board(x,y-.158,z,.52,.097,.078,cream,a-PI/2);
    }
    j.stroke(Array.from({length:43},(_,n)=>[x+.15*sin(n*.41),.74+n*.082,z+.15*cos(n*.41),.022-.0003*n]),0x686538,Coat.Timber,48);
    for(let k=0;k<68;k++) {
      const h=.78+3.36*rnd(),t=(h-.74)*5;
      leaf(x+.14*sin(t),h,z+.14*cos(t),.187,.21,.34,0x639052,.52,t);
      if(k%3===0) flower(x+.196*sin(t),h+.12,z+.196*cos(t),.12,.113,.121,k%2?0xca6289:0xef9bb5,1.05,t);
    }
    yield;
  }
  j.turn(tea.x,6.33,tea.z,[[0,.31],[.14,.254],[.2,.13],[.26,.17],[.34,.093],[.41,.149],[.55,.101],[.88,0]],0xc99a51,Coat.Bronze,24);
  yield* j.frame('水榭 · 八角攒尖与卷草雀替');
  yield;

  const {x,z}=studio,y=ground(x,z);
  const wall=0xe8a486,ivory=0xf5e1bb,trim=0x38644f;
  const house=new Joinery(garden);
  stone(x,y+.16,z,19,.49,8.9,0x989182);
  house.board(x,y+3.1,z,18.8,5.7,8.7,wall,0,0,Coat.Plaster);
  garden.solids.box(x,z,y-.13,y+5.99,19,8.91,0,2.39);
  for(const side of sides) {
    eave(house,x,y,z,side,19.9);
    const plane=z+side*4.37;
    for(const [h,t,d,c] of [[.48,.21,.26,0xcc9774],[2.93,.097,.18,ivory],[3.01,.047,.22,0x976a54],
      [5.54,.155,.24,0xcd8e6b],[5.67,.11,.38,ivory],[5.81,.16,.58,trim]]) house.board(x,y+h,plane,18.98,t,d,c);
    house.board(x,y+5.82,z+side*4.92,20,.143,.145,trim);
    for(const h of [1.71,4.31]) for(let i=-3;i<=3;i++) {
      const X=x+2.61*i,Z=plane,Y=y+h;
      const door=!i&&h<2;
      house.board(X,Y,Z,1.43,2.083,.136,0xb77556,0,0,Coat.Plaster);
      house.board(X,Y,Z,1.32,1.95,.151,ivory);
      // Keep the seven playable windows on the same plane as the hit rays.
      wood(X,Y,Z+.084*side,1.12,1.78,.051,0x486779);
      for(let k=-1;k<=1;k++) house.board(X,Y+.44*k,Z+.13*side,1.15,.04,.047,ivory);
      house.board(X,Y,Z+.14*side,1.78,.058,.056,ivory,0,PI/2);
      house.board(X,Y+.995,Z+.079*side,1.51,.109,.221,ivory);
      house.board(X,Y+1.064,Z+.089*side,1.61,.041,.265,0xcd9474);
      house.board(X,Y-.977,Z+.073*side,1.58,.136,.315,ivory);
      for(const d of sides) {
        const L=X+.94*d;
        house.board(L,Y,Z,.49,1.91,.134,trim);
        for(const edge of sides) house.board(L+edge*.217,Y,Z+.086*side,1.89,.051,.047,0x598565,0,PI/2);
        for(let k=0;k<14;k++) wood(L,Y-.813+.127*k,Z+.101*side,.395,.093,.056,k%3?0x659571:0x538466,.47*side);
        for(const dy of [-.78,0,.78]) {
          house.board(L,Y+dy,Z+.124*side,.455,.067,.034,0x406752);
          house.board(L-.12*d,Y+dy,Z+.15*side,.21,.022,.028,0x413e32);
        }
      }
      if(door) {
        // A shallow leaded canopy with turned wall brackets leaves the
        // centre of the playable door pane unobstructed.
        for(let k=-7;k<=7;k++) {
          const u=X+k*.144;
          house.board(u,y+2.924,Z+side*.53,1.068,.053,.143,k%2?0x477a65:0x5d8e79,-side*PI/2,-.193);
          house.board(u,y+2.81,Z+side*1.049,.138,.091,.052,0x2e564a);
        }
        for(const d of sides) {
          const u=X+.97*d;
          house.stroke([[u,y+2.184,Z+side*.157,.037],[u,y+2.54,Z+side*.396,.032],[u,y+2.773,Z+side*.935,.043]],trim,Coat.Paint,11);
          house.stroke([[u,y+2.624,Z+side*.527,.019],[u,y+2.776,Z+side*.425,.024],[u,y+2.67,Z+side*.303,.018],[u,y+2.603,Z+side*.377,.009]],0x9e8144,Coat.Bronze);
        }
        house.board(X,y+.615,Z+.164*side,1.33,.55,.129,trim);
        for(const d of sides) house.board(X+d*.31,y+.61,Z+.24*side,.496,.389,.062,0x537d61);
        house.turn(X+.093,Y-.52,Z+.237*side,[[-.054,0],[-.04,.045],[0,.054],[.04,.045],[.054,0]],0xc69b54);
        for(let k=0;k<3;k++) {
          const top=y+.34-k*.109,u=Z+side*(.483+.44*k);
          house.board(X,top-.135,u,2.22+.28*k,.27,.468,0xbaa981,0,0,Coat.Stone);
          garden.solids.box(X,u,y-.08,top,2.22+.28*k,.47,0,0,true);
        }
      } else if(h<2 || i%2===0) {
        house.board(X,Y-1,Z+.206*side,1.52,.26,.385,0xb45b3f,0,0,Coat.Plaster);
        house.board(X,Y-.88,Z+.211*side,1.613,.084,.463,0xd48652,0,0,Coat.Plaster);
        for(let k=0;k<57;k++) {
          const u=X+1.48*(rnd()-.5),v=Y-.89+.32*rnd();
          leaf(u,v,Z+.32*side,.156,.19,.38,0x518048,rnd(),rnd()*6.28);
          if(k%2) flower(u,v+.122,Z+(.37+.099*sin(8*k))*side,.099,.093,.106,
            k%3?(k%4===1?0xc22c4b:0xe9535f):ivory,.65+.63*rnd(),side===1?.67*sin(k):PI+.67*sin(k));
          if(k%5===0) {
            const p=Z+.446*side;
            house.stroke([[u,v,p,.008],[u+.043,v-.19,p+.046*side,.007],[u-.051,v-.412,p+.068*side,.003]],0x426036,Coat.Paint,7,4);
            for(let m=0;m<5;m++) leaf(u+.028*sin(m),v-m*.083,p+.064*side,.096,.159,.143,
              m%2?0x739440:0x3e703f,.94,side===1?.83*cos(4*m):PI+.83*cos(4*m));
          }
        }
      }
      if(i%2===0) yield;
    }
    for(const s of sides) {
      const X=x+side*7.66,D=z+s*1.44;
      house.board(X,y+8.77,D,.86,3.11,.67,0xb3674c,0,0,Coat.Plaster);
      for(const h of [9.89,10.16,10.31]) house.board(X,y+h,D,1.07,.114,.86,ivory,0,0,Coat.Stone);
      for(const dir of sides) house.turn(X+dir*.211,y+10.32,D,[[0,.161],[.23,.132],[.29,.16],[.34,.16],[.34,.1],[.1,.089]],0xa05235,Coat.Plaster);
      const corner=x+side*9.31;
      for(let k=0;k<18;k++) house.board(corner,y+.46+k*.29,z+s*4.26,k%2?.29:.47,.275,k%2?.47:.29,0xe6c199,0,0,Coat.Stone);
      house.stroke([[corner,y+5.86,z+s*4.91,.054],[corner,y+5.43,z+s*4.59,.054],[corner,y+.34,z+s*4.59,.054],[corner,y+.21,z+s*4.76,.059]],0x456960,Coat.Paint);
    }
    house.add(patch(2,1,(p,u,v)=>p.set(x+side*9.398,y+5.914+v*2.482,z+(2*u-1)*4.36*(1-v)),false),wall,Coat.Plaster);
    for(const s of sides) house.board(x+side*9.47,y+7.074,z+s*2.51,5.62,.194,.16,ivory,-s*PI/2,-.473);
    yield;
  }
  // Dormer cheeks, recessed panes and individual gable flashings break up
  // the slate roof. The ridge remains visible between the two chimneys.
  for(const k of [-2,0,2]) {
    const u=x+2.61*k,Z=z+3.56;
    house.board(u,y+7.113,Z-.748,1.41,1.21,1.56,0xbd8662,0,0,Coat.Plaster);
    house.board(u,y+7.101,Z+.072,1.22,1.18,.12,ivory);
    house.board(u,y+7.096,Z+.144,1.032,.936,.061,0x415665);
    for(const d of sides) {
      house.board(u+d*.444,y+7.937,Z-.632,1.139,.116,2.055,0x3c4c5d,0,-d*.52);
      house.board(u+d*.444,y+7.925,Z+.401,1.139,.135,.069,ivory,0,-d*.52);
    }
    house.add(patch(1,1,(p,t,v)=>p.set(u+(t-.5)*1.53*(1-v),y+7.663+.505*v,Z+.11),false),trim);
    house.board(u,y+7.094,Z+.19,1.053,.046,.043,ivory);
    house.board(u,y+7.094,Z+.19,1.012,.054,.055,ivory,0,PI/2);
    house.board(u,y+6.588,Z+.197,1.49,.147,.326,ivory);
    yield;
  }
  house.board(x,y+8.433,z,20,.198,.234,0x79685e);
  yield* house.frame('吉维尼画室 · 粉墙与石板瓦');
}
