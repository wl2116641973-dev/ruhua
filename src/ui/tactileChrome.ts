const keys:Record<string,string>={
  KeyF:'.entry,[data-do=interact],[data-do=fold]',KeyQ:'[data-do=guide],[data-seek]',
  KeyG:'[data-do=home]',KeyR:'.borrow',KeyP:'[data-do=photo],.studio-exit',
  KeyM:'[data-do=audio]',KeyJ:'.cb-badge,.cb-close',ShiftF:'[data-do=fullscreen]',
  Digit1:'[data-mode=full]',Digit2:'[data-mode=cinema]',Digit3:'[data-mode=framed]',
  Enter:'.shutter',Slash:'[data-do=help]',
};

// The app survives painting switches. Share its control lifetime and catch
// events before the studio card or a modal handles them locally.
export function tactileChrome(app:HTMLElement,signal:AbortSignal) {
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const fine=matchMedia('(pointer:fine) and (hover:hover)');
  const options={capture:true,passive:true,signal};
  const target=(e:Event)=>(e.target as Element).closest<HTMLButtonElement>('button:enabled');
  app.querySelector('#opening button')?.classList.add('tactile');
  const pressed=new Map<HTMLElement,number>();
  let frame=0,hover:HTMLButtonElement|null=null,x=0,y=0;

  function track() {
    frame=0;
    const button=hover;
    hover=null;
    if(!button?.isConnected || reduce.matches || !fine.matches) return;
    const {left,top,width,height}=button.getBoundingClientRect();
    if(!width || !height) return;
    const style=button.style;
    style.setProperty('--mx',x-left+'px');
    style.setProperty('--my',y-top+'px');
    if(button.matches('.tools button,.entry')) {
      const tilt=(v:number)=>Math.max(-1,Math.min(1,2*v-1));
      style.setProperty('--tx',String(tilt((x-left)/width)));
      style.setProperty('--ty',String(tilt((y-top)/height)));
    }
  }
  app.addEventListener('pointermove',e=>{
    if(e.target instanceof HTMLCanvasElement || e.pointerType==='touch' || !fine.matches || reduce.matches) return;
    hover=target(e);
    if(!hover) return;
    x=e.clientX; y=e.clientY;
    if(!frame) frame=requestAnimationFrame(track);
  },options);
  app.addEventListener('pointerout',e=>{
    if(hover && !(e.relatedTarget instanceof Node && hover.contains(e.relatedTarget))) hover=null;
  },options);

  function ripple(e:MouseEvent) {
    if(reduce.matches || e.button!==0) return;
    const b=target(e);
    if(!b) return;
    const r=b.getBoundingClientRect();
    const center=e.type==='click' && !e.clientX && !e.clientY;
    b.style.setProperty('--rx',(center?r.width/2:e.clientX-r.left)+'px');
    b.style.setProperty('--ry',(center?r.height/2:e.clientY-r.top)+'px');
    if(b.classList.contains('refracting')) {
      for(const a of b.getAnimations({subtree:true}))
        if(a instanceof CSSAnimation && a.animationName==='refraction') a.currentTime=0;
    }
    b.classList.add('refracting');
  }
  app.addEventListener('pointerdown',ripple,options);
  app.addEventListener('click',e=>{if(!e.detail) ripple(e);},options);
  for(const type of ['animationend','animationcancel'] as const)
    app.addEventListener(type,e=>{
      if(e.animationName==='refraction') (e.target as Element).closest('button')?.classList.remove('refracting');
    },options);

  function release(b:HTMLElement) {
    clearTimeout(pressed.get(b));
    pressed.delete(b);
    b.classList.remove('is-key-pressed');
  }
  window.addEventListener('keydown',e=>{
    if(e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    if(e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.matches('input,textarea,select'))) return;
    const selector=keys[e.shiftKey && e.code==='KeyF'?'ShiftF':e.code];
    if(!selector) return;
    const scope=app.querySelector('dialog[open]')??app;
    const buttons=e.code==='Enter' && e.target instanceof HTMLButtonElement ? [e.target] :
      scope.querySelectorAll<HTMLButtonElement>(selector);
    for(const b of buttons) {
      if(b.disabled || b.closest('[inert]') || !b.offsetWidth || getComputedStyle(b).visibility!=='visible') continue;
      clearTimeout(pressed.get(b));
      b.classList.add('is-key-pressed');
      pressed.set(b,window.setTimeout(()=>release(b),180));
    }
  },options);
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame);
    pressed.forEach((_,b)=>release(b));
  },{once:true});
}
