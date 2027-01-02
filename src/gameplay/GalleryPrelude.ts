import * as T from 'three';
import { GalleryWalk, minimumWalk, sampleRate } from './GalleryWalk';
import type { ProceduralAudio } from '../audio/ProceduralAudio';
import type { PlateRasters } from '../art/plates.worker';
import type { GalleryScene } from '../world/GalleryScene';
import type { PlayerController } from './PlayerController';

const watched='ruhua:prelude:v1';
const lines=[
  {start:.27,end:3.34,line:'闭馆后，画里的风停了。'},
  {start:3.53,end:6.79,line:'星星暗了，池里的睡莲也睡着了。'},
  {start:6.96,end:10.36,line:'背上画箱吧，我们去找回那些颜色。'},
];
const {smootherstep}=T.MathUtils;

function paintCaptions(opening:HTMLElement,text:HTMLElement,skip:HTMLElement,age:number,dawn:number) {
  const line=lines.find(c=>age<=c.end);
  const fade=1-smootherstep(dawn,0,.29);
  if(line && text.textContent!==line.line) text.textContent=line.line;
  const alpha=line ? smootherstep(age,line.start,line.start+.61)*
    (1-smootherstep(age,line.end-.57,line.end)) : 0;
  text.style.opacity=String(alpha*fade);
  skip.style.opacity=String(.88*fade);
  opening.style.setProperty('--shade',String(1-smootherstep(dawn,.12,.86)));
}
function elementOpacity(el:HTMLElement) {
  const computed=typeof getComputedStyle==='function' ?
    Number.parseFloat(getComputedStyle(el).opacity) : NaN;
  return Number.isFinite(computed) ? computed : Number.parseFloat(el.style.opacity);
}

// All construction jobs yield with the render target and the visitor restored.
// The next slice starts *after* submitting a visible frame, never on a timer.
export class GalleryPrelude {
  private readonly opening=document.getElementById('opening')!;
  private readonly video=this.opening.querySelector('video')!;
  private readonly skip=this.opening.querySelector('button')!;
  private readonly text=this.opening.querySelector('p')!;
  private readonly events=new AbortController();
  private hold=-1;
  private requested=false;
  private syncFrame=0;
  private captionsOwned=false;
  private ready=false;
  private live=false;
  private ended=false;
  private coasting=false;

