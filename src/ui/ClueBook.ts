import { Vector3 } from 'three';
import type { NoticeRail } from './NoticeRail';
import type { JourneyTelemetry } from '../types/manifest';
import { clueCount,nightClues,pondClues,nightLetter,pondLetter,reply,type Clue } from '../data/clues';
import './clueBook.css';

const pages=['map','story','reply'] as const;
type Page=typeof pages[number];
const titles={map:'线索星图',story:'画外手记',reply:'终章 · 巴黎来信'};
const playIcon='<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 3.5 16 10 5 16.5Z"/></svg>';
const clueIcon=(clue:Clue)=>`<svg aria-hidden="true" viewBox="0 0 48 48"><path d="${clue.icon}"/></svg>`;
const numerals=['I','II','III','IV','V','VI'];
const grain=`<svg class="cb-grain" aria-hidden="true" width="100%" height="100%">
  <filter id="cb-fibre"><feTurbulence type="fractalNoise" baseFrequency=".73 .41" numOctaves="3" stitchTiles="stitch"/></filter>
  <rect width="100%" height="100%" filter="url(#cb-fibre)"/></svg>`;

// The SVG and the buttons share a 100 x 100 plot, so the path still meets
// the engraved rims when the sheet grows taller on a phone.
const points=[[10,58],[27,23],[43,67],[58,33],[74,71],[90,29]];
function constellation(clues:Clue[],mask:number,straight:boolean) {
  const dots=points.map(([x,y],i)=>[x,straight?50:y]);
  const paths=dots.slice(1).map(([x,y],i)=>{
    const [u,v]=dots[i],mid=(u+x)/2;
    return `<path d="M${u} ${v} C${mid} ${v},${mid} ${y},${x} ${y}"
      style="--n:${i}" class="${(mask>>i&3)===3?'lit':''}"/>`;
  }).join('');
  return `<div class="cb-plot${straight?' cb-strand':''}">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>
    ${dots.map(([x,y],i)=>{
      const found=mask>>i&1,clue=clues[i];
      const tag=straight?'span':'button';
      return `<${tag} class="cb-seal ${found?'found':''}" style="--n:${i};left:${x}%;top:${y}%"
        ${straight?'aria-hidden="true"':`data-index="${i}" aria-label="${found?clue.name:clue.hint}"`}>
          ${straight?'':'<span class="inlay"></span>'}${clueIcon(clue)}<i>${numerals[i]}</i></${tag}>`;
    }).join('')}
  </div>`;
}

const letterRead=(h:JourneyTelemetry)=>h.cluesUnlocked && h.clueMask===63 && h.clueLetterRead;

export class ClueBook {
  readonly host=document.createElement('div');
  readonly dialog=document.createElement('dialog');
  private readonly badge=document.createElement('button');
  private readonly focus=(e:Event)=>{
    const b=(e.target as Element).closest<HTMLElement>('[data-index]');
    if(b && Number(b.dataset.index)!==this.selected) this.select(Number(b.dataset.index),true);
  };
  private readonly selections=[0,0];
  private readonly choices=[-1,-1];
  private context=0;
  private launcher?:HTMLElement;
  private work=0;
  private page:Page='map';
  private get leaf() { return this.dialog.querySelector<HTMLElement>('.cb-page:not([inert])')!; }
  private unfolding=false;
  private seek?: (index:number)=>void;
  private tracing=-1;
  private get selected() { return this.selections[this.work]; }
  private get clues() { return this.work ? pondClues : nightClues; }
  private get history() { return this.histories[this.work]; }
  private get mask() { return this.history.clueMask; }
  get both() { return this.histories.every(letterRead); }
  get reading() { return this.dialog.open; }
  get available() { return this.histories.some(h=>h.cluesUnlocked); }

