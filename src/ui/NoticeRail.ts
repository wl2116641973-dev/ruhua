import { Vector3, type Camera } from 'three';
import type { Clue } from '../data/clues';
import type { GalleryScene } from '../world/GalleryScene';

function span(name:string,text='') {
  const el=document.createElement('span');
  el.className=name;
  el.textContent=text;
  return el;
}

// Pack whole sentences first. Only a sentence wider than the available
// line may break at its commas. Keep opening quotes and counters together.
function caption(text:string) {
  const copy=span('ribbon-copy');
  // A long second sentence can share its opening clause with the first.
  const sentences=text.split(/(?<=[。！？])/u);
  const runs=sentences.some(s=>s.length>19) ? text.split(/(?<=[，。！？])/u) : sentences;
  for(const sentence of runs) {
    if(!sentence) continue;
    const group=span('ribbon-sentence');
    for(const phrase of sentence.split(/(?<=[，、])|(?=（)|(?<=　·　)|(?<= · )/u)) {
      group.append(span('ribbon-phrase',phrase));
    }
    copy.append(group);
  }
  return copy;
}

type Heading={title:string;clue?:Clue;mask?:number;pond?:boolean};

// The slot contains exactly one ribbon, including during fades. The clock
// for each source stays with its owner (dialogue, hall or discovery).
export class NoticeRail {
  readonly message=document.createElement('div');
  private readonly slot=document.createElement('div');
  private readonly invitation=document.createElement('button');
  private readonly hook=document.createElement('div');
  private readonly controls=document.createElement('div');
  private readonly sample=new Vector3();
  private prop?:Vector3;
  private propHeight=0;
  private idle=false;
  private geometry?:{width:number;height:number;minimum:number;preferred:number};
  bottom=0;

  constructor(root:HTMLElement,touch:boolean) {
    this.slot.className='notice-rail';
    this.slot.setAttribute('role','status');
    this.slot.setAttribute('aria-atomic','true');
    this.message.className='ribbon whisper';
    this.hook.className='ribbon cb-hook';
    this.invitation.className='ribbon revisit';
    this.invitation.dataset.do='dismiss-invitation';
    this.invitation.title='点击收起';
    this.controls.className='ribbon first-controls';
    this.setTouch(touch);
    this.slot.onanimationend=e=>{
      const el=this.slot.firstElementChild;
      if(e.target===el && el?.classList.contains('leaving') && e.animationName==='ribbon-out') el.remove();
    };
    root.append(this.slot);
  }

  setTouch(touch:boolean) {
    this.controls.replaceChildren(caption(touch ? '左手移动　·　右手拖动转视角' :
      'WASD 移动　·　F 互动　·　空格跳跃　·　鼠标或方向键转视角'));
  }

  private present(el:HTMLElement,text:string,heading?:Heading) {
    el.classList.remove('leaving');
    el.inert=false;
    el.replaceChildren();
    if(el===this.invitation) el.append(span('inlay'));
    if(heading) {
      const brow=span('ribbon-brow');
      const {clue,mask=0}=heading;
      if(clue) {
        const emblem=span('ribbon-icon');
        emblem.innerHTML=`<svg aria-hidden="true" viewBox="0 0 48 48"><path d="${clue.icon}"/></svg>`;
        brow.append(emblem);
      }
      brow.append(span('ribbon-title',heading.title));
      if(clue) {
        const dots=span('ribbon-dots');
        dots.setAttribute('aria-hidden','true');
        let n=0;
        for(let i=0;i<6;i++) {
          const lit=mask>>i&1;
          dots.append(span(lit?'on':''));
          n+=lit;
        }
        brow.append(dots,span('ribbon-count',n+' / 6'));
      }
      const gem=span('ribbon-gem');
      gem.setAttribute('aria-hidden','true');
      el.append(gem,brow);
    }
    el.append(caption(text));
    if(heading?.pond!==undefined) el.dataset.pond=String(heading.pond);
    if(el!==this.message) el.classList.add('lit');
    this.slot.replaceChildren(el);
    this.resize();
  }

  private leave(el:HTMLElement) {
    if(el.parentElement!==this.slot) return;
    el.inert=true;
    el.classList.remove('lit');
    el.classList.add('leaving');
  }

  get busy() { return this.slot.firstChild===this.hook || this.slot.firstChild===this.invitation; }
  get obscured() { return this.slot.classList.contains('obscured'); }
  reset() {
    this.slot.replaceChildren();
    this.bottom=0;
    this.slot.classList.remove('obscured');
    this.idle=false;
    this.prop=undefined;
  }
  invite(pond:boolean,text:string) {
    this.invitation.setAttribute('aria-label',text+' 点击收起');
    this.present(this.invitation,text,{title:'画外旧闻已启',pond});
  }
  dismiss() { this.leave(this.invitation); }
  discover(clue:Clue,mask:number,pond:boolean,prop:Vector3,height:number) {
    this.prop=prop;
    this.propHeight=height;
    this.present(this.hook,clue.hook,{title:clue.name,clue,mask,pond});
  }
  hideHook() { this.leave(this.hook); }

  displayMessage(title?:string) {
    const text=this.message.textContent;
    if(!text) {
      this.message.remove();
      return;
    }
    this.present(this.message,text,title?{title}:undefined);
  }
  showControls(open:boolean) {
    this.idle=open;
    if(!open) this.leave(this.controls);
  }
  rest() {
    if(this.idle && !this.slot.firstChild) {
      this.controls.inert=false;
      this.controls.classList.remove('leaving');
      this.controls.classList.add('lit');
      this.slot.append(this.controls);
      this.resize();
    }
  }

  resize() { this.geometry=undefined; }

  // Stay above the traveller, the selected object and the real canvases.
  // When zoom leaves no free strip, yield the screen until it opens again.
  fit(camera:Camera,player:Vector3,gallery?:GalleryScene) {
    const el=this.slot.firstElementChild as HTMLElement|null;
    if(!el) {
      this.bottom=0;
      if(this.obscured) this.slot.classList.remove('obscured');
      return;
    }
    // Typography uses the local system serif. Measure only on a new caption or resize.
    const {width,height,minimum,preferred}=this.geometry??={
      width:el.offsetWidth,height:el.offsetHeight,preferred:this.slot.offsetTop,
      minimum:Math.ceil(parseFloat(getComputedStyle(this.slot).minHeight))
    };
    const half=width/innerWidth;
    let ceiling=1;
    const protect=(p:Vector3,rise:number,radius:number)=>{
      const v=this.sample.copy(p);
      v.y+=rise;
      v.project(camera);
      if(Math.abs(v.z)>1) return;
      const margin=radius*camera.projectionMatrix.elements[0]/Math.max(.01,p.distanceTo(camera.position)-radius);
      if(Math.abs(v.x)<=half+margin) ceiling=Math.min(ceiling,(1-v.y)/2);
    };
    protect(player,2.06,.56);
    if(el===this.hook && this.prop) protect(this.prop,this.propHeight+.12,.46);
    if(gallery) ceiling=Math.min(ceiling,gallery.clearSpaceAboveArt(camera,half));
    const limit=Math.floor(ceiling*innerHeight)-height-(innerHeight<=510?3:6);
    const top=Math.min(Math.max(minimum,preferred),limit);
    this.slot.classList.toggle('obscured',top<minimum);
    this.bottom=top<minimum?0:top+height;
    const shift=top-preferred;
    this.slot.style.transform=shift ? 'translateY('+shift+'px)' : '';
  }
}
