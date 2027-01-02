import { CatmullRomCurve3, DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, Vector3 } from 'three';

// Coordinates in the uncropped 1152 × 864 plate. Z is the width of the loaded brush.
// Each path runs from the point where the strand lands to the last lifted bristle.
const paths=[
  [[362,216,3],[440,165,25],[525,149,36],[620,163,38],[688,210,35],
   [711,271,32],[682,318,30],[624,328,25],[591,298,19],[586,268,3]],
  [[1072,96,4],[1027,104,22],[1007,140,30],[1016,177,32],[1050,197,27],
   [1087,187,17],[1105,151,3]],
  [[441,505,3],[392,503,20],[362,468,26],[367,420,24],[408,394,23],
   [452,412,21],[469,455,18],[451,479,12],[427,484,2]],
].map(points=>new CatmullRomCurve3(points.map(([x,y,r])=>new Vector3(x,y,r))));
export const landings=[.285,.46,.635];
export const strokeDuration=.35;
export const brushPoint=(i:number,t:number,out:Vector3)=>paths[i].getPointAt(t,out);
const W=1152,H=864;
const {sin,cos,floor,max,min}=Math;

// One immutable data plate for the dome, the museum and the paper map.
// R = linen, G = colour index, B = reveal clock, A = chipped coverage.
// CPU rasterisation runs once; no canvas readback, clock texture or per-frame upload.
export class MissingStrokes {
  // The portal may already show the sky before the awakening film begins.
  // Keep the ink reveal independent of the later wind and lighting cues.
  readonly repair={value:0};
  readonly pixels:Uint8Array;
  readonly texture:DataTexture;
  constructor(readonly curves=paths, readonly crop=36, plate?:Uint8Array) {
    this.pixels=plate??new Uint8Array(W*H*4);
    const tex=this.texture=new DataTexture(this.pixels,W,H);
    tex.magFilter=LinearFilter;
    tex.minFilter=LinearMipmapLinearFilter;
    tex.generateMipmaps=true;
    tex.needsUpdate=true;
    if(plate) return;
    const p=new Vector3(),q=new Vector3();
    const distance=new Float32Array(W*H).fill(Infinity);
    let seed=1889;
    const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5;
    for(let i=0;i<3;i++) {
      const n=Math.ceil(curves[i].getLength()/2);
      curves[i].getPointAt(0,p);
      for(let j=1;j<=n;j++) {
        curves[i].getPointAt(j/n,q);
        const dx=q.x-p.x,dy=q.y-p.y,inv=1/(dx*dx+dy*dy);
        const span=Math.ceil(max(p.z,q.z)+10);
        for(let y=floor(p.y)-span;y<=p.y+span;y++) for(let x=floor(p.x)-span;x<=p.x+span;x++) {
          const a=x-p.x,b=y-p.y,k=max(0,min(1,(a*dx+b*dy)*inv));
          const side=(a*dy-b*dx)*Math.sqrt(inv);
          const radius=p.z+k*(q.z-p.z);
          const d=Math.sqrt((a-k*dx)**2+(b-k*dy)**2)-radius;
          const ix=x+y*W;
          if(d>=distance[ix]) continue;
          distance[ix]=d;
          const t=(j-1+k)/n;
          // Longitudinal bristle channels break up the torn edge.
          const tooth=side+.94*sin(t*26)+.51*sin(t*53);
          const grain=sin(tooth*2.34)+.62*sin(tooth*4.8)+.42*sin(tooth*8.3);
          const rag=d+grain*2.6+2.3*sin(t*57)+2.1*sin(t*104)+noise()*4.1+2.6*cos(tooth*.73+t*8);
          const off=4*ix;
          // Coordinate noise leaves the ragged edge's seeded sequence intact.
          const thread=sin(x*2.73+.17*sin(y*.41))+.74*cos(y*2.41+.2*sin(x*.31));
          this.pixels[off]=128+44*thread+18*grain;
          this.pixels[off+1]=i*120;
          this.pixels[off+2]=255*(landings[i]+strokeDuration*max(0,min(1,t+grain*.013+.022*side/radius)));
          this.pixels[off+3]=255*(1-MathUtils.smoothstep(rag,-1.3,1.1));
        }
        p.copy(q);
      }
    }
  }
  // The marker and the black gap share the same curve and aperture.
  anchor(index:number,t:number) {
    const p=this.curves[index].getPointAt(t);
    return {x:(p.x-this.crop)/(W-2*this.crop),y:p.y/H};
  }
  drawMap(ctx:CanvasRenderingContext2D) {
    const {width,height}=ctx.canvas;
    const page=ctx.getImageData(0,0,width,height),data=page.data;
    for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
      const m=(floor(y*H/height)*W+floor(this.crop+x*(W-2*this.crop)/width))*4;
      const alpha=this.pixels[m+3]/255;
      if(!alpha) continue;
      const j=(y*width+x)*4;
      data[j]*=1-alpha;
      data[j+1]*=1-alpha;
      data[j+2]*=1-alpha;
    }
    ctx.putImageData(page,0,0);
  }
}

// sRGB samples taken inside the three holes in the local 1152 × 864 painting.
export const oils=[
  {x:636,y:178,color:0x4a6ea8},
  {x:1015,y:178,color:0xe3bd2a},
  {x:381,y:501,color:0xf0f1e1},
] as const;