  constructor(private histories:JourneyTelemetry[],open:()=>void,private close:(finishedStory:boolean)=>void,
    private notices:()=>NoticeRail,private replay:(work:number,reply:boolean)=>void,
    private finale:(work:number)=>void) {
    this.host.className='clue-book';
    this.badge.className='cb-badge tactile';
    this.badge.title='画外线索 · J';
    this.badge.hidden=true;
    this.badge.onclick=()=>{
      this.badge.focus({preventScroll:true});
      open();
    };
    this.dialog.className='cb-dialog';
    this.dialog.setAttribute('aria-label','画外手记');
    this.dialog.oncancel=e=>{e.preventDefault();this.dismiss();};
    this.dialog.onclick=e=>{
      if(e.target===this.dialog) {this.dismiss();return;}
      const b=(e.target as Element).closest('button');
      if(!b) return;
      if(b.hasAttribute('data-finale')) {
        this.clearDialog();
        this.close(false);
        this.finale(this.work);
        return;
      }
      if(b.hasAttribute('data-echo')) {
        this.clearDialog();
        this.replay(this.work,b.dataset.echo==='reply');
        return;
      }
      if(b.hasAttribute('data-seek')) {this.follow();return;}
      if(b.hasAttribute('data-close')) {this.dismiss();return;}
      if(b.dataset.work) this.show('map',false,Number(b.dataset.work));
      if(b.dataset.page) this.show(b.dataset.page as Page);
      if(b.dataset.index) this.select(Number(b.dataset.index),true);
    };
    this.dialog.onkeydown=e=>{
      const key=e.key;
      if(e.altKey || e.metaKey || e.ctrlKey || !['ArrowLeft','ArrowRight','Home','End'].includes(key)) return;
      const button=(e.target as Element).closest<HTMLButtonElement>('button');
      if(!button) return;
      const group=button.closest<HTMLElement>('.cb-works,.cb-plot,nav');
      if(!group || group.hidden) return;
      const buttons=Array.from(group.querySelectorAll<HTMLButtonElement>('button:not([hidden])'));
      const current=buttons.indexOf(button),n=buttons.length;
      if(current<0) return;
      const j=key==='Home'?0:key==='End'?n-1:(current+(key==='ArrowLeft'?-1:1)+n)%n;
      e.preventDefault();
      buttons[j].focus();
      if(!buttons[j].hasAttribute('data-index')) buttons[j].click();
    };
    // Keep the chosen seal steady on the way to the follow button.
    this.dialog.onpointerover=e=>{if(!this.seek) this.focus(e);};
    this.dialog.addEventListener('focusin',this.focus);
    this.host.append(this.badge,this.dialog);
    this.host.hidden=true;
  }

  // Browsing the other page never redirects new discoveries into its save.
  mount(root:HTMLElement,index:number) {
    if(!this.available) {
      if(this.host.isConnected) this.host.remove();
      return;
    }
    if(this.host.parentElement!==root) root.append(this.host);
    if(this.context!==index || this.host.hidden) {
      this.context=index;
      this.refresh();
    }
    if(this.host.hidden) this.host.hidden=false;
  }
  hide() {
    this.seek=undefined;
    this.tracing=-1;
    this.host.hidden=true;
    this.hideHook();
  }
  refresh() {
    const h=this.histories[this.context],count=clueCount(h.clueMask);
    this.host.dataset.pond=String(!!this.context);
    this.badge.hidden=false;
    this.badge.setAttribute('aria-label',h.cluesUnlocked?`画外线索，已发现 ${count} 件，共 6 件`:'查看画外线索');
    this.badge.innerHTML=`<span>画外线索${h.cluesUnlocked?this.dots(h.clueMask):''}</span><kbd>J</kbd>`;
    this.histories.forEach((history,i)=>{
      if(!(history.clueMask>>this.selections[i]&1))
        this.selections[i]=Math.max(0,nightClues.findIndex((_,j)=>!!(history.clueMask>>j&1)));
    });
  }
  private dots(mask:number) {
    return `<span class="cb-dots" aria-hidden="true">${nightClues.map((_,j)=>
      `<i class="${mask>>j&1?'on':''}"></i>`).join('')}</span>`;
  }
  private readonly origin=new Vector3();
  private showing=false;
  reveal(i:number,p:Vector3,prop:Vector3,height:number) {
    this.refresh();
    this.selections[this.context]=i;
    const h=this.histories[this.context];
    if(h.clueMask===63 && !h.clueLetterRead) return;
    const clue=(this.context?pondClues:nightClues)[i];
    this.origin.copy(p);
    this.showing=true;
    this.notices().discover(clue,this.histories[this.context].clueMask,!!this.context,prop,height);
  }
  settle(age:number,p:Vector3) {
    if(this.showing && (age>=4.35 || age>1.8 && p.distanceToSquared(this.origin)>2.56)) this.hideHook();
  }
  hideHook() {
    if(this.showing) this.notices().hideHook();
    this.showing=false;
  }

  map(seek?:(index:number)=>void,tracing=-1,nearest=-1) {
    this.seek=seek;
    const mask=this.histories[this.context].clueMask;
    const missing=(i:number)=>i>=0 && i<nightClues.length && !(mask>>i&1);
    this.tracing=seek && missing(tracing) ? tracing : -1;
    if(seek) {
      const choice=[this.tracing,this.choices[this.context],nearest].find(missing);
      if(choice!==undefined) this.selections[this.context]=choice;
    }
    this.show('map');
  }
  follow() {
    if(!this.reading || !this.seek || this.work!==this.context || !this.history.cluesUnlocked ||
      this.mask>>this.selected&1 || !this.leaf.querySelector('[data-seek]')) return;
    const seek=this.seek,i=this.selected;
    this.dismiss();
    seek(i);
  }

