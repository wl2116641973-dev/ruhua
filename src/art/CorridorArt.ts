import { CanvasTexture, SRGBColorSpace } from 'three';

export function linen(size:number,paint:(c:CanvasRenderingContext2D)=>void) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  paint(canvas.getContext('2d')!);
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

// The live aisle and the local opening frames use the same six seeded studies.
// Paint in sRGB, using a broken filbert edge and a raised ridge of pigment on
// the lit side. Coordinates are pixels on a small square of linen.
const {sin,cos,PI,max,min,abs,sqrt,floor}=Math;
const tau=PI*2, size=256;
const clamp=(n:number)=>max(0,min(n,1));
function mix(a:number,b:number,t:number) {
  const v=clamp(t),u=1-v;
  return ((a>>16)*u+(b>>16)*v)<<16 |
    (((a>>8)&255)*u+((b>>8)&255)*v)<<8 | ((a&255)*u+(b&255)*v);
}

export function pigments(index:number) {
  let seed=1890+index;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  const pick=(colors:number[])=>colors[floor(rand()*colors.length)];
  const spread=(w:number)=>(rand()+rand()-1)*w;
  const pixels=new Uint8ClampedArray(size*size*4);
  const tooth=Float32Array.from({length:4096},()=>rand()-.5);

  function ground(top:number,horizon:number,base:number,y0:number) {
    for(let y=0,i=0;y<size;y++) {
      const col=y<y0?mix(top,horizon,y/y0):mix(horizon,base,(y-y0)/(size-y0));
      for(let x=0;x<size;x++) {
        pixels[i++]=col>>16; pixels[i++]=(col>>8)&255; pixels[i++]=col&255; pixels[i++]=255;
      }
    }
  }

  function dab(x:number,y:number,w:number,h:number,angle:number,col:number,opacity=1) {
    const c=cos(angle),s=sin(angle);
    const dx=abs(c)*w+abs(s)*h,dy=abs(s)*w+abs(c)*h;
    const x0=max(0,floor(x-dx)),x1=min(255,x+dx),y1=min(255,y+dy);
    const grain=seed&4095,r=col>>16,g=(col>>8)&255,b=col&255;
    for(let j=max(0,floor(y-dy));j<=y1;j++) {
      const v=j-y;
      for(let i=x0;i<=x1;i++) {
        const u=i-x;
        const along=(u*c+v*s)/w,across=(v*c-u*s)/h;
        const fibre=tooth[(grain+floor(across*h*1.4))&4095];
        const coverage=1-along*along-across*across+.26*fibre;
        if(coverage<=0) continue;
        const weight=min(1,coverage*min(5,1.3+h))*opacity;
        const light=1+.17*fibre-.105*across*(c-s);
        const k=(j*size+i)*4;
        pixels[k]+=(r*light-pixels[k])*weight;
        pixels[k+1]+=(g*light-pixels[k+1])*weight;
        pixels[k+2]+=(b*light-pixels[k+2])*weight;
      }
    }
  }
  // Broken brush runs along a quadratic arc, thinning at the lifted tip.
  function sweep(x:number,y:number,mx:number,my:number,ex:number,ey:number,h:number,col:number,alpha=1) {
    const n=Math.ceil((Math.hypot(x-mx,y-my)+Math.hypot(ex-mx,ey-my))/4);
    for(let j=0;j<n;j++) {
      const t=(j+.5)/n,u=1-t;
      dab(u*u*x+2*u*t*mx+t*t*ex,u*u*y+2*u*t*my+t*t*ey,3.4+rand()*2,
        h*(.35+.75*sin(PI*t))+.42,Math.atan2(u*(my-y)+t*(ey-my),u*(mx-x)+t*(ex-mx)),col,alpha);
    }
  }

  function sunflowers() {
    ground(0x8c9e85,0xd3bc78,0xc89545,199);
    for(let i=0;i<3100;i++) {
      const x=rand()*256,y=rand()*256;
      dab(x,y,4+rand()*11,1+rand()*2,y>197?spread(.12):.95+.75*sin(.06*x+.02*y)+spread(.4),
        pick([0xdcb768,0xb2b879,0x87a299,0xebcf85,0x9d883f]),.29);
    }
    sweep(-4,210,88,199,260,201,1.7,0x875725);
    dab(105,237,86,10,.03,0x604626,.61);
    const flowers=[[58,80,29],[116,37,26],[174,51,31],[206,112,30],[42,132,20],[86,116,29],
      [151,121,23],[123,83,33],[79,48,18],[200,153,16],[167,90,20]];
    for(const [x,y] of flowers) {
      sweep(128+spread(32),176,124+spread(54),111,x,y,2.7,0x55602c);
      for(let j=0;j<3;j++) {
        const a=rand()*tau;
        sweep(x,y,x+28*cos(a),y+23*sin(a),x+39*cos(a),y+25*sin(a)+17,5+rand()*4,
          pick([0x445632,0x807035,0x637832,0x948231]));
      }
    }
    for(const [x,y,r] of flowers) {
      const slant=rand()*.38+.61;
      for(let i=0;i<85;i++) {
        const a=i*2.4,dx=cos(a),dy=sin(a)*slant,d=(.46+.37*rand())*r;
        const col=i<30?pick([0x985327,0xc17622,0xcc8123]):pick([0xebac2d,0xeebc36,0xf2cf61,0xde9222]);
        dab(x+d*dx,y+d*dy,r*(.18+rand()*.33),.8+r*.062,a+spread(.8),col);
      }
      const dark=pick([0x593526,0x8b4320,0xac6021,0x776220]);
      dab(x,y,r*.51,r*.51*slant,0,dark);
      for(let i=0;i<160;i++) {
        const a=i*2.4,d=sqrt(rand());
        dab(x+cos(a)*r*d*.53,y+sin(a)*r*d*.53*slant,1.7,.97,a+1.57,
          mix(dark,pick([0x442a1b,0xb07c27,0x592f20,0xf1a82b]),.37+.6*d),.94);
      }
    }
    // Warm earthenware, with a cool reflected edge and a broken ochre glaze.
    for(let y=157;y<=237;y++) {
      const w=34-6*sin((y-155)*.085)+6*sin((y-184)*.06)-.047*max(0,y-220)**2;
      for(let x=-w;x<w;x+=2) {
        const t=x/w,col=y<198+4*cos(t*2)?0xcd832a:0xddd09a;
        dab(129+x,y,2.9,1.45,spread(.4),mix(col,0x684326,.59*t*t+.27*t),.85);
      }
    }
    for(const [y,r,h,color] of [[157,36,3,0x70502a],[159,35,1.6,0xcaa044],[200,42,1.3,0x905625],[235,30,2,0x8b6127]]) {
      sweep(129-r,y-2,129,y+6,129+r,y-3,h,color,.86);
    }
    for(let j=0;j<90;j++) {
      const y=162+rand()*67;
      dab(113+spread(8),y,3+rand()*5,1.1,1.6+spread(.4),y<200?0xf3c359:0xe8dbab,.45);
    }
  }

  function wave() {
    ground(0xb69370,0xe5d3ae,0x497e92,122);
    for(let i=0;i<1550;i++) {
      const x=rand()*256,y=rand()*180;
      dab(x,y,6+rand()*13,1+rand()*3,spread(.08),pick([0xd0b691,0xf0deb9,0x775d56,0xdfb979]),.17);
    }
    // Fuji and a receding bank of mist, glimpsed through the curl.
    for(let i=0;i<1450;i++) {
      const x=174+spread(72),y=136+rand()*49;
      const h=y-133-abs(x-174)*.76;
      if(h<0) continue;
      dab(x,y,4,1.6,x<174?-.61:.55,h<12+spread(5)?0xe9dfc4:x<174?0x497889:0x294668,.82);
    }
    // Sweep the swell in ribbons from the foreground to the crest.
    const blues=[0x132f55,0x1b436b,0x2a6385,0x6794a1,0xacc4b7];
    for(let j=0;j<4;j++) {
      for(let i=0;i<2400;i++) {
        const x=rand()*260,t=(x-145)/113,top=180+23*j-(61-8*j)*t*t,y=top+rand()*52;
        dab(x,y,5+rand()*11,1.5+rand()*3,-t*.7+spread(.18),pick(blues),.75);
      }
    }
    for(let k=0;k<29;k++) {
      const a=k/29;
      sweep(-16,94+6*k,19+95*a,-21+1.7*k,151-58*a,66+7*a,6.3,blues[(k*7)%4]);
      sweep(151-58*a,66+7*a,-51+120*a,20+95*a,3+9*k,244-19*a,4.6,blues[(k*3+1)%4]);
    }
    for(let i=0;i<1500;i++) {
      const a=PI*(.87+rand()*1.15),r=rand();
      const x=102+cos(a)*(61+40*r),y=104+sin(a)*(52+31*r);
      if(x>115 && y>69) continue;
      dab(x,y,4+rand()*7,1.5+rand()*2,a+1.54,pick(blues),.73);
    }
    const foam=[0xb9cfbf,0xe7ddba,0xf2e9d3,0xf1e5c3];
    for(let k=0;k<63;k++) {
      const t=k/63,x=2+157*t,y=98-62*sin(2.9*t)-14*t+spread(13);
      const d=rand()*21+5;
      sweep(x-12,y+11,x+8,y-9,x+d,y+6+d*.68,2.7+rand()*4,pick(foam));
      for(let j=0;j<14;j++) dab(x+spread(13),y+spread(18),.9+rand()*2,1.15,rand()*tau,pick(foam));
    }
    for(let i=0;i<660;i++) {
      const x=rand()*275;
      const y=147+62*sin(x*.018-.85)+spread(11);
      dab(x,y,3+rand()*5,1.7,cos(x*.018-.85),pick(foam),.9);
    }
    sweep(69,210,140,260,242,182,3.5,0x997243);
    sweep(64,207,140,254,244,180,1.6,0xe3c990);
    for(let i=0;i<270;i++) {
      const x=rand()*209;
      dab(x,rand()*115+10,rand()*1.6+.5,1,.32,pick(foam));
    }
  }
  function wheat() {
    ground(0x367697,0xb3c9b3,0xd09542,135);
    for(let i=0;i<2400;i++) {
      const x=rand()*256,y=rand()*150;
      dab(x,y,5+rand()*10,1+rand()*3,.34*sin(x*.075+y*.029)+spread(.22),
        pick([0x91bbc2,0x50879d,0x8abbb9,0x3d7f97,0xc4ceac]),.6);
    }
    for(const [cx,y,w,h] of [[13,43,82,24],[89,79,68,23],[147,46,54,31],[236,68,76,28],[207,15,61,14]]) {
      for(let i=0;i<370;i++) {
        const a=rand()*tau,r=sqrt(rand()),x=cx+r*w*cos(a);
        dab(x,y+r*h*sin(a)+7*sin(x*.06),5+rand()*9,1+rand()*3,.27*cos(x*.06)+.68*cos(a)+spread(.2),
          pick([0xe8ddba,0xdfd3ac,0xabc5bf,0xf1e3c4,0xb7cecb]),.83);
      }
    }
    // Mauve mountains descend behind strips of blue-green olive trees.
    for(let i=0;i<3300;i++) {
      const x=rand()*256,y=121+11*sin(x*.055)+4*sin(x*.11)-x*.058+rand()*58;
      dab(x,y,4+rand()*8,1.8+rand()*2,.55*cos(.055*x)+spread(.34),
        y<139?pick([0x587693,0x476d85,0x7389a3,0x637694]):pick([0x485648,0x5d795c,0x3c5e56,0x738454,0x243e47]),.89);
    }
    for(let i=0;i<6000;i++) {
      const x=rand()*256,y=166+14*sin(x*.029)-.016*x+rand()*115;
      const red=sin(.059*x+.16*y+.45*sin(.03*x));
      const base=red<-.4?0xb3712f:red>.37?0xe3b754:0xcb9033;
      dab(x,y,4+rand()*9,.9+rand()*2.1,spread(.38)+.42*cos(.029*x)-.19,
        mix(base,pick([0x976529,0xe9c86a,0xaca84c,0xf0db8a]),rand()*.79));
    }
    for(const [cx,y,w,h] of [[55,34,17,143],[76,73,11,106],[41,87,8,93],[228,99,5,53]]) {
      for(let i=0;i<880;i++) {
        const t=rand(),b=spread(1),x=cx+b*w*(.15+sin(2.47*t))+3*sin(12*t);
        const col=pick([0x15333a,0x1b3d34,0x324a36,0x1e3940,0x233731]);
        dab(x,y+t*h,3+rand()*10,.8+rand()*2,1.5+spread(.43)-.31*sin(13*t)+b*.57,
          mix(col,0x8f9045,max(0,.34-b)*rand()*.66));
      }
    }
    for(let i=0;i<230;i++) {
      const x=rand()*256;
      dab(x,233+spread(27),3+rand()*7,1,-1.9+spread(.45),pick([0xf3cc67,0x714b24,0x887439,0xeea934]),.8);
    }
  }

  function sunrise() {
    ground(0x657d95,0xd2b595,0x315372,119);
    for(let i=0;i<5200;i++) {
      const x=rand()*256,y=rand()*256,sea=y>=121;
      const hue=sea?pick([0x446984,0x4f7c8f,0x7e959e,0x929c99,0x35506c]):
        pick([0x708595,0xbcafa3,0x97abb2,0xe6b391,0x9098a0]);
      dab(x,y,4+rand()*15,1.2+rand()*3,spread(.18)-.07,hue,sea?.64:.45);
    }
    for(let i=0;i<900;i++) {
      const x=rand()*256,y=113+spread(15);
      dab(x,y,4+rand()*9,1+rand()*3.5,spread(.39),pick([0x757f89,0x656e84,0x566984,0x859197]),.43);
    }
    for(let k=0;k<26;k++) {
      const x=rand()*256,y=68+rand()*43,d=rand()*14;
      sweep(x,120,x+spread(3),96,x+d*.2,y,rand()*.8,0x304f6d,.48);
      if(k%3===0) {
        sweep(x,y+9,x+9,y+6,x+12,y-2,.72,0x334768,.54);
        for(let i=0;i<40;i++) dab(x+rand()*33,y+spread(7)-4,5+rand()*6,1+rand()*4,-.13,0x4b627a,.095);
      }
      for(let i=0;i<11;i++) dab(x+spread(5),124+rand()*35,2+rand()*7,1.6,spread(.15),0x33486c,.38);
    }
    for(let i=0;i<870;i++) {
      const x=rand()*256,y=108+spread(18);
      dab(x,y,4+rand()*16,1.5+rand()*2,spread(.19),pick([0x6e8091,0x95909b,0x5e7385,0x95a3a4]),.22);
    }
    for(let i=0;i<70;i++) dab(162+spread(17),77+spread(16),8,3,0,0xf4a363,.079);
    dab(162,76,12.7,12.7,0,0xe55e3a); dab(161,75,11,11,0,0xfa8440);
    for(let i=0;i<128;i++) {
      const y=125+rand()*105;
      dab(162+spread(10+(y-121)*.2),y,1+rand()*10,.7+rand()*1.55,-.04+spread(.15),
        pick([0xca5e39,0xec8b41,0xebb772,0xed783b]),.88);
    }
    for(const [x,y,s] of [[198,141,.31],[119,162,.57],[64,195,1]]) {
      const ink=0x233b50;
      sweep(x-29*s,y-5*s,x,y+12*s,x+28*s,y-5*s,5*s,ink);
      sweep(x-21*s,y,x,y+3*s,x+24*s,y,3*s,ink);
      for(const d of [-8,6]) {
        const h=d<0?13:20;
        dab(x+d*s,y-h*s*.43,h*s*.54,3*s,1.56,ink);
        dab(x+d*s,y-h*s,3.7*s,2.9*s,0,ink);
      }
      sweep(x-1,y-12*s,x+14*s,y,x+22*s,y+12*s,.79*s,ink);
      for(let j=0;j<42;j++) dab(x+spread(22)*s,y+(8+rand()*32)*s,2+rand()*10*s,1.05,-.1,ink,.61);
    }
  }

  function waterGarden() {
    ground(0x364b41,0x819990,0x344a5c,133);
    // An opening in the foliage lets a violet-blue sky into the water.
    for(let j=0;j<5900;j++) {
      const x=rand()*256,y=rand()*256;
      const light=clamp(1-abs(x-134-23*sin(y*.054))/127);
      const leaf=pick([0x284843,0x38604e,0x486955,0x608063,0x697b4d,0x273d4b]);
      const sky=pick([0x7d89a8,0xb2b6b7,0x7293a5,0x9a9cba,0xbab5ad]);
      dab(x,y,4+rand()*10,1.3+rand()*3,y<140?1.67+spread(.38):spread(.18),
        mix(leaf,sky,light*(.35+rand())),.79);
    }
    for(let j=0;j<46;j++) {
      const x=rand()*256,y=(x>60 && x<179?15:48)+rand()*80;
      sweep(x-25,-5,x+24,y*.2,x,y,3,0x243f3e,.71);
      for(let k=0;k<43;k++) {
        const t=rand();
        dab(x+spread(8)-26+82*t-57*t*t,y*t,3+rand()*7,.95+rand()*1.9,1.3+.68*t+spread(.39),
          pick([0x657a34,0x869552,0xb4ab60,0x335736,0x4d7543,0x527353]),.83);
      }
    }
    for(const [cx,cy,r] of [[39,134,48],[186,142,48],[120,181,70],[210,217,86],[21,230,52]]) {
      for(let j=0;j<94;j++) {
        const x=cx+spread(r),y=cy+spread(r*.3);
        dab(x,y+3,10,2.9,-.17,0x1f4141,.9);
        dab(x,y,5+rand()*10,1.7+rand()*2.6,spread(.2)-.12,pick([0x487562,0x71955c,0x7d9362,0x86a071,0x86ab93]));
        dab(x-3,y-1.7,4+rand()*4,1.05,-.12,0xbac27f,.76);
      }
      for(let j=0;j<6;j++) {
        const x=cx+spread(r),y=cy+spread(r*.27),s=y/189;
        dab(x,y,9*s,2.6*s,0,0x8d4b57);
        for(let k=0;k<18;k++) {
          const a=PI*(1+rand());
          dab(x+cos(a)*4*s,y+sin(a)*3*s,4*s,1.53*s,a,pick([0xe8acac,0xe4cbc4,0xf0dec1,0xe99083,0xbd6982]));
        }
        dab(x,y-1,2.8,1,0,0xf6c856);
      }
    }
  }
  function rhone() {
    ground(0x1e315b,0x468395,0x152747,132);
    for(let i=0;i<5500;i++) {
      const x=rand()*256,y=rand()*256;
      const a=y<126?.57*sin(.035*x-.023*y):-.08;
      dab(x,y,3+rand()*9,1.4+rand()*2.2,a+spread(.22),
        mix(pick([0x1d375a,0x21396b,0x20385c,0x1d3353]),pick([0x54969b,0x487495,0x4f7992]),(1-abs(y-126)/142)*rand()),.83);
    }
    const stars=[[26,85,4],[44,35,6],[82,44,5],[115,58,6],[142,54,5],[159,25,5],[207,33,6],[195,68,5],[230,101,4],[104,16,3]];
    for(const [x,y,r] of stars) {
      for(let k=0;k<116;k++) {
        const a=rand()*tau,d=rand()*r*2.8;
        dab(x+cos(a)*d,y+sin(a)*d,1+rand()*3.4,1.1,a+PI/2,d>r?0x6e9e9a:0xe4c466,d>r?.28:.7);
      }
      dab(x,y,r*.62,r*.56,0,0xffeba1);
    }
    for(let i=0;i<700;i++) {
      const x=rand()*256,y=127+sin(.014*x)*4+spread(5+7*cos(.01*x)**2);
      dab(x,y,3+rand()*4,1.4+rand()*2,rand()*PI,pick([0x132a43,0x1b2a39,0x25334a]));
    }
    for(const x of [32,39,175,211]) sweep(x,131,x,118,x+1,93+rand()*21,2.4,0x233049);
    for(const x of [9,24,43,65,79,108,119,140,157,181,194,220,237,252]) {
      const y=121+rand()*11,d=20+rand()*91,scale=.45+.64*rand();
      for(let j=0;j<96;j++) {
        const t=rand();
        dab(x+spread(5+t*6),133+t*d,1+rand()*6,.9+rand(),-.19+spread(.27),
          pick([0xbb7a2c,0xeeb245,0xd5962f,0xf6d071]),(1-t*.67)*.69);
      }
      dab(x,y,13*scale,10*scale,0,0xd59234,.34);
      dab(x,y,4*scale,3*scale,0,0xe3a83b); dab(x+1,y-1,2.5*scale,2.1*scale,0,0xffec94);
      for(let j=0;j<6;j++) dab(x+spread(13),y+spread(5),1.2,1.1,.12,0xe1c88b,.81);
    }
    for(const [x,y,w] of [[40,201,65],[136,226,89]]) {
      sweep(x-w*.66,y-12,x,y+13,x+w*.64,y-14,7,0x142439);
      sweep(x-w*.66,y-14,x,y-4,x+w*.64,y-17,1.4,0xb78141);
      sweep(x,y,x-3,y-36,x-5,y-63,1.45,0x142439);
      sweep(x-w*.54,y-12,x,y+6,x+w*.58,y-14,4.8,0x0e213a);
      sweep(x-w*.39,y-9,x-12,y-37,x-5,y-57,.6,0x223650);
      sweep(x-5,y-53,x+13,y-31,x+w*.49,y-12,.54,0x192c45);
      for(let i=0;i<120;i++) dab(x+spread(w*.63),y+5+rand()*23,3+rand()*10,1.45,spread(.29),0x16283e,.77);
    }
  }

  [sunflowers,wave,wheat,sunrise,waterGarden,rhone][index]();
  // Slightly uneven warp and weft, and the fall-off of the picture light.
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const k=(x+y*size)*4;
    const edge=((x-127)/154)**2+((y-96)/185)**2;
    const light=1-.22*edge+.02*((x&1)+(y&1)-1)+.045*tooth[(k>>2)&4095];
    pixels[k]=pixels[k]*light+2;pixels[k+1]*=light;pixels[k+2]*=light*.97;
  }
  return pixels;
}

export function study(index:number,pixels=pigments(index)) {
  return linen(size,c=>c.putImageData(new ImageData(pixels,size,size),0,0));
}

