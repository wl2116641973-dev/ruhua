import { MathUtils,Vector3,type Camera } from 'three';

const {cos,sin,PI}=Math;
const {smootherstep:e,lerp}=MathUtils;
const gold='#ffcf76',jade='#76ffcf',blue='#85caff',paper='#fff1cc';
const outline=[
  [-126,-74,126,-74],[126,-74,126,74],[126,74,-126,74],[-126,74,-126,-74],
  [-126,-74,0,15],[0,15,126,-74],[-126,74,-31,-7],[31,-7,126,74]
];
// Distribute by arclength, with a little extra light at the folds.
const motes=outline.flatMap(([x,y,u,v])=>{
  const n=Math.ceil(Math.hypot(u-x,v-y)/4);
  return Array.from({length:n},(_,i)=>[lerp(x,u,i/n),lerp(y,v,i/n)]);
});
const seed=(i:number)=>((i*0.61803398875)%1);

export const letterDuration=2.08;

// The six world-space lights hand off to six streams at the same projected
// pixels. Holding the original lens also keeps the horizon still under the ink.
export class LetterLight {
  readonly layer=document.createElement('div');
  private readonly canvas=document.createElement('canvas');
  private readonly ctx=this.canvas.getContext('2d')!;
  private readonly point=new Vector3();
  constructor() {
    this.layer.className='cb-light';
    this.layer.setAttribute('aria-hidden','true');
    this.layer.append(this.canvas);
  }
  begin(screen:HTMLElement,reply:boolean) {
    this.layer.classList.toggle('paris',reply);
    this.layer.classList.remove('developed');
    this.layer.style.setProperty('--mist',reply?'1':'0');
    this.ctx.resetTransform();
    this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    screen.append(this.layer);
  }
  develop() {
    this.layer.classList.add('developed');
  }
  reset() {
    this.layer.remove();
    this.canvas.width=this.canvas.height=1;
  }
  draw(seconds:number,garden:boolean,reply:boolean,lights:Vector3[],camera:Camera) {
    const t=Math.min(1,seconds/letterDuration);
    const w=innerWidth,h=innerHeight,dpr=Math.min(devicePixelRatio,1.65);
    const scale=Math.min(w/480,h/440,1.48),k=dpr*scale;
    const {ctx:c,canvas}=this;
    if(canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    c.resetTransform();
    c.clearRect(0,0,canvas.width,canvas.height);
    c.setTransform(k,0,0,k,canvas.width/2,canvas.height/2);
    const ink=garden||reply?jade:blue;
    const reveal=e(t,.41,.71),bloom=e(t,.82,1);
    this.layer.style.setProperty('--mist',String(reply?1:e(t,.035,.69)));
    const shade=c.createRadialGradient(0,0,0,0,0,240+130*bloom);
    shade.addColorStop(0,garden?'#70ffc867':'#ffd07e59');
    shade.addColorStop(1,'#98deff00');
    c.globalAlpha=e(t,.05,.59)*(.72+.28*bloom);
    c.fillStyle=shade;
    c.fillRect(-390,-390,780,780);
    const starts=lights.map((v,i)=>{
      if(reply) return [(i%2?1:-1)*w*.42/scale,(i%2?1:-1)*h*(.09+.06*(i>>1))/scale];
      const q=this.point.copy(v).project(camera);
      return [q.x*w/(2*scale),-q.y*h/(2*scale)];
    });
    c.save();
    c.scale(1+.28*bloom,1+.5*bloom);
    c.rotate(-.12*(1-reveal));
    const edge=c.createLinearGradient(-126,-74,126,74);
    edge.addColorStop(0,reply||!garden?gold:jade);
    edge.addColorStop(.48,paper);
    edge.addColorStop(1,reply||!garden?ink:gold);
    c.strokeStyle=edge;
    c.fillStyle=garden?'#103d39':'#122441';
    c.globalAlpha=.75*reveal;
    c.fillRect(-126,-74,252,148);
    c.lineJoin='round';
    c.shadowColor=garden?jade:gold;
    c.shadowBlur=k*9;
    c.lineWidth=1.65;
    c.beginPath();
    for(const [x,y,u,v] of outline) {c.moveTo(x,y);c.lineTo(u,v);}
    c.stroke();
    c.beginPath();
    c.moveTo(-126,-74);c.lineTo(0,15);c.lineTo(126,-74);
    c.fillStyle=edge;
    c.globalAlpha=.16*reveal;
    c.fill();
    c.globalAlpha=reveal;
    c.lineWidth=.65;
    c.strokeRect(-121,-69,242,138);
    c.shadowBlur=0;
    c.globalCompositeOperation='lighter';
    for(let i=0;i<motes.length;i++) {
      const [x,y]=motes[i],[sx,sy]=starts[i%6],s=seed(i+1);
      const u=e(t,.115*s,.56+.24*s),r=1-u;
      const a=(reply?2.35:1.88)*u+.24*sin(i)*sin(PI*u);
      const spread=sin(PI*u)*(24+54*s);
      const dx=(sx*cos(a)-sy*sin(a))*r+x*u+spread*sin(i*13);
      const dy=(sx*sin(a)+sy*cos(a))*r+y*u+spread*cos(i*13);
      const size=.48+1.1*s+.8*r;
      const glint=.65+.35*sin(i*31+t*10);
      const strength=e(t,.11*s,.18+.12*s)*(.88-.47*u)*glint;
      c.fillStyle=reply?(i%2?jade:gold):i%3===0?paper:(i%3===1?ink:gold);
      for(const radius of [3.4,1]) {
        c.globalAlpha=strength*(radius>1?.115:1);
        c.beginPath();c.arc(dx,dy,radius*size,0,2*PI);c.fill();
      }
      if(i%17===0) {
        c.fillRect(dx-.45,dy-size*4,.9,8*size);
        c.fillRect(dx-size*3,dy-.45,6*size,.9);
      }
    }
    c.globalCompositeOperation='source-over';
    c.globalAlpha=e(t,.59,.8);
    if(reply) this.postmark(c);
    else {
      c.translate(0,13);
      c.rotate(PI/4);
      c.shadowColor=garden?jade:gold;
      c.shadowBlur=12*k;
      c.fillStyle=paper;
      c.fillRect(-6,-6,12,12);
      c.strokeRect(-10,-10,20,20);
    }
    c.restore();
  }
  private postmark(c:CanvasRenderingContext2D) {
    c.translate(69,22);c.rotate(-.19);
    c.fillStyle='#102a36e8';
    c.beginPath();c.arc(0,0,32,0,2*PI);c.fill();
    c.strokeStyle=c.fillStyle=paper;
    c.lineWidth=1.1;
    for(const radius of [32,28]) {
      c.beginPath();c.arc(0,0,radius,0,2*PI);c.stroke();
    }
    c.textAlign='center';
    c.font='bold 12px serif';
    c.fillText('P A R I S',0,-4,44);
    c.font='10px serif';
    c.fillText('23·IV·90',0,11);
    for(const y of [-6,0,6]) {
      c.beginPath();c.moveTo(-101,y);
      c.bezierCurveTo(-76,y-10,-61,y+9,-34,y);
      c.stroke();
    }
  }
}