  glint(i:number) {
    const dot=this.badge.querySelectorAll('.cb-dots i')[i];
    if(!dot || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    dot.animate([{}, {opacity:1,background:'#fff3bc',boxShadow:'0 0 5px 2px #ffdf89,0 0 14px 5px #ffac41',offset:.28}, {}],
      {duration:940,easing:'ease-out'});
  }

  private select(i:number,explicit=false) {
    if(explicit) this.choices[this.work]=i;
    this.selections[this.work]=i;
    const clue=this.clues[i],found=this.mask>>i&1;
    const leaf=this.leaf;
    for(const b of leaf.querySelectorAll<HTMLElement>('[data-index]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.index)===i));
    const output=leaf.querySelector('.cb-caption')!;
    const tracked=this.work===this.context && i===this.tracing;
    output.innerHTML=`<h3>${found?clue.name:(tracked?'寻踪中 · ':'尚未找到 · ')+numerals[i]}</h3><p>${found?clue.hook:clue.hint}</p>`;
    const follow=leaf.querySelector<HTMLButtonElement>('[data-seek]');
    if(follow) {
      follow.hidden=!!found;
      follow.innerHTML=`${i===this.tracing?'收起寻踪':'寻此旧物'}<kbd>Q</kbd>`;
    }
  }

  private openCover(unfold:boolean) {
    this.dialog.className='cb-dialog'+(unfold?' cb-unfold':'');
    const article=document.createElement('article');
    article.innerHTML=`${grain}
      <button class="cb-close tactile" data-close autofocus aria-label="合上手记" title="合上 · Esc / J">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19"/></svg>
      </button>
      <div class="cb-stage"></div>
      <nav aria-label="手记页签" role="tablist">
        <span class="cb-cursor" aria-hidden="true"><i></i></span>
        ${pages.map(id=>`<button class="tactile" role="tab" data-page="${id}" aria-controls="cb-panel">${titles[id]}</button>`).join('')}
      </nav>`;
    this.dialog.append(article);
  }

  private markPage(animate:boolean) {
    const nav=this.dialog.querySelector('nav')!;
    const visible:HTMLButtonElement[]=[];
    for(const tab of nav.querySelectorAll('button')) {
      const id=tab.dataset.page,active=id===this.page;
      tab.hidden=this.unfolding || (id==='story' && !letterRead(this.history))
        || (id==='reply' && !this.both);
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active?0:-1;
      if(!tab.hidden) visible.push(tab);
    }
    nav.hidden=visible.length<2;
    if(nav.hidden) return;
    // Each slot and the travelling cursor have the same responsive width.
    const index=visible.findIndex(b=>b.dataset.page===this.page);
    nav.style.setProperty('--offset',String(index-(visible.length-1)/2));
    if(animate) nav.querySelector('i')!.animate(
      [{scale:1},{scale:1.38,offset:.42},{scale:1}],{duration:480,easing:'ease-out'}
    );
  }

  private actions() {
    const map=this.page==='map',end=this.page==='reply';
    const seek=map && this.history.cluesUnlocked && this.seek && this.work===this.context && this.mask!==63;
    return `<div class="cb-actions">
      ${seek?'<button data-seek></button>':''}
      ${!end && !this.unfolding && this.history.cluesUnlocked && this.mask===63?`<button data-echo="story">${playIcon}重看回声短片</button>`:''}
      ${!end && !this.unfolding && this.history.paintingRestored?`<button data-finale>${playIcon}重看结局动画</button>`:''}
      ${end || map && this.both?`<button data-echo="reply">${playIcon}重看来信凝结</button>`:''}
    </div>`;
  }

  private makePage() {
    const map=this.page==='map',end=this.page==='reply',unlocked=this.history.cluesUnlocked;
    const letter=end?reply:this.work?pondLetter:nightLetter;
    const progress=this.histories.every(h=>h.cluesUnlocked)
      ? `星月夜 ${clueCount(this.histories[0].clueMask)} · 睡莲 ${clueCount(this.histories[1].clueMask)}`
      : `${clueCount(this.mask)} / 6`;
    const label=end?'终章':map?'线索星图':'画外手记';
    const works=['星月夜','睡莲与日本桥'].map((title,i)=>
      `<button data-work="${i}" aria-pressed="${this.work===i}">${title}</button>`).join('');
    const leaf=document.createElement('section');
    leaf.className='cb-page';
    leaf.id='cb-panel';
    leaf.setAttribute('role','tabpanel');
    leaf.setAttribute('aria-label',titles[this.page]);
    leaf.dataset.view=this.page;
    leaf.innerHTML=`<header>${label}${unlocked?`<span>${progress}</span>`:''}</header>
      <div class="cb-scroll" tabindex="0" aria-label="${titles[this.page]}正文">
        ${map?`<div class="cb-works" role="group" aria-label="切换画作">${works}</div>`:`<h2>${letter.title}</h2>`}
        ${!unlocked?'<p class="cb-locked">先补齐此画，再寻画中秘闻</p>':end?`<div class="cb-postmark">${clueIcon(nightClues[0])}<span>1890 · IV · 23</span>${clueIcon(pondClues[0])}</div>`:constellation(this.clues,this.mask,!map)}
        ${!unlocked?'':map?'<div class="cb-caption" aria-live="polite"></div>':
          `<div class="cb-text">${letter.paragraphs.map((p,i)=>`<p style="--n:${i}">${p}</p>`).join('')}</div>`}
      </div>
      ${this.actions()}`;
    leaf.querySelectorAll('.cb-works button,.cb-actions button').forEach(b=>b.classList.add('tactile'));
    return leaf;
  }

  show(page:Page,unfold=false,work=this.reading?this.work:this.context) {
    const opening=!this.reading,changeWork=this.work!==work;
    if(!opening && page===this.page && !changeWork) return;
    const history=this.histories[work];
    if(page!=='map' && (!history.cluesUnlocked || history.clueMask!==63 || (page==='reply' && !this.both))) return;
    const direction=Math.sign(changeWork?work-this.work:pages.indexOf(page)-pages.indexOf(this.page));
    this.work=work;
    this.page=page;
    this.unfolding=unfold && page==='story' && !history.clueLetterRead;
    if(opening) this.openCover(unfold);
    const stage=this.dialog.querySelector<HTMLElement>('.cb-stage')!;
    const turning=!opening && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next=this.makePage();
    if(turning) {
      // Only the outgoing sheet survives briefly. Freeze any interrupted entrance
      // at its current opacity and exclude its controls from input and focus.
      stage.querySelector('[inert]')?.remove();
      const old=this.leaf;
      old.getAnimations({subtree:true}).forEach(animation=>animation.pause());
      old.inert=true;
      old.removeAttribute('id');
      const leave=old.animate([{opacity:0,transform:`translateX(${-direction*12}px)`}],{
        duration:165,easing:getComputedStyle(this.dialog).getPropertyValue('--ease-depart'),fill:'forwards'
      });
      leave.onfinish=()=>old.remove();
      next.style.setProperty('--from',`${direction*12}px`);
      next.classList.add('cb-turn');
    } else stage.replaceChildren();
    if(opening && unfold) next.classList.add('cb-letter');
    stage.append(next);
    this.dialog.dataset.pond=String(!!work);
    this.markPage(turning && !changeWork);
    if(page==='map' && history.cluesUnlocked) {
      if(work===this.context && this.tracing>=0)
        next.querySelector(`[data-index="${this.tracing}"]`)?.setAttribute('aria-current','true');
      this.select(this.selected);
    }
    if(opening) {
      this.launcher=document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      this.dialog.showModal();
    }
    // Keep focus on the tab for repeated arrow presses, including a return to the map.
    if(!opening && !changeWork) {
      this.dialog.querySelector<HTMLButtonElement>(`[data-page="${page}"]`)!.focus({preventScroll:true});
    } else if(page==='map') {
      const target=opening && history.cluesUnlocked?`[data-index="${this.selected}"]`:`[data-work="${work}"]`;
      next.querySelector<HTMLButtonElement>(target)!.focus({preventScroll:true});
    }
  }
  private clearDialog() {
    this.seek=undefined;
    this.dialog.close();
    this.dialog.replaceChildren();
    this.launcher?.focus({preventScroll:true});
    this.launcher=undefined;
  }
  dismiss() {
    if(!this.dialog.open || this.dialog.inert) return;
    const finish=()=>{
      this.dialog.inert=false;
      this.clearDialog();
      this.close(this.unfolding);
    };
    if(this.unfolding && !this.history.clueLetterRead && letterRead(this.histories[1-this.work]) &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.dialog.inert=true;
      this.dialog.querySelector('article')!.animate(
        [{opacity:1,scale:1},{opacity:0,scale:.955}],{duration:380,easing:'ease-in',fill:'forwards'}
      ).onfinish=finish;
    } else finish();
  }
  dispose() {
    this.seek=undefined;
    this.dialog.close();
    this.dialog.removeEventListener('focusin',this.focus);
    this.dialog.onkeydown=this.dialog.onpointerover=this.dialog.onclick=this.dialog.oncancel=null;
    this.badge.onclick=null;
    this.host.remove();
  }
}