  get savingData() {
    return !!(navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData;
  }

  // A decoder may have HAVE_ENOUGH_DATA with only a small buffer. Check
  // the continuous range containing the playhead before sharing bandwidth.
  private buffered() {
    const {video,opening}=this;
    const reveal=Number(opening.dataset.revealedAt);
    if(!reveal || performance.now()<reveal+1100 || video.paused || video.readyState<4) return false;
    const t=video.currentTime,end=Math.min(t+5,video.duration-.05);
    for(let i=0;i<video.buffered.length;i++)
      if(video.buffered.start(i)<=t && video.buffered.end(i)>=end) return true;
    return false;
  }

  async prefetch(...loads:(()=>Promise<unknown>)[]) {
    for(const load of loads) {
      do {
        await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
        if(this.savingData || this.requested || this.live || this.ended || this.video.error || this.video.ended) return;
      } while(this.hold>=0 || !this.buffered());
      try { await load(); } catch { return; } // Explicit entry retries via the same caches.
    }
  }

  canWarmBackground() {
    return this.ready && !this.live && !this.requested && !this.ended &&
      this.hold<0 && this.coasting && !this.video.paused && !this.video.ended &&
      !this.events.signal.aborted && this.buffered();
  }
  constructor(private readonly audio:ProceduralAudio) {
    const {opening,skip}=this,options={signal:this.events.signal};
    try { skip.hidden=localStorage.getItem(watched)!=='1'; } catch { skip.hidden=true; }
    // Unlock on a real gesture only. Let go of a skip key before opening
    // a cold audio device, so a short tap cannot masquerade as a long hold.
    const unlock=()=>{ if(!audio.isMuted()) audio.init(); };
    window.addEventListener('keyup',unlock,{...options,once:true});
    opening.addEventListener('pointerup',unlock,{...options,once:true});
    let source='';
    let cue:HTMLDivElement|undefined;
    let cueTimer=0;
    const showHoldCue=()=>{
      if(!opening.isConnected) return;
      if(!cue) {
        cue=document.createElement('div');
        cue.className='hold-cue';
        cue.setAttribute('aria-hidden','true');
        cue.textContent='按住片刻即可跳过';
        Object.assign(cue.style,{
          position:'absolute',
          right:'max(2.5vw,env(safe-area-inset-right),12px)',
          bottom:'calc(max(1.8vh,env(safe-area-inset-bottom),10px) + 46px)',
          zIndex:'2',pointerEvents:'none',whiteSpace:'nowrap',
          font:'13px/1.4 var(--serif)',letterSpacing:'.13em',color:'#f6e4ba',
          textShadow:'0 1px 3px #020713,0 0 9px #040a16b3',
          background:'#080e1d99',padding:'.5em .9em',borderRadius:'2em',
          opacity:'0',transition:'opacity .18s linear'
        });
        opening.append(cue);
      }
      clearTimeout(cueTimer);
      cue.style.opacity='1';
      cueTimer=setTimeout(()=>{ if(cue) cue.style.opacity='0'; },1200);
    };
    const press=(e:Event,kind='pointer')=>{
      if(!skip.hidden && this.hold<0) { this.hold=e.timeStamp;source=kind; }
    };
    const cancel=()=>{ this.hold=-1;source=''; };
    const accept=()=>{
      if(this.requested) return;
      this.requested=true;
      skip.classList.add('waiting');
      skip.querySelector('span')!.textContent='布展将成…';
      // A repeat visitor may skip during the title hold. Raise the veil and
      // dissolve the title quickly instead of popping it away with #opening.
      if(!opening.classList.contains('reveal')) {
        opening.classList.add('reveal');
        if(this.video.src) this.video.play().catch(()=>{});
      }
      const title=opening.querySelector<HTMLElement>('.prelude-title');
      if(title) {
        const opacity=elementOpacity(title);
        if(!Number.isFinite(opacity) || opacity>.01) {
          title.style.transition='opacity .18s linear';
          title.style.opacity='0';
        }
      }
    };
    const release=(e:Event)=>{
      const held=this.hold>=0 ? e.timeStamp-this.hold : -1;
      if(held>=500) accept();
      else if(held>=0) showHoldCue();
      cancel();
    };
    window.addEventListener('keydown',e=>{
      if(e.metaKey || e.altKey || e.ctrlKey) return;
      const space=e.code==='Space';
      const enter=e.code==='Enter' && !skip.hidden && skip.contains(document.activeElement);
      if(!space && !enter) return;
      e.preventDefault();
      // A held key that began before this module finished loading arrives as
      // an auto-repeat keydown. Start the hold timer on that first repeat.
      press(e,space ? 'Space' : 'Enter');
    },options);
    window.addEventListener('keyup',e=>{
      if(e.code==='Space' && source==='Space' || e.code==='Enter' && source==='Enter') release(e);
    },options);
    window.addEventListener('blur',cancel,options);
    let resumeFilm=false;
    document.addEventListener('visibilitychange',()=>{
      cancel();
      if(document.hidden) {
        resumeFilm=!this.live && !this.video.ended && (!this.video.paused || this.video.currentTime>0);
        if(resumeFilm) this.video.pause();
      } else if(resumeFilm && !this.live) {
        resumeFilm=false;
        void this.video.play().catch(()=>{});
      }
    },options);
    opening.addEventListener('pointerdown',e=>{
      if(e.isPrimary && !skip.hidden && (e.pointerType==='touch' || skip.contains(e.target as Node))) {
        opening.setPointerCapture(e.pointerId);
        press(e,'pointer');
      }
    },options);
    opening.addEventListener('pointerup',e=>{
      if(source==='pointer') release(e);
    },options);
    opening.addEventListener('lostpointercapture',cancel,options);
    opening.addEventListener('pointercancel',cancel,options);
    const ring=skip.querySelector('circle')!;
    let last=performance.now(),full=false;
    const monitor=()=>{
      if(this.events.signal.aborted) return;
      const now=performance.now();
      // Give queued input a turn after a long driver call. A short tap
      // must not count as a hold just because the next frame was late.
      const reveal=Number(opening.dataset.revealedAt);
      if(skip.hidden && (this.video.currentTime>=3.5 || reveal && now-reveal>=4000)) skip.hidden=false;
      const delayed=now-last>120;
      last=now;
      const held=this.requested?1:this.hold<0?0:Math.min(1,(now-this.hold)/500);
      ring.style.strokeDashoffset=String(1-held);
      if(held===1 && (!delayed || full)) accept();
      else requestAnimationFrame(monitor);
      full=held===1;
    };
    requestAnimationFrame(monitor);
    this.startCaptionSync();
  }
  private startCaptionSync() {
    const {opening,skip,text}=this;
    const paint=()=>paintCaptions(opening,text,skip,Math.max(0,this.video.currentTime||0),0);
    const tick=()=>{
      this.syncFrame=0;
      if(this.events.signal.aborted || this.captionsOwned || !opening.isConnected) return;
      if(opening.classList.contains('reveal')) paint();
      this.syncFrame=requestAnimationFrame(tick);
    };
    if(opening.classList.contains('reveal')) {
      paint();
      this.syncFrame=requestAnimationFrame(tick);
      return;
    }
    if(typeof MutationObserver==='undefined') {
      this.syncFrame=requestAnimationFrame(tick);
      return;
    }
    const observer=new MutationObserver(()=>{
      if(!opening.classList.contains('reveal')) return;
      observer.disconnect();
      if(this.events.signal.aborted || this.captionsOwned) return;
      paint();
      if(!this.syncFrame) this.syncFrame=requestAnimationFrame(tick);
    });
    observer.observe(opening,{attributes:true,attributeFilter:['class']});
    this.events.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  }
  private stopCaptionSync() {
    if(this.syncFrame) cancelAnimationFrame(this.syncFrame);
    this.syncFrame=0;
  }
  async begin() {
    // Let the already-painted poster and title reach the screen, then let
    // the title hold and ink dissolve finish on the compositor while the
    // film takes over. The film hides the GPU context, shader compilation
    // and scene warm-up; doing that work during the dissolve froze both on
    // a cold start. A skip request releases the gate early.
    await new Promise<void>(done=>{
      requestAnimationFrame(()=>setTimeout(done,0));
    });
    const {opening}=this,start=performance.now();
    if(!opening.classList.contains('reveal')) this.audio.prime();
    let revealedAt=0;
    const ink=()=>document.getAnimations().filter(a=>{
      const name=(a as CSSAnimation).animationName;
      return name==='ink-title' || name==='ink-veil' || name==='leave-quiet';
    });
    const settled=()=>{
      if(this.requested || !opening.isConnected) return true;
      if(!opening.classList.contains('reveal')) return false;
      if(!revealedAt) revealedAt=performance.now();
      const anims=ink();
      if(anims.length) return anims.every(a=>a.playState==='finished');
      // Reduced motion cancels the ink animations; give the quiet fade its beat.
      return performance.now()-revealedAt>=240;
    };
    while(!settled() && performance.now()-start<4200) {
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    }
  }

  private readonly jobs:{steps:Generator<void|'link'>;done:()=>void}[]=[];
  build(steps:Generator<void|'link'>) {
    return new Promise<void>(done=>this.jobs.push({steps,done}));
  }
  private slice(live=false) {
    // A yield is a frame boundary, especially between the three compile
    // passes. All jobs must be complete before the first live draw.
    if(live || !this.jobs.length) return;
    const job=this.jobs.shift()!;
    if(job.steps.next().done) job.done();
    else this.jobs.push(job);
  }

  async play(renderer:T.WebGLRenderer,hall:T.Scene,gallery:GalleryScene,player:PlayerController,
    target:T.PerspectiveCamera,studies:PlateRasters['studies'],warm:()=>Promise<void>,onIdleReady?:()=>void) {
    const {opening,skip,video,text}=this;
    this.captionsOwned=true;
    this.stopCaptionSync();
    const root=document.getElementById('ui-root')!;
    root.inert=true;
    let ready=false,live=false,revealed=false,revealAt=0;
    this.ready=false;
    this.live=false;
    this.ended=false;
    this.coasting=false;
    let age=0,last=0,job=0,audibleFrom=0;
    const walk=new GalleryWalk(player,target,studies,(kind,i)=>{
      // Do not replay missed notes in a burst after a cold driver call.
      if(age>=audibleFrom) this.audio.aisle(kind,i);
    });
    let mediaTime=0,progressAt=performance.now();
    document.addEventListener('visibilitychange',()=>{
      last=0;
      progressAt=performance.now();
      if(!document.hidden && !live) revealAt=progressAt;
    },{signal:this.events.signal});
    const cached=()=>{
      // readyState can drop below HAVE_CURRENT_DATA while buffering.
      // Count time without progress, even through a transient waiting event.
      if(mediaTime!==video.currentTime) {
        mediaTime=video.currentTime;
        progressAt=performance.now();
      }
      return performance.now()-progressAt<900;
    };
    const advance=(until:number)=>{
      // The film uses exact 60 Hz sample times. Rebuild a late decoder's
      // history over several frames instead of doing 48 cloth solves at once.
      audibleFrom=until-.075;
      if(!live && until-age>.8) {
        age=until-.8;
        walk.pose(age);
      }
      const delta=until-age;
      if(delta<1e-7) return;
      if(live) {
        // One pose per display frame at >=60 Hz. For a late frame use
        // equal substeps so IK never sees a tiny trailing time interval.
        const count=Math.ceil(delta*sampleRate-1e-7);
        const from=age;
        for(let i=1;i<=count;i++) {
          age=from+delta*i/count;
          walk.pose(age);
        }
      } else {
        for(let i=0;i<2 && age<until-1e-7;i++) {
          age=Math.min(until,age+1/sampleRate);
          walk.pose(age);
        }
      }
    };
    const captions=()=>paintCaptions(opening,text,skip,live ? age : video.currentTime,walk.dawn);
    try {
      walk.pose(0);
      await new Promise<void>((resolve,reject)=>{
        const stage=this.build(walk.prepare(renderer));
        const frame=(now:number)=>{
          try {
            if(document.hidden) {job=requestAnimationFrame(frame);return;}
            const dt=last ? Math.max(0,now-last)/1000 : 0;
            last=now;
            if(!revealed && opening.classList.contains('reveal')) {
              revealed=true;
              revealAt=Number(opening.dataset.revealedAt) || now;
            }
            if(!revealed) {
              // Hold the title and the pre-departure frame perfectly still
              // while the hidden warm-up uses the quiet hold.
              captions();
              job=requestAnimationFrame(frame);
              this.slice(false);
              return;
            }
            if(!live) {
              const started=video.currentTime>0 || video.ended;
              const lastSample=Number.isFinite(video.duration) ? Math.round(video.duration*sampleRate)-1 : Infinity;
              const sample=Math.min(lastSample,Math.floor(video.currentTime*sampleRate))/sampleRate;
              if(started) advance(sample);
              const unavailable=!video.src || !!video.error || video.networkState===video.NETWORK_NO_SOURCE;
              const videoHealthy=started && cached();
              const fallback=unavailable || video.ended || (started ? !videoHealthy : now-revealAt>2500);
              const nearEnd=Number.isFinite(video.duration) && video.duration-video.currentTime<0.35;
              this.coasting=ready && videoHealthy && !fallback && !this.requested && this.hold<0 && !nearEnd;
              if(ready && (this.requested || fallback && age>=sample-1e-7)) {
                if(video.ended) opening.classList.add('matched');
                live=true;
                this.live=true;
                this.coasting=false;
                video.pause();
                opening.classList.add('live');
              }
            } else {
              if(age>=minimumWalk || this.requested) walk.depart(this.requested);
              advance(age+Math.min(.15,dt));
            }
            captions();
            if(live) {
              gallery.spill.value=walk.spillProgress;
              gallery.update(Math.min(.085,dt),age);
              walk.draw(renderer,hall);
              if(walk.dawn>=1) {resolve();return;}
            }
            job=requestAnimationFrame(frame);
            this.slice(live);
          } catch(error) {reject(error);}
        };
        stage.then(warm).then(()=>{
          // Draw the first mirror pass behind the film.
          walk.draw(renderer,hall);
          ready=true;
          this.ready=true;
          onIdleReady?.();
        }).catch(reject);
        job=requestAnimationFrame(frame);
      });
      try { localStorage.setItem(watched,'1'); } catch { /* private browsing */ }
    } finally {
      this.ended=true;
      this.live=false;
      this.coasting=false;
      cancelAnimationFrame(job);
      this.events.abort();
      walk.dispose();
      gallery.spill.value=0;
      video.pause();
      // A skip during the title hold fades the title on the compositor. Let
      // that short dissolve finish (with a hard cap) before removing #opening.
      const title=opening.querySelector<HTMLElement>('.prelude-title');
      // On a normal reveal only the title's children fade. The parent
      // stays at opacity 1, so polling it would freeze the last 320 ms.
      if(title && this.requested && title.style.opacity==='0') {
        const deadline=performance.now()+320;
        while(!document.hidden && performance.now()<deadline) {
          const opacity=elementOpacity(title);
          if(Number.isFinite(opacity) && opacity<=.01) break;
          await new Promise<void>(resolve=>setTimeout(resolve,24));
        }
      }
      opening.remove();
      root.inert=false;
    }
    return age;
  }
}
