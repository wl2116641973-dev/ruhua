import { CanvasTexture,SRGBColorSpace } from 'three';
import type { PostcardOptions } from '../types/manifest';
import { drawPostcardTraveler } from './PostcardTraveler';
import { MONET,monetPigments } from '../data/monet';
import { gardenSeal } from './memoryStamps';
export { gardenSeal };

export function createMonetTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=1200; canvas.height=968;
  const c=canvas.getContext('2d')!;
  let seed=1899;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const dab=(x:number,y:number,w:number,h:number,angle:number,color:string)=>{
    c.fillStyle=color; c.beginPath(); c.ellipse(x,y,w,h,angle,0,Math.PI*2); c.fill();
  };
  c.fillStyle='#3c6453';c.fillRect(0,0,1200,968);
  const leaves=['#68865a','#436d49','#95ac63','#384f37','#768d58','#b2ae6e'];
  const water=['#557459','#728a82','#85a091','#506a72','#847d90','#254f54'];
  for(let i=0;i<28000;i++) {
    const x=rand()*1200,y=rand()*968,bank=y<389+68*Math.cos(.01*x) || y<600 && Math.abs(x-600)>484;
    c.globalAlpha=.27+rand()*.51;
    dab(x,y,5+rand()*31,1+rand()*5,bank ? 1.66+rand()*.45 : rand()*.14-.07,(bank?leaves:water)[Math.floor(rand()*6)]);
  }
  c.globalAlpha=1;
  for(let i=0;i<550;i++) {
    const x=rand()*1200,y=420+rand()*550;
    if(Math.sin(y*.046+Math.sin(x*.009))<-.36) continue;
    dab(x,y,12+rand()*28,3+rand()*4,.03,leaves[i%6]);
    if(i%4===0) for(let j=0;j<10;j++) dab(x+j-6,y-5,5+rand()*5,3,j*.29,
      ['#fdf2dc','#edbabe','#ae666e','#e6ccd7'][j%4]);
  }
  const curve=(x:number)=>48+(x-600)**2*.000233;
  for(const k of [0,1,2]) {
    for(let i=0;i<1800;i++) {
      const x=rand()*1200;
      dab(x,curve(x)+k*94+(rand()-.5)*(k===2?33:13),16,2,.00046*(x-600),
        ['#3b5854','#779796','#85a6af','#4d7370'][i%4]);
    }
  }
  for(const x of [95,382,691,975]) for(let j=0;j<270;j++)
    dab(x+(rand()-.5)*17,curve(x)+rand()*188,13,2,Math.PI/2,j%2 ? '#769da0' : '#9db4ae');
  const tex=new CanvasTexture(canvas);
  tex.colorSpace=SRGBColorSpace;
  return tex;
}

export function gardenCard({artwork,traveler,telemetry}:PostcardOptions) {
  const page=document.createElement('canvas');
  page.width=3200;page.height=1824;
  const ctx=page.getContext('2d')!;
  ctx.scale(2,2);
  ctx.imageSmoothingQuality='high';
  ctx.fillStyle='#f5eedb';ctx.fillRect(0,0,1600,912);
  ctx.strokeStyle='#a78b52';ctx.lineWidth=2;
  ctx.strokeRect(44,44,1012,818);
  ctx.save();ctx.translate(50,50);
  if(artwork && artwork.width && artwork.height) ctx.drawImage(artwork,0,0,1000,807);
  if(traveler) drawPostcardTraveler(ctx,traveler);
  ctx.restore();
  const caps=(s:string,x:number,y:number,size:number,color='#27544e')=>{
    ctx.fillStyle=color;
    ctx.font=size+'px Georgia, SimSun, serif';
    ctx.fillText(s,x,y);
  };
  caps('G I V E R N Y   /   1 8 9 9',1110,122,24,'#956f45');
  caps('睡莲与日本桥',1110,211,52);
  caps('Claude Monet',1110,266,32);
  for(let i=0;i<3;i++) {
    const p=monetPigments.find(p=>p.id===telemetry.pigments[i]);
    if(!p) continue;
    ctx.fillStyle='#'+p.color.toString(16).padStart(6,'0');
    ctx.beginPath();ctx.ellipse(1136,388+i*65,25,9,-.15,0,Math.PI*2);ctx.fill();
    caps(p.place+'　·　'+p.name,1182,398+i*65,25);
  }
  const found=telemetry.discoveredMemories;
  if(!found.length) caps('在池边，收下这一刻。',1110,655,30);
  found.forEach((id,i)=>{
    const x=1150+i*105;
    gardenSeal(ctx,id,x,615,39);
    const label=MONET.memories[id].recollection;
    caps(label,x-label.length*8,685,16);
  });
  caps('水光轻跳 '+telemetry.starSkips+' 次　·　掠过 '+Math.round(telemetry.glidedDistance)+' 米',1110,752,22);
  caps('星夜回廊　 /　'+new Date().toLocaleDateString('zh-CN'),1110,831,22,'#956f45');
  return page;
}
