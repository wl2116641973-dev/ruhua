import {MathUtils,Vector3,Vector4} from 'three';

export const surfaceZ=.013;
export const sheetWidth=.408,sheetHeight=.28,aspect=sheetHeight/sheetWidth;
export const passes=[0,8,22,36] as const;
export const progressSteps=[0,6,16,24] as const;
const {clamp}=MathUtils;
const {sin,cos,sqrt,PI}=Math;
const width=40,height=27;
export const exposureWidth=160,exposureHeight=110;

// All distances, including curl and brush radius, are in page widths.
// The renderer projects onto the chord, then offsets along its normal.
export class SketchPlan {
  readonly paths=Array.from({length:passes[3]},()=>new Vector4());
  readonly styles=this.paths.map(()=>new Vector4());
  readonly timing=new Float32Array(passes[3]);
  readonly wells=[0,1,4];

  point(index:number,t:number,out:Vector3) {
    const {x,y,z,w}=this.paths[index],dx=z-x,dy=(w-y)*aspect;
    const offset=4*t*(1-t)*this.styles[index].y/Math.hypot(dx,dy);
    return out.set(sheetWidth*(x-.5+t*dx-offset*dy),sheetHeight*(y-.5)+sheetWidth*(t*dy+offset*dx),surfaceZ);
  }
}

type Sample={x:number;y:number;l:number;chroma:number;edge:number;angle:number;well:number};

