import type { PhotoExportResult, Photograph, PhotoMode } from '../art/photoExport';

type SavePickerWindow = Window & {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<{ createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> }>;
};

const modes=['full','cinema','framed'] as const;
const labels=['全幅','宽银幕','典藏画框'];
const frames=[
  '<path d="M3 9V5h5m8 0h5v4m0 6v4h-5m-8 0H3v-4"/><circle cx="12" cy="12" r="2"/>',
  '<rect x="2" y="8" width="20" height="8" rx="1"/><path d="M5 5h14M5 19h14"/>',
  '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M6 6h12v10H6zM9 18.5h6"/>',
];
const icon=(path:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+path+'</svg>';

export class PhotoStudio {
  private readonly overlay:HTMLCanvasElement;
  private readonly buttons:NodeListOf<HTMLButtonElement>;
  private readonly pill:HTMLElement;
  private readonly sizes:ResizeObserver;
  private readonly toast:HTMLElement;
  private readonly card:HTMLElement;
  private readonly cardImg:HTMLImageElement;
  private readonly copyBtn:HTMLButtonElement;
  private readonly listeners=new AbortController();
  private mode:PhotoMode='full';
  private title='';
  private idle=0;
  private message=0;
  private cardTimer=0;
  private cardUrl='';
  private cardBlob?:Blob;
  private cardFilename='';
  private cardBusy=false;
  private session=0;
  private printing=false;
  private exporter?:Promise<typeof import('../art/photoExport')>;

  constructor(private root:HTMLElement,private source:HTMLCanvasElement,private capture:(shot:Photograph)=>void,
    exit:()=>void,private onFrame:(framed:boolean)=>void) {
    root.setAttribute('aria-label','拍摄模式');
    root.innerHTML=`
      <canvas aria-hidden="true"></canvas><div class="photo-flash"></div>
      <output role="status" aria-live="polite"></output>
      <aside class="photo-card" aria-label="刚拍摄的照片" hidden>
        <button type="button" class="photo-close" title="关闭预览" aria-label="关闭预览">×</button>
        <div class="photo-print"><img alt="照片预览" />
          <span aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
        </div>
        <div class="photo-actions">
          <button type="button" data-card="copy">复制</button>
          <button type="button" data-card="save">另存为</button>
        </div>
      </aside>
      <div class="studio-bar" role="group" aria-label="取景与拍摄">
        <i class="studio-pill" aria-hidden="true"></i>
        ${modes.map((mode,i)=>`<button type="button" data-mode="${mode}" title="${labels[i]}${i===1?' 2.39:1':''} · ${i+1}">
          ${icon(frames[i])}<span>${labels[i]}</span><kbd>${i+1}</kbd></button>`).join('')}
        <button type="button" class="shutter" title="拍摄 · Enter" aria-label="快门珍藏"><i aria-hidden="true"></i></button>
        <button type="button" class="studio-exit" title="退出 · P / Esc" aria-label="退出拍摄">${icon('<path d="m6 6 12 12M18 6 6 18"/>')}</button>
      </div>`;
    root.querySelectorAll('button').forEach(b=>b.classList.add('tactile'));
    this.overlay=root.querySelector('canvas')!;
    this.buttons=root.querySelectorAll('[data-mode]');
    this.pill=root.querySelector('.studio-pill')!;
    this.sizes=new ResizeObserver(()=>this.alignPill());
    this.buttons.forEach(button=>this.sizes.observe(button));
    this.toast=root.querySelector('output')!;
    this.card=root.querySelector('.photo-card')!;
    this.cardImg=this.card.querySelector('img')!;
    this.copyBtn=this.card.querySelector('[data-card=copy]')!;
    const canCopy=typeof ClipboardItem!=='undefined' &&
      typeof navigator!=='undefined' && typeof navigator.clipboard?.write==='function';
    this.copyBtn.hidden=!canCopy;
    const {signal}=this.listeners;
    this.card.addEventListener('click',e=>{
      e.stopPropagation();
      const button=(e.target as Element).closest('button');
      if(!button) return;
      if(e.detail) button.blur();
      if(button.matches('.photo-close')) this.dismissPreview();
      else if(button.dataset.card==='copy') void this.copyCard();
      else if(button.dataset.card==='save') void this.saveCardAs();
    },{signal});
    this.card.addEventListener('pointerenter',()=>this.pauseCard(),{signal});
    this.card.addEventListener('pointerleave',()=>this.resumeCard(),{signal});
    this.card.addEventListener('focusin',()=>this.pauseCard(),{signal});
    this.card.addEventListener('focusout',e=>{
      if(e.relatedTarget instanceof Node && this.card.contains(e.relatedTarget)) return;
      this.resumeCard();
    },{signal});
    root.addEventListener('pointerdown',e=>{this.wake();e.stopPropagation();},{signal});
    root.addEventListener('click',e=>{
      e.stopPropagation();
      const button=(e.target as Element).closest('button');
      if(!button) return;
      if(e.detail) button.blur();
      if(button.dataset.mode) this.select(button.dataset.mode as PhotoMode);
      else if(button.matches('.shutter')) this.shoot();
      else if(button.matches('.studio-exit')) exit();
    },{signal});
    root.addEventListener('focusin',e=>{
      if((e.target as Element).matches(':focus-visible')) this.wake();
    },{signal});
    window.addEventListener('pointermove',this.wake,{passive:true,signal});
    window.addEventListener('pointerdown',this.wake,{passive:true,signal});
  }

  private wake=()=>{
    if(this.root.hidden) return;
    this.root.classList.remove('idle');
    clearTimeout(this.idle);
    this.idle=window.setTimeout(()=>this.root.classList.add('idle'),2800);
  };

  show(visible:boolean,title:string) {
    const session=++this.session;
    this.root.hidden=!visible;
    this.toast.textContent='';
    this.dismissCard();
    clearTimeout(this.message);
    clearTimeout(this.idle);
    this.overlay.hidden=true;
    this.overlay.width=0;
    if(!visible) {
      this.onFrame(false);
      return;
    }
    this.title='星夜回廊 · '+title;
    this.exporter??=import('../art/photoExport');
    void this.exporter.catch(()=>{ this.exporter=undefined; });
    void document.fonts.load('36px "Long Cang"',this.title).then(()=>{
      if(session===this.session && this.mode==='framed') this.resize();
    }).catch(()=>{});
    this.select(this.mode);
  }

  private photograph():Photograph {
    const now=new Date(),two=(v:number)=>String(v).padStart(2,'0');
    const date=now.getFullYear()+'.'+two(now.getMonth()+1)+'.'+two(now.getDate());
    return {mode:this.mode,title:this.title,date,time:now.getTime()};
  }

  resize() {
    if(this.root.hidden) return;
    this.overlay.hidden=this.mode==='full';
    if(this.overlay.hidden) return;
    void this.exporter?.then(({preview})=>{
      if(!this.root.hidden && !this.overlay.hidden) preview(this.overlay,this.source,this.photograph());
    }).catch(()=>{});
  }

  // Layout offsets ignore the button's press scale. Observe all three labels
  // since a font change on an earlier one also moves the selected mode.
  private alignPill() {
    const button=this.buttons[modes.indexOf(this.mode)];
    if(!button.offsetWidth) return;
    this.pill.style.transform=`translateX(${button.offsetLeft}px) scaleX(${button.offsetWidth/100})`;
  }

  private select(mode:PhotoMode) {
    this.mode=mode;
    this.root.dataset.frame=mode;
    this.onFrame(mode==='framed');
    this.buttons.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode)));
    this.wake();
    this.alignPill();
    this.resize();
  }

  key(e:KeyboardEvent) {
    if(this.root.hidden) return false;
    if(e.key==='Tab') {
      this.wake();
      const buttons=Array.from(this.root.querySelectorAll<HTMLButtonElement>('button:enabled'))
        .filter(b=>b.offsetWidth);
      const index=buttons.findIndex(b=>b===document.activeElement);
      if(index===-1 || (e.shiftKey ? index===0 : index===buttons.length-1)) {
        e.preventDefault();
        buttons[e.shiftKey?buttons.length-1:0]?.focus({preventScroll:true});
      }
      return true;
    }
    if(e.target instanceof HTMLButtonElement && this.root.contains(e.target) &&
       (e.key==='Enter' || e.code==='Space')) {
      if(e.repeat) e.preventDefault();
      return true; // Leave native keyboard activation to the focused button.
    }
    const index=['Digit1','Digit2','Digit3'].indexOf(e.code);
    if(index<0 && e.key!=='Enter') return false;
    e.preventDefault();
    if(!e.repeat) {
      if(index>=0) this.select(modes[index]);
      else this.shoot();
    }
    return true;
  }

  private notify(text:string,duration=1650) {
    this.toast.textContent=text;
    clearTimeout(this.message);
    this.message=window.setTimeout(()=>{this.toast.textContent='';},duration);
  }

  private pauseCard() {
    clearTimeout(this.cardTimer);
    this.cardTimer=0;
  }

  private resumeCard() {
    if(this.card.hidden || this.cardBusy) return;
    if(this.card.matches(':hover') || this.card.contains(document.activeElement)) return;
    clearTimeout(this.cardTimer);
    this.cardTimer=window.setTimeout(()=>this.dismissCard(),10_000);
  }

  private showCard(blob:Blob,filename:string) {
    this.dismissCard();
    this.cardBlob=blob;
    this.cardFilename=filename;
    this.cardUrl=URL.createObjectURL(blob);
    this.cardImg.src=this.cardUrl;
    this.card.hidden=false;
    this.resumeCard();
  }

  dismissPreview() {
    if(this.root.hidden || this.card.hidden) return false;
    const focused=this.card.contains(document.activeElement);
    this.dismissCard();
    if(focused) this.root.querySelector<HTMLButtonElement>('.shutter')!.focus({preventScroll:true});
    return true;
  }

  private dismissCard() {
    clearTimeout(this.cardTimer);
    this.cardTimer=0;
    this.card.hidden=true;
    this.cardBlob=undefined;
    this.cardFilename='';
    if(this.cardUrl) {
      URL.revokeObjectURL(this.cardUrl);
      this.cardUrl='';
    }
    this.cardImg.removeAttribute('src');
  }

  private async copyCard() {
    const blob=this.cardBlob;
    if(!blob || typeof ClipboardItem==='undefined' || !navigator.clipboard?.write) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      this.notify('已复制图片',1800);
    } catch {
      this.notify('未能复制图片',1800);
    }
  }

  private async saveCardAs() {
    const blob=this.cardBlob,filename=this.cardFilename || '星夜回廊.png';
    if(!blob || this.cardBusy) return;
    const picker=(window as SavePickerWindow).showSaveFilePicker;
    if(typeof picker==='function') {
      this.cardBusy=true;
      this.pauseCard();
      try {
        const handle=await picker({
          suggestedName:filename,
          types:[{description:'PNG 图像',accept:{'image/png':['.png']}}],
        });
        const writable=await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        this.notify('已另存照片',1800);
      } catch(error) {
        if(!(error instanceof DOMException && error.name==='AbortError')) {
          const openUrl=URL.createObjectURL(blob);
          window.open(openUrl,'_blank','noopener');
          setTimeout(()=>URL.revokeObjectURL(openUrl),60_000);
        }
      } finally {
        this.cardBusy=false;
        this.resumeCard();
      }
      return;
    }
    const openUrl=URL.createObjectURL(blob);
    window.open(openUrl,'_blank','noopener');
    setTimeout(()=>URL.revokeObjectURL(openUrl),60_000);
  }

  private shoot() {
    if(this.root.hidden || this.printing || document.hidden) return;
    this.wake();
    this.dismissCard();
    clearTimeout(this.message);
    this.toast.textContent='';
    this.capture(this.photograph());
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      this.root.querySelector('.photo-flash')!.animate([{opacity:.25},{opacity:0}],90);
  }

  async print(snapshot:HTMLCanvasElement|null,shot:Photograph) {
    const session=this.session;
    this.printing=true;
    let result:PhotoExportResult={ok:false};
    try {
      const exporter=await this.exporter;
      if(snapshot && exporter) result=await exporter.exportPhoto(snapshot,shot);
    } catch { /* No success acknowledgement for a failed readback or encoder. */ }
    finally {
      if(snapshot) snapshot.width=snapshot.height=0;
      this.printing=false;
    }
    if(session!==this.session || this.root.hidden) return;
    if(result.ok && result.blob && result.filename) this.showCard(result.blob,result.filename);
    this.notify(result.ok?'已生成照片':'照片未能保存，请重试');
  }

  dispose() {
    this.sizes.disconnect();
    this.listeners.abort();
    this.dismissCard();
    clearTimeout(this.idle);
    clearTimeout(this.message);
    this.session++;
    this.root.remove();
  }
}
