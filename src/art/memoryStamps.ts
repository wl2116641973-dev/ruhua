import { memoryIds, type MemoryId } from '../types/manifest';
import { MONET } from '../data/monet';

// The same ink blocks are used on the field scroll and the keepsake.
export function drawMemoryStamp(ctx:CanvasRenderingContext2D,id:MemoryId,x:number,y:number,
  radius:number,found:boolean) {
  const pigments={letter:'#b5781c',cobalt:'#305ba6',windmill:'#a34d34',paper_house:'#be8121'};
  const index=memoryIds.indexOf(id);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate([-.13,.06,-.085,.12][index]);
  ctx.scale(radius/48,radius/48);
  ctx.lineJoin=ctx.lineCap='round';
  ctx.fillStyle=found ? '#fff1c8' : '#ede5d7';
  ctx.beginPath();
  ctx.arc(0,0,46,0,Math.PI*2);
  ctx.fill();
  ctx.strokeStyle=found ? pigments[id] : '#ad9d84';
  ctx.fillStyle=ctx.strokeStyle;
  ctx.globalAlpha=found ? .95 : .38;
  const stroke=(path:string,w=2.5)=>{
    ctx.lineWidth=w;
    ctx.stroke(new Path2D(path));
  };
  const wash=(path:string)=>{
    ctx.save();
    ctx.globalAlpha*=.26;
    ctx.fill(new Path2D(path));
    ctx.restore();
  };
  stroke('M-9 -45 C19 -53 46 -29 46 1 Q44 44 3 46 C-25 49 -49 27 -46 -4 Q-44 -37 -15 -45',3.1);
  stroke('M8 41 C-23 46 -42 24 -41 -2 C-40 -29 -18 -44 5 -41 Q38 -36 41 -5 M41 4 Q39 30 15 39',1.3);
  if(id==='letter') {
    const light='M0 -32 Q3 -10 21 -7 Q3 -4 0 15 Q-4 -4 -21 -7 Q-3 -11 0 -32Z';
    wash(light);
    stroke(light);
    stroke('M-28 17 Q-20 14 -8 18 T20 17 L29 16 M-19 24 Q-10 22 1 25 T18 24 M-8 30 L7 31');
    stroke('M-26 -1 Q-23 8 -18 10 M26 -11 Q22 -25 14 -25 M-22 -19 L-17 -15 M19 8 L23 11',1.6);
  } else if(id==='cobalt') {
    wash('M-24 20 L-24 9 L-10 -3 L4 6 L17 -8 L24 2 L24 21 Z');
    stroke('M-23 21 L-23 -21 Q-2 -32 23 -22 L24 22 Z M-29 26 L30 25 M-25 -10 L24 -11',3);
    stroke('M-13 -24 L-12 20 M-1 -25 L0 21 M11 -25 L12 21 M-23 10 L-10 -1 L4 7 L16 -6 L24 2',1.9);
  } else if(id==='windmill') {
    wash('M-10 -5 L9 -5 L16 23 L-15 23 Z');
    stroke('M-8 0 L-15 23 M7 0 L14 23 M-25 26 Q-6 20 25 25 M-4 22 L-4 13 L3 13 L3 22');
    ctx.translate(0,-6);
    ctx.rotate(.6);
    for(let i=0;i<4;i++) {
      ctx.rotate(Math.PI/2);
      stroke('M0 0 L0 -29 L-7 -28 L-6 -10 L0 -10 M-6 -17 L-1 -17 M-6 -23 L0 -23',2);
    }
  } else {
    wash('M-28 -3 L-9 -22 L11 -18 L29 0 L9 -2 Z M10 -2 L29 0 L27 21 L9 24 Z');
    stroke('M-29 -2 L-9 -23 L11 -19 L30 1 L9 -1 L-9 -23 M-24 -6 L-24 18 L8 23 L27 19 L27 2 M9 -1 L8 23');
    stroke('M-15 19 L-14 4 L-5 5 L-5 21 M15 6 L22 5 L22 13 L15 14 Z M-24 18 L-14 9 M-5 12 L8 23',1.8);
  }
  ctx.restore();
}

// A two-ring seal, cut with the outline of its keepsake. The character
// remains legible at both the dialog and print sizes.
export function gardenSeal(c:CanvasRenderingContext2D,id:MemoryId,x:number,y:number,r:number) {
  const colors={letter:'#9f5447',cobalt:'#426784',windmill:'#745583',paper_house:'#47725b'};
  c.save();
  c.translate(x,y);c.scale(r/50,r/50);c.rotate(id==='cobalt'?.09:-.075);
  c.fillStyle=colors[id];c.strokeStyle=c.fillStyle;
  c.beginPath();c.arc(0,0,46,0,Math.PI*2);c.fill();
  c.lineWidth=2;c.beginPath();c.arc(0,0,49,0,Math.PI*2);c.stroke();
  c.strokeStyle=c.fillStyle='#fff1c8';
  const oval=(x:number,y:number,w:number,h:number)=>{
    c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.stroke();
  };
  if(id==='letter') { oval(-7,-26,6,5);oval(7,-26,6,5); }
  if(id==='cobalt') for(let i=0;i<4;i++) oval(-12+8*i,-27+3*Math.cos(i*2),2,2);
  if(id==='windmill') {
    c.beginPath();c.arc(0,-24,9,Math.PI,2*Math.PI);c.closePath();c.stroke();oval(0,-21,1,1);
  }
  if(id==='paper_house') { oval(0,-24,13,3);oval(0,-30,8,2); }
  c.font='45px "Long Cang",KaiTi,serif';c.textAlign='center';c.textBaseline='middle';
  c.fillText(MONET.memories[id].stamp,0,10);
  c.restore();
}