// Pool the linear exposure into perceptual colours. WebGL and paper UV both
// start at the bottom left. Keep the strongest pixel for specular accents.
export function planSketch(pixels?:Uint8Array) {
  const plan=new SketchPlan();
  const samples:Sample[]=[],colors=new Float32Array(width*height*3);
  const peak:number[]=[],px:number[]=[],py:number[]=[];
  let seed=197;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    const k=j*width+i;
    let r=0,g=0,b=0,max=-1;
    if(pixels) {
      for(let v=1+4*j;v<5+4*j;v++) for(let u=i*4;u<i*4+4;u++) {
        const p=4*(v*exposureWidth+u),l=2*pixels[p]+7*pixels[p+1]+pixels[p+2];
        r+=pixels[p];g+=pixels[p+1];b+=pixels[p+2];
        if(l>max){max=l;px[k]=(u+.5)/exposureWidth;py[k]=(v+.5)/exposureHeight;}
      }
    } else {
      // A non-blocking fallback for context loss or a missed readback.
      r=g=b=1600+900*sin(i*.23+j*.35)+460*cos(j*.64-i*.29);
    }
    r=colors[3*k]=sqrt(r/4080);g=colors[3*k+1]=sqrt(g/4080);b=colors[3*k+2]=sqrt(b/4080);
    peak[k]=pixels?sqrt(max/2550):r;
    samples.push({x:(i+.5)/width,y:(j+.5)/height,l:.21*r+.72*g+.07*b,
      chroma:Math.max(r,g,b)-Math.min(r,g,b),edge:0,angle:0,
      well:r+g+b>2.35?4:b>r&&b>g?0:g>r?1:r>g*1.4?2:3});
  }
  // Sum RGB gradient products over a neighbourhood. This preserves the
  // tangent of a bridge or a tree even across equal-luminance colours.
  for(let j=2;j<height-2;j++) for(let i=2;i<width-2;i++) {
    const k=j*width+i,s=samples[k];
    let xx=0,xy=0,yy=0;
    for(let v=-1;v<=1;v++) for(let u=-1;u<=1;u++) for(let c=0;c<3;c++) {
      const p=3*(k+v*width+u)+c;
      const dx=colors[p+3]-colors[p-3],dy=colors[p+3*width]-colors[p-3*width];
      xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;
    }
    s.angle=.5*Math.atan2(2*xy,xx-yy)+PI/2;
    s.edge=Math.min(1,sqrt((xx+yy)/4));
  }

  const cover=new Float32Array(samples.length);
  let lastX=.5,lastY=.5;
  for(let n=0;n<passes[3];n++) {
    const line=n<2,ground=n>=2&&n<8,body=n>=8&&n<22,light=n>=30;
    // Highlights may sit directly on an earlier contour or dark accent.
    if(n===2||n===8||n===22||n===30) cover.fill(0);
    let best=-1,k=0;
    for(let j=2;j<height-2;j++) for(let i=2;i<width-2;i++) {
      const id=j*width+i,s=samples[id],centre=1-Math.abs(.5-s.x)-.5*Math.abs(.5-s.y);
      const interest=line ? .08+s.edge :
        ground ? .68+.28*s.chroma+.14*s.l-.29*s.edge :
        body ? .36+.6*s.chroma+.44*s.edge+.14*centre :
        light ? (.04+peak[id]**3*(.35+s.edge+1.6*(peak[id]-s.l)))*
          (.24+.76*clamp((Math.min(s.x,1-s.x)-.055)*8,0,1)) :
          .04+s.edge*(1.34-s.l)+.28*s.chroma;
      // Work locally for two or three strokes, then compare a different
      // mass. The lay-in is deliberately spread across the composition.
      const distance=(s.x-lastX)**2+((s.y-lastY)*aspect)**2;
      const grouping=ground||line||n%3===1 ? 1 : .55+.68/(1+17*distance);
      const score=interest*(1-cover[id])*grouping*(.82+.28*rand());
      if(score>best){best=score;k=id;}
    }
    const s=samples[k];
    const x=light?px[k]??s.x:s.x,y=light?py[k]??s.y:s.y;
    const theta=s.angle+(rand()-.5)*(ground?1.48:body?.68:.39)+(s.edge<.045?rand()*PI:0);
    const len=line?.28:ground?.32+.19*rand():body?.115+.16*rand():light?.014+.033*rand():.045+.069*rand();
    const radius=line?.007:ground?.228+.05*rand():body?.129+.053*rand():light?.013+.016*rand():.024+.029*rand();
    const bend=(rand()-.5)*len*(line?.22:.31);
    const dx=.5*len*cos(theta),dy=.5*len*sin(theta)/aspect;
    const path=plan.paths[n].set(clamp(x-dx,.052,.948),clamp(y-dy,.077,.923),
      clamp(x+dx,.052,.948),clamp(y+dy,.077,.923));
    if((lastX-x)*dx+(lastY-y)*dy*aspect*aspect>0) path.set(path.z,path.w,path.x,path.y);
    const travel=Math.hypot(path.x-lastX,(path.y-lastY)*aspect);
    lastX=path.z;lastY=path.w;
    const margin=Math.min(path.x,1-path.x,path.z,1-path.z,
      aspect*path.y,aspect*(1-path.y),aspect*path.w,aspect*(1-path.w))-.045;
    plan.styles[n].set(radius,clamp(bend,-margin,margin),.81+.19*rand(),rand()*6.28);
    plan.timing[n]=.65+len+travel*.91+rand()*.26;
    if(n===2) plan.wells[0]=s.well;
    if(n===8) plan.wells[1]=s.well;
    const a=path.z-path.x,b=(path.w-path.y)*aspect;
    const spread=line?.18:ground?.235:body?.146:light?.12:.094;
    for(let id=0;id<samples.length;id++){
      const u=samples[id].x-path.x,v=(samples[id].y-path.y)*aspect;
      const t=clamp((u*a+v*b)/(a*a+b*b),0,1);
      const d=((u-a*t)**2+(v-b*t)**2)/(spread*spread);
      cover[id]=Math.max(cover[id],1/(1+d*d));
    }
  }
  for(let round=0;round<3;round++){
    const first=passes[round],end=passes[round+1];
    let total=0;
    for(let i=first;i<end;i++) plan.timing[i]=total+=plan.timing[i];
    for(let i=first;i<end;i++) plan.timing[i]/=total;
  }
  return plan;
}
